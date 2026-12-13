# The server

One Go binary with the web app inside. Rooms live in memory and there are no
accounts; with `-games` the rides of groups go into a [game log](#game-log).
JSON over a websocket at `/ws`, `t` says what a message is.

| From the phone | |
|---|---|
| `join {code, key, rider}` | into a room; no code opens one. `key` gives the same place back |
| `me {rider}` | name, FTP, maximum heart rate, colour, trainer ready. No weight |
| `plan`, `route`, `coach`, `start`, `stop` | host or coach |
| `clock {op, x, id}` | the coach, or the host without one: `run` `pause` `seek` `level` `rpm` `hr` `adj` |
| `pos {p}` | 4 a second: metres, legs' speed, speed, watts, rpm, bpm, flags (1 dropping back, 2 passing) |
| `call`, `rtc` | who is in the call, and the WebRTC descriptions, as in jannie |
| `leave`, `ping` | |

| To the phone | |
|---|---|
| `joined` | your place, its key, the STUN and TURN servers |
| `room` | everything about the room, after every change |
| `route` | the route, when it changes |
| `pack` | everyone's last `pos` and its age in ms, 4 a second |
| `rtc`, `pong`, `error` | |

The workout's clock is `{pos, at, run}`: second `pos` at server time `at`.
Each phone measures its offset to the server's clock and works out the rest.

Limits: 8 riders to a room (a call is a connection between every two), 300
rooms, 30 messages a second, 25 wrong codes in 10 minutes. A host or coach
who is away for 20 s is replaced; a place is kept for 30 minutes.

## Game log

With `-games DIR` (in production the volume `waaier-games`, mounted at
`/data`), the server writes the rides of groups in the format of jannie's
game log, so that [jannie's admin](https://github.com/jaapkroe/jannie/blob/main/docs/admin.md)
shows Waaier as one of its games: one JSON line per event, appended to
`games-YYYY-MM.jsonl` (UTC month) by one writer behind a queue of 4096 lines
(a full queue drops a line and says so in the server's log). It keeps 12
months: older month files go when the server starts and every hour. A ride
alone never reaches the server, and is in no log.

Records, each starting with `t`, the `match` id (16 hex digits) and `at`
(UTC), in that order:

- `match`: a ride starts. `version`, `room` (the code), `game` `waaier`,
  `opts` (the plan in short: `mode`, `route`, `even`, `together`, the name of
  the `workout`), and `players`: `{seat, name, ip, device}` for everyone in
  the room, the device the browser's User-Agent cut at 300 bytes.
- `seat`: a rider came in during the ride, on a seat of their own
  (`hand` 0, `player`).
- `end`: the ride is over: stopped for everyone, the last rider left, or
  nobody moved for 10 minutes. `total` is how far each seat rode, in metres,
  and `winner` the seat that rode furthest, -1 when more did. A rider who
  came in late makes it a match of another shape for the admin, which then
  counts no winner.
- `close`: the room went, or the ride ended, with nobody having ridden
  (`reason` `leeg`).

For the admin, mount the volume in its unit as one of its games, next to
the lines `make admin-install` writes there:

    Volume=waaier-games:/games/waaier

**Strava.** The app's secret is here, a rider's tokens are on their phone: the
server passes uploads on and keeps tokens at most five minutes, until the
browser that asked picks them up. A ride on a map becomes a `VirtualRide`, so
it counts for no segments.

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
where Endurain looks for it.

**The iPhone app** ([docs/ios.md](ios.md)) is this site, and the server sees
it as Safari with `Waaier/<version>` at the end of the user agent. With
`IOS_APP_URL` set, the public TestFlight link, `GET /api/config` says it as
`ios`, and Safari on an iPhone links to the app.
