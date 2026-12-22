package com.useyuva.app.ui.thread

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.api.Attachment
import com.useyuva.app.api.FullEmail
import com.useyuva.app.api.Message
import com.useyuva.app.api.Requests
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.Tints
import com.useyuva.app.ui.clock
import com.useyuva.app.ui.dayAndTime
import com.useyuva.app.ui.title
import com.useyuva.app.workspace.Timeline
import com.useyuva.app.workspace.quietly
import java.time.LocalDate

/** What the rows of a thread share. */
class ThreadContext(val timeline: Timeline, val pictures: Pictures, val changes: Changes) {
    val workspace get() = timeline.workspace
}

private val Side = 48.dp

@Composable
fun DayRow(date: LocalDate) = Text(
    date.title(),
    Modifier.fillMaxWidth().padding(top = 20.dp, bottom = 4.dp).semantics { heading() },
    color = MaterialTheme.colorScheme.onSurfaceVariant,
    style = MaterialTheme.typography.labelLarge,
    textAlign = TextAlign.Center,
)

@Composable
fun EventRow(message: Message, context: ThreadContext) {
    val time = message.createdAt.clock()
    val text = context.timeline.textOf(message)
    Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text,
            Modifier.semantics { contentDescription = "$text, $time" },
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodySmall,
            textAlign = TextAlign.Center,
        )
        if (message.event?.type == Message.Event.Type.RATED && message.body.isNotEmpty()) {
            Text("“${message.body}”", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
        }
    }
}

@Composable
fun MessageRow(message: Message, starts: Boolean, ends: Boolean, context: ThreadContext) {
    val isOurs = message.isOurs
    val alignment = if (isOurs) Alignment.End else Alignment.Start
    val state = context.timeline.stateOf(message)
    Column(
        Modifier.fillMaxWidth().padding(
            start = if (isOurs && !message.isLetter) Side else 0.dp,
            top = if (starts) 12.dp else 2.dp,
            end = if (isOurs || message.isLetter) 0.dp else Side,
        ),
        horizontalAlignment = alignment,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (starts) Byline(message, context)
        when {
            message.redactedAt != null -> Removed(message, context)
            message.isLetter -> Letter(message, context)
            message.body.isNotEmpty() -> Bubble(message, starts, ends)
        }
        AttachmentList(message.listed, context.workspace, context.pictures, context.changes, alignment)
        if (ends || state != null) Footer(message, state)
        Actions(message, context)
    }
}

/** What the member can do about a message that did not go out. */
@Composable
private fun Actions(message: Message, context: ThreadContext) {
    val timeline = context.timeline
    var isEditing by rememberSaveable { mutableStateOf(false) }
    if (isEditing) DraftEditor(message, context) { isEditing = false }
    if (message.redactedAt != null) return
    val isMine = message.author.memberId == context.workspace.account.memberId && message.kind == Message.Kind.MESSAGE
    Row {
        when {
            message.delivery?.state == Message.Delivery.State.FAILED ->
                SmallButton(stringResource(R.string.try_again)) { context.changes.run { timeline.retry(message) } }
            !message.draft || !isMine -> Unit
            message.scheduledAt != null ->
                SmallButton(stringResource(R.string.do_not_send)) { context.changes.run { timeline.unschedule(message) } }
            else -> {
                SmallButton(stringResource(R.string.send)) { context.changes.run { timeline.sendDraft(message) } }
                if (message.isEditable) SmallButton(stringResource(R.string.edit)) { isEditing = true }
            }
        }
    }
}

@Composable
private fun Byline(message: Message, context: ThreadContext) {
    val author = context.timeline.name(message.author, message.rule?.name)
    val forward = message.forward
    val (icon, text) = when {
        message.kind == Message.Kind.NOTE -> Icons.Lock to stringResource(R.string.note_by, author)
        forward != null -> Icons.Forward to stringResource(R.string.forwarded_to, author, forward.to.joined())
        else -> Icons.Sparkles.takeIf { message.author.ai } to author
    }
    Row(
        Modifier.padding(horizontal = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val color = MaterialTheme.colorScheme.onSurfaceVariant
        icon?.let { Icon(it, null, Modifier.size(14.dp), tint = color) }
        Text(text, color = color, style = MaterialTheme.typography.labelMedium)
    }
}

/** Rounder where it begins and ends than between the lines of one person. */
fun bubbleShape(isOurs: Boolean, starts: Boolean, ends: Boolean): RoundedCornerShape {
    val top = if (starts) 20.dp else 4.dp
    val bottom = if (ends) 20.dp else 4.dp
    return if (isOurs) RoundedCornerShape(20.dp, top, bottom, 20.dp) else RoundedCornerShape(top, 20.dp, 20.dp, bottom)
}

@Composable
fun bubbleColors(isOurs: Boolean, isNote: Boolean): Pair<Color, Color> = when {
    isNote -> Tints.note to Tints.onNote
    isOurs -> MaterialTheme.colorScheme.primary to MaterialTheme.colorScheme.onPrimary
    else -> MaterialTheme.colorScheme.surfaceBright to MaterialTheme.colorScheme.onSurface
}

@Composable
private fun Bubble(message: Message, starts: Boolean, ends: Boolean) {
    val shape = bubbleShape(message.isOurs, starts, ends)
    val isDraft = message.draft
    val (color, content) = bubbleColors(message.isOurs && !isDraft, message.kind == Message.Kind.NOTE)
    Surface(
        shape = shape,
        color = if (isDraft) Color.Transparent else color,
        contentColor = content,
        modifier = if (isDraft) Modifier.border(1.dp, MaterialTheme.colorScheme.outline, shape) else Modifier,
    ) {
        SelectionContainer {
            Text(linked(message.body), Modifier.padding(horizontal = 14.dp, vertical = 9.dp), style = MaterialTheme.typography.bodyLarge)
        }
    }
}

@Composable
fun linked(text: String): AnnotatedString {
    val context = LocalContext.current
    return remember(text) {
        val style = TextLinkStyles(SpanStyle(textDecoration = TextDecoration.Underline))
        buildAnnotatedString {
            append(text)
            Link.find(text).forEach { link ->
                addLink(LinkAnnotation.Clickable(link.address, style) { context.openOutside(link.address) }, link.start, link.end)
            }
        }
    }
}

@Composable
private fun Removed(message: Message, context: ThreadContext) {
    val who = context.workspace.directory.member(message.redactedBy?.memberId)?.displayName
    val color = MaterialTheme.colorScheme.onSurfaceVariant
    Row(
        Modifier.border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(20.dp)).padding(horizontal = 14.dp, vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Trash, null, Modifier.size(18.dp), tint = color)
        Text(
            who?.let { stringResource(R.string.removed_by, it) } ?: stringResource(R.string.message_removed),
            color = color, fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodyMedium,
        )
    }
}

/** Pictures the letter shows in its text are not listed again. */
private val Message.listed: List<Attachment>
    get() = attachments.filterNot { file -> file.inline && file.contentId != null && html?.contains("cid:${file.contentId}") == true }

@Composable
private fun Footer(message: Message, state: String?) {
    val style = MaterialTheme.typography.labelMedium
    Column(
        Modifier.padding(horizontal = 4.dp),
        horizontalAlignment = if (message.isOurs) Alignment.End else Alignment.Start,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        val time = if (message.scheduledAt == null) message.createdAt.clock() else null
        Text(listOfNotNull(time, state).joinToString(" · "), color = MaterialTheme.colorScheme.onSurfaceVariant, style = style)
        (message.delivery?.error ?: message.sendError?.detail)?.let { Problem(it) }
    }
}

@Composable
fun Problem(text: String) = Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
    Icon(Icons.Error, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.error)
    Text(text, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelMedium)
}

@Composable
private fun Timeline.stateOf(message: Message): String? {
    val scheduled = message.scheduledAt
    val read = conversation?.lastReadByContactAt
    return when {
        scheduled != null -> stringResource(R.string.scheduled_for, scheduled.dayAndTime())
        message.draft -> stringResource(R.string.draft_not_sent)
        message.delivery?.state == Message.Delivery.State.QUEUED -> stringResource(R.string.sending)
        message.delivery?.state == Message.Delivery.State.FAILED -> stringResource(R.string.not_delivered)
        message.direction == Message.Direction.OUT && read != null && read >= message.createdAt &&
            messages.lastOrNull { it.direction == Message.Direction.OUT && !it.draft }?.id == message.id -> stringResource(R.string.seen)
        else -> null
    }
}

/** An e-mail as its sender wrote it. */
@Composable
private fun Letter(message: Message, context: ThreadContext) {
    var showsImages by rememberSaveable { mutableStateOf(false) }
    var full by remember { mutableStateOf<FullEmail?>(null) }
    var isLoadingFull by remember { mutableStateOf(false) }
    Surface(Modifier.fillMaxWidth(), RoundedCornerShape(20.dp), MaterialTheme.colorScheme.surfaceBright) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            message.email?.let { Addresses(it) }
            val pictures = remember(message.id) {
                MailPictures(message.attachments.filter { it.isPicture && it.contentId != null }) {
                    quietly { context.workspace.send(Requests.attachment(it.id)) }
                }
            }
            MailView(full?.fullHtml ?: message.html.orEmpty(), showsImages, pictures)
            val hasRemote = !showsImages && (full?.hasRemoteImages ?: message.email?.hasRemoteImages) == true
            val hasQuoted = full == null && message.email?.quoted == true
            if (!hasRemote && !hasQuoted) return@Column
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (hasRemote) {
                    val hint = stringResource(R.string.load_images_hint)
                    val text = stringResource(R.string.load_images)
                    LetterButton(Icons.Picture, text, Modifier.semantics { contentDescription = "$text. $hint" }) { showsImages = true }
                }
                if (hasQuoted) {
                    LetterButton(Icons.Quote, stringResource(R.string.show_quoted), enabled = !isLoadingFull) {
                        isLoadingFull = true
                        context.changes.run {
                            try {
                                full = context.timeline.fullEmail(message)
                            } finally {
                                isLoadingFull = false
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LetterButton(icon: ImageVector, text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) =
    FilledTonalButton(onClick, ButtonDefaults.shapes(), modifier, enabled, contentPadding = ButtonDefaults.ButtonWithIconContentPadding) {
        Icon(icon, null, Modifier.size(ButtonDefaults.IconSize))
        Text(text, Modifier.padding(start = ButtonDefaults.IconSpacing))
    }

@Composable
private fun Addresses(email: Message.Email) = Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
    val color = MaterialTheme.colorScheme.onSurfaceVariant
    val style = MaterialTheme.typography.bodySmall
    SelectionContainer {
        Column {
            Text(stringResource(R.string.mail_from, email.from), color = color, style = style, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(
                stringResource(R.string.mail_to, (email.to + email.cc).joinToString()),
                color = color, style = style, maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
        }
    }
    if (email.isUnverifiedSender) {
        Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(Icons.Warning, null, Modifier.size(16.dp), tint = Tints.warning)
            Text(stringResource(R.string.unverified_sender), color = Tints.warning, style = style)
        }
    }
}
