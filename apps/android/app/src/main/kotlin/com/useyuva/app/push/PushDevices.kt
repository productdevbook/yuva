package com.useyuva.app.push

import android.util.Log
import com.useyuva.app.api.AppJson
import com.useyuva.app.api.decodeOrNull
import com.useyuva.app.session.SecretStore
import com.useyuva.app.session.SecretStoreException
import com.useyuva.app.session.set
import com.useyuva.app.session.value
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.Serializable

/** The key the pushes of a workspace are encrypted with, and every id its server gave this device for it. */
@Serializable
private class PushDevice(val key: String, val ids: Set<String> = emptySet())

/** This device as each signed-in workspace knows it. */
class PushDevices(private val store: SecretStore) {
    /** A push that is for this device. Without a [message] it could not be read. */
    class Opened(val account: String?, val message: PushMessage?)

    /**
     * The key of a workspace, the same for as long as it is signed in: a push on its way still opens when the server
     * gives the device another id. It is saved before the server gets it.
     */
    fun key(account: String): String {
        runCatching { store.value(PushDevice.serializer(), account) }.getOrNull()?.let { return it.key }
        val key = ByteArray(KEY_BYTES).also(SecureRandom()::nextBytes)
        return PushDevice(Base64.getEncoder().encodeToString(key)).also { store.set(PushDevice.serializer(), account, it) }.key
    }

    fun add(id: String, account: String) {
        val device = store.value(PushDevice.serializer(), account) ?: return
        if (id !in device.ids) store.set(PushDevice.serializer(), account, PushDevice(device.key, device.ids + id))
    }

    /** Null for a push of a workspace that is not among [accounts], such as one that was signed out. */
    fun open(envelope: PushEnvelope, accounts: List<String>): Opened? {
        var isUnsure = false
        val devices = accounts.mapNotNull { account ->
            try {
                store.value(PushDevice.serializer(), account)?.let { account to it }
            } catch (_: SecretStoreException) {
                isUnsure = true
                null
            }
        }
        val owner = devices.firstOrNull { (_, device) -> envelope.device in device.ids }
        // The answer that named the id may have been lost, so the other keys are tried too.
        for ((account, device) in listOfNotNull(owner) + (devices - setOfNotNull(owner))) {
            val plain = decrypt(envelope, device.key) ?: continue
            return Opened(account, AppJson.decodeOrNull(PushMessage.serializer(), plain.decodeToString()))
        }
        return if (owner != null || isUnsure) Opened(owner?.first, null) else null
    }

    private fun decrypt(envelope: PushEnvelope, key: String): ByteArray? = try {
        val sealed = Base64.getDecoder().decode(envelope.payload)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(
            Cipher.DECRYPT_MODE, SecretKeySpec(Base64.getDecoder().decode(key), "AES"), GCMParameterSpec(TAG_BITS, sealed, 0, NONCE_BYTES),
        )
        cipher.updateAAD(envelope.device.toByteArray())
        cipher.doFinal(sealed, NONCE_BYTES, sealed.size - NONCE_BYTES)
    } catch (_: GeneralSecurityException) {
        null
    } catch (_: IllegalArgumentException) {
        null
    }

    fun remove(account: String) {
        try {
            store.delete(account)
        } catch (error: SecretStoreException) {
            // It opens nothing without its workspace, and goes with the next [keepOnly].
            Log.e("Yuva", "A push key was not deleted: ${error.message}")
        }
    }

    fun keepOnly(accounts: List<String>) {
        runCatching { store.keys() }.getOrDefault(emptyList()).filter { it !in accounts }.forEach(::remove)
    }

    private companion object {
        const val KEY_BYTES = 32
        const val NONCE_BYTES = 12
        const val TAG_BITS = 128
    }
}
