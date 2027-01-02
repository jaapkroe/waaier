import SwiftUI
import UIKit
import WebKit

// The web app in a WKWebView (docs/apps.md), from this app's own files
// (SiteFiles). Its pages, and Strava's while it is linked, stay in the app;
// any other address opens in Safari. The page talks to the shell through
// the message handler `indoorTourist` (app/bridge.js); answers come back as the
// promise of postMessage, the devices' news through window.__indoorTourist. The
// page may have the camera and the microphone for a call, once the person
// allows them for the app.
final class WebController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply,
    WKDownloadDelegate, UIAdaptivePresentationControllerDelegate {
    typealias Reply = (Any?, String?) -> Void

    // The page's process may end once more within this long of the last
    // start before the app gives up on it (a page that ends at every load).
    static let crashWindow: TimeInterval = 10
    private var web: WKWebView!
    private var problem: UIView?
    private var lastGone: Date?
    private var list: UIViewController?
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var takeOver: TakeOver?
    private var before: String?
    private let bluetooth = Bluetooth()

    override func loadView() {
        let config = WKWebViewConfiguration()
        let content = config.userContentController
        content.addScriptMessageHandler(WeakHandler(self), contentWorld: .page, name: "indoorTourist")
        config.setURLSchemeHandler(SiteFiles(), forURLScheme: SiteFiles.scheme)
        #if DEBUG
        // The probe (UITests) rides in the page itself and writes on it what came of it.
        if Shell.argument("-probe") != nil, let url = Bundle.main.url(forResource: "probe", withExtension: "js"), let js = try? String(contentsOf: url, encoding: .utf8) {
            content.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
            if let set = Shell.argument("-set") { content.addUserScript(WKUserScript(source: "globalThis.probeSet = " + set, injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
        }
        #endif
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // The page and the server's log can tell the app from Safari.
        config.applicationNameForUserAgent = "Mobile/15E148 IndoorTourist/\(Shell.version)"

        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = Shell.background
        web.scrollView.backgroundColor = Shell.background
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.allowsBackForwardNavigationGestures = false
        web.allowsLinkPreview = false
        #if DEBUG
        web.isInspectable = true
        #endif

        let root = UIView()
        root.backgroundColor = Shell.background
        web.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(web)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: root.leadingAnchor), web.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            web.topAnchor.constraint(equalTo: root.topAnchor), web.bottomAnchor.constraint(equalTo: root.bottomAnchor),
        ])
        view = root

        bluetooth.send = { [weak self] event in self?.send(event) }
        bluetooth.showList = { [weak self] choices in self?.showList(choices) }
        bluetooth.hideList = { [weak self] in self?.hideList() }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        Pass.listen()
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(away), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(warmer), name: ProcessInfo.thermalStateDidChangeNotification, object: nil)
        guard TakeOver.due else { return load() }
        takeOver = TakeOver()
        takeOver?.read(in: view) { [weak self] text in
            guard let self else { return }
            self.takeOver = nil
            guard let text else { return self.load() }
            // First an empty page of the app's own, to write it in (didFinish).
            self.before = text
            self.web.loadHTMLString("<!doctype html>", baseURL: SiteFiles.home)
        }
    }

    private func load(_ url: URL = SiteFiles.home) {
        #if DEBUG
        if let s = try? JSONEncoder().encode(TakeOver.said), let text = String(data: s, encoding: .utf8) {
            web.configuration.userContentController.addUserScript(WKUserScript(source: "globalThis.takeOver = " + text, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        #endif
        web.load(URLRequest(url: url))
    }

    // In the background the screen may sleep; the page asks again when it
    // is back (the bridge releases its wake locks when hidden).
    @objc private func away() {
        Ride.now.on = false
    }

    // How hot the phone is: the page draws less of it (heat in web/js/where.js).
    private var heat: [String: Any] { ["type": "heat", "level": ProcessInfo.processInfo.thermalState.rawValue] }
    @objc private func warmer() {
        DispatchQueue.main.async { self.send(self.heat) }
    }

    // ---------- where the page may go ----------

    func own(_ url: URL) -> Bool { Shell.origin(url) == Shell.origin(SiteFiles.home) }

    func own(_ origin: WKSecurityOrigin) -> Bool { origin.protocol == SiteFiles.scheme && origin.host == SiteFiles.home.host }

    // The server's own address in the app is its page here: Strava comes
    // back to it with a code after the # (server/strava.go, back). A server
    // that moved gives its new address there; the page takes only the code
    // that comes with the state it sent.
    func ours(_ url: URL) -> URL? {
        guard url.scheme == "https" || url.scheme == "http", !url.path.hasPrefix("/api/") else { return nil }
        let back = url.fragment?.hasPrefix("strava=") == true && url.path.count < 2
        guard back || (Shell.server != nil && Shell.origin(url) == Shell.server) else { return nil }
        var c = URLComponents(url: url, resolvingAgainstBaseURL: false)
        c?.scheme = SiteFiles.scheme
        c?.host = SiteFiles.home.host
        c?.port = nil
        if c?.path.isEmpty == true { c?.path = "/" }
        return c?.url
    }

    // Linking Strava is a round trip through the server and Strava's pages,
    // in the same page store (strava.js keeps a secret there).
    func stays(_ url: URL) -> Bool {
        if own(url) || (Shell.server != nil && Shell.origin(url) == Shell.server && url.path.hasPrefix("/api/strava/")) { return true }
        guard url.scheme == "https", let host = url.host?.lowercased() else { return false }
        return host == "strava.com" || host.hasSuffix(".strava.com") || url.path == "/api/strava/back"
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        if let frame = action.targetFrame, !frame.isMainFrame { return decisionHandler(.allow) }
        if let here = ours(url) {
            decisionHandler(.cancel)
            return load(here)
        }
        if ["about", "blob", "data"].contains(url.scheme ?? "") || stays(url) { return decisionHandler(.allow) }
        if ["http", "https", "mailto", "tel", "itms-beta", "itms-apps"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }

    // A file the page cannot show, a FIT file say, is downloaded.
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    // A new window (target=_blank, window.open): ours in this page, any
    // other site in Safari.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if let here = ours(url) { load(here) } else if stays(url) { webView.load(action.request) } else if url.scheme == "https" || url.scheme == "http" { UIApplication.shared.open(url) }
        }
        return nil
    }

    // A new page: the old one's Bluetooth connections go, as in a browser.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        bluetooth.reset()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        problem?.removeFromSuperview()
        problem = nil
        // The empty page before the first: what the app before kept, written
        // there; when that worked it is done for good.
        guard let text = before else { return }
        before = nil
        web.callAsyncJavaScript(TakeOver.script + "\nreturn write(text);", arguments: ["text": text], in: nil, in: .page) { [weak self] result in
            TakeOver.written(result)
            self?.load()
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        unreachable(error)
    }

    // A page of Strava's that does not come (no network), or our own whose
    // process keeps ending: a word and a button to go on, rather than a white
    // page.
    private func unreachable(_ error: Error) {
        let e = error as NSError
        // Given up for another page, or handed to a download or Safari.
        if (e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled) || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        guard problem == nil else { return }
        let text = UILabel()
        text.text = Shell.t("Deze pagina komt niet. Is er internet?",
                            "This page does not come. Is there internet?",
                            "Diese Seite lädt nicht. Hast du Internet?",
                            "Cette page ne s’affiche pas. As-tu Internet ?")
        text.textColor = Shell.ink
        text.font = .preferredFont(forTextStyle: .title3)
        text.adjustsFontForContentSizeCategory = true
        text.numberOfLines = 0
        text.textAlignment = .center
        var look = UIButton.Configuration.filled()
        look.title = Shell.t("Terug naar Indoor Tourist", "Back to Indoor Tourist", "Zurück zu Indoor Tourist", "Retour à Indoor Tourist")
        look.baseBackgroundColor = Shell.green
        look.contentInsets = NSDirectionalEdgeInsets(top: 14, leading: 24, bottom: 14, trailing: 24)
        let again = UIButton(configuration: look, primaryAction: UIAction { [weak self] _ in
            guard let self else { return }
            self.problem?.removeFromSuperview()
            self.problem = nil
            self.load()
        })
        let stack = UIStackView(arrangedSubviews: [text, again])
        stack.axis = .vertical
        stack.spacing = 20
        stack.alignment = .center
        let cover = UIView()
        cover.backgroundColor = Shell.background
        cover.translatesAutoresizingMaskIntoConstraints = false
        stack.translatesAutoresizingMaskIntoConstraints = false
        cover.addSubview(stack)
        view.addSubview(cover)
        NSLayoutConstraint.activate([
            cover.leadingAnchor.constraint(equalTo: view.leadingAnchor), cover.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            cover.topAnchor.constraint(equalTo: view.topAnchor), cover.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            stack.centerYAnchor.constraint(equalTo: cover.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: cover.layoutMarginsGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: cover.layoutMarginsGuide.trailingAnchor),
            again.heightAnchor.constraint(greaterThanOrEqualToConstant: 52),
        ])
        problem = cover
    }

    // The page's process ended (memory, or iOS took it back in the
    // background): start again at its address. A page whose process ends
    // again at once gets a message instead (an app does not quit itself).
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        Ride.now.on = false
        bluetooth.reset()
        if let last = lastGone, Date().timeIntervalSince(last) < Self.crashWindow {
            unreachable(NSError(domain: "Indoor Tourist", code: 1))
            return
        }
        lastGone = Date()
        load(webView.url.flatMap { own($0) ? $0 : nil } ?? SiteFiles.home)
    }

    // ---------- camera, microphone, dialogs ----------

    // For a call: granted to our own page, so WebKit asks nothing itself and
    // iOS asks the person once for the app, with the purpose in Info.plist.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(frame.isMainFrame && own(origin) ? .grant : .deny)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        showOnTop(alert) { completionHandler() }
    }

    // confirm(): deleting a ride or a workout.
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: Shell.t("Annuleren", "Cancel", "Abbrechen", "Annuler"), style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        showOnTop(alert) { completionHandler(false) }
    }

    // On top of whatever is shown; `otherwise` when nothing can be shown.
    private func showOnTop(_ shown: UIViewController, otherwise: () -> Void) {
        guard view.window != nil else { return otherwise() }
        var top: UIViewController = self
        while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
        if let pop = shown.popoverPresentationController {
            pop.sourceView = view
            pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
            pop.permittedArrowDirections = []
        }
        top.present(shown, animated: true)
    }

    // ---------- the page's calls ----------

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, own(message.frameInfo.securityOrigin) else {
            return replyHandler(nil, "SecurityError: Not from Indoor Tourist's own page.")
        }
        guard let m = message.body as? [String: Any], let op = m["op"] as? String else {
            return replyHandler(nil, "TypeError: A call without op.")
        }
        #if DEBUG
        // What came of the probe, for the test: `-probe file` (UITests).
        if op == "probe", let file = Shell.argument("-probe") {
            try? (m["text"] as? String ?? "").write(toFile: file, atomically: true, encoding: .utf8)
            return replyHandler(nil, nil)
        }
        #endif
        switch op {
        case "hello":
            replyHandler(["platform": "ios", "version": Shell.version, "news": [heat]], nil)
        case "awake":
            Ride.now.on = (m["on"] as? Bool) ?? false
            replyHandler(nil, nil)
        case "settings":
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            replyHandler(nil, nil)
        case "share":
            share(m, replyHandler)
        case "pass", "buy", "restore":
            Pass.answer(op, m["product"] as? String ?? "", replyHandler)
        default:
            bluetooth.handle(op, m, replyHandler)
        }
    }

    // What a device said, or that it dropped off, to the page (bridge.js).
    private func send(_ event: [String: Any]) {
        guard let url = web.url, own(url) else { return }
        web.callAsyncJavaScript("window.__indoorTourist?.(e)", arguments: ["e": event], in: nil, in: .page, completionHandler: nil)
    }

    private func showList(_ choices: Choices) {
        let shown = UIHostingController(rootView: DeviceList(choices: choices))
        shown.presentationController?.delegate = self
        if let sheet = shown.sheetPresentationController {
            sheet.detents = [.medium(), .large()]
            sheet.prefersGrabberVisible = true
        }
        list = shown
        showOnTop(shown) { choices.cancel() }
    }

    private func hideList() {
        guard let shown = list else { return }
        list = nil
        shown.dismiss(animated: true)
    }

    // The list swiped away: closed without a choice.
    func presentationControllerDidDismiss(_ presentation: UIPresentationController) {
        guard presentation.presentedViewController === list else { return }
        list = nil
        bluetooth.cancelPick()
    }

    // ---------- sharing and downloads ----------

    // navigator.share (bridge.js): the share sheet, with the page's files
    // written out under their names, so that Files keeps a ride as a .fit.
    private func share(_ m: [String: Any], _ reply: @escaping Reply) {
        var items: [Any] = []
        if let files = m["files"] as? [[String: Any]], !files.isEmpty {
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent("share-" + UUID().uuidString, isDirectory: true)
            do {
                try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                for f in files {
                    guard let data = (f["data"] as? String).flatMap({ Data(base64Encoded: $0) }) else {
                        return reply(nil, "DataError: A file without its bytes.")
                    }
                    let file = dir.appendingPathComponent(Self.fileName(f["name"] as? String))
                    try data.write(to: file)
                    items.append(file)
                }
            } catch {
                return reply(nil, "DataError: " + error.localizedDescription)
            }
        }
        if let text = (m["text"] as? String) ?? (m["title"] as? String), !text.isEmpty { items.append(text) }
        if let s = m["url"] as? String, let url = URL(string: s) { items.append(url) }
        guard !items.isEmpty else { return reply(nil, "TypeError: No known share data fields supplied.") }
        offer(items) { done in reply(nil, done ? nil : "AbortError: Share canceled") }
    }

    private func offer(_ items: [Any], done: @escaping (Bool) -> Void) {
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, completed, _, _ in done(completed) }
        showOnTop(sheet) { done(false) }
    }

    // A name for a file in the share sheet: the last part, nothing that
    // climbs out of the folder.
    static func fileName(_ name: String?) -> String {
        let last = ((name ?? "") as NSString).lastPathComponent.replacingOccurrences(of: ":", with: "-")
        return last.isEmpty || last == "." || last == ".." ? "indoor-tourist" : last
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("download-" + UUID().uuidString, isDirectory: true)
        guard (try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)) != nil else {
            return completionHandler(nil)
        }
        let file = dir.appendingPathComponent(Self.fileName(suggestedFilename))
        downloads[ObjectIdentifier(download)] = file
        completionHandler(file)
    }

    // Downloaded: offered in the share sheet, where Files can keep it.
    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        offer([file]) { _ in }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
    }
}

// The message handler as WebKit holds it: weakly, so the controller and its
// page go when SwiftUI lets go of them.
final class WeakHandler: NSObject, WKScriptMessageHandlerWithReply {
    weak var target: WKScriptMessageHandlerWithReply?
    init(_ target: WKScriptMessageHandlerWithReply) { self.target = target }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let target else { return replyHandler(nil, nil) }
        target.userContentController(controller, didReceive: message, replyHandler: replyHandler)
    }
}
