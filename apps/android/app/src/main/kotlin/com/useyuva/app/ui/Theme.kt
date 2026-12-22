package com.useyuva.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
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

/** Colours that mean something and do not follow the wallpaper. */
object Tints {
    val star @Composable get() = if (isSystemInDarkTheme()) Color(0xFFF2C14E) else Color(0xFF9A6B00)
    val warning @Composable get() = if (isSystemInDarkTheme()) Color(0xFFFFB77C) else Color(0xFF9A4A00)
    val note @Composable get() = if (isSystemInDarkTheme()) Color(0xFF453A12) else Color(0xFFFFEFB8)
    val onNote @Composable get() = if (isSystemInDarkTheme()) Color(0xFFF7E7B0) else Color(0xFF2C2300)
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
