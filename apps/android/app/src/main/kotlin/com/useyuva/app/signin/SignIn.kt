package com.useyuva.app.signin

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.api.Server
import com.useyuva.app.session.SecretStore
import com.useyuva.app.session.set
import com.useyuva.app.session.value
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

@Serializable
class SignInRequest(val server: Server, val verifier: String, val state: String, val url: String) {
    override fun toString() = "SignInRequest(server=$server)"
}

/**
 * The sign-in in progress, one at a time. It is kept on the device while the browser is open, so that it can finish
 * when Android ends the app meanwhile, for example while the person reads the code in the mail app.
 */
class SignIn(
    private val accounts: Accounts,
    private val pending: SecretStore,
    private val scope: CoroutineScope,
    private val deviceName: () -> String,
) {
    sealed interface Phase {
        data object Idle : Phase
        data object Checking : Phase
        class Opening(val url: String) : Phase
        data object InBrowser : Phase
        data object Finishing : Phase
    }

    init {
        // A callback another app has kept back must not bring a workspace back.
        accounts.onSignOut = { runCatching { pending.delete(KEY) } }
    }

    var phase by mutableStateOf<Phase>(Phase.Idle)
        private set
    var error by mutableStateOf<SignInError?>(null)

    /** Set when a workspace was added, until the screen that asked for it has closed. */
    var isDone by mutableStateOf(false)
    val isRunning get() = phase != Phase.Idle

    fun start(address: String, workspaceId: String? = null) {
        if (isRunning) return
        phase = Phase.Checking
        attempt {
            val request = accounts.begin(address, workspaceId, deviceName())
            pending.set(SignInRequest.serializer(), KEY, request)
            phase = Phase.Opening(request.url)
        }
    }

    fun opened() {
        phase = Phase.InBrowser
    }

    fun noBrowser() {
        phase = Phase.Idle
        error = SignInError.NoBrowser
    }

    /** The app is in front again. Without an answer from the browser the person has closed it. */
    fun returned() {
        if (phase == Phase.InBrowser) phase = Phase.Idle
    }

    /** Any app can open the callback address, so one that does not belong to this sign-in changes nothing. */
    fun finish(callback: String) {
        val request = runCatching { pending.value(SignInRequest.serializer(), KEY) }.getOrNull() ?: return
        if (OAuthClient.parameters(callback)["state"] != request.state) return
        runCatching { pending.delete(KEY) }
        phase = Phase.Finishing
        attempt {
            accounts.complete(request, callback)
            isDone = true
            phase = Phase.Idle
        }
    }

    private fun attempt(work: suspend () -> Unit) {
        error = null
        scope.launch {
            try {
                work()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                error = (failure as? SignInException)?.error ?: SignInError.Failed
                phase = Phase.Idle
            }
        }
    }

    private companion object {
        const val KEY = "sign-in"
    }
}
