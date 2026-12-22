package com.useyuva.app.ui

import android.Manifest
import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.accounts.Account
import com.useyuva.app.push.Pushes

/** Why the app wants to notify, before the system asks. */
@Composable
fun NotificationReason(pushes: Pushes) {
    val ask = rememberLauncherForActivityResult(RequestPermission()) {
        pushes.asked()
        pushes.explained()
    }
    AlertDialog(
        onDismissRequest = pushes::explained,
        confirmButton = {
            Button({ ask.launch(Manifest.permission.POST_NOTIFICATIONS) }, shapes = ButtonDefaults.shapes()) {
                Text(stringResource(R.string.notify_turn_on))
            }
        },
        dismissButton = { TextButton(pushes::explained, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.not_now)) } },
        icon = {
            Box(
                Modifier.padding(top = 8.dp).size(80.dp).background(MaterialTheme.colorScheme.primaryContainer, CookieShape),
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Bell, null, Modifier.size(36.dp), tint = MaterialTheme.colorScheme.onPrimaryContainer) }
        },
        title = { Text(stringResource(R.string.notify_title), textAlign = TextAlign.Center) },
        text = { Text(stringResource(R.string.notify_text), style = MaterialTheme.typography.bodyLarge) },
    )
}

/** Whether a workspace can notify, and the way to change it. */
@Composable
fun NotificationSection(account: Account, pushes: Pushes) {
    val context = LocalContext.current
    val ask = rememberLauncherForActivityResult(RequestPermission()) { pushes.asked() }
    val registration = pushes.registrations[account.id]
    val (state, hint) = when {
        !pushes.isOffered -> R.string.notify_unavailable to stringResource(R.string.notify_not_built)
        pushes.permission == Pushes.Permission.NotAsked -> R.string.notify_turn_on to null
        pushes.permission == Pushes.Permission.Denied -> R.string.notify_off to stringResource(R.string.notify_denied)
        registration == Pushes.Registration.Registered -> R.string.notify_on to null
        registration == Pushes.Registration.Elsewhere -> R.string.notify_off to stringResource(R.string.notify_elsewhere)
        registration == Pushes.Registration.NotOffered ->
            R.string.notify_unavailable to stringResource(R.string.notify_not_offered, account.server.name)
        registration == Pushes.Registration.Failed -> R.string.notify_failed to stringResource(R.string.notify_failed_text)
        else -> R.string.notify_turning_on to null
    }
    val shapes = ListItemDefaults.segmentedShapes(0, 1)
    val onClick: (() -> Unit)? = when {
        !pushes.isOffered -> null
        pushes.permission == Pushes.Permission.NotAsked -> ({ ask.launch(Manifest.permission.POST_NOTIFICATIONS) })
        else -> ({ context.openNotificationSettings() })
    }
    val supporting = @Composable { Text(listOfNotNull(stringResource(state), hint).joinToString("\n")) }
    val icon = @Composable { Icon(Icons.Bell, null, tint = MaterialTheme.colorScheme.onSurfaceVariant) }
    val label = @Composable { Text(stringResource(R.string.notifications)) }
    Column(Modifier.padding(top = 24.dp)) {
        if (onClick == null) {
            SegmentedListItem(
                shapes = shapes, colors = tileColors(), leadingContent = icon, supportingContent = supporting, contentPadding = ItemPadding, content = label,
            )
        } else {
            SegmentedListItem(
                onClick = onClick, shapes = shapes, colors = tileColors(), leadingContent = icon, supportingContent = supporting,
                contentPadding = ItemPadding, content = label,
            )
        }
    }
}

private fun Context.openNotificationSettings() =
    startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
