# The server

One Go binary with the web app inside. Rooms live in memory, there are no
accounts, and nothing is written down. JSON over a websocket at `/ws`, `t`
says what a message is.

| From the phone | |
|---|---|
| `join {code, key, rider}` | into a room; no code opens one. `key` gives the same place back |
| `me {rider}` | name, FTP (`est` when it is a guess), maximum heart rate, colour, trainer ready. No weight |
| `plan`, `route`, `coach`, `start`, `stop` | host or coach |
| `clock {op, x, id}` | the coach, or the host without one: `run` `pause` `seek` `level` `rpm` `hr` `lt` `adj`. `hr` is a ceiling of each one's maximum heart rate, `lt` of their threshold; one at a time |
| `pos {p}` | 4 a second: metres, legs' speed, speed, watts, rpm, bpm, flags (1 dropping back, 2 passing) |
| `time {id, x}` | a time of your own in this ride, in seconds: `fin` at the finish, `k1`, `k2`, … over a climb, `s` over the sprint. In the rider's `times` in `room` until the next `start`; 16 at most |
| `call`, `rtc` | who is in the call, and the WebRTC descriptions, as in jannie |
| `leave`, `ping` | |

| To the phone | |
|---|---|
| `joined` | your place, its key, the STUN and TURN servers (below) |
| `room` | everything about the room, after every change |
| `route` | the route, when it changes |
| `pack` | everyone's last `pos` and its age in ms, 4 a second |
| `rtc`, `pong`, `error` | |

The workout's clock is `{pos, at, run}`: second `pos` at server time `at`.
Each phone measures its offset to the server's clock and works out the rest.

**A race.** The plan can have a finish (`finish`: `{laps}` or `{km}`), and
each phone times its own rider, as it moves it: at the line, and over the
climbs and the sprint (docs/physics.md). It says so with `time`; the server
keeps what it is told, one number per name, and passes it on in the room. So
everyone sees one result, and it is still there in the lobby after the ride.
A phone that comes back after a lost connection sends all its times of the
ride again: one sent while it was away never came.

Limits: 8 riders to a room (a call is a connection between every two), 300
rooms, 30 messages a second, 25 wrong codes in 10 minutes, 24 connections
from one address. A `plan` over 64 KiB is ignored: the app keeps a
workout's words within it, 200 of them and 8000 letters together. A host or
coach who is away for 20 s is replaced; a place is kept for 30 minutes.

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

**Street photos.** Riders who choose them, in 2D, on one of the app's own
routes, ask Mapillary and Panoramax for the photos along the road; never for
a GPX route. `STREET_PHOTOS=off` takes them away: `GET /api/config` says
`photos: false` and gives no Mapillary token, the app offers no open photos,
and the Content-Security-Policy no longer lets a page reach those two hosts.

**Strava.** The app's secret is here, a rider's tokens are on their phone: the
server passes uploads on and keeps tokens at most five minutes, until the
browser that asked picks them up. A ride on a map becomes a `VirtualRide`, so
it counts for no segments. An upload carries the ride's name (100 letters at
most) and a few lines about it (`description`, 1000 at most): the route or
workout, how many rode along (not who), the average power, NP and TSS.

**Endurain.** With `ENDURAIN_URL` set, riders can send rides to that one
Endurain (0.21 or newer). Endurain lets no browser from another site send its
`X-API-Key` header, so the server passes three requests on, and nothing else:

| Waaier | Endurain |
| --- | --- |
| `GET /api/endurain/check` | `GET /api/v1/jobs?kind=activity_upload&num_records=1`: does the key work |
| `POST /api/endurain/upload?id=` | `POST /api/v1/activities/upload`, field `file`, `Idempotency-Key: waaier-<id>` |
| `GET /api/endurain/jobs/{uuid}` | `GET /api/v1/jobs/{uuid}`, until `succeeded` or `failed` |

Each rider makes a key in their own Endurain, with only `activities:upload`.
It stays on their phone and travels in the `X-API-Key` header of these
requests; the server checks its form and keeps it nowhere. A ride sent twice
has the same `Idempotency-Key`, and Endurain skips a ride it has already (the
job then fails with `no_activities_found`, which the app reads as "there
already"). The FIT file carries the ride's name as its workout name, which is
where Endurain looks for it. A key that may only upload cannot add a
description.

**Your own Endurain.** With `ENDURAIN_OPEN=1` a rider may name an Endurain of
their own (`GET /api/config` says `ownEndurain`). Its address goes along in
an `X-Endurain` header with the same three requests, to the same three paths,
and is kept nowhere either. The server turns it into a request of its own,
so it guards what it reaches: only `https://` and a host name, on port 443,
with no path, query or user in it; each connection is checked as it is made,
on the address the name led to, which must be on the internet: not loopback,
private (10/8, 172.16/12, 192.168/16, fc00::/7), link-local (169.254/16,
fe80::/10), shared (100.64/10), multicast, or a block set apart (0/8,
192.0.0/24, the documentation blocks, 198.18/15, 240/4, NAT64 and 6to4,
which wrap IPv4 addresses), nor in a network of this machine's own
interfaces: its own public address, or a home network of global IPv6
addresses behind a router's firewall, is in reach of the server but need not
be of the internet. A name that leads elsewhere tomorrow is checked again
then. No proxy in between, no redirect followed, 10 s to connect, 30 s for
all. An address that will not do is a 400; without `ENDURAIN_OPEN` an
`X-Endurain` header is one too.

So `ENDURAIN_OPEN` makes the server a relay, if a narrow one: anyone who
reaches it can have it ask any https host on the internet for those three
paths, and read the status and up to 1 MiB of the answer. That is why it is
off unless you switch it on, and why it is held in: one address (an IPv6
/64 counts as one) may ask 40 at once and then one more each 15 s (a ride is
a check, an upload and its job followed, at most 32), and 8 such requests at
most are under way at once, of everyone. Past that the answer is a 429 with
`Retry-After`; the server's own `ENDURAIN_URL` is not counted. An Endurain on
the same network as the server goes in as `ENDURAIN_URL` instead.

**intervals.icu.** Riders can send rides to intervals.icu, and ride the
workouts on their calendar there. The server passes four requests on, to
`https://intervals.icu` and nowhere else, as the rider: their athlete id
(`i12345`) and API key travel in `X-Athlete` and `X-API-Key`, and go on as
Basic auth, `API_KEY` and the key. `INTERVALS_ICU=off` takes it away
(`GET /api/config` says `intervals`).

| Waaier | intervals.icu, under `/api/v1/athlete/{id}` |
| --- | --- |
| `GET /api/intervals/check` | `GET` the athlete: only the status comes back, not what intervals.icu knows |
| `POST /api/intervals/upload?id=&name=&description=` | `POST /activities`, field `file`, `external_id=waaier-<id>` |
| `GET /api/intervals/today?day=2026-12-14` | `GET /events?category=WORKOUT&ext=zwo` of that day: the planned workouts, each as a `.zwo` |
| `GET /api/intervals/workout/{id}` | `GET /events/{id}/download.zwo`, for one that came without |

Forms are checked first: an id of `i` and digits, a key of 16 to 80 letters,
digits, `-` and `_`, a date, a number. A FIT file of 6 MiB at most goes up,
1 MiB of an answer comes back, within 30 s. Of the day's workouts the app
shows the rides only (a `type` that ends in `Ride`, or none): a triathlete's
run and swim stay out, as does a `.zwo` whose `sportType` is not `bike`.

**Garmin Connect** has no such way in. A ride that counts there for the
training load and training status comes in through Garmin's partner API,
open only to companies Garmin admits, not to a server anyone can run. So
Waaier gives the FIT file, which a rider imports at Garmin Connect; there it
shows, but does not count for the load.

**The iPhone app** ([docs/ios.md](ios.md)) is this site, and the server sees
it as Safari with `Waaier/<version>` at the end of the user agent. With
`IOS_APP_URL` set, the public TestFlight link (or the App Store's, once it is
there), `GET /api/config` says it as `ios`, and Safari on an iPhone links to
the app, with the steps to get it. Without it, Safari says this server
offers no app, and what to do instead.
