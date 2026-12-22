package com.useyuva.app.writing

import com.useyuva.app.api.ApiRequest
import com.useyuva.app.api.SavedFile
import com.useyuva.app.api.ServerTime
import com.useyuva.app.api.body
import com.useyuva.app.api.strings
import com.useyuva.app.api.time
import java.io.File
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody

/** What a member is writing: a reply to the customer or a note for the team. */
@Serializable
data class Reply(
    val kind: Kind = Kind.Message,
    val text: String = "",
    val mentions: List<Mention> = emptyList(),
    val files: List<Attached> = emptyList(),
    val savedFiles: List<SavedFile> = emptyList(),
    val isSigned: Boolean = true,
) {
    @Serializable
    enum class Kind {
        @SerialName("message") Message,
        @SerialName("note") Note,
    }

    /** A file on this device. */
    @Serializable
    data class Attached(val id: String, val name: String, val contentType: String, val size: Long)

    /** A member, or a team with those of its members who see the inbox. */
    @Serializable
    data class Mention(val name: String, val members: List<String>)

    val isEmpty get() = text.isBlank() && files.isEmpty() && savedFiles.isEmpty()
    val fileCount get() = files.size + savedFiles.size

    /** Those whose name is still in the text. */
    val mentioned: List<String>
        get() = if (kind != Kind.Note) emptyList() else mentions.filter { "@${it.name}" in text }.flatMap { it.members }.distinct().sorted()

    /** Adds what another reply holds, so that neither text is lost. */
    fun joined(other: Reply): Reply = when {
        isEmpty -> other
        other.isEmpty -> this
        else -> copy(
            text = listOf(text, other.text).filter { it.isNotEmpty() }.joinToString("\n\n"),
            mentions = (mentions + other.mentions).distinct(),
            files = files + other.files,
            savedFiles = (savedFiles + other.savedFiles).distinct(),
        )
    }

    companion object {
        const val MOST_FILES = 10

        /** All files together. A server that takes less says so itself. */
        const val LARGEST_FILES = 100L shl 20
    }
}

/** What is being written in one conversation. A reply and a note never share what they hold. */
@Serializable
data class Draft(
    val current: Reply = Reply(),
    /** Of the other kind, set aside until it is written on. */
    val other: Reply? = null,
) {
    val replies get() = listOfNotNull(current, other)
    val isEmpty get() = replies.all { it.isEmpty }

    fun reply(kind: Reply.Kind): Reply = replies.firstOrNull { it.kind == kind } ?: Reply(kind)

    /**
     * Goes on with the other kind: with what was set aside, or else with the same text. Only a reply becomes a note
     * that way: what was written for the team must not reach the customer.
     */
    fun turned(kind: Reply.Kind): Draft = when {
        kind == current.kind -> this
        other == null && kind == Reply.Kind.Note -> Draft(current.copy(kind = kind))
        else -> Draft(other ?: Reply(kind), current.takeUnless { it.isEmpty })
    }

    /** Goes on with a reply that was not sent. */
    fun takingBack(reply: Reply): Draft {
        val draft = when {
            reply.kind == current.kind -> this
            current.isEmpty && other == null -> Draft(Reply(reply.kind))
            else -> Draft(other ?: Reply(reply.kind), current.takeUnless { it.isEmpty })
        }
        return draft.copy(current = reply.joined(draft.current))
    }

    /** To the one it was chosen for, whatever is being written by now. */
    fun adding(file: Reply.Attached, kind: Reply.Kind): Draft =
        if (current.kind == kind) {
            copy(current = current.copy(files = current.files + file))
        } else {
            val aside = other ?: Reply(kind)
            copy(other = aside.copy(files = aside.files + file))
        }

    /** The current one is on its way. */
    fun finished(): Draft = Draft(other ?: Reply(current.kind))
}

/** A reply or note on its way to the server. */
@Serializable
data class Outgoing(
    /** The server stores one message for it, however often it is sent. */
    val id: String,
    val conversationId: String,
    val recipient: String,
    val reply: Reply,
    val closes: Boolean = false,
    val sendAt: ServerTime? = null,
    val key: String,
    val queuedAt: ServerTime,
    val notBefore: ServerTime,
    val state: State = State.Waiting,
    /** It may have reached the server, although no answer came back. */
    val mayHaveArrived: Boolean = false,
) {
    @Serializable
    sealed interface State {
        @Serializable
        @SerialName("waiting")
        data object Waiting : State

        /** The server did not take it, with its reason. */
        @Serializable
        @SerialName("refused")
        data class Refused(val detail: String?) : State

        /** Too old to be sent without the member looking at the conversation again. */
        @Serializable
        @SerialName("expired")
        data object Expired : State
    }

    /** The same bytes every time it is sent. */
    fun request(place: (Reply.Attached) -> File): ApiRequest<ByteArray> {
        val fields = sortedMapOf<String, JsonElement>(
            "kind" to JsonPrimitive(if (reply.kind == Reply.Kind.Note) "note" else "message"),
            "client_id" to JsonPrimitive(id),
            "body" to JsonPrimitive(reply.text.trim()),
        )
        if (reply.kind == Reply.Kind.Message) {
            fields["direction"] = JsonPrimitive("out")
            if (!reply.isSigned) fields["signature"] = JsonPrimitive(false)
        }
        if (reply.mentioned.isNotEmpty()) fields["mentions"] = strings(reply.mentioned)
        if (reply.savedFiles.isNotEmpty()) fields["saved_file_ids"] = strings(reply.savedFiles.map { it.id })
        if (closes) fields["then"] = JsonObject(mapOf("status" to JsonPrimitive("closed")))
        sendAt?.let { fields["send_at"] = time(it) }
        return ApiRequest(
            "/v1/conversations/$conversationId/messages", "POST",
            body = if (reply.files.isEmpty()) JsonObject(fields).body() else form(fields, place),
            headers = mapOf("Idempotency-Key" to key),
            read = { it },
        )
    }

    private fun form(fields: Map<String, JsonElement>, place: (Reply.Attached) -> File): RequestBody {
        val form = MultipartBody.Builder("yuva-$id").setType(MultipartBody.FORM)
        fields.forEach { (name, value) ->
            (value as? JsonArray ?: listOf(value)).forEach { form.addFormDataPart(name, (it as? JsonPrimitive)?.content ?: it.toString()) }
        }
        reply.files.forEach {
            form.addFormDataPart("files", it.name.replace('"', '\''), place(it).asRequestBody(it.contentType.toMediaTypeOrNull()))
        }
        return form.build()
    }
}
