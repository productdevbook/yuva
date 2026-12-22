package com.useyuva.app.ui.thread

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.api.Author
import com.useyuva.app.api.Conversation
import com.useyuva.app.ui.FailureMessage
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.Loading
import com.useyuva.app.ui.MainButton
import com.useyuva.app.ui.MoreRow
import com.useyuva.app.ui.StaleNote
import com.useyuva.app.ui.StateMessage
import com.useyuva.app.ui.Triage
import com.useyuva.app.ui.TriageMenu
import com.useyuva.app.ui.inbox.displayName
import com.useyuva.app.ui.rememberChanges
import com.useyuva.app.ui.rememberTriage
import com.useyuva.app.workspace.Timeline
import com.useyuva.app.workspace.Workspace
import com.useyuva.app.writing.Composer

/** One conversation. [onOpen] shows another in its place, [onLeave] none. */
@Composable
fun ThreadScreen(workspace: Workspace, id: String, onBack: (() -> Unit)?, onLeave: () -> Unit, onOpen: (String) -> Unit) {
    val timeline = remember(workspace, id) { workspace.timeline(id) }
    val changes = rememberChanges(workspace)
    val triage = rememberTriage(workspace, changes, onOpen)
    val color = MaterialTheme.colorScheme.surfaceContainer
    LaunchedEffect(timeline) { timeline.run() }
    Scaffold(
        containerColor = color,
        contentWindowInsets = WindowInsets.safeDrawing,
        topBar = {
            TopAppBar(
                title = {
                    if (timeline.conversation != null) Text(timeline.contact.displayName(), maxLines = 1, overflow = TextOverflow.Ellipsis)
                },
                subtitle = {
                    val subject = timeline.conversation?.subject.orEmpty()
                    if (subject.isNotEmpty()) Text(subject, maxLines = 1, overflow = TextOverflow.Ellipsis)
                },
                navigationIcon = { onBack?.let { IconButton(it) { Icon(Icons.Back, stringResource(R.string.back)) } } },
                actions = {
                    val conversation = timeline.conversation
                    if (timeline.state == Timeline.State.Ready && conversation != null) Actions(conversation, triage, onLeave)
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = color, scrolledContainerColor = color),
            )
        },
    ) { insets ->
        when (val state = timeline.state) {
            Timeline.State.Loading -> Loading(Modifier.padding(insets))
            is Timeline.State.Failed -> FailureMessage(state.failure, Modifier.padding(insets), timeline::load)
            is Timeline.State.Gone -> Gone(state.mergedInto, Modifier.padding(insets), onOpen)
            Timeline.State.Ready -> Thread(timeline, triage, Modifier.padding(insets))
        }
    }
}

@Composable
private fun Actions(conversation: Conversation, triage: Triage, onLeave: () -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    if (triage.canChange(conversation)) {
        if (conversation.status == Conversation.Status.CLOSED) {
            IconButton({ triage.setStatus(conversation, "open") }) { Icon(Icons.Tray, stringResource(R.string.reopen)) }
        } else {
            IconButton({ triage.setStatus(conversation, "closed") }) { Icon(Icons.Check, stringResource(R.string.close)) }
        }
    }
    Box {
        IconButton({ isOpen = true }) { Icon(Icons.More, stringResource(R.string.actions)) }
        TriageMenu(isOpen, { isOpen = false }, conversation, triage, onLeave)
    }
}

@Composable
private fun Gone(mergedInto: String?, modifier: Modifier, onOpen: (String) -> Unit) = StateMessage(
    Icons.BubbleError,
    stringResource(R.string.gone_title),
    modifier,
    stringResource(if (mergedInto == null) R.string.gone_text else R.string.merged_text),
) {
    if (mergedInto != null) {
        MainButton(stringResource(R.string.open_other), isRunning = false, Modifier.padding(top = 12.dp)) { onOpen(mergedInto) }
    }
}

@Composable
private fun Thread(timeline: Timeline, triage: Triage, modifier: Modifier) {
    val workspace = timeline.workspace
    val changes = triage.changes
    val composer = remember(timeline) { Composer(timeline) }
    val list = rememberLazyListState()
    // What the server stored is in the thread already, whether its answer came or not.
    val stored = remember(timeline.messages) { timeline.messages.mapNotNull { it.clientId }.toSet() }
    val waiting = workspace.outbox.items(timeline.id).filter { it.id !in stored }
    val newest = waiting.lastOrNull()?.id
    LaunchedEffect(newest) { if (newest != null) list.animateScrollToItem(0) }
    val context = remember(timeline, changes) { ThreadContext(timeline, Pictures(workspace), changes) }
    val rows = remember(timeline.messages) { ThreadRow.of(timeline.messages).asReversed() }
    Column(modifier.fillMaxSize()) {
        timeline.failure?.let { Centered { StaleNote(it, timeline.updatedAt) } }
        // From the end upwards: what is read stays where it is when letters get their height or the keyboard opens.
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth(),
            list,
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            reverseLayout = true,
        ) {
            // The list holds on to its first item, so what is new appears above this one and in sight.
            item(key = "end") { Spacer(Modifier.height(1.dp)) }
            items(workspace.typists(timeline.id), key = { "typing ${it.type} ${it.memberId} ${it.name}" }) { typist ->
                val name = if (typist.type == Author.Type.CONTACT) {
                    timeline.contact.displayName()
                } else {
                    typist.name ?: stringResource(R.string.a_teammate)
                }
                Centered(Modifier.animateItem()) { StatusLine(Icons.Dots, stringResource(R.string.typing, name)) }
            }
            items(waiting.asReversed(), key = { "outgoing ${it.id}" }) { Centered(Modifier.animateItem()) { OutgoingRow(it, workspace.outbox) } }
            items(rows, key = { it.key }, contentType = { it::class }) { row ->
                Centered(Modifier.animateItem(fadeOutSpec = null)) {
                    when (row) {
                        is ThreadRow.Day -> DayRow(row.date)
                        is ThreadRow.Event -> EventRow(row.message, context)
                        is ThreadRow.Entry -> MessageRow(row.message, row.starts, row.ends, context)
                    }
                }
            }
            timeline.earlier?.let { item(key = "earlier") { MoreRow(it, timeline.failure, timeline::loadEarlier) } }
        }
        val conversation = timeline.conversation
        val canChange = conversation != null && triage.canChange(conversation)
        Status(timeline, onTake = if (canChange) ({ triage.take(conversation) }) else null)
        if (canChange) Centered { ComposerView(composer, changes) }
    }
}

/** No wider than what can be read well. */
@Composable
private fun Centered(modifier: Modifier = Modifier, content: @Composable () -> Unit) =
    Box(modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { Box(Modifier.widthIn(max = 760.dp).fillMaxWidth()) { content() } }

/** Who else is here and who answers. */
@Composable
private fun Status(timeline: Timeline, onTake: (() -> Unit)?) {
    val viewers = timeline.workspace.viewers(timeline.id)
    val isHandling = timeline.conversation?.isAgentHandling == true
    Centered(Modifier.animateContentSize()) {
        Column(Modifier.padding(horizontal = 16.dp)) {
            if (isHandling) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.weight(1f)) { StatusLine(Icons.Sparkles, stringResource(R.string.agent_answering), isActive = true) }
                    onTake?.let { SmallButton(stringResource(R.string.take_over), onClick = it) }
                }
            }
            if (viewers.isNotEmpty()) StatusLine(Icons.Eye, stringResource(R.string.also_here, viewers.joined()))
        }
    }
}

@Composable
private fun StatusLine(icon: ImageVector, text: String, isActive: Boolean = false) {
    val color = if (isActive) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Row(
        Modifier.padding(horizontal = 4.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, Modifier.size(18.dp), tint = color)
        Text(text, color = color, style = MaterialTheme.typography.bodyMedium)
    }
}
