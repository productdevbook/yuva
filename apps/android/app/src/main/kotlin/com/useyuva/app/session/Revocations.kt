package com.useyuva.app.session

import android.util.Log
import java.util.UUID

/** Sign-outs the server has not answered yet, kept encrypted so that they survive a restart. */
class Revocations(private val store: SecretStore) {
    class Note(val key: String, val revocation: Revocation)

    fun note(revocation: Revocation): Note {
        val note = Note(UUID.randomUUID().toString(), revocation)
        try {
            store.set(Revocation.serializer(), note.key, revocation)
        } catch (error: SecretStoreException) {
            Log.e("Yuva", "A sign-out was not saved: ${error.message}")
        }
        return note
    }

    fun drop(note: Note) {
        runCatching { store.delete(note.key) }
    }

    fun all(): List<Note> = runCatching { store.keys() }.getOrDefault(emptyList()).mapNotNull { key ->
        runCatching { store.value(Revocation.serializer(), key) }.getOrNull()?.let { Note(key, it) }
    }
}
