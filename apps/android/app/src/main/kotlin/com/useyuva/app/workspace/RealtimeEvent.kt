package com.useyuva.app.workspace

import com.useyuva.app.api.AppJson
import com.useyuva.app.api.Author
import com.useyuva.app.api.Contact
import com.useyuva.app.api.Conversation
import com.useyuva.app.api.ConversationRead
import com.useyuva.app.api.Message
import com.useyuva.app.api.ServerTime
import java.time.Instant
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull

@Serializable
data class Typist(
    val type: Author.Type = Author.Type.UNKNOWN,
    @SerialName("member_id") val memberId: String? = null,
    val name: String? = null,
)

/** What `/v1/realtime` told, as far as the app acts on it. */
sealed interface RealtimeEvent {
    /** The events of the past are over. [position] is where to go on after the next interruption. */
    data class Ready(val position: Long) : RealtimeEvent

    /** Too much was missed: everything on screen is loaded again. */
    data object Reload : RealtimeEvent
    data class Changed(val conversation: Conversation) : RealtimeEvent

    /** It left the lists, or was deleted for good. */
    data class Gone(val conversation: String) : RealtimeEvent
    data class Moved(val conversation: String) : RealtimeEvent
    data class Written(val message: Message) : RealtimeEvent
    data class DraftGone(val message: Message) : RealtimeEvent
    data class Read(val read: ConversationRead) : RealtimeEvent
    data class ContactRead(val conversation: String, val at: Instant) : RealtimeEvent
    data class Typing(val conversation: String, val typist: Typist, val isTyping: Boolean) : RealtimeEvent
    data class Viewing(val conversation: String, val member: String, val isViewing: Boolean) : RealtimeEvent
    data class InboxAccess(val inbox: String, val granted: Boolean) : RealtimeEvent
    data class ContactChanged(val contact: Contact) : RealtimeEvent
    data class ContactGone(val contact: String) : RealtimeEvent
    data object FeedChanged : RealtimeEvent
    data object DirectoryChanged : RealtimeEvent
    data object Other : RealtimeEvent

    /** Whether it changes what is kept of a conversation. */
    fun concerns(id: String): Boolean = when (this) {
        is Changed -> conversation.id == id
        is Written -> message.conversationId == id
        is DraftGone -> message.conversationId == id
        is ContactRead -> conversation == id
        is ContactChanged -> true
        else -> false
    }

    class Frame(val event: RealtimeEvent, val position: Long?)

    companion object {
        fun read(text: String): Frame = try {
            val frame = AppJson.parseToJsonElement(text) as JsonObject
            Frame(
                event = try {
                    event(frame)
                } catch (_: IllegalArgumentException) {
                    Other
                },
                position = (frame["id"] as? JsonPrimitive)?.longOrNull,
            )
        } catch (_: Exception) {
            Frame(Other, null)
        }

        private fun event(frame: JsonObject): RealtimeEvent {
            fun <T> data(type: DeserializationStrategy<T>): T = AppJson.decodeFromJsonElement(type, frame["data"] ?: JsonObject(emptyMap()))
            fun id() = data(Reference.serializer()).id
            return when ((frame["type"] as? JsonPrimitive)?.contentOrNull) {
                "ready" -> Ready(AppJson.decodeFromJsonElement(ReadyFrame.serializer(), frame).position)
                "resync_required" -> Reload
                "conversation.created", "conversation.updated", "conversation.restored" -> Changed(data(Conversation.serializer()))
                "conversation.trashed", "conversation.deleted" -> Gone(id())
                "conversation.moved" -> Moved(id())
                "message.created", "message.updated", "message.redacted", "draft.created", "draft.updated" ->
                    Written(data(Message.serializer()))
                "draft.deleted" -> DraftGone(data(Message.serializer()))
                "conversation.read" -> Read(data(ConversationRead.serializer()))
                "contact.read" -> data(ContactReadData.serializer()).let { ContactRead(it.conversationId, it.readAt) }
                "typing" -> data(TypingData.serializer()).let { Typing(it.conversationId, it.author, it.typing) }
                "viewing" -> data(ViewingData.serializer()).let { Viewing(it.conversationId, it.memberId, it.viewing) }
                "inbox_access.changed" -> data(AccessData.serializer()).let { InboxAccess(it.inboxId, it.granted) }
                "contact.updated" -> ContactChanged(data(Contact.serializer()))
                "contact.deleted" -> ContactGone(id())
                "feed.changed" -> FeedChanged
                "inbox.created", "inbox.updated", "inbox.deleted", "team.created", "team.updated", "team.deleted" -> DirectoryChanged
                else -> Other
            }
        }
    }

    @Serializable
    private class ReadyFrame(@SerialName("last_event_id") val position: Long)

    @Serializable
    private class Reference(val id: String)

    @Serializable
    private class TypingData(@SerialName("conversation_id") val conversationId: String, val typing: Boolean, val author: Typist)

    @Serializable
    private class ViewingData(
        @SerialName("conversation_id") val conversationId: String,
        @SerialName("member_id") val memberId: String,
        val viewing: Boolean,
    )

    @Serializable
    private class AccessData(@SerialName("inbox_id") val inboxId: String, val granted: Boolean)

    @Serializable
    private class ContactReadData(@SerialName("conversation_id") val conversationId: String, @SerialName("read_at") val readAt: ServerTime)
}
