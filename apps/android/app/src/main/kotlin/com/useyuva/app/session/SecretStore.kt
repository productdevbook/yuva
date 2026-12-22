package com.useyuva.app.session

import com.useyuva.app.api.AppJson
import com.useyuva.app.api.decodeOrNull
import com.useyuva.app.writeAtomically
import java.io.File
import java.security.MessageDigest
import java.util.Base64
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable

interface SecretStore {
    fun read(key: String): ByteArray?
    fun write(key: String, data: ByteArray)
    fun delete(key: String)
    fun keys(): List<String>
}

class SecretStoreException(message: String, cause: Throwable? = null) : Exception(message, cause)

fun <T> SecretStore.value(serializer: KSerializer<T>, key: String): T? = read(key)?.let {
    AppJson.decodeOrNull(serializer, it.decodeToString()) ?: throw SecretStoreException("a saved secret is not readable")
}

fun <T> SecretStore.set(serializer: KSerializer<T>, key: String, value: T) =
    write(key, AppJson.encodeToString(serializer, value).toByteArray())

/** Encrypts what a [FileSecretStore] writes. */
interface Sealer {
    fun seal(data: ByteArray, context: ByteArray): ByteArray

    /** Null when the key that sealed it is gone. */
    fun open(sealed: ByteArray, context: ByteArray): ByteArray?
}

/** One encrypted file for each secret. The name a secret is kept under is not secret. */
class FileSecretStore(private val folder: File, private val sealer: Sealer) : SecretStore {
    @Serializable
    private class Entry(val key: String, val data: String)

    override fun read(key: String): ByteArray? = guarded("read") {
        entry(file(key))?.let { sealer.open(Base64.getDecoder().decode(it.data), context(key)) }
    }

    override fun write(key: String, data: ByteArray) = guarded("written") {
        val sealed = Base64.getEncoder().encodeToString(sealer.seal(data, context(key)))
        file(key).writeAtomically(AppJson.encodeToString(Entry.serializer(), Entry(key, sealed)).toByteArray())
    }

    override fun delete(key: String) = guarded("deleted") {
        val file = file(key)
        if (!file.delete() && file.exists()) throw SecretStoreException("a secret was not deleted")
    }

    override fun keys(): List<String> = guarded("listed") {
        folder.listFiles { file -> file.extension == EXTENSION }.orEmpty().mapNotNull { entry(it)?.key }
    }

    private fun entry(file: File): Entry? =
        if (file.exists()) AppJson.decodeOrNull(Entry.serializer(), file.readText()) else null

    private fun context(key: String) = "${folder.name}/$key".toByteArray()

    private fun file(key: String): File {
        val name = MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).toHexString()
        return File(folder, "$name.$EXTENSION")
    }

    private inline fun <T> guarded(done: String, work: () -> T): T = try {
        work()
    } catch (error: SecretStoreException) {
        throw error
    } catch (error: Exception) {
        throw SecretStoreException("a secret was not $done: ${error::class.simpleName}", error)
    }

    private companion object {
        const val EXTENSION = "secret"
    }
}
