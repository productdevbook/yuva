package com.useyuva.app.writing

import com.useyuva.app.Desk
import com.useyuva.app.Fixture
import com.useyuva.app.TestClock
import com.useyuva.app.accounts.Account
import com.useyuva.app.api.AppJson
import com.useyuva.app.api.CannedReply
import com.useyuva.app.api.Message
import com.useyuva.app.api.SavedFile
import com.useyuva.app.text
import com.useyuva.app.until
import com.useyuva.app.workspace.Failure
import com.useyuva.app.workspace.FailureException
import com.useyuva.app.workspace.RealtimeEvent
import com.useyuva.app.workspace.Timeline
import com.useyuva.app.writing.Outgoing.State
import com.useyuva.app.writing.Reply.Kind
import java.io.File
import java.io.InputStream
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.yield
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class OutboxTest {
    @get:Rule val folder = TemporaryFolder()
    private val clock = TestClock()

    private fun test(body: suspend Desk.() -> Unit) = Desk(folder.root, clock.still).run {
        yuva.answer(SEND, Fixture.message("stored"), 201)
        body()
    }

    private val Desk.outbox get() = workspace.outbox
    private val Desk.bodies get() = yuva.bodies(SEND).map { (it as JsonObject).toMap() }
    private val Desk.texts get() = bodies.map { it["body"].text }
    private val Desk.keys get() = yuva.sent(SEND).map { it.header("Idempotency-Key") }
    private val JsonElement?.text get() = (this as JsonPrimitive).content

    private fun Desk.write(text: String) = outbox.add(Reply(text = text), "a", "Grace")

    private fun Desk.composer() = Composer(Timeline("a", null, workspace))

    private suspend fun Outbox.attach(name: String = "a.txt") = attach(name, "text/plain", 100) { "hello".byteInputStream() }

    private fun Desk.pass(seconds: Long) {
        clock.advance(seconds)
        outbox.start()
    }

    private suspend fun Desk.untilInterrupted() = until { outbox.isInterrupted && outbox.sending == null }

    private fun Desk.refuse(status: Int, code: String, detail: String = "No") =
        yuva.answer(SEND, """{"status":$status,"code":"$code","detail":"$detail"}""", status)

    // Sending

    @Test
    fun sendsInOrderWithOneKeyForEach() = test {
        outbox.add(Reply(text = " First ", isSigned = false), "a", "Grace", closes = true)
        outbox.add(Reply(Kind.Note, "Second @Linus", listOf(Reply.Mention("Linus", listOf("m2")))), "a", "Grace")
        val ids = outbox.items.map { it.id }
        pass(6)
        until { outbox.items.isEmpty() }
        val expected = listOf(
            """{"kind":"message","direction":"out","body":"First","client_id":"${ids[0]}","signature":false,"then":{"status":"closed"}}""",
            """{"kind":"note","body":"Second @Linus","client_id":"${ids[1]}","mentions":["m2"]}""",
        )
        assertEquals(expected.map(AppJson::parseToJsonElement), bodies.map(::JsonObject))
        assertEquals(2, keys.toSet().size)
    }

    @Test
    fun canBeUndoneForSixSeconds() = test {
        write("Hello")
        pass(5)
        outbox.edit(outbox.items[0].id)
        assertTrue(outbox.items.isEmpty())
        assertEquals("Hello", outbox.draft("a").current.text)
        pass(5)
        write("Later")
        pass(6)
        until { outbox.items.isEmpty() }
        assertEquals(listOf("Later"), texts)
    }

    @Test
    fun aLostAnswerIsAskedForAgainWithTheSameRequest() = test {
        yuva.lostAnswers = 1
        val file = outbox.attach("a \"b\".txt")
        outbox.add(Reply(text = "Hello", files = listOf(file)), "a", "Grace")
        pass(6)
        untilInterrupted()
        assertFalse(outbox.canTakeBack(outbox.items[0]))
        outbox.start()
        until { outbox.items.isEmpty() }
        val requests = yuva.sent(SEND)
        assertEquals(2, requests.size)
        assertEquals(requests[0].text, requests[1].text)
        assertEquals(1, keys.toSet().size)
        assertTrue("filename=\"a 'b'.txt\"\r\nContent-Type: text/plain\r\n\r\nhello\r\n" in requests[0].text)
        assertFalse(outbox.place(file).exists())
    }

    @Test
    fun waitsWithoutAConnectionAndCanStillBeChanged() = test {
        yuva.offline = true
        write("Hello")
        pass(6)
        untilInterrupted()
        assertEquals(State.Waiting, outbox.items.single().state)
        assertTrue(outbox.canTakeBack(outbox.items[0]))
        yuva.offline = false
        pass(19 * 3600)
        until { outbox.items.isEmpty() && !outbox.isInterrupted }
    }

    @Test
    fun afterTwentyHoursOnlyTheMemberSendsIt() = test {
        yuva.lostAnswers = 1
        write("Hello")
        pass(6)
        untilInterrupted()
        pass(20 * 3600)
        until { outbox.items[0].state == State.Expired }
        assertEquals(1, bodies.size)
        // It may be stored already, and a new text would be a second message.
        assertFalse(outbox.canTakeBack(outbox.items[0]))
        outbox.edit(outbox.items[0].id)
        assertEquals(1, outbox.items.size)
        assertTrue(outbox.draft("a").isEmpty)
        outbox.sendAgain(outbox.items[0].id)
        until { outbox.items.isEmpty() }
        assertEquals(2, bodies.size)
        assertEquals(1, bodies.map { it["client_id"] }.toSet().size)
        assertEquals(2, keys.toSet().size)
    }

    @Test
    fun whatNeverLeftCanBeEditedAfterTwentyHours() = test {
        yuva.offline = true
        write("Hello")
        pass(6)
        untilInterrupted()
        pass(20 * 3600)
        until { outbox.items[0].state == State.Expired }
        outbox.edit(outbox.items[0].id)
        assertTrue(outbox.items.isEmpty())
        assertEquals("Hello", outbox.draft("a").current.text)
    }

    @Test
    fun aClockThatWasSetBackHoldsNothingBack() = test {
        write("Hello")
        pass(-3600)
        until { outbox.items.isEmpty() }
    }

    // Answers

    @Test
    fun aRefusalKeepsTheTextAndItsReason() {
        listOf(409 to "email_not_configured", 409 to "idempotency_key_reused", 413 to "too_large").forEach { (status, code) ->
            folder.delete()
            folder.create()
            test {
                refuse(status, code, "Not like this")
                write("Hello")
                pass(6)
                until { outbox.items[0].state == State.Refused("Not like this") }
                yuva.answer(SEND, Fixture.message("stored"), 201)
                write("Next")
                pass(6)
                until { outbox.items.size == 1 }
                outbox.edit(outbox.items[0].id)
                assertTrue(outbox.items.isEmpty())
                assertEquals("Hello", outbox.draft("a").current.text)
            }
        }
    }

    @Test
    fun aRefusalAfterALostAnswerDoesNotAllowANewText() = listOf(false, true).forEach { isFileGone ->
        folder.delete()
        folder.create()
        test {
            yuva.lostAnswers = 1
            val file = outbox.attach()
            outbox.add(Reply(text = "Hello", files = listOf(file)), "a", "Grace")
            pass(6)
            untilInterrupted()
            if (isFileGone) outbox.remove(listOf(file)) else refuse(403, "forbidden")
            outbox.start()
            until { outbox.items[0].state == State.Refused(if (isFileGone) null else "No") }
            assertFalse(outbox.canTakeBack(outbox.items[0]))
            outbox.edit(outbox.items[0].id)
            assertEquals(1, outbox.items.size)
            assertTrue(outbox.draft("a").isEmpty)
        }
    }

    @Test
    fun aPassingProblemIsNoRefusal() = listOf(500 to "internal", 429 to "rate_limited", 409 to "idempotency_key_in_use").forEach { (status, code) ->
        folder.delete()
        folder.create()
        test {
            refuse(status, code)
            write("Hello")
            pass(6)
            untilInterrupted()
            assertEquals(State.Waiting, outbox.items[0].state)
        }
    }

    @Test
    fun anEventOfTheStoredMessageIsAnAnswerToo() = test {
        write("Hello")
        val id = outbox.items[0].id
        workspace.tell(RealtimeEvent.Written(Fixture.read<Message>(Fixture.message("1", extra = ""","client_id":"$id""""))))
        assertTrue(outbox.items.isEmpty())
    }

    // On the device

    @Test
    fun whatIsTakenBackIsSavedAtOnce() = test {
        write("Hello")
        outbox.edit(outbox.items[0].id)
        reopened()
        assertTrue(outbox.items.isEmpty())
        assertEquals("Hello", outbox.draft("a").current.text)
    }

    @Test
    fun survivesTheEndOfTheAppAndArrivesOnce() = test {
        yuva.offline = true
        val file = outbox.attach()
        outbox.add(Reply(text = "Hello", files = listOf(file)), "a", "Grace")
        outbox.setDraft("b", Draft(Reply(text = "Half a sen")))
        accounts.saveDrafts()
        yield()
        val id = outbox.items[0].id
        reopened()
        assertEquals(listOf(id), outbox.items.map { it.id })
        assertEquals("Half a sen", outbox.draft("b").current.text)
        assertEquals("hello", outbox.place(file).readText())
        assertEquals(2, outbox.unsent)
        yuva.offline = false
        clock.advance(6)
        accounts.sendWaiting()
        until { outbox.items.isEmpty() }
        assertEquals(1, yuva.sent(SEND).size)
        reopened()
        assertTrue(outbox.items.isEmpty())
    }

    @Test
    fun aServerSignOutKeepsItAndTheMembersDeletesIt() = test {
        write("Hello")
        val kept = outbox
        yuva.endGrants("m1")
        yuva.expireAccess()
        pass(6)
        until { accounts.items.single().state == Account.State.SignedOut }
        assertEquals(1, kept.items.size)
        val request = accounts.begin("support.example.com", null, "Pixel")
        accounts.complete(request, yuva.approve(request.url))
        until { kept.items.isEmpty() }

        kept.add(Reply(text = "Again"), "a", "Grace")
        assertTrue(data.listFiles().orEmpty().isNotEmpty())
        accounts.signOut(accounts.items.single().id)
        assertTrue(kept.items.isEmpty())
        kept.setDraft("a", Draft(Reply(text = "Late")))
        kept.save()
        assertEquals(emptyList<File>(), data.listFiles().orEmpty().toList())
    }

    @Test
    fun anUnreadableListIsKeptBeside() = test {
        write("Hello")
        val list = data.walk().first { it.name == "outbox.json" }
        list.writeText("{")
        reopened()
        assertTrue(outbox.items.isEmpty())
        assertNotNull(list.parentFile?.listFiles()?.firstOrNull { it.name.startsWith("outbox-") })
    }

    // Notes and replies

    @Test
    fun aNoteNeverJoinsTheReplyThatIsTakenBack() = test {
        val composer = composer()
        composer.write("Public")
        composer.send()
        composer.turn(Kind.Note)
        composer.write("Secret")
        outbox.edit(outbox.items[0].id)
        assertEquals(Reply(text = "Public"), composer.reply)
        composer.send()
        assertEquals(Reply(Kind.Note, "Secret"), composer.reply)
        pass(6)
        until { outbox.items.isEmpty() }
        assertEquals(listOf("Public"), texts)
    }

    @Test
    fun aFileStaysWithWhatItWasChosenFor() = test {
        val composer = composer()
        composer.write("Public")
        composer.send()
        composer.turn(Kind.Note)
        val chosenFor = composer.reply.kind
        outbox.edit(outbox.items[0].id)
        composer.attach("a.txt", "text/plain", null, chosenFor) { "secret".byteInputStream() }
        assertEquals(Reply(text = "Public"), composer.reply)
        composer.turn(Kind.Note)
        assertEquals(listOf("a.txt"), composer.reply.files.map { it.name })
    }

    @Test
    fun aDraftOfTheServerIsChangedInPlace() = test {
        yuva.answer("PATCH /v1/messages/d", Fixture.message("d", body = "New"))
        Timeline("a", null, workspace).edit(Fixture.read(Fixture.message("d")), "New")
        assertEquals(listOf(AppJson.parseToJsonElement("""{"body":"New"}""")), yuva.bodies("PATCH /v1/messages/d"))
        assertTrue(yuva.sent("DELETE /v1/messages/d").isEmpty())
        assertTrue(outbox.draft("a").isEmpty && outbox.items.isEmpty())
    }

    // Files

    @Test
    fun filesAreCopiedAndTooLargeOnesRefused() = test {
        val composer = composer()
        composer.attach("a.txt", "text/plain", 5, Kind.Message) { "hello".byteInputStream() }
        assertEquals(listOf(5L), composer.reply.files.map { it.size })
        assertEquals("hello", outbox.place(composer.reply.files[0]).readText())
        val endless = object : InputStream() {
            override fun read() = 0
            override fun read(target: ByteArray, offset: Int, length: Int) = length
        }
        listOf<Long?>(Reply.LARGEST_FILES, null).forEach { size ->
            try {
                composer.attach("b.txt", "text/plain", size, Kind.Message) { endless }
                fail("expected a refusal")
            } catch (error: FailureException) {
                assertEquals(Failure.TooLarge("b.txt"), error.failure)
            }
        }
        assertEquals(1, composer.reply.files.size)
        assertEquals(1, data.walk().count { it.extension == "txt" })
    }

    @Test
    fun takingBackMoreFilesThanAMessageHoldsLosesNone() = test {
        val composer = composer()
        repeat(Reply.MOST_FILES) { composer.attach("$it.txt", "text/plain", null, Kind.Message) { "hello".byteInputStream() } }
        composer.send()
        composer.attach("more.txt", "text/plain", null, Kind.Message) { "hello".byteInputStream() }
        outbox.edit(outbox.items[0].id)
        assertEquals(Reply.MOST_FILES + 1, composer.reply.files.size)
        assertFalse(composer.canAttach)
        composer.insert(CannedReply("1", "hi", "Hi", "Hello", listOf(SavedFile("s", "b"))))
        assertEquals("Hello", composer.reply.text)
        assertTrue(composer.reply.savedFiles.isEmpty())
    }

    @Test
    fun aFileThatArrivesAfterTheSignOutIsNotKept() = test {
        val outbox = outbox
        accounts.signOut(workspace.account.id)
        try {
            outbox.attach()
            fail("expected a refusal")
        } catch (_: CancellationException) {
            assertEquals(emptyList<File>(), data.listFiles().orEmpty().toList())
        }
    }

    private companion object {
        const val SEND = "POST /v1/conversations/a/messages"
    }
}
