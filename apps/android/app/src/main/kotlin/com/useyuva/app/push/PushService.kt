package com.useyuva.app.push

import android.content.Context
import com.google.android.gms.tasks.Task
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.useyuva.app.BuildConfig
import com.useyuva.app.YuvaApp
import java.io.IOException
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.suspendCancellableCoroutine

/** What carries pushes to this device. */
interface PushService {
    /** False in a build without the values of a Firebase project. */
    val isOffered: Boolean

    suspend fun token(): String
    suspend fun deleteToken()
}

/**
 * Firebase Cloud Messaging, with the project this build was made for. The relay addresses a device by its registration
 * token, which the library calls deprecated in favour of the installation id.
 */
@Suppress("DEPRECATION")
class FirebasePushService(private val context: Context) : PushService {
    override val isOffered = BuildConfig.FIREBASE_APP_ID.isNotEmpty()

    /** Has to be called before the first message is handed over. */
    fun start() {
        if (!isOffered) return
        FirebaseApp.initializeApp(
            context,
            FirebaseOptions.Builder()
                .setProjectId(BuildConfig.FIREBASE_PROJECT)
                .setApplicationId(BuildConfig.FIREBASE_APP_ID)
                .setApiKey(BuildConfig.FIREBASE_API_KEY)
                .setGcmSenderId(BuildConfig.FIREBASE_SENDER_ID)
                .build(),
        )
    }

    override suspend fun token(): String = FirebaseMessaging.getInstance().token.await()

    override suspend fun deleteToken() {
        FirebaseMessaging.getInstance().deleteToken().await()
    }

    private suspend fun <T> Task<T>.await(): T = suspendCancellableCoroutine { waiting ->
        addOnCompleteListener { done ->
            when {
                done.isSuccessful -> waiting.resume(done.result)
                else -> waiting.resumeWithException(done.exception ?: IOException("cancelled"))
            }
        }
    }
}

/** Called on a thread of its own, which has to wait: the system may stop the app when it returns. */
class PushReceiver : FirebaseMessagingService() {
    private val pushes get() = (application as YuvaApp).pushes

    override fun onMessageReceived(message: RemoteMessage) {
        val envelope = PushEnvelope.from(message.data) ?: return
        runBlocking(Dispatchers.Main) { pushes.receive(envelope) }
    }

    @Suppress("OVERRIDE_DEPRECATION")
    override fun onNewToken(token: String) = runBlocking(Dispatchers.Main) { pushes.update() }
}
