package com.useyuva.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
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
fun MainButton(text: String, isRunning: Boolean, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val height = ButtonDefaults.MediumContainerHeight
    val running = stringResource(R.string.signing_in)
    Button(
        onClick = onClick,
        shapes = ButtonDefaults.shapesFor(height),
        modifier = modifier
            .heightIn(min = height)
            .then(if (isRunning) Modifier.semantics { contentDescription = running } else Modifier),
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
fun SignOutDialog(workspace: String, onClose: () -> Unit, onSignOut: () -> Unit) = AlertDialog(
    onDismissRequest = onClose,
    confirmButton = {
        DangerButton(stringResource(R.string.sign_out)) {
            onClose()
            onSignOut()
        }
    },
    dismissButton = { TextButton(onClose, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.cancel)) } },
    title = { Text(stringResource(R.string.sign_out_title)) },
    text = { Text(stringResource(R.string.sign_out_text, workspace)) },
)
