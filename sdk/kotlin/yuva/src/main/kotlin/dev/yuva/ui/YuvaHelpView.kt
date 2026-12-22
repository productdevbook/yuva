package dev.yuva.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Create
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Badge
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.yuva.R
import dev.yuva.TrackOpen
import dev.yuva.YuvaClient
import dev.yuva.YuvaHelp
import dev.yuva.YuvaHelpArticle
import dev.yuva.YuvaHelpArticleSummary
import dev.yuva.YuvaHelpCollection
import dev.yuva.YuvaHelpCollectionDetail
import dev.yuva.YuvaHelpHighlight
import dev.yuva.YuvaHelpHighlightField
import dev.yuva.YuvaHelpRating
import dev.yuva.YuvaMessageCard
import java.text.NumberFormat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

private sealed interface HelpScreen {
    class Home(client: YuvaClient, scope: CoroutineScope, query: String?) : HelpScreen {
        val center = HelpLoader(client) { it.help() }
        val search = HelpSearch(client, scope, query.orEmpty())
        val home = LazyListState()
        val results = LazyListState()
    }

    class Collection(client: YuvaClient, val id: String, val name: String) : HelpScreen {
        val detail = HelpLoader(client) { it.helpCollection(id) }
        val list = LazyListState()
    }

    class Article(client: YuvaClient, val id: String, val search: String?) : HelpScreen {
        val article = HelpLoader(client) { it.helpArticle(id) }
        val scroll = ScrollState(0)
    }

    class Ask(val articleId: String?) : HelpScreen
}

private class HelpActions(private val client: YuvaClient, private val open: (HelpScreen) -> Unit) {
    fun article(id: String, search: String? = null) = open(HelpScreen.Article(client, id, search))
    fun collection(collection: YuvaHelpCollection) = open(HelpScreen.Collection(client, collection.id, collection.name))
    fun ask(articleId: String? = null) = open(HelpScreen.Ask(articleId))
}

@Composable
fun YuvaHelpView(
    client: YuvaClient,
    modifier: Modifier = Modifier,
    article: String? = null,
    query: String? = null,
    onClose: (() -> Unit)? = null,
) {
    TrackOpen()
    HelpNavigator(client, modifier, article, query, onClose?.let { { CloseButton(it) } })
}

@Composable
internal fun HelpNavigator(
    client: YuvaClient,
    modifier: Modifier = Modifier,
    article: String? = null,
    query: String? = null,
    leave: (@Composable () -> Unit)? = null,
) {
    val scope = rememberCoroutineScope()
    var stack by remember(client, article, query) {
        val root = if (article != null) HelpScreen.Article(client, article, query) else HelpScreen.Home(client, scope, query)
        mutableStateOf(listOf<HelpScreen>(root))
    }
    val actions = remember(client, article, query) { HelpActions(client) { stack = stack + it } }
    val back: () -> Unit = { if (stack.size > 1) stack = stack.dropLast(1) }
    ScreenStack(stack, back, leave) { screen, navigation ->
        when (screen) {
            is HelpScreen.Home -> HelpHome(screen, actions, navigation, modifier)
            is HelpScreen.Collection -> HelpCollection(screen, actions, navigation, modifier)
            is HelpScreen.Article -> HelpArticle(client, screen, actions, navigation, modifier)
            is HelpScreen.Ask -> ThreadScreen(client, null, modifier, onBack = back, helpArticleId = screen.articleId)
        }
    }
}

@Composable
internal fun <S : Any> ScreenStack(
    stack: List<S>,
    onBack: () -> Unit,
    leave: (@Composable () -> Unit)?,
    content: @Composable (S, navigation: (@Composable () -> Unit)?) -> Unit,
) {
    BackHandler(enabled = stack.size > 1, onBack = onBack)
    AnimatedContent(
        targetState = stack,
        transitionSpec = { routeTransition(forward = targetState.size > initialState.size) },
        contentKey = { it.last() },
        label = "screens",
    ) { current -> content(current.last(), if (current.size > 1) ({ BackButton(onBack) }) else leave) }
}

@Composable
internal fun CloseButton(onClose: () -> Unit) {
    IconButton(onClick = onClose, modifier = Modifier.testTag("yuva.help.close")) {
        Icon(Icons.Default.Close, contentDescription = stringResource(R.string.yuva_thread_close))
    }
}

@Composable
internal fun actionExpanded(list: LazyListState): Boolean {
    val atTop by remember(list) { derivedStateOf { !list.canScrollBackward } }
    return atTop && LocalDensity.current.fontScale < LARGE_TEXT
}

private const val LARGE_TEXT = 1.3f

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HelpPage(
    title: String,
    navigation: (@Composable () -> Unit)?,
    modifier: Modifier,
    snackbars: @Composable () -> Unit = {},
    action: @Composable () -> Unit = {},
    content: @Composable () -> Unit,
) {
    val scrollBehavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    Scaffold(
        modifier = modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        containerColor = pageColor,
        snackbarHost = snackbars,
        floatingActionButton = action,
        topBar = {
            LargeTopAppBar(
                scrollBehavior = scrollBehavior,
                colors = TopAppBarDefaults.topAppBarColors(containerColor = pageColor, scrolledContainerColor = pageColor),
                title = { Text(title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = { navigation?.invoke() },
            )
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).imePadding()) { content() }
    }
}

@Composable
private fun HelpList(state: LazyListState, content: LazyListScope.() -> Unit) {
    LazyColumn(
        Modifier.fillMaxSize(),
        state = state,
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        content = content,
    )
}

@Composable
private fun HelpHome(screen: HelpScreen.Home, actions: HelpActions, navigation: (@Composable () -> Unit)?, modifier: Modifier) {
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    val search = screen.search
    LaunchedEffect(screen) { screen.center.load() }
    LaunchedEffect(screen) { if (search.results == null) search.submit() }
    HelpPage(stringResource(R.string.yuva_help_title), navigation, modifier) {
        SearchField(
            query = search.query,
            onQuery = {
                search.query = it
                search.changed()
            },
            onSearch = {
                focus.clearFocus()
                scope.launch { search.submit() }
            },
        )
        val results = search.results
        val help = screen.center.value
        when {
            !search.active && help != null -> HelpList(screen.home) { home(help, actions) }
            !search.active -> HelpNoticeView(screen.center.notice) { scope.launch { screen.center.load() } }
            search.failed -> HelpNoticeView(HelpNotice.FAILED) { scope.launch { search.submit() } }
            results == null -> HelpNoticeView(HelpNotice.LOADING) {}
            results.items.isEmpty() -> Placeholder(
                title = stringResource(R.string.yuva_help_no_results),
                icon = Icons.Default.Search,
                modifier = Modifier.testTag("yuva.help.noResults"),
            )
            else -> HelpList(screen.results) {
                itemsIndexed(results.items) { index, result ->
                    ArticleTile(
                        result.article,
                        groupShape(index, results.items.size),
                        Modifier.testTag("yuva.help.result"),
                        result.highlights,
                    ) {
                        focus.clearFocus()
                        actions.article(result.id, search.opened(result.article))
                    }
                }
            }
        }
    }
}

private fun LazyListScope.home(help: YuvaHelp, actions: HelpActions) {
    if (help.popular.isNotEmpty()) {
        item { SectionTitle(stringResource(R.string.yuva_help_popular)) }
        articles(help.popular, actions)
        item { Spacer(Modifier.height(12.dp)) }
    }
    if (help.collections.isNotEmpty()) {
        collections(help.collections, actions, nested = true)
        item { Spacer(Modifier.height(12.dp)) }
    }
    item {
        HelpTile(groupShape(0, 1), Modifier.testTag("yuva.help.messageUs"), onClick = { actions.ask() }) {
            HelpIcon(Icons.Default.Create)
            Spacer(Modifier.size(16.dp))
            Text(
                stringResource(R.string.yuva_help_message_us),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

private fun LazyListScope.articles(articles: List<YuvaHelpArticleSummary>, actions: HelpActions) {
    itemsIndexed(articles) { index, article ->
        ArticleTile(article, groupShape(index, articles.size)) { actions.article(article.id) }
    }
}

private fun LazyListScope.collections(collections: List<YuvaHelpCollection>, actions: HelpActions, nested: Boolean) {
    itemsIndexed(collections) { index, collection ->
        CollectionTile(
            collection,
            groupShape(index, collections.size),
            Modifier.padding(start = if (nested && collection.parentId != null) 28.dp else 0.dp),
        ) { actions.collection(collection) }
    }
}

@Composable
private fun HelpCollection(
    screen: HelpScreen.Collection,
    actions: HelpActions,
    navigation: (@Composable () -> Unit)?,
    modifier: Modifier,
) {
    val scope = rememberCoroutineScope()
    val detail = screen.detail.value
    LaunchedEffect(screen) { screen.detail.load() }
    HelpPage(detail?.collection?.name ?: screen.name, navigation, modifier) {
        if (detail == null) {
            val notice = screen.detail.notice
            HelpNoticeView(if (notice == HelpNotice.GONE) HelpNotice.FAILED else notice) { scope.launch { screen.detail.load() } }
        } else {
            HelpList(screen.list) { collection(detail, actions) }
        }
    }
}

private fun LazyListScope.collection(detail: YuvaHelpCollectionDetail, actions: HelpActions) {
    if (detail.collection.description.isNotEmpty()) {
        item {
            Text(
                detail.collection.description,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 4.dp, end = 4.dp, bottom = 12.dp),
            )
        }
    }
    if (detail.collections.isNotEmpty()) {
        collections(detail.collections, actions, nested = false)
        item { Spacer(Modifier.height(12.dp)) }
    }
    articles(detail.articles, actions)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HelpArticle(
    client: YuvaClient,
    screen: HelpScreen.Article,
    actions: HelpActions,
    navigation: (@Composable () -> Unit)?,
    modifier: Modifier,
) {
    val scope = rememberCoroutineScope()
    val article = screen.article.value
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior()
    LaunchedEffect(screen) { screen.article.load() }
    Scaffold(
        modifier = modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = {
            TopAppBar(
                scrollBehavior = scrollBehavior,
                title = {
                    Text(
                        article?.collection?.name ?: stringResource(R.string.yuva_help_title),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                },
                navigationIcon = { navigation?.invoke() },
            )
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.TopCenter) {
            if (article == null) {
                HelpNoticeView(screen.article.notice) { scope.launch { screen.article.load() } }
            } else {
                Column(
                    Modifier.fillMaxSize().verticalScroll(screen.scroll),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) { ArticleContent(client, article, screen.search, actions) }
            }
        }
    }
}

@Composable
private fun ArticleContent(client: YuvaClient, article: YuvaHelpArticle, search: String?, actions: HelpActions) {
    Column(
        Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(28.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            SelectionContainer {
                Text(
                    article.title,
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = if (isRightToLeft(article.locale)) TextAlign.Right else TextAlign.Left,
                    modifier = Modifier.fillMaxWidth().semantics { heading() }.testTag("yuva.help.article.title"),
                )
            }
            HtmlView(article.bodyHtml, article.locale, article.url)
        }
        VerdictCard(client, article, search)
        if (article.related.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                SectionTitle(stringResource(R.string.yuva_help_related))
                article.related.forEachIndexed { index, related ->
                    ArticleTile(
                        related,
                        groupShape(index, article.related.size),
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    ) { actions.article(related.id) }
                }
            }
        }
        Column(
            Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                stringResource(R.string.yuva_help_still_stuck),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
            )
            Button(
                onClick = { actions.ask(article.id) },
                contentPadding = PaddingValues(horizontal = 28.dp, vertical = 16.dp),
                modifier = Modifier.testTag("yuva.help.article.messageUs"),
            ) { Text(stringResource(R.string.yuva_help_message_us), style = MaterialTheme.typography.titleSmall) }
        }
    }
}

@Composable
private fun VerdictCard(client: YuvaClient, article: YuvaHelpArticle, search: String?) {
    val verdict = remember(article) { HelpVerdict(client, article, search) }
    val scope = rememberCoroutineScope()
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            stringResource(R.string.yuva_help_helpful),
            style = MaterialTheme.typography.titleMedium,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(16.dp))
        ConnectedToggleGroup(
            options = YuvaHelpRating.entries,
            selected = verdict.given,
            onSelect = { rating -> if (rating != null) scope.launch { verdict.rate(rating) } },
            label = { stringResource(if (it == YuvaHelpRating.UP) R.string.yuva_help_yes else R.string.yuva_help_no) },
            tag = { "yuva.help." + it?.value },
            role = Role.RadioButton,
        )
        AnimatedVisibility(verdict.given != null) {
            Text(
                stringResource(R.string.yuva_help_thanks),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 12.dp).semantics { liveRegion = LiveRegionMode.Polite }
                    .testTag("yuva.help.thanks"),
            )
        }
    }
}

@Composable
private fun SearchField(query: String, onQuery: (String) -> Unit, onSearch: () -> Unit) {
    TextField(
        value = query,
        onValueChange = onQuery,
        placeholder = { Text(stringResource(R.string.yuva_help_search), maxLines = 1, overflow = TextOverflow.Ellipsis) },
        leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
        trailingIcon = if (query.isEmpty()) null else ({
            IconButton(onClick = { onQuery("") }) {
                Icon(Icons.Default.Close, contentDescription = stringResource(R.string.yuva_feedback_cancel))
            }
        }),
        singleLine = true,
        shape = CircleShape,
        colors = TextFieldDefaults.colors(
            focusedContainerColor = tileColor,
            unfocusedContainerColor = tileColor,
            focusedIndicatorColor = Color.Transparent,
            unfocusedIndicatorColor = Color.Transparent,
        ),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        keyboardActions = KeyboardActions(onSearch = { onSearch() }),
        modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 16.dp).testTag("yuva.help.search"),
    )
}

@Composable
internal fun HelpNoticeView(notice: HelpNotice?, gone: Int = R.string.yuva_help_gone, onRetry: () -> Unit) {
    when (notice) {
        HelpNotice.LOADING, null -> Column(
            Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            CircularProgressIndicator()
            Text(
                stringResource(R.string.yuva_help_loading),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        HelpNotice.FAILED -> Placeholder(
            title = stringResource(R.string.yuva_help_failed),
            action = stringResource(R.string.yuva_error_retry),
            onAction = onRetry,
            modifier = Modifier.testTag("yuva.help.failed"),
        )
        HelpNotice.GONE -> Placeholder(
            title = stringResource(gone),
            icon = YuvaIcons.File,
            modifier = Modifier.testTag("yuva.help.gone"),
        )
        HelpNotice.OFF -> Placeholder(
            title = stringResource(R.string.yuva_whats_new_empty),
            icon = YuvaIcons.Folder,
            modifier = Modifier.testTag("yuva.page.empty"),
        )
    }
}

@Composable
internal fun SectionTitle(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.titleSmall,
        fontWeight = FontWeight.SemiBold,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.padding(start = 16.dp, bottom = 8.dp).semantics { heading() },
    )
}

@Composable
private fun HelpTile(
    shape: Shape,
    modifier: Modifier = Modifier,
    color: Color = tileColor,
    onClick: () -> Unit,
    content: @Composable RowScope.() -> Unit,
) {
    Surface(onClick = onClick, shape = shape, color = color, modifier = modifier.fillMaxWidth()) {
        Row(
            Modifier.heightIn(min = 64.dp).padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            content()
            Spacer(Modifier.size(8.dp))
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
internal fun InboxPageRow(page: InboxPage, shape: Shape, modifier: Modifier = Modifier, unread: Int = 0, onClick: () -> Unit) {
    HelpTile(shape, modifier.testTag(page.tag), onClick = onClick) {
        HelpIcon(page.icon, RowAvatar)
        Spacer(Modifier.size(16.dp))
        Text(
            stringResource(page.title),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.weight(1f),
        )
        if (unread > 0) {
            val count = countText(unread)
            val label = stringResource(R.string.yuva_conversations_unread) + ", " + count
            Badge(
                Modifier.padding(start = 12.dp).clearAndSetSemantics { contentDescription = label },
                containerColor = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary,
            ) { Text(count) }
        }
    }
}

internal enum class InboxPage(val title: Int, val tag: String) {
    HELP(R.string.yuva_help_title, "yuva.conversations.help"),
    WHATS_NEW(R.string.yuva_whats_new_title, "yuva.conversations.whatsNew"),
    ROADMAP(R.string.yuva_roadmap_title, "yuva.conversations.roadmap");

    val icon: ImageVector
        get() = when (this) {
            HELP -> YuvaIcons.Help
            WHATS_NEW -> YuvaIcons.Sparkle
            ROADMAP -> YuvaIcons.Map
        }
}

@Composable
internal fun countText(count: Int): String {
    val locale = LocalConfiguration.current.locales[0]
    return remember(count, locale) { NumberFormat.getIntegerInstance(locale).format(count) }
}

@Composable
private fun CollectionTile(collection: YuvaHelpCollection, shape: Shape, modifier: Modifier, onClick: () -> Unit) {
    HelpTile(shape, modifier.testTag("yuva.help.collection"), onClick = onClick) {
        HelpIcon(collectionIcon(collection.icon))
        Spacer(Modifier.size(16.dp))
        TileText(AnnotatedString(collection.name), AnnotatedString(collection.description), Modifier.weight(1f))
        Spacer(Modifier.size(12.dp))
        Text(
            countText(collection.articleCount),
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun ArticleTile(
    article: YuvaHelpArticleSummary,
    shape: Shape,
    modifier: Modifier = Modifier,
    highlights: List<YuvaHelpHighlight> = emptyList(),
    color: Color = tileColor,
    onClick: () -> Unit,
) {
    val mark = MaterialTheme.colorScheme.primary.copy(alpha = 0.25f)
    HelpTile(shape, modifier, color, onClick) {
        TileText(
            marked(article.title, highlights, YuvaHelpHighlightField.TITLE, mark),
            marked(article.excerpt, highlights, YuvaHelpHighlightField.EXCERPT, mark),
            Modifier.weight(1f),
        )
    }
}

@Composable
private fun TileText(title: AnnotatedString, supporting: AnnotatedString, modifier: Modifier) {
    Column(modifier) {
        Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
        if (supporting.isNotEmpty()) {
            Text(
                supporting,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun HelpIcon(icon: ImageVector, size: Dp = 40.dp) {
    Box(
        Modifier.size(size).clip(AvatarShape).background(MaterialTheme.colorScheme.primaryContainer),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.onPrimaryContainer, modifier = Modifier.size(size * 0.5f))
    }
}

private fun collectionIcon(name: String?): ImageVector = when (name) {
    "book" -> YuvaIcons.Book
    "rocket" -> YuvaIcons.Rocket
    "settings" -> Icons.Filled.Settings
    "billing" -> YuvaIcons.Card
    "user" -> Icons.Filled.Person
    "team" -> YuvaIcons.Team
    "shield" -> YuvaIcons.Shield
    "lock" -> Icons.Filled.Lock
    "plug" -> YuvaIcons.Plug
    "code" -> YuvaIcons.Code
    "chat" -> YuvaIcons.Chat
    "mail" -> Icons.Filled.Email
    "bell" -> Icons.Filled.Notifications
    "chart" -> YuvaIcons.Chart
    "globe" -> YuvaIcons.Globe
    "mobile" -> Icons.Filled.Phone
    "star" -> Icons.Filled.Star
    "help" -> YuvaIcons.Help
    else -> YuvaIcons.Folder
}

internal fun marked(
    text: String,
    highlights: List<YuvaHelpHighlight>,
    field: YuvaHelpHighlightField,
    color: Color,
): AnnotatedString = buildAnnotatedString {
    append(text)
    highlights.filter { it.field == field && it.start >= 0 && it.end > it.start && it.end <= text.length }
        .forEach { addStyle(SpanStyle(background = color), it.start, it.end) }
}

@Composable
internal fun MessageCard(card: YuvaMessageCard, onOpen: () -> Unit) {
    Surface(
        onClick = onOpen,
        shape = RoundedCornerShape(22.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.testTag("yuva.thread.card"),
    ) {
        Row(Modifier.padding(start = 12.dp, end = 16.dp, top = 12.dp, bottom = 12.dp)) {
            Icon(YuvaIcons.File, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.size(12.dp))
            Column {
                Text(card.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                if (!card.excerpt.isNullOrEmpty()) {
                    Text(
                        card.excerpt,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
