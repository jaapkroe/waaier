package nl.yannie.waaier

import android.Manifest.permission.BLUETOOTH_CONNECT
import android.Manifest.permission.BLUETOOTH_SCAN
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattCharacteristic.PROPERTY_BROADCAST
import android.bluetooth.BluetoothGattCharacteristic.PROPERTY_INDICATE
import android.bluetooth.BluetoothGattCharacteristic.PROPERTY_NOTIFY
import android.bluetooth.BluetoothGattCharacteristic.PROPERTY_READ
import android.bluetooth.BluetoothGattCharacteristic.PROPERTY_SIGNED_WRITE
import android.bluetooth.BluetoothGattCharacteristic.PROPERTY_WRITE
import android.bluetooth.BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothStatusCodes
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** What Bluetooth needs of the app round it (MainActivity). */
interface Shell {
    /** News for the page: window.__indoorTourist. */
    fun send(event: JSONObject)
    /** Asks the person for these; the answer is whether all are given. */
    fun allow(permissions: List<String>, answer: (Boolean) -> Unit)
    /** Asks the person to turn Bluetooth on. */
    fun turnOn(answer: (Boolean) -> Unit)
    /** A no for good: Android asks no more, only the app's settings can still change it. */
    fun refused(permissions: List<String>): Boolean
    fun showList(choices: Choices)
    fun hideList()
}

/**
 * Web Bluetooth's calls from the page (app/bridge.js) on Android's GATT
 * (docs/apps.md, "The bridge"), as ios/IndoorTourist/Bluetooth.swift has them on an
 * iPhone's. Services and characteristics go by their full UUID in small
 * letters; values travel as base64. Every call is answered once: with a
 * value, or with an error the bridge makes the browser's. What is different
 * here: a device takes one question at a time (Queue), a longer packet than
 * 20 bytes has to be agreed on first, a characteristic notifies only once
 * its descriptor is written, and a connection often fails the first time.
 * Everything runs on the main thread, Android's answers included.
 */
@SuppressLint("MissingPermission") // asked for in ready(), before anything else
class Bluetooth(private val context: Context, private val shell: Shell) {
    private class Link(val device: BluetoothDevice, val queue: Queue) {
        var gatt: BluetoothGatt? = null
        var connecting: Reply? = null
        var on = false // the page has been told it is connected
        var found = false // its services are known
        var tries = 0
    }

    private val main = Handler(Looper.getMainLooper())
    private val manager = context.getSystemService(BluetoothManager::class.java)
    private val adapter: BluetoothAdapter? =
        manager?.adapter?.takeIf { context.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE) }
    private val known = HashMap<String, BluetoothDevice>()
    private val links = HashMap<String, Link>()
    private val heard = HashSet<String>() // the devices Android has heard since the app started
    private val sought = HashMap<String, Link>() // those to connect to as soon as it does (seek)
    private val store = context.getSharedPreferences("bluetooth", Context.MODE_PRIVATE)

    // The open list: whom to answer, and what fits.
    private var picking: Reply? = null
    private var choices: Choices? = null
    private var filters = emptyList<Filter>()
    private var wanted = emptySet<String>()
    private var all = false

    // Bluetooth turned off: Android tells a connection nothing then.
    private val radio = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            if (i.getIntExtra(BluetoothAdapter.EXTRA_STATE, 0) != BluetoothAdapter.STATE_TURNING_OFF) return
            endPick(off())
            for (l in links.values.toList()) gone(l, OFFLINE)
        }
    }

    init { context.registerReceiver(radio, IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED)) }

    fun close() {
        reset()
        context.unregisterReceiver(radio)
    }

    fun handle(op: String, m: JSONObject, reply: Reply) {
        when (op) {
            "available" -> return if (adapter == null) reply(null, NONE) else reply(!shell.refused(PERMISSIONS), null)
            "request" -> return request(m, reply)
            "devices" -> return reply(devices(), null)
            "forget" -> {
                keep(kept().filter { it.optString("id") != m.optString("id") })
                return reply(null, null)
            }
        }
        val id = m.optString("id")
        val device = known[id] ?: return reply(null, "NotFoundError: " + Words.t("Dat apparaat is onbekend.",
            "That device is not known.",
            "Dieses Gerät ist unbekannt.",
            "Cet appareil est inconnu."))
        when (op) {
            "connect" -> return connect(device, reply)
            "disconnect" -> {
                links[id]?.let { gone(it, "AbortError: Connection attempt was aborted.", told = false) }
                return reply(null, null)
            }
        }
        val link = links[id]
        val gatt = link?.gatt
        if (link == null || gatt == null || !link.on) return reply(null, OFFLINE)
        when (op) {
            "services" -> services(link, gatt, reply)
            "characteristics" -> {
                val service = m.optString("service")
                val s = gatt.services.firstOrNull { it.uuid.toString() == service }
                    ?: return reply(null, "NotFoundError: No Services matching UUID $service found in Device.")
                reply(JSONArray(s.characteristics.map(::describe)), null)
            }
            "notify", "write", "read" -> {
                val c = gatt.services.firstOrNull { it.uuid.toString() == m.optString("service") }
                    ?.characteristics?.firstOrNull { it.uuid.toString() == m.optString("char") }
                    ?: return reply(null, "InvalidStateError: GATT Characteristic no longer exists.")
                when (op) {
                    "notify" -> notify(link, gatt, c, m.optBoolean("on", true), reply)
                    "write" -> write(link, gatt, c, m, reply)
                    else -> if (c.can(PROPERTY_READ)) link.queue.add("read " + key(c), reply) { gatt.readCharacteristic(c) } else reply(null, NOT_PERMITTED)
                }
            }
            else -> reply(null, "NotSupportedError: $op")
        }
    }

    /** The page was left or loaded again: as in a browser, its connections go. */
    fun reset() {
        endPick(LEFT)
        for (l in links.values.toList()) gone(l, LEFT, told = false)
    }

    // ---------- the radio ----------

    /** Runs go once Bluetooth may be used and is on; the first time Android asks the person. */
    private fun ready(reply: Reply, go: (BluetoothAdapter) -> Unit) {
        val adapter = adapter ?: return reply(null, NONE)
        shell.allow(PERMISSIONS) { yes ->
            if (!yes) {
                reply(null, "NotAllowedError: " + Words.t("Indoor Tourist mag Bluetooth niet gebruiken. Sta Apparaten in de buurt toe.",
                    "Indoor Tourist may not use Bluetooth. Allow Nearby devices.",
                    "Indoor Tourist darf Bluetooth nicht benutzen. Erlaube Geräte in der Nähe.",
                    "Indoor Tourist n’a pas le droit d’utiliser le Bluetooth. Autorise Appareils à proximité."))
            } else if (adapter.isEnabled) {
                go(adapter)
            } else {
                shell.turnOn { on -> if (on) go(adapter) else reply(null, off()) }
            }
        }
    }

    // ---------- choosing ----------

    private fun request(m: JSONObject, reply: Reply) {
        if (picking != null) return reply(null, busy())
        val f = m.optJSONArray("filters").objects().map {
            Filter(it.optJSONArray("services").strings(), it.text("name"), it.text("namePrefix"))
        }
        val w = (m.optJSONArray("filters").objects().flatMap { it.optJSONArray("services").strings() } + m.optJSONArray("optional").strings()).toSet()
        ready(reply) { adapter ->
            if (picking != null) return@ready reply(null, busy())
            val scanner = adapter.bluetoothLeScanner ?: return@ready reply(null, off())
            picking = reply
            filters = f
            wanted = w
            all = m.optBoolean("all")
            val list = Choices(::chose) { endPick("NotFoundError: User cancelled the requestDevice() chooser.") }
            choices = list
            shell.showList(list)
            // A device connected to the phone already, by this app or another, does not announce itself.
            for (d in manager.getConnectedDevices(BluetoothProfile.GATT)) {
                val said = d.uuids.orEmpty().map { it.uuid.toString() }.toSet()
                if (said.any { it in wanted } || fits(d.name, said)) saw(d, d.name, -60)
            }
            scanner.startScan(null, ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scan)
        }
    }

    private fun fits(name: String?, services: Set<String>) = all || filters.any { it.matches(name, services) }

    private val scan = object : ScanCallback() {
        override fun onScanResult(type: Int, r: ScanResult) {
            val name = r.scanRecord?.deviceName ?: r.device.name
            val said = r.scanRecord?.serviceUuids.orEmpty().map { it.uuid.toString() }.toSet()
            heard.add(r.device.address)
            if (fits(name, said)) saw(r.device, name, r.rssi)
        }

        override fun onScanFailed(code: Int) {
            if (code != SCAN_FAILED_ALREADY_STARTED) endPick("NetworkError: " + Words.t("Zoeken lukt nu niet. Probeer het zo nog eens.",
                "Searching does not work now. Try again in a moment.",
                "Die Suche klappt gerade nicht. Versuch es gleich noch einmal.",
                "La recherche ne marche pas pour l’instant. Réessaie dans un moment."))
        }
    }

    private fun saw(d: BluetoothDevice, name: String?, rssi: Int) {
        if (picking == null) return
        known[d.address] = d
        choices?.saw(d.address, name, rssi)
    }

    private fun chose(id: String) {
        val name = choices?.name(id)
        val device = JSONObject().put("id", id).apply { if (name != null) put("name", name) }
        keep((listOf(device) + kept().filter { it.optString("id") != id }).take(8))
        endPick(null, device)
    }

    /** The devices chosen last, the latest first, also of before the app was closed: {id, name}. */
    private fun kept(): List<JSONObject> = JSONArray(store.getString("devices", "[]")).objects()
    private fun keep(devices: List<JSONObject>) = store.edit().putString("devices", JSONArray(devices).toString()).apply()

    /** None while Bluetooth is off, or the page would have Android ask for it as the app opens. */
    private fun devices(): JSONArray {
        val adapter = adapter?.takeIf { it.isEnabled } ?: return JSONArray()
        return JSONArray(kept().onEach { d -> known.getOrPut(d.optString("id")) { adapter.getRemoteDevice(d.optString("id")) } })
    }

    /** The list closes: with the device chosen, or with why there is none. */
    private fun endPick(error: String?, value: Any? = null) {
        val reply = picking ?: return
        picking = null
        choices = null
        if (adapter?.isEnabled == true) adapter.bluetoothLeScanner?.stopScan(scan)
        shell.hideList()
        reply(value, error)
    }

    // ---------- connecting ----------

    private fun connect(d: BluetoothDevice, reply: Reply) = ready(reply) { adapter ->
        val old = links[d.address]
        if (old?.on == true) return@ready reply(null, null)
        if (old != null) gone(old, "AbortError: Connection attempt was aborted.", told = false)
        val link = Link(d, Queue { ms, then -> main.postDelayed(then, ms) })
        link.connecting = reply
        links[d.address] = link
        if (d.address in heard || manager.getConnectedDevices(BluetoothProfile.GATT).any { it.address == d.address }) open(link) else seek(adapter, link)
    }

    /**
     * Android connects well only to a device it has heard since it started: one of before that is listened for first. One search for
     * all of them, as Android allows five in half a minute.
     */
    private fun seek(adapter: BluetoothAdapter, link: Link) {
        val scanner = adapter.bluetoothLeScanner ?: return gone(link, off())
        val first = sought.isEmpty()
        sought[link.device.address] = link
        if (first) scanner.startScan(null, ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_BALANCED).build(), ear)
    }

    private val ear = object : ScanCallback() {
        override fun onScanResult(type: Int, r: ScanResult) {
            heard.add(r.device.address)
            val link = found(r.device.address) ?: return
            if (links[link.device.address] === link && link.gatt == null) open(link)
        }
    }

    /** Sought no more; the search ends with the last of them. */
    private fun found(address: String): Link? {
        val link = sought.remove(address) ?: return null
        if (sought.isEmpty() && adapter?.isEnabled == true) adapter.bluetoothLeScanner?.stopScan(ear)
        return link
    }

    private fun open(link: Link) {
        @Suppress("DEPRECATION") // since Android 17 with an object of settings, which the ones before do not know
        link.gatt = link.device.connectGatt(context, false, Answers(link), BluetoothDevice.TRANSPORT_LE, BluetoothDevice.PHY_LE_1M_MASK, main)
    }

    /** The link ends here, by the page, the device or the phone; told: the page hears that it dropped off. */
    private fun gone(link: Link, error: String, told: Boolean = true) {
        if (links[link.device.address] !== link) return
        links.remove(link.device.address)
        found(link.device.address)
        link.gatt?.run { disconnect(); close() }
        link.gatt = null
        val was = link.on
        link.on = false
        link.connecting?.invoke(null, error)
        link.connecting = null
        link.queue.clear(error)
        if (was && told) shell.send(JSONObject().put("type", "disconnected").put("id", link.device.address))
    }

    /** What Android answers for one connection; from one that is over nothing counts any more. */
    private inner class Answers(private val link: Link) : BluetoothGattCallback() {
        private fun mine(gatt: BluetoothGatt) = link.gatt === gatt

        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, state: Int) {
            if (!mine(gatt)) return
            if (state == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                // Longer packets first: a record of a trainer is longer than the 20 bytes there is room for
                // otherwise, and would come cut off. A device that will not is connected all the same.
                link.queue.add("mtu", { _, _ ->
                    if (mine(gatt)) {
                        link.on = true
                        link.connecting?.invoke(null, null)
                        link.connecting = null
                    }
                }) { gatt.requestMtu(MTU).also { if (it) main.postDelayed({ link.queue.came("mtu", null) }, MTU_PATIENCE) } }
            } else if (state == BluetoothProfile.STATE_DISCONNECTED) {
                // Android's radio often fails the first time (status 133): tried again, not the page's worry.
                if (link.connecting != null && ++link.tries < CONNECT_TRIES) {
                    gatt.close()
                    link.gatt = null
                    link.queue.clear(OFFLINE)
                    main.postDelayed({ if (links[link.device.address] === link && link.gatt == null) open(link) }, AGAIN)
                } else {
                    gone(link, if (link.connecting != null) "NetworkError: Connection failed ($status)." else OFFLINE)
                }
            }
        }

        override fun onMtuChanged(gatt: BluetoothGatt, mtu: Int, status: Int) { if (mine(gatt)) link.queue.came("mtu", null) }

        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            if (!mine(gatt)) return
            link.found = status == BluetoothGatt.GATT_SUCCESS
            link.queue.came("services", null, failed(status))
        }

        override fun onServiceChanged(gatt: BluetoothGatt) { if (mine(gatt)) link.found = false }

        override fun onDescriptorWrite(gatt: BluetoothGatt, d: BluetoothGattDescriptor, status: Int) {
            if (mine(gatt)) link.queue.came("notify " + key(d.characteristic), null, failed(status))
        }

        override fun onCharacteristicWrite(gatt: BluetoothGatt, c: BluetoothGattCharacteristic, status: Int) {
            if (mine(gatt)) link.queue.came("write " + key(c), null, failed(status))
        }

        override fun onCharacteristicRead(gatt: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray, status: Int) {
            if (mine(gatt)) link.queue.came("read " + key(c), base64(value), failed(status))
        }

        override fun onCharacteristicChanged(gatt: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray) {
            if (!mine(gatt)) return
            shell.send(JSONObject().put("type", "value").put("id", link.device.address)
                .put("service", c.service.uuid.toString()).put("char", c.uuid.toString()).put("value", base64(value)))
        }

        // Before Android 13 the value is in the characteristic.
        @Deprecated("Android 12")
        override fun onCharacteristicRead(gatt: BluetoothGatt, c: BluetoothGattCharacteristic, status: Int) =
            @Suppress("DEPRECATION") onCharacteristicRead(gatt, c, c.value ?: ByteArray(0), status)

        @Deprecated("Android 12")
        override fun onCharacteristicChanged(gatt: BluetoothGatt, c: BluetoothGattCharacteristic) =
            @Suppress("DEPRECATION") onCharacteristicChanged(gatt, c, c.value ?: ByteArray(0))
    }

    private fun failed(status: Int) = if (status == BluetoothGatt.GATT_SUCCESS) null else "NetworkError: GATT operation failed ($status)."

    // ---------- services, notifications, writes ----------

    private fun services(link: Link, gatt: BluetoothGatt, reply: Reply) {
        val answer: Reply = { _, error -> if (error != null) reply(null, error) else reply(JSONArray(gatt.services.map { it.uuid.toString() }), null) }
        if (link.found) answer(null, null) else link.queue.add("services", answer) { gatt.discoverServices() }
    }

    private fun notify(link: Link, gatt: BluetoothGatt, c: BluetoothGattCharacteristic, on: Boolean, reply: Reply) {
        if (!c.can(PROPERTY_NOTIFY or PROPERTY_INDICATE)) return reply(null, NOT_PERMITTED)
        if (!gatt.setCharacteristicNotification(c, on)) return reply(null, "NetworkError: GATT operation failed.")
        // Without the descriptor there is nothing to write: the device says what it says.
        val d = c.getDescriptor(TELL) ?: return reply(null, null)
        val value = when {
            !on -> BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE
            c.can(PROPERTY_NOTIFY) -> BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
            else -> BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
        }
        link.queue.add("notify " + key(c), reply) {
            if (Build.VERSION.SDK_INT >= 33) gatt.writeDescriptor(d, value) == BluetoothStatusCodes.SUCCESS
            else @Suppress("DEPRECATION") run { d.value = value; gatt.writeDescriptor(d) }
        }
    }

    private fun write(link: Link, gatt: BluetoothGatt, c: BluetoothGattCharacteristic, m: JSONObject, reply: Reply) {
        val value = runCatching { Base64.decode(m.getString("value"), Base64.DEFAULT) }.getOrNull() ?: return reply(null, "TypeError: No value to write.")
        val answered = m.optBoolean("response", true)
        if (!c.can(if (answered) PROPERTY_WRITE else PROPERTY_WRITE_NO_RESPONSE)) return reply(null, NOT_PERMITTED)
        val type = if (answered) BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT else BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
        link.queue.add("write " + key(c), reply) {
            if (Build.VERSION.SDK_INT >= 33) gatt.writeCharacteristic(c, value, type) == BluetoothStatusCodes.SUCCESS
            else @Suppress("DEPRECATION") run { c.writeType = type; c.value = value; gatt.writeCharacteristic(c) }
        }
    }

    // ---------- names ----------

    private fun BluetoothGattCharacteristic.can(property: Int) = properties and property != 0
    private fun key(c: BluetoothGattCharacteristic) = "${c.service.uuid} ${c.uuid}"
    private fun base64(b: ByteArray) = Base64.encodeToString(b, Base64.NO_WRAP)

    private fun describe(c: BluetoothGattCharacteristic) = JSONObject().put("uuid", c.uuid.toString()).put("properties", JSONObject()
        .put("broadcast", c.can(PROPERTY_BROADCAST)).put("read", c.can(PROPERTY_READ))
        .put("writeWithoutResponse", c.can(PROPERTY_WRITE_NO_RESPONSE)).put("write", c.can(PROPERTY_WRITE))
        .put("notify", c.can(PROPERTY_NOTIFY)).put("indicate", c.can(PROPERTY_INDICATE))
        .put("authenticatedSignedWrites", c.can(PROPERTY_SIGNED_WRITE))
        .put("reliableWrite", false).put("writableAuxiliaries", false))

    private companion object {
        val PERMISSIONS = listOf(BLUETOOTH_SCAN, BLUETOOTH_CONNECT)
        val TELL: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
        const val MTU = 517
        const val MTU_PATIENCE = 2_000L
        const val CONNECT_TRIES = 4
        const val AGAIN = 400L
        const val OFFLINE = "NetworkError: GATT Server is disconnected. Cannot perform GATT operations."
        const val LEFT = "AbortError: The page was left."
        const val NOT_PERMITTED = "NotSupportedError: GATT operation not permitted."
        // "low energy" is how the page knows that there is none (refusal in web/js/ble/sensors.js).
        const val NONE = "NotFoundError: Bluetooth Low Energy not available."
        fun off() = "NotAllowedError: " + Words.t("Bluetooth staat uit.", "Bluetooth is off.", "Bluetooth ist aus.", "Le Bluetooth est désactivé.")
        fun busy() = "InvalidStateError: " + Words.t("De lijst is al open.",
            "The list is open already.",
            "Die Liste ist schon offen.",
            "La liste est déjà ouverte.")
    }
}

fun JSONArray?.strings(): List<String> = if (this == null) emptyList() else (0 until length()).map { getString(it) }
fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).map { getJSONObject(it) }
fun JSONObject.text(k: String): String? = if (has(k) && !isNull(k)) getString(k) else null
