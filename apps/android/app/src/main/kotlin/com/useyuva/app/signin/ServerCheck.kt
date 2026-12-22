package com.useyuva.app.signin

import com.useyuva.app.api.AppJson
import com.useyuva.app.api.Server
import com.useyuva.app.api.Transport
import com.useyuva.app.api.decodeOrNull
import java.io.IOException
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import okhttp3.Request

/** Finds out whether an address is a Yuva server this app can sign in to. */
class ServerCheck(private val transport: Transport) {
    @Serializable
    private class Version(
        val version: String,
        val signup: String,
        @SerialName("member_apps") val memberApps: MemberApps? = null,
    )

    @Serializable
    private class MemberApps(val api: Int)

    @Serializable
    private class Metadata(val issuer: String)

    suspend fun run(entered: String): Server {
        val origin = Server.originOf(entered)
        val asked = Server(origin)
        val version = get("/v1/version", Version.serializer(), asked)
        if (version.memberApps == null) throw SignInException(SignInError.AppsNotAccepted)
        val issuer = get("/.well-known/oauth-authorization-server", Metadata.serializer(), asked).issuer
        val issuerOrigin = try {
            Server.originOf(issuer)
        } catch (_: SignInException) {
            null
        }
        if (issuerOrigin != origin) throw SignInException(SignInError.OtherAddress(issuer))
        return Server(issuer)
    }

    private suspend fun <T> get(path: String, serializer: KSerializer<T>, server: Server): T {
        val request = Request.Builder().url(server.endpoint(path)).header("Accept", "application/json").build()
        val answer = try {
            transport.send(request)
        } catch (_: IOException) {
            throw SignInException(SignInError.Unreachable(server.name))
        }
        if (answer.status >= 500) throw SignInException(SignInError.Unreachable(server.name))
        return answer.takeIf { it.status == 200 }?.let { AppJson.decodeOrNull(serializer, it.body) }
            ?: throw SignInException(SignInError.NotYuva(server.name))
    }
}
