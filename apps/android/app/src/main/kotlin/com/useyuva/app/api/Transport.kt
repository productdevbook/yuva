package com.useyuva.app.api

import java.io.IOException
import java.time.Duration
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

class Answer(val status: Int, val body: String)

interface Transport {
    suspend fun send(request: Request): Answer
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

    override suspend fun send(request: Request): Answer {
        val isPlain = request.method == "GET" && request.header("Authorization") == null
        val response = (if (isPlain) plain else client).newCall(request).await()
        return withContext(Dispatchers.IO) { response.use { Answer(it.code, it.body.string()) } }
    }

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
    }
}
