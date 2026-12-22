package dev.yuva

import android.app.Activity
import android.app.Application
import android.os.Bundle
import java.lang.ref.WeakReference
import java.io.File
import java.io.FileNotFoundException
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.time.Duration
import java.time.Instant
import java.util.Collections
import java.util.UUID
import java.util.WeakHashMap
import kotlin.math.min
import kotlin.math.pow
import kotlin.random.Random
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

enum class YuvaOutboxState { SENDING, QUEUED, FAILED }

data class YuvaOutboxMessage(
    val clientId: String,
    val conversationId: String?,
    val body: String,
    val attachments: List<YuvaUpload>,
    val state: YuvaOutboxState,
    val error: YuvaException?,
    val createdAt: Instant,
    val askPerson: Boolean = false,
)

class YuvaOutbox internal constructor(private val queue: OutboxQueue) {
    suspend fun send(
        conversationId: String? = null,
        body: String,
        attachments: List<YuvaUpload> = emptyList(),
        helpArticleId: String? = null,
        askPerson: Boolean = false,
        aiConsent: Boolean = false,
    ): YuvaOutboxMessage = withContext(queue.serial) {
        queue.enqueue(conversationId, body, attachments, helpArticleId, askPerson = askPerson, aiConsent = aiConsent)
    }

    suspend fun pending(conversationId: String? = null): List<YuvaOutboxMessage> =
        withContext(Dispatchers.IO) { queue.waiting(conversationId) }

    suspend fun retry(clientId: String) = withContext(queue.serial) { queue.retry(clientId) }

    suspend fun discard(clientId: String) = withContext(queue.serial) { queue.discard(clientId) }

    suspend fun draft(conversationId: String? = null): String? = withContext(queue.serial) { queue.draft(conversationId) }

    suspend fun setDraft(conversationId: String? = null, text: String) =
        withContext(queue.serial) { queue.setDraft(conversationId, text) }
}

@Serializable
internal data class OutboxEntry(
    val clientId: String,
    val conversationId: String? = null,
    val body: String,
    val helpArticleId: String? = null,
    val files: List<StoredFile> = emptyList(),
    @Serializable(InstantSerializer::class) val createdAt: Instant,
    val failure: Failure? = null,
    val askPerson: Boolean = false,
    val aiConsent: Boolean = false,
) {
    @Serializable
    data class StoredFile(val filename: String, val contentType: String, val size: Long)

    @Serializable
    data class Failure(val status: Int, val code: String, val detail: String? = null)

    val bytes: Long get() = body.toByteArray().size + files.sumOf { it.size }
}

@Serializable
internal data class OutboxDraft(val text: String, @Serializable(InstantSerializer::class) val updatedAt: Instant)

@Serializable
internal data class OutboxIndex(
    val owner: String? = null,
    val messages: List<OutboxEntry> = emptyList(),
    val drafts: Map<String, OutboxDraft> = emptyMap(),
) {
    val isEmpty: Boolean get() = messages.isEmpty() && drafts.isEmpty()

    fun move(from: String?, target: String): OutboxIndex {
        val lane = from.orEmpty()
        val draft = drafts[lane]
        val others = drafts - lane
        return copy(
            messages = messages.map {
                if (it.conversationId != from) it else it.copy(conversationId = target, aiConsent = from == null && it.aiConsent)
            },
            drafts = if (draft == null || target in others) others else others + (target to draft),
        )
    }
}

internal class StoredUpload(val filename: String, val contentType: String, val file: File)

internal class OutboxStore(val directory: File?) {
    fun read(): OutboxIndex = synchronized(lock) { runCatching { load() }.getOrDefault(OutboxIndex()) }

    fun update(owner: String?, change: (OutboxIndex) -> OutboxIndex) = synchronized(lock) {
        val index = load()
        save(change(if (index.isEmpty) index.copy(owner = owner) else index))
    }

    fun add(entry: OutboxEntry, uploads: List<YuvaUpload>, owner: String?) = update(owner) { index ->
        if (index.messages.size >= MAX_MESSAGES || index.messages.sumOf { it.bytes } + entry.bytes > MAX_BYTES) {
            throw YuvaException(0, "outbox_full", "too many messages are waiting to be sent")
        }
        if (uploads.isNotEmpty()) {
            val folder = folder(entry.clientId)
            try {
                Files.createDirectories(folder.toPath())
                uploads.forEachIndexed { number, upload -> write(folder.resolve(number.toString()), upload.data) }
            } catch (error: IOException) {
                folder.deleteRecursively()
                throw error
            }
        }
        index.copy(messages = index.messages + entry)
    }

    fun stored(entry: OutboxEntry): List<StoredUpload> = entry.files.mapIndexed { number, file ->
        StoredUpload(file.filename, file.contentType, folder(entry.clientId).resolve(number.toString()))
    }

    fun uploads(entry: OutboxEntry): List<YuvaUpload> =
        stored(entry).map { YuvaUpload(it.filename, it.contentType, it.file.readBytes()) }

    fun clear() {
        synchronized(lock) { directory?.deleteRecursively() }
    }

    private fun root(): File = directory ?: throw FileNotFoundException("the outbox has no directory")

    private fun folder(clientId: String): File = root().resolve(clientId)

    private fun load(): OutboxIndex {
        val file = directory?.resolve(INDEX)?.takeIf { it.exists() } ?: return OutboxIndex()
        val text = file.readText()
        val index = runCatching { YuvaClient.json.decodeFromString<OutboxIndex>(text) }.getOrNull() ?: return OutboxIndex()
        val oldest = Instant.now().minus(DRAFT_LIFETIME)
        return index.copy(drafts = index.drafts.filterValues { it.updatedAt.isAfter(oldest) })
    }

    private fun save(index: OutboxIndex) {
        if (index.isEmpty) {
            directory?.deleteRecursively()
            return
        }
        val root = root()
        Files.createDirectories(root.toPath())
        val part = root.resolve("$INDEX.part")
        write(part, YuvaClient.json.encodeToString(index).toByteArray())
        Files.move(part.toPath(), root.resolve(INDEX).toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        val kept = index.messages.mapTo(mutableSetOf(INDEX)) { it.clientId }
        root.listFiles { file -> file.name !in kept }?.forEach { it.deleteRecursively() }
    }

    private fun write(file: File, bytes: ByteArray) = FileOutputStream(file).use {
        it.write(bytes)
        it.fd.sync()
    }

    companion object {
        const val MAX_MESSAGES = 50
        const val MAX_BYTES = 100L * 1024 * 1024
        val DRAFT_LIFETIME: Duration = Duration.ofDays(30)
        private const val INDEX = "outbox.json"
        private val lock = Any()
    }
}

internal class OutboxDelivery(val message: YuvaMessage, val conversation: YuvaConversation?)

internal data class OutboxPreview(val conversationId: String?, val text: String, val failed: Boolean, val createdAt: Instant)

internal class OutboxAttachmentMissing : Exception()

internal enum class AiChoice { AGENT, PERSON }

internal class OutboxQueue(
    private val store: OutboxStore,
    private val scope: CoroutineScope,
    private val storedSubject: () -> String?,
    private val limits: () -> YuvaAttachmentLimits,
    private val changed: (conversationId: String?) -> Unit,
    private val deliver: suspend (OutboxEntry) -> OutboxDelivery,
) {
    private class User(val subject: String?)

    private class Worker {
        lateinit var job: Job
        var pause: Pause? = null
    }

    private class Pause(val millis: Long, val ordered: Boolean) {
        val ended = CompletableDeferred<Unit>()
    }

    val serial: CoroutineDispatcher = Dispatchers.IO.limitedParallelism(1)

    private var user: User? = null
    private val workers = mutableMapOf<String, Worker>()
    internal val attempts = mutableMapOf<String, Int>()
    private val sending = mutableSetOf<String>()
    private val delivered = mutableMapOf<String, OutboxDelivery>()

    @Volatile var generation = 0
        private set

    @Volatile var userKey: String = UUID.randomUUID().toString()
        private set

    private val subject: String? get() = user.let { if (it == null) storedSubject() else it.subject }

    private fun lane(conversationId: String?): String = conversationId.orEmpty()

    @Synchronized
    fun enqueue(
        conversationId: String?,
        body: String,
        attachments: List<YuvaUpload>,
        helpArticleId: String? = null,
        follows: String? = null,
        askPerson: Boolean = false,
        aiConsent: Boolean = false,
    ): YuvaOutboxMessage {
        val allowed = limits()
        attachments.firstNotNullOfOrNull(allowed::refusal)?.let { throw it.error }
        val target = conversationId ?: follows?.let { delivered[it] }?.message?.conversationId
        val first = if (target == null && !askPerson && !aiConsent) {
            store.read().messages.firstOrNull { it.conversationId == null }
        } else {
            null
        }
        val entry = OutboxEntry(
            clientId = UUID.randomUUID().toString(),
            conversationId = target,
            body = body,
            helpArticleId = helpArticleId,
            files = attachments.map { OutboxEntry.StoredFile(it.filename, it.contentType, it.data.size.toLong()) },
            createdAt = Instant.now(),
            askPerson = askPerson || first?.askPerson == true,
            aiConsent = aiConsent || first?.aiConsent == true,
        )
        store.add(entry, attachments, subject)
        changed(entry.conversationId)
        wake(entry.conversationId)
        return message(entry, attachments, entry.clientId in sending)
    }

    fun waiting(conversationId: String?, loaded: Map<String, List<YuvaUpload>> = emptyMap()): List<YuvaOutboxMessage> {
        val (entries, active) = synchronized(this) {
            store.read().messages.filter { it.conversationId == conversationId } to sending.toSet()
        }
        return entries.map { entry ->
            val uploads = loaded[entry.clientId] ?: runCatching { store.uploads(entry) }.getOrDefault(emptyList())
            message(entry, uploads, entry.clientId in active)
        }
    }

    fun previews(): List<OutboxPreview> = store.read().messages.groupBy { it.conversationId }.values.map { entries ->
        val entry = entries.lastOrNull { it.failure != null } ?: entries.last()
        val text = entry.body.ifEmpty { entry.files.firstOrNull()?.filename.orEmpty() }
        OutboxPreview(entry.conversationId, text, entry.failure != null, entry.createdAt)
    }

    @Synchronized
    fun delivery(clientId: String): OutboxDelivery? = delivered[clientId]

    private fun message(entry: OutboxEntry, attachments: List<YuvaUpload>, active: Boolean) = YuvaOutboxMessage(
        clientId = entry.clientId,
        conversationId = entry.conversationId,
        body = entry.body,
        attachments = attachments,
        state = when {
            entry.failure != null -> YuvaOutboxState.FAILED
            active -> YuvaOutboxState.SENDING
            else -> YuvaOutboxState.QUEUED
        },
        error = entry.failure?.let { YuvaException(it.status, it.code, it.detail) },
        createdAt = entry.createdAt,
        askPerson = entry.askPerson,
    )

    private fun entry(clientId: String): OutboxEntry? = store.read().messages.firstOrNull { it.clientId == clientId }

    @Synchronized
    fun retry(clientId: String) {
        val entry = entry(clientId) ?: return
        if (entry.failure != null) {
            runCatching { setFailure(clientId, null) }
            changed(entry.conversationId)
        }
        wake(entry.conversationId, always = true)
    }

    @Synchronized
    fun discard(clientId: String) {
        val entry = entry(clientId) ?: return
        runCatching {
            store.update(subject) { index -> index.copy(messages = index.messages.filter { it.clientId != clientId }) }
        }
        changed(entry.conversationId)
    }

    fun draft(conversationId: String?): String? = store.read().drafts[lane(conversationId)]?.text

    @Synchronized
    fun setDraft(conversationId: String?, text: String, generation: Int = this.generation) {
        if (generation != this.generation) return
        val lane = lane(conversationId)
        val kept = text.takeUnless { it.isBlank() }
        if (store.read().drafts[lane]?.text == kept) return
        runCatching {
            store.update(subject) { index ->
                index.copy(drafts = if (kept == null) index.drafts - lane else index.drafts + (lane to OutboxDraft(kept, Instant.now())))
            }
        }
    }

    @Synchronized
    fun signedOut() {
        clear()
        user = User(null)
    }

    @Synchronized
    fun adopt(subject: String?) {
        user = User(subject)
        val index = store.read()
        if (index.owner == subject) return
        if (index.owner != null) {
            clear()
        } else if (!index.isEmpty) {
            runCatching { store.update(subject) { it.copy(owner = subject) } }
        }
    }

    private fun clear() {
        val index = store.read()
        val conversations = index.messages.map { it.conversationId }.toSet() + index.drafts.keys.map { it.ifEmpty { null } }
        workers.keys.toList().forEach(::stop)
        generation++
        sending.clear()
        delivered.clear()
        store.clear()
        (conversations - null).forEach(changed)
        changeUser()
    }

    @Synchronized
    fun changeUser() {
        userKey = UUID.randomUUID().toString()
        changed(null)
    }

    private fun stop(lane: String) {
        workers.remove(lane)?.job?.cancel()
        attempts.remove(lane)
    }

    @Synchronized
    fun removeConversation(conversationId: String, mergedInto: String? = null) {
        stop(conversationId)
        val stored = store.read()
        val removed = stored.messages.filter { it.conversationId == conversationId }.map { it.clientId }.toSet()
        if (removed.isEmpty() && conversationId !in stored.drafts) return
        sending -= removed
        runCatching {
            store.update(subject) { index ->
                if (mergedInto != null) return@update index.move(conversationId, mergedInto)
                index.copy(
                    messages = index.messages.filter { it.conversationId != conversationId },
                    drafts = index.drafts - conversationId,
                )
            }
        }
        changed(conversationId)
        if (mergedInto != null) {
            changed(mergedInto)
            wake(mergedInto)
        }
    }

    @Synchronized
    fun flush() {
        store.read().messages.filter { it.failure == null }.map { it.conversationId }.toSet().forEach { wake(it) }
    }

    fun owner(): String? = store.read().owner

    fun holds(entry: OutboxEntry, owner: String?): Boolean {
        val index = store.read()
        return index.owner == owner && index.messages.any { it.clientId == entry.clientId }
    }

    private fun wake(conversationId: String?, always: Boolean = false) {
        val lane = lane(conversationId)
        val running = workers[lane]
        if (running != null) {
            running.pause?.takeIf { always || !it.ordered }?.ended?.complete(Unit)
            return
        }
        val worker = Worker()
        workers[lane] = worker
        worker.job = scope.launch { work(conversationId, worker) }
    }

    private suspend fun work(conversationId: String?, worker: Worker) {
        while (true) {
            val entry = next(conversationId, worker) ?: return
            val result = try {
                Result.success(deliver(entry))
            } catch (error: Exception) {
                if (error is CancellationException) currentCoroutineContext().ensureActive()
                Result.failure(error)
            }
            val pause = settle(entry, result, worker) ?: continue
            withTimeoutOrNull(pause.millis) { pause.ended.await() }
        }
    }

    // A client the host stopped using can still wake up: it must not touch the messages of the user who came after.
    private fun mine(index: OutboxIndex): Boolean = user.let { it == null || it.subject == index.owner }

    @Synchronized
    private fun next(conversationId: String?, worker: Worker): OutboxEntry? {
        val lane = lane(conversationId)
        if (workers[lane] !== worker) return null
        worker.pause = null
        val index = store.read()
        val entry = index.messages.firstOrNull { it.conversationId == conversationId && it.failure == null }
        if (entry == null || !mine(index)) {
            workers.remove(lane)
            attempts.remove(lane)
            return null
        }
        sending += entry.clientId
        changed(conversationId)
        return entry
    }

    @Synchronized
    private fun settle(entry: OutboxEntry, result: Result<OutboxDelivery>, worker: Worker): Pause? {
        val lane = lane(entry.conversationId)
        if (workers[lane] !== worker) return null
        sending -= entry.clientId
        val error = result.mapCatching { finish(entry, it) }.exceptionOrNull()
        if (error == null) {
            attempts.remove(lane)
            return null
        }
        if (entry(entry.clientId) == null) return null
        val failure = failure(error)
        if (failure != null && runCatching { setFailure(entry.clientId, failure) }.isSuccess) {
            changed(entry.conversationId)
            return null
        }
        return pause(lane, (error as? YuvaException)?.retryAfter).also {
            worker.pause = it
            changed(entry.conversationId)
        }
    }

    private fun finish(entry: OutboxEntry, delivery: OutboxDelivery) {
        val from = entry.conversationId
        val target = delivery.message.conversationId
        delivered[entry.clientId] = delivery
        store.update(subject) { index ->
            val left = index.copy(messages = index.messages.filter { it.clientId != entry.clientId })
            if (target == from) left else left.move(from, target)
        }
        changed(from)
        if (target != from) {
            changed(target)
            wake(target)
        }
    }

    private fun setFailure(clientId: String, failure: OutboxEntry.Failure?) = store.update(subject) { index ->
        index.copy(messages = index.messages.map { if (it.clientId == clientId) it.copy(failure = failure) else it })
    }

    private fun pause(lane: String, ordered: Long?): Pause {
        val attempt = attempts[lane] ?: 0
        attempts[lane] = attempt + 1
        val seconds = ordered?.toDouble() ?: (min(60.0, 2.0.pow(attempt)) * Random.nextDouble(0.75, 1.25))
        return Pause((seconds * 1000).toLong(), ordered != null)
    }

    private fun failure(error: Throwable): OutboxEntry.Failure? = when {
        error is OutboxAttachmentMissing ->
            OutboxEntry.Failure(0, "attachment_unreadable", "an attached file could not be read")
        error is YuvaException && error.status in 400..499 && error.status !in TEMPORARY ->
            OutboxEntry.Failure(error.status, error.code, error.detail)
        else -> null
    }

    private companion object {
        val TEMPORARY = setOf(401, 408, 429)
    }
}

internal object Foreground : Application.ActivityLifecycleCallbacks {
    private val clients: MutableSet<YuvaClient> = Collections.newSetFromMap(WeakHashMap())
    private val current = mutableMapOf<String, WeakReference<YuvaClient>>()
    private var visible = false
    private var started = 0

    @Synchronized
    fun add(client: YuvaClient) {
        clients += client
        use(client)
    }

    // A client the host has replaced must not keep its connection open next to the new one.
    @Synchronized
    fun use(client: YuvaClient) {
        val former = current.put(client.configuration.channelKey, WeakReference(client))?.get()
        if (former !== client) former?.holdRealtime(false)
        client.holdRealtime(visible)
    }

    @Synchronized
    override fun onActivityStarted(activity: Activity) {
        if (started++ == 0) entered()
    }

    @Synchronized
    override fun onActivityStopped(activity: Activity) {
        started = maxOf(0, started - 1)
        if (started == 0) left()
    }

    @Synchronized
    fun entered() {
        visible = true
        clients.toList().forEach { it.flushOutbox() }
        current.values.mapNotNull { it.get() }.forEach { it.enteredForeground() }
    }

    @Synchronized
    fun left() {
        visible = false
        current.values.forEach { it.get()?.holdRealtime(false) }
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
    override fun onActivityResumed(activity: Activity) = Unit
    override fun onActivityPaused(activity: Activity) = Unit
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
    override fun onActivityDestroyed(activity: Activity) = Unit
}
