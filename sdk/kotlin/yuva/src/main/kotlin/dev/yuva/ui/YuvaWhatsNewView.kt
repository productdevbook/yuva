package dev.yuva.ui

import android.text.format.DateUtils
import androidx.compose.foundation.Image
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Badge
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.yuva.R
import dev.yuva.TrackOpen
import dev.yuva.YuvaClient
import dev.yuva.YuvaWhatsNewEntry
import dev.yuva.YuvaWhatsNewImage
import dev.yuva.YuvaWhatsNewLabel
import kotlinx.coroutines.launch

private sealed interface WhatsNewScreen {
    class Home(client: YuvaClient) : WhatsNewScreen {
        val state = WhatsNewState(client)
    }

    class Entry(client: YuvaClient, fetch: suspend (YuvaClient) -> YuvaWhatsNewEntry) : WhatsNewScreen {
        val entry = HelpLoader(client, fetch)
        val scroll = ScrollState(0)
    }
}

@Composable
fun YuvaWhatsNewView(
    client: YuvaClient,
    modifier: Modifier = Modifier,
    entry: String? = null,
    onClose: (() -> Unit)? = null,
) {
    TrackOpen()
    WhatsNewNavigator(client, modifier, entry, onClose?.let { { CloseButton(it) } })
}

@Composable
internal fun WhatsNewNavigator(
    client: YuvaClient,
    modifier: Modifier = Modifier,
    entry: String? = null,
    leave: (@Composable () -> Unit)? = null,
) {
    var stack by remember(client, entry) {
        val root = if (entry != null) WhatsNewScreen.Entry(client) { it.whatsNewEntry(entry) } else WhatsNewScreen.Home(client)
        mutableStateOf(listOf<WhatsNewScreen>(root))
    }
    ScreenStack(stack, onBack = { if (stack.size > 1) stack = stack.dropLast(1) }, leave = leave) { screen, navigation ->
        when (screen) {
            is WhatsNewScreen.Home -> WhatsNewHome(screen.state, navigation, modifier) { opened ->
                screen.state.open(opened)
                stack = stack + WhatsNewScreen.Entry(client) { opened }
            }
            is WhatsNewScreen.Entry -> WhatsNewEntry(screen, navigation, modifier)
        }
    }
}

@Composable
private fun WhatsNewHome(
    state: WhatsNewState,
    navigation: (@Composable () -> Unit)?,
    modifier: Modifier,
    onOpen: (YuvaWhatsNewEntry) -> Unit,
) {
    val scope = rememberCoroutineScope()
    LaunchedEffect(state) { state.load() }
    HelpPage(stringResource(R.string.yuva_whats_new_title), navigation, modifier) {
        if (state.notice != null) {
            HelpNoticeView(state.notice) { scope.launch { state.load() } }
        } else {
            LazyColumn(
                Modifier.fillMaxSize(),
                state = state.list,
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                items(state.items, key = { it.id }) { entry -> EntryTile(entry, state.isUnread(entry)) { onOpen(entry) } }
                if (state.canLoadMore) {
                    item(key = "more") { LoadMore(state.loadingMore, state.moreFailed) { scope.launch { state.loadMore() } } }
                }
            }
        }
    }
}

@Composable
internal fun LoadMore(loading: Boolean, failed: Boolean, onLoad: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().padding(top = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (failed) {
            Text(
                stringResource(R.string.yuva_help_failed),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
        FilledTonalButton(onClick = onLoad, enabled = !loading, modifier = Modifier.testTag("yuva.loadMore")) {
            if (loading) {
                val label = stringResource(R.string.yuva_help_loading)
                CircularProgressIndicator(Modifier.size(20.dp).semantics { contentDescription = label }, strokeWidth = 2.dp)
            } else {
                Text(stringResource(if (failed) R.string.yuva_error_retry else R.string.yuva_whats_new_load_more))
            }
        }
    }
}

@Composable
private fun EntryTile(entry: YuvaWhatsNewEntry, unread: Boolean, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        shape = groupShape(0, 1),
        color = tileColor,
        modifier = Modifier.fillMaxWidth().testTag("yuva.whatsNew.entry"),
    ) {
        Column {
            entry.image?.let { Picture(it, 16f / 9f) }
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                EntryMeta(entry, unread)
                Text(entry.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                if (entry.excerpt.isNotEmpty()) {
                    Text(
                        entry.excerpt,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EntryMeta(entry: YuvaWhatsNewEntry, unread: Boolean = false) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        entry.labels.forEach { FeedbackTag(stringResource(it.title), it.tint()) }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                DateUtils.formatDateTime(
                    LocalContext.current,
                    entry.publishedAt.toEpochMilli(),
                    DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_YEAR or DateUtils.FORMAT_ABBREV_MONTH,
                ),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = if (unread) FontWeight.Bold else FontWeight.Normal,
                color = if (unread) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (unread) {
                val label = stringResource(R.string.yuva_conversations_unread)
                Spacer(Modifier.size(8.dp))
                Badge(
                    Modifier.size(10.dp).semantics { contentDescription = label }.testTag("yuva.whatsNew.unread"),
                    containerColor = MaterialTheme.colorScheme.primary,
                )
            }
        }
    }
}

private val YuvaWhatsNewLabel.title: Int
    get() = when (this) {
        YuvaWhatsNewLabel.NEW -> R.string.yuva_whats_new_new
        YuvaWhatsNewLabel.IMPROVED -> R.string.yuva_whats_new_improved
        YuvaWhatsNewLabel.FIXED -> R.string.yuva_whats_new_fixed
    }

@Composable
private fun YuvaWhatsNewLabel.tint(): Color = when (this) {
    YuvaWhatsNewLabel.NEW -> if (isDarkSurface()) Color(0xFF8AB4F8) else Color(0xFF1967D2)
    YuvaWhatsNewLabel.IMPROVED -> if (isDarkSurface()) Color(0xFFD0A5FF) else Color(0xFF7B2FBE)
    YuvaWhatsNewLabel.FIXED -> if (isDarkSurface()) Color(0xFF4ADE80) else Color(0xFF137333)
}

@Composable
private fun Picture(image: YuvaWhatsNewImage, ratio: Float, modifier: Modifier = Modifier) {
    if (!image.url.startsWith("http")) return
    val bitmap by produceState(PictureCache.cached(image.url), image.url) { value = PictureCache.image(image.url) }
    Box(modifier.fillMaxWidth().aspectRatio(ratio).background(MaterialTheme.colorScheme.surfaceVariant)) {
        bitmap?.let {
            Image(it.asImageBitmap(), contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
    }
}

private val YuvaWhatsNewImage.ratio: Float
    get() {
        val (width, height) = (width ?: 0) to (height ?: 0)
        return if (width > 0 && height > 0) width.toFloat() / height else 16f / 9f
    }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun WhatsNewEntry(screen: WhatsNewScreen.Entry, navigation: (@Composable () -> Unit)?, modifier: Modifier) {
    val scope = rememberCoroutineScope()
    val entry = screen.entry.value
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior()
    LaunchedEffect(screen) { screen.entry.load() }
    Scaffold(
        modifier = modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = {
            TopAppBar(
                scrollBehavior = scrollBehavior,
                title = { Text(stringResource(R.string.yuva_whats_new_title), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = { navigation?.invoke() },
            )
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.TopCenter) {
            if (entry == null) {
                HelpNoticeView(screen.entry.notice) { scope.launch { screen.entry.load() } }
            } else {
                Column(
                    Modifier.fillMaxSize().verticalScroll(screen.scroll),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) { EntryContent(entry) }
            }
        }
    }
}

@Composable
private fun EntryContent(entry: YuvaWhatsNewEntry) {
    val links = LocalUriHandler.current
    Column(
        Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EntryMeta(entry)
        SelectionContainer {
            Text(
                entry.title,
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.SemiBold,
                textAlign = if (isRightToLeft(entry.locale)) TextAlign.Right else TextAlign.Left,
                modifier = Modifier.fillMaxWidth().semantics { heading() }.testTag("yuva.whatsNew.title"),
            )
        }
        entry.image?.let { Picture(it, it.ratio, Modifier.clip(RoundedCornerShape(24.dp))) }
        HtmlView(entry.html, entry.locale, entry.url)
        if (HtmlPage.opens(entry.url)) {
            FilledTonalButton(
                onClick = { links.openLink(entry.url) },
                contentPadding = PaddingValues(horizontal = 24.dp, vertical = 14.dp),
                modifier = Modifier.testTag("yuva.whatsNew.web"),
            ) {
                Icon(YuvaIcons.Globe, contentDescription = null, modifier = Modifier.size(20.dp))
                Spacer(Modifier.size(8.dp))
                Text(stringResource(R.string.yuva_whats_new_read_on_web), style = MaterialTheme.typography.titleSmall)
            }
        }
    }
}
