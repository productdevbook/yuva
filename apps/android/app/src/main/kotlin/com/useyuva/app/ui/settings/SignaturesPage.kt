package com.useyuva.app.ui.settings

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.api.Inbox
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.ChoiceRow
import com.useyuva.app.ui.EditorDialog
import com.useyuva.app.ui.Explanation
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.Tile
import com.useyuva.app.ui.Tiles
import com.useyuva.app.ui.plainField
import com.useyuva.app.workspace.MemberSettings
import com.useyuva.app.workspace.Workspace

private enum class Kind(@param:StringRes val summary: Int, @param:StringRes val choice: Int) {
    Default(R.string.signature_default, R.string.signature_use_default),
    Own(R.string.signature_own, R.string.signature_own),
    None(R.string.signature_none, R.string.no_signature),
    ;

    companion object {
        fun of(body: String?) = if (body == null) Default else if (body.isEmpty()) None else Own
    }
}

@Composable
fun SignaturesPage(workspace: Workspace, changes: Changes, onBack: () -> Unit) {
    val settings = workspace.settings
    var edited by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(workspace) { workspace.loadDirectory() }
    SettingsPage(stringResource(R.string.signature), settings.signatures, onBack, settings::loadSignatures) { signatures ->
        val inboxes = workspace.directory.inboxes.filter { inbox -> inbox.isWritable && signatures.any { it.inboxId == inbox.id } }
        fun body(inbox: Inbox) = signatures.firstOrNull { it.inboxId == inbox.id }?.body
        Tiles(
            inboxes.map { inbox -> Tile(inbox.name, stringResource(Kind.of(body(inbox)).summary), Icons.Inbox) { edited = inbox.id } }
                .ifEmpty { listOf(Tile(stringResource(R.string.no_inboxes))) },
            footer = stringResource(R.string.signatures_text),
        )
        inboxes.firstOrNull { it.id == edited }?.let { SignatureEditor(it, body(it), settings, changes) { edited = null } }
    }
}

/** What was written stays in it until the server has it. */
@Composable
private fun SignatureEditor(inbox: Inbox, saved: String?, settings: MemberSettings, changes: Changes, onClose: () -> Unit) {
    var kind by rememberSaveable { mutableStateOf(Kind.of(saved)) }
    var text by rememberSaveable { mutableStateOf(saved?.ifEmpty { null } ?: inbox.signature) }
    val hasChanges = when (kind) {
        Kind.Default -> saved != null
        Kind.None -> saved != ""
        Kind.Own -> text != saved && text.isNotBlank()
    }
    val save = suspend { settings.setSignature(inbox.id, if (kind == Kind.Default) null else if (kind == Kind.None) "" else text) }
    val tooLong = tooLong(text, MemberSettings.LONGEST_SIGNATURE)
    EditorDialog(inbox.name, hasChanges, changes, save, onClose, canSave = kind != Kind.Own || tooLong == null) { isEnabled ->
        Kind.entries.forEachIndexed { index, choice ->
            ChoiceRow(stringResource(choice.choice), kind == choice, index, Kind.entries.size, isEnabled = isEnabled) { kind = choice }
        }
        if (kind == Kind.Own) {
            TextField(
                text, { text = it }, Modifier.padding(top = 16.dp).fillMaxWidth().heightIn(min = 160.dp),
                enabled = isEnabled,
                label = { Text(stringResource(R.string.signature)) },
                supportingText = tooLong,
                isError = tooLong != null,
                shape = MaterialTheme.shapes.large,
                colors = plainField(MaterialTheme.colorScheme.surfaceBright),
            )
            Explanation(stringResource(R.string.signature_text, "{{member.name}}", "{{member.title}}"))
        }
    }
}
