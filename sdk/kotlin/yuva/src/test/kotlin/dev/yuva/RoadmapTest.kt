package dev.yuva

import dev.yuva.ui.HelpNotice
import dev.yuva.ui.PostText
import dev.yuva.ui.RoadmapState
import dev.yuva.ui.SuggestState
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

private const val CHANNEL = "/client/v1/channels/pk"
private const val VOTE = "/client/v1/discussion-posts/p1/vote"

private fun board(suggestions: String = "open") =
    """{"name":"Acme roadmap","description":"What we build","url":"https://r.example","suggestions":"$suggestions",""" +
        """"stages":{"ideas":2,"planned":1,"in_progress":0,"shipped":4}}"""

private fun idea(id: String = "i1", extra: String = "", stage: String = "ideas") =
    """{"id":"$id","kind":"idea","stage":"$stage","page":"","title":"Dark mode","opening_post_id":"p1","body":"Please",""" +
        """"body_html":"<p>Please &amp; thanks</p>","author":{"kind":"reader","initials":"A","deleted":false},"state":"published",""" +
        """"locked":false,"votes":3,"reply_count":1,"created_at":"2026-01-01T00:00:00Z","last_activity_at":"2026-01-01T00:00:00Z"$extra}"""

private fun post(extra: String = "", kind: String = "member", votes: Int = 4) =
    """{"id":"r1","discussion_id":"i1","opening":false,"body":"Soon","body_html":"<p>Soon</p>","author":{"kind":"$kind","name":"Eda",""" +
        """"initials":"E","deleted":false},"state":"published","votes":$votes,"accepted":false,"deleted":false,""" +
        """"created_at":"2026-01-01T00:00:00Z"$extra}"""

private fun items(vararg ideas: String, cursor: String? = null) =
    """{"items":[${ideas.joinToString(",")}]${cursor?.let { ""","next_cursor":"$it"""" }.orEmpty()}}"""

private fun problem(status: Int, code: String) = """{"status":$status,"code":"$code"}"""

class RoadmapTest {
    private val server = FakeServer().apply {
        reply("GET $CHANNEL/roadmap", 200, board())
        reply("GET $CHANNEL/discussions", 200, items(idea()))
        reply("GET $CHANNEL/discussions/i1", 200, """{"discussion":${idea()},"posts":[${post()}]}""")
    }
    private var asked = 0

    private fun anonymous() = client(server, MemoryStore())

    private suspend fun identified() = client(server, MemoryStore()) { IDENTITY_TOKEN }.also { it.start() }

    private suspend fun opened(client: YuvaClient) = RoadmapState(client) { asked++ }.also { it.load() }

    @Test
    fun readingCreatesNoVisitor() = runBlocking {
        val state = opened(anonymous())
        assertEquals(4, state.board?.stages?.get(YuvaIdeaStage.SHIPPED))
        assertEquals(listOf("i1"), state.listing.items.map { it.id })
        assertFalse(state.identified)
        assertTrue(server.requests.none { it.method == "POST" || it.bearer != null })
        assertEquals(
            mapOf("kind" to "idea", "sort" to "top", "stage" to "ideas", "limit" to "20"),
            server.calls("GET", "/discussions").single().query,
        )
    }

    @Test
    fun readingCarriesTheSessionOfAnIdentifiedUser() = runBlocking {
        val state = opened(client(server, MemoryStore()) { IDENTITY_TOKEN })
        assertTrue(state.identified)
        assertEquals("t1", server.calls("GET", "/discussions").single().bearer)
    }

    @Test
    fun unknownValuesFallBackToSafeOnes() {
        val parked = YuvaClient.json.decodeFromString<YuvaIdea>(idea(stage = "parked"))
        assertEquals(YuvaIdeaStage.CLOSED, parked.stage)
        assertFalse(parked.canVote)
        assertEquals(YuvaRoadmapSuggestions.OFF, YuvaClient.json.decodeFromString<YuvaRoadmap>(board("lottery")).suggestions)
        assertEquals(YuvaIdeaAuthorKind.ANONYMOUS, YuvaClient.json.decodeFromString<YuvaIdeaPost>(post(kind = "robot")).author.kind)
        val inbox = YuvaClient.json.decodeFromString<YuvaInbox>("""{"id":"i1","name":"Acme","whats_new":"soon","roadmap":7}""")
        assertEquals(YuvaInboxWhatsNew(), inbox.whatsNew)
        assertEquals(YuvaInboxRoadmap(), inbox.roadmap)
    }

    @Test
    fun stagesAndSortReadTheirOwnList() = runBlocking {
        val state = opened(anonymous())
        server.reply("GET $CHANNEL/discussions", 200, items(idea("i2", stage = "in_progress"), cursor = "n"))
        state.stage = YuvaIdeaStage.IN_PROGRESS
        state.sort = YuvaIdeaSort.NEW
        state.load()
        val query = server.calls("GET", "/discussions").last().query
        assertEquals("in_progress" to "new", query["stage"] to query["sort"])
        server.reply("GET $CHANNEL/discussions", 200, items(idea("i2"), idea("i3")))
        state.loadMore()
        assertEquals(listOf("i2", "i3"), state.listing.items.map { it.id })
        assertEquals("n", server.calls("GET", "/discussions").last().query["cursor"])
        state.stage = YuvaIdeaStage.IDEAS
        state.sort = YuvaIdeaSort.TOP
        assertEquals(listOf("i1"), state.listing.items.map { it.id })
    }

    @Test
    fun aVoteMovesTheListAndTheIdea() = runBlocking {
        val state = opened(identified())
        state.loadIdea("i1")
        server.reply("PUT $VOTE", 200, post(""","voted":true""", votes = 9))
        state.vote(state.listing.items[0])
        assertEquals(true to 9, state.listing.items[0].let { it.voted to it.votes })
        assertEquals(9, state.details["i1"]?.idea?.votes)
        server.reply("DELETE $VOTE", 200, post(votes = 8))
        state.vote(state.listing.items[0])
        assertEquals(false to 8, state.listing.items[0].let { it.voted to it.votes })
    }

    @Test
    fun aFailedVoteGoesBack() = runBlocking {
        val refusals = listOf(
            Triple(500, "internal", R.string.yuva_roadmap_send_failed),
            Triple(429, "rate_limited", R.string.yuva_email_too_many),
            Triple(409, "idea_closed", R.string.yuva_roadmap_send_failed),
        )
        val state = opened(identified())
        for ((status, code, text) in refusals) {
            server.reply("PUT $VOTE", status, problem(status, code))
            state.vote(state.listing.items[0])
            assertEquals(false to 3, state.listing.items[0].let { it.voted to it.votes })
            assertEquals(text, state.message?.text)
        }
        server.offline = true
        state.vote(state.listing.items[0])
        assertEquals(3, state.listing.items[0].votes)
        assertEquals(R.string.yuva_roadmap_offline, state.message?.text)
    }

    @Test
    fun ownShippedAndClosedIdeasHaveNoVote() = runBlocking {
        val state = opened(identified())
        for (json in listOf(idea(extra = ""","mine":true"""), idea(stage = "shipped"), idea(stage = "closed"))) {
            val decoded = YuvaClient.json.decodeFromString<YuvaIdea>(json)
            assertFalse(decoded.canVote)
            state.vote(decoded)
        }
        assertTrue(server.requests.none { it.method == "PUT" })
    }

    @Test
    fun anAnonymousUserIsAskedToSignIn() = runBlocking {
        val state = opened(anonymous())
        state.vote(state.listing.items[0])
        assertEquals(R.string.yuva_roadmap_sign_in, state.message?.text)
        assertFalse(state.reply("i1", "Hi"))
        assertFalse(state.mayWrite())
        assertEquals(3, asked)
        try {
            state.client.suggestIdea("Idea", "Text")
            fail("expected a refusal")
        } catch (error: YuvaException) {
            assertEquals("sign_in_required", error.code)
        }
        assertTrue(server.requests.all { it.method == "GET" })
    }

    private suspend fun signedInAfterwards(): RoadmapState {
        var signedIn = false
        val client = client(server, MemoryStore()) { if (signedIn) IDENTITY_TOKEN else null }
        val state = opened(client)
        assertFalse(state.identified)
        signedIn = true
        client.identify()
        return state
    }

    @Test
    fun signingInReadsTheVisibleColumnAgain() = runBlocking {
        val state = signedInAfterwards()
        server.reply("GET $CHANNEL/discussions", 200, items(idea(extra = ""","voted":true""")))
        assertTrue(state.mayWrite())
        assertTrue(state.identified && state.listing.items[0].voted)
        assertNotNull(server.calls("GET", "/discussions").last().bearer)
        val reads = server.calls("GET", "/discussions").size
        assertTrue(state.mayWrite())
        assertEquals(reads, server.calls("GET", "/discussions").size)

        val opening = signedInAfterwards()
        val before = server.calls("GET", "/discussions").size
        opening.loadIdea("i1")
        assertEquals(before + 1, server.calls("GET", "/discussions").size)
    }

    @Test
    fun aVoteAfterSigningInStartsFromTheFreshIdea() = runBlocking {
        val state = signedInAfterwards()
        server.reply("PUT $VOTE", 200, post(""","voted":true"""))
        server.reply("GET $CHANNEL/discussions", 200, items(idea(extra = ""","voted":true""")))
        state.vote(state.listing.items[0])
        assertTrue(state.listing.items[0].voted)
        assertTrue(server.calls("PUT", "/vote").isEmpty())

        server.reply("GET $CHANNEL/discussions", 200, items(idea()))
        val other = signedInAfterwards()
        other.vote(other.listing.items[0])
        assertEquals(true to 4, other.listing.items[0].let { it.voted to it.votes })
        assertEquals(1, server.calls("PUT", "/vote").size)
    }

    @Test
    fun theServerAskingForSignInRunsTheCallback() = runBlocking {
        val state = opened(identified())
        server.reply("PUT $VOTE", 403, problem(403, "sign_in_required"))
        state.vote(state.listing.items[0])
        assertEquals(1, asked)
        assertFalse(state.listing.items[0].voted)
    }

    @Test
    fun aReplyIsRetriedWithTheSameKey() = runBlocking {
        val state = opened(identified())
        state.loadIdea("i1")
        val path = "POST /client/v1/discussions/i1/posts"
        server.reply(path, 500)
        assertFalse(state.reply("i1", " Hi "))
        server.reply(path, 201, post(""","mine":true""").replace("published", "pending"))
        assertTrue(state.reply("i1", "Hi"))
        assertEquals(R.string.yuva_roadmap_waiting, state.message?.text)
        assertTrue(state.reply("i1", "Hi"))
        val sent = server.calls("POST", "/posts")
        assertEquals(listOf("Hi", "Hi", "Hi"), sent.map { it.body["body"] })
        assertNotNull(sent[0].idempotencyKey)
        assertEquals(sent[0].idempotencyKey, sent[1].idempotencyKey)
        assertNotEquals(sent[1].idempotencyKey, sent[2].idempotencyKey)
    }

    @Test
    fun aLockedIdeaIsReadAgain() = runBlocking {
        val state = opened(identified())
        state.loadIdea("i1")
        server.reply("POST /client/v1/discussions/i1/posts", 403, problem(403, "discussion_locked"))
        val locked = idea().replace(""""locked":false""", """"locked":true""")
        server.reply("GET $CHANNEL/discussions/i1", 200, """{"discussion":$locked,"posts":[]}""")
        assertFalse(state.reply("i1", "Hi"))
        assertEquals(R.string.yuva_roadmap_locked, state.message?.text)
        assertEquals(true, state.details["i1"]?.idea?.locked)
    }

    @Test
    fun goneAndOffAreStatesOfTheirOwn() = runBlocking {
        val state = RoadmapState(anonymous())
        server.reply("GET $CHANNEL/discussions/i1", 404, problem(404, "not_found"))
        state.loadIdea("i1")
        assertEquals(HelpNotice.GONE, state.detailNotices["i1"])

        val client = identified()
        server.reply("GET $CHANNEL/roadmap", 404, problem(404, "roadmap_off"))
        val before = server.requests.size
        val off = opened(client)
        assertNull(off.board)
        assertEquals(HelpNotice.OFF, off.listing.notice)
        assertTrue(server.requests.drop(before).any { it.path == "/client/v1/session" })
    }

    @Test
    fun suggestionsOffHidesSuggest() = runBlocking {
        server.reply("GET $CHANNEL/roadmap", 200, board("off"))
        assertFalse(opened(anonymous()).canSuggest)
    }

    @Test
    fun similarIdeasAreAtMostThree() = runBlocking {
        val state = SuggestState(opened(anonymous()), this, pause = 50)
        val before = server.calls("GET", "/discussions").size
        server.reply("GET $CHANNEL/discussions", 200, items(idea("a"), idea("b"), idea("c"), idea("d")))
        listOf("Da", "Dar", "Dark").forEach(state::changeTitle)
        withTimeout(10_000) { while (state.similar.isEmpty()) delay(10) }
        assertEquals(listOf("a", "b", "c"), state.similar.map { it.id })
        val searches = server.calls("GET", "/discussions").drop(before).map { it.query }
        assertEquals(listOf(mapOf("kind" to "idea", "sort" to "top", "q" to "Dark", "limit" to "3")), searches)
        state.changeTitle("D")
        assertTrue(state.similar.isEmpty())
    }

    @Test
    fun aVoteShowsInTheSimilarIdeas() = runBlocking {
        val roadmap = opened(identified())
        val state = SuggestState(roadmap, this, pause = 1)
        server.reply("PUT $VOTE", 200, post(""","voted":true"""))
        state.changeTitle("Dark")
        withTimeout(10_000) { while (state.similar.isEmpty()) delay(10) }
        roadmap.vote(state.similar[0])
        assertEquals(true to 4, state.similar[0].let { it.voted to it.votes })
    }

    @Test
    fun aSuggestionIsSentAndTheBoardReadAgain() = runBlocking {
        val state = SuggestState(opened(identified()), this)
        state.changeTitle(" Dark mode ")
        assertFalse(state.canSend)
        state.body = "Please"
        assertTrue(state.canSend)
        server.reply("POST /client/v1/discussions", 429, problem(429, "suggestions_full"))
        state.send()
        assertEquals(R.string.yuva_email_too_many, state.failure)
        assertNull(state.sent)
        server.reply("POST /client/v1/discussions", 201, idea("i9", ""","mine":true""").replace("published", "pending"))
        val boards = server.calls("GET", "/roadmap").size
        state.send()
        assertEquals(YuvaIdeaState.PENDING, state.sent?.state)
        assertNull(state.failure)
        assertEquals(boards + 1, server.calls("GET", "/roadmap").size)
        val sent = server.calls("POST", "/discussions")
        assertEquals(mapOf("kind" to "idea", "title" to "Dark mode", "body" to "Please"), sent.last().body)
        assertEquals(sent[0].idempotencyKey, sent[1].idempotencyKey)
    }

    @Test
    fun suggestionsTurnedOffMeanwhileHideTheButton() = runBlocking {
        val roadmap = opened(identified())
        val state = SuggestState(roadmap, this)
        state.changeTitle("Dark mode")
        state.body = "Please"
        server.reply("POST /client/v1/discussions", 403, problem(403, "suggestions_off"))
        server.reply("GET $CHANNEL/roadmap", 200, board("off"))
        state.send()
        assertEquals(R.string.yuva_roadmap_send_failed, state.failure)
        assertFalse(roadmap.canSuggest)
    }

    @Test
    fun postsAreReadAsText() {
        assertTrue(PostText.isPlain("<p>a<br>b</p>"))
        assertFalse(PostText.isPlain("<p><a href=\"https://a.example\">a</a></p>"))
        assertEquals("a <b>\nb\n\nc &lt;", PostText.paragraphs("<p>a &lt;b&gt;<br>\nb</p>\n<p>c &amp;lt;</p>"))
        assertEquals("one two 'x'", PostText.plain("<ul><li>one</li><li>two &#39;x&#39;</li></ul>"))
    }
}
