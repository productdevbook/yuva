package com.useyuva.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.api.AppJson
import com.useyuva.app.api.Conversation
import com.useyuva.app.api.Member
import com.useyuva.app.api.decodeOrNull
import com.useyuva.app.api.fields
import com.useyuva.app.api.strings
import com.useyuva.app.api.time
import com.useyuva.app.workspace.Failure
import com.useyuva.app.workspace.Workspace
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive

/** What a member can do with a conversation, in the list and in the open conversation. */
class Triage(val workspace: Workspace, val changes: Changes, asked: MutableState<Asked?>) {
    enum class Question { Assign, Labels, Priority, Snooze, Contact }

    @Serializable
    data class Asked(val question: Question, val conversation: Conversation)

    var asked by asked
        private set

    fun canChange(conversation: Conversation) = workspace.directory.inbox(conversation.inboxId)?.isWritable == true

    fun ask(question: Question, conversation: Conversation) {
        asked = Asked(question, conversation)
    }

    fun close() {
        asked = null
    }

    fun change(conversation: Conversation, vararg changed: Pair<String, JsonElement>, then: () -> Unit = {}) = changes.run {
        workspace.change(conversation.id, fields(*changed))
        then()
    }

    fun setStatus(conversation: Conversation, status: String) = change(conversation, "status" to JsonPrimitive(status))

    fun take(conversation: Conversation) = change(conversation, "assignee_id" to JsonPrimitive(workspace.account.memberId))
}

private val askedSaver = Saver<Triage.Asked?, String>(
    save = { asked -> asked?.let { AppJson.encodeToString(Triage.Asked.serializer(), it) }.orEmpty() },
    restore = { AppJson.decodeOrNull(Triage.Asked.serializer(), it) },
)

/** [onOpen] shows another conversation of the contact. */
@Composable
fun rememberTriage(workspace: Workspace, changes: Changes, onOpen: (String) -> Unit): Triage {
    val asked = rememberSaveable(stateSaver = askedSaver) { mutableStateOf(null) }
    val triage = remember(workspace, changes) { Triage(workspace, changes, asked) }
    val (question, conversation) = triage.asked ?: return triage
    when (question) {
        Triage.Question.Assign -> AssignDialog(conversation, triage)
        Triage.Question.Labels -> LabelsDialog(conversation, triage)
        Triage.Question.Priority -> PriorityDialog(conversation, triage)
        Triage.Question.Snooze -> SnoozeDialog(untilReply = false, onClose = triage::close) { until ->
            if (until != null) triage.change(conversation, "status" to JsonPrimitive("snoozed"), "snooze_until" to time(until))
        }
        Triage.Question.Contact -> ContactScreen(conversation, workspace, triage::close) {
            triage.close()
            onOpen(it)
        }
    }
    return triage
}

/** [onLeave] is called after a change that puts the conversation away. */
@Composable
fun TriageMenu(isOpen: Boolean, onClose: () -> Unit, conversation: Conversation, triage: Triage, onLeave: () -> Unit = {}) =
    Menu(isOpen, onClose) {
        val item = @Composable { text: Int, icon: ImageVector, isDanger: Boolean, action: () -> Unit ->
            MenuItem(stringResource(text), icon, isDanger) {
                onClose()
                action()
            }
        }
        item(R.string.contact, Icons.Person, false) { triage.ask(Triage.Question.Contact, conversation) }
        if (triage.canChange(conversation)) {
            HorizontalDivider()
            if (conversation.assigneeId != triage.workspace.account.memberId) {
                item(if (conversation.isAgentHandling) R.string.take_over else R.string.assign_to_me, Icons.Hand, false) { triage.take(conversation) }
            }
            item(R.string.assign_more, Icons.PersonAdd, false) { triage.ask(Triage.Question.Assign, conversation) }
            item(R.string.labels_more, Icons.Tag, false) { triage.ask(Triage.Question.Labels, conversation) }
            item(R.string.priority, Icons.Flag, false) { triage.ask(Triage.Question.Priority, conversation) }
            HorizontalDivider()
            if (conversation.status != Conversation.Status.OPEN) {
                item(R.string.reopen, Icons.Tray, false) { triage.setStatus(conversation, "open") }
            }
            if (conversation.status != Conversation.Status.PENDING) {
                item(R.string.set_pending, Icons.Pending, false) { triage.setStatus(conversation, "pending") }
            }
            item(R.string.snooze_more, Icons.Clock, false) { triage.ask(Triage.Question.Snooze, conversation) }
            if (conversation.status != Conversation.Status.CLOSED) {
                item(R.string.close, Icons.CheckCircle, false) { triage.setStatus(conversation, "closed") }
            }
        }
        HorizontalDivider()
        val isStarred = conversation.starred == true
        item(if (isStarred) R.string.remove_star else R.string.star, if (isStarred) Icons.StarFilled else Icons.Star, false) {
            triage.changes.run { triage.workspace.setStarred(!isStarred, conversation) }
        }
        val isUnread = conversation.unread == true
        item(if (isUnread) R.string.mark_read else R.string.mark_unread, if (isUnread) Icons.MailRead else Icons.MailUnread, false) {
            triage.changes.run {
                triage.workspace.setUnread(!isUnread, conversation.id)
                if (!isUnread) onLeave()
            }
        }
        if (!triage.canChange(conversation)) return@Menu
        if (conversation.spam) {
            item(R.string.not_spam, Icons.ShieldCheck, false) { triage.change(conversation, "spam" to JsonPrimitive(false)) }
        } else {
            item(R.string.mark_spam, Icons.Shield, true) { triage.change(conversation, "spam" to JsonPrimitive(true), then = onLeave) }
        }
    }

@Composable
private fun PriorityDialog(conversation: Conversation, triage: Triage) {
    val choices = listOf(
        Triple("urgent", Conversation.Priority.URGENT, R.string.priority_urgent), Triple("high", Conversation.Priority.HIGH, R.string.priority_high),
        Triple("normal", Conversation.Priority.NORMAL, R.string.priority_normal), Triple("low", Conversation.Priority.LOW, R.string.priority_low),
    )
    ListDialog(stringResource(R.string.priority), triage::close) {
        items(choices.size) { index ->
            val (value, priority, title) = choices[index]
            ChoiceRow(stringResource(title), priority == conversation.priority, index, choices.size, { PriorityIcon(priority) }) {
                triage.close()
                if (priority != conversation.priority) triage.change(conversation, "priority" to JsonPrimitive(value))
            }
        }
    }
}

@Composable
private fun PriorityIcon(priority: Conversation.Priority) = Icon(
    if (priority == Conversation.Priority.URGENT || priority == Conversation.Priority.HIGH) Icons.Warning else Icons.Flag,
    null,
    tint = when (priority) {
        Conversation.Priority.URGENT -> MaterialTheme.colorScheme.error
        Conversation.Priority.HIGH -> Tints.warning
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    },
)

private class Assignee(val title: String, val icon: ImageVector, val isChosen: Boolean, val change: Pair<String, JsonElement>)

/** Who works on a conversation: a member, a team, both or nobody. */
@Composable
private fun AssignDialog(conversation: Conversation, triage: Triage) {
    val workspace = triage.workspace
    val me = workspace.account.memberId
    var members by remember { mutableStateOf<List<Member>?>(null) }
    var failure by remember { mutableStateOf<Failure?>(null) }
    var search by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(conversation.inboxId) {
        val inbox = workspace.directory.inbox(conversation.inboxId) ?: return@LaunchedEffect
        try {
            members = workspace.members(inbox)
        } catch (error: Exception) {
            failure = Failure.of(error)
        }
    }
    fun member(id: String?) = "assignee_id" to (id?.let(::JsonPrimitive) ?: JsonNull)
    fun team(id: String?) = "team_id" to (id?.let(::JsonPrimitive) ?: JsonNull)
    val known = members.orEmpty()
    val first = listOfNotNull(
        Assignee(stringResource(R.string.nobody), Icons.PersonOff, conversation.assigneeId == null, member(null)),
        if (known.any { it.id == me }) Assignee(stringResource(R.string.me), Icons.Person, conversation.assigneeId == me, member(me)) else null,
    )
    val others = known.filter { it.id != me && it.displayName.contains(search, ignoreCase = true) }
        .map { Assignee(it.displayName, Icons.Person, conversation.assigneeId == it.id, member(it.id)) }
    val teams = workspace.directory.teams.filter { conversation.inboxId in it.inboxIds && it.name.contains(search, ignoreCase = true) }
        .map { Assignee(it.name, Icons.People, conversation.teamId == it.id, team(it.id)) }
    val none = Assignee(stringResource(R.string.no_team), Icons.PersonOff, conversation.teamId == null, team(null))
    val groups = listOf(
        null to if (search.isEmpty()) first else emptyList(),
        stringResource(R.string.members) to others,
        stringResource(R.string.teams) to if (teams.isNotEmpty() && search.isEmpty()) listOf(none) + teams else teams,
    )
    ListDialog(
        stringResource(R.string.assign), triage::close, search, stringResource(R.string.search_people), { search = it },
        placeholder = failure?.message() ?: if (members == null) stringResource(R.string.loading) else null,
    ) {
        groups.filter { it.second.isNotEmpty() }.forEach { (title, rows) ->
            title?.let { item { SectionTitle(it) } }
            items(rows.size) { index ->
                val row = rows[index]
                ChoiceRow(row.title, row.isChosen, index, rows.size, { Icon(row.icon, null) }) {
                    triage.close()
                    if (!row.isChosen) triage.change(conversation, row.change)
                }
            }
        }
    }
}

@Composable
private fun LabelsDialog(conversation: Conversation, triage: Triage) {
    val saver = listSaver<Set<String>, String>(save = { it.toList() }, restore = { it.toSet() })
    var chosen by rememberSaveable(stateSaver = saver) { mutableStateOf(conversation.labels.toSet()) }
    var search by rememberSaveable { mutableStateOf("") }
    val all = triage.workspace.directory.labels
    val shown = all.filter { it.name.contains(search, ignoreCase = true) }
    ListDialog(
        stringResource(R.string.labels), triage::close, search, stringResource(R.string.search_labels), if (all.isEmpty()) null else ({ search = it }),
        confirm = {
            TextButton(
                {
                    triage.close()
                    if (chosen != conversation.labels.toSet()) triage.change(conversation, "labels" to strings(chosen.sorted()))
                },
                shapes = ButtonDefaults.shapes(),
            ) { Text(stringResource(R.string.done)) }
        },
        placeholder = when {
            all.isEmpty() -> stringResource(R.string.no_labels) + "\n" + stringResource(R.string.labels_text)
            shown.isEmpty() -> stringResource(R.string.nothing_found, search)
            else -> null
        },
    ) {
        items(shown.size, key = { shown[it].id }) { index ->
            val label = shown[index]
            val isChosen = label.id in chosen
            ChoiceRow(label.name, isChosen, index, shown.size, { LabelDot(label.color) }) {
                chosen = if (isChosen) chosen - label.id else chosen + label.id
            }
        }
    }
}

/** The server writes a colour as `#rrggbb`. */
@Composable
private fun LabelDot(color: String) {
    val known = color.removePrefix("#").takeIf { it.length == 6 }?.toLongOrNull(16)
    Box(Modifier.size(14.dp).background(known?.let { Color(0xFF000000 or it) } ?: MaterialTheme.colorScheme.outline, CircleShape))
}
