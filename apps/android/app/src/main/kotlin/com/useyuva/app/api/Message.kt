package com.useyuva.app.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Author(
    val type: Type = Type.UNKNOWN,
    @SerialName("member_id") val memberId: String? = null,
    @SerialName("contact_id") val contactId: String? = null,
    val ai: Boolean = false,
    val name: String? = null,
    val via: String? = null,
) {
    @Serializable
    enum class Type {
        @SerialName("contact") CONTACT,
        @SerialName("member") MEMBER,
        @SerialName("system") SYSTEM,
        @SerialName("bot") BOT,
        @SerialName("unknown") UNKNOWN,
    }
}

@Serializable
data class Attachment(
    val id: String,
    val filename: String,
    @SerialName("content_type") val contentType: String,
    val size: Long,
    @SerialName("content_id") val contentId: String? = null,
    val inline: Boolean,
) {
    val isPicture get() = contentType.startsWith("image/") && contentType != "image/svg+xml"

    /** False for files that can run or load something when they are shown. */
    val canBeShown get() = isPicture || contentType.startsWith("audio/") || contentType.startsWith("video/") ||
        contentType in listOf("application/pdf", "text/plain", "text/csv")
}

@Serializable
data class Message(
    val id: String,
    @SerialName("conversation_id") val conversationId: String,
    val kind: Kind = Kind.UNKNOWN,
    val direction: Direction = Direction.UNKNOWN,
    val author: Author,
    val body: String,
    val html: String? = null,
    val format: String? = null,
    @SerialName("client_id") val clientId: String? = null,
    val event: Event? = null,
    val attachments: List<Attachment>,
    val delivery: Delivery? = null,
    val email: Email? = null,
    val draft: Boolean,
    @SerialName("scheduled_at") val scheduledAt: ServerTime? = null,
    @SerialName("send_error") val sendError: SendError? = null,
    @SerialName("redacted_at") val redactedAt: ServerTime? = null,
    @SerialName("redacted_by") val redactedBy: Redactor? = null,
    val forward: Forward? = null,
    val rule: Named? = null,
    @SerialName("created_at") val createdAt: ServerTime,
) {
    @Serializable
    enum class Kind {
        @SerialName("message") MESSAGE,
        @SerialName("note") NOTE,
        @SerialName("event") EVENT,
        @SerialName("forward") FORWARD,
        @SerialName("unknown") UNKNOWN,
    }

    @Serializable
    enum class Direction {
        @SerialName("in") IN,
        @SerialName("out") OUT,
        @SerialName("unknown") UNKNOWN,
    }

    @Serializable
    data class Delivery(val state: State = State.UNKNOWN, val error: String? = null) {
        @Serializable
        enum class State {
            @SerialName("queued") QUEUED,
            @SerialName("sent") SENT,
            @SerialName("failed") FAILED,
            @SerialName("unknown") UNKNOWN,
        }
    }

    @Serializable
    data class Email(
        val from: String,
        val to: List<String>,
        val cc: List<String> = emptyList(),
        val quoted: Boolean,
        @SerialName("unverified_sender") val isUnverifiedSender: Boolean,
        @SerialName("has_remote_images") val hasRemoteImages: Boolean,
    )

    @Serializable
    data class Forward(val to: List<String>)

    @Serializable
    data class Redactor(@SerialName("member_id") val memberId: String? = null)

    @Serializable
    data class SendError(val detail: String? = null)

    @Serializable
    data class Named(val name: String? = null)

    @Serializable
    data class Event(
        val type: Type = Type.UNKNOWN,
        @SerialName("assignee_id") val assigneeId: String? = null,
        @SerialName("team_id") val teamId: String? = null,
        val auto: Boolean = false,
        val status: Conversation.Status = Conversation.Status.UNKNOWN,
        @SerialName("added_labels") val addedLabels: List<String> = emptyList(),
        @SerialName("removed_labels") val removedLabels: List<String> = emptyList(),
        @SerialName("inbox_id") val inboxId: String? = null,
        @SerialName("ai_reason") val aiReason: HandoverReason = HandoverReason.UNKNOWN,
        val email: String? = null,
        val rating: Rating = Rating.UNKNOWN,
        val macro: Named? = null,
        val broadcast: Named? = null,
    ) {
        @Serializable
        enum class Type {
            @SerialName("assigned") ASSIGNED,
            @SerialName("unassigned") UNASSIGNED,
            @SerialName("team_assigned") TEAM_ASSIGNED,
            @SerialName("status_changed") STATUS_CHANGED,
            @SerialName("labels_changed") LABELS_CHANGED,
            @SerialName("moved") MOVED,
            @SerialName("rated") RATED,
            @SerialName("broadcast_reply") BROADCAST_REPLY,
            @SerialName("feedback_progress") FEEDBACK_PROGRESS,
            @SerialName("macro_applied") MACRO_APPLIED,
            @SerialName("rule_applied") RULE_APPLIED,
            @SerialName("merged") MERGED,
            @SerialName("split_from") SPLIT_FROM,
            @SerialName("split_to") SPLIT_TO,
            @SerialName("spam_flagged") SPAM_FLAGGED,
            @SerialName("unsubscribed") UNSUBSCRIBED,
            @SerialName("transcript_sent") TRANSCRIPT_SENT,
            @SerialName("ai_handed_over") AI_HANDED_OVER,
            @SerialName("ai_stopped") AI_STOPPED,
            @SerialName("unknown") UNKNOWN,
        }

        @Serializable
        enum class Rating {
            @SerialName("good") GOOD,
            @SerialName("bad") BAD,
            @SerialName("unknown") UNKNOWN,
        }
    }

    /** Shown as its sender wrote it, over the full width, instead of in a bubble. */
    val isLetter get() = html != null && email != null && redactedAt == null

    /** Whether changing the text changes all of a draft: HTML that was written beside it would stay as it was. */
    val isEditable get() = draft && (html == null || format == "markdown")
    val isOurs get() = kind == Kind.NOTE || kind == Kind.FORWARD || direction == Direction.OUT
}

/** An e-mail with the quoted history its message leaves out. */
@Serializable
class FullEmail(
    @SerialName("full_html") val fullHtml: String? = null,
    @SerialName("has_remote_images") val hasRemoteImages: Boolean,
)
