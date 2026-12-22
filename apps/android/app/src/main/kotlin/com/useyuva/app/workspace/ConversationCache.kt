package com.useyuva.app.workspace

import android.util.Log
import com.useyuva.app.api.AppJson
import com.useyuva.app.api.Attachment
import com.useyuva.app.api.Conversation
import com.useyuva.app.api.Directory
import com.useyuva.app.api.Message
import com.useyuva.app.api.ServerTime
import com.useyuva.app.api.decodeOrNull
import com.useyuva.app.sha256
import com.useyuva.app.size
import com.useyuva.app.writeAtomically
import java.io.File
import java.io.IOException
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.serializer

/**
 * What was opened on this device lately, to read it without a connection. Every account has its own. All work happens
 * in order on one queue, so that nothing removed is written back by an earlier save.
 */
class ConversationCache(
    private val folder: File,
    private val attachments: AttachmentFiles,
    private val scope: CoroutineScope,
    private val now: Instant,
) {
    @Serializable
    data class KeptList(val filter: ConversationList.Filter, val items: List<Conversation>, val updatedAt: ServerTime)

    @Serializable
    data class KeptThread(
        val conversation: Conversation,
        val contact: Conversation.Person? = null,
        val messages: List<Message>,
        val earlier: String? = null,
        val updatedAt: ServerTime,
    )

    /** A file on its way to this device. */
    private class Download(val conversation: Conversation, val message: String) {
        /** What it belongs to was removed since it was asked for. */
        @Volatile var isOutdated = false
    }

    private val downloads = mutableListOf<Download>()
    private val queue = Dispatchers.IO.limitedParallelism(1)
    private val lists = File(folder, "lists")
    private val threads = File(folder, "threads")

    // Guarded by this, as everything on the disk: closing does not wait in the queue.
    private var isClosed = false

    init {
        enqueue {
            fun old(folder: File) = files(folder).filter { Duration.between(Instant.ofEpochMilli(it.lastModified()), now) > LONGEST_STAY }
            old(lists).forEach { it.delete() }
            old(threads).forEach {
                attachments.delete(conversation = it.name)
                it.delete()
            }
        }
    }

    suspend fun list(filter: ConversationList.Filter): KeptList? = read(KeptList.serializer(), place(filter))
    suspend fun thread(conversation: String): KeptThread? = read(KeptThread.serializer(), place(conversation))
    suspend fun directory(): Directory? = read(Directory.serializer(), File(folder, "directory.json"))

    /** The last event that was applied to what is kept here. */
    suspend fun position(): Long? = read(Long.serializer(), File(folder, "position.json"))

    fun save(list: KeptList) = enqueue { store(KeptList.serializer(), list, place(list.filter)) }
    fun save(thread: KeptThread) = enqueue { store(KeptThread.serializer(), thread, place(thread.conversation.id)) }
    fun save(directory: Directory) = enqueue { store(Directory.serializer(), directory, File(folder, "directory.json")) }
    fun save(position: Long) = enqueue { store(Long.serializer(), position, File(folder, "position.json")) }

    private fun place(filter: ConversationList.Filter) = File(lists, "${filter.view.name}-${filter.inboxId.orEmpty()}".sha256())
    private fun place(conversation: String) = File(threads, AttachmentFiles.name(conversation))
    private fun files(folder: File) = folder.listFiles().orEmpty().toList()

    private fun enqueue(work: () -> Unit) {
        scope.launch(queue) { synchronized(this@ConversationCache) { if (!isClosed) work() } }
    }

    private suspend fun <T> read(type: KSerializer<T>, file: File): T? = withContext(queue) {
        synchronized(this@ConversationCache) { if (isClosed) null else decode(type, file) }
    }

    private fun <T> decode(type: KSerializer<T>, file: File): T? = try {
        if (file.exists()) AppJson.decodeOrNull(type, file.readText()) else null
    } catch (_: IOException) {
        null
    }

    private fun <T> store(type: KSerializer<T>, value: T, file: File) = try {
        file.writeAtomically(AppJson.encodeToString(type, value).toByteArray())
    } catch (error: IOException) {
        Log.e("Yuva", "The cache was not saved: ${error.message}")
        // What could not be brought up to date may hold something that was removed.
        file.delete()
        Unit
    }

    /**
     * Keeps what [load] downloads. When its message or conversation was removed meanwhile, the server is asked again
     * whether the member may still have it.
     */
    suspend fun file(attachment: Attachment, message: Message, conversation: Conversation, load: suspend () -> ByteArray): File {
        while (true) {
            val download = Download(conversation, message.id)
            downloads += download
            try {
                val data = load()
                // In the queue, so that what is removed from now on takes the file with it.
                withContext(queue) { if (download.isOutdated) null else attachments.keep(attachment, message, data) }?.let { return it }
            } finally {
                downloads -= download
            }
        }
    }

    /** Removes what an event says must no longer be here. */
    fun apply(event: RealtimeEvent) {
        when (event) {
            is RealtimeEvent.Written -> if (event.message.redactedAt != null) {
                outdate { it.message == event.message.id }
                enqueue { redact(event.message) }
            }
            is RealtimeEvent.Gone -> remove { it.id == event.conversation }
            is RealtimeEvent.Moved -> remove { it.id == event.conversation }
            is RealtimeEvent.ContactGone -> remove { it.contactId == event.contact }
            is RealtimeEvent.InboxAccess -> if (!event.granted) remove { it.inboxId == event.inbox }
            // The events that were missed may have named anything.
            RealtimeEvent.Reload -> clear()
            else -> Unit
        }
    }

    fun clear() {
        outdate { true }
        enqueue {
            attachments.deleteAll()
            folder.deleteRecursively()
        }
    }

    /** The bytes of everything that is kept. */
    suspend fun size(): Long = withContext(queue) { synchronized(this@ConversationCache) { folder.size() + attachments.size() } }

    /** Removes everything and keeps nothing more. */
    @Synchronized
    fun close() {
        isClosed = true
        attachments.close()
        folder.deleteRecursively()
    }

    fun forget(conversation: String) = remove { it.id == conversation }

    private fun outdate(matches: (Download) -> Boolean) = downloads.filter(matches).forEach { it.isOutdated = true }

    private fun remove(matches: (Conversation) -> Boolean) {
        outdate { matches(it.conversation) }
        enqueue {
            files(threads).forEach { file ->
                val thread = decode(KeptThread.serializer(), file)
                if (thread != null && !matches(thread.conversation)) return@forEach
                attachments.delete(conversation = file.name)
                file.delete()
            }
            changeLists { items -> items.filterNot(matches) }
        }
    }

    private fun redact(message: Message) {
        attachments.delete(message)
        val file = place(message.conversationId)
        val thread = decode(KeptThread.serializer(), file)
        if (thread != null && thread.messages.any { it.id == message.id }) {
            store(KeptThread.serializer(), thread.copy(messages = thread.messages.map { if (it.id == message.id) message else it }), file)
        }
        changeLists { items -> items.map { if (it.lastMessage?.id == message.id) it.copy(lastMessage = null) else it } }
    }

    private fun changeLists(change: (List<Conversation>) -> List<Conversation>) = files(lists).forEach { file ->
        val list = decode(KeptList.serializer(), file) ?: return@forEach
        val items = change(list.items)
        if (items != list.items) store(KeptList.serializer(), list.copy(items = items), file)
    }

    private companion object {
        val LONGEST_STAY: Duration = Duration.ofDays(30)
    }
}
