package dev.yuva.ui

import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.yuva.YuvaClient
import dev.yuva.YuvaException
import dev.yuva.YuvaWhatsNewEntry
import dev.yuva.isOff
import kotlinx.coroutines.CancellationException

internal class WhatsNewState(private val client: YuvaClient) {
    var items by mutableStateOf<List<YuvaWhatsNewEntry>>(emptyList())
        private set
    var notice by mutableStateOf<HelpNotice?>(HelpNotice.LOADING)
        private set
    var loadingMore by mutableStateOf(false)
        private set
    var moreFailed by mutableStateOf(false)
        private set
    val list = LazyListState()
    private val since = client.whatsNewMark.since
    private var opened by mutableStateOf<Set<String>>(emptySet())
    private var cursor by mutableStateOf<String?>(null)

    val canLoadMore: Boolean get() = cursor != null

    fun isUnread(entry: YuvaWhatsNewEntry): Boolean = entry.publishedAt > since && entry.id !in opened

    fun open(entry: YuvaWhatsNewEntry) {
        opened = opened + entry.id
    }

    suspend fun load() {
        if (items.isNotEmpty()) return
        notice = HelpNotice.LOADING
        try {
            val feed = client.whatsNew(limit = PAGE_SIZE)
            items = feed.items
            cursor = feed.nextCursor
            notice = if (items.isEmpty()) HelpNotice.OFF else null
            items.maxOfOrNull { it.publishedAt }?.let { client.markWhatsNewSeen(it) }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            notice = HelpNotice.of(error)
            if ((error as? YuvaException)?.isOff == true) client.refreshAfterPageWentOff()
        }
    }

    suspend fun loadMore() {
        val from = cursor
        if (from == null || loadingMore) return
        loadingMore = true
        moreFailed = false
        try {
            val page = client.whatsNew(cursor = from, limit = PAGE_SIZE)
            val known = items.map { it.id }.toSet()
            items = items + page.items.filter { it.id !in known }
            cursor = page.nextCursor
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            moreFailed = true
        } finally {
            loadingMore = false
        }
    }

    private companion object {
        const val PAGE_SIZE = 20
    }
}
