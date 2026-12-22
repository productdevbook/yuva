package com.useyuva.app.push

import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.accounts.Account
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.api.ApiException
import com.useyuva.app.api.Requests
import com.useyuva.app.writing.Outgoing
import com.useyuva.app.writing.Reply
import java.io.File
import java.io.IOException
import java.time.Duration
import java.util.UUID
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Pushes of all workspaces: the permission, the registration with each server, and what a notification opens or sends.
 * Used on one thread, the main thread in the app.
 */
class Pushes(private val accounts: Accounts, private val dependencies: Dependencies) {
    class Dependencies(
        val service: PushService,
        val notifications: Notifications,
        val devices: PushDevices,
        /** Remembers what the person was asked. */
        val folder: File,
        val scope: CoroutineScope,
        /** How long an answer from a notification may take before it says so. The system gives a receiver 10 seconds. */
        val patience: kotlin.time.Duration = 8.seconds,
    )

    enum class Permission { NotAsked, Denied, Allowed }

    /** With [Elsewhere] the pushes of the workspace go to another of its members, who is signed in here too. */
    enum class Registration { Registered, Elsewhere, NotOffered, Failed, Removed }

    private val service = dependencies.service
    private val notifications = dependencies.notifications
    private val devices = dependencies.devices
    private val askedFile = File(dependencies.folder, "asked")
    private val explainedFile = File(dependencies.folder, "explained")

    var permission by mutableStateOf(readPermission())
        private set
    var registrations by mutableStateOf(emptyMap<String, Registration>())
        private set
    private var isExplained by mutableStateOf(explainedFile.exists())

    /** Where the person wants to go; the screens take it. */
    var route by mutableStateOf<Route?>(null)

    private var shown: Route? = null
    private var work: Job? = null
    private var isOutdated = false
    private var isToRepeat = false

    // The notice that is shown with each tag, and those that were answered.
    private val latest = mutableMapOf<String, String>()
    private val answered = mutableSetOf<String>()

    // The replies on their way, by their notice, and the accounts the server took away.
    private val replying = mutableMapOf<String, QuickReply>()
    private val takenAway = mutableSetOf<String>()

    init {
        accounts.onSignIn = ::signInChanged
        accounts.onGone = { id -> notifications.cancel { it.endsWith(unsent(id)) } }
        sweep()
    }

    /** Keys a sign-out could not delete. */
    private fun sweep() = devices.keepOnly(signedIn().map { it.id })

    private fun signedIn() = accounts.items.filter { it.state != Account.State.SignedOut }

    // Permission

    /** False in a build that no push can reach. */
    val isOffered get() = service.isOffered

    /** The app says why, once, before the system asks. */
    val hasToExplain get() = isOffered && permission == Permission.NotAsked && accounts.items.isNotEmpty() && !isExplained

    fun explained() {
        isExplained = true
        remember(explainedFile)
    }

    /** The person has answered the system. */
    fun asked() {
        remember(askedFile)
        update()
    }

    private fun remember(file: File) {
        try {
            dependencies.folder.mkdirs()
            file.createNewFile()
        } catch (error: IOException) {
            Log.e(TAG, "An answer was not saved: ${error.message}")
        }
    }

    private fun readPermission() = when {
        notifications.isAllowed -> Permission.Allowed
        askedFile.exists() -> Permission.Denied
        else -> Permission.NotAsked
    }

    /** The app came to the front: the person may have been to the settings, and a phone removed in the panel is added anew. */
    fun update() {
        permission = readPermission()
        sweep()
        if (permission == Permission.Allowed) registerAll()
    }

    // Registering

    private fun signInChanged(id: String, isSignedIn: Boolean) {
        if (isSignedIn) {
            takenAway -= id
            return update()
        }
        if (accounts.removed?.id == id) takenAway += id
        devices.remove(id)
        registrations -= id
        notifications.cancel { it.startsWith("$id ") }
        replying.values.filter { it.account == id }.forEach(::close)
        // While registering it is not known yet whose pushes went to this one.
        if (signedIn().isEmpty() || work != null || Registration.Elsewhere in registrations.values) registerAll()
    }

    /** The member removed this device. It is registered again when the app comes to the front. */
    fun removed(id: String) {
        registrations += id to Registration.Removed
    }

    /** Registers with a new token. False when it has to be tried again. */
    suspend fun renew(): Boolean {
        update()
        work?.join()
        return permission != Permission.Allowed || !isToRepeat
    }

    private fun registerAll() {
        if (!isOffered) return
        isOutdated = true
        if (work != null) return
        work = dependencies.scope.launch {
            try {
                while (isOutdated) {
                    isOutdated = false
                    isToRepeat = false
                    if (signedIn().isEmpty()) service.deleteToken() else registerEach(service.token())
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                Log.e(TAG, "No push token: ${error.message}")
                isToRepeat = true
                registrations = signedIn().associate { it.id to Registration.Failed }
            } finally {
                work = null
            }
        }
    }

    /** A server sends the pushes of one workspace to one member on a phone: here to the last one who signed in. */
    private suspend fun registerEach(token: String) =
        accounts.items.filter { it.state == Account.State.Active }.groupBy { it.server to it.workspaceId }.values.forEach { members ->
            register(members.last().id, token)
            members.dropLast(1).filter { accounts.account(it.id) != null }.forEach { registrations += it.id to Registration.Elsewhere }
        }

    private suspend fun register(id: String, token: String) {
        val session = accounts.session(id) ?: return
        val change = accounts.change(id)
        try {
            val device = session.send(Requests.registerDevice(token, devices.key(id)))
            if (accounts.change(id) != change) return
            devices.add(device.id, id)
            registrations += id to Registration.Registered
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            if (accounts.change(id) != change) return
            registrations += id to if ((error as? ApiException)?.status == 404) Registration.NotOffered else Registration.Failed
            if (Accounts.concernsTheSignIn(error)) return accounts.handle(error, id)
            if (error !is ApiException || error.status >= 500 || error.status in PASSING) isToRepeat = true
        }
    }

    // Notifications

    suspend fun receive(envelope: PushEnvelope) {
        val signedIn = signedIn().map { it.id }
        val opened = withContext(Dispatchers.IO) { devices.open(envelope, signedIn) } ?: return
        // It may have been signed out meanwhile.
        val account = opened.account?.let { id -> signedIn().firstOrNull { it.id == id } ?: return }
        val about = account?.workspaceName?.takeIf { accounts.items.size > 1 }
        val message = opened.message
        if (message == null) {
            val route = account?.let { Route(it.id) }
            return show(Notice(newId(), tag(account?.id.orEmpty(), "unreadable"), Notice.Kind.Message, notifications.texts.unreadable, "", about, route))
        }
        checkNotNull(account)
        message.badge?.let { accounts.setUnread(it, account.id) }
        val route = Route(account.id, message.conversationId)
        if (route == shown && route.conversation != null) return
        val id = newId()
        show(
            Notice(
                id, tag(account.id, message.tag ?: id), if (message.isFromCustomer) Notice.Kind.Message else Notice.Kind.Other,
                message.title, message.body, about, route, message.takesReply,
            ),
        )
    }

    private fun show(notice: Notice) {
        latest[notice.tag] = notice.id
        notifications.show(notice)
    }

    /** Nothing is announced about a conversation that is on the screen. */
    fun opened(route: Route) {
        shown = route
        route.conversation?.let { conversation -> notifications.cancel { it == tag(route.account, "conversation-$conversation") } }
    }

    fun closed(route: Route) {
        if (shown == route) shown = null
    }

    fun open(route: Route) {
        if (accounts.account(route.account) != null) this.route = route
    }

    /**
     * Sends what was written into a notification. It waits in the outbox like any other reply, so a failure loses
     * nothing; the notification then only says so. A notification is answered once.
     */
    suspend fun reply(text: String, to: QuickReply) {
        if (!answered.add(to.notice)) return
        val reply = Reply(text = text)
        val outbox = accounts.outbox(to.account)
        var left: Outgoing? = null
        replying[to.notice] = to
        if (outbox != null && !reply.isEmpty) {
            outbox.add(reply, to.conversation, to.recipient, undo = Duration.ZERO, id = to.notice)
            left = outbox.outcome(to.notice, dependencies.patience)
        }
        close(to)
        if (reply.isEmpty) return
        val isHere = outbox != null && accounts.outbox(to.account) === outbox
        // Sent, or deleted with the rest of the outbox by a member who signed out.
        if (if (isHere) left == null else to.account !in takenAway) return
        val texts = notifications.texts
        show(
            Notice(
                newId(), tag(if (isHere) to.account else "", unsent(to.notice)), Notice.Kind.Unsent,
                if (left?.state == Outgoing.State.Waiting) texts.unsentYet else texts.unsent, text, to.recipient,
                if (isHere) Route(to.account, to.conversation) else null,
            ),
        )
    }

    /** Takes away the notification that was answered, once and unless a later message has taken its place. */
    private fun close(reply: QuickReply) {
        if (replying.remove(reply.notice) != null && (latest[reply.tag] ?: reply.notice) == reply.notice) notifications.close(reply)
    }

    private companion object {
        const val TAG = "Yuva"
        val PASSING = setOf(408, 425, 429)

        fun newId() = UUID.randomUUID().toString()

        /** It starts with the account, so that everything of one can be taken away. */
        fun tag(account: String, name: String) = "$account $name"

        fun unsent(id: String) = "unsent-$id"
    }
}
