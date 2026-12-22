package com.useyuva.app

import android.app.Application
import android.os.Build
import android.provider.Settings
import com.useyuva.app.accounts.AccountFile
import com.useyuva.app.accounts.Accounts
import com.useyuva.app.api.HttpTransport
import com.useyuva.app.push.FirebasePushService
import com.useyuva.app.push.PushDevices
import com.useyuva.app.push.Pushes
import com.useyuva.app.push.SystemNotifications
import com.useyuva.app.session.FileSecretStore
import com.useyuva.app.session.KeystoreSealer
import com.useyuva.app.session.ServiceBackgroundTime
import com.useyuva.app.signin.SignIn
import java.io.File
import kotlinx.coroutines.MainScope

class YuvaApp : Application() {
    val scope = MainScope()
    private val sealer = KeystoreSealer("yuva")

    val accounts by lazy {
        Accounts(
            Accounts.Dependencies(
                transport = HttpTransport(),
                tokens = secrets("tokens"),
                revocations = secrets("revocations"),
                file = AccountFile(File(noBackupFilesDir, "accounts.json")),
                attachments = File(cacheDir, "attachments"),
                data = File(noBackupFilesDir, "data"),
                scope = scope,
                backgroundTime = ServiceBackgroundTime(this),
            ),
        )
    }

    val pushes by lazy {
        Pushes(
            accounts,
            Pushes.Dependencies(
                FirebasePushService(this).also { it.start() }, SystemNotifications(this), PushDevices(secrets("push")),
                File(noBackupFilesDir, "notifications"), scope,
            ),
        )
    }

    val signIn by lazy { SignIn(accounts, secrets("sign-in"), scope, ::deviceName) }

    override fun onCreate() {
        super.onCreate()
        pushes
    }

    private fun secrets(name: String) = FileSecretStore(File(noBackupFilesDir, name), sealer)

    private fun deviceName(): String {
        val name = Settings.Global.getString(contentResolver, Settings.Global.DEVICE_NAME).orEmpty()
            .filterNot(Char::isISOControl).trim().ifEmpty { Build.MODEL }
        return name.substring(0, name.offsetByCodePoints(0, minOf(100, name.codePointCount(0, name.length))))
    }
}
