package dev.yuva

import dev.yuva.ui.ConversationsState
import dev.yuva.ui.ConversationsTab
import dev.yuva.ui.DeliveryState
import dev.yuva.ui.ThreadState
import dev.yuva.ui.errorMessage
import java.io.File
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private suspend fun until(condition: suspend () -> Boolean) = withTimeout(10_000) { while (!condition()) delay(20) }

private fun token(subject: String): String {
    val payload = Base64.getUrlEncoder().withoutPadding().encodeToString("""{"sub":"$subject"}""".toByteArray())
    return "e30.$payload.sig"
}

class OutboxTest {
    @get:Rule val folder = TemporaryFolder()

    private val server = FakeServer().apply { acceptsMessages = true }
    private val store = MemoryStore()
    private val executor = Executors.newSingleThreadExecutor()
    private val ui = executor.asCoroutineDispatcher()
    private val scope = CoroutineScope(SupervisorJob() + ui)

    private val directory: File get() = folder.root.resolve("yuva/pk/outbox")

    @After
    fun stop() {
        Foreground.left()
        scope.cancel()
        executor.shutdown()
    }

    private fun client(identity: (suspend () -> String?)? = null) =
        client(server, store, outbox = directory, identity = identity)

    private fun YuvaClient.makeNextPauseLong(lane: String = "") = synchronized(outboxQueue) { outboxQueue.attempts[lane] = 6 }

    private suspend fun states(client: YuvaClient, conversationId: String? = null) =
        client.outbox.pending(conversationId).map { it.state }

    private suspend fun untilPaused(client: YuvaClient, conversationId: String? = null) =
        until { states(client, conversationId).let { it.isNotEmpty() && it.all { state -> state == YuvaOutboxState.QUEUED } } }

    private suspend fun pausedOffline(client: YuvaClient, body: String = "hi"): YuvaOutboxMessage {
        client.start()
        server.refuse(503, "down")
        client.makeNextPauseLong()
        val message = client.outbox.send(body = body)
        until { server.attempts.isNotEmpty() }
        untilPaused(client)
        assertTrue(server.accepted.isEmpty())
        return message
    }

    private suspend fun refusal(block: suspend () -> Unit): YuvaException {
        try {
            block()
        } catch (error: YuvaException) {
            return error
        }
        throw AssertionError("expected a refusal")
    }

    @Test
    fun aMessageSentOfflineIsShownAfterReopeningAndRestartingAndSentOnce() = runBlocking {
        server.offline = true
        val first = client()
        val pdf = YuvaUpload("a.pdf", "application/pdf", "%PDF".toByteArray())
        val sent = first.outbox.send(body = "from the plane", attachments = listOf(pdf))
        withContext(ui) {
            val reopened = ThreadState(first, null, scope)
            reopened.load()
            assertEquals(listOf(sent.clientId), reopened.items.map { it.id })
            assertFalse(reopened.failed)
        }

        val restarted = client()
        val thread = ThreadState(restarted, null, scope)
        withContext(ui) {
            thread.load()
            val item = thread.items.single()
            assertEquals("from the plane", item.body)
            assertArrayEquals(pdf.data, item.uploads.single().data)
            assertTrue(item.state != DeliveryState.FAILED)
        }

        server.offline = false
        restarted.outbox.retry(sent.clientId)
        until { restarted.outbox.pending().isEmpty() && restarted.outboxQueue.delivery(sent.clientId) != null }
        assertEquals(listOf(sent.clientId), server.accepted.map { it.clientId })
        val (path, body) = server.uploads.last()
        assertEquals("/client/v1/conversations", path)
        assertTrue("filename=\"a.pdf\"" in body && "%PDF" in body)

        withContext(ui) {
            thread.syncOutbox()
            assertEquals("new1", thread.conversationId)
            assertEquals(listOf(DeliveryState.SENT), thread.items.map { it.state })
        }
        assertFalse(directory.exists())
    }

    @Test
    fun aLostAnswerIsRepeatedWithTheSameClientId() = runBlocking {
        val client = client()
        server.refuse(500, "internal")
        val sent = client.outbox.send("c1", "hi")
        until { client.outbox.pending("c1").isEmpty() }
        assertEquals(listOf(sent.clientId, sent.clientId), server.attempts.map { it.clientId })
        assertEquals(1, server.accepted.size)
    }

    @Test
    fun aTemporaryFailureStaysQueued() = runBlocking {
        for ((index, status) in listOf(408, 429, 500, 503).withIndex()) {
            // In a shared outbox the former client's worker may still be running and send this message too.
            val client = client(server, store, outbox = folder.root.resolve("$index"))
            client.makeNextPauseLong("c1")
            server.refuse(status, "later")
            val sent = client.outbox.send("c1", "$status")
            until { server.attempts.any { it.clientId == sent.clientId } }
            untilPaused(client, "c1")
            assertEquals(index, server.accepted.size)
            client.outbox.retry(sent.clientId)
            until { server.accepted.size == index + 1 && client.outbox.pending("c1").isEmpty() }
        }
    }

    @Test
    fun retryAfterHoldsUntilTheUserRetries() = runBlocking {
        val client = client()
        server.refuse(429, "rate_limited", retryAfter = "600")
        val sent = client.outbox.send(body = "hi")
        until { server.attempts.isNotEmpty() }
        untilPaused(client)

        client.flushOutbox()
        client.outbox.send(body = "second")
        delay(200)
        assertTrue(server.accepted.isEmpty())
        assertEquals(List(2) { YuvaOutboxState.QUEUED }, states(client))

        client.outbox.retry(sent.clientId)
        until { server.accepted.map { it.body } == listOf("hi", "second") }
    }

    private fun sessions() = synchronized(server) {
        server.requests.count { it.method == "POST" && it.path == "/client/v1/session" }
    }

    @Test
    fun anExpiredSessionIsRenewedOnce() = runBlocking {
        val client = client()
        client.start()
        server.refuse(401, "unauthenticated")
        val sent = client.outbox.send(body = "hi")
        until { server.accepted.size == 1 }
        assertEquals(sent.clientId, server.accepted.single().clientId)
        assertEquals("t2", server.accepted.single().bearer)
        assertEquals(2, sessions())

        client.makeNextPauseLong("c1")
        server.refuse(401, "unauthenticated")
        server.refuse(401, "unauthenticated")
        client.outbox.send("c1", "again")
        until { server.attempts.count { it.body == "again" } == 2 }
        untilPaused(client, "c1")
        assertEquals(3, sessions())
    }

    @Test
    fun aRefusedMessageWaitsForTheUser() = runBlocking {
        val client = client()
        server.refuse(403, "contact_blocked")
        val refused = client.outbox.send("c1", "refused")
        until { states(client, "c1") == listOf(YuvaOutboxState.FAILED) }
        val error = client.outbox.pending("c1").single().error
        assertEquals(403, error?.status)
        assertEquals("contact_blocked", error?.code)
        assertEquals("refused", error?.detail)

        client.outbox.send("c1", "next")
        until { server.accepted.map { it.body } == listOf("next") }
        client.flushOutbox()
        delay(200)
        assertEquals(listOf(YuvaOutboxState.FAILED), states(client, "c1"))
        withContext(ui) {
            val thread = ThreadState(client, "c1", scope)
            thread.syncOutbox()
            assertEquals(R.string.yuva_error_generic, thread.items.single().failure)
            thread.retry(refused.clientId)
        }
        until { server.accepted.map { it.body } == listOf("next", "refused") }

        server.refuse(400, "validation_failed")
        client.outbox.send("c1", "deleted")
        until { states(client, "c1") == listOf(YuvaOutboxState.FAILED) }
        withContext(ui) {
            val thread = ThreadState(client, "c1", scope)
            thread.syncOutbox()
            thread.discard(thread.items.single().id)
            assertTrue(thread.items.isEmpty())
        }
        assertFalse(directory.exists())
    }

    @Test
    fun laterMessagesJoinTheConversationOfTheFirstInOrder() = runBlocking {
        server.offline = true
        val client = client()
        val thread = ThreadState(client, null, scope)
        withContext(ui) {
            for (body in listOf("one", "two", "three")) assertNull(thread.send(body, emptyList()))
            assertEquals(listOf("one", "two", "three"), thread.items.map { it.body })
        }
        server.offline = false
        client.flushOutbox()
        until { server.accepted.size == 3 }
        assertEquals(listOf("one", "two", "three"), server.accepted.map { it.body })
        assertEquals(setOf("new1"), server.accepted.map { it.conversationId }.toSet())
        assertEquals(listOf("one"), server.attempts.filter { it.path == "/client/v1/conversations" }.map { it.body })

        withContext(ui) { assertNull(thread.send("four", emptyList())) }
        until { server.accepted.size == 4 }
        assertEquals("new1", server.accepted.last().conversationId)
    }

    @Test
    fun aMessageDeliveredBeforeTheThreadLooksStaysInIt() = runBlocking {
        val client = client()
        val thread = ThreadState(client, null, scope)
        val queued = client.outbox.send(body = "one")
        until { client.outboxQueue.delivery(queued.clientId) != null }

        withContext(ui) {
            thread.syncOutbox(queued)
            assertEquals(listOf("one"), thread.items.map { it.body })
            assertEquals(listOf(DeliveryState.SENT), thread.items.map { it.state })
            assertEquals("new1", thread.conversationId)
            assertNull(thread.send("two", emptyList()))
        }
        until { server.accepted.size == 2 }
        assertEquals("new1", server.accepted.last().conversationId)
    }

    @Test
    fun waitingMessagesAreSentAtEveryFlush() = runBlocking {
        val moments = listOf<suspend (YuvaClient) -> Unit>(
            { it.start() },
            { Foreground.entered() },
            { it.handle("""{"type":"ready","last_event_id":1}""") },
            { client -> withContext(ui) { ThreadState(client, "c1", scope).load() } },
        )
        moments.forEachIndexed { index, moment ->
            val client = client()
            client.start()
            client.makeNextPauseLong()
            server.refuse(503, "down")
            client.outbox.send(body = "$index")
            until { server.attempts.any { it.body == "$index" } }
            untilPaused(client)
            assertEquals(index, server.accepted.size)
            moment(client)
            until { server.accepted.size == index + 1 && client.outbox.pending().isEmpty() }
        }
    }

    @Test
    fun theFilesAreKeptPerChannelAndOutsideBackups() = runBlocking {
        server.offline = true
        client().outbox.send(body = "hi")
        assertTrue(directory.resolve("outbox.json").exists())
        assertTrue(OutboxStore(folder.root.resolve("yuva/other/outbox")).read().isEmpty)
        val source = File("src/main/kotlin/dev/yuva/YuvaClient.kt").readText()
        assertTrue("""File(it.noBackupFilesDir, "yuva/${'$'}{configuration.channelKey}/outbox")""" in source)
    }

    @Test
    fun aFullOutboxRefuses() = runBlocking {
        server.offline = true
        val client = client()
        repeat(50) { client.outbox.send(body = "$it") }
        val full = refusal { client.outbox.send(body = "one more") }
        assertEquals("outbox_full", full.code)
        assertEquals("too many messages are waiting to be sent", full.detail)
        assertEquals(R.string.yuva_error_outbox_full, errorMessage(full))
        assertEquals(50, client.outbox.pending().size)

        val large = OutboxStore(folder.root.resolve("large"))
        fun entry(bytes: Long) = OutboxEntry(
            clientId = "$bytes",
            body = "",
            files = listOf(OutboxEntry.StoredFile("a", "video/mp4", bytes)),
            createdAt = Instant.now(),
        )
        large.add(entry(OutboxStore.MAX_BYTES), emptyList(), null)
        assertEquals("outbox_full", refusal { large.add(entry(1), emptyList(), null) }.code)
    }

    @Test
    fun aStoredFileThatIsGoneFailsTheMessage() = runBlocking {
        val client = client()
        client.makeNextPauseLong("c1")
        server.refuse(503, "down")
        val sent = client.outbox.send("c1", "", listOf(YuvaUpload("a.pdf", "application/pdf", ByteArray(4))))
        until { server.attempts.isNotEmpty() }
        untilPaused(client, "c1")
        assertTrue(directory.resolve(sent.clientId).resolve("0").delete())
        client.outbox.retry(sent.clientId)
        until { states(client, "c1") == listOf(YuvaOutboxState.FAILED) }
        assertEquals("attachment_unreadable", client.outbox.pending("c1").single().error?.code)
    }

    @Test
    fun draftsAreKeptPerConversationForThirtyDays() = runBlocking {
        val client = client()
        client.outbox.setDraft(text = "new")
        client.outbox.setDraft("c1", "reply")
        assertEquals("new", client().outbox.draft())
        assertEquals("reply", client().outbox.draft("c1"))
        withContext(ui) {
            val thread = ThreadState(client(), "c1", scope)
            thread.restoreDraft()
            assertEquals("reply", thread.text)
        }

        val old = OutboxDraft("reply", Instant.now().minus(Duration.ofDays(31)))
        OutboxStore(directory).update(null) { it.copy(drafts = it.drafts + ("c1" to old)) }
        assertNull(client.outbox.draft("c1"))
        assertEquals("new", client.outbox.draft())
        client.outbox.setDraft(text = " ")
        assertFalse(directory.exists())
    }

    @Test
    fun signOutDeletesEverythingAndALateDraftIsNotKept() = runBlocking {
        val client = client()
        pausedOffline(client)
        client.outbox.setDraft(text = "half")
        val thread = ThreadState(client, null, scope)
        withContext(ui) { thread.restoreDraft() }
        assertEquals("half", thread.text)

        client.signOut()
        withContext(ui) { thread.keepDraft("half typed", now = true) }
        delay(100)

        assertTrue(client.outbox.pending().isEmpty())
        assertNull(client.outbox.draft())
        assertFalse(directory.exists())
        client.start()
        delay(200)
        assertTrue(server.accepted.isEmpty())
    }

    @Test
    fun anotherUserNeverSeesOrSendsThem() = runBlocking {
        var identity = token("u1")
        val client = client { identity }
        pausedOffline(client, "from u1")
        client.outbox.setDraft("c1", "u1's")

        identity = token("u2")
        server.offline = true
        runCatching { client.identify() }
        assertTrue(client.outbox.pending().isEmpty())
        assertNull(client.outbox.draft("c1"))

        client.outbox.send(body = "from u2")
        server.offline = false
        client.flushOutbox()
        until { server.accepted.isNotEmpty() }
        assertEquals(listOf("from u2"), server.accepted.map { it.body })
        assertEquals("t2", server.accepted.single().bearer)
    }

    @Test
    fun aSignedOutClientLeavesTheNextUsersMessages() = runBlocking {
        val former = client { token("u1") }
        former.start()
        former.signOut()
        val current = client { token("u2") }
        pausedOffline(current, "from u2")

        former.outboxQueue.flush()
        delay(200)

        assertEquals(1, current.outbox.pending().size)
        assertTrue(server.accepted.isEmpty())
    }

    @Test
    fun anotherUsersDraftLeavesTheComposer() = runBlocking {
        for (typed in listOf("", "!")) {
            server.offline = false
            val former = client { token("u1") }
            former.start()
            former.outbox.setDraft(text = "u1's secret")

            val current = client { token("u2") }
            withContext(ui) {
                val thread = ThreadState(current, null, scope)
                thread.restoreDraft()
                assertEquals("u1's secret", thread.text)
                thread.text += typed
                server.offline = true
                thread.load()
                assertEquals("", thread.text)
            }
            assertNull(current.outbox.draft())
        }
    }

    @Test
    fun aDraftClearedWhileTheThreadIsOpenLeavesTheComposer() = runBlocking {
        var identity = token("u1")
        val client = client { identity }
        client.start()
        client.outbox.setDraft("c1", "half")
        val thread = ThreadState(client, "c1", scope)
        withContext(ui) { thread.restoreDraft() }
        assertEquals("half", thread.text)
        scope.launch { thread.listen() }
        withContext(ui) { }

        identity = token("u2")
        client.identify()
        until { thread.text.isEmpty() }
    }

    @Test
    fun anAnonymousUserWhoSignsInKeepsThem() = runBlocking {
        var identity: String? = null
        val client = client { identity }
        val sent = pausedOffline(client)
        client.outbox.setDraft("c1", "draft")

        identity = token("u1")
        client.identify()
        until { server.accepted.map { it.clientId } == listOf(sent.clientId) }
        assertEquals("t2", server.accepted.single().bearer)
        assertEquals("draft", client.outbox.draft("c1"))
    }

    @Test
    fun aRemovedConversationTakesItsOwn() = runBlocking {
        server.offline = true
        val client = client()
        for (id in listOf("c1", "c2")) {
            client.outbox.send(id, "hi")
            client.outbox.setDraft(id, "draft")
        }
        client.handle("""{"type":"conversation.removed","data":{"id":"c1"}}""")
        assertTrue(client.outbox.pending("c1").isEmpty())
        assertNull(client.outbox.draft("c1"))
        assertEquals(1, client.outbox.pending("c2").size)
        assertEquals("draft", client.outbox.draft("c2"))
    }

    @Test
    fun aMergedConversationHandsItsOwnOver() = runBlocking {
        val client = client()
        server.refuse(403, "contact_blocked")
        server.refuse(429, "rate_limited", retryAfter = "600")
        client.outbox.send("c2", "refused")
        client.outbox.send("c2", "waiting", listOf(YuvaUpload("a.pdf", "application/pdf", "%PDF".toByteArray())))
        until { states(client, "c2") == listOf(YuvaOutboxState.FAILED, YuvaOutboxState.QUEUED) && server.attempts.size == 2 }
        client.outbox.setDraft("c2", "draft")

        client.handle("""{"type":"conversation.removed","data":{"id":"c2","merged_into_id":"c1"}}""")
        assertTrue(client.outbox.pending("c2").isEmpty())
        assertNull(client.outbox.draft("c2"))
        assertEquals("draft", client.outbox.draft("c1"))
        until { server.accepted.map { it.body } == listOf("waiting") }
        assertEquals("c1", server.accepted.single().conversationId)
        assertTrue("%PDF" in server.uploads.last().second)
        until { client.outbox.pending("c1").map { it.body } == listOf("refused") }
        assertEquals(listOf(YuvaOutboxState.FAILED), states(client, "c1"))
    }

    @Test
    fun changesAreEvents() = runBlocking {
        val client = client()
        val received = async(start = CoroutineStart.UNDISPATCHED) {
            withTimeout(5000) { client.events().first { it is YuvaEvent.OutboxChanged } }
        }
        client.outbox.send("c1", "hi")
        assertEquals(YuvaEvent.OutboxChanged("c1"), received.await())
    }

    @Test
    fun aRefusedFileIsNotStored() = runBlocking {
        val client = client(server, store, maxAttachmentSize = 10, outbox = directory)
        val error = refusal { client.outbox.send("c1", "", listOf(YuvaUpload("a.pdf", "application/pdf", ByteArray(11)))) }
        assertEquals("attachment_too_large", error.code)
        assertFalse(directory.exists())
    }

    @Test
    fun theListShowsWhatWaits() = runBlocking {
        server.offline = true
        val client = client()
        client.outbox.send(body = "first")
        client.outbox.send("c1", "reply")
        withContext(ui) {
            val offline = ConversationsState(client)
            offline.load()
            assertTrue(offline.failed)
            val rows = offline.rows(ConversationsTab.MESSAGES)
            assertEquals(listOf("c1", ""), rows.map { it.id })
            assertEquals(listOf("reply", "first"), rows.map { offline.waiting(it)?.text })
            assertEquals(listOf(false, false), rows.map { offline.waiting(it)?.failed })
        }

        repeat(2) { server.refuse(400, "validation_failed") }
        server.offline = false
        client.flushOutbox()
        until { (states(client) + states(client, "c1")).all { it == YuvaOutboxState.FAILED } }
        withContext(ui) {
            val online = ConversationsState(client)
            online.load()
            val row = online.rows(ConversationsTab.MESSAGES).single()
            assertEquals("", row.id)
            assertEquals(true, online.waiting(row)?.failed)
        }
    }

    @Test
    fun everyLocaleHasEveryOutboxString() {
        val files = File("src/main/res").listFiles { file -> file.name.startsWith("values") }.orEmpty()
            .map { File(it, "strings.xml") }.filter { it.exists() }
        assertEquals(47, files.size)
        val names = listOf("yuva_thread_waiting", "yuva_thread_not_sent", "yuva_thread_delete", "yuva_error_outbox_full")
        files.forEach { file ->
            val text = file.readText()
            names.forEach { if ("name=\"$it\"" !in text) fail("${file.path} $it") }
        }
    }
}
