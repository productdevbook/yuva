package com.useyuva.app.ui.inbox

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeFlexibleTopAppBar
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.ui.FailureMessage
import com.useyuva.app.ui.Icons
import com.useyuva.app.ui.Loading
import com.useyuva.app.ui.Menu
import com.useyuva.app.ui.MoreRow
import com.useyuva.app.ui.OutboxNotice
import com.useyuva.app.ui.Page
import com.useyuva.app.ui.StaleNote
import com.useyuva.app.ui.StateMessage
import com.useyuva.app.ui.Triage
import com.useyuva.app.ui.formatted
import com.useyuva.app.ui.rememberChanges
import com.useyuva.app.ui.rememberTriage
import com.useyuva.app.workspace.ConversationList
import com.useyuva.app.workspace.ConversationList.View
import com.useyuva.app.workspace.Workspace
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun InboxScreen(
    workspace: Workspace,
    name: String,
    selected: String?,
    onBack: () -> Unit,
    onOpen: (String) -> Unit,
    onPage: (Page) -> Unit,
) {
    val list = workspace.conversations
    val triage = rememberTriage(workspace, rememberChanges(workspace), onOpen)
    var isSearching by rememberSaveable { mutableStateOf(list.filter.search.isNotEmpty()) }
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    val color = MaterialTheme.colorScheme.surfaceContainer

    LaunchedEffect(list.filter) { list.load() }

    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        containerColor = color,
        contentWindowInsets = WindowInsets.safeDrawing,
        topBar = {
            Column {
                if (isSearching) {
                    SearchBar(list) { isSearching = false }
                } else {
                    val inbox = workspace.directory.inbox(list.filter.inboxId)?.name ?: stringResource(R.string.all_inboxes)
                    LargeFlexibleTopAppBar(
                        title = { Text(name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                        subtitle = {
                            val isLost = workspace.connection == Workspace.Connection.Interrupted
                            Text(if (isLost) stringResource(R.string.connecting) else inbox, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        },
                        navigationIcon = { IconButton(onBack) { Icon(Icons.Back, stringResource(R.string.workspaces)) } },
                        actions = {
                            IconButton({ isSearching = true }) { Icon(Icons.Search, stringResource(R.string.search_conversations)) }
                            ActivityButton(workspace.unreadActivity) { onPage(Page.Activity) }
                            IconButton({ onPage(Page.Settings) }) { Icon(Icons.Person, stringResource(R.string.settings)) }
                        },
                        colors = TopAppBarDefaults.topAppBarColors(containerColor = color, scrolledContainerColor = color),
                        scrollBehavior = scroll,
                    )
                }
                Filters(workspace, showsViews = !isSearching)
                OutboxNotice(workspace.outbox) { onPage(Page.Outbox) }
            }
        },
    ) { insets -> Conversations(workspace, selected, insets, triage, onOpen) }
}

@Composable
private fun ActivityButton(unread: Int, onClick: () -> Unit) {
    val text = stringResource(R.string.activity)
    val count = pluralStringResource(R.plurals.count_unread, unread, unread)
    IconButton(onClick, Modifier.semantics { contentDescription = if (unread > 0) "$text, $count" else text }) {
        BadgedBox({ if (unread > 0) Badge { Text(if (unread > 99) "99+" else formatted(unread)) } }) { Icon(Icons.Bell, null) }
    }
}

@Composable
private fun SearchBar(list: ConversationList, onClose: () -> Unit) {
    var text by rememberSaveable { mutableStateOf(list.filter.search) }
    val focus = remember { FocusRequester() }
    val keyboard = LocalFocusManager.current
    var wasFocused by rememberSaveable { mutableStateOf(false) }
    val close = {
        list.choose(list.filter.copy(search = ""))
        onClose()
    }
    LaunchedEffect(Unit) {
        if (!wasFocused) focus.requestFocus()
        wasFocused = true
    }
    LaunchedEffect(text) {
        delay(350)
        list.choose(list.filter.copy(search = text.trim()))
    }
    BackHandler(onBack = close)
    TopAppBar(
        title = {
            TextField(
                value = text,
                onValueChange = { text = it },
                modifier = Modifier.fillMaxWidth().focusRequester(focus),
                placeholder = { Text(stringResource(R.string.search_conversations)) },
                singleLine = true,
                textStyle = MaterialTheme.typography.bodyLarge,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { keyboard.clearFocus() }),
                colors = TextFieldDefaults.colors(
                    focusedContainerColor = Color.Transparent,
                    unfocusedContainerColor = Color.Transparent,
                    focusedIndicatorColor = Color.Transparent,
                    unfocusedIndicatorColor = Color.Transparent,
                ),
            )
        },
        navigationIcon = { IconButton(close) { Icon(Icons.Back, stringResource(R.string.back)) } },
        actions = {
            if (text.isNotEmpty()) IconButton({ text = "" }) { Icon(Icons.Close, stringResource(R.string.clear)) }
        },
        colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surfaceContainer),
    )
}

@Composable
private fun Filters(workspace: Workspace, showsViews: Boolean) {
    val list = workspace.conversations
    val filter = list.filter
    val inboxes = workspace.directory.inboxes.filter { it.isReadable }
    Row(
        Modifier.fillMaxWidth()
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (inboxes.size > 1) InboxChip(inboxes.map { it.id to it.name }, filter.inboxId) { list.choose(filter.copy(inboxId = it)) }
        if (showsViews) {
            View.entries.forEach { view ->
                val count = when (view) {
                    View.Mine -> workspace.counts?.mine
                    View.Unassigned -> workspace.counts?.unassigned
                    else -> null
                } ?: 0
                val title = stringResource(view.title)
                FilterChip(
                    selected = view == filter.view,
                    onClick = { list.choose(filter.copy(view = view)) },
                    label = { Text(if (count > 0) "$title  ${formatted(count)}" else title) },
                    shapes = FilterChipDefaults.shapes(),
                )
            }
        }
    }
}

@Composable
private fun InboxChip(inboxes: List<Pair<String, String>>, chosen: String?, onChoose: (String?) -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    val all = stringResource(R.string.all_inboxes)
    Box {
        FilterChip(
            selected = chosen != null,
            onClick = { isOpen = true },
            label = { Text(inboxes.firstOrNull { it.first == chosen }?.second ?: all, maxLines = 1, overflow = TextOverflow.Ellipsis) },
            shapes = FilterChipDefaults.shapes(),
            leadingIcon = { Icon(Icons.Tray, null, Modifier.size(FilterChipDefaults.IconSize)) },
            trailingIcon = { Icon(Icons.Down, null, Modifier.size(FilterChipDefaults.IconSize)) },
        )
        Menu(isOpen, { isOpen = false }) {
            (listOf(null to all) + inboxes).forEach { (id, name) ->
                DropdownMenuItem(
                    text = { Text(name, fontWeight = if (id == chosen) FontWeight.SemiBold else null) },
                    onClick = {
                        isOpen = false
                        onChoose(id)
                    },
                    trailingIcon = if (id == chosen) ({ Icon(Icons.Check, null) }) else null,
                )
            }
        }
    }
}

@Composable
private fun Conversations(workspace: Workspace, selected: String?, insets: PaddingValues, triage: Triage, onOpen: (String) -> Unit) {
    val list = workspace.conversations
    val scope = rememberCoroutineScope()
    val direction = LocalLayoutDirection.current
    var isRefreshing by remember { mutableStateOf(false) }
    PullToRefreshBox(
        isRefreshing,
        onRefresh = {
            scope.launch {
                isRefreshing = true
                list.load()
                isRefreshing = false
            }
        },
        Modifier.fillMaxSize().padding(
            start = insets.calculateStartPadding(direction),
            top = insets.calculateTopPadding(),
            end = insets.calculateEndPadding(direction),
        ),
    ) {
        if (list.items.isEmpty()) {
            Placeholder(list)
            return@PullToRefreshBox
        }
        val state = rememberLazyListState()
        LaunchedEffect(list.items.first().id) {
            // What comes in above the first row would stay out of sight.
            if (state.firstVisibleItemIndex <= 1 && state.firstVisibleItemScrollOffset == 0) state.scrollToItem(0)
        }
        LazyColumn(
            Modifier.fillMaxSize(),
            state,
            contentPadding = PaddingValues(start = 16.dp, top = 8.dp, end = 16.dp, bottom = 24.dp + insets.calculateBottomPadding()),
            verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
        ) {
            list.failure?.let { item(key = "stale") { StaleNote(it, list.updatedAt) } }
            itemsIndexed(list.items, key = { _, item -> item.id }) { index, item ->
                ConversationRow(
                    item, workspace, list.filter, item.id == selected, index, list.items.size, triage, { onOpen(item.id) },
                    Modifier.animateItem(),
                )
            }
            list.nextCursor?.let { item(key = "more") { MoreRow(it, list.failure, list::loadMore) } }
        }
    }
}

@Composable
private fun Placeholder(list: ConversationList) {
    val failure = list.failure
    val filter = list.filter
    when {
        list.isLoading && failure == null -> Loading()
        failure != null -> FailureMessage(failure) { list.load() }
        filter.search.isNotEmpty() -> StateMessage(Icons.Search, stringResource(R.string.nothing_found, filter.search))
        else -> StateMessage(
            filter.view.icon,
            stringResource(filter.view.emptyTitle),
            text = if (filter.inboxId != null) stringResource(R.string.only_one_inbox) else null,
        ) {
            if (filter.inboxId != null) {
                TextButton({ list.choose(filter.copy(inboxId = null)) }) { Text(stringResource(R.string.show_all_inboxes)) }
            }
        }
    }
}

private val View.title get() = when (this) {
    View.Mine -> R.string.view_mine
    View.Unassigned -> R.string.view_unassigned
    View.All -> R.string.view_all
    View.Starred -> R.string.view_starred
    View.Snoozed -> R.string.view_snoozed
    View.Closed -> R.string.view_closed
}

private val View.emptyTitle get() = when (this) {
    View.Mine -> R.string.empty_mine
    View.Unassigned -> R.string.empty_unassigned
    View.All -> R.string.empty_all
    View.Starred -> R.string.empty_starred
    View.Snoozed -> R.string.empty_snoozed
    View.Closed -> R.string.empty_closed
}

private val View.icon get() = when (this) {
    View.Mine -> Icons.CheckCircle
    View.Unassigned -> Icons.Person
    View.All -> Icons.Inbox
    View.Starred -> Icons.Star
    View.Snoozed -> Icons.Clock
    View.Closed -> Icons.Archive
}
