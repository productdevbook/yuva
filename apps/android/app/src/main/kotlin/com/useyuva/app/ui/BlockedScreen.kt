package com.useyuva.app.ui

import androidx.compose.foundation.layout.padding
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
import com.useyuva.app.signin.SignIn
import kotlinx.coroutines.launch

/** A workspace that cannot be used now, and what it takes to use it again. */
@Composable
fun BlockedScreen(
    account: Account,
    accounts: Accounts,
    signIn: SignIn,
    onBack: (() -> Unit)?,
    onSignOut: () -> Unit,
    onRemove: () -> Unit,
) = PageScaffold(account.workspaceName, subtitle = account.server.name, onBack = onBack) { insets ->
    val modifier = Modifier.padding(insets)
    val scope = rememberCoroutineScope()
    var isRefreshing by remember { mutableStateOf(false) }
    val signInAgain = @Composable { title: String, text: String ->
        StateMessage(Icons.Key, title, modifier, text) {
            MainButton(stringResource(R.string.sign_in), signIn.isRunning, Modifier.padding(top = 12.dp)) {
                signIn.start(account.server.issuer, account.workspaceId)
            }
            DangerButton(stringResource(R.string.remove_from_device), onRemove)
        }
    }
    when (val state = account.state) {
        Account.State.Active -> Loading(modifier)
        Account.State.SignedOut ->
            signInAgain(stringResource(R.string.signed_out_title), stringResource(R.string.signed_out_text, account.workspaceName))
        Account.State.SsoRequired ->
            signInAgain(stringResource(R.string.sso_title), stringResource(R.string.sso_text, account.workspaceName))
        is Account.State.Refused -> StateMessage(
            Icons.PhoneOff,
            stringResource(R.string.refused_title),
            modifier,
            text = stringResource(R.string.refused_text, account.server.name),
            detail = state.detail,
        ) {
            MainButton(stringResource(R.string.try_again), isRefreshing, Modifier.padding(top = 12.dp), running = R.string.loading) {
                scope.launch {
                    isRefreshing = true
                    accounts.refresh(account.id)
                    isRefreshing = false
                }
            }
            DangerButton(stringResource(R.string.sign_out), onSignOut)
        }
    }
}
