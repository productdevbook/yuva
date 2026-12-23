import Foundation

/// What a member can be told about, in the order the panel lists it.
enum NotificationEvent: String, CaseIterable, Identifiable, Sendable {
    case newLiveConversation = "new_live_conversation"
    case newAsyncConversation = "new_async_conversation"
    case messageInMyConversation = "message_in_my_conversation"
    case messageInUnassignedConversation = "message_in_unassigned_conversation"
    case assignedToMe = "assigned_to_me"
    case assignedToMyTeam = "assigned_to_my_team"
    case mentioned
    case slaWarning = "sla_warning"
    case slaBreached = "sla_breached"
    case forwardAnswer = "forward_answer"
    case scheduledSendFailed = "scheduled_send_failed"
    case mailForwarded = "mail_forwarded"
    case snoozeReturned = "snooze_returned"
    case followedActivity = "followed_activity"
    case replyFailed = "reply_failed"
    case ratedBad = "rated_bad"

    var id: Self { self }

    /// Those that can happen in an inbox.
    static func all(in inbox: Inbox) -> [NotificationEvent] {
        switch inbox.mode {
        case .live: allCases.filter { $0 != .newAsyncConversation }
        case .async: allCases.filter { $0 != .newLiveConversation }
        case .unknown, nil: allCases
        }
    }
}

struct NotificationChannels: Codable, Hashable, Sendable {
    var push: Bool
    var email: Bool

    static let choices = [
        NotificationChannels(push: true, email: true), .init(push: true, email: false), .init(push: false, email: true),
        .init(push: false, email: false),
    ]

    fileprivate var json: JSONValue { .object(["push": .bool(push), "email": .bool(email)]) }
}

struct NotificationSettings: Decodable, Sendable {
    /// By the server's name, so that events this version does not know are left as they are.
    typealias Events = [String: NotificationChannels]

    struct Override: Decodable, Sendable {
        let inboxId: String
        var events: Events
    }

    var events: Events
    let defaults: Events
    var emailDelayMinutes: Int
    var followOnReply: Bool
    var followOnMention: Bool
    var inboxes: [Override]

    func override(_ inbox: Inbox.ID) -> Events { inboxes.first { $0.inboxId == inbox }?.events ?? [:] }

    mutating func setOverride(_ events: Events, for inbox: Inbox.ID) {
        inboxes.removeAll { $0.inboxId == inbox }
        if !events.isEmpty { inboxes.append(Override(inboxId: inbox, events: events)) }
    }
}

struct QuietHours: Codable, Hashable, Sendable {
    /// From 0, Sunday, to 6.
    var days: [Int]
    var start: String
    var end: String

    static let usual = QuietHours(days: Array(0...6), start: "22:00", end: "08:00")

    fileprivate var json: JSONValue {
        .object(["days": .array(days.sorted().map { .number(Double($0)) }), "start": .string(start), "end": .string(end)])
    }
}

struct MemberDevice: Decodable, Identifiable, Hashable, Sendable {
    enum Platform: String, Tolerant { case ios, android, unknown }

    let id: String
    let platform: Platform
    let name: String
    let current: Bool
    let createdAt: Date
    var lastSuccessAt: Date?
    var lastFailureAt: Date?
    var lastError: String?

    /// Why the last push did not arrive, unless one arrived after it.
    var failure: String? {
        guard let lastFailureAt, lastSuccessAt.map({ $0 < lastFailureAt }) ?? true else { return nil }
        return lastError
    }
}

struct MemberApp: Decodable, Identifiable, Hashable, Sendable {
    let id: String
    let clientName: String
    let deviceName: String
    let workspaceName: String
    let createdAt: Date
    var lastUsedAt: Date?
    let current: Bool
}

struct MemberSignature: Decodable, Sendable {
    let inboxId: String
    /// The member's own, in Markdown. Empty signs with nothing, nil with the inbox's default.
    var body: String?
    var text: String
}

extension APIRequest {
    // MARK: The person

    static func updateMe(_ fields: [String: JSONValue]) -> APIRequest { json("PATCH", "/v1/me", fields) }

    /// Nil for anything but a path of the server's own.
    static func picture(_ address: String) -> APIRequest? {
        guard let parts = URLComponents(string: address), parts.host == nil, parts.path.hasPrefix("/v1/people/") else { return nil }
        let query = (parts.queryItems ?? []).map { ($0.name, $0.value ?? "") }
        return APIRequest(path: parts.percentEncodedPath, query: Dictionary(query) { $1 })
    }

    static func setPicture(_ jpeg: Data) -> APIRequest {
        var form = MultipartForm(boundary: "yuva-\(UUID().uuidString)")
        form.add("file", jpeg, filename: "photo.jpg", contentType: "image/jpeg")
        return APIRequest(
            method: "PUT", path: "/v1/me/avatar", body: form.finished,
            headers: ["Content-Type": "multipart/form-data; boundary=\(form.boundary)"]
        )
    }

    static let deletePicture = APIRequest(method: "DELETE", path: "/v1/me/avatar")

    // MARK: Notifications

    static let notificationSettings = APIRequest(path: "/v1/me/notifications")

    static func updateNotifications(_ fields: [String: JSONValue]) -> APIRequest { json("PATCH", "/v1/me/notifications", fields) }

    static func setNotifications(_ events: NotificationSettings.Events, in inbox: Inbox.ID) -> APIRequest {
        json("PUT", "/v1/me/notifications/inboxes/\(inbox)", ["events": .events(events)])
    }

    static func deleteNotifications(in inbox: Inbox.ID) -> APIRequest {
        APIRequest(method: "DELETE", path: "/v1/me/notifications/inboxes/\(inbox)")
    }

    // MARK: Devices and apps

    static let devices = APIRequest(path: "/v1/me/devices")
    static func deleteDevice(_ id: String) -> APIRequest { APIRequest(method: "DELETE", path: "/v1/me/devices/\(id)") }
    static func testDevice(_ id: String) -> APIRequest { APIRequest(method: "POST", path: "/v1/me/devices/\(id)/test") }
    static let apps = APIRequest(path: "/v1/me/apps")
    static func signOutApp(_ id: String) -> APIRequest { APIRequest(method: "DELETE", path: "/v1/me/apps/\(id)") }

    // MARK: Signatures

    static func setSignature(_ text: String, in inbox: Inbox.ID) -> APIRequest {
        json("PUT", "/v1/me/signatures/\(inbox)", ["body": .string(text)])
    }

    static func deleteSignature(in inbox: Inbox.ID) -> APIRequest { APIRequest(method: "DELETE", path: "/v1/me/signatures/\(inbox)") }
}

extension JSONValue {
    static func events(_ events: NotificationSettings.Events) -> JSONValue { .object(events.mapValues(\.json)) }
    static func quietHours(_ hours: QuietHours?) -> JSONValue { hours?.json ?? .null }
}
