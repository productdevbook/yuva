package dev.yuva

import androidx.compose.ui.graphics.Color
import dev.yuva.ui.ConversationsState
import dev.yuva.ui.HelpLoader
import dev.yuva.ui.HelpNotice
import dev.yuva.ui.HelpSearch
import dev.yuva.ui.HelpVerdict
import dev.yuva.ui.HtmlPage
import dev.yuva.ui.InboxPage
import dev.yuva.ui.ThreadState
import dev.yuva.ui.YuvaConversationsSection
import dev.yuva.ui.marked
import java.io.File
import java.util.Locale
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.decodeFromString
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private suspend fun until(condition: suspend () -> Boolean) = withTimeout(10_000) { while (!condition()) delay(20) }

private const val OFF = """{"status":404,"code":"help_off"}"""

private const val PUBLISHED = ""","help":{"url":"https://h.example","locales":["en"],"default_locale":"en"}"""

private fun summary(id: String, extra: String = "") =
    """{"id":"$id","number":1,"locale":"en","title":"Reset a password","excerpt":"Open the menu","url":"https://h.example/$id"$extra}"""

private fun article(id: String) =
    """{"id":"$id","number":1,"locale":"en","fallback":true,"title":"Reset a password","body_html":"<p>Hi</p>",""" +
        """"updated_at":"2026-01-01T00:00:00Z","url":"https://h.example/$id","related":[${summary("a2")}]}"""

private fun results(vararg items: String) = """{"items":[${items.joinToString(",")}],"partial":true}"""

private const val COLLECTION =
    """{"id":"k1","number":1,"icon":"comet","name":"Account","description":"","article_count":2,"url":"https://h.example/k1"}"""

private val CENTER =
    """{"center":{"name":"Acme help","description":"","locale":"en","locales":["en","de"],"default_locale":"en",""" +
        """"url":"https://h.example"},"collections":[$COLLECTION,{"id":"k2","number":2,"parent_id":"k1","name":"Sign-in",""" +
        """"description":"","article_count":1,"url":"https://h.example/k2"}],"suggested":[],"popular":[${summary("a1")}]}"""

private const val CARD =
    """{"kind":"article","article_id":"a1","locale":"en","title":"Reset","excerpt":"Open","url":"https://h.example/a1"}"""

private fun message(body: String, cards: String): YuvaMessage = YuvaClient.json.decodeFromString(
    """{"id":"m1","conversation_id":"c1","direction":"out","author":{"type":"member","name":"Eda"},"body":"$body",""" +
        """"attachments":[],"cards":$cards,"created_at":"2026-01-01T00:00:00Z"}""",
)

private fun inbox(extra: String): YuvaInbox = YuvaClient.json.decodeFromString("""{"id":"i1","name":"Acme"$extra}""")

class HelpTest {
    @get:Rule val folder = TemporaryFolder()

    private val server = FakeServer()
    private val executor = Executors.newSingleThreadExecutor()
    private val ui = executor.asCoroutineDispatcher()
    private val scope = CoroutineScope(SupervisorJob() + ui)

    @After
    fun stop() {
        scope.cancel()
        executor.shutdown()
    }

    private fun client() = client(server, MemoryStore(), outbox = folder.root.resolve("outbox"))

    private fun search(client: YuvaClient, query: String = "", settle: Long = 150) =
        HelpSearch(client, scope, query, pause = 10, settle = settle)

    @Test
    fun publicReadsNeedNoSession() = runBlocking {
        server.inboxExtra = PUBLISHED
        server.replyHelp("GET ", 200, CENTER)
        server.replyHelp("GET /collections/k1", 200, """{"collection":$COLLECTION,"collections":[],"articles":[${summary("a1")}]}""")
        server.replyHelp("GET /articles/a1", 200, article("a1"))
        val client = client()

        assertEquals("en", client.publicInbox().help?.defaultLocale)
        val help = client.help()
        assertEquals(listOf("a1"), help.popular.map { it.id })
        assertEquals(listOf(null, "k1"), help.collections.map { it.parentId })
        assertEquals(1, client.helpCollection("k1").articles.size)
        val read = client.helpArticle("a1", locale = "tr")
        assertTrue(read.fallback)
        assertEquals("<p>Hi</p>", read.bodyHtml)
        assertEquals(listOf("a2"), read.related.map { it.id })

        assertTrue(server.requests.all { it.bearer == null && it.method == "GET" })
        assertEquals(Locale.getDefault().toLanguageTag(), server.helpCalls("/help").first().query["locale"])
        assertEquals("tr", server.helpCalls("/articles/a1").first().query["locale"])
    }

    @Test
    fun anInboxDecodesWhateverItsHelpIs() {
        assertNull(inbox("").help)
        assertNull(inbox(""","help":null""").help)
        assertEquals(YuvaInboxHelp(), inbox(""","help":"soon"""").help)
        assertEquals("https://h.example", inbox(PUBLISHED).help?.url)
    }

    @Test
    fun theRowNeedsAPublishedCenterAndNoSection() = runBlocking {
        server.acceptsMessages = true
        withContext(ui) {
            val without = ConversationsState(client())
            without.load()
            assertTrue(without.pages(null).isEmpty())

            server.inboxExtra = PUBLISHED
            val offering = ConversationsState(client())
            offering.load()
            assertEquals(listOf(InboxPage.HELP), offering.pages(null))
            YuvaConversationsSection.entries.forEach { assertTrue(offering.pages(it).isEmpty()) }
        }
    }

    @Test
    fun aCenterThatIsOffFailsAndTheRowGoesAway() = runBlocking {
        server.acceptsMessages = true
        server.inboxExtra = PUBLISHED
        server.replyHelp("GET ", 404, OFF)
        val client = client()
        val list = ConversationsState(client)
        withContext(ui) { list.load() }
        assertEquals(listOf(InboxPage.HELP), list.pages(null))
        scope.launch(start = CoroutineStart.UNDISPATCHED) { list.listen() }

        server.inboxExtra = ""
        val home = HelpLoader(client) { it.help() }
        withContext(ui) { home.load() }
        assertEquals(HelpNotice.FAILED, home.notice)
        until { withContext(ui) { list.pages(null).isEmpty() } }
    }

    @Test
    fun aCenterThatIsOffStartsNoSession() = runBlocking {
        server.replyHelp("GET ", 404, OFF)
        val home = HelpLoader(client()) { it.help() }
        home.load()
        assertEquals(HelpNotice.FAILED, home.notice)
        assertFalse(server.requests.any { it.path == "/client/v1/session" })
    }

    @Test
    fun aFailureCanBeRetriedAndAMissingArticleIsGone() = runBlocking {
        server.offline = true
        val loader = HelpLoader(client()) { it.helpArticle("a1") }
        assertEquals(HelpNotice.LOADING, loader.notice)
        loader.load()
        assertEquals(HelpNotice.FAILED, loader.notice)

        server.offline = false
        loader.load()
        assertEquals(HelpNotice.GONE, loader.notice)

        server.replyHelp("GET /articles/a1", 200, article("a1"))
        loader.load()
        assertNull(loader.notice)
        assertEquals("Reset a password", loader.value?.title)
    }

    @Test
    fun typingSearchesAndIsCountedOnceAfterAPause() = runBlocking {
        server.replyHelp("GET /search", 200, results(summary("a1")))
        val search = search(client())
        withContext(ui) {
            for (text in listOf("p", "pa", "pas", "pass")) {
                search.query = text
                search.changed()
            }
        }
        until { server.helpCalls("/search").any { it.query["final"] == "true" } }
        withContext(ui) { search.submit() }

        assertEquals(listOf("pass", "pass"), server.helpCalls("/search").map { it.query["q"] })
        assertEquals(listOf(null, "true"), server.helpCalls("/search").map { it.query["final"] })
        assertEquals(true, search.results?.partial)

        withContext(ui) {
            search.query = "p"
            search.changed()
            assertFalse(search.active)
            assertNull(search.results)
        }
    }

    @Test
    fun aLongQueryIsCutBetweenCharacters() = runBlocking {
        server.replyHelp("GET /search", 200, results())
        withContext(ui) { search(client(), "👋".repeat(201)).submit() }
        assertEquals("👋".repeat(200), server.helpCalls("/search").single().query["q"])
    }

    @Test
    fun enterCountsAtOnceAndOpeningAResultSendsOnlyTheClick() = runBlocking {
        server.replyHelp("GET /search", 200, results(summary("a1")))
        server.replyHelp("POST /searches/click", 204)
        val search = search(client(), "pass")
        withContext(ui) {
            search.submit()
            assertEquals("pass", search.opened(search.results!!.items[0].article))
        }
        until { server.helpCalls("/click").isNotEmpty() }
        assertEquals(mapOf("q" to "pass", "locale" to "en", "article_id" to "a1"), server.helpCalls("/click").single().body)
        assertEquals(listOf("true"), server.helpCalls("/search").map { it.query["final"] })
    }

    @Test
    fun openingAResultBeforeThePauseCountsTheSearch() = runBlocking {
        server.replyHelp("GET /search", 200, results(summary("a1")))
        server.replyHelp("POST /searches/click", 204)
        val search = search(client(), settle = 600)
        withContext(ui) {
            search.query = "pass"
            search.changed()
        }
        until { withContext(ui) { search.results != null } }
        withContext(ui) { search.opened(search.results!!.items[0].article) }
        until { server.helpCalls("/click").size == 1 }
        delay(800)
        assertEquals(listOf(null, "true"), server.helpCalls("/search").map { it.query["final"] })
    }

    @Test
    fun searchRefusalsShowNoError() = runBlocking {
        for (code in listOf("query_empty", "rate_limited", "locale_not_offered")) {
            server.replyHelp("GET /search", if (code == "rate_limited") 429 else 400, """{"status":400,"code":"$code"}""")
            val search = search(client(), "??")
            withContext(ui) { search.submit() }
            assertFalse(code, search.failed)
            assertEquals(code, true, search.results?.items?.isEmpty())
        }
    }

    @Test
    fun aSearchWithoutANetworkCanBeRetried() = runBlocking {
        server.replyHelp("GET /search", 200, results())
        server.offline = true
        val search = search(client(), "pass")
        withContext(ui) { search.submit() }
        assertTrue(search.failed)
        server.offline = false
        withContext(ui) { search.submit() }
        assertFalse(search.failed)
        assertEquals(true, search.results?.items?.isEmpty())
    }

    @Test
    fun aChangedAnswerSendsThePreviousOne() = runBlocking {
        server.replyHelp("GET /articles/a1", 200, article("a1"))
        server.replyHelp("POST /articles/a1/reactions", 204)
        val client = client()
        val read = client.helpArticle("a1")
        val verdict = HelpVerdict(client, read, "pass")
        repeat(2) { verdict.rate(YuvaHelpRating.UP) }
        assertEquals(
            listOf(mapOf("rating" to "up", "locale" to "en", "search" to "pass")),
            server.helpCalls("/reactions").map { it.body },
        )

        val reopened = HelpVerdict(client, read, null)
        assertEquals(YuvaHelpRating.UP, reopened.given)
        reopened.rate(YuvaHelpRating.DOWN)
        assertEquals(
            mapOf("rating" to "down", "previous" to "up", "locale" to "en"),
            server.helpCalls("/reactions").last().body,
        )

        server.offline = true
        reopened.rate(YuvaHelpRating.UP)
        assertEquals(YuvaHelpRating.DOWN, reopened.given)
    }

    @Test
    fun messageUsFromAnArticleCarriesItOnce() = runBlocking {
        server.acceptsMessages = true
        val client = client()
        withContext(ui) {
            val thread = ThreadState(client, null, scope, helpArticleId = "a1")
            thread.load()
            assertNull(thread.send("still stuck", emptyList()))
            until {
                thread.syncOutbox()
                thread.conversationId != null
            }
            assertNull(thread.send("hello?", emptyList()))
        }
        until { server.accepted.size == 2 }
        assertEquals(listOf("a1", null), server.accepted.map { it.helpArticleId })

        client.startConversation("hi", helpArticleId = "a2")
        assertEquals("a2", server.accepted.last().helpArticleId)
        client.startConversation("again", null, emptyList(), "my-own-id")
        assertEquals("my-own-id", server.accepted.last().clientId)
        assertNull(server.accepted.last().helpArticleId)
    }

    @Test
    fun leavingWithoutSendingForgetsTheArticle() = runBlocking {
        server.acceptsMessages = true
        val client = client()
        withContext(ui) { ThreadState(client, null, scope, helpArticleId = "a1").keepDraft("half", now = true) }
        until { client.outbox.draft() == "half" }

        withContext(ui) { assertNull(ThreadState(client, null, scope).send("hi", emptyList())) }
        until { server.accepted.size == 1 }
        assertNull(server.accepted.single().helpArticleId)
    }

    @Test
    fun cardsReplaceTheLinesThatRepeatThem() {
        val sent = message("""Try this:\n\nReset - https://h.example/a1""", "[$CARD]")
        assertEquals(listOf("a1"), sent.cards.map { it.articleId })
        assertEquals("Try this:", sent.bodyWithoutCards)
        assertTrue(sent.body.endsWith("https://h.example/a1"))
        assertEquals("", message("Reset - https://h.example/a1", "[$CARD]").bodyWithoutCards)
        assertEquals(
            "See Reset - https://h.example/a1\nok\n",
            message("""See Reset - https://h.example/a1\nok\n""", "[$CARD]").bodyWithoutCards,
        )
        assertEquals("Reset - https://h.example/a1", message("Reset - https://h.example/a1", "[]").bodyWithoutCards)
    }

    @Test
    fun cardsDecodeTolerantlyAndOpenInTheAppOnlyWhenItCan() {
        val video = """{"kind":"video","title":"Tour","url":"https://h.example/v"}"""
        val cards = message("hi", """[{"kind":"article"},$video,$CARD]""").cards
        assertEquals(listOf(YuvaMessageCardKind.UNKNOWN, YuvaMessageCardKind.ARTICLE), cards.map { it.kind })
        assertTrue(message("hi", "null").cards.isEmpty())
        assertTrue(message("hi", """"soon"""").cards.isEmpty())

        assertEquals(listOf(false, true), cards.map { it.opensInApp(inbox(PUBLISHED)) })
        assertEquals(listOf(false, false), cards.map { it.opensInApp(inbox("")) })
        assertEquals(listOf(false, false), cards.map { it.opensInApp(null) })
    }

    @Test
    fun highlightsAreUtf16Offsets() {
        val extra = ""","highlights":[{"field":"title","start":3,"end":8},{"field":"body","start":0,"end":1}]"""
        val found = YuvaClient.json.decodeFromString<YuvaHelpSearchResults>(results(summary("a1", extra))).items.single()
        assertEquals("a1", found.id)
        assertEquals(listOf(YuvaHelpHighlightField.TITLE, YuvaHelpHighlightField.UNKNOWN), found.highlights.map { it.field })

        fun words(text: String, highlights: List<YuvaHelpHighlight>) =
            marked(text, highlights, YuvaHelpHighlightField.TITLE, Color.Red).spanStyles.map { text.substring(it.start, it.end) }
        assertEquals(listOf("reset"), words("👋 reset it", found.highlights))
        assertTrue(words("hi", listOf(YuvaHelpHighlight(YuvaHelpHighlightField.TITLE, 2, 99))).isEmpty())
    }

    @Test
    fun articlesRunNoScriptsAndOpenOnlyWebMailAndPhoneLinks() {
        val source = File("src/main/kotlin/dev/yuva/ui/HtmlView.kt").readText()
        for (setting in listOf("javaScriptEnabled", "allowFileAccess", "allowContentAccess")) {
            assertTrue(setting, "settings.$setting = false" in source)
        }

        val page = HtmlPage.document(
            """<p>Hi</p><img loading="lazy" src="a">""",
            """ar"><script>""",
            rightToLeft = true,
            dark = false,
            text = "#000000",
            link = "#0000ff",
        )
        assertTrue("""<html lang="arscript" dir="rtl">""" in page)
        assertTrue("default-src 'none'" in page)
        assertFalse("lazy" in page)
        for (url in listOf("https://a.example", "HTTP://a.example", "mailto:a@example.com", "tel:1")) assertTrue(url, HtmlPage.opens(url))
        for (url in listOf("javascript:alert(1)", "file:///etc/passwd", "acme://x", "data:text/html,x", "", "intent:#Intent;end")) {
            assertFalse(url, HtmlPage.opens(url))
        }
    }

    @Test
    fun everyLocaleHasEveryHelpString() {
        val files = File("src/main/res").listFiles { file -> file.name.startsWith("values") }.orEmpty()
            .map { File(it, "strings.xml") }.filter { it.exists() }
        assertEquals(47, files.size)
        files.forEach { file ->
            assertEquals(file.path, 14, Regex("""<string name="yuva_help_""").findAll(file.readText()).count())
        }
    }
}
