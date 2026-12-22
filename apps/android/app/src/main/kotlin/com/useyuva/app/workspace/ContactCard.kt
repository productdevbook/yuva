package com.useyuva.app.workspace

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.api.Contact
import com.useyuva.app.api.ContactNote
import com.useyuva.app.api.Conversation
import com.useyuva.app.api.Requests
import com.useyuva.app.api.Role
import java.util.UUID
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull

/** One customer: who they are, what the team noted about them and what they wrote before. */
class ContactCard(val id: String, private val workspace: Workspace) {
    var contact by mutableStateOf<Contact?>(null)
        private set
    var notes by mutableStateOf(emptyList<ContactNote>())
        private set
    var conversations by mutableStateOf(emptyList<Conversation>())
        private set
    var failure by mutableStateOf<Failure?>(null)
        private set
    var moreNotes by mutableStateOf<String?>(null)
        private set
    var moreConversations by mutableStateOf<String?>(null)
        private set

    suspend fun load() {
        try {
            coroutineScope {
                val loaded = async { workspace.send(Requests.contact(id)) }
                val noted = async { workspace.send(Requests.contactNotes(id, null, PAGE)) }
                val written = async { workspace.send(conversations(null)) }
                contact = loaded.await()
                noted.await().let {
                    notes = it.items
                    moreNotes = it.nextCursor
                }
                written.await().let {
                    conversations = it.items
                    moreConversations = it.nextCursor
                }
            }
            failure = null
        } catch (error: Exception) {
            failure = Failure.of(error)
        }
    }

    private fun conversations(cursor: String?) = Requests.conversations(mapOf("contact_id" to id), cursor, PAGE)

    suspend fun loadMoreNotes() {
        val page = workspace.send(Requests.contactNotes(id, moreNotes ?: return, PAGE))
        notes = (notes + page.items).distinctBy { it.id }
        moreNotes = page.nextCursor
    }

    suspend fun loadMoreConversations() {
        val page = workspace.send(conversations(moreConversations ?: return))
        conversations = (conversations + page.items).distinctBy { it.id }
        moreConversations = page.nextCursor
    }

    /** Changes only what is named: somebody else may have changed the rest meanwhile. */
    suspend fun save(name: String, attributes: JsonObject) {
        val fields = buildMap {
            if (name != contact?.name) put("name", JsonPrimitive(name))
            if (attributes.isNotEmpty()) put("set_attributes", attributes)
        }
        if (fields.isEmpty()) return
        val saved = workspace.send(Requests.updateContact(id, JsonObject(fields)))
        contact = saved
        workspace.tell(RealtimeEvent.ContactChanged(saved))
    }

    suspend fun addNote(text: String) {
        val note = workspace.send(Requests.addContactNote(id, text))
        notes = listOf(note) + notes
    }

    suspend fun delete(note: ContactNote) {
        workspace.send(Requests.deleteContactNote(id, note.id))
        notes = notes.filter { it.id != note.id }
    }

    fun canDelete(note: ContactNote): Boolean = workspace.account.run {
        note.author.memberId == memberId || role == Role.OWNER || role == Role.ADMIN
    }

    /** Null for somebody who left. */
    fun author(note: ContactNote): String? = workspace.directory.member(note.author.memberId)?.displayName ?: note.author.name

    private companion object {
        const val PAGE = 25
    }
}

val JsonElement.shown get() = when (this) {
    is JsonNull -> ""
    is JsonPrimitive -> content
    else -> toString()
}

/** An attribute as it is edited: text, that keeps the type of the value it replaces. */
@Serializable
data class AttributeField(
    val key: String = "",
    val original: JsonElement? = null,
    val text: String = original?.shown.orEmpty(),
    val id: String = UUID.randomUUID().toString(),
) {
    val isEditable get() = original !is JsonArray && original !is JsonObject

    private val value: JsonElement
        get() {
            val typed = when {
                original !is JsonPrimitive || original.isString -> null
                original.booleanOrNull != null -> text.lowercase().toBooleanStrictOrNull()?.let(::JsonPrimitive)
                original.doubleOrNull != null -> (text.toLongOrNull() ?: text.toDoubleOrNull()?.takeIf { it.isFinite() })?.let(::JsonPrimitive)
                else -> null
            }
            return typed ?: JsonPrimitive(text)
        }

    companion object {
        fun of(attributes: Map<String, JsonElement>) = attributes.toSortedMap().map { (key, value) -> AttributeField(key, value) }

        /** What differs between the fields and the attributes they started from. A removed one is null. */
        fun changes(fields: List<AttributeField>, attributes: Map<String, JsonElement>): JsonObject {
            val named = fields.filter { it.key.isNotBlank() }
            val changed = named.filter { it.isEditable && attributes[it.key]?.shown != it.text }.associate { it.key to it.value }
            return JsonObject(changed + (attributes.keys - named.map { it.key }.toSet()).associateWith { JsonNull })
        }
    }
}
