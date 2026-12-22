package com.useyuva.app.session

import com.useyuva.app.FakeYuva
import com.useyuva.app.MemoryStore
import com.useyuva.app.TestClock
import com.useyuva.app.api.ApiException
import com.useyuva.app.api.Me
import com.useyuva.app.api.Server
import com.useyuva.app.signin.OAuthClient
import com.useyuva.app.signin.Pkce
import com.useyuva.app.until
import java.io.IOException
import java.net.UnknownHostException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionTest {
    private val issuer = "https://support.example.com"
    private val yuva = FakeYuva(issuer)
    private val store = MemoryStore()
    private val clock = TestClock()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    @After
    fun stop() = scope.cancel()

    private fun session() = Session(
        "a", Server(issuer), yuva, store, Revocations(MemoryStore()), clock.session, BackgroundTime.None, scope,
    )

    private suspend fun signedIn(): Session {
        val oauth = OAuthClient(Server(issuer), yuva)
        val pkce = Pkce()
        val callback = yuva.approve(oauth.authorizationUrl(pkce, "s", "Pixel", null))
        val grant = oauth.exchange(oauth.codeFrom(callback, "s"), pkce.verifier)
        store.set(Tokens.serializer(), "a", grant.tokens(clock.now))
        return session()
    }

    private fun saved(): String? = store.value(Tokens.serializer(), "a")?.refresh

    private fun refreshes() =
        yuva.forms("/oauth/token").filter { it["grant_type"] == "refresh_token" }.map { it["refresh_token"] }

    private suspend inline fun <reified T : Throwable> failure(crossinline work: suspend () -> Unit): T {
        try {
            work()
        } catch (error: Throwable) {
            if (error is T) return error
            throw error
        }
        throw AssertionError("expected ${T::class.simpleName}")
    }

    @Test
    fun requestsAtOnceShareOneRefresh() = runBlocking {
        val session = signedIn()
        yuva.expireAccess()
        val answer = yuva.hold("/oauth/token")
        val requests = List(8) { async(Dispatchers.Default) { session.send(Me.request) } }
        until { yuva.count("/v1/me") == 8 }
        answer.open()
        requests.awaitAll()
        assertEquals(listOf("rt1"), refreshes())
        assertEquals("rt2", saved())
    }

    @Test
    fun refreshesBeforeTheTokenExpires() = runBlocking {
        val session = signedIn()
        session.send(Me.request)
        assertTrue(refreshes().isEmpty())
        clock.advance(3550)
        session.send(Me.request)
        assertEquals(listOf("rt1"), refreshes())
        assertEquals(2, yuva.count("/v1/me"))
    }

    @Test
    fun aLostAnswerIsAskedForAgainWithTheSameToken() = runBlocking {
        val session = signedIn()
        yuva.expireAccess()
        yuva.lostRefreshAnswers = 2
        session.send(Me.request)
        assertEquals(listOf("rt1", "rt1", "rt1"), refreshes())
        assertEquals("rt4", saved())
        assertEquals(1, yuva.liveGrants)
    }

    @Test
    fun aLostAnswerIsAskedForAgainWhenTheConnectionIsBack() = runBlocking {
        val session = signedIn()
        yuva.expireAccess()
        yuva.lostRefreshAnswers = 1
        yuva.refusedAfterLoss = 6
        session.send(Me.request)
        assertEquals(listOf("rt1", "rt1"), refreshes())
        assertEquals("rt3", saved())
    }

    @Test
    fun aLostAnswerIsNotAskedForAfterTheServersMinute() = runBlocking {
        val session = signedIn()
        yuva.expireAccess()
        yuva.lostRefreshAnswers = 1
        yuva.refusedAfterLoss = Int.MAX_VALUE
        val start = clock.now
        failure<UnknownHostException> { session.send(Me.request) }
        assertTrue(clock.now <= start.plusSeconds(40))
        assertEquals("rt1", saved())
    }

    @Test
    fun aRestartAfterALostAnswerStillSignsIn() = runBlocking {
        val first = signedIn()
        yuva.expireAccess()
        yuva.lostRefreshAnswers = 3
        failure<IOException> { first.send(Me.request) }
        assertEquals("rt1", saved())
        session().send(Me.request)
        assertEquals(1, yuva.liveGrants)
    }

    @Test
    fun aScreenThatGoesAwayDoesNotStopTheRefresh() = runBlocking {
        val session = signedIn()
        yuva.expireAccess()
        val answer = yuva.hold("/oauth/token")
        val screen = launch(Dispatchers.Default) { session.send(Me.request) }
        answer.reached()
        screen.cancelAndJoin()
        answer.open()
        session.send(Me.request)
        assertEquals(listOf("rt1"), refreshes())
        assertEquals("rt2", saved())
    }

    @Test
    fun serverErrorsKeepTheSession() = runBlocking {
        val session = signedIn()
        yuva.expireAccess()
        yuva.refreshStatus = 503
        assertEquals(503, failure<ApiException.Unreadable> { session.send(Me.request) }.status)
        assertEquals("rt1", saved())
        yuva.refreshStatus = 200
        session.send(Me.request)
        Unit
    }

    @Test
    fun offlineIsNotRetried() = runBlocking {
        val session = signedIn()
        clock.advance(4000)
        yuva.offline = true
        failure<UnknownHostException> { session.send(Me.request) }
        assertEquals("rt1", saved())
    }

    @Test
    fun aRevokedGrantDeletesTheTokens() = runBlocking {
        val session = signedIn()
        yuva.endGrants("m1")
        failure<SessionException.SignedOut> { session.send(Me.request) }
        assertNull(saved())
        failure<SessionException.SignedOut> { session.send(Me.request) }
        assertEquals(1, refreshes().size)
    }

    @Test
    fun appsTurnedOffKeepTheTokens() = runBlocking {
        val session = signedIn()
        yuva.expireAccess()
        yuva.appsOff = true
        assertEquals("member apps are turned off on this server", failure<SessionException.Refused> { session.send(Me.request) }.detail)
        assertNotNull(saved())
    }

    @Test
    fun tokensThatWereNotSavedAreSavedAgainBeforeTheyAreUsed() = runBlocking {
        val session = signedIn()
        yuva.expireAccess()
        store.refusedWrites = 1
        session.send(Me.request)
        assertEquals("rt2", saved())
    }

    @Test
    fun tokensThatCannotBeSavedAreNotUsed() = runBlocking {
        val session = signedIn()
        yuva.expireAccess()
        store.refusedWrites = 3
        failure<SecretStoreException> { session.send(Me.request) }
        assertEquals(1, yuva.count("/v1/me"))
        assertEquals("rt1", saved())
        session.send(Me.request)
        assertEquals(listOf("rt1"), refreshes())
        assertEquals("rt2", saved())
    }

    @Test
    fun closingWaitsForTheRefreshAndReturnsItsToken() = runBlocking {
        val session = signedIn()
        yuva.expireAccess()
        val answer = yuva.hold("/oauth/token")
        val request = async(Dispatchers.Default) { runCatching { session.send(Me.request) } }
        answer.reached()
        val closing = async(start = CoroutineStart.UNDISPATCHED) { session.close(isNoted = false) }
        answer.open()
        assertEquals("rt2", closing.await()?.revocation?.refresh)
        request.await()
        assertNull(saved())
    }
}
