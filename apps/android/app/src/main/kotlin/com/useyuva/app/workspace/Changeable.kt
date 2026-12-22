package com.useyuva.app.workspace

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Something of the server's that the member changes: shown as changed at once, and as it was when the server refuses.
 * Loading and changing wait for each other, so that no answer shows what was before a change.
 */
class Changeable<T : Any> {
    private class Edit<T>(val make: (T) -> T)

    var saved by mutableStateOf<T?>(null)
        private set

    /** The last load failed. */
    var failure by mutableStateOf<Failure?>(null)
        private set
    private var edits by mutableStateOf(emptyList<Edit<T>>())
    private val queue = Mutex()

    val value: T? get() = saved?.let { edits.fold(it) { value, edit -> edit.make(value) } }

    suspend fun load(get: suspend () -> T) = queue.withLock {
        try {
            saved = get()
            failure = null
        } catch (error: Exception) {
            failure = Failure.of(error)
        }
    }

    /**
     * [send] gets the value as it is changed and returns it as the server has it then. What the server only takes as a
     * whole needs [latest], so that a part changed elsewhere meanwhile stays.
     */
    suspend fun change(make: (T) -> T, latest: (suspend () -> T)? = null, send: suspend (T) -> T) {
        val edit = Edit(make)
        edits += edit
        try {
            queue.withLock {
                val now = latest?.invoke() ?: saved ?: return
                saved = now
                saved = send(make(now))
            }
        } finally {
            edits -= edit
        }
    }
}
