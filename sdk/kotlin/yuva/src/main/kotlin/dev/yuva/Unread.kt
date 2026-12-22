package dev.yuva

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal class NothingStored : Exception()

internal class UnreadAnswer(val conversations: Int, val generation: Int)

class YuvaUnread internal constructor(
    private val scope: CoroutineScope,
    private val fetch: suspend () -> UnreadAnswer,
    private val fetchWhatsNew: suspend () -> Int?,
) {
    private val count = MutableStateFlow(0)
    private val news = MutableStateFlow(0)
    private val newsLock = Mutex()
    private var scheduled: Job? = null
    private var next: Job? = null
    private var running: Job? = null

    @Volatile internal var generation = 0
        private set

    val messages: StateFlow<Int> = count.asStateFlow()
    val whatsNew: StateFlow<Int> = news.asStateFlow()

    suspend fun refresh() = queued().join()

    @Synchronized
    internal fun schedule() {
        if (scheduled != null) return
        scheduled = scope.launch {
            delay(PAUSE)
            synchronized(this@YuvaUnread) { scheduled = null }
            refresh()
        }
    }

    @Synchronized
    internal fun clear() {
        generation++
        count.value = 0
        news.value = 0
    }

    @Synchronized
    private fun queued(): Job = next ?: run {
        val before = running
        scope.launch {
            before?.join()
            synchronized(this@YuvaUnread) {
                running = next
                next = null
            }
            count()
            countWhatsNew()
        }.also { next = it }
    }

    private suspend fun count() {
        try {
            val answer = fetch()
            show(answer.conversations, answer.generation)
        } catch (error: CancellationException) {
            throw error
        } catch (_: NothingStored) {
            show(0, generation)
        } catch (error: YuvaException) {
            if (error.status == 404) show(0, generation)
        } catch (_: Exception) {
        }
    }

    /** A null count keeps the number that is shown. */
    internal suspend fun countWhatsNew() = newsLock.withLock {
        val generation = generation
        val entries = fetchWhatsNew() ?: return@withLock
        synchronized(this) { if (generation == this.generation) news.value = entries }
    }

    @Synchronized
    private fun show(messages: Int, generation: Int) {
        if (generation == this.generation) count.value = messages
    }

    internal companion object {
        const val PAUSE = 300L
    }
}
