package com.useyuva.app.accounts

import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.api.ApiClient
import com.useyuva.app.api.ApiException
import com.useyuva.app.api.Me
import com.useyuva.app.api.Server
import com.useyuva.app.api.Transport
import com.useyuva.app.session.BackgroundTime
import com.useyuva.app.session.Clock
import com.useyuva.app.session.Revocation
import com.useyuva.app.session.Revocations
import com.useyuva.app.session.SecretStore
import com.useyuva.app.session.Session
import com.useyuva.app.session.SessionException
import com.useyuva.app.session.Tokens
import com.useyuva.app.session.during
import com.useyuva.app.session.value
import com.useyuva.app.sha256
import com.useyuva.app.signin.Grant
import com.useyuva.app.signin.OAuthClient
import com.useyuva.app.signin.OAuthFailure
import com.useyuva.app.signin.Pkce
import com.useyuva.app.signin.ServerCheck
import com.useyuva.app.signin.SignInError
import com.useyuva.app.signin.SignInException
import com.useyuva.app.signin.SignInRequest
import com.useyuva.app.workspace.AttachmentFiles
import com.useyuva.app.workspace.ConversationCache
import com.useyuva.app.workspace.Workspace
import com.useyuva.app.writing.Outbox
import java.io.File
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

/** The signed-in workspaces across servers. Used on one thread, the main thread in the app. */
class Accounts(private val dependencies: Dependencies) {
    class Dependencies(
        val transport: Transport,
        val tokens: SecretStore,
        val revocations: SecretStore,
        val file: AccountFile,
        /** Holds files that were opened, until the app starts again. */
        val attachments: File,
        /** Holds what is kept of each account: what it did not send yet and what it read lately. */
        val data: File,
        /** Outlives every screen: what the server has begun is finished in it. */
        val scope: CoroutineScope,
        val clock: Clock = Clock(),
        val backgroundTime: BackgroundTime = BackgroundTime.None,
    )

    sealed interface Trouble {
        data object Offline : Trouble
        data class Failed(val detail: String?) : Trouble
    }

    class ServerGroup(val server: Server, val accounts: List<Account>)

    var items by mutableStateOf(emptyList<Account>())
        private set
    var troubles by mutableStateOf(emptyMap<String, Trouble>())
        private set

    /** A workspace that was taken off the list because the person is no longer a member. */
    var removed by mutableStateOf<Account?>(null)
    private var selected by mutableStateOf<String?>(null)
    var selection: String?
        get() = selected
        set(value) {
            if (value == selected) return
            selected = value
            save()
        }

    // One for each account for as long as the app runs, also after a sign-out: see Session.
    private val sessions = mutableMapOf<String, Session>()
    private val workspaces = mutableMapOf<String, Workspace>()
    private val outboxes = mutableMapOf<String, Outbox>()

    // Counts the times an account was signed in, signed out or removed, so that an answer from before is not applied.
    private val changes = mutableMapOf<String, Int>()
    private val revocations = Revocations(dependencies.revocations)

    // Notes of sign-ins that are not finished. They are sent only when the app ends or the sign-in fails before it is.
    private val unfinished = mutableSetOf<String>()
    var onSignOut: () -> Unit = {}

    /** Called after an account was signed in, or signed out or removed. */
    var onSignIn: (String, Boolean) -> Unit = { _, _ -> }

    /** Called with the id of something written that has left an outbox. */
    var onGone: (String) -> Unit = {}

    init {
        dependencies.attachments.deleteRecursively()
        try {
            val saved = dependencies.file.load() ?: SavedAccounts()
            items = saved.accounts
            selected = saved.selection
            val known = items.map { it.id }.toSet()
            dependencies.tokens.keys().filter { it !in known }.forEach {
                revocations.take(it, Account.server(it), dependencies.tokens)
            }
            val used = known.map { it.sha256() }.toSet()
            dependencies.data.listFiles().orEmpty().filter { it.name !in used }.forEach { it.deleteRecursively() }
        } catch (error: Exception) {
            Log.e(TAG, "Accounts were not loaded: ${error.message}")
        }
    }

    val servers: List<ServerGroup>
        get() = items.groupBy { it.server }.map { (server, accounts) -> ServerGroup(server, accounts) }

    fun account(id: String?): Account? = items.firstOrNull { it.id == id }

    /** A number that is another one after each sign-in and sign-out of the account. */
    fun change(id: String): Int = changes[id] ?: 0

    fun setUnread(unread: Int, id: String) {
        if (account(id)?.unread == unread) return
        items = items.map { if (it.id == id) it.copy(unread = unread) else it }
        save()
    }

    /** What the screens of one signed-in workspace work with. */
    fun workspace(id: String): Workspace? = workspaces[id] ?: outbox(id)?.let { outbox ->
        val account = account(id) ?: return null
        val attachments = AttachmentFiles(File(dependencies.attachments, id.sha256()))
        val cache = ConversationCache(cacheFolder(id), attachments, dependencies.scope, dependencies.clock.now())
        Workspace(account, session(id, account.server), this, outbox, cache, dependencies.scope, dependencies.clock)
    }?.also { workspaces[id] = it }

    /** What the member wrote in one workspace and the server does not have yet. */
    fun outbox(id: String): Outbox? = outboxes[id] ?: account(id)?.let { account ->
        Outbox(File(data(id), "outbox"), dependencies.clock, dependencies.scope, dependencies.backgroundTime) { request ->
            try {
                session(id, account.server).send(request)
            } catch (error: Exception) {
                // Not in the outbox's own work, which ends with the account.
                if (concernsTheSignIn(error)) inScope { handle(error, id) }
                throw error
            }
        }
    }?.also {
        it.onGone = { item -> onGone(item) }
        outboxes[id] = it
    }

    fun unsent(id: String): Int = outbox(id)?.unsent ?: 0

    private fun data(id: String) = File(dependencies.data, id.sha256())
    private fun cacheFolder(id: String) = File(data(id), "cache")

    /** Nothing of what was read is written to the device from now on, not even what is still on its way. */
    private fun close(id: String) {
        workspaces.remove(id)?.cache?.close()
        cacheFolder(id).deleteRecursively()
    }

    fun sendWaiting() = items.filter { it.state == Account.State.Active }.forEach { outbox(it.id)?.start() }

    /** Writes down what is being written, before the app may be stopped. */
    fun saveDrafts() = outboxes.values.forEach { it.save() }

    /** Sends the requests of one workspace. */
    fun session(id: String): Session? = sessions[id] ?: account(id)?.let { session(id, it.server) }

    private fun session(id: String, server: Server): Session = sessions.getOrPut(id) {
        Session(
            id, server, dependencies.transport, dependencies.tokens, revocations, dependencies.clock,
            dependencies.backgroundTime, dependencies.scope,
        )
    }

    // Signing in

    /** Checks the server and prepares a sign-in to one workspace, which goes on at [SignInRequest.url] in a browser. */
    suspend fun begin(address: String, workspaceId: String?, deviceName: String): SignInRequest {
        val server = ServerCheck(dependencies.transport).run(address)
        val pkce = Pkce()
        val state = Pkce.random()
        val url = OAuthClient(server, dependencies.transport).authorizationUrl(pkce, state, deviceName, workspaceId)
        return SignInRequest(server, pkce.verifier, state, url)
    }

    /** Ends a sign-in with the address the browser came back to. */
    suspend fun complete(request: SignInRequest, callback: String) {
        val server = request.server
        val oauth = OAuthClient(server, dependencies.transport)
        val code = oauth.codeFrom(callback, request.state)
        try {
            dependencies.backgroundTime.during {
                val grant = oauth.exchange(code, request.verifier)
                val note = revocations.note(Revocation(server, grant.refreshToken))
                unfinished += note.key
                val replaced = try {
                    add(grant, server).also { revocations.drop(note) }
                } catch (error: Exception) {
                    send(note)
                    throw error
                } finally {
                    unfinished -= note.key
                }
                replaced?.let { send(it) }
            }
        } catch (_: IOException) {
            throw SignInException(SignInError.Unreachable(server.name))
        } catch (failure: OAuthFailure) {
            throw SignInException(failure.description?.let { SignInError.Refused(it) } ?: SignInError.Failed)
        } catch (error: ApiException.Refused) {
            throw SignInException(error.problem.detail?.let { SignInError.Refused(it) } ?: SignInError.Failed)
        }
    }

    /** Returns the sign-out of the sign-in it replaced, to be sent. */
    private suspend fun add(grant: Grant, server: Server): Revocations.Note? {
        val memberId = grant.memberId ?: throw SignInException(SignInError.Failed)
        val now = dependencies.clock.now()
        val me = ApiClient(server, dependencies.transport).send(Me.request, grant.accessToken)
        val account = Account.from(server, memberId, me, now) ?: throw SignInException(SignInError.Failed)

        val replaced = session(account.id, server).replace(grant.tokens(now))
        changed(account.id)
        troubles -= account.id
        items = if (account(account.id) == null) items + account else items.map { if (it.id == account.id) account else it }
        selected = account.id
        save()
        outbox(account.id)?.start()
        onSignIn(account.id, true)
        return replaced
    }

    // Signing out

    suspend fun signOut(id: String) {
        onSignOut()
        inScope { end(id) }
    }

    private suspend fun end(id: String) {
        val account = account(id) ?: return
        val session = session(id, account.server)
        // Written before the account is forgotten. A refresh may be spending this token; the server ends the grant for
        // a spent one too.
        val saved = runCatching { dependencies.tokens.value(Tokens.serializer(), id) }.getOrNull()
        val note = saved?.let { revocations.note(Revocation(account.server, it.refresh)) }?.takeIf { it.isSaved }
        forget(id)
        val last = session.close(isNoted = note != null)
        (note ?: last)?.let { send(it) }
    }

    private fun forget(id: String) {
        items = items.filter { it.id != id }
        close(id)
        outboxes.remove(id)?.clear()
        data(id).deleteRecursively()
        changed(id)
        troubles -= id
        if (selected == id) selected = null
        save()
        onSignIn(id, false)
    }

    /** The note stays until the server has answered, so signing out offline still ends the grant. */
    private suspend fun send(note: Revocations.Note) {
        val oauth = OAuthClient(note.revocation.server, dependencies.transport)
        try {
            dependencies.backgroundTime.during { oauth.revoke(note.revocation.refresh) }
        } catch (_: OAuthFailure) {
        } catch (_: IOException) {
            return
        } catch (_: ApiException) {
            return
        }
        revocations.drop(note)
    }

    // Staying current

    suspend fun refreshAll() = inScope {
        coroutineScope {
            launch {
                sessions.filterKeys { account(it) == null }.values.forEach { it.settle() }
                revocations.all().filter { it.key !in unfinished }.forEach { send(it) }
            }
            items.forEach { launch { update(it.id) } }
        }
    }

    suspend fun refresh(id: String) = inScope { update(id) }

    private suspend fun update(id: String) {
        val account = account(id)?.takeIf { it.state != Account.State.SignedOut } ?: return
        val change = changes[id]
        val result = try {
            Result.success(session(id, account.server).send(Me.request))
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            Result.failure(error)
        }
        if (changes[id] != change || account(id) == null) return
        result.fold(
            onSuccess = { me ->
                if (!show(me, id)) return leave(id)
                outbox(id)?.start()
            },
            onFailure = { handle(it, id) },
        )
    }

    /** Says whether the person is still a member. */
    fun show(me: Me, id: String): Boolean {
        val old = account(id)?.takeIf { it.state != Account.State.SignedOut } ?: return true
        val current = Account.from(old.server, old.memberId, me, dependencies.clock.now()) ?: return false
        items = items.map { if (it.id == id) current else it }
        troubles -= id
        save()
        return true
    }

    /** Every screen of a workspace hands its failed requests here; the state they mean applies to that workspace only. */
    suspend fun handle(error: Throwable, id: String) {
        when (error) {
            is SessionException.SignedOut -> {
                // An answer to the sign-in before this one.
                if (session(id)?.isSignedIn() == true) return
                set(Account.State.SignedOut, id)
            }
            is SessionException.Refused -> set(Account.State.Refused(error.detail), id)
            is ApiException.Refused -> when (error.problem.code) {
                "not_a_member" -> leave(id)
                "sso_required" -> set(Account.State.SsoRequired, id)
                "member_apps_disabled" -> set(Account.State.Refused(error.problem.detail), id)
                else -> troubles += id to Trouble.Failed(error.problem.detail)
            }
            is IOException -> troubles += id to Trouble.Offline
            else -> troubles += id to Trouble.Failed(null)
        }
    }

    private fun set(state: Account.State, id: String) {
        if (account(id) == null) return
        if (state == Account.State.SignedOut) {
            changed(id)
            close(id)
        }
        items = items.map { if (it.id == id) it.copy(state = state) else it }
        troubles -= id
        save()
        if (state == Account.State.SignedOut) onSignIn(id, false)
    }

    private suspend fun leave(id: String) {
        removed = account(id)
        end(id)
    }

    private fun changed(id: String) {
        changes[id] = change(id) + 1
    }

    private fun save() {
        try {
            dependencies.file.save(SavedAccounts(items, selected))
        } catch (error: Exception) {
            Log.e(TAG, "Accounts were not saved: ${error.message}")
        }
    }

    private suspend fun <T> inScope(work: suspend () -> T): T = dependencies.scope.async { work() }.await()

    companion object {
        private const val TAG = "Yuva"
        private val signInProblems = setOf("not_a_member", "sso_required", "member_apps_disabled")

        fun concernsTheSignIn(error: Exception): Boolean =
            error is SessionException || error is ApiException.Refused && error.problem.code in signInProblems
    }
}
