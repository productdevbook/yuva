import SwiftUI
import WebKit

enum HTMLPage {
    private static let schemes: Set<String> = ["http", "https", "mailto", "tel"]

    static func opens(_ url: URL?) -> Bool {
        url?.scheme.map { schemes.contains($0.lowercased()) } ?? false
    }

    static func document(_ html: String, locale: String, link: String, darkLink: String) -> String {
        let language = locale.filter { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }
        let direction = Locale.Language(identifier: language).characterDirection == .rightToLeft ? "rtl" : "ltr"
        let body = html.replacingOccurrences(of: "loading=\"lazy\"", with: "")
        return """
            <!doctype html><html lang="\(language)" dir="\(direction)"><head><meta charset="utf-8">\
            <meta name="viewport" content="width=device-width, initial-scale=1">\
            <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src http: https: data:; style-src 'unsafe-inline'">\
            <style>:root{--link:\(link)}@media(prefers-color-scheme:dark){:root{--link:\(darkLink)}}\(style)</style></head>\
            <body>\(body)</body></html>
            """
    }

    private static let style = """
        :root{color-scheme:light dark}
        html{font:-apple-system-body;-webkit-text-size-adjust:100%}
        body{margin:0;display:flow-root;background:transparent;line-height:1.45;overflow-wrap:anywhere}
        body>:first-child{margin-block-start:0}
        body>:last-child{margin-block-end:0}
        h1,h2,h3,h4,h5,h6{margin:1.4em 0 .5em;line-height:1.25;font-weight:600}
        h1{font-size:1.35em}h2{font-size:1.25em}h3{font-size:1.1em}h4,h5,h6{font-size:1em}
        p,ul,ol,pre,blockquote,table{margin:0 0 .85em}
        ul,ol{padding-inline-start:1.4em}
        a{color:var(--link)}
        img{max-inline-size:100%;block-size:auto;border-radius:12px}
        code{font-family:ui-monospace,monospace;font-size:.9em;padding:.1em .3em;border-radius:5px;background:rgba(128,128,128,.18)}
        pre{padding:.8em;border-radius:12px;background:rgba(128,128,128,.18);overflow-x:auto}
        pre code{padding:0;background:none}
        blockquote{margin-inline:0;padding-inline-start:.9em;border-inline-start:3px solid rgba(128,128,128,.4);opacity:.8}
        table{display:block;overflow-x:auto;border-collapse:collapse}
        th,td{padding:.4em .6em;border:1px solid rgba(128,128,128,.35);text-align:start}
        hr{border:0;border-top:1px solid rgba(128,128,128,.35);margin:1.2em 0}
        """
}

struct HTMLView: View {
    let html: String
    let locale: String
    let baseURL: URL?
    @State private var height: CGFloat = 1
    @Environment(\.self) private var environment
    @Environment(\.openURL) private var openURL

    var body: some View {
        WebContent(
            document: HTMLPage.document(html, locale: locale, link: accent(.light), darkLink: accent(.dark)),
            baseURL: baseURL, height: $height, open: { openURL($0) }
        )
        .frame(height: height)
    }

    private func accent(_ scheme: ColorScheme) -> String {
        var values = environment
        values.colorScheme = scheme
        let color = Color.accentColor.resolve(in: values)
        let channels = [color.red, color.green, color.blue].map { Int((min(max($0, 0), 1) * 255).rounded()) }
        return String(format: "#%02x%02x%02x", channels[0], channels[1], channels[2])
    }
}

final class ContentWebView: WKWebView {
    var onResize: (() -> Void)?
    private var measuredWidth: CGFloat = 0

    static func make() -> ContentWebView {
        let configuration = WKWebViewConfiguration()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = false
        configuration.websiteDataStore = .nonPersistent()
        let view = ContentWebView(frame: .zero, configuration: configuration)
        view.allowsLinkPreview = false
        #if canImport(UIKit)
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.isScrollEnabled = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        #else
        view.underPageBackgroundColor = .clear
        #endif
        return view
    }

    private func laidOut() {
        guard bounds.width != measuredWidth else { return }
        measuredWidth = bounds.width
        onResize?()
    }

    #if canImport(UIKit)
    override func layoutSubviews() {
        super.layoutSubviews()
        laidOut()
    }
    #else
    override func layout() {
        super.layout()
        laidOut()
    }

    override func scrollWheel(with event: NSEvent) {
        nextResponder?.scrollWheel(with: event)
    }
    #endif
}

struct WebContent {
    let document: String
    let baseURL: URL?
    @Binding var height: CGFloat
    let open: (URL) -> Void

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate {
        var content: WebContent
        private var loaded: String?
        private var sizes: NSKeyValueObservation?

        init(_ content: WebContent) { self.content = content }

        func attach(_ view: ContentWebView) {
            view.navigationDelegate = self
            view.onResize = { [weak self, weak view] in
                if let view { self?.measure(view) }
            }
            #if canImport(UIKit)
            sizes = view.scrollView.observe(\.contentSize) { [weak self, weak view] _, _ in
                MainActor.assumeIsolated {
                    if let view { self?.measure(view) }
                }
            }
            #endif
        }

        func update(_ content: WebContent, _ view: WKWebView) {
            self.content = content
            guard loaded != content.document else { return }
            loaded = content.document
            view.loadHTMLString(content.document, baseURL: content.baseURL)
        }

        func measure(_ view: WKWebView) {
            view.evaluateJavaScript("document.body.getBoundingClientRect().height", in: nil, in: .defaultClient) { [weak self] result in
                guard let self, let height = try? result.get() as? Double, height > 0 else { return }
                let rounded = CGFloat(height.rounded(.up))
                if rounded != content.height { content.height = rounded }
            }
        }

        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { measure(webView) }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { measure(webView) }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            webView.loadHTMLString(content.document, baseURL: content.baseURL)
        }

        func webView(
            _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
            decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
        ) {
            guard action.navigationType == .linkActivated else {
                decisionHandler(action.navigationType == .other && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
                return
            }
            if let url = action.request.url, HTMLPage.opens(url) { content.open(url) }
            decisionHandler(.cancel)
        }
    }

    @MainActor
    func makeCoordinator() -> Coordinator { Coordinator(self) }

    @MainActor
    private func make(_ coordinator: Coordinator) -> ContentWebView {
        let view = ContentWebView.make()
        coordinator.attach(view)
        return view
    }
}

#if canImport(UIKit)
extension WebContent: UIViewRepresentable {
    func makeUIView(context: Context) -> ContentWebView { make(context.coordinator) }
    func updateUIView(_ view: ContentWebView, context: Context) { context.coordinator.update(self, view) }
}
#else
extension WebContent: NSViewRepresentable {
    func makeNSView(context: Context) -> ContentWebView { make(context.coordinator) }
    func updateNSView(_ view: ContentWebView, context: Context) { context.coordinator.update(self, view) }
}
#endif
