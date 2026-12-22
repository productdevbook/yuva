package dev.yuva

import java.time.Instant
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.decodeFromJsonElement

@Serializable
data class YuvaInboxHelp(
    val url: String = "",
    val locales: List<String> = emptyList(),
    val defaultLocale: String = "",
)

internal object LossyInboxHelpSerializer : KSerializer<YuvaInboxHelp?> {
    private val inner = YuvaInboxHelp.serializer()
    override val descriptor: SerialDescriptor = inner.descriptor

    override fun serialize(encoder: Encoder, value: YuvaInboxHelp?) {
        if (value != null) encoder.encodeSerializableValue(inner, value)
    }

    override fun deserialize(decoder: Decoder): YuvaInboxHelp? {
        val input = decoder as? JsonDecoder ?: return decoder.decodeSerializableValue(inner)
        val element = input.decodeJsonElement()
        if (element is JsonNull) return null
        return runCatching { input.json.decodeFromJsonElement(inner, element) }.getOrDefault(YuvaInboxHelp())
    }
}

@Serializable
data class YuvaHelpCenter(
    val name: String,
    val description: String = "",
    val locale: String,
    val locales: List<String> = emptyList(),
    val defaultLocale: String = "",
    val url: String = "",
    val logoUrl: String? = null,
    val accentColor: String? = null,
)

@Serializable
data class YuvaHelpCollection(
    val id: String,
    val number: Int = 0,
    val parentId: String? = null,
    val icon: String? = null,
    val name: String,
    val description: String = "",
    val articleCount: Int = 0,
    val url: String = "",
)

@Serializable
data class YuvaHelpCollectionRef(val id: String, val name: String)

@Serializable
data class YuvaHelpArticleSummary(
    val id: String,
    val number: Int = 0,
    val locale: String,
    val title: String,
    val excerpt: String = "",
    val url: String = "",
    val collection: YuvaHelpCollectionRef? = null,
)

@Serializable
data class YuvaHelp(
    val center: YuvaHelpCenter,
    val collections: List<YuvaHelpCollection> = emptyList(),
    val suggested: List<YuvaHelpArticleSummary> = emptyList(),
    val popular: List<YuvaHelpArticleSummary> = emptyList(),
)

@Serializable
data class YuvaHelpCollectionDetail(
    val collection: YuvaHelpCollection,
    val collections: List<YuvaHelpCollection> = emptyList(),
    val articles: List<YuvaHelpArticleSummary> = emptyList(),
)

@Serializable
data class YuvaHelpArticle(
    val id: String,
    val number: Int = 0,
    val locale: String,
    val fallback: Boolean = false,
    val title: String,
    val bodyHtml: String = "",
    @Serializable(InstantSerializer::class) val updatedAt: Instant,
    val url: String = "",
    val collection: YuvaHelpCollectionRef? = null,
    val related: List<YuvaHelpArticleSummary> = emptyList(),
)

@Serializable(YuvaHelpHighlightFieldSerializer::class)
enum class YuvaHelpHighlightField(internal val wire: String) {
    TITLE("title"),
    EXCERPT("excerpt"),
    UNKNOWN(""),
}

internal object YuvaHelpHighlightFieldSerializer : WireEnumSerializer<YuvaHelpHighlightField>(
    "YuvaHelpHighlightField",
    YuvaHelpHighlightField.entries,
    { it.wire },
    YuvaHelpHighlightField.UNKNOWN,
)

/** [start] and [end] are UTF-16 offsets into the article's title or excerpt. */
@Serializable
data class YuvaHelpHighlight(val field: YuvaHelpHighlightField, val start: Int, val end: Int)

@Serializable(HelpSearchResultSerializer::class)
data class YuvaHelpSearchResult(
    val article: YuvaHelpArticleSummary,
    val highlights: List<YuvaHelpHighlight> = emptyList(),
) {
    val id: String get() = article.id
}

@Serializable
internal data class HelpHighlights(val highlights: List<YuvaHelpHighlight> = emptyList())

internal object HelpSearchResultSerializer : KSerializer<YuvaHelpSearchResult> {
    private val inner = YuvaHelpArticleSummary.serializer()
    override val descriptor: SerialDescriptor = inner.descriptor
    override fun serialize(encoder: Encoder, value: YuvaHelpSearchResult) = encoder.encodeSerializableValue(inner, value.article)
    override fun deserialize(decoder: Decoder): YuvaHelpSearchResult {
        val input = decoder as JsonDecoder
        val element = input.decodeJsonElement()
        return YuvaHelpSearchResult(
            input.json.decodeFromJsonElement(inner, element),
            input.json.decodeFromJsonElement<HelpHighlights>(element).highlights,
        )
    }
}

@Serializable
data class YuvaHelpSearchResults(val items: List<YuvaHelpSearchResult> = emptyList(), val partial: Boolean = false)

@Serializable
enum class YuvaHelpRating(val value: String) {
    @SerialName("up") UP("up"),
    @SerialName("down") DOWN("down"),
}

@Serializable(YuvaMessageCardKindSerializer::class)
enum class YuvaMessageCardKind(internal val wire: String) {
    ARTICLE("article"),
    UNKNOWN(""),
}

internal object YuvaMessageCardKindSerializer :
    WireEnumSerializer<YuvaMessageCardKind>("YuvaMessageCardKind", YuvaMessageCardKind.entries, { it.wire }, YuvaMessageCardKind.UNKNOWN)

@Serializable
data class YuvaMessageCard(
    val kind: YuvaMessageCardKind,
    val articleId: String? = null,
    val locale: String? = null,
    val title: String,
    val excerpt: String? = null,
    val url: String,
)

internal fun YuvaMessageCard.opensInApp(inbox: YuvaInbox?): Boolean =
    kind == YuvaMessageCardKind.ARTICLE && articleId != null && inbox?.help != null

internal object LossyCardsSerializer : KSerializer<List<YuvaMessageCard>> {
    private val inner = ListSerializer(YuvaMessageCard.serializer())
    override val descriptor: SerialDescriptor = inner.descriptor
    override fun serialize(encoder: Encoder, value: List<YuvaMessageCard>) = encoder.encodeSerializableValue(inner, value)
    override fun deserialize(decoder: Decoder): List<YuvaMessageCard> {
        val input = decoder as JsonDecoder
        val array = input.decodeJsonElement() as? JsonArray ?: return emptyList()
        return array.mapNotNull { runCatching { input.json.decodeFromJsonElement<YuvaMessageCard>(it) }.getOrNull() }
    }
}

internal val YuvaMessage.bodyWithoutCards: String
    get() {
        val repeated = cards.map { it.title + " - " + it.url }.toSet()
        val lines = body.split("\n")
        val kept = lines.dropLastWhile { it.isBlank() || it.trim() in repeated }
        return if (lines.drop(kept.size).all { it.isBlank() }) body else kept.joinToString("\n")
    }

internal val YuvaException.isHelpOff: Boolean get() = code == "help_off"

internal val YuvaException.isNotFound: Boolean get() = status == 404 && code == "not_found"
