package com.useyuva.app.writing

import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.api.ApiException
import com.useyuva.app.api.ApiRequest
import com.useyuva.app.api.AppJson
import com.useyuva.app.api.Message
import com.useyuva.app.api.decodeOrNull
import com.useyuva.app.api.neverLeft
import com.useyuva.app.session.BackgroundTime
import com.useyuva.app.session.Clock
import com.useyuva.app.session.SecretStoreException
import com.useyuva.app.session.during
import com.useyuva.app.signin.OAuthFailure
import com.useyuva.app.workspace.AttachmentFiles
import com.useyuva.app.workspace.Failure
import com.useyuva.app.workspace.FailureException
import com.useyuva.app.writeAtomically
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.time.Duration
import java.time.Instant
import java.util.UUID
import kotlin.math.min
import kotlin.math.pow
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlin.time.toKotlinDuration
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable

/**
 * The replies and notes of one account that the server does not have yet, with those still being written. It lives as
 * long as the app and is kept on the device until everything is sent or the member signs out. Used on one thread, the
 * main thread in the app.
 */
class Outbox(
    private val folder: File,
    private val clock: Clock,
    private val scope: CoroutineScope,
    private val backgroundTime: BackgroundTime,
    private val send: suspend (ApiRequest<ByteArray>) -> ByteArray,
) {
    var items by mutableStateOf(emptyList<Outgoing>())
        private set

    /** The one the server is getting now. */
    var sending by mutableStateOf<String?>(null)
        private set

    /** The last attempt found no connection, or a server that could not answer. */
    var isInterrupted by mutableStateOf(false)
        private set
    private var drafts by mutableStateOf(emptyMap<String, Draft>())

    /** Called with what the server stored. */
    var onSent: (Message) -> Unit = {}

    /** Called with the id of what is no longer here. */
    var onGone: (String) -> Unit = {}

    private var work: Job? = null
    private var resting: Job? = null
    private var saving: Job? = null
    private var isWoken = false
    private var changes = 0

    // Guarded by this: files are written on other threads.
    private var written = 0
    private var isCleared = false

    private val list = File(folder, "outbox.json")
    private val files = File(folder, "files")

    @Serializable
    private class Saved(val items: List<Outgoing> = emptyList(), val drafts: Map<String, Draft> = emptyMap())

    init {
        if (list.exists()) load()
    }

    private fun load() {
        val saved = try {
            AppJson.decodeOrNull(Saved.serializer(), list.readText())
        } catch (_: IOException) {
            null
        }
        if (saved == null) {
            // Kept beside the new one: it may be the only copy of what the member wrote.
            Log.e(TAG, "The outbox was not loaded")
            list.renameTo(File(folder, "outbox-${UUID.randomUUID()}.json"))
            return
        }
        items = saved.items
        drafts = saved.drafts
        val used = (items.map { it.reply } + drafts.values.flatMap { it.replies }).flatMap { it.files }.map { it.id }.toSet()
        files.listFiles().orEmpty().filter { it.name !in used }.forEach { it.deleteRecursively() }
    }

    fun items(conversation: String): List<Outgoing> = items.filter { it.conversationId == conversation }

    /** Those that wait for the member and not for the server. */
    val stopped get() = items.count { it.state != Outgoing.State.Waiting }

    /** What would be lost with the account. */
    val unsent get() = items.size + drafts.values.count { !it.isEmpty }

    // Writing

    fun draft(conversation: String): Draft = drafts[conversation] ?: Draft()

    fun setDraft(conversation: String, draft: Draft) {
        keep(conversation, draft)
        if (saving != null) return
        saving = scope.launch {
            delay(500.milliseconds)
            saving = null
            val change = ++changes
            val text = encoded()
            withContext(Dispatchers.IO) { write(change, text) }
        }
    }

    private fun keep(conversation: String, draft: Draft) {
        drafts = if (draft == Draft()) drafts - conversation else drafts + (conversation to draft)
    }

    /** Copies a file, of at most [most] bytes, to be sent with what is being written. */
    suspend fun attach(name: String, contentType: String, most: Long, open: () -> InputStream): Reply.Attached {
        val file = Reply.Attached(UUID.randomUUID().toString(), AttachmentFiles.safe(name), contentType, 0)
        val place = place(file)
        try {
            val size = withContext(Dispatchers.IO) { open().use { fill(place, it, most) } }
            if (synchronized(this) { isCleared }) throw CancellationException("signed out")
            return file.copy(size = size)
        } catch (error: Exception) {
            place.parentFile?.deleteRecursively()
            throw error
        }
    }

    private fun fill(place: File, source: InputStream, most: Long): Long {
        val target = synchronized(this) {
            if (isCleared) throw CancellationException("signed out")
            place.parentFile?.mkdirs()
            place.outputStream()
        }
        return target.use {
            val buffer = ByteArray(64 shl 10)
            var size = 0L
            while (true) {
                val count = source.read(buffer)
                if (count < 0) break
                size += count
                if (size > most) throw FailureException(Failure.TooLarge(place.name))
                it.write(buffer, 0, count)
            }
            size
        }
    }

    fun place(file: Reply.Attached) = File(File(files, file.id), file.name)

    fun remove(attached: List<Reply.Attached>) = attached.forEach { place(it).parentFile?.deleteRecursively() }

    // Sending

    /** The server stores what has the same [id] once. */
    fun add(
        reply: Reply,
        conversation: String,
        recipient: String,
        closes: Boolean = false,
        at: Instant? = null,
        undo: Duration = UNDO_TIME,
        id: String = UUID.randomUUID().toString(),
    ) {
        if (items.any { it.id == id }) return
        val now = clock.now()
        items += Outgoing(
            id, conversation, recipient, reply, closes, at,
            key = UUID.randomUUID().toString(), queuedAt = now, notBefore = now + undo,
        )
        save()
        start()
    }

    /** Waits until one is sent, stopped or [limit] is over, and returns what is left of it. It stays here either way. */
    suspend fun outcome(id: String, limit: kotlin.time.Duration): Outgoing? {
        withTimeoutOrNull(limit) {
            while (work != null && items.firstOrNull { it.id == id }?.state == Outgoing.State.Waiting) delay(50.milliseconds)
        }
        return items.firstOrNull { it.id == id }
    }

    /**
     * Whether taking it back is sure to stop it. What the server may have can only be sent again as it is: written anew
     * it would be a second message.
     */
    fun canTakeBack(item: Outgoing) = item.id != sending && !item.mayHaveArrived

    /** Goes on writing something that was not sent. */
    fun edit(id: String) {
        val item = items.firstOrNull { it.id == id }?.takeIf(::canTakeBack) ?: return
        items -= item
        keep(item.conversationId, draft(item.conversationId).takingBack(item.reply))
        wake()
        // Both at once: the text is always in one of the two.
        save()
        onGone(id)
    }

    fun delete(id: String) {
        if (id != sending) discard(id)
    }

    /** Sends one again that was refused or got too old. The server still stores it only once. */
    fun sendAgain(id: String) {
        val now = clock.now()
        change(id) {
            if (it.state == Outgoing.State.Waiting) return@change it
            // The answer to a refused request is repeated for its key.
            it.copy(state = Outgoing.State.Waiting, key = UUID.randomUUID().toString(), queuedAt = now, notBefore = now)
        }
        start()
    }

    /** The server has it, as another answer or an event tells. */
    fun confirm(message: Message) {
        val id = message.clientId
        if (id != null && id != sending) discard(id)
    }

    private fun discard(id: String) {
        val item = items.firstOrNull { it.id == id } ?: return
        items -= item
        wake()
        save()
        remove(item.reply.files)
        onGone(id)
    }

    /** Goes on now: the connection may be back, or the member signed in again. */
    fun start() {
        wake()
        if (work != null) return
        if (items.size == stopped) {
            isInterrupted = false
            return
        }
        work = scope.launch {
            try {
                sendAll()
            } finally {
                work = null
            }
        }
    }

    private fun wake() {
        isWoken = true
        resting?.cancel()
    }

    /** Deletes everything and writes nothing more. */
    fun clear() {
        work?.cancel()
        saving?.cancel()
        items = emptyList()
        drafts = emptyMap()
        synchronized(this) {
            isCleared = true
            folder.deleteRecursively()
        }
    }

    private enum class Outcome { Done, TryLater, SignInNeeded }

    private suspend fun sendAll() {
        var failures = 0
        while (true) {
            val outcome = backgroundTime.during {
                sendReady {
                    failures = 0
                    isInterrupted = false
                }
            }
            when (outcome) {
                Outcome.Done -> {
                    if (items.isEmpty()) isInterrupted = false
                    return
                }
                Outcome.SignInNeeded -> return
                Outcome.TryLater -> {
                    isInterrupted = true
                    rest(min(2.0.pow(failures), 60.0).seconds)
                    failures++
                }
            }
        }
    }

    /** Goes on until nothing waits or something is in the way. */
    private suspend fun sendReady(onAnswer: () -> Unit): Outcome {
        while (true) {
            val item = items.firstOrNull { it.state == Outgoing.State.Waiting } ?: return Outcome.Done
            isWoken = false
            val now = clock.now()
            val wait = Duration.between(now, item.notBefore)
            if (Duration.between(item.queuedAt, now) > LONGEST_WAIT) {
                change(item.id) { it.copy(state = Outgoing.State.Expired) }
            } else if (wait.isPositive && wait <= UNDO_TIME) {
                // A longer wait means that the device's clock was set back.
                rest(wait.toKotlinDuration())
            } else {
                val outcome = attempt(item)
                if (outcome != Outcome.Done) return outcome
                onAnswer()
            }
        }
    }

    private suspend fun rest(time: kotlin.time.Duration) = coroutineScope {
        if (isWoken) return@coroutineScope
        val pause = launch { clock.pause(time) }
        resting = pause
        pause.join()
        resting = null
    }

    private suspend fun attempt(item: Outgoing): Outcome {
        sending = item.id
        try {
            val isWhole = withContext(Dispatchers.IO) { item.reply.files.all { file -> place(file).run { isFile && length() == file.size } } }
            if (!isWhole) return refused(item, null)
            // Written before it leaves: the app may be gone when the answer comes.
            change(item.id) { it.copy(mayHaveArrived = true) }
            val answer = send(item.request(::place))
            AppJson.decodeOrNull(Message.serializer(), answer.decodeToString())?.let(onSent)
            discard(item.id)
            return Outcome.Done
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: IOException) {
            if (error.neverLeft) restore(item)
            return Outcome.TryLater
        } catch (error: Exception) {
            return when {
                Accounts.concernsTheSignIn(error) -> {
                    restore(item)
                    Outcome.SignInNeeded
                }
                // The tokens could not be renewed or saved, so nothing was asked of the server yet.
                error is OAuthFailure || error is SecretStoreException -> {
                    restore(item)
                    Outcome.TryLater
                }
                error is ApiException && error.isPassing -> Outcome.TryLater
                else -> refused(item, (error as? ApiException.Refused)?.problem?.detail)
            }
        } finally {
            sending = null
        }
    }

    /** This request stored nothing, but one before it may have. */
    private fun restore(item: Outgoing) = change(item.id) { it.copy(mayHaveArrived = item.mayHaveArrived) }

    private fun refused(item: Outgoing, detail: String?): Outcome {
        change(item.id) { it.copy(state = Outgoing.State.Refused(detail), mayHaveArrived = item.mayHaveArrived) }
        return Outcome.Done
    }

    private val ApiException.isPassing
        get() = when (this) {
            is ApiException.Refused -> status >= 500 || status in PASSING || problem.code == "idempotency_key_in_use"
            // Something between the app and the server answered.
            is ApiException.Unreadable -> status != 413
        }

    private fun change(id: String, edit: (Outgoing) -> Outgoing) {
        items = items.map { if (it.id == id) edit(it) else it }
        save()
    }

    // On the device

    /** Returns when everything is on the disk. */
    fun save() {
        saving?.cancel()
        saving = null
        write(++changes, encoded())
    }

    private fun encoded() = AppJson.encodeToString(Saved.serializer(), Saved(items, drafts)).toByteArray()

    @Synchronized
    private fun write(change: Int, text: ByteArray) {
        if (isCleared || change < written) return
        written = change
        try {
            list.writeAtomically(text)
        } catch (error: IOException) {
            Log.e(TAG, "The outbox was not saved: ${error.message}")
        }
    }

    private companion object {
        const val TAG = "Yuva"

        // The server forgets an Idempotency-Key after 24 hours.
        val LONGEST_WAIT: Duration = Duration.ofHours(20)
        val UNDO_TIME: Duration = Duration.ofSeconds(6)
        val PASSING = setOf(401, 408, 425, 429)
    }
}
