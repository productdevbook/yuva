package com.useyuva.app.api

import com.useyuva.app.signin.SignInError
import com.useyuva.app.signin.SignInException
import kotlinx.serialization.Serializable
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

@Serializable
data class Server(val issuer: String) {
    val name: String
        get() {
            if (issuer == HOSTED) return HOSTED_NAME
            val url = issuer.toHttpUrl()
            return if (url.port == 443) url.host else "${url.host}:${url.port}"
        }

    fun endpoint(path: String, query: Map<String, String> = emptyMap()): HttpUrl =
        issuer.toHttpUrl().newBuilder()
            .addPathSegments(path.removePrefix("/"))
            .apply { query.forEach { (name, value) -> addQueryParameter(name, value) } }
            .build()

    companion object {
        const val HOSTED = "https://app.useyuva.com"
        const val HOSTED_NAME = "useyuva.com"

        /** The https origin of what a person typed: with or without a scheme, a path or a trailing slash. */
        fun originOf(entered: String): String {
            val text = entered.trim()
            val scheme = text.substringBefore("://", missingDelimiterValue = "https")
            if (!scheme.equals("https", ignoreCase = true)) throw SignInException(SignInError.NotSecure)
            val typed = "https://${text.substringAfter("://")}".toHttpUrlOrNull()
            if (typed == null || typed.username.isNotEmpty() || typed.password.isNotEmpty()) {
                throw SignInException(SignInError.NotAnAddress)
            }
            return HttpUrl.Builder().scheme("https").host(typed.host).port(typed.port).build().toString().removeSuffix("/")
        }
    }
}
