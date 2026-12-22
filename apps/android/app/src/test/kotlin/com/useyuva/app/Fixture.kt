package com.useyuva.app

import com.useyuva.app.accounts.AccountFile
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.api.AppJson
import com.useyuva.app.session.Clock
import com.useyuva.app.workspace.Workspace
import java.io.File
import java.time.Instant
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext

object Fixture {
    const val CONTACT = ""","contact":{"id":"c1","name":"Grace"},"unread":true"""

    fun conversation(
        id: String, inbox: String = "i1", assignee: String? = "m1", status: String = "open", updated: Long = 0, extra: String = "",
    ): String {
        val assigned = assignee?.let { """"assignee_id":"$it",""" }.orEmpty()
        return """{"id":"$id","number":7,"inbox_id":"$inbox","contact_id":"c1","subject":"Hello","status":"$status","priority":"normal",""" +
            """"spam":false,$assigned"labels":[],"last_activity_at":"${time(updated)}","updated_at":"${time(updated)}"$extra}"""
    }

    fun message(id: String, conversation: String = "a", at: Long = 0, body: String = "Hi", extra: String = ""): String =
        """{"id":"$id","conversation_id":"$conversation","kind":"message","direction":"in","author":{"type":"contact","contact_id":"c1"},""" +
            """"body":"$body","attachments":[],"draft":false,"created_at":"${time(at)}"$extra}"""

    fun page(vararg items: String, next: String? = null): String =
        """{"items":[${items.joinToString(",")}]${next?.let { ""","next_cursor":"$it"""" }.orEmpty()}}"""

    fun event(type: String, data: String, id: Int? = null): String =
        """{${id?.let { """"id":$it,""" }.orEmpty()}"type":"$type","workspace_id":"w1","created_at":"${time(0)}","data":$data}"""

    fun time(second: Long): String = Instant.ofEpochSecond(1_800_000_000 + second).toString()

    inline fun <reified T> read(json: String): T = AppJson.decodeFromString(json)
}

/** A signed-in workspace on a fake server. Everything of it runs on one thread, as in the app. */
class Desk(private val folder: File, private val clock: Clock = TestClock().session) {
    val yuva = FakeYuva()
    private val main = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
    val scope = CoroutineScope(SupervisorJob() + main)
    val data = File(folder, "data")
    private val tokens = MemoryStore()
    private val revocations = MemoryStore()
    lateinit var accounts: Accounts
    lateinit var workspace: Workspace

    fun open(): Accounts = Accounts(
        Accounts.Dependencies(
            yuva, tokens, revocations, AccountFile(File(folder, "accounts.json")), File(folder, "attachments"), data, scope, clock,
        ),
    )

    /** The workspace after the app was stopped and opened again. */
    fun reopened(): Workspace {
        accounts = open()
        return checkNotNull(accounts.workspace(workspace.account.id)).also { workspace = it }
    }

    fun run(body: suspend Desk.() -> Unit) = try {
        runBlocking {
            withContext(main) {
                accounts = open()
                val request = accounts.begin("support.example.com", null, "Pixel")
                accounts.complete(request, yuva.approve(request.url))
                workspace = checkNotNull(accounts.workspace(accounts.items.single().id))
                body()
            }
        }
    } finally {
        scope.cancel()
        main.close()
    }
}
