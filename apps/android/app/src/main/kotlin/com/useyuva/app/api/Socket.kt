package com.useyuva.app.api

import java.io.IOException
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.getOrElse
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

/** An open WebSocket. */
interface Socket {
    /** Fails with an [IOException] when the connection is over. */
    suspend fun receive(): String
    fun send(text: String)

    /** Sends a last frame and closes. */
    fun close(last: String)
}

class OpenSocket private constructor(opening: CancellableContinuation<OpenSocket>, client: OkHttpClient, request: Request) : Socket {
    private val frames = Channel<String>(Channel.UNLIMITED)

    private val socket: WebSocket = client.newWebSocket(request, object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) = opening.resume(this@OpenSocket) { _, _, _ -> webSocket.cancel() }

        override fun onMessage(webSocket: WebSocket, text: String) {
            frames.trySend(text)
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            webSocket.close(NORMAL, null)
            frames.close()
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            frames.close()
            if (!opening.isActive) return
            opening.resumeWithException(if (response == null) IOException(t) else ApiException.Unreadable(response.code))
        }
    })

    override suspend fun receive(): String = frames.receiveCatching().getOrElse { throw IOException("the connection is over") }

    override fun send(text: String) {
        socket.send(text)
    }

    override fun close(last: String) {
        socket.send(last)
        socket.close(NORMAL, null)
    }

    companion object {
        private const val NORMAL = 1000

        suspend fun open(client: OkHttpClient, request: Request): Socket = suspendCancellableCoroutine { opening ->
            val open = OpenSocket(opening, client, request)
            opening.invokeOnCancellation { open.socket.cancel() }
        }
    }
}
