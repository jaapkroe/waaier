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
