package com.useyuva.app.workspace

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.api.ApiRequest
import com.useyuva.app.api.FeedItem
import com.useyuva.app.api.Mention
import com.useyuva.app.api.Message
import com.useyuva.app.api.Requests
import java.time.Instant

/** What concerns the member: the feed, or the notes that mention them. */
class Activity(private val workspace: Workspace) {
    data class Shown(val isMentions: Boolean = false, val state: FeedItem.State = FeedItem.State.INBOX)

    var shown by mutableStateOf(Shown())
        private set
    var items by mutableStateOf(emptyList<FeedItem>())
        private set
    var mentions by mutableStateOf(emptyList<Mention>())
        private set
    var isLoading by mutableStateOf(true)
        private set
    var failure by mutableStateOf<Failure?>(null)
        private set
    var updatedAt by mutableStateOf<Instant?>(null)
        private set
    var nextCursor by mutableStateOf<String?>(null)
        private set

    private var generation = 0

    val isEmpty get() = if (shown.isMentions) mentions.isEmpty() else items.isEmpty()
    val hasUnread get() = if (shown.isMentions) mentions.any { !it.seen } else items.any { !it.read }

    /** What is shown from now on. It is loaded with [load]. */
    fun choose(shown: Shown) {
        if (shown == this.shown) return
        generation++
        this.shown = shown
        items = emptyList()
        mentions = emptyList()
        nextCursor = null
        updatedAt = null
        failure = null
        isLoading = true
    }

    suspend fun load() {
        generation++
        load(null)
    }

    suspend fun loadMore() {
        val cursor = nextCursor
        if (cursor != null && !isLoading) load(cursor)
    }

    private suspend fun load(cursor: String?) {
        val mine = generation
        isLoading = true
        try {
            if (shown.isMentions) {
                val page = workspace.send(Requests.mentions(cursor, PAGE))
                if (mine != generation) return
                mentions = (if (cursor == null) page.items else mentions + page.items).distinctBy { it.note.id }
                nextCursor = page.nextCursor
            } else {
                val page = workspace.send(Requests.feed(shown.state, cursor, PAGE))
                if (mine != generation) return
                items = (if (cursor == null) page.items else items + page.items).distinctBy { it.id }
                nextCursor = page.nextCursor
            }
            failure = null
            updatedAt = Instant.now()
        } catch (error: Exception) {
            val why = Failure.of(error)
            if (mine == generation) failure = why
        } finally {
            if (mine == generation) isLoading = false
        }
    }

    suspend fun follow() {
        workspace.events.collect { if (isOldAfter(it)) load() }
    }

    private fun isOldAfter(event: RealtimeEvent): Boolean = when (event) {
        RealtimeEvent.FeedChanged -> !shown.isMentions
        is RealtimeEvent.Read -> shown.isMentions
        is RealtimeEvent.Written -> shown.isMentions && event.message.kind == Message.Kind.NOTE
        is RealtimeEvent.Ready -> failure != null
        RealtimeEvent.Reload, is RealtimeEvent.Gone, is RealtimeEvent.InboxAccess -> true
        else -> false
    }

    // Changes

    suspend fun markRead(item: FeedItem) {
        if (item.read) return
        workspace.send(Requests.markFeedRead(listOf(item.id)))
        items = items.map { if (it.id == item.id) it.copy(read = true) else it }
        workspace.loadUnreadActivity()
    }

    suspend fun markSeen(mention: Mention) {
        if (mention.seen) return
        workspace.send(Requests.markMentionSeen(mention.note.id))
        mentions = mentions.map { if (it.note.id == mention.note.id) it.copy(seen = true) else it }
    }

    suspend fun markAllRead() {
        workspace.send(if (shown.isMentions) Requests.markMentionsSeen else Requests.markFeedRead(null))
        load()
        workspace.loadUnreadActivity()
    }

    suspend fun setDone(item: FeedItem, done: Boolean) = move(item, Requests.markFeedDone(item.id, done))

    /** Until a time, or until the contact writes. */
    suspend fun snooze(item: FeedItem, until: Instant?) = move(item, Requests.snoozeFeed(item.id, until))

    private suspend fun move(item: FeedItem, request: ApiRequest<Unit>) {
        workspace.send(request)
        items = items.filter { it.id != item.id }
        workspace.loadUnreadActivity()
    }

    private companion object {
        const val PAGE = 30
    }
}
