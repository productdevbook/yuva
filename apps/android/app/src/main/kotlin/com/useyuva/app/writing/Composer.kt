package com.useyuva.app.writing

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.useyuva.app.api.CannedReply
import com.useyuva.app.api.Conversation
import com.useyuva.app.api.Requests
import com.useyuva.app.workspace.Failure
import com.useyuva.app.workspace.FailureException
import com.useyuva.app.workspace.Timeline
import com.useyuva.app.workspace.quietly
import java.io.IOException
import java.io.InputStream
import java.time.Duration
import java.time.Instant
import kotlin.math.max
import kotlinx.coroutines.launch

/** The reply or note being written in one conversation. What is written stays on the device until it is sent. */
class Composer(private val timeline: Timeline) {
    private val workspace = timeline.workspace
    private val outbox = workspace.outbox
    private val draft get() = outbox.draft(timeline.id)

    var signature by mutableStateOf("")
        private set
    var cannedReplies by mutableStateOf(emptyList<CannedReply>())
        private set
    var cannedFailure by mutableStateOf<Failure?>(null)
        private set
    var isLoadingCanned by mutableStateOf(false)
        private set
    private var people by mutableStateOf(emptyList<Reply.Mention>())
    private var imports by mutableIntStateOf(0)
    private var toldTyping: Instant? = null

    val reply get() = draft.current
    val inboxId get() = timeline.inbox?.id
    val isAttaching get() = imports > 0

    /** Only e-mailed replies carry one. */
    val hasSignature
        get() = reply.kind == Reply.Kind.Message && timeline.conversation?.channelKind == Conversation.Channel.EMAIL && signature.isNotEmpty()

    fun write(text: String) = change { it.copy(current = it.current.copy(text = text)) }

    fun turn(kind: Reply.Kind) = change { it.turned(kind) }

    fun sign(isSigned: Boolean) = change { it.copy(current = it.current.copy(isSigned = isSigned)) }

    private fun change(edit: (Draft) -> Draft) {
        val before = draft
        val after = edit(before)
        if (after == before) return
        outbox.setDraft(timeline.id, after)
        if (after.current.text != before.current.text || after.current.kind != before.current.kind) tellTyping()
    }

    suspend fun load() {
        val inbox = timeline.inbox ?: return
        quietly { workspace.send(Requests.signatures) }?.let { signatures ->
            signature = signatures.items.firstOrNull { it.inboxId == inbox.id }?.text.orEmpty()
        }
        val members = quietly { workspace.members(inbox) } ?: return
        val me = workspace.account.memberId
        val others = members.filter { it.id != me }
        val ids = others.map { it.id }.toSet()
        val teams = workspace.directory.teams.mapNotNull { team ->
            val here = team.memberIds.filter { it in ids }
            team.handle?.takeIf { here.isNotEmpty() }?.let { Reply.Mention(it, here) }
        }
        people = others.map { Reply.Mention(it.displayName, listOf(it.id)) } + teams
    }

    suspend fun loadCanned() {
        val inbox = timeline.inbox ?: return
        isLoadingCanned = true
        try {
            cannedReplies = workspace.send(Requests.cannedReplies(inbox.id)).items
            cannedFailure = null
        } catch (error: Exception) {
            cannedFailure = Failure.of(error)
        } finally {
            isLoadingCanned = false
        }
    }

    // Mentions

    /** Who is meant by an `@` and what follows it at the end of the text. */
    val suggestions: List<Reply.Mention>
        get() {
            val typed = mentionIn(reply) ?: return emptyList()
            return people.filter { it.name.contains(typed, ignoreCase = true) }.take(5)
        }

    fun mention(person: Reply.Mention) {
        val typed = mentionIn(reply) ?: return
        change {
            val note = it.current
            it.copy(current = note.copy(text = note.text.dropLast(typed.length) + person.name + " ", mentions = (note.mentions + person).distinct()))
        }
    }

    fun startMention() = change { it.copy(current = it.current.copy(text = it.current.text.spaced() + "@")) }

    // Canned replies

    fun insert(canned: CannedReply) = change {
        val reply = it.current
        val text = canned.text(values())
        // What was taken back may have brought more files than one message holds.
        val room = max(0, Reply.MOST_FILES - reply.fileCount)
        it.copy(
            current = reply.copy(
                text = if (reply.text.isBlank()) text else reply.text.spaced() + text,
                savedFiles = reply.savedFiles + (canned.files - reply.savedFiles.toSet()).take(room),
            ),
        )
    }

    private fun values(): Map<String, String> {
        val contact = timeline.contact?.name.orEmpty().trim()
        val member = workspace.directory.member(workspace.account.memberId)?.name ?: workspace.account.personName
        return mapOf(
            "contact.name" to contact, "contact.first_name" to contact.first(), "member.name" to member, "member.first_name" to member.first(),
            "inbox.name" to timeline.inbox?.name.orEmpty(), "conversation.number" to timeline.conversation?.number?.toString().orEmpty(),
        )
    }

    private fun String.first() = trim().substringBefore(' ')
    private fun String.spaced() = if (isEmpty() || last().isWhitespace()) this else "$this "

    // Files

    val canAttach get() = reply.fileCount < Reply.MOST_FILES

    /** [kind] is the one the file was chosen for: another may be written by the time it is here. */
    suspend fun attach(name: String, contentType: String, size: Long?, kind: Reply.Kind, open: () -> InputStream) {
        val reply = draft.reply(kind)
        if (reply.fileCount >= Reply.MOST_FILES) return
        val room = Reply.LARGEST_FILES - reply.files.sumOf { it.size }
        if (size != null && size > room) throw FailureException(Failure.TooLarge(name))
        val file = try {
            outbox.attach(name, contentType, room, open)
        } catch (_: IOException) {
            throw FailureException(Failure.Refused(null))
        }
        change { it.adding(file, kind) }
    }

    /** Nothing is sent while files are on their way into it. */
    suspend fun importing(work: suspend () -> Unit) {
        imports++
        try {
            work()
        } finally {
            imports--
        }
    }

    fun remove(file: Reply.Attached) {
        change { it.copy(current = it.current.copy(files = it.current.files - file)) }
        outbox.remove(listOf(file))
    }

    fun removeSaved(id: String) = change { draft ->
        draft.copy(current = draft.current.copy(savedFiles = draft.current.savedFiles.filter { it.id != id }))
    }

    // Sending

    fun send(closing: Boolean = false, at: Instant? = null) {
        val sent = reply
        if (sent.isEmpty) return
        change { it.finished() }
        outbox.add(sent, timeline.id, timeline.contact?.let { it.name.ifEmpty { it.email } }.orEmpty(), closing, at)
    }

    /** The customer and the team see it for six seconds, so it is told again while the member writes. */
    private fun tellTyping() {
        val isTyping = reply.kind == Reply.Kind.Message && !reply.isEmpty
        val last = toldTyping
        if (isTyping && last != null && Duration.between(last, Instant.now()) < TELL_AGAIN) return
        if (!isTyping && last == null) return
        toldTyping = if (isTyping) Instant.now() else null
        workspace.scope.launch { quietly { workspace.send(Requests.typing(timeline.id, isTyping)) } }
    }

    companion object {
        private val TELL_AGAIN = Duration.ofSeconds(4)

        fun mentionIn(reply: Reply): String? {
            val at = reply.text.lastIndexOf('@')
            if (reply.kind != Reply.Kind.Note || at < 0 || at > 0 && !reply.text[at - 1].isWhitespace()) return null
            return reply.text.substring(at + 1).takeIf { '\n' !in it && it.length <= 40 }
        }
    }
}
