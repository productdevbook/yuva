package com.useyuva.app.ui.settings

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import com.useyuva.app.R
import com.useyuva.app.api.MemberApp
import com.useyuva.app.api.MemberDevice
import com.useyuva.app.push.Pushes
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.DangerButton
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.SectionTitle
import com.useyuva.app.ui.StaleNote
import com.useyuva.app.ui.Tile
import com.useyuva.app.ui.Tiles
import com.useyuva.app.ui.date
import com.useyuva.app.ui.dayAndTime
import com.useyuva.app.workspace.MemberSettings
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay

/** The devices that get notifications and the apps signed in as the member. */
@Composable
fun DevicesPage(settings: MemberSettings, changes: Changes, onBack: () -> Unit, onOpen: (String) -> Unit) {
    var leaving by remember { mutableStateOf<MemberApp?>(null) }
    var ending by remember { mutableStateOf(emptySet<String>()) }
    val load = suspend {
        coroutineScope {
            val apps = async { settings.loadApps() }
            settings.loadDevices()
            apps.await()
        }
    }
    SettingsPage(stringResource(R.string.devices_and_apps), settings.devices, onBack, load) { devices ->
        Tiles(
            devices.map { device ->
                val state = listOfNotNull(
                    if (device.current) stringResource(R.string.this_device) else null,
                    if (device.failure != null) stringResource(R.string.last_push_failed) else null,
                )
                Tile(device.shownName, state.joinToString("\n").ifEmpty { null }, Icons.Phone) { onOpen(device.id) }
            }.ifEmpty { listOf(Tile(stringResource(R.string.no_devices))) },
            stringResource(R.string.push_notifications),
        )
        val apps = settings.apps.value
        val failure = settings.apps.failure
        if (apps != null) {
            Tiles(
                apps.map { app ->
                    if (app.current) {
                        Tile(app.shownName, app.details())
                    } else {
                        Tile(app.shownName, app.details(), trailing = Icons.SignOut, isEnabled = app.id !in ending) { leaving = app }
                    }
                },
                stringResource(R.string.signed_in_apps), stringResource(R.string.signed_in_apps_text),
            )
        } else if (failure != null) {
            SectionTitle(stringResource(R.string.signed_in_apps))
            StaleNote(failure, null)
        }
    }
    leaving?.let { app ->
        AlertDialog(
            onDismissRequest = { leaving = null },
            confirmButton = {
                DangerButton(stringResource(R.string.sign_out)) {
                    leaving = null
                    ending += app.id
                    changes.run {
                        try {
                            settings.signOut(app)
                        } finally {
                            ending -= app.id
                        }
                    }
                }
            },
            dismissButton = { TextButton({ leaving = null }, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.cancel)) } },
            title = { Text(stringResource(R.string.sign_out_app_title, app.shownName)) },
            text = { Text(stringResource(R.string.sign_out_app_text, "${app.clientName} · ${app.workspaceName}")) },
        )
    }
}

private val MemberApp.shownName get() = deviceName.ifEmpty { clientName }

private val MemberDevice.shownName @Composable get() = name.ifEmpty { stringResource(R.string.unknown_device) }

@Composable
private fun MemberApp.details() = listOfNotNull(
    if (current) stringResource(R.string.this_app) else null,
    "$clientName · $workspaceName",
    stringResource(R.string.signed_in_at, createdAt.date()),
    lastUsedAt?.let { stringResource(R.string.last_used, it.dayAndTime()) } ?: stringResource(R.string.never_used),
).joinToString("\n")

@Composable
fun DevicePage(settings: MemberSettings, account: String, id: String, pushes: Pushes, changes: Changes, onBack: () -> Unit) {
    val now = settings.devices.value?.firstOrNull { it.id == id }
    // It stays on the screen until another page has covered it.
    val last = remember { mutableStateOf<MemberDevice?>(null) }
    now?.let { last.value = it }
    val device = now ?: last.value
    var isTesting by remember { mutableStateOf(false) }
    var isTested by remember { mutableStateOf(false) }
    var isRemoving by remember { mutableStateOf(false) }
    val name = device?.shownName.orEmpty()

    SettingsPage(name, settings.devices, onBack, settings::loadDevices) {
        if (device == null) return@SettingsPage
        Tiles(
            listOfNotNull(
                Tile(stringResource(R.string.added), device.createdAt.date()),
                device.lastSuccessAt?.let { Tile(stringResource(R.string.last_delivered), it.dayAndTime()) },
                device.failure?.let { Tile(stringResource(R.string.last_push_failed), it) },
            ),
            if (device.current) stringResource(R.string.this_device) else null,
        )
        Tiles(
            listOf(
                Tile(stringResource(R.string.send_test), icon = Icons.Bell, isEnabled = !isTesting) {
                    isTesting = true
                    isTested = false
                    changes.run {
                        try {
                            settings.test(device)
                        } catch (error: Exception) {
                            if (settings.devices.value?.any { it.id == id } == false) onBack()
                            throw error
                        } finally {
                            isTesting = false
                        }
                        isTested = true
                        // By then the server knows whether it was delivered.
                        delay(4.seconds)
                        settings.loadDevices()
                    }
                },
            ),
            footer = if (isTested) stringResource(R.string.test_sent) else null,
        )
        Tiles(listOf(Tile(stringResource(R.string.remove_device), icon = Icons.Trash, isDanger = true) { isRemoving = true }))
    }
    if (isRemoving && device != null) {
        AlertDialog(
            onDismissRequest = { isRemoving = false },
            confirmButton = {
                DangerButton(stringResource(R.string.remove)) {
                    isRemoving = false
                    changes.run {
                        settings.remove(device)
                        if (device.current) pushes.removed(account)
                        onBack()
                    }
                }
            },
            dismissButton = { TextButton({ isRemoving = false }, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.cancel)) } },
            title = { Text(stringResource(R.string.remove_title, name)) },
            text = { Text(stringResource(R.string.remove_device_text)) },
        )
    }
}
