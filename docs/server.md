# The server

One Go binary with the web app inside, in `server/`. It lets riders find each
other, passes on what they say, and fetches the few things a browser may not
fetch itself. The riding happens on the phones: each moves its own rider
([physics](physics.md)) and says where it is.

Rooms live in memory. There are no accounts and there is no database. On disk it
keeps map tiles, the 3D worlds it made for riders' own routes and for who
explores, with `CLUBS_FILE` the [clubs](#clubs) made in the app, with
`ROOMS_FILE` the rooms [while it restarts](#over-a-restart), and with `-games` a
[log of the rides](#game-log).

Browser and server talk JSON over a websocket at `/ws`. `t` says what a message
is. The code of a message is in `room.go` and `hub.go`, on the app's side in
`web/js/net.js` and `session.js`.

## From the phone

| | |
|---|---|
| `join {code, key, person, rider, as, new, own, take}` | come into a room, by its code or a club's name; without a code, open one. `key` gives this tab its place back, `person` this browser. `as` asks for the place of a rider who is away, `new` says you are nobody of those. `own` is the host's key of a club, with `take` when its link was just opened |
| `join {code, mate}` | come in as a rider's second screen |
| `mate {new}` | ask for the key of a second screen; `new` makes another one, and ends the old |
| `remote {op}` | from a second screen, the only thing it may send: `mic`, `cam`, `call` or `hangup` |
| `me {rider}` | who I am: name, colour, looks (`woman`, `skin`, `hair`, `kit`: the numbers of `engine/kit.js`), FTP (`est` when it is a guess), maximum and threshold heart rate (`lthr`), `beat` (how my heart usually beats, only of who turned that on), `pzones` and `hzones` (the edges of zones of my own, if I set them), `ready`, `meter`, `own` (my own level in a workout) and `watch`. Never a weight |
| `plan`, `route`, `start`, `stop` | the host's or the coach's; `start {ride}`, of a ride that waits: [wait for nobody any more](#the-start) |
| `pass {pass}` | anyone's proof from a store, for [the whole group](#the-hosts-pass) |
| `way {ride, way}` | who leads, while the group explores: [what changes on the road ahead](#exploring-together) |
| `there {ride}` | my picture of this ride can be ridden |
| `host {id}`, `coach {id}` | hand a role over; `coach` without an `id` takes it away |
| `free {id}`, `kick {id}`, `unkick {id}` | free the place of a rider who is away; put a person out; let them back in |
| `lock`, `unlock` | nobody new comes in; who was there may still come back |
| `follow {code}`, `drop {id}` | ride along with another room, or with no code no more; let one that rides along go |
| `open {ok}` | on the list of open rides, or off it |
| `club {code}`, `when {when}` | become a club's room under that name; its ride each week, `{day, min}` with 0 for Sunday, in each rider's own time |
| `let {id, ok}` | yes or no to who asks for a place (`as`) |
| `clock {op, x, id}` | the coach's knobs: `run` `pause` `seek` `level` `rpm`, `hr` (a ceiling of the maximum heart rate) or `lt` (of the threshold), `adj` (one rider's level) and `own` (how far riders may set their own) |
| `say {k, n, text, to}` | the coach's word, large, to all or to one. `k` is a phrase each app says in its own language, or `count` for a countdown of `n` seconds; else `text` |
| `chat {k, text}`, `cheer {id}` | anyone's message to who is in the room, before a ride too, or a thumbs-up; the server passes it on and keeps none, but for a [report](#blocking-and-reporting) |
| `block {id, ok}`, `report {id, reason, text}` | [block](#blocking-and-reporting) a rider, or no longer; report one, also who just left. `reason` is `grof`, `seksueel`, `bedreigend` or `anders` |
| `pos {p, at}` | four times a second: metres, speed (twice), watts, rpm, bpm, flags (2: passing, 4: a ceiling of the heart rate holds my target back), that target in watts, where I ride across the road (m right of its middle) and, in a wind, where I do for the lee (the same); `at` is when, by the server's clock |
| `time {id, x}` | a time I rode: `fin` at the finish, `k1`, `k2`, … a climb, `s` the sprint |
| `sum {s}` | my ride in a few numbers, for the overview after it |
| `call`, `rtc` | who is in the call, and WebRTC's descriptions |
| `leave`, `ping` | |

## To the phone

| | |
|---|---|
| `joined` | your place, its key, `watch`, and the STUN and TURN servers |
| `own {ok}` | is the host's key right? |
| `away {away}` | riders with your name are away. Is one of them you? |
| `wait`, `seat {code, key, d}` | your question for a place is asked; and the yes, with where to ride on from |
| `room` | everything about the room, after each change |
| `route` | the route, when it changes |
| `pack` | everyone's last `pos` and its age, four times a second, the same for all |
| `say`, `chat`, `cheer` | as sent, with who sent it; a countdown with the server's time it began |
| `reported {id, no}` | your report is in the game log; or why not: `gone`, `slow` |
| `no {code}` | that did not go: `taken`, `clubs`, `unknown`, `chain`, `slow`, `locked`, `full`, `refused`, `dropped`, `talk`, `unpaid` (no start yet: [a pass](#the-hosts-pass) is needed), `pass` (that one does not count) |
| `error {code}` | and that ends it: `unknown`, `slow`, `rooms`, `full`, `locked`, `out`, `elsewhere` (your place is open on another screen), `refused`, `mate`, `gone`, `name` (a name with a word that has no place here), `banned` |
| `rtc`, `pong` | |

In `room`: who is here and who is away, the plan, the clock, the `way` of who explore, the roles and who
only stands in (`stands`), each rider's `times`, the places that went during the
ride with their times (`done`), the riders' own numbers after it (`sums`), who
was put out (`out`), the club and its next ride, the rooms that ride along
(`trail`, or `follows`), whether a pass is still needed (`unpaid`), in `ask` who wants whose place, and whom you `blocked`.
When it changes often, changes go out together, four times a second.

## The start

A ride waits until everyone who is connected and rides can see its road, for a
minute at most, and then counts down five seconds (`gather`, `waitMost` and
`countdown` in `room.go`). `start` sets the clock's `at` to the latest moment
that can be. Each phone says `there` once its road is built from the last rider
to 500 m past the line, or at once where nothing is built: in 2D, over photos,
where 3D does not work, or while the server still bakes the route. With the last
one there `at` comes forward to five seconds from now. So the clock always says
when the ride begins as things stand, and a phone follows it until it has.

In `room` each rider has `there`, so all see who is waited for. Who drops out is
not, who comes back is; who stops before the start says `there` too. The host or
the coach can say `start` once more, with the `ride` it is of: then it waits no
longer. Whoever comes in during the countdown changes nothing.

Alone it goes the same, on the phone itself, with three seconds to count.

## The clock, and where the others are

The workout's clock is `{pos, at, run}`: second `pos` at server time `at`. Each
phone measures how far its own clock is off, and works out the rest.

A `pack` is timed by your own place in it: your phone knows when it sent that,
so it knows how old the others' places are. Between two packs the others ride on
at their speed. What a new one says otherwise is worked in softly, so nobody
jumps or rolls backwards (`web/js/engine/heard.js`).

## Places and roles

A **place** belongs to a tab: its key is in `sessionStorage`, so two tabs are
two riders, and a reload keeps its place. A **person** is a browser: a random
key in `localStorage`, never shown to the others. The host's and the coach's
roles are the person's.

Drop out and your place waits for 30 minutes. In a full room a newcomer may get
it after two. When the host or the coach is away for 20 s someone stands in:
another rider for the host, the host for the coach. Back again, they have their
role back.

**On another screen.** Your phone dies and you go on, on a laptop: another
person, as far as the server knows. It hears which riders of your name are away,
asks for the place, and the host or coach says yes or no. The host's own role
never moves this way, since anyone can type a name. Each try counts as a wrong
code, so it is no way to guess who is in a room.

**Watching.** A coach without a bike, or a friend who looks on, has a place
beside the road: `watch`, four at most. They are in the call and send no `pos`.
The app does this by itself for a leader without a trainer.

**A second screen** is a phone beside your laptop, for large numbers and the
call. Its link has a key that works once. It takes no place, hears what everyone
in the room hears, and can only switch your call.

## Blocking and reporting

As in jannie (`safety.go`; in the app `web/js/screens/safety.js`). **Block** a
rider and neither of you gets the other's messages or thumbs, and you are not in
each other's call. The other is not told: you seem to have hung up. A block is
between two persons, for as long as the room is there, over a restart too.

**Report** one, and who runs the server reads it in the [game log](#game-log):
both riders, the reason, what you wrote and the last ten lines the other typed.
It blocks them too. The room keeps those lines, and the last eight who left, for
this. Without a game log there is no reporting, and the app does not offer it.

**The ban file** is `bans.txt` in the folder of the game log (`bans.go`), written
by hand or by the program that reads the reports; the server only reads it, at
most once in ten seconds. A line is `key:` with a rider's `key` of the game log,
an address, or a range of addresses; what follows a `#` is a comment. Who is in
it opens no room and comes into none.

**Names** with a word of `server/words/list.txt` are refused, of a rider and of a
club, also when written as `k4nk3r` or `k a n k e r`.

Before a name first reaches others the app shows the house rules, to agree to
once on each device.

## The plan

The host's choice of route, workout, the way to ride together (`even`,
`together`), and for a race the finish, `{laps}` or `{km}`. The server passes it
on and reads little of it.

**The sky** is part of it: `{season, time, weather}`, each left out when it is
summer, day or clear. A route of ours chosen brings the one it proposes. When the weather changes on the way, `changing` is a
number from which every phone works out the same showers (`skyNow` in
`web/js/engine/sky.js`).

**The wind**, `{bft, from}`: its force in Beaufort and the degrees it blows from,
0 the north and 90 the east (`windOf` in `web/js/engine/wind.js`); left out
without one. With `any` it comes from another side each ride: who starts the
ride draws `from` anew and sends the plan again, just before `start`.

**Times.** Each phone times its own rider at the line and over the climbs, and
says so with `time`. The server keeps them until the next start, so everyone
sees one result, also after someone left.

## Exploring together

A group explores with the plan's `mode` on `explore`; `from` in it is where it
starts, the id of a route of ours or a place `{lat, lon}`. Every phone makes the
road ahead itself, and all must make the same one. So who leads chooses, and the
server keeps one list for each ride, `way` in `room`: `{d, to}` is a turn
(`left`, `right`, or `on` for straight on after all) and `{d, land}` a square of
land that the server has made, each for who is `d` metres along (`bend` in
`room.go`). The phone of who leads asks for both some way ahead of the first
rider, so that no one is there yet, and the server lets `d` never go back. Every
phone goes through the list in its order (`heed` in `screens/explore.js`), also
one that comes in later or loads the page anew. A room that rides along takes the
list over.

## Clubs

A room with a name of its own, at `/c/<name>`. When the last one leaves it
sleeps instead of closing: its plan, route, roles, coach's levels and weekly
ride are there next time.

Made in the app, a club lasts until eight weeks went by without anyone (a week
and a day when nobody ever rode in it). Whoever comes to one that is gone is told
so, and *Join in* says it too, until the next time one taps it there.

**Over a restart** those clubs go on when `CLUBS_FILE` names a file for them
(`clubs.go`); without it they go. It has a line of JSON for each: its name, code,
weekly time, plan and route, whether it is on the list of open rides, how long it
sleeps, and its host and coach as a hash of the number their browser sends. No
names, addresses or levels of riders, and no rides. The server reads it as it
starts and writes it when a club is made, changed or gone, whole, beside the old
one and then in its place. Lines that are no club are left out, and the file as
it was stays beside it as `.bad`. A ride that was going on is not in it, but in
that of the rooms ([over a restart](#over-a-restart)).

`CLUBS` names clubs that are always there, and go first, with the key of their
host:

    CLUBS=wtc-de-waaier thu 19:30 host=<key>, dinsdagteam

The host opens `/c/<name>#host=<key>` once on each device. After the `#`, so it
reaches no log. Without a key the club belongs to nobody, and whoever comes
first only stands in: they can start a ride, but not change the time, lend the
club out or put people out for good.

A name works like a code: whoever knows it can come in. One that is easy to
guess wants the lock on once everyone is there. The app makes the calendar file
itself, so nothing is sent for that.

## Open rides

A host can put the room on a list that everyone on the server sees under Join
in: `GET /api/open`, with the host's name, the route or that it explores, the
workout and how many ride. Off by default, and `OPEN_RIDES=off` takes the whole list away.

## The host's pass

Off by default. With `HOST_PASS=on` a group starts a ride once someone in it has
a pass: a subscription of the App Store or Google Play, bought in the phone app
(`pass.go`, and `web/js/screens/pass.js` in the app). One pass is for the whole
group, whoever shows it, and goes on counting for that room, and for a club over
a restart, when its owner has left. Riding alone, opening a group, joining, the
lobby and the call need none, nor do the clubs of `CLUBS`, nor a group that rides
along with another.

The phone sends what its store signed, and the server checks the signature
itself: it asks no store, has no accounts, and keeps only until when the room may
ride. Apple's proof is checked down to Apple's root certificate, and has the end
of the month in it; purchases in Apple's test shop count too, as TestFlight and
Apple's reviewers use that. Google's is checked with the licence key of the app,
`PLAY_KEY`. It has no end in it: the app shows one only while the subscription
runs, and it counts for eight days each time. So someone who keeps an old proof
and writes a program for it can go on using it. That is accepted: to know better
the server would have to ask Google about each rider.

## Two groups, one coach

A room can ride along with another (`follow`). It takes over the plan, the
route, the start and the clock, so one coach leads both. The riders, the road
and the call stay apart. Four at most ride along with one, a locked room takes
no one new, and a chain of them does not work. A room that rides along says in
its line of `trail` which `ride` it is in and how many cannot ride yet (`loads`),
so the start waits for them too.

## Over a restart

With `ROOMS_FILE` a ride goes on over a restart (`rooms.go`). Told to stop
(SIGTERM or SIGINT), the server writes each room that has riders to that file:
its plan, route, ride, way, clock, roles and blocks, and of each rider the place, its
key, the profile and the times. It leaves out addresses and heart rates. The
server that starts next reads the file, removes it, and has the rooms there with
every rider away.

The phones do the rest: they ride on by themselves meanwhile, connect again
within some seconds, and each finds its place by its key. The clock of a workout
runs on by the time of day. The calls are made anew. Who stays away is let go
after 30 minutes, as ever.

A server that is killed or crashes writes nothing. Then, without the file, or
with one over 30 minutes old, the rides are gone: the app sees that, and who
rides goes on alone.

## The call

Sound and video go straight from device to device, encrypted. A phone keeps up
with about eight of those, so in a large group each picks the coach and the
riders nearest to it, and two connect when they pick each other
(`web/js/engine/mesh.js`).

A call needs a STUN server, which sees every caller's address, and a TURN server
where two cannot reach each other:

- `STUN_URLS`, or else your own TURN server, or else `stun.nextcloud.com` and
  `stun.linphone.org`. Empty for none.
- `TURN_URL` with `TURN_SECRET`, coturn's `static-auth-secret`: riders get a
  name and password that last 12 hours.

**The safety code.** The server passes on the keys of the call, so a crooked one
could sit in between. That is why the lobby shows sixteen digits for each pair,
made of both keys (DTLS fingerprints). Read them out to each other: when they
are the same, nobody is listening in. It is long, so that a server cannot try
keys until both codes match.

## Map tiles

The browser asks no other site, so the server fetches the map under a ride and
serves it as its own: `GET /api/tiles/{z}/{x}/{y}.png`. The source is
OpenStreetMap's own map, or what `TILE_URL` names. It sees this server and which
tiles, never who asked.

Tiles are kept four weeks in `TILE_DIR`, 256 MB at most (`TILE_CACHE_MB`). A
folder it cannot write to turns the map off, as a host is not to be asked at
every look. `TILES=off` does the same. The road is then drawn on an empty
ground.

## Worlds of one's own

The 3D world for a rider's own GPX. The server bakes it once and keeps it, so a
group that rides the route together gets the same one. How a bake works is in
[the 3D world](world3d.md#a-route-of-ones-own); it is `routes/bake.mjs` under
Node, a process of its own with a limit on its memory and time.

- `POST /api/worlds` with `{name, points: [[lat, lon, ele?], …]}` queues a bake,
  unless the world is there. The name is not kept. Points without heights get
  them, and come back as `ele`. That answer comes also when the bake itself is
  refused.
- `GET /api/worlds/{key}` says how far it is: `queued`, `baking`, `done` or
  `failed`, the place in the queue, the piece it is at, and the `index` of the
  pieces that are ready.
- `GET /api/worlds/{key}/{file}` is a piece. Its name has its hash in it, so a
  browser may keep it for a year.

The key is the SHA-256 of the points, so the browser can work it out too, and
nobody can guess it without the route. A route that fits in one box of 20 km is
one world; a longer one comes in pieces of some 5 km, and the ride goes 3D as
they arrive.

Who explores past the edge of a route's world gets the land beside it the same
way: a square of 4 km at a time, of the grid in
`web/js/engine/world/squares.js`.

- `POST /api/worlds` with `{origin: [lat, lon], square: [i, j], far?}` asks for
  one. `origin` is the frame of the route's world, its `lat0` and `lon0`; `far`
  says whether that world has mountains round it. Who starts at a place of their
  own has no world yet: their first square is asked for without `far`, in a frame
  round that place, and its own heights say so. The answer is as for a route:
  the key, how far it is and the `index`, of one piece.

Everyone who explores there gets the same square, so it is baked once. Its file
is a world like any other, but without a route: its heights are in full all
over. It has 320 m more on every side, and there the same land, roads and houses
as the square beside it. Squares wait in the queue of the routes; an address has
an allowance of its own for them, two at a time, and one that is there or in the
queue costs nothing of it.

The bake reads Overture Maps and ESA WorldCover from Amazon's S3 and the heights
from Mapterhorn.
They see the server and the area, not who asked. For that the server keeps an index of
Overture's files (850 MB to read, 34 MB kept in `TILE_DIR/overture`), and answers two addresses for the bake alone, with a token, from this machine
only: `GET /api/overture/plan`, which row groups of a type meet a box, and `GET
/api/dem/{z}/{x}/{y}.webp`, the heights. `overture.go` has what a plan says,
`web/js/engine/parquet.js` reads it.

Overture Maps comes out anew each month and stays 60 days on S3. So once a day a
bake has the server look which releases there are, and it takes the newest that
has been out a week (`current` in `overture.go`): the first bake after that waits
for the new index, and the old one goes. `OVERTURE_RELEASE` holds it to one.

Worlds stay in `TILE_DIR/worlds` until nobody fetched them for 56 days
(`WORLD_DAYS`), 1 GB at most (`WORLD_CACHE_MB`). `BAKE=off` takes all of this
away, as does a server without Node.

As measured near S3, on 4 cores: a lap of 9 km through Nijmegen in 8 s and 234
MB of memory, 203 km through the Randstad in 143 s and 365 MB. A square of land
in Singapore or by Alpe d'Huez takes 7 to 9 s and 100 to 120 MB from S3 the
first time, 2 to 5 s and 10 MB at most once the one beside it is there, and 210
to 340 MB of memory; its file is 0.6 to 0.9 MB. The 16 round the start in
Singapore took 41 s, one after the other.

## Strava, intervals.icu and Endurain

Riders link these themselves in the app. Their keys stay on their phone and
travel along with each request that needs them. The server checks the form,
passes it on, and keeps nothing. None of them is a setting of the server.

**Strava.** Each rider makes an API app of their own, with this server's host as
its Authorization Callback Domain. The browser goes from `GET /api/strava/start`
to Strava and comes home by `GET /api/strava/back`, with the code after the `#`
and the random state the app sent along. Only the app that sent that state takes
the code, and has it made into tokens (`POST claim`, `POST refresh`). `POST
upload` sends the ride, `PUT virtual/{id}` makes it a virtual one, so it counts
for no segments.

**intervals.icu.** Four requests, to `https://intervals.icu` and nowhere else:
is the key right (`check`), send a ride (`upload`), the planned workouts of
today (`today`), and one of them as a `.zwo` (`workout/{id}`).

**Endurain.** Three requests to the rider's own server: is the key right
(`check`), send a ride (`upload`), and did it arrive (`jobs/{id}`). The address
comes from the rider, so the server is careful where it goes: `https` on port
443 only, to an address on the internet, never one of its own network, no
redirects (`endurain.go`). An Endurain at home behind a router can therefore not
be reached. On an IPv6-only host with a NAT64 prefix of its own, keep the server
from the networks around it with a firewall: it cannot see through that.

**Garmin** has no way in for a server like this. The app gives a FIT file to
import.

## The apps

The phone apps have the web app in them, so their pages have an address of their
own. `apps.go` lets those in, and the sites of `ORIGINS`, and no others.
`oldestApp` is the oldest app this server still works with: an older one says
so, and rides alone. `IOS_APP_URL` and `ANDROID_APP_URL` tell riders where to
get them, `PRIVACY_URL` and `SUPPORT_URL` where this server's own privacy
statement and contact page are; without one, the help has no link to it.

## Addresses and flags

| | |
|---|---|
| `/`, `/<CODE>`, `/c/<name>` | the app; a room; a club |
| `/ws` | the websocket |
| `GET /api/config` | what this server offers: photos, map, STUN, apps, the pass it asks for, the privacy and support pages, limits, version |
| `GET /api/health` | `ok`, for the health check (`waaier -healthcheck`) |
| `GET /api/open` | the open rides |
| `POST /api/solo` | a ride alone, for the game log |
| `/api/tiles/…`, `/api/worlds…` | the map, and worlds of one's own |
| `/api/overture/plan`, `/api/dem/…` | for the bake alone |
| `/api/strava/…`, `/api/intervals/…`, `/api/endurain/…` | the relays |

Flags: `-addr`, where it listens (`127.0.0.1:8111`); `-web`, serve the app from
a folder instead of from the binary; `-games`, the folder of the game log;
`-healthcheck`.

The settings are environment variables, each explained in
[deploy/waaier.env.example](../deploy/waaier.env.example). Text goes out gzipped
to who takes it (`gzip.go`).

**Street photos** come straight from Mapillary, Panoramax or Google to who chose
them. The Content-Security-Policy in `main.go` lets the app ask only those hosts,
and show pictures of any, as the photos lie on many. `STREET_PHOTOS=off` keeps
Mapillary, Panoramax and all other pictures out, and Google is there only with a
`GOOGLE_MAPS_KEY`.

## Limits

They keep one address from taking the server, and a guesser from finding a room.
The numbers and their reasons are at the constants.

| What | Where |
|---|---|
| riders and watchers in a room, rooms, clubs, connections, message size and rate, wrong codes | the first constants of `hub.go` |
| words and thumbs, levels, who was put out, times | `room.go` |
| map tiles asked and kept | `tiles.go` |
| bakes, their queue, memory and time | `worlds.go` |
| uploads: how many at once, how slow | `upload.go` |
| the relays, per address | `limit.go`, `endurain.go`, `strava.go` |
| rides alone and rides per room in the log | `gamelog.go` |

An IPv6 address counts by its /64, and for some limits by the /56 or /48 around
it, as a home may have a whole one. Past a limit a request gets a 429 with
`Retry-After`; a websocket that talks too much is closed, and the app connects
again.

**Whose address?** Behind a reverse proxy every connection comes from the proxy.
So from a proxy in `TRUSTED_PROXIES` (this machine, when it is not set) the
server takes the last address in `X-Forwarded-For` that is not a trusted proxy
itself, or else `X-Real-IP`. From anyone else it ignores both.
[Hosting](hosting.md#the-reverse-proxy) says how to set that up.

## Game log

With `-games DIR` the server writes down who rode: one JSON line per event in
`games-YYYY-MM.jsonl`, twelve months of them. The podman unit turns it on.
Without it nothing of the kind is written, and the help tells each rider which
it is.

Of each rider it has the name they ride under, their address, their browser, a
code made from their browser's random key, and how far they rode. Never how
hard: no heart rate, power, speed, cadence, weight, age or FTP. Only the average
speed follows from the start, the end and the distance. A route or workout of
your own is in it as `Eigen route` and `Eigen training`, without its name, and a
place where you started exploring as `Eigen startplek`, without where that is.
Whoever only watches or coaches is not in it, unless they block or report
someone, or are blocked or reported.

A **ride alone** comes in with one `POST /api/solo` at its end, if the app keeps
the ride: `{name, plan, secs, m}`. A ride you delete as you stop is not in it.
One you delete later stays.

The records, each with `t`, the `match` it is of and `at` (UTC):

| | |
|---|---|
| `start` | the server started, with its `version` |
| `match` | a ride began, as its countdown ended: `version`, `room` (empty for a ride alone), `game` (`waaier`), `opts` (the plan in short: `mode`, `route`, `routeName`, `even`, `together`, `workout`, `follows`) and `players`, `{seat, name, ip, device, key}` each; `key` is what the [ban file](#blocking-and-reporting) takes |
| `seat` | someone joined the ride later: `hand` 0 and `player` |
| `end` | the ride is over: `total`, the metres of each seat, and `winner`, the seat first over the line in a race, else the one that rode furthest, -1 for a tie |
| `close` | the room went, or the ride ended, before anyone moved: `reason` `leeg` |
| `block` | a rider blocked another, or no longer (`on`): `room`, `by` and `of`, a player each, with `seat` -1 for who has none in the ride. In the lobby `match` is empty |
| `report` | a rider reported another: the same, with `reason`, `text`, `left` when the other had gone, and `lines`, `{at, text}` each |

A seat is a person's: leave and come back and it is the same one. A ride alone
is written when it ends, so its lines stand later than their `at`. Others read
this format, so it only grows: no field is renamed or removed.
