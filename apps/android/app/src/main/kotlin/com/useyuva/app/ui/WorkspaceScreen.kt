package com.useyuva.app.ui

import android.text.format.DateUtils
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeFlexibleTopAppBar
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.accounts.Account
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.api.Role
import com.useyuva.app.signin.SignIn
import kotlinx.coroutines.launch

/** One workspace: who is signed in to it, or what it takes to use it again. */
@Composable
fun WorkspaceScreen(
    account: Account,
    accounts: Accounts,
    signIn: SignIn,
    onBack: (() -> Unit)?,
    onSignOut: () -> Unit,
    onRemove: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var isRefreshing by remember { mutableStateOf(false) }
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()

    val refresh: () -> Unit = {
        scope.launch {
            isRefreshing = true
            accounts.refresh(account.id)
            isRefreshing = false
        }
    }

    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        containerColor = MaterialTheme.colorScheme.surfaceContainer,
        contentWindowInsets = WindowInsets.safeDrawing,
        topBar = {
            LargeFlexibleTopAppBar(
                title = { Text(account.workspaceName, maxLines = 2, overflow = TextOverflow.Ellipsis) },
                subtitle = { Text(account.server.name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = { onBack?.let { IconButton(it) { Icon(Icons.Back, stringResource(R.string.back)) } } },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surfaceContainer,
                    scrolledContainerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                ),
                scrollBehavior = scroll,
            )
        },
    ) { padding ->
        val modifier = Modifier.padding(padding)
        when (val state = account.state) {
            Account.State.Active -> PullToRefreshBox(isRefreshing, refresh, modifier.fillMaxSize()) {
                Details(account, accounts.troubles[account.id], onSignOut)
            }
            Account.State.SignedOut -> Blocked(
                account, signIn, stringResource(R.string.signed_out_title),
                stringResource(R.string.signed_out_text, account.workspaceName), modifier, onRemove,
            )
            Account.State.SsoRequired -> Blocked(
                account, signIn, stringResource(R.string.sso_title),
                stringResource(R.string.sso_text, account.workspaceName), modifier, onRemove,
            )
            is Account.State.Refused -> StateMessage(
                Icons.PhoneOff,
                stringResource(R.string.refused_title),
                modifier,
                text = stringResource(R.string.refused_text, account.server.name),
                detail = state.detail,
            ) {
                MainButton(stringResource(R.string.try_again), false, Modifier.padding(top = 12.dp), !isRefreshing, refresh)
                DangerButton(stringResource(R.string.sign_out), onSignOut)
            }
        }
    }
}

@Composable
private fun Blocked(
    account: Account,
    signIn: SignIn,
    title: String,
    text: String,
    modifier: Modifier,
    onRemove: () -> Unit,
) = StateMessage(Icons.Key, title, modifier, text) {
    MainButton(stringResource(R.string.sign_in), signIn.isRunning, Modifier.padding(top = 12.dp)) {
        signIn.start(account.server.issuer, account.workspaceId)
    }
    DangerButton(stringResource(R.string.remove_from_device), onRemove)
}

@Composable
private fun Details(account: Account, trouble: Accounts.Trouble?, onSignOut: () -> Unit) {
    val rows = buildList {
        if (account.personName.isNotEmpty()) add(stringResource(R.string.name) to account.personName)
        add(stringResource(R.string.email) to account.email)
        when (account.role) {
            Role.OWNER -> stringResource(R.string.role_owner)
            Role.ADMIN -> stringResource(R.string.role_admin)
            Role.AGENT -> stringResource(R.string.role_agent)
            Role.UNKNOWN -> null
        }?.let { add(stringResource(R.string.role) to it) }
    }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, top = 8.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
    ) {
        SegmentedListItem(
            shapes = ListItemDefaults.segmentedShapes(0, 1),
            colors = tileColors(),
            trailingContent = { Text(formatted(account.unread), style = MaterialTheme.typography.titleMedium) },
            contentPadding = ItemPadding,
        ) { Text(stringResource(R.string.unread)) }
        trouble?.let { TroubleNote(it, account.updatedAt) }

        SectionTitle(stringResource(R.string.signed_in_as))
        rows.forEachIndexed { index, (label, value) ->
            SegmentedListItem(
                shapes = ListItemDefaults.segmentedShapes(index, rows.size),
                colors = tileColors(),
                supportingContent = { Text(value) },
                contentPadding = ItemPadding,
            ) { Text(label) }
        }

        Column(Modifier.padding(top = 24.dp)) {
            SegmentedListItem(
                onClick = onSignOut,
                shapes = ListItemDefaults.segmentedShapes(0, 1),
                colors = tileColors(),
                leadingContent = { Icon(Icons.SignOut, null, tint = MaterialTheme.colorScheme.error) },
                contentPadding = ItemPadding,
            ) { Text(stringResource(R.string.sign_out), color = MaterialTheme.colorScheme.error) }
        }
    }
}

@Composable
private fun TroubleNote(trouble: Accounts.Trouble, updatedAt: Long) {
    val time = DateUtils.formatDateTime(
        LocalContext.current, updatedAt,
        DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_YEAR or DateUtils.FORMAT_SHOW_TIME or DateUtils.FORMAT_ABBREV_MONTH,
    )
    val modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
    when (trouble) {
        Accounts.Trouble.Offline -> NoteRow(Icons.Offline, stringResource(R.string.offline_updated, time), modifier)
        is Accounts.Trouble.Failed -> NoteRow(
            Icons.Error,
            trouble.detail?.let { stringResource(R.string.detail_updated, it, time) } ?: stringResource(R.string.failed_updated, time),
            modifier,
        )
    }
}
