# The server

One Go binary with the web app inside. Rooms live in memory, there are no
accounts, and nothing is written down. JSON over a websocket at `/ws`, `t`
says what a message is.

| From the phone | |
|---|---|
| `join {code, key, rider}` | into a room; no code opens one. `key` gives the same place back |
| `me {rider}` | name, FTP, maximum heart rate, own level, colour, trainer ready. No weight |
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

**Strava.** The app's secret is here, a rider's tokens are on their phone: the
server passes uploads on and keeps tokens at most five minutes, until the
browser that asked picks them up. A ride on a map becomes a `VirtualRide`, so
it counts for no segments.
