package com.useyuva.app.push

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.annotation.StringRes
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import com.useyuva.app.MainActivity
import com.useyuva.app.R
import com.useyuva.app.YuvaApp
import kotlinx.coroutines.launch

/** Something shown to the member outside the app. */
data class Notice(
    val id: String,
    /** A later one with the same tag takes its place. */
    val tag: String,
    val kind: Kind,
    val title: String,
    val text: String,
    /** The workspace, when there are several. */
    val about: String? = null,
    val route: Route? = null,
    /** Whether it can be answered in place. */
    val takesReply: Boolean = false,
) {
    enum class Kind(val channel: String, @param:StringRes val channelName: Int, val importance: Int) {
        Message("messages", R.string.channel_messages, NotificationManager.IMPORTANCE_HIGH),
        Other("other", R.string.channel_other, NotificationManager.IMPORTANCE_DEFAULT),
        Unsent("unsent", R.string.channel_unsent, NotificationManager.IMPORTANCE_HIGH),
    }
}

/** What a notification is about. */
data class Route(val account: String, val conversation: String? = null)

/** The answer to a [Notice], written in place. */
class QuickReply(val notice: String, val tag: String, val account: String, val conversation: String, val recipient: String)

/** The texts of the notices the app makes itself. */
class NoticeTexts(val unreadable: String, val unsent: String, val unsentYet: String)

/** What the system does for notifications. */
interface Notifications {
    val isAllowed: Boolean
    val texts: NoticeTexts

    fun show(notice: Notice)
    fun cancel(matches: (String) -> Boolean)

    /** Takes away the notice that was answered. */
    fun close(reply: QuickReply)
}

class SystemNotifications(private val context: Context) : Notifications {
    private val manager = NotificationManagerCompat.from(context)

    override val isAllowed: Boolean
        get() = context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED &&
            manager.areNotificationsEnabled()

    override val texts
        get() = NoticeTexts(
            context.getString(R.string.push_fallback), context.getString(R.string.reply_not_sent), context.getString(R.string.reply_not_sent_yet),
        )

    override fun show(notice: Notice) {
        Notice.Kind.entries.map { NotificationChannel(it.channel, context.getString(it.channelName), it.importance) }
            .forEach(manager::createNotificationChannel)
        val shown = NotificationCompat.Builder(context, notice.kind.channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(notice.title)
            .setContentText(notice.text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(notice.text))
            .setSubText(notice.about)
            .setCategory(if (notice.kind == Notice.Kind.Unsent) NotificationCompat.CATEGORY_ERROR else NotificationCompat.CATEGORY_MESSAGE)
            .setContentIntent(opening(notice))
            .setAutoCancel(true)
        if (notice.takesReply) answering(notice)?.let(shown::addAction)
        post(notice.tag, shown)
    }

    private fun post(tag: String, notification: NotificationCompat.Builder) {
        if (context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        manager.notify(tag, ID, notification.build())
    }

    override fun cancel(matches: (String) -> Boolean) = manager.activeNotifications.mapNotNull { it.tag }.filter(matches)
        .forEach { manager.cancel(it, ID) }

    // The system keeps an answered notification when the app cancels it, and lists it no more. Posted again, it can go,
    // but not before it was shown.
    override fun close(reply: QuickReply) {
        val last = NotificationCompat.Builder(context, Notice.Kind.Message.channel).setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(reply.recipient).setSilent(true).setTimeoutAfter(500)
        post(reply.tag, last)
    }

    private fun opening(notice: Notice): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).setIdentifier(notice.tag).put(notice.route)
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun answering(notice: Notice): NotificationCompat.Action? {
        val route = notice.route ?: return null
        val intent = Intent(context, QuickReplyReceiver::class.java).setIdentifier(notice.id).setFlags(Intent.FLAG_RECEIVER_FOREGROUND)
            .put(route).putExtra(NOTICE, notice.id).putExtra(TAG, notice.tag).putExtra(RECIPIENT, notice.title)
        // The system writes the text into it.
        val flags = PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_MUTABLE
        val label = context.getString(R.string.reply)
        return NotificationCompat.Action.Builder(null, label, PendingIntent.getBroadcast(context, 0, intent, flags))
            .addRemoteInput(RemoteInput.Builder(TEXT).setLabel(label).build())
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .setShowsUserInterface(false)
            .setAllowGeneratedReplies(false)
            // It writes to a customer, so a locked phone asks who is there.
            .setAuthenticationRequired(true)
            .build()
    }

    companion object {
        private const val ID = 1
        private const val ACCOUNT = "account"
        private const val CONVERSATION = "conversation"
        private const val NOTICE = "notice"
        private const val TAG = "tag"
        private const val RECIPIENT = "recipient"
        private const val TEXT = "text"

        private fun Intent.put(route: Route?) = putExtra(ACCOUNT, route?.account).putExtra(CONVERSATION, route?.conversation)

        fun route(intent: Intent): Route? = intent.getStringExtra(ACCOUNT)?.let { Route(it, intent.getStringExtra(CONVERSATION)) }

        fun reply(intent: Intent): Pair<QuickReply, String>? {
            val (account, conversation) = route(intent) ?: return null
            val text = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(TEXT) ?: return null
            val reply = QuickReply(
                intent.getStringExtra(NOTICE) ?: return null, intent.getStringExtra(TAG) ?: return null, account, conversation ?: return null,
                intent.getStringExtra(RECIPIENT).orEmpty(),
            )
            return reply to text.toString()
        }
    }
}

class QuickReplyReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val (reply, text) = SystemNotifications.reply(intent) ?: return
        val app = context.applicationContext as YuvaApp
        val waiting = goAsync()
        app.scope.launch {
            try {
                app.pushes.reply(text, reply)
            } finally {
                waiting.finish()
            }
        }
    }
}
