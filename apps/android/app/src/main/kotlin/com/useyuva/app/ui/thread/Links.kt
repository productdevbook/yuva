package com.useyuva.app.ui.thread

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.net.toUri

/** Web, mail and phone addresses in a text; nothing else in it is active. */
data class Link(val start: Int, val end: Int, val address: String) {
    companion object {
        private const val LONGEST_TEXT = 20_000
        private const val CLOSERS = ".,;:!?'\"”’»*_"
        private val addresses = Regex(
            """(?<web>https?://[^\s<>"]+)|(?<host>\bwww\.[^\s<>"]+)|(?<mail>[\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(?<![\w/])(?<phone>\+\d[\d ()./-]{6,20}\d)""",
            RegexOption.IGNORE_CASE,
        )

        fun find(text: String): List<Link> {
            if (text.length > LONGEST_TEXT) return emptyList()
            return addresses.findAll(text).map { match ->
                val found = trimmed(match.value)
                val address = when {
                    match.groups["web"] != null -> found
                    match.groups["host"] != null -> "https://$found"
                    match.groups["mail"] != null -> "mailto:$found"
                    else -> "tel:" + found.filter { it.isDigit() || it == '+' }
                }
                Link(match.range.first, match.range.first + found.length, address)
            }.toList()
        }

        /** Without what ends the sentence around the address. */
        private fun trimmed(found: String): String {
            var end = found.length
            while (end > 0) {
                val last = found[end - 1]
                val isUnmatched = last == ')' && found.substring(0, end).run { count { it == '(' } < count { it == ')' } }
                if (last !in CLOSERS && !isUnmatched && last != ']') break
                end--
            }
            return found.substring(0, end)
        }
    }
}

/** The kinds of addresses a customer's text may lead to. */
val Uri.opensOutside get() = scheme?.lowercase() in setOf("https", "http", "mailto", "tel")

fun Context.openOutside(address: Uri) {
    if (!address.opensOutside) return
    try {
        startActivity(Intent(if (address.scheme.equals("tel", ignoreCase = true)) Intent.ACTION_DIAL else Intent.ACTION_VIEW, address))
    } catch (_: ActivityNotFoundException) {
        return
    }
}

fun Context.openOutside(address: String) = openOutside(address.toUri())
