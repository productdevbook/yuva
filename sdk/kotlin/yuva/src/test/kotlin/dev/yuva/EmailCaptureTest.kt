package dev.yuva

import dev.yuva.ui.DeliveryState
import dev.yuva.ui.EmailCapture
import dev.yuva.ui.EmailCardState
import dev.yuva.ui.ThreadItem
import dev.yuva.ui.ThreadState
import java.io.File
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.decodeFromString
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EmailCaptureTest {
    private val asks = ""","chat":{"ask_email_offline":true},"presence":{"available":false,"members":[]}"""
    private val available = ""","chat":{"ask_email_offline":true},"presence":{"available":true,"members":[]}"""
    private val scope = CoroutineScope(Job() + Dispatchers.Unconfined)

    @After
    fun stop() = scope.cancel()

    private fun inbox(extra: String = asks, mode: String = "live", open: Boolean = true): YuvaInbox =
        YuvaClient.json.decodeFromString(
            """{"id":"i1","name":"Acme","branding":{},"default_locale":"en","timezone":"UTC","mode":"$mode",""" +
                """"open_now":$open,"feedback_categories":[]$extra}""",
        )

    private fun contactJson(extra: String = "", identified: Boolean = false) =
        """{"id":"c1","name":"Ada","identified":$identified$extra}"""

    private fun typed(state: String, expires: String? = null, email: String = "a@example.com"): String {
        val expiry = expires?.let { ""","expires_at":"$it"""" }.orEmpty()
        return ""","typed_email":"$email","email_confirmation":{"email":"$email","state":"$state"$expiry}"""
    }

    private fun contact(extra: String = "", identified: Boolean = false): YuvaContact =
        YuvaClient.json.decodeFromString(contactJson(extra, identified))

    private fun capture(server: FakeServer = FakeServer()) = EmailCapture(client(server, MemoryStore()), scope)

    @Test
    fun decodesTheSettingAndTheConfirmation() {
        assertTrue(inbox().askEmailOffline)
        val confirmation = contact(typed("sent", "2099-01-01T00:00:00Z")).emailConfirmation!!
        assertEquals("a@example.com", confirmation.email)
        assertEquals(YuvaEmailConfirmationState.SENT, confirmation.state)
        assertNotNull(confirmation.expiresAt)
    }

    @Test
    fun missingAndUnknownValuesDecode() {
        assertFalse(inbox("").askEmailOffline)
        assertFalse(inbox(""","chat":{}""").askEmailOffline)
        assertNull(contact().emailConfirmation)
        val unknown = contact(typed("queued"))
        assertEquals("a@example.com", unknown.typedEmail)
        assertNull(unknown.emailConfirmation)
    }

    @Test
    fun asksOnlyAnonymousUsersWithoutAnAddressAfterAMessageWhenNobodyIsAvailable() {
        val email = capture()
        email.update(contact())
        assertEquals(EmailCardState.ASK, email.state(true, inbox()))
        assertEquals(EmailCardState.ASK, email.state(true, inbox(available, open = false)))
        assertEquals(EmailCardState.ASK, email.state(true, inbox(available, mode = "async")))
        assertNull(email.state(true, inbox(available)))
        assertNull(email.state(false, inbox()))
        assertNull(email.state(true, inbox("")))
        assertNull(email.state(true, null))

        email.update(contact(""","email":"a@example.com""""))
        assertNull(email.state(true, inbox()))

        email.update(contact(identified = true))
        assertNull(email.state(true, inbox()))
        email.update(contact(typed("undeliverable"), identified = true))
        assertNull(email.state(true, inbox()))
    }

    @Test
    fun theConfirmationDecidesTheState() {
        val email = capture()
        val inbox = inbox(available)
        mapOf(
            "sent" to EmailCardState.SENT,
            "limited" to EmailCardState.LIMITED,
            "undeliverable" to EmailCardState.UNDELIVERABLE,
        ).forEach { (state, expected) ->
            email.update(contact(typed(state)))
            assertEquals(expected, email.state(true, inbox))
        }
        email.update(
            contact(""","email":"a@example.com","email_confirmation":{"email":"a@example.com","state":"confirmed"}"""),
        )
        assertEquals(EmailCardState.CONFIRMED, email.state(true, inbox))
        assertEquals("a@example.com", email.address)
    }

    @Test
    fun anExpiredLinkGoesBackToAskWhileTheCardIsOpen() = runBlocking {
        val email = capture()
        email.update(contact(typed("sent", "2020-01-01T00:00:00Z")))
        assertEquals(EmailCardState.ASK, email.state(true, inbox()))

        email.update(contact(typed("sent", Instant.now().plusMillis(1500).toString())))
        assertEquals(EmailCardState.SENT, email.state(true, inbox()))
        delay(2500)
        assertEquals(EmailCardState.ASK, email.state(true, inbox()))
        assertEquals("a@example.com", email.draft)
    }

    @Test
    fun savingMovesToSentAndChangingTheAddressCanBeCancelled() = runBlocking {
        val server = FakeServer()
        server.emailReply = 200 to contactJson(typed("sent", "2099-01-01T00:00:00Z"))
        val email = capture(server)
        email.update(contact())
        assertFalse(email.canSave)
        email.draft = " a@example.com "
        assertTrue(email.canSave)
        email.save().join()

        assertEquals(EmailCardState.SENT, email.state(true, inbox()))
        assertEquals("a@example.com", email.draft)

        email.edit()
        assertEquals(EmailCardState.EDITING, email.state(true, inbox()))
        email.draft = "b@example.com"
        email.cancel()
        assertEquals(EmailCardState.SENT, email.state(true, inbox()))
        assertEquals("a@example.com", email.draft)

        email.resend().join()
        assertTrue(email.resent)
        assertEquals(listOf("a@example.com", "a@example.com"), server.emails)
    }

    @Test
    fun savingWithoutAConfirmationShowsSaved() = runBlocking {
        val server = FakeServer()
        server.emailReply = 200 to contactJson(""","typed_email":"a@example.com"""")
        val email = capture(server)
        email.update(contact())
        email.draft = "a@example.com"
        email.save().join()
        assertEquals(EmailCardState.SAVED, email.state(true, inbox()))
        assertEquals("a@example.com", email.address)
    }

    @Test
    fun aRefusedAddressAndARateLimitShowTheirMessage() = runBlocking {
        val server = FakeServer()
        val email = capture(server)
        email.update(contact())
        email.draft = "nope"

        server.emailReply = 400 to """{"status":400,"code":"validation_failed","detail":"email is not a valid address"}"""
        email.save().join()
        assertEquals(R.string.yuva_email_invalid, email.error)
        assertEquals(EmailCardState.ASK, email.state(true, inbox()))
        assertEquals("nope", email.draft)

        server.emailReply = 429 to """{"status":429,"code":"rate_limited"}"""
        email.save().join()
        assertEquals(R.string.yuva_email_too_many, email.error)
        assertFalse(email.sending)
    }

    @Test
    fun aChannelThatDoesNotAskHidesTheCard() = runBlocking {
        val server = FakeServer()
        server.emailReply = 403 to """{"status":403,"code":"forbidden"}"""
        val email = capture(server)
        email.update(contact())
        email.draft = "a@example.com"
        email.save().join()
        assertNull(email.state(true, inbox()))
    }

    @Test
    fun contactUpdatedMovesTheCardOfAnOpenThread() = runBlocking {
        val server = FakeServer()
        server.inboxExtra = asks
        val client = client(server, MemoryStore())
        val thread = ThreadState(client, null, scope)
        thread.load()
        assertNull(thread.emailState)
        thread.items.add(ThreadItem("local", null, "hi", emptyList(), DeliveryState.FAILED, Instant.now()))
        assertNull(thread.emailState)
        thread.items[0] = thread.items[0].copy(state = DeliveryState.SENDING)
        assertEquals(EmailCardState.ASK, thread.emailState)

        val listening = scope.launch(start = CoroutineStart.UNDISPATCHED) { thread.listen() }
        client.handle("""{"type":"contact.updated","id":7,"data":${contactJson(typed("undeliverable"))}}""")
        withTimeout(5000) { while (thread.emailState != EmailCardState.UNDELIVERABLE) delay(20) }
        listening.cancel()

        assertEquals(YuvaEmailConfirmationState.UNDELIVERABLE, client.session?.contact?.emailConfirmation?.state)
    }

    @Test
    fun aResyncReadsTheContactAgain() = runBlocking {
        val server = FakeServer()
        server.inboxExtra = asks
        server.contactExtra = typed("sent", "2099-01-01T00:00:00Z")
        val client = client(server, MemoryStore())
        val thread = ThreadState(client, null, scope)
        thread.load()
        thread.items.add(
            ThreadItem.of(
                YuvaMessage("m1", "c1", YuvaDirection.IN, YuvaMessageAuthor(YuvaAuthorType.CONTACT), "hi", createdAt = Instant.now()),
            ),
        )
        assertEquals(EmailCardState.SENT, thread.emailState)

        server.contactExtra =
            ""","email":"a@example.com","email_confirmation":{"email":"a@example.com","state":"confirmed"}"""
        val listening = scope.launch(start = CoroutineStart.UNDISPATCHED) { thread.listen() }
        client.handle("""{"type":"resync_required"}""")
        withTimeout(5000) { while (thread.emailState != EmailCardState.CONFIRMED) delay(20) }
        listening.cancel()

        assertEquals(YuvaEmailConfirmationState.CONFIRMED, client.session?.contact?.emailConfirmation?.state)
    }

    @Test
    fun aResyncWithoutANetworkKeepsTheOpenThread() = runBlocking {
        val server = FakeServer()
        val thread = ThreadState(client(server, MemoryStore()), null, scope)
        thread.load()
        server.offline = true
        thread.load(refresh = true)
        assertFalse(thread.failed)
        assertNotNull(thread.inbox)
    }

    @Test
    fun everyLocaleHasEveryEmailString() {
        val files = File("src/main/res").listFiles { file -> file.name.startsWith("values") }.orEmpty()
            .map { File(it, "strings.xml") }.filter { it.exists() }
        assertEquals(47, files.size)
        files.forEach { file ->
            assertEquals(file.path, 18, Regex("""<string name="yuva_email_""").findAll(file.readText()).count())
        }
    }
}
