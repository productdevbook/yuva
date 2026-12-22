package com.useyuva.app

import java.io.File
import java.io.FileOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/** Returns once the content is on the disk; the file never holds half of it. */
fun File.writeAtomically(data: ByteArray) {
    Files.createDirectories(parentFile!!.toPath())
    val draft = File.createTempFile(name, null, parentFile)
    try {
        FileOutputStream(draft).use {
            it.write(data)
            it.fd.sync()
        }
        Files.move(draft.toPath(), toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
    } finally {
        draft.delete()
    }
}
