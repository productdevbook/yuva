import Foundation
import Testing
@testable import YuvaKit

private let feed = "GET /client/v1/channels/pk/whats-new"

private func day(_ ago: Double) -> String { Date().addingTimeInterval(-ago * 86_400).formatted(.iso8601) }

private func entry(_ id: String, _ published: String, _ extra: String = "") -> String {
    #"{"id":"\#(id)","number":1,"locale":"en","fallback":false,"title":"Faster search","excerpt":"Twice as fast","html":"<p>Hi</p>","#
        + #""labels":["new","sparkling"],"published_at":"\#(published)","url":"https://n.example/\#(id)"\#(extra)}"#
}

private func page(_ items: [String], cursor: String? = nil) -> String {
    let next = cursor.map { #","next_cursor":"\#($0)""# } ?? ""
    return #"{"changelog":{"name":"News","description":"","locale":"en","locales":["en"],"default_locale":"en","url":"https://n.example"},"#
        + #""items":[\#(items.joined(separator: ","))]\#(next)}"#
}

private func offered(_ latest: String) -> String {
    #","whats_new":{"url":"https://n.example","locales":["en"],"default_locale":"en","latest_published_at":"\#(latest)"}"#
}

@MainActor
@Suite struct WhatsNewTests {
    private let server = FakeServer()
    private let root = URL.temporaryDirectory.appending(path: "yuva-tests-" + UUID().uuidString)

    private func client(_ store: MemoryStore = MemoryStore()) -> YuvaClient { makeClient(server, store: store, root: root) }

    private var feeds: [Recorded] { server.requests.filter { $0.path.hasSuffix("/whats-new") } }

    @Test func theEntriesNeedNoSessionAndDecodeTolerantly() async throws {
        server.reply(feed, 200, page([entry("e1", day(1), #","image":{"url":"https://n.example/a.png"}"#)], cursor: "n"))
        let news = try await client().whatsNew(locale: "de", cursor: "c", limit: 5)
        #expect(news.items[0].labels == [.new])
        #expect(news.items[0].image?.width == nil)
        #expect(news.nextCursor == "n")
        #expect(feeds[0].query == ["locale": "de", "cursor": "c", "limit": "5"])
        #expect(server.requests.count == 1 && feeds[0].bearer == nil)
    }

    @Test func theFirstRunCountsThirtyDays() async throws {
        server.inboxExtra = offered(day(1))
        server.reply(feed, 200, page([entry("e1", day(1)), entry("e2", day(29)), entry("e3", day(31))]))
        let client = client()
        try await client.start()
        await client.unread.refresh()
        #expect(client.unread.whatsNew == 2)
        #expect(client.unread.messages == 0)
        let asked = feeds.count
        await client.unread.refresh()
        #expect(feeds.count == asked)
    }

    @Test func nothingNewerAsksForNoFeed() async throws {
        server.inboxExtra = offered(day(40))
        let client = client()
        try await client.start()
        await client.unread.refresh()
        #expect(client.unread.whatsNew == 0)
        #expect(feeds.isEmpty)
    }

    @Test func openingMarksTheNewestSeenAndKeepsTheDots() async throws {
        let newest = day(1)
        server.inboxExtra = offered(newest)
        server.reply(feed, 200, page([entry("e1", newest), entry("e2", day(2))]))
        let client = client()
        try await client.start()
        await client.unread.refresh()
        #expect(client.unread.whatsNew == 2)

        let model = WhatsNewModel(client: client)
        await model.load()
        #expect(client.unread.whatsNew == 0)
        #expect(model.items.map(model.isUnread) == [true, true])
        model.open(model.items[0])
        #expect(model.items.map(model.isUnread) == [false, true])
        #expect(WhatsNewModel(client: client).isUnread(model.items[1]) == false)
    }

    @Test func theMarkKeepsTheMicroseconds() throws {
        let mark = client().whatsNewMark
        for number in 0..<1000 {
            let text = "2026-12-01T10:20:30." + String(format: "%06d", number * 997 + 1) + "Z"
            let entry = try YuvaJSON.decoder.decode(YuvaWhatsNewEntry.self, from: Data(entry("e1", text).utf8))
            mark.seen = entry.publishedAt
            #expect(mark.since == entry.publishedAt)
        }
    }

    @Test func theMarkSurvivesSignOutAndCountsOnlyNewerEntries() async throws {
        let old = day(3)
        server.reply(feed, 200, page([entry("e1", old)]))
        server.inboxExtra = offered(old)
        let client = client()
        try await client.start()
        await WhatsNewModel(client: client).load()
        await client.signOut()
        #expect(client.unread.whatsNew == 0)

        server.inboxExtra = offered(day(1))
        server.reply(feed, 200, page([entry("e2", day(1)), entry("e1", old)]))
        try await client.start()
        await client.unread.refresh()
        #expect(client.unread.whatsNew == 1)
    }

    @Test func anInboxUpdateCountsAndMovesTheRow() async throws {
        let client = client()
        let list = ConversationsModel(client: client)
        list.session = try await client.start()
        #expect(list.pages(in: nil).isEmpty)
        server.reply(feed, 200, page([entry("e1", day(1))]))
        let listening = Task { await list.listen() }
        #expect(await subscribed(client))
        let frame = { (extra: String) in
            Data((#"{"type":"inbox.updated","data":{"id":"i1","name":"Acme","branding":{},"default_locale":"en","timezone":"UTC","#
                + #""mode":"live","open_now":true\#(extra)}}"#).utf8)
        }
        _ = await client.handle(frame(offered(day(1)) + #","roadmap":{"url":"https://r.example","suggestions":"open"}"#))
        #expect(await until { list.pages(in: nil) == [.whatsNew, .roadmap] && client.unread.whatsNew == 1 })
        #expect(list.pages(in: .messages).isEmpty)
        _ = await client.handle(frame(""))
        #expect(await until { list.pages(in: nil).isEmpty && client.unread.whatsNew == 0 })
        listening.cancel()
    }

    @Test func moreEntriesLoadAndAFailureCanBeRetried() async {
        server.reply(feed, 200, page([entry("e1", day(1))], cursor: "n"))
        let model = WhatsNewModel(client: client())
        await model.load()
        server.reply(feed, 500)
        await model.loadMore()
        #expect(model.moreFailed && model.canLoadMore)
        server.reply(feed, 200, page([entry("e1", day(1)), entry("e2", day(2))]))
        await model.loadMore()
        #expect(model.items.map(\.id) == ["e1", "e2"])
        #expect(!model.canLoadMore && !model.moreFailed)
        #expect(feeds.last?.query["cursor"] == "n")
    }

    @Test func offEmptyAndFailedAreStatesOfTheirOwn() async throws {
        server.reply(feed, 404, #"{"status":404,"code":"whats_new_off"}"#)
        let client = client()
        try await client.start()
        let model = WhatsNewModel(client: client)
        let before = server.requests.count
        await model.load()
        #expect(model.notice == .off)
        #expect(server.requests.dropFirst(before).contains { $0.path == "/client/v1/session" })
        server.reply(feed, 500)
        await model.load()
        #expect(model.notice == .failed)
        server.reply(feed, 200, page([]))
        await model.load()
        #expect(model.notice == .off)
    }

    @Test func aFailedCountKeepsTheNumber() async throws {
        server.inboxExtra = offered(day(2))
        server.reply(feed, 200, page([entry("e1", day(2))]))
        let client = client()
        try await client.start()
        await client.unread.refresh()
        server.inboxExtra = offered(day(1))
        server.reply(feed, 500)
        try await client.refreshSession()
        await client.unread.refresh()
        #expect(client.unread.whatsNew == 1)
    }

    @Test func everyLocaleHasEveryString() throws {
        let catalog = URL(filePath: #filePath).deletingLastPathComponent()
            .appending(path: "../../Sources/YuvaKit/Resources/Localizable.xcstrings").standardizedFileURL
        let root = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: catalog)) as? [String: Any])
        let strings = try #require(root["strings"] as? [String: [String: Any]])
        for (prefix, count) in [("whatsNew.", 7), ("roadmap.", 31)] {
            let found = strings.filter { $0.key.hasPrefix(prefix) }
            #expect(found.count == count)
            for (key, entry) in found {
                let values = (entry["localizations"] as? [String: [String: [String: String]]] ?? [:]).values
                    .compactMap { $0["stringUnit"]?["value"] }
                #expect(values.count == 47 && !values.contains(""), "\(key)")
                #expect(Set(values.map { $0.contains("%@") }).count == 1, "\(key)")
            }
        }
    }
}
