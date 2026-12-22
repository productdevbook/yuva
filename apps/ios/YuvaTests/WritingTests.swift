import Foundation
import Testing
import UIKit
import UniformTypeIdentifiers
@testable import Yuva

private let path = "POST /v1/conversations/a/messages"

@MainActor
struct OutboxTests {
    private let clock = TestClock()

    private func desk() async throws -> Desk {
        let desk = try await Desk(clock: clock.still)
        await desk.answer(path, .init(status: 201, body: Fixture.message("stored")))
        return desk
    }

    private func write(_ text: String, in desk: Desk) { desk.outbox.add(Reply(text: text), to: "a", recipient: "Grace") }

    private func pass(_ seconds: TimeInterval, in outbox: Outbox) {
        clock.advance(seconds)
        outbox.start()
    }

    private func keys(_ desk: Desk) async -> [String] { await desk.yuva.sent(path).map { $0.value(forHTTPHeaderField: "Idempotency-Key")! } }

    @Test func sendsInOrderWithOneKeyForEach() async throws {
        let desk = try await desk()
        desk.outbox.add(Reply(text: " First ", isSigned: false), to: "a", recipient: "Grace", closes: true)
        let mention = Reply.Mention(name: "Linus", members: ["m2"])
        desk.outbox.add(Reply(kind: .note, text: "Second @Linus", mentions: [mention]), to: "a", recipient: "Grace")
        let ids = desk.outbox.items.map(\.id)
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.items.isEmpty })
        #expect(await desk.yuva.bodies(path) == [
            ["kind": "message", "direction": "out", "body": "First", "client_id": .string(ids[0]), "signature": false, "then": .object(["status": "closed"])],
            ["kind": "note", "body": "Second @Linus", "client_id": .string(ids[1]), "mentions": .strings(["m2"])],
        ])
        #expect(await Set(keys(desk)).count == 2)
    }

    @Test func canBeUndoneForSixSeconds() async throws {
        let desk = try await desk()
        write("Hello", in: desk)
        pass(5, in: desk.outbox)
        desk.outbox.edit(desk.outbox.items[0].id)
        #expect(desk.outbox.items.isEmpty && desk.outbox.draft(for: "a").current.text == "Hello")
        pass(5, in: desk.outbox)
        write("Later", in: desk)
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.items.isEmpty })
        #expect(await desk.yuva.bodies(path).map { $0["body"] } == ["Later"])
    }

    @Test func aLostAnswerIsAskedForAgainWithTheSameRequest() async throws {
        let desk = try await desk()
        await desk.yuva.change { $0.lostAnswers = 1 }
        let file = try await desk.outbox.attach(Data("hello".utf8), name: "a \"b\".txt", contentType: "text/plain")
        desk.outbox.add(Reply(text: "Hello", files: [file]), to: "a", recipient: "Grace")
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.isInterrupted })
        #expect(!desk.outbox.canTakeBack(desk.outbox.items[0]))
        desk.outbox.start()
        #expect(await eventually { desk.outbox.items.isEmpty })
        let requests = await desk.yuva.sent(path)
        #expect(requests.count == 2 && requests[0].httpBody == requests[1].httpBody)
        #expect(await Set(keys(desk)).count == 1)
        let body = String(decoding: requests[0].httpBody!, as: UTF8.self)
        #expect(body.contains("filename=\"a 'b'.txt\"\r\nContent-Type: text/plain\r\n\r\nhello\r\n"))
        #expect(!FileManager.default.fileExists(atPath: desk.outbox.url(of: file).path()))
    }

    @Test func waitsWithoutAConnectionAndCanStillBeChanged() async throws {
        let desk = try await desk()
        await desk.yuva.change { $0.offline = true }
        write("Hello", in: desk)
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.isInterrupted && desk.outbox.sending == nil })
        #expect(desk.outbox.items.map(\.state) == [.waiting] && desk.outbox.canTakeBack(desk.outbox.items[0]))
        await desk.yuva.change { $0.offline = false }
        pass(19 * 3600, in: desk.outbox)
        #expect(await eventually { desk.outbox.items.isEmpty && !desk.outbox.isInterrupted })
    }

    @Test func afterTwentyHoursOnlyTheMemberSendsIt() async throws {
        let desk = try await desk()
        await desk.yuva.change { $0.lostAnswers = 1 }
        write("Hello", in: desk)
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.isInterrupted })
        pass(20 * 3600, in: desk.outbox)
        #expect(await eventually { desk.outbox.items[0].state == .expired })
        #expect(await desk.yuva.sent(path).count == 1)
        // It may be stored already, and a new text would be a second message.
        #expect(!desk.outbox.canTakeBack(desk.outbox.items[0]))
        desk.outbox.edit(desk.outbox.items[0].id)
        #expect(desk.outbox.items.count == 1 && desk.outbox.draft(for: "a").isEmpty)
        desk.outbox.sendAgain(desk.outbox.items[0].id)
        #expect(await eventually { desk.outbox.items.isEmpty })
        let bodies = await desk.yuva.bodies(path)
        #expect(bodies.count == 2 && bodies[0]["client_id"] == bodies[1]["client_id"])
        #expect(await Set(keys(desk)).count == 2)
    }

    @Test(arguments: [(409, "email_not_configured"), (409, "idempotency_key_reused"), (413, "too_large")])
    func aRefusalKeepsTheTextAndItsReason(status: Int, code: String) async throws {
        let desk = try await desk()
        await desk.answer(path, .init(status: status, body: #"{"status":\#(status),"code":"\#(code)","detail":"Not like this"}"#))
        write("Hello", in: desk)
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.items[0].state == .refused("Not like this") })
        await desk.answer(path, .init(status: 201, body: Fixture.message("stored")))
        write("Next", in: desk)
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.items.count == 1 })
        desk.outbox.edit(desk.outbox.items[0].id)
        #expect(desk.outbox.items.isEmpty && desk.outbox.draft(for: "a").current.text == "Hello")
    }

    @Test(arguments: [false, true])
    func aRefusalAfterALostAnswerDoesNotAllowANewText(fileIsGone: Bool) async throws {
        let desk = try await desk()
        await desk.yuva.change { $0.lostAnswers = 1 }
        let file = try await desk.outbox.attach(Data("hello".utf8), name: "a.txt", contentType: "text/plain")
        desk.outbox.add(Reply(text: "Hello", files: [file]), to: "a", recipient: "Grace")
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.isInterrupted && desk.outbox.sending == nil })
        if fileIsGone {
            desk.outbox.remove([file])
        } else {
            await desk.answer(path, .init(status: 403, body: #"{"status":403,"code":"forbidden","detail":"No"}"#))
        }
        desk.outbox.start()
        #expect(await eventually { desk.outbox.items[0].state == .refused(fileIsGone ? nil : "No") })
        #expect(!desk.outbox.canTakeBack(desk.outbox.items[0]))
        desk.outbox.edit(desk.outbox.items[0].id)
        #expect(desk.outbox.items.count == 1 && desk.outbox.draft(for: "a").isEmpty)
    }

    @Test func whatIsTakenBackIsSavedAtOnce() async throws {
        let desk = try await desk()
        write("Hello", in: desk)
        desk.outbox.edit(desk.outbox.items[0].id)
        let (accounts, workspace) = desk.restarted()
        #expect(workspace.outbox.items.isEmpty && workspace.outbox.draft(for: "a").current.text == "Hello")
        withExtendedLifetime(accounts) {}
    }

    @Test func aFileStaysWithWhatItWasChosenFor() async throws {
        let desk = try await desk()
        let composer = Composer(timeline: Timeline("a", workspace: desk.workspace))
        composer.reply.text = "Public"
        composer.send()
        composer.kind = .note
        let chosenFor = composer.kind
        desk.outbox.edit(desk.outbox.items[0].id)
        try await composer.attach(Data("secret".utf8), name: "a.txt", type: .plainText, to: chosenFor)
        #expect(composer.reply == Reply(text: "Public"))
        composer.kind = .note
        #expect(composer.reply.files.map(\.name) == ["a.txt"])
    }

    @Test(arguments: [(500, "internal"), (429, "rate_limited"), (409, "idempotency_key_in_use")])
    func aPassingProblemIsNoRefusal(status: Int, code: String) async throws {
        let desk = try await desk()
        await desk.answer(path, .init(status: status, body: #"{"status":\#(status),"code":"\#(code)"}"#))
        write("Hello", in: desk)
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.isInterrupted })
        #expect(desk.outbox.items[0].state == .waiting)
    }

    @Test func survivesTheEndOfTheApp() async throws {
        let desk = try await desk()
        await desk.yuva.change { $0.offline = true }
        let file = try await desk.outbox.attach(Data("hello".utf8), name: "a.txt", contentType: "text/plain")
        desk.outbox.add(Reply(text: "Hello", files: [file]), to: "a", recipient: "Grace")
        desk.outbox.setDraft(Draft(current: Reply(text: "Half a sen")), for: "b")
        desk.accounts.saveDrafts()
        let id = desk.outbox.items[0].id
        let (accounts, workspace) = desk.restarted()
        #expect(workspace.outbox.items.map(\.id) == [id] && workspace.outbox.draft(for: "b").current.text == "Half a sen")
        #expect(try Data(contentsOf: workspace.outbox.url(of: file)) == Data("hello".utf8))
        #expect(accounts.outbox(workspace.account.id)?.unsent == 2)
    }

    @Test func aServerSignOutKeepsItAndTheMembersDeletesIt() async throws {
        let desk = try await desk()
        write("Hello", in: desk)
        await desk.yuva.endGrants(of: "m1")
        await desk.yuva.expireAccess()
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.accounts.items[0].state == .signedOut })
        #expect(desk.outbox.items.count == 1)
        let yuva = desk.yuva
        try await desk.accounts.signIn(at: "support.example.com", deviceName: "iPhone") { try await yuva.approve($0) }
        #expect(await eventually { desk.outbox.items.isEmpty })

        write("Again", in: desk)
        let folder = desk.file.data(of: desk.workspace.account.id)
        #expect(FileManager.default.fileExists(atPath: folder.path()))
        await desk.accounts.signOut(desk.workspace.account.id)
        #expect(desk.outbox.items.isEmpty && !FileManager.default.fileExists(atPath: folder.path()))
    }

    @Test func whatNeverLeftCanBeEditedAfterTwentyHours() async throws {
        let desk = try await desk()
        await desk.yuva.change { $0.offline = true }
        write("Hello", in: desk)
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.isInterrupted && desk.outbox.sending == nil })
        pass(20 * 3600, in: desk.outbox)
        #expect(await eventually { desk.outbox.items[0].state == .expired })
        desk.outbox.edit(desk.outbox.items[0].id)
        #expect(desk.outbox.items.isEmpty && desk.outbox.draft(for: "a").current.text == "Hello")
    }

    @Test func aNoteNeverJoinsTheReplyThatIsTakenBack() async throws {
        let desk = try await desk()
        let composer = Composer(timeline: Timeline("a", workspace: desk.workspace))
        composer.reply.text = "Public"
        composer.send()
        composer.kind = .note
        composer.reply.text = "Secret"
        desk.outbox.edit(desk.outbox.items[0].id)
        #expect(composer.reply == Reply(text: "Public"))
        composer.send()
        #expect(composer.reply == Reply(kind: .note, text: "Secret"))
        pass(6, in: desk.outbox)
        #expect(await eventually { desk.outbox.items.isEmpty })
        #expect(await desk.yuva.bodies(path).map { $0["body"] } == ["Public"])
    }

    @Test func aDraftOfTheServerIsChangedInPlace() async throws {
        let desk = try await desk()
        await desk.answer("PATCH /v1/messages/d", .init(body: Fixture.message("d", body: "New")))
        try await Timeline("a", workspace: desk.workspace).edit(try Fixture.decode(Fixture.message("d")), text: "New")
        #expect(await desk.yuva.bodies("PATCH /v1/messages/d") == [["body": "New"]])
        #expect(await desk.yuva.sent("DELETE /v1/messages/d").isEmpty)
        #expect(desk.outbox.draft(for: "a").isEmpty && desk.outbox.items.isEmpty)
    }

    @Test func filesAreCopiedAndTooLargeOnesRefused() async throws {
        let desk = try await desk()
        let composer = Composer(timeline: Timeline("a", workspace: desk.workspace))
        let source = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).txt")
        try Data("hello".utf8).write(to: source)
        try await composer.attach(contentsOf: source, name: "a.txt", type: .plainText, to: .message)
        #expect(composer.reply.files.map(\.size) == [5] && FileManager.default.fileExists(atPath: source.path()))
        #expect(try Data(contentsOf: desk.outbox.url(of: composer.reply.files[0])) == Data("hello".utf8))
        let handle = try FileHandle(forWritingTo: source)
        try handle.truncate(atOffset: UInt64(Reply.largestFiles))
        try handle.close()
        // The first URL may still remember the size it was asked for.
        let grown = URL(filePath: source.path())
        await #expect(throws: Failure.self) { try await composer.attach(contentsOf: grown, name: "b.txt", type: .plainText, to: .message) }
        #expect(composer.reply.files.count == 1)
    }

    @Test func aFileThatArrivesAfterTheSignOutIsNotKept() async throws {
        let desk = try await desk()
        await desk.accounts.signOut(desk.workspace.account.id)
        await #expect(throws: CancellationError.self) { try await desk.outbox.attach(Data("x".utf8), name: "a", contentType: "text/plain") }
    }

    @Test func aPickedPhotoIsHandedOverAsAFile() async throws {
        let source = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).png")
        try UIGraphicsImageRenderer(size: CGSize(width: 2, height: 2)).pngData { $0.fill(CGRect(x: 0, y: 0, width: 2, height: 2)) }.write(to: source)
        let provider = try #require(NSItemProvider(contentsOf: source))
        let picked: PickedFile = try await withCheckedThrowingContinuation { result in
            _ = provider.loadTransferable(type: PickedFile.self) { result.resume(with: $0) }
        }
        #expect(try Data(contentsOf: picked.url) == Data(contentsOf: source))
        #expect(picked.url.pathExtension == "png")
        picked.delete()
        #expect(!FileManager.default.fileExists(atPath: picked.url.path()))
    }

    @Test func anEventOfTheStoredMessageIsAnAnswerToo() async throws {
        let desk = try await desk()
        write("Hello", in: desk)
        let id = desk.outbox.items[0].id
        desk.workspace.tell(.message(try Fixture.decode(Fixture.message("1", extra: #","client_id":"\#(id)""#))))
        #expect(desk.outbox.items.isEmpty)
    }
}

struct ReplyTests {
    @Test(arguments: [("Ask @Lin", "Lin"), ("@", ""), ("a@example", nil), ("@Linus\nyes", nil), ("Hello", nil)] as [(String, String?)])
    @MainActor func anAtSignAsksForAPerson(text: String, typed: String?) {
        #expect(Composer.mention(in: Reply(kind: .note, text: text)).map(String.init) == typed)
        #expect(Composer.mention(in: Reply(text: text)) == nil)
    }

    @Test func onlyThoseStillNamedAreMentioned() {
        let people = [Reply.Mention(name: "Linus Berg", members: ["m2"]), Reply.Mention(name: "finance", members: ["m3", "m2"])]
        #expect(Reply(kind: .note, text: "@Linus Berg look", mentions: people).mentioned == ["m2"])
        #expect(Reply(kind: .note, text: "@finance", mentions: people).mentioned == ["m2", "m3"])
        #expect(Reply(text: "@finance", mentions: people).mentioned.isEmpty)
    }

    @Test func whatIsTakenBackJoinsWhatWasWrittenSince() {
        #expect(Reply(text: "One").joined(with: Reply(text: "Two")).text == "One\n\nTwo")
        #expect(Reply(text: "One").joined(with: Reply()).text == "One")
    }

    @Test func theOtherKindWaitsUntilItIsWrittenOn() {
        var draft = Draft(current: Reply(text: "One"))
        draft.turn(to: .note)
        #expect(draft.current == Reply(kind: .note, text: "One") && draft.other == nil)
        draft.turn(to: .message)
        #expect(draft.current == Reply() && draft.other == Reply(kind: .note, text: "One"))
        draft.take(back: Reply(text: "Two"))
        draft.turn(to: .note)
        draft.take(back: Reply(text: "Three"))
        #expect(draft.current.text == "Three\n\nTwo" && draft.other == Reply(kind: .note, text: "One"))
        let file = Reply.File(id: "f", name: "a", contentType: "text/plain", size: 1)
        draft.add(file, to: .note)
        #expect(draft.current.files.isEmpty && draft.other?.files == [file])
        draft.finish()
        #expect(draft.current.kind == .note && draft.other == nil)
    }

    @Test(arguments: [(nil, nil, true), ("<p>x</p>", nil, false), ("<p>x</p>", "markdown", true)] as [(String?, String?, Bool)])
    func onlyATextThatIsTheWholeDraftIsEdited(html: String?, format: String?, isEditable: Bool) throws {
        var draft: Message = try Fixture.decode(Fixture.message("d"))
        (draft.draft, draft.html, draft.format) = (true, html, format)
        #expect(draft.isEditable == isEditable)
    }

    @Test func cannedRepliesNameTheCustomer() throws {
        let canned: CannedReply = try Fixture.decode(#"{"id":"1","shortcut":"hi","title":"Hi","body":"Hello {{contact.first_name}}, {{ inbox.name }} {{later.key}}"}"#)
        #expect(canned.text(["contact.first_name": "Grace", "inbox.name": "Support"]) == "Hello Grace, Support {{later.key}}")
    }

    @Test func attributesKeepTheirTypeAndOnlyChangesAreSent() {
        let before: [String: JSONValue] = ["plan": "pro", "seats": .number(3), "beta": true, "old": "x", "raw": .array([])]
        var fields = before.sorted { $0.key < $1.key }.map { AttributeField(key: $0.key, value: $0.value) }
        #expect(AttributeField.changes(fields, from: before).isEmpty)
        fields.removeAll { $0.key == "old" }
        fields[fields.firstIndex { $0.key == "seats" }!].text = "5"
        fields[fields.firstIndex { $0.key == "beta" }!].text = "false"
        fields.append(AttributeField(key: "city"))
        fields[fields.count - 1].text = "Bern"
        #expect(AttributeField.changes(fields, from: before) == ["seats": .number(5), "beta": false, "old": nil, "city": "Bern"])
    }
}

@MainActor
struct CacheTests {
    /// A list and a conversation were opened, then the app was stopped and has no connection.
    private func desk() async throws -> Desk {
        let desk = try await Desk()
        let conversation = Fixture.conversation("a", extra: Fixture.contact + #","last_message":{"id":"1","author_type":"contact","text":"secret"}"#)
        await desk.answer("GET /v1/conversations", Fixture.page([conversation]))
        await desk.answer("GET /v1/conversations/a", .init(body: conversation))
        await desk.answer("GET /v1/conversations/a/messages", Fixture.page([Fixture.message("1", body: "secret")]))
        await ConversationList(workspace: desk.workspace).show(.init())
        await Timeline("a", workspace: desk.workspace).load()
        return desk
    }

    private func shown(_ desk: Desk) async -> (list: ConversationList, timeline: Timeline) {
        await desk.yuva.change { $0.offline = true }
        // Everything asked of the cache before is done when it answers.
        _ = await desk.workspace.cache.position()
        let (accounts, workspace) = desk.restarted()
        defer { withExtendedLifetime(accounts) {} }
        let list = ConversationList(workspace: workspace), timeline = Timeline("a", workspace: workspace)
        await list.show(.init())
        let run = Task { await timeline.run() }
        _ = await eventually { timeline.failure != nil || timeline.state != .loading && timeline.state != .ready }
        run.cancel()
        return (list, timeline)
    }

    @Test func isReadWithoutAConnection() async throws {
        let (list, timeline) = await shown(try await desk())
        #expect(list.items.map(\.id) == ["a"] && list.failure == .offline && list.updatedAt != nil)
        #expect(timeline.messages.map(\.body) == ["secret"] && timeline.failure == .offline && timeline.updatedAt != nil)
    }

    @Test func aRemovedMessageLeavesIt() async throws {
        let desk = try await desk()
        desk.workspace.tell(.message(try Fixture.decode(Fixture.message("1", body: "", extra: #","redacted_at":"2027-01-15T08:00:09Z""#))))
        let (list, timeline) = await shown(desk)
        #expect(list.items.count == 1 && list.items[0].lastMessage == nil)
        #expect(timeline.messages.map(\.body) == [""])
    }

    @Test(arguments: [
        RealtimeEvent.conversationGone("a", deleted: true), .contactDeleted("c1"), .inboxAccess(inbox: "i1", granted: false), .reload,
    ])
    func whatIsGoneLeavesIt(event: RealtimeEvent) async throws {
        let desk = try await desk()
        desk.workspace.tell(event)
        let (list, timeline) = await shown(desk)
        #expect(list.items.isEmpty && timeline.messages.isEmpty && timeline.state == .failed(.offline))
    }

    @Test func theEndOfTheSignInEmptiesIt() async throws {
        let desk = try await desk()
        await desk.yuva.endGrants(of: "m1")
        await desk.yuva.expireAccess()
        await desk.accounts.refresh(desk.workspace.account.id)
        #expect(desk.accounts.items[0].state == .signedOut)
        #expect(!FileManager.default.fileExists(atPath: desk.file.data(of: desk.workspace.account.id).appending(path: "Cache").path()))
    }

    @Test func aFileThatArrivesAfterTheSignOutIsNotKept() async throws {
        let id = UUID().uuidString
        let cache = ConversationCache(folder: .temporaryDirectory.appending(path: id), attachments: AttachmentFiles(account: id))
        let file = Attachment(id: "1", filename: "a.txt", contentType: "text/plain", size: 1, inline: false)
        let message: Message = try Fixture.decode(Fixture.message("1")), conversation: Conversation = try Fixture.decode(Fixture.conversation("a"))
        let url = try await cache.file(file, of: message, in: conversation) { Data("x".utf8) }
        #expect(FileManager.default.fileExists(atPath: url.path()))
        await #expect(throws: CancellationError.self) {
            try await cache.file(file, of: message, in: conversation) {
                cache.close()
                return Data("x".utf8)
            }
        }
        #expect(!FileManager.default.fileExists(atPath: url.path()))
    }

    // The message is one of an earlier page, which is not kept.
    private nonisolated static let removals: [RealtimeEvent] = [
        .message(try! Fixture.decode(Fixture.message("0", body: "", extra: #","redacted_at":"2027-01-15T08:00:09Z""#))),
        .conversationGone("a", deleted: true), .conversationMoved("a"), .contactDeleted("c1"), .inboxAccess(inbox: "i1", granted: false),
        .reload,
    ]

    private let attachment = Attachment(id: "f", filename: "a.txt", contentType: "text/plain", size: 1, inline: false)

    // Of its own: the files of an account are in one place, which other tests empty.
    private func cache() throws -> ConversationCache {
        let id = UUID().uuidString
        let cache = ConversationCache(folder: .temporaryDirectory.appending(path: id), attachments: AttachmentFiles(account: id))
        cache.save(.init(
            conversation: try Fixture.decode(Fixture.conversation("a")), messages: [try Fixture.decode(Fixture.message("1"))], updatedAt: .now
        ))
        return cache
    }

    private func download(_ cache: ConversationCache, _ load: () async throws -> Data) async throws -> URL {
        try await cache.file(
            attachment, of: Fixture.decode(Fixture.message("0")), in: Fixture.decode(Fixture.conversation("a")), load: load
        )
    }

    @Test(arguments: removals) func filesGoWithWhatTheyBelongTo(event: RealtimeEvent) async throws {
        let cache = try cache()
        let url = try await download(cache) { Data("secret".utf8) }
        cache.apply(.conversationGone("b", deleted: true))
        _ = await cache.position()
        #expect(FileManager.default.fileExists(atPath: url.path()))
        cache.apply(event)
        _ = await cache.position()
        #expect(!FileManager.default.fileExists(atPath: url.path()))
    }

    @Test(arguments: removals) func aDownloadThatWasOvertakenAsksTheServerAgain(event: RealtimeEvent) async throws {
        let cache = try cache()
        var asked = 0
        let url = try await download(cache) {
            asked += 1
            if asked == 1 { cache.apply(event) }
            return Data("\(asked)".utf8)
        }
        #expect(asked == 2)
        #expect(try String(contentsOf: url, encoding: .utf8) == "2")
        try? FileManager.default.removeItem(at: url)
        asked = 0
        await #expect(throws: APIError.unreadable(status: 404)) {
            try await download(cache) {
                asked += 1
                guard asked == 1 else { throw APIError.unreadable(status: 404) }
                cache.apply(event)
                return Data("secret".utf8)
            }
        }
        #expect(!FileManager.default.fileExists(atPath: url.path()))
    }

    @Test func nothingStaysLongerThanThirtyDays() async throws {
        let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
        let cache = ConversationCache(folder: folder, attachments: AttachmentFiles(account: "x"))
        cache.save(.init(filter: .init(), items: [], updatedAt: .now))
        #expect(await cache.list(.init()) != nil)
        let later = { ConversationCache(folder: folder, attachments: AttachmentFiles(account: "x"), now: .now.addingTimeInterval($0 * 86_400)) }
        #expect(await later(29).list(.init()) != nil)
        #expect(await later(31).list(.init()) == nil)
    }

    @Test func goesOnAfterTheLastEventThatWasApplied() async throws {
        let desk = try await desk()
        let live = Task { await desk.workspace.stayLive() }
        #expect(await eventually { await desk.yuva.sockets.count == 1 })
        await desk.yuva.sockets[0].push(#"{"type":"ready","last_event_id":41}"#)
        #expect(await eventually { desk.workspace.connection == .live })
        live.cancel()
        await live.value
        let (accounts, workspace) = desk.restarted()
        let again = Task { await workspace.stayLive() }
        defer { again.cancel() }
        #expect(await eventually { await desk.yuva.sockets.count == 2 })
        #expect(await desk.yuva.sent("GET /v1/realtime").last?.url?.query() == "last_event_id=41")
        withExtendedLifetime(accounts) {}
    }
}
