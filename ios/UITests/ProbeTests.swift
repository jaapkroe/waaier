import XCTest

// The app's probe on a simulator (docs/apps.md): the web app that lies in
// the app rides by itself (app/probe.js), and writes on the page what came
// of it. The page comes up, the shell answers it, the demo trainer rides
// alone in a 3D world the app built, and it opens a group on the server the
// workflow starts on the Mac, which the app was made for. Before that, what
// the app of before kept for the server's address has come along, once
// (TakeOver): the tests run by their names, and the first sees it. The
// simulator has no Bluetooth.
final class ProbeTests: XCTestCase {
    func test1Ride() {
        let said = ride()
        XCTAssertTrue(said.contains(#""name":"Ina","rides":1"#), "what the app before kept did not come along: \(said)")
    }

    func test2RideInTheLeastDetail() { ride(#"{"detail3d":0,"textures3d":false,"scale3d":0.5}"#) }

    // A ride with these settings; what the probe said.
    @discardableResult private func ride(_ set: String = "{}") -> String {
        let app = XCUIApplication()
        app.launchArguments = ["-probe", "-set", set, "-before", #"{"kept":{"waaier.me":"{\"name\":\"Ina\"}"},"rides":[{"id":1700000000000,"samples":[]}]}"#]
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
        return line.label
    }
}
