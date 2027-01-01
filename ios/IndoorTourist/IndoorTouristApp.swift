import SwiftUI

// Indoor Tourist on an iPhone or iPad (docs/apps.md): one scene with the web app,
// which lies in this app (SiteFiles), in a WKWebView, and what WebKit in an
// app lacks added by the shell: Bluetooth for the trainer and the sensors,
// the share sheet, the screen kept on. The page reaches under the notch and
// the home indicator and keeps clear of them itself (viewport-fit=cover and
// the safe-area insets of its CSS). During a ride the status bar and the
// home indicator are gone.
@main
struct IndoorTouristApp: App {
    @ObservedObject private var ride = Ride.now

    var body: some Scene {
        WindowGroup {
            WebScreen()
                .ignoresSafeArea()
                .background(Color(Shell.background))
                .statusBarHidden(ride.on)
                .persistentSystemOverlays(ride.on ? .hidden : .automatic)
                .preferredColorScheme(.light) // as the page is: its status bar dark on light
        }
    }
}

// Whether a ride is on: the page keeps the screen on for it (`awake`).
final class Ride: ObservableObject {
    static let now = Ride()
    @Published var on = false {
        didSet { UIApplication.shared.isIdleTimerDisabled = on }
    }
}

struct WebScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WebController { WebController() }
    func updateUIViewController(_ controller: WebController, context: Context) {}
}

enum Shell {
    // The server the page asks, https://...: in app.json, which app/bundle.mjs
    // writes beside the page (the workflow gives it the secret
    // APP_SERVER_WAAIER; the repository holds no address). None: the app
    // rides alone.
    static let server: URL? = {
        struct About: Decodable { let server: String }
        guard let data = try? Data(contentsOf: SiteFiles.folder.appendingPathComponent("app.json")),
              let about = try? JSONDecoder().decode(About.self, from: data) else { return nil }
        return URL(string: about.server).flatMap(origin)
    }()

    // An address without its path: scheme, host and port.
    static func origin(_ url: URL) -> URL? {
        guard let scheme = url.scheme?.lowercased(), let host = url.host?.lowercased(), !host.isEmpty else { return nil }
        var o = URLComponents()
        o.scheme = scheme
        o.host = host
        o.port = url.port
        return o.url
    }

    // An argument at launch, `-name value`, for the probe (UITests): only in a debug build.
    static func argument(_ name: String) -> String? {
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: name) { return i + 1 < args.count ? args[i + 1] : "" }
        #endif
        return nil
    }

    static let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""

    // The page's colours (web/css/app.css): --sky behind it while it
    // loads, --ink for text, --go for what is tapped.
    static let background = UIColor(red: 0xef / 255, green: 0xe5 / 255, blue: 0xcf / 255, alpha: 1)
    static let ink = UIColor(red: 0x22 / 255, green: 0x22 / 255, blue: 0x3b / 255, alpha: 1)
    static let green = UIColor(red: 0x1d / 255, green: 0x6b / 255, blue: 0x66 / 255, alpha: 1)

    // The shell's few words, in Dutch, German or French as the phone is set, else in English.
    static func t(_ nl: String, _ en: String, _ de: String, _ fr: String) -> String {
        switch Locale.preferredLanguages.first?.prefix(2) {
        case "nl": return nl
        case "de": return de
        case "fr": return fr
        default: return en
        }
    }
}
