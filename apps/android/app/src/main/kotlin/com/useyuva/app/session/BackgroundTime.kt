package com.useyuva.app.session

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import java.util.concurrent.atomic.AtomicInteger

/** Lets work the server may already have acted on finish when the person leaves the app. */
interface BackgroundTime {
    fun begin()
    fun end()

    object None : BackgroundTime {
        override fun begin() = Unit
        override fun end() = Unit
    }
}

suspend fun <T> BackgroundTime.during(work: suspend () -> T): T {
    begin()
    try {
        return work()
    } finally {
        end()
    }
}

/** A started service keeps the process from being frozen for about a minute after the app was left. */
class ServiceBackgroundTime(private val context: Context) : BackgroundTime {
    private val running = AtomicInteger()

    override fun begin() {
        if (running.getAndIncrement() > 0) return
        try {
            context.startService(Intent(context, BackgroundService::class.java))
        } catch (_: IllegalStateException) {
            // The app is in the background already.
        }
    }

    override fun end() {
        if (running.decrementAndGet() == 0) context.stopService(Intent(context, BackgroundService::class.java))
    }
}

class BackgroundService : Service() {
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int) = START_NOT_STICKY
    override fun onBind(intent: Intent?): IBinder? = null
}
