package com.useyuva.app.api

import kotlinx.serialization.Serializable

@Serializable
data class Contact(val id: String, val name: String, val emails: List<String>) {
    val person get() = Conversation.Person(id, name, emails.firstOrNull())
}
