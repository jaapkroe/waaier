# The iPhone and iPad app

Every browser on an iPhone is Safari inside, and WebKit has no Web
Bluetooth: in Safari you can join, call and coach, not connect a trainer.
The app is a thin shell round the site that adds what is missing. It loads
the site itself, so a change of the site reaches the app at once; only a
change in `ios/` needs a new build. The site's address is not in the
repository: the workflow gives it from the secret `APP_SERVER_WAAIER`, as the
build setting `WAAIER_SITE`, which becomes `WaaierSite` in `Info.plist`.

| | |
|---|---|
| `ios/Waaier/WaaierApp.swift` | the scene, and the shell's settings (`Shell`) |
| `ios/Waaier/WebController.swift` | the WKWebView: where pages may go, camera and microphone, dialogs, downloads, sharing, the page's calls |
| `ios/Waaier/Bluetooth.swift` | Web Bluetooth's calls on CoreBluetooth |
| `ios/Waaier/DeviceList.swift` | the list to pick a device from |
| `ios/Waaier/bridge.js` | injected into the page: `navigator.bluetooth`, `navigator.wakeLock`, `navigator.share` |
| `ios/UITests/ProbeTests.swift` | the probe on a simulator |
| `ios/project.yml` | the project, for XcodeGen; `Info.plist` and the Xcode project are made from it |

## What the shell does

- **Bluetooth.** The page's own code (`web/js/ble/sensors.js`) runs unchanged
  on the `navigator.bluetooth` of `bridge.js`. `requestDevice` opens a native
  list of the devices in reach that fit its filters (services announced,
  name or its start), named ones first, with their signal; one already
  connected to the phone is in it too. Closing the list is the browser's
  `NotFoundError`.
- **The screen stays on** during a ride: `navigator.wakeLock` keeps iOS's idle
  timer off, and lets go when the page is hidden, as Safari does.
- **Sharing** goes to the share sheet. A ride's FIT file is written out under
  its name, so *Save to Files* keeps it as a `.fit` for Garmin Connect. A
  download (`<a download>`) is offered in the share sheet as well.
- **Camera and microphone** for a call are granted to the site; iOS asks the
  person once, with the purpose in `Info.plist` (Dutch in `nl.lproj`).
- **Pages.** The site stays in the app, and so does Strava's sign-in while
  linking it (the way back needs the page's own store). Should the site
  redirect its first load elsewhere (it moved), the app follows and takes
  that as the site. Any other address opens in Safari; Street View loads in its frame. `confirm()` is a native
  alert. When the site cannot be reached, a word and a button to try again.
- A page that is left takes its Bluetooth connections with it, as in a
  browser. When iOS ends the page's process, it starts again at its address.

## The bridge

The shell injects `bridge.js` at the start of every page of the site, in
the main frame, before the page's scripts; the page's CSP does not apply to
it. The bridge calls the message handler `waaier`; the answer is the promise
of `postMessage`. An error comes back as `NameError: message` and becomes the
DOMException a browser throws (`NotFoundError`, `NetworkError`,
`NotAllowedError`, ...). The shell answers only the site's own main frame.

| Call | Gives | Answer |
|---|---|---|
| `available` | | whether Bluetooth may be there: no when iOS does not allow it, and the trainer sheet then points to Settings |
| `request` | `filters [{services, name?, namePrefix?}]`, `all`, `optional` | `{id, name}` of the chosen device |
| `connect`, `disconnect` | `id` | |
| `services` | `id` | the services' UUIDs |
| `characteristics` | `id, service` | `[{uuid, properties}]` |
| `notify` | `id, service, char, on` | once the device has it |
| `write` | `id, service, char, value, response` | with `response`, once the device answers |
| `read` | `id, service, char` | the value |
| `awake` | `on` | |
| `share` | `files [{name, data}]`, `title`, `text`, `url` | once shared; `AbortError` when closed |
| `hello` | | `{platform, version}` |

UUIDs are written out in full, in small letters, as Web Bluetooth gives them;
values are base64. What a device notifies comes back as
`__waaier({type: 'value', id, service, char, value})`, a device that drops off
as `__waaier({type: 'disconnected', id})`. While connected, a characteristic
is one object, so a listener hears each value once; after a reconnect the
objects are new.

`test/bridge.test.mjs` runs the bridge and `sensors.js` against a pretend
shell with an FTMS trainer: choose, connect, data, orders, a drop-off and the
reconnect, errors, wake lock and sharing.

## Building

On GitHub (free on its macOS runners), the `ios` workflow, on every change in
`ios/` or `web/js/ble/` and by hand:

1. makes the project with XcodeGen, build number = the run's number;
2. starts the server on the runner and runs the probe on a simulator, through
   a redirect as of a site that moved: the site comes up in the app, the
   bridge is there and the shell answers, the page offers to connect a
   trainer (the simulator has no Bluetooth);
3. archives the app for a device, unsigned;
4. by hand with *testflight* ticked, or on a tag `ios-v*`: signs it with the
   team's cloud-managed certificate and uploads it to App Store Connect.

On a Mac with Xcode and XcodeGen (`brew install xcodegen`): `make ios`, then
open `ios/Waaier.xcodeproj`, choose your team under *Signing*, set
`WAAIER_SITE` to the site's address under *Build Settings*, and run it on
your phone. A debug build takes another site at launch, for instance the
server on your Mac: *Edit Scheme*, *Arguments*, `-base http://<mac>.local:8111`,
with the server started as `go run ./server -web web -addr 0.0.0.0:8111`.

The icon is `web/icon.svg`, square: `node ios/ios-icon.mjs`.

## TestFlight, once

1. [Identifiers](https://developer.apple.com/account/resources/identifiers/list):
   an App ID `nl.yannie.waaier`, no capabilities needed.
2. [App Store Connect](https://appstoreconnect.apple.com/apps), *New App*:
   iOS, name *Waaier*, that bundle ID, SKU `waaier`.
3. The API key under *Users and Access*, *Integrations*, with the Admin role
   (to sign in the cloud), in the repository's secrets: `APP_STORE_CONNECT_API`
   (the text of the `.p8`), `ASC_KEY_ID`, `ASC_ISSUER_ID`, and `APPLE_TEAM_ID`;
   and the site, `https://...`, as `APP_SERVER_WAAIER`. A new address of the
   site needs a new build.
4. *Actions*, *ios*, *Run workflow* with *testflight* ticked. After some
   minutes of processing the build is in TestFlight (`Info.plist` already
   answers the question about encryption).
5. Testers: people in your team right away (*Internal Testing*). Others get a
   group under *External Testing* with a public link, after Apple's beta
   review of the first build. Set that link as `IOS_APP_URL` on the server,
   and Safari on an iPhone points to it.

What a rider sees. Safari on an iPhone or iPad, or Chrome or another browser
there (Safari inside), and the web app on the home screen, say in the
trainer sheet that no browser there can connect a trainer, not even Chrome,
as Apple lets no website use Bluetooth; with a button to the link and *Stap
voor stap*: a sheet that says what TestFlight is (Apple's own app to try
apps before they are in the store, free, no account with Waaier) and the
four steps: install TestFlight, open the invitation on this device, open
Waaier, say yes to Bluetooth. A build from TestFlight works for 90 days. A
server without `IOS_APP_URL` says so honestly: it offers no app; ask whoever
showed you Waaier for a link, or connect the trainer with Chrome on a laptop
or an Android phone and join with the iPhone for picture and sound. A link
that is not TestFlight's (the App Store's, below) is offered as the App
Store, without TestFlight's steps.

A web app of Waaier on the home screen (Safari's *Add to Home Screen*) has
the same name and icon as the app, but no Bluetooth: the sensor sheet says
which of the three it is, Safari, the web app or the app, from
`navigator.standalone` and the app's user agent.

Apple's reviewers must be able to reach the site: a server that turns away
data centres may turn them away too.

## The App Store: a checklist for the owner

Putting Waaier in the App Store takes the owner's Apple account, and is done
in App Store Connect, not here. TestFlight (above) must work first: the store
takes one of its builds. What to do, once:

- [ ] **Membership** of the Apple Developer Program, which the TestFlight
  steps already need. As an organisation it needs a D-U-N-S number; as a
  person, your own name is shown as the seller.
- [ ] **App Information**: name *Waaier*, a subtitle (*Samen fietsen op je
  trainer*), category *Health & Fitness* (`Info.plist` says
  `healthcare-fitness`), Dutch and English as languages.
- [ ] **Content Rights** (in App Information): yes, it contains, shows or
  accesses third-party content. The routes and the 3D worlds (`web/worlds/`)
  are made of open data (OpenStreetMap and others, see
  [world3d.md](world3d.md)), credited in the app. Only when the server and
  the rider switch them on: street photos from Mapillary and Panoramax, each
  under its licence with its maker named on the picture, and Google Street
  View (`streetview.html`), under Google's terms with your own key. Apple
  then asks whether you have the rights it needs: weigh that against those
  licences and terms.
- [ ] **Age rating**: answer the questions as the app is. There is no open
  web browsing (other addresses open in Safari); riders in a group see and
  hear each other in a call, with people who have its code, or anyone on
  the server when the host made it an open ride (below).
- [ ] **Pricing and Availability**: free; the countries.
- [ ] **App Privacy**: a privacy policy URL is required: fill in
  [privacy.md](privacy.md) and put it on the site. Then the labels. The app
  itself collects nothing (`PrivacyInfo.xcprivacy`); the server without
  `-games` keeps nothing and has no access log, so then *Data Not
  Collected* fits. What you add is yours to weigh against Apple's
  definitions: the game log (`-games`, on in the podman unit: of each who
  rides, in a group or alone, the name, IP address and browser, when, the
  route and how far, twelve months), a reverse proxy that keeps IP
  addresses, your TURN server, what you switch on (street photos, Google),
  and Strava, intervals.icu and Endurain, which each rider links, through
  every server.
- [ ] **Export compliance** is answered: `ITSAppUsesNonExemptEncryption` is
  false (only the standard encryption of https and of the call).
- [ ] **Screenshots**: the app runs on iPhone and iPad
  (`TARGETED_DEVICE_FAMILY` 1,2), so a set for the largest iPhone (6.9",
  1320 × 2868 or 1290 × 2796) and the largest iPad (13", 2064 × 2752 or
  2048 × 2732). The Simulator makes them (⌘S): the demo trainer (*Trainer
  verbinden*, *Proeftrainer*) rides without a bike; a group needs a second
  simulator or browser with the code. Up to ten each; the ride screen, the
  lobby with its code, a workout and the results say most.
- [ ] **Description, keywords, support URL** (required: a page with a way to
  reach you), and a copyright line.
- [ ] **App Review Information**: no sign-in (there is no account). A
  contact, and notes for the reviewer, for instance:
  - Bluetooth is for a smart trainer, a heart rate strap and a cadence
    sensor (the text iOS shows is in `Info.plist`, Dutch in `nl.lproj`).
  - Without a trainer: *Trainer verbinden*, switch on *Proeftrainer*, then
    *Alleen rijden* and *Start*: the app pedals itself.
  - A group: *Samen rijden* on one device, *Meedoen* with the four letters
    on another; camera and microphone are for the call in the group.
  - The app is the site with what Safari lacks added natively: Bluetooth
    with its own device list, the share sheet for the ride's FIT file, the
    screen kept on. Say so: a reviewer may take an app that shows a site
    for a mere web view (guideline 4.2).
  - Who meets whom (guideline 1.2 asks apps where strangers meet for a way
    to report and block them). A group is joined with the code its host
    shares, unless the host or coach switches on *Open rit* (off in every
    new group): then everyone on that server sees it under *Meedoen*, with
    the host's name, the names of the route and the workout (as typed, at
    most 40 characters), how many ride and when a club rides, and can join
    without the code (`GET /api/open`, [server.md](server.md)). With
    `OPEN_RIDES=off` the server lists no group at all. In a group riders see
    each other's names (16 characters at most), short words (60, shown as
    text, never as markup) and, in the call they choose to join, picture and
    sound. The host or coach puts someone out: their name in the list,
    *Uit de groep zetten*; they cannot come back this time (to a club's
    group, until it sleeps), and *Mag terug* lets them. *Groep op slot*
    lets nobody new in. Anyone can hang up, or leave the group. There is no
    way in the app to report someone, nor for a rider who does not lead to
    block one: the nearest are the host putting them out and the contact
    address of the server's privacy statement ([privacy.md](privacy.md)),
    which the support page should give too. Say so in the notes; and if
    the server the app points to should list no strangers' rides, set
    `OPEN_RIDES=off` on it.
  - The reviewers must reach the site, from Apple's network.
- [ ] **The version**: 1.0, its build from TestFlight (a run of the `ios`
  workflow with *testflight*), then *Add for Review* and *Submit*. Release
  by hand or as soon as it is approved.
- [ ] **Afterwards**: set `IOS_APP_URL` to the store's link
  (`https://apps.apple.com/app/id...`): Safari on an iPhone then offers the
  App Store, without TestFlight. A change of the site reaches the app at
  once; a change in `ios/` needs a new build (its number rises by itself)
  and a new version in App Store Connect.
