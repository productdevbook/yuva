package com.useyuva.app.workspace

import com.useyuva.app.api.Attachment
import com.useyuva.app.writeAtomically
import java.io.File
import java.io.IOException

/** Files of conversations that were opened on this device. */
class AttachmentFiles(private val folder: File) {
    private var isClosed = false

    /** Keeps a downloaded file to show it, unless the sign-in it was asked for with is over. */
    @Synchronized
    fun keep(attachment: Attachment, data: ByteArray): File {
        if (isClosed) throw IOException("signed out")
        return File(File(folder, attachment.id), safe(attachment.filename)).apply { writeAtomically(data) }
    }

    @Synchronized
    fun delete(attachments: List<Attachment>) = attachments.forEach { File(folder, it.id).deleteRecursively() }

    @Synchronized
    fun deleteAll() {
        folder.deleteRecursively()
    }

    @Synchronized
    fun close() {
        isClosed = true
        folder.deleteRecursively()
    }

    companion object {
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
