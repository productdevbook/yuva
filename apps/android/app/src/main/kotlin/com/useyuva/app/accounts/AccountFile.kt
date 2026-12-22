package com.useyuva.app.accounts

import com.useyuva.app.api.AppJson
import com.useyuva.app.api.decodeOrNull
import com.useyuva.app.writeAtomically
import java.io.File
import java.io.IOException
import kotlinx.serialization.Serializable

@Serializable
class SavedAccounts(val accounts: List<Account> = emptyList(), val selection: String? = null)

/** The list of signed-in workspaces, without their tokens. */
class AccountFile(private val file: File) {
    /** Null when nothing was saved on this device yet. */
    fun load(): SavedAccounts? {
        if (!file.exists()) return null
        return AppJson.decodeOrNull(SavedAccounts.serializer(), file.readText()) ?: throw IOException("the list is not readable")
    }

    fun save(saved: SavedAccounts) =
        file.writeAtomically(AppJson.encodeToString(SavedAccounts.serializer(), saved).toByteArray())
}
