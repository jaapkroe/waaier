import Foundation
import WebKit

// The rides and settings of the app before this one (docs/apps.md, "The
// rides of the app before"). That app showed the site, so WebKit keeps them
// for the site's address. An empty page made here with that address reads
// them without a network (app/takeover.js, read), and gives them back as text
// for the app's own page (write). Done once; until it worked, tried at each
// start.
final class TakeOver: NSObject, WKNavigationDelegate {
    private static let key = "takenOver"
    // The app does not wait longer for it: then the next start tries again.
    // GitHub's simulator, on which the probe runs, takes longer for less.
    private static let patience: TimeInterval = Shell.argument("-before") == nil ? 6 : 90
    // How far it came, for the probe to say (app/probe.js).
    private(set) static var said = ""
    private static func say(_ s: String) { said += said.isEmpty ? s : ", " + s }

    static let script = Bundle.main.url(forResource: "takeover", withExtension: "js").flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
    static var due: Bool { !UserDefaults.standard.bool(forKey: key) && Shell.server != nil && !script.isEmpty }
    private static func done() { UserDefaults.standard.set(true, forKey: key) }

    private var web: WKWebView?
    private var sites: [URL] = []
    private var answer: ((String?) -> Void)?
    private var loaded: (() -> Void)?

    // What was kept for the server's address, as text for write(); nil when
    // there was nothing, or no answer in time. A server that moved sent the
    // app before on to another address: that one is asked too. The page is in
    // `view`, too small to see: WebKit lets one that is nowhere sleep.
    func read(in view: UIView, _ answer: @escaping (String?) -> Void) {
        guard let server = Shell.server else { return answer(nil) }
        self.answer = answer
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.patience) { [weak self] in
            guard let self, self.answer != nil else { return }
            Self.say("no patience left")
            self.finish(nil, sure: false)
        }
        var ask = URLRequest(url: server.appendingPathComponent("api/health"))
        ask.timeoutInterval = 3
        URLSession.shared.dataTask(with: ask) { _, response, _ in
            DispatchQueue.main.async { [weak self] in
                guard let self, self.answer != nil else { return }
                Self.say(response == nil ? "no server" : "the server answers")
                let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: WKWebViewConfiguration())
                web.navigationDelegate = self
                web.isUserInteractionEnabled = false
                web.accessibilityElementsHidden = true
                view.insertSubview(web, at: 0)
                self.web = web
                self.sites = [server]
                if let to = response?.url, let moved = Shell.origin(to), moved != server { self.sites.append(moved) }
                // Without a network whether it moved is not known: what is found counts, nothing found does not.
                self.next(sure: response != nil)
            }
        }.resume()
    }

    private func next(sure: Bool) {
        guard let web, answer != nil else { return }
        guard !sites.isEmpty else { return finish(nil, sure: sure) }
        let site = sites.removeFirst()
        loaded = { [weak self] in
            Self.say("the empty page is there")
            #if DEBUG
            // The probe (UITests) puts rides there first, as the app before did.
            let before = Shell.argument("-before")
            #else
            let before: String? = nil
            #endif
            let js = Self.script + "\nif (before) await write(before);\nreturn read();"
            web.callAsyncJavaScript(js, arguments: ["before": before ?? NSNull()], in: nil, in: .page) { result in
                guard let self else { return }
                guard case .success(let value) = result, let text = value as? String else {
                    if case .failure(let error) = result { Self.say("not read: " + Self.why(error)) }
                    return self.next(sure: false)
                }
                Self.say("read \(text.count)")
                if text == #"{"kept":{},"rides":[]}"# { self.next(sure: sure) } else { self.finish(text, sure: true) }
            }
        }
        web.loadHTMLString("<!doctype html>", baseURL: site)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let go = loaded
        loaded = nil
        go?()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
    private func failed(_ error: Error) {
        Self.say("no page: " + Self.why(error))
        finish(nil, sure: false)
    }

    // What came of write() in the app's own page: once it worked it is done for good.
    static func written<Value>(_ result: Result<Value, Error>) {
        switch result {
        case .success:
            say("written")
            done()
        case .failure(let error):
            say("not written: " + why(error))
        }
    }

    // An error of the page's script has its words elsewhere than others.
    private static func why(_ error: Error) -> String {
        (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? error.localizedDescription
    }

    // Nothing kept there, surely: never asked again. Something: done once
    // the app's own page has it (WebController).
    private func finish(_ text: String?, sure: Bool) {
        guard let answer else { return }
        self.answer = nil
        web?.removeFromSuperview()
        web = nil
        if text == nil, sure { Self.done() }
        answer(text)
    }
}
