package com.useyuva.app.api

import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.Request
import okhttp3.RequestBody

val AppJson = Json {
    ignoreUnknownKeys = true
    coerceInputValues = true
}

/** Null when it is not what was asked for. The parser's own message would quote the text, which can hold a token. */
fun <T> Json.decodeOrNull(serializer: KSerializer<T>, text: String): T? = try {
    decodeFromString(serializer, text)
} catch (_: SerializationException) {
    null
} catch (_: IllegalArgumentException) {
    null
}

/** The server's problem document. */
@Serializable
data class Problem(
    val status: Int,
    val code: String,
    val detail: String? = null,
    /** Where a conversation went that was merged into another. */
    @SerialName("merged_into_id") val mergedIntoId: String? = null,
)

sealed class ApiException(val status: Int, message: String) : Exception(message) {
    class Refused(val problem: Problem) : ApiException(problem.status, "the server answered ${problem.status} ${problem.code}")
    class Unreadable(status: Int) : ApiException(status, "the server answered $status without a readable body")
}

class ApiRequest<T>(
    val path: String,
    val method: String = "GET",
    val query: Map<String, String> = emptyMap(),
    val body: RequestBody? = null,
    val headers: Map<String, String> = emptyMap(),
    /** Null when it is not what was asked for. */
    val read: (ByteArray) -> T?,
) {
    constructor(path: String, answer: KSerializer<T>) : this(path, read = answer.reader())
}

fun <T> KSerializer<T>.reader(): (ByteArray) -> T? = { AppJson.decodeOrNull(this, it.decodeToString()) }

class ApiClient(private val server: Server, private val transport: Transport) {
    suspend fun <T> send(request: ApiRequest<T>, accessToken: String): T {
        val answer = transport.send(authorized(request, accessToken))
        if (answer.status !in 200..299) {
            throw AppJson.decodeOrNull(Problem.serializer(), answer.body)?.let { ApiException.Refused(it) }
                ?: ApiException.Unreadable(answer.status)
        }
        return request.read(answer.bytes) ?: throw ApiException.Unreadable(answer.status)
    }

    suspend fun connect(request: ApiRequest<*>, accessToken: String): Socket = transport.connect(authorized(request, accessToken))

    private fun authorized(request: ApiRequest<*>, accessToken: String): Request = Request.Builder()
        .url(server.endpoint(request.path, request.query))
        .method(request.method, request.body)
        .header("Accept", "application/json")
        .apply { request.headers.forEach { (name, value) -> header(name, value) } }
        .header("Authorization", "Bearer $accessToken")
        .build()
}
