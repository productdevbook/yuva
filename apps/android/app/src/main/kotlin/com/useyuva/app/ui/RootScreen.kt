package com.useyuva.app.ui

import android.content.ActivityNotFoundException
import androidx.activity.compose.BackHandler
import androidx.activity.compose.PredictiveBackHandler
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.SeekableTransitionState
import androidx.compose.animation.core.rememberTransition
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.coerceIn
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.withResumed
import com.useyuva.app.R
import com.useyuva.app.accounts.Account
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.signin.SignIn
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.launch

private val TwoPanes = 600.dp

@Composable
fun RootScreen(accounts: Accounts, signIn: SignIn) {
    val scope = rememberCoroutineScope()
    var isAddingServer by rememberSaveable { mutableStateOf(false) }
    val showsServer = accounts.items.isEmpty() || isAddingServer

    OpenBrowser(signIn)
    LifecycleStartEffect(accounts) {
        val refresh = scope.launch { accounts.refreshAll() }
        onStopOrDispose { refresh.cancel() }
    }
    LaunchedEffect(signIn.isDone) {
        if (!signIn.isDone) return@LaunchedEffect
        isAddingServer = false
        signIn.isDone = false
    }

    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.surfaceContainer) {
        if (accounts.items.isEmpty()) {
            ServerScreen(signIn)
        } else {
            Workspaces(accounts, signIn, onAddServer = {
                signIn.error = null
                isAddingServer = true
            })
            AnimatedVisibility(
                visible = isAddingServer,
                enter = slideInVertically(MaterialTheme.motionScheme.defaultSpatialSpec()) { it / 4 } + fadeIn(),
                exit = slideOutVertically(MaterialTheme.motionScheme.defaultSpatialSpec()) { it / 4 } + fadeOut(),
            ) {
                val close = {
                    signIn.error = null
                    isAddingServer = false
                }
                BackHandler(onBack = close)
                ServerScreen(signIn, onClose = close)
            }
        }
    }

    val error = signIn.error
    if (error != null && !showsServer) {
        Notice(stringResource(R.string.unable_to_sign_in), error.message()) { signIn.error = null }
    }
    accounts.removed?.let {
        Notice(stringResource(R.string.removed_title), stringResource(R.string.removed_text, it.workspaceName)) { accounts.removed = null }
    }
}

@Composable
private fun OpenBrowser(signIn: SignIn) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    LaunchedEffect(signIn.phase) {
        val phase = signIn.phase as? SignIn.Phase.Opening ?: return@LaunchedEffect
        lifecycle.withResumed {
            signIn.opened()
            try {
                CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(context, phase.url.toUri())
            } catch (_: ActivityNotFoundException) {
                signIn.noBrowser()
            }
        }
    }
}

@Composable
private fun Workspaces(accounts: Accounts, signIn: SignIn, onAddServer: () -> Unit) {
    val scope = rememberCoroutineScope()
    var signingOut by remember { mutableStateOf<Account?>(null) }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val hasTwoPanes = maxWidth >= TwoPanes
        val listWidth = (maxWidth * 0.4f).coerceIn(280.dp, 400.dp)

        @Composable
        fun List(modifier: Modifier = Modifier) = WorkspaceList(
            accounts, signIn, showsSelection = hasTwoPanes, onAddServer = onAddServer, onSignOut = { signingOut = it }, modifier = modifier,
        )

        @Composable
        fun Detail(id: String?) {
            // A workspace that was just signed out stays on the screen until the list has covered it.
            val last = remember(id) { mutableStateOf<Account?>(null) }
            val account = accounts.account(id)?.also { last.value = it } ?: last.value
            if (account == null) {
                StateMessage(Icons.Inbox, stringResource(R.string.choose_workspace))
            } else {
                key(account.id) {
                    WorkspaceScreen(
                        account, accounts, signIn,
                        onBack = if (hasTwoPanes) null else ({ accounts.selection = null }),
                        onSignOut = { signingOut = account },
                        onRemove = { scope.launch { accounts.signOut(account.id) } },
                    )
                }
            }
        }

        if (hasTwoPanes) {
            Row(Modifier.fillMaxSize()) {
                Box(
                    Modifier.width(listWidth).fillMaxHeight()
                        .consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.End)),
                ) { List() }
                Box(
                    Modifier.weight(1f).fillMaxHeight()
                        .consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.Start)),
                ) { Detail(accounts.selection) }
            }
        } else {
            OnePane(accounts, list = { List() }, detail = { Detail(it) })
        }
    }

    signingOut?.let { account ->
        SignOutDialog(account.workspaceName, onClose = { signingOut = null }) { scope.launch { accounts.signOut(account.id) } }
    }
}

/** The list, or the chosen workspace over it. The back gesture moves between them under the finger. */
@Composable
private fun OnePane(accounts: Accounts, list: @Composable () -> Unit, detail: @Composable (String) -> Unit) {
    val scope = rememberCoroutineScope()
    val selection = accounts.selection?.takeIf { accounts.account(it) != null }
    val shown = remember { SeekableTransitionState(selection) }
    LaunchedEffect(selection) { shown.animateTo(selection) }
    PredictiveBackHandler(enabled = selection != null) { progress ->
        try {
            progress.collect { shown.seekTo(it.progress, targetState = null) }
            accounts.selection = null
        } catch (cancelled: CancellationException) {
            scope.launch { shown.animateTo(selection) }
            throw cancelled
        }
    }
    val towards = if (LocalLayoutDirection.current == LayoutDirection.Ltr) 1 else -1
    rememberTransition(shown).AnimatedContent(
        Modifier.fillMaxSize(),
        transitionSpec = {
            val way = if (targetState != null) towards else -towards
            (slideInHorizontally { it / 4 * way } + fadeIn()) togetherWith (slideOutHorizontally { -it / 4 * way } + fadeOut())
        },
    ) { id -> if (id == null) list() else detail(id) }
}
