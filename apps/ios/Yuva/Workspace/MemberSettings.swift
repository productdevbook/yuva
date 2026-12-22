import Foundation
import Observation

/// Something of the server's that the member changes: shown as changed at once, and as it was when the server refuses.
/// Loading and changing wait for each other, so that no answer shows what was before a change.
@MainActor @Observable
final class Changeable<Value: Sendable> {
    private(set) var saved: Value?
    /// The last load failed.
    private(set) var failure: Failure?
    private var edits: [(id: UUID, make: (inout Value) -> Void)] = []
    @ObservationIgnored private var last: Task<Void, Never>?

    var value: Value? { saved.map { edits.reduce(into: $0) { $1.make(&$0) } } }

    func load(_ get: @escaping @MainActor () async throws -> Value) async {
        _ = await inLine { [self] in
            do {
                saved = try await get()
                failure = nil
            } catch {
                if let failure = Failure(error) { self.failure = failure }
            }
        }.result
    }

    /// `send` gets the value as it is changed and returns it as the server has it then.
    func change(
        _ make: @escaping (inout Value) -> Void, _ send: @escaping @MainActor (Value) async throws -> Value
    ) async throws {
        let id = UUID()
        edits.append((id, make))
        try await inLine { [self] in
            defer { edits.removeAll { $0.id == id } }
            guard var next = saved else { throw CancellationError() }
            make(&next)
            saved = try await send(next)
        }.value
    }

    // Not a child of the caller: a change goes on when its screen is left.
    private func inLine(_ work: @escaping @MainActor () async throws -> Void) -> Task<Void, any Error> {
        let previous = last
        let task = Task {
            await previous?.value
            try await work()
        }
        last = Task { _ = await task.result }
        return task
    }
}

/// What the member sets for themselves: in every workspace of the server, in this one, and on this device.
@MainActor @Observable
final class MemberSettings {
    static let emailDelays = [5, 15, 30, 60, 120, 240, 1440]
    static let longestSignature = 4000
    /// The languages the panel and the server's e-mails have.
    static let languages = [
        "en", "tr", "ar", "bn", "ca", "cs", "da", "de", "el", "es", "es-MX", "fi", "fr", "fr-CA", "gu", "he", "hi", "hr", "hu", "id",
        "it", "ja", "kn", "ko", "ml", "mr", "ms", "nb", "nl", "or", "pa", "pl", "pt-BR", "pt-PT", "ro", "ru", "sk", "sl", "sv", "ta",
        "te", "th", "uk", "ur", "vi", "zh-Hans", "zh-Hant",
    ]

    let person = Changeable<Me.Person>()
    let notifications = Changeable<NotificationSettings>()
    let signatures = Changeable<[MemberSignature]>()
    let devices = Changeable<[MemberDevice]>()
    let apps = Changeable<[MemberApp]>()
    private(set) var picture: Data?
    private(set) var cacheSize: Int?
    /// A change that did not happen, for the alert.
    var refusal: RefusedChange?

    @ObservationIgnored let workspace: Workspace

    init(workspace: Workspace) { self.workspace = workspace }

    // MARK: The person

    func loadPerson() async { await person.load { try await self.me(Me.request) } }

    private func me(_ request: APIRequest) async throws -> Me.Person {
        let me: Me = try await workspace.send(request)
        workspace.show(me)
        return me.person
    }

    private func update(_ fields: [String: JSONValue], _ make: @escaping (inout Me.Person) -> Void) async throws {
        try await person.change(make) { _ in try await self.me(.updateMe(fields)) }
    }

    func setName(_ name: String) async throws {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        try await update(["name": .string(name)]) { $0.name = name }
    }

    func setLanguage(_ language: String) async throws { try await update(["locale": .string(language)]) { $0.locale = language } }

    func setTimeZone(_ zone: String) async throws { try await update(["time_zone": .string(zone)]) { $0.timeZone = zone } }

    func setAvailable() async throws {
        try await update(["availability": "auto"]) { ($0.availability, $0.availabilityUntil) = (.auto, nil) }
    }

    /// Away until then, or until the member changes it.
    func setAway(until: Date? = nil) async throws {
        try await update(["availability": "away", "availability_until": until.map { .date($0) } ?? .null]) {
            ($0.availability, $0.availabilityUntil) = (.away, until)
        }
    }

    func pause(until: Date?) async throws {
        try await update(["notifications_paused_until": until.map { .date($0) } ?? .null]) { $0.notificationsPausedUntil = until }
    }

    /// The server reads them in the person's time zone and refuses them without one.
    func setQuietHours(_ hours: QuietHours?) async throws {
        let zone = hours != nil && person.value?.timeZone == nil ? TimeZone.current.identifier : nil
        var fields: [String: JSONValue] = ["quiet_hours": .quietHours(hours)]
        if let zone { fields["time_zone"] = .string(zone) }
        try await update(fields) {
            $0.quietHours = hours
            if let zone { $0.timeZone = zone }
        }
    }

    func loadPicture() async {
        guard let request = person.saved?.avatarUrl.flatMap(APIRequest.picture) else { return picture = nil }
        if let loaded = try? await workspace.data(for: request) { picture = loaded }
    }

    func setPicture(_ jpeg: Data) async throws {
        try await person.change({ _ in }) { _ in try await self.me(.setPicture(jpeg)) }
    }

    func deletePicture() async throws {
        try await person.change({ $0.avatarUrl = nil }) {
            try await self.workspace.data(for: .deletePicture)
            return $0
        }
    }

    // MARK: Notifications

    func loadNotifications() async { await notifications.load { try await self.workspace.send(.notificationSettings) } }

    private func update(_ fields: [String: JSONValue], _ make: @escaping (inout NotificationSettings) -> Void) async throws {
        try await notifications.change(make) { _ in try await self.workspace.send(.updateNotifications(fields)) }
    }

    func set(_ channels: NotificationChannels, for event: NotificationEvent) async throws {
        let events = [event.rawValue: channels]
        try await update(["events": .events(events)]) { $0.events.merge(events) { $1 } }
    }

    func resetEvents() async throws {
        guard let defaults = notifications.value?.defaults else { return }
        try await update(["events": .events(defaults)]) { $0.events.merge(defaults) { $1 } }
    }

    func setEmailDelay(_ minutes: Int) async throws {
        try await update(["email_delay_minutes": .number(Double(minutes))]) { $0.emailDelayMinutes = minutes }
    }

    func setFollowOnReply(_ on: Bool) async throws { try await update(["follow_on_reply": .bool(on)]) { $0.followOnReply = on } }
    func setFollowOnMention(_ on: Bool) async throws { try await update(["follow_on_mention": .bool(on)]) { $0.followOnMention = on } }

    /// For one inbox only; nil follows the settings of all inboxes again.
    func set(_ channels: NotificationChannels?, for event: NotificationEvent, in inbox: Inbox.ID) async throws {
        try await changeOverride(of: inbox) { $0[event.rawValue] = channels }
    }

    func resetEvents(in inbox: Inbox.ID) async throws { try await changeOverride(of: inbox) { $0 = [:] } }

    private func changeOverride(of inbox: Inbox.ID, _ make: @escaping (inout NotificationSettings.Events) -> Void) async throws {
        try await notifications.change {
            var events = $0.override(inbox)
            make(&events)
            $0.setOverride(events, for: inbox)
        } _: { next in
            // The server keeps no override without an event.
            let events = next.override(inbox)
            if !events.isEmpty {
                try await self.workspace.data(for: .setNotifications(events, in: inbox))
            } else {
                try await self.goneIsDone { try await self.workspace.data(for: .deleteNotifications(in: inbox)) }
            }
            return next
        }
    }

    private func goneIsDone(_ delete: () async throws -> Data) async throws {
        do { _ = try await delete() } catch let error as APIError where error.status == 404 {}
    }

    // MARK: Devices and apps

    func loadDevices() async { await devices.load { try await self.workspace.send(.devices, as: Page<MemberDevice>.self).items } }
    func loadApps() async { await apps.load { try await self.workspace.send(.apps, as: Page<MemberApp>.self).items } }

    func test(_ device: MemberDevice) async throws {
        do {
            try await workspace.data(for: .testDevice(device.id))
        } catch APIError.problem(let problem) where problem.code == "push_disabled" {
            throw Failure.refused(String(localized: "This server does not send push notifications to phones."))
        } catch let error as APIError where error.status == 404 {
            await loadDevices()
            throw error
        }
    }

    func remove(_ device: MemberDevice) async throws {
        try await devices.change({ $0.removeAll { $0.id == device.id } }) {
            try await self.goneIsDone { try await self.workspace.data(for: .deleteDevice(device.id)) }
            return $0
        }
    }

    // MARK: Signatures

    func loadSignatures() async { await signatures.load(readSignatures) }

    private func readSignatures() async throws -> [MemberSignature] {
        try await workspace.send(.signatures, as: Page<MemberSignature>.self).items
    }

    /// An empty one signs with nothing; nil signs with the inbox's default again.
    func setSignature(_ text: String?, in inbox: Inbox.ID) async throws {
        try await signatures.change({ _ in }) { now in
            if let text {
                let saved: MemberSignature = try await self.workspace.send(.setSignature(text, in: inbox))
                return now.map { $0.inboxId == inbox ? saved : $0 }
            }
            try await self.goneIsDone { try await self.workspace.data(for: .deleteSignature(in: inbox)) }
            // Only the server knows how the default reads for the member.
            return (try? await self.readSignatures()) ?? now.map {
                $0.inboxId == inbox ? MemberSignature(inboxId: inbox, text: "") : $0
            }
        }
    }

    // MARK: On this device

    func measureCache() async { cacheSize = await workspace.cache.size() }

    func clearCache() async {
        workspace.cache.clear()
        await measureCache()
    }

    // MARK: On the server's pages

    var accountPage: URL { workspace.account.server.endpoint("/account") }
    var appsPage: URL { workspace.account.server.endpoint("/settings/profile", query: ["workspace": workspace.account.workspaceID]) }
}
