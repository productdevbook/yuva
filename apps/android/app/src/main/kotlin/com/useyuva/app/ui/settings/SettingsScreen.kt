package com.useyuva.app.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.accounts.Account
import com.useyuva.app.api.Me
import com.useyuva.app.api.Role
import com.useyuva.app.push.Pushes
import com.useyuva.app.ui.Changes
import com.useyuva.app.ui.FailureMessage
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.ItemPadding
import com.useyuva.app.ui.Loading
import com.useyuva.app.ui.PageScaffold
import com.useyuva.app.ui.PageStack
import com.useyuva.app.ui.StaleNote
import com.useyuva.app.ui.Tile
import com.useyuva.app.ui.Tiles
import com.useyuva.app.ui.rememberChanges
import com.useyuva.app.ui.tileColors
import com.useyuva.app.workspace.Changeable
import com.useyuva.app.workspace.MemberSettings
import com.useyuva.app.workspace.Workspace
import java.time.Instant
import java.util.Locale
import kotlinx.coroutines.launch

internal enum class Page(val depth: Int) {
    Main(0), Profile(1), Status(1), Notifications(1), Events(2), Inboxes(2), InboxEvents(3), Signatures(1), Devices(1), Device(2),
}

/** A page of the settings, of one inbox or device when it has an [id]. */
internal data class Place(val page: Page, val id: String = "")

/** Leaves [place] if it is still shown: what it waited for may end after the member went on. The first page stays. */
internal fun List<Place>.leaving(place: Place) = if (size > 1 && last() == place) dropLast(1) else this

private val pathSaver = listSaver<List<Place>, String>(
    save = { path -> path.flatMap { listOf(it.page.name, it.id) } },
    restore = { saved -> saved.chunked(2) { (page, id) -> Place(Page.valueOf(page), id) } },
)

/** What the member sets for themselves, who is signed in, and signing out. */
@Composable
fun SettingsScreen(account: Account, workspace: Workspace, pushes: Pushes, onBack: () -> Unit, onSignOut: () -> Unit) {
    val settings = workspace.settings
    val changes = rememberChanges(workspace)
    var path by rememberSaveable(stateSaver = pathSaver) { mutableStateOf(listOf(Place(Page.Main))) }
    val pages = rememberSaveableStateHolder()
    val open = { page: Page, id: String -> path = path + Place(page, id) }

    LaunchedEffect(settings) { settings.loadPerson() }
    LaunchedEffect(settings.person.saved?.avatarUrl) { settings.loadPicture() }
    PageStack(path, { it.page.depth }, onBack = { path = path.leaving(path.last()) }) { place ->
        val back = { path = path.leaving(place) }
        pages.SaveableStateProvider(place.toString()) {
            when (place.page) {
                Page.Main -> MainPage(account, settings, pushes, changes, onBack, onSignOut) { open(it, "") }
                Page.Profile -> ProfilePage(settings, changes, back)
                Page.Status -> StatusPage(settings, changes, back)
                Page.Notifications -> NotificationsPage(
                    account, workspace, pushes, changes, back, onEvents = { open(Page.Events, "") }, onInboxes = { open(Page.Inboxes, "") },
                )
                Page.Events -> EventsPage(settings, null, changes, back)
                Page.Inboxes -> InboxesPage(workspace, back) { open(Page.InboxEvents, it) }
                Page.InboxEvents -> workspace.directory.inbox(place.id)?.let { EventsPage(settings, it, changes, back) }
                Page.Signatures -> SignaturesPage(workspace, changes, back)
                Page.Devices -> DevicesPage(settings, changes, back) { open(Page.Device, it) }
                Page.Device -> DevicePage(settings, account.id, place.id, pushes, changes, back)
            }
        }
    }
}

@Composable
private fun MainPage(
    account: Account, settings: MemberSettings, pushes: Pushes, changes: Changes, onBack: () -> Unit, onSignOut: () -> Unit, onOpen: (Page) -> Unit,
) = SettingsScaffold(stringResource(R.string.settings), onBack, refresh = settings::loadPerson) {
    val person = settings.person.value
    val openPage = rememberBrowser(changes)
    LaunchedEffect(settings) { settings.measureCache() }

    settings.person.failure?.let { StaleNote(it, Instant.ofEpochMilli(account.updatedAt)) }
    PersonTile(person?.name ?: account.personName, account.email, settings.picture) { onOpen(Page.Profile) }
    Tiles(
        listOf(
            Tile(stringResource(R.string.your_status), person?.let { it.status() }, Icons.Away) { onOpen(Page.Status) },
            Tile(stringResource(R.string.notifications), notifications(person, pushes), Icons.Bell) { onOpen(Page.Notifications) },
            Tile(stringResource(R.string.signature), icon = Icons.Pen) { onOpen(Page.Signatures) },
            languageTile(settings, changes),
            Tile(stringResource(R.string.devices_and_apps), icon = Icons.Phone) { onOpen(Page.Devices) },
        ),
    )
    CacheTiles(settings, changes)
    Tiles(
        listOfNotNull(
            Tile(stringResource(R.string.name), account.workspaceName),
            Tile(stringResource(R.string.server), account.server.name),
            when (account.role) {
                Role.OWNER -> R.string.role_owner
                Role.ADMIN -> R.string.role_admin
                Role.AGENT -> R.string.role_agent
                Role.UNKNOWN -> null
            }?.let { Tile(stringResource(R.string.role), stringResource(it)) },
        ),
        stringResource(R.string.workspace),
    )
    Tiles(listOf(Tile(stringResource(R.string.sign_out), icon = Icons.SignOut, isDanger = true, onClick = onSignOut)))
    Tiles(
        listOf(
            Tile(stringResource(R.string.delete_account), icon = Icons.Trash, trailing = Icons.Outside, isDanger = true) {
                openPage(settings.accountPage)
            },
        ),
        footer = stringResource(R.string.delete_account_text),
    )
}

@Composable
private fun PersonTile(name: String, email: String, picture: ByteArray?, onClick: () -> Unit) = SegmentedListItem(
    onClick = onClick,
    shapes = ListItemDefaults.segmentedShapes(0, 1),
    colors = tileColors(),
    leadingContent = { PersonPhoto(name.ifEmpty { email }, picture, 56.dp) },
    supportingContent = if (name.isEmpty()) null else ({ Text(email) }),
    contentPadding = ItemPadding,
) { Text(name.ifEmpty { email }, style = MaterialTheme.typography.titleLarge) }

@Composable
private fun Me.Person.status(): String? = when (availability) {
    Me.Availability.AUTO -> stringResource(R.string.automatic)
    Me.Availability.AWAY -> stringResource(R.string.away)
    Me.Availability.UNKNOWN -> null
}

@Composable
private fun notifications(person: Me.Person?, pushes: Pushes): String? = when {
    person?.pausedUntil() != null -> stringResource(R.string.paused)
    pushes.permission == Pushes.Permission.Denied -> stringResource(R.string.notify_off)
    else -> null
}

@Composable
private fun languageTile(settings: MemberSettings, changes: Changes): Tile {
    var isChoosing by rememberSaveable { mutableStateOf(false) }
    val now = settings.person.value?.locale
    if (isChoosing) {
        ChoiceDialog(
            stringResource(R.string.language),
            remember { MemberSettings.languages.map(::languageChoice) },
            now, onClose = { isChoosing = false }, note = stringResource(R.string.language_text), hasSearch = true,
        ) { language -> changes.run { settings.setLanguage(language) } }
    }
    return Tile(
        stringResource(R.string.language), now?.let { languageName(it, Locale.forLanguageTag(it)) }, Icons.Globe,
        isEnabled = now != null,
    ) { isChoosing = true }
}

private fun languageChoice(tag: String): Choice {
    val own = languageName(tag, Locale.forLanguageTag(tag))
    return Choice(tag, own, languageName(tag, Locale.getDefault()).takeIf { it != own })
}

private fun languageName(tag: String, language: Locale): String =
    Locale.forLanguageTag(tag).getDisplayName(language).replaceFirstChar { it.titlecase(language) }

@Composable
private fun CacheTiles(settings: MemberSettings, changes: Changes) {
    val size = settings.cacheSize
    Tiles(
        listOf(
            Tile(
                stringResource(R.string.cache), size?.let { android.text.format.Formatter.formatShortFileSize(LocalContext.current, it) }.orEmpty(),
                Icons.Disk,
            ),
            Tile(stringResource(R.string.clear_cache), icon = Icons.Trash, isEnabled = size != null && size > 0) {
                changes.run { settings.clearCache() }
            },
        ),
        footer = stringResource(R.string.cache_text),
    )
}

/** A page of settings that can be pulled to load them again. */
@Composable
fun SettingsScaffold(title: String, onBack: () -> Unit, refresh: suspend () -> Unit, content: @Composable ColumnScope.() -> Unit) =
    PageScaffold(title, onBack = onBack) { insets ->
        val scope = rememberCoroutineScope()
        val direction = LocalLayoutDirection.current
        var isRefreshing by remember { mutableStateOf(false) }
        PullToRefreshBox(
            isRefreshing,
            onRefresh = {
                scope.launch {
                    isRefreshing = true
                    refresh()
                    isRefreshing = false
                }
            },
            Modifier.fillMaxSize().padding(
                start = insets.calculateStartPadding(direction),
                top = insets.calculateTopPadding(),
                end = insets.calculateEndPadding(direction),
            ),
        ) {
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState())
                    .padding(start = 16.dp, top = 8.dp, end = 16.dp, bottom = 24.dp + insets.calculateBottomPadding()),
                Arrangement.Top, content = content,
            )
        }
    }

/** A page of settings the server keeps: loaded when it opens, with what was loaded before shown meanwhile. */
@Composable
fun <T : Any> SettingsPage(
    title: String, source: Changeable<T>, onBack: () -> Unit, load: suspend () -> Unit, content: @Composable ColumnScope.(T) -> Unit,
) {
    LaunchedEffect(source) { load() }
    val value = source.value
    val failure = source.failure
    if (value == null) {
        PageScaffold(title, onBack = onBack) { insets ->
            if (failure == null) Loading(Modifier.padding(insets)) else FailureMessage(failure, Modifier.padding(insets), load)
        }
    } else {
        SettingsScaffold(title, onBack, load) {
            failure?.let { StaleNote(it, null) }
            content(value)
        }
    }
}
