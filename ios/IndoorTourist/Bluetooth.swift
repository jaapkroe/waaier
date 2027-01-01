import CoreBluetooth
import Foundation

// Web Bluetooth's calls from the page (bridge.js) on CoreBluetooth
// (docs/apps.md, "The bridge"). The page names services and characteristics by
// their full UUID in small letters, as Web Bluetooth does; values travel as
// base64. Every call is answered once: with a value, or with an error
// "NameError: message" that the bridge makes the browser's DOMException.
// Values the devices notify, and a device that drops off, go to the page
// through `send`. The list to pick a device from is the controller's
// (`showList`, `hideList`); this class holds no view. Everything runs on
// the main queue, CoreBluetooth's callbacks included.
final class Bluetooth: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    typealias Reply = (Any?, String?) -> Void

    var send: ([String: Any]) -> Void = { _ in }
    var showList: (Choices) -> Void = { _ in }
    var hideList: () -> Void = {}

    private static let offline = "NetworkError: GATT Server is disconnected. Cannot perform GATT operations."
    private static let left = "AbortError: The page was left."

    private var central: CBCentralManager?
    private var waiting: [(Reply, () -> Void)] = []
    private var known: [UUID: CBPeripheral] = [:]
    private var linked: Set<UUID> = []
    // The open list: whom to answer, and what fits.
    private var picking: Reply?
    private var choices: Choices?
    private var filters: [Filter] = []
    private var all = false
    // Calls waiting for CoreBluetooth, by device, or by device|service|characteristic.
    private var connecting: [UUID: Reply] = [:]
    private var findingServices: [UUID: [Reply]] = [:]
    private var findingCharacteristics: [String: [Reply]] = [:]
    private var notifying: [String: [Reply]] = [:]
    private var writing: [String: [Reply]] = [:]
    private var reading: [String: [Reply]] = [:]

    func handle(_ op: String, _ m: [String: Any], _ reply: @escaping Reply) {
        if op == "available" { return reply(available, nil) }
        if op == "request" { return request(m, reply) }
        if op == "devices" { return devices(reply) }
        if op == "forget" {
            Self.kept.removeAll { $0["id"] == m["id"] as? String }
            return reply(nil, nil)
        }
        guard let s = m["id"] as? String, let id = UUID(uuidString: s), let p = known[id] else {
            return reply(nil, "NotFoundError: " + Shell.t("Dat apparaat is onbekend.",
                                                          "That device is not known.",
                                                          "Dieses Gerät ist unbekannt.",
                                                          "Cet appareil est inconnu."))
        }
        switch op {
        case "connect": connect(p, reply)
        case "disconnect":
            connecting.removeValue(forKey: id)?(nil, "AbortError: Connection attempt was aborted.")
            if p.state != .disconnected { central?.cancelPeripheralConnection(p) }
            reply(nil, nil)
        case "services": services(p, reply)
        case "characteristics": characteristics(p, m["service"] as? String ?? "", reply)
        case "notify", "write", "read":
            guard let c = characteristic(p, m, reply) else { return }
            guard let k = Self.key(p, c) else { return reply(nil, "InvalidStateError: GATT Characteristic no longer exists.") }
            switch op {
            case "notify": notify(p, c, k, m["on"] as? Bool ?? true, reply)
            case "write": write(p, c, k, m, reply)
            default:
                guard c.properties.contains(.read) else { return reply(nil, "NotSupportedError: GATT operation not permitted.") }
                reading[k, default: []].append(reply)
                if reading[k]?.count == 1 { p.readValue(for: c) }
            }
        default: reply(nil, "NotSupportedError: \(op)")
        }
    }

    // The page was left or reloaded: as in a browser, its connections go.
    func reset() {
        cancelPick()
        for p in known.values where p.state != .disconnected { central?.cancelPeripheralConnection(p) }
        for id in known.keys { fail(id, Self.left) }
        linked = []
        let w = waiting
        waiting = []
        for (reply, _) in w { reply(nil, Self.left) }
    }

    // ---------- the radio ----------

    private var available: Bool {
        if let central { return central.state != .unsupported && central.state != .unauthorized }
        return CBManager.authorization != .denied && CBManager.authorization != .restricted
    }

    // Runs `go` once Bluetooth is on. The first call makes the manager, and
    // so has iOS ask the person, with the purpose in Info.plist.
    private func ready(_ reply: @escaping Reply, _ go: @escaping () -> Void) {
        let c: CBCentralManager
        if let central {
            c = central
        } else {
            c = CBCentralManager(delegate: self, queue: nil, options: [CBCentralManagerOptionShowPowerAlertKey: true])
            central = c
        }
        switch c.state {
        case .poweredOn: go()
        case .unknown, .resetting: waiting.append((reply, go))
        case .unauthorized:
            reply(nil, "NotAllowedError: " + Shell.t("Indoor Tourist mag Bluetooth niet gebruiken. Sta het toe bij Instellingen, Indoor Tourist.",
                                                     "Indoor Tourist may not use Bluetooth. Allow it in Settings, Indoor Tourist.",
                                                     "Indoor Tourist darf Bluetooth nicht benutzen. Erlaube es unter Einstellungen, Indoor Tourist.",
                                                     "Indoor Tourist n’a pas le droit d’utiliser le Bluetooth. Autorise-le dans Réglages, Indoor Tourist."))
        case .poweredOff: reply(nil, "NotAllowedError: " + Shell.t("Bluetooth staat uit.",
                                                                   "Bluetooth is off.",
                                                                   "Bluetooth ist aus.",
                                                                   "Le Bluetooth est désactivé."))
        default: reply(nil, "NotSupportedError: " + Shell.t("Dit apparaat heeft geen Bluetooth.",
                                                            "This device has no Bluetooth.",
                                                            "Dieses Gerät hat kein Bluetooth.",
                                                            "Cet appareil n’a pas de Bluetooth."))
        }
    }

    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        if c.state == .unknown || c.state == .resetting { return }
        let w = waiting
        waiting = []
        for (reply, go) in w { ready(reply, go) }
        guard c.state != .poweredOn else { return }
        // Off: the list closes and every connection is gone.
        if let reply = picking {
            picking = nil
            choices = nil
            hideList()
            reply(nil, "NotAllowedError: " + Shell.t("Bluetooth staat uit.", "Bluetooth is off.", "Bluetooth ist aus.", "Le Bluetooth est désactivé."))
        }
        for id in linked { gone(id) }
    }

    // ---------- choosing ----------

    private func request(_ m: [String: Any], _ reply: @escaping Reply) {
        let busy = "InvalidStateError: " + Shell.t("De lijst is al open.",
                                                   "The list is open already.",
                                                   "Die Liste ist schon offen.",
                                                   "La liste est déjà ouverte.")
        if picking != nil { return reply(nil, busy) }
        let f = ((m["filters"] as? [[String: Any]]) ?? []).map(Filter.init)
        let a = m["all"] as? Bool ?? false
        let wanted = Array(Set(f.flatMap { $0.services } + ((m["optional"] as? [String]) ?? []))).compactMap(Self.cb)
        ready(reply) { [self] in
            guard let central else { return reply(nil, "NotSupportedError: Bluetooth") }
            if picking != nil { return reply(nil, busy) }
            picking = reply
            filters = f
            all = a
            let list = Choices()
            list.choose = { [weak self] id in self?.chose(id) }
            list.cancel = { [weak self] in self?.cancelPick() }
            choices = list
            // A device connected to the phone already, by this app or
            // another, does not announce itself: it is asked for.
            if !wanted.isEmpty {
                for p in central.retrieveConnectedPeripherals(withServices: wanted) {
                    known[p.identifier] = p
                    list.saw(p.identifier, name: p.name, rssi: -60)
                }
            }
            central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
            showList(list)
        }
    }

    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData ad: [String: Any], rssi: NSNumber) {
        guard picking != nil, let choices else { return }
        let name = ad[CBAdvertisementDataLocalNameKey] as? String ?? p.name
        let said = ((ad[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID]) ?? []) + ((ad[CBAdvertisementDataOverflowServiceUUIDsKey] as? [CBUUID]) ?? [])
        let services = Set(said.map(Self.full))
        guard all || filters.contains(where: { $0.matches(name: name, services: services) }) else { return }
        known[p.identifier] = p
        choices.saw(p.identifier, name: name, rssi: rssi.intValue)
    }

    func chose(_ id: UUID) {
        guard let reply = picking else { return }
        let name = choices?.name(of: id)
        picking = nil
        choices = nil
        central?.stopScan()
        hideList()
        var answer = ["id": id.uuidString]
        if let name { answer["name"] = name }
        Self.kept = Array(([answer] + Self.kept.filter { $0["id"] != id.uuidString }).prefix(8))
        reply(answer, nil)
    }

    // The devices chosen last, the latest first, also of before the app was closed: {id, name}. iOS finds them back by their number.
    private static var kept: [[String: String]] {
        get { UserDefaults.standard.array(forKey: "devices") as? [[String: String]] ?? [] }
        set { UserDefaults.standard.set(newValue, forKey: "devices") }
    }

    private func devices(_ reply: @escaping Reply) {
        let kept = Self.kept
        if kept.isEmpty { return reply([[String: String]](), nil) }
        ready(reply) { [self] in
            let ids = kept.compactMap { UUID(uuidString: $0["id"] ?? "") }
            for p in central?.retrievePeripherals(withIdentifiers: ids) ?? [] where known[p.identifier] == nil { known[p.identifier] = p }
            reply(kept.filter { d in UUID(uuidString: d["id"] ?? "").map { known[$0] != nil } ?? false }, nil)
        }
    }

    // Closed without a choice: the error a browser gives then.
    func cancelPick() {
        guard let reply = picking else { return }
        picking = nil
        choices = nil
        central?.stopScan()
        hideList()
        reply(nil, "NotFoundError: User cancelled the requestDevice() chooser.")
    }

    // ---------- connecting ----------

    private func connect(_ p: CBPeripheral, _ reply: @escaping Reply) {
        ready(reply) { [self] in
            guard let central else { return reply(nil, "NotSupportedError: Bluetooth") }
            p.delegate = self
            if p.state == .connected {
                linked.insert(p.identifier)
                return reply(nil, nil)
            }
            connecting.removeValue(forKey: p.identifier)?(nil, "AbortError: Connection attempt was aborted.")
            connecting[p.identifier] = reply
            central.connect(p, options: nil)
        }
    }

    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        linked.insert(p.identifier)
        connecting.removeValue(forKey: p.identifier)?(nil, nil)
    }

    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        connecting.removeValue(forKey: p.identifier)?(nil, "NetworkError: " + (error?.localizedDescription ?? "Connection failed."))
    }

    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        gone(p.identifier)
    }

    private func gone(_ id: UUID) {
        let was = linked.remove(id) != nil
        fail(id, Self.offline)
        if was { send(["type": "disconnected", "id": id.uuidString]) }
    }

    // Every call still waiting on the device is answered with `message`.
    private func fail(_ id: UUID, _ message: String) {
        let prefix = id.uuidString + "|"
        var replies: [Reply] = []
        if let r = connecting.removeValue(forKey: id) { replies.append(r) }
        replies += findingServices.removeValue(forKey: id) ?? []
        replies += Self.take(&findingCharacteristics, prefix)
        replies += Self.take(&notifying, prefix)
        replies += Self.take(&writing, prefix)
        replies += Self.take(&reading, prefix)
        for r in replies { r(nil, message) }
    }

    private static func take(_ d: inout [String: [Reply]], _ prefix: String) -> [Reply] {
        var out: [Reply] = []
        for k in Array(d.keys) where k.hasPrefix(prefix) { out += d.removeValue(forKey: k) ?? [] }
        return out
    }

    // ---------- services and characteristics ----------

    private func services(_ p: CBPeripheral, _ reply: @escaping Reply) {
        guard p.state == .connected else { return reply(nil, Self.offline) }
        if let s = p.services { return reply(s.map { Self.full($0.uuid) }, nil) }
        findingServices[p.identifier, default: []].append(reply)
        if findingServices[p.identifier]?.count == 1 { p.discoverServices(nil) }
    }

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        for r in findingServices.removeValue(forKey: p.identifier) ?? [] {
            if let error { r(nil, "NetworkError: " + error.localizedDescription) } else { r((p.services ?? []).map { Self.full($0.uuid) }, nil) }
        }
    }

    private func characteristics(_ p: CBPeripheral, _ service: String, _ reply: @escaping Reply) {
        guard p.state == .connected else { return reply(nil, Self.offline) }
        guard let s = p.services?.first(where: { Self.full($0.uuid) == service }) else {
            return reply(nil, "NotFoundError: No Services matching UUID \(service) found in Device.")
        }
        if let c = s.characteristics { return reply(c.map(Self.describe), nil) }
        let k = Self.key(p, s.uuid)
        findingCharacteristics[k, default: []].append(reply)
        if findingCharacteristics[k]?.count == 1 { p.discoverCharacteristics(nil, for: s) }
    }

    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        for r in findingCharacteristics.removeValue(forKey: Self.key(p, s.uuid)) ?? [] {
            if let error { r(nil, "NetworkError: " + error.localizedDescription) } else { r((s.characteristics ?? []).map(Self.describe), nil) }
        }
    }

    private func characteristic(_ p: CBPeripheral, _ m: [String: Any], _ reply: Reply) -> CBCharacteristic? {
        guard p.state == .connected else { reply(nil, Self.offline); return nil }
        let s = m["service"] as? String ?? "", c = m["char"] as? String ?? ""
        guard let found = p.services?.first(where: { Self.full($0.uuid) == s })?.characteristics?.first(where: { Self.full($0.uuid) == c }) else {
            reply(nil, "InvalidStateError: GATT Characteristic no longer exists.")
            return nil
        }
        return found
    }

    // ---------- notifications, writes, reads ----------

    private func notify(_ p: CBPeripheral, _ c: CBCharacteristic, _ k: String, _ on: Bool, _ reply: @escaping Reply) {
        guard c.properties.contains(.notify) || c.properties.contains(.indicate) else {
            return reply(nil, "NotSupportedError: GATT operation not permitted.")
        }
        if c.isNotifying == on && notifying[k] == nil { return reply(nil, nil) }
        notifying[k, default: []].append(reply)
        p.setNotifyValue(on, for: c)
    }

    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
        guard let k = Self.key(p, c) else { return }
        for r in notifying.removeValue(forKey: k) ?? [] {
            if let error { r(nil, "NetworkError: " + error.localizedDescription) } else { r(nil, nil) }
        }
    }

    // With a response the answer waits for the device's; without, it is
    // answered once CoreBluetooth has it.
    private func write(_ p: CBPeripheral, _ c: CBCharacteristic, _ k: String, _ m: [String: Any], _ reply: @escaping Reply) {
        guard let data = (m["value"] as? String).flatMap({ Data(base64Encoded: $0) }) else {
            return reply(nil, "TypeError: No value to write.")
        }
        if m["response"] as? Bool ?? true {
            guard c.properties.contains(.write) else { return reply(nil, "NotSupportedError: GATT operation not permitted.") }
            writing[k, default: []].append(reply)
            p.writeValue(data, for: c, type: .withResponse)
        } else {
            guard c.properties.contains(.writeWithoutResponse) else { return reply(nil, "NotSupportedError: GATT operation not permitted.") }
            p.writeValue(data, for: c, type: .withoutResponse)
            reply(nil, nil)
        }
    }

    func peripheral(_ p: CBPeripheral, didWriteValueFor c: CBCharacteristic, error: Error?) {
        guard let k = Self.key(p, c), var queue = writing[k], !queue.isEmpty else { return }
        let r = queue.removeFirst()
        writing[k] = queue.isEmpty ? nil : queue
        if let error { r(nil, "NetworkError: " + error.localizedDescription) } else { r(nil, nil) }
    }

    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        guard let k = Self.key(p, c), let s = c.service else { return }
        if let replies = reading.removeValue(forKey: k) {
            for r in replies {
                if let error { r(nil, "NetworkError: " + error.localizedDescription) } else { r((c.value ?? Data()).base64EncodedString(), nil) }
            }
            return
        }
        guard error == nil, let v = c.value else { return }
        send(["type": "value", "id": p.identifier.uuidString, "service": Self.full(s.uuid), "char": Self.full(c.uuid), "value": v.base64EncodedString()])
    }

    // ---------- names ----------

    static func full(_ u: CBUUID) -> String {
        let s = u.uuidString.lowercased()
        switch s.count {
        case 4: return "0000\(s)-0000-1000-8000-00805f9b34fb"
        case 8: return "\(s)-0000-1000-8000-00805f9b34fb"
        default: return s
        }
    }

    // A UUID from the page as CoreBluetooth wants it: the short form for one
    // on Bluetooth's base. Nothing for one that is no UUID (CBUUID would
    // stop the app on it).
    static func cb(_ s: String) -> CBUUID? {
        guard UUID(uuidString: s) != nil else { return nil }
        let l = s.lowercased()
        if l.hasPrefix("0000"), l.hasSuffix("-0000-1000-8000-00805f9b34fb") { return CBUUID(string: String(l.dropFirst(4).prefix(4))) }
        return CBUUID(string: l)
    }

    private static func key(_ p: CBPeripheral, _ service: CBUUID) -> String {
        p.identifier.uuidString + "|" + full(service)
    }

    private static func key(_ p: CBPeripheral, _ c: CBCharacteristic) -> String? {
        guard let s = c.service else { return nil }
        return key(p, s.uuid) + "|" + full(c.uuid)
    }

    private static func describe(_ c: CBCharacteristic) -> [String: Any] {
        let p = c.properties
        return ["uuid": full(c.uuid), "properties": [
            "broadcast": p.contains(.broadcast), "read": p.contains(.read),
            "writeWithoutResponse": p.contains(.writeWithoutResponse), "write": p.contains(.write),
            "notify": p.contains(.notify), "indicate": p.contains(.indicate),
            "authenticatedSignedWrites": p.contains(.authenticatedSignedWrites),
            "reliableWrite": false, "writableAuxiliaries": false,
        ] as [String: Any]]
    }
}

// One of requestDevice's filters: every service in it announced, and the
// name or its start if it gives one.
struct Filter {
    let services: [String]
    let name: String?
    let prefix: String?

    init(_ d: [String: Any]) {
        services = ((d["services"] as? [String]) ?? []).map { $0.lowercased() }
        name = d["name"] as? String
        prefix = d["namePrefix"] as? String
    }

    func matches(name n: String?, services s: Set<String>) -> Bool {
        if services.contains(where: { !s.contains($0) }) { return false }
        if let name, n != name { return false }
        if let prefix, !(n ?? "").hasPrefix(prefix) { return false }
        return true
    }
}
