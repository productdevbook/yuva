package com.useyuva.app.session

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.security.KeyStore
import java.util.UUID
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class KeystoreSealerTest {
    private val alias = "test-${UUID.randomUUID()}"
    private val keystore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    private val text = "yuva_rt_secret".toByteArray()
    private val name = "tokens/a".toByteArray()

    @After
    fun deleteKey() = keystore.deleteEntry(alias)

    @Test
    fun opensWhatItSealedUnderTheSameName() {
        assertNull(KeystoreSealer(alias).open(ByteArray(40), name))
        val sealed = KeystoreSealer(alias).seal(text, name)
        assertArrayEquals(text, KeystoreSealer(alias).open(sealed, name))
        assertNull(KeystoreSealer(alias).open(sealed, "tokens/b".toByteArray()))
        assertFalse(sealed.contentEquals(KeystoreSealer(alias).seal(text, name)))
        assertNull(keystore.getKey(alias, null).encoded)
    }

    @Test
    fun aLostKeyIsNoError() {
        val sealed = KeystoreSealer(alias).seal(text, name)
        keystore.deleteEntry(alias)
        assertNull(KeystoreSealer(alias).open(sealed, name))
        KeystoreSealer(alias).seal(text, name)
        assertNull(KeystoreSealer(alias).open(sealed, name))
    }
}
