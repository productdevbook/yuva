import Foundation

extension APIRequest {
    static func json(_ method: String, _ path: String, _ body: [String: JSONValue] = [:]) -> APIRequest {
        APIRequest(method: method, path: path, body: try? JSONEncoder().encode(body))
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
