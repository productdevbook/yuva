package com.useyuva.app.api

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.Request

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
data class Problem(val status: Int, val code: String, val detail: String? = null)

sealed class ApiException(val status: Int, message: String) : Exception(message) {
    class Refused(val problem: Problem) : ApiException(problem.status, "the server answered ${problem.status} ${problem.code}")
    class Unreadable(status: Int) : ApiException(status, "the server answered $status without a readable body")
}

class ApiRequest<T>(val path: String, val answer: KSerializer<T>)

class ApiClient(private val server: Server, private val transport: Transport) {
    suspend fun <T> send(request: ApiRequest<T>, accessToken: String): T {
        val answer = transport.send(
            Request.Builder()
                .url(server.endpoint(request.path))
                .header("Accept", "application/json")
                .header("Authorization", "Bearer $accessToken")
                .build(),
        )
        if (answer.status !in 200..299) {
            throw AppJson.decodeOrNull(Problem.serializer(), answer.body)?.let { ApiException.Refused(it) }
                ?: ApiException.Unreadable(answer.status)
        }
        return AppJson.decodeOrNull(request.answer, answer.body) ?: throw ApiException.Unreadable(answer.status)
    }
}
