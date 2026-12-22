package com.useyuva.app.ui.thread

import android.icu.text.ListFormatter
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import com.useyuva.app.R
import com.useyuva.app.api.Author
import com.useyuva.app.api.HandoverReason
import com.useyuva.app.api.Message
import com.useyuva.app.ui.inbox.displayName
import com.useyuva.app.ui.inbox.title
import com.useyuva.app.workspace.Timeline

@Composable
fun List<String>.joined(): String = ListFormatter.getInstance(LocalConfiguration.current.locales[0]).format(this)

@Composable
fun Timeline.name(author: Author, rule: String? = null): String {
    val directory = workspace.directory
    return when (author.type) {
        Author.Type.CONTACT ->
            if (author.contactId == null || author.contactId == conversation?.contactId) {
                contact.displayName()
            } else {
                author.name ?: stringResource(R.string.another_contact)
            }
        Author.Type.MEMBER -> {
            val name = if (author.memberId == workspace.account.memberId) {
                stringResource(R.string.you)
            } else {
                directory.member(author.memberId)?.displayName ?: stringResource(R.string.former_member)
            }
            author.via?.let { stringResource(R.string.name_via, name, it) } ?: name
        }
        Author.Type.BOT -> if (author.ai) stringResource(R.string.ai_agent) else author.name ?: stringResource(R.string.bot)
        Author.Type.SYSTEM, Author.Type.UNKNOWN -> rule ?: stringResource(R.string.automatic)
    }
}

@Composable
fun Timeline.textOf(message: Message): String {
    val event = message.event ?: return message.body
    val what = change(event)
    val isAlone = event.auto || message.author.type == Author.Type.SYSTEM ||
        event.type == Message.Event.Type.BROADCAST_REPLY || event.type == Message.Event.Type.RULE_APPLIED
    return if (isAlone) what else "${name(message.author, message.rule?.name)}: $what"
}

@Composable
private fun Timeline.change(event: Message.Event): String {
    val directory = workspace.directory
    return when (event.type) {
        Message.Event.Type.ASSIGNED ->
            if (event.assigneeId == workspace.account.memberId) {
                stringResource(R.string.event_assigned_you)
            } else {
                stringResource(
                    R.string.event_assigned, directory.member(event.assigneeId)?.displayName ?: stringResource(R.string.former_member),
                )
            }
        Message.Event.Type.UNASSIGNED -> stringResource(R.string.view_unassigned)
        Message.Event.Type.TEAM_ASSIGNED ->
            if (event.teamId == null) {
                stringResource(R.string.event_team_removed)
            } else {
                stringResource(R.string.event_team_assigned, directory.team(event.teamId)?.name.orEmpty())
            }
        Message.Event.Type.STATUS_CHANGED -> stringResource(R.string.event_status, event.status.title().orEmpty())
        Message.Event.Type.LABELS_CHANGED -> listOfNotNull(
            labels(event.addedLabels)?.let { stringResource(R.string.event_added, it) },
            labels(event.removedLabels)?.let { stringResource(R.string.event_removed, it) },
        ).joinToString()
        Message.Event.Type.MOVED ->
            stringResource(R.string.event_moved, directory.inbox(event.inboxId)?.name ?: stringResource(R.string.another_inbox))
        Message.Event.Type.RATED ->
            stringResource(if (event.rating == Message.Event.Rating.GOOD) R.string.event_rated_good else R.string.event_rated_bad)
        Message.Event.Type.BROADCAST_REPLY -> stringResource(R.string.event_broadcast_reply, event.broadcast?.name.orEmpty())
        Message.Event.Type.FEEDBACK_PROGRESS -> stringResource(R.string.event_progress)
        Message.Event.Type.MACRO_APPLIED -> stringResource(R.string.event_macro, event.macro?.name.orEmpty())
        Message.Event.Type.RULE_APPLIED -> stringResource(R.string.event_rule)
        Message.Event.Type.MERGED -> stringResource(R.string.event_merged)
        Message.Event.Type.SPLIT_FROM -> stringResource(R.string.event_split_from)
        Message.Event.Type.SPLIT_TO -> stringResource(R.string.event_split_to)
        Message.Event.Type.SPAM_FLAGGED -> stringResource(R.string.event_spam)
        Message.Event.Type.UNSUBSCRIBED -> stringResource(R.string.event_unsubscribed)
        Message.Event.Type.TRANSCRIPT_SENT -> stringResource(R.string.event_transcript, event.email.orEmpty())
        Message.Event.Type.AI_HANDED_OVER ->
            event.aiReason.text()?.let { stringResource(R.string.event_handed_over_reason, it) } ?: stringResource(R.string.event_handed_over)
        Message.Event.Type.AI_STOPPED -> stringResource(R.string.event_agent_stopped)
        Message.Event.Type.UNKNOWN -> stringResource(R.string.event_unknown)
    }
}

/** Null when the labels are not known any more. */
@Composable
private fun Timeline.labels(ids: List<String>): String? =
    workspace.directory.labels.filter { it.id in ids }.map { it.name }.takeIf { it.isNotEmpty() }?.joined()

@Composable
private fun HandoverReason.text(): String? = when (this) {
    HandoverReason.ASKED -> R.string.reason_asked
    HandoverReason.NOT_IN_SOURCES -> R.string.reason_not_in_sources
    HandoverReason.NEEDS_PERSON -> R.string.reason_needs_person
    HandoverReason.INSTRUCTIONS -> R.string.reason_instructions
    HandoverReason.UNSURE -> R.string.reason_unsure
    HandoverReason.LANGUAGE -> R.string.reason_language
    HandoverReason.ATTACHMENT -> R.string.reason_attachment
    HandoverReason.LIMIT -> R.string.reason_limit
    HandoverReason.PROVIDER -> R.string.reason_provider
    HandoverReason.BUDGET -> R.string.reason_budget
    HandoverReason.TURNED_OFF -> R.string.reason_turned_off
    HandoverReason.UNKNOWN -> null
}?.let { stringResource(it) }
