package com.useyuva.app.api

import java.time.DateTimeException
import java.time.Instant
import java.time.OffsetDateTime
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

typealias ServerTime = @Serializable(ServerTimeSerializer::class) Instant

object ServerTimeSerializer : KSerializer<Instant> {
    override val descriptor = PrimitiveSerialDescriptor("ServerTime", PrimitiveKind.STRING)

    override fun serialize(encoder: Encoder, value: Instant) = encoder.encodeString(value.toString())

    override fun deserialize(decoder: Decoder): Instant = try {
        OffsetDateTime.parse(decoder.decodeString()).toInstant()
    } catch (_: DateTimeException) {
        throw SerializationException("not a time")
    }
}

/** A list the server answers in pages. An item that cannot be read is left out. */
@Serializable(PageSerializer::class)
class Page<T>(val items: List<T>, val nextCursor: String? = null)

class PageSerializer<T>(private val item: KSerializer<T>) : KSerializer<Page<T>> {
    override val descriptor = buildClassSerialDescriptor("Page") {
        element("items", ListSerializer(item).descriptor)
        element("next_cursor", String.serializer().descriptor, isOptional = true)
    }

    override fun serialize(encoder: Encoder, value: Page<T>) = throw SerializationException("a page is only read")

    override fun deserialize(decoder: Decoder): Page<T> {
        val json = (decoder as JsonDecoder).json
        val page = decoder.decodeJsonElement() as? JsonObject
        val items = page?.get("items") as? JsonArray ?: throw SerializationException("not a page")
        return Page(items.mapNotNull { json.decodeOrNull(item, it) }, (page["next_cursor"] as? JsonPrimitive)?.contentOrNull)
    }
}

fun <T> Json.decodeOrNull(serializer: KSerializer<T>, element: JsonElement): T? = try {
    decodeFromJsonElement(serializer, element)
} catch (_: IllegalArgumentException) {
    null
}
