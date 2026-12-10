import SwiftUI
import UIKit
import WebKit

// The site in a WKWebView (docs/ios.md). Its own pages, and Strava's while
// it is linked, stay in the app; any other address opens in Safari. Where
// the first load is sent on (a site that moved, behind a redirect) becomes
// the site. The
// shell injects bridge.js before the page's scripts, and the page talks to
// the shell through the message handler `waaier`; answers come back as the
// promise of postMessage, the devices' news through window.__waaier. The
// page may have the camera and the microphone for a call, once the person
// allows them for the app.
final class WebController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply,
    WKDownloadDelegate, UIAdaptivePresentationControllerDelegate {
    typealias Reply = (Any?, String?) -> Void

    // The page's process may end once more within this long of the last
    // start before the app gives up on it (a page that ends at every load).
    static let crashWindow: TimeInterval = 10
    // The probe (UITests): what the page has, in a line on top.
    static let probeScript = """
        (async () => {
          let a = 'none';
          try { a = String(await navigator.bluetooth.getAvailability()); } catch (e) { a = e.name; }
          const p = document.createElement('p');
          p.textContent = `probe: bluetooth ${typeof navigator.bluetooth?.requestDevice} ${a}, share ${typeof navigator.share}, ` +
            `wakeLock ${typeof navigator.wakeLock?.request}, secure ${isSecureContext}, getUserMedia ${typeof navigator.mediaDevices?.getUserMedia}`;
          p.style.cssText = 'position:fixed;top:60px;left:0;right:0;z-index:2147483647;margin:0;background:#fff;color:#000;pointer-events:none';
          document.body.append(p);
        })();
        """

    private var web: WKWebView!
    private var problem: UIView?
    private var lastGone: Date?
    private var list: UIViewController?
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var site = Shell.base
    private var committed = false
    private let bluetooth = Bluetooth()

    override func loadView() {
        let config = WKWebViewConfiguration()
        let content = config.userContentController
        content.addScriptMessageHandler(WeakHandler(self), contentWorld: .page, name: "waaier")
        if let url = Bundle.main.url(forResource: "bridge", withExtension: "js"), let js = try? String(contentsOf: url, encoding: .utf8) {
            content.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        if Shell.probe {
            content.addUserScript(WKUserScript(source: Self.probeScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // The server's log can tell the app from Safari.
        config.applicationNameForUserAgent = "Mobile/15E148 Waaier/\(Shell.version)"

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
        if #available(iOS 16.4, *) { web.isInspectable = true }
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
        NotificationCenter.default.addObserver(self, selector: #selector(away),
                                               name: UIApplication.didEnterBackgroundNotification, object: nil)
        web.load(URLRequest(url: Shell.base))
    }

    // In the background the screen may sleep; the page asks again when it
    // is back (the bridge releases its wake locks when hidden).
    @objc private func away() {
        UIApplication.shared.isIdleTimerDisabled = false
    }

    // ---------- where the page may go ----------

    func own(_ url: URL) -> Bool {
        url.scheme == site.scheme && url.host?.lowercased() == site.host?.lowercased() && url.port == site.port
    }

    func own(_ origin: WKSecurityOrigin) -> Bool {
        origin.protocol == site.scheme && origin.host.lowercased() == site.host?.lowercased() && origin.port == (site.port ?? 0)
    }

    // Linking Strava is a round trip through its pages, back to ours, in
    // the same page store (strava.js keeps a secret there).
    func stays(_ url: URL) -> Bool {
        if own(url) { return true }
        guard url.scheme == "https", let host = url.host?.lowercased() else { return false }
        return host == "strava.com" || host.hasSuffix(".strava.com")
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        // Frames in the page (Street View) load what the page puts in them.
        if let frame = action.targetFrame, !frame.isMainFrame { return decisionHandler(.allow) }
        if ["about", "blob", "data"].contains(url.scheme ?? "") || stays(url) { return decisionHandler(.allow) }
        // Before the first page: the site's own redirect, to where it lives now.
        if !committed, action.navigationType == .other, url.scheme == site.scheme, let host = url.host {
            var moved = URLComponents()
            moved.scheme = site.scheme
            moved.host = host
            moved.port = url.port
            site = moved.url ?? site
            return decisionHandler(.allow)
        }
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
            if stays(url) { webView.load(action.request) } else if url.scheme == "https" || url.scheme == "http" { UIApplication.shared.open(url) }
        }
        return nil
    }

    // A new page: the old one's Bluetooth connections go, as in a browser.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        committed = true
        bluetooth.reset()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        problem?.removeFromSuperview()
        problem = nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        unreachable(error)
    }

    // The site does not answer (no network, or the server is away): a word
    // and a button to try again, rather than a white page.
    private func unreachable(_ error: Error) {
        let e = error as NSError
        // Given up for another page, or handed to a download or Safari.
        if (e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled) || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        guard problem == nil else { return }
        let text = UILabel()
        text.text = Shell.t("Waaier is nu niet te bereiken. Is er internet?", "Waaier cannot be reached right now. Is there internet?")
        text.textColor = Shell.ink
        text.font = .preferredFont(forTextStyle: .title3)
        text.adjustsFontForContentSizeCategory = true
        text.numberOfLines = 0
        text.textAlignment = .center
        var look = UIButton.Configuration.filled()
        look.title = Shell.t("Opnieuw proberen", "Try again")
        look.baseBackgroundColor = Shell.green
        look.contentInsets = NSDirectionalEdgeInsets(top: 14, leading: 24, bottom: 14, trailing: 24)
        let again = UIButton(configuration: look, primaryAction: UIAction { [weak self] _ in
            guard let self else { return }
            self.problem?.removeFromSuperview()
            self.problem = nil
            self.web.load(URLRequest(url: self.web.url.flatMap { self.own($0) ? $0 : nil } ?? self.site))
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
        UIApplication.shared.isIdleTimerDisabled = false
        bluetooth.reset()
        if let last = lastGone, Date().timeIntervalSince(last) < Self.crashWindow {
            unreachable(NSError(domain: "Waaier", code: 1))
            return
        }
        lastGone = Date()
        webView.load(URLRequest(url: webView.url.flatMap { own($0) ? $0 : nil } ?? site))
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
        alert.addAction(UIAlertAction(title: Shell.t("Annuleren", "Cancel"), style: .cancel) { _ in completionHandler(false) })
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
            return replyHandler(nil, "SecurityError: Not from Waaier's own page.")
        }
        guard let m = message.body as? [String: Any], let op = m["op"] as? String else {
            return replyHandler(nil, "TypeError: A call without op.")
        }
        switch op {
        case "hello":
            replyHandler(["platform": "ios", "version": Shell.version], nil)
        case "awake":
            UIApplication.shared.isIdleTimerDisabled = (m["on"] as? Bool) ?? false
            replyHandler(nil, nil)
        case "share":
            share(m, replyHandler)
        default:
            bluetooth.handle(op, m, replyHandler)
        }
    }

    // What a device said, or that it dropped off, to the page (bridge.js).
    private func send(_ event: [String: Any]) {
        guard let url = web.url, own(url) else { return }
        web.callAsyncJavaScript("window.__waaier?.(e)", arguments: ["e": event], in: nil, in: .page, completionHandler: nil)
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
        return last.isEmpty || last == "." || last == ".." ? "waaier" : last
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
