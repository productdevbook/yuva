package dev.yuva

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.SystemClock
import java.io.File
import java.io.IOException
import java.time.Instant
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.min
import kotlin.math.pow
import kotlin.random.Random
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNamingStrategy
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

class YuvaConfiguration(
    val serverUrl: String,
    val channelKey: String,
    val identityToken: (suspend () -> String?)? = null,
    val maxAttachmentSize: Long = DEFAULT_MAX_ATTACHMENT_SIZE,
    val sendsClientInfo: Boolean = true,
) {
    companion object {
        const val DEFAULT_MAX_ATTACHMENT_SIZE: Long = 25L * 1024 * 1024
    }
}

class YuvaClient internal constructor(
    val configuration: YuvaConfiguration,
    httpClient: OkHttpClient,
    private val store: SessionStorage,
    private val context: Context?,
    private val appId: String? = context?.packageName,
    clock: () -> Long = SystemClock::elapsedRealtime,
    internal val files: AttachmentStore<Bitmap> =
        AttachmentStore(context?.let { File(it.cacheDir, "yuva/${configuration.channelKey}") }),
    outboxStore: OutboxStore =
        OutboxStore(context?.let { File(it.noBackupFilesDir, "yuva/${configuration.channelKey}/outbox") }),
) {
    constructor(context: Context, configuration: YuvaConfiguration, httpClient: OkHttpClient = OkHttpClient()) : this(
        configuration,
        httpClient,
        SessionStore(context.applicationContext, configuration.channelKey),
        context.applicationContext,
    )

    internal val appContext: Context get() = checkNotNull(context)
    private val http = httpClient.newBuilder().pingInterval(0, TimeUnit.SECONDS).build()
    private val base: HttpUrl = configuration.serverUrl.trimEnd('/').toHttpUrl()
    internal val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val sessionLock = Mutex()
    private val shared = MutableSharedFlow<YuvaEvent>(extraBufferCapacity = 256, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    private var realtime: Job? = null
    private var pushJob: Job? = null
    private val pushLock = Any()

    val updates: YuvaUpdates = YuvaUpdates(context, scope, clock) {
        decode<ChannelSettings>(publicRequest("GET", "")).appUpdate
    }

    internal val outboxQueue = OutboxQueue(
        outboxStore,
        scope,
        storedSubject = { store.load().subject },
        limits = { attachmentLimits },
        changed = { shared.tryEmit(YuvaEvent.OutboxChanged(it)) },
    ) { deliver(it, outboxStore.stored(it)) }

    val outbox: YuvaOutbox = YuvaOutbox(outboxQueue)

    private class Access(val token: String, val subject: String?)

    @Volatile private var access: Access? = null
    private val token: String? get() = access?.token
    @Volatile private var identityEnabled = true
    @Volatile private var lastEventId = 0L
    private val helpRatings = ConcurrentHashMap<String, YuvaHelpRating>()
    @Volatile private var pushToken: String? = null
    @Volatile private var pushPaused = false
    @Volatile private var pushDirty = false

    @Volatile var session: YuvaSession? = null
        private set
    @Volatile internal var sessionLanguage: String? = null
        private set

    fun events(): SharedFlow<YuvaEvent> = shared.asSharedFlow()

    init {
        PushRegistry.add(this)?.let(::setPushToken)
        Foreground.add(this)
        scope.launch { files.clearFormerLayout() }
        scope.launch {
            shared.subscriptionCount.map { it > 0 }.distinctUntilChanged().collect { active ->
                if (active) startRealtime() else stopRealtime()
            }
        }
    }

    suspend fun start(): YuvaSession {
        flushOutbox()
        sessionToken()
        return session ?: refreshSession()
    }

    suspend fun refreshSession(): YuvaSession =
        Locale.getDefault().toLanguageTag().let { language ->
            request<YuvaSession>("GET", "client/v1/session").also {
                session = it
                sessionLanguage = language
                updates.apply(it.inbox.appUpdate)
            }
        }

    suspend fun identify(): YuvaSession {
        identityEnabled = true
        pushPaused = false
        sessionToken(fresh = true)
        restartRealtime()
        return start()
    }

    suspend fun signOut() {
        sessionLock.withLock {
            stopRealtime()
            identityEnabled = false
            pushPaused = true
            synchronized(pushLock) { pushJob?.cancel(); pushJob = null }
            val stored = store.load()
            deletePushDevice(stored)
            val pending = (stored.pendingRevoke + listOfNotNull(token, stored.token)).distinct()
            access = null
            session = null
            sessionLanguage = null
            lastEventId = 0
            files.clear()
            helpRatings.clear()
            outboxQueue.signedOut()
            store.save(StoredSession(pendingRevoke = pending))
            revoke(pending)
        }
        if (shared.subscriptionCount.value > 0) startRealtime()
    }

    fun setPushToken(token: String) {
        pushToken = token
        pushPaused = false
        schedulePush()
    }

    suspend fun conversations(
        kind: List<YuvaConversationKind> = emptyList(),
        cursor: String? = null,
        limit: Int? = null,
    ): YuvaPage<YuvaConversation> {
        val kinds = if (kind.isEmpty()) emptyList() else listOf("kind" to kind.joinToString(",") { it.value })
        return request("GET", "client/v1/conversations", query = paging(cursor, limit) + kinds)
    }

    suspend fun conversation(id: String): YuvaConversation = request("GET", "client/v1/conversations/$id")

    suspend fun messages(
        conversationId: String,
        order: YuvaOrder = YuvaOrder.DESC,
        cursor: String? = null,
        limit: Int? = null,
    ): YuvaPage<YuvaMessage> = request(
        "GET",
        "client/v1/conversations/$conversationId/messages",
        query = listOf("order" to order.value) + paging(cursor, limit),
    )

    suspend fun startConversation(
        body: String,
        subject: String? = null,
        attachments: List<YuvaUpload> = emptyList(),
        clientId: String = UUID.randomUUID().toString(),
        helpArticleId: String? = null,
    ): YuvaConversationStarted = request(
        "POST",
        "client/v1/conversations",
        body = Body(
            mapOf("body" to body, "client_id" to clientId, "subject" to subject, "help_article_id" to helpArticleId),
            attachments,
            clientInfo = clientInfo(),
        ),
    )

    suspend fun sendMessage(
        conversationId: String,
        body: String,
        attachments: List<YuvaUpload> = emptyList(),
        clientId: String = UUID.randomUUID().toString(),
    ): YuvaMessage = request(
        "POST",
        "client/v1/conversations/$conversationId/messages",
        body = Body(mapOf("body" to body, "client_id" to clientId), attachments, clientInfo = clientInfo()),
    )

    suspend fun markRead(conversationId: String, messageId: String? = null): YuvaReadState =
        request("POST", "client/v1/conversations/$conversationId/read", body = Body(mapOf("message_id" to messageId)))

    suspend fun rate(conversationId: String, rating: YuvaRating, comment: String? = null): YuvaConversation =
        request(
            "POST",
            "client/v1/conversations/$conversationId/rating",
            body = Body(mapOf("rating" to rating.value, "comment" to comment?.trim()?.takeIf { it.isNotEmpty() })),
        )

    suspend fun setTyping(conversationId: String, typing: Boolean) {
        requestRaw(
            "POST",
            "client/v1/conversations/$conversationId/typing",
            body = Body(json = buildJsonObject { put("typing", typing) }),
        )
    }

    suspend fun setContactEmail(email: String): YuvaContact =
        request<YuvaContact>("PUT", "client/v1/contact/email", body = Body(mapOf("email" to email))).also(::updateSession)

    private fun updateSession(contact: YuvaContact) {
        session?.takeIf { it.contact.id == contact.id }?.let { session = it.copy(contact = contact) }
    }

    suspend fun subscriptions(): List<YuvaSubscription> =
        request<YuvaPage<YuvaSubscription>>("GET", "client/v1/subscriptions").items

    suspend fun subscribe(listId: String, consentText: String): YuvaSubscriptionState =
        request<SubscriptionStatus>(
            "PUT",
            "client/v1/subscriptions/$listId",
            body = Body(mapOf("consent_text" to consentText)),
        ).state

    suspend fun unsubscribe(listId: String) {
        requestRaw("DELETE", "client/v1/subscriptions/$listId")
    }

    suspend fun attachment(id: String): ByteArray = requestRaw("GET", "client/v1/attachments/$id")

    suspend fun upload(uri: Uri): YuvaUpload = withContext(Dispatchers.IO) {
        PickedFile.of(appContext, uri).read(attachmentLimits)
    }

    internal val attachmentLimits: YuvaAttachmentLimits
        get() {
            val channel = session?.inbox?.attachments ?: YuvaAttachmentLimits()
            return channel.copy(maxBytes = minOf(channel.maxBytes, configuration.maxAttachmentSize))
        }

    internal suspend fun download(item: YuvaAttachment): File? {
        files.file(item)?.let { return it }
        val generation = files.generation
        val bytes = attachment(item.id)
        return withContext(Dispatchers.IO) { files.write(bytes, item, generation) }
    }

    suspend fun sendFeedback(
        feedback: YuvaFeedback,
        device: YuvaDeviceInfo = YuvaDeviceInfo.current(appContext),
    ): YuvaConversationStarted {
        val fields = mapOf(
            "category" to feedback.categoryKey,
            "body" to feedback.body,
            "client_id" to feedback.clientId,
            "subject" to feedback.subject,
            "email" to feedback.email,
            "screen" to (feedback.screen ?: device.screen),
            "app_version" to device.appVersion,
            "build" to device.build,
            "os" to device.os,
            "os_version" to device.osVersion,
            "device_model" to device.deviceModel,
            "locale" to device.locale,
            "installation_id" to device.installationId,
        )
        val body = if (feedback.screenshots.isEmpty()) {
            Body(json = buildJsonObject {
                fields.forEach { (key, value) -> if (value != null) put(key, value) }
                put("allow_email", feedback.allowEmail)
            })
        } else {
            Body(fields + ("allow_email" to feedback.allowEmail.toString()), feedback.screenshots)
        }
        return request("POST", "client/v1/feedback", body = body)
    }

    // Help center

    suspend fun publicInbox(): YuvaInbox = decode(publicRequest("GET", ""))

    suspend fun help(locale: String? = null): YuvaHelp = decode(publicRequest("GET", "/help", helpLocale(locale)))

    suspend fun searchHelp(
        query: String,
        locale: String? = null,
        limit: Int? = null,
        final: Boolean = false,
    ): YuvaHelpSearchResults {
        val options = listOfNotNull(limit?.let { "limit" to it.toString() }, if (final) "final" to "true" else null)
        return decode(publicRequest("GET", "/help/search", listOf("q" to query) + helpLocale(locale) + options))
    }

    suspend fun helpCollection(id: String, locale: String? = null): YuvaHelpCollectionDetail =
        decode(publicRequest("GET", "/help/collections/$id", helpLocale(locale)))

    suspend fun helpArticle(id: String, locale: String? = null): YuvaHelpArticle =
        decode(publicRequest("GET", "/help/articles/$id", helpLocale(locale)))

    suspend fun rateHelpArticle(
        id: String,
        rating: YuvaHelpRating,
        previous: YuvaHelpRating? = null,
        locale: String,
        search: String? = null,
    ) {
        val fields = mapOf("rating" to rating.value, "previous" to previous?.value, "locale" to locale, "search" to search)
        publicRequest("POST", "/help/articles/$id/reactions", body = Body(fields))
    }

    suspend fun helpSearchClicked(query: String, locale: String, articleId: String) {
        val fields = mapOf("q" to query, "locale" to locale, "article_id" to articleId)
        publicRequest("POST", "/help/searches/click", body = Body(fields))
    }

    private fun helpLocale(locale: String?) = listOf("locale" to (locale ?: Locale.getDefault().toLanguageTag()))

    internal fun helpRating(article: YuvaHelpArticle): YuvaHelpRating? = helpRatings[ratingKey(article)]

    internal fun keepHelpRating(rating: YuvaHelpRating, article: YuvaHelpArticle) {
        helpRatings[ratingKey(article)] = rating
    }

    private fun ratingKey(article: YuvaHelpArticle) = article.id + " " + article.locale

    internal suspend fun refreshAfterHelpWentOff() {
        if (session != null) refetchInbox()
    }

    // Outbox

    internal fun flushOutbox() {
        scope.launch { outboxQueue.flush() }
    }

    private suspend fun deliver(entry: OutboxEntry, files: List<StoredUpload>): OutboxDelivery {
        if (files.any { !it.file.canRead() }) throw OutboxAttachmentMissing()
        val id = entry.conversationId
        val path = if (id == null) "client/v1/conversations" else "client/v1/conversations/$id/messages"
        val fields = mapOf(
            "body" to entry.body,
            "client_id" to entry.clientId,
            "help_article_id" to entry.helpArticleId.takeIf { id == null },
        )
        val body = Body(fields, clientInfo = clientInfo(), stored = files)
        val current = outboxToken(entry)
        val answer = try {
            send("POST", path, emptyList(), body, current)
        } catch (error: YuvaException) {
            if (error.status != 401) throw error
            if (token == current) dropSession()
            val renewed = outboxToken(entry)
            restartRealtime()
            send("POST", path, emptyList(), body, renewed)
        }
        if (id != null) return OutboxDelivery(decode(answer), null)
        val started = decode<YuvaConversationStarted>(answer)
        return OutboxDelivery(started.message, started.conversation)
    }

    private suspend fun outboxToken(entry: OutboxEntry): String {
        val owner = outboxQueue.owner()
        fun isAnotherUsers() = access?.let { it.subject != owner } == true
        if (isAnotherUsers()) sessionLock.withLock { }
        val current = sessionToken(fresh = isAnotherUsers())
        val now = access
        if (now == null || now.token != current || !outboxQueue.holds(entry, now.subject)) {
            throw IOException("the session changed")
        }
        return current
    }

    // Session

    private suspend fun sessionToken(fresh: Boolean = false): String {
        if (!fresh) token?.let { return it }
        return sessionLock.withLock {
            if (!fresh) token?.let { return@withLock it }
            beginSession(fresh)
        }
    }

    private suspend fun revoke(tokens: List<String>) {
        val left = tokens.filterNot { revoke(it) }
        val stored = store.load().copy(pendingRevoke = left)
        if (left.isEmpty() && stored.token == null && stored.visitorId == null) store.clear() else store.save(stored)
    }

    private suspend fun revoke(token: String): Boolean = try {
        send("DELETE", "client/v1/session", emptyList(), null, token)
        true
    } catch (error: YuvaException) {
        error.status != 429 && error.status < 500
    } catch (error: CancellationException) {
        throw error
    } catch (_: Exception) {
        false
    }

    private suspend fun beginSession(fresh: Boolean): String {
        store.load().pendingRevoke.takeIf { it.isNotEmpty() }?.let { revoke(it) }
        val stored = store.load()
        val identity = if (identityEnabled) configuration.identityToken?.invoke() else null
        val subject = identity?.let(IdentityToken::subject)
        if (subject != null) outboxQueue.adopt(subject)
        val saved = stored.token
        if (!fresh && saved != null && stored.subject == subject &&
            (stored.expiresAt ?: Instant.EPOCH).isAfter(Instant.now().plusSeconds(60))
        ) {
            try {
                val info = decode<YuvaSession>(send("GET", "client/v1/session", emptyList(), null, saved))
                apply(info, saved, subject, stored)
                return saved
            } catch (error: YuvaException) {
                if (error.status != 401 && error.status != 403) throw error
            }
        }
        val created = decode<SessionResponse>(
            send(
                "POST",
                "client/v1/session",
                emptyList(),
                Body(json = sessionRequest(identity, stored.visitorId)),
                null,
            ),
        )
        apply(created.session, created.token, subject, stored)
        return created.token
    }

    private val clientInfoValue: JsonElement? by lazy { context?.let(ClientInfo::current) }

    private fun clientInfo(): JsonElement? = if (configuration.sendsClientInfo) clientInfoValue else null

    private fun sessionRequest(identity: String?, visitorId: String?): JsonElement = buildJsonObject {
        put("channel_key", configuration.channelKey)
        identity?.let { put("identity_token", it) }
        visitorId?.let { put("visitor_id", it) }
        clientInfo()?.let { put("client_info", it) }
    }

    private fun apply(info: YuvaSession, newToken: String, subject: String?, stored: StoredSession) {
        if (token != newToken) lastEventId = 0
        if (stored.isAnotherUser(subject)) {
            files.clear()
            helpRatings.clear()
        }
        outboxQueue.adopt(subject)
        access = Access(newToken, subject)
        session = info
        sessionLanguage = Locale.getDefault().toLanguageTag()
        updates.apply(info.inbox.appUpdate)
        // Unlocked, the registration job can read pushJob before it is assigned and register itself twice.
        synchronized(pushLock) { if (pushJob?.isActive != true) schedulePush() }
        store.save(
            stored.copy(
                token = newToken,
                expiresAt = info.expiresAt,
                subject = subject,
                visitorId = info.visitorId ?: if (info.contact.identified) null else stored.visitorId,
            ),
        )
    }

    private fun schedulePush() = synchronized(pushLock) {
        if (pushToken == null || pushPaused || appId.isNullOrEmpty()) return@synchronized
        if (pushJob?.isActive == true) {
            pushDirty = true
            return@synchronized
        }
        pushJob = scope.launch { registerPush() }
    }

    private suspend fun registerPush() {
        var attempt = 0
        while (currentCoroutineContext().isActive) {
            val token = pushToken ?: return
            val app = appId ?: return
            if (pushPaused) return
            try {
                val device = request<PushDevice>(
                    "POST",
                    "client/v1/push-devices",
                    body = Body(mapOf("platform" to "android", "token" to token, "app_id" to app)),
                )
                store.save(store.load().copy(pushDeviceId = device.id))
                val again = synchronized(pushLock) {
                    if (pushDirty) {
                        pushDirty = false
                    } else {
                        pushJob = null
                    }
                    pushJob != null
                }
                if (!again) return
                attempt = 0
            } catch (error: CancellationException) {
                throw error
            } catch (error: YuvaException) {
                if (error.status in 400..499 && error.status != 429) return
                if (!pushBackoff(attempt++)) return
            } catch (_: Exception) {
                if (!pushBackoff(attempt++)) return
            }
        }
    }

    private suspend fun pushBackoff(attempt: Int): Boolean {
        if (attempt >= 8) return false
        delay((min(60.0, 2.0.pow(attempt)) * Random.nextDouble(0.75, 1.25) * 1000).toLong())
        return true
    }

    private suspend fun deletePushDevice(stored: StoredSession) {
        val id = stored.pushDeviceId ?: return
        val bearer = token ?: stored.token ?: return
        try {
            send("DELETE", "client/v1/push-devices/$id", emptyList(), null, bearer)
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
        }
    }

    private fun dropSession() {
        access = null
        store.save(store.load().copy(token = null, expiresAt = null))
    }

    // HTTP

    internal class Body(
        val fields: Map<String, String?> = emptyMap(),
        val files: List<YuvaUpload> = emptyList(),
        val json: JsonElement? = null,
        val clientInfo: JsonElement? = null,
        val stored: List<StoredUpload> = emptyList(),
    ) {
        fun toRequestBody(): RequestBody {
            if (files.isEmpty() && stored.isEmpty()) {
                val element = json ?: JsonObject(
                    fields.filterValues { it != null }.mapValues<String, String?, JsonElement> { JsonPrimitive(it.value) } +
                        (clientInfo?.let { mapOf("client_info" to it) } ?: emptyMap()),
                )
                return element.toString().toRequestBody(JSON_TYPE)
            }
            val builder = MultipartBody.Builder().setType(MultipartBody.FORM)
            fields.forEach { (name, value) -> if (value != null) builder.addFormDataPart(name, value) }
            clientInfo?.let { builder.addFormDataPart("client_info", it.toString()) }
            files.forEach { file ->
                builder.addFormDataPart("files", file.filename, file.data.toRequestBody(file.contentType.toMediaType()))
            }
            stored.forEach { builder.addFormDataPart("files", it.filename, it.file.asRequestBody(it.contentType.toMediaTypeOrNull())) }
            return builder.build()
        }
    }

    private fun url(path: String, query: List<Pair<String, String>> = emptyList()): HttpUrl =
        base.newBuilder().addPathSegments(path).apply { query.forEach { (k, v) -> addQueryParameter(k, v) } }.build()

    private fun paging(cursor: String?, limit: Int?): List<Pair<String, String>> =
        listOfNotNull(cursor?.let { "cursor" to it }, limit?.let { "limit" to it.toString() })

    private suspend inline fun <reified T> request(
        method: String,
        path: String,
        query: List<Pair<String, String>> = emptyList(),
        body: Body? = null,
    ): T = decode(requestRaw(method, path, query, body))

    private suspend fun requestRaw(
        method: String,
        path: String,
        query: List<Pair<String, String>> = emptyList(),
        body: Body? = null,
    ): ByteArray {
        if (body != null && body.files.any { it.data.size > configuration.maxAttachmentSize }) {
            throw YuvaException(413, "attachment_too_large", "an attachment is larger than the server allows")
        }
        val limits = session?.inbox?.attachments
        if (body != null && limits != null) {
            body.files.firstNotNullOfOrNull(limits::refusal)?.let { throw it.error }
        }
        val current = sessionToken()
        return try {
            send(method, path, query, body, current)
        } catch (error: YuvaException) {
            if (error.status != 401) throw error
            if (token == current) dropSession()
            val renewed = sessionToken(fresh = true)
            restartRealtime()
            send(method, path, query, body, renewed)
        }
    }

    private suspend fun publicRequest(
        method: String,
        path: String,
        query: List<Pair<String, String>> = emptyList(),
        body: Body? = null,
    ): ByteArray = send(method, "client/v1/channels/${configuration.channelKey}$path", query, body, null)

    private suspend fun send(
        method: String,
        path: String,
        query: List<Pair<String, String>>,
        body: Body?,
        bearer: String?,
    ): ByteArray {
        val request = Request.Builder()
            .url(url(path, query))
            .header("Accept", "application/json")
            .header("Accept-Language", Locale.getDefault().toLanguageTag())
            .method(method, body?.toRequestBody() ?: if (method == "GET" || method == "DELETE") null else "{}".toRequestBody(JSON_TYPE))
            .apply { if (bearer != null) bearer(bearer) }
            .build()
        return execute(request)
    }

    private suspend fun execute(request: Request): ByteArray {
        val response = http.newCall(request).await()
        return try {
            withContext(Dispatchers.IO) { read(response) }
        } catch (error: CancellationException) {
            response.close()
            throw error
        }
    }

    private fun read(response: Response): ByteArray {
        response.use {
            val bytes = it.body.bytes()
            if (!it.isSuccessful) {
                val problem = runCatching { json.decodeFromString<Problem>(bytes.decodeToString()) }.getOrNull()
                throw YuvaException(it.code, problem?.code ?: "http_${it.code}", problem?.detail ?: problem?.title)
                    .also { error -> error.retryAfter = retryAfter(it) }
            }
            return bytes
        }
    }

    private fun retryAfter(response: Response): Long? =
        response.header("Retry-After")?.toLongOrNull()?.takeIf { it >= 0 }?.coerceIn(1, 24 * 3600)

    private inline fun <reified T> decode(bytes: ByteArray): T = json.decodeFromString(bytes.decodeToString())

    private fun Request.Builder.bearer(value: String) = header("Authorization", "Bearer $value")

    // Realtime

    private fun startRealtime() {
        if (realtime?.isActive == true) return
        realtime = scope.launch { runRealtime() }
    }

    private fun stopRealtime() {
        realtime?.cancel()
        realtime = null
    }

    private fun restartRealtime() {
        if (realtime == null) return
        stopRealtime()
        startRealtime()
    }

    private suspend fun runRealtime() {
        val attempt = AtomicInteger(0)
        val connectedBefore = AtomicBoolean(false)
        while (scope.isActive) {
            try {
                val current = sessionToken()
                val query = if (lastEventId > 0) listOf("last_event_id" to lastEventId.toString()) else emptyList()
                val request = Request.Builder()
                    .url(url("client/v1/realtime", query))
                    .header("Sec-WebSocket-Protocol", "yuva, yuva.token.$current")
                    .header("Accept-Language", Locale.getDefault().toLanguageTag())
                    .build()
                val closed = CompletableDeferred<Int>()
                val socket = http.newWebSocket(
                    request,
                    object : WebSocketListener() {
                        override fun onMessage(webSocket: WebSocket, text: String) {
                            if (handle(text)) {
                                attempt.set(0)
                                if (connectedBefore.getAndSet(true)) scope.launch { refetchInbox() }
                            }
                        }

                        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                            webSocket.close(1000, null)
                            closed.complete(code)
                        }

                        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                            closed.complete(code)
                        }

                        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                            closed.complete(-1)
                        }
                    },
                )
                val code = try {
                    closed.await()
                } finally {
                    socket.cancel()
                }
                shared.tryEmit(YuvaEvent.ConnectionChanged(false))
                if (code == 1008) {
                    lastEventId = 0
                    dropSession()
                    shared.tryEmit(YuvaEvent.ResyncRequired)
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                shared.tryEmit(YuvaEvent.ConnectionChanged(false))
            }
            val wait = min(30.0, 2.0.pow(attempt.getAndIncrement().toDouble())) * Random.nextDouble(0.75, 1.25)
            delay((wait * 1000).toLong())
        }
    }

    private suspend fun refetchInbox() {
        val info = runCatching { refreshSession() }.getOrNull() ?: return
        shared.tryEmit(YuvaEvent.InboxUpdated(info.inbox))
    }

    internal fun handle(text: String): Boolean {
        val message = runCatching { json.parseToJsonElement(text).jsonObject }.getOrNull() ?: return false
        message["id"]?.jsonPrimitive?.longOrNull?.let { lastEventId = maxOf(lastEventId, it) }
        val data = message["data"]
        fun <T> payload(decode: (JsonElement) -> T): T? = data?.let { runCatching { decode(it) }.getOrNull() }
        val event: YuvaEvent? = when (message["type"]?.jsonPrimitive?.contentOrNull) {
            "ready" -> {
                message["last_event_id"]?.jsonPrimitive?.longOrNull?.let { lastEventId = maxOf(lastEventId, it) }
                shared.tryEmit(YuvaEvent.ConnectionChanged(true))
                flushOutbox()
                return true
            }
            "resync_required" -> YuvaEvent.ResyncRequired
            "conversation.created" -> payload { YuvaEvent.ConversationCreated(json.decodeFromJsonElement(it)) }
            "conversation.removed" -> {
                val removed = payload { json.decodeFromJsonElement<RemovedData>(it) }
                (removed?.id ?: message["conversation_id"]?.jsonPrimitive?.contentOrNull)?.let {
                    outboxQueue.removeConversation(it, mergedInto = removed?.mergedIntoId)
                    YuvaEvent.ConversationRemoved(it)
                }
            }
            "conversation.updated" -> payload {
                val status = json.decodeFromJsonElement<StatusData>(it)
                YuvaEvent.ConversationUpdated(status.id, status.status, status.canRate, status.rating, status.feedbackProgress)
            }
            "message.created" -> payload { YuvaEvent.MessageCreated(json.decodeFromJsonElement(it)) }
            "message.updated" -> payload { YuvaEvent.MessageUpdated(json.decodeFromJsonElement(it)) }
            "message.redacted" -> payload { YuvaEvent.MessageRedacted(json.decodeFromJsonElement(it)) }
            "read" -> payload {
                val read = json.decodeFromJsonElement<ReadData>(it)
                YuvaEvent.Read(read.conversationId, read.readAt)
            }
            "typing" -> payload {
                val typing = json.decodeFromJsonElement<TypingData>(it)
                YuvaEvent.Typing(typing.conversationId, typing.typing, typing.author)
            }
            "presence" -> payload { YuvaEvent.Presence(json.decodeFromJsonElement(it)) }
            "inbox.updated" -> payload {
                val inbox = json.decodeFromJsonElement<YuvaInbox>(it)
                session = session?.copy(inbox = inbox)
                updates.apply(inbox.appUpdate)
                YuvaEvent.InboxUpdated(inbox)
            }
            "contact.updated" -> payload {
                val contact = json.decodeFromJsonElement<YuvaContact>(it)
                updateSession(contact)
                YuvaEvent.ContactUpdated(contact)
            }
            else -> null
        }
        event?.let(shared::tryEmit)
        return false
    }

    @kotlinx.serialization.Serializable
    private data class RemovedData(val id: String, val mergedIntoId: String? = null)

    @kotlinx.serialization.Serializable
    private data class StatusData(
        val id: String,
        val status: YuvaConversationStatus,
        val canRate: Boolean = false,
        val rating: YuvaRating? = null,
        val feedbackProgress: YuvaFeedbackProgress? = null,
    )

    @kotlinx.serialization.Serializable
    private data class ReadData(
        val conversationId: String,
        @kotlinx.serialization.Serializable(InstantSerializer::class) val readAt: Instant,
    )

    @kotlinx.serialization.Serializable
    private data class TypingData(val conversationId: String, val typing: Boolean, val author: YuvaMessageAuthor)

    internal companion object {
        val JSON_TYPE = "application/json".toMediaType()

        @OptIn(ExperimentalSerializationApi::class)
        val json = Json {
            ignoreUnknownKeys = true
            explicitNulls = false
            coerceInputValues = true
            namingStrategy = JsonNamingStrategy.SnakeCase
        }
    }
}

private suspend fun Call.await(): Response = suspendCancellableCoroutine { continuation ->
    enqueue(object : Callback {
        override fun onResponse(call: Call, response: Response) = continuation.resumeWith(Result.success(response))
        override fun onFailure(call: Call, e: IOException) = continuation.resumeWith(Result.failure(e))
    })
    continuation.invokeOnCancellation { cancel() }
}
