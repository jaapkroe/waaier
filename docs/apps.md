# The apps for phones and tablets

A thin shell round the web app, for what a phone's own web view lacks:
Bluetooth, the share sheet, the screen kept on, the whole screen for the
ride. The web app lies in the app, with the 3D worlds of our routes, so
riding alone needs no server and no internet. A group, the map, Strava and
the like ask the server the app was made for.

| | |
|---|---|
| `app/bundle.mjs` | makes the web app for in an app, in `build/app/` |
| `app/bridge.js` | in that page, before its scripts: `navigator.bluetooth`, `navigator.wakeLock` and `navigator.share` on the shell's calls |
| `app/probe.js` | the ride the workflows make in the app |
| `app/version.txt` | the version |
| `web/js/where.js` | where the server is, for the page |
| `server/apps.go` | the server's side: which pages may ask it, and the oldest app it works with |
| `ios/` | the iPhone and iPad app, in Swift |
| `android/` | the Android app, in Kotlin |

## The web app in the app

`make app` copies `web/` to `build/app/` and adds `app.json` and `app.js`:
the version and the server's address, from `APP_SERVER_WAAIER`. Without
an address the app rides alone, and says so where a server is needed. The
page's CSP lets it ask that server and no other. What only a site needs (the
service worker, the web app's manifest, Google's Street View) stays out.

The page comes from an address of the app's own, `waaier://app/` on an
iPhone and `https://appassets.androidplatform.net/`, which is on no network,
on Android; so its rides and settings are the app's. The server lets that
address in ([server.md](server.md), "The apps"). At the start, and each time
the network is back, the page asks the server's `/api/config`; until it
answers, all there is is what works without. A link it shares has the
server's address, and Strava comes back to that: the shell opens such an
address in the page.

A change of `web/` reaches the riders with a new build of the app. So an app
may be older than its server: `oldestApp` in `server/apps.go` goes up when the
server stops working with an older one, and `app/version.txt` with it.

**The address shows.** `APP_SERVER_WAAIER` is a secret of the repository
because the repository is public and holds no address; but who has an app
can unpack it and read it. The workflows therefore put it only in what goes
to riders, in a run the owner starts. What a push builds, whose artifacts
anyone on GitHub can download, has no address.

## The bridge

The bridge gives the page the browser's own calls, so the rest of `web/js`
knows of no app. Each becomes a message to the shell with an answer; an
error comes back as `NameError: message` and becomes the DOMException a
browser throws. What happens by itself the shell says through
`window.__waaier`. The calls and the news are at their code in
`app/bridge.js`; UUIDs are written out in full in small letters, values are
base64. The shell answers only the app's own page, in its main frame.

- **Bluetooth**: `requestDevice` opens the shell's own list of the devices
  in reach that fit its filters, named ones first, with their signal. Closing
  it is the browser's `NotFoundError`. A page that is left takes its
  connections with it.
- **A ride** has the wake lock: the shell keeps the screen on, and hides the
  system's bars. An Android screen of 120 pictures a second draws 60 then.
- **Heat**: how hot the phone says it is; from "hot" on, the 3D world is
  drawn at one pixel to a CSS pixel.
- **Sharing**: the share sheet, a ride's FIT file under its own name. What
  the page saves goes to Downloads on Android.
- **Other addresses** open in the phone's browser; Strava's sign-in stays in
  the app.

`test/bridge.test.mjs` runs the bridge and `sensors.js` against a pretend
shell with an FTMS trainer; `test/ui/app.mjs` the bundled web app in a
browser, with and without its server.

## iPhone and iPad

No browser on an iPhone has Web Bluetooth: they are all Safari inside. So
there the app is the only way to connect a trainer. `SiteFiles.swift` serves
the page's files, `WebController.swift` holds the WKWebView and answers the
bridge, `Bluetooth.swift` is Web Bluetooth's calls on CoreBluetooth.
`project.yml` is the project, for XcodeGen; the icon is `web/icon.svg`,
square: `node ios/ios-icon.mjs`.

**The rides of the app before.** Until 1.1 the app showed the site, so a
rider's rides and settings lie with the site's address. `TakeOver.swift`
brings them along once: an empty page with that address reads them, which
needs no network, and the app's own page writes what it does not have yet
(`app/takeover.js`). They stay with the old address as well.

**On a Mac** with Xcode and XcodeGen (`brew install xcodegen`):
`APP_SERVER_WAAIER=https://... make ios`, open `ios/Waaier.xcodeproj`, choose
your team under *Signing*, and run it on your phone. For a server on that Mac,
`APP_SERVER_WAAIER=http://<mac>.local:8111`, and the server started with
`-addr 0.0.0.0:8111`.

**On GitHub** the `ios` workflow runs on every change of the app or of
`web/`, and by hand. It puts the web app in the app, with the worlds
(`worlds.yml` bakes those once and keeps them in the cache), rides in it on a
simulator (`app/probe.js`: the bridge answers, a ride alone with the demo
trainer on the drawn road, a group on the runner's own server, the rides of
the app before), rides the 3D world in the Mac's own WebKit, as the simulator
of a virtual Mac cannot draw it, and archives the app for a device. How the 3D
world runs on an iPhone, only an iPhone shows. With *testflight* ticked, or on a
tag `ios-v*`, it makes that archive with the server's address, signs it with
the team's cloud-managed certificate and uploads it.

### TestFlight, once

1. [Identifiers](https://developer.apple.com/account/resources/identifiers/list):
   an App ID `nl.yannie.waaier`, no capabilities needed.
2. [App Store Connect](https://appstoreconnect.apple.com/apps), *New App*:
   iOS, name *Waaier*, that bundle ID, SKU `waaier`.
3. The API key under *Users and Access*, *Integrations*, with the Admin role
   (to sign in the cloud), in the repository's secrets: `APP_STORE_CONNECT_API`
   (the text of the `.p8`), `ASC_KEY_ID`, `ASC_ISSUER_ID`, and `APPLE_TEAM_ID`;
   and the server, `https://...`, as `APP_SERVER_WAAIER`. A new address needs a
   new build.
4. *Actions*, *ios*, *Run workflow* with *testflight* ticked. After some
   minutes the build is in TestFlight, for 90 days.
5. Testers: people in your team right away (*Internal Testing*). Others get a
   group under *External Testing* with a public link, after Apple's beta
   review of the first build. Set that link as `IOS_APP_URL` on the server,
   and Safari on an iPhone points to it, step by step.

### The App Store: a checklist for the owner

TestFlight comes first: the store takes one of its builds.

- [ ] **App Information**: category *Health & Fitness*; Dutch and English.
  *Content Rights*: yes, the routes and worlds are made of open data
  ([world3d.md](world3d.md)), credited in the app; street photos, when the
  server and the rider choose them, are under their makers' licences.
- [ ] **Age rating**: no open web browsing (other addresses open in Safari);
  riders in a group see and hear each other.
- [ ] **App Privacy**: a privacy policy URL is required: fill in
  [privacy.md](privacy.md) and put it on the site. The app itself collects
  nothing (`PrivacyInfo.xcprivacy`); what your server keeps (`-games`, the
  reverse proxy) and what you switch on there is yours to weigh against
  Apple's definitions.
- [ ] **Screenshots** for the largest iPhone and the largest iPad; the
  Simulator makes them (⌘S), and the demo trainer rides without a bike.
- [ ] **Description, keywords, a support URL** with a way to reach you, a
  copyright line.
- [ ] **Notes for the reviewer**: there is no account. Without a trainer:
  *Trainer verbinden*, *Proeftrainer*, then *Alleen rijden*, *Start*. A
  group: *Samen rijden* on one device, *Meedoen* with the four letters on
  another. Who meets whom (guideline 1.2): a group is joined with its code,
  unless its host switches on *Open rit*; the host puts someone out for good;
  there is no way in the app to report someone, so give an address for that,
  and `OPEN_RIDES=off` on the server lists no strangers' rides. The reviewers
  must reach the server: one that turns away data centres may turn them away.
- [ ] **Afterwards**: set `IOS_APP_URL` to the store's link: Safari on an
  iPhone then offers the App Store.

## Android

Chrome on Android connects a trainer as well, so nobody needs this app: it
adds the whole screen, a start without a network, and the worlds on the
device. It is for Android 12 and newer: before that, a search for a trainer
asks where you are. `Site.kt` serves the page's files, `MainActivity.kt`
holds the web view and answers the bridge, `Files.kt` shares and saves.

`Bluetooth.kt` is Web Bluetooth's calls on Android's GATT, whose ways it
takes from the page: a device is asked one thing at a time (`Queue.kt`),
longer packets are agreed on before anything else, and a connection that
fails at once, as often happens, is tried again. The phone turned, folded or
split keeps the page, so a ride goes on. Back closes a sheet or goes a
screen back; at home the app goes away. A new phone takes the rides over
from the old one; Google's cloud does not get them.

**By hand**, with Android's SDK and Gradle: `make apk`, with
`APP_SERVER_WAAIER=https://...` for one with a server. For a server on that
computer: `http://localhost:8111`, and `adb reverse tcp:8111 tcp:8111`.

**On GitHub** the `android` workflow runs on every change of the app or of
`web/`, and by hand. It tests the queue, makes the apk, and rides in it on an
emulator without a network (`android/probe.mjs`: the start, back, the bridge,
a ride alone in a 3D world). `waaier-test.apk` is among the run's artifacts;
it has no server.

### The apk for riders, once

1. **The key.** Android takes a new version only from who made the one
   before, by its key. Make it on your own computer and keep it, with its
   password, where you will find it in ten years: who loses it can never
   update the app, and riders lose their rides with the old one.

       keytool -genkeypair -keystore waaier.keystore -alias waaier -keyalg RSA -keysize 4096 -validity 20000

2. **The secrets** of the repository: `ANDROID_KEYSTORE`, what
   `base64 -w0 waaier.keystore` prints, and `ANDROID_KEYSTORE_PASSWORD`; and
   the server, `APP_SERVER_WAAIER`, which the iPhone app has too. Without the
   key each run signs `waaier-test.apk` with one of its own: then a next one
   does not go over it.
3. **Google's verification.** Android is going to install only apps whose
   maker has registered with Google, in some countries since September 2026
   and elsewhere from 2027. Register `nl.yannie.waaier` with the key's
   fingerprint (`keytool -list -v -keystore waaier.keystore`) at
   [developer.android.com/developer-verification](https://developer.android.com/developer-verification).
   The free account is for apps without a commercial aim and reaches 50
   devices; for more, or for a subscription, there is the full one, with
   identity papers.
4. **A release**: raise `app/version.txt`, then *Actions*, *android*, *Run
   workflow* with *release* ticked, or a tag `android-v<version>`. It puts
   `waaier-<version>.apk` among the repository's releases. That apk is public,
   and **who unpacks it reads the server's address in it**. Set
   `ANDROID_APP_URL` on the server to the release, and the help links to it.
