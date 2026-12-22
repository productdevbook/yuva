package com.useyuva.app.accounts

import com.useyuva.app.api.Me
import com.useyuva.app.api.Role
import com.useyuva.app.api.Server
import java.time.Instant
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** One signed-in workspace: a person's membership on one server. */
@Serializable
data class Account(
    val id: String,
    val server: Server,
    val workspaceId: String,
    val memberId: String,
    val workspaceName: String,
    val personName: String,
    val email: String,
    val role: Role = Role.UNKNOWN,
    val unread: Int,
    val updatedAt: Long,
    val state: State = State.Active,
) {
    @Serializable
    sealed interface State {
        @Serializable
        @SerialName("active")
        data object Active : State

        @Serializable
        @SerialName("signed_out")
        data object SignedOut : State

        @Serializable
        @SerialName("sso_required")
        data object SsoRequired : State

        @Serializable
        @SerialName("refused")
        data class Refused(val detail: String?) : State
    }

    companion object {
        fun id(server: Server, memberId: String) = "${server.issuer}#$memberId"

        fun server(id: String) = Server(id.substringBefore("#"))

        /** Null when the person is not a member with this id. */
        fun from(server: Server, memberId: String, me: Me, now: Instant): Account? =
            me.memberships.firstOrNull { it.memberId == memberId }?.let {
                Account(
                    id = id(server, memberId),
                    server = server,
                    workspaceId = it.workspace.id,
                    memberId = memberId,
                    workspaceName = it.workspace.name,
                    personName = me.person.name,
                    email = me.person.email,
                    role = it.role,
                    unread = it.unread,
                    updatedAt = now.toEpochMilli(),
                )
            }
    }
}
