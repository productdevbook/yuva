package com.useyuva.app.ui.thread

import android.graphics.Color
import android.view.View
import android.view.ViewGroup.LayoutParams
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.viewinterop.AndroidView
import com.useyuva.app.api.Attachment
import java.io.ByteArrayInputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext

/** The pictures an e-mail brought with it, by content id. */
class MailPictures(val attachments: List<Attachment>, val load: suspend (Attachment) -> ByteArray?)

object MailPage {
    /**
     * The page the HTML is shown in. Its policy allows no script, no frame, no form and nothing from another server;
     * pictures from other servers only when the member asked for them.
     */
    fun of(html: String, showsImages: Boolean): String {
        val pictures = if (showsImages) "cid: data: https: http:" else "cid: data:"
        val policy = "default-src 'none'; style-src 'unsafe-inline'; img-src $pictures; form-action 'none'; base-uri 'none'"
        return """
            <!doctype html><html><head><meta charset="utf-8">
            <meta http-equiv="Content-Security-Policy" content="$policy">
            <meta http-equiv="x-dns-prefetch-control" content="off">
            <meta name="referrer" content="no-referrer">
            <meta name="viewport" content="width=device-width">
            <style>$STYLE</style></head><body>
        """.trimIndent() + html + "</body></html>"
    }

    private val STYLE = """
        :root{color-scheme:light dark}
        html,body{margin:0;padding:0;background:transparent}
        body{font:16px/1.45 sans-serif;color:CanvasText;overflow-wrap:anywhere}
        img{max-width:100%;height:auto}
        pre{white-space:pre-wrap}
        blockquote{margin:0;padding-inline-start:12px;border-inline-start:3px solid color-mix(in srgb,CanvasText 25%,transparent)}
        @media (prefers-color-scheme:dark){body{color:CanvasText!important}body *{color:inherit!important;background-color:transparent!important}body a{color:LinkText!important}}
    """.trimIndent()
}

@Composable
fun MailView(html: String, showsImages: Boolean, pictures: MailPictures, modifier: Modifier = Modifier) {
    // A letter keeps its place while the thread is scrolled and it is drawn again.
    var height by rememberSaveable(html, showsImages) { mutableIntStateOf(0) }
    var crashes by remember { mutableIntStateOf(0) }
    val density = LocalDensity.current
    val page = remember(html, showsImages) { MailPage.of(html, showsImages) }
    key(showsImages, crashes) {
        AndroidView(
            factory = { context ->
                CookieManager.getInstance().setAcceptCookie(false)
                WebView(context).apply {
                    layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)
                    setBackgroundColor(Color.TRANSPARENT)
                    isVerticalScrollBarEnabled = false
                    overScrollMode = View.OVER_SCROLL_NEVER
                    settings.apply {
                        javaScriptEnabled = false
                        blockNetworkLoads = !showsImages
                        allowFileAccess = false
                        allowContentAccess = false
                        domStorageEnabled = false
                        cacheMode = WebSettings.LOAD_NO_CACHE
                        setGeolocationEnabled(false)
                        mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                        useWideViewPort = true
                        loadWithOverviewMode = true
                        textZoom = (density.fontScale * 100).toInt()
                    }
                    webViewClient = MailClient(showsImages, pictures) { crashes++ }
                }
            },
            modifier = modifier.fillMaxWidth().heightIn(min = with(density) { height.toDp() }).onSizeChanged { height = it.height },
            onRelease = {
                it.stopLoading()
                it.clearCache(true)
                it.destroy()
            },
            update = {
                if (it.tag == page) return@AndroidView
                it.tag = page
                it.loadDataWithBaseURL(null, page, "text/html", "utf-8", null)
            },
        )
    }
}

private class MailClient(
    private val showsImages: Boolean,
    private val pictures: MailPictures,
    private val onCrash: () -> Unit,
) : WebViewClient() {
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        if (request.hasGesture()) view.context.openOutside(request.url)
        return true
    }

    // Called beside the main thread, which is where a workspace is used.
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val url = request.url
        return when (url.scheme) {
            "data" -> null
            "cid" -> picture(url.schemeSpecificPart)
            "https", "http" -> if (showsImages && !request.isForMainFrame) null else nothing()
            else -> nothing()
        }
    }

    private fun picture(id: String): WebResourceResponse {
        val picture = pictures.attachments.firstOrNull { it.contentId == id } ?: return nothing()
        val data = runBlocking { withContext(Dispatchers.Main) { pictures.load(picture) } } ?: return nothing()
        return WebResourceResponse(picture.contentType, null, ByteArrayInputStream(data))
    }

    private fun nothing() = WebResourceResponse("text/plain", null, 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))

    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        onCrash()
        return true
    }
}
