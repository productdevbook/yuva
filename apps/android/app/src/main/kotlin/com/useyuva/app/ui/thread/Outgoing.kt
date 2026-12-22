package com.useyuva.app.ui.thread

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.dayAndTime
import com.useyuva.app.writing.Outbox
import com.useyuva.app.writing.Outgoing
import com.useyuva.app.writing.Reply

/** A reply or note the server does not have yet, at the end of the thread. */
@Composable
fun OutgoingRow(item: Outgoing, outbox: Outbox) = Column(
    Modifier.fillMaxWidth().padding(start = 48.dp, top = 12.dp),
    horizontalAlignment = Alignment.End,
    verticalArrangement = Arrangement.spacedBy(4.dp),
) {
    val (color, content) = bubbleColors(isOurs = true, isNote = item.reply.kind == Reply.Kind.Note)
    if (item.reply.text.isNotEmpty()) {
        Surface(
            Modifier.alpha(if (item.state == Outgoing.State.Waiting) 0.7f else 1f), bubbleShape(isOurs = true, starts = true, ends = true),
            color, content,
        ) { Text(item.reply.text, Modifier.padding(horizontal = 14.dp, vertical = 9.dp), style = MaterialTheme.typography.bodyLarge) }
    }
    val files = item.reply.files.map { it.name } + item.reply.savedFiles.map { it.filename }
    if (files.isNotEmpty()) {
        Aside(Modifier.padding(end = 4.dp)) {
            SmallIcon(Icons.Clip)
            SmallText(files.joinToString())
        }
    }
    OutgoingState(item, outbox) { outbox.edit(item.id) }
}

/** How far it is, and what the member can do about it. */
@Composable
fun OutgoingState(item: Outgoing, outbox: Outbox, onEdit: () -> Unit) {
    val problem = when (val state = item.state) {
        Outgoing.State.Waiting -> null
        is Outgoing.State.Refused -> state.detail ?: stringResource(R.string.not_accepted)
        Outgoing.State.Expired -> stringResource(R.string.expired)
    }
    if (problem != null) {
        Problem(problem)
        FlowRow {
            SmallButton(stringResource(R.string.send_again)) { outbox.sendAgain(item.id) }
            if (outbox.canTakeBack(item)) SmallButton(stringResource(R.string.edit), onClick = onEdit)
            SmallButton(stringResource(R.string.delete), isDanger = true) { outbox.delete(item.id) }
        }
        return
    }
    val isStuck = outbox.isInterrupted && item.id != outbox.sending
    val time = item.sendAt
    Aside {
        if (isStuck) SmallIcon(Icons.Offline)
        SmallText(
            when {
                isStuck -> stringResource(R.string.waiting_connection)
                time != null -> stringResource(R.string.scheduling_for, time.dayAndTime())
                else -> stringResource(R.string.sending)
            },
        )
        if (outbox.canTakeBack(item)) {
            SmallButton(stringResource(if (outbox.isInterrupted) R.string.edit else R.string.undo), onClick = onEdit)
        }
    }
}

@Composable
private fun Aside(modifier: Modifier = Modifier, content: @Composable () -> Unit) = Row(
    modifier,
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
) { content() }

@Composable
private fun SmallIcon(icon: ImageVector) =
    Icon(icon, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)

@Composable
private fun SmallText(text: String) = Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelMedium)

@Composable
fun SmallButton(text: String, isDanger: Boolean = false, onClick: () -> Unit) = TextButton(
    onClick,
    shapes = ButtonDefaults.shapes(),
    colors = if (isDanger) ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error) else ButtonDefaults.textButtonColors(),
    contentPadding = PaddingValues(horizontal = 12.dp),
) { Text(text) }
