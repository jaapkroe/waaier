package nl.yannie.waaier

import android.Manifest.permission.CAMERA
import android.Manifest.permission.RECORD_AUDIO
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.bluetooth.BluetoothAdapter
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import android.window.OnBackInvokedDispatcher
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject

/**
 * Indoor Tourist on an Android phone or tablet (docs/apps.md): the web app, which
 * lies in this app (Site), in a web view, and what a web view lacks added by
 * the shell: Bluetooth for the trainer and the sensors, sharing and saving,
 * the screen kept on. The page reaches under the system's bars and the
 * camera and keeps clear of them itself. During a ride the bars are gone.
 * Its pages, and Strava's while it is linked, stay in the app; any other
 * address opens in the phone's browser.
 */
class MainActivity : Activity(), Shell {
    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    private lateinit var site: Site
    private lateinit var files: Files
    private lateinit var bluetooth: Bluetooth
    private val pass = lazy { Pass(this) } // Play is asked only when the page asks
    private var page: JavaScriptReplyProxy? = null // the page's end of the port
    private var list: DeviceList? = null
    private var problem: View? = null
    private var lastGone = -CRASH_WINDOW
    private var riding = false
    private var heat = 0
    private var insets = JSONObject()

    private val asked = HashMap<Int, (Boolean) -> Unit>() // whom a permission or a switched-on Bluetooth is for
    private var number = 0
    private var choosing: ValueCallback<Array<Uri>>? = null
    private val refused = HashSet<String>()

    private val warmer = PowerManager.OnThermalStatusChangedListener { status ->
        heat = level(status)
        send(heatNow())
    }

    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        site = Site(this)
        files = Files(this)
        bluetooth = Bluetooth(this, this)
        @Suppress("DEPRECATION") window.setDecorFitsSystemWindows(false) // before Android 15; there it always is so
        root = FrameLayout(this).apply { setBackgroundColor(Look.SKY) }
        root.setOnApplyWindowInsetsListener { _, i -> edges(i) }
        setContentView(root)
        // Dark letters in the bars, on the page's light sky.
        val dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.insetsController?.setSystemBarsAppearance(dark, dark)
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
        getSystemService(PowerManager::class.java).addThermalStatusListener(mainExecutor, warmer)
        open(Site.HOME)
    }

    override fun onDestroy() {
        getSystemService(PowerManager::class.java).removeThermalStatusListener(warmer)
        bluetooth.close()
        if (pass.isInitialized()) pass.value.close()
        web.destroy()
        super.onDestroy()
    }

    // ---------- the page ----------

    /** A web view with the page in it, in the place of the one before. */
    @SuppressLint("SetJavaScriptEnabled")
    private fun open(url: Uri) {
        if (::web.isInitialized) { root.removeView(web); web.destroy() }
        page = null
        web = WebView(this).apply {
            setBackgroundColor(Look.SKY)
            overScrollMode = View.OVER_SCROLL_NEVER
            webViewClient = client
            webChromeClient = chrome
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = false
                allowContentAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                textZoom = 100 // the page has large numbers of its own, and its screens are measured without
                // The page and the server's log can tell the app from Chrome.
                userAgentString = "$userAgentString IndoorTourist/${packageManager.getPackageInfo(packageName, 0).versionName}"
            }
        }
        // An app without a server is for trying out: that one, and one built to look into, can be read from a computer (probe.mjs).
        WebView.setWebContentsDebuggingEnabled(site.server == null || applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "indoorTouristPort", setOf(Site.ORIGIN)) { _, message, _, main, proxy ->
                message.data?.let { if (main) { page = proxy; call(JSONObject(it), proxy) } }
            }
        }
        root.addView(web, 0, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        web.loadUrl(url.toString())
    }

    private val client = object : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = site.answer(request.url)

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (!request.isForMainFrame) return false
            site.ours(url)?.let { view.loadUrl(it.toString()); return true }
            if (site.stays(url)) return false
            if (url.scheme in listOf("http", "https", "mailto", "tel")) start(Intent(Intent.ACTION_VIEW, url))
            return true
        }

        // A new page: the old one's Bluetooth connections go, as in a browser, and its screen may sleep.
        override fun onPageStarted(view: WebView, url: String, icon: android.graphics.Bitmap?) {
            bluetooth.reset()
            ride(false)
        }

        override fun onPageFinished(view: WebView, url: String) { if (site.own(Uri.parse(url))) hideProblem() }

        // A page of Strava's that does not come: a word and a way back, not the web view's own error.
        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) unreachable()
        }

        // The page's process ended (memory, or a fault): the app stays, and the page starts again;
        // one that ends again at once gets a message instead.
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            bluetooth.reset()
            ride(false)
            val now = SystemClock.elapsedRealtime()
            val again = now - lastGone < CRASH_WINDOW
            lastGone = now
            open(if (again) Uri.parse("about:blank") else Site.HOME)
            if (again) unreachable()
            return true
        }
    }

    private val chrome = object : WebChromeClient() {
        // A call: the camera and the microphone, for our own page, once the person allows them for the app.
        override fun onPermissionRequest(request: PermissionRequest) {
            val want = request.resources.mapNotNull {
                when (it) {
                    PermissionRequest.RESOURCE_VIDEO_CAPTURE -> it to CAMERA
                    PermissionRequest.RESOURCE_AUDIO_CAPTURE -> it to RECORD_AUDIO
                    else -> null
                }
            }
            if (!site.own(request.origin) || want.isEmpty()) return request.deny()
            // The others may be in the same house: from Android 17 on that takes a permission too.
            val near = if (Build.VERSION.SDK_INT >= 37) listOf(LOCAL_NETWORK) else emptyList()
            allow(want.map { it.second } + near) {
                val given = want.filter { (_, p) -> has(p) }.map { it.first }
                if (given.isEmpty()) request.deny() else request.grant(given.toTypedArray())
            }
        }

        // A route or a training of one's own, a backup. Any file: Android knows no type for most of these.
        override fun onShowFileChooser(view: WebView, answer: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            choosing?.onReceiveValue(null)
            choosing = answer
            val pick = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
            return try { @Suppress("DEPRECATION") startActivityForResult(pick, CHOOSE); true } catch (_: ActivityNotFoundException) { choosing = null; false }
        }

        override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult): Boolean {
            AlertDialog.Builder(this@MainActivity).setMessage(message).setPositiveButton("OK", null).setOnDismissListener { result.confirm() }.show()
            return true
        }

        // confirm(): deleting a ride or a workout.
        override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean {
            var yes = false
            AlertDialog.Builder(this@MainActivity).setMessage(message).setPositiveButton("OK") { _, _ -> yes = true }
                .setNegativeButton(Words.t("Annuleren", "Cancel", "Abbrechen", "Annuler"), null).setOnDismissListener { if (yes) result.confirm() else result.cancel() }.show()
            return true
        }
    }

    /** What did not come, over the page, with a button back to Indoor Tourist. */
    private fun unreachable() {
        if (problem != null) return
        val px = resources.displayMetrics.density
        val cover = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Look.SKY)
            isClickable = true
            setPadding((24 * px).toInt(), 0, (24 * px).toInt(), 0)
            addView(TextView(context).apply {
                text = Words.t("Deze pagina komt niet. Is er internet?",
                    "This page does not come. Is there internet?",
                    "Diese Seite lädt nicht. Hast du Internet?",
                    "Cette page ne s’affiche pas. As-tu Internet ?")
                setTextColor(Look.INK)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
                gravity = Gravity.CENTER
                setPadding(0, 0, 0, (20 * px).toInt())
            })
            addView(Button(context).apply {
                text = Words.t("Terug naar Indoor Tourist", "Back to Indoor Tourist", "Zurück zu Indoor Tourist", "Retour à Indoor Tourist")
                isAllCaps = false
                setTextColor(Look.PAPER)
                backgroundTintList = android.content.res.ColorStateList.valueOf(Look.GO)
                minimumHeight = (56 * px).toInt()
                setOnClickListener { web.loadUrl(Site.HOME.toString()) }
            }, LinearLayout.LayoutParams(-2, -2))
        }
        problem = cover
        root.addView(cover, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
    }

    private fun hideProblem() {
        problem?.let(root::removeView)
        problem = null
    }

    // Before Android 13 back comes here; from then on to what onCreate registers.
    @SuppressLint("GestureBackNavigation")
    @Deprecated("Android 12")
    override fun onBackPressed() = back()

    /** Back: a sheet closes, a screen goes back; at home the app goes away, and stays as it is (bridge.js). */
    private fun back() {
        val here = web.url?.let(Uri::parse)
        if (problem != null) web.loadUrl(Site.HOME.toString())
        else if (here != null && !site.own(here)) { if (web.canGoBack()) web.goBack() else web.loadUrl(Site.HOME.toString()) }
        else web.evaluateJavascript("window.__indoorTourist?.({ type: 'back' }) ?? false") { if (it != "true") moveTaskToBack(true) }
    }

    // ---------- the page's calls ----------

    /** A call {n, op, ...}, answered as {n, value} or {n, error}. */
    @SuppressLint("RequiresFeature")
    private fun call(m: JSONObject, from: JavaScriptReplyProxy) {
        val n = m.optInt("n")
        val reply: Reply = { value, error ->
            from.postMessage(JSONObject().put("n", n).apply { if (error != null) put("error", error) else put("value", value ?: JSONObject.NULL) }.toString())
        }
        try {
            when (val op = m.optString("op")) {
                "hello" -> reply(JSONObject().put("platform", "android").put("news", JSONArray(listOf(heatNow(), insets))), null)
                "awake" -> { ride(m.optBoolean("on")); reply(null, null) }
                "settings" -> { start(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null))); reply(null, null) }
                "share" -> { start(files.share(m)); reply(null, null) }
                "save" -> {
                    files.save(m)
                    Toast.makeText(this, Words.t("Bewaard in Downloads",
                        "Saved in Downloads",
                        "In Downloads gespeichert",
                        "Enregistré dans Téléchargements"), Toast.LENGTH_LONG).show()
                    reply(null, null)
                }
                "pass", "buy", "restore" -> pass.value.answer(op, m.optString("product"), reply)
                else -> bluetooth.handle(op, m, reply)
            }
        } catch (e: Exception) {
            reply(null, "DataError: ${e.message}")
        }
    }

    @SuppressLint("RequiresFeature") // there is a page to speak to only where there is a port (open)
    override fun send(event: JSONObject) { page?.postMessage(JSONObject().put("event", event).toString()) }

    /**
     * A ride is on: the page keeps the screen on for it (`awake`). Then the
     * bars are gone, a swipe from the edge shows them for a moment, and the
     * screen draws 60 pictures a second, not 120: the 3D world gains nothing by
     * more, and the phone stays cooler and lasts longer.
     */
    private fun ride(on: Boolean) {
        if (riding == on) return
        riding = on
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.insetsController?.apply {
            systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            if (on) hide(WindowInsets.Type.systemBars()) else show(WindowInsets.Type.systemBars())
        }
        window.attributes = window.attributes.apply { preferredDisplayModeId = if (on) calm() else 0 }
    }

    /** The screen's mode of some 60 pictures a second at the size it has now; 0, no wish, when it has none. */
    private fun calm(): Int {
        val now = display?.mode ?: return 0
        if (now.refreshRate < 61) return 0
        return display?.supportedModes?.firstOrNull { it.physicalWidth == now.physicalWidth && it.physicalHeight == now.physicalHeight && it.refreshRate in 59f..61f }?.modeId ?: 0
    }

    /** What the bars and the camera take of the edges, for the page, in its pixels; the keyboard pushes the page up. */
    private fun edges(i: WindowInsets): WindowInsets {
        val bars = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
        val keys = i.getInsets(WindowInsets.Type.ime()).bottom
        root.setPadding(0, 0, 0, keys)
        val px = resources.displayMetrics.density.toDouble()
        val now = JSONObject().put("type", "insets").put("l", bars.left / px).put("t", bars.top / px).put("r", bars.right / px).put("b", if (keys > 0) 0.0 else bars.bottom / px)
        if (now.toString() != insets.toString()) { insets = now; send(now) }
        return WindowInsets.CONSUMED
    }

    private fun heatNow() = JSONObject().put("type", "heat").put("level", heat)

    private fun start(intent: Intent) {
        try { startActivity(intent) } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, Words.t("Er is geen app die dit opent.",
                "There is no app that opens this.",
                "Keine App kann das öffnen.",
                "Aucune application ne peut ouvrir ceci."), Toast.LENGTH_LONG).show()
        }
    }

    // ---------- asking the person ----------

    private fun has(permission: String) = checkSelfPermission(permission) == PERMISSION_GRANTED

    override fun allow(permissions: List<String>, answer: (Boolean) -> Unit) {
        val ask = permissions.filterNot(::has)
        if (ask.isEmpty()) return answer(true)
        asked[++number] = answer
        requestPermissions(ask.toTypedArray(), number)
    }

    override fun refused(permissions: List<String>) = permissions.any { it in refused && !has(it) }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        // A no after which Android asks no more; it does not say so, but no longer wants it explained either.
        for ((i, p) in permissions.withIndex()) if (results[i] != PERMISSION_GRANTED && !shouldShowRequestPermissionRationale(p)) refused.add(p)
        asked.remove(code)?.invoke(results.isNotEmpty() && results.all { it == PERMISSION_GRANTED })
    }

    @SuppressLint("MissingPermission") // Bluetooth asked for it before
    override fun turnOn(answer: (Boolean) -> Unit) {
        asked[++number] = answer
        @Suppress("DEPRECATION") startActivityForResult(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), number)
    }

    @Deprecated("AndroidX has another way, and no other use here")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        if (code == CHOOSE) {
            val clip = data?.clipData
            val picked = if (clip != null) (0 until clip.itemCount).map { clip.getItemAt(it).uri } else listOfNotNull(data?.data)
            choosing?.onReceiveValue(if (result == RESULT_OK && picked.isNotEmpty()) picked.toTypedArray() else null)
            choosing = null
        } else {
            asked.remove(code)?.invoke(result == RESULT_OK)
        }
    }

    override fun showList(choices: Choices) { list = DeviceList(this, choices).apply { show() } }
    override fun hideList() { list?.hide(); list = null }

    companion object {
        /** The page's process may end once more within this long before the app gives up on it. */
        const val CRASH_WINDOW = 10_000L
        const val CHOOSE = 30_000
        const val LOCAL_NETWORK = "android.permission.ACCESS_LOCAL_NETWORK"

        /** Android's heat as the page has it (heat in web/js/where.js): 0 cool, 1 warm, 2 it slows down, 3 about to stop. */
        fun level(status: Int) = when {
            status >= PowerManager.THERMAL_STATUS_CRITICAL -> 3
            status == PowerManager.THERMAL_STATUS_SEVERE -> 2
            status >= PowerManager.THERMAL_STATUS_LIGHT -> 1
            else -> 0
        }
    }
}
