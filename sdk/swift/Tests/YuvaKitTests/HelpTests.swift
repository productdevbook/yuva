import Foundation
import Testing
@testable import YuvaKit

@MainActor
private func until(_ condition: @MainActor () async -> Bool) async -> Bool {
    for _ in 0..<500 {
        if await condition() { return true }
        try? await Task.sleep(for: .milliseconds(20))
    }
    return false
}

private let off = #"{"status":404,"code":"help_off"}"#

private func summary(_ id: String, _ extra: String = "") -> String {
    #"{"id":"\#(id)","number":1,"locale":"en","title":"Reset a password","excerpt":"Open the menu","url":"https://h.example/\#(id)"\#(extra)}"#
}

private func article(_ id: String) -> String {
    #"{"id":"\#(id)","number":1,"locale":"en","fallback":true,"title":"Reset a password","body_html":"<p>Hi</p>","#
        + #""updated_at":"2026-01-01T00:00:00Z","url":"https://h.example/\#(id)","related":[\#(summary("a2"))]}"#
}

private func results(_ items: String...) -> String {
    #"{"items":[\#(items.joined(separator: ","))],"partial":true}"#
}

private let collection =
    #"{"id":"k1","number":1,"icon":"comet","name":"Account","description":"","article_count":2,"url":"https://h.example/k1"}"#

private let center = """
    {"center":{"name":"Acme help","description":"","locale":"en","locales":["en","de"],"default_locale":"en","url":"https://h.example"},\
    "collections":[\(collection),\
    {"id":"k2","number":2,"parent_id":"k1","name":"Sign-in","description":"","article_count":1,"url":"https://h.example/k2"}],\
    "suggested":[],"popular":[\(summary("a1"))]}
    """

private let published = #","help":{"url":"https://h.example","locales":["en"],"default_locale":"en"}"#

private func message(_ body: String, _ cards: String) throws -> YuvaMessage {
    let json = #"{"id":"m1","conversation_id":"c1","direction":"out","author":{"type":"member","name":"Eda"},"#
        + #""body":"\#(body)","attachments":[],"cards":\#(cards),"created_at":"2026-01-01T00:00:00Z"}"#
    return try YuvaJSON.decoder.decode(YuvaMessage.self, from: Data(json.utf8))
}

private let card = #"{"kind":"article","article_id":"a1","locale":"en","title":"Reset","excerpt":"Open","url":"https://h.example/a1"}"#

@Suite @MainActor struct HelpTests {
    private let server = FakeServer()

    private func client() -> YuvaClient { makeClient(server, store: MemoryStore()) }

    private func calls(_ suffix: String) -> [Recorded] { server.requests.filter { $0.path.hasSuffix(suffix) } }

    private func search(_ client: YuvaClient, query: String = "") -> HelpSearch {
        HelpSearch(client: client, query: query, pause: .milliseconds(10), settle: .milliseconds(150))
    }

    @Test func publicReadsNeedNoSession() async throws {
        server.inboxExtra = published
        server.replyHelp("GET ", 200, center)
        server.replyHelp("GET /collections/k1", 200, #"{"collection":\#(collection),"collections":[],"articles":[\#(summary("a1"))]}"#)
        server.replyHelp("GET /articles/a1", 200, article("a1"))
        let client = client()

        #expect(try await client.publicInbox().help?.defaultLocale == "en")
        let help = try await client.help()
        #expect(help.popular.map(\.id) == ["a1"])
        #expect(help.collections.map(\.parentId) == [nil, "k1"])
        #expect(try await client.helpCollection(id: "k1").articles.count == 1)
        let read = try await client.helpArticle(id: "a1", locale: "tr")
        #expect(read.fallback)
        #expect(read.bodyHtml == "<p>Hi</p>")
        #expect(read.related.map(\.id) == ["a2"])

        #expect(server.requests.allSatisfy { $0.bearer == nil && $0.method == "GET" })
        #expect(calls("/help").first?.query["locale"] == Locale.preferredLanguages.first)
        #expect(calls("/articles/a1").first?.query["locale"] == "tr")
    }

    @Test func theRowNeedsAPublishedCenterAndNoSection() async throws {
        let model = ConversationsModel(client: client())
        server.acceptsMessages = true
        await model.load()
        #expect(!model.showsHelp(in: nil))

        server.inboxExtra = published
        let offering = ConversationsModel(client: client())
        await offering.load()
        #expect(offering.showsHelp(in: nil))
        #expect(!offering.showsHelp(in: .messages))
        #expect(!offering.showsHelp(in: .feedback))
    }

    @Test func aCenterThatIsOffFailsAndTheRowGoesAway() async throws {
        server.acceptsMessages = true
        server.inboxExtra = published
        server.replyHelp("GET ", 404, off)
        let client = client()
        let list = ConversationsModel(client: client)
        await list.load()
        let listening = Task { await list.listen() }
        defer { listening.cancel() }
        try await Task.sleep(for: .milliseconds(100))

        server.inboxExtra = ""
        let home = HelpLoader(client: client) { try await $0.help() }
        await home.load()
        #expect(home.notice == .failed)
        #expect(await until { !list.showsHelp(in: nil) })
    }

    @Test func aCenterThatIsOffStartsNoSession() async {
        server.replyHelp("GET ", 404, off)
        let home = HelpLoader(client: client()) { try await $0.help() }
        await home.load()
        #expect(home.notice == .failed)
        #expect(!server.requests.contains { $0.path == "/client/v1/session" })
    }

    @Test func aFailureCanBeRetriedAndAMissingArticleIsGone() async {
        let client = client()
        server.setOffline(true)
        let loader = HelpLoader(client: client) { try await $0.helpArticle(id: "a1") }
        #expect(loader.notice == .loading)
        await loader.load()
        #expect(loader.notice == .failed)

        server.setOffline(false)
        await loader.load()
        #expect(loader.notice == .gone)

        server.replyHelp("GET /articles/a1", 200, article("a1"))
        await loader.load()
        #expect(loader.notice == nil)
        #expect(loader.value?.title == "Reset a password")
    }

    @Test func typingSearchesAndIsCountedOnceAfterAPause() async {
        server.replyHelp("GET /search", 200, results(summary("a1")))
        let search = search(client())
        for text in ["p", "pa", "pas", "pass"] {
            search.query = text
            search.changed()
        }
        #expect(await until { search.results != nil })
        #expect(await until { calls("/search").contains { $0.query["final"] == "true" } })
        await search.submit()

        #expect(calls("/search").map { $0.query["q"] } == ["pass", "pass"])
        #expect(calls("/search").map { $0.query["final"] } == [nil, "true"])
        #expect(search.results?.partial == true)

        search.query = "p"
        search.changed()
        #expect(!search.active)
        #expect(search.results == nil)
    }

    @Test func enterCountsAtOnceAndOpeningAResultSendsOnlyTheClick() async {
        server.replyHelp("GET /search", 200, results(summary("a1")))
        server.replyHelp("POST /searches/click", 204)
        let search = search(client(), query: "pass")
        await search.submit()
        #expect(calls("/search").map { $0.query["final"] } == ["true"])

        let query = search.opened(search.results!.items[0].article)
        #expect(query == "pass")
        #expect(await until { calls("/click").count == 1 })
        #expect(calls("/click").first?.body == ["q": "pass", "locale": "en", "article_id": "a1"])
        #expect(calls("/search").count == 1)
    }

    @Test func openingAResultBeforeThePauseCountsTheSearch() async throws {
        server.replyHelp("GET /search", 200, results(summary("a1")))
        server.replyHelp("POST /searches/click", 204)
        let search = HelpSearch(client: client(), pause: .milliseconds(10), settle: .milliseconds(600))
        search.query = "pass"
        search.changed()
        #expect(await until { search.results != nil })
        _ = search.opened(search.results!.items[0].article)
        #expect(await until { calls("/click").count == 1 })
        try await Task.sleep(for: .milliseconds(800))
        #expect(calls("/search").map { $0.query["final"] } == [nil, "true"])
    }

    @Test(arguments: ["query_empty", "rate_limited", "locale_not_offered"])
    func searchRefusalsShowNoError(_ code: String) async {
        server.replyHelp("GET /search", code == "rate_limited" ? 429 : 400, #"{"status":400,"code":"\#(code)"}"#)
        let search = search(client(), query: "??")
        await search.submit()
        #expect(!search.failed)
        #expect(search.results?.items.isEmpty == true)
    }

    @Test func aSearchWithoutANetworkCanBeRetried() async {
        server.replyHelp("GET /search", 200, results())
        server.setOffline(true)
        let search = search(client(), query: "pass")
        await search.submit()
        #expect(search.failed)
        server.setOffline(false)
        await search.submit()
        #expect(!search.failed)
        #expect(search.results?.items.isEmpty == true)
    }

    @Test func aChangedAnswerSendsThePreviousOne() async throws {
        server.replyHelp("GET /articles/a1", 200, article("a1"))
        server.replyHelp("POST /articles/a1/reactions", 204)
        let client = client()
        let read = try await client.helpArticle(id: "a1")
        let verdict = HelpVerdict(client: client, article: read, search: "pass")
        await verdict.rate(.up)
        await verdict.rate(.up)
        #expect(calls("/reactions").map(\.body) == [["rating": "up", "locale": "en", "search": "pass"]])

        let reopened = HelpVerdict(client: client, article: read, search: nil)
        await reopened.load()
        #expect(reopened.given == .up)
        await reopened.rate(.down)
        #expect(calls("/reactions").last?.body == ["rating": "down", "previous": "up", "locale": "en"])

        server.setOffline(true)
        await reopened.rate(.up)
        #expect(reopened.given == .down)
    }

    @Test func messageUsFromAnArticleCarriesItOnce() async throws {
        server.acceptsMessages = true
        let client = client()
        let model = ThreadModel(client: client, conversationId: nil, helpArticleId: "a1")
        await model.load()
        #expect(await model.send("still stuck", uploads: []) == nil)
        #expect(await until { await model.syncOutbox(); return model.conversationId != nil })
        #expect(await model.send("hello?", uploads: []) == nil)
        #expect(await until { server.accepted.count == 2 })

        let sent = server.requests.filter { $0.method == "POST" && $0.path.hasPrefix("/client/v1/conversations") }
        #expect(sent.map { $0.body["help_article_id"] } == ["a1", nil])

        _ = try await client.startConversation(body: "hi", helpArticleId: "a2")
        #expect(server.requests.last?.body["help_article_id"] == "a2")
    }

    @Test func leavingWithoutSendingForgetsTheArticle() async throws {
        server.acceptsMessages = true
        let client = client()
        let left = ThreadModel(client: client, conversationId: nil, helpArticleId: "a1")
        left.keepDraft("half", now: true)
        #expect(await until { await client.outbox.draft() == "half" })

        let plain = ThreadModel(client: client, conversationId: nil)
        #expect(await plain.send("hi", uploads: []) == nil)
        #expect(await until { server.accepted.count == 1 })
        #expect(server.requests.last { $0.method == "POST" }?.body["help_article_id"] == nil)
    }

    @Test func cardsReplaceTheLinesThatRepeatThem() throws {
        let sent = try message(#"Try this:\n\nReset - https://h.example/a1"#, "[\(card)]")
        #expect(sent.cards.map(\.articleId) == ["a1"])
        #expect(sent.bodyWithoutCards == "Try this:")
        #expect(sent.body.hasSuffix("https://h.example/a1"))
        #expect(try message("Reset - https://h.example/a1", "[\(card)]").bodyWithoutCards == "")
        #expect(try message(#"See Reset - https://h.example/a1\nok\n"#, "[\(card)]").bodyWithoutCards == "See Reset - https://h.example/a1\nok\n")
        #expect(try message("Reset - https://h.example/a1", "[]").bodyWithoutCards == "Reset - https://h.example/a1")
    }

    @Test func cardsDecodeTolerantlyAndOpenInTheAppOnlyWhenItCan() throws {
        let video = #"{"kind":"video","title":"Tour","url":"https://h.example/v"}"#
        let cards = try message("hi", #"[{"kind":"article"},\#(video),\#(card)]"#).cards
        #expect(cards.map(\.kind) == [.unknown, .article])
        #expect(try message("hi", "null").cards.isEmpty)
        #expect(try message("hi", #""soon""#).cards.isEmpty)

        func inbox(_ extra: String) throws -> YuvaInbox {
            try YuvaJSON.decoder.decode(YuvaInbox.self, from: Data(
                #"{"id":"i1","name":"Acme","branding":{},"default_locale":"en","timezone":"UTC","mode":"live","open_now":true\#(extra)}"#.utf8))
        }
        #expect(cards.map { $0.opensInApp(try? inbox(published)) } == [false, true])
        #expect(cards.map { $0.opensInApp(try? inbox("")) } == [false, false])
    }

    @Test func highlightsAreUTF16Offsets() throws {
        let found = try YuvaJSON.decoder.decode(YuvaHelpSearchResults.self, from: Data(
            results(summary("a1", #","highlights":[{"field":"title","start":3,"end":8},{"field":"body","start":0,"end":1}]"#)).utf8))
        #expect(found.items[0].highlights.map(\.field) == [.title, .unknown])
        let marked = HelpHighlighter.marked("👋 reset it", found.items[0].highlights, .title)
        let words = marked.runs.filter { $0.backgroundColor != nil }.map { String(marked[$0.range].characters) }
        #expect(words == ["reset"])
        let beyond = [YuvaHelpHighlight(field: .title, start: 2, end: 99)]
        #expect(HelpHighlighter.marked("hi", beyond, .title).runs.allSatisfy { $0.backgroundColor == nil })
    }

    @Test func articlesRunNoScriptsAndOpenOnlyWebMailAndPhoneLinks() {
        let view = ContentWebView.make()
        #expect(!view.configuration.defaultWebpagePreferences.allowsContentJavaScript)
        #expect(!view.configuration.websiteDataStore.isPersistent)

        let page = HTMLPage.document("<p>Hi</p>", locale: "ar\"><script>", link: "#000000", darkLink: "#ffffff")
        #expect(page.contains(#"<html lang="arscript" dir="#))
        #expect(HTMLPage.document("", locale: "ar", link: "", darkLink: "").contains(#"<html lang="ar" dir="rtl">"#))
        for url in ["https://a.example", "http://a.example", "mailto:a@example.com", "tel:1"] {
            #expect(HTMLPage.opens(URL(string: url)))
        }
        for url in ["javascript:alert(1)", "file:///etc/passwd", "acme://x", "data:text/html,x"] {
            #expect(!HTMLPage.opens(URL(string: url)))
        }
    }

    @Test func everyLocaleHasEveryHelpString() throws {
        let catalog = URL(filePath: #filePath).deletingLastPathComponent()
            .appending(path: "../../Sources/YuvaKit/Resources/Localizable.xcstrings").standardizedFileURL
        let root = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: catalog)) as? [String: Any])
        let strings = try #require(root["strings"] as? [String: [String: Any]])
        let help = strings.filter { $0.key.hasPrefix("help.") }
        #expect(help.count == 14)
        for (key, entry) in help {
            #expect((entry["localizations"] as? [String: Any])?.count == 47, "\(key)")
        }
    }
}
