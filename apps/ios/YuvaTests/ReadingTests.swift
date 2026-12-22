import Foundation
import Testing
import WebKit
@testable import Yuva

struct DecodingTests {
    @Test func valuesOfALaterServerDoNotFailAPage() throws {
        let odd = Fixture.conversation("a", status: "parked", extra: #","channel_kind":"fax","something":1"#)
        let page = try Fixture.decode(#"{"items":[\#(odd),{"id":"broken"}],"next_cursor":"n"}"#, as: Page<Conversation>.self)
        #expect(page.items.map(\.id) == ["a"])
        #expect(page.items[0].status == .unknown && page.items[0].channelKind == .unknown)
        #expect(page.nextCursor == "n")
    }

    @Test(arguments: ["2026-12-22T14:14:39.653123456Z", "2026-12-22T14:14:39.6Z", "2026-12-22T14:14:39Z", "2026-12-22T17:14:39+03:00"])
    func dates(text: String) throws {
        let date = try #require(ServerDate.parse(text))
        #expect(abs(date.timeIntervalSince1970 - 1797948879) < 1)
    }

    @Test func keysOfFreeDataStayAsTheyAre() throws {
        struct Holder: Decodable { let attributes: [String: JSONValue] }
        let holder = try Fixture.decode(#"{"attributes":{"plan_name":"pro","seats":3,"nested":{"a_b":true}}}"#, as: Holder.self)
        #expect(holder.attributes == ["plan_name": "pro", "seats": .number(3), "nested": .object(["a_b": true])])
    }

    @Test func theAgentIsKnownFromTheAuthor() throws {
        let message: Message = try Fixture.decode(
            #"{"id":"m","conversation_id":"a","kind":"message","direction":"out","author":{"type":"bot","ai":true},"body":"","attachments":[],"draft":false,"created_at":"2026-12-22T14:14:39Z"}"#
        )
        #expect(message.author.ai == true)
        let conversation: Conversation = try Fixture.decode(Fixture.conversation("a", extra: #","ai":{"state":"handling","since":"2026-12-22T14:14:39Z"}"#))
        #expect(conversation.ai?.state == .handling)
    }
}

struct CustomerContentTests {
    @Test func aMailPageLoadsNothingFromElsewhereUntilAsked() {
        let page = MailDocument.page("<p>Hi</p>", showsImages: false)
        #expect(page.contains("default-src 'none'"))
        #expect(page.contains("img-src cid: data:\""))
        #expect(!page.contains("script-src"))
        #expect(page.range(of: "Content-Security-Policy")!.lowerBound < page.range(of: "<p>Hi</p>")!.lowerBound)
        #expect(MailDocument.page("", showsImages: true).contains("img-src cid: data: https: http:\""))
    }

    @MainActor @Test(arguments: [false, true]) func theBlockRulesAreValid(showsImages: Bool) async throws {
        let store = try #require(WKContentRuleListStore.default())
        _ = try await store.compileContentRuleList(forIdentifier: "test-\(showsImages)", encodedContentRuleList: MailDocument.rules(showsImages: showsImages))
        try await store.removeContentRuleList(forIdentifier: "test-\(showsImages)")
    }

    @Test(arguments: [
        ("../../secret.txt", "-..-secret.txt"), ("a/b\\c:d.pdf", "a-b-c-d.pdf"), ("...", "file"), ("", "file"), ("invoice.pdf", "invoice.pdf"),
    ])
    func fileNamesStayInTheirFolder(name: String, safe: String) { #expect(AttachmentFiles.safe(name) == safe) }

    @Test func onlyOrdinaryLinksAreActive() {
        let links = "See https://example.com/a and mail a@example.com, not ftp://example.com or shortcuts://run".linked.runs.compactMap(\.link?.scheme)
        #expect(Set(links) == ["https", "mailto"])
    }

    @Test func pagesAndDrawingsAreNotOpenedInTheApp() throws {
        func opens(_ type: String) throws -> Bool {
            try Fixture.decode(#"{"id":"1","filename":"f","content_type":"\#(type)","size":1,"inline":false}"#, as: Yuva.Attachment.self).opensInApp
        }
        #expect(try opens("application/pdf") && opens("image/png"))
        #expect(try !opens("text/html") && !opens("image/svg+xml") && !opens("application/octet-stream"))
    }
}

struct TimelineRowTests {
    @Test func groupsWhatOnePersonWroteInARow() throws {
        let messages: [Message] = try [
            Fixture.message("1", at: 0), Fixture.message("2", at: 60), Fixture.message("3", at: 1000), Fixture.message("4", at: 90_000),
        ].map { try Fixture.decode($0) }
        let calendar = Calendar(identifier: .gregorian)
        let rows = TimelineRow.rows(messages, calendar: calendar)
        let groups = rows.compactMap { row -> [Bool]? in if case .message(_, let starts, let ends) = row { [starts, ends] } else { nil } }
        #expect(groups == [[true, false], [false, true], [true, true], [true, true]])
        #expect(rows.count == 6)
    }
}

@MainActor
struct ConversationListTests {
    @Test func pagesWithoutRepeatingAndKeepsWhatWasLoaded() async throws {
        let desk = try await Desk()
        let list = ConversationList(workspace: desk.workspace)
        await desk.answer("GET /v1/conversations", Fixture.page([Fixture.conversation("a", extra: Fixture.contact)], next: "n"))
        await list.show(.init())
        await desk.answer("GET /v1/conversations", Fixture.page([Fixture.conversation("a"), Fixture.conversation("b")]))
        await list.loadMore()
        #expect(list.items.map(\.id) == ["a", "b"])
        #expect(list.nextCursor == nil)
        let queries = await desk.yuva.requests.filter { $0.url!.path() == "/v1/conversations" }.map { FakeYuva.items($0.url!.query(percentEncoded: true)!) }
        #expect(queries[0]["assignee"] == "me" && queries[0]["status"] == "open" && queries[1]["cursor"] == "n")
    }

    @Test func whatNoLongerBelongsInAViewLeavesIt() async throws {
        let desk = try await Desk()
        let list = ConversationList(workspace: desk.workspace)
        let items = ["a", "b", "c"].map { Fixture.conversation($0, inbox: $0 == "c" ? "i2" : "i1", extra: Fixture.contact) }
        await desk.answer("GET /v1/conversations", Fixture.page(items))
        await list.show(.init())
        list.apply(.conversation(try Fixture.decode(Fixture.conversation("a", status: "closed", updated: 5))))
        #expect(list.items.map(\.id) == ["b", "c"])
        list.apply(.inboxAccess(inbox: "i2", granted: false))
        #expect(list.items.map(\.id) == ["b"])
        list.apply(.read(ConversationRead(conversationId: "b", unread: false)))
        #expect(list.items[0].unread == false)
        list.apply(.conversation(try Fixture.decode(Fixture.conversation("b", updated: 5))))
        #expect(list.items[0].contact?.name == "Grace")
    }

    @Test func offlineKeepsTheListAndSaysSo() async throws {
        let desk = try await Desk()
        let list = ConversationList(workspace: desk.workspace)
        await desk.answer("GET /v1/conversations", Fixture.page([Fixture.conversation("a")]))
        await list.show(.init())
        await desk.yuva.change { $0.offline = true }
        await list.load()
        #expect(list.items.count == 1 && list.failure == .offline && list.updatedAt != nil)
    }

    @Test func whatFailedLoadsAgainWhenTheConnectionIsBack() async throws {
        let desk = try await Desk()
        let list = ConversationList(workspace: desk.workspace)
        await desk.yuva.change { $0.offline = true }
        await list.show(.init())
        #expect(list.failure == .offline)
        await desk.yuva.change { $0.offline = false }
        await desk.answer("GET /v1/conversations", Fixture.page([Fixture.conversation("a")]))
        list.apply(.ready(1))
        #expect(await eventually { list.failure == nil && list.items.count == 1 })
    }

    @Test func aSearchLooksInEveryView() {
        var filter = ConversationList.Filter(view: .closed, inboxID: "i1")
        #expect(filter.query["status"] == "closed")
        filter.search = "refund"
        #expect(filter.query["status"] == nil && filter.query["q"] == "refund" && filter.query["inbox_id"] == "i1")
    }
}

@MainActor
struct TimelineTests {
    private func open(_ desk: Desk, messages: [String]) async -> Timeline {
        await desk.answer("GET /v1/conversations/a", .init(body: Fixture.conversation("a")))
        await desk.answer("GET /v1/conversations/a/messages", Fixture.page(messages))
        await desk.answer("GET /v1/contacts/c1", .init(body: #"{"id":"c1","name":"Grace","emails":["grace@example.com"]}"#))
        let timeline = Timeline("a", workspace: desk.workspace)
        await timeline.load()
        return timeline
    }

    @Test func showsTheNewestLastAndMarksItRead() async throws {
        let desk = try await Desk()
        let timeline = await open(desk, messages: [Fixture.message("2", at: 2), Fixture.message("1", at: 1)])
        #expect(timeline.messages.map(\.id) == ["1", "2"] && timeline.contact?.name == "Grace")
        await desk.answer("POST /v1/conversations/a/read", .init(body: #"{"conversation_id":"a","member_id":"m1","unread":false}"#))
        await timeline.markRead()
        await timeline.markRead()
        #expect(await desk.yuva.bodies("POST /v1/conversations/a/read") == [["message_id": "2"]])
    }

    @Test func followsNewChangedAndRemovedMessages() async throws {
        let desk = try await Desk()
        let timeline = await open(desk, messages: [Fixture.message("1", at: 1, body: "secret")])
        await timeline.apply(.message(try Fixture.decode(Fixture.message("2", at: 2))))
        await timeline.apply(.message(try Fixture.decode(Fixture.message("x", in: "b", at: 3))))
        await timeline.apply(.message(try Fixture.decode(Fixture.message("1", at: 1, body: "", extra: #","redacted_at":"2027-01-15T08:00:09Z""#))))
        #expect(timeline.messages.map(\.id) == ["1", "2"])
        #expect(timeline.messages[0].redactedAt != nil && timeline.messages[0].body.isEmpty)
    }

    @Test func aGoneConversationLeavesNothingOnScreen() async throws {
        let desk = try await Desk()
        let timeline = await open(desk, messages: [Fixture.message("1")])
        await desk.answer("GET /v1/conversations/a", .init(status: 404, body: #"{"status":404,"code":"not_found","merged_into_id":"b"}"#))
        await timeline.apply(.conversationGone("a", deleted: true))
        #expect(timeline.state == .gone(mergedInto: "b"))
        #expect(timeline.messages.isEmpty && timeline.conversation == nil)
    }

    @Test func losingTheInboxClosesTheConversation() async throws {
        let desk = try await Desk()
        let timeline = await open(desk, messages: [Fixture.message("1")])
        await desk.answer("GET /v1/conversations/a", .init(status: 404, body: #"{"status":404,"code":"not_found"}"#))
        await timeline.apply(.inboxAccess(inbox: "i1", granted: false))
        #expect(timeline.state == .gone(mergedInto: nil))
    }

    private nonisolated static let removals = [
        RealtimeEvent.conversationGone("a", deleted: true), .conversationMoved("a"), .contactDeleted("c1"),
        .inboxAccess(inbox: "i1", granted: false),
    ]

    private func showsNothing(_ timeline: Timeline) async -> Bool {
        let kept = await timeline.workspace.cache.thread("a")
        return timeline.messages.isEmpty && timeline.conversation == nil && timeline.contact == nil && timeline.earlier == nil && kept == nil
    }

    @Test(arguments: removals) func whatIsTakenAwayLeavesTheScreenBeforeTheServerIsAsked(event: RealtimeEvent) async throws {
        let desk = try await Desk()
        let timeline = await open(desk, messages: [Fixture.message("1", body: "secret")])
        #expect(await timeline.workspace.cache.thread("a") != nil)
        await desk.yuva.change { $0.offline = true }
        await timeline.apply(event)
        #expect(timeline.state == .failed(.offline))
        #expect(await showsNothing(timeline))
        await desk.yuva.change { $0.offline = false }
        await timeline.apply(.ready(1))
        #expect(timeline.state == .ready && timeline.messages.map(\.id) == ["1"])
    }

    @Test(arguments: removals) func anAnswerFromBeforeARemovalIsNotShown(event: RealtimeEvent) async throws {
        let desk = try await Desk()
        let timeline = await open(desk, messages: [])
        let path = "/v1/conversations/a/messages"
        await desk.answer("GET \(path)", Fixture.page([Fixture.message("2", at: 2, body: "secret")], next: "n"))
        await timeline.load()
        let gate = await desk.yuva.hold(path), asked = await desk.yuva.count(path)
        let load = Task { await timeline.load() }, earlier = Task { await timeline.loadEarlier() }
        while await desk.yuva.count(path) < asked + 2 { await Task.yield() }
        await desk.yuva.change { $0.offline = true }
        await timeline.apply(event)
        await gate.open()
        await load.value
        await earlier.value
        #expect(timeline.state == .failed(.offline))
        #expect(await showsNothing(timeline))
    }

    @Test func gettingTheInboxKeepsTheConversationOnScreen() async throws {
        let desk = try await Desk()
        let timeline = await open(desk, messages: [Fixture.message("1")])
        await desk.yuva.change { $0.offline = true }
        await timeline.apply(.inboxAccess(inbox: "i1", granted: true))
        #expect(timeline.state == .ready && timeline.failure == .offline && timeline.messages.count == 1)
    }

    @Test(arguments: [(#"{"access":"read"}"#, false), (#"{"access":"send"}"#, true), ("null", true)])
    func onlyWhoMayWriteCanSendEditOrRetry(mailbox: String, isWritable: Bool) async throws {
        let desk = try await Desk()
        let timeline = await open(desk, messages: [Fixture.message("1")])
        #expect(!timeline.isWritable)
        for path in ["members", "teams", "labels"] { await desk.answer("GET /v1/\(path)", Fixture.page([])) }
        await desk.answer("GET /v1/inboxes", Fixture.page([#"{"id":"i1","name":"Support","mailbox":\#(mailbox)}"#]))
        await desk.workspace.loadDirectory()
        #expect(timeline.isWritable == isWritable)
        Composer(timeline: timeline).reply = Reply(text: "One")
        Composer(timeline: timeline).send()
        #expect(desk.outbox.items.map(desk.workspace.canWrite) == [isWritable])
        await desk.answer("GET /v1/inboxes", Fixture.page([]))
        await desk.workspace.loadDirectory()
        #expect(!timeline.isWritable && desk.outbox.items.map(desk.workspace.canWrite) == [false])
    }
}

@MainActor
struct LiveTests {
    private func connections(_ desk: Desk) async -> [[String: String]] {
        await desk.yuva.requests.filter { $0.url!.path() == "/v1/realtime" }.map { FakeYuva.items($0.url!.query(percentEncoded: true) ?? "") }
    }

    @Test func reconnectsWhereItStoppedAndWithANewToken() async throws {
        let desk = try await Desk()
        desk.workspace.view("a")
        let live = Task { await desk.workspace.stayLive() }
        defer { live.cancel() }
        #expect(await eventually { await desk.yuva.sockets.count == 1 })
        let first = await desk.yuva.sockets[0]
        first.push(#"{"type":"ready","last_event_id":41}"#)
        first.push(Fixture.event("message.created", id: 42, Fixture.message("1")))
        first.push(Fixture.event("viewing", #"{"member_id":"m9","conversation_id":"a","viewing":true}"#))
        #expect(await eventually { desk.workspace.connection == .live && first.sent.count == 1 })
        #expect(first.sent == [#"{"type":"viewing","conversation_id":"a"}"#])

        await desk.yuva.expireAccess()
        first.drop()
        #expect(await eventually { await desk.yuva.sockets.count == 2 })
        #expect(await connections(desk).last == ["last_event_id": "42"])
        #expect(await desk.yuva.forms("/oauth/token").count == 2)
        let second = await desk.yuva.sockets[1]
        second.push(#"{"type":"ready","last_event_id":42}"#)
        #expect(await eventually { second.sent == [#"{"type":"viewing","conversation_id":"a"}"#] })
    }

    @Test func missedEventsLoadEverythingAgain() async throws {
        let desk = try await Desk()
        let events = desk.workspace.events()
        let live = Task { await desk.workspace.stayLive() }
        defer { live.cancel() }
        #expect(await eventually { await desk.yuva.sockets.count == 1 })
        let socket = await desk.yuva.sockets[0]
        socket.push(#"{"type":"resync_required"}"#)
        var reloads = 0
        for await event in events { if case .reload = event { reloads += 1; break } }
        #expect(reloads == 1)
    }

    @Test func leavingSaysThatNothingIsViewed() async throws {
        let desk = try await Desk()
        let live = Task { await desk.workspace.stayLive() }
        #expect(await eventually { await desk.yuva.sockets.count == 1 })
        let socket = await desk.yuva.sockets[0]
        live.cancel()
        await live.value
        #expect(socket.sent == [#"{"type":"viewing","conversation_id":null}"#])
        #expect(await desk.yuva.sockets.count == 1)
    }

    @Test func aRevokedSignInStopsTheConnection() async throws {
        let desk = try await Desk()
        await desk.yuva.endGrants(of: "m1")
        await desk.workspace.stayLive()
        #expect(desk.accounts.items.first?.state == .signedOut)
    }

    @Test func viewersAndTypistsComeAndGo() async throws {
        let desk = try await Desk()
        let live = Task { await desk.workspace.stayLive() }
        defer { live.cancel() }
        #expect(await eventually { await desk.yuva.sockets.count == 1 })
        let socket = await desk.yuva.sockets[0]
        socket.push(Fixture.event("typing", #"{"conversation_id":"a","typing":true,"author":{"type":"contact","contact_id":"c1"}}"#))
        #expect(await eventually { desk.workspace.typists(in: "a").count == 1 })
        socket.push(Fixture.event("message.created", id: 2, Fixture.message("1")))
        #expect(await eventually { desk.workspace.typists(in: "a").isEmpty })
    }
}
