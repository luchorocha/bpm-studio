import Foundation
import Network
import os

/// Lightweight loopback-only HTTP/1.1 static file server for the bundled WebApp.
///
/// Serving the app from `http://127.0.0.1:<port>/` gives WKWebView a W3C Secure Context
/// (`window.isSecureContext === true`) so `getUserMedia()`, `AudioWorklet`, ES module
/// workers, and persistent `IndexedDB` storage all work without private WebKit APIs.
final class LocalWebServer: @unchecked Sendable {
    enum ServerError: LocalizedError {
        case missingWebRoot(URL)
        case invalidPort(UInt16)
        case listenerFailed(Error)

        var errorDescription: String? {
            switch self {
            case .missingWebRoot(let url):
                return "Bundled WebApp directory not found at \(url.path)."
            case .invalidPort(let port):
                return "Unable to bind loopback server on port \(port)."
            case .listenerFailed(let error):
                return "Local web server failed: \(error.localizedDescription)"
            }
        }
    }

    private let webRootURL: URL
    private let preferredPort: UInt16
    private let queue = DispatchQueue(label: "com.bpmstudio.localwebserver")
    private var listener: NWListener?
    private var boundPort: UInt16?

    init(webRootURL: URL, preferredPort: UInt16 = 48173) {
        self.webRootURL = webRootURL.standardizedFileURL
        self.preferredPort = preferredPort
    }

    func start() async throws -> URL {
        var isDir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: webRootURL.path, isDirectory: &isDir), isDir.boolValue else {
            throw ServerError.missingWebRoot(webRootURL)
        }

        do {
            return try await startListener(on: preferredPort)
        } catch {
            // Fall back to an ephemeral port if the preferred port is occupied.
            return try await startListener(on: 0)
        }
    }

    /// Re-binds the listener on the previously assigned port if iOS reclaimed the socket
    /// while the app was suspended in the background.
    func ensureRunning() async {
        let needsRestart: Bool = await withCheckedContinuation { continuation in
            queue.async { [weak self] in
                guard let self else {
                    continuation.resume(returning: false)
                    return
                }
                let active = self.listener?.state == .ready
                continuation.resume(returning: !active && self.boundPort != nil)
            }
        }
        guard needsRestart else { return }
        let portToUse = await withCheckedContinuation { continuation in
            queue.async { [weak self] in
                continuation.resume(returning: self?.boundPort ?? self?.preferredPort ?? 0)
            }
        }
        _ = try? await startListener(on: portToUse)
    }

    func stop() {
        queue.async { [weak self] in
            self?.listener?.cancel()
            self?.listener = nil
        }
    }

    private func startListener(on portValue: UInt16) async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            queue.async { [weak self] in
                guard let self else {
                    continuation.resume(throwing: CancellationError())
                    return
                }

                do {
                    let parameters = NWParameters.tcp
                    parameters.allowLocalEndpointReuse = true
                    parameters.acceptLocalOnly = true

                    let nwPort: NWEndpoint.Port = portValue == 0
                        ? .any
                        : (NWEndpoint.Port(rawValue: portValue) ?? .any)
                    parameters.requiredLocalEndpoint = .hostPort(
                        host: .ipv4(.loopback),
                        port: nwPort
                    )

                    let listener = try NWListener(using: parameters)
                    let pending = OSAllocatedUnfairLock<CheckedContinuation<URL, Error>?>(initialState: continuation)

                    let finish: @Sendable (Result<URL, Error>) -> Void = { result in
                        let cont = pending.withLock { state in
                            let current = state
                            state = nil
                            return current
                        }
                        cont?.resume(with: result)
                    }

                    listener.stateUpdateHandler = { [weak self] state in
                        switch state {
                        case .ready:
                            guard let boundPort = listener.port?.rawValue,
                                  let url = URL(string: "http://127.0.0.1:\(boundPort)/")
                            else {
                                listener.cancel()
                                finish(.failure(ServerError.invalidPort(portValue)))
                                return
                            }
                            self?.listener = listener
                            self?.boundPort = boundPort
                            finish(.success(url))
                        case .failed(let error):
                            listener.cancel()
                            if self?.listener === listener {
                                self?.listener = nil
                            }
                            finish(.failure(ServerError.listenerFailed(error)))
                        case .cancelled:
                            if self?.listener === listener {
                                self?.listener = nil
                            }
                            finish(.failure(CancellationError()))
                        default:
                            break
                        }
                    }

                    listener.newConnectionHandler = { [weak self] connection in
                        self?.handleConnection(connection)
                    }

                    listener.start(queue: self.queue)
                } catch {
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    private func handleConnection(_ connection: NWConnection) {
        connection.start(queue: queue)
        receiveRequest(on: connection, buffer: Data())
    }

    private func receiveRequest(on connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            guard let self else {
                connection.cancel()
                return
            }

            if error != nil {
                connection.cancel()
                return
            }

            var accumulated = buffer
            if let data {
                accumulated.append(data)
            }

            if let headerEndRange = accumulated.range(of: Data("\r\n\r\n".utf8)) {
                let headerData = accumulated.subdata(in: 0..<headerEndRange.lowerBound)
                let response = self.buildHTTPResponse(for: headerData)
                connection.send(content: response, completion: .contentProcessed { _ in
                    connection.cancel()
                })
                return
            }

            if isComplete || accumulated.count > 65536 {
                let response = self.httpResponse(
                    status: "400 Bad Request",
                    contentType: "text/plain; charset=utf-8",
                    body: Data("Bad Request".utf8),
                    includeBody: true
                )
                connection.send(content: response, completion: .contentProcessed { _ in
                    connection.cancel()
                })
                return
            }

            self.receiveRequest(on: connection, buffer: accumulated)
        }
    }

    private func buildHTTPResponse(for headerData: Data) -> Data {
        guard let headerString = String(data: headerData, encoding: .utf8),
              let requestLine = headerString.components(separatedBy: "\r\n").first
        else {
            return httpResponse(
                status: "400 Bad Request",
                contentType: "text/plain; charset=utf-8",
                body: Data("Bad Request".utf8),
                includeBody: true
            )
        }

        let parts = requestLine.split(separator: " ", omittingEmptySubsequences: true)
        guard parts.count >= 2 else {
            return httpResponse(
                status: "400 Bad Request",
                contentType: "text/plain; charset=utf-8",
                body: Data("Bad Request".utf8),
                includeBody: true
            )
        }

        let method = String(parts[0]).uppercased()
        guard method == "GET" || method == "HEAD" else {
            return httpResponse(
                status: "405 Method Not Allowed",
                contentType: "text/plain; charset=utf-8",
                body: Data("Method Not Allowed".utf8),
                includeBody: true
            )
        }

        let includeBody = method != "HEAD"
        let rawTarget = String(parts[1])
        let pathWithoutQuery = rawTarget
            .split(separator: "#", maxSplits: 1, omittingEmptySubsequences: false).first
            .map(String.init)?
            .split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).first
            .map(String.init) ?? "/"

        guard let fileURL = resolveFileURL(forRequestPath: pathWithoutQuery),
              let fileData = try? Data(contentsOf: fileURL)
        else {
            return httpResponse(
                status: "404 Not Found",
                contentType: "text/plain; charset=utf-8",
                body: Data("Not Found".utf8),
                includeBody: includeBody
            )
        }

        return httpResponse(
            status: "200 OK",
            contentType: mimeType(for: fileURL.pathExtension),
            body: fileData,
            includeBody: includeBody
        )
    }

    private func resolveFileURL(forRequestPath requestPath: String) -> URL? {
        let decodedPath = requestPath.removingPercentEncoding ?? requestPath
        let trimmed = decodedPath.hasPrefix("/") ? String(decodedPath.dropFirst()) : decodedPath
        let relativePath = trimmed.isEmpty ? "index.html" : trimmed

        let candidate = webRootURL.appendingPathComponent(relativePath).standardizedFileURL
        let rootPrefix = webRootURL.path.hasSuffix("/") ? webRootURL.path : webRootURL.path + "/"
        guard candidate.path.hasPrefix(rootPrefix) || candidate.path == webRootURL.path else {
            return nil
        }

        var isDir: ObjCBool = false
        if FileManager.default.fileExists(atPath: candidate.path, isDirectory: &isDir) {
            if isDir.boolValue {
                let indexInDir = candidate.appendingPathComponent("index.html")
                return FileManager.default.fileExists(atPath: indexInDir.path) ? indexInDir : nil
            }
            return candidate
        }

        // SPA fallback for extensionless client routes.
        if candidate.pathExtension.isEmpty {
            let rootIndex = webRootURL.appendingPathComponent("index.html")
            if FileManager.default.fileExists(atPath: rootIndex.path) {
                return rootIndex
            }
        }

        return nil
    }

    private func httpResponse(
        status: String,
        contentType: String,
        body: Data,
        includeBody: Bool
    ) -> Data {
        let header = [
            "HTTP/1.1 \(status)",
            "Content-Type: \(contentType)",
            "Content-Length: \(body.count)",
            "Cache-Control: no-cache",
            "X-Content-Type-Options: nosniff",
            "Connection: close",
            "",
            "",
        ].joined(separator: "\r\n")

        var data = Data(header.utf8)
        if includeBody {
            data.append(body)
        }
        return data
    }

    private func mimeType(for fileExtension: String) -> String {
        switch fileExtension.lowercased() {
        case "html", "htm":
            return "text/html; charset=utf-8"
        case "js", "mjs":
            return "application/javascript; charset=utf-8"
        case "css":
            return "text/css; charset=utf-8"
        case "json":
            return "application/json; charset=utf-8"
        case "webmanifest":
            return "application/manifest+json; charset=utf-8"
        case "svg":
            return "image/svg+xml"
        case "png":
            return "image/png"
        case "jpg", "jpeg":
            return "image/jpeg"
        case "webp":
            return "image/webp"
        case "wasm":
            return "application/wasm"
        case "woff2":
            return "font/woff2"
        case "woff":
            return "font/woff"
        case "txt":
            return "text/plain; charset=utf-8"
        default:
            return "application/octet-stream"
        }
    }
}
