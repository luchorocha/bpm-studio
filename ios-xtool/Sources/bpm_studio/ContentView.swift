import SwiftUI

struct ContentView: View {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var model = WebViewModel()
    @State private var server: LocalWebServer?

    private var backgroundColor: Color {
        model.isDarkTheme
            ? Color(red: 11 / 255, green: 14 / 255, blue: 20 / 255)
            : Color(red: 238 / 255, green: 242 / 255, blue: 247 / 255)
    }

    var body: some View {
        ZStack {
            backgroundColor
                .ignoresSafeArea()

            if let serverURL = model.serverURL {
                WebViewContainer(url: serverURL, model: model)
                    .ignoresSafeArea()
            } else if let errorMessage = model.errorMessage {
                VStack(spacing: 12) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.largeTitle)
                        .foregroundStyle(.orange)
                    Text("Unable to Start BPM Studio")
                        .font(.headline)
                    Text(errorMessage)
                        .font(.footnote)
                        .multilineTextAlignment(.center)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 24)
                }
            } else {
                ProgressView("Loading BPM Studio...")
            }
        }
        .preferredColorScheme(model.isDarkTheme ? .dark : .light)
        .onChange(of: scenePhase) { _, newPhase in
            if newPhase == .active {
                AudioSessionManager.configure()
                if let server {
                    Task {
                        await server.ensureRunning()
                    }
                }
            }
        }
        .task {
            guard server == nil else { return }
            AudioSessionManager.configure()
            let webRoot = Bundle.main.bundleURL.appendingPathComponent("WebApp", isDirectory: true)
            let localServer = LocalWebServer(webRootURL: webRoot)
            server = localServer
            do {
                model.serverURL = try await localServer.start()
            } catch {
                model.errorMessage = error.localizedDescription
            }
        }
    }
}
