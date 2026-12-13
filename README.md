# Waaier

Ride your home trainer with friends: video call, workouts with a coach, real
roads, and a wheel to sit on. A web app, in Dutch and English.

| Home | A workout | Up Alpe d’Huez |
|:---:|:---:|:---:|
| <img src="docs/screenshots/home.png" width="190" alt="Home: a signpost on a red cycle path"> | <img src="docs/screenshots/training.png" width="190" alt="A workout with three riders"> | <img src="docs/screenshots/route.png" width="420" alt="Riding a route with two others"> |

- **Together**: start a group, share the link, up to 8 riders. Sound and video
  go straight from device to device, end-to-end encrypted.
- **A coach**: makes it harder or easier for everyone or for one rider, goes
  to the next step, sets a cadence, caps the heart rate. The coach need not ride.
- **Your own watts**: workouts go by your FTP; until you set it, a guess
  from your weight.
- **Drafting**: up to 49% less wind in the line. Ride harder than the wheel,
  and you take the lead.
- **Roads**: nine routes, among them the lap of the 2026 nationals, the Alpe
  d’Huez, the Ballon d’Alsace and a lap through Nijmegen over the Waal, or
  your own GPX. In the route's real surroundings in 3D, or in 2D: street
  photos where there are any, else a drawn road. The picture fills
  the screen, the numbers over it. A height profile shows the
  slope, your VAM, the next climb, how far round and who rides where: the
  200 m around you, the next 2 km or the whole route, a tap from one to the
  next, with a scale bar. A loop goes round, any other road is ridden back,
  until you stop. The 3D world is built at the start, with a bar of how far
  it is; meanwhile you ride the drawn road.
- **Workouts**: eight to start with, change one, build your own from blocks
  and intervals, or open a Zwift `.zwo`.
- **Results**: to Strava or your own Endurain, or as a FIT file that you import
  at Garmin Connect (it has no other way in). Rides stay on your device.
- **Three looks**, a tap on the home screen: dark (to start with), light, or
  colour: the cream, celeste, yellow and red of old racing jerseys, with the
  champion's bands.
- **A log of the group rides** for [jannie](https://github.com/jaapkroe/jannie)'s
  admin: who rode, and how far ([the format](docs/server.md#game-log)).

## What it runs on

Connecting a trainer needs Web Bluetooth: Chrome or Edge on Android, Windows,
macOS, ChromeOS, and Linux (there, switch on
`chrome://flags/#enable-experimental-web-platform-features` if the button does
nothing). Safari on an iPhone or iPad has no Bluetooth, nor has any other
browser there: in them you can join, call and coach. To ride on an iPhone or
iPad there is the Waaier app, through TestFlight: the same site, with
Bluetooth added ([how](docs/ios.md)).

Trainers that speak FTMS (most since about 2019) or Tacx's FE-C over
Bluetooth are controlled; one that only sends its power can ride along.

## Run it

    make dev        # http://localhost:8111

On a server with podman, behind a reverse proxy with https and websockets:

    make install    # builds the image, installs the user unit, starts it on 127.0.0.1:8111

Photos in the Netherlands, Strava, Endurain, TURN and Google are optional,
and set in `~/.config/waaier.env` ([the example](deploy/waaier.env.example));
the Strava and TURN secrets are podman secrets ([the unit](deploy/waaier.container)).

The iPhone app is built by the `ios` workflow on GitHub, which also sends it
to TestFlight; on a Mac, `make ios` makes the Xcode project ([how](docs/ios.md)).

In Nginx Proxy Manager: a proxy host for your domain (`waaier.example.org`) to
`127.0.0.1:8111`, *Websockets Support* on, and a certificate.

## More

[How fast you go](docs/physics.md), [the server](docs/server.md), [the iPhone app](docs/ios.md), [the 3D world](docs/world3d.md).

The call comes from [jannie](https://github.com/jaapkroe/jannie). Routes:
© OpenStreetMap contributors (ODbL), by Valhalla, or over the roads of
Overture Maps; the NK 2026 lap as the Omloop der Zevenheuvelen published it. Typeface: Overpass (OFL).
Waaier is free software under the [AGPL-3.0](LICENSE).
