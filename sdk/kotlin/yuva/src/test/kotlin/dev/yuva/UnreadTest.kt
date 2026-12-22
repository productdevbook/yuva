package dev.yuva

import java.time.Instant
import java.util.Base64
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UnreadTest {
    private val server = FakeServer()
    private val store = MemoryStore()

    @After
    fun stop() = Foreground.left()

    private suspend fun until(condition: () -> Boolean) = withTimeout(10_000) { while (!condition()) delay(10) }

    private suspend fun YuvaClient.shows(count: Int) =
        withTimeout(10_000) { assertEquals(count, unread.messages.first { it == count }) }

    private suspend fun YuvaClient.settle() {
        delay(YuvaUnread.PAUSE * 2)
        unread.refresh()
    }

    private fun posts() = server.requests.count { it.method == "POST" }

    private fun saved(expiresIn: Long) =
        store.save(StoredSession(token = "saved", expiresAt = Instant.now().plusSeconds(expiresIn), visitorId = "v1"))

    @Test
    fun startAndIdentifyCount() = runBlocking {
        server.setUnread(2)
        val client = client(server, store) { IDENTITY_TOKEN }
        assertEquals(0, client.unread.messages.value)
        client.start()
        client.shows(2)
        server.setUnread(3)
        client.identify()
        client.shows(3)
    }

    @Test
    fun aFrameCountsAgain() = runBlocking {
        listOf("message.created", "conversation.created", "conversation.removed", "resync_required", "ready").forEach { type ->
            server.setUnread(0)
            val client = client(server, MemoryStore())
            client.start()
            client.settle()
            server.setUnread(1)
            client.handle("""{"type":"$type","conversation_id":"c1","data":{"id":"c1"}}""")
            client.shows(1)
        }
    }

    @Test
    fun membersReadingIsNoReasonToCount() = runBlocking {
        val client = client(server, store)
        client.start()
        client.settle()
        val calls = server.unreadCalls.size
        client.handle("""{"type":"read","data":{"conversation_id":"c1","read_at":"2026-01-01T00:00:00Z"}}""")
        delay(YuvaUnread.PAUSE * 2)
        assertEquals(calls, server.unreadCalls.size)
    }

    @Test
    fun readingCountsAgain() = runBlocking {
        server.setUnread(1)
        server.readReceipts = true
        val client = client(server, store)
        client.start()
        client.shows(1)
        server.setUnread(0)
        client.markRead("c1")
        client.shows(0)
    }

    @Test
    fun aBurstIsOneRequest() = runBlocking {
        val client = client(server, store)
        client.start()
        client.settle()
        val calls = server.unreadCalls.size
        repeat(20) { client.handle("""{"type":"message.created","data":{}}""") }
        delay(YuvaUnread.PAUSE * 3)
        assertEquals(calls + 1, server.unreadCalls.size)
    }

    @Test
    fun aRefreshDuringAnotherCountsOnceMore() = runBlocking {
        val client = client(server, store)
        client.start()
        client.settle()
        val calls = server.unreadCalls.size
        server.unreadDelay = 200
        server.setUnread(1)
        val first = async { client.unread.refresh() }
        until { server.unreadCalls.size == calls + 1 }
        server.setUnread(2)
        val others = List(2) { async { client.unread.refresh() } }
        first.await()
        others.forEach { it.await() }
        assertEquals(2, client.unread.messages.value)
        assertEquals(calls + 2, server.unreadCalls.size)
    }

    @Test
    fun withNothingStoredItAsksNothing() = runBlocking {
        Foreground.entered()
        val client = client(server, store)
        client.unread.refresh()
        assertEquals(0, client.unread.messages.value)
        assertTrue(server.requests.isEmpty() && server.unreadCalls.isEmpty())
        assertFalse(client.isRealtimeRunning)
    }

    @Test
    fun afterAPushItCountsWithTheStoredSession() = runBlocking {
        saved(3600)
        server.setUnread(4)
        val client = client(server, store)
        client.unread.refresh()
        assertEquals(4, client.unread.messages.value)
        assertEquals(listOf<String?>("saved"), server.unreadCalls)
        assertEquals(0, posts())
    }

    @Test
    fun anExpiredSessionIsResumedByItsVisitor() = runBlocking {
        saved(-10)
        server.setUnread(1)
        val client = client(server, store)
        client.unread.refresh()
        assertEquals(1, client.unread.messages.value)
        assertEquals(listOf<String?>("v1"), server.visitorIds)
    }

    @Test
    fun aRefusedSessionMakesNoVisitor() = runBlocking {
        saved(3600)
        server.refusedTokens = setOf("saved")
        val client = client(server, store)
        client.unread.refresh()
        assertEquals(0, client.unread.messages.value)
        assertEquals(0, posts())
    }

    @Test
    fun aFailureKeepsTheNumberAndAnOldServerLeavesZero() = runBlocking {
        server.setUnread(2)
        val client = client(server, store)
        client.start()
        client.unread.refresh()
        server.setUnread(0, status = 500)
        client.unread.refresh()
        assertEquals(2, client.unread.messages.value)
        server.offline = true
        client.unread.refresh()
        assertEquals(2, client.unread.messages.value)
        server.offline = false
        server.setUnread(0, status = 404)
        client.unread.refresh()
        assertEquals(0, client.unread.messages.value)
    }

    @Test
    fun signOutIsZeroAtOnceAndALateAnswerIsDropped() = runBlocking {
        server.setUnread(2)
        val client = client(server, store) { IDENTITY_TOKEN }
        client.start()
        client.unread.refresh()
        assertEquals(2, client.unread.messages.value)
        val calls = server.unreadCalls.size
        server.unreadDelay = 300
        val late = async { client.unread.refresh() }
        until { server.unreadCalls.size > calls }
        client.signOut()
        assertEquals(0, client.unread.messages.value)
        late.await()
        assertEquals(0, client.unread.messages.value)
        val after = server.unreadCalls.size
        client.unread.refresh()
        assertEquals(0, client.unread.messages.value)
        assertEquals(after, server.unreadCalls.size)
    }

    @Test
    fun anotherUserStartsAtZero() = runBlocking {
        server.setUnread(2)
        var identity = IDENTITY_TOKEN
        val client = client(server, store) { identity }
        client.start()
        client.unread.refresh()
        assertEquals(2, client.unread.messages.value)
        server.setUnread(0, status = 500)
        identity = "e30." + Base64.getUrlEncoder().encodeToString("""{"sub":"u2"}""".toByteArray()) + ".sig"
        client.identify()
        client.shows(0)
    }

    @Test
    fun theConnectionIsHeldInTheForegroundOnly() = runBlocking {
        val client = client(server, store)
        client.start()
        assertFalse(client.isRealtimeRunning)
        server.setUnread(5)
        Foreground.entered()
        assertTrue(client.isRealtimeRunning)
        client.shows(5)
        Foreground.left()
        assertFalse(client.isRealtimeRunning)
    }

    @Test
    fun signOutLetsTheConnectionGo() = runBlocking {
        Foreground.entered()
        val client = client(server, store)
        client.start()
        assertTrue(client.isRealtimeRunning)
        client.signOut()
        assertFalse(client.isRealtimeRunning)
    }

    @Test
    fun aReplacedClientLetsGoOfTheConnection() = runBlocking {
        Foreground.entered()
        val former = client(server, store)
        former.start()
        assertTrue(former.isRealtimeRunning)
        val next = client(server, store)
        assertFalse(former.isRealtimeRunning)
        next.start()
        assertTrue(next.isRealtimeRunning)
        assertFalse(former.isRealtimeRunning)
    }
}
