package nl.yannie.waaier

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.Window
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.ProgressBar
import android.widget.TextView

/**
 * The devices in reach that fit what the page asked for, as they turn up
 * (Bluetooth); the person taps one. Named ones first, in the order they
 * came, so a row does not move away from a finger.
 */
class Choices(val choose: (String) -> Unit, val cancel: () -> Unit) {
    data class Device(val id: String, val name: String?, val bars: Int)

    private val devices = ArrayList<Device>()
    var changed: () -> Unit = {}
    val shown: List<Device> get() = devices.filter { it.name != null } + devices.filter { it.name == null }

    fun saw(id: String, name: String?, rssi: Int) {
        val i = devices.indexOfFirst { it.id == id }
        val d = Device(id, name ?: devices.getOrNull(i)?.name, bars(rssi))
        if (i < 0) devices.add(d) else if (devices[i] == d) return else devices[i] = d
        changed()
    }

    fun name(id: String): String? = devices.firstOrNull { it.id == id }?.name

    companion object {
        /** dBm as one to four bars; 127 is "not known". */
        fun bars(rssi: Int) = if (rssi == 127 || rssi < -88) 1 else if (rssi < -76) 2 else if (rssi < -64) 3 else 4
    }
}

/** The list on the screen: from the bottom, no wider than a phone on a tablet. */
class DeviceList(private val activity: Activity, private val choices: Choices) {
    private val px = activity.resources.displayMetrics.density
    private fun dp(v: Int) = (v * px).toInt()
    private var dialog: Dialog? = null

    fun show() {
        val d = Dialog(activity, R.style.DeviceList)
        d.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val rows = Rows()
        val list = ListView(activity).apply {
            adapter = rows
            divider = null
            setOnItemClickListener { _, _, i, _ -> rows.shown.getOrNull(i)?.let { choices.choose(it.id) } }
        }
        val searching = LinearLayout(activity).apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(48)
            addView(ProgressBar(activity).apply { indeterminateTintList = android.content.res.ColorStateList.valueOf(Look.GO) }, LinearLayout.LayoutParams(dp(24), dp(24)))
            addView(text(Words.t("Zoeken…", "Searching…", "Suche…", "Recherche…"), 16f).apply { setPadding(dp(12), 0, 0, 0) })
        }
        val sheet = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply { setColor(Look.PAPER); cornerRadii = floatArrayOf(dp(20).toFloat(), dp(20).toFloat(), dp(20).toFloat(), dp(20).toFloat(), 0f, 0f, 0f, 0f) }
            setPadding(dp(20), dp(20), dp(20), dp(12))
            addView(text(Words.t("Kies een apparaat", "Choose a device", "Wähle ein Gerät", "Choisis un appareil"), 20f, bold = true).apply { isAccessibilityHeading = true })
            addView(searching)
            addView(list, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
            addView(text(Words.t("Staat je trainer er niet bij? Trap even, dan wordt hij wakker. Is hij met een andere app verbonden, sluit die dan eerst.",
                "Is your trainer not listed? Pedal a little to wake it up. If another app is connected to it, close that app first.",
                "Ist dein Trainer nicht dabei? Tritt kurz, dann wacht er auf. Ist er mit einer anderen App verbunden, schließ die zuerst.",
                "Ton home-trainer n’est pas dans la liste ? Pédale un peu pour le réveiller. S’il est connecté à une autre application, ferme-la d’abord."), 14f).apply { setPadding(0, dp(8), 0, dp(8)) })
            addView(Button(activity, null, 0, android.R.style.Widget_Material_Button_Borderless).apply {
                text = Words.t("Annuleren", "Cancel", "Abbrechen", "Annuler")
                setTextColor(Look.GO)
                isAllCaps = false
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
                minimumHeight = dp(48)
                setOnClickListener { choices.cancel() }
            }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        }
        // Clear of the system's bars, which the window lies under.
        sheet.setOnApplyWindowInsetsListener { v, insets ->
            v.setPadding(dp(20), dp(20), dp(20), dp(12) + insets.getInsets(android.view.WindowInsets.Type.systemBars()).bottom)
            insets
        }
        d.setContentView(sheet)
        d.setOnCancelListener { choices.cancel() } // back, or a tap beside it
        d.window?.apply {
            setBackgroundDrawableResource(android.R.color.transparent)
            setGravity(Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL)
            val screen = activity.window.decorView
            setLayout(minOf(screen.width, dp(520)), minOf(screen.height * 3 / 4, dp(560)))
        }
        choices.changed = { rows.shown = choices.shown; rows.notifyDataSetChanged() }
        dialog = d
        d.show()
    }

    fun hide() {
        choices.changed = {}
        dialog?.setOnCancelListener(null)
        dialog?.dismiss()
        dialog = null
    }

    private fun text(s: String, sp: Float, bold: Boolean = false) = TextView(activity).apply {
        text = s
        setTextColor(Look.INK)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    private inner class Rows : BaseAdapter() {
        var shown = choices.shown
        override fun getCount() = shown.size
        override fun getItem(i: Int) = shown[i]
        override fun getItemId(i: Int) = shown[i].id.hashCode().toLong()
        override fun hasStableIds() = true
        override fun getView(i: Int, old: View?, parent: ViewGroup): View {
            val d = shown[i]
            val row = old as? LinearLayout ?: LinearLayout(activity).apply {
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(56)
                addView(text("", 18f).apply { maxLines = 2; ellipsize = TextUtils.TruncateAt.END }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                addView(Bars(activity), LinearLayout.LayoutParams(dp(24), dp(20)))
            }
            (row.getChildAt(0) as TextView).apply {
                text = d.name ?: Words.t("Apparaat zonder naam", "Device without a name", "Gerät ohne Namen", "Appareil sans nom")
                alpha = if (d.name == null) 0.7f else 1f
            }
            (row.getChildAt(1) as Bars).bars = d.bars
            return row
        }
    }

    /** How strong the device is heard, one to four bars. */
    private class Bars(context: Context) : View(context) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        var bars = 0
            set(v) {
                field = v
                contentDescription = Words.t("bereik $v van 4", "signal $v of 4", "Signal $v von 4", "signal $v sur 4")
                invalidate()
            }

        override fun onDraw(canvas: Canvas) {
            val w = width / 7f
            for (i in 0 until 4) {
                paint.color = if (i < bars) Look.GO else Color.argb(50, 0x22, 0x22, 0x3b)
                canvas.drawRoundRect(i * 2 * w, height * (3 - i) / 4f, (i * 2 + 1) * w, height.toFloat(), w / 3, w / 3, paint)
            }
        }
    }
}
