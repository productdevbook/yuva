package com.useyuva.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.useyuva.app.ui.RootScreen
import com.useyuva.app.ui.YuvaTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val app = application as YuvaApp
        setContent { YuvaTheme { RootScreen(app.accounts, app.signIn, app.pushes) } }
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
