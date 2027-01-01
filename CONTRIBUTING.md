# Contributing

Indoor Tourist lets friends ride their home trainers together: a video call, workouts
with a coach, real roads and a wheel to sit on. A Go server and a web app in
plain JavaScript, in Dutch, English, German and French.

Bug reports, ideas and pull requests are welcome, in English or Dutch. These
rules hold for everyone, people and AI agents; agents also read
[AGENTS.md](AGENTS.md).

## Reporting a problem

Open an issue with the browser and device, the trainer and sensors (make and
model), what you did and what you saw, and a screenshot where you can. For a
trainer that does not connect or hold its power, add its log: *Copy log* in
the trainer sheet.

Report a security problem privately, through *Report a vulnerability* on the
repository's Security tab, not in a public issue.

## Run and test

Go (the version in `go.mod` or newer) and Node 22 or newer.

    make dev      # the app from source on http://localhost:8112
    make test     # go vet, the Go tests and the unit tests; a minute or so
    make lint     # ESLint, for mistakes alone: a key twice in a table, code never reached
    make ui       # the browser checks
    make worlds   # the 3D worlds of our routes, not in git: some 15 minutes (routes/README.md)
    make skies    # a model's skies in place of the app's own, not in git: with a GPU, some 10 minutes (docs/generate.md)
    make textures # and its pictures of what the ground, roads, riders, signs and houses are of, the same way: some 7 minutes
    make plants   # and of the trees and plants: some 3 minutes
    make photos   # photos of what roads, walls, roofs and ground are of, and most trees' leaves and bark, from free scans, not in git: without a GPU, some 2 minutes (docs/generate.md)
    make views    # those worlds at fixed spots of every route, against the pictures approved before
    make previews # the pictures of the route choice, one a route; needs the worlds: some 40 minutes
    make pictures # the README's pictures, made anew from the app as it is; needs the worlds

`make dev` serves `web/` from disk: a reload shows a change. The checks and the
pictures start a server of their own on port 18111; 8111 stays the
deployment's. Without a trainer, turn on the *Demo trainer* in the trainer
sheet: the app pedals for you. `#review` behind the address opens a dashboard
of every object, texture and sound ([docs/world3d.md](docs/world3d.md), "Checking
it"). The browser checks need Playwright once: `npm i
--no-save playwright && npx playwright install chromium`. Each one starts its
own server; run one alone with `node test/ui/<name>.mjs`. Without the worlds a
ride is on the drawn road, and a test that needs a world skips it and says so.

## Where things are

| | |
|---|---|
| `server/` | the Go server: rooms, the relays to Strava, Endurain and intervals.icu, the map's tiles, the game log |
| `web/` | the app, served as it is: `js/engine/` the numbers, `js/ble/` Bluetooth, `js/screens/` the screens, `js/view/` the picture of the road, `vendor/` the packages it uses (`make vendor`) |
| `routes/` | the routes' sources, and the scripts that build `web/routes.json`, `web/roads/` and `web/worlds/` |
| `generate/` | the scripts that make pictures for the 3D world beforehand with a model: its skies, its materials, and its trees' and plants' pictures; the two that make its photos of free scans, of roads and walls and of trees; the two that make the riders' bodies and the people along the road; and the one that fits its colour grade on photos ([docs/generate.md](docs/generate.md)) |
| `test/` | the unit tests (`node --test`); `test/ui/` the browser checks; `ten.mjs` rides ten riders over every route and counts what is odd; `odd.mjs` finds what cannot be in the 3D worlds |
| `docs/` | how it works: [physics](docs/physics.md), [server](docs/server.md), [3D world](docs/world3d.md), [sound](docs/sound.md), [generated pictures](docs/generate.md), [apps](docs/apps.md), [privacy](docs/privacy.md) |
| `deploy/` | what hosting it takes ([how](docs/hosting.md)) |
| `app/`, `ios/`, `android/` | the web app put in the phone apps, and the shells round it for the iPhone and for Android |

## The rules

- **Packages and a build step** are fine where they help.
- **Nothing from another origin.** The browser asks only its own server;
  Strava, Endurain, intervals.icu and the map's tiles go through it. The
  exceptions: street photos, for who chose them, and Google's Street View in
  `web/streetview.html`, for who chose that. The CSP in `server/main.go` holds
  the browser to this, and allows no inline script.
- **Build the DOM with `h()`** from `web/js/ui.js`, never with `innerHTML` and
  text from a rider, a file or the server. localStorage goes through `store`
  (`web/js/store.js`).
- **Every text in Dutch, English, German and French**, in place:
  `T('nl', 'en', 'de', 'fr')` where it is used, with *du* and *tu*. Code, comments, docs and commits are in English; comments are short
  plain sentences, like the code around them.
- **The engine knows no DOM.** `web/js/engine/` and `web/js/ble/parse.js` run
  in Node and are unit-tested in `test/`.
- **A new file in `web/`** goes into the list in `web/sw.js`, and a line in
  `web/js` is 180 characters at most; `test/files.test.mjs` checks both.
- **Colours** are the variables at the top of `web/css/app.css`; a screen names
  no colour of its own.
- **On the bike**: targets of 44 px or more, text contrast of 4.5 (3 for large
  text). `node test/ui/audit.mjs` measures every screen at six sizes, from a
  small phone to a tablet; run it after a change to a screen.
- **Real physics.** A rider's speed comes from the forces in
  [docs/physics.md](docs/physics.md).
- **Docs are short and descriptive**: what a part does, how it works and
  where in the code; its numbers and details are at their names in the code.
  They change with the code, in the same commit: a formula in
  `docs/physics.md`; a message, address or setting of the server in
  `docs/server.md` (a setting also in `deploy/waaier.env.example`); the 3D
  world in `docs/world3d.md`; what a ride sounds like in `docs/sound.md`; the
  phone apps in `docs/apps.md`; what is kept or sent where in
  `docs/privacy.md`; what a rider can do in `README.md`.
- **Names others rely on stay**: the `waaier.` keys in localStorage and the
  rides in IndexedDB on riders' devices (a renamed one still reads the old),
  the backup file, the game log's records, the id a ride has at Strava,
  Endurain and intervals.icu, the apps' ID `nl.yannie.waaier` and the address
  `waaier://app/`, under which an iPhone keeps the rides, and the names and
  port in `deploy/`. Waaier is what the app was called before; elsewhere the
  word is the Dutch for an echelon.
- **Only what is, in git.** No mockups, analyses, plans, notes or old
  screenshots: a doc says what the app does now, a screenshot shows it as it
  is now, and why it changed goes in the commit message. No secrets, tokens,
  `.env` files, rides, or images downloaded from others (street photos, map
  tiles).

## Making a change

- Read the doc of the part you change first. Work on a branch of your own;
  one change per pull request.
- Small commits, each whole, with its tests passing. The subject is one plain
  sentence that says what is true after it, with no prefix or full stop:
  *Virtual gears are off unless turned on in Settings*. The body says what
  changed and why.
- A change comes with its test: the engine or `parse.js` a unit test in
  `test/`, the server a Go test in `server/`, a screen its browser check in
  `test/ui/`; what a change to the 3D world changes, `make views` shows. A
  test is deterministic (a fixed seed where chance plays), says in a comment
  what it proves, and keeps `make test` quick. It names a spot of a route by
  its place on earth (`metreAt` in `test/roads.mjs`), not by its metre.
- A change that needs a new mechanism (a new message, a server setting, a new
  kind of file) goes to the owner first, in an issue, with the simpler
  alternative. A new mechanism replaces an old one where it can.
- A pull request says what changed and why, which checks ran (`make test`,
  which browser checks, the audit) and what they found, and has a screenshot
  of a change that shows. AI tools are fine: say when a large part came from
  one, and read and test it as if you wrote it yourself.

## Licence and your contribution

Indoor Tourist is free for noncommercial use, and only the owner may sell it
([LICENSE](LICENSE)). So that a contribution can be part of both, you agree
to this by opening a pull request:

1. You keep the copyright of what you made.
2. You give the owner of Indoor Tourist a worldwide, perpetual, irrevocable, free,
   non-exclusive licence on it, which may be transferred and sublicensed, for
   any use, commercial too, and under any terms.
3. The same goes for your patents, as far as your contribution needs them.
4. You do not use your moral rights against changes to it, as far as the law
   allows that.
5. You made it yourself, or say whose it is, and you may give it: your
   employer too, where that matters.
6. Nothing is owed for it. Thank you!

## Out of scope

- Accounts, a database, riders' rides kept on the server: rooms live in
  memory, rides on the rider's device.
- Fonts, scripts, analytics or ads from elsewhere.
- ANT+, which no browser reaches; steering; and the buttons of Zwift's
  controllers straight from them, whose maker keeps how they talk closed:
  they come through OpenBikeControl.
- Sending rides straight to Garmin Connect: Garmin lets only its partners in,
  which a server anyone can run is not.
- An app beyond the shell round the web app ([docs/apps.md](docs/apps.md)): what
  a rider sees is in `web/`, once.
