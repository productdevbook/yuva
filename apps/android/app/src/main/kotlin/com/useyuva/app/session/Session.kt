package com.useyuva.app.session

import android.util.Log
import com.useyuva.app.api.ApiClient
import com.useyuva.app.api.ApiException
import com.useyuva.app.api.ApiRequest
import com.useyuva.app.api.Server
import com.useyuva.app.api.Socket
import com.useyuva.app.api.Transport
import com.useyuva.app.signin.Grant
import com.useyuva.app.signin.OAuthClient
import com.useyuva.app.signin.OAuthFailure
import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.UnknownHostException
import java.time.Instant
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.SSLPeerUnverifiedException
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

sealed class SessionException(message: String) : Exception(message) {
    class SignedOut : SessionException("signed out")
    class Refused(val detail: String?) : SessionException("member apps are refused")
}

class Clock(
    val now: () -> Instant = Instant::now,
    val pause: suspend (Duration) -> Unit = { delay(it) },
)

/**
 * One workspace's sign-in: sends its requests and keeps its tokens fresh. It lives on when the workspace is signed
 * out or in again, so that refreshing, replacing and closing always wait for each other.
 */
class Session(
    private val id: String,
    private val server: Server,
    transport: Transport,
    private val store: SecretStore,
    private val revocations: Revocations,
    private val clock: Clock,
    private val backgroundTime: BackgroundTime,
    private val scope: CoroutineScope,
) {
    private val api = ApiClient(server, transport)
    private val oauth = OAuthClient(server, transport)

    // Everything below is read and changed on this one thread at a time.
    private val serial = Dispatchers.IO.limitedParallelism(1)
    private var tokens: Tokens? = null

    // Received but not saved yet. Using it would spend the saved one for good, so it waits to be saved.
    private var unsaved: Tokens? = null
    private var refreshing: Deferred<Tokens>? = null
    private var lastInLine: Job? = null
    private var closed = false

    suspend fun <T> send(request: ApiRequest<T>): T = authorized { api.send(request, it) }

    suspend fun connect(request: ApiRequest<*>): Socket = authorized { api.connect(request, it) }

    private suspend fun <T> authorized(call: suspend (String) -> T): T = withContext(serial) {
        var tokens = current()
        if (tokens.expiresAt - clock.now().toEpochMilli() < EARLY.inWholeMilliseconds) tokens = refreshed(tokens)
        try {
            call(tokens.access)
        } catch (error: ApiException) {
            if (error.status != 401) throw error
            call(refreshed(tokens).access)
        }
    }

    suspend fun isSignedIn(): Boolean = withContext(serial) { runCatching { current() }.isSuccess }

    /**
     * Ends the session on this device and returns its sign-out, to be sent, unless one is noted already. The tokens
     * stay in the store when the sign-out cannot be saved: nothing else could end the grant later. See [settle].
     */
    suspend fun close(isNoted: Boolean): Revocations.Note? = withContext(serial) {
        closed = true
        inLine {
            val last = latest()
            closed = true
            tokens = null
            unsaved = null
            val note = if (isNoted) null else last?.let { revocations.note(Revocation(server, it.refresh)) }
            try {
                if (note == null || note.isSaved) store.delete(id)
            } catch (error: SecretStoreException) {
                Log.e(TAG, "Tokens were not deleted: ${error.message}")
            }
            note
        }.await()
    }

    /** Notes the sign-out that could not be saved when the session was closed. */
    suspend fun settle() = withContext(serial) {
        inLine { if (closed) revocations.take(id, server, store) }.await()
    }

    /**
     * Takes the tokens of a new sign-in and returns the old one's sign-out, to be sent. When either cannot be saved it
     * throws and the old sign-in goes on.
     */
    suspend fun replace(new: Tokens): Revocations.Note? = withContext(serial) {
        inLine {
            val note = latest()?.let { revocations.note(Revocation(server, it.refresh)) }
            if (note?.isSaved == false) throw SecretStoreException("the old sign-in was not ended")
            try {
                store.set(Tokens.serializer(), id, new)
            } catch (error: SecretStoreException) {
                note?.let(revocations::drop)
                throw error
            }
            tokens = new
            unsaved = null
            closed = false
            note
        }.await()
    }

    private fun latest(): Tokens? =
        unsaved ?: tokens ?: runCatching { store.value(Tokens.serializer(), id) }.getOrNull()

    /**
     * Runs after everything already in line. Not a child of the caller: a screen that goes away must not cancel a
     * refresh the server has begun.
     */
    private fun <T> inLine(work: suspend () -> T): Deferred<T> {
        val previous = lastInLine
        return scope.async(serial) {
            previous?.join()
            work()
        }.also { lastInLine = it }
    }

    private fun current(): Tokens {
        if (closed) throw SessionException.SignedOut()
        return tokens
            ?: store.value(Tokens.serializer(), id)?.also { tokens = it }
            ?: throw SessionException.SignedOut()
    }

    private suspend fun refreshed(stale: Tokens): Tokens {
        val task = refreshing ?: inLine {
            try {
                val latest = current()
                if (latest.access != stale.access) latest else backgroundTime.during { exchange(latest) }
            } finally {
                refreshing = null
            }
        }.also { refreshing = it }
        return task.await()
    }

    private suspend fun exchange(old: Tokens): Tokens {
        unsaved?.let { return save(it) }
        try {
            val new = grant(old).tokens(clock.now())
            unsaved = new
            return save(new)
        } catch (failure: OAuthFailure) {
            when (failure.error) {
                "invalid_grant" -> {
                    tokens = null
                    runCatching { store.delete(id) }
                    throw SessionException.SignedOut()
                }
                "invalid_client" -> throw SessionException.Refused(failure.description)
                else -> throw failure
            }
        }
    }

    private suspend fun save(new: Tokens): Tokens {
        val pauses = SAVE_PAUSES.iterator()
        while (true) {
            try {
                store.set(Tokens.serializer(), id, new)
                tokens = new
                unsaved = null
                return new
            } catch (error: SecretStoreException) {
                Log.e(TAG, "Tokens were not saved: ${error.message}")
                if (!pauses.hasNext()) throw error
                clock.pause(pauses.next())
            }
        }
    }

    private suspend fun grant(old: Tokens): Grant {
        val last = clock.now().plusSeconds(RETRY_WINDOW.inWholeSeconds)
        val pauses = RETRY_PAUSES.iterator()
        var mayBeSpent = false
        while (true) {
            try {
                return oauth.refresh(old.refresh)
            } catch (error: Exception) {
                val pause = when {
                    answerMayBeLost(error) -> if (pauses.hasNext()) pauses.next() else throw error
                    mayBeSpent && error is IOException -> RECONNECT_PAUSE
                    else -> throw error
                }
                mayBeSpent = true
                if (clock.now().plusMillis(pause.inWholeMilliseconds) > last) throw error
                clock.pause(pause)
            }
        }
    }

    private companion object {
        const val TAG = "Yuva"
        val EARLY = 60.seconds

        // The server takes the same refresh token again for 60 seconds after its first use, so an answer that got lost
        // is asked for again well within them, also when the connection is gone for a while.
        val RETRY_PAUSES = listOf(1.seconds, 3.seconds)
        val RECONNECT_PAUSE = 3.seconds
        val RETRY_WINDOW = 40.seconds
        val SAVE_PAUSES = listOf(100.milliseconds, 500.milliseconds)

        fun answerMayBeLost(error: Exception): Boolean = when (error) {
            is UnknownHostException, is ConnectException, is NoRouteToHostException,
            is SSLHandshakeException, is SSLPeerUnverifiedException -> false
            is IOException -> true
            is ApiException -> error.status >= 500 || error.status == 200
            else -> false
        }
    }
}
