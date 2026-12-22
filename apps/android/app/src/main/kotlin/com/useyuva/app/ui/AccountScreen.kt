package com.useyuva.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.useyuva.app.R
import com.useyuva.app.accounts.Account
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.api.Role
import com.useyuva.app.push.Pushes
import java.time.Instant
import kotlinx.coroutines.launch

/** Who is signed in to a workspace, and signing out. */
@Composable
fun AccountScreen(account: Account, accounts: Accounts, pushes: Pushes, onBack: () -> Unit, onSignOut: () -> Unit) =
    PageScaffold(account.workspaceName, subtitle = account.server.name, onBack = onBack) { insets ->
        val scope = rememberCoroutineScope()
        var isRefreshing by remember { mutableStateOf(false) }
        PullToRefreshBox(
            isRefreshing,
            onRefresh = {
                scope.launch {
                    isRefreshing = true
                    accounts.refresh(account.id)
                    isRefreshing = false
                }
            },
            Modifier.padding(insets).fillMaxSize(),
        ) { Details(account, accounts.troubles[account.id], pushes, onSignOut) }
    }

@Composable
private fun Details(account: Account, trouble: Accounts.Trouble?, pushes: Pushes, onSignOut: () -> Unit) {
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

        NotificationSection(account, pushes)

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
    val time = Instant.ofEpochMilli(updatedAt).dayAndTime()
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
