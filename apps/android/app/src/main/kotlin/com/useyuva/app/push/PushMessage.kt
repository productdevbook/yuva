package com.useyuva.app.push

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** A push as it arrives: the server's ciphertext and the device it was encrypted for. */
class PushEnvelope(val payload: String, val device: String) {
    companion object {
        fun from(data: Map<String, String>): PushEnvelope? {
            return PushEnvelope(data["y"] ?: return null, data["d"] ?: return null)
        }
    }
}

/** What the server tells the member. Everything but the text is optional, so that a later server still gets shown. */
@Serializable
class PushMessage(
    val title: String,
    val body: String,
    val event: String? = null,
    val tag: String? = null,
    /** The member's unread conversations in the workspace. */
    val badge: Int? = null,
    @SerialName("conversation_id") val conversationId: String? = null,
) {
    /** It quotes the customer. After a mention or another member's note a reply would reach the wrong person. */
    val isFromCustomer get() = event in quoting

    val takesReply get() = conversationId != null && isFromCustomer

    companion object {
        private val quoting = setOf(
            "new_live_conversation", "new_async_conversation", "message_in_my_conversation", "message_in_unassigned_conversation",
        )
    }
}
