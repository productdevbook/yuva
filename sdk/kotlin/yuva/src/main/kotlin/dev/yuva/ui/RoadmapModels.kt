package dev.yuva.ui

import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.yuva.R
import dev.yuva.YuvaClient
import dev.yuva.YuvaException
import dev.yuva.YuvaIdea
import dev.yuva.YuvaIdeaDetail
import dev.yuva.YuvaIdeaSort
import dev.yuva.YuvaIdeaStage
import dev.yuva.YuvaIdeaState
import dev.yuva.YuvaRoadmap
import dev.yuva.YuvaRoadmapSuggestions
import dev.yuva.isOff
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal fun roadmapFailure(error: Exception): Int {
    if (error is IOException) return R.string.yuva_roadmap_offline
    val refusal = error as? YuvaException
    return when {
        refusal?.code == "sign_in_required" -> R.string.yuva_roadmap_sign_in
        refusal?.code == "discussion_locked" -> R.string.yuva_roadmap_locked
        refusal?.code == "not_found" -> R.string.yuva_roadmap_gone
        refusal?.status == 429 -> R.string.yuva_email_too_many
        else -> R.string.yuva_roadmap_send_failed
    }
}

// A retry of the same text must carry the same key, or a lost answer would post it twice.
private class RetryKey {
    private var text = emptyList<String>()
    private var key = ""

    fun of(vararg text: String): String {
        if (key.isEmpty() || this.text != text.toList()) {
            this.text = text.toList()
            key = UUID.randomUUID().toString()
        }
        return key
    }
}

internal class RoadmapState(val client: YuvaClient, private val onSignInRequired: () -> Unit = {}) {
    data class Column(val stage: YuvaIdeaStage, val sort: YuvaIdeaSort)

    data class Listing(
        val items: List<YuvaIdea> = emptyList(),
        val cursor: String? = null,
        val notice: HelpNotice? = HelpNotice.LOADING,
        val loadingMore: Boolean = false,
        val moreFailed: Boolean = false,
    )

    class Message(val text: Int)

    var stage by mutableStateOf(YuvaIdeaStage.IDEAS)
    var sort by mutableStateOf(YuvaIdeaSort.TOP)
    var message by mutableStateOf<Message?>(null)
    var board by mutableStateOf<YuvaRoadmap?>(null)
        private set
    private var reader by mutableStateOf<String?>(null)
    val identified: Boolean get() = reader != null
    var replying by mutableStateOf<Set<String>>(emptySet())
        private set
    val details = mutableStateMapOf<String, YuvaIdeaDetail>()
    val detailNotices = mutableStateMapOf<String, HelpNotice>()
    val list = LazyListState()
    private val listings = mutableStateMapOf<Column, Listing>()
    val changed = mutableStateMapOf<String, YuvaIdea>()
    private val voting = mutableSetOf<String>()
    private val replyKey = mutableMapOf<String, RetryKey>()
    private var epoch = 0

    val column: Column get() = Column(stage, sort)

    val listing: Listing get() = listings[column] ?: Listing()

    val canSuggest: Boolean get() = board?.let { it.suggestions != YuvaRoadmapSuggestions.OFF } == true

    suspend fun load() {
        val known = listings[column]
        if (known == null || known.items.isEmpty() && known.notice != null) reload()
    }

    suspend fun reload() {
        val column = column
        val epoch = epoch
        if (listings[column]?.items.isNullOrEmpty()) listings[column] = Listing()
        try {
            val (settings, page) = coroutineScope {
                val settings = async { client.roadmap() }
                val page = client.ideas(stage = column.stage, sort = column.sort, limit = PAGE_SIZE)
                settings.await() to page
            }
            if (epoch != this.epoch) return
            val changed = identityChanged()
            board = settings
            listings[column] = Listing(page.items, page.nextCursor, if (page.items.isEmpty()) HelpNotice.OFF else null)
            if (changed && column != this.column) reload()
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            if (epoch != this.epoch || wentOff(error)) return
            if (listings[column]?.items.isNullOrEmpty()) {
                listings[column] = Listing(notice = HelpNotice.FAILED)
            } else {
                message = Message(R.string.yuva_help_failed)
            }
        }
    }

    suspend fun loadMore() {
        val column = column
        val epoch = epoch
        val known = listings[column] ?: return
        if (known.cursor == null || known.loadingMore) return
        listings[column] = known.copy(loadingMore = true, moreFailed = false)
        fun change(edit: (Listing) -> Listing) {
            if (epoch == this.epoch) listings[column]?.let { listings[column] = edit(it).copy(loadingMore = false) }
        }
        try {
            val page = client.ideas(stage = column.stage, sort = column.sort, cursor = known.cursor, limit = PAGE_SIZE)
            change { now ->
                val ids = now.items.map { it.id }.toSet()
                now.copy(items = now.items + page.items.filter { it.id !in ids }, cursor = page.nextCursor)
            }
        } catch (error: CancellationException) {
            change { it }
            throw error
        } catch (_: Exception) {
            change { it.copy(moreFailed = true) }
        }
    }

    suspend fun loadIdea(id: String) {
        if (id !in details) detailNotices[id] = HelpNotice.LOADING
        try {
            val detail = client.idea(id)
            val changed = identityChanged()
            if (id !in voting) {
                details[id] = detail
                detailNotices -= id
                patch(detail.idea)
            }
            if (changed) reloadListing()
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            val notice = HelpNotice.of(error)
            if (id !in details || notice != HelpNotice.FAILED) {
                details -= id
                detailNotices[id] = notice
            }
            wentOff(error)
        }
    }

    suspend fun vote(shown: YuvaIdea) = withContext(NonCancellable) {
        val known = reader
        if (!shown.canVote || shown.id in voting || !mayWrite()) return@withContext
        var idea = shown
        if (reader != known) {
            if (shown.id in details) loadIdea(shown.id)
            val fresh = details[shown.id]?.idea ?: listing.items.firstOrNull { it.id == shown.id } ?: shown
            if (!fresh.canVote || fresh.voted != shown.voted) return@withContext
            idea = fresh
        }
        if (idea.id in voting) return@withContext
        voting += idea.id
        val voted = !idea.voted
        val changed = idea.copy(voted = voted, votes = maxOf(0, idea.votes + if (voted) 1 else -1))
        patch(changed)
        try {
            val post = client.voteIdea(idea, voted)
            patch(changed.copy(votes = post.votes, voted = post.voted))
            voting -= idea.id
        } catch (error: Exception) {
            patch(idea)
            voting -= idea.id
            failed(error, idea.id)
        }
    }

    suspend fun reply(id: String, text: String): Boolean = withContext(NonCancellable) {
        val body = text.trim()
        if (body.isEmpty() || id in replying) return@withContext false
        replying = replying + id
        try {
            if (!mayWrite()) return@withContext false
            val post = client.replyToIdea(id, body, replyKey.getOrPut(id) { RetryKey() }.of(body))
            replyKey -= id
            if (post.state == YuvaIdeaState.PENDING) message = Message(R.string.yuva_roadmap_waiting)
            loadIdea(id)
            true
        } catch (error: Exception) {
            failed(error, id)
            false
        } finally {
            replying = replying - id
        }
    }

    suspend fun mayWrite(): Boolean {
        val changed = identityChanged()
        val allowed = identified
        if (!allowed) askToSignIn()
        if (changed) reloadListing()
        return allowed
    }

    private fun identityChanged(): Boolean {
        val now = client.roadmapReader
        if (now == reader) return false
        reader = now
        forget()
        return true
    }

    private suspend fun reloadListing() {
        if (column in listings) reload()
    }

    suspend fun suggested(idea: YuvaIdea) {
        details -= idea.id
        forget()
        reload()
    }

    suspend fun failed(error: Exception, idea: String? = null) {
        val code = (error as? YuvaException)?.code
        if (code == "sign_in_required") return askToSignIn()
        if (wentOff(error)) return
        message = Message(roadmapFailure(error))
        when (code) {
            "idea_closed", "discussion_locked", "not_found" -> if (idea != null) loadIdea(idea)
            "suggestions_off" -> reload()
        }
    }

    private fun askToSignIn() {
        reader = null
        message = Message(R.string.yuva_roadmap_sign_in)
        onSignInRequired()
    }

    private fun forget() {
        epoch++
        (listings.keys - column).forEach { listings -= it }
    }

    private suspend fun wentOff(error: Exception): Boolean {
        if ((error as? YuvaException)?.isOff != true) return false
        board = null
        epoch++
        listings.clear()
        listings[column] = Listing(notice = HelpNotice.OFF)
        client.refreshAfterPageWentOff()
        return true
    }

    private fun patch(idea: YuvaIdea) {
        changed[idea.id] = idea
        listings.keys.toList().forEach { key ->
            val listing = listings.getValue(key)
            if (listing.items.any { it.id == idea.id }) {
                listings[key] = listing.copy(items = listing.items.map { if (it.id == idea.id) idea else it })
            }
        }
        details[idea.id]?.let { details[idea.id] = it.copy(idea = idea) }
    }

    private companion object {
        const val PAGE_SIZE = 20
    }
}

internal class SuggestState(
    private val roadmap: RoadmapState,
    private val scope: CoroutineScope,
    private val pause: Long = 300,
) {
    var title by mutableStateOf("")
        private set
    var body by mutableStateOf("")
    private var found by mutableStateOf<List<YuvaIdea>>(emptyList())
    val similar: List<YuvaIdea> get() = found.map { roadmap.changed[it.id] ?: it }
    var sending by mutableStateOf(false)
        private set
    var failure by mutableStateOf<Int?>(null)
        private set
    var sent by mutableStateOf<YuvaIdea?>(null)
        private set
    private val key = RetryKey()
    private var search: Job? = null

    val canSend: Boolean
        get() = !sending && length(title.trim()) in MINIMUM_TITLE..MAXIMUM_TITLE && length(body.trim()) in 1..MAXIMUM_BODY

    fun changeTitle(text: String) {
        title = text
        search?.cancel()
        val trimmed = text.trim()
        if (length(trimmed) < MINIMUM_TITLE) {
            found = emptyList()
            return
        }
        val term = trimmed.substring(0, trimmed.offsetByCodePoints(0, minOf(MAXIMUM_TITLE, length(trimmed))))
        search = scope.launch {
            delay(pause)
            try {
                val ideas = roadmap.client.ideas(query = term, limit = SIMILAR_COUNT).items.take(SIMILAR_COUNT)
                ideas.forEach { roadmap.changed -= it.id }
                found = ideas
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
            }
        }
    }

    suspend fun send() = withContext(NonCancellable) {
        if (!canSend) return@withContext
        sending = true
        failure = null
        try {
            val (title, body) = title.trim() to body.trim()
            val idea = roadmap.client.suggestIdea(title, body, key.of(title, body))
            sent = idea
            roadmap.suggested(idea)
        } catch (error: Exception) {
            failure = roadmapFailure(error)
            roadmap.failed(error)
            roadmap.message = null
        } finally {
            sending = false
        }
    }

    private fun length(text: String) = text.codePointCount(0, text.length)

    private companion object {
        const val MINIMUM_TITLE = 3
        const val MAXIMUM_TITLE = 200
        const val MAXIMUM_BODY = 20_000
        const val SIMILAR_COUNT = 3
    }
}

internal object PostText {
    private val entities = listOf("&lt;" to "<", "&gt;" to ">", "&quot;" to "\"", "&#34;" to "\"", "&#39;" to "'", "&nbsp;" to " ")
    private val paragraph = Regex("</?p>|<br ?/?>")
    private val breaks = Regex("<br ?/?>|</p>|</li>|</h[1-6]>")
    private val lineBreak = Regex("<br ?/?> ?")
    private val paragraphEnd = Regex("</p>\\s*")
    private val tag = Regex("<[^>]*>")

    fun isPlain(html: String): Boolean = '<' !in html.replace(paragraph, "")

    fun plain(html: String): String =
        decoded(html.replace(breaks, " ").replace(tag, "")).split(Regex("\\s+")).filter { it.isNotEmpty() }.joinToString(" ")

    fun paragraphs(html: String): String =
        decoded(html.replace("\n", " ").replace(lineBreak, "\n").replace(paragraphEnd, "\n\n").replace(tag, "")).trim()

    private fun decoded(text: String): String =
        entities.fold(text) { now, (entity, character) -> now.replace(entity, character) }.replace("&amp;", "&")
}
