import XCTest

// The app's probe on a simulator (docs/apps.md): the web app that lies in
// the app rides by itself (app/probe.js), and the shell writes what came of it
// in a file for this test, as the screen does not answer a test's questions in
// time while the page rides. The page comes up, the shell answers it, the demo
// trainer rides alone, and it opens a group on the server the workflow starts
// on the Mac, which the app was made for. Before that, what the app of before
// kept for the server's address has come along (TakeOver). The simulator has no
// Bluetooth; and no 3D world: it draws through a process of its own,
// SimMetalHost, which the GPU's driver of GitHub's virtual Macs ends on it.
// That world is ridden in WebKit on the Mac itself (test/ui/app.mjs).
final class ProbeTests: XCTestCase {
    func testARideInTheApp() {
        let app = XCUIApplication()
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("probe.txt")
        try? FileManager.default.removeItem(at: file)
        app.launchArguments = ["-probe", file.path, "-set", #"{"world3d":false}"#, "-before", #"{"kept":{"waaier.me":"{\"name\":\"Ina\"}"},"rides":[{"id":1700000000000,"samples":[]}]}"#]
        app.launch()

        var said = "the probe said nothing"
        for _ in 0..<420 {
            if let text = try? String(contentsOf: file, encoding: .utf8) { said = text; break }
            Thread.sleep(forTimeInterval: 1)
        }
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = "ride"
        picture.lifetime = .keepAlways
        add(picture)
        print(said)
        XCTAssertTrue(said.hasPrefix("probe: ok"), said)
        XCTAssertTrue(said.contains(#""name":"Ina","rides":1"#), "what the app before kept did not come along: \(said)")
    }
}
