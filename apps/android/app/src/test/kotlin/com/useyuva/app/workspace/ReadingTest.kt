package com.useyuva.app.workspace

import com.useyuva.app.Desk
import com.useyuva.app.Fixture
import com.useyuva.app.Fixture.CONTACT
import com.useyuva.app.accounts.Account
import com.useyuva.app.api.AppJson
import com.useyuva.app.api.Attachment
import com.useyuva.app.api.Conversation
import com.useyuva.app.api.ConversationRead
import com.useyuva.app.api.Message
import com.useyuva.app.api.Page
import com.useyuva.app.api.ServerTimeSerializer
import com.useyuva.app.until
import com.useyuva.app.workspace.ConversationList.Filter
import com.useyuva.app.workspace.ConversationList.View
import java.io.IOException
import java.time.ZonedDateTime
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class ReadingTest {
    @get:Rule val folder = TemporaryFolder()

    private fun test(body: suspend Desk.() -> Unit) = Desk(folder.root).run(body)

    // What the server says

    @Test
    fun valuesOfALaterServerDoNotFailAPage() {
        val odd = Fixture.conversation("a", status = "parked", extra = ""","channel_kind":"fax","something":1""")
        val page = Fixture.read<Page<Conversation>>("""{"items":[$odd,{"id":"broken"}],"next_cursor":"n"}""")
        assertEquals(listOf("a"), page.items.map { it.id })
        assertEquals(Conversation.Status.UNKNOWN, page.items.single().status)
        assertEquals(Conversation.Channel.UNKNOWN, page.items.single().channelKind)
        assertEquals("n", page.nextCursor)
    }

    @Test
    fun readsEveryKindOfTime() {
        val texts = listOf("2026-12-22T14:14:39.653123456Z", "2026-12-22T14:14:39.6Z", "2026-12-22T14:14:39Z", "2026-12-22T17:14:39+03:00")
        texts.forEach { assertEquals(1797948879, AppJson.decodeFromString(ServerTimeSerializer, "\"$it\"").epochSecond) }
    }

    @Test
    fun theAgentIsKnownFromTheAuthor() {
        val message = Fixture.read<Message>(
            Fixture.message("m").replace(""""author":{"type":"contact","contact_id":"c1"}""", """"author":{"type":"bot","ai":true}"""),
        )
        assertTrue(message.author.ai)
        assertTrue(Fixture.read<Conversation>(Fixture.conversation("a", extra = ""","ai":{"state":"handling"}""")).isAgentHandling)
    }

    @Test
    fun pagesAndDrawingsAreOnlyShared() {
        fun isShown(type: String) = Attachment("1", "f", type, 1, null, false).canBeShown
        assertTrue(isShown("application/pdf") && isShown("image/png"))
        assertFalse(isShown("text/html") || isShown("image/svg+xml") || isShown("application/octet-stream"))
    }

    @Test
    fun fileNamesStayInTheirFolder() {
        val names = mapOf(
            "../../secret.txt" to "-..-secret.txt", "a/b\\c:d.pdf" to "a-b-c-d.pdf", "..." to "file", "" to "file", "invoice.pdf" to "invoice.pdf",
        )
        names.forEach { (name, safe) -> assertEquals(safe, AttachmentFiles.safe(name)) }
    }

    @Test
    fun aSnoozeIsOfferedForTheComingMornings() {
        fun kinds(time: String) = SnoozeChoice.at(ZonedDateTime.parse(time)).map { it.kind }
        val all = SnoozeChoice.Kind.entries
        assertEquals(all, kinds("2026-12-22T10:00:00Z"))
        assertEquals(all.drop(1), kinds("2026-12-22T22:00:00Z"))
        // Sunday: tomorrow is the next Monday.
        assertEquals(all.take(2), kinds("2026-12-20T10:00:00Z"))
    }

    // Lists

    @Test
    fun pagesWithoutRepeatingAndKeepsWhatWasLoaded() = test {
        val list = workspace.conversations
        yuva.answer("GET /v1/conversations", Fixture.page(Fixture.conversation("a", extra = CONTACT), next = "n"))
        list.load()
        yuva.answer("GET /v1/conversations", Fixture.page(Fixture.conversation("a"), Fixture.conversation("b")))
        list.loadMore()
        assertEquals(listOf("a", "b"), list.items.map { it.id })
        assertNull(list.nextCursor)
        val (first, second) = yuva.sent("GET /v1/conversations").map { it.url }
        assertEquals("me" to "open", first.queryParameter("assignee") to first.queryParameter("status"))
        assertEquals("n", second.queryParameter("cursor"))
    }

    @Test
    fun whatNoLongerBelongsInAViewLeavesIt() = test {
        val list = workspace.conversations
        val items = listOf("a", "b", "c").map { Fixture.conversation(it, inbox = if (it == "c") "i2" else "i1", extra = CONTACT) }
        yuva.answer("GET /v1/conversations", Fixture.page(*items.toTypedArray()))
        list.load()
        list.apply(RealtimeEvent.Changed(Fixture.read(Fixture.conversation("a", status = "closed", updated = 5))))
        assertEquals(listOf("b", "c"), list.items.map { it.id })
        list.apply(RealtimeEvent.InboxAccess("i2", granted = false))
        assertEquals(listOf("b"), list.items.map { it.id })
        list.apply(RealtimeEvent.Read(ConversationRead("b", unread = false)))
        assertEquals(false, list.items.single().unread)
        list.apply(RealtimeEvent.Changed(Fixture.read(Fixture.conversation("b", updated = 5))))
        assertEquals("Grace", list.items.single().contact?.name)
    }

    @Test
    fun anAnswerToAnEarlierChoiceIsLeftOut() = test {
        val list = workspace.conversations
        yuva.answer("GET /v1/conversations", Fixture.page(Fixture.conversation("a")))
        val late = scope.launch { list.load() }
        yield()
        list.choose(Filter(View.Closed))
        late.join()
        assertTrue(list.items.isEmpty())
        assertTrue(list.isLoading)
    }

    @Test
    fun offlineKeepsTheListAndSaysSo() = test {
        val list = workspace.conversations
        yuva.answer("GET /v1/conversations", Fixture.page(Fixture.conversation("a")))
        list.load()
        yuva.offline = true
        list.load()
        assertEquals(1, list.items.size)
        assertEquals(Failure.Offline, list.failure)
        assertNotNull(list.updatedAt)
    }

    @Test
    fun whatFailedLoadsAgainWhenTheConnectionIsBack() = test {
        val list = workspace.conversations
        yuva.offline = true
        list.load()
        assertEquals(Failure.Offline, list.failure)
        yuva.offline = false
        yuva.answer("GET /v1/conversations", Fixture.page(Fixture.conversation("a")))
        list.apply(RealtimeEvent.Ready(1))
        until { list.failure == null && list.items.size == 1 }
    }

    @Test
    fun aSearchLooksInEveryView() {
        val filter = Filter(View.Closed, inboxId = "i1")
        assertEquals("closed", filter.query["status"])
        val query = filter.copy(search = "refund").query
        assertNull(query["status"])
        assertEquals("refund" to "i1", query["q"] to query["inbox_id"])
    }

    // One conversation

    private suspend fun Desk.timeline(vararg messages: String): Timeline {
        yuva.answer("GET /v1/conversations/a", Fixture.conversation("a"))
        yuva.answer("GET /v1/conversations/a/messages", Fixture.page(*messages))
        yuva.answer("GET /v1/contacts/c1", """{"id":"c1","name":"Grace","emails":["grace@example.com"]}""")
        return workspace.timeline("a").also { it.load() }
    }

    @Test
    fun showsTheNewestLastAndMarksItRead() = test {
        val timeline = timeline(Fixture.message("2", at = 2), Fixture.message("1", at = 1))
        assertEquals(listOf("1", "2"), timeline.messages.map { it.id })
        assertEquals("Grace", timeline.contact?.name)
        yuva.answer("POST /v1/conversations/a/read", """{"conversation_id":"a","member_id":"m1","unread":false}""")
        workspace.isOnScreen = false
        timeline.markRead()
        assertTrue(yuva.sent("POST /v1/conversations/a/read").isEmpty())
        workspace.isOnScreen = true
        timeline.markRead()
        timeline.markRead()
        assertEquals(listOf("""{"message_id":"2"}"""), yuva.bodies("POST /v1/conversations/a/read").map { it.toString() })
    }

    @Test
    fun followsNewChangedAndRemovedMessages() = test {
        val timeline = timeline(Fixture.message("1", at = 1, body = "secret"))
        timeline.apply(RealtimeEvent.Written(Fixture.read(Fixture.message("2", at = 2))))
        timeline.apply(RealtimeEvent.Written(Fixture.read(Fixture.message("x", conversation = "b", at = 3))))
        val removed = Fixture.message("1", at = 1, body = "", extra = ""","redacted_at":"2027-01-15T08:00:09Z"""")
        timeline.apply(RealtimeEvent.Written(Fixture.read(removed)))
        assertEquals(listOf("1", "2"), timeline.messages.map { it.id })
        assertNotNull(timeline.messages.first().redactedAt)
        assertEquals("", timeline.messages.first().body)
    }

    @Test
    fun aGoneConversationLeavesNothingOnScreen() = test {
        val timeline = timeline(Fixture.message("1"))
        yuva.answer("GET /v1/conversations/a", """{"status":404,"code":"not_found","merged_into_id":"b"}""", status = 404)
        timeline.apply(RealtimeEvent.Gone("a"))
        assertEquals(Timeline.State.Gone("b"), timeline.state)
        assertTrue(timeline.messages.isEmpty())
        assertNull(timeline.conversation)
    }

    @Test
    fun losingTheInboxClosesTheConversation() = test {
        val timeline = timeline(Fixture.message("1"))
        yuva.answer("GET /v1/conversations/a", """{"status":404,"code":"not_found"}""", status = 404)
        timeline.apply(RealtimeEvent.InboxAccess("i1", granted = false))
        assertEquals(Timeline.State.Gone(null), timeline.state)
    }

    @Test
    fun whatMayBeGoneIsNotShownWhileTheServerCannotBeAsked() = listOf(
        RealtimeEvent.Gone("a"), RealtimeEvent.Moved("a"), RealtimeEvent.ContactGone("c1"), RealtimeEvent.InboxAccess("i1", granted = false),
    ).forEach { event ->
        folder.delete()
        folder.create()
        test {
            val timeline = timeline(Fixture.message("1"))
            yuva.offline = true
            timeline.apply(event)
            assertEquals("$event", Timeline.State.Failed(Failure.Offline), timeline.state)
            assertTrue(timeline.messages.isEmpty())
            assertNull(timeline.conversation)
            assertNull(timeline.contact)
            assertNull(workspace.cache.thread("a"))
            yuva.offline = false
            timeline.apply(RealtimeEvent.Ready(1))
            assertEquals(Timeline.State.Ready, timeline.state)
            assertEquals(1, timeline.messages.size)
        }
    }

    @Test
    fun earlierMessagesStayWhenTheNewestLoadAgain() = test {
        yuva.answer("GET /v1/conversations/a", Fixture.conversation("a"))
        yuva.answer("GET /v1/conversations/a/messages", Fixture.page(Fixture.message("3", at = 3), Fixture.message("2", at = 2), next = "n"))
        val timeline = workspace.timeline("a")
        timeline.load()
        yuva.answer("GET /v1/conversations/a/messages", Fixture.page(Fixture.message("1", at = 1)))
        timeline.loadEarlier()
        assertEquals(listOf("1", "2", "3"), timeline.messages.map { it.id })
        yuva.answer("GET /v1/conversations/a/messages", Fixture.page(Fixture.message("4", at = 4), Fixture.message("3", at = 3), next = "n"))
        timeline.load()
        assertEquals(listOf("1", "2", "3", "4"), timeline.messages.map { it.id })
        assertNull(timeline.earlier)
    }

    // Activity

    @Test
    fun whatIsDoneLeavesTheFeed() = test {
        fun item(id: String) =
            """{"id":"$id","event":"later_event","created_at":"${Fixture.time(0)}","read":false,"state":"inbox","actor":"Ada"}"""
        yuva.answer("GET /v1/me/feed", Fixture.page(item("f1"), item("f2")))
        yuva.answer("GET /v1/me/feed/counts", """{"unread":1}""")
        yuva.answer("POST /v1/me/feed/done", "")
        workspace.activity.load()
        workspace.activity.setDone(workspace.activity.items.first(), done = true)
        assertEquals(listOf("f2"), workspace.activity.items.map { it.id })
        assertEquals(1, workspace.unreadActivity)
        assertEquals("""{"ids":["f1"],"done":true}""", yuva.bodies("POST /v1/me/feed/done").single().toString())
    }

    // Live

    private suspend fun Desk.live(): Job = scope.launch { workspace.stayLive() }.also {
        until { yuva.sockets.size == 1 }
        yuva.sockets[0].heard.await()
    }

    private val viewing = """{"type":"viewing","conversation_id":"a"}"""

    @Test
    fun reconnectsWhereItStoppedAndWithANewToken() = test {
        workspace.view("a")
        val live = live()
        val first = yuva.sockets[0]
        first.push("""{"type":"ready","last_event_id":41}""")
        first.push(Fixture.event("message.created", Fixture.message("1"), id = 42))
        first.push(Fixture.event("viewing", """{"member_id":"m9","conversation_id":"a","viewing":true}"""))
        until { workspace.connection == Workspace.Connection.Live && first.sent.size == 1 }
        assertEquals(listOf(viewing), first.sent)
        yuva.expireAccess()
        first.drop()
        until { yuva.sockets.size == 2 }
        assertEquals("42", yuva.sent("GET /v1/realtime").last().url.queryParameter("last_event_id"))
        assertEquals(2, yuva.count("/oauth/token"))
        val second = yuva.sockets[1]
        second.push("""{"type":"ready","last_event_id":42}""")
        until { second.sent == listOf(viewing) }
        live.cancelAndJoin()
    }

    @Test
    fun missedEventsLoadEverythingAgain() = test {
        val told = mutableListOf<RealtimeEvent>()
        val listener = scope.launch { workspace.events.collect { told += it } }
        val live = live()
        yuva.sockets[0].push("""{"type":"resync_required"}""")
        until { told == listOf(RealtimeEvent.Reload) }
        live.cancelAndJoin()
        listener.cancel()
    }

    @Test
    fun leavingSaysThatNothingIsViewed() = test {
        live().cancelAndJoin()
        assertEquals(listOf("""{"type":"viewing","conversation_id":null}"""), yuva.sockets.single().sent)
    }

    @Test
    fun aRevokedSignInStopsTheConnection() = test {
        yuva.endGrants("m1")
        workspace.stayLive()
        assertEquals(Account.State.SignedOut, accounts.items.single().state)
    }

    @Test
    fun viewersAndTypistsComeAndGo() = test {
        val live = live()
        val socket = yuva.sockets[0]
        socket.push(Fixture.event("typing", """{"conversation_id":"a","typing":true,"author":{"type":"contact","contact_id":"c1"}}"""))
        until { workspace.typists("a").size == 1 }
        socket.push(Fixture.event("message.created", Fixture.message("1"), id = 2))
        until { workspace.typists("a").isEmpty() }
        live.cancelAndJoin()
    }

    // After a sign-out

    @Test
    fun aDownloadThatEndsAfterTheSignOutIsNotKept() = test {
        val cache = workspace.cache
        val attachment = Attachment("f1", "a.pdf", "application/pdf", 1, null, false)
        val message = Fixture.read<Message>(Fixture.message("1"))
        val conversation = Fixture.read<Conversation>(Fixture.conversation("a"))
        val kept = cache.file(attachment, message, conversation) { ByteArray(1) }
        assertTrue(kept.exists())
        accounts.signOut(workspace.account.id)
        assertFalse(kept.exists())
        try {
            cache.file(attachment, message, conversation) { ByteArray(1) }
            fail("expected a refusal")
        } catch (_: IOException) {
            assertFalse(kept.exists())
        }
    }
}
