import SwiftUI
import WebKit

/// The pictures an e-mail brought with it, by content id.
struct MailPictures {
    let attachments: [Attachment]
    let load: @MainActor (Attachment) async throws -> Data
}

enum MailDocument {
    /// The page the HTML is shown in. Its policy allows no script, no frame and nothing from another server;
    /// pictures from other servers only when the member asked for them.
    static func page(_ html: String, showsImages: Bool) -> String {
        let pictures = showsImages ? "cid: data: https: http:" : "cid: data:"
        return """
            <!doctype html><html><head><meta charset="utf-8">
            <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src \(pictures)">
            <meta http-equiv="x-dns-prefetch-control" content="off">
            <meta name="referrer" content="no-referrer">
            <meta name="viewport" content="width=device-width">
            <style>\(style)</style></head><body>\(html)</body></html>
            """
    }

    private static let style = """
        :root{color-scheme:light dark}
        html,body{margin:0;padding:0;background:transparent}
        body{font:-apple-system-body;color:CanvasText;overflow-wrap:anywhere}
        img{max-width:100%;height:auto}
        pre{white-space:pre-wrap}
        blockquote{margin:0;padding-inline-start:12px;border-inline-start:3px solid color-mix(in srgb,CanvasText 25%,transparent)}
        @media (prefers-color-scheme:dark){body{color:CanvasText!important}body *{color:inherit!important;background-color:transparent!important}body a{color:LinkText!important}}
        """

    /// Blocks what the policy above cannot, such as looking up another server's name in advance.
    static func rules(showsImages: Bool) -> String {
        let types = #""document","style-sheet","script","font","raw","svg-document","media","popup""#
        let kinds = showsImages ? #","resource-type":[\#(types)]"# : ""
        let rules = ["^https?:", "^wss?:"].map { #"{"trigger":{"url-filter":"\#($0)"\#(kinds)},"action":{"type":"block"}}"# }
        return "[\(rules.joined(separator: ","))]"
    }
}

struct MailView: View {
    let html: String
    let showsImages: Bool
    let pictures: MailPictures

    @State private var height: CGFloat = 40
    @State private var rules: (list: WKContentRuleList, showsImages: Bool)?

    var body: some View {
        Group {
            if let rules, rules.showsImages == showsImages {
                MailWebView(html: html, showsImages: showsImages, pictures: pictures, rules: rules.list, height: $height)
                    .id(showsImages)
            } else {
                Color.clear
            }
        }
        .frame(height: height)
        .task(id: showsImages) {
            let list = try? await WKContentRuleListStore.default().compileContentRuleList(
                forIdentifier: "mail-\(showsImages)", encodedContentRuleList: MailDocument.rules(showsImages: showsImages)
            )
            rules = list.map { ($0, showsImages) }
        }
    }
}

private struct MailWebView: UIViewRepresentable {
    let html: String
    let showsImages: Bool
    let pictures: MailPictures
    let rules: WKContentRuleList
    @Binding var height: CGFloat
    @Environment(\.openURL) private var openURL

    func makeCoordinator() -> Coordinator { Coordinator(pictures) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = false
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.dataDetectorTypes = []
        configuration.allowsAirPlayForMediaPlayback = false
        configuration.userContentController.add(rules)
        configuration.setURLSchemeHandler(context.coordinator, forURLScheme: "cid")
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        // A preview of a link would load it.
        view.allowsLinkPreview = false
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.alwaysBounceVertical = false
        view.scrollView.showsVerticalScrollIndicator = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        context.coordinator.watch(view)
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        context.coordinator.grow = { [$height] in if abs($height.wrappedValue - $0) > 1 { $height.wrappedValue = $0 } }
        context.coordinator.open = { openURL($0) }
        guard context.coordinator.shown != html else { return }
        context.coordinator.shown = html
        view.loadHTMLString(MailDocument.page(html, showsImages: showsImages), baseURL: nil)
    }

    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) { view.stopLoading() }

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKURLSchemeHandler {
        var shown: String?
        var grow: (CGFloat) -> Void = { _ in }
        var open: (URL) -> Void = { _ in }
        private let pictures: MailPictures
        private var size: NSKeyValueObservation?
        private var loads: [ObjectIdentifier: Task<Void, Never>] = [:]

        init(_ pictures: MailPictures) { self.pictures = pictures }

        func watch(_ view: WKWebView) {
            size = view.scrollView.observe(\.contentSize, options: .new) { [weak self] _, change in
                guard let height = change.newValue?.height, height > 0 else { return }
                Task { @MainActor in self?.grow(height) }
            }
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard let url = action.request.url else { return .cancel }
            if action.navigationType == .linkActivated {
                follow(url)
                return .cancel
            }
            return action.navigationType == .other && url.absoluteString == "about:blank" ? .allow : .cancel
        }

        func webView(
            _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if action.navigationType == .linkActivated, let url = action.request.url { follow(url) }
            return nil
        }

        private func follow(_ url: URL) { if url.opensOutside { open(url) } }

        // MARK: Pictures that came with the e-mail

        func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
            let key = ObjectIdentifier(task)
            let id = task.request.url?.absoluteString.dropFirst("cid:".count).removingPercentEncoding
            guard let id, let picture = pictures.attachments.first(where: { $0.contentId == id }), let url = task.request.url else {
                return task.didFailWithError(URLError(.resourceUnavailable))
            }
            loads[key] = Task {
                do {
                    let data = try await pictures.load(picture)
                    guard loads.removeValue(forKey: key) != nil else { return }
                    task.didReceive(URLResponse(url: url, mimeType: picture.contentType, expectedContentLength: data.count, textEncodingName: nil))
                    task.didReceive(data)
                    task.didFinish()
                } catch {
                    guard loads.removeValue(forKey: key) != nil else { return }
                    task.didFailWithError(error)
                }
            }
        }

        func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) { loads.removeValue(forKey: ObjectIdentifier(task))?.cancel() }
    }
}
