package com.useyuva.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import com.useyuva.app.R

/** A page over the others, which keeps them as they are: the whole screen on a phone, a sheet of paper on a large one. */
@Composable
fun PageDialog(onClose: () -> Unit, content: @Composable () -> Unit) = Dialog(
    onClose, DialogProperties(dismissOnClickOutside = false, usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
) {
    val view = LocalView.current
    val isDark = isSystemInDarkTheme()
    SideEffect {
        val window = (view.parent as? DialogWindowProvider)?.window ?: return@SideEffect
        WindowCompat.getInsetsController(window, view).apply {
            isAppearanceLightStatusBars = !isDark
            isAppearanceLightNavigationBars = !isDark
        }
    }
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val color = MaterialTheme.colorScheme.surfaceContainer
        if (maxWidth < 600.dp) {
            Surface(Modifier.fillMaxSize(), color = color, content = content)
        } else {
            Surface(
                Modifier.safeDrawingPadding().padding(24.dp).widthIn(max = 560.dp).fillMaxWidth().fillMaxHeight(),
                MaterialTheme.shapes.extraLarge, color, content = content,
            )
        }
    }
}

/** Something to choose from a list, which can be searched when [onSearch] is given. */
@Composable
fun ListDialog(
    title: String,
    onClose: () -> Unit,
    search: String = "",
    searchHint: String = "",
    onSearch: ((String) -> Unit)? = null,
    confirm: @Composable (() -> Unit)? = null,
    placeholder: String? = null,
    hasCancel: Boolean = true,
    content: LazyListScope.() -> Unit,
) {
    val cancel = @Composable { TextButton(onClose, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.cancel)) } }
    AlertDialog(
        onDismissRequest = onClose,
        confirmButton = confirm ?: cancel,
        dismissButton = if (confirm == null || !hasCancel) null else cancel,
        title = { Text(title) },
        text = {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                onSearch?.let { SearchField(search, searchHint, it) }
                placeholder?.let { Text(it, Modifier.padding(16.dp)) }
                LazyColumn(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap), content = content)
            }
        },
    )
}

@Composable
private fun SearchField(text: String, hint: String, onChange: (String) -> Unit) = TextField(
    value = text,
    onValueChange = onChange,
    modifier = Modifier.fillMaxWidth(),
    placeholder = { Text(hint, maxLines = 1, overflow = TextOverflow.Ellipsis) },
    leadingIcon = { Icon(Icons.Search, null) },
    trailingIcon = if (text.isEmpty()) null else ({ IconButton({ onChange("") }) { Icon(Icons.Close, stringResource(R.string.clear)) } }),
    singleLine = true,
    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
    shape = CircleShape,
    colors = plainField(MaterialTheme.colorScheme.surfaceBright),
)

/** A text field without a line below it. */
@Composable
fun plainField(container: Color = Color.Transparent, content: Color = MaterialTheme.colorScheme.onSurface) = TextFieldDefaults.colors(
    focusedTextColor = content,
    unfocusedTextColor = content,
    focusedContainerColor = container,
    unfocusedContainerColor = container,
    disabledContainerColor = container,
    focusedIndicatorColor = Color.Transparent,
    unfocusedIndicatorColor = Color.Transparent,
    disabledIndicatorColor = Color.Transparent,
)

@Composable
fun ChoiceRow(
    title: String, isChosen: Boolean, index: Int, count: Int, leading: @Composable (() -> Unit)? = null, text: String? = null, isEnabled: Boolean = true,
    onClick: () -> Unit,
) = SegmentedListItem(
    selected = isChosen,
    onClick = onClick,
    shapes = ListItemDefaults.segmentedShapes(index, count),
    enabled = isEnabled,
    colors = tileColors(),
    leadingContent = leading,
    supportingContent = text?.let { { Text(it) } },
    trailingContent = if (isChosen) ({ Icon(Icons.Check, null) }) else null,
    contentPadding = ItemPadding,
) { Text(title) }

/** A page to write on. It stays as it is until the server has taken it, and asks before what was typed is lost. */
@Composable
fun EditorDialog(
    title: String,
    hasChanges: Boolean,
    changes: Changes,
    onSave: suspend () -> Unit,
    onClose: () -> Unit,
    canSave: Boolean = true,
    content: @Composable ColumnScope.(isEnabled: Boolean) -> Unit,
) {
    var isSaving by remember { mutableStateOf(false) }
    var isLeaving by remember { mutableStateOf(false) }
    val close = {
        when {
            isSaving -> Unit
            hasChanges -> isLeaving = true
            else -> onClose()
        }
    }
    PageDialog(close) {
        PageScaffold(
            title,
            onBack = close,
            actions = {
                Button(
                    {
                        isSaving = true
                        changes.run {
                            try {
                                onSave()
                                onClose()
                            } finally {
                                isSaving = false
                            }
                        }
                    },
                    ButtonDefaults.shapes(), Modifier.padding(end = 8.dp), enabled = hasChanges && canSave && !isSaving,
                ) { Text(stringResource(R.string.save)) }
            },
        ) { insets ->
            Column(
                Modifier.fillMaxSize().padding(insets).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
            ) { content(!isSaving) }
        }
    }
    if (isLeaving) DiscardDialog({ isLeaving = false }, onClose)
}

@Composable
private fun DiscardDialog(onClose: () -> Unit, onDiscard: () -> Unit) = AlertDialog(
    onDismissRequest = onClose,
    confirmButton = { DangerButton(stringResource(R.string.discard), onDiscard) },
    dismissButton = { TextButton(onClose, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.cancel)) } },
    title = { Text(stringResource(R.string.discard_title)) },
)
