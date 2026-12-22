package com.useyuva.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.api.ConversationSummary
import com.useyuva.app.api.FeedItem
import com.useyuva.app.api.Mention
import com.useyuva.app.ui.inbox.displayName
import com.useyuva.app.workspace.Activity
import com.useyuva.app.workspace.Workspace
import java.time.Instant
import kotlinx.coroutines.launch

@Composable
fun ActivityScreen(workspace: Workspace, onBack: () -> Unit, onOpen: (String) -> Unit) {
    val activity = workspace.activity
    val changes = rememberChanges(workspace)
    LaunchedEffect(activity) { activity.follow() }
    LaunchedEffect(activity.shown) { activity.load() }
    PageScaffold(
        stringResource(R.string.activity),
        onBack = onBack,
        actions = { ActivityMenu(activity, changes) },
        under = {
            Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), contentAlignment = Alignment.Center) {
                Switcher(
                    listOf(stringResource(R.string.for_you), stringResource(R.string.mentions)),
                    if (activity.shown.isMentions) 1 else 0,
                    Modifier.widthIn(max = 480.dp),
                ) { activity.choose(activity.shown.copy(isMentions = it == 1)) }
            }
        },
    ) { insets ->
        val direction = LocalLayoutDirection.current
        val scope = rememberCoroutineScope()
        var isRefreshing by remember { mutableStateOf(false) }
        PullToRefreshBox(
            isRefreshing,
            onRefresh = {
                scope.launch {
                    isRefreshing = true
                    activity.load()
                    isRefreshing = false
                }
            },
            Modifier.fillMaxSize().padding(
                start = insets.calculateStartPadding(direction),
                top = insets.calculateTopPadding(),
                end = insets.calculateEndPadding(direction),
            ),
        ) {
            if (activity.isEmpty) {
                Placeholder(activity)
                return@PullToRefreshBox
            }
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, top = 8.dp, end = 16.dp, bottom = 24.dp + insets.calculateBottomPadding()),
                verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
            ) {
                activity.failure?.let { item(key = "stale") { StaleNote(it, activity.updatedAt) } }
                if (activity.shown.isMentions) {
                    itemsIndexed(activity.mentions, key = { _, mention -> mention.note.id }) { index, mention ->
                        MentionRow(mention, index, activity, changes, onOpen, Modifier.animateItem())
                    }
                } else {
                    itemsIndexed(activity.items, key = { _, item -> item.id }) { index, item ->
                        FeedRow(item, index, activity, changes, onOpen, Modifier.animateItem())
                    }
                }
                activity.nextCursor?.let { item(key = "more") { MoreRow(it, activity.failure, activity::loadMore) } }
            }
        }
    }
}

@Composable
private fun ActivityMenu(activity: Activity, changes: Changes) {
    var isOpen by remember { mutableStateOf(false) }
    Box {
        IconButton({ isOpen = true }) { Icon(Icons.More, stringResource(R.string.more_options)) }
        DropdownMenu(isOpen, { isOpen = false }, shape = MaterialTheme.shapes.large) {
            if (activity.hasUnread) {
                MenuItem(stringResource(R.string.mark_all_read), Icons.MailRead) {
                    isOpen = false
                    changes.run { activity.markAllRead() }
                }
            }
            if (activity.shown.isMentions) return@DropdownMenu
            if (activity.hasUnread) HorizontalDivider()
            listOf(
                Triple(FeedItem.State.INBOX, R.string.feed_new, Icons.Bell),
                Triple(FeedItem.State.SNOOZED, R.string.view_snoozed, Icons.Clock),
                Triple(FeedItem.State.DONE, R.string.feed_done, Icons.CheckCircle),
            ).forEach { (state, title, icon) ->
                MenuItem(stringResource(title), icon, trailing = Icons.Check.takeIf { state == activity.shown.state }) {
                    isOpen = false
                    activity.choose(activity.shown.copy(state = state))
                }
            }
        }
    }
}

@Composable
private fun Placeholder(activity: Activity) {
    val failure = activity.failure
    when {
        activity.isLoading && failure == null -> Loading()
        failure != null -> FailureMessage(failure) { activity.load() }
        activity.shown.isMentions ->
            StateMessage(Icons.At, stringResource(R.string.empty_mentions), text = stringResource(R.string.empty_mentions_text))
        activity.shown.state == FeedItem.State.SNOOZED -> StateMessage(Icons.Clock, stringResource(R.string.empty_feed_snoozed))
        activity.shown.state == FeedItem.State.DONE -> StateMessage(Icons.CheckCircle, stringResource(R.string.empty_feed_done))
        else -> StateMessage(Icons.CheckCircle, stringResource(R.string.empty_feed), text = stringResource(R.string.empty_feed_text))
    }
}

@Composable
private fun FeedRow(
    item: FeedItem, index: Int, activity: Activity, changes: Changes, onOpen: (String) -> Unit, modifier: Modifier,
) {
    var isSnoozing by remember { mutableStateOf(false) }
    if (isSnoozing) {
        SnoozeDialog(untilReply = item.conversation != null, onClose = { isSnoozing = false }) { until ->
            changes.run { activity.snooze(item, until) }
        }
    }
    ActivityRow(
        icon = item.event.icon,
        title = item.title(),
        about = item.conversation?.title() ?: item.broadcast?.name ?: item.discussion?.title.orEmpty(),
        text = item.text,
        time = item.returnedAt ?: item.createdAt,
        isUnread = !item.read,
        index = index,
        count = activity.items.size,
        onClick = {
            changes.run { activity.markRead(item) }
            item.conversation?.let { onOpen(it.id) }
        },
        modifier = modifier,
    ) { close ->
        if (!item.read) {
            MenuItem(stringResource(R.string.mark_read), Icons.MailRead) {
                close()
                changes.run { activity.markRead(item) }
            }
        }
        if (item.state == FeedItem.State.DONE) {
            MenuItem(stringResource(R.string.move_back), Icons.Tray) {
                close()
                changes.run { activity.setDone(item, false) }
            }
        } else {
            MenuItem(stringResource(R.string.feed_done), Icons.Check) {
                close()
                changes.run { activity.setDone(item, true) }
            }
            MenuItem(stringResource(R.string.snooze), Icons.Clock) {
                close()
                isSnoozing = true
            }
        }
    }
}

@Composable
private fun MentionRow(
    mention: Mention, index: Int, activity: Activity, changes: Changes, onOpen: (String) -> Unit, modifier: Modifier,
) = ActivityRow(
    icon = Icons.At,
    title = stringResource(R.string.feed_you_mentioned),
    about = mention.conversation.title(),
    text = mention.note.text,
    time = mention.note.createdAt,
    isUnread = !mention.seen,
    index = index,
    count = activity.mentions.size,
    onClick = {
        changes.run { activity.markSeen(mention) }
        onOpen(mention.conversation.id)
    },
    modifier = modifier,
    menu = if (mention.seen) null else { close ->
        MenuItem(stringResource(R.string.mark_read), Icons.MailRead) {
            close()
            changes.run { activity.markSeen(mention) }
        }
    },
)

@Composable
private fun ActivityRow(
    icon: ImageVector,
    title: String,
    about: String,
    text: String?,
    time: Instant,
    isUnread: Boolean,
    index: Int,
    count: Int,
    onClick: () -> Unit,
    modifier: Modifier,
    menu: (@Composable (close: () -> Unit) -> Unit)?,
) {
    var showsMenu by remember { mutableStateOf(false) }
    val scheme = MaterialTheme.colorScheme
    Box(modifier) {
        SegmentedListItem(
            onClick = onClick,
            shapes = ListItemDefaults.segmentedShapes(index, count),
            colors = tileColors(),
            leadingContent = {
                Box(
                    Modifier.size(40.dp).background(if (isUnread) scheme.primaryContainer else scheme.surfaceContainerHighest, CircleShape),
                    contentAlignment = Alignment.Center,
                ) { Icon(icon, null, Modifier.size(20.dp), tint = if (isUnread) scheme.onPrimaryContainer else scheme.onSurfaceVariant) }
            },
            trailingContent = menu?.let { { IconButton({ showsMenu = true }) { Icon(Icons.More, stringResource(R.string.more_options)) } } },
            supportingContent = {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    if (about.isNotEmpty()) Text(about, color = scheme.onSurface, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    if (!text.isNullOrEmpty()) Text(text, maxLines = 3, overflow = TextOverflow.Ellipsis)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (isUnread) {
                            val unread = stringResource(R.string.unread)
                            Box(Modifier.size(8.dp).background(scheme.primary, CircleShape).semantics { contentDescription = unread })
                        }
                        Text(time.inList(), style = MaterialTheme.typography.labelMedium)
                    }
                }
            },
            onLongClick = menu?.let { { showsMenu = true } },
            contentPadding = ItemPadding,
        ) { Text(title, fontWeight = if (isUnread) FontWeight.SemiBold else null) }
        DropdownMenu(showsMenu, { showsMenu = false }, shape = MaterialTheme.shapes.large) { menu?.invoke { showsMenu = false } }
    }
}

@Composable
private fun ConversationSummary.title(): String = subject.ifEmpty { contact.displayName() }

@Composable
private fun FeedItem.title(): String {
    val who = actor ?: stringResource(R.string.someone)
    return when (event) {
        FeedItem.Event.ASSIGNED_TO_ME ->
            if (actor == null) stringResource(R.string.event_assigned_you) else stringResource(R.string.feed_assigned_by, who)
        FeedItem.Event.ASSIGNED_TO_MY_TEAM -> stringResource(R.string.feed_assigned_team)
        FeedItem.Event.MENTIONED -> stringResource(R.string.feed_mentioned_by, who)
        FeedItem.Event.FORWARD_ANSWER -> stringResource(R.string.feed_forward_answer, who)
        FeedItem.Event.SLA_BREACHED -> stringResource(R.string.feed_overdue)
        FeedItem.Event.SCHEDULED_SEND_FAILED -> stringResource(R.string.feed_schedule_failed)
        FeedItem.Event.MAIL_FORWARDED -> stringResource(R.string.feed_mail_forwarded)
        FeedItem.Event.BROADCAST_APPROVAL_REQUESTED -> stringResource(R.string.feed_broadcast_asked, who)
        FeedItem.Event.BROADCAST_CHANGES_REQUESTED -> stringResource(R.string.feed_broadcast_changes, who)
        FeedItem.Event.BROADCAST_APPROVED -> stringResource(R.string.feed_broadcast_approved, who)
        FeedItem.Event.DISCUSSION_POST -> stringResource(R.string.feed_discussion)
        FeedItem.Event.SNOOZE_RETURNED -> stringResource(R.string.feed_snooze_returned)
        FeedItem.Event.FOLLOWED_ACTIVITY -> stringResource(R.string.feed_followed)
        FeedItem.Event.REPLY_FAILED -> stringResource(R.string.feed_reply_failed)
        FeedItem.Event.RATED_BAD -> stringResource(R.string.feed_rated_bad)
        FeedItem.Event.UNKNOWN -> stringResource(R.string.feed_unknown)
    }
}

private val FeedItem.Event.icon get() = when (this) {
    FeedItem.Event.ASSIGNED_TO_ME -> Icons.Person
    FeedItem.Event.ASSIGNED_TO_MY_TEAM -> Icons.People
    FeedItem.Event.MENTIONED -> Icons.At
    FeedItem.Event.FORWARD_ANSWER, FeedItem.Event.MAIL_FORWARDED -> Icons.Forward
    FeedItem.Event.SLA_BREACHED, FeedItem.Event.SNOOZE_RETURNED -> Icons.Clock
    FeedItem.Event.SCHEDULED_SEND_FAILED, FeedItem.Event.REPLY_FAILED -> Icons.BubbleError
    FeedItem.Event.BROADCAST_APPROVAL_REQUESTED, FeedItem.Event.BROADCAST_CHANGES_REQUESTED, FeedItem.Event.BROADCAST_APPROVED ->
        Icons.Megaphone
    FeedItem.Event.DISCUSSION_POST -> Icons.Bubble
    FeedItem.Event.FOLLOWED_ACTIVITY, FeedItem.Event.UNKNOWN -> Icons.Bell
    FeedItem.Event.RATED_BAD -> Icons.ThumbDown
}
