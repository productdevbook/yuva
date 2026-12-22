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
import androidx.compose.runtime.movableContentOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.coerceIn
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.withResumed
import com.useyuva.app.R
import com.useyuva.app.accounts.Account
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.push.Pushes
import com.useyuva.app.push.Route as NoticeRoute
import com.useyuva.app.signin.SignIn
import com.useyuva.app.ui.inbox.InboxScreen
import com.useyuva.app.ui.settings.SettingsScreen
import com.useyuva.app.ui.thread.ThreadScreen
import com.useyuva.app.workspace.Workspace
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.launch

private val TwoPanes = 600.dp

@Composable
fun RootScreen(accounts: Accounts, signIn: SignIn, pushes: Pushes) {
    val scope = rememberCoroutineScope()
    var isAddingServer by rememberSaveable { mutableStateOf(false) }
    val showsServer = accounts.items.isEmpty() || isAddingServer

    OpenBrowser(signIn)
    LifecycleStartEffect(accounts) {
        accounts.sendWaiting()
        pushes.update()
        val refresh = scope.launch { accounts.refreshAll() }
        onStopOrDispose {
            refresh.cancel()
            accounts.saveDrafts()
        }
    }
    LaunchedEffect(signIn.isDone) {
        if (!signIn.isDone) return@LaunchedEffect
        isAddingServer = false
        signIn.isDone = false
    }
    LaunchedEffect(pushes.route) { if (pushes.route != null) isAddingServer = false }

    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.surfaceContainer) {
        if (accounts.items.isEmpty()) {
            ServerScreen(signIn)
        } else {
            Workspaces(accounts, signIn, pushes, onAddServer = {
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
    if (pushes.hasToExplain && !isAddingServer) NotificationReason(pushes)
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

/** What is opened from the inbox of a workspace. */
enum class Page { Activity, Settings, Outbox }

/** Where the member is in the open workspace. */
private data class Place(val workspace: String?, val page: Page? = null, val conversation: String? = null) {
    companion object {
        val saver = listSaver<Place, String?>(
            save = { listOf(it.workspace, it.page?.name, it.conversation) },
            restore = { (workspace, page, conversation) -> Place(workspace, page?.let(Page::valueOf), conversation) },
        )
    }
}

private sealed interface Route {
    val depth: Int

    data object Workspaces : Route {
        override val depth = 0
    }

    data class Inbox(val workspace: String) : Route {
        override val depth = 1
    }

    data class Opened(val workspace: String, val page: Page) : Route {
        override val depth = 2
    }

    data class Thread(val workspace: String, val conversation: String) : Route {
        override val depth = 3
    }
}

@Composable
private fun Workspaces(accounts: Accounts, signIn: SignIn, pushes: Pushes, onAddServer: () -> Unit) {
    val scope = rememberCoroutineScope()
    var signingOut by remember { mutableStateOf<Account?>(null) }
    val selection = accounts.account(accounts.selection)
    var saved by rememberSaveable(stateSaver = Place.saver) { mutableStateOf(Place(selection?.id)) }
    val isActive = selection?.state == Account.State.Active
    val place = if (isActive && saved.workspace == selection.id) saved else Place(selection?.id)
    if (isActive) accounts.workspace(selection.id)?.let { StayLive(it) }

    LaunchedEffect(pushes.route) {
        val route = pushes.route ?: return@LaunchedEffect
        accounts.selection = route.account
        saved = Place(route.account, conversation = route.conversation)
        pushes.route = null
    }

    val screens = Screens(
        accounts, signIn, pushes,
        onAddServer = onAddServer,
        onSignOut = { signingOut = it },
        onRemove = { if (accounts.unsent(it.id) > 0) signingOut = it else scope.launch { accounts.signOut(it.id) } },
        onPlace = { saved = it },
        onLeave = { if (saved.conversation == it) saved = saved.copy(conversation = null) },
    )
    val routes = rememberSaveableStateHolder()
    // Saved state is found by where it was written in the composition. Movable content is in one place in both layouts.
    val screen = remember(routes) {
        movableContentOf { route: Route, shown: Screens, at: Place, isAlone: Boolean ->
            routes.SaveableStateProvider(route.toString()) { shown.Show(route, at, isAlone) }
        }
    }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (maxWidth >= TwoPanes) {
            TwoPanes((maxWidth * 0.4f).coerceIn(280.dp, 400.dp), selection, place, screens) { screen(it, screens, place, false) }
        } else {
            val stack = buildList {
                add(Route.Workspaces)
                val id = place.workspace ?: return@buildList
                add(Route.Inbox(id))
                place.page?.let { add(Route.Opened(id, it)) }
                place.conversation?.let { add(Route.Thread(id, it)) }
            }
            PageStack(
                stack, Route::depth,
                onBack = {
                    when {
                        place.conversation != null -> saved = place.copy(conversation = null)
                        place.page != null -> saved = place.copy(page = null)
                        else -> accounts.selection = null
                    }
                },
            ) { screen(it, screens, place, true) }
        }
    }

    signingOut?.let { account ->
        SignOutDialog(account.workspaceName, accounts.unsent(account.id), onClose = { signingOut = null }) { scope.launch { accounts.signOut(account.id) } }
    }
}

/** The live connection of the open workspace, and what every screen of it shows. */
@Composable
private fun StayLive(workspace: Workspace) {
    LaunchedEffect(workspace) { workspace.conversations.follow() }
    LaunchedEffect(workspace) { workspace.loadDirectory() }
    LaunchedEffect(workspace) { workspace.loadUnreadActivity() }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(workspace, lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            workspace.isOnScreen = true
            try {
                workspace.stayLive()
            } finally {
                workspace.isOnScreen = false
            }
        }
    }
}

private class Screens(
    private val accounts: Accounts,
    private val signIn: SignIn,
    private val pushes: Pushes,
    private val onAddServer: () -> Unit,
    private val onSignOut: (Account) -> Unit,
    private val onRemove: (Account) -> Unit,
    private val onPlace: (Place) -> Unit,
    private val onLeave: (String) -> Unit,
) {
    fun closePage(place: Place) = onPlace(place.copy(page = null))

    fun closeWorkspace() {
        accounts.selection = null
    }

    @Composable
    fun Show(route: Route, place: Place, isAlone: Boolean) = when (route) {
        Route.Workspaces -> List(showsSelection = !isAlone)
        is Route.Inbox -> Main(route.workspace, place, onBack = if (isAlone) ::closeWorkspace else null)
        is Route.Opened -> Opened(route.workspace, route.page, place)
        is Route.Thread -> Thread(route.workspace, route.conversation, place, isAlone)
    }

    @Composable
    fun List(showsSelection: Boolean) =
        WorkspaceList(accounts, signIn, showsSelection = showsSelection, onAddServer = onAddServer, onSignOut = onSignOut)

    /** The inbox of a workspace, or why it cannot be used. */
    @Composable
    fun Main(id: String, place: Place, onBack: (() -> Unit)?) = Account(id) { account, workspace ->
        if (workspace == null) {
            BlockedScreen(account, accounts, signIn, onBack, onSignOut = { onSignOut(account) }, onRemove = { onRemove(account) })
        } else {
            InboxScreen(
                workspace, account.workspaceName, place.conversation,
                onBack = { accounts.selection = null },
                onOpen = { onPlace(place.copy(conversation = it)) },
                onPage = { onPlace(place.copy(page = it)) },
            )
        }
    }

    @Composable
    private fun Opened(id: String, page: Page, place: Place) = Account(id) { account, workspace ->
        val close = { closePage(place) }
        when (page) {
            Page.Activity -> workspace?.let { open -> ActivityScreen(open, close) { onPlace(place.copy(conversation = it)) } }
            Page.Settings -> workspace?.let { open -> SettingsScreen(account, open, pushes, close) { onSignOut(account) } }
            Page.Outbox -> workspace?.let { open -> OutboxScreen(open.outbox, close) { onPlace(place.copy(conversation = it)) } }
        }
    }

    @Composable
    private fun Thread(id: String, conversation: String, place: Place, isAlone: Boolean) = Account(id) { _, workspace ->
        if (workspace == null) return@Account
        LifecycleStartEffect(id, conversation) {
            val route = NoticeRoute(id, conversation)
            pushes.opened(route)
            onStopOrDispose { pushes.closed(route) }
        }
        ThreadScreen(
            workspace, conversation,
            onBack = if (isAlone) ({ onPlace(place.copy(conversation = null)) }) else null,
            onLeave = { onLeave(conversation) },
            onOpen = { onPlace(place.copy(conversation = it)) },
        )
    }

    /** What was just signed out stays on the screen until another has covered it. */
    @Composable
    private fun Account(id: String, content: @Composable (Account, Workspace?) -> Unit) = key(id) {
        val last = remember { mutableStateOf<Pair<Account, Workspace?>?>(null) }
        val now = accounts.account(id)?.let { account ->
            account to if (account.state == Account.State.Active) accounts.workspace(id) else null
        }
        now?.let { last.value = it }
        (now ?: last.value)?.let { (account, workspace) -> content(account, workspace) }
    }
}

@Composable
private fun TwoPanes(listWidth: Dp, selection: Account?, place: Place, screens: Screens, show: @Composable (Route) -> Unit) {
    val isActive = selection?.state == Account.State.Active
    Row(Modifier.fillMaxSize()) {
        Box(Modifier.width(listWidth).fillMaxHeight().consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.End))) {
            val page = place.page
            when {
                selection == null || !isActive -> screens.List(showsSelection = true)
                page != null -> {
                    BackHandler { screens.closePage(place) }
                    show(Route.Opened(selection.id, page))
                }
                else -> {
                    BackHandler { screens.closeWorkspace() }
                    show(Route.Inbox(selection.id))
                }
            }
        }
        Box(Modifier.weight(1f).fillMaxHeight().consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.Start))) {
            val conversation = place.conversation
            when {
                selection == null -> StateMessage(Icons.Inbox, stringResource(R.string.choose_workspace))
                !isActive -> screens.Main(selection.id, place, onBack = null)
                conversation == null -> StateMessage(Icons.Bubble, stringResource(R.string.no_conversation))
                else -> show(Route.Thread(selection.id, conversation))
            }
        }
    }
}

/** The last of the stack over the others. The back gesture moves between them under the finger. */
@Composable
fun <T : Any> PageStack(stack: List<T>, depth: (T) -> Int, onBack: () -> Unit, content: @Composable (T) -> Unit) {
    val scope = rememberCoroutineScope()
    val top = stack.last()
    val shown = remember { SeekableTransitionState(top) }
    val back by rememberUpdatedState(onBack)
    LaunchedEffect(top) { shown.animateTo(top) }
    PredictiveBackHandler(enabled = stack.size > 1) { progress ->
        try {
            progress.collect { shown.seekTo(it.progress, targetState = stack[stack.lastIndex - 1]) }
            back()
        } catch (cancelled: CancellationException) {
            scope.launch { shown.animateTo(top) }
            throw cancelled
        }
    }
    val towards = if (LocalLayoutDirection.current == LayoutDirection.Ltr) 1 else -1
    rememberTransition(shown).AnimatedContent(
        Modifier.fillMaxSize(),
        transitionSpec = {
            val way = if (depth(targetState) >= depth(initialState)) towards else -towards
            (slideInHorizontally { it / 4 * way } + fadeIn()) togetherWith (slideOutHorizontally { -it / 4 * way } + fadeOut())
        },
    ) { content(it) }
}
