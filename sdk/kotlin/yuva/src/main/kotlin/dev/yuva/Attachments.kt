package dev.yuva

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileNotFoundException
import java.io.InputStream
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonObject

sealed interface YuvaAttachmentRefusal {
    data class TooLarge(val maxBytes: Long) : YuvaAttachmentRefusal
    data object TypeNotAllowed : YuvaAttachmentRefusal

    val error: YuvaException
        get() = when (this) {
            is TooLarge -> YuvaException(413, "attachment_too_large", "an attachment is larger than the channel allows")
            TypeNotAllowed -> YuvaException(415, "attachment_type_not_allowed", "this type of file is not allowed")
        }.also { it.refusal = this }
}

@Serializable
data class YuvaAttachmentLimits(
    val maxBytes: Long = Long.MAX_VALUE,
    val types: List<String> = listOf("*/*"),
) {
    val acceptsFiles: Boolean get() = types.isNotEmpty()

    val allowsImages: Boolean get() = allows("image/jpeg")

    val allowsFiles: Boolean get() = types.any { !it.lowercase().startsWith("image/") }

    fun allows(contentType: String): Boolean {
        val type = contentType.substringBefore(';').trim().lowercase()
        return types.any { entry ->
            val allowed = entry.lowercase()
            allowed == "*/*" || allowed == type || allowed.endsWith("/*") && type.startsWith(allowed.dropLast(1))
        }
    }

    fun refusal(upload: YuvaUpload): YuvaAttachmentRefusal? = refusal(upload.contentType, upload.data.size.toLong())

    internal fun refusal(contentType: String, size: Long): YuvaAttachmentRefusal? = when {
        !allows(contentType) -> YuvaAttachmentRefusal.TypeNotAllowed
        size > maxBytes -> YuvaAttachmentRefusal.TooLarge(maxBytes)
        else -> null
    }
}

internal const val MAX_FILES = 10

private val ATTACHMENT_ID = Regex("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")

internal enum class AttachSource {
    PHOTOS, FILES;

    companion object {
        fun offered(limits: YuvaAttachmentLimits?): List<AttachSource> =
            if (limits == null) listOf(PHOTOS)
            else listOfNotNull(PHOTOS.takeIf { limits.allowsImages }, FILES.takeIf { limits.allowsFiles })
    }
}

internal class PickedFile(
    private val filename: String,
    private val contentType: String,
    private val size: Long?,
    private val open: () -> InputStream,
) {
    fun read(limits: YuvaAttachmentLimits): YuvaUpload {
        limits.refusal(contentType, size ?: 0)?.let { throw it.error }
        val upload = YuvaUpload(filename, contentType, open().use { it.readPast(limits.maxBytes) })
        limits.refusal(upload)?.let { throw it.error }
        return upload
    }

    // A provider may report no size or a wrong one, so reading stops just past the limit.
    private fun InputStream.readPast(limit: Long): ByteArray {
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
        while (out.size() <= limit) {
            val count = read(buffer)
            if (count < 0) break
            out.write(buffer, 0, count)
        }
        return out.toByteArray()
    }

    companion object {
        fun of(context: Context, uri: Uri): PickedFile {
            val resolver = context.contentResolver
            var name: String? = null
            var size: Long? = null
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { row ->
                if (row.moveToFirst()) {
                    name = row.getColumnIndex(OpenableColumns.DISPLAY_NAME).takeIf { it >= 0 }?.let(row::getString)
                    size = row.getColumnIndex(OpenableColumns.SIZE).takeIf { it >= 0 && !row.isNull(it) }?.let(row::getLong)
                }
            }
            val filename = name?.takeIf { it.isNotBlank() } ?: uri.lastPathSegment?.substringAfterLast('/') ?: "file"
            val type = resolver.getType(uri)
                ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(filename.substringAfterLast('.', "").lowercase())
                ?: "application/octet-stream"
            return PickedFile(filename, type, size) { resolver.openInputStream(uri) ?: throw FileNotFoundException(filename) }
        }
    }
}

internal class AttachmentStore<Image : Any>(val directory: File?) {
    private val images = HashMap<String, Image>()
    private var epoch = 0

    val generation: Int @Synchronized get() = epoch

    @Synchronized
    fun image(id: String): Image? = images[id]

    @Synchronized
    fun keep(id: String, image: Image, generation: Int): Boolean {
        if (generation != epoch) return false
        images[id] = image
        return true
    }

    fun file(attachment: YuvaAttachment): File? = location(attachment)?.takeIf { it.exists() }

    @Synchronized
    fun write(bytes: ByteArray, attachment: YuvaAttachment, generation: Int): File? {
        if (generation != epoch) return null
        val file = location(attachment) ?: return null
        val folder = checkNotNull(file.parentFile).apply { mkdirs() }
        val part = File.createTempFile("part", null, folder)
        part.writeBytes(bytes)
        check(part.renameTo(file))
        return file
    }

    @Synchronized
    fun clear() {
        epoch++
        images.clear()
        directory?.deleteRecursively()
    }

    // Up to 0.8.0 files were stored in yuva/<attachment id>, beside the channel directories.
    fun clearFormerLayout() {
        directory?.parentFile?.listFiles { file -> ATTACHMENT_ID.matches(file.name) }?.forEach { it.deleteRecursively() }
    }

    private fun location(attachment: YuvaAttachment): File? {
        val name = attachment.filename.replace('/', '_').takeUnless { it.isBlank() || it == "." || it == ".." } ?: "file"
        return directory?.resolve(attachment.id)?.resolve(name)
    }
}

internal object LossyAttachmentLimitsSerializer : KSerializer<YuvaAttachmentLimits?> {
    private val inner = YuvaAttachmentLimits.serializer()
    override val descriptor: SerialDescriptor = inner.descriptor

    override fun serialize(encoder: Encoder, value: YuvaAttachmentLimits?) {
        if (value != null) encoder.encodeSerializableValue(inner, value)
    }

    override fun deserialize(decoder: Decoder): YuvaAttachmentLimits? {
        val input = decoder as? JsonDecoder ?: return decoder.decodeSerializableValue(inner)
        val element = input.decodeJsonElement()
        if (element !is JsonObject) return YuvaAttachmentLimits()
        return runCatching { input.json.decodeFromJsonElement(inner, element) }.getOrDefault(YuvaAttachmentLimits())
    }
}
