import XCTest

// The app's probe on a simulator (docs/ios.md), against the server the
// workflow starts on the Mac at localhost:8111: the site comes up in the
// app, the bridge is in it and the shell answers it, and the page offers
// to connect a trainer, as it does where there is Web Bluetooth. Asks for
// nothing; the simulator has no Bluetooth. About half a minute.
final class ProbeTests: XCTestCase {
    func testThePageHasBluetooth() {
        let app = XCUIApplication()
        app.launchArguments = ["-base", "http://localhost:8111", "-probe"]
        app.launch()

        let probe = app.webViews.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'probe:'")).firstMatch
        XCTAssertTrue(probe.waitForExistence(timeout: 60), "no probe line in the page")
        // getAvailability is answered by the shell: true or false, not an error.
        XCTAssertTrue(probe.label.hasPrefix("probe: bluetooth function true,") || probe.label.hasPrefix("probe: bluetooth function false,"), probe.label)
        XCTAssertTrue(probe.label.contains("share function, wakeLock function"), probe.label)

        let trainer = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS 'Trainer verbinden' OR label CONTAINS 'Connect your trainer'")).firstMatch
        XCTAssertTrue(trainer.waitForExistence(timeout: 30), "no trainer button on the home screen")
        trainer.tap()
        let connect = app.webViews.buttons.matching(NSPredicate(format: "label == 'Verbinden' OR label == 'Connect'")).firstMatch
        XCTAssertTrue(connect.waitForExistence(timeout: 15), "the page says it cannot connect a trainer")
    }
}
