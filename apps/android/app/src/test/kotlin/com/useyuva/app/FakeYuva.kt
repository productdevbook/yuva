package com.useyuva.app

import com.useyuva.app.api.Answer
import com.useyuva.app.api.Transport
import com.useyuva.app.session.Clock
import com.useyuva.app.session.SecretStore
import com.useyuva.app.session.SecretStoreException
import com.useyuva.app.signin.OAuthClient
import com.useyuva.app.signin.Pkce
import java.io.IOException
import java.net.SocketException
import java.net.UnknownHostException
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import kotlin.time.Duration
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeout
import okhttp3.Request
import okio.Buffer

/** A Yuva server as the app sees it: sign-in, one-time refresh tokens with the 60-second repeat, /v1/me and sign-out. */
class FakeYuva(private val issuer: String = "https://support.example.com") : Transport {
    class Member(val workspace: String, val id: String, val name: String, val unread: Int = 0)

    private class Grant(val member: Member, var access: String, var refresh: String) {
        val used = mutableMapOf<String, String>()
    }

    private class Sent(val path: String, val form: Map<String, String>)

    private val sent = mutableListOf<Sent>()
    private val grants = mutableListOf<Grant>()
    private var issued = 0
    private var code: Pair<String, Member>? = null

    @Volatile var members = listOf(Member("w1", "m1", "Acme", unread = 3), Member("w2", "m2", "Globex"))
    @Volatile var versionBody = """{"version":"0.8.0","signup":"invite","member_apps":{"api":1,"push":false}}"""
    @Volatile var metadataIssuer = issuer
    @Volatile var offline = false
    @Volatile var lostRefreshAnswers = 0

    /** How many requests find no connection after an answer got lost. */
    @Volatile var refusedAfterLoss = 0
    @Volatile private var refused = 0
    @Volatile var refreshStatus = 200
    @Volatile var appsOff = false
    @Volatile var meProblem: Pair<Int, String>? = null
    @Volatile var refreshDelay = Duration.ZERO
    @Volatile var meDelay = Duration.ZERO

    val liveGrants: Int @Synchronized get() = grants.size

    @Synchronized fun count(path: String): Int = sent.count { it.path == path }

    @Synchronized fun forms(path: String): List<Map<String, String>> = sent.filter { it.path == path }.map { it.form }

    @Synchronized fun expireAccess() = grants.forEachIndexed { index, grant -> grant.access = "expired-$index" }

    @Synchronized fun endGrants(member: String) {
        grants.removeAll { it.member.id == member }
    }

    /** What the server's page does when the person allows the app. */
    @Synchronized fun approve(url: String, member: String = "m1"): String {
        val query = OAuthClient.parameters(url)
        code = query.getValue("code_challenge") to members.first { it.id == member }
        return "yuva://oauth/callback?code=c1&state=${query["state"]}&iss=$issuer"
    }

    override suspend fun send(request: Request): Answer {
        if (offline) throw UnknownHostException("offline")
        if (refused > 0) {
            refused--
            throw UnknownHostException("offline")
        }
        val form = Buffer().also { request.body?.writeTo(it) }.readUtf8()
        val path = request.url.encodedPath
        val values = OAuthClient.parameters("form:/?$form")
        synchronized(this) { sent += Sent(path, values) }
        return when (path) {
            "/v1/version" -> Answer(200, versionBody)
            "/.well-known/oauth-authorization-server" -> Answer(200, """{"issuer":"$metadataIssuer"}""")
            "/oauth/token" -> {
                delay(refreshDelay)
                token(values)
            }
            "/oauth/revoke" -> {
                synchronized(this) { grants.removeAll { it.refresh == values["token"] || values["token"] in it.used } }
                Answer(200, "")
            }
            "/v1/me" -> me(request.header("Authorization")).also { delay(meDelay) }
            else -> Answer(404, "<html>")
        }
    }

    @Synchronized private fun token(form: Map<String, String>): Answer {
        if (appsOff) {
            return Answer(400, """{"error":"invalid_client","error_description":"member apps are turned off on this server"}""")
        }
        if (form["grant_type"] == "authorization_code") {
            val (challenge, member) = code ?: return Answer(400, """{"error":"invalid_grant"}""")
            if (form["code"] != "c1" || Pkce(form.getValue("code_verifier")).challenge != challenge) {
                return Answer(400, """{"error":"invalid_grant"}""")
            }
            code = null
            issued++
            return answer(Grant(member, "at$issued", "rt$issued").also { grants += it })
        }
        if (refreshStatus != 200) return Answer(refreshStatus, "")
        val old = form.getValue("refresh_token")
        val grant = grants.firstOrNull { it.refresh == old || it.used[old] == it.refresh }
        if (grant == null) {
            grants.removeAll { old in it.used }
            return Answer(400, """{"error":"invalid_grant","error_description":"the refresh token is not valid"}""")
        }
        issued++
        grant.used[grant.refresh] = ""
        grant.access = "at$issued"
        grant.refresh = "rt$issued"
        grant.used[old] = grant.refresh
        if (lostRefreshAnswers > 0) {
            lostRefreshAnswers--
            refused = refusedAfterLoss
            throw SocketException("connection reset")
        }
        return answer(grant)
    }

    @Synchronized private fun me(authorization: String?): Answer {
        if (grants.none { "Bearer ${it.access}" == authorization }) {
            return Answer(401, """{"status":401,"code":"token_expired","detail":"the access token has expired; refresh it"}""")
        }
        meProblem?.let { (status, code) -> return Answer(status, """{"status":$status,"code":"$code","detail":"no"}""") }
        val memberships = members.joinToString(",") {
            """{"workspace":{"id":"${it.workspace}","name":"${it.name}"},"member_id":"${it.id}","role":"auditor","unread":${it.unread}}"""
        }
        return Answer(200, """{"person":{"id":"p1","email":"ada@example.com","name":"Ada"},"memberships":[$memberships]}""")
    }

    private fun answer(grant: Grant) = Answer(
        200,
        """{"access_token":"${grant.access}","token_type":"Bearer","expires_in":3600,"refresh_token":"${grant.refresh}",""" +
            """"scope":"","workspace_id":"${grant.member.workspace}","member_id":"${grant.member.id}"}""",
    )
}

class MemoryStore : SecretStore {
    private val items = ConcurrentHashMap<String, ByteArray>()

    /** Fails the next writes, as a full disk does. */
    @Volatile var refusedWrites = 0

    override fun read(key: String): ByteArray? = items[key]

    @Synchronized override fun write(key: String, data: ByteArray) {
        if (refusedWrites > 0) {
            refusedWrites--
            throw SecretStoreException("no space", IOException())
        }
        items[key] = data
    }

    override fun delete(key: String) {
        items.remove(key)
    }

    override fun keys(): List<String> = items.keys.toList()
}

class TestClock {
    @Volatile var now: Instant = Instant.ofEpochSecond(1_800_000_000)
        private set

    fun advance(seconds: Long) {
        now = now.plusSeconds(seconds)
    }

    val session = Clock(now = { now }, pause = { now = now.plusMillis(it.inWholeMilliseconds) })
}

suspend fun until(condition: suspend () -> Boolean) = withTimeout(10_000) { while (!condition()) delay(5) }
