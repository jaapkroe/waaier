import XCTest

// The app's probe on a simulator (docs/apps.md): the web app that lies in
// the app rides by itself (app/probe.js), and writes on the page what came
// of it. The page comes up, the shell answers it, the demo trainer rides
// alone, and it opens a group on the server the workflow starts on the Mac,
// which the app was made for. Before that, what the app of before kept for
// the server's address has come along (TakeOver). The simulator has no
// Bluetooth; and no 3D world: it draws through a process of its own,
// SimMetalHost, which the GPU's driver of GitHub's virtual Macs ends on it.
// That world is ridden in WebKit on the Mac itself (test/ui/app.mjs).
final class ProbeTests: XCTestCase {
    func testARideInTheApp() {
        let app = XCUIApplication()
        app.launchArguments = ["-probe", "-set", #"{"world3d":false}"#, "-before", #"{"kept":{"waaier.me":"{\"name\":\"Ina\"}"},"rides":[{"id":1700000000000,"samples":[]}]}"#]
        app.launch()

        let line = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'probe: ok' OR label BEGINSWITH 'probe: failed'")).firstMatch
        let came = line.waitForExistence(timeout: 420)
        let picture = XCTAttachment(screenshot: app.screenshot())
        picture.name = "ride"
        picture.lifetime = .keepAlways
        add(picture)
        XCTAssertTrue(came, "the probe wrote nothing: \(app.webViews.staticTexts.allElementsBoundByIndex.prefix(20).map(\.label))")
        print(line.label)
        XCTAssertTrue(line.label.hasPrefix("probe: ok"), line.label)
        XCTAssertTrue(line.label.contains(#""name":"Ina","rides":1"#), "what the app before kept did not come along: \(line.label)")
    }
}
