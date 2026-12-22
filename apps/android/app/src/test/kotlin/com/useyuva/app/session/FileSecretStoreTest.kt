package com.useyuva.app.session

import java.io.File
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class FileSecretStoreTest {
    @get:Rule val folder = TemporaryFolder()

    private class SoftwareSealer(seed: Byte = 1) : Sealer {
        private val key = SecretKeySpec(ByteArray(32) { seed }, "AES")

        override fun seal(data: ByteArray, context: ByteArray): ByteArray {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key) }
            cipher.updateAAD(context)
            return cipher.iv + cipher.doFinal(data)
        }

        override fun open(sealed: ByteArray, context: ByteArray): ByteArray? = try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, sealed, 0, 12))
            cipher.updateAAD(context)
            cipher.doFinal(sealed, 12, sealed.size - 12)
        } catch (_: AEADBadTagException) {
            null
        }
    }

    private val secrets get() = File(folder.root, "tokens")
    private fun store(sealer: Sealer = SoftwareSealer()) = FileSecretStore(secrets, sealer)
    private fun FileSecretStore.text(key: String) = read(key)?.decodeToString()

    @Test
    fun keepsReplacesAndDeletes() {
        val key = "https://support.example.com:8443#${"m".repeat(300)}"
        assertNull(store().read(key))
        assertTrue(store().keys().isEmpty())
        store().write(key, "one".toByteArray())
        store().write(key, "two".toByteArray())
        store().write("b", "three".toByteArray())
        assertEquals("two", store().text(key))
        assertEquals(setOf(key, "b"), store().keys().toSet())
        assertEquals(2, secrets.listFiles()!!.size)
        store().delete(key)
        store().delete(key)
        assertEquals(listOf("b"), store().keys())
    }

    @Test
    fun theFilesHoldNoSecret() {
        store().write("a", "yuva_rt_secret".toByteArray())
        assertFalse(secrets.listFiles()!!.single().readText().contains("yuva_rt"))
    }

    @Test
    fun aSecretOpensOnlyWithItsKeyAndUnderItsName() {
        store().write("a", "one".toByteArray())
        assertNull(store(SoftwareSealer(2)).read("a"))
        store().write("b", "two".toByteArray())
        val (a, b) = listOf("one", "two").map { text -> secrets.listFiles()!!.first { store().text(nameIn(it)) == text } }
        a.writeText(b.readText())
        assertNull(store().read("a"))
    }

    private fun nameIn(file: File) = file.readText().substringAfter("\"key\":\"").substringBefore('"')

    @Test
    fun aFailedWriteIsReportedAndLeavesTheOldSecret() {
        store().write("a", "one".toByteArray())
        val broken = object : Sealer by SoftwareSealer() {
            override fun seal(data: ByteArray, context: ByteArray) = throw IllegalStateException("keystore")
        }
        assertThrows(SecretStoreException::class.java) { store(broken).write("a", "two".toByteArray()) }
        assertEquals("one", store().text("a"))
        secrets.setWritable(false)
        try {
            assertThrows(SecretStoreException::class.java) { store().write("a", "two".toByteArray()) }
        } finally {
            secrets.setWritable(true)
        }
        assertEquals("one", store().text("a"))
    }
}
