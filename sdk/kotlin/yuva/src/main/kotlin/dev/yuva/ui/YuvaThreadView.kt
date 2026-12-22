package dev.yuva.ui

import android.content.Context
import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.runtime.derivedStateOf
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Info
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.ui.draw.alpha
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import dev.yuva.AiChoice
import dev.yuva.AttachSource
import dev.yuva.OutboxDelivery
import dev.yuva.R
import dev.yuva.YuvaAttachment
import dev.yuva.YuvaAuthorType
import dev.yuva.YuvaClient
import dev.yuva.YuvaConversation
import dev.yuva.YuvaConversationStatus
import dev.yuva.YuvaEvent
import dev.yuva.YuvaFeedbackState
import dev.yuva.withFeedbackProgress
import dev.yuva.isFeedback
import dev.yuva.YuvaException
import dev.yuva.YuvaInbox
import dev.yuva.YuvaInboxAi
import dev.yuva.YuvaMessage
import dev.yuva.YuvaMessageAuthor
import dev.yuva.YuvaMessageCard
import dev.yuva.YuvaOrder
import dev.yuva.YuvaOutboxMessage
import dev.yuva.YuvaOutboxState
import dev.yuva.YuvaRating
import dev.yuva.YuvaUpload
import dev.yuva.bodyWithoutCards
import dev.yuva.opensInApp
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

internal enum class DeliveryState { SENDING, QUEUED, SENT, FAILED }

internal data class ThreadItem(
    val id: String,
    val message: YuvaMessage?,
    val body: String,
    val uploads: List<YuvaUpload>,
    val state: DeliveryState,
    val createdAt: Instant,
    val failure: Int? = null,
    val askPerson: Boolean = false,
) {
    val mine: Boolean get() = message?.author?.type?.let { it == YuvaAuthorType.CONTACT } ?: true

    companion object {
        fun of(message: YuvaMessage) =
            ThreadItem(message.id, message, message.bodyWithoutCards, emptyList(), DeliveryState.SENT, message.createdAt)

        fun of(message: YuvaOutboxMessage) = ThreadItem(
            message.clientId,
            null,
            message.body,
            message.attachments,
            when (message.state) {
                YuvaOutboxState.SENDING -> DeliveryState.SENDING
                YuvaOutboxState.QUEUED -> DeliveryState.QUEUED
                YuvaOutboxState.FAILED -> DeliveryState.FAILED
            },
            message.createdAt,
            message.error?.let(::errorMessage),
            message.askPerson,
        )
    }
}

internal class ThreadState(
    val client: YuvaClient,
    conversationId: String?,
    private val scope: CoroutineScope,
    private var helpArticleId: String? = null,
    private val chosen: MutableState<Pair<AiChoice, String>?> = mutableStateOf(null),
) {
    val email = EmailCapture(client, scope)
    var conversationId by mutableStateOf(conversationId)
    val items = mutableStateListOf<ThreadItem>()
    var conversation by mutableStateOf<YuvaConversation?>(null)
    var inbox by mutableStateOf<YuvaInbox?>(null)
    var memberReadAt by mutableStateOf<Instant?>(null)
    var typingAuthor by mutableStateOf<YuvaMessageAuthor?>(null)
    val aiChoice: AiChoice?
        get() = chosen.value?.takeIf { it.second == client.outboxQueue.userKey }?.first
    private var askingPerson by mutableStateOf(false)
    var connected by mutableStateOf(true)
    var loading by mutableStateOf(conversationId != null)
    var failed by mutableStateOf(false)
    var failure by mutableStateOf(R.string.yuva_error_generic)
    var olderCursor by mutableStateOf<String?>(null)
    var ratingChoice by mutableStateOf<YuvaRating?>(null)
    var ratingSending by mutableStateOf(false)
    var ratingError by mutableStateOf<Int?>(null)
    var removed by mutableStateOf(false)
    var text by mutableStateOf("")
    var visible = false
    private var loadingOlder = false
    private var unloaded = false
    private val outboxLock = Mutex()
    private val outboxGeneration = client.outboxQueue.generation
    private var draftConversationId = conversationId
    private var formerDraft: String? = null
    private var draftSave: Job? = null
    private var typingClear: Job? = null
    private var typingIdle: Job? = null
    private var typingSentAt = 0L

    suspend fun load(refresh: Boolean = false) {
        loading = items.isEmpty() && conversationId != null
        try {
            syncOutbox()
            loading = items.isEmpty() && conversationId != null
            val refreshed = if (refresh) runCatching { client.refreshSession() }.getOrNull() else null
            val session = refreshed ?: client.start()
            inbox = session.inbox
            email.update(session.contact)
            unloaded = false
            val id = conversationId ?: return
            conversation = client.conversation(id)
            memberReadAt = conversation?.lastReadByMemberAt
            val page = client.messages(id, YuvaOrder.DESC, limit = 30)
            if (id != conversationId) return
            val known = page.items.map { it.id }.toSet()
            val newest = page.items.firstOrNull()?.createdAt ?: Instant.MIN
            val kept = items.filter { item ->
                val message = item.message
                message == null || message.conversationId == id && message.id !in known && message.createdAt >= newest
            }
            items.clear()
            items.addAll(page.items.reversed().map { ThreadItem.of(it) } + kept)
            olderCursor = page.nextCursor
            failed = false
            syncOutbox()
            markRead()
        } catch (error: Exception) {
            failure = errorMessage(error)
            failed = items.isEmpty()
            unloaded = true
        } finally {
            withdrawDraft()
            loading = false
        }
    }

    suspend fun loadOlder() {
        val id = conversationId ?: return
        val cursor = olderCursor ?: return
        if (loadingOlder) return
        loadingOlder = true
        try {
            val page = client.messages(id, YuvaOrder.DESC, cursor = cursor, limit = 30)
            val known = items.map { it.id }.toSet()
            items.addAll(0, page.items.reversed().filter { it.id !in known }.map { ThreadItem.of(it) })
            olderCursor = page.nextCursor
        } catch (_: Exception) {
        } finally {
            loadingOlder = false
        }
    }

    suspend fun listen() {
        client.events().collect { event ->
            when (event) {
                is YuvaEvent.MessageCreated -> onMessage(event.message)
                is YuvaEvent.MessageUpdated -> onMessage(event.message)
                is YuvaEvent.MessageRedacted -> onMessage(event.message)
                is YuvaEvent.ConversationRemoved -> if (event.id == conversationId) {
                    stopTyping()
                    conversationId = null
                    conversation = null
                    olderCursor = null
                    memberReadAt = null
                    typingAuthor = null
                    ratingChoice = null
                    items.clear()
                    removed = true
                }
                is YuvaEvent.ConversationUpdated -> if (event.conversationId == conversationId) {
                    event.aiHandling?.let { conversation = conversation?.copy(aiHandling = it) }
                    conversation = runCatching { client.conversation(event.conversationId) }.getOrNull()
                        ?.withFeedbackProgress(event.feedbackProgress) ?: conversation
                }
                is YuvaEvent.Read -> if (event.conversationId == conversationId) {
                    memberReadAt = maxOf(memberReadAt ?: event.readAt, event.readAt)
                }
                is YuvaEvent.Typing -> if (event.conversationId == conversationId) {
                    typingClear?.cancel()
                    typingAuthor = if (event.typing) event.author else null
                    if (event.typing) typingClear = scope.launch {
                        delay(8000)
                        typingAuthor = null
                    }
                }
                is YuvaEvent.Presence -> runCatching {
                    val session = client.refreshSession()
                    inbox = session.inbox
                    email.update(session.contact)
                }
                is YuvaEvent.InboxUpdated -> {
                    val asked = inbox?.askForRating
                    inbox = event.inbox
                    client.session?.contact?.let(email::update)
                    val id = conversationId
                    if (asked != null && asked != event.inbox.askForRating && id != null) {
                        conversation = runCatching { client.conversation(id) }.getOrNull() ?: conversation
                    }
                }
                is YuvaEvent.ContactUpdated -> email.update(event.contact)
                is YuvaEvent.ConnectionChanged -> {
                    connected = event.connected
                    if (event.connected) {
                        client.session?.contact?.let(email::update)
                        if (unloaded) load() else syncOutbox()
                    }
                }
                is YuvaEvent.OutboxChanged -> {
                    withdrawDraft()
                    if (aiChoice == null) chosen.value = null
                    if (event.conversationId == conversationId) syncOutbox()
                }
                is YuvaEvent.ResyncRequired -> load(refresh = true)
                else -> Unit
            }
        }
    }

    private suspend fun onMessage(message: YuvaMessage) {
        if (message.conversationId != conversationId) return
        upsert(message)
        if (message.author.type.isTeam) {
            typingAuthor = null
            markRead()
        }
    }

    val showsRating: Boolean
        get() {
            val current = conversation ?: return false
            if (current.isFeedback) return false
            return current.status == YuvaConversationStatus.CLOSED && (current.canRate || current.rating != null)
        }

    val aiIntro: YuvaInboxAi?
        get() = inbox?.ai?.takeIf { it.now && conversationId == null && items.isEmpty() }

    val canAskPerson: Boolean
        get() = conversation?.aiHandling == true && !askingPerson && items.none { it.askPerson }

    fun choose(choice: AiChoice) {
        chosen.value = choice to client.outboxQueue.userKey
    }

    suspend fun askPerson(body: String): Exception? {
        if (!canAskPerson) return null
        askingPerson = true
        return try {
            enqueue(body, emptyList(), askPerson = true)
        } finally {
            askingPerson = false
        }
    }

    val emailState: EmailCardState?
        get() = email.state(items.any { it.mine && it.state != DeliveryState.FAILED }, inbox)

    val feedbackState: YuvaFeedbackState?
        get() {
            val current = conversation?.takeIf { it.isFeedback } ?: return null
            val last = items.lastOrNull { it.message != null }?.message?.author?.type ?: current.lastMessage?.authorType
            return YuvaFeedbackState.of(current.status, last, current.feedback?.progress)
        }

    val feedbackResolved: Boolean
        get() = conversation?.let { it.isFeedback && it.status == YuvaConversationStatus.CLOSED } == true

    fun rate(rating: YuvaRating, comment: String?) {
        val id = conversationId ?: return
        if (ratingSending) return
        ratingSending = true
        ratingError = null
        scope.launch {
            try {
                conversation = client.rate(id, rating, comment)
                ratingChoice = null
            } catch (error: YuvaException) {
                if (error.status == 409) {
                    conversation = runCatching { client.conversation(id) }.getOrNull() ?: conversation
                    ratingChoice = null
                } else {
                    ratingError = errorMessage(error)
                }
            } catch (error: Exception) {
                ratingError = errorMessage(error)
            } finally {
                ratingSending = false
            }
        }
    }

    suspend fun send(text: String, uploads: List<YuvaUpload>): Exception? {
        val body = text.trim()
        if (body.isEmpty() && uploads.isEmpty()) return null
        stopTyping()
        val choice = if (aiIntro?.askConsent == true) aiChoice else null
        return enqueue(body, uploads, askPerson = choice == AiChoice.PERSON, aiConsent = choice == AiChoice.AGENT)
    }

    private suspend fun enqueue(
        body: String,
        uploads: List<YuvaUpload>,
        askPerson: Boolean,
        aiConsent: Boolean = false,
    ): Exception? {
        val id = conversationId
        val follows = if (id == null) items.lastOrNull()?.id else null
        val article = if (id == null) helpArticleId else null
        val queued = try {
            withContext(NonCancellable + client.outboxQueue.serial) {
                client.outboxQueue.enqueue(id, body, uploads, article, follows, askPerson, aiConsent)
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            return error
        }
        removed = false
        syncOutbox(queued)
        return null
    }

    suspend fun retry(clientId: String) {
        client.outbox.retry(clientId)
        syncOutbox()
    }

    suspend fun discard(clientId: String) {
        client.outbox.discard(clientId)
        syncOutbox()
    }

    suspend fun syncOutbox(queued: YuvaOutboxMessage? = null) = outboxLock.withLock {
        if (queued != null && items.none { it.id == queued.clientId || it.message?.clientId == queued.clientId }) {
            items += ThreadItem.of(queued)
        }
        val loaded = items.filter { it.message == null }.associate { it.id to it.uploads }
        var id: String?
        var waiting: List<YuvaOutboxMessage>
        do {
            val delivered = deliveries()
            delivered.values.forEach {
                join(it)
                upsert(it.message)
            }
            items.removeAll { it.message == null && it.id in delivered }
            id = conversationId
            waiting = withContext(Dispatchers.IO) { client.outboxQueue.waiting(id, loaded) }
            if (id != conversationId) return@withLock
        } while (deliveries().isNotEmpty())
        val known = items.mapNotNull { it.message?.clientId }.toSet()
        val synced = items.filter { it.message != null } +
            waiting.filter { it.clientId !in known }.map { ThreadItem.of(it) }
        if (synced != items.toList()) {
            items.clear()
            items.addAll(synced)
        }
        if (items.isNotEmpty()) failed = false
    }

    private suspend fun deliveries(): Map<String, OutboxDelivery> {
        val unsent = items.filter { it.message == null }.map { it.id }
        return withContext(Dispatchers.IO) {
            unsent.mapNotNull { id -> client.outboxQueue.delivery(id)?.let { id to it } }.toMap()
        }
    }

    private fun join(delivery: OutboxDelivery) {
        val id = delivery.message.conversationId
        if (id == conversationId) return
        conversationId = id
        chosen.value = null
        helpArticleId = null
        items.removeAll { it.message != null && it.message.conversationId != id }
        olderCursor = null
        removed = false
        conversation = delivery.conversation
        if (conversation == null) scope.launch {
            val joined = runCatching { client.conversation(id) }.getOrNull() ?: return@launch
            if (conversationId == id) conversation = joined
        }
    }

    suspend fun restoreDraft() {
        val kept = client.outbox.draft(conversationId) ?: return
        if (text.isNotEmpty()) return
        formerDraft = kept
        text = kept
        withdrawDraft()
    }

    private fun withdrawDraft() {
        val draft = formerDraft ?: return
        if (client.outboxQueue.generation == outboxGeneration) return
        formerDraft = null
        if (draft in text) text = ""
    }

    fun keepDraft(text: String, now: Boolean = false) {
        draftSave?.cancel()
        if (now || text.isEmpty()) return saveDraft(text)
        draftSave = scope.launch {
            delay(500)
            saveDraft(text)
        }
    }

    private fun saveDraft(text: String) {
        val queue = client.outboxQueue
        val former = draftConversationId
        val id = conversationId
        draftConversationId = id
        client.scope.launch(queue.serial) {
            if (former != id) queue.setDraft(former, "", outboxGeneration)
            queue.setDraft(id, text, outboxGeneration)
        }
    }

    private fun upsert(message: YuvaMessage) {
        val index = items.indexOfFirst { it.id == message.id || (message.clientId != null && it.id == message.clientId) }
        if (index < 0) {
            items.add(ThreadItem.of(message))
            return
        }
        if (items[index].askPerson) conversation = conversation?.copy(aiHandling = false)
        items[index] = ThreadItem.of(message)
    }

    suspend fun markRead() {
        val id = conversationId ?: return
        if (!visible) return
        val last = items.lastOrNull { it.message?.author?.type?.isTeam == true }?.message ?: return
        runCatching { client.markRead(id, last.id) }
    }

    fun typing(text: String) {
        val id = conversationId ?: return
        if (text.isEmpty()) return
        typingIdle?.cancel()
        typingIdle = scope.launch {
            delay(4000)
            stopTyping()
        }
        val now = System.currentTimeMillis()
        if (now - typingSentAt < 3000) return
        typingSentAt = now
        scope.launch { runCatching { client.setTyping(id, true) } }
    }

    fun stopTyping() {
        typingIdle?.cancel()
        val id = conversationId ?: return
        if (typingSentAt == 0L) return
        typingSentAt = 0L
        scope.launch { runCatching { client.setTyping(id, false) } }
    }

    val seenMessageId: String?
        get() {
            val readAt = memberReadAt ?: return null
            return items.lastOrNull { it.mine && it.message != null && !it.createdAt.isAfter(readAt) }?.id
        }
}

@Composable
fun YuvaThreadView(
    client: YuvaClient,
    conversationId: String?,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
) = ThreadScreen(client, conversationId, modifier, onBack, helpArticleId = null)

@Composable
internal fun ThreadScreen(
    client: YuvaClient,
    conversationId: String?,
    modifier: Modifier,
    onBack: (() -> Unit)?,
    helpArticleId: String?,
) {
    var reading by remember(client, conversationId) { mutableStateOf<String?>(null) }
    val focus = LocalFocusManager.current
    Box(modifier) {
        ThreadContent(
            client,
            conversationId,
            helpArticleId,
            if (reading == null) Modifier else Modifier.clearAndSetSemantics {},
            onBack,
            onRead = {
                focus.clearFocus()
                reading = it
            },
        )
        AnimatedContent(
            targetState = reading,
            transitionSpec = {
                val motion = spring<IntOffset>(dampingRatio = 0.9f, stiffness = Spring.StiffnessMediumLow)
                ContentTransform(
                    slideInVertically(motion) { it / 4 } + fadeIn(),
                    slideOutVertically(motion) { it / 4 } + fadeOut(),
                    sizeTransform = null,
                )
            },
            modifier = Modifier.fillMaxSize(),
            label = "reading",
        ) { article ->
            if (article != null) {
                BackHandler { reading = null }
                HelpNavigator(client, article = article, leave = { CloseButton { reading = null } })
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ThreadContent(
    client: YuvaClient,
    conversationId: String?,
    helpArticleId: String?,
    modifier: Modifier,
    onBack: (() -> Unit)?,
    onRead: (String) -> Unit,
) {
    YuvaUpdatePrompt(client)
    val scope = rememberCoroutineScope()
    val links = LocalUriHandler.current
    val chosen = rememberSaveable(client, conversationId) { mutableStateOf<Pair<AiChoice, String>?>(null) }
    val state = remember(client, conversationId) { ThreadState(client, conversationId, scope, helpArticleId, chosen) }
    val context = LocalContext.current
    val uploads = remember { mutableStateListOf<YuvaUpload>() }
    val listState = rememberLazyListState()
    val haptics = LocalHapticFeedback.current
    val writing = remember { FocusRequester() }
    var viewing by remember { mutableStateOf<String?>(null) }
    var unseen by remember { mutableStateOf(false) }
    val awayFromBottom by remember {
        derivedStateOf {
            val info = listState.layoutInfo
            val last = info.visibleItemsInfo.lastOrNull()?.index ?: return@derivedStateOf false
            last < info.totalItemsCount - 2 && listState.canScrollForward
        }
    }
    var attachNotice by remember { mutableStateOf<String?>(null) }
    val limits = state.inbox?.attachments
    val attach = rememberAttach(client, limits, uploads, onNotice = { attachNotice = it })
    LaunchedEffect(limits) {
        if (limits == null) return@LaunchedEffect
        val refused = uploads.mapNotNull { limits.refusal(it) }.firstOrNull() ?: return@LaunchedEffect
        uploads.removeAll { limits.refusal(it) != null }
        attachNotice = refusalMessage(context, refused)
    }

    LaunchedEffect(state) { state.load() }
    LaunchedEffect(state) { state.listen() }
    LaunchedEffect(state) { state.restoreDraft() }
    DisposableEffect(state) {
        state.visible = true
        scope.launch { state.markRead() }
        onDispose {
            state.visible = false
            state.stopTyping()
            state.keepDraft(state.text, now = true)
        }
    }
    val lastItem = state.items.lastOrNull()
    var settled by remember(state) { mutableStateOf(false) }
    var reached by remember(state) { mutableStateOf<String?>(null) }
    LaunchedEffect(
        lastItem?.id,
        state.typingAuthor,
        state.showsRating,
        state.feedbackState,
        state.emailState,
        state.aiIntro != null,
    ) {
        val info = listState.layoutInfo
        val count = info.totalItemsCount
        if (count == 0) return@LaunchedEffect
        val lastVisible = info.visibleItemsInfo.lastOrNull()?.index ?: 0
        if (!settled || lastItem?.mine == true && lastItem.message == null || lastVisible >= count - 3) {
            listState.animateScrollToItem(count - 1)
            settled = state.items.isNotEmpty()
        } else if (lastItem != null && !lastItem.mine && lastItem.id != reached) {
            unseen = true
        }
        reached = lastItem?.id
    }
    LaunchedEffect(awayFromBottom) { if (!awayFromBottom) unseen = false }
    viewing?.let { id -> ImageViewer(client, id) { viewing = null } }

    val title = state.conversation?.subject?.takeIf { it.isNotEmpty() }
        ?: if (state.conversation?.isFeedback == true) stringResource(R.string.yuva_feedback_kind) else null
        ?: state.inbox?.name
        ?: stringResource(R.string.yuva_thread_title)
    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = {
                    val inbox = state.inbox
                    val feedback = state.conversation?.isFeedback == true
                    val category = state.conversation?.feedback
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (feedback) {
                            CategoryIcon(category?.categoryKey, 40.dp)
                            Spacer(Modifier.size(12.dp))
                        } else if (inbox != null) {
                            Avatar(inbox.name.take(1).uppercase(), 40.dp, inbox.branding.logoUrl)
                            Spacer(Modifier.size(12.dp))
                        }
                        Column {
                            Text(
                                if (feedback && category != null) categoryTitle(category) else title,
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (feedback && category != null) {
                                Text(
                                    stringResource(R.string.yuva_feedback_kind),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                )
                            } else if (!feedback && inbox != null && title != inbox.name) {
                                Text(
                                    inbox.name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                },
                navigationIcon = { if (onBack != null) BackButton(onBack) },
                actions = {
                    state.feedbackState?.let { feedbackState ->
                        FeedbackTag(
                            stringResource(stateLabel(feedbackState)),
                            stateTint(feedbackState),
                            Modifier.padding(end = 12.dp).testTag("yuva.feedback.state." + feedbackState.name.lowercase()),
                        )
                    }
                },
            )
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).imePadding()) {
            if (!state.connected) {
                Text(
                    stringResource(R.string.yuva_connection_connecting),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(CircleShape)
                        .background(MaterialTheme.colorScheme.secondaryContainer).padding(6.dp),
                )
            }
            Box(Modifier.weight(1f)) {
                LazyColumn(
                    state = listState,
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.Bottom,
                ) {
                    if (state.olderCursor != null) {
                        item(key = "older") {
                            LaunchedEffect(Unit) { state.loadOlder() }
                            Box(Modifier.fillMaxWidth().padding(8.dp), contentAlignment = Alignment.Center) {
                                CircularProgressIndicator(Modifier.size(20.dp))
                            }
                        }
                    }
                    if (state.removed) {
                        item(key = "removed") {
                            Text(
                                stringResource(R.string.yuva_conversation_removed),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 24.dp)
                                    .testTag("yuva.thread.removedNote"),
                            )
                        }
                    }
                    if (state.items.isEmpty() && !state.loading && !state.failed) {
                        item(key = "greeting") { Greeting(state.inbox) }
                    }
                    state.aiIntro?.let { ai ->
                        item(key = "ai") {
                            AiIntro(ai, state.aiChoice) {
                                state.choose(it)
                                writing.requestFocus()
                            }
                        }
                    }
                    val lastMine = state.items.lastOrNull { it.mine }?.id
                    val seen = state.seenMessageId
                    val rows = threadRows(state.items)
                    items(rows, key = { it.item.id }) { row ->
                        val item = row.item
                        if (row.startsDay) {
                            Text(
                                ShortTime.separator(context, item.createdAt),
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Medium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.fillMaxWidth().padding(top = 20.dp, bottom = 8.dp),
                            )
                        }
                        MessageRow(
                            item = item,
                            client = client,
                            first = row.first,
                            last = row.last,
                            seen = item.id == seen,
                            showStatus = item.mine && (item.id == lastMine || item.state != DeliveryState.SENT),
                            onRetry = { scope.launch { state.retry(item.id) } },
                            onDelete = { scope.launch { state.discard(item.id) } },
                            onOpenImage = { viewing = it },
                            onOpenCard = { card ->
                                val article = card.articleId
                                if (article != null && card.opensInApp(state.inbox)) onRead(article) else links.openLink(card.url)
                            },
                            modifier = Modifier.padding(top = if (row.first && !row.startsDay) 12.dp else 2.dp).animateItem(
                                fadeInSpec = spring(stiffness = Spring.StiffnessMediumLow),
                                placementSpec = spring(dampingRatio = 0.8f, stiffness = Spring.StiffnessMediumLow),
                            ),
                        )
                    }
                    val noteState = if (state.feedbackResolved) YuvaFeedbackState.RESOLVED
                    else state.feedbackState ?: YuvaFeedbackState.SENT
                    if (noteState == YuvaFeedbackState.RESOLVED || noteState.isProgress) {
                        item(key = "resolved") {
                            val tint = stateTint(noteState)
                            Box(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 16.dp), contentAlignment = Alignment.Center) {
                                Row(
                                    Modifier.clip(CircleShape).background(tint.copy(alpha = if (isDarkSurface()) 0.18f else 0.1f))
                                        .padding(start = 12.dp, end = 16.dp, top = 8.dp, bottom = 8.dp)
                                        .testTag("yuva.feedback.resolvedNote"),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(
                                        if (noteState.isProgress) Icons.Default.Info else Icons.Default.CheckCircle,
                                        contentDescription = null,
                                        tint = tint,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Spacer(Modifier.size(8.dp))
                                    Text(
                                        stringResource(noteLabel(noteState)),
                                        style = MaterialTheme.typography.labelLarge,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        textAlign = TextAlign.Center,
                                    )
                                }
                            }
                        }
                    }
                    if (state.showsRating) {
                        item(key = "rating") { RatingCard(state) }
                    }
                    state.emailState?.let { emailState ->
                        item(key = "email") { EmailCard(state.email, emailState) }
                    }
                    state.typingAuthor?.let { author ->
                        item(key = "typing") {
                            val name = spokenName(author)
                            val label = if (name.isEmpty()) stringResource(R.string.yuva_thread_typing_someone)
                            else stringResource(R.string.yuva_thread_typing, name)
                            Row(
                                Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 12.dp)
                                    .semantics(mergeDescendants = true) { contentDescription = label }
                                    .testTag("yuva.thread.typing")
                                    .animateItem(fadeInSpec = spring(stiffness = Spring.StiffnessMediumLow)),
                                verticalAlignment = Alignment.Bottom,
                            ) {
                                Avatar(author.name.orEmpty().take(1).uppercase(), ThreadAvatar)
                                Spacer(Modifier.size(8.dp))
                                Box(
                                    Modifier.clip(RoundedCornerShape(BubbleRadius))
                                        .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                                        .padding(horizontal = 18.dp, vertical = 16.dp),
                                ) { TypingDots(MaterialTheme.colorScheme.onSurfaceVariant) }
                                if (author.ai) AiLabel(Modifier.padding(start = 8.dp, bottom = 12.dp).clearAndSetSemantics {})
                            }
                        }
                    }
                }
                if (state.loading) CircularProgressIndicator(Modifier.align(Alignment.Center))
                if (state.failed && !state.loading) {
                    Placeholder(
                        title = stringResource(state.failure),
                        action = stringResource(R.string.yuva_error_retry),
                        onAction = { scope.launch { state.load() } },
                    )
                }
                androidx.compose.animation.AnimatedVisibility(
                    awayFromBottom,
                    enter = scaleIn(spring(dampingRatio = 0.6f, stiffness = Spring.StiffnessMedium)) + fadeIn(),
                    exit = scaleOut() + fadeOut(),
                    modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
                ) {
                    BadgedBox(badge = { if (unseen) Badge(containerColor = MaterialTheme.colorScheme.primary) }) {
                        SmallFloatingActionButton(
                            onClick = {
                                scope.launch {
                                    val count = listState.layoutInfo.totalItemsCount
                                    if (count > 0) listState.animateScrollToItem(count - 1)
                                }
                            },
                            containerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                            contentColor = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.testTag("yuva.thread.scrollToBottom"),
                        ) {
                            Icon(Icons.Default.KeyboardArrowDown, contentDescription = stringResource(R.string.yuva_thread_scroll_bottom))
                        }
                    }
                }
            }
            YuvaStatusLine(state.inbox?.status)
            attachNotice?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).testTag("yuva.thread.attachNotice"),
                )
            }
            Composer(
                text = state.text,
                uploads = uploads,
                sources = AttachSource.offered(limits),
                focus = writing,
                onText = {
                    state.text = it
                    state.typing(it)
                    state.keepDraft(it)
                },
                onAttach = attach,
                onSend = {
                    haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                    val message = state.text
                    val files = uploads.toList()
                    state.text = ""
                    uploads.clear()
                    attachNotice = null
                    state.keepDraft("")
                    scope.launch(start = CoroutineStart.UNDISPATCHED) {
                        val refused = state.send(message, files) ?: return@launch
                        attachNotice = attachMessage(context, refused)
                        if (state.text.isEmpty()) state.text = message
                        if (uploads.isEmpty()) uploads.addAll(files)
                        state.keepDraft(state.text)
                    }
                },
            )
            AnimatedVisibility(state.canAskPerson, Modifier.align(Alignment.CenterHorizontally)) {
                val message = stringResource(R.string.yuva_ai_person_message)
                TextButton(
                    onClick = {
                        scope.launch(start = CoroutineStart.UNDISPATCHED) {
                            attachNotice = state.askPerson(message)?.let { attachMessage(context, it) }
                        }
                    },
                    modifier = Modifier.padding(bottom = 4.dp).testTag("yuva.thread.askPerson"),
                ) { Text(stringResource(R.string.yuva_ai_person), textAlign = TextAlign.Center) }
            }
        }
    }
}

@Composable
private fun Composer(
    text: String,
    uploads: MutableList<YuvaUpload>,
    sources: List<AttachSource>,
    focus: FocusRequester,
    onText: (String) -> Unit,
    onAttach: (AttachSource) -> Unit,
    onSend: () -> Unit,
) {
    val canSend = text.isNotBlank() || uploads.isNotEmpty()
    Row(
        Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 6.dp, bottom = 10.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        if (sources.isNotEmpty()) {
            AttachMenu(sources, onAttach, Modifier.padding(bottom = 4.dp)) { onClick ->
                FilledTonalIconButton(onClick = onClick, modifier = Modifier.size(48.dp).testTag("yuva.thread.attach")) {
                    val label = if (AttachSource.FILES in sources) R.string.yuva_thread_attach_files else R.string.yuva_thread_attach
                    Icon(Icons.Default.Add, contentDescription = stringResource(label))
                }
            }
            Spacer(Modifier.size(8.dp))
        }
        Surface(
            shape = RoundedCornerShape(28.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            modifier = Modifier.weight(1f),
        ) {
            Column(Modifier.animateContentSize(spring(dampingRatio = 0.8f, stiffness = Spring.StiffnessMediumLow))) {
                if (uploads.isNotEmpty()) {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 12.dp),
                    ) {
                        itemsIndexed(uploads) { index, upload ->
                            val bitmap = rememberUploadBitmap(upload)
                            if (bitmap == null) {
                                FileChip(upload.filename, upload.data.size.toLong(), onRemove = { uploads.removeAt(index) })
                            } else {
                                Box {
                                    UploadImage(bitmap, Modifier.size(64.dp).clip(RoundedCornerShape(16.dp)), crop = true)
                                    Icon(
                                        Icons.Default.Close,
                                        contentDescription = stringResource(R.string.yuva_attachment_remove, upload.filename),
                                        modifier = Modifier.align(Alignment.TopEnd).padding(4.dp).size(20.dp)
                                            .clip(CircleShape)
                                            .background(MaterialTheme.colorScheme.surface)
                                            .clickable { uploads.removeAt(index) }
                                            .padding(2.dp),
                                    )
                                }
                            }
                        }
                    }
                }
                Row(verticalAlignment = Alignment.Bottom) {
                    TextField(
                        value = text,
                        onValueChange = onText,
                        placeholder = { Text(stringResource(R.string.yuva_thread_placeholder)) },
                        maxLines = 5,
                        colors = TextFieldDefaults.colors(
                            focusedContainerColor = Color.Transparent,
                            unfocusedContainerColor = Color.Transparent,
                            disabledContainerColor = Color.Transparent,
                            focusedIndicatorColor = Color.Transparent,
                            unfocusedIndicatorColor = Color.Transparent,
                            disabledIndicatorColor = Color.Transparent,
                            errorIndicatorColor = Color.Transparent,
                        ),
                        modifier = Modifier.weight(1f).focusRequester(focus).testTag("yuva.thread.input"),
                    )
                    val scale by animateFloatAsState(
                        if (canSend) 1f else 0.6f,
                        spring(dampingRatio = 0.5f, stiffness = Spring.StiffnessMedium),
                        label = "send",
                    )
                    FilledIconButton(
                        onClick = onSend,
                        enabled = canSend,
                        modifier = Modifier.padding(end = 4.dp, bottom = 4.dp).size(48.dp)
                            .graphicsLayer {
                                scaleX = scale
                                scaleY = scale
                                alpha = ((scale - 0.6f) / 0.4f).coerceIn(0f, 1f)
                            }
                            .testTag("yuva.thread.send"),
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.Send,
                            contentDescription = stringResource(R.string.yuva_thread_send),
                            modifier = Modifier.size(22.dp),
                        )
                    }
                }
            }
        }
    }
}

private fun noteLabel(state: YuvaFeedbackState): Int = when (state) {
    YuvaFeedbackState.PLANNED -> R.string.yuva_feedback_note_planned
    YuvaFeedbackState.IN_PROGRESS -> R.string.yuva_feedback_note_in_progress
    YuvaFeedbackState.DONE -> R.string.yuva_feedback_note_done
    YuvaFeedbackState.WONT_DO -> R.string.yuva_feedback_note_wont_do
    else -> R.string.yuva_feedback_resolved_note
}

@Composable
private fun Greeting(inbox: YuvaInbox?) {
    if (inbox == null) return
    Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        PresenceHeader(inbox)
        inbox.branding.greeting?.takeIf { it.isNotEmpty() }?.let {
            Spacer(Modifier.size(8.dp))
            Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun RatingCard(state: ThreadState) {
    var comment by remember { mutableStateOf("") }
    val rated = state.conversation?.rating
    Column(
        Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 16.dp, top = 8.dp)
            .clip(RoundedCornerShape(28.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (rated != null) {
            val label = stringResource(ratingLabel(rated))
            Text(
                ratingEmoji(rated),
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.semantics { contentDescription = label },
            )
            Text(
                stringResource(R.string.yuva_rating_thanks),
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Center,
                modifier = Modifier.testTag("yuva.rating.thanks"),
            )
            return@Column
        }
        Text(stringResource(R.string.yuva_rating_prompt), style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center)
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            YuvaRating.entries.forEach { rating ->
                val selected = state.ratingChoice == rating
                val label = stringResource(ratingLabel(rating))
                val modifier = Modifier
                    .testTag("yuva.rating.${rating.value}")
                    .semantics {
                        contentDescription = label
                        this.selected = selected
                    }
                val content: @Composable () -> Unit = {
                    Text(ratingEmoji(rating), style = MaterialTheme.typography.titleLarge)
                }
                if (selected) {
                    FilledTonalButton(onClick = {}, enabled = !state.ratingSending, modifier = modifier) { content() }
                } else {
                    OutlinedButton(onClick = { state.ratingChoice = rating }, enabled = !state.ratingSending, modifier = modifier) {
                        content()
                    }
                }
            }
        }
        val choice = state.ratingChoice ?: return@Column
        OutlinedTextField(
            value = comment,
            onValueChange = { comment = it.take(2000) },
            placeholder = { Text(stringResource(R.string.yuva_rating_comment_placeholder)) },
            minLines = 2,
            maxLines = 5,
            enabled = !state.ratingSending,
            shape = RoundedCornerShape(20.dp),
            modifier = Modifier.fillMaxWidth().testTag("yuva.rating.comment"),
        )
        state.ratingError?.let {
            Text(stringResource(it), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.error)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TextButton(
                onClick = { state.rate(choice, null) },
                enabled = !state.ratingSending,
                modifier = Modifier.testTag("yuva.rating.skip"),
            ) { Text(stringResource(R.string.yuva_rating_skip)) }
            Button(
                onClick = { state.rate(choice, comment) },
                enabled = !state.ratingSending,
                modifier = Modifier.testTag("yuva.rating.send"),
            ) { Text(stringResource(R.string.yuva_rating_send)) }
        }
    }
}

private fun ratingEmoji(rating: YuvaRating) = if (rating == YuvaRating.GOOD) "👍" else "👎"

private fun ratingLabel(rating: YuvaRating) =
    if (rating == YuvaRating.GOOD) R.string.yuva_rating_good else R.string.yuva_rating_bad

internal data class ThreadRowInfo(val item: ThreadItem, val startsDay: Boolean, val first: Boolean, val last: Boolean)

private const val GROUP_GAP_MS = 5 * 60 * 1000L

private fun senderKey(item: ThreadItem): String {
    if (item.mine) return "me"
    val author = item.message?.author ?: return ""
    return author.type.wire + (if (author.ai) ":ai:" else ":") + author.name.orEmpty()
}

private fun joined(a: ThreadItem, b: ThreadItem): Boolean =
    senderKey(a) == senderKey(b) && b.createdAt.toEpochMilli() - a.createdAt.toEpochMilli() < GROUP_GAP_MS

internal fun threadRows(items: List<ThreadItem>): List<ThreadRowInfo> = items.mapIndexed { index, item ->
    val previous = items.getOrNull(index - 1)
    val next = items.getOrNull(index + 1)
    val startsDay = previous == null || !ShortTime.sameDay(previous.createdAt, item.createdAt)
    val joinsPrevious = previous != null && !startsDay && joined(previous, item)
    val joinsNext = next != null && ShortTime.sameDay(item.createdAt, next.createdAt) && joined(item, next)
    ThreadRowInfo(item, startsDay, first = !joinsPrevious, last = !joinsNext)
}

private val BubbleRadius = 22.dp
private val BubbleJoined = 6.dp
private val ThreadAvatar = 32.dp

private fun bubbleShape(mine: Boolean, first: Boolean, last: Boolean): RoundedCornerShape {
    val big = BubbleRadius
    val small = BubbleJoined
    return if (mine) {
        RoundedCornerShape(topStart = big, topEnd = if (first) big else small, bottomEnd = if (last) big else small, bottomStart = big)
    } else {
        RoundedCornerShape(topStart = if (first) big else small, topEnd = big, bottomEnd = big, bottomStart = if (last) big else small)
    }
}

@Composable
private fun MessageRow(
    item: ThreadItem,
    client: YuvaClient,
    first: Boolean,
    last: Boolean,
    seen: Boolean,
    showStatus: Boolean,
    onRetry: () -> Unit,
    onDelete: () -> Unit,
    onOpenImage: (String) -> Unit,
    onOpenCard: (YuvaMessageCard) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val mine = item.mine
    val author = item.message?.author
    Row(
        modifier.fillMaxWidth().padding(horizontal = 12.dp),
        horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start,
        verticalAlignment = Alignment.Bottom,
    ) {
        if (!mine && author != null) {
            if (first) {
                Avatar(author.initials?.takeIf { it.isNotEmpty() } ?: author.name.orEmpty().take(1).uppercase(), ThreadAvatar)
            } else {
                Spacer(Modifier.size(ThreadAvatar))
            }
            Spacer(Modifier.size(8.dp))
        }
        Column(
            horizontalAlignment = if (mine) Alignment.End else Alignment.Start,
            modifier = Modifier.widthIn(max = 300.dp),
        ) {
            if (first && !mine && author != null) AuthorLine(author)
            val message = item.message
            val shape = bubbleShape(mine, first, last)
            if (message?.redacted == true) {
                Text(
                    stringResource(R.string.yuva_thread_removed),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodyLarge.copy(fontStyle = FontStyle.Italic),
                    modifier = Modifier
                        .border(1.dp, MaterialTheme.colorScheme.outlineVariant, shape)
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                )
            } else if (message != null) {
                message.attachments.forEach { attachment ->
                    if (attachment.isImage) {
                        AttachmentImage(client, attachment.id) { onOpenImage(attachment.id) }
                    } else {
                        AttachmentFile(client, attachment)
                    }
                    Spacer(Modifier.size(4.dp))
                }
            } else {
                item.uploads.forEach { upload ->
                    val bitmap = rememberUploadBitmap(upload)
                    if (bitmap == null) {
                        FileChip(upload.filename, upload.data.size.toLong())
                    } else {
                        UploadImage(bitmap, Modifier.widthIn(max = 220.dp).heightIn(max = 260.dp).clip(RoundedCornerShape(14.dp)))
                    }
                    Spacer(Modifier.size(4.dp))
                }
            }
            if (message?.redacted != true && item.body.isNotEmpty()) {
                val content = if (mine) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
                val linkColor = if (mine) content else MaterialTheme.colorScheme.primary
                val body = remember(item.body, linkColor) { linkified(item.body, linkColor) }
                SelectionContainer {
                    Text(
                        body,
                        color = content,
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier
                            .alpha(if (item.state == DeliveryState.SENDING || item.state == DeliveryState.QUEUED) 0.6f else 1f)
                            .clip(shape)
                            .background(if (mine) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh)
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                    )
                }
            }
            if (message?.redacted == false) {
                message.cards.forEach { card ->
                    Spacer(Modifier.size(4.dp))
                    MessageCard(card) { onOpenCard(card) }
                }
            }
            if (last || item.state != DeliveryState.SENT) {
                val style = MaterialTheme.typography.labelSmall
                val subtle = MaterialTheme.colorScheme.onSurfaceVariant
                Row(Modifier.padding(horizontal = 8.dp, vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(ShortTime.clock(context, item.createdAt), style = style, color = subtle)
                    if (showStatus) {
                        when (item.state) {
                            DeliveryState.SENDING ->
                                Text(" · " + stringResource(R.string.yuva_thread_sending), style = style, color = subtle)
                            DeliveryState.QUEUED -> Text(
                                " · " + stringResource(R.string.yuva_thread_waiting),
                                style = style,
                                color = subtle,
                                modifier = Modifier.testTag("yuva.thread.waiting"),
                            )
                            DeliveryState.FAILED -> Text(
                                " · " + stringResource(R.string.yuva_thread_not_sent),
                                style = style,
                                color = MaterialTheme.colorScheme.error,
                            )
                            DeliveryState.SENT -> Text(
                                " · " + stringResource(if (seen) R.string.yuva_thread_seen else R.string.yuva_thread_sent),
                                style = style,
                                color = subtle,
                                modifier = Modifier.testTag(if (seen) "yuva.thread.seen" else "yuva.thread.sent"),
                            )
                        }
                    }
                }
            }
            if (item.state == DeliveryState.FAILED) FailedActions(item.failure, onRetry, onDelete)
        }
    }
}

@Composable
private fun FailedActions(reason: Int?, onRetry: () -> Unit, onDelete: () -> Unit) {
    if (reason != null) {
        Text(
            stringResource(reason),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.error,
            textAlign = TextAlign.End,
            modifier = Modifier.padding(horizontal = 8.dp),
        )
    }
    Row {
        TextButton(onClick = onRetry, modifier = Modifier.testTag("yuva.thread.retryMessage")) {
            Text(stringResource(R.string.yuva_error_retry))
        }
        TextButton(
            onClick = onDelete,
            colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
            modifier = Modifier.testTag("yuva.thread.deleteMessage"),
        ) { Text(stringResource(R.string.yuva_thread_delete)) }
    }
}

@Composable
private fun AttachmentFile(client: YuvaClient, attachment: YuvaAttachment) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var loading by remember { mutableStateOf(false) }
    FileChip(
        attachment.filename,
        attachment.size,
        Modifier.clickable(enabled = !loading) {
            scope.launch {
                loading = true
                open(context, client, attachment)
                loading = false
            }
        }.testTag("yuva.thread.file"),
    )
}

private suspend fun open(context: Context, client: YuvaClient, attachment: YuvaAttachment) {
    val file = runCatching { client.download(attachment) }.getOrNull() ?: return
    val uri = FileProvider.getUriForFile(context, context.packageName + ".yuva.files", file)
    val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, attachment.contentType)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { context.startActivity(Intent.createChooser(intent, attachment.filename).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
}
