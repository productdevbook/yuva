package com.useyuva.app.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeFlexibleTopAppBar
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.ToggleButtonDefaults
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.signin.SignInError

@Composable
fun SignInError.message(): String = when (this) {
    SignInError.NotAnAddress -> stringResource(R.string.error_not_an_address)
    SignInError.NotSecure -> stringResource(R.string.error_not_secure)
    is SignInError.Unreachable -> stringResource(R.string.error_unreachable, name)
    is SignInError.NotYuva -> stringResource(R.string.error_not_yuva, name)
    SignInError.AppsNotAccepted -> stringResource(R.string.error_apps_not_accepted)
    is SignInError.OtherAddress -> stringResource(R.string.error_other_address, address)
    SignInError.Denied -> stringResource(R.string.error_denied)
    is SignInError.Refused -> detail
    SignInError.NoBrowser -> stringResource(R.string.error_no_browser)
    SignInError.Failed -> stringResource(R.string.error_failed)
}

@Composable
fun MainButton(
    text: String,
    isRunning: Boolean,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    @StringRes running: Int = R.string.signing_in,
    onClick: () -> Unit,
) {
    val height = ButtonDefaults.MediumContainerHeight
    val state = stringResource(running)
    Button(
        onClick = onClick,
        shapes = ButtonDefaults.shapesFor(height),
        modifier = modifier
            .heightIn(min = height)
            .then(if (isRunning) Modifier.semantics { contentDescription = state } else Modifier),
        enabled = enabled && !isRunning,
        contentPadding = ButtonDefaults.contentPaddingFor(height),
    ) {
        if (isRunning) {
            CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 3.dp)
        } else {
            Text(text, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        }
    }
}

/** A page with a large title that shrinks as its content is scrolled. */
@Composable
fun PageScaffold(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    onBack: (() -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
    under: @Composable () -> Unit = {},
    content: @Composable (PaddingValues) -> Unit,
) {
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    val color = MaterialTheme.colorScheme.surfaceContainer
    Scaffold(
        modifier = modifier.nestedScroll(scroll.nestedScrollConnection),
        containerColor = color,
        contentWindowInsets = WindowInsets.safeDrawing,
        topBar = {
            Column {
                LargeFlexibleTopAppBar(
                    title = { Text(title, maxLines = 2, overflow = TextOverflow.Ellipsis) },
                    subtitle = subtitle?.let { { Text(it, maxLines = 1, overflow = TextOverflow.Ellipsis) } },
                    navigationIcon = { onBack?.let { IconButton(it) { Icon(Icons.Back, stringResource(R.string.back)) } } },
                    actions = actions,
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = color, scrolledContainerColor = color),
                    scrollBehavior = scroll,
                )
                under()
            }
        },
        content = content,
    )
}

/** A two-way switch as one connected pill. */
@Composable
fun Switcher(options: List<String>, selected: Int, modifier: Modifier = Modifier, onSelect: (Int) -> Unit) {
    Row(modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween)) {
        options.forEachIndexed { index, text ->
            ToggleButton(
                checked = index == selected,
                onCheckedChange = { onSelect(index) },
                modifier = Modifier.weight(1f).semantics { role = Role.RadioButton },
                shapes = when (index) {
                    0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
                    options.lastIndex -> ButtonGroupDefaults.connectedTrailingButtonShapes()
                    else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
                },
                colors = ToggleButtonDefaults.colors(containerColor = MaterialTheme.colorScheme.surfaceContainerHighest),
            ) { Text(text, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
    }
}

@Composable
fun Menu(isOpen: Boolean, onClose: () -> Unit, content: @Composable ColumnScope.() -> Unit) = DropdownMenu(
    isOpen, onClose, shape = MaterialTheme.shapes.large, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh, content = content,
)

@Composable
fun MenuItem(text: String, icon: ImageVector, isDanger: Boolean = false, trailing: ImageVector? = null, onClick: () -> Unit) {
    val color = if (isDanger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
    DropdownMenuItem(
        text = { Text(text, color = color) },
        onClick = onClick,
        leadingIcon = { Icon(icon, null, tint = if (isDanger) color else MaterialTheme.colorScheme.onSurfaceVariant) },
        trailingIcon = trailing?.let { { Icon(it, null) } },
    )
}

/** A screen that has nothing to show but what happened and what to do about it. */
@Composable
fun StateMessage(
    icon: ImageVector,
    title: String,
    modifier: Modifier = Modifier,
    text: String? = null,
    detail: String? = null,
    actions: @Composable () -> Unit = {},
) {
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(32.dp).widthIn(max = 420.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                Modifier.padding(bottom = 8.dp).size(96.dp)
                    .background(MaterialTheme.colorScheme.secondaryContainer, CookieShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, null, Modifier.size(40.dp), tint = MaterialTheme.colorScheme.onSecondaryContainer)
            }
            Text(
                title,
                Modifier.semantics { heading() },
                style = MaterialTheme.typography.headlineSmallEmphasized,
                textAlign = TextAlign.Center,
            )
            text?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodyLarge,
                    textAlign = TextAlign.Center,
                )
            }
            detail?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                    textAlign = TextAlign.Center,
                )
            }
            actions()
        }
    }
}

@Composable
fun NoteRow(icon: ImageVector, text: String, modifier: Modifier = Modifier, color: Color = MaterialTheme.colorScheme.onSurfaceVariant) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Icon(icon, null, Modifier.size(20.dp), tint = color)
        Text(text, color = color, style = MaterialTheme.typography.bodyMedium)
    }
}

/** Lighter than the page in dark too, as in the system settings. */
@Composable
fun tileColors() = ListItemDefaults.segmentedColors(
    containerColor = MaterialTheme.colorScheme.surfaceBright,
    disabledContainerColor = MaterialTheme.colorScheme.surfaceBright,
)

@Composable
fun SectionTitle(text: String) = Text(
    text,
    Modifier.fillMaxWidth().padding(PaddingValues(start = 16.dp, top = 24.dp, end = 16.dp, bottom = 8.dp)).semantics { heading() },
    color = MaterialTheme.colorScheme.primary,
    style = MaterialTheme.typography.titleSmall,
)

@Composable
fun DangerButton(text: String, onClick: () -> Unit) = TextButton(
    onClick,
    shapes = ButtonDefaults.shapes(),
    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
) { Text(text) }

@Composable
fun Notice(title: String, text: String, onClose: () -> Unit) = AlertDialog(
    onDismissRequest = onClose,
    confirmButton = { TextButton(onClose, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.ok)) } },
    title = { Text(title) },
    text = { Text(text) },
)

@Composable
fun SignOutDialog(workspace: String, unsent: Int, onClose: () -> Unit, onSignOut: () -> Unit) = AlertDialog(
    onDismissRequest = onClose,
    confirmButton = {
        DangerButton(stringResource(R.string.sign_out)) {
            onClose()
            onSignOut()
        }
    },
    dismissButton = { TextButton(onClose, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.cancel)) } },
    title = { Text(stringResource(R.string.sign_out_title)) },
    text = {
        Text(if (unsent > 0) pluralStringResource(R.plurals.sign_out_unsent, unsent, unsent) else stringResource(R.string.sign_out_text, workspace))
    },
)
