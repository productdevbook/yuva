package dev.yuva.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.yuva.R
import dev.yuva.TrackOpen
import dev.yuva.YuvaClient
import dev.yuva.YuvaIdea
import dev.yuva.YuvaIdeaAuthorKind
import dev.yuva.YuvaIdeaDetail
import dev.yuva.YuvaIdeaPost
import dev.yuva.YuvaIdeaSort
import dev.yuva.YuvaIdeaStage
import dev.yuva.YuvaIdeaState
import dev.yuva.YuvaRoadmap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

private sealed interface RoadmapScreen {
    data object Home : RoadmapScreen

    class Idea(val id: String) : RoadmapScreen {
        val scroll = ScrollState(0)
        var text by mutableStateOf("")
    }

    class Suggest(roadmap: RoadmapState, scope: CoroutineScope) : RoadmapScreen {
        val state = SuggestState(roadmap, scope)
        val scroll = ScrollState(0)
    }
}

@Composable
fun YuvaRoadmapView(
    client: YuvaClient,
    modifier: Modifier = Modifier,
    idea: String? = null,
    onSignInRequired: (() -> Unit)? = null,
    onClose: (() -> Unit)? = null,
) {
    TrackOpen()
    RoadmapNavigator(client, modifier, idea, onSignInRequired, onClose?.let { { CloseButton(it) } })
}

@Composable
internal fun RoadmapNavigator(
    client: YuvaClient,
    modifier: Modifier = Modifier,
    idea: String? = null,
    onSignInRequired: (() -> Unit)? = null,
    leave: (@Composable () -> Unit)? = null,
) {
    val signIn by rememberUpdatedState(onSignInRequired)
    val state = remember(client) { RoadmapState(client) { signIn?.invoke() } }
    val scope = rememberCoroutineScope()
    var stack by remember(client, idea) {
        mutableStateOf(listOf(if (idea != null) RoadmapScreen.Idea(idea) else RoadmapScreen.Home))
    }
    val snackbars = remember { SnackbarHostState() }
    val message = state.message
    val text = message?.let { stringResource(it.text) }
    LaunchedEffect(message) {
        if (text == null) return@LaunchedEffect
        snackbars.showSnackbar(text)
        if (state.message === message) state.message = null
    }
    val host: @Composable () -> Unit = { SnackbarHost(snackbars, Modifier.testTag("yuva.roadmap.message")) }
    val back: () -> Unit = { if (stack.size > 1) stack = stack.dropLast(1) }
    ScreenStack(stack, back, leave) { screen, navigation ->
        when (screen) {
            RoadmapScreen.Home -> RoadmapHome(
                state,
                scope,
                navigation,
                modifier,
                host,
                onOpen = { stack = stack + RoadmapScreen.Idea(it.id) },
                onSuggest = {
                    scope.launch {
                        if (state.mayWrite() && stack.last() == RoadmapScreen.Home) stack = stack + RoadmapScreen.Suggest(state, scope)
                    }
                },
            )
            is RoadmapScreen.Idea -> RoadmapIdea(state, scope, screen, navigation, modifier, host)
            is RoadmapScreen.Suggest -> RoadmapSuggest(
                state,
                scope,
                screen,
                navigation,
                modifier,
                host,
                onOpen = { stack = stack + RoadmapScreen.Idea(it.id) },
                onView = { stack = stack.dropLast(1) + RoadmapScreen.Idea(it.id) },
                onDone = back,
            )
        }
    }
}

@Composable
private fun RoadmapHome(
    state: RoadmapState,
    scope: CoroutineScope,
    navigation: (@Composable () -> Unit)?,
    modifier: Modifier,
    snackbars: @Composable () -> Unit,
    onOpen: (YuvaIdea) -> Unit,
    onSuggest: () -> Unit,
) {
    val expanded by remember { derivedStateOf { state.list.firstVisibleItemIndex == 0 } }
    LaunchedEffect(state.column) { state.load() }
    val board = state.board
    HelpPage(
        board?.name?.ifEmpty { null } ?: stringResource(R.string.yuva_roadmap_title),
        navigation,
        modifier,
        snackbars,
        action = {
            if (state.canSuggest) {
                ExtendedFloatingActionButton(
                    text = { Text(stringResource(R.string.yuva_roadmap_suggest)) },
                    icon = { Icon(Icons.Default.Add, contentDescription = stringResource(R.string.yuva_roadmap_suggest)) },
                    expanded = expanded,
                    onClick = onSuggest,
                    modifier = Modifier.testTag("yuva.roadmap.suggest"),
                )
            }
        },
    ) {
        if (board == null) {
            HelpNoticeView(state.listing.notice) { scope.launch { state.reload() } }
        } else {
            LazyColumn(
                Modifier.fillMaxSize(),
                state = state.list,
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 96.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) { board(state, board, scope, onOpen) }
        }
    }
}

private fun LazyListScope.board(state: RoadmapState, board: YuvaRoadmap, scope: CoroutineScope, onOpen: (YuvaIdea) -> Unit) {
    val listing = state.listing
    item(key = "header") {
        Column(Modifier.padding(bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (board.description.isNotEmpty()) {
                Text(
                    board.description,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
            }
            if (!state.identified) {
                Text(
                    stringResource(R.string.yuva_roadmap_sign_in),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 4.dp).testTag("yuva.roadmap.signIn"),
                )
            }
            Stages(board, state.stage) { state.stage = it }
            ConnectedToggleGroup(
                options = YuvaIdeaSort.entries,
                selected = state.sort,
                onSelect = { state.sort = it },
                label = {
                    stringResource(if (it == YuvaIdeaSort.TOP) R.string.yuva_roadmap_top else R.string.yuva_roadmap_newest)
                },
                tag = { "yuva.roadmap.sort." + it.name.lowercase() },
            )
        }
    }
    if (listing.items.isEmpty() && listing.notice != null) {
        item(key = "notice") {
            Box(Modifier.fillMaxWidth().heightIn(min = 280.dp), contentAlignment = Alignment.Center) {
                HelpNoticeView(listing.notice) { scope.launch { state.reload() } }
            }
        }
    }
    itemsIndexed(listing.items, key = { _, idea -> idea.id }) { index, idea ->
        IdeaTile(
            idea,
            groupShape(index, listing.items.size),
            onVote = { scope.launch { state.vote(idea) } },
            onOpen = { onOpen(idea) },
        )
    }
    if (listing.cursor != null) {
        item(key = "more") { LoadMore(listing.loadingMore, listing.moreFailed) { scope.launch { state.loadMore() } } }
    }
}

private val boardStages = listOf(YuvaIdeaStage.IDEAS, YuvaIdeaStage.PLANNED, YuvaIdeaStage.IN_PROGRESS, YuvaIdeaStage.SHIPPED)

@Composable
private fun Stages(board: YuvaRoadmap, selected: YuvaIdeaStage, onSelect: (YuvaIdeaStage) -> Unit) {
    Row(
        Modifier.horizontalScroll(rememberScrollState()).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        boardStages.forEach { stage ->
            val chosen = stage == selected
            val corner by animateDpAsState(
                if (chosen) 24.dp else 12.dp,
                spring(dampingRatio = 0.6f, stiffness = Spring.StiffnessMedium),
                label = "corner",
            )
            val container by animateColorAsState(
                if (chosen) MaterialTheme.colorScheme.secondaryContainer else tileColor,
                spring(stiffness = Spring.StiffnessMediumLow),
                label = "container",
            )
            Surface(
                shape = RoundedCornerShape(corner),
                color = container,
                contentColor = if (chosen) MaterialTheme.colorScheme.onSecondaryContainer else MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.heightIn(min = 48.dp)
                    .selectable(selected = chosen, role = Role.Tab, onClick = { onSelect(stage) })
                    .testTag("yuva.roadmap.stage." + stage.name.lowercase()),
            ) {
                Row(
                    Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(stringResource(stage.title), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                    Text(
                        countText(board.stages[stage]),
                        style = MaterialTheme.typography.labelLarge,
                        color = if (chosen) MaterialTheme.colorScheme.onSecondaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

private val YuvaIdeaStage.title: Int
    get() = when (this) {
        YuvaIdeaStage.IDEAS -> R.string.yuva_roadmap_ideas
        YuvaIdeaStage.PLANNED -> R.string.yuva_roadmap_planned
        YuvaIdeaStage.IN_PROGRESS -> R.string.yuva_roadmap_in_progress
        YuvaIdeaStage.SHIPPED -> R.string.yuva_roadmap_shipped
        YuvaIdeaStage.CLOSED -> R.string.yuva_status_closed
    }

@Composable
private fun YuvaIdeaStage.tint(): Color {
    val dark = isDarkSurface()
    return when (this) {
        YuvaIdeaStage.IDEAS -> if (dark) Color(0xFFFFB74D) else Color(0xFFB45309)
        YuvaIdeaStage.PLANNED -> if (dark) Color(0xFF8C9EFF) else Color(0xFF3F51B5)
        YuvaIdeaStage.IN_PROGRESS -> if (dark) Color(0xFFD0A5FF) else Color(0xFF7B2FBE)
        YuvaIdeaStage.SHIPPED -> if (dark) Color(0xFF4ADE80) else Color(0xFF137333)
        YuvaIdeaStage.CLOSED -> MaterialTheme.colorScheme.onSurfaceVariant
    }
}

@Composable
private fun WaitingTag(modifier: Modifier = Modifier) {
    FeedbackTag(
        stringResource(R.string.yuva_roadmap_waiting),
        if (isDarkSurface()) Color(0xFFFFB74D) else Color(0xFFB45309),
        modifier,
    )
}

@Composable
private fun VoteButton(idea: YuvaIdea, modifier: Modifier = Modifier, onVote: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val corner by animateDpAsState(
        if (idea.voted) 24.dp else 14.dp,
        spring(dampingRatio = 0.6f, stiffness = Spring.StiffnessMedium),
        label = "corner",
    )
    val container by animateColorAsState(
        if (idea.voted) colors.primary else colors.surfaceContainerHighest,
        spring(stiffness = Spring.StiffnessMediumLow),
        label = "container",
    )
    val content = when {
        idea.voted -> colors.onPrimary
        idea.canVote -> colors.primary
        else -> colors.onSurfaceVariant
    }
    val label = stringResource(if (idea.voted) R.string.yuva_roadmap_unvote else R.string.yuva_roadmap_vote, idea.title)
    val votes = countText(idea.votes)
    Surface(
        onClick = onVote,
        enabled = idea.canVote,
        shape = RoundedCornerShape(corner),
        color = container,
        contentColor = content,
        modifier = modifier.testTag("yuva.roadmap.vote").semantics {
            contentDescription = label
            stateDescription = votes
        },
    ) {
        Column(
            Modifier.widthIn(min = 52.dp).padding(horizontal = 10.dp, vertical = 8.dp).clearAndSetSemantics {},
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(YuvaIcons.Vote, contentDescription = null, modifier = Modifier.size(20.dp))
            Text(votes, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun IdeaTile(idea: YuvaIdea, shape: Shape, color: Color = tileColor, onVote: () -> Unit, onOpen: () -> Unit) {
    Surface(onClick = onOpen, shape = shape, color = color, modifier = Modifier.fillMaxWidth().testTag("yuva.roadmap.idea")) {
        Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            VoteButton(idea, onVote = onVote)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(idea.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                val excerpt = remember(idea.bodyHtml) { PostText.plain(idea.bodyHtml) }
                if (excerpt.isNotEmpty()) {
                    Text(
                        excerpt,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                if (idea.state == YuvaIdeaState.PENDING) {
                    WaitingTag(Modifier.padding(top = 4.dp))
                } else {
                    Text(
                        stringResource(R.string.yuva_roadmap_reply_count, countText(idea.replyCount)),
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun RoadmapIdea(
    state: RoadmapState,
    scope: CoroutineScope,
    screen: RoadmapScreen.Idea,
    navigation: (@Composable () -> Unit)?,
    modifier: Modifier,
    snackbars: @Composable () -> Unit,
) {
    val detail = state.details[screen.id]
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior()
    LaunchedEffect(screen) { state.loadIdea(screen.id) }
    Scaffold(
        modifier = modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        snackbarHost = snackbars,
        topBar = {
            TopAppBar(
                scrollBehavior = scrollBehavior,
                title = { Text(stringResource(R.string.yuva_roadmap_title), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = { navigation?.invoke() },
            )
        },
        bottomBar = {
            if (detail != null) {
                if (detail.idea.locked) {
                    LockedNote()
                } else {
                    ReplyComposer(
                        screen.text,
                        sending = screen.id in state.replying,
                        onText = { screen.text = it },
                        onSend = { scope.launch { if (state.reply(screen.id, screen.text)) screen.text = "" } },
                    )
                }
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.TopCenter) {
            if (detail == null) {
                HelpNoticeView(state.detailNotices[screen.id], gone = R.string.yuva_roadmap_gone) {
                    scope.launch { state.loadIdea(screen.id) }
                }
            } else {
                Column(
                    Modifier.fillMaxSize().verticalScroll(screen.scroll),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) { IdeaContent(detail) { scope.launch { state.vote(detail.idea) } } }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun IdeaContent(detail: YuvaIdeaDetail, onVote: () -> Unit) {
    val idea = detail.idea
    Column(
        Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    FeedbackTag(stringResource(idea.stage.title), idea.stage.tint())
                    if (idea.state == YuvaIdeaState.PENDING) WaitingTag()
                }
                SelectionContainer {
                    Text(
                        idea.title,
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.semantics { heading() }.testTag("yuva.roadmap.idea.title"),
                    )
                }
            }
            VoteButton(idea, onVote = onVote)
        }
        if (idea.bodyHtml.isNotEmpty()) PostBody(idea.bodyHtml)
        Text(
            stringResource(R.string.yuva_roadmap_replies),
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.padding(top = 12.dp).semantics { heading() },
        )
        if (detail.posts.isEmpty()) {
            Text(
                stringResource(R.string.yuva_roadmap_no_replies),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            detail.posts.forEachIndexed { index, post -> IdeaReply(post, groupShape(index, detail.posts.size)) }
        }
    }
}

@Composable
private fun PostBody(html: String) {
    if (PostText.isPlain(html)) {
        SelectionContainer {
            Text(
                remember(html) { PostText.paragraphs(html) },
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    } else {
        HtmlView(html, locale = "", baseUrl = "")
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun IdeaReply(post: YuvaIdeaPost, shape: Shape) {
    val author = post.author
    val name = when {
        post.mine -> stringResource(R.string.yuva_thread_you)
        !author.name.isNullOrEmpty() -> author.name
        author.deleted -> "?"
        else -> stringResource(R.string.yuva_roadmap_reader)
    }
    Row(
        Modifier.fillMaxWidth().clip(shape).background(MaterialTheme.colorScheme.surfaceContainerHigh).padding(16.dp)
            .testTag("yuva.roadmap.reply"),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Avatar(author.initials, 36.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                Text(name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                if (author.kind == YuvaIdeaAuthorKind.MEMBER) {
                    FeedbackTag(stringResource(R.string.yuva_roadmap_team), MaterialTheme.colorScheme.primary)
                }
                if (post.state == YuvaIdeaState.PENDING) WaitingTag()
            }
            PostBody(post.bodyHtml)
            Text(
                ShortTime.list(LocalContext.current, post.createdAt),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun LockedNote() {
    Row(
        Modifier.fillMaxWidth().navigationBarsPadding().padding(16.dp).testTag("yuva.roadmap.locked"),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val color = MaterialTheme.colorScheme.onSurfaceVariant
        Icon(Icons.Default.Lock, contentDescription = null, tint = color, modifier = Modifier.size(18.dp))
        Text(stringResource(R.string.yuva_roadmap_locked), style = MaterialTheme.typography.bodyMedium, color = color)
    }
}

@Composable
private fun ReplyComposer(text: String, sending: Boolean, onText: (String) -> Unit, onSend: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(28.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        modifier = Modifier.fillMaxWidth().navigationBarsPadding().imePadding()
            .padding(start = 12.dp, end = 12.dp, top = 6.dp, bottom = 10.dp),
    ) {
        Row(verticalAlignment = Alignment.Bottom) {
            TextField(
                value = text,
                onValueChange = onText,
                enabled = !sending,
                placeholder = { Text(stringResource(R.string.yuva_roadmap_write_reply)) },
                maxLines = 5,
                colors = fieldColors(Color.Transparent),
                modifier = Modifier.weight(1f).testTag("yuva.roadmap.reply.input"),
            )
            FilledIconButton(
                onClick = onSend,
                enabled = !sending && text.isNotBlank(),
                modifier = Modifier.padding(end = 4.dp, bottom = 4.dp).size(48.dp).testTag("yuva.roadmap.reply.send"),
            ) {
                if (sending) {
                    Progress()
                } else {
                    Icon(
                        Icons.AutoMirrored.Filled.Send,
                        contentDescription = stringResource(R.string.yuva_roadmap_reply),
                        modifier = Modifier.size(22.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun Progress() {
    val label = stringResource(R.string.yuva_thread_sending)
    CircularProgressIndicator(Modifier.size(20.dp).semantics { contentDescription = label }, strokeWidth = 2.dp)
}

@Composable
private fun fieldColors(container: Color) = TextFieldDefaults.colors(
    focusedContainerColor = container,
    unfocusedContainerColor = container,
    disabledContainerColor = container,
    focusedIndicatorColor = Color.Transparent,
    unfocusedIndicatorColor = Color.Transparent,
    disabledIndicatorColor = Color.Transparent,
)

@Composable
private fun RoadmapSuggest(
    roadmap: RoadmapState,
    scope: CoroutineScope,
    screen: RoadmapScreen.Suggest,
    navigation: (@Composable () -> Unit)?,
    modifier: Modifier,
    snackbars: @Composable () -> Unit,
    onOpen: (YuvaIdea) -> Unit,
    onView: (YuvaIdea) -> Unit,
    onDone: () -> Unit,
) {
    val state = screen.state
    val sent = state.sent
    HelpPage(
        if (sent == null) stringResource(R.string.yuva_roadmap_suggest_title) else "",
        navigation,
        modifier,
        snackbars,
    ) {
        if (sent != null) {
            Placeholder(
                title = stringResource(
                    if (sent.state == YuvaIdeaState.PENDING) R.string.yuva_roadmap_sent_for_review
                    else R.string.yuva_roadmap_sent_published,
                ),
                icon = Icons.Default.Check,
                action = stringResource(R.string.yuva_roadmap_view_idea),
                onAction = { onView(sent) },
                secondaryAction = stringResource(R.string.yuva_feedback_done),
                onSecondaryAction = onDone,
                modifier = Modifier.testTag("yuva.roadmap.suggest.sent"),
            )
        } else {
            Column(
                Modifier.fillMaxSize().verticalScroll(screen.scroll).padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                SuggestFields(state)
                if (state.similar.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        SectionTitle(stringResource(R.string.yuva_roadmap_similar))
                        state.similar.forEachIndexed { index, idea ->
                            IdeaTile(
                                idea,
                                groupShape(index, state.similar.size),
                                onVote = { scope.launch { roadmap.vote(idea) } },
                                onOpen = { onOpen(idea) },
                            )
                        }
                    }
                }
                state.failure?.let {
                    Text(
                        stringResource(it),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.padding(horizontal = 16.dp).semantics { liveRegion = LiveRegionMode.Polite }
                            .testTag("yuva.roadmap.suggest.failure"),
                    )
                }
                Button(
                    onClick = { scope.launch { state.send() } },
                    enabled = state.canSend,
                    shape = CircleShape,
                    contentPadding = PaddingValues(horizontal = 28.dp, vertical = 16.dp),
                    modifier = Modifier.fillMaxWidth().testTag("yuva.roadmap.suggest.send"),
                ) {
                    if (state.sending) Progress()
                    else Text(stringResource(R.string.yuva_roadmap_send_idea), style = MaterialTheme.typography.titleSmall)
                }
            }
        }
    }
}

@Composable
private fun SuggestFields(state: SuggestState) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (state.title.isEmpty()) focus.requestFocus() }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        TextField(
            value = state.title,
            onValueChange = state::changeTitle,
            label = { Text(stringResource(R.string.yuva_roadmap_idea_title)) },
            enabled = !state.sending,
            singleLine = true,
            shape = groupShape(0, 2),
            colors = fieldColors(tileColor),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
            modifier = Modifier.fillMaxWidth().focusRequester(focus).testTag("yuva.roadmap.suggest.title"),
        )
        TextField(
            value = state.body,
            onValueChange = { state.body = it },
            label = { Text(stringResource(R.string.yuva_roadmap_idea_body)) },
            enabled = !state.sending,
            minLines = 5,
            maxLines = 12,
            shape = groupShape(1, 2),
            colors = fieldColors(tileColor),
            modifier = Modifier.fillMaxWidth().testTag("yuva.roadmap.suggest.body"),
        )
    }
}
