package dev.yuva

import android.content.SharedPreferences
import java.time.Duration
import java.time.Instant
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.decodeFromJsonElement

internal open class LossySerializer<T : Any>(private val inner: KSerializer<T>, private val fallback: T?) : KSerializer<T?> {
    override val descriptor: SerialDescriptor = inner.descriptor

    override fun serialize(encoder: Encoder, value: T?) {
        if (value != null) encoder.encodeSerializableValue(inner, value)
    }

    override fun deserialize(decoder: Decoder): T? {
        val input = decoder as? JsonDecoder ?: return decoder.decodeSerializableValue(inner)
        val element = input.decodeJsonElement()
        if (element is JsonNull) return null
        return runCatching { input.json.decodeFromJsonElement(inner, element) }.getOrDefault(fallback)
    }
}

@Serializable
data class YuvaInboxWhatsNew(
    val url: String = "",
    val locales: List<String> = emptyList(),
    val defaultLocale: String = "",
    @Serializable(InstantSerializer::class) val latestPublishedAt: Instant? = null,
)

internal object LossyInboxWhatsNewSerializer :
    LossySerializer<YuvaInboxWhatsNew>(YuvaInboxWhatsNew.serializer(), YuvaInboxWhatsNew())

enum class YuvaWhatsNewLabel(internal val wire: String) {
    NEW("new"),
    IMPROVED("improved"),
    FIXED("fixed"),
}

internal object WhatsNewLabelsSerializer : KSerializer<List<YuvaWhatsNewLabel>> {
    override val descriptor: SerialDescriptor = JsonArray.serializer().descriptor

    override fun serialize(encoder: Encoder, value: List<YuvaWhatsNewLabel>) =
        encoder.encodeSerializableValue(JsonArray.serializer(), JsonArray(value.map { JsonPrimitive(it.wire) }))

    override fun deserialize(decoder: Decoder): List<YuvaWhatsNewLabel> =
        ((decoder as JsonDecoder).decodeJsonElement() as? JsonArray).orEmpty().mapNotNull { label ->
            YuvaWhatsNewLabel.entries.firstOrNull { it.wire == (label as? JsonPrimitive)?.content }
        }
}

@Serializable
data class YuvaWhatsNewImage(val url: String, val width: Int? = null, val height: Int? = null)

internal object LossyWhatsNewImageSerializer : LossySerializer<YuvaWhatsNewImage>(YuvaWhatsNewImage.serializer(), null)

@Serializable
data class YuvaChangelog(
    val name: String = "",
    val description: String = "",
    val locale: String = "",
    val locales: List<String> = emptyList(),
    val defaultLocale: String = "",
    val url: String = "",
    @Serializable(InstantSerializer::class) val latestPublishedAt: Instant? = null,
)

@Serializable
data class YuvaWhatsNewEntry(
    val id: String,
    val number: Int = 0,
    val locale: String = "",
    val fallback: Boolean = false,
    val title: String,
    val excerpt: String = "",
    val html: String = "",
    @Serializable(WhatsNewLabelsSerializer::class) val labels: List<YuvaWhatsNewLabel> = emptyList(),
    @Serializable(LossyWhatsNewImageSerializer::class) val image: YuvaWhatsNewImage? = null,
    @Serializable(InstantSerializer::class) val publishedAt: Instant,
    val url: String = "",
)

@Serializable
data class YuvaWhatsNew(
    val changelog: YuvaChangelog,
    val items: List<YuvaWhatsNewEntry> = emptyList(),
    val nextCursor: String? = null,
)

internal class WhatsNewMark(private val preferences: SharedPreferences?, private val channelKey: String) {
    @Volatile private var kept: Instant? = null

    var seen: Instant?
        get() = if (preferences == null) kept else preferences.getString(channelKey, null)?.let { runCatching { Instant.parse(it) }.getOrNull() }
        set(value) {
            kept = value
            preferences?.edit()?.putString(channelKey, value?.toString())?.apply()
        }

    val since: Instant get() = seen ?: Instant.now().minus(FRESH)

    private companion object {
        val FRESH: Duration = Duration.ofDays(30)
    }
}

internal data class WhatsNewCount(val latest: Instant, val seen: Instant?, val generation: Int)

internal val YuvaException.isOff: Boolean get() = code == "help_off" || code == "whats_new_off" || code == "roadmap_off"
