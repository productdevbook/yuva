package com.useyuva.app.writing

import com.useyuva.app.Fixture
import com.useyuva.app.api.CannedReply
import com.useyuva.app.api.Message
import com.useyuva.app.workspace.AttributeField
import com.useyuva.app.writing.Reply.Kind
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ReplyTest {
    @Test
    fun anAtSignAsksForAPerson() {
        val typed = mapOf("Ask @Lin" to "Lin", "@" to "", "a@example" to null, "@Linus\nyes" to null, "Hello" to null)
        typed.forEach { (text, expected) ->
            assertEquals(expected, Composer.mentionIn(Reply(Kind.Note, text)))
            assertNull(Composer.mentionIn(Reply(text = text)))
        }
    }

    @Test
    fun onlyThoseStillNamedAreMentioned() {
        val people = listOf(Reply.Mention("Linus Berg", listOf("m2")), Reply.Mention("finance", listOf("m3", "m2")))
        assertEquals(listOf("m2"), Reply(Kind.Note, "@Linus Berg look", people).mentioned)
        assertEquals(listOf("m2", "m3"), Reply(Kind.Note, "@finance", people).mentioned)
        assertEquals(emptyList<String>(), Reply(text = "@finance", mentions = people).mentioned)
    }

    @Test
    fun whatIsTakenBackJoinsWhatWasWrittenSince() {
        assertEquals("One\n\nTwo", Reply(text = "One").joined(Reply(text = "Two")).text)
        assertEquals("One", Reply(text = "One").joined(Reply()).text)
    }

    @Test
    fun theOtherKindWaitsUntilItIsWrittenOn() {
        var draft = Draft(Reply(text = "One")).turned(Kind.Note)
        assertEquals(Draft(Reply(Kind.Note, "One")), draft)
        draft = draft.turned(Kind.Message)
        assertEquals(Draft(Reply(), Reply(Kind.Note, "One")), draft)
        draft = draft.takingBack(Reply(text = "Two")).turned(Kind.Note).takingBack(Reply(text = "Three"))
        assertEquals(Draft(Reply(text = "Three\n\nTwo"), Reply(Kind.Note, "One")), draft)
        val file = Reply.Attached("f", "a", "text/plain", 1)
        draft = draft.adding(file, Kind.Note)
        assertEquals(emptyList<Reply.Attached>(), draft.current.files)
        assertEquals(listOf(file), draft.other?.files)
        draft = draft.finished()
        assertEquals(Kind.Note, draft.current.kind)
        assertNull(draft.other)
    }

    @Test
    fun onlyATextThatIsTheWholeDraftIsEdited() {
        val draft = Fixture.read<Message>(Fixture.message("d")).copy(draft = true)
        assertTrue(draft.isEditable)
        assertTrue(!draft.copy(html = "<p>x</p>").isEditable)
        assertTrue(draft.copy(html = "<p>x</p>", format = "markdown").isEditable)
    }

    @Test
    fun cannedRepliesNameTheCustomer() {
        val canned = Fixture.read<CannedReply>(
            """{"id":"1","shortcut":"hi","title":"Hi","body":"Hello {{contact.first_name}}, {{ inbox.name }} {{later.key}}"}""",
        )
        assertEquals(
            "Hello Grace, Support {{later.key}}", canned.text(mapOf("contact.first_name" to "Grace", "inbox.name" to "Support")),
        )
    }

    @Test
    fun attributesKeepTheirTypeAndOnlyChangesAreSent() {
        val before = mapOf(
            "plan" to JsonPrimitive("pro"), "seats" to JsonPrimitive(3), "beta" to JsonPrimitive(true), "old" to JsonPrimitive("x"),
            "raw" to JsonArray(emptyList()),
        )
        val fields = AttributeField.of(before)
        assertTrue(AttributeField.changes(fields, before).isEmpty())
        val edited = fields.filter { it.key != "old" }.map {
            when (it.key) {
                "seats" -> it.copy(text = "5")
                "beta" -> it.copy(text = "false")
                else -> it
            }
        } + AttributeField("city", text = "Bern")
        assertEquals(
            mapOf("seats" to JsonPrimitive(5), "beta" to JsonPrimitive(false), "old" to JsonNull, "city" to JsonPrimitive("Bern")),
            AttributeField.changes(edited, before).toMap(),
        )
    }
}
