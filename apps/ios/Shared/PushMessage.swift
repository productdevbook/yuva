import Foundation

/// A push as it arrives: the server's ciphertext and the device it was encrypted for.
struct PushEnvelope: Sendable {
    let payload: String
    let device: String

    init?(_ userInfo: [AnyHashable: Any]) {
        guard let payload = userInfo["y"] as? String, let device = userInfo["d"] as? String else { return nil }
        self.payload = payload
        self.device = device
    }
}

/// What the server tells the member. Everything but the text is optional, so that a later server still gets shown.
struct PushMessage: Decodable, Sendable {
    static let replyCategory = "reply"

    // These quote the customer. After a mention or another member's note a reply would reach the wrong person.
    private static let quoting: Set<String> = [
        "new_live_conversation", "new_async_conversation", "message_in_my_conversation", "message_in_unassigned_conversation",
    ]

    let title: String
    let body: String
    let event: String?
    let tag: String?
    let badge: Int?
    let conversationId: String?

    var takesReply: Bool { conversationId != nil && event.map(Self.quoting.contains) == true }
}
