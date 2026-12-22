package com.useyuva.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun YuvaTheme(content: @Composable () -> Unit) {
    val context = LocalContext.current
    MaterialExpressiveTheme(
        colorScheme = if (isSystemInDarkTheme()) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context),
        motionScheme = MotionScheme.expressive(),
        content = content,
    )
}

/** A circle with nine soft waves. */
val CookieShape = GenericShape { size, _ ->
    val steps = 180
    for (step in 0 until steps) {
        val angle = 2 * PI * step / steps
        val radius = 0.5 * (0.94 + 0.06 * cos(9 * angle))
        val x = (size.width * (0.5 + radius * sin(angle))).toFloat()
        val y = (size.height * (0.5 - radius * cos(angle))).toFloat()
        if (step == 0) moveTo(x, y) else lineTo(x, y)
    }
    close()
}
