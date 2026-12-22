package dev.yuva

import dev.yuva.ui.ConversationsState
import dev.yuva.ui.HelpNotice
import dev.yuva.ui.InboxPage
import dev.yuva.ui.WhatsNewState
import dev.yuva.ui.YuvaConversationsSection
import java.io.File
import java.time.Duration
import java.time.Instant
import javax.xml.parsers.DocumentBuilderFactory
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element

private const val FEED = "GET /client/v1/channels/pk/whats-new"

private fun day(ago: Long) = Instant.now().minus(Duration.ofDays(ago)).toString()

private fun entry(id: String, published: String, extra: String = "") =
    """{"id":"$id","number":1,"locale":"en","fallback":false,"title":"Faster search","excerpt":"Twice as fast",""" +
        """"html":"<p>Hi</p>","labels":["new","sparkling"],"published_at":"$published","url":"https://n.example/$id"$extra}"""

private fun feed(vararg entries: String, cursor: String? = null) =
    """{"changelog":{"name":"News","description":"","locale":"en","locales":["en"],"default_locale":"en","url":"https://n.example"},""" +
        """"items":[${entries.joinToString(",")}]${cursor?.let { ""","next_cursor":"$it"""" }.orEmpty()}}"""

private fun offered(latest: String) =
    ""","whats_new":{"url":"https://n.example","locales":["en"],"default_locale":"en","latest_published_at":"$latest"}"""

class WhatsNewTest {
    private val server = FakeServer()

    private fun client() = client(server, MemoryStore())

    private fun feeds() = server.calls("GET", "/whats-new")

    @Test
    fun theEntriesNeedNoSessionAndDecodeTolerantly() = runBlocking {
        server.reply(FEED, 200, feed(entry("e1", day(1), ""","image":{"url":"https://n.example/a.png"}"""), entry("e2", day(2), ""","image":7"""), cursor = "n"))
        val news = client().whatsNew(locale = "de", cursor = "c", limit = 5)
        assertEquals(listOf(YuvaWhatsNewLabel.NEW), news.items[0].labels)
        assertEquals("https://n.example/a.png", news.items[0].image?.url)
        assertNull(news.items[0].image?.width)
        assertNull(news.items[1].image)
        assertEquals("n", news.nextCursor)
        assertEquals(mapOf("locale" to "de", "cursor" to "c", "limit" to "5"), feeds().single().query)
        assertNull(feeds().single().bearer)
        assertEquals(1, server.requests.size)
    }

    @Test
    fun theFirstRunCountsThirtyDays() = runBlocking {
        server.inboxExtra = offered(day(1))
        server.reply(FEED, 200, feed(entry("e1", day(1)), entry("e2", day(29)), entry("e3", day(31))))
        val client = client()
        client.start()
        client.unread.refresh()
        assertEquals(2, client.unread.whatsNew.value)
        assertEquals(0, client.unread.messages.value)
        val asked = feeds().size
        client.unread.refresh()
        assertEquals(asked, feeds().size)
    }

    @Test
    fun nothingNewerAsksForNoFeed() = runBlocking {
        server.inboxExtra = offered(day(40))
        val client = client()
        client.start()
        client.unread.refresh()
        assertEquals(0, client.unread.whatsNew.value)
        assertTrue(server.requests.none { it.path.endsWith("/whats-new") })
    }

    @Test
    fun openingMarksTheNewestSeenAndKeepsTheDots() = runBlocking {
        val newest = day(1)
        server.inboxExtra = offered(newest)
        server.reply(FEED, 200, feed(entry("e1", newest), entry("e2", day(2))))
        val client = client()
        client.start()
        client.unread.refresh()
        assertEquals(2, client.unread.whatsNew.value)

        val state = WhatsNewState(client)
        state.load()
        assertEquals(0, client.unread.whatsNew.value)
        assertEquals(listOf(true, true), state.items.map(state::isUnread))
        state.open(state.items[0])
        assertEquals(listOf(false, true), state.items.map(state::isUnread))
        assertFalse(WhatsNewState(client).isUnread(state.items[1]))
    }

    @Test
    fun theMarkSurvivesSignOutAndCountsOnlyNewerEntries() = runBlocking {
        val old = day(3)
        server.inboxExtra = offered(old)
        server.reply(FEED, 200, feed(entry("e1", old)))
        val client = client()
        client.start()
        WhatsNewState(client).load()
        client.signOut()
        assertEquals(0, client.unread.whatsNew.value)

        val newest = day(1)
        server.inboxExtra = offered(newest)
        server.reply(FEED, 200, feed(entry("e2", newest), entry("e1", old)))
        client.start()
        client.unread.refresh()
        assertEquals(1, client.unread.whatsNew.value)
    }

    @Test
    fun anInboxUpdateCountsAndMovesTheRows() = runBlocking {
        val client = client()
        val list = ConversationsState(client)
        list.session = client.start()
        assertTrue(list.pages(null).isEmpty())
        val newest = day(1)
        server.reply(FEED, 200, feed(entry("e1", newest)))
        val listening = launch(start = CoroutineStart.UNDISPATCHED) { list.listen() }
        suspend fun until(condition: () -> Boolean) = withTimeout(10_000) { while (!condition()) delay(10) }
        fun frame(extra: String) = """{"type":"inbox.updated","data":{"id":"i1","name":"Acme"$extra}}"""

        client.handle(frame(offered(newest) + ""","roadmap":{"url":"https://r.example","suggestions":"open"}"""))
        until { list.pages(null) == listOf(InboxPage.WHATS_NEW, InboxPage.ROADMAP) }
        withTimeout(10_000) { client.unread.whatsNew.first { it == 1 } }
        assertTrue(list.pages(YuvaConversationsSection.MESSAGES).isEmpty())
        client.handle(frame(""))
        until { list.pages(null).isEmpty() && client.unread.whatsNew.value == 0 }
        listening.cancel()
    }

    @Test
    fun moreEntriesLoadAndAFailureCanBeRetried() = runBlocking {
        server.reply(FEED, 200, feed(entry("e1", day(1)), cursor = "n"))
        val state = WhatsNewState(client())
        state.load()
        server.reply(FEED, 500)
        state.loadMore()
        assertTrue(state.moreFailed && state.canLoadMore)
        server.reply(FEED, 200, feed(entry("e1", day(1)), entry("e2", day(2))))
        state.loadMore()
        assertEquals(listOf("e1", "e2"), state.items.map { it.id })
        assertFalse(state.canLoadMore || state.moreFailed)
        assertEquals("n", feeds().last().query["cursor"])
    }

    @Test
    fun offEmptyAndFailedAreStatesOfTheirOwn() = runBlocking {
        server.reply(FEED, 404, """{"status":404,"code":"whats_new_off"}""")
        val client = client()
        client.start()
        val state = WhatsNewState(client)
        val before = server.requests.size
        state.load()
        assertEquals(HelpNotice.OFF, state.notice)
        assertTrue(server.requests.drop(before).any { it.path == "/client/v1/session" })
        server.reply(FEED, 500)
        state.load()
        assertEquals(HelpNotice.FAILED, state.notice)
        server.reply(FEED, 200, feed())
        state.load()
        assertEquals(HelpNotice.OFF, state.notice)
    }

    @Test
    fun aFailedCountKeepsTheNumber() = runBlocking {
        val old = day(2)
        server.inboxExtra = offered(old)
        server.reply(FEED, 200, feed(entry("e1", old)))
        val client = client()
        client.start()
        client.unread.refresh()
        server.inboxExtra = offered(day(1))
        server.reply(FEED, 500)
        client.refreshSession()
        client.unread.refresh()
        assertEquals(1, client.unread.whatsNew.value)
    }

    @Test
    fun everyLocaleHasEveryString() {
        val folders = File("src/main/res").listFiles { file -> file.name.startsWith("values") && file.resolve("strings.xml").exists() }
        assertEquals(47, folders.orEmpty().size)
        val found = folders.orEmpty().associate { folder ->
            val nodes = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(folder.resolve("strings.xml")).getElementsByTagName("string")
            folder.name to (0 until nodes.length).map { nodes.item(it) as Element }.associate { it.getAttribute("name") to it.textContent }
                .filterKeys { it.startsWith("yuva_whats_new_") || it.startsWith("yuva_roadmap_") }
        }
        val english = found.getValue("values")
        assertEquals(38, english.size)
        found.forEach { (folder, strings) ->
            assertEquals(folder, english.keys, strings.keys)
            strings.forEach { (key, text) ->
                assertTrue("$folder $key", text.isNotBlank())
                assertEquals("$folder $key", "%1\$s" in english.getValue(key), "%1\$s" in text)
            }
        }
    }
}
