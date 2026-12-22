package com.useyuva.app.signin

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

class Pkce(val verifier: String = random()) {
    val challenge: String
        get() = encoder.encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))

    companion object {
        private val encoder = Base64.getUrlEncoder().withoutPadding()

        fun random(): String = encoder.encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) })
    }
}
