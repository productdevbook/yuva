import Foundation

extension APIRequest {
    static func json(_ method: String, _ path: String, _ body: [String: JSONValue] = [:]) -> APIRequest {
        APIRequest(method: method, path: path, body: encoded(body))
    }

    /// The same every time: the server compares the bytes when a request is repeated under one key.
    static func encoded(_ body: some Encodable) -> Data? {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        return try? encoder.encode(body)
    }

    static func page(_ path: String, _ query: [String: String?], cursor: String?, limit: Int) -> APIRequest {
        var query = query.compactMapValues { $0 }
        query["cursor"] = cursor
        query["limit"] = String(limit)
        return APIRequest(path: path, query: query)
    }

    // MARK: Directory

    static let inboxes = APIRequest(path: "/v1/inboxes")
    static let members = APIRequest(path: "/v1/members")
    static let teams = APIRequest(path: "/v1/teams")
    static let labels = APIRequest(path: "/v1/labels")

    // MARK: Conversations

    static let conversationCounts = APIRequest(path: "/v1/conversations/counts")

    static func conversation(_ id: String) -> APIRequest { APIRequest(path: "/v1/conversations/\(id)") }

    static func messages(of id: String, cursor: String?, limit: Int) -> APIRequest {
        page("/v1/conversations/\(id)/messages", ["order": "desc"], cursor: cursor, limit: limit)
    }

    static func markRead(_ id: String, message: String?) -> APIRequest {
        json("POST", "/v1/conversations/\(id)/read", message.map { ["message_id": .string($0)] } ?? [:])
    }

    static func markUnread(_ id: String) -> APIRequest { json("POST", "/v1/conversations/\(id)/unread") }

    static func fullEmail(_ message: String) -> APIRequest { APIRequest(path: "/v1/messages/\(message)/email") }

    static func attachment(_ id: String) -> APIRequest { APIRequest(path: "/v1/attachments/\(id)") }

    static func contact(_ id: String) -> APIRequest { APIRequest(path: "/v1/contacts/\(id)") }

    static func realtime(after id: Int?) -> APIRequest {
        APIRequest(path: "/v1/realtime", query: id.map { ["last_event_id": String($0)] } ?? [:])
    }

    static func registerDevice(token: String, key: Data, app: String, environment: PushEnvironment) -> APIRequest {
        json("POST", "/v1/me/devices", [
            "platform": "ios", "environment": .string(environment.rawValue), "token": .string(token), "app_id": .string(app),
            "key": .string(key.base64EncodedString()),
        ])
    }

    // MARK: Changes

    static func update(_ id: String, _ fields: [String: JSONValue]) -> APIRequest { json("PATCH", "/v1/conversations/\(id)", fields) }

    static func star(_ id: String, _ on: Bool) -> APIRequest {
        APIRequest(method: on ? "PUT" : "DELETE", path: "/v1/conversations/\(id)/star")
    }

    static func inboxMembers(_ inbox: String) -> APIRequest { APIRequest(path: "/v1/inboxes/\(inbox)/members") }

    // MARK: Writing

    static let signatures = APIRequest(path: "/v1/me/signatures")

    static func cannedReplies(inbox: String) -> APIRequest { APIRequest(path: "/v1/canned-replies", query: ["inbox_id": inbox]) }

    static func typing(_ id: String, _ on: Bool) -> APIRequest { json("POST", "/v1/conversations/\(id)/typing", ["typing": .bool(on)]) }

    static func retry(_ message: String) -> APIRequest { once("/v1/messages/\(message)/retry") }
    static func sendDraft(_ message: String) -> APIRequest { once("/v1/messages/\(message)/send") }
    static func editDraft(_ message: String, _ text: String) -> APIRequest { json("PATCH", "/v1/messages/\(message)", ["body": .string(text)]) }
    static func unschedule(_ message: String) -> APIRequest { APIRequest(method: "DELETE", path: "/v1/messages/\(message)/schedule") }

    private static func once(_ path: String) -> APIRequest {
        var request = json("POST", path)
        request.headers["Idempotency-Key"] = UUID().uuidString
        return request
    }

    // MARK: Contacts

    static func updateContact(_ id: String, _ fields: [String: JSONValue]) -> APIRequest { json("PATCH", "/v1/contacts/\(id)", fields) }

    static func conversations(of contact: String, cursor: String?, limit: Int) -> APIRequest {
        page("/v1/conversations", ["contact_id": contact], cursor: cursor, limit: limit)
    }

    static func contactNotes(_ id: String, cursor: String?, limit: Int) -> APIRequest {
        page("/v1/contacts/\(id)/notes", [:], cursor: cursor, limit: limit)
    }

    static func addContactNote(_ id: String, _ text: String) -> APIRequest { json("POST", "/v1/contacts/\(id)/notes", ["body": .string(text)]) }

    static func deleteContactNote(_ id: String, of contact: String) -> APIRequest {
        APIRequest(method: "DELETE", path: "/v1/contacts/\(contact)/notes/\(id)")
    }

    // MARK: Activity

    static let feedCounts = APIRequest(path: "/v1/me/feed/counts")

    static func feed(_ state: FeedItem.State, cursor: String?, limit: Int) -> APIRequest {
        page("/v1/me/feed", ["state": state.rawValue], cursor: cursor, limit: limit)
    }

    static func markFeedRead(_ ids: [String]?) -> APIRequest {
        json("POST", "/v1/me/feed/read", ids.map { ["ids": .strings($0)] } ?? ["all": true])
    }

    static func markFeedDone(_ id: String, done: Bool) -> APIRequest {
        json("POST", "/v1/me/feed/done", ["ids": .strings([id]), "done": .bool(done)])
    }

    static func snoozeFeed(_ id: String, until: Date?) -> APIRequest {
        json("POST", "/v1/me/feed/snooze", ["ids": .strings([id])].merging(until.map { ["until": .date($0)] } ?? ["until_reply": true]) { $1 })
    }

    static func mentions(cursor: String?, limit: Int) -> APIRequest { page("/v1/me/mentions", [:], cursor: cursor, limit: limit) }

    static func markMentionSeen(_ note: String) -> APIRequest { json("POST", "/v1/me/mentions/\(note)/seen") }

    static let markMentionsSeen = json("POST", "/v1/me/mentions/seen")
}
