# The server

One Go binary with the web app inside. Rooms live in memory and there are no
accounts; with `-games` the rides of groups, and those alone that the app
keeps, go into a [game log](#game-log).
JSON over a websocket at `/ws`, `t` says what a message is.

| From the phone | |
|---|---|
| `join {code, key, person, rider, as, new, own, take}` | into a room, by its code or a club's name; no code opens one. `key` gives the same place back, watching or riding as the tab says; `person` the place of this browser that is away, as it was. `as`: the place of a rider who is away, to ride on in on another screen, once the host or coach says yes; `new`: no, someone new. `own`: the host's key of a club of `CLUBS` (below), and `take` with it when it comes from the club's link just opened; a wrong one counts as a wrong code |
| `join {code, mate}` | as a rider's second screen, with the key they got (`mate`), or the one it got itself when it came in with that (`joined`); no rider, no place |
| `mate {new}` | the key for a second screen of this rider: answered with `mate {key}`, the same each time until a screen comes in with it; `new`: a new key, which ends the screen |
| `remote {op}` | from a second screen: `mic`, `cam`, `call` or `hangup`, passed on to the rider's own screen as `remote {op}`; a second screen may send nothing else |
| `me {rider}` | name, FTP (`est` when it is a guess: from the weight, so the app makes it no finer than 25 W), maximum heart rate (0 when it is not the rider's own: the app sends no guess from the age) and threshold heart rate (`lthr`; without one of the rider's own, 90% of that maximum, if there is one), colour, how they are drawn (`woman`; `skin` 1 to 7 and `hair` 1 to 8; `kit`, what they wear: the numbers `engine/kit.js` names, the jersey's `design` and its `second` colour, `shorts`, `helmet`, `socks`, how `high` those are, `bike`; each 0 or left out: by their name; one this server does not know, of a newer app's, is as left out), `ready`: a trainer or a power meter is connected (`meter`: a power meter only, no trainer), `own`: the rider's own level in a workout on top of the coach's, as far as the coach allows (`clock.own`; 0: as planned), `watch`: watches or coaches, no place on the road (when there is room for that). No weight |
| `plan`, `route`, `coach {id}`, `start`, `stop` | host or coach. `coach` hands the role over, or with no `id` takes it away; one who stands in for the host, or coaches for now, only while the coach is away, and for so long (also to themselves) |
| `host {id}` | the host hands the role over, to a rider who is here; one who stands in, only until the host is back |
| `free {id}`, `kick {id}` | host or coach: frees the place of a rider who is away; puts a person out, every place of theirs, not to come back this time (in a club: until it sleeps). Not yourself, not the host, also while away |
| `unkick {id}` | host or coach: who was put out (`out`) may come back |
| `lock`, `unlock` | host or coach: nobody new comes in; who was there still comes back |
| `follow {code}` | host or coach: the room rides along with another, by its code or a club's name: it takes over that room's plan, route, start and stop and the coach's clock; no code: no more (`no {code}`: `unknown`, `chain`, `slow`, `locked` when that room is locked, `full` when 4 ride along with it, `refused` when it let this one go) |
| `drop {id}` | host or coach (in a club its own): a room that rides along with this one (`trail`, by its `id`) goes its own way, and may not ride along again until this one sleeps or closes; its host and coach hear `no {code: dropped}` |
| `open {ok}` | host or coach: the room is on the list of open rides, or off it (ignored with `OPEN_RIDES=off`) |
| `club {code}` | host or coach: the room becomes a club's, under that name, which stays. `no {code}`: `taken` when it is not free (counted as a wrong code), `clubs` when there are clubs enough, `slow` |
| `when {when}` | host or coach of a club (its own, see below): its ride each week, `{day, min}`: a weekday (0 is Sunday) and minutes after midnight, in each rider's own time; `null`: no fixed time |
| `let {id, ok}` | host or coach: yes or no to who asks for that place (`as`); its roles go with it only when the host's own person says yes, and never the host's |
| `clock {op, x, id}` | the coach, or the host without one: `run` `pause` `seek` `level` `rpm` `hr` `lt` `adj` `own`. `hr` is a ceiling of each one's maximum heart rate, `lt` of their threshold; one at a time. `adj`, the coach's level for one rider, also before the start: it is the person's, and stays from ride to ride in the room. `own`, also before the start: how far each rider may set their own level, either way, 0 to 0.1 (5% in a new room; 0: not); a rider's `own` beyond it is brought back to it |
| `say {k, n, text, to}` | the coach, or the host without one: a word to everyone, shown big, or with `to` to one rider. `k` a phrase the app says in each one's own language (`sprint` `push` `easy` `last` `drink` `well` `nice` `wait` `slow` `stop` `back`), or `count`: a countdown of `n` seconds (3 to 60); else `text`, at most 60 printable characters |
| `chat {k, text}` | anyone: a short word to the room, as `say` but small, and no countdown |
| `cheer {id}` | anyone: a thumbs-up, on that rider's screen |
| `sum {s}` | a rider, after the ride: their own numbers of it, for everyone's overview: `secs`, `dist` (m), `power`, `np` (W), `hr` (bpm), `on` (s on target, of `aimed`, the seconds with one), `zones` (s in each power zone, 7) and `hrzones` (s in each heart rate zone, 5). Not from who watches |
| `pos {p, at}` | 4 a second: metres, speed, speed (the same twice), watts, rpm, bpm, flags (2: passing, overlapping one ahead and faster), and the rider's own target in watts (0 without one; an older app leaves it out). `at`: when that was, in ms by the server's clock as the phone measures it, held to the last second; without it (an older app) when it came in. Not from who watches |
| `time {id, x}` | a time of your own in this ride, in seconds: `fin` at the finish, `k1`, `k2`, … over a climb, `s` over the sprint. In the rider's `times` in `room` until the next `start`; 16 at most. Not from who watches |
| `call`, `rtc` | who is in the call, and the WebRTC descriptions, as in jannie; `call` with a session id another place in the room has is ignored, as that place would hear what is meant for the other, and speak as them |
| `leave`, `ping` | |

| To the phone | |
|---|---|
| `joined` | your place, its key, whether it watches (`watch`), the STUN and TURN servers (below); a second screen gets `mate`, the rider's place in `you` and in `key` a key of its own to come back with |
| `own {ok}` | to a `join` with `own`, before its answer: is the host's key right? Of a room without a key it is not, and that counts as no wrong code |
| `away {away}` | before a place: riders who are away have your name. Is one you? Join again with `as` or `new` |
| `wait`, `seat {code, key, d}` | your question for a place is asked; yes: join with that key, and ride on from `d` metres |
| `room` | everything about the room, after every change: at once, but when it changed more than 8 times of late, with the next tick (4 a second), all that changed together; a place someone asks for has their name in `ask`; a club's room has its name in `club`, and its ride each week in `when`; `open` when it is on the list of open rides; `follows`, the code of the room it rides along with; `trail`, the rooms that ride along with this one (`id`, `club` or `host`, and `riders`); `out`, who was put out (`id`, `name`); `stands`, in a club, the host and coach who only stand in; `done`, the places that went during the ride or after it, or watch now, with their times (`id`, `name`, `color`, `est`, `times`), for its result, until the next starts; `sums`, the riders' own numbers of the last ride (`sum`), with whose they are (`id`, `name`, `color`, `ftp`, `est`, `maxhr`), until the next starts |
| `no {code}` | for one who stays in the room: `taken`, a club's name that is not free, and `clubs`, no more clubs (on the server, or named from this network); `unknown`, `chain` (that room rides along itself, or one rides along with this one) and `slow`, for `follow` and `club`, and for `follow` `locked`, `full` and `refused`; `dropped`, the room this one rode along with let it go; `talk`, too many words or thumbs in a row |
| `route` | the route, when it changes, with the next tick, before or after the `room` that says its `routeV` |
| `say`, `chat {from, name, k, n, at, text, to}` | as sent, with who sent it; a countdown has `at`, the server's time it began, so every screen counts down alike. `cheer {from, name}` to the one it is for |
| `pack` | everyone's last `pos` and its age in ms, 4 a second; every phone gets the same, in the same order |
| `rtc`, `pong`, `error {code}` | `unknown`, `slow`, `rooms` (with no code: this address opened rooms enough), `full` (with no code: the server has rooms enough) and `locked` (with `away`: the places of riders who are away with your name; `full` with `max`, the riders a room takes, and `watch` when there is room to watch), `out`, `elsewhere` (your place is taken up on another screen), `refused`; for a second screen `mate` (no such key) and `gone` (the rider left, asked a new key, or the place went to someone else) |

The workout's clock is `{pos, at, run}`: second `pos` at server time `at`.
Each phone measures its offset to the server's clock and works out the rest.
A `pack` it times by its own place in it: it knows when it sent that, so
when the pack left the server (that place's age later) and when each other
place in it was true (its age before that). So a busy phone that gets to a
pack late does not show the others behind where they are. Without a place of
its own in it, it counts from when the pack came, less half the way back.
Between two packs the others ride on at their speed; of what a new one says
otherwise a fifth counts at once (all of it over 3 m), as most of it is the
network's, and it is shown over a second, so nobody jumps or rolls backwards
(`web/js/engine/heard.js`).

**The sky.** The plan can have a `sky`: `{season, time, weather}`, the
season (`spring` `summer` `autumn` `winter`), the time of day (`morning`
`day` `evening`) and the weather (`clear` `clouds` `fog` `rain`) that the
host chose with the route. Each is left out when it is as at first:
summer, by day, clear. Where the weather changes on the way the plan also has
`changing`, a number from which every phone works out the same course of it by
the ride's clock (`skyNow` in `web/js/engine/sky.js`), beside a `sky` with
`clouds`, which an app that does not know it rides in. The server passes them
on with the rest of the plan; every phone draws the ride in it.

**A race.** The plan can have a finish (`finish`: `{laps}` or `{km}`), and
each phone times its own rider, as it moves it: at the line, and over the
climbs and the sprint (docs/physics.md). It says so with `time`; the server
keeps what it is told, one number per name, and passes it on in the room. So
everyone sees one result, and it is still there in the lobby after the ride.
A phone that comes back after a lost connection sends all its times of the
ride again: one sent while it was away never came.

Who watches rides in no race and has no times. A place that goes during the
ride or in the lobby after it, freed by the host or coach, given to a
newcomer in a full room, left, forgotten after 30 minutes or turned to
watching, takes its times into `done`: its rider is still in the result,
until the next start. Who comes back in a new place, or rides again in the
place that watched, has them back there, and `done` loses them; so `done`
has no times of a place that rides, and a watcher's are in `done` under the
same id. The app finds a rider who rode on in a new place by the name in a
result it keeps. Who is put out is in no result.

Limits: 16 riders to a room (`MAX_RIDERS`, 2 to 24), and 4 who watch; 300
rooms, of which one address opens 5 that are still there and one network
(an IPv4 /24, an IPv6 /48) 20 (clubs aside; past it `error rooms`), 30
messages a second (after 60 at once), 6 words or thumbs-up in a row (`say`, `chat`,
`cheer`) and then one every 2 s, 25 wrong codes in 10 minutes, 64 connections
from one address (a club in one hall is one address, with a second screen
for each rider), 128 from one IPv6 /56 and 256 from one /48, and 8000 of
everyone, some 35 KiB each when idle (past it, a 429). An IPv6 address counts by its /64, which is one home's or
one phone's, so a new address for each try gets round none of these; and as
a home or a hoster may have a whole /48, so 65536 /64s, 100 wrong codes from
one /48 in 10 minutes are guessing too. A message is 400 KiB at most (a
long GPX route is the largest); one of more than 16 KiB is read only while
those coming in of everyone stay under 64 MiB together (each counted as
400 KiB), and only 8 of one address (an IPv6 /64), 8 of one IPv6 /56 and 16
of one IPv4 /24 or IPv6 /48 at once; and it must be whole within 20 s, so
that a few addresses cannot start them and hold that room. Past any of these,
or past 30 messages a second, the connection closes, and the app connects
again. A name is cut to 16 letters. A `plan` over 64 KiB is ignored: the app
keeps a workout's words within it, 200 of them and 8000 letters together.
A room keeps 48 who were put out (`out`; past that the
first put out may come back) and the coach's level for one rider of 96
persons (`adj`; past that, of who are there). A place is kept for 30 minutes; in a full room, the place
of who has been away longest, over 2 minutes, goes to a newcomer (a
watcher's to a watcher). `GET /api/config` says the two limits (`riders`,
`watchers`).

**A club's room.** A host or coach gives the room a name of 6 to 24 small
letters, digits and dashes (`club`). It keeps its code too, and is at
`/c/<name>`, which the server serves as the app. Empty for 15 minutes it
does not close but sleeps: the places go, but the name, the plan, the
route, the time of the ride each week and the roles stay, the host's and
the coach's (also of who left on purpose) and the coach's level for each
one (`adj`), for the next time; it is unlocked. Someone coming wakes it. A room keeps all this
in memory: `CLUBS` names clubs that are there after a restart too, each with
its weekly ride if it has one, and the key of its host, comma-separated, as
`CLUBS=wtc-de-waaier thu 19:30 host=<key>, dinsdagteam`. The key is 16 to 64
letters and digits of your own (`openssl rand -hex 12`); who opens
`/c/<name>#host=<key>` once is the club's host on that device (after the
`#`, so the key reaches no server or proxy log; `?host=` of an older link
works too), which keeps
the key for that club (not in the address bar) and sends it with each `join`
there (`own`): after every restart too, and also when the club is locked.
The device keeps a key from a link only once the server says it is right
(`own {ok}`), so a link with a made-up key changes nothing, and drops a
kept key it says is wrong (after the key in `CLUBS` changed), so it does
not count as a wrong code at each reconnect.
A `join` with the key makes its holder host when the club has no host of its
own, as after a restart; a reconnect does not undo a hand-over (`host`),
which lasts until a restart, or until the key's holder opens the link
again (`take`).
Without a key the club is nobody's: who comes first after a restart only
stands in, and what stays of it (below) nobody changes. A club made in the app is gone
after a restart, and after eight weeks asleep with nobody coming, or a week
and a day when nobody rode in it yet, two at least, a kilometre each from
where their phones first said they were (`pos`; a ride alone, or two tabs
that only started one, does not count): its name is free again (the app
says so when it is made). The server goes by what the phones say: a script
that says it rides keeps a name as a club would; `CLUBS` keeps one for good. The server keeps the network a club was named from (an
IPv4 /24, an IPv6 /48), not the address, for as long as the club is there. At most 50 clubs, among
the 300 rooms, those of `CLUBS` too (past 50 they are left out, and the log
says so); one network names at most 5 (an IPv4 /24, an IPv6 /48: a home has
a /56 or a /48 whole). A name that is taken counts as a
wrong code, as it tells that the club is there.

What a club keeps, its time and being on the list of open rides, and while
it is awake riding along with another and who is out (`when`, `open`,
`follow`, `kick`, `unkick`), only its own host and coach change, the persons whose roles
they are, or whom they hand a role over to. Who comes first to a club
that slept stands in as host for the ride: the plan, the route, the
start, the lock; a coach they make is one for now, who hands it on for
now too, to themselves as well. The room says who stands in (`stands`).
The club's own host and coach come in also when it is locked. Who was
put out may come again once the club has slept, and riding along ends when
it sleeps: its host or coach sets it again for the next ride.

The app shows the next ride in the lobby and, under Join in on the home
screen, to who rode with the club, and makes a calendar file of it (`.ics`, every
week, at that hour in one's own time) on the phone: nothing is sent for
that. Whoever has the name can come in, as with a code: a name that is
easy to guess is easy to find, so lock the group once everyone is in.

**Open rides.** A host or coach can put the room on the list of open rides
(`open`), off by default. `GET /api/open` is that list, for everyone's home
screen, under Join in: of each room that is open, not locked and not full, and has someone
in it (a club's, asleep, too): `code` (a club's name for a club), `club`,
`when`, `host` (the host's name), `route` and `workout` (their names, as
typed, at most 40 characters), `riders` on the road and `max`, and `ride`
when they are riding. Most riders first, at most 30. The list is made at
most once a second, however many ask, and a plan is read for it once, as
it comes. Anyone who sees it can
come in without being given the code: the list shows the host's name to
everyone on the server, so the app says so beside the switch.
`OPEN_RIDES=off` keeps every room off the list; `GET /api/config` says
whether there is one (`open`).

**Two groups, one coach.** A group can ride along with another (`follow`):
two clubs, or a group too large for one room. It takes over the plan, the
route, the start and the stop and the clock of the room it follows, so the
coach there leads both: the level, the step, the cadence, the heart rate.
Its own host or coach cannot change those meanwhile; the coach's level for
each rider (`adj`) stays the room's own, and so do the riders, the road and the call:
the two groups do not see or hear each other. The room that leads shows who
ride along (`trail`). One room leads, the others follow it: a room that is
followed follows none, and one that follows is not followed. The rooms do
not lock each other: the one that leads leaves what it is at with each
change, and one that follows takes it over on its next beat (a quarter of
a second). When it closes, the others go their own way; a code given for
`follow` counts as one for `join` against guessing. What a room that rides
along hears, the plan and the coach's words to everyone, is the room's own:
so a locked room is ridden along with by no one new, 4 rooms at most ride
along with one, and its own host or coach can let one go (`drop`).

**A second screen.** A rider on a laptop can have a phone beside it, for
the numbers in large and the call (`mate`). The key is 16 random bytes in
hex, the same each time it is asked for until a phone comes in with it;
the link to it is the room's address with `?mate=<key>`. A link is shared,
and kept in histories and logs, so it works once: the phone that comes in
with it gets a key of its own to come back with after a lost connection
or a reload (`joined {key}`; the app keeps it in the tab, not in the
address), and the rider a new link (`mate {key}`). A wrong key counts as a
code against guessing. The phone takes no place and is not seen by the
others: it hears what everyone in the room hears (`room`, `route`, `pack`,
the rider's own numbers among them), and can only switch the rider's call
on the laptop on and off (`remote`). One for each rider: a new key, the
rider leaving, or the place going to someone else (`let`), ends it.

**Watching.** A coach who does not ride, or someone who looks on, takes no
place on the road: `watch` in the rider's profile, at `join` or later with
`me`, also during the ride (what was ridden stays in the result). The app
does so at the start for who leads without a trainer, who would stand
still on the road. A trainer or power meter chosen on the device counts,
also while it is still connecting, or asleep and tried again until it is
pedalled: who leads with one rides from the start. Who the app put beside
the road at the start is on it again once one is chosen: in the lobby, or
back in it as their ride ends; during the ride when they say so. A tab
closed and opened anew knows nothing of its place:
the one its person finds is as it was, so who coached from the side watches
again (`joined {watch}`). Watchers have places of their own, four; a place
becomes a rider's or
a watcher's only when there is room for one more of that, else it stays
what it was. They are in the call, but send no `pos`, so nobody sees them on
the road. A newcomer to a room full of riders hears so (`full`, with
`watch`), and may come in to watch.

**The call in a large group.** Sound and video go from device to device,
a connection between every two, and a phone keeps up with about 8. So with
more in the call each device connects to at most 8 others (`web/js/engine/mesh.js`):
it picks the coach first, then, in the ride, the riders nearest to it on the
road, else the first in the room; two connect when each picks the other.
Both work it out alike: from the places in the last `pack`, one's own too,
which every phone has had, and after the same messages. A connection that
is up stays while each is among the other's first 10, so riding past each
other, or a phone a pack behind, does not end it. The coach picks 16, to be
heard by most: a coach of a large group had best use a laptop. The others
ride on the road and in the list without video, and the app says why. In
the ride the choice is made again with every `pack`.

**What the coach sees.** Of each rider: the FTP and the maximum heart rate
(and whether each is a guess), the threshold heart rate and their own level
(`room`), their watts, cadence, heart rate and own target now (`pack`), and
the level the coach set for them (`clock.adj`). The rest, as the share of
the FTP, each phone works out.

**Words, and the group after the ride.** The coach's word (`say`) is shown
big on every screen, or on one rider's; in a group that rides along, the
coach of both is heard there too. Anyone can say something small to the
room (`chat`) or give one rider a thumbs-up (`cheer`). A phrase travels as
its name (`k`), so each phone says it in its own language; a typed text is
cut to 60 printable characters, and the app never reads it as markup. After
the ride each rider's phone sends its own numbers (`sum`); the room keeps
them, with the names, until the next ride starts, and everyone sees the
overview. Everyone's watts travel in `pack` anyway; the app shows them, and
the watts in the overview, only to who leads.

**Places and roles.** A place is a tab's: its key is in the tab's
`sessionStorage`, so two tabs are two riders and a reload keeps its place.
The rider's own level in a workout is kept there too, and sent again in `me`.
The person is the browser's: a random key in `localStorage`, the same in
every tab, never shown to the others. A tab that was closed and opened
again has no place key, and gets the place of its person that is away. A
duplicated tab has a copy of the other's key: it asks the other tabs
(`BroadcastChannel`), and comes in anew when one has that place. The
host's and the coach's roles are the person's too. Who is away for 20 s is
stood in for (the host) or without (the coach: the host leads), and has the
role back on return, from any tab, until they hand it over or leave (a tab
of theirs that is away does not keep it). Who stands in hands on only for
now: the host and the coach have theirs back on return. A
person who is put out may not come back with that key, this time, until the
host or coach lets them (`unkick`); who clears the browser comes back as
someone new, so lock the room as well. An older app
that sends no `person` is a person of one place, as before.

**On another screen.** When a phone dies, the rider goes on on a laptop,
another person. Its `join` hears of the places of riders who are away with
the same name (`away`, and with `full` and `locked`; of no others, so a
stranger with the code learns no names), and with `as` it asks for one; an
older app, without `person`, is not asked. The host and coach see the name
in `ask`; with `let ok` the place, its last spot on the road and its own
level go to the laptop, with a new key, so the phone, back again, is
someone new. Its roles go too (unless that person is still here in another
tab) only when the host's own person says yes, and the host's role never:
the name in `ask` is typed, so who asks may be anyone, and one who only
stands in has no role to give. The host's role waits for its person, who
has it back from any screen of their own browser. Each ask counts as a
wrong code against guessing, as does an answer that someone with your name
is away, and `locked`; who hears no may ask again after a minute
(`refused` before).

**Whose address.** The limits count the address a connection comes from.
Behind a reverse proxy that is the proxy's, so the server takes the address
the proxy names, but only from a proxy it trusts: `TRUSTED_PROXIES`,
addresses or CIDRs, comma-separated; this machine (`127.0.0.0/8`, `::1`)
when it is not set, nobody when it is empty. From a trusted proxy it takes
the last address in `X-Forwarded-For` that is not a trusted proxy itself
(the last one of all when they all are, as with `0.0.0.0/0,::/0`), else
`X-Real-IP`. Nginx Proxy Manager, Caddy and Traefik all add the client's
address last. A proxy that sets only `X-Real-IP` passes on the client's own
`X-Forwarded-For`, which then counts: with nginx of your own,
`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`. `X-Real-IP`
does not go first, as Caddy passes on a client's own. Anyone else's headers
are ignored: they could name any address, and so dodge the limits.

**STUN and TURN.** A call needs a STUN server, which sees the address of
every caller, and where two cannot reach each other a TURN server, which
passes on their sound and video, encrypted. `joined` brings both, in the
form of `RTCPeerConnection`'s `iceServers`:

- STUN: `STUN_URLS`, comma-separated `stun:` addresses, when it is set (empty:
  none). Else the `turn:` addresses of `TURN_URL` as `stun:` ones (coturn is
  a STUN server too), so no one else sees the callers. Else the two public
  ones jannie uses, `stun.nextcloud.com:443` and `stun.linphone.org:3478`.
- TURN: `TURN_URL` with `TURN_SECRET`, coturn's `static-auth-secret`, as a
  name and password that last 12 hours (`use-auth-secret`).

`GET /api/config` says the STUN addresses too (`stun`), so that the
settings can say who sees a caller's address.

**The safety code.** Sound and video are encrypted between the two devices
(DTLS-SRTP), but the server passes on the descriptions, and with them the
key of each end (its DTLS fingerprint). A server that swapped those could
sit in between. So the lobby shows, for each other rider in the call, a
code: SHA-256 over the two fingerprints, sorted and joined with a space, its
first eight bytes as a number modulo 10^16, sixteen digits in four groups.
Both see the same code only when the keys came through as they were sent. A
server that swapped them sees the second key before it passes its own on to
the first rider, and could try keys of its own until both codes match: that
is why the code is 53 bits long. Some 10^16 tries take far longer than the
20 s in which a connection must be up. A new connection has new keys, and
another code.

**Street photos.** Riders who choose street view, on one of the app's own
routes, ask Mapillary and Panoramax for the photos along the road; never for
a GPX route. Mapillary with the server's token (`MAPILLARY_TOKEN`, which
`GET /api/config` hands out as `mapillary`), or without one with the
rider's own, which stays on their device. `STREET_PHOTOS=off` takes them
away: `GET /api/config` says `photos: false` and gives no Mapillary token,
the app offers no open photos, and the Content-Security-Policy no longer
lets a page reach those two hosts.

**The map's tiles.** After a ride the road is drawn on a map: CyclOSM,
OpenStreetMap's bike map, unless `TILE_URL` names another source. The
browser loads nothing from another site, so the server fetches the tiles and
serves them as its own, at `GET /api/tiles/{z}/{x}/{y}.png`. The tile host
sees this server and which tiles it asks for, those of where riders rode;
not who rode there, nor their address: nothing of the rider's request goes
along but the tile. The server names itself, as the hosts' usage policies
ask: `User-Agent: Waaier/<version> (+https://github.com/jaapkroe/waaier)`.

- Only a tile the map may ask for: `z` from 3 to 17, `x` and `y` from 0 to
  2^z − 1, whole numbers without a leading zero, then `.png`. Anything else
  is a 404, and the host is not asked.
- Each tile is kept on disk and asked for again only after four weeks; the
  browser may keep it a week. They go in `TILE_DIR`, in a folder of the
  source's own, so another `TILE_URL` starts afresh; without it in this
  user's cache folder (on Linux `~/.cache/waaier/tiles`). The image sets
  `/cache`, which the unit keeps in the volume `waaier-tiles` and the
  compose file in `tiles`. Past `TILE_CACHE_MB` (256 when not set) the
  oldest go, until three quarters of it are left; once an hour the tiles of
  more than four weeks go, of an earlier source too. Only what the server
  put there goes (a source's folder of 12 hex digits, in it `z/x/y`): any
  other file in `TILE_DIR` stays. A folder the server cannot write turns
  the tiles off, and the log says so: a host is not to be asked at every
  look.
- The host is asked for 4 tiles at once at most, of everyone; a request
  waits 10 s for its turn, then hears 503. One address (an IPv6 /64 counts
  as one) may have 120 tiles fetched at once and then one more each 3 s, an
  IPv6 /56 twice that; past that a 429 with `Retry-After`. A tile that is
  kept does not count. What an address may still have fetched is kept, in
  memory, until it has all again, 6 minutes at most. So nobody can use the
  server to pull a whole country.
- A tile the host does not have is a 404; an answer that is no picture (PNG,
  JPEG or WebP, 1 MiB at most), or none within 20 s, a 502, unless an older
  copy is kept: that one comes instead.
- `TILES=off` takes it away: there is no `/api/tiles`, and `GET /api/config`
  says `tiles: null`. The map is then the road on an empty ground, as it is
  when not one tile comes (offline). Else it says `tiles: {credit, host}`:
  the source's name for the credit in the map's corner, after
  OpenStreetMap's ("© OpenStreetMap contributors, CyclOSM"), and the host,
  which the help names under What goes where.
- `TILE_URL` has `{z}`, `{x}` and `{y}` in it, and may have `{s}`, which
  becomes `a`, `b` or `c`. Choose a source whose usage policy allows this,
  and set `TILE_CREDIT` to its name as its licence asks: CyclOSM's is
  there by default, another has none until you set it.

**Worlds of one's own** (a prototype). The server bakes the 3D world of a
rider's own route (a GPX) and keeps it, so that everyone who rides that
route, as a group does, gets the same world; the browser asks only its own
server. A bake is `routes/bake.mjs` under Node with the code of
`web/js/engine/` ([3D world](world3d.md), "A route of one's own"), a process
of its own: the server gives it the route on its stdin, reads how far it is
on its stdout (a line of JSON with the pieces it will bake, as each stage
begins, and as each piece is written) and why it failed on its stderr. It
bakes the whole route as one world where that fits in one (a box of 20 ×
20 km with its margin, `SIDE` in `bake.js`), however often the route rides
the same roads; a longer route in pieces of some 5 km of it, one after the
other from the route's start, so that its memory does not grow with the
route's length; each piece can be had once it is baked. A world baked
before its index's version (`worldV` in `worlds.go`; 2: a route that fits
is one piece, 3: its files named by their bytes, 4: the route's own roads
among the roads, for its junctions, 5: the kind of road the route rides,
found by following it, 6: the far view round the far ground) is none:
posted again, it is baked again.

- `POST /api/worlds` with `{"name": "…", "points": [[lat, lon, ele?], …]}`:
  2 to 40,000 points, 400 km of route at most, else a 400 (the name is not
  kept). The answer is as `GET` below, with the route's key; a bake is
  queued unless the world is there or being made. Points none of which has
  a height get them from the route's profile (below): the bake bakes with
  them, and the answer has them as `"ele": [12.3, …]`, one a point, also
  when it refuses the bake; a point with a height keeps it. A
  bake refused (below: 503, 429) is answered as
  `{"key": "…", "state": "refused", "error": "…", "ele": […]}`. The key is the hex
  SHA-256 of the UTF-8 JSON of the points as `[[lat, lon], …]`, each rounded
  to 6 decimals as `Math.round(v * 1e6) / 1e6` and written as JavaScript
  writes a number (`JSON.stringify`), so that `crypto.subtle` gives the same
  in the browser; the server makes it itself from the points.
- `GET /api/worlds/{key}`:

      {"key": "…", "state": "queued" | "baking" | "done" | "failed",
       "queue": 2, "piece": 3, "pieces": 41, "error": "…",
       "stats": {"secs": 143.4, "cpu": 146, "mb": 793.1, "hits": 16104, "hitMB": 4702.9,
                 "peakMB": 365, "worldKB": 12278, "largestKB": 609},
       "index": [{"from": 0, "to": 4942.6, "at": 0, "file": "0-3f9c2a1b7e04.bin"}, …]}

  `queue` is its place in the queue, `piece` the piece being baked of
  `pieces`, `error` why it failed (said for an hour; posting it again bakes
  it again). Done, `stats` has its numbers: seconds in all and of CPU, MB
  fetched from S3, parts and MB that came from those kept (below), the most
  memory the process had, the size of all pieces and of the largest. `index`
  has its pieces, by the metres along the route each covers (from point to
  point, as `meters` in `route.js`) and the number of its first point in the
  route as posted (`at`): done, all with their `file`; while it bakes, all
  it will bake, those baked so far with their `file`. A key it does not
  know is a 404, also that of a bake queued or under way when the server
  stopped: post it again.
- `GET /api/worlds/{key}/{file}`: a piece, gzip as `web/worlds/<id>.bin`,
  once it is baked, also while the rest is being baked. Its file, as the
  index names it, is `<i>-<hash>.bin`: its number and the first 12 hex of
  the SHA-256 of its bytes. So it never changes, and the browser may keep
  it a year; a world baked again has other files. Each piece is a
  world of its own, all in the frame of the route's first point; its header
  says `piece: {from, to, at, margin}`, `at` the number of its first point
  in the route as posted, where its `own` begins, and `margin` how far round
  its stretch its grids reach.
- The profile of a route posted without heights is the runner's too
  (`routes/bake.mjs --profile`), a process as a bake's beside the bakes,
  not in their queue: the height map's heights at its points (the heights
  below, Terrarium at zoom 14, bilinear between the pixels' centres as a
  bake reads them, to 0.1 m), then those straightened over the bridges and
  through the tunnels of Overture's roads it rides ([3D world](world3d.md),
  "Worlds from the server"). It reads the roads by plans below, a stretch of
  some 5 km of the route at a time, each row group once, and the geometry
  only of the rows near the route with a bridge or a tunnel; Overture's
  bytes it keeps with the bakes' (below). Two at once; the POST waits 15 s
  at most for its turn and the profile, then answers with what it has: the
  height map's heights once the process has given them, straightened once
  it is done. A failure after the first (of Overture, or the process)
  leaves the height map's; one before them, none. An address (an IPv6 /64)
  may ask one at a time and six, then one more each 2 minutes, an IPv6 /56
  twice that; past that the answer has no heights. 384 MB of memory at
  most, read and killed past it as a bake's. Measured (as below): Nijmegen's
  route 1.5 s, 2.7 MB from S3, at most 106 MB of memory, 0.3 s once the
  map's bytes and tiles are kept; the loop through the Randstad (below,
  6001 points) 9.9 s, of
  which 4 s the height map's tiles, 57 MB from S3, at most 144 MB, 1.9 s
  once kept. The first on a new server also indexes the roads (below).
- One bake at a time (`BAKE_JOBS`), eight waiting at most, then a 503 with
  `Retry-After`. An address (an IPv6 /64) may start three bakes, then one
  more each 20 minutes, an IPv6 /56 twice that; then a 429. Asking for a
  world that is there or being made costs nothing.
- A bake may have `BAKE_MB` MB of memory (4096): Node's heap is three
  quarters of that (`--max-old-space-size`), and the server reads the
  process's memory twice a second (Linux's `/proc`) and kills it past
  `BAKE_MB`; and `BAKE_SECS` seconds (1800). It is built in
  `<key>.part`, renamed when whole (the pieces baked so far are served from
  there meanwhile): one that fails or is killed leaves nothing. The process,
  as a profile's, gets the route, a token and what it needs of the
  server's environment (`PATH`, `HOME`, a proxy), none of its keys.
- It fetches Overture's bytes from S3 itself, 16 requests at once, a range
  of more than 1 MiB in parts, and keeps 1 GB of those parts at most in
  `TILE_DIR/overture/<release>/chunks` (the least recently used go): pieces
  side by side read many of the same row groups. The plans and heights
  below it asks of this server over loopback (`127.0.0.1`, or `[::1]`): those
  addresses answer only a request from this machine with the token the
  server makes at its start and gives the process; to anyone else they are
  not there.
- The worlds are kept in `TILE_DIR/worlds/<key>/` (the pieces and
  `index.json`), until nobody fetched one for `WORLD_DAYS` days (56); past
  `WORLD_CACHE_MB` MB of them (1024) the least recently fetched go first. A
  world shows where its route goes: [privacy](privacy.md).
- `GET /api/config` says `worlds`: whether the server bakes. `BAKE=off` takes
  it all away; so does a server without Node (`BAKE_NODE`, `node` on the
  `PATH` unless set), without `routes/bake.mjs` and what it imports in
  `BAKE_DIR` (the working folder unless set; `/bake` in the image), without
  room in `TILE_DIR`, or listening only on another address than loopback or
  all: the log says why.
- Nijmegen's route (9.1 km, one world), on 4 cores that had read Overture's
  footers and kept none of the map's bytes: 8 s, 5 s of CPU, 125 MB from
  S3, at most 234 MB of memory, 377 kB. Measured near S3 (a line of 1 Gb/s,
  4 cores): a loop of 203 km straight through the towns of the Randstad (41
  pieces, Amsterdam's centre the densest) in 143 s, 146 s of CPU, 793 MB
  from S3 and 4.7 GB from the parts kept, at most 365 MB, 12.3 MB of
  worlds, the largest piece 609 kB; its first 50 km at most 338 MB.

The bake's own addresses, which answer only it:

- `GET /api/overture/plan?theme=<type>&bbox=<w>,<s>,<e>,<n>`: which row
  groups of one of Overture's types meet the box (degrees, at most 2° on a
  side), and where their columns lie. The types and columns are those
  a bake reads, with `bbox` (and of `division` the `country`, which
  tells a bake the country of its route): `land_cover`, `land_use`,
  `land`, `water`, `infrastructure`, `place`, `building`, `building_part`,
  `segment` and `division` (`overtureThemes` in `server/overture.go`). A row group is in
  when its statistics may hold a row whose box meets this one (`xmin < e`,
  `xmax > w`, `ymin < n`, `ymax > s`). The answer:

      {"release": "2026-11-18.0", "theme": "land_cover",
       "schema": [{"3": 0, "4": "schema", "5": 3},
                  {"1": 6, "3": 1, "4": "subtype", "6": 0, "10": {"1": {}}},
                  {"1": 6, "3": 1, "4": "geometry"},
                  {"3": 1, "4": "bbox", "5": 4}, {"1": 5, "3": 1, "4": "xmin"}, …],
       "files": ["theme=base/type=land_cover/part-00059-….zstd.parquet", …],
       "groups": [{"file": 0, "numRows": 13826,
                   "columns": [{"start": 242354819, "length": 4964, "codec": 6, "numValues": 13826}, …],
                   "ranges": [[242354819, 4964], [242365492, 7802554], …]}, …]}

  `schema` is Parquet's list of SchemaElements as the files' footers have
  it, cut to the root and the columns kept, each by Thrift's field ids: 1
  type, 2 type_length, 3 repetition_type, 4 name, 5 num_children, 6
  converted_type, 10 logicalType. `groups` has a group's file (in `files`,
  from the release's folder in the bucket `overturemaps-us-west-2`), its
  rows, a column chunk of each leaf of `schema` in order (where it starts,
  its dictionary page if it has one, its compressed length, codec and
  values), and the chunks' bytes as ranges, those that lie together as one.
  `fromPlan` in `web/js/engine/parquet.js` makes the files of a plan, whose
  row groups its `readRows` reads. While the server builds a type's index
  (below), a plan waits 40 s, then is a 503 with `Retry-After`: the bake
  asks again.
- `GET /api/dem/{z}/{x}/{y}.png`: a Terrarium tile of heights (Mapzen's, on
  AWS, `TERRARIUM` in `routes/worlds.mjs`), zoom 10 to 15, through a second tile proxy
  like the map's above: its rules and `TILE_CACHE_MB`, kept in
  `TILE_DIR/dem`, but no allowance per address: only a bake or a profile
  asks.
- The index: a bake never reads a footer, which for all ten types are
  some 850 MB. The server lists a type's files and reads each footer by
  byte range, 16 at once, when the first plan of that type is asked (not at
  start: a server where nobody bakes or asks a profile fetches nothing; the
  roads, `segment`, 256 MB of footers, took 2 s). It keeps of each row
  group only its rows, its box and its chunks: some 31 MB of all ten in
  memory, and 34 MB on disk in `TILE_DIR/overture/<release>/<type>.gob`,
  so a restart reads it from there (in a second); one made with other
  columns is made again. The log says how far it is. Built on a machine near
  S3 in 11 s, at most some 160 MB of memory while it is built; elsewhere
  the 850 MB take as long as the line does. An index of an earlier release
  stays on disk until removed.
- `OVERTURE_RELEASE` is the release, `routes/worlds.mjs`'s when not set. S3 sees this
  server and the boxes baked, not who asked; the server names itself to the
  heights' host, as for the map's tiles.

Riders link Strava, intervals.icu and their own Endurain themselves, in
the app (Koppelen); the environment has no setting for any of them. What a
rider links with stays on their phone and travels along with the requests
that need it; the server checks its form, passes it on, and keeps it
nowhere.

**Strava.** Each rider makes a Strava API app of their own
(strava.com/settings/api; Strava asks a subscription for it), with this
server's host as its Authorization Callback Domain, and gives the app its
client id and secret. Linking:

1. The app keeps a random state (32 bytes, hex) and sends the browser to
   `GET /api/strava/start?c=<client id>&s=<state>`, which sends it on to
   Strava's `oauth/authorize` with that client id, the state, the scope
   `read,activity:write`, `approval_prompt=force` (Strava asks the rider each
   time) and `https://<Host>/api/strava/back` as the way back (`http` on
   127.0.0.1 and localhost).
2. Strava sends the browser to `GET /api/strava/back`, which sends it on to
   `/#code=…&state=…&strava=ok`: the code and the state after the #, so
   that the app's page loads without them. A code without
   `activity:write`, or a state or code not of its form, is
   `/#strava=no`.
3. The app takes the code only when the state is the one it sent, takes it
   out of the address bar at once, and has it made into tokens:
   `POST /api/strava/claim {client, secret, code}`. The server asks
   Strava's `oauth/token` as the rider's app, and passes on the access
   token, the refresh token and when the first runs out; not the athlete
   Strava names with them. `POST /api/strava/refresh {client, secret,
   refresh}` renews them.

A link to `start` with someone else's state in it so ends at the browser
that followed it, which sent no such state and takes nothing; who made the
link never sees the code. The code alone gets nobody anything: it takes
the app's secret, on the rider's phone. No cookie is set, and nothing
waits here between the steps.

An upload (`POST /api/strava/upload`) carries the rider's token as
`Authorization: Bearer`, the ride's name (100 letters at most) and a few
lines about it (`description`, 1000 at most): the route or workout, how
many rode along (not who), the place in a race ('3rd of 5'), the average
power, NP and TSS, and '(FTP estimated)' when it is. A ride on a map
becomes a `VirtualRide` (`PUT /api/strava/virtual/{id}`), so it counts for
no segments.

**Endurain.** Riders can send rides to their own Endurain (0.21 or newer),
on the internet. Endurain lets no browser from another site send its
`X-API-Key` header, so the server passes three requests on, and nothing
else, to the address that comes along in an `X-Endurain` header:

| Waaier | Endurain |
| --- | --- |
| `GET /api/endurain/check` | `GET /api/v1/jobs?kind=activity_upload&num_records=1`: does the key work |
| `POST /api/endurain/upload?id=` | `POST /api/v1/activities/upload`, field `file`, `Idempotency-Key: waaier-<id>` |
| `GET /api/endurain/jobs/{uuid}` | `GET /api/v1/jobs/{uuid}`, until `succeeded` or `failed` |

Each rider makes a key in their own Endurain, with only `activities:upload`.
The key travels in the `X-API-Key` header of these requests. A ride sent
twice has the same `Idempotency-Key`, and Endurain skips a ride it has
already (the job then fails with `no_activities_found`, which the app reads
as "there already"). The FIT file carries the ride's name as its workout
name, which is where Endurain looks for it. A key that may only upload
cannot add a description.

The server turns the address a rider names into a request of its own, so it
guards what it reaches: only `https://` and a host name, on port 443, with
no path, query or user in it; each connection is checked as it is made, on
the address the name led to, which must be on the internet: not loopback,
private (10/8, 172.16/12, 192.168/16, fc00::/7), link-local (169.254/16,
fe80::/10), shared (100.64/10), multicast, or a block set apart (0/8,
192.0.0/24, the documentation blocks, 198.18/15, 240/4, 192.88.99/24, NAT64,
6to4 and IPv4-translated ::ffff:0:0:0/96, which wrap IPv4 addresses), nor in a network of this machine's own
interfaces: its own public address, or a home network of global IPv6
addresses behind a router's firewall, is in reach of the server but need not
be of the internet. A name that leads elsewhere tomorrow is checked again
then. No proxy in between, no redirect followed, 10 s to connect, 30 s for
all. An address that will not do, or none, is a 400. So an Endurain on the
server's own network cannot be reached, nor one at home behind a router:
it must be on the internet, as the app says.

So every server is a relay, if a narrow one: anyone who reaches it can have
it ask any https host on the internet for those three paths, and read the
status and up to 1 MiB of the answer. That is why it is held in: one
address (an IPv6 /64 counts as one) may ask 40 at once and then one more
each 15 s (a ride is a check, an upload and its job followed, at most 32),
an IPv6 /56, a home's, twice that; 8 such requests at most are under way at
once, of everyone, and 2 of one address (an IPv6 /56). Past that the answer
is a 429 with `Retry-After`. What an address may still ask is kept until it
has all again, 10 minutes at most. A server on an IPv6-only host behind a
NAT64 of a prefix of its network's own (not 64:ff9b::/96) cannot see that an
address wraps one of the IPv4 networks around it: there, keep the server's
outgoing connections from those networks with a firewall.

**intervals.icu.** Riders can send rides to intervals.icu, and ride the
workouts on their calendar there. The server passes four requests on, to
`https://intervals.icu` and nowhere else, as the rider: their athlete id
(`i12345`) and API key travel in `X-Athlete` and `X-API-Key`, and go on as
Basic auth, `API_KEY` and the key.

| Waaier | intervals.icu, under `/api/v1/athlete/{id}` |
| --- | --- |
| `GET /api/intervals/check` | `GET` the athlete: only the status comes back, not what intervals.icu knows |
| `POST /api/intervals/upload?id=&name=&description=` | `POST /activities`, field `file`, `external_id=waaier-<id>` |
| `GET /api/intervals/today?day=2026-12-14` | `GET /events?category=WORKOUT&ext=zwo` of that day: the planned workouts, each as a `.zwo` |
| `GET /api/intervals/workout/{id}` | `GET /events/{id}/download.zwo`, for one that came without |

Forms are checked first: an id of `i` and digits, a key of 16 to 80 letters,
digits, `-` and `_`, a date, a number. A FIT file of 6 MiB at most goes up,
1 MiB of an answer comes back, within 30 s.

**Uploads**, to all three, are held in memory while the file comes in and
goes on. So the key's form (Strava's `Authorization: Bearer`, Endurain's
`X-API-Key`, intervals.icu's two headers) is checked before the file is
read; the file must keep coming: its first bytes within 10 s, then 32 KiB a
second on average (a ride of an hour, some 200 KB, in 16 s), and all of it
within a minute; and 8 uploads at most are under way at once, 2 of one
address (an IPv6 /64 counts as one) or one IPv6 /56, 4 of one /48. Past
that the answer is a 429 with `Retry-After`.

**The relays** that need no more than a key of the right form to ask a host
elsewhere are counted per address too, each on its own: Strava's tokens
(`claim`, `refresh`, which carry an app's secret), Strava's uploads and
intervals.icu's four. One address (an IPv6 /64) may ask 60 at once and
then one each 2 s, an IPv6 /56 twice that; 16 are under way at most, of
everyone, and 8 of one /56. Past that, a 429 with `Retry-After`, and the
host is not asked. What an address may still ask is kept until it has all
again, 2 minutes at most. Strava's
`upload/{id}` and `virtual/{id}` pass on only an upload that went to Strava
from here within the hour, and the activity Strava made of it: the status
40 times (the app asks 20 at most), `virtual` 3 times; past that a 429,
and for any other id a 404, and Strava is not asked. A connection idle between requests
closes after two minutes. Of the day's workouts the app
shows the rides only (a `type` that ends in `Ride`, or none): a triathlete's
run and swim stay out, as does a `.zwo` whose `sportType` is not `bike`.

**Garmin Connect** has no such way in. A ride that counts there for the
training load and training status comes in through Garmin's partner API,
open only to companies Garmin admits, not to a server anyone can run; nor
do Strava or intervals.icu pass a ride on to it. So Waaier gives the FIT
file, which a rider imports at Garmin Connect, where it shows but as a rule
does not count for the load; and Koppelen, and once the note before the
first ride, say to record the ride on the Garmin watch or bike computer as
well when it should count.

**The apps** ([docs/apps.md](apps.md)) have the web app in them, so their
pages come from an address of their own, and a browser asks a server whether
it lets such a page in. This one does (`server/apps.go`): the answers under
`/api` go to pages of the two apps' addresses and of the sites of `ORIGINS`
(CORS), as does `/ws`; no other site's page gets an answer it can read. There
are no cookies, so such a page can do no more than any program can. `app` in
`GET /api/config` is the oldest app this server still works with
(`oldestApp`): an older one says at home that it is too old, and rides
alone. With `IOS_APP_URL` set, the public TestFlight link (or the App
Store's, once it is there), `GET /api/config` says it as `ios`, and Safari on
an iPhone links to the app, with the steps to get it. Without it, Safari
says this server offers no app, and what to do instead. `ANDROID_APP_URL`,
where the apk is, comes as `android`: the help then has the steps for it.

**Its addresses and flags.** Besides `/ws`: `GET /api/health` answers `ok`
(the health check of the unit and of compose, which run `waaier
-healthcheck`); `GET /api/config` says what the app may use: `photos`,
`mapillary` (the token, when photos are on), `google`, `stun`, `ios`,
`android`, `app`, `version` (the build's, on the home screen: an app open out of a ride and a room loads again
when it changes, on coming back on the screen and every ten minutes),
`riders`, `watchers`, `open`, `games`, `tiles` and `worlds`;
`GET /api/open`, the open rides; `POST /api/solo`, a ride alone for the
game log; `GET /api/tiles/{z}/{x}/{y}.png`; the
worlds of riders' own routes, `POST /api/worlds`, `GET /api/worlds/{key}`
and `GET /api/worlds/{key}/{file}`, and for their bake alone
`GET /api/overture/plan` and `GET /api/dem/{z}/{x}/{y}.png`.
Strava's under `/api/strava/`: `GET start`, `GET back`, `POST claim`,
`POST refresh`, `POST upload`, `GET upload/{id}`, `PUT virtual/{id}`;
intervals.icu's under `/api/intervals/`: `GET check`, `POST upload`,
`GET today`, `GET workout/{id}`; Endurain's under `/api/endurain/`:
`GET check`, `POST upload`, `GET jobs/{id}`. The app is at `/`, at
`/<CODE>` (a room) and at `/c/<name>` (a club). Flags: `-addr`, where it
listens (`127.0.0.1:8111`); `-web`, serve the app from that folder instead
of the one built in; `-games`, the folder of the game log; `-healthcheck`,
ask the running server whether it is well, and exit.

**Packed for the way.** To a browser that takes gzip (`Accept-Encoding`),
the server sends text packed: the pages, the code, the styles, the SVG,
the manifest, `routes.json` and the roads of `roads/`, and the JSON of
`/api`, to a third or less. Each such answer says `Vary: Accept-Encoding`,
and a packed one has a weak ETag (`W/"<version>"`): the same file, other
bytes. A `HEAD` gets the headers of its `GET`, without a length when packed. Not packed: what is under 1 KB, what is packed already (the worlds,
gzip inside; the pictures; the fonts), a part of a file (`Range`), and the
websocket. The app's routes come in two: `routes.json`, light, at the start
(what the route choice shows), and each route's road, `roads/<id>.json`,
when it is chosen. The host sends that road to the group as `route`, without
`around`, which each app reads from the file itself.

## Game log

With `-games DIR` (the podman unit sets it: the volume `waaier-games`,
mounted at `/data`), the server writes each time it starts, the rides of
groups, and each ride alone that the app keeps: one JSON line per event,
appended to `games-YYYY-MM.jsonl` (UTC month) by one writer behind a queue
of 4096 lines (a full queue drops a line and says so in the server's log). A
month file holds at most 64 MiB, some 6000 rides of 24 riders: past it, that
month's lines are dropped, and the server's log says so once. Rides alone
stop at half of it, so that they never crowd out the rides of groups. It
keeps 12 months: older month files go when the server starts and every
hour, so the log stays under 800 MB, whoever rides how often. Without
`-games`, or with `-games ""`, nothing of the sort is written anywhere.
`GET /api/config` says whether there is one (`games`), and the help says
so to each rider.

Of each who rides it keeps the name they ride under, their address as the
limits count it (from a trusted proxy, see "Whose address"; an IPv6
address by its /64), their browser (the User-Agent in plain letters, any
other a `?`, at most 300 bytes as written) and how far they rode. A seat is
a person's who rides: who watches, or coaches from the side, has none, nor
has a second screen, which is no one in the room. Who leaves and comes back
in the same ride, in their place or in a new one, has the same seat; who
turns to watching keeps what they rode, and who stops watching gets a seat
then. A place handed to another person (`let`) puts that person on a seat
of their own, from where the place was. A group that rides along with
another (`follow`) has a ride of its own in the log, from the same start;
one that lets go and takes the same ride up again rides on in the same ride
of the log. A ride has at most 96 seats.

What one room writes is bounded, however often it starts, follows another
or is joined: 6 rides at once, then one each 10 minutes (a ride past it is
not in the log), and 24 riders who come in late, then 24 an hour (past it,
one who comes in has no seat). The server's log says so once a room. A
ride stopped in its countdown counts for none of this.

**A ride alone** reaches the server once, at its end, when the server keeps
a log (`games`), the app keeps the ride and it went a metre or more: not one
deleted as it stops, nor one too short to keep. Deleted later, under My
rides, it stays in the log. One `POST /api/solo`,
`{name, plan: {mode, route, even, together, workout: {name}}, secs, m}`:
the name the rider goes by, the plan in short, how many seconds ago the ride
started and how many metres it went. The server takes the address and
browser from the request, as for a group, and writes a `match` of one seat
at its own time less `secs` (a day at most), and its `end` at once. A body
that is not `application/json` is refused (415), as is one past 1 KiB (413),
and one with any other field or more after it, without `plan`, with a time
below 0, or with less than a metre or 10 000 km or more (400). An address
(an IPv6 /64) sends 6 at once, then one each 10 minutes; its IPv6 /56 twice
that, twice as fast; its network (an IPv4 /24, an IPv6 /48) four times that,
four times as fast; and 2 at once of one /56. Past it, a 429 with
`Retry-After`: riders behind one IPv4 address, in a gym, who stop together
share those 6, and rides past them are in no log. Without `-games` the
server answers the same and writes nothing. The app sends it once: offline,
the ride is in no log.

Records, each starting with `t`, the `match` id (16 hex digits; `""` for
`start`) and `at` (UTC), in that order. A ride alone's `match` is written
as the ride ends, so the lines are not in the order of their `at`: its `at`
can be up to a day before the lines above it, and in the month before the
file's.

- `start`: the server started, with the `version` it runs (the commit it
  was built from), so that a reader knows what runs before anyone rides.
  It is of no ride.
- `match`: the ride's countdown is over (who leads without a trainer has
  turned to watching by then; who leads with one still connecting or
  asleep rides, and is a player). `version`, `room` (the code; `""` for a
  ride alone), `game` `waaier`, `opts` (the plan in short: `mode`, `route`,
  `routeName`, `even`, `together`, `workout` and `follows`), and
  `players`: `{seat, name, ip, device}` for each who rides then; of a ride
  alone the one rider, seat 0. `route` is the route's id, `open` for the
  open road and `gpx` for one's own file; `routeName` its name as the app
  shows it: one of ours by its name in `routes.json`, the other two as
  `Open weg` and `Eigen route`. `workout` is one of the app's own workouts
  (`WORKOUTS` in `web/js/engine/workout.js`) by its Dutch name, and any
  other `Eigen training`: the server never writes the name of the rider's
  own file or workout, nor of one from intervals.icu. Lines written before
  that rule may hold any workout's name. `follows` is the code of the room
  a group rides along with.
- `seat`: someone rides who had no seat in this ride yet: they came in, or
  stopped watching (`hand` 0, `player`).
- `end`: the ride is over: stopped for everyone, the last who rode left, or
  nobody moved for 10 minutes. Moving is being elsewhere than the last
  time: a phone that keeps saying the same place stands still. `total` is
  how far each seat rode, in metres, in every place it rode in. `winner`:
  in a race the seat first over the line (its `time fin`), else the seat
  that rode furthest; -1 when more did. A ride alone has `total` `[m]` and
  `winner` 0.
- `close`: the room went, or the ride ended, with nobody having ridden,
  that is moved from where they first were (`reason` `leeg`). A ride
  stopped in its countdown is in no log.

No record holds anything of the body or of how hard one rode: no heart
rate, power, speed, cadence, weight, age, FTP or target in watts. A ride's
average speed does follow from its start, its end and how far it went. The
format only grows: a field or record may be added, but none is renamed,
removed or changes its meaning.
