package com.useyuva.app.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.TextButton
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.workspace.Failure
import com.useyuva.app.workspace.Workspace
import java.time.Instant
import kotlinx.coroutines.launch

@Composable
fun Failure.message(): String = when (this) {
    Failure.Offline -> stringResource(R.string.offline_text)
    Failure.NotFound -> stringResource(R.string.not_here)
    Failure.PushOff -> stringResource(R.string.push_off)
    is Failure.Refused -> detail ?: stringResource(R.string.try_in_a_moment)
    is Failure.TooLarge -> stringResource(R.string.too_large, name)
}

private val Failure.icon get() = if (this == Failure.Offline) Icons.Offline else Icons.Error

/** In place of a screen that has nothing to show. */
@Composable
fun FailureMessage(failure: Failure, modifier: Modifier = Modifier, retry: suspend () -> Unit) {
    val scope = rememberCoroutineScope()
    var isRetrying by remember { mutableStateOf(false) }
    StateMessage(
        failure.icon,
        stringResource(if (failure == Failure.Offline) R.string.offline_title else R.string.unable_to_load),
        modifier,
        failure.message(),
    ) {
        MainButton(stringResource(R.string.try_again), isRetrying, Modifier.padding(top = 12.dp), running = R.string.loading) {
            scope.launch {
                isRetrying = true
                retry()
                isRetrying = false
            }
        }
    }
}

/** Above content that is shown although it could not be brought up to date. */
@Composable
fun StaleNote(failure: Failure, updatedAt: Instant?, modifier: Modifier = Modifier) {
    val time = updatedAt?.dayAndTime()
    val text = when {
        time == null -> failure.message()
        failure == Failure.Offline -> stringResource(R.string.offline_updated, time)
        failure is Failure.Refused && failure.detail != null -> stringResource(R.string.detail_updated, failure.detail, time)
        else -> stringResource(R.string.failed_updated, time)
    }
    NoteRow(failure.icon, text, modifier.padding(horizontal = 16.dp, vertical = 12.dp))
}

@Composable
fun Loading(modifier: Modifier = Modifier) = Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }

/** The end of a list that goes on: loads the next page when it is reached. */
@Composable
fun MoreRow(cursor: String, failure: Failure?, load: suspend () -> Unit) {
    val scope = rememberCoroutineScope()
    LaunchedEffect(cursor) { load() }
    Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
        if (failure == null) {
            CircularProgressIndicator()
        } else {
            TextButton({ scope.launch { load() } }, shapes = ButtonDefaults.shapes()) { Text(stringResource(R.string.try_again)) }
        }
    }
}

/** Runs what the member asks for and says why it did not happen. */
class Changes(private val workspace: Workspace) {
    var refusal by mutableStateOf<Failure?>(null)

    fun run(change: suspend () -> Unit) {
        workspace.scope.launch {
            try {
                change()
            } catch (error: Exception) {
                refusal = Failure.of(error)
            }
        }
    }
}

@Composable
fun rememberChanges(workspace: Workspace): Changes {
    val changes = remember(workspace) { Changes(workspace) }
    changes.refusal?.let { Notice(stringResource(R.string.not_done), it.message()) { changes.refusal = null } }
    return changes
}
