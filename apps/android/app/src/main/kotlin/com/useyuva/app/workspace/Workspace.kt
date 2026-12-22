package com.useyuva.app.workspace

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.accounts.Account
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.api.ApiException
import com.useyuva.app.api.ApiRequest
import com.useyuva.app.api.Author
import com.useyuva.app.api.Conversation
import com.useyuva.app.api.ConversationCounts
import com.useyuva.app.api.Directory
import com.useyuva.app.api.Inbox
import com.useyuva.app.api.Me
import com.useyuva.app.api.Member
import com.useyuva.app.api.Requests
import com.useyuva.app.api.Socket
import com.useyuva.app.session.Clock
import com.useyuva.app.session.Session
import com.useyuva.app.writing.Outbox
import java.io.IOException
import kotlin.math.min
import kotlin.math.pow
import kotlin.random.Random
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject

/**
 * One workspace in use: its requests, its live connection and what its screens share. Used on one thread, the main
 * thread in the app.
 */
class Workspace(
    val account: Account,
    private val session: Session,
    private val accounts: Accounts,
    val outbox: Outbox,
    val cache: ConversationCache,
    /** Outlives every screen, so that a change the member asked for is not stopped by leaving one. */
    val scope: CoroutineScope,
    private val clock: Clock,
) {
    enum class Connection { Connecting, Live, Interrupted }

    var directory by mutableStateOf(Directory())
        private set
    var counts by mutableStateOf<ConversationCounts?>(null)
        private set
    var unreadActivity by mutableStateOf(0)
        private set
    var connection by mutableStateOf(Connection.Connecting)
        private set
    private var viewers by mutableStateOf(emptyMap<String, Set<String>>())
    private var typists by mutableStateOf(emptyMap<String, Map<Typist, Any>>())

    /** False while the app is in the background: what arrives then was not read. */
    var isOnScreen = true

    val conversations = ConversationList(this)
    val activity = Activity(this)
    val settings = MemberSettings(this)
    private var open: Timeline? = null

    private val told = MutableSharedFlow<RealtimeEvent>(extraBufferCapacity = Int.MAX_VALUE)

    /** Every event from the moment on it is collected, whether the server sent it or this device did it. */
    val events: SharedFlow<RealtimeEvent> = told

    private var socket: Socket? = null
    private var position: Long? = null
    private var viewing: String? = null

    init {
        outbox.onSent = { tell(RealtimeEvent.Written(it)) }
    }

    /** The open conversation. It stays the same one when its screen is made again. */
    fun timeline(id: String): Timeline = open?.takeIf { it.id == id }
        ?: Timeline(id, conversations.items.firstOrNull { it.id == id }, this).also { open = it }

    suspend fun <T> send(request: ApiRequest<T>): T = try {
        session.send(request)
    } catch (error: Exception) {
        if (Accounts.concernsTheSignIn(error)) accounts.handle(error, account.id)
        throw error
    }

    /** The list of workspaces shows the member's new name too. */
    fun show(me: Me) {
        accounts.show(me, account.id)
    }

    // Shared between the screens

    suspend fun loadDirectory() {
        if (directory.inboxes.isEmpty()) cache.directory()?.let { if (directory.inboxes.isEmpty()) directory = it }
        quietly {
            coroutineScope {
                val inboxes = async { send(Requests.inboxes).items }
                val members = async { send(Requests.members).items }
                val teams = async { send(Requests.teams).items }
                val labels = async { send(Requests.labels).items }
                Directory(inboxes.await(), members.await(), teams.await(), labels.await())
            }
        }?.let {
            directory = it
            cache.save(it)
        }
    }

    suspend fun loadCounts() {
        quietly { send(Requests.conversationCounts) }?.let { counts = it }
    }

    suspend fun loadUnreadActivity() {
        quietly { send(Requests.feedCounts) }?.let { unreadActivity = it.unread }
    }

    /** The names of the other members who have the conversation open. */
    fun viewers(conversation: String): List<String> =
        viewers[conversation].orEmpty().mapNotNull { directory.member(it)?.displayName }.sorted()

    fun typists(conversation: String): List<Typist> = typists[conversation].orEmpty().keys.sortedBy { it.name.orEmpty() }

    // Live

    /** Tells the screens about something, whether the server sent it or this device did it. */
    fun tell(event: RealtimeEvent) {
        cache.apply(event)
        if (event is RealtimeEvent.Written) outbox.confirm(event.message)
        told.tryEmit(event)
    }

    /** Tells the others that the member has a conversation open, or none. */
    fun view(conversation: String?) {
        if (viewing == conversation) return
        viewing = conversation
        socket?.send(viewingFrame(conversation))
    }

    fun leave(conversation: String) {
        if (viewing == conversation) view(null)
    }

    /** Stays connected until it is cancelled or the sign-in is over. */
    suspend fun stayLive() {
        var failures = 0
        if (position == null) position = cache.position()
        while (true) {
            try {
                val open = session.connect(Requests.realtime(position))
                socket = open
                try {
                    while (true) {
                        val text = open.receive()
                        val frame = withContext(Dispatchers.Default) { RealtimeEvent.read(text) }
                        if (frame.event is RealtimeEvent.Ready) failures = 0
                        apply(frame)
                    }
                } finally {
                    socket = null
                    open.close(viewingFrame(null))
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                connection = Connection.Interrupted
                if (Accounts.concernsTheSignIn(error)) return accounts.handle(error, account.id)
                // A handshake has no problem document to read: /v1/me tells what is wrong.
                if (error is ApiException && error.status == 403) accounts.refresh(account.id)
                if (error !is IOException && error !is ApiException) throw error
            } finally {
                position?.let(cache::save)
                viewers = emptyMap()
                typists = emptyMap()
            }
            clock.pause((min(2.0.pow(failures), 20.0) * Random.nextDouble(0.8, 1.2)).seconds)
            failures++
        }
    }

    private fun apply(frame: RealtimeEvent.Frame) {
        frame.position?.let { position = maxOf(position ?: 0, it) }
        when (val event = frame.event) {
            is RealtimeEvent.Ready -> {
                val isFirst = position == null
                position = maxOf(position ?: 0, event.position)
                connection = Connection.Live
                viewing?.let { socket?.send(viewingFrame(it)) }
                outbox.start()
                // What happened between loading a screen and this moment was sent to nobody.
                if (isFirst) {
                    tell(RealtimeEvent.Reload)
                } else {
                    scope.launch { loadDirectory() }
                    scope.launch { loadUnreadActivity() }
                }
            }
            is RealtimeEvent.Viewing -> {
                val now = viewers[event.conversation].orEmpty()
                viewers += event.conversation to if (event.isViewing) now + event.member else now - event.member
            }
            is RealtimeEvent.Typing -> show(event)
            is RealtimeEvent.Written -> if (!event.message.draft) stopTyping(event.message.conversationId, event.message.author)
            is RealtimeEvent.DirectoryChanged, is RealtimeEvent.InboxAccess -> scope.launch { loadDirectory() }
            is RealtimeEvent.FeedChanged -> scope.launch { loadUnreadActivity() }
            is RealtimeEvent.Reload -> {
                scope.launch { loadDirectory() }
                scope.launch { loadUnreadActivity() }
            }
            else -> Unit
        }
        tell(frame.event)
        if (frame.event is RealtimeEvent.Ready) position?.let(cache::save)
    }

    private fun show(event: RealtimeEvent.Typing) {
        val now = Any()
        val others = typists[event.conversation].orEmpty() - event.typist
        typists += event.conversation to if (event.isTyping) others + (event.typist to now) else others
        if (!event.isTyping) return
        scope.launch {
            delay(TYPING)
            val shown = typists[event.conversation].orEmpty()
            if (shown[event.typist] === now) typists += event.conversation to shown - event.typist
        }
    }

    private fun stopTyping(conversation: String, author: Author) {
        val shown = typists[conversation] ?: return
        typists += conversation to shown.filterKeys {
            if (author.type == Author.Type.MEMBER) it.memberId != author.memberId else it.type != author.type
        }
    }

    // Changes

    suspend fun change(conversation: String, fields: JsonObject) = tell(RealtimeEvent.Changed(send(Requests.update(conversation, fields))))

    suspend fun setStarred(starred: Boolean, conversation: Conversation) {
        send(Requests.star(conversation.id, starred))
        tell(RealtimeEvent.Changed(conversation.copy(starred = starred)))
    }

    suspend fun setUnread(unread: Boolean, conversation: String) =
        tell(RealtimeEvent.Read(send(if (unread) Requests.markUnread(conversation) else Requests.markRead(conversation, null))))

    /** Those who can see an inbox. Nobody but its owner learns who else sees a personal mailbox. */
    suspend fun members(inbox: Inbox): List<Member> {
        val listed = send(Requests.inboxMembers(inbox.id)).items
        if (inbox.mailbox != null) return listed
        val ids = listed.map { it.id }.toSet()
        return directory.members.filter { it.seesEveryInbox || it.id in ids }
    }

    companion object {
        private val TYPING = 6.seconds

        private fun viewingFrame(conversation: String?) =
            """{"type":"viewing","conversation_id":${conversation?.let { "\"$it\"" } ?: "null"}}"""
    }
}
