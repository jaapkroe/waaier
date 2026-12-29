import Foundation
import WebKit

// The web app that lies in this app (app/bundle.mjs, docs/apps.md), under
// an address of its own: waaier://app/. To WebKit that is a site like any
// other, with its own rides and settings, and one it trusts with the camera.
// The server lets that address in (server/apps.go). It has the name the app
// had before: under another one the rides and settings would be out of reach.
final class SiteFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "waaier"
    static let home = URL(string: "waaier://app/")!
    static let folder = Bundle.main.bundleURL.appendingPathComponent("app", isDirectory: true).standardizedFileURL

    private static let types = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "txt": "text/plain; charset=utf-8",
        "json": "application/json", "svg": "image/svg+xml", "png": "image/png", "webp": "image/webp", "jpg": "image/jpeg", "woff2": "font/woff2",
    ]

    // Answered at once: the files are on the phone, the largest some 1 MB.
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url ?? Self.home
        // A path without a dot is a screen of the page (/ABCD, a group), as the server has it.
        let path = url.path.contains(".") ? url.path : "/index.html"
        let file = Self.folder.appendingPathComponent(path).standardizedFileURL
        let data = file.path.hasPrefix(Self.folder.path + "/") ? try? Data(contentsOf: file, options: .mappedIfSafe) : nil
        let head = ["Content-Type": data == nil ? "text/plain" : Self.types[file.pathExtension.lowercased()] ?? "application/octet-stream",
                    "Content-Length": String(data?.count ?? 0), "Cache-Control": "no-cache"]
        guard let response = HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: head) else {
            return task.didFailWithError(URLError(.badServerResponse))
        }
        task.didReceive(response)
        if let data { task.didReceive(data) }
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
