package dev.yuva.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.yuva.YuvaClient
import dev.yuva.YuvaException
import dev.yuva.YuvaHelpArticle
import dev.yuva.YuvaHelpArticleSummary
import dev.yuva.YuvaHelpRating
import dev.yuva.YuvaHelpSearchResults
import dev.yuva.isNotFound
import dev.yuva.isOff
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal enum class HelpNotice {
    LOADING,
    FAILED,
    GONE,
    OFF;

    companion object {
        fun of(error: Exception): HelpNotice {
            val refusal = error as? YuvaException
            return when {
                refusal?.isNotFound == true -> GONE
                refusal?.code == "whats_new_off" || refusal?.code == "roadmap_off" -> OFF
                else -> FAILED
            }
        }
    }
}

internal class HelpLoader<T : Any>(private val client: YuvaClient, private val fetch: suspend (YuvaClient) -> T) {
    var value by mutableStateOf<T?>(null)
        private set
    var notice by mutableStateOf<HelpNotice?>(HelpNotice.LOADING)
        private set

    suspend fun load() {
        if (value != null) return
        notice = HelpNotice.LOADING
        try {
            value = fetch(client)
            notice = null
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            notice = HelpNotice.of(error)
            if ((error as? YuvaException)?.isOff == true) client.refreshAfterPageWentOff()
        }
    }
}

internal class HelpSearch(
    private val client: YuvaClient,
    private val scope: CoroutineScope,
    query: String = "",
    private val pause: Long = 250,
    private val settle: Long = 1500,
) {
    var query by mutableStateOf(query)
    var results by mutableStateOf<YuvaHelpSearchResults?>(null)
        private set
    var failed by mutableStateOf(false)
        private set
    private var searched = ""
    private var counted: String? = null
    private var sequence = 0
    private var pending: Job? = null

    private val term: String
        get() {
            val trimmed = query.trim()
            val length = minOf(MAXIMUM_LENGTH, trimmed.codePointCount(0, trimmed.length))
            return trimmed.substring(0, trimmed.offsetByCodePoints(0, length))
        }

    val active: Boolean get() = term.let { it.codePointCount(0, it.length) >= MINIMUM_LENGTH }

    fun changed() {
        pending?.cancel()
        sequence++
        if (!active) {
            results = null
            failed = false
            return
        }
        pending = scope.launch {
            val settling = launch { delay(settle) }
            delay(pause)
            run(final = false)
            settling.join()
            run(final = true)
        }
    }

    suspend fun submit() {
        pending?.cancel()
        run(final = true)
    }

    fun opened(article: YuvaHelpArticleSummary): String {
        val query = searched
        val count = counted != query
        if (count) {
            pending?.cancel()
            counted = query
        }
        client.scope.launch {
            if (count) runCatching { client.searchHelp(query, limit = LIMIT, final = true) }
            runCatching { client.helpSearchClicked(query, article.locale, article.id) }
        }
        return query
    }

    private suspend fun run(final: Boolean) {
        val term = term
        if (!active || final && counted == term) return
        if (final) counted = term
        val mine = ++sequence
        try {
            val found = client.searchHelp(term, limit = LIMIT, final = final)
            if (mine != sequence) return
            results = found
            searched = term
            failed = false
        } catch (error: Exception) {
            if (final && counted == term) counted = null
            if (error is CancellationException) throw error
            if (mine != sequence) return
            val refusal = error as? YuvaException
            when (refusal?.code) {
                "query_empty" -> {
                    results = YuvaHelpSearchResults()
                    failed = false
                }
                "rate_limited", "locale_not_offered" -> {
                    results = results ?: YuvaHelpSearchResults()
                    failed = false
                }
                else -> {
                    failed = true
                    if (refusal?.isOff == true) client.refreshAfterPageWentOff()
                }
            }
        }
    }

    private companion object {
        const val MINIMUM_LENGTH = 2
        const val MAXIMUM_LENGTH = 200
        const val LIMIT = 10
    }
}

internal class HelpVerdict(
    private val client: YuvaClient,
    private val article: YuvaHelpArticle,
    private val search: String?,
) {
    var given by mutableStateOf(client.helpRating(article))
        private set
    private var sending = false

    suspend fun rate(rating: YuvaHelpRating) {
        val previous = given
        if (sending || rating == previous) return
        sending = true
        given = rating
        try {
            withContext(NonCancellable) {
                client.rateHelpArticle(article.id, rating, previous, article.locale, search)
                client.keepHelpRating(rating, article)
            }
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            given = previous
        } finally {
            sending = false
        }
    }
}
