package com.useyuva.app.ui.thread

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.TextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardCapitalization
import com.useyuva.app.R
import com.useyuva.app.api.Message
import com.useyuva.app.ui.EditorDialog
import com.useyuva.app.ui.plainField

/** The text of a draft the server keeps. */
@Composable
fun DraftEditor(draft: Message, context: ThreadContext, onClose: () -> Unit) {
    var text by rememberSaveable { mutableStateOf(draft.body) }
    EditorDialog(
        stringResource(R.string.edit_draft), hasChanges = text != draft.body && text.isNotBlank(), changes = context.changes,
        onSave = { context.timeline.edit(draft, text) }, onClose = onClose,
    ) { isEnabled ->
        TextField(
            text, { text = it }, Modifier.fillMaxWidth(), isEnabled,
            minLines = 8,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
            shape = MaterialTheme.shapes.large,
            colors = plainField(MaterialTheme.colorScheme.surfaceBright),
        )
    }
}
