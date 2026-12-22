package com.useyuva.app.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Conversation(
    val id: String,
    val number: Int,
    @SerialName("inbox_id") val inboxId: String,
    @SerialName("contact_id") val contactId: String,
    @SerialName("channel_kind") val channelKind: Channel = Channel.UNKNOWN,
    val subject: String,
    val status: Status = Status.UNKNOWN,
    @SerialName("snooze_until") val snoozeUntil: ServerTime? = null,
    val priority: Priority = Priority.UNKNOWN,
    val spam: Boolean,
    val starred: Boolean? = null,
    @SerialName("assignee_id") val assigneeId: String? = null,
    @SerialName("team_id") val teamId: String? = null,
    val ai: Agent? = null,
    val labels: List<String>,
    @SerialName("last_activity_at") val lastActivityAt: ServerTime,
    @SerialName("last_read_by_contact_at") val lastReadByContactAt: ServerTime? = null,
    @SerialName("updated_at") val updatedAt: ServerTime,

    // Only a list has these.
    val contact: Person? = null,
    @SerialName("has_attachments") val hasAttachments: Boolean? = null,
    @SerialName("last_message") val lastMessage: Preview? = null,
    val unread: Boolean? = null,
    @SerialName("pinned_at") val pinnedAt: ServerTime? = null,
) {
    @Serializable
    enum class Status {
        @SerialName("open") OPEN,
        @SerialName("pending") PENDING,
        @SerialName("snoozed") SNOOZED,
        @SerialName("closed") CLOSED,
        @SerialName("unknown") UNKNOWN,
    }

    @Serializable
    enum class Priority {
        @SerialName("urgent") URGENT,
        @SerialName("high") HIGH,
        @SerialName("normal") NORMAL,
        @SerialName("low") LOW,
        @SerialName("unknown") UNKNOWN,
    }

    @Serializable
    enum class Channel {
        @SerialName("email") EMAIL,
        @SerialName("chat") CHAT,
        @SerialName("app") APP,
        @SerialName("api") API,
        @SerialName("unknown") UNKNOWN,
    }

    @Serializable
    data class Person(val id: String, val name: String, val email: String? = null)

    @Serializable
    data class Preview(
        val id: String,
        @SerialName("author_type") val authorType: Author.Type = Author.Type.UNKNOWN,
        val text: String,
        val redacted: Boolean = false,
    )

    @Serializable
    data class Agent(val state: State = State.UNKNOWN) {
        @Serializable
        enum class State {
            @SerialName("handling") HANDLING,
            @SerialName("handed_over") HANDED_OVER,
            @SerialName("stopped") STOPPED,
            @SerialName("unknown") UNKNOWN,
        }
    }

    val isAgentHandling get() = ai?.state == Agent.State.HANDLING

    /** The newer of the two, with what only a list tells about it. */
    fun updated(other: Conversation): Conversation = if (other.updatedAt < updatedAt) this else other.copy(
        starred = other.starred ?: starred,
        contact = other.contact ?: contact,
        hasAttachments = other.hasAttachments ?: hasAttachments,
        lastMessage = other.lastMessage ?: lastMessage,
        unread = other.unread ?: unread,
        pinnedAt = other.pinnedAt ?: pinnedAt,
    )
}

@Serializable
enum class HandoverReason {
    @SerialName("asked") ASKED,
    @SerialName("not_in_sources") NOT_IN_SOURCES,
    @SerialName("needs_person") NEEDS_PERSON,
    @SerialName("instructions") INSTRUCTIONS,
    @SerialName("unsure") UNSURE,
    @SerialName("language") LANGUAGE,
    @SerialName("attachment") ATTACHMENT,
    @SerialName("limit") LIMIT,
    @SerialName("provider") PROVIDER,
    @SerialName("budget") BUDGET,
    @SerialName("turned_off") TURNED_OFF,
    @SerialName("unknown") UNKNOWN,
}

@Serializable
class ConversationCounts(val mine: Int, val unassigned: Int)

@Serializable
data class ConversationRead(@SerialName("conversation_id") val conversationId: String, val unread: Boolean)
