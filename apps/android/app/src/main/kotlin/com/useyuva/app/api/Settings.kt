package com.useyuva.app.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.encodeToJsonElement

/** What a member can be told about, in the order the panel lists it. */
enum class NotificationEvent(val key: String) {
    NewLiveConversation("new_live_conversation"),
    NewAsyncConversation("new_async_conversation"),
    MessageInMyConversation("message_in_my_conversation"),
    MessageInUnassignedConversation("message_in_unassigned_conversation"),
    AssignedToMe("assigned_to_me"),
    AssignedToMyTeam("assigned_to_my_team"),
    Mentioned("mentioned"),
    SlaWarning("sla_warning"),
    SlaBreached("sla_breached"),
    ForwardAnswer("forward_answer"),
    ScheduledSendFailed("scheduled_send_failed"),
    MailForwarded("mail_forwarded"),
    SnoozeReturned("snooze_returned"),
    FollowedActivity("followed_activity"),
    ReplyFailed("reply_failed"),
    RatedBad("rated_bad"),
    ;

    companion object {
        /** Those that can happen in an inbox. */
        fun of(inbox: Inbox): List<NotificationEvent> = when (inbox.mode) {
            Inbox.Mode.LIVE -> entries - NewAsyncConversation
            Inbox.Mode.ASYNC -> entries - NewLiveConversation
            Inbox.Mode.UNKNOWN -> entries
        }
    }
}

@Serializable
data class NotificationChannels(val push: Boolean, val email: Boolean) {
    companion object {
        val Nothing = NotificationChannels(push = false, email = false)
        val choices = listOf(
            NotificationChannels(push = true, email = true), NotificationChannels(push = true, email = false),
            NotificationChannels(push = false, email = true), Nothing,
        )
    }
}

/** By the server's name, so that events this version does not know are left as they are. */
typealias EventChoices = Map<String, NotificationChannels>

@Serializable
data class NotificationSettings(
    val events: EventChoices,
    val defaults: EventChoices = emptyMap(),
    @SerialName("email_delay_minutes") val emailDelayMinutes: Int,
    @SerialName("follow_on_reply") val followOnReply: Boolean,
    @SerialName("follow_on_mention") val followOnMention: Boolean,
    val inboxes: List<InboxChoices> = emptyList(),
) {
    @Serializable
    data class InboxChoices(@SerialName("inbox_id") val inboxId: String, val events: EventChoices)

    fun of(inbox: String): EventChoices = inboxes.firstOrNull { it.inboxId == inbox }?.events.orEmpty()

    fun with(inbox: String, events: EventChoices): NotificationSettings {
        val others = inboxes.filter { it.inboxId != inbox }
        return copy(inboxes = if (events.isEmpty()) others else others + InboxChoices(inbox, events))
    }
}

/** Times of day as "22:00", on days from 0, Sunday, to 6. */
@Serializable
data class QuietHours(val days: List<Int>, val start: String, val end: String) {
    companion object {
        val usual = QuietHours((0..6).toList(), "22:00", "08:00")
    }
}

@Serializable
data class MemberDevice(
    val id: String,
    val name: String = "",
    val current: Boolean = false,
    @SerialName("created_at") val createdAt: ServerTime,
    @SerialName("last_success_at") val lastSuccessAt: ServerTime? = null,
    @SerialName("last_failure_at") val lastFailureAt: ServerTime? = null,
    @SerialName("last_error") val lastError: String? = null,
) {
    /** Why the last push did not arrive, unless one arrived after it. */
    val failure: String?
        get() = lastError?.takeIf { lastFailureAt != null && (lastSuccessAt == null || lastSuccessAt < lastFailureAt) }
}

@Serializable
data class MemberApp(
    val id: String,
    @SerialName("client_name") val clientName: String,
    @SerialName("device_name") val deviceName: String = "",
    @SerialName("workspace_name") val workspaceName: String,
    @SerialName("created_at") val createdAt: ServerTime,
    @SerialName("last_used_at") val lastUsedAt: ServerTime? = null,
    val current: Boolean = false,
)

fun EventChoices.json(): JsonObject = AppJson.encodeToJsonElement(this) as JsonObject
