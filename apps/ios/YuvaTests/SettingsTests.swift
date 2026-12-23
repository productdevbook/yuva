import Foundation
import Testing
import UIKit
@testable import Yuva

@MainActor
struct SettingsTests {
    private func person(name: String = "Ada", _ more: String = "") -> FakeYuva.Answer {
        .init(body: #"""
            {"person":{"id":"p1","email":"ada@example.com","name":"\#(name)","locale":"en"\#(more)},
            "memberships":[{"workspace":{"id":"w1","name":"Acme"},"member_id":"m1","role":"owner","unread":3}]}
            """#)
    }

    private static let events = """
        "events":{"new_live_conversation":{"push":true,"email":false},"mentioned":{"push":true,"email":true},"from_the_future":{"push":true,"email":false}},
        "defaults":{"new_live_conversation":{"push":true,"email":false},"mentioned":{"push":true,"email":true}},
        "email_delay_minutes":15,"follow_on_reply":true,"follow_on_mention":true
        """

    private func notifications(inboxes: String = "") -> FakeYuva.Answer { .init(body: "{\(Self.events),\"inboxes\":[\(inboxes)]}") }

    private static let refusal = FakeYuva.Answer(status: 422, body: #"{"status":422,"code":"validation","detail":"Not like this."}"#)
    private static let nothing = FakeYuva.Answer(status: 204, body: "")

    private func opened(_ desk: Desk) async -> MemberSettings {
        await desk.answer("GET /v1/me", person())
        await desk.answer("GET /v1/me/notifications", notifications())
        let settings = MemberSettings(workspace: desk.workspace)
        await settings.loadPerson()
        await settings.loadNotifications()
        return settings
    }

    private func refused(_ change: () async throws -> Void) async -> Failure? {
        do {
            try await change()
            return nil
        } catch {
            return Failure(error)
        }
    }

    // MARK: The person

    @Test func theNameIsSavedAndShownInTheListOfWorkspaces() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.answer("PATCH /v1/me", person(name: "Ada Lovelace"))
        try await settings.setName("  Ada Lovelace ")
        #expect(await desk.yuva.bodies("PATCH /v1/me") == [["name": "Ada Lovelace"]])
        #expect(settings.person.value?.name == "Ada Lovelace")
        #expect(desk.accounts.items[0].personName == "Ada Lovelace")
    }

    @Test func aRefusedChangeGoesBackWithTheReason() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.answer("PATCH /v1/me", Self.refusal)
        let gate = await desk.yuva.hold("/v1/me")
        let change = Task { await refused { try await settings.setName("Grace") } }
        #expect(await eventually { settings.person.value?.name == "Grace" })
        await gate.open()
        #expect(await change.value == .refused("Not like this."))
        #expect(settings.person.value?.name == "Ada")
        #expect(desk.accounts.items[0].personName == "Ada")
    }

    @Test func withoutAConnectionNothingChanges() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.yuva.change { $0.offline = true }
        #expect(await refused { try await settings.setAway() } == .offline)
        #expect(await refused { try await settings.setFollowOnReply(false) } == .offline)
        #expect(settings.person.value?.availability == nil)
        #expect(settings.notifications.value?.followOnReply == true)
    }

    @Test func awayAndPauseSendWhenTheyEnd() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        let end = Date(timeIntervalSince1970: 1_800_003_600)
        await desk.answer("PATCH /v1/me", person())
        try await settings.setAway(until: end)
        try await settings.setAway()
        try await settings.setAvailable()
        try await settings.pause(until: end)
        try await settings.pause(until: nil)
        #expect(await desk.yuva.bodies("PATCH /v1/me") == [
            ["availability": "away", "availability_until": .date(end)],
            ["availability": "away", "availability_until": .null],
            ["availability": "auto"],
            ["notifications_paused_until": .date(end)],
            ["notifications_paused_until": .null],
        ])
    }

    private static let zoned = #","time_zone":"Europe/Berlin","quiet_hours":{"days":[1,2],"start":"22:00","end":"08:00"}"#

    @Test func theFirstQuietHoursBringTheTimeZoneOfTheDevice() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.answer("PATCH /v1/me", person(Self.zoned))
        try await settings.setQuietHours(true)
        #expect(settings.person.value?.timeZone == "Europe/Berlin")
        try await settings.setQuietHours(false)
        #expect(await desk.yuva.bodies("PATCH /v1/me") == [
            ["quiet_hours": .quietHours(.usual), "time_zone": .string(TimeZone.current.identifier)], ["quiet_hours": .null],
        ])
    }

    @Test func quietHoursKeepWhatWasChangedElsewhere() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.answer("GET /v1/me", person(Self.zoned))
        await desk.answer("PATCH /v1/me", person(Self.zoned))
        try await settings.changeQuietHours { $0.start = "23:00" }
        try await settings.setQuietHours(true)
        #expect(await desk.yuva.bodies("PATCH /v1/me") == [
            ["quiet_hours": .quietHours(QuietHours(days: [1, 2], start: "23:00", end: "08:00"))],
            ["quiet_hours": .quietHours(QuietHours(days: [1, 2], start: "22:00", end: "08:00"))],
        ])
    }

    @Test func timesOfDayAreTheSameInEveryTimeZone() {
        for time in ["00:00", "02:30", "22:05"] { #expect(ClockTime.text(ClockTime.date(time)) == time) }
        #expect(ClockTime.date("02:30") == Date(timeIntervalSinceReferenceDate: 9000))
    }

    @Test func todayEndsTodayAlsoWhenItIsLonger() throws {
        var berlin = Calendar(identifier: .gregorian)
        berlin.timeZone = try #require(TimeZone(identifier: "Europe/Berlin"))
        let morning = try #require(ServerDate.parse("2026-10-24T22:10:00Z"))
        #expect(StatusView.end(of: morning, berlin) == ServerDate.parse("2026-10-25T22:59:00Z"))
    }

    @Test func aPictureIsSentAsASquare() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.answer("PUT /v1/me/avatar", person(#","avatar_url":"/v1/people/p1/avatar?v=2""#))
        await desk.answer("GET /v1/people/p1/avatar", .init(body: "picture"))
        let wide = UIGraphicsImageRenderer(size: CGSize(width: 900, height: 300)).pngData { $0.fill(CGRect(x: 0, y: 0, width: 900, height: 300)) }
        let jpeg = try #require(await ProfilePicture.jpeg(from: wide))
        #expect(UIImage(data: jpeg)?.size == CGSize(width: 512, height: 512))
        #expect(await ProfilePicture.jpeg(from: Data("no picture".utf8)) == nil)

        try await settings.setPicture(jpeg)
        let sent = try #require(await desk.yuva.sent("PUT /v1/me/avatar").first)
        #expect(sent.value(forHTTPHeaderField: "Content-Type")?.hasPrefix("multipart/form-data; boundary=") == true)
        #expect(sent.httpBody?.range(of: jpeg) != nil)
        await settings.loadPicture()
        #expect(settings.picture == Data("picture".utf8))
        #expect(await desk.yuva.sent("GET /v1/people/p1/avatar").first?.url?.query() == "v=2")
    }

    @Test func aPictureComesOnlyFromTheServerItself() {
        #expect(APIRequest.picture("https://example.net/v1/people/p1/avatar") == nil)
        #expect(APIRequest.picture("//example.net/v1/people/p1/avatar") == nil)
    }

    // MARK: Notifications

    @Test func oneEventIsSentAloneAndTheOthersStay() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.answer("PATCH /v1/me/notifications", Self.refusal)
        #expect(await refused { try await settings.set(.nothing, for: .mentioned) } == .refused("Not like this."))
        #expect(settings.notifications.value?.events["mentioned"] == .init(push: true, email: true))
        #expect(settings.notifications.value?.events["from_the_future"] == .init(push: true, email: false))
        #expect(await desk.yuva.bodies("PATCH /v1/me/notifications") == [
            ["events": .object(["mentioned": .object(["push": false, "email": false])])],
        ])
    }

    @Test func theChoicesOfAnInboxAreSentTogetherAndDeletedWithTheLast() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.answer("PUT /v1/me/notifications/inboxes/i1", .init(body: "{}"))
        await desk.answer("DELETE /v1/me/notifications/inboxes/i1", Self.nothing)
        let push = NotificationChannels(push: true, email: false)
        func stored(_ events: String) async {
            await desk.answer("GET /v1/me/notifications", notifications(inboxes: #"{"inbox_id":"i1","events":{\#(events)}}"#))
        }
        try await settings.set(push, for: .mentioned, in: "i1")
        // As it was changed in the panel meanwhile.
        await stored(#""mentioned":{"push":true,"email":false},"sla_warning":{"push":true,"email":false}"#)
        try await settings.set(.nothing, for: .ratedBad, in: "i1")
        await stored(#""mentioned":{"push":true,"email":false},"rated_bad":{"push":false,"email":false}"#)
        try await settings.set(nil, for: .mentioned, in: "i1")
        #expect(settings.notifications.value?.override("i1") == ["rated_bad": .nothing])
        await stored(#""rated_bad":{"push":false,"email":false}"#)
        try await settings.set(nil, for: .ratedBad, in: "i1")
        #expect(settings.notifications.value?.override("i1") == [:])
        let sent = await desk.yuva.bodies("PUT /v1/me/notifications/inboxes/i1")
        #expect(sent == [
            ["events": .events(["mentioned": push])], ["events": .events(["mentioned": push, "sla_warning": push, "rated_bad": .nothing])],
            ["events": .events(["rated_bad": .nothing])],
        ])
        #expect(await desk.yuva.sent("DELETE /v1/me/notifications/inboxes/i1").count == 1)
    }

    @Test func resettingAnInboxThatIsLostIsNoSuccess() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        let inbox = #"{"inbox_id":"i1","events":{"mentioned":{"push":true,"email":false}}}"#
        await desk.answer("GET /v1/me/notifications", notifications(inboxes: inbox))
        await settings.loadNotifications()
        let gone = FakeYuva.Answer(status: 404, body: #"{"status":404,"code":"not_found","detail":"no such inbox"}"#)
        await desk.answer("DELETE /v1/me/notifications/inboxes/i1", gone)
        await desk.answer("DELETE /v1/me/signatures/i1", gone)
        await desk.answer("GET /v1/me/signatures", Fixture.page([#"{"inbox_id":"i1","body":"Ada","html":"","text":"Ada"}"#]))
        await settings.loadSignatures()

        await desk.answer("GET /v1/inboxes", Fixture.page([]))
        #expect(await refused { try await settings.resetEvents(in: "i1") } == .notFound)
        #expect(await refused { try await settings.setSignature(nil, in: "i1") } == .notFound)
        #expect(settings.notifications.value?.override("i1").count == 1)

        await desk.answer("GET /v1/inboxes", Fixture.page([#"{"id":"i1","name":"Support"}"#]))
        try await settings.resetEvents(in: "i1")
        #expect(settings.notifications.value?.override("i1") == [:])
    }

    @Test func anInboxListsOnlyWhatHappensInIt() throws {
        let live: Inbox = try Fixture.decode(#"{"id":"i1","name":"Chat","mode":"live"}"#)
        let mail: Inbox = try Fixture.decode(#"{"id":"i2","name":"Mail","mode":"async"}"#)
        #expect(!NotificationEvent.all(in: live).contains(.newAsyncConversation))
        #expect(!NotificationEvent.all(in: mail).contains(.newLiveConversation))
    }

    // MARK: Devices and apps

    private static let phone = #"{"id":"d1","platform":"ios","app_id":"a","name":"iPhone","current":true,"created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z","last_success_at":"2026-12-02T10:00:00Z","last_failure_at":"2026-12-03T10:00:00Z","last_error":"Unregistered"}"#
    private static let watch = #"{"id":"d2","platform":"watch","app_id":"a","name":"Watch","current":false,"created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z"}"#

    @Test func devicesAreListedTestedAndRemoved() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.answer("GET /v1/me/devices", Fixture.page([Self.phone, Self.watch]))
        await settings.loadDevices()
        #expect(settings.devices.value?.map(\.current) == [true, false])
        #expect(settings.devices.value?.map(\.failure) == ["Unregistered", nil])
        let devices = try #require(settings.devices.value)

        await desk.answer("POST /v1/me/devices/d1/test", .init(status: 202, body: ""))
        try await settings.test(devices[0])
        #expect(await desk.yuva.sent("POST /v1/me/devices/d1/test").count == 1)

        await desk.answer("DELETE /v1/me/devices/d2", Self.refusal)
        #expect(await refused { try await settings.remove(devices[1]) } == .refused("Not like this."))
        #expect(settings.devices.value?.count == 2)
        await desk.answer("DELETE /v1/me/devices/d2", Self.nothing)
        try await settings.remove(devices[1])
        #expect(settings.devices.value?.map(\.id) == ["d1"])
    }

    @Test func aDeviceThatIsGoneLeavesTheList() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.answer("GET /v1/me/devices", Fixture.page([Self.phone]))
        await settings.loadDevices()
        let device = try #require(settings.devices.value?.first)
        await desk.answer("GET /v1/me/devices", Fixture.page([]))
        #expect(await refused { try await settings.test(device) } == .notFound)
        #expect(settings.devices.value?.isEmpty == true)
    }

    private static func app(_ id: String, current: Bool = false) -> String {
        #"{"id":"\#(id)","client_name":"Yuva","device_name":"Phone \#(id)","workspace_id":"w1","workspace_name":"Acme","created_at":"2026-12-01T10:00:00Z","current":\#(current)}"#
    }

    private func listed(_ desk: Desk) async throws -> (settings: MemberSettings, other: MemberApp) {
        let settings = await opened(desk)
        await desk.answer("GET /v1/me/apps", Fixture.page([Self.app("g1", current: true), Self.app("g2")]))
        await settings.loadApps()
        return (settings, try #require(settings.apps.value?.last))
    }

    @Test func anotherAppLeavesTheListWhenTheServerSignedItOut() async throws {
        let desk = try await Desk()
        let (settings, other) = try await listed(desk)
        await desk.answer("DELETE /v1/me/apps/g2", Self.nothing)
        let gate = await desk.yuva.hold("/v1/me/apps/g2")
        let signOut = Task { try await settings.signOut(other) }
        #expect(await eventually { await desk.yuva.sent("DELETE /v1/me/apps/g2").count == 1 })
        #expect(settings.apps.value?.map(\.id) == ["g1", "g2"])
        await gate.open()
        try await signOut.value
        #expect(settings.apps.value?.map(\.id) == ["g1"])
        #expect(settings.accountPage.absoluteString == "https://support.example.com/account?tab=settings")
    }

    @Test func anAppThatIsSignedOutAlreadyLeavesTheList() async throws {
        let desk = try await Desk()
        let (settings, other) = try await listed(desk)
        await desk.answer("DELETE /v1/me/apps/g2", .init(status: 404, body: #"{"status":404,"code":"not_found","detail":"no such connected app"}"#))
        try await settings.signOut(other)
        #expect(settings.apps.value?.map(\.id) == ["g1"])
    }

    @Test func anAppThatWasNotSignedOutStaysWithTheReason() async throws {
        let desk = try await Desk()
        let (settings, other) = try await listed(desk)
        await desk.answer("DELETE /v1/me/apps/g2", Self.refusal)
        #expect(await refused { try await settings.signOut(other) } == .refused("Not like this."))
        await desk.answer("DELETE /v1/me/apps/g2", .init(status: 404, body: "<html>"))
        #expect(await refused { try await settings.signOut(other) } == .notFound)
        await desk.answer("DELETE /v1/me/apps/g2", .init(status: 403, body: #"{"status":403,"code":"sso_required","detail":"Sign in with SSO."}"#))
        #expect(await refused { try await settings.signOut(other) } == .refused("Sign in with SSO."))
        await desk.yuva.change { $0.offline = true }
        #expect(await refused { try await settings.signOut(other) } == .offline)
        #expect(settings.apps.value?.map(\.id) == ["g1", "g2"])
    }

    @Test func aTimeOfTodayIsWrittenAsBesideAWeekday() {
        var format = Date.FormatStyle(locale: Locale(identifier: "en_GB"), timeZone: .gmt).weekday(.abbreviated).hour().minute()
        let time = Date(timeIntervalSinceReferenceDate: 4 * 3600 + 16 * 60)
        #expect(SnoozeChoice.withoutWeekday(time.formatted(format.attributed)) == "04:16")
        format.locale = Locale(identifier: "en_US")
        #expect(SnoozeChoice.withoutWeekday(time.formatted(format.attributed)).hasPrefix("4:16"))
    }

    // MARK: Signatures

    @Test func aSignatureIsTheMembersOwnNoneOrTheDefault() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        let standard = #"{"inbox_id":"i1","html":"","text":"Acme"}"#
        await desk.answer("GET /v1/me/signatures", Fixture.page([standard]))
        await settings.loadSignatures()
        #expect(settings.signatures.value?.first?.body == nil)
        await desk.answer("PUT /v1/me/signatures/i1", .init(body: #"{"inbox_id":"i1","body":"Ada","html":"","text":"Ada"}"#))
        try await settings.setSignature("Ada", in: "i1")
        #expect(settings.signatures.value?.first?.body == "Ada")
        await desk.answer("PUT /v1/me/signatures/i1", Self.refusal)
        #expect(await refused { try await settings.setSignature("", in: "i1") } == .refused("Not like this."))
        #expect(settings.signatures.value?.first?.body == "Ada")
        await desk.answer("DELETE /v1/me/signatures/i1", Self.nothing)
        try await settings.setSignature(nil, in: "i1")
        #expect(settings.signatures.value?.first?.body == nil)
        #expect(await desk.yuva.bodies("PUT /v1/me/signatures/i1") == [["body": "Ada"], ["body": ""]])
    }

    @Test func aSignatureThatIsNotSavedStaysWritten() async throws {
        let desk = try await Desk()
        let settings = await opened(desk)
        await desk.answer("GET /v1/me/signatures", Fixture.page([#"{"inbox_id":"i1","html":"","text":""}"#]))
        await settings.loadSignatures()
        await desk.yuva.change { $0.offline = true }
        #expect(await refused { try await settings.setSignature("Ada", in: "i1") } == .offline)
        #expect(MemberSettings(workspace: desk.workspace).signatureDraft(in: "i1") == "Ada")
        await desk.yuva.change { $0.offline = false }
        await desk.answer("PUT /v1/me/signatures/i1", .init(body: #"{"inbox_id":"i1","body":"Ada","html":"","text":"Ada"}"#))
        try await settings.setSignature("Ada", in: "i1")
        #expect(settings.signatureDraft(in: "i1") == nil)
    }

    // MARK: On this device

    @Test func clearingTheCacheLeavesWhatWasNotSent() async throws {
        let desk = try await Desk()
        let settings = MemberSettings(workspace: desk.workspace)
        await desk.yuva.change { $0.offline = true }
        var draft = desk.outbox.draft(for: "a")
        draft.current.text = "Half a reply"
        desk.outbox.setDraft(draft, for: "a")
        desk.workspace.cache.save(Directory())
        await settings.measureCache()
        #expect(try #require(settings.cacheSize) > 0)
        await settings.clearCache()
        #expect(await desk.workspace.cache.directory() == nil)
        #expect(await eventually { desk.restarted().workspace.outbox.draft(for: "a").current.text == "Half a reply" })
    }
}
