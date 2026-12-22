package dev.yuva

import java.io.File
import java.io.IOException
import java.time.Instant
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

internal class MemoryStore(private var value: StoredSession = StoredSession()) : SessionStorage {
    @Synchronized override fun load() = value
    @Synchronized override fun save(stored: StoredSession) { value = stored }
    @Synchronized override fun clear() { value = StoredSession() }
}

internal data class Recorded(
    val method: String,
    val path: String,
    val bearer: String?,
    val identityToken: String?,
    val consentText: String? = null,
    val pushToken: String? = null,
    val platform: String? = null,
    val appId: String? = null,
)

internal data class Posted(
    val path: String,
    val clientId: String,
    val conversationId: String,
    val body: String,
    val bearer: String?,
    val helpArticleId: String? = null,
    val text: String = "",
)

internal data class HelpCall(
    val method: String,
    val path: String,
    val query: Map<String, String?>,
    val body: Map<String, String>,
    val bearer: String?,
)

internal data class PageCall(
    val method: String,
    val path: String,
    val query: Map<String, String?>,
    val body: Map<String, String>,
    val bearer: String?,
    val idempotencyKey: String?,
)

internal class FakeServer : Interceptor {
    private val pages = mutableListOf<PageCall>()
    private val pageReplies = mutableMapOf<String, Pair<Int, String>>()

    @Synchronized fun reply(request: String, status: Int, body: String = "") {
        pageReplies[request] = status to body
    }

    @Synchronized fun calls(method: String, suffix: String): List<PageCall> =
        pages.filter { it.method == method && it.path.endsWith(suffix) }

    val requests = mutableListOf<Recorded>()
    val languages = mutableListOf<String?>()
    @Volatile var offline = false
    @Volatile var inboxExtra = ""
    @Volatile var greetings: Map<String, String> = emptyMap()
    @Volatile var contactExtra = ""
    @Volatile var failPush = false
    @Volatile var emailReply = 404 to ""
    val emails = mutableListOf<String?>()
    val uploads = mutableListOf<Pair<String, String>>()
    @Volatile var acceptsMessages = false
    val posts = mutableListOf<Posted>()
    private val stored = mutableListOf<Posted>()
    private val unreadTokens = mutableListOf<String?>()
    private var unreadReply = 404 to 0
    @Volatile var unreadDelay = 0L
    @Volatile var refusedTokens: Set<String> = emptySet()
    @Volatile var readReceipts = false
    val visitorIds = mutableListOf<String?>()

    val unreadCalls: List<String?> @Synchronized get() = unreadTokens.toList()

    @Synchronized fun setUnread(count: Int, status: Int = 200) {
        unreadReply = status to count
    }

    @Synchronized private fun countUnread(bearer: String?): Pair<Int, String> {
        unreadTokens += bearer
        if (offline) throw IOException("offline")
        return if (bearer in refusedTokens) 401 to "" else unreadReply.first to """{"conversations":${unreadReply.second}}"""
    }
    private val refusals = ArrayDeque<Triple<Int, String, String?>>()
    private val help = mutableListOf<HelpCall>()
    private val helpReplies = mutableMapOf<String, Pair<Int, String>>()
    private var issued = 0
    private val identifiedTokens = mutableSetOf<String>()

    val accepted: List<Posted> @Synchronized get() = stored.toList()

    val attempts: List<Posted> @Synchronized get() = posts.toList()

    @Synchronized fun helpCalls(suffix: String): List<HelpCall> = help.filter { it.path.endsWith(suffix) }

    @Synchronized fun replyHelp(request: String, status: Int, body: String = "") {
        helpReplies[request] = status to body
    }

    @Synchronized fun refuse(status: Int, code: String, retryAfter: String? = null) {
        refusals += Triple(status, code, retryAfter)
    }

    private fun field(text: String, name: String): String {
        val json = runCatching { YuvaClient.json.parseToJsonElement(text).jsonObject }.getOrNull()
        if (json != null) return json[name]?.jsonPrimitive?.contentOrNull.orEmpty()
        return text.substringAfter("name=\"$name\"", "").substringAfter("\r\n\r\n", "").substringBefore("\r\n")
    }

    private fun receive(path: String, text: String, bearer: String?): Triple<Int, String, String?> {
        val clientId = field(text, "client_id")
        val asked = path.split("/").getOrNull(4)
        val found = stored.firstOrNull { it.clientId == clientId }
        val id = found?.conversationId ?: asked ?: "new${stored.size + 1}"
        val post = Posted(path, clientId, id, field(text, "body"), bearer, field(text, "help_article_id").ifEmpty { null }, text)
        posts += post
        refusals.removeFirstOrNull()?.let { (status, code, retryAfter) ->
            return Triple(status, """{"status":$status,"code":"$code","detail":"refused"}""", retryAfter)
        }
        if (!acceptsMessages) return Triple(404, "", null)
        if (found == null) stored += post
        val answer = if (asked != null) message(post) else """{"conversation":${conversation(id)},"message":${message(post)}}"""
        return Triple(201, answer, null)
    }

    private fun message(post: Posted) =
        """{"id":"m-${post.clientId}","conversation_id":"${post.conversationId}","direction":"in",""" +
            """"author":{"type":"contact"},"body":"${post.body}","client_id":"${post.clientId}",""" +
            """"attachments":[],"created_at":"2099-01-01T00:00:00Z"}"""

    private fun conversation(id: String) =
        """{"id":"$id","kind":"conversation","subject":"","status":"open","created_at":"2026-01-01T00:00:00Z"}"""

    private fun read(path: String): String {
        val parts = path.trim('/').split("/")
        if (parts.size == 3) return items(stored.map { it.conversationId }.distinct().map(::conversation))
        if (parts.size == 4) return conversation(parts[3])
        return items(stored.filter { it.conversationId == parts[3] }.reversed().map(::message))
    }

    private fun items(values: List<String>) = """{"items":${values.joinToString(",", "[", "]")}}"""

    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        val bearer = request.header("Authorization")?.removePrefix("Bearer ")
        return when (request.url.encodedPath) {
            "/client/v1/realtime" -> throw IOException("no socket")
            "/client/v1/unread" -> countUnread(bearer).let { (code, body) ->
                Thread.sleep(unreadDelay)
                response(request, code, body, null)
            }
            else -> answer(request)
        }
    }

    private fun response(request: Request, code: Int, body: String, retryAfter: String?) = Response.Builder()
        .request(request)
        .protocol(Protocol.HTTP_1_1)
        .code(code)
        .message("")
        .body(body.toResponseBody(YuvaClient.JSON_TYPE))
        .apply { retryAfter?.let { header("Retry-After", it) } }
        .build()

    @Synchronized private fun answer(request: Request): Response {
        val text = request.body?.let { Buffer().also(it::writeTo).readUtf8() }.orEmpty()
        val fields = runCatching { YuvaClient.json.parseToJsonElement(text).jsonObject }.getOrNull()
        val identity = fields?.get("identity_token")?.jsonPrimitive?.contentOrNull
        languages += request.header("Accept-Language")
        requests += Recorded(
            request.method,
            request.url.encodedPath,
            request.header("Authorization")?.removePrefix("Bearer "),
            identity,
            fields?.get("consent_text")?.jsonPrimitive?.contentOrNull,
            fields?.get("token")?.jsonPrimitive?.contentOrNull,
            fields?.get("platform")?.jsonPrimitive?.contentOrNull,
            fields?.get("app_id")?.jsonPrimitive?.contentOrNull,
        )
        if (offline) throw IOException("offline")
        val path = request.url.encodedPath
        pageReplies[request.method + " " + path]?.let { (code, body) ->
            pages += PageCall(
                request.method,
                path,
                request.url.queryParameterNames.associateWith { request.url.queryParameter(it) },
                fields.orEmpty().mapValues { it.value.jsonPrimitive.content },
                request.header("Authorization")?.removePrefix("Bearer "),
                request.header("Idempotency-Key"),
            )
            return response(request, code, body, null)
        }
        if (path.startsWith(HELP)) {
            help += HelpCall(
                request.method,
                path,
                request.url.queryParameterNames.associateWith { request.url.queryParameter(it) },
                fields.orEmpty().mapValues { it.value.jsonPrimitive.content },
                request.header("Authorization"),
            )
        }
        if (request.body?.contentType()?.type == "multipart") uploads += path to text
        val subscription = path.startsWith("/client/v1/subscriptions/")
        var retryAfter: String? = null
        val (code, body) = when {
            path.startsWith(HELP) ->
                helpReplies[request.method + " " + path.removePrefix(HELP)] ?: (404 to """{"status":404,"code":"not_found"}""")
            readReceipts && path.endsWith("/read") -> 200 to """{"conversation_id":"c1","unread":false}"""
            request.method == "POST" && path.startsWith("/client/v1/conversations") -> {
                val (status, answer, wait) = receive(path, text, request.header("Authorization")?.removePrefix("Bearer "))
                retryAfter = wait
                status to answer
            }
            request.method == "GET" && acceptsMessages && path.startsWith("/client/v1/conversations") -> 200 to read(path)
            request.method == "DELETE" && path == "/client/v1/session" -> 204 to ""
            request.method == "POST" && path == "/client/v1/session" -> {
                val token = "t${++issued}"
                visitorIds += fields?.get("visitor_id")?.jsonPrimitive?.contentOrNull
                if (identity != null) identifiedTokens += token
                201 to session(token, identity != null)
            }
            request.method == "GET" && path == "/client/v1/session" &&
                request.header("Authorization")?.removePrefix("Bearer ") in refusedTokens -> 401 to ""
            request.method == "GET" && path == "/client/v1/session" -> 200 to session(null, false)
            request.method == "GET" && path == "/client/v1/channels/pk" -> 200 to inbox()
            request.method == "POST" && path == "/client/v1/push-devices" ->
                if (failPush) {
                    500 to ""
                } else {
                    val token = fields?.get("token")?.jsonPrimitive?.contentOrNull
                    200 to """{"id":"dev-$token","platform":"android","app_id":"dev.test","created_at":"2099-01-01T00:00:00Z","updated_at":"2099-01-01T00:00:00Z"}"""
                }
            request.method == "DELETE" && path.startsWith("/client/v1/push-devices/") -> 204 to ""
            request.method == "PUT" && path == "/client/v1/contact/email" -> {
                emails += fields?.get("email")?.jsonPrimitive?.contentOrNull
                emailReply
            }
            request.method == "GET" && path.startsWith("/client/v1/attachments/") -> 200 to "file"
            request.method == "GET" && path == "/client/v1/subscriptions" -> 200 to SUBSCRIPTIONS
            request.method == "PUT" && subscription ->
                if (request.header("Authorization")?.removePrefix("Bearer ") in identifiedTokens) {
                    200 to """{"state":"${if (path.endsWith("/double")) "pending" else "subscribed"}"}"""
                } else {
                    403 to """{"status":403,"code":"identity_required","detail":"only signed-in users"}"""
                }
            request.method == "DELETE" && subscription -> 204 to ""
            else -> 404 to ""
        }
        return response(request, code, body, retryAfter)
    }

    private fun session(token: String?, identified: Boolean): String {
        val tokenField = token?.let { "\"token\":\"$it\"," }.orEmpty()
        return """{$tokenField"expires_at":"2099-01-01T00:00:00Z",""" +
            """"contact":{"id":"c1","name":"Ada","identified":$identified$contactExtra},""" +
            """"inbox":${inbox()}}"""
    }

    private fun greeting() = greetings[languages.last()]?.let { """"greeting":"$it"""" }.orEmpty()

    private fun inbox() = """{"id":"i1","name":"Acme","branding":{${greeting()}},"default_locale":"en","timezone":"UTC",""" +
        """"mode":"live","open_now":true,"feedback_categories":[]$inboxExtra}"""
}

private const val HELP = "/client/v1/channels/pk/help"

private const val SUBSCRIPTIONS = """{"items":[""" +
    """{"list":{"id":"news","name":"News","description":"Monthly","double_opt_in":false},"state":"subscribed"},""" +
    """{"list":{"id":"double","name":"Beta","description":"","double_opt_in":true}}]}"""

internal const val IDENTITY_TOKEN = "e30.eyJzdWIiOiJ1MSJ9.sig"

private const val ANOTHER_IDENTITY_TOKEN = "e30.eyJzdWIiOiJ1MiJ9.sig"

internal fun client(
    server: FakeServer,
    store: MemoryStore,
    maxAttachmentSize: Long = YuvaConfiguration.DEFAULT_MAX_ATTACHMENT_SIZE,
    outbox: File? = null,
    identity: (suspend () -> String?)? = null,
) = YuvaClient(
    YuvaConfiguration("https://yuva.test", "pk", identity, maxAttachmentSize),
    OkHttpClient.Builder().addInterceptor(server).build(),
    store,
    null,
    "dev.test",
    clock = { 0 },
    outboxStore = OutboxStore(outbox),
)

private fun saved(token: String) = StoredSession(token = token, expiresAt = Instant.now().plusSeconds(3600), subject = "u1")

class SignOutTest {
    @Test
    fun revokesTheStoredTokenWhenItWasNeverLoaded() = runBlocking {
        val server = FakeServer()
        val store = MemoryStore(saved("old"))

        client(server, store) { IDENTITY_TOKEN }.signOut()

        assertEquals(listOf(Recorded("DELETE", "/client/v1/session", "old", null)), server.requests)
        assertNull(store.load().token)
        assertEquals(emptyList<String>(), store.load().pendingRevoke)
    }

    @Test
    fun keepsAPendingRevokeWhenOfflineAndRetriesBeforeTheNextSession() = runBlocking {
        val server = FakeServer()
        val store = MemoryStore(saved("old"))
        server.offline = true

        client(server, store) { IDENTITY_TOKEN }.signOut()

        assertNull(store.load().token)
        assertEquals(listOf("old"), store.load().pendingRevoke)

        server.offline = false
        val before = server.requests.size
        client(server, store).start()

        val after = server.requests.drop(before)
        assertEquals(listOf("DELETE", "POST"), after.map { it.method })
        assertEquals("old", after.first().bearer)
        assertNull(after.last().identityToken)
        assertEquals(emptyList<String>(), store.load().pendingRevoke)
        assertEquals("t1", store.load().token)
    }

    @Test
    fun aStartRacingSignOutLeavesNoIdentifiedSession() = runBlocking {
        val server = FakeServer()
        val store = MemoryStore()
        val yuva = client(server, store) {
            delay(200)
            IDENTITY_TOKEN
        }

        val starting = async { runCatching { yuva.start() } }
        delay(50)
        yuva.signOut()
        starting.await()

        val identified = server.requests.filter { it.method == "POST" && it.identityToken != null }
        assertEquals(1, identified.size)
        assertTrue(server.requests.any { it.method == "DELETE" && it.bearer == "t1" })
        assertNull(store.load().token)
        assertEquals(emptyList<String>(), store.load().pendingRevoke)

        yuva.start()
        assertNull(server.requests.last { it.method == "POST" }.identityToken)
        assertEquals(1, server.requests.count { it.method == "POST" && it.identityToken != null })
    }

    @Test
    fun theNextUserDoesNotGetTheHelpAnswers() = runBlocking {
        val server = FakeServer()
        val article = YuvaHelpArticle(id = "a1", locale = "en", title = "Hi", updatedAt = Instant.EPOCH)
        val yuva = client(server, MemoryStore(saved("old"))) { ANOTHER_IDENTITY_TOKEN }
        yuva.keepHelpRating(YuvaHelpRating.UP, article)
        yuva.start()
        assertNull(yuva.helpRating(article))

        yuva.keepHelpRating(YuvaHelpRating.UP, article)
        yuva.signOut()
        assertNull(yuva.helpRating(article))
    }

    @Test
    fun refusesAnAttachmentLargerThanTheLimitBeforeUploading() = runBlocking {
        val server = FakeServer()
        val yuva = client(server, MemoryStore(), maxAttachmentSize = 10)
        try {
            yuva.sendMessage("c1", "", listOf(YuvaUpload("big.jpg", "image/jpeg", ByteArray(11))))
            fail("expected attachment_too_large")
        } catch (error: YuvaException) {
            assertEquals("attachment_too_large", error.code)
        }
        assertTrue(server.requests.isEmpty())
    }
}
