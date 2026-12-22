package com.useyuva.app.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class Contact(
    val id: String,
    val name: String,
    val emails: List<String>,
    val attributes: Map<String, JsonElement> = emptyMap(),
    val blocked: Boolean = false,
) {
    val person get() = Conversation.Person(id, name, emails.firstOrNull())
}

@Serializable
data class ContactNote(
    val id: String,
    val author: Author,
    val body: String,
    @SerialName("created_at") val createdAt: ServerTime,
)
