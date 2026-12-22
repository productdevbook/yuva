package com.useyuva.app.session

import android.util.Log
import com.useyuva.app.api.Server
import java.util.UUID

/** Sign-outs the server has not answered yet, kept encrypted so that they survive a restart. */
class Revocations(private val store: SecretStore) {
    class Note(val key: String, val revocation: Revocation, val isSaved: Boolean = true)

    fun note(revocation: Revocation): Note {
        val key = UUID.randomUUID().toString()
        val isSaved = try {
            store.set(Revocation.serializer(), key, revocation)
            true
        } catch (error: SecretStoreException) {
            Log.e("Yuva", "A sign-out was not saved: ${error.message}")
            false
        }
        return Note(key, revocation, isSaved)
    }

    /** Notes the sign-out of tokens nobody uses any more. They stay in their store until it is saved. */
    fun take(id: String, server: Server, tokens: SecretStore) {
        try {
            val left = tokens.value(Tokens.serializer(), id)
            if (left == null || note(Revocation(server, left.refresh)).isSaved) tokens.delete(id)
        } catch (error: SecretStoreException) {
            Log.e("Yuva", "Tokens left behind were not taken: ${error.message}")
        }
    }

    fun drop(note: Note) {
        runCatching { store.delete(note.key) }
    }

    fun all(): List<Note> = runCatching { store.keys() }.getOrDefault(emptyList()).mapNotNull { key ->
        runCatching { store.value(Revocation.serializer(), key) }.getOrNull()?.let { Note(key, it) }
    }
}
