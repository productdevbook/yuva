package com.useyuva.app.workspace

import com.useyuva.app.Desk
import com.useyuva.app.Fixture
import com.useyuva.app.Fixture.CONTACT
import com.useyuva.app.until
import com.useyuva.app.workspace.ConversationList.Filter
import java.io.File
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class CacheTest {
    @get:Rule val folder = TemporaryFolder()

    /** A list and a conversation were opened with a connection. */
    private fun test(body: suspend Desk.() -> Unit) = Desk(folder.root).run {
        val conversation = Fixture.conversation(
            "a", extra = CONTACT + ""","last_message":{"id":"1","author_type":"contact","text":"secret"}""",
        )
        yuva.answer("GET /v1/conversations", Fixture.page(conversation))
        yuva.answer("GET /v1/conversations/a", conversation)
        yuva.answer("GET /v1/conversations/a/messages", Fixture.page(Fixture.message("1", body = "secret")))
        workspace.conversations.load()
        workspace.timeline("a").load()
        body()
    }

    /** What is shown after the app was stopped and opened again without a connection. */
    private suspend fun Desk.shown(): Pair<ConversationList, Timeline> {
        yuva.offline = true
        // Everything asked of the cache before is done when it answers.
        workspace.cache.position()
        reopened()
        val timeline = workspace.timeline("a")
        workspace.conversations.load()
        val run = scope.launch { timeline.run() }
        until { timeline.failure != null || timeline.state is Timeline.State.Failed }
        run.cancelAndJoin()
        return workspace.conversations to timeline
    }

    @Test
    fun isReadWithoutAConnection() = test {
        val (list, timeline) = shown()
        assertEquals(listOf("a"), list.items.map { it.id })
        assertEquals(Failure.Offline, list.failure)
        assertNotNull(list.updatedAt)
        assertEquals(listOf("secret"), timeline.messages.map { it.body })
        assertEquals(Failure.Offline, timeline.failure)
        assertNotNull(timeline.updatedAt)
    }

    @Test
    fun aRemovedMessageLeavesIt() = test {
        workspace.tell(RealtimeEvent.Written(Fixture.read(Fixture.message("1", body = "", extra = ""","redacted_at":"${Fixture.time(9)}""""))))
        val (list, timeline) = shown()
        assertNull(list.items.single().lastMessage)
        assertEquals(listOf(""), timeline.messages.map { it.body })
        assertFalse(folder.root.walk().any { it.isFile && "secret" in it.readText() })
    }

    @Test
    fun whatIsGoneLeavesIt() = listOf(
        RealtimeEvent.Gone("a"), RealtimeEvent.Moved("a"), RealtimeEvent.ContactGone("c1"), RealtimeEvent.InboxAccess("i1", false),
        RealtimeEvent.Reload,
    ).forEach { event ->
        folder.delete()
        folder.create()
        test {
            workspace.tell(event)
            val (list, timeline) = shown()
            assertTrue("$event", list.items.isEmpty() && timeline.messages.isEmpty())
            assertEquals(Timeline.State.Failed(Failure.Offline), timeline.state)
        }
    }

    @Test
    fun theEndOfTheSignInEmptiesIt() = test {
        workspace.cache.position()
        assertTrue(data.walk().any { it.name == "threads" })
        yuva.endGrants("m1")
        yuva.expireAccess()
        accounts.refresh(workspace.account.id)
        workspace.cache.save(7)
        workspace.cache.position()
        assertFalse(data.walk().any { it.name == "cache" })
    }

    @Test
    fun nothingStaysLongerThanThirtyDays() = runBlocking {
        fun cache(days: Long) = ConversationCache(
            folder.root, AttachmentFiles(File(folder.root, "files")), CoroutineScope(Dispatchers.Default), Instant.now() + Duration.ofDays(days),
        )
        val cache = cache(0)
        cache.save(ConversationCache.KeptList(Filter(), emptyList(), Instant.now()))
        assertNotNull(cache.list(Filter()))
        assertNotNull(cache(29).list(Filter()))
        assertNull(cache(31).list(Filter()))
    }

    @Test
    fun goesOnAfterTheLastEventThatWasApplied() = test {
        val live = scope.launch { workspace.stayLive() }
        until { yuva.sockets.size == 1 }
        yuva.sockets[0].push("""{"type":"ready","last_event_id":41}""")
        until { workspace.connection == Workspace.Connection.Live }
        live.cancelAndJoin()
        workspace.cache.position()
        reopened()
        val again = scope.launch { workspace.stayLive() }
        until { yuva.sockets.size == 2 }
        assertEquals("last_event_id=41", yuva.sent("GET /v1/realtime").last().url.query)
        again.cancelAndJoin()
    }
}
