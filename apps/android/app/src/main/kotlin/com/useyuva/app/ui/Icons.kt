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

    val Search = icon("Search", "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM15.3 15.3L20 20")
    val Bell = icon("Bell", "M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7zM10 20.5h4")
    val Person = icon("Person", "M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM4.5 20c.8-3.6 3.8-5 7.5-5s6.7 1.4 7.5 5")
    val People = icon(
        "People",
        "M9 5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7zM2.5 19.5c.7-3.2 3.2-4.5 6.5-4.5s5.8 1.3 6.5 4.5" +
            "M15.5 5.2a3.5 3.5 0 0 1 0 6.6M18 15.3c2 .6 3.2 2 3.6 4.2",
    )
    val Down = icon("Down", "M7 10l5 5 5-5")
    val Check = icon("Check", "M5 12.5l4.5 4.5L19 7.5")
    val CheckCircle = icon("CheckCircle", "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM8 12.3l2.8 2.8L16 9.6")
    val Clock = icon("Clock", "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7.5V12l3 2")
    val Star = icon("Star", STAR)
    val StarFilled = icon("StarFilled", STAR, isFilled = true)
    val Archive = icon("Archive", "M4 5h16v4H4zM5.5 9v10h13V9M10 13h4")
    val Clip = icon("Clip", "M19.5 11.5l-7.6 7.6a4.6 4.6 0 0 1-6.5-6.5l8-8a3.1 3.1 0 0 1 4.4 4.4l-7.9 7.9a1.5 1.5 0 0 1-2.2-2.2l7-7")
    val Reply = icon("Reply", "M9.5 6L4 11.5 9.5 17M4 11.5h9c4.5 0 7 2 7 6.5", mirrored = true)
    val Forward = icon("Forward", "M14.5 6l5.5 5.5-5.5 5.5M20 11.5h-9c-4.5 0-7 2-7 6.5", mirrored = true)
    val Lock = icon("Lock", "M7 11h10a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 17 20H7a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 7 11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3")
    val Trash = icon("Trash", "M5 7h14M10 7V4.5h4V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5")
    val Picture = icon("Picture", "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 8v.01M4.5 17l4.5-4.5 3.5 3.5 2.5-2.5 4.5 4.5")
    val File = icon("File", "M13.5 3.5H7a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8.5zM13.5 3.5v5h5")
    val Sound = icon("Sound", "M5 10v4M9 7v10M13 4.5v15M17 8v8M21 10.5v3")
    val Film = icon("Film", "M5 5h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM16 10.5l5-3v9l-5-3")
    val Eye = icon("Eye", "M2.5 12C4.5 8 8 6 12 6s7.5 2 9.5 6c-2 4-5.5 6-9.5 6s-7.5-2-9.5-6zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z")
    val Sparkles = icon("Sparkles", "M10 5l1.6 4.4L16 11l-4.4 1.6L10 17l-1.6-4.4L4 11l4.4-1.6zM18 3v4M16 5h4M18 16v4M16 18h4")
    val Quote = icon("Quote", "M4 6h16M4 18h16M9 10h11M9 14h11M5 10v4")
    val Warning = icon("Warning", "M12 4l9 15.5H3zM12 10v4M12 16.8v.01")
    val At = icon("At", "M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7zM15.5 8.5v4.5c0 3.5 5 3 5-1a8.5 8.5 0 1 0-3.5 6.9")
    val Megaphone = icon("Megaphone", "M4 10v4h3l9 4.5v-13L7 10zM8 14.5l1.5 5h2M19.5 10v4", mirrored = true)
    val Bubble = icon("Bubble", BUBBLE)
    val BubbleError = icon("BubbleError", BUBBLE + "M12 8v3.5M12 14.3v.01")
    val Dots = icon("Dots", "M6 12v.01M12 12v.01M18 12v.01", width = 3.5f)
    val ThumbDown = icon("ThumbDown", "M7 4v9M7 13l4.5 7c1.5 0 2.3-1 2.3-2.3L13.5 14H18a2 2 0 0 0 2-2.3l-1.2-6A2 2 0 0 0 16.8 4H7M7 4H4v9h3")
    val MailRead = icon("MailRead", "M4 10l8-6 8 6v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10.5l8 5 8-5")
    val MailUnread = icon("MailUnread", "M14 6H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M4.5 8.5L12 13l3.5-2M19 5v.01")
    val Tray = icon("Tray", "M4 14l2.3-8h11.4L20 14v5H4zM4 14h4.5l1.5 2.5h4l1.5-2.5H20")

    val Send = icon("Send", "M12 19V5M5.5 11.5L12 5l6.5 6.5")
    val Camera = icon("Camera", "M5 7h3l1.5-2.5h5L16 7h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM12 9.5a3.3 3.3 0 1 0 0 6.6a3.3 3.3 0 1 0 0-6.6z")
    val Folder = icon("Folder", "M5 5h4.5l2 2.5H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z")
    val Canned = icon("Canned", BUBBLE + "M8 9.5h8M8 13h5")
    val Edit = icon("Edit", "M4.5 19.5l1-4.5L15.5 5a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L9 18.5zM13.5 7l3.5 3.5")
    val Tag = icon("Tag", "M4 5.5A1.5 1.5 0 0 1 5.5 4H12l8 8-7.5 7.5L4 11.5zM8.5 8.5v.01")
    val Flag = icon("Flag", "M6 21V4.5M6 5h11.5l-2.5 4 2.5 4H6")
    val Pending = icon("Pending", "M6.5 4h11M6.5 20h11M8 4c0 4.5 2 5.5 4 8-2 2.5-4 3.5-4 8M16 4c0 4.5-2 5.5-4 8 2 2.5 4 3.5 4 8")
    val Hand = icon("Hand", "M8 12.5V6.7a1.4 1.4 0 0 1 2.8 0V11M10.8 11V5.2a1.4 1.4 0 0 1 2.8 0V11M13.6 11V6.7a1.4 1.4 0 0 1 2.8 0V14c0 4-2 6.5-5 6.5-2.5 0-3.8-1.2-5-3.4l-2-3.6a1.4 1.4 0 0 1 2.3-1.5L8 13.8")
    val PersonAdd = icon("PersonAdd", "M10 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM2.5 20c.8-3.6 3.8-5 7.5-5s6.7 1.4 7.5 5M19 7v6M16 10h6")
    val PersonOff = icon("PersonOff", "M9.2 5.1A4 4 0 1 1 15 10.6M4.5 20c.8-3.6 3.8-5 7.5-5 1.5 0 2.8.2 4 .7M4 4l16 16")
    val Shield = icon("Shield", "M12 3.5l7 2.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9.5 9.5l5 5M14.5 9.5l-5 5")
    val ShieldCheck = icon("ShieldCheck", "M12 3.5l7 2.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM8.8 12l2.3 2.3 4.2-4.3")
    val Outbox = icon("Outbox", "M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4M12 15V4M7.5 8L12 3.5 16.5 8")

    val Globe = icon(
        "Globe", "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3.5 12h17M12 3c3 2.5 4 5.5 4 9s-1 6.5-4 9c-3-2.5-4-5.5-4-9s1-6.5 4-9z",
    )
    val Phone = icon("Phone", "M8.5 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 17.8h2")
    val Pen = icon("Pen", "M4 20.5h16M6 16.5l.8-3.5L15 4.8a1.9 1.9 0 0 1 2.7 2.7L9.5 15.7z")
    val Away = icon("Away", "M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z")
    val Outside = icon("Outside", "M9 6h9v9M18 6L6.5 17.5", mirrored = true)
    val Disk = icon(
        "Disk",
        "M12 4c4.4 0 7.5 1.3 7.5 3s-3.1 3-7.5 3-7.5-1.3-7.5-3 3.1-3 7.5-3zM4.5 7v10c0 1.7 3.1 3 7.5 3s7.5-1.3 7.5-3V7" +
            "M4.5 12c0 1.7 3.1 3 7.5 3s7.5-1.3 7.5-3",
    )

    private const val STAR = "M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"
    private const val BUBBLE = "M6 5h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6l-4.5 3.5V17H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"

    private fun icon(
        name: String, path: String, mirrored: Boolean = false, width: Float = 2f, isFilled: Boolean = false,
    ): ImageVector =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f, autoMirror = mirrored).addPath(
            pathData = addPathNodes(path),
            fill = if (isFilled) SolidColor(Color.Black) else null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = width,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ).build()
}
