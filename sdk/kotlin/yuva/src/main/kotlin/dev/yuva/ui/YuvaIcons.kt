package dev.yuva.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathBuilder
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

internal object YuvaIcons {
    val Bug: ImageVector by lazy {
        outline("Bug") {
            moveTo(8.5f, 9.5f)
            horizontalLineToRelative(7f)
            verticalLineToRelative(5.5f)
            arcToRelative(3.5f, 3.5f, 0f, false, true, -7f, 0f)
            close()
            moveTo(9.5f, 8f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, 5f, 0f)
            moveTo(12f, 9.5f)
            verticalLineToRelative(9f)
            moveTo(8.5f, 11.5f)
            lineTo(5f, 10.5f)
            moveTo(8.5f, 16f)
            lineTo(5f, 17.5f)
            moveTo(15.5f, 11.5f)
            lineTo(19f, 10.5f)
            moveTo(15.5f, 16f)
            lineTo(19f, 17.5f)
            moveTo(10.2f, 5.7f)
            lineTo(8.7f, 4f)
            moveTo(13.8f, 5.7f)
            lineTo(15.3f, 4f)
        }
    }

    val Lightbulb: ImageVector by lazy {
        outline("Lightbulb") {
            moveTo(9.2f, 15.5f)
            curveTo(9.2f, 14.5f, 8.5f, 14f, 8f, 13.3f)
            arcTo(5f, 5f, 0f, true, true, 16f, 13.3f)
            curveTo(15.5f, 14f, 14.8f, 14.5f, 14.8f, 15.5f)
            close()
            moveTo(9.5f, 18.3f)
            horizontalLineToRelative(5f)
            moveTo(10.5f, 20.8f)
            horizontalLineToRelative(3f)
        }
    }

    val Chat: ImageVector by lazy {
        outline("Chat") {
            moveTo(6f, 4.5f)
            horizontalLineToRelative(12f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, 2.5f, 2.5f)
            verticalLineToRelative(7f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, -2.5f, 2.5f)
            horizontalLineToRelative(-6.5f)
            lineTo(7.5f, 20f)
            verticalLineToRelative(-3.5f)
            horizontalLineTo(6f)
            arcTo(2.5f, 2.5f, 0f, false, true, 3.5f, 14f)
            verticalLineTo(7f)
            arcTo(2.5f, 2.5f, 0f, false, true, 6f, 4.5f)
            close()
        }
    }

    val Attach: ImageVector by lazy {
        outline("Attach") {
            moveTo(16.5f, 7.5f)
            verticalLineToRelative(8.2f)
            arcToRelative(4.5f, 4.5f, 0f, false, true, -9f, 0f)
            verticalLineTo(6.5f)
            arcToRelative(3f, 3f, 0f, false, true, 6f, 0f)
            verticalLineToRelative(8.7f)
            arcToRelative(1.5f, 1.5f, 0f, false, true, -3f, 0f)
            verticalLineTo(8.5f)
        }
    }

    val Photo: ImageVector by lazy {
        outline("Photo") {
            moveTo(6f, 4.5f)
            horizontalLineToRelative(12f)
            arcToRelative(2f, 2f, 0f, false, true, 2f, 2f)
            verticalLineToRelative(11f)
            arcToRelative(2f, 2f, 0f, false, true, -2f, 2f)
            horizontalLineToRelative(-12f)
            arcToRelative(2f, 2f, 0f, false, true, -2f, -2f)
            verticalLineToRelative(-11f)
            arcToRelative(2f, 2f, 0f, false, true, 2f, -2f)
            close()
            moveTo(4.5f, 17f)
            lineTo(9.5f, 11.5f)
            lineTo(13.5f, 16f)
            lineTo(15.5f, 14f)
            lineTo(19.5f, 18f)
            moveTo(15.5f, 8.8f)
            horizontalLineToRelative(0.01f)
        }
    }

    val File: ImageVector by lazy {
        outline("File") {
            moveTo(13.5f, 3.5f)
            horizontalLineTo(7.5f)
            arcToRelative(2f, 2f, 0f, false, false, -2f, 2f)
            verticalLineToRelative(13f)
            arcToRelative(2f, 2f, 0f, false, false, 2f, 2f)
            horizontalLineToRelative(9f)
            arcToRelative(2f, 2f, 0f, false, false, 2f, -2f)
            verticalLineTo(8.5f)
            close()
            moveTo(13.5f, 3.5f)
            verticalLineToRelative(5f)
            horizontalLineToRelative(5f)
        }
    }

    val Download: ImageVector by lazy {
        outline("Download") {
            moveTo(12f, 4f)
            verticalLineToRelative(10.5f)
            moveTo(7.5f, 10f)
            lineTo(12f, 14.5f)
            lineTo(16.5f, 10f)
            moveTo(5f, 16.5f)
            verticalLineToRelative(1.5f)
            arcToRelative(2f, 2f, 0f, false, false, 2f, 2f)
            horizontalLineToRelative(10f)
            arcToRelative(2f, 2f, 0f, false, false, 2f, -2f)
            verticalLineToRelative(-1.5f)
        }
    }

    val Book: ImageVector by lazy {
        outline("Book") {
            moveTo(12f, 6.5f)
            curveTo(10f, 5f, 7.5f, 4.5f, 4f, 4.5f)
            verticalLineToRelative(13.5f)
            curveTo(7.5f, 18f, 10f, 18.5f, 12f, 20f)
            curveTo(14f, 18.5f, 16.5f, 18f, 20f, 18f)
            verticalLineToRelative(-13.5f)
            curveTo(16.5f, 4.5f, 14f, 5f, 12f, 6.5f)
            close()
            moveTo(12f, 6.5f)
            verticalLineToRelative(13.5f)
        }
    }

    val Rocket: ImageVector by lazy {
        outline("Rocket") {
            moveTo(9f, 14.5f)
            curveTo(8.5f, 9f, 12f, 4.5f, 19.5f, 4.5f)
            curveTo(19.5f, 12f, 15f, 15.5f, 9.5f, 15f)
            close()
            moveTo(9.3f, 10f)
            lineTo(5.5f, 10.5f)
            lineTo(4f, 13.5f)
            lineTo(8.8f, 14f)
            moveTo(14f, 14.7f)
            lineTo(13.5f, 18.5f)
            lineTo(10.5f, 20f)
            lineTo(10f, 15.2f)
            moveTo(6.5f, 16.5f)
            lineTo(4.5f, 19.5f)
            moveTo(14.8f, 9.2f)
            horizontalLineToRelative(0.01f)
        }
    }

    val Card: ImageVector by lazy {
        outline("Card") {
            moveTo(6f, 5.5f)
            horizontalLineToRelative(12f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, 2.5f, 2.5f)
            verticalLineToRelative(8f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, -2.5f, 2.5f)
            horizontalLineToRelative(-12f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, -2.5f, -2.5f)
            verticalLineToRelative(-8f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, 2.5f, -2.5f)
            close()
            moveTo(3.5f, 10f)
            horizontalLineToRelative(17f)
            moveTo(7f, 14.5f)
            horizontalLineToRelative(3f)
        }
    }

    val Team: ImageVector by lazy {
        outline("Team") {
            moveTo(6f, 8.5f)
            arcToRelative(3f, 3f, 0f, false, true, 6f, 0f)
            arcToRelative(3f, 3f, 0f, false, true, -6f, 0f)
            close()
            moveTo(3.5f, 19f)
            verticalLineToRelative(-0.5f)
            arcToRelative(5.5f, 5.5f, 0f, false, true, 11f, 0f)
            verticalLineToRelative(0.5f)
            moveTo(15.5f, 5.7f)
            arcToRelative(3f, 3f, 0f, false, true, 0f, 5.6f)
            moveTo(17f, 13.6f)
            arcToRelative(5.5f, 5.5f, 0f, false, true, 3.5f, 4.9f)
            verticalLineToRelative(0.5f)
        }
    }

    val Shield: ImageVector by lazy {
        outline("Shield") {
            moveTo(12f, 3.5f)
            lineTo(19f, 6f)
            verticalLineToRelative(5.5f)
            curveTo(19f, 16f, 16f, 19f, 12f, 20.5f)
            curveTo(8f, 19f, 5f, 16f, 5f, 11.5f)
            verticalLineToRelative(-5.5f)
            close()
        }
    }

    val Plug: ImageVector by lazy {
        outline("Plug") {
            moveTo(7f, 9.5f)
            horizontalLineToRelative(10f)
            verticalLineToRelative(2.5f)
            arcToRelative(5f, 5f, 0f, false, true, -10f, 0f)
            close()
            moveTo(9.5f, 9.5f)
            verticalLineToRelative(-5f)
            moveTo(14.5f, 9.5f)
            verticalLineToRelative(-5f)
            moveTo(12f, 17f)
            verticalLineToRelative(3.5f)
        }
    }

    val Code: ImageVector by lazy {
        outline("Code") {
            moveTo(8.5f, 7.5f)
            lineTo(4f, 12f)
            lineTo(8.5f, 16.5f)
            moveTo(15.5f, 7.5f)
            lineTo(20f, 12f)
            lineTo(15.5f, 16.5f)
            moveTo(13.3f, 5.5f)
            lineTo(10.7f, 18.5f)
        }
    }

    val Chart: ImageVector by lazy {
        outline("Chart") {
            moveTo(4.5f, 20f)
            horizontalLineToRelative(15f)
            moveTo(7f, 16.5f)
            verticalLineToRelative(-4f)
            moveTo(12f, 16.5f)
            verticalLineToRelative(-11f)
            moveTo(17f, 16.5f)
            verticalLineToRelative(-7.5f)
        }
    }

    val Globe: ImageVector by lazy {
        outline("Globe") {
            moveTo(3.5f, 12f)
            arcToRelative(8.5f, 8.5f, 0f, false, true, 17f, 0f)
            arcToRelative(8.5f, 8.5f, 0f, false, true, -17f, 0f)
            close()
            moveTo(3.5f, 12f)
            horizontalLineToRelative(17f)
            moveTo(12f, 3.5f)
            curveTo(16.5f, 8.5f, 16.5f, 15.5f, 12f, 20.5f)
            curveTo(7.5f, 15.5f, 7.5f, 8.5f, 12f, 3.5f)
            close()
        }
    }

    val Help: ImageVector by lazy {
        outline("Help") {
            moveTo(8.5f, 8.8f)
            arcToRelative(3.5f, 3.5f, 0f, true, true, 5.2f, 3.1f)
            curveTo(12.6f, 12.6f, 12f, 13.2f, 12f, 14.5f)
            moveTo(12f, 18.5f)
            horizontalLineToRelative(0.01f)
        }
    }

    val Folder: ImageVector by lazy {
        outline("Folder") {
            moveTo(6f, 5f)
            horizontalLineToRelative(3.5f)
            lineTo(11.8f, 7.5f)
            horizontalLineToRelative(6.2f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, 2.5f, 2.5f)
            verticalLineToRelative(6.5f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, -2.5f, 2.5f)
            horizontalLineToRelative(-12f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, -2.5f, -2.5f)
            verticalLineToRelative(-9f)
            arcToRelative(2.5f, 2.5f, 0f, false, true, 2.5f, -2.5f)
            close()
        }
    }

    val Sparkle: ImageVector by lazy {
        outline("Sparkle") {
            moveTo(12f, 3.5f)
            curveTo(12.6f, 8.6f, 15.4f, 11.4f, 20.5f, 12f)
            curveTo(15.4f, 12.6f, 12.6f, 15.4f, 12f, 20.5f)
            curveTo(11.4f, 15.4f, 8.6f, 12.6f, 3.5f, 12f)
            curveTo(8.6f, 11.4f, 11.4f, 8.6f, 12f, 3.5f)
            close()
        }
    }

    val Map: ImageVector by lazy {
        outline("Map") {
            moveTo(3.5f, 6.8f)
            lineTo(9f, 4.5f)
            lineTo(15f, 6.8f)
            lineTo(20.5f, 4.5f)
            verticalLineTo(17.2f)
            lineTo(15f, 19.5f)
            lineTo(9f, 17.2f)
            lineTo(3.5f, 19.5f)
            close()
            moveTo(9f, 4.5f)
            verticalLineTo(17.2f)
            moveTo(15f, 6.8f)
            verticalLineTo(19.5f)
        }
    }

    val Vote: ImageVector by lazy {
        outline("Vote") {
            moveTo(12f, 7f)
            lineTo(18.5f, 16.5f)
            horizontalLineTo(5.5f)
            close()
        }
    }

    private fun outline(name: String, block: PathBuilder.() -> Unit): ImageVector =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
            path(
                stroke = SolidColor(Color.Black),
                strokeLineWidth = 1.8f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
                pathBuilder = block,
            )
        }.build()
}
