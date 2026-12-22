package com.useyuva.app.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** A file the server holds for a canned reply. It is sent by its id. */
@Serializable
data class SavedFile(val id: String, val filename: String)

private val key = Regex("""\{\{\s*([a-z_.]+)\s*\}\}""")

@Serializable
data class CannedReply(
    val id: String,
    val shortcut: String,
    val title: String,
    val body: String,
    val files: List<SavedFile> = emptyList(),
) {
    fun matches(search: String) = search.isEmpty() || listOf(title, shortcut, body).any { it.contains(search, ignoreCase = true) }

    /** The text with every `{{key}}` the app knows filled in; the others stay for the member to see. */
    fun text(values: Map<String, String>): String = key.replace(body) { values[it.groupValues[1]] ?: it.value }
}

@Serializable
data class MemberSignature(
    @SerialName("inbox_id") val inboxId: String,
    val text: String,
    /** The member's own, in Markdown. Empty signs with nothing, null with the inbox's default. */
    val body: String? = null,
)
