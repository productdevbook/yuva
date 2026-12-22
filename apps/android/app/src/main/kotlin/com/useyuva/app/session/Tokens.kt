package com.useyuva.app.session

import com.useyuva.app.api.Server
import kotlinx.serialization.Serializable

@Serializable
class Tokens(val access: String, val refresh: String, val expiresAt: Long) {
    override fun toString() = "Tokens(expiresAt=$expiresAt)"
}

/** A sign-out the server has not heard of yet. */
@Serializable
class Revocation(val server: Server, val refresh: String)
