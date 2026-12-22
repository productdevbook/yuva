package dev.yuva.ui

import android.content.Context
import android.graphics.Color as AndroidColor
import android.text.TextUtils
import android.view.View
import android.view.ViewGroup.LayoutParams
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.viewinterop.AndroidView
import java.util.Locale

internal object HtmlPage {
    private val schemes = setOf("http", "https", "mailto", "tel")

    fun opens(url: String): Boolean = url.substringBefore(':', "").lowercase(Locale.ROOT) in schemes

    fun language(locale: String): String =
        locale.filter { it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' || it == '-' }

    fun document(html: String, locale: String, rightToLeft: Boolean, dark: Boolean, text: String, link: String): String {
        val direction = if (rightToLeft) "rtl" else "ltr"
        val scheme = if (dark) "dark" else "light"
        val body = html.replace("loading=\"lazy\"", "")
        return "<!doctype html><html lang=\"${language(locale)}\" dir=\"$direction\"><head><meta charset=\"utf-8\">" +
            "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
            "<meta http-equiv=\"Content-Security-Policy\" content=\"$POLICY\">" +
            "<style>:root{color-scheme:$scheme;--text:$text;--link:$link}$STYLE</style></head><body>$body</body></html>"
    }

    private const val POLICY = "default-src 'none'; img-src http: https: data:; style-src 'unsafe-inline'"

    private val STYLE = """
        html{font-family:system-ui,sans-serif;font-size:16px}
        body{margin:0;display:flow-root;background:transparent;color:var(--text);line-height:1.5;overflow-wrap:anywhere}
        body>:first-child{margin-block-start:0}
        body>:last-child{margin-block-end:0}
        h1,h2,h3,h4,h5,h6{margin:1.4em 0 .5em;line-height:1.25;font-weight:600}
        h1{font-size:1.5em}h2{font-size:1.35em}h3{font-size:1.15em}h4,h5,h6{font-size:1em}
        p,ul,ol,pre,blockquote,table{margin:0 0 .85em}
        ul,ol{padding-inline-start:1.4em}
        a{color:var(--link)}
        img{max-inline-size:100%;block-size:auto;border-radius:16px}
        code{font-family:monospace;font-size:.9em;padding:.1em .3em;border-radius:6px;background:rgba(128,128,128,.18)}
        pre{padding:.8em;border-radius:16px;background:rgba(128,128,128,.18);overflow-x:auto}
        pre code{padding:0;background:none}
        blockquote{margin-inline:0;padding-inline-start:.9em;border-inline-start:3px solid rgba(128,128,128,.4);opacity:.8}
        table{display:block;overflow-x:auto;border-collapse:collapse}
        th,td{padding:.4em .6em;border:1px solid rgba(128,128,128,.35);text-align:start}
        hr{border:0;border-top:1px solid rgba(128,128,128,.35);margin:1.2em 0}
    """.trimIndent()
}

internal fun UriHandler.openLink(url: String) {
    if (HtmlPage.opens(url)) runCatching { openUri(url) }
}

private fun Color.css(): String = String.format(Locale.ROOT, "#%06x", toArgb() and 0xFFFFFF)

internal fun isRightToLeft(locale: String): Boolean =
    TextUtils.getLayoutDirectionFromLocale(Locale.forLanguageTag(HtmlPage.language(locale))) == View.LAYOUT_DIRECTION_RTL

private fun contentView(context: Context, onLink: (String) -> Unit, onGone: () -> Unit) = WebView(context).apply {
    layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)
    settings.javaScriptEnabled = false
    settings.allowFileAccess = false
    settings.allowContentAccess = false
    settings.setGeolocationEnabled(false)
    setBackgroundColor(AndroidColor.TRANSPARENT)
    isVerticalScrollBarEnabled = false
    overScrollMode = View.OVER_SCROLL_NEVER
    webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.hasGesture()) onLink(request.url.toString())
            return true
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            onGone()
            return true
        }
    }
}

@Composable
internal fun HtmlView(html: String, locale: String, baseUrl: String, modifier: Modifier = Modifier) {
    val links by rememberUpdatedState(LocalUriHandler.current)
    val zoom = (LocalDensity.current.fontScale * 100).toInt()
    val colors = MaterialTheme.colorScheme
    val document = HtmlPage.document(
        html,
        locale,
        rightToLeft = isRightToLeft(locale),
        dark = isDarkSurface(),
        text = colors.onSurface.css(),
        link = colors.primary.css(),
    )
    var process by remember { mutableIntStateOf(0) }
    key(process) {
        AndroidView(
            factory = { context -> contentView(context, onLink = { links.openLink(it) }, onGone = { process++ }) },
            modifier = modifier.fillMaxWidth().testTag("yuva.help.article.body"),
            onRelease = { it.destroy() },
            update = { view ->
                view.settings.textZoom = zoom
                if (view.tag != document) {
                    view.tag = document
                    view.loadDataWithBaseURL(baseUrl, document, "text/html", "utf-8", null)
                }
            },
        )
    }
}
