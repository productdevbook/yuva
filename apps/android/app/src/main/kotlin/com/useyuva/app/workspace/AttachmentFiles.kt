package com.useyuva.app.workspace

import com.useyuva.app.api.Attachment
import com.useyuva.app.api.Message
import com.useyuva.app.sha256
import com.useyuva.app.size
import com.useyuva.app.writeAtomically
import java.io.File
import java.io.IOException

/** Files of conversations that were opened on this device, in a folder for each conversation and message. */
class AttachmentFiles(private val folder: File) {
    private var isClosed = false

    /** Keeps a downloaded file to show it, unless the sign-in it was asked for with is over. */
    @Synchronized
    fun keep(attachment: Attachment, message: Message, data: ByteArray): File {
        if (isClosed) throw IOException("signed out")
        val place = File(folder, "${name(message.conversationId)}/${message.id}/${attachment.id}")
        return File(place, safe(attachment.filename)).apply { writeAtomically(data) }
    }

    @Synchronized
    fun delete(message: Message) {
        File(folder, "${name(message.conversationId)}/${message.id}").deleteRecursively()
    }

    /** Those of a conversation, by its [name]. */
    @Synchronized
    fun delete(conversation: String) {
        File(folder, conversation).deleteRecursively()
    }

    @Synchronized
    fun deleteAll() {
        folder.deleteRecursively()
    }

    @Synchronized
    fun size(): Long = folder.size()

    @Synchronized
    fun close() {
        isClosed = true
        folder.deleteRecursively()
    }

    companion object {
        fun name(conversation: String): String = conversation.sha256()

        /** The name is the sender's: it must not lead out of the folder. */
        fun safe(name: String): String = name
            .map { if (it in "/\\:") '-' else it }
            .filterNot(Char::isISOControl)
            .joinToString("")
            .trimStart('.', ' ')
            .takeLast(120)
            .ifEmpty { "file" }
    }
}
