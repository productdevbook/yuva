package com.useyuva.app.workspace

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.api.ApiException
import com.useyuva.app.api.ApiRequest
import com.useyuva.app.api.Attachment
import com.useyuva.app.api.Conversation
import com.useyuva.app.api.FullEmail
import com.useyuva.app.api.Inbox
import com.useyuva.app.api.Message
import com.useyuva.app.api.Page
import com.useyuva.app.api.Requests
import java.io.File
import java.time.Instant
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.onSubscription

/** One open conversation with its messages, notes and events, oldest first. */
class Timeline(val id: String, known: Conversation?, val workspace: Workspace) {
    sealed interface State {
        data object Loading : State
        data object Ready : State

        /** Deleted, in the trash or no longer the member's to see; or merged into another. */
        data class Gone(val mergedInto: String?) : State
        data class Failed(val failure: Failure) : State
    }

    var state by mutableStateOf<State>(State.Loading)
        private set
    var conversation by mutableStateOf(known)
        private set
    var contact by mutableStateOf(known?.contact)
        private set
    var messages by mutableStateOf(emptyList<Message>())
        private set
    var earlier by mutableStateOf<String?>(null)
        private set

    /** The last load failed while something is shown. */
    var failure by mutableStateOf<Failure?>(null)
        private set
    var updatedAt by mutableStateOf<Instant?>(null)
        private set

    /** Counts how often what was shown had to go: an answer from before that is not shown. */
    private var round = 0
    private var isLoadingEarlier = false
    private var isReading = false
    private var read: String? = null

    val inbox: Inbox? get() = workspace.directory.inbox(conversation?.inboxId)

    // Loading

    suspend fun load() {
        val asked = round
        try {
            val (latest, page) = coroutineScope {
                val latest = async { workspace.send(Requests.conversation(id)) }
                val page = async { workspace.send(Requests.messages(id, null, PAGE)) }
                latest.await() to page.await()
            }
            if (asked != round) return
            conversation = conversation?.updated(latest) ?: latest
            show(page)
            state = State.Ready
            failure = null
            updatedAt = Instant.now()
            messages.forEach(workspace.outbox::confirm)
            loadContact()
            keep()
        } catch (error: Exception) {
            if (asked == round) fail(error)
        }
    }

    /** Shows what was kept on this device until the server answers. */
    private suspend fun loadKept() {
        if (state != State.Loading) return
        val kept = workspace.cache.thread(id)
        if (kept == null || state != State.Loading) return
        conversation = conversation?.updated(kept.conversation) ?: kept.conversation
        contact = contact ?: kept.contact
        messages = kept.messages
        earlier = kept.earlier
        updatedAt = kept.updatedAt
        state = State.Ready
    }

    private fun keep() {
        val conversation = conversation
        if (state != State.Ready || conversation == null) return
        // Its last message is among the messages, and is removed there when it is redacted.
        val kept = conversation.copy(lastMessage = null)
        workspace.cache.save(ConversationCache.KeptThread(kept, contact, messages, earlier, updatedAt ?: Instant.now()))
    }

    private fun show(page: Page<Message>) {
        val newest = page.items.reversed()
        val index = messages.indexOfFirst { it.id == newest.firstOrNull()?.id }
        // What was loaded before stays above only when nothing is missing in between.
        if (page.nextCursor != null && index >= 0) {
            messages = messages.take(index) + newest
        } else {
            // Some may have come over the live connection while this page was on its way.
            val known = newest.map { it.id }.toSet()
            val last = newest.lastOrNull()?.createdAt ?: Instant.MIN
            messages = newest + messages.filter { !it.draft && it.id !in known && it.createdAt > last }
            earlier = page.nextCursor
        }
    }

    private suspend fun loadContact() {
        val conversation = conversation
        if (contact != null || conversation == null) return
        quietly { workspace.send(Requests.contact(conversation.contactId)) }?.let { if (this.conversation != null) contact = it.person }
    }

    private fun fail(error: Exception) {
        val why = Failure.of(error)
        when {
            why == Failure.NotFound -> {
                messages = emptyList()
                conversation = null
                state = State.Gone((error as? ApiException.Refused)?.problem?.mergedIntoId)
                workspace.tell(RealtimeEvent.Gone(id))
            }
            state != State.Ready -> state = State.Failed(why)
            else -> failure = why
        }
    }

    suspend fun loadEarlier() {
        val cursor = earlier
        if (cursor == null || isLoadingEarlier) return
        isLoadingEarlier = true
        try {
            val page = workspace.send(Requests.messages(id, cursor, PAGE))
            if (earlier != cursor) return
            val known = messages.map { it.id }.toSet()
            messages = page.items.reversed().filter { it.id !in known } + messages
            earlier = page.nextCursor
            failure = null
        } catch (error: Exception) {
            fail(error)
        } finally {
            isLoadingEarlier = false
        }
    }

    // Live

    /** Keeps the conversation up to date for as long as it is open. */
    suspend fun run() {
        workspace.view(id)
        try {
            workspace.events.onSubscription {
                loadKept()
                load()
                markRead()
            }.collect {
                apply(it)
                if (it.concerns(id)) keep()
                markRead()
            }
        } finally {
            workspace.leave(id)
        }
    }

    suspend fun apply(event: RealtimeEvent) {
        val contactId = conversation?.contactId
        when (event) {
            is RealtimeEvent.Changed -> if (event.conversation.id == id) {
                conversation = conversation?.updated(event.conversation) ?: event.conversation
            }
            is RealtimeEvent.Written -> if (event.message.conversationId == id) put(event.message)
            is RealtimeEvent.DraftGone -> messages = messages.filter { it.id != event.message.id }
            is RealtimeEvent.ContactRead -> if (event.conversation == id) {
                conversation = conversation?.copy(lastReadByContactAt = event.at)
            }
            is RealtimeEvent.Moved -> if (event.conversation == id) loadAnew()
            is RealtimeEvent.Gone -> if (event.conversation == id && state !is State.Gone) loadAnew()
            is RealtimeEvent.ContactChanged -> if (event.contact.id == contactId) contact = event.contact.person
            is RealtimeEvent.ContactGone -> if (event.contact == contactId) loadAnew()
            is RealtimeEvent.InboxAccess -> if (event.inbox == conversation?.inboxId) {
                if (event.granted) load() else loadAnew()
            }
            is RealtimeEvent.Ready -> if (failure != null || state != State.Ready) load()
            RealtimeEvent.Reload -> load()
            else -> Unit
        }
    }

    /** Shows nothing until the server says that the member may still see it, also when it cannot be asked now. */
    private suspend fun loadAnew() {
        round++
        // An answer that was on its way when the event came may have been kept after it.
        workspace.cache.forget(id)
        messages = emptyList()
        conversation = null
        contact = null
        earlier = null
        failure = null
        updatedAt = null
        state = State.Loading
        load()
    }

    private fun put(message: Message) {
        val others = messages.filter { it.id != message.id }
        val index = others.indexOfLast { it.createdAt <= message.createdAt } + 1
        messages = others.take(index) + message + others.drop(index)
    }

    // Reading

    suspend fun markRead() {
        val newest = messages.lastOrNull { !it.draft }?.id
        if (!workspace.isOnScreen || state != State.Ready || newest == null || newest == read || isReading) return
        isReading = true
        try {
            val result = quietly { workspace.send(Requests.markRead(id, newest)) } ?: return
            read = newest
            conversation = conversation?.copy(unread = result.unread)
            workspace.tell(RealtimeEvent.Read(result))
        } finally {
            isReading = false
        }
    }

    // Changes

    /** Sends once more what could not be delivered. */
    suspend fun retry(message: Message) = tell(Requests.retry(message.id))

    suspend fun sendDraft(message: Message) = tell(Requests.sendDraft(message.id))

    suspend fun unschedule(message: Message) = tell(Requests.unschedule(message.id))

    /** Changes the text only: the draft keeps its recipients, sender, design and files. */
    suspend fun edit(draft: Message, text: String) = tell(Requests.editDraft(draft.id, text))

    private suspend fun tell(request: ApiRequest<Message>) = workspace.tell(RealtimeEvent.Written(workspace.send(request)))

    /** Downloads a file to show it. */
    suspend fun file(attachment: Attachment, message: Message): File {
        val conversation = conversation ?: throw FailureException(Failure.NotFound)
        return workspace.cache.file(attachment, message, conversation) { workspace.send(Requests.attachment(attachment.id)) }
    }

    suspend fun fullEmail(message: Message): FullEmail = workspace.send(Requests.fullEmail(message.id))

    private companion object {
        const val PAGE = 40
    }
}
