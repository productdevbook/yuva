package com.useyuva.app.ui.settings

import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import com.useyuva.app.R
import com.useyuva.app.api.Inbox
import com.useyuva.app.api.NotificationChannels
import com.useyuva.app.api.NotificationEvent
import com.useyuva.app.api.NotificationSettings
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.Tile
import com.useyuva.app.ui.Tiles
import com.useyuva.app.workspace.MemberSettings
import com.useyuva.app.workspace.Workspace

/** What the member is told about, in all inboxes or in one. */
@Composable
fun EventsPage(settings: MemberSettings, inbox: Inbox?, changes: Changes, onBack: () -> Unit) = SettingsPage(
    inbox?.name ?: stringResource(R.string.when_to_notify), settings.notifications, onBack, settings::loadNotifications,
) { chosen ->
    var asked by rememberSaveable { mutableStateOf<NotificationEvent?>(null) }
    val events = inbox?.let(NotificationEvent::of) ?: NotificationEvent.entries
    val own = inbox?.let { chosen.of(it.id) }

    Tiles(events.map { event -> Tile(stringResource(event.title), summary(event, chosen, inbox)) { asked = event } })
    when {
        !own.isNullOrEmpty() -> R.string.use_all_inboxes
        inbox == null && chosen.defaults.any { (event, channels) -> chosen.events[event] != channels } -> R.string.back_to_defaults
        else -> null
    }?.let { title ->
        Tiles(
            listOf(
                Tile(stringResource(title)) { changes.run { if (inbox == null) settings.resetEvents() else settings.resetEvents(inbox.id) } },
            ),
        )
    }
    asked?.let { EventDialog(it, chosen, inbox, settings, changes) { asked = null } }
}

@Composable
private fun summary(event: NotificationEvent, chosen: NotificationSettings, inbox: Inbox?): String {
    val usual = stringResource((chosen.events[event.key] ?: NotificationChannels.Nothing).title)
    if (inbox == null) return usual
    return chosen.of(inbox.id)[event.key]?.let { stringResource(it.title) } ?: stringResource(R.string.as_all_inboxes_with, usual)
}

private const val AS_USUAL = "usual"

@Composable
private fun EventDialog(
    event: NotificationEvent, chosen: NotificationSettings, inbox: Inbox?, settings: MemberSettings, changes: Changes, onClose: () -> Unit,
) {
    val usual = chosen.events[event.key] ?: NotificationChannels.Nothing
    val now = if (inbox == null) usual else chosen.of(inbox.id)[event.key]
    val choices = NotificationChannels.choices.map { Choice(it.toString(), stringResource(it.title)) }
    ChoiceDialog(
        stringResource(event.title),
        if (inbox == null) choices else listOf(Choice(AS_USUAL, stringResource(R.string.as_all_inboxes), stringResource(usual.title))) + choices,
        now?.toString() ?: AS_USUAL, onClose, stringResource(event.hint),
    ) { choice ->
        val channels = NotificationChannels.choices.firstOrNull { it.toString() == choice }
        changes.run {
            if (inbox != null) settings.set(event, channels, inbox.id) else if (channels != null) settings.set(event, channels)
        }
    }
}

@Composable
fun InboxesPage(workspace: Workspace, onBack: () -> Unit, onOpen: (String) -> Unit) = SettingsPage(
    stringResource(R.string.by_inbox), workspace.settings.notifications, onBack, workspace.settings::loadNotifications,
) { chosen ->
    Tiles(
        workspace.directory.inboxes.filter { it.isReadable }.map { inbox ->
            Tile(inbox.name, if (chosen.of(inbox.id).isEmpty()) null else stringResource(R.string.changed), Icons.Inbox) { onOpen(inbox.id) }
        },
    )
}

private val NotificationChannels.title
    @StringRes get() = when {
        push && email -> R.string.push_and_email
        push -> R.string.push_only
        email -> R.string.email_only
        else -> R.string.notify_nothing
    }

private val NotificationEvent.title
    @StringRes get() = when (this) {
        NotificationEvent.NewLiveConversation -> R.string.on_new_live
        NotificationEvent.NewAsyncConversation -> R.string.on_new_async
        NotificationEvent.MessageInMyConversation -> R.string.on_my_message
        NotificationEvent.MessageInUnassignedConversation -> R.string.on_unassigned_message
        NotificationEvent.AssignedToMe -> R.string.on_assigned
        NotificationEvent.AssignedToMyTeam -> R.string.on_team_assigned
        NotificationEvent.Mentioned -> R.string.on_mentioned
        NotificationEvent.SlaWarning -> R.string.on_sla_warning
        NotificationEvent.SlaBreached -> R.string.on_sla_breached
        NotificationEvent.ForwardAnswer -> R.string.on_forward_answer
        NotificationEvent.ScheduledSendFailed -> R.string.on_schedule_failed
        NotificationEvent.MailForwarded -> R.string.on_mail_filter
        NotificationEvent.SnoozeReturned -> R.string.on_snooze_returned
        NotificationEvent.FollowedActivity -> R.string.on_followed
        NotificationEvent.ReplyFailed -> R.string.on_reply_failed
        NotificationEvent.RatedBad -> R.string.on_rated_bad
    }

private val NotificationEvent.hint
    @StringRes get() = when (this) {
        NotificationEvent.NewLiveConversation -> R.string.on_new_live_hint
        NotificationEvent.NewAsyncConversation -> R.string.on_new_async_hint
        NotificationEvent.MessageInMyConversation -> R.string.on_my_message_hint
        NotificationEvent.MessageInUnassignedConversation -> R.string.on_unassigned_message_hint
        NotificationEvent.AssignedToMe -> R.string.on_assigned_hint
        NotificationEvent.AssignedToMyTeam -> R.string.on_team_assigned_hint
        NotificationEvent.Mentioned -> R.string.on_mentioned_hint
        NotificationEvent.SlaWarning, NotificationEvent.SlaBreached -> R.string.on_sla_hint
        NotificationEvent.ForwardAnswer -> R.string.on_forward_answer_hint
        NotificationEvent.ScheduledSendFailed -> R.string.on_schedule_failed_hint
        NotificationEvent.MailForwarded -> R.string.on_mail_filter_hint
        NotificationEvent.SnoozeReturned -> R.string.on_snooze_returned_hint
        NotificationEvent.FollowedActivity -> R.string.on_followed_hint
        NotificationEvent.ReplyFailed -> R.string.on_reply_failed_hint
        NotificationEvent.RatedBad -> R.string.on_rated_bad_hint
    }
