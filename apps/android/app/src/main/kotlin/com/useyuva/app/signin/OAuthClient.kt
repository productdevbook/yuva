package com.useyuva.app.signin

import com.useyuva.app.api.ApiException
import com.useyuva.app.api.AppJson
import com.useyuva.app.api.Server
import com.useyuva.app.api.Transport
import com.useyuva.app.api.decodeOrNull
import com.useyuva.app.session.Tokens
import java.net.URI
import java.net.URLDecoder
import java.time.Instant
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import okhttp3.FormBody
import okhttp3.Request
import okhttp3.RequestBody
import okio.BufferedSink

@Serializable
class OAuthFailure(
    val error: String,
    @SerialName("error_description") val description: String? = null,
) : Exception(error)

@Serializable
class Grant(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("expires_in") val expiresIn: Long,
    @SerialName("member_id") val memberId: String? = null,
) {
    fun tokens(now: Instant) = Tokens(accessToken, refreshToken, now.plusSeconds(expiresIn).toEpochMilli())
}

class OAuthClient(private val server: Server, private val transport: Transport) {
    fun authorizationUrl(pkce: Pkce, state: String, deviceName: String, workspaceId: String?): String = server.endpoint(
        "/oauth/authorize",
        buildMap {
            put("response_type", "code")
            put("client_id", CLIENT_ID)
            put("redirect_uri", REDIRECT)
            put("code_challenge", pkce.challenge)
            put("code_challenge_method", "S256")
            put("resource", server.issuer)
            put("state", state)
            put("device_name", deviceName)
            workspaceId?.let { put("workspace_id", it) }
        },
    ).toString()

    fun codeFrom(callback: String, state: String): String {
        val values = parameters(callback)
        if (values["state"] != state || values["iss"] != server.issuer) throw SignInException(SignInError.Failed)
        values["error"]?.let { error ->
            throw SignInException(
                if (error == "access_denied") SignInError.Denied
                else values["error_description"]?.let { SignInError.Refused(it) } ?: SignInError.Failed,
            )
        }
        return values["code"]?.takeIf { it.isNotEmpty() } ?: throw SignInException(SignInError.Failed)
    }

    suspend fun exchange(code: String, verifier: String): Grant = token(
        mapOf(
            "grant_type" to "authorization_code",
            "code" to code,
            "code_verifier" to verifier,
            "redirect_uri" to REDIRECT,
            "resource" to server.issuer,
        ),
    )

    suspend fun refresh(refreshToken: String): Grant = token(
        mapOf("grant_type" to "refresh_token", "refresh_token" to refreshToken, "resource" to server.issuer),
    )

    /** Revoking the refresh token ends the grant: this device is signed out on the server. */
    suspend fun revoke(refreshToken: String) {
        post("/oauth/revoke", mapOf("token" to refreshToken))
    }

    private suspend fun token(values: Map<String, String>): Grant =
        AppJson.decodeOrNull(Grant.serializer(), post("/oauth/token", values)) ?: throw ApiException.Unreadable(200)

    private suspend fun post(path: String, values: Map<String, String>): String {
        val form = FormBody.Builder().apply {
            (values + ("client_id" to CLIENT_ID)).forEach { (name, value) -> add(name, value) }
        }.build()
        val answer = transport.send(
            Request.Builder().url(server.endpoint(path)).header("Accept", "application/json").post(SentOnce(form)).build(),
        )
        if (answer.status == 200) return answer.body
        if (answer.status in 400..499) AppJson.decodeOrNull(OAuthFailure.serializer(), answer.body)?.let { throw it }
        throw ApiException.Unreadable(answer.status)
    }

    // OkHttp repeats a request by itself when a connection breaks. A code or a refresh token works once.
    private class SentOnce(private val body: RequestBody) : RequestBody() {
        override fun contentType() = body.contentType()
        override fun contentLength() = body.contentLength()
        override fun writeTo(sink: BufferedSink) = body.writeTo(sink)
        override fun isOneShot() = true
    }

    companion object {
        const val CLIENT_ID = "yuva_client_android"
        const val REDIRECT = "yuva://oauth/callback"

        fun parameters(address: String): Map<String, String> {
            val query = runCatching { URI(address).rawQuery }.getOrNull().orEmpty()
            return query.split("&").filter { it.isNotEmpty() }.associate {
                decode(it.substringBefore("=")) to decode(it.substringAfter("=", ""))
            }
        }

        private fun decode(text: String): String = runCatching { URLDecoder.decode(text, Charsets.UTF_8) }.getOrDefault("")
    }
}
