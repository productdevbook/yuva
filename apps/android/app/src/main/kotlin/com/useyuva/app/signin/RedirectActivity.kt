package com.useyuva.app.signin

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import com.useyuva.app.MainActivity
import com.useyuva.app.YuvaApp

/** Takes the browser's answer and brings the app back in front of the browser. */
class RedirectActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        intent.dataString?.let { (application as YuvaApp).signIn.finish(it) }
        startActivity(
            Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        )
        finish()
    }
}
