package com.useyuva.app.ui.inbox

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.api.Author
import com.useyuva.app.api.Conversation
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.ItemPadding
import com.useyuva.app.ui.Tints
import com.useyuva.app.ui.Triage
import com.useyuva.app.ui.TriageMenu
import com.useyuva.app.ui.WorkspaceTile
import com.useyuva.app.ui.dayAndTime
import com.useyuva.app.ui.inList
import com.useyuva.app.ui.tileColors
import com.useyuva.app.workspace.ConversationList
import com.useyuva.app.workspace.Workspace
import kotlinx.coroutines.launch

@Composable
fun ConversationRow(
    conversation: Conversation,
    workspace: Workspace,
    filter: ConversationList.Filter,
    isSelected: Boolean,
    index: Int,
    count: Int,
    triage: Triage,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var showsMenu by remember { mutableStateOf(false) }
    val isUnread = conversation.unread == true
    val isLargeText = LocalDensity.current.fontScale >= 1.5f
    val name = conversation.contact.displayName()
    Swipeable(conversation, triage, ListItemDefaults.segmentedShapes(index, count).shape, modifier) {
        SegmentedListItem(
            selected = isSelected,
            onClick = onOpen,
            shapes = ListItemDefaults.segmentedShapes(index, count),
            colors = tileColors(),
            leadingContent = if (isLargeText) null else ({ WorkspaceTile(name, conversation.contactId, 40.dp) }),
            supportingContent = {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    if (isLargeText) Facts(conversation, isUnread)
                    if (conversation.subject.isNotEmpty()) {
                        Text(
                            conversation.subject,
                            color = MaterialTheme.colorScheme.onSurface,
                            fontWeight = if (isUnread) FontWeight.SemiBold else null,
                            maxLines = if (isLargeText) 3 else 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    conversation.lastMessage?.let { Preview(it) }
                    Footer(conversation, workspace, filter)
                }
            },
            onLongClick = { showsMenu = true },
            onLongClickLabel = stringResource(R.string.more_options),
            contentPadding = ItemPadding,
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    name, Modifier.weight(1f),
                    fontWeight = if (isUnread) FontWeight.Bold else null, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                if (!isLargeText) Facts(conversation, isUnread)
            }
        }
        TriageMenu(showsMenu, { showsMenu = false }, conversation, triage)
    }
}

/** Towards the start closes or reopens it, towards the end asks until when to snooze it. The row comes back on its own. */
@Composable
private fun Swipeable(
    conversation: Conversation, triage: Triage, shape: Shape, modifier: Modifier, content: @Composable () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val state = rememberSwipeToDismissBoxState()
    val isClosed = conversation.status == Conversation.Status.CLOSED
    SwipeToDismissBox(
        state,
        backgroundContent = {
            when (state.dismissDirection) {
                SwipeToDismissBoxValue.StartToEnd -> Behind(
                    Icons.Clock, stringResource(R.string.snooze), Alignment.CenterStart, shape,
                    MaterialTheme.colorScheme.secondaryContainer, MaterialTheme.colorScheme.onSecondaryContainer,
                )
                SwipeToDismissBoxValue.EndToStart -> Behind(
                    if (isClosed) Icons.Tray else Icons.Check, stringResource(if (isClosed) R.string.reopen else R.string.close),
                    Alignment.CenterEnd, shape, MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.onPrimary,
                )
                SwipeToDismissBoxValue.Settled -> Unit
            }
        },
        modifier = modifier,
        gesturesEnabled = triage.canChange(conversation),
        onDismiss = { direction ->
            scope.launch { state.reset() }
            when (direction) {
                SwipeToDismissBoxValue.StartToEnd -> triage.ask(Triage.Question.Snooze, conversation)
                SwipeToDismissBoxValue.EndToStart -> triage.setStatus(conversation, if (isClosed) "open" else "closed")
                SwipeToDismissBoxValue.Settled -> Unit
            }
        },
    ) { Box { content() } }
}

@Composable
private fun Behind(icon: ImageVector, text: String, alignment: Alignment, shape: Shape, color: Color, content: Color) =
    Box(Modifier.fillMaxSize().background(color, shape).padding(horizontal = 24.dp), contentAlignment = alignment) {
        Icon(icon, text, tint = content)
    }

@Composable
private fun Facts(conversation: Conversation, isUnread: Boolean) {
    val color = MaterialTheme.colorScheme.onSurfaceVariant
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
        when (conversation.priority) {
            Conversation.Priority.URGENT -> Fact(Icons.Warning, stringResource(R.string.priority_urgent), MaterialTheme.colorScheme.error)
            Conversation.Priority.HIGH -> Fact(Icons.Warning, stringResource(R.string.high_priority), Tints.warning)
            else -> Unit
        }
        if (conversation.starred == true) Fact(Icons.StarFilled, stringResource(R.string.view_starred), Tints.star)
        if (conversation.hasAttachments == true) Fact(Icons.Clip, stringResource(R.string.has_attachments), color)
        Text(
            conversation.lastActivityAt.inList(),
            color = if (isUnread) MaterialTheme.colorScheme.primary else color,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = if (isUnread) FontWeight.Bold else null,
        )
        if (isUnread) {
            val unread = stringResource(R.string.unread)
            Box(Modifier.size(10.dp).background(MaterialTheme.colorScheme.primary, CircleShape).semantics { contentDescription = unread })
        }
    }
}

@Composable
private fun Fact(icon: ImageVector, text: String, color: Color) = Icon(icon, text, Modifier.size(16.dp), tint = color)

@Composable
private fun Preview(message: Conversation.Preview) {
    if (message.redacted) {
        Text(stringResource(R.string.message_removed), fontStyle = FontStyle.Italic)
        return
    }
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        if (message.authorType != Author.Type.CONTACT) Icon(Icons.Reply, null, Modifier.size(16.dp).align(Alignment.Top))
        Text(message.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

/** Only what the view and the filter do not already say. */
@Composable
private fun Footer(conversation: Conversation, workspace: Workspace, filter: ConversationList.Filter) {
    val directory = workspace.directory
    val isSearch = filter.search.isNotEmpty()
    val status = conversation.status.title()
    val facts = buildList {
        if (filter.inboxId == null && directory.inboxes.size > 1) directory.inbox(conversation.inboxId)?.let { add(it.name) }
        if (filter.view != ConversationList.View.Mine || isSearch) directory.member(conversation.assigneeId)?.let { add(it.displayName) }
        directory.team(conversation.teamId)?.let { add(it.name) }
        val until = conversation.snoozeUntil
        if (conversation.status == Conversation.Status.SNOOZED && until != null) {
            add(stringResource(R.string.until, until.dayAndTime()))
        } else if ((filter.view == ConversationList.View.All || isSearch) && conversation.status != Conversation.Status.OPEN) {
            status?.let { add(it) }
        }
    }
    if (facts.isEmpty() && !conversation.isAgentHandling) return
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        val style = MaterialTheme.typography.labelMedium
        if (conversation.isAgentHandling) {
            val color = MaterialTheme.colorScheme.primary
            Icon(Icons.Sparkles, null, Modifier.size(16.dp), tint = color)
            Text(stringResource(R.string.agent_answering_short), color = color, style = style, maxLines = 1)
        }
        if (facts.isNotEmpty()) Text(facts.joinToString(" · "), style = style, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
fun Conversation.Person?.displayName(): String =
    this?.name?.ifEmpty { email }?.takeIf { it.isNotEmpty() } ?: stringResource(R.string.customer)

@Composable
fun Conversation.Status.title(): String? = when (this) {
    Conversation.Status.OPEN -> stringResource(R.string.status_open)
    Conversation.Status.PENDING -> stringResource(R.string.status_pending)
    Conversation.Status.SNOOZED -> stringResource(R.string.view_snoozed)
    Conversation.Status.CLOSED -> stringResource(R.string.view_closed)
    Conversation.Status.UNKNOWN -> null
}
