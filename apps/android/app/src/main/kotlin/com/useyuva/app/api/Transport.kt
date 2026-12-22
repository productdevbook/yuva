package com.useyuva.app.api

import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.UnknownHostException
import java.time.Duration
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.SSLPeerUnverifiedException
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

class Answer(val status: Int, val bytes: ByteArray) {
    constructor(status: Int, body: String) : this(status, body.toByteArray())

    val body: String get() = bytes.decodeToString()
}

interface Transport {
    suspend fun send(request: Request): Answer
    suspend fun connect(request: Request): Socket
}

/**
 * Whether the server cannot have seen the request. A request the client repeated by itself carries what happened to it
 * before.
 */
val IOException.neverLeft: Boolean
    get() = when (this) {
        is UnknownHostException, is ConnectException, is NoRouteToHostException,
        is SSLHandshakeException, is SSLPeerUnverifiedException -> suppressed.all { it is IOException && it.neverLeft }
        else -> false
    }

class HttpTransport : Transport {
    private val client = OkHttpClient.Builder()
        .connectTimeout(TIMEOUT)
        .readTimeout(TIMEOUT)
        .writeTimeout(TIMEOUT)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    // A request that carries a token or a code is never sent on to another address.
    private val plain = client.newBuilder().followRedirects(true).build()

    // A ping that is not answered ends a connection that broke without a word.
    private val live = client.newBuilder().pingInterval(PING).build()

    override suspend fun send(request: Request): Answer {
        val isPlain = request.method == "GET" && request.header("Authorization") == null
        val response = (if (isPlain) plain else client).newCall(request).await()
        return withContext(Dispatchers.IO) { response.use { Answer(it.code, it.body.bytes()) } }
    }

    override suspend fun connect(request: Request): Socket = OpenSocket.open(live, request)

    private suspend fun Call.await(): Response = suspendCancellableCoroutine { continuation ->
        continuation.invokeOnCancellation { cancel() }
        enqueue(object : Callback {
            override fun onResponse(call: Call, response: Response) =
                continuation.resume(response) { _, unused, _ -> unused.close() }

            override fun onFailure(call: Call, e: IOException) = continuation.resumeWithException(e)
        })
    }

    private companion object {
        val TIMEOUT: Duration = Duration.ofSeconds(15)
        val PING: Duration = Duration.ofSeconds(30)
    }
}
