package com.useyuva.app.ui.thread

import android.text.format.Formatter
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.InputChip
import androidx.compose.material3.InputChipDefaults
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.SplitButtonDefaults
import androidx.compose.material3.SplitButtonLayout
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.ListDialog
import com.useyuva.app.ui.Menu
import com.useyuva.app.ui.MenuItem
import com.useyuva.app.ui.Switcher
import com.useyuva.app.ui.TimeDialog
import com.useyuva.app.ui.Tints
import com.useyuva.app.ui.message
import com.useyuva.app.ui.plainField
import com.useyuva.app.ui.tileColors
import com.useyuva.app.writing.Composer
import com.useyuva.app.writing.Reply

/** Floats below the thread and opens up when it is written in. */
@Composable
fun ComposerView(composer: Composer, changes: Changes) {
    val reply = composer.reply
    val isNote = reply.kind == Reply.Kind.Note
    val focus = remember { FocusRequester() }
    var isFocused by remember { mutableStateOf(false) }
    var isChoosingCanned by rememberSaveable { mutableStateOf(false) }
    val isOpen = isFocused || !reply.isEmpty || composer.isAttaching
    val color by animateColorAsState(if (isNote) Tints.note else MaterialTheme.colorScheme.surfaceBright)

    LaunchedEffect(composer, composer.inboxId) { composer.load() }
    if (isChoosingCanned) CannedDialog(composer) { isChoosingCanned = false }

    Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Suggestions(composer)
        Surface(
            Modifier.fillMaxWidth(), MaterialTheme.shapes.extraLarge, color,
            if (isNote) Tints.onNote else MaterialTheme.colorScheme.onSurface, shadowElevation = 2.dp,
        ) {
            Column(Modifier.animateContentSize(MaterialTheme.motionScheme.fastSpatialSpec())) {
                Files(composer)
                Field(composer, isNote, Modifier.focusRequester(focus).onFocusChanged { isFocused = it.isFocused })
                if (!isOpen) return@Column
                if (composer.hasSignature) Signature(composer)
                Controls(
                    composer, isNote, changes,
                    onCanned = { isChoosingCanned = true },
                    onMention = {
                        composer.startMention()
                        focus.requestFocus()
                    },
                )
            }
        }
    }
}

@Composable
private fun Field(composer: Composer, isNote: Boolean, modifier: Modifier) {
    val text = composer.reply.text
    var typed by remember { mutableStateOf(TextFieldValue(text, TextRange(text.length))) }
    // What the app wrote itself, such as a canned reply, is gone on with at its end.
    val shown = if (typed.text == text) typed else TextFieldValue(text, TextRange(text.length))
    val hint = stringResource(if (isNote) R.string.note_hint else R.string.reply)
    TextField(
        value = shown,
        onValueChange = {
            typed = it
            composer.write(it.text)
        },
        modifier = modifier.fillMaxWidth().semantics { contentDescription = hint },
        placeholder = { Text(hint) },
        maxLines = 8,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        colors = plainField(content = if (isNote) Tints.onNote else MaterialTheme.colorScheme.onSurface),
    )
}

@Composable
private fun Signature(composer: Composer) {
    val isSigned = composer.reply.isSigned
    FilterChip(
        selected = isSigned,
        onClick = { composer.sign(!isSigned) },
        label = {
            Text(
                stringResource(R.string.signature) + "  " + composer.signature.lines().filter { it.isNotBlank() }.joinToString(" · "),
                maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        },
        modifier = Modifier.padding(horizontal = 12.dp),
        leadingIcon = if (isSigned) ({ Icon(Icons.Check, null, Modifier.size(FilterChipDefaults.IconSize)) }) else null,
        shapes = FilterChipDefaults.shapes(),
    )
}

// Controls

@Composable
private fun Controls(composer: Composer, isNote: Boolean, changes: Changes, onCanned: () -> Unit, onMention: () -> Unit) = Row(
    Modifier.fillMaxWidth().padding(start = 4.dp, end = 8.dp, bottom = 4.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    InsertButton(composer, isNote, changes, onCanned, onMention)
    Box(Modifier.weight(1f)) {
        Switcher(
            listOf(stringResource(R.string.reply), stringResource(R.string.note)), if (isNote) 1 else 0, Modifier.widthIn(max = 220.dp),
        ) { composer.turn(if (it == 0) Reply.Kind.Message else Reply.Kind.Note) }
    }
    val canSend = !composer.reply.isEmpty && !composer.isAttaching
    when {
        composer.isAttaching -> CircularProgressIndicator(Modifier.padding(12.dp).size(24.dp), strokeWidth = 3.dp)
        isNote -> FilledIconButton({ composer.send() }, IconButtonDefaults.shapes(), enabled = canSend) {
            Icon(Icons.Send, stringResource(R.string.add_note))
        }
        else -> SendButton(composer, canSend)
    }
}

@Composable
private fun SendButton(composer: Composer, canSend: Boolean) {
    var isOpen by remember { mutableStateOf(false) }
    var isScheduling by rememberSaveable { mutableStateOf(false) }
    if (isScheduling) {
        TimeDialog(stringResource(R.string.send_later), stringResource(R.string.schedule), { isScheduling = false }) { composer.send(at = it) }
    }
    Box {
        SplitButtonLayout(
            leadingButton = {
                SplitButtonDefaults.LeadingButton({ composer.send() }, enabled = canSend) {
                    Icon(Icons.Send, stringResource(R.string.send), Modifier.size(20.dp))
                }
            },
            trailingButton = {
                SplitButtonDefaults.TrailingButton(isOpen, { isOpen = it }, enabled = canSend) {
                    Icon(Icons.Down, stringResource(R.string.more_ways), Modifier.size(20.dp))
                }
            },
        )
        Menu(isOpen, { isOpen = false }) {
            MenuItem(stringResource(R.string.send_and_close), Icons.CheckCircle) {
                isOpen = false
                composer.send(closing = true)
            }
            MenuItem(stringResource(R.string.send_later_more), Icons.Clock) {
                isOpen = false
                isScheduling = true
            }
        }
    }
}

@Composable
private fun InsertButton(composer: Composer, isNote: Boolean, changes: Changes, onCanned: () -> Unit, onMention: () -> Unit) {
    val imports = rememberImports(composer, changes)
    var isOpen by remember { mutableStateOf(false) }
    Box {
        IconButton({ isOpen = true }) { Icon(Icons.Add, stringResource(R.string.insert)) }
        Menu(isOpen, { isOpen = false }) {
            val close = { action: () -> Unit ->
                isOpen = false
                action()
            }
            if (composer.canAttach) {
                MenuItem(stringResource(R.string.photo_library), Icons.Picture) { close(imports.fromPhotos) }
                imports.fromCamera?.let { MenuItem(stringResource(R.string.take_photo), Icons.Camera) { close(it) } }
                MenuItem(stringResource(R.string.choose_file), Icons.Folder) { close(imports.fromFiles) }
                HorizontalDivider()
            }
            MenuItem(stringResource(R.string.canned_reply), Icons.Canned) { close(onCanned) }
            if (isNote) MenuItem(stringResource(R.string.mention), Icons.At) { close(onMention) }
        }
    }
}

// What is added

@Composable
private fun Files(composer: Composer) {
    val reply = composer.reply
    if (reply.fileCount == 0) return
    val context = LocalContext.current
    Row(
        Modifier.horizontalScroll(rememberScrollState()).padding(start = 12.dp, top = 8.dp, end = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        reply.files.forEach { FileChip(it.name, Formatter.formatShortFileSize(context, it.size)) { composer.remove(it) } }
        reply.savedFiles.forEach { FileChip(it.filename, null) { composer.removeSaved(it.id) } }
    }
}

@Composable
private fun FileChip(name: String, size: String?, onRemove: () -> Unit) = InputChip(
    selected = true,
    onClick = onRemove,
    label = {
        Text(listOfNotNull(name, size).joinToString(" · "), Modifier.widthIn(max = 220.dp), maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
    },
    leadingIcon = { Icon(Icons.Clip, null, Modifier.size(InputChipDefaults.IconSize)) },
    trailingIcon = { Icon(Icons.Close, stringResource(R.string.remove_named, name), Modifier.size(InputChipDefaults.IconSize)) },
)

@Composable
private fun Suggestions(composer: Composer) {
    val people = composer.suggestions
    if (people.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
        people.forEachIndexed { index, person ->
            SegmentedListItem(
                onClick = { composer.mention(person) },
                shapes = ListItemDefaults.segmentedShapes(index, people.size),
                colors = tileColors(),
                leadingContent = { Icon(if (person.members.size > 1) Icons.People else Icons.Person, null) },
            ) { Text(person.name, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
    }
}

@Composable
private fun CannedDialog(composer: Composer, onClose: () -> Unit) {
    var search by rememberSaveable { mutableStateOf("") }
    val all = composer.cannedReplies
    val shown = all.filter { it.matches(search) }
    LaunchedEffect(composer) { composer.loadCanned() }
    ListDialog(
        stringResource(R.string.canned_replies), onClose, search, stringResource(R.string.search_canned),
        if (all.isEmpty()) null else ({ search = it }),
        placeholder = when {
            all.isEmpty() && composer.isLoadingCanned -> stringResource(R.string.loading)
            all.isEmpty() -> composer.cannedFailure?.message() ?: (stringResource(R.string.no_canned) + "\n" + stringResource(R.string.canned_text))
            shown.isEmpty() -> stringResource(R.string.nothing_found, search)
            else -> null
        },
    ) {
        items(shown.size, key = { shown[it].id }) { index ->
            val canned = shown[index]
            SegmentedListItem(
                onClick = {
                    onClose()
                    composer.insert(canned)
                },
                shapes = ListItemDefaults.segmentedShapes(index, shown.size),
                colors = tileColors(),
                supportingContent = {
                    Column {
                        Text(canned.body, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        if (canned.files.isNotEmpty()) {
                            Row(Modifier.padding(top = 4.dp), Arrangement.spacedBy(4.dp), Alignment.CenterVertically) {
                                Icon(Icons.Clip, null, Modifier.size(16.dp))
                                Text(canned.files.joinToString { it.filename }, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                },
            ) { Text(canned.title) }
        }
    }
}
