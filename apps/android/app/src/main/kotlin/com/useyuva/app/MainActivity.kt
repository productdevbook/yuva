package com.useyuva.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.useyuva.app.push.SystemNotifications
import com.useyuva.app.ui.RootScreen
import com.useyuva.app.ui.YuvaTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val app = application as YuvaApp
        if (savedInstanceState == null) follow(intent)
        setContent { YuvaTheme { RootScreen(app.accounts, app.signIn, app.pushes) } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        follow(intent)
    }

    /** Goes where a notification leads, but not again when the app is opened from the recent ones. */
    private fun follow(intent: Intent) {
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        SystemNotifications.route(intent)?.let((application as YuvaApp).pushes::open)
    }

    override fun onResume() {
        super.onResume()
        (application as YuvaApp).signIn.returned()
    }

    override fun onDestroy() {
        if (isFinishing) (application as YuvaApp).signIn.error = null
        super.onDestroy()
    }
}
