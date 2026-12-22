package com.useyuva.app.push

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import com.useyuva.app.MainActivity
import com.useyuva.app.YuvaApp

/** Goes where a notification leads. Other apps cannot start it, so none of them can open a conversation. */
class NoticeActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SystemNotifications.route(intent)?.let((application as YuvaApp).pushes::open)
        startActivity(
            Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        )
        finish()
    }
}
