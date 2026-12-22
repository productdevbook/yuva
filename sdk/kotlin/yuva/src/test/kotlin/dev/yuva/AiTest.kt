package dev.yuva

import dev.yuva.ui.DeliveryState
import dev.yuva.ui.ThreadItem
import dev.yuva.ui.ThreadState
import dev.yuva.ui.privacyPage
import dev.yuva.ui.spokenName
import dev.yuva.ui.threadRows
import java.io.File
import java.time.Instant
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private const val PERSON = "I'd like to talk to a person."

private suspend fun until(condition: suspend () -> Boolean) = withTimeout(10_000) { while (!condition()) delay(20) }

class AiTest {
    @get:Rule val folder = TemporaryFolder()

    private val answers = ""","ai":{"name":"Luna","now":true,"ask_consent":false,"privacy_url":"https://acme.test/privacy"}"""
    private val asks = ""","ai":{"name":"Luna","now":true,"ask_consent":true}"""
    private val server = FakeServer().apply { acceptsMessages = true }
    private val executor = Executors.newSingleThreadExecutor()
    private val ui = executor.asCoroutineDispatcher()
    private val scope = CoroutineScope(SupervisorJob() + ui)

    @After
    fun stop() {
        scope.cancel()
        executor.shutdown()
    }

    private fun client() = client(server, MemoryStore(), outbox = folder.root.resolve("outbox"))

    private fun conversation(extra: String = "") =
        """{"id":"c1","kind":"conversation","subject":"","status":"open","created_at":"2026-01-01T00:00:00Z"$extra}"""

    private inline fun <reified T> decode(json: String): T = YuvaClient.json.decodeFromString(json)

    private fun inbox(extra: String): YuvaInbox = decode("""{"id":"i1","name":"Acme"$extra}""")

    private fun Posted.has(flag: String) =
        YuvaClient.json.parseToJsonElement(text).jsonObject[flag] == JsonPrimitive(true)

    private suspend fun started(client: YuvaClient): ThreadState {
        server.reply("GET /client/v1/conversations/c1", 200, conversation(""","ai_handling":true"""))
        return ThreadState(client, "c1", scope).also { it.load() }
    }

    @Test
    fun decodesTheAgent() {
        val ai = inbox(answers).ai!!
        assertEquals(YuvaInboxAi("Luna", now = true, askConsent = false, privacyUrl = "https://acme.test/privacy"), ai)
        assertEquals("https://acme.test/privacy", ai.privacyPage)
        assertTrue(decode<YuvaConversation>(conversation(""","ai_handling":true""")).aiHandling)
        assertTrue(decode<YuvaMessageAuthor>("""{"type":"bot","ai":true,"name":"Luna"}""").ai)
    }

    @Test
    fun anOlderServerAndBrokenValuesDecode() {
        assertNull(inbox("").ai)
        assertNull(inbox(""","ai":null""").ai)
        assertFalse(inbox(""","ai":{"now":"later"}""").ai!!.now)
        assertNull(inbox(""","ai":{"now":true,"privacy_url":"javascript:alert(1)"}""").ai!!.privacyPage)
        assertFalse(decode<YuvaConversation>(conversation()).aiHandling)
        assertFalse(decode<YuvaMessageAuthor>("""{"type":"bot","name":"Luna"}""").ai)
    }

    @Test
    fun theLabelIsSpokenWithTheName() {
        assertEquals("Luna (AI)", spokenName(YuvaMessageAuthor(YuvaAuthorType.BOT, "Luna", ai = true), "AI"))
        assertEquals("AI", spokenName(YuvaMessageAuthor(YuvaAuthorType.BOT, ai = true), "AI"))
        assertEquals("Luna", spokenName(YuvaMessageAuthor(YuvaAuthorType.BOT, "Luna"), "AI"))
    }

    @Test
    fun theAgentAndABotOfTheSameNameAreTwoGroups() {
        val at = Instant.parse("2026-01-01T10:00:00Z")
        val items = listOf(true, false).map { ai ->
            val author = YuvaMessageAuthor(YuvaAuthorType.BOT, "Luna", ai = ai)
            ThreadItem.of(YuvaMessage("m$ai", "c1", YuvaDirection.OUT, author, "hi", createdAt = at))
        }
        assertEquals(listOf(true, true), threadRows(items).map { it.first })
    }

    @Test
    fun theClientSendsBooleansAndMultipartFields() = runBlocking {
        val client = client()
        client.startConversation("hi", aiConsent = true)
        server.attempts.last().let { assertTrue(it.has("ai_consent") && !it.has("ask_person")) }
        client.askPerson("c1", PERSON)
        server.attempts.last().let {
            assertTrue(it.has("ask_person") && !it.has("ai_consent"))
            assertEquals(PERSON, it.body)
        }
        client.sendMessage("c1", "hi")
        server.attempts.last().let { assertFalse(it.has("ask_person") || it.has("ai_consent")) }

        val file = YuvaUpload("a.txt", "text/plain", "a".toByteArray())
        client.sendMessage("c1", "hi", listOf(file), askPerson = true, aiConsent = true)
        val text = server.attempts.last().text
        listOf("ask_person", "ai_consent").forEach { name ->
            assertEquals("true", text.substringAfter("name=\"$name\"").substringAfter("\r\n\r\n").substringBefore("\r\n"))
        }
    }

    @Test
    fun theOutboxKeepsBothForLater() = runBlocking {
        val client = client()
        client.start()
        server.refuse(400, "validation_failed")
        val sent = client.outbox.send("c1", "a person, please", askPerson = true, aiConsent = true)
        assertTrue(sent.askPerson)
        until { client.outbox.pending("c1").firstOrNull()?.state == YuvaOutboxState.FAILED }
        assertTrue(client.outbox.pending("c1").single().askPerson)
        client.outbox.retry(sent.clientId)
        until { server.attempts.size == 2 }
        server.attempts.last().let { assertTrue(it.has("ask_person") && it.has("ai_consent")) }
    }

    @Test
    fun theLineStandsBeforeTheFirstMessageOnly() = runBlocking {
        server.inboxExtra = answers
        withContext(ui) {
            val thread = ThreadState(client(), null, scope)
            assertNull(thread.aiIntro)
            thread.load()
            assertEquals(false, thread.aiIntro?.askConsent)
            assertNull(thread.send("hi", emptyList()))
            assertNull(thread.aiIntro)
        }
        until { server.attempts.size == 1 }
        server.attempts.single().let { assertFalse(it.has("ask_person") || it.has("ai_consent")) }
    }

    @Test
    fun outsideItsHoursThereIsNoLine() = runBlocking {
        server.inboxExtra = ""","ai":{"name":"Luna","now":false,"ask_consent":true}"""
        val thread = ThreadState(client(), null, scope)
        withContext(ui) { thread.load() }
        assertNull(thread.aiIntro)
    }

    @Test
    fun theChoiceGoesWithTheFirstMessageOnly() = runBlocking {
        server.inboxExtra = asks
        val client = client()
        listOf(
            Triple(AiChoice.AGENT, "ai_consent", "ask_person"),
            Triple(AiChoice.PERSON, "ask_person", "ai_consent"),
        ).forEach { (choice, flag, other) ->
            val before = server.attempts.size
            withContext(ui) {
                val thread = ThreadState(client, null, scope)
                thread.load()
                thread.choose(choice)
                ThreadState(client, null, scope).choose(AiChoice.entries.first { it != choice })
                thread.load()
                assertEquals(choice, thread.aiChoice)
                assertNull(thread.send("hi", emptyList()))
                until {
                    thread.syncOutbox()
                    thread.conversationId != null
                }
                server.attempts.last().let { assertTrue(it.has(flag) && !it.has(other)) }
                assertNull(thread.aiChoice)

                assertNull(thread.send("more", emptyList()))
                until { server.attempts.size == before + 2 }
                server.attempts.last().let { assertFalse(it.has(flag) || it.has(other)) }
            }
        }
    }

    @Test
    fun aMessageWithoutAChoiceIsSentWithoutOne() = runBlocking {
        server.inboxExtra = asks
        withContext(ui) {
            val thread = ThreadState(client(), null, scope)
            thread.load()
            assertEquals(true, thread.aiIntro?.askConsent)
            assertNull(thread.send("hi", emptyList()))
        }
        until { server.attempts.size == 1 }
        server.attempts.single().let { assertFalse(it.has("ask_person") || it.has("ai_consent")) }
    }

    @Test
    fun aChoiceInOneComposerIsNotSentFromAnother() = runBlocking {
        server.inboxExtra = asks
        val client = client()
        withContext(ui) {
            val thread = ThreadState(client, null, scope)
            thread.load()
            ThreadState(client, null, scope).run {
                load()
                choose(AiChoice.AGENT)
            }
            assertNull(thread.aiChoice)
            assertNull(thread.send("hi", emptyList()))
        }
        until { server.attempts.size == 1 }
        server.attempts.single().let { assertFalse(it.has("ask_person") || it.has("ai_consent")) }
    }

    @Test
    fun signingOutForgetsTheChoice() = runBlocking {
        server.inboxExtra = asks
        val client = client()
        withContext(ui) {
            val thread = ThreadState(client, null, scope)
            thread.load()
            thread.choose(AiChoice.AGENT)
            client.signOut()
            assertNull(thread.aiChoice)
            assertNull(thread.send("hi", emptyList()))
        }
        until { server.attempts.size == 1 }
        assertFalse(server.attempts.single().has("ai_consent"))
    }

    @Test
    fun afterARestartALaterMessageKeepsTheChoiceOfTheFirst() = runBlocking {
        server.inboxExtra = asks
        for ((choice, flag) in listOf(AiChoice.AGENT to "ai_consent", AiChoice.PERSON to "ask_person")) {
            val root = folder.newFolder()
            val accepted = server.accepted.size
            server.refuse(400, "validation_failed")
            withContext(ui) {
                val first = ThreadState(client(server, MemoryStore(), outbox = root), null, scope)
                first.load()
                first.choose(choice)
                assertNull(first.send("one", emptyList()))
                until {
                    first.syncOutbox()
                    first.items.lastOrNull()?.state == DeliveryState.FAILED
                }
                val restarted = ThreadState(client(server, MemoryStore(), outbox = root), null, scope)
                restarted.load()
                assertEquals(listOf("one"), restarted.items.map { it.body })
                assertNull(restarted.send("two", emptyList()))
                until { server.accepted.size == accepted + 1 }
            }
            server.accepted.last().let { assertTrue(it.body == "two" && it.has(flag)) }
        }
    }

    @Test
    fun consentStaysBehindWhenAConversationIsMerged() = runBlocking {
        val client = client()
        client.start()
        server.refuse(400, "validation_failed")
        val sent = client.outbox.send("c2", "hi", aiConsent = true)
        until { client.outbox.pending("c2").firstOrNull()?.state == YuvaOutboxState.FAILED }
        assertTrue(server.attempts.last().has("ai_consent"))
        client.handle("""{"type":"conversation.removed","data":{"id":"c2","merged_into_id":"c1"}}""")
        client.outbox.retry(sent.clientId)
        until { server.accepted.map { it.conversationId } == listOf("c1") }
        assertFalse(server.attempts.last().has("ai_consent"))
    }

    @Test
    fun aNewConversationKeepsTheConsentOfItsWaitingMessages() {
        val entry = OutboxEntry(clientId = "a", body = "hi", createdAt = Instant.now(), aiConsent = true)
        val created = OutboxIndex(messages = listOf(entry)).move(null, "c2")
        assertEquals("c2" to true, created.messages.single().let { it.conversationId to it.aiConsent })
        val merged = created.move("c2", "c1")
        assertEquals("c1" to false, merged.messages.single().let { it.conversationId to it.aiConsent })
    }

    @Test
    fun askingForAPersonIsSentOnceAndKeepsTheText() = runBlocking {
        withContext(ui) {
            val thread = started(client())
            assertTrue(thread.canAskPerson)
            thread.text = "Half a sentence"
            assertEquals(listOf(null, null), List(2) { async { thread.askPerson(PERSON) } }.awaitAll())
            assertFalse(thread.canAskPerson)
            until {
                thread.syncOutbox()
                thread.items.last().state == DeliveryState.SENT
            }
            assertTrue(server.attempts.single().has("ask_person"))
            assertEquals("Half a sentence", thread.text)
            assertEquals(false, thread.conversation?.aiHandling)
            assertFalse(thread.canAskPerson)
        }
    }

    @Test
    fun aRefusedRequestStaysARequestWhenItIsSentAgain() = runBlocking {
        withContext(ui) {
            val thread = started(client())
            server.refuse(400, "validation_failed")
            thread.askPerson(PERSON)
            until {
                thread.syncOutbox()
                thread.items.last().state == DeliveryState.FAILED
            }
            assertFalse(thread.canAskPerson)
            thread.retry(thread.items.last().id)
            until { server.attempts.size == 2 }
            assertTrue(server.attempts.last().has("ask_person"))
            assertEquals(1, server.attempts.map { it.clientId }.toSet().size)
        }
    }

    @Test
    fun theButtonFollowsTheServerAndTypingCarriesTheLabel() = runBlocking {
        server.reply("GET /client/v1/conversations/c1", 200, conversation())
        val client = client()
        withContext(ui) {
            val thread = ThreadState(client, "c1", scope)
            thread.load()
            assertFalse(thread.canAskPerson)
            val listening = scope.launch(start = CoroutineStart.UNDISPATCHED) { thread.listen() }
            for (handling in listOf(true, false)) {
                val extra = ""","ai_handling":$handling"""
                server.reply("GET /client/v1/conversations/c1", 200, conversation(extra))
                client.handle("""{"type":"conversation.updated","data":{"id":"c1","status":"open"$extra}}""")
                until { thread.canAskPerson == handling }
            }
            client.handle(
                """{"type":"typing","data":{"conversation_id":"c1","typing":true,"author":{"type":"bot","ai":true,"name":"Luna"}}}""",
            )
            until { thread.typingAuthor?.ai == true }
            listening.cancel()
        }
    }

    @Test
    fun theButtonGoesWhenTheRefreshAfterAHandoverFails() = runBlocking {
        val client = client()
        withContext(ui) {
            val thread = started(client)
            assertTrue(thread.canAskPerson)
            val listening = scope.launch(start = CoroutineStart.UNDISPATCHED) { thread.listen() }
            server.reply("GET /client/v1/conversations/c1", 500, "")
            client.handle("""{"type":"conversation.updated","data":{"id":"c1","status":"open","ai_handling":false}}""")
            until { !thread.canAskPerson }
            listening.cancel()
        }
    }

    @Test
    fun theEventSaysWhoAnswers() = runBlocking {
        val client = client()
        for ((extra, expected) in listOf(""","ai_handling":true""" to true, "" to null)) {
            val event = async(start = CoroutineStart.UNDISPATCHED) {
                client.events().filterIsInstance<YuvaEvent.ConversationUpdated>().first()
            }
            client.handle("""{"type":"conversation.updated","data":{"id":"c1","status":"open"$extra}}""")
            assertEquals(expected, withTimeout(5000) { event.await() }.aiHandling)
        }
    }

    @Test
    fun everyLocaleHasEveryAiString() {
        val files = File("src/main/res").listFiles { file -> file.name.startsWith("values") }.orEmpty()
            .map { File(it, "strings.xml") }.filter { it.exists() }
        assertEquals(47, files.size)
        files.forEach { file ->
            assertEquals(file.path, 6, Regex("""<string name="yuva_ai_""").findAll(file.readText()).count())
        }
    }
}
