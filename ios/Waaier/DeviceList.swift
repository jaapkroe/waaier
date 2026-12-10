import SwiftUI

// The devices in reach that fit what the page asked for, as they turn up
// (Bluetooth); the person taps one. Named ones first, in the order they
// came, so a row does not move away from a finger.
final class Choices: ObservableObject {
    struct Device: Identifiable, Equatable {
        let id: UUID
        var name: String?
        var bars: Int
    }

    @Published private(set) var devices: [Device] = []
    var choose: (UUID) -> Void = { _ in }
    var cancel: () -> Void = {}

    func saw(_ id: UUID, name: String?, rssi: Int) {
        let d = Device(id: id, name: name ?? devices.first { $0.id == id }?.name, bars: Self.bars(rssi))
        if let i = devices.firstIndex(where: { $0.id == id }) {
            if devices[i] != d { devices[i] = d }
        } else {
            devices.append(d)
        }
    }

    func name(of id: UUID) -> String? { devices.first { $0.id == id }?.name }

    // dBm as one to four bars; 127 is "not known".
    static func bars(_ rssi: Int) -> Int {
        rssi == 127 || rssi < -88 ? 1 : rssi < -76 ? 2 : rssi < -64 ? 3 : 4
    }
}

struct DeviceList: View {
    @ObservedObject var choices: Choices

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(shown) { d in
                        Button {
                            choices.choose(d.id)
                        } label: {
                            HStack(spacing: 12) {
                                Text(d.name ?? Shell.t("Apparaat zonder naam", "Device without a name"))
                                    .foregroundColor(d.name == nil ? .secondary : .primary)
                                Spacer()
                                Image(systemName: "cellularbars", variableValue: Double(d.bars) / 4)
                                    .foregroundColor(.secondary)
                                    .accessibilityLabel(Shell.t("bereik \(d.bars) van 4", "signal \(d.bars) of 4"))
                            }
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                        }
                    }
                    HStack(spacing: 12) {
                        ProgressView()
                        Text(Shell.t("Zoeken…", "Searching…")).foregroundColor(.secondary)
                    }
                    .frame(minHeight: 44)
                } footer: {
                    Text(Shell.t("Staat je trainer er niet bij? Trap even, dan wordt hij wakker. Is hij met een andere app verbonden, sluit die dan eerst.",
                                 "Is your trainer not listed? Pedal a little to wake it up. If another app is connected to it, close that app first."))
                }
            }
            .navigationTitle(Shell.t("Kies een apparaat", "Choose a device"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(Shell.t("Annuleren", "Cancel")) { choices.cancel() }
                }
            }
        }
        .tint(Color(Shell.green))
    }

    private var shown: [Choices.Device] {
        choices.devices.filter { $0.name != nil } + choices.devices.filter { $0.name == nil }
    }
}
