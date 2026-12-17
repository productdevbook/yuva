package dev.yuva.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import dev.yuva.R
import dev.yuva.TrackOpen
import dev.yuva.YuvaClient
import dev.yuva.YuvaUpdate
import dev.yuva.YuvaUpdateState
import dev.yuva.YuvaUpdates

private class UpdateHost(val activity: Activity?) {
    var prompt by mutableStateOf<YuvaUpdateState>(YuvaUpdateState.None)
    var onUpdate: ((YuvaUpdate) -> Unit)? = null
}

private object UpdateHosts {
    private val hosts = mutableStateListOf<UpdateHost>()

    fun add(host: UpdateHost) {
        hosts.add(host)
    }

    fun remove(host: UpdateHost) {
        hosts.remove(host)
    }

    fun shows(host: UpdateHost): Boolean {
        val prompting = hosts.filter { it.activity === host.activity && it.prompt != YuvaUpdateState.None }
        return (prompting.firstOrNull { it.prompt is YuvaUpdateState.Required } ?: prompting.firstOrNull()) === host
    }

    fun handler(host: UpdateHost): ((YuvaUpdate) -> Unit)? {
        val handling = hosts.filter { it.onUpdate != null }
        return (handling.firstOrNull { it.activity === host.activity } ?: handling.firstOrNull())?.onUpdate
    }
}

@Composable
fun YuvaUpdatePrompt(client: YuvaClient, onUpdate: ((YuvaUpdate) -> Unit)? = null) {
    val updates = client.updates
    val context = LocalContext.current
    val activity = remember(context) { context.activity() }
    val host = remember(activity) { UpdateHost(activity) }
    val state by updates.state.collectAsState()
    val prompt = updates.dismissals.prompt(state)
    SideEffect {
        host.prompt = prompt
        host.onUpdate = onUpdate
    }
    DisposableEffect(host) {
        UpdateHosts.add(host)
        onDispose { UpdateHosts.remove(host) }
    }
    DisposableEffect(updates, activity) {
        val lifecycle = (activity as? ComponentActivity)?.lifecycle
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_START) updates.requestCheck()
        }
        if (lifecycle == null) updates.requestCheck() else lifecycle.addObserver(observer)
        onDispose { lifecycle?.removeObserver(observer) }
    }
    if (!UpdateHosts.shows(host)) return
    val act = { update: YuvaUpdate -> (UpdateHosts.handler(host) ?: updates.onUpdate)?.invoke(update) ?: updates.openStore() }
    when (prompt) {
        YuvaUpdateState.None -> Unit
        is YuvaUpdateState.Available -> AvailableUpdate(
            prompt.update,
            onUpdate = {
                updates.dismissals.openedVersion = prompt.update.latestVersion
                act(prompt.update)
            },
            onLater = updates::dismiss,
        )
        is YuvaUpdateState.Required -> RequiredUpdate(prompt.update, onUpdate = { act(prompt.update) })
    }
}

private tailrec fun Context.activity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.activity()
    else -> null
}

@Composable
private fun AvailableUpdate(update: YuvaUpdate, onUpdate: () -> Unit, onLater: () -> Unit) {
    TrackOpen()
    AlertDialog(
        onDismissRequest = onLater,
        properties = DialogProperties(dismissOnClickOutside = false),
        icon = { Icon(YuvaIcons.Download, contentDescription = null) },
        title = { Text(stringResource(R.string.yuva_update_available_title), textAlign = TextAlign.Center) },
        text = {
            Text(
                update.message ?: stringResource(R.string.yuva_update_available_message),
                modifier = Modifier.verticalScroll(rememberScrollState()),
            )
        },
        confirmButton = {
            Button(onClick = onUpdate, modifier = Modifier.testTag("yuva.update.action")) {
                Text(stringResource(R.string.yuva_update_action))
            }
        },
        dismissButton = {
            TextButton(onClick = onLater, modifier = Modifier.testTag("yuva.update.later")) {
                Text(stringResource(R.string.yuva_update_later))
            }
        },
        modifier = Modifier.testTag("yuva.update.available"),
    )
}

@Composable
private fun RequiredUpdate(update: YuvaUpdate, onUpdate: () -> Unit) {
    TrackOpen()
    Dialog(
        onDismissRequest = {},
        properties = DialogProperties(
            dismissOnBackPress = false,
            dismissOnClickOutside = false,
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        val view = LocalView.current
        val dark = isDarkSurface()
        SideEffect {
            val window = (view.parent as? DialogWindowProvider)?.window ?: return@SideEffect
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = !dark
                isAppearanceLightNavigationBars = !dark
            }
        }
        Surface(Modifier.fillMaxSize().testTag("yuva.update.required"), color = MaterialTheme.colorScheme.surface) {
            Column(
                Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).padding(horizontal = 24.dp, vertical = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Column(
                    Modifier.weight(1f).widthIn(max = 480.dp).fillMaxWidth().verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(
                        Modifier.size(112.dp).clip(AvatarShape).background(MaterialTheme.colorScheme.primaryContainer),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            YuvaIcons.Download,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onPrimaryContainer,
                            modifier = Modifier.size(52.dp),
                        )
                    }
                    Spacer(Modifier.height(24.dp))
                    Text(
                        stringResource(R.string.yuva_update_required_title),
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.SemiBold,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.semantics { heading() },
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        update.message ?: stringResource(R.string.yuva_update_required_message),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center,
                    )
                }
                Spacer(Modifier.height(16.dp))
                Button(
                    onClick = onUpdate,
                    modifier = Modifier.widthIn(max = 480.dp).fillMaxWidth().heightIn(min = 56.dp).testTag("yuva.update.action"),
                ) { Text(stringResource(R.string.yuva_update_action), style = MaterialTheme.typography.titleMedium) }
            }
        }
    }
}
