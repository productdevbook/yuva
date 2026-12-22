package com.useyuva.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.LargeFlexibleTopAppBar
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.useyuva.app.R
import com.useyuva.app.accounts.Account
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.signin.SignIn
import java.text.NumberFormat
import kotlinx.coroutines.launch

val ItemPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp)

/** The switcher: every signed-in workspace, by server. */
@Composable
fun WorkspaceList(
    accounts: Accounts,
    signIn: SignIn,
    showsSelection: Boolean,
    onAddServer: () -> Unit,
    onSignOut: (Account) -> Unit,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    var isRefreshing by remember { mutableStateOf(false) }
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    Scaffold(
        modifier = modifier.nestedScroll(scroll.nestedScrollConnection),
        containerColor = MaterialTheme.colorScheme.surfaceContainer,
        contentWindowInsets = WindowInsets.safeDrawing,
        topBar = {
            LargeFlexibleTopAppBar(
                title = { Text(stringResource(R.string.workspaces), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surfaceContainer,
                    scrolledContainerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                ),
                scrollBehavior = scroll,
            )
        },
    ) { padding ->
        PullToRefreshBox(
            isRefreshing = isRefreshing,
            onRefresh = {
                scope.launch {
                    isRefreshing = true
                    accounts.refreshAll()
                    isRefreshing = false
                }
            },
            modifier = Modifier.fillMaxSize().padding(padding),
        ) {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
            ) {
                accounts.servers.forEach { group ->
                    val issuer = group.server.issuer
                    val count = group.accounts.size + 1
                    val showsPerson = group.accounts.distinctBy { it.email }.size > 1
                    item(key = "server $issuer") { SectionTitle(group.server.name) }
                    itemsIndexed(group.accounts, key = { _, account -> account.id }) { index, account ->
                        WorkspaceRow(
                            account = account,
                            trouble = accounts.troubles[account.id],
                            showsPerson = showsPerson,
                            isSelected = showsSelection && accounts.selection == account.id,
                            index = index,
                            count = count,
                            onOpen = { accounts.selection = account.id },
                            onSignOut = { onSignOut(account) },
                            modifier = Modifier.animateItem(),
                        )
                    }
                    item(key = "add $issuer") {
                        AddRow(Icons.Add, stringResource(R.string.add_workspace), count - 1, count, !signIn.isRunning) {
                            signIn.start(issuer)
                        }
                    }
                }
                item(key = "add server") {
                    Box(Modifier.padding(top = 24.dp)) {
                        AddRow(Icons.Server, stringResource(R.string.add_server), 0, 1, !signIn.isRunning, onAddServer)
                    }
                }
            }
        }
    }
}

@Composable
private fun AddRow(icon: ImageVector, text: String, index: Int, count: Int, enabled: Boolean, onClick: () -> Unit) {
    SegmentedListItem(
        onClick = onClick,
        shapes = ListItemDefaults.segmentedShapes(index, count),
        colors = tileColors(),
        enabled = enabled,
        leadingContent = {
            Box(
                Modifier.size(40.dp).background(MaterialTheme.colorScheme.secondaryContainer, CircleShape),
                contentAlignment = Alignment.Center,
            ) { Icon(icon, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSecondaryContainer) }
        },
        verticalAlignment = Alignment.CenterVertically,
        contentPadding = ItemPadding,
    ) { Text(text) }
}

@Composable
private fun WorkspaceRow(
    account: Account,
    trouble: Accounts.Trouble?,
    showsPerson: Boolean,
    isSelected: Boolean,
    index: Int,
    count: Int,
    onOpen: () -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var showsMenu by remember { mutableStateOf(false) }
    val unread = if (account.state == Account.State.Active) account.unread else 0
    val isLargeText = LocalDensity.current.fontScale >= 1.5f
    val status = when (account.state) {
        Account.State.Active -> null
        Account.State.SignedOut -> stringResource(R.string.status_signed_out)
        Account.State.SsoRequired -> stringResource(R.string.sso_title)
        is Account.State.Refused -> stringResource(R.string.refused_title)
    }
    val note = when {
        status != null -> status
        trouble != null -> stringResource(R.string.status_not_updated)
        showsPerson -> account.email
        else -> null
    }
    Box(modifier) {
        SegmentedListItem(
            selected = isSelected,
            onClick = onOpen,
            shapes = ListItemDefaults.segmentedShapes(index, count),
            colors = tileColors(),
            leadingContent = { WorkspaceTile(account.workspaceName, account.workspaceId, 40.dp) },
            trailingContent = if (unread > 0 && !isLargeText) ({ UnreadCount(unread) }) else null,
            supportingContent = if (note != null || unread > 0 && isLargeText) {
                {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (status != null) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Error, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.error)
                                Text(status, color = MaterialTheme.colorScheme.error)
                            }
                        } else if (note != null) {
                            Text(note)
                        }
                        if (unread > 0 && isLargeText) UnreadCount(unread)
                    }
                }
            } else {
                null
            },
            verticalAlignment = Alignment.CenterVertically,
            onLongClick = { showsMenu = true },
            onLongClickLabel = stringResource(R.string.more_options),
            contentPadding = ItemPadding,
        ) { Text(account.workspaceName, fontWeight = if (unread > 0) FontWeight.SemiBold else null) }
        DropdownMenu(showsMenu, onDismissRequest = { showsMenu = false }, shape = MaterialTheme.shapes.large) {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.sign_out)) },
                onClick = {
                    showsMenu = false
                    onSignOut()
                },
                leadingIcon = { Icon(Icons.SignOut, null) },
            )
        }
    }
}

@Composable
fun UnreadCount(count: Int) {
    Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primary) {
        Text(
            formatted(count),
            Modifier.padding(horizontal = 10.dp, vertical = 3.dp),
            style = MaterialTheme.typography.labelLarge,
            fontSize = 13.sp,
        )
    }
}

@Composable
fun formatted(count: Int): String =
    NumberFormat.getIntegerInstance(LocalConfiguration.current.locales[0]).format(count)
