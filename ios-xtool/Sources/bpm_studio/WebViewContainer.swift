import SwiftUI
import UIKit
import WebKit

@MainActor
final class WebViewModel: ObservableObject {
    @Published var serverURL: URL?
    @Published var errorMessage: String?
    @Published var isDarkTheme: Bool = true
}

struct WebViewContainer: UIViewRepresentable {
    let url: URL
    @ObservedObject var model: WebViewModel

    private static let darkBackground = UIColor(red: 11 / 255, green: 14 / 255, blue: 20 / 255, alpha: 1)
    private static let lightBackground = UIColor(red: 238 / 255, green: 242 / 255, blue: 247 / 255, alpha: 1)

    func makeCoordinator() -> Coordinator {
        Coordinator(model: model)
    }

    func makeUIView(context: Context) -> WKWebView {
        let userContentController = WKUserContentController()
        userContentController.add(context.coordinator, name: "bridge")
        userContentController.addUserScript(
            WKUserScript(
                source: Self.capacitorShimScript,
                injectionTime: .atDocumentStart,
                forMainFrameOnly: false
            )
        )

        let config = WKWebViewConfiguration()
        config.userContentController = userContentController
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.uiDelegate = context.coordinator
        webView.navigationDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = model.isDarkTheme ? Self.darkBackground : Self.lightBackground
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.allowsBackForwardNavigationGestures = false

        context.coordinator.loadedURL = url
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        let bgColor = model.isDarkTheme ? Self.darkBackground : Self.lightBackground
        webView.backgroundColor = bgColor
        webView.scrollView.backgroundColor = bgColor

        if context.coordinator.loadedURL != url {
            context.coordinator.loadedURL = url
            webView.load(URLRequest(url: url))
        }
    }

    /// Provides minimal `@capacitor/core` native bridge metadata so the bundled web app
    /// skips Service Worker registration (assets are local) and syncs status bar theme.
    private static let capacitorShimScript = """
    (function() {
      var cap = window.Capacitor = window.Capacitor || {};
      cap.PluginHeaders = cap.PluginHeaders || [];
      if (!cap.PluginHeaders.some(function(p) { return p.name === 'SystemBars'; })) {
        cap.PluginHeaders.push({
          name: 'SystemBars',
          methods: [{ name: 'setStyle', rtype: 'promise' }]
        });
      }
      if (!cap.nativePromise) {
        cap.nativePromise = function(pluginName, methodName, options) {
          try {
            if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bridge) {
              window.webkit.messageHandlers.bridge.postMessage({
                plugin: pluginName,
                method: methodName,
                options: options || {}
              });
            }
          } catch (_) {}
          return Promise.resolve();
        };
      }
      if (!cap.nativeCallback) {
        cap.nativeCallback = function() {};
      }
    })();
    """

    @MainActor
    final class Coordinator: NSObject, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler {
        private let model: WebViewModel
        var loadedURL: URL?

        init(model: WebViewModel) {
            self.model = model
        }

        // MARK: - WKScriptMessageHandler

        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            guard message.name == "bridge",
                  let body = message.body as? [String: Any],
                  let plugin = body["plugin"] as? String,
                  let method = body["method"] as? String
            else {
                return
            }

            if plugin == "SystemBars", method == "setStyle",
               let options = body["options"] as? [String: Any],
               let style = options["style"] as? String
            {
                model.isDarkTheme = (style.uppercased() != "LIGHT")
            }
        }

        // MARK: - WKUIDelegate

        func webView(
            _ webView: WKWebView,
            requestMediaCapturePermissionFor origin: WKSecurityOrigin,
            initiatedByFrame frame: WKFrameInfo,
            type: WKMediaCaptureType,
            decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void
        ) {
            let isLocalHost = origin.host == "127.0.0.1" || origin.host == "localhost"
            if isLocalHost && type == .microphone {
                AudioSessionManager.configure()
                decisionHandler(.grant)
            } else {
                decisionHandler(.deny)
            }
        }

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if let url = navigationAction.request.url,
               navigationAction.targetFrame == nil
            {
                UIApplication.shared.open(url)
            }
            return nil
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptAlertPanelWithMessage message: String,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping @MainActor () -> Void
        ) {
            guard let presenter = Self.topViewController() else {
                completionHandler()
                return
            }
            let alert = UIAlertController(title: "BPM Studio", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in
                completionHandler()
            })
            presenter.present(alert, animated: true)
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptConfirmPanelWithMessage message: String,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping @MainActor (Bool) -> Void
        ) {
            guard let presenter = Self.topViewController() else {
                completionHandler(false)
                return
            }
            let alert = UIAlertController(title: "BPM Studio", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in
                completionHandler(false)
            })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in
                completionHandler(true)
            })
            presenter.present(alert, animated: true)
        }

        // MARK: - WKNavigationDelegate

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
        ) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }
            let scheme = url.scheme?.lowercased() ?? ""
            if scheme == "blob" || scheme == "data" || scheme == "about" {
                decisionHandler(.allow)
                return
            }
            if let host = url.host?.lowercased(), host == "127.0.0.1" || host == "localhost" {
                decisionHandler(.allow)
                return
            }
            if scheme == "http" || scheme == "https" {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        private static func topViewController() -> UIViewController? {
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            let keyWindow = scenes.flatMap(\.windows).first(where: \.isKeyWindow)
            var current = keyWindow?.rootViewController
            while let presented = current?.presentedViewController {
                current = presented
            }
            return current
        }
    }
}
