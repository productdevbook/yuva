package com.useyuva.app.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

object Icons {
    val Back = icon("Back", "M20 12H4M11 5l-7 7 7 7", mirrored = true)
    val Close = icon("Close", "M6 6l12 12M18 6L6 18")
    val Add = icon("Add", "M12 5v14M5 12h14")
    val More = icon("More", "M12 5.5v.01M12 12v.01M12 18.5v.01", width = 3.5f)
    val Server = icon(
        "Server",
        "M6 4h12a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" +
            "M6 13h12a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2zM8 7.5v.01M8 16.5v.01",
    )
    val SignOut = icon("SignOut", "M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15.5 8l4 4-4 4M19 12H10", mirrored = true)
    val Error = icon("Error", "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7.5v5M12 16.4v.01")
    val Offline = icon("Offline", "M7.5 18a4 4 0 0 1-.9-7.9A5.8 5.8 0 0 1 17.6 9.8 4.2 4.2 0 0 1 17.2 18zM4 4l16 16")
    val Key = icon("Key", "M8 11.5a4.2 4.2 0 1 0 0 8.4a4.2 4.2 0 1 0 0-8.4zM11 12.7L19.7 4M15.7 8l3 3")
    val PhoneOff = icon("PhoneOff", "M9 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6M3 3l18 18")
    val Inbox = icon(
        "Inbox",
        "M4 13l2.3-7.6A2 2 0 0 1 8.2 4h7.6a2 2 0 0 1 1.9 1.4L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" +
            "M4 13h4.5l1.5 3h4l1.5-3H20",
    )

    private fun icon(name: String, path: String, mirrored: Boolean = false, width: Float = 2f): ImageVector =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f, autoMirror = mirrored).addPath(
            pathData = addPathNodes(path),
            stroke = SolidColor(Color.Black),
            strokeLineWidth = width,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ).build()
}
