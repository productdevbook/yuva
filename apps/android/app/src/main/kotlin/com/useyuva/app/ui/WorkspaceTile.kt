package com.useyuva.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.sp

private val colors = listOf(
    Color(0xFF2F6BD8), Color(0xFF7B4FC9), Color(0xFFB93A6B), Color(0xFF0F7B80), Color(0xFF4C56C4), Color(0xFF2E7D43),
    Color(0xFF87603C),
)

@Composable
fun WorkspaceTile(name: String, id: String, size: Dp, fontSize: TextUnit = 18.sp) {
    val color = colors[id.fold(0) { sum, letter -> (sum * 31 + letter.code) and 0xFFFF } % colors.size]
    Box(Modifier.size(size).background(color, CookieShape), contentAlignment = Alignment.Center) {
        val first = if (name.isEmpty()) "" else name.substring(0, name.offsetByCodePoints(0, 1))
        Text(
            text = first.uppercase(LocalConfiguration.current.locales[0]),
            modifier = Modifier.clearAndSetSemantics {},
            color = Color.White,
            fontSize = fontSize,
            fontWeight = FontWeight.SemiBold,
        )
    }
}
