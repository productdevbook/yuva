import Foundation

struct Typist: Codable, Hashable, Sendable {
    let type: Author.Kind
    var memberId: String?
    var name: String?
}

/// What `/v1/realtime` told, as far as the app acts on it.
enum RealtimeEvent: Sendable {
    /// The events of the past are over. The position to go on from after the next interruption.
    case ready(Int)
    /// Too much was missed: everything on screen is loaded again.
    case reload
    case conversation(Conversation)
    /// It left the lists, or was deleted for good.
    case conversationGone(String, deleted: Bool)
    case conversationMoved(String)
    case message(Message)
    case draftGone(Message)
    case read(ConversationRead)
    case contactRead(conversation: String, at: Date)
    case typing(conversation: String, Typist, Bool)
    case viewing(conversation: String, member: String, Bool)
    case inboxAccess(inbox: String, granted: Bool)
    case contact(Contact)
    case contactDeleted(String)
    case feedChanged
    case directoryChanged
    case other

    /// Whether it changes what is kept of a conversation.
    func concerns(_ id: String) -> Bool {
        switch self {
        case .conversation(let conversation): conversation.id == id
        case .message(let message), .draftGone(let message): message.conversationId == id
        case .contactRead(let conversation, _): conversation == id
        case .contact: true
        default: false
        }
    }

    struct Envelope: Decodable { let type: String; let id: Int? }

    static func read(_ text: String) -> (event: RealtimeEvent, position: Int?) {
        let data = Data(text.utf8)
        guard let envelope = try? APIClient.decoder.decode(Envelope.self, from: data) else { return (.other, nil) }
        return ((try? event(envelope.type, data)) ?? .other, envelope.id)
    }

    private struct Frame<Value: Decodable>: Decodable { let data: Value }
    private struct Ready: Decodable { let lastEventId: Int }
    private struct Reference: Decodable { let id: String }
    private struct Typing: Decodable { let conversationId: String; let typing: Bool; let author: Typist }
    private struct Viewing: Decodable { let conversationId: String; let memberId: String; let viewing: Bool }
    private struct Access: Decodable { let inboxId: String; let granted: Bool }
    private struct ContactRead: Decodable { let conversationId: String; let readAt: Date }

    private static func event(_ type: String, _ data: Data) throws -> RealtimeEvent {
        func payload<T: Decodable>(_ type: T.Type) throws -> T { try APIClient.decoder.decode(Frame<T>.self, from: data).data }
        switch type {
        case "ready":
            return .ready(try APIClient.decoder.decode(Ready.self, from: data).lastEventId)
        case "resync_required":
            return .reload
        case "conversation.created", "conversation.updated", "conversation.restored":
            return .conversation(try payload(Conversation.self))
        case "conversation.trashed":
            return .conversationGone(try payload(Reference.self).id, deleted: false)
        case "conversation.deleted":
            return .conversationGone(try payload(Reference.self).id, deleted: true)
        case "conversation.moved":
            return .conversationMoved(try payload(Reference.self).id)
        case "message.created", "message.updated", "message.redacted", "draft.created", "draft.updated":
            return .message(try payload(Message.self))
        case "draft.deleted":
            return .draftGone(try payload(Message.self))
        case "conversation.read":
            return .read(try payload(ConversationRead.self))
        case "contact.read":
            let read = try payload(ContactRead.self)
            return .contactRead(conversation: read.conversationId, at: read.readAt)
        case "typing":
            let typing = try payload(Typing.self)
            return .typing(conversation: typing.conversationId, typing.author, typing.typing)
        case "viewing":
            let viewing = try payload(Viewing.self)
            return .viewing(conversation: viewing.conversationId, member: viewing.memberId, viewing.viewing)
        case "inbox_access.changed":
            let access = try payload(Access.self)
            return .inboxAccess(inbox: access.inboxId, granted: access.granted)
        case "contact.updated":
            return .contact(try payload(Contact.self))
        case "contact.deleted":
            return .contactDeleted(try payload(Reference.self).id)
        case "feed.changed":
            return .feedChanged
        case "inbox.created", "inbox.updated", "inbox.deleted", "team.created", "team.updated", "team.deleted":
            return .directoryChanged
        default:
            return .other
        }
    }
}
