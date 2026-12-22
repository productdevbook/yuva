package com.useyuva.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.ui.thread.OutgoingState
import com.useyuva.app.writing.Outbox
import com.useyuva.app.writing.Reply

/** Says that something the member wrote has not left the device. */
@Composable
fun OutboxNotice(outbox: Outbox, onClick: () -> Unit) {
    val stopped = outbox.stopped
    if (stopped == 0 && !(outbox.isInterrupted && outbox.items.isNotEmpty())) return
    val colors = MaterialTheme.colorScheme
    Surface(
        onClick,
        Modifier.fillMaxWidth()
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
            .padding(horizontal = 16.dp, vertical = 4.dp),
        shape = MaterialTheme.shapes.large,
        color = if (stopped > 0) colors.errorContainer else colors.secondaryContainer,
    ) {
        Row(
            Modifier.heightIn(min = 48.dp).padding(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(if (stopped > 0) Icons.Error else Icons.Outbox, null, Modifier.size(20.dp))
            Text(
                if (stopped > 0) stringResource(R.string.not_sent_count, stopped) else stringResource(R.string.waiting_count, outbox.items.size),
                style = MaterialTheme.typography.titleSmall,
            )
        }
    }
}

/** Everything of this workspace that was not sent, also when its conversation is gone. */
@Composable
fun OutboxScreen(outbox: Outbox, onBack: () -> Unit, onOpen: (String) -> Unit) =
    PageScaffold(stringResource(R.string.not_sent_yet), onBack = onBack) { insets ->
        if (outbox.items.isEmpty()) {
            StateMessage(Icons.CheckCircle, stringResource(R.string.everything_sent), Modifier.padding(insets))
            return@PageScaffold
        }
        LazyColumn(
            Modifier.fillMaxSize().padding(insets),
            contentPadding = PaddingValues(start = 16.dp, top = 8.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
        ) {
            items(outbox.items, key = { it.id }) { item ->
                Surface(Modifier.animateItem().fillMaxWidth(), MaterialTheme.shapes.large, MaterialTheme.colorScheme.surfaceBright) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            val icon = if (item.reply.kind == Reply.Kind.Note) Icons.Lock else Icons.Reply
                            Icon(icon, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(item.recipient.ifEmpty { stringResource(R.string.customer) }, style = MaterialTheme.typography.titleMediumEmphasized)
                        }
                        if (item.reply.text.isNotEmpty()) Text(item.reply.text, maxLines = 6, overflow = TextOverflow.Ellipsis)
                        OutgoingState(item, outbox) {
                            outbox.edit(item.id)
                            onOpen(item.conversationId)
                        }
                        FilledTonalButton({ onOpen(item.conversationId) }, ButtonDefaults.shapes()) {
                            Text(stringResource(R.string.open_conversation))
                        }
                    }
                }
            }
        }
    }
