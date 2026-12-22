package com.useyuva.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.api.AppJson
import com.useyuva.app.api.Contact
import com.useyuva.app.api.ContactNote
import com.useyuva.app.api.Conversation
import com.useyuva.app.api.decodeOrNull
import com.useyuva.app.ui.inbox.displayName
import com.useyuva.app.ui.inbox.title
import com.useyuva.app.ui.thread.linked
import com.useyuva.app.workspace.AttributeField
import com.useyuva.app.workspace.ContactCard
import com.useyuva.app.workspace.Workspace
import com.useyuva.app.workspace.shown
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer

/** The customer of a conversation. [onOpen] shows another one of theirs. */
@Composable
fun ContactScreen(conversation: Conversation, workspace: Workspace, onClose: () -> Unit, onOpen: (String) -> Unit) = PageDialog(onClose) {
    val card = remember(conversation.contactId) { ContactCard(conversation.contactId, workspace) }
    val changes = rememberChanges(workspace)
    var isEditing by rememberSaveable { mutableStateOf(false) }
    val contact = card.contact
    LaunchedEffect(card) { card.load() }
    PageScaffold(
        contact?.person?.displayName() ?: stringResource(R.string.contact),
        subtitle = if (contact?.blocked == true) stringResource(R.string.blocked) else null,
        onBack = onClose,
        actions = {
            if (contact != null) IconButton({ isEditing = true }) { Icon(Icons.Edit, stringResource(R.string.edit_contact)) }
        },
    ) { insets ->
        val failure = card.failure
        when {
            contact != null -> Details(card, contact, conversation.id, changes, insets, onOpen)
            failure != null -> FailureMessage(failure, Modifier.padding(insets), card::load)
            else -> Loading(Modifier.padding(insets))
        }
    }
    if (isEditing && contact != null) ContactEditor(card, contact, changes) { isEditing = false }
}

@Composable
private fun Details(
    card: ContactCard, contact: Contact, current: String, changes: Changes, insets: PaddingValues, onOpen: (String) -> Unit,
) {
    val facts = contact.emails.map { stringResource(R.string.email) to it } + contact.attributes.toSortedMap().map { (key, value) -> key to value.shown }
    val scope = rememberCoroutineScope()
    var isRefreshing by remember { mutableStateOf(false) }
    PullToRefreshBox(
        isRefreshing,
        onRefresh = {
            scope.launch {
                isRefreshing = true
                card.load()
                isRefreshing = false
            }
        },
        Modifier.fillMaxSize().padding(top = insets.calculateTopPadding()),
    ) { Facts(card, facts, current, changes, insets, onOpen) }
}

@Composable
private fun Facts(
    card: ContactCard, facts: List<Pair<String, String>>, current: String, changes: Changes, insets: PaddingValues, onOpen: (String) -> Unit,
) {
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp + insets.calculateBottomPadding()),
        verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
    ) {
        card.failure?.let { item { StaleNote(it, null) } }
        section(R.string.details, facts.isNotEmpty())
        itemsIndexed(facts) { index, (name, value) ->
            SegmentedListItem(
                shapes = ListItemDefaults.segmentedShapes(index, facts.size),
                colors = tileColors(),
                supportingContent = { SelectionContainer { Text(value) } },
                contentPadding = ItemPadding,
            ) { Text(name) }
        }
        section(R.string.notes)
        item { NewNote(card, changes) }
        itemsIndexed(card.notes, key = { _, note -> note.id }) { index, note -> Note(note, index, card, changes, Modifier.animateItem()) }
        if (card.moreNotes != null) item { ShowMore { changes.run { card.loadMoreNotes() } } }
        section(R.string.conversations, card.conversations.isNotEmpty())
        itemsIndexed(card.conversations, key = { _, item -> item.id }) { index, item ->
            Written(item, index, card.conversations.size, item.id == current) { onOpen(item.id) }
        }
        if (card.moreConversations != null) item { ShowMore { changes.run { card.loadMoreConversations() } } }
    }
}

private fun LazyListScope.section(title: Int, isShown: Boolean = true) {
    if (isShown) item { SectionTitle(stringResource(title)) }
}

@Composable
private fun ShowMore(onClick: () -> Unit) =
    TextButton(onClick, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.show_more)) }

@Composable
private fun NewNote(card: ContactCard, changes: Changes) {
    var text by rememberSaveable { mutableStateOf("") }
    var isAdding by remember { mutableStateOf(false) }
    Surface(Modifier.padding(bottom = 6.dp), MaterialTheme.shapes.large, MaterialTheme.colorScheme.surfaceBright) {
        Column(horizontalAlignment = Alignment.End) {
            TextField(
                text, { text = it }, Modifier.fillMaxWidth(), enabled = !isAdding, maxLines = 6,
                placeholder = { Text(stringResource(R.string.contact_note_hint)) },
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                colors = plainField(),
            )
            if (text.isBlank()) return@Column
            FilledTonalButton(
                {
                    isAdding = true
                    changes.run {
                        try {
                            card.addNote(text.trim())
                            text = ""
                        } finally {
                            isAdding = false
                        }
                    }
                },
                ButtonDefaults.shapes(), Modifier.padding(horizontal = 12.dp, vertical = 8.dp), enabled = !isAdding,
            ) { Text(stringResource(R.string.add)) }
        }
    }
}

@Composable
private fun Note(note: ContactNote, index: Int, card: ContactCard, changes: Changes, modifier: Modifier) = SegmentedListItem(
    shapes = ListItemDefaults.segmentedShapes(index, card.notes.size),
    modifier = modifier,
    colors = tileColors(),
    supportingContent = { Text("${card.author(note) ?: stringResource(R.string.former_member)} · ${note.createdAt.dayAndTime()}") },
    trailingContent = if (!card.canDelete(note)) null else ({
        IconButton({ changes.run { card.delete(note) } }) { Icon(Icons.Trash, stringResource(R.string.delete)) }
    }),
    contentPadding = ItemPadding,
) { SelectionContainer { Text(linked(note.body)) } }

@Composable
private fun Written(item: Conversation, index: Int, count: Int, isCurrent: Boolean, onClick: () -> Unit) {
    val title = item.subject.ifEmpty { item.lastMessage?.text?.ifEmpty { null } ?: "#${item.number}" }
    SegmentedListItem(
        onClick = onClick,
        enabled = !isCurrent,
        shapes = ListItemDefaults.segmentedShapes(index, count),
        colors = tileColors(),
        supportingContent = (if (isCurrent) stringResource(R.string.this_conversation) else item.status.title())?.let { { Text(it) } },
        trailingContent = { Text(item.lastActivityAt.inList()) },
        contentPadding = ItemPadding,
    ) { Text(title, maxLines = 2, overflow = TextOverflow.Ellipsis) }
}

private val fieldsSaver = Saver<List<AttributeField>, String>(
    save = { AppJson.encodeToString(ListSerializer(AttributeField.serializer()), it) },
    restore = { AppJson.decodeOrNull(ListSerializer(AttributeField.serializer()), it) },
)

@Composable
private fun ContactEditor(card: ContactCard, contact: Contact, changes: Changes, onClose: () -> Unit) {
    // What it was when the member began: an answer to another change must not turn into one of theirs.
    val before = remember { contact }
    var name by rememberSaveable { mutableStateOf(before.name) }
    var fields by rememberSaveable(stateSaver = fieldsSaver) { mutableStateOf(AttributeField.of(before.attributes)) }
    val changed = AttributeField.changes(fields, before.attributes)
    EditorDialog(
        stringResource(R.string.edit_contact), hasChanges = name != before.name || changed.isNotEmpty(), changes = changes,
        onSave = { card.save(name, changed) }, onClose = onClose,
    ) { isEnabled ->
        TextField(
            name, { name = it }, Modifier.fillMaxWidth(), isEnabled,
            label = { Text(stringResource(R.string.name)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
            shape = MaterialTheme.shapes.large,
            colors = plainField(MaterialTheme.colorScheme.surfaceBright),
        )
        SectionTitle(stringResource(R.string.attributes))
        fields.forEachIndexed { index, field ->
            Attribute(
                field, index, fields.size, isEnabled,
                onChange = { new -> fields = fields.map { if (it.id == new.id) new else it } },
                onRemove = { fields = fields.filter { it.id != field.id } },
            )
        }
        FilledTonalButton({ fields = fields + AttributeField() }, ButtonDefaults.shapes(), Modifier.padding(top = 8.dp), isEnabled) {
            Icon(Icons.Add, null, Modifier.padding(end = 8.dp))
            Text(stringResource(R.string.add_attribute))
        }
    }
}

@Composable
private fun Attribute(
    field: AttributeField, index: Int, count: Int, isEnabled: Boolean, onChange: (AttributeField) -> Unit, onRemove: () -> Unit,
) = Surface(shape = ListItemDefaults.segmentedShapes(index, count).shape, color = MaterialTheme.colorScheme.surfaceBright) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            if (field.original == null) {
                TextField(
                    field.key, { onChange(field.copy(key = it)) }, Modifier.fillMaxWidth(), isEnabled,
                    label = { Text(stringResource(R.string.attribute)) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(autoCorrectEnabled = false),
                    colors = plainField(),
                )
            }
            TextField(
                field.text, { onChange(field.copy(text = it)) }, Modifier.fillMaxWidth(), isEnabled && field.isEditable,
                label = { Text(if (field.original == null) stringResource(R.string.value) else field.key) },
                colors = plainField(),
            )
        }
        IconButton(onRemove, enabled = isEnabled) {
            Icon(Icons.Trash, stringResource(R.string.remove_named, field.key.ifEmpty { stringResource(R.string.attribute) }))
        }
    }
}
