# The apps for phones and tablets

A thin shell round the web app, for what a phone's own browser lacks: Bluetooth
on an iPhone, a screen that stays on, the whole screen for the ride, and the
share sheet. The web app is inside, with the 3D worlds of our routes, so riding
alone needs no server and no internet. A group, the map and Strava ask the
server the app was made for.

| | |
|---|---|
| `app/bundle.mjs` | makes the web app for in an app, in `build/app/` |
| `app/bridge.js` | gives the page `navigator.bluetooth`, `navigator.wakeLock` and `navigator.share`, by way of the shell |
| `app/probe.js` | the ride the workflows make in the app |
| `app/version.txt` | the version |
| `web/js/where.js` | where the server is, for the page |
| `server/apps.go` | which pages may ask the server, and the oldest app it works with |
| `ios/` | the iPhone and iPad app, in Swift |
| `android/` | the Android app, in Kotlin |

## The web app in the app

`make app` copies `web/` to `build/app/` and adds the version and the server's
address, from `APP_SERVER_WAAIER`. Without an address the app rides alone, and
says so where it needs a server. What only a site needs stays out: the service
worker, the manifest, Google's Street View.

The page has an address of the app's own, on no network: `waaier://app/` on an
iPhone and `https://appassets.androidplatform.net/` on Android. Rides and
settings are kept there, so they are the app's. The server lets that address in
([server.md](server.md#the-apps)). A link you share has the server's address,
and Strava comes back to that; the shell opens such an address in the page.

A change of `web/` reaches riders with the next build, so an app may be older
than its server. When the server stops working with old ones, `oldestApp` in
`server/apps.go` goes up, and `app/version.txt` with it.

**The address shows.** Whoever has an app can unpack it and read the server's
address. The repository is public, so the address is a secret of it, and the
workflows put it only in what goes to riders, in a run the owner starts. What a
push builds has no address, as anyone on GitHub can download it.

## The bridge

The page makes the calls it makes in a browser. The bridge turns each into a
message to the shell and the answer back, so the rest of `web/js` does not know
it is in an app. The calls are at their code in `app/bridge.js`.

- **Bluetooth**: the shell shows its own list of devices, named ones first, with
  their signal. It keeps the last eight that were chosen, so that the page finds
  its trainer back by itself the next time (`resume` in `web/js/ble/sensors.js`).
- **A ride** keeps the screen on and hides the system's bars.
- **Heat**: when the phone says it is hot, the 3D world draws fewer pixels.
- **Sharing**: a ride's FIT file under its own name. On Android, what the page
  saves goes to Downloads.
- **The host's pass**: what the phone's store sells and signed (`Pass.swift`,
  `Pass.kt`).
- **Other addresses** open in the phone's browser; signing in to Strava stays in
  the app.

`test/bridge.test.mjs` runs the bridge against a pretend shell with a trainer,
and `test/ui/app.mjs` the bundled web app in a browser, with and without its
server.

## iPhone and iPad

No browser on an iPhone has Web Bluetooth, as they are all Safari inside. So
there the app is the only way to connect a trainer. `SiteFiles.swift` serves the
page's files, `WebController.swift` holds the web view and answers the bridge,
and `Bluetooth.swift` does Web Bluetooth's calls with CoreBluetooth.
`project.yml` is the project, for XcodeGen, and `node ios/ios-icon.mjs` makes
the icon.

### The rides of the app before

Until 1.1 the app showed the site, so its rides lie with the site's address.
`TakeOver.swift` brings them along once.

### Building it

**On a Mac** with Xcode and XcodeGen (`brew install xcodegen`):
`APP_SERVER_WAAIER=https://... make ios`, open `ios/IndoorTourist.xcodeproj`, choose
your team under *Signing*, and run it on your phone. For a server on that Mac,
`APP_SERVER_WAAIER=http://<mac>.local:8111`, and the server started with `-addr
0.0.0.0:8111`.

**On GitHub** the `ios` workflow runs on every change of the app or of `web/`,
and by hand. It rides in the app on a simulator: alone with the demo trainer, in
a group, and with rides of the app before. The 3D world it rides in the Mac's
own WebKit, as the simulator there cannot draw it. How it runs on an iPhone,
only an iPhone shows. With *testflight* ticked, or on a tag `ios-v*`, it builds
the app with the server's address, signs it and uploads it.

### TestFlight, once

1. [Identifiers](https://developer.apple.com/account/resources/identifiers/list):
   an App ID `nl.yannie.waaier`, no capabilities needed.
2. [App Store Connect](https://appstoreconnect.apple.com/apps), *New App*: iOS,
   name *Indoor Tourist*, that bundle ID, SKU `waaier`.
3. The API key under *Users and Access*, *Integrations*, with the Admin role (to
   sign in the cloud), in the repository's secrets: `APP_STORE_CONNECT_API` (the
   text of the `.p8`), `ASC_KEY_ID`, `ASC_ISSUER_ID`, and `APPLE_TEAM_ID`; and
   the server, `https://...`, as `APP_SERVER_WAAIER`. A new address needs a new
   build.
4. *Actions*, *ios*, *Run workflow* with *testflight* ticked. After some minutes
   the build is in TestFlight, for 90 days.
5. Testers: people in your team right away (*Internal Testing*). Others get a
   group under *External Testing* with a public link, after Apple's beta review
   of the first build. Set that link as `IOS_APP_URL` on the server, and Safari
   on an iPhone points to it, step by step.

### The App Store: a checklist for the owner

TestFlight comes first: the store takes one of its builds. Apple's rules change:
its [upcoming requirements](https://developer.apple.com/news/upcoming-requirements/)
say what is new.

- [ ] **Agreements**, under *Business*: whether you are a trader (the EU's
  Digital Services Act). Without an answer the app is not offered in the EU; a
  trader's address and phone number are shown there.
- [ ] **App Information**: category *Health & Fitness*; Dutch and English.
  *Content Rights*: yes, the routes and worlds are made of open data
  ([world3d.md](world3d.md)), credited in the app; street photos, when the
  server and the rider choose them, are under their makers' licences.
- [ ] **App Compliance**: not a *Regulated Medical Device*; an app in this
  category has to say so.
- [ ] **Age rating**: *Messaging and Chat*, as riders in a group see and hear
  each other; *Health or Wellness Topics*, the workouts; *Contests*, the races.
  No open web browsing (other addresses open in Safari) and no social media.
- [ ] **App Privacy**: a privacy policy URL is required, and a link to it in the
  app: fill in [privacy.md](privacy.md), put it on the site and set `PRIVACY_URL` on
  the server, for the link in the help. The app itself
  collects nothing (`PrivacyInfo.xcprivacy`); what your server keeps (`-games`,
  the reverse proxy) and what you switch on there is yours to weigh against
  Apple's definitions.
- [ ] **Screenshots** for an iPhone of 6.3 and of 6.9 inch and an iPad of 13
  inch; the Simulator makes them (⌘S), and the demo trainer rides without a bike.
- [ ] **Description, keywords, a support URL** with a way to reach you, a
  copyright line.
- [ ] **Notes for the reviewer**: there is no account. Without a trainer:
  *Trainer verbinden*, *Proeftrainer*, then *Alleen rijden*, *Start*. A group:
  *Samen rijden* on one device, *Meedoen* with the four letters on another. Who
  meets whom (guideline 1.2): a group is joined with its code, unless its host
  switches on *Open rit*, and `OPEN_RIDES=off` on the server lists no strangers'
  rides. The house rules are agreed to before the first group; a tap on a rider,
  or on a name in *Berichten*, gives *Blokkeren* and *Melden*; names are
  filtered; who runs the server reads the reports in the game log and bans with
  its ban file ([server.md](server.md#blocking-and-reporting)); the host puts
  someone out. Give an address for the rest. The reviewers must reach the server:
  one that turns away data centres may turn them away.
- [ ] **Afterwards**: set `IOS_APP_URL` to the store's link: Safari on an iPhone
  then offers the App Store.

## Android

Chrome on Android connects a trainer too, so nobody needs this app. It adds the
whole screen, a start without a network and the worlds on the device. It is for
Android 12 and newer: before that, looking for a trainer asks where you are.
`Site.kt` serves the page's files, `MainActivity.kt` holds the web view and
answers the bridge, `Files.kt` shares and saves.

`Bluetooth.kt` does Web Bluetooth's calls with Android's own, and keeps its
oddities from the page: one thing at a time (`Queue.kt`), longer packets agreed
on first, and a second try when a connection fails at once. Turning or folding
the phone does not end the ride. A new phone takes the rides over from the old
one. Google's cloud does not get them.

**By hand**, with Android's SDK and Gradle: `make apk`, with
`APP_SERVER_WAAIER=https://...` for one with a server. For a server on that
computer: `http://localhost:8111`, and `adb reverse tcp:8111 tcp:8111`.

**On GitHub** the `android` workflow runs on every change of the app or of
`web/`, and by hand. It makes the apk and rides in it on an emulator without a
network (`android/probe.mjs`). `indoor-tourist-test.apk` is among the run's artifacts;
it has no server. It also makes the bundle Google Play takes, to know that it
can.

### The apk for riders, once

1. **The key.** Android takes a new version only from who made the one before,
   by its key. Make it on your own computer and keep it, with its password,
   where you will find it in ten years: who loses it can never update the app,
   and riders lose their rides with the old one.

       keytool -genkeypair -keystore waaier.keystore -alias waaier -keyalg RSA -keysize 4096 -validity 20000

2. **The secrets** of the repository: `ANDROID_KEYSTORE`, what `base64 -w0
   waaier.keystore` prints, and `ANDROID_KEYSTORE_PASSWORD`; and the server,
   `APP_SERVER_WAAIER`, which the iPhone app has too. Without the key each run
   signs `indoor-tourist-test.apk` with one of its own: then a next one does not go over
   it.
3. **Google's verification.** Android is going to install only apps whose maker
   has registered with Google, in some countries since September 2026 and
   elsewhere from 2027. Register `nl.yannie.waaier` with the key's fingerprint
   (`keytool -list -v -keystore waaier.keystore`) at
   [developer.android.com/developer-verification](https://developer.android.com/developer-verification).
   The free account is for apps without a commercial aim and reaches 50 devices;
   for more, or for a subscription, there is the full one, with identity papers.
4. **A release**: raise `app/version.txt`, then *Actions*, *android*, *Run
   workflow* with *release* ticked, or a tag `android-v<version>`. It puts
   `indoor-tourist-<version>.apk` among the repository's releases. That apk is public,
   and **who unpacks it reads the server's address in it**. Set
   `ANDROID_APP_URL` on the server to the release, and the help links to it.

### Google Play

Play takes a bundle (`.aab`), not an apk, and makes the apks for riders of it.
It needs the key and the secrets above. Let Google make the key riders' apps are
signed with, the default there: yours then only says that an upload is yours,
and Google can replace it when it is lost. An apk from the releases and the app
from Play then do not go over each other, so offer one of the two.

*Actions*, *android*, *Run workflow* with *play* ticked makes
`indoor-tourist-<version>-<build>.aab`, with the server's address, as the run's artifact
`indoor-tourist-play`. Upload it in the
[Play Console](https://play.google.com/console), first under *Internal testing*.
Each upload needs a higher build number, which each run has. **For a day, whoever
is signed in to GitHub can download it** and read the address in it; delete the
artifact once it is uploaded. Afterwards set `ANDROID_APP_URL` to the app's page
on Play.

## The host's pass, once

Without these steps the apps work as they are, and nobody pays. What it is:
[server.md](server.md#the-hosts-pass).

1. **Apple**: in App Store Connect, under *Business*, the agreement for paid apps,
   with the bank account and the tax forms. Then, at the app, *Subscriptions*: a
   group with one subscription of a month, product ID `nl.yannie.waaier.host`,
   its price, and an introductory offer: free, one month, for new subscribers.
   It goes to Apple's review together with a new build.
2. **Google**: in the Play Console a payments profile. Then *Subscriptions*: the
   product ID `nl.yannie.waaier.host`, a base plan of a month that renews by
   itself, and an offer on it for new customers with a free phase of a month.
3. **Try it** in TestFlight and in Play's internal test, with a test account of
   each store, on a server of your own with `HOST_PASS=on` and `PLAY_KEY`.
4. **Switch it on**: those two settings on the server, once both stores sell it and
   the riders' apps are new enough to buy it. Say it in the privacy statement
   ([privacy.md](privacy.md)) and in the stores' descriptions, with the price.
