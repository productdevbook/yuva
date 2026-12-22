package com.useyuva.app.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class ConversationSummary(val id: String, val subject: String, val contact: Conversation.Person)

@Serializable
data class FeedItem(
    val id: String,
    val event: Event = Event.UNKNOWN,
    val conversation: ConversationSummary? = null,
    val broadcast: Broadcast? = null,
    val discussion: Discussion? = null,
    val actor: String? = null,
    val text: String? = null,
    @SerialName("created_at") val createdAt: ServerTime,
    val read: Boolean,
    val state: State = State.UNKNOWN,
    @SerialName("returned_at") val returnedAt: ServerTime? = null,
) {
    @Serializable
    enum class Event {
        @SerialName("assigned_to_me") ASSIGNED_TO_ME,
        @SerialName("assigned_to_my_team") ASSIGNED_TO_MY_TEAM,
        @SerialName("mentioned") MENTIONED,
        @SerialName("forward_answer") FORWARD_ANSWER,
        @SerialName("sla_breached") SLA_BREACHED,
        @SerialName("scheduled_send_failed") SCHEDULED_SEND_FAILED,
        @SerialName("mail_forwarded") MAIL_FORWARDED,
        @SerialName("broadcast_approval_requested") BROADCAST_APPROVAL_REQUESTED,
        @SerialName("broadcast_changes_requested") BROADCAST_CHANGES_REQUESTED,
        @SerialName("broadcast_approved") BROADCAST_APPROVED,
        @SerialName("discussion_post") DISCUSSION_POST,
        @SerialName("snooze_returned") SNOOZE_RETURNED,
        @SerialName("followed_activity") FOLLOWED_ACTIVITY,
        @SerialName("reply_failed") REPLY_FAILED,
        @SerialName("rated_bad") RATED_BAD,
        @SerialName("unknown") UNKNOWN,
    }

    @Serializable
    enum class State(val value: String) {
        @SerialName("inbox") INBOX("inbox"),
        @SerialName("snoozed") SNOOZED("snoozed"),
        @SerialName("done") DONE("done"),
        @SerialName("unknown") UNKNOWN("unknown"),
    }

    @Serializable
    data class Broadcast(val name: String)

    @Serializable
    data class Discussion(val title: String)
}

@Serializable
class FeedCounts(val unread: Int)

@Serializable
data class Mention(val note: Note, val conversation: ConversationSummary, val seen: Boolean) {
    @Serializable
    data class Note(val id: String, val text: String, @SerialName("created_at") val createdAt: ServerTime)
}
