package com.useyuva.app.workspace

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.api.Conversation
import com.useyuva.app.api.Page
import com.useyuva.app.api.Requests
import java.time.Instant
import java.time.ZoneId
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

/** The conversations of one view of the inbox. */
class ConversationList(private val workspace: Workspace) {
    enum class View { Mine, Unassigned, All, Starred, Snoozed, Closed }

    @Serializable
    data class Filter(val view: View = View.Mine, val inboxId: String? = null, val search: String = "") {
        /** A search looks everywhere the member can see, whatever the view. */
        val query: Map<String, String>
            get() = buildMap {
                inboxId?.let { put("inbox_id", it) }
                if (search.isNotEmpty()) {
                    put("q", search)
                    put("timezone", ZoneId.systemDefault().id)
                    return@buildMap
                }
                when (view) {
                    View.Mine -> putAll(mapOf("assignee" to "me", "status" to "open"))
                    View.Unassigned -> putAll(mapOf("assignee" to "unassigned", "status" to "open", "automatic" to "false"))
                    View.All -> put("status", "open,pending")
                    View.Starred -> put("starred", "true")
                    View.Snoozed -> put("status", "snoozed")
                    View.Closed -> put("status", "closed")
                }
            }

        fun keeps(conversation: Conversation, member: String): Boolean = when {
            inboxId != null && conversation.inboxId != inboxId -> false
            search.isNotEmpty() -> true
            conversation.spam -> false
            else -> when (view) {
                View.Mine -> conversation.assigneeId == member && conversation.status == Conversation.Status.OPEN
                View.Unassigned -> conversation.assigneeId == null && conversation.status == Conversation.Status.OPEN
                View.All -> conversation.status == Conversation.Status.OPEN || conversation.status == Conversation.Status.PENDING
                View.Starred -> conversation.starred != false
                View.Snoozed -> conversation.status == Conversation.Status.SNOOZED
                View.Closed -> conversation.status == Conversation.Status.CLOSED
            }
        }
    }

    var filter by mutableStateOf(Filter())
        private set
    var items by mutableStateOf(emptyList<Conversation>())
        private set
    var isLoading by mutableStateOf(true)
        private set
    var failure by mutableStateOf<Failure?>(null)
        private set
    var updatedAt by mutableStateOf<Instant?>(null)
        private set
    var nextCursor by mutableStateOf<String?>(null)
        private set

    private var isLoadingMore = false
    private var generation = 0
    private var reload: Job? = null

    /** What is shown from now on. It is loaded with [load]. */
    fun choose(filter: Filter) {
        if (filter == this.filter) return
        generation++
        this.filter = filter
        items = emptyList()
        updatedAt = null
        nextCursor = null
        failure = null
        isLoading = true
    }

    /** Loads as much as is shown now, so that a refresh does not take away what was scrolled to. */
    suspend fun load() = coroutineScope {
        val mine = ++generation
        isLoading = true
        launch { workspace.loadCounts() }
        if (updatedAt == null && filter.search.isEmpty()) {
            val kept = workspace.cache.list(filter)
            if (mine != generation) return@coroutineScope
            if (kept != null) {
                items = kept.items
                updatedAt = kept.updatedAt
            }
        }
        try {
            val loaded = mutableListOf<Conversation>()
            var cursor: String? = null
            do {
                val page = page(cursor)
                loaded += page.items
                cursor = page.nextCursor
            } while (cursor != null && loaded.size < items.size)
            if (mine != generation) return@coroutineScope
            items = loaded.distinctBy { it.id }
            nextCursor = cursor
            failure = null
            val now = Instant.now()
            updatedAt = now
            if (filter.search.isEmpty()) workspace.cache.save(ConversationCache.KeptList(filter, items, now))
        } catch (error: Exception) {
            val why = Failure.of(error)
            if (mine == generation) failure = why
        } finally {
            if (mine == generation) isLoading = false
        }
    }

    suspend fun loadMore() {
        val cursor = nextCursor
        if (cursor == null || isLoadingMore || isLoading) return
        val mine = generation
        isLoadingMore = true
        try {
            val page = page(cursor)
            if (mine != generation) return
            items = (items + page.items).distinctBy { it.id }
            nextCursor = page.nextCursor
            failure = null
        } catch (error: Exception) {
            val why = Failure.of(error)
            if (mine == generation) failure = why
        } finally {
            isLoadingMore = false
        }
    }

    private suspend fun page(cursor: String?): Page<Conversation> = workspace.send(Requests.conversations(filter.query, cursor, PAGE))

    // Live

    suspend fun follow() {
        workspace.events.collect(::apply)
    }

    fun apply(event: RealtimeEvent) {
        when (event) {
            is RealtimeEvent.Changed -> {
                items = items.mapNotNull { item ->
                    if (item.id != event.conversation.id) return@mapNotNull item
                    item.updated(event.conversation).takeIf { filter.keeps(it, workspace.account.memberId) }
                }
                loadSoon()
            }
            is RealtimeEvent.Gone -> remove { it.id == event.conversation }
            is RealtimeEvent.Moved -> remove { it.id == event.conversation }
            is RealtimeEvent.ContactGone -> remove { it.contactId == event.contact }
            is RealtimeEvent.InboxAccess -> remove { !event.granted && it.inboxId == event.inbox }
            is RealtimeEvent.ContactChanged ->
                items = items.map { if (it.contactId == event.contact.id) it.copy(contact = event.contact.person) else it }
            is RealtimeEvent.Read ->
                items = items.map { if (it.id == event.read.conversationId) it.copy(unread = event.read.unread) else it }
            is RealtimeEvent.Written -> if (!event.message.draft) loadSoon()
            is RealtimeEvent.Ready -> if (failure != null) loadSoon()
            RealtimeEvent.Reload -> loadSoon()
            else -> Unit
        }
    }

    private fun remove(matches: (Conversation) -> Boolean) {
        items = items.filterNot(matches)
        loadSoon()
    }

    /** A busy workspace sends many events at once; they cost one load a second. */
    private fun loadSoon() {
        if (reload != null) return
        reload = workspace.scope.launch {
            delay(1.seconds)
            reload = null
            load()
        }
    }

    private companion object {
        const val PAGE = 30
    }
}
