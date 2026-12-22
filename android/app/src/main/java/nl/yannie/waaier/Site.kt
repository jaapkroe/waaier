package nl.yannie.waaier

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.FileNotFoundException

/**
 * The web app that lies in this app (app/bundle.mjs, docs/apps.md), under
 * an address of its own. To the web view that is a site like any other, with
 * its own rides and settings, though it is on no network; the server lets it
 * in (server/apps.go).
 */
class Site(context: Context) {
    private val assets = context.assets
    private val loader = WebViewAssetLoader.Builder().setDomain(HOST).addPathHandler("/") { file(it) }.build()

    /** The server the page asks, https://...; none: the app rides alone. In app.json, beside the page. */
    val server: Uri? = JSONObject(assets.open("app.json").use { it.readBytes().decodeToString() }).getString("server").takeIf { it.isNotEmpty() }?.let(Uri::parse)

    /** The page's file for this address; null when it is not one of the app's. */
    fun answer(url: Uri): WebResourceResponse? = if (own(url)) loader.shouldInterceptRequest(url) else null

    fun own(url: Uri) = url.scheme == "https" && url.host == HOST && url.port == -1

    fun ofServer(url: Uri) = server != null && url.scheme == server.scheme && url.host.equals(server.host, true) && url.port == server.port

    /**
     * The server's own address in the app is its page here: Strava comes
     * back to it with a code after the # (server/strava.go, back). A server
     * that moved gives its new address there; the page takes only the code
     * that comes with the state it sent.
     */
    fun ours(url: Uri): Uri? {
        val path = url.path.orEmpty()
        if ((url.scheme != "https" && url.scheme != "http") || path.startsWith("/api/")) return null
        val back = url.encodedFragment?.startsWith("strava=") == true && path.length < 2
        if (!back && !ofServer(url)) return null
        return url.buildUpon().scheme("https").encodedAuthority(HOST).apply { if (path.isEmpty()) path("/") }.build()
    }

    /** Linking Strava is a round trip through the server and Strava's pages, in the same web view. */
    fun stays(url: Uri): Boolean {
        val path = url.path.orEmpty()
        if (own(url) || (ofServer(url) && path.startsWith("/api/strava/"))) return true
        val host = url.host?.lowercase() ?: return false
        return url.scheme == "https" && (host == "strava.com" || host.endsWith(".strava.com") || path == "/api/strava/back")
    }

    private fun file(asked: String): WebResourceResponse {
        // A path without a dot is a screen of the page (/ABCD, a group), as the server has it.
        val path = if (asked.contains('.')) asked else "index.html"
        val type = TYPES[path.substringAfterLast('.')] ?: "application/octet-stream"
        val code = if (type.startsWith("text/") || type.endsWith("json")) "utf-8" else null
        return try {
            val data = assets.open(path)
            // All of it is there at once: its size, for the page's loading bar.
            WebResourceResponse(type, code, 200, "OK", mapOf("Content-Length" to data.available().toString(), "Cache-Control" to "no-cache"), data)
        } catch (_: FileNotFoundException) {
            WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), "".byteInputStream())
        }
    }

    companion object {
        /** The address androidx.webkit keeps for this: nobody can have it on the internet. */
        const val HOST = WebViewAssetLoader.DEFAULT_DOMAIN
        const val ORIGIN = "https://$HOST"
        val HOME: Uri = Uri.parse("$ORIGIN/")
        private val TYPES = mapOf("html" to "text/html", "js" to "text/javascript", "css" to "text/css", "txt" to "text/plain", "json" to "application/json",
            "svg" to "image/svg+xml", "png" to "image/png", "webp" to "image/webp", "jpg" to "image/jpeg", "woff2" to "font/woff2")
    }
}
