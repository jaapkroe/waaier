import SwiftUI

// Waaier on an iPhone or iPad (docs/ios.md): one scene with the site in a
// WKWebView, and what WebKit in an app lacks added by the shell: Bluetooth
// for the trainer and the sensors, the share sheet, the screen kept on.
// The page reaches under the notch and the home indicator and keeps clear
// of them itself (viewport-fit=cover and the safe-area insets of its CSS).
@main
struct WaaierApp: App {
    var body: some Scene {
        WindowGroup {
            WebScreen()
                .ignoresSafeArea()
                .background(Color(Shell.background))
        }
    }
}

struct WebScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WebController { WebController() }
    func updateUIViewController(_ controller: WebController, context: Context) {}
}

enum Shell {
    // The site: WaaierSite in Info.plist, from the build setting WAAIER_SITE
    // (the workflow gives the secret APP_SERVER_WAAIER; the repository holds
    // no address). A debug build takes another at launch, `-base <url>`: the
    // probe's server on the Mac (UITests), or one on the local network. A
    // build without one shows that Waaier cannot be reached.
    static let base: URL = {
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-base"), i + 1 < args.count, let url = URL(string: args[i + 1]) {
            return url
        }
        #endif
        if let s = Bundle.main.object(forInfoDictionaryKey: "WaaierSite") as? String,
           let url = URL(string: s.trimmingCharacters(in: .whitespacesAndNewlines)), url.scheme == "https", url.host != nil {
            return url
        }
        return URL(string: "https://site.invalid")!
    }()

    // The probe's launch argument: the page shows on top what it has.
    static let probe: Bool = {
        #if DEBUG
        return ProcessInfo.processInfo.arguments.contains("-probe")
        #else
        return false
        #endif
    }()

    static let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""

    // The page's colours (web/css/app.css): --sky behind it while it
    // loads, --ink for text, --go for what is tapped.
    static let background = UIColor(red: 0xe9 / 255, green: 0xf3 / 255, blue: 0xf8 / 255, alpha: 1)
    static let ink = UIColor(red: 0x14 / 255, green: 0x30 / 255, blue: 0x3d / 255, alpha: 1)
    static let green = UIColor(red: 0x0b / 255, green: 0x7a / 255, blue: 0x4b / 255, alpha: 1)

    // The shell's few words, in Dutch or English as the phone is set.
    static func t(_ nl: String, _ en: String) -> String {
        Locale.preferredLanguages.first?.hasPrefix("nl") == true ? nl : en
    }
}
