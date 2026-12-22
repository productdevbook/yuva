import CryptoKit
import Foundation
import Testing
import UserNotifications
@testable import Yuva

/// The file the server's own test opens.
private struct PushFixture: Decodable {
    let key: Data
    let deviceId: String
    let payload: String

    static func load() throws -> PushFixture {
        let file = URL(filePath: #filePath).appending(path: "../../../../api/internal/api/testdata/device_push.json").standardizedFileURL
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(PushFixture.self, from: Data(contentsOf: file))
    }
}

private func arrived(_ payload: String, for device: String) -> UNMutableNotificationContent {
    let content = UNMutableNotificationContent()
    content.body = "fallback"
    content.userInfo = ["y": payload, "d": device]
    return content
}

private func sealed(_ message: [String: JSONValue], _ key: Data, for device: String) throws -> String {
    let box = try AES.GCM.seal(
        APIRequest.encoded(message)!, using: SymmetricKey(data: key), authenticating: Data(device.utf8)
    )
    return box.combined!.base64EncodedString()
}

struct PushDevicesTests {
    private let devices = PushDevices(devices: MemoryStore(), badges: MemoryStore())

    private func add(_ id: String, _ key: Data, of account: String = "a") throws {
        try devices.devices.set(PushDevice(account: account, key: key), for: id)
    }

    @Test func showsWhatTheServerSealed() throws {
        let fixture = try PushFixture.load()
        try add(fixture.deviceId, fixture.key)
        let shown = devices.shown(arrived(fixture.payload, for: fixture.deviceId))
        #expect(shown.title == "Support · Ayşe Yılmaz")
        #expect(shown.body == "Merhaba 👋 <my> order & the \"blue\" one\nis late")
        #expect(shown.badge == 7)
        #expect(shown.threadIdentifier == "conversation-0199a3f0-7c1e-7b4a-9d2e-3f1c2b4a5d6e")
        #expect(shown.categoryIdentifier == PushMessage.replyCategory)
        let push = try #require(PushEnvelope(shown.userInfo))
        let opened = try devices.open(push)
        #expect(opened.account == "a")
        #expect(opened.message.conversationId == "0199a3f0-7c1e-7b4a-9d2e-3f1c2b4a5d6e")
    }

    @Test func showsTheFallbackForWhatDoesNotOpen() throws {
        let fixture = try PushFixture.load()
        try add(fixture.deviceId, fixture.key)
        try add("other", fixture.key)
        try add("changed", Data(repeating: 1, count: 32))
        let cases = [
            (fixture.payload, "unknown"), (fixture.payload, "other"), (fixture.payload, "changed"), ("", fixture.deviceId),
            ("not base64", fixture.deviceId), (String(fixture.payload.dropLast(8)), fixture.deviceId),
            (try sealed(["unexpected": true], fixture.key, for: fixture.deviceId), fixture.deviceId),
        ]
        for (payload, device) in cases {
            let shown = devices.shown(arrived(payload, for: device))
            #expect(shown.title == "" && shown.body == "fallback" && shown.badge == nil && shown.categoryIdentifier == "")
        }
        #expect(devices.total == 0)
    }

    @Test func theBadgeCountsEveryWorkspace() throws {
        let key = Data(repeating: 2, count: 32)
        try add("one", key, of: "a")
        try add("two", key, of: "b")
        func push(_ badge: Int, _ device: String) throws -> NSNumber? {
            devices.shown(arrived(try sealed(["title": "t", "body": "b", "badge": .number(Double(badge))], key, for: device), for: device)).badge
        }
        #expect(try push(3, "one") == 3)
        #expect(try push(2, "two") == 5)
        #expect(try push(0, "one") == 2)
    }

    @Test func onlyWhatACustomerWroteTakesAReply() throws {
        func takesReply(_ event: String, _ conversation: String?) -> Bool {
            PushMessage(title: "", body: "", event: event, tag: nil, badge: nil, conversationId: conversation).takesReply
        }
        #expect(takesReply("new_live_conversation", "c"))
        #expect(!takesReply("new_live_conversation", nil))
        for event in ["mentioned", "followed_activity", "assigned_to_me", "reply_failed", "test", "of_a_later_server"] {
            #expect(!takesReply(event, "c"))
        }
    }

    @Test func readsTheEnvironmentFromTheProfile() {
        func profile(_ value: String) -> Data {
            Data([0x30, 0x82, 0xff]) + Data("<key>aps-environment</key>\n\t<string>\(value)</string><key>x</key><string>development</string>".utf8)
        }
        #expect(PushEnvironment(profile: profile("development")) == .sandbox)
        #expect(PushEnvironment(profile: profile("production")) == .production)
        #expect(PushEnvironment(profile: nil) == .production)
    }
}

@MainActor
private final class FakeSystem {
    var permission = SystemNotifications.Permission.allowed
    var asked = 0
    var isRegistered = false
    var badge = 0
    var shown: [UNNotificationRequest] = []
    var beforeShowing: () async -> Void = {}

    var center: SystemNotifications {
        SystemNotifications(
            permission: { self.permission },
            ask: { self.asked += 1; self.permission = .allowed },
            register: { self.isRegistered = true },
            unregister: { self.isRegistered = false },
            show: {
                await self.beforeShowing()
                self.shown.append($0)
            },
            remove: { matches in self.shown.removeAll { matches($0.identifier, $0.content.userInfo) } },
            setBadge: { self.badge = $0 }
        )
    }
}

@MainActor
struct PushesTests {
    private let system = FakeSystem()
    private let devices = PushDevices(devices: MemoryStore(), badges: MemoryStore())
    private let defaults = UserDefaults(suiteName: UUID().uuidString)!
    private let token = Data([0x0a, 0xff])
    private let posted = "POST /v1/me/devices"
    private let messages = "POST /v1/conversations/c/messages"
    private let first = "https://support.example.com#m1"
    private let second = "https://support.example.com#m2"

    private func pushes(_ accounts: Accounts, patience: Duration = .seconds(60)) -> Pushes {
        Pushes(accounts: accounts, .init(
            center: system.center, devices: devices, defaults: defaults, environment: .sandbox, patience: patience
        ))
    }

    private func registered(_ desk: Desk, patience: Duration = .seconds(60)) async -> Pushes {
        let pushes = pushes(desk.accounts, patience: patience)
        await pushes.update()
        pushes.received(token)
        #expect(await eventually { desk.accounts.items.allSatisfy { pushes.registrations[$0.id] == .registered } })
        return pushes
    }

    private func push(_ event: String = "message_in_my_conversation", to device: String = "device-m1") throws -> PushEnvelope {
        let key = try #require(try devices.devices.value(PushDevice.self, for: device)).key
        let message: [String: JSONValue] = ["title": "Support · Grace", "body": "Hi", "event": .string(event), "conversation_id": "c"]
        return try #require(PushEnvelope(["y": sealed(message, key, for: device), "d": device]))
    }

    @Test func everyWorkspaceGetsItsOwnKey() async throws {
        let desk = try await Desk(members: ["m1", "m2"])
        _ = await registered(desk)
        #expect(system.isRegistered)
        let bodies = await desk.yuva.bodies(posted)
        #expect(bodies.count == 2)
        for body in bodies {
            #expect(body["platform"] == "ios" && body["environment"] == "sandbox" && body["token"] == "0aff")
            #expect(body["app_id"] == "com.useyuva.app")
        }
        let saved = Dictionary(uniqueKeysWithValues: devices.all().map { ($0.id, $0.device) })
        #expect(saved.mapValues(\.account) == ["device-m1": first, "device-m2": second])
        #expect(saved.values.allSatisfy { $0.key.count == 32 })
        #expect(Set(bodies.map { $0["key"] }) == Set(saved.values.map { .string($0.key.base64EncodedString()) }))
        #expect(saved["device-m1"]?.key != saved["device-m2"]?.key)
        #expect(system.badge == 3)
    }

    @Test func openingTheAppAgainRegistersWithTheSameKey() async throws {
        let desk = try await Desk()
        _ = await registered(desk)
        _ = pushes(desk.restarted().accounts)
        let pushes = await registered(desk)
        pushes.received(token)
        #expect(await eventually { await desk.yuva.sent(posted).count == 3 })
        #expect(await Set(desk.yuva.bodies(posted).map { $0["key"] }).count == 1)
    }

    @Test func signingOutForgetsTheKeyAndWhatWasShown() async throws {
        let desk = try await Desk(members: ["m1", "m2"])
        let pushes = await registered(desk)
        for device in ["device-m1", "device-m2"] {
            await system.center.show(UNNotificationRequest(identifier: device, content: arrived("", for: device), trigger: nil))
        }
        await desk.accounts.signOut(first)
        #expect(devices.all().map(\.id) == ["device-m2"])
        #expect(system.shown.map(\.identifier) == ["device-m2"])
        #expect(system.isRegistered)
        await desk.accounts.signOut(second)
        #expect(devices.all().isEmpty)
        #expect(!system.isRegistered)
        #expect(system.badge == 0)
        #expect(pushes.registrations.isEmpty)
    }

    @Test func signingOutAlsoTakesWhatCameUnderAnEarlierId() async throws {
        let desk = try await Desk()
        let pushes = await registered(desk)
        let earlier = try push()
        await system.center.show(UNNotificationRequest(identifier: "earlier", content: arrived("", for: "device-m1"), trigger: nil))
        await desk.answer(posted, .init(status: 201, body: #"{"id":"device-new"}"#))
        pushes.received(token)
        #expect(await eventually { devices.all().contains { $0.id == "device-new" } })
        pushes.open(earlier, nil)
        #expect(pushes.route == .init(account: first, conversation: "c"))
        await desk.accounts.signOut(first)
        #expect(system.shown.isEmpty)
        #expect(devices.all().isEmpty)
    }

    @Test func aKeyThatCannotBeDeletedOpensNothingAndGoesLater() async throws {
        let desk = try await Desk()
        let pushes = await registered(desk)
        let push = try push()
        (devices.devices as? MemoryStore)?.refuseDeletes(1)
        await desk.accounts.signOut(first)
        #expect(try devices.devices.keys() == ["device-m1"])
        #expect(throws: (any Error).self) { try devices.open(push) }
        await pushes.update()
        #expect(try devices.devices.keys().isEmpty)
    }

    @Test func theBadgeAlsoCountsAWorkspaceWithoutPush() async throws {
        let desk = try await Desk(members: ["m1", "m2"])
        await desk.answer(posted, .init(status: 404, body: #"{"status":404,"code":"push_disabled","detail":"off"}"#))
        let pushes = pushes(desk.accounts)
        await pushes.update()
        let unread = desk.accounts.unread, others = desk.accounts.account(first)?.unread ?? 0
        #expect(unread > 0 && others > 0 && system.badge == unread)
        let key = Data(repeating: 3, count: 32)
        try devices.devices.set(PushDevice(account: second, key: key), for: "two")
        let push = try sealed(["title": "t", "body": "b", "badge": .number(9)], key, for: "two")
        #expect(devices.shown(arrived(push, for: "two")).badge == NSNumber(value: others + 9))
    }

    @Test func theServerEndingTheSignInForgetsTheKey() async throws {
        let desk = try await Desk()
        let pushes = await registered(desk)
        await desk.yuva.endGrants(of: "m1")
        await desk.accounts.refreshAll()
        #expect(devices.all().isEmpty)
        #expect(pushes.registrations.isEmpty)
    }

    @Test func aLateAnswerDoesNotBringASignedOutDeviceBack() async throws {
        let desk = try await Desk(members: ["m1", "m2"])
        let pushes = pushes(desk.accounts)
        await desk.yuva.expireAccess()
        let gate = await desk.yuva.hold("/oauth/token")
        pushes.received(token)
        while await desk.yuva.count("/oauth/token") < 3 { await Task.yield() }
        let signOut = Task { await desk.accounts.signOut(first) }
        while desk.accounts.account(first) != nil { await Task.yield() }
        await gate.open()
        await signOut.value
        #expect(await eventually { pushes.registrations[second] == .registered })
        #expect(devices.all().map(\.id) == ["device-m2"])
    }

    @Test func keysWithoutAWorkspaceAreDeleted() async throws {
        let desk = try await Desk()
        try devices.devices.set(PushDevice(account: "gone", key: Data()), for: "old")
        _ = pushes(desk.accounts)
        #expect(devices.all().isEmpty)
    }

    @Test func aServerWithoutPushIsNotAFailure() async throws {
        let desk = try await Desk()
        await desk.answer(posted, .init(status: 404, body: #"{"status":404,"code":"push_disabled","detail":"off"}"#))
        let pushes = pushes(desk.accounts)
        pushes.received(token)
        #expect(await eventually { pushes.registrations[first] == .notOffered })
        await desk.answer(posted, .init(status: 503, body: ""))
        pushes.received(token)
        #expect(await eventually { pushes.registrations[first] == .failed })
    }

    @Test func theReasonIsShownOnceAfterTheFirstSignIn() async throws {
        system.permission = .notAsked
        let yuva = FakeYuva()
        let file = AccountFile(folder: .temporaryDirectory.appending(path: UUID().uuidString))
        let accounts = Accounts(.init(transport: yuva, tokens: MemoryStore(), revocations: MemoryStore(), file: file))
        let pushes = pushes(accounts)
        await pushes.update()
        #expect(!pushes.hasToExplain)
        try await accounts.signIn(at: "support.example.com", deviceName: "iPhone") { try await yuva.approve($0) }
        #expect(pushes.hasToExplain)
        #expect(system.asked == 0 && !system.isRegistered)
        pushes.explained()
        #expect(!pushes.hasToExplain)
        #expect(!self.pushes(accounts).hasToExplain)
        await pushes.ask()
        #expect(system.asked == 1 && system.isRegistered)
    }

    @Test func aTapLeadsToTheConversationInItsWorkspace() async throws {
        let desk = try await Desk(members: ["m1", "m2"])
        let pushes = await registered(desk)
        let push = try push(to: "device-m2")
        pushes.open(push, nil)
        #expect(pushes.route == .init(account: second, conversation: "c"))
        pushes.open(PushEnvelope(["y": "unreadable", "d": "device-m1"]), nil)
        #expect(pushes.route == .init(account: first))
        #expect(pushes.announces(push))
        pushes.shown = .init(account: second, conversation: "c")
        #expect(!pushes.announces(push))
        #expect(pushes.announces(try self.push(to: "device-m1")))
    }

    @Test func aQuickReplyIsSentOnce() async throws {
        let desk = try await Desk()
        let pushes = await registered(desk)
        await desk.answer(messages, .init(status: 201, body: Fixture.message("r", in: "c")))
        await desk.yuva.change { $0.lostAnswers = 1 }
        await pushes.reply(" On its way ", to: try push())
        let sent = await desk.yuva.sent(messages)
        #expect(sent.count == 2)
        #expect(Set(sent.map { $0.value(forHTTPHeaderField: "Idempotency-Key") }).count == 1)
        #expect(sent.first?.value(forHTTPHeaderField: "Idempotency-Key")?.isEmpty == false)
        let body = await desk.yuva.bodies(messages).first
        #expect(body?["body"] == "On its way" && body?["kind"] == "message" && body?["direction"] == "out")
        #expect(desk.outbox.items.isEmpty)
        #expect(system.shown.isEmpty)
    }

    @Test func aQuickReplyThatCannotLeaveKeepsItsText() async throws {
        let desk = try await Desk(clock: TestClock().still)
        let pushes = await registered(desk, patience: .milliseconds(400))
        await desk.answer(messages, .init(status: 201, body: Fixture.message("r", in: "c")))
        await desk.yuva.change { $0.offline = true }
        await pushes.reply("On its way", to: try push())
        let notice = try #require(system.shown.first?.content)
        #expect(notice.body == "On its way" && notice.subtitle == "Support · Grace" && !notice.title.isEmpty)
        #expect(notice.userInfo as? [String: String] == ["account": first, "conversation": "c"])
        #expect(desk.outbox.items.map(\.reply.text) == ["On its way"])
        await desk.yuva.change { $0.offline = false }
        desk.outbox.start()
        #expect(await eventually { desk.outbox.items.isEmpty })
        #expect(system.shown.isEmpty)
    }

    @Test func aQuickReplySentWhileItsNoticeAppearsLeavesNoNotice() async throws {
        let desk = try await Desk(clock: TestClock().still)
        let pushes = await registered(desk, patience: .milliseconds(400))
        await desk.answer(messages, .init(status: 201, body: Fixture.message("r", in: "c")))
        await desk.yuva.change { $0.offline = true }
        system.beforeShowing = {
            await desk.yuva.change { $0.offline = false }
            desk.outbox.start()
            #expect(await eventually { desk.outbox.items.isEmpty })
        }
        await pushes.reply("On its way", to: try push())
        #expect(desk.outbox.items.isEmpty && system.shown.isEmpty)
    }

    @Test func aRefusedQuickReplyKeepsItsText() async throws {
        let desk = try await Desk()
        let pushes = await registered(desk)
        await desk.answer(messages, .init(status: 422, body: #"{"status":422,"code":"no","detail":"The contact is blocked."}"#))
        await pushes.reply("On its way", to: try push())
        #expect(system.shown.first?.content.body == "On its way")
        #expect(desk.outbox.items.first?.state == .refused("The contact is blocked."))
    }

    @Test func aQuickReplyWhoseKeyIsGoneKeepsItsText() async throws {
        let desk = try await Desk()
        let pushes = await registered(desk)
        let push = try push()
        devices.remove("device-m1")
        await pushes.reply("On its way", to: push)
        #expect(system.shown.first?.content.body == "On its way")
    }

    @Test func aQuickReplyOfARemovedMemberKeepsItsText() async throws {
        let desk = try await Desk()
        let pushes = await registered(desk)
        await desk.answer(messages, .init(status: 403, body: #"{"status":403,"code":"not_a_member","detail":"no"}"#))
        await pushes.reply("On its way", to: try push())
        #expect(desk.accounts.items.isEmpty)
        let notice = try #require(system.shown.first?.content)
        #expect(notice.body == "On its way" && notice.subtitle.isEmpty && notice.userInfo.isEmpty)
    }

    @Test func signingOutLeavesNoNoticeOfAWaitingReply() async throws {
        let desk = try await Desk(clock: TestClock().still)
        let pushes = await registered(desk)
        await desk.yuva.change { $0.offline = true }
        let push = try push()
        let reply = Task { await pushes.reply("On its way", to: push) }
        #expect(await eventually { !desk.outbox.items.isEmpty })
        await desk.accounts.signOut(first)
        await reply.value
        #expect(system.shown.isEmpty)
    }

    @Test func theOtherMemberOfAWorkspaceGetsThePushesAfterASignOut() async throws {
        let desk = try await Desk()
        let yuva = desk.yuva
        await yuva.change { $0.members.append(.init(workspace: "w1", id: "m3", name: "Acme")) }
        try await desk.accounts.signIn(at: "support.example.com", deviceName: "iPhone") { try await yuva.approve($0, member: "m3") }
        let other = try #require(desk.accounts.items.last?.id)
        let pushes = pushes(desk.accounts)
        await pushes.update()
        pushes.received(token)
        #expect(await eventually { pushes.registrations == [first: .taken, other: .registered] })
        await desk.accounts.signOut(other)
        #expect(await eventually { pushes.registrations == [first: .registered] })
        #expect(await yuva.sent(posted).count == 3)
    }
}
