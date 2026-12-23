# Waaier

Ride your home trainer with friends: video call, workouts with a coach, real
roads, and a wheel to sit on. A web app, in Dutch and English.

| Home | A workout | Up Alpe d’Huez |
|:---:|:---:|:---:|
| <img src="docs/screenshots/home.png" width="190" alt="Home: a signpost on a red cycle path"> | <img src="docs/screenshots/training.png" width="190" alt="A workout with three riders"> | <img src="docs/screenshots/route.png" width="420" alt="Riding a route with three others"> |

- **Together**: start a group, share the link, up to 16 riders, and four who
  watch or coach without riding. Once others are in, the lobby asks you to
  join the call, a tap away; it goes on after the ride, and leaving the
  group, which ends it, asks first. Sound and video go straight from device
  to device, end-to-end encrypted, with a safety code to compare; in a
  large group each phone calls at most 8 others (10 once connected; the
  coach's phone 16): the coach and the nearest on the road.
- **A coach**: makes it harder or easier for everyone or for one rider (before
  the start too, and it stays from ride to ride), goes to the next step, sets
  a cadence, caps the heart rate. Sees each rider's FTP, and whether it is a
  guess. The coach need not ride: who leads without a trainer coaches from
  the side, and can ride along once one is connected.
- **The coach's screen**: each rider in a row with watts and share of FTP
  over 3 s, their own target and whether they are on it, cadence, heart rate
  and level; the coach's word or a countdown big on every screen, to all or
  to one. Riders give a thumbs-up, send a short word, and set their own level
  a little up or down, as far as the coach allows. After the ride, everyone's
  numbers side by side: time, distance, share of FTP, heart rate, time on
  target and in each zone; the watts and a file for a spreadsheet for who leads.
- **Clubs**: a fixed link, `/c/<name>`, that works every week; the group
  stays open with its plan, route and coach, shows the next ride and puts
  it in your calendar. One made in the app lasts until the server restarts,
  or eight weeks without anyone (a week and a day if nobody rode in it yet);
  `CLUBS` keeps one for good, with a key for its host (`host=`, see
  `deploy/waaier.env.example`).
- **Two groups, one coach**: a group rides along with another: one workout,
  one start, one clock, led by that group's coach; each its own road and call.
- **A second screen**: a phone beside your laptop shows your watts, target,
  cadence and heart rate large, and switches the call on the laptop.
- **Open rides**: a host can list the group for everyone on the server, under
  Join in on the home screen, to join without a code; off by default, and
  `OPEN_RIDES=off` turns it off for the server.
- **Places and roles**: who drops out comes back to their place and role,
  also on another screen when a phone dies. The host or coach hands a role
  over, frees a place, puts someone out, or locks the group.
- **Your own watts**: workouts go by your FTP; until you set it, a guess
  from your level, weight and age, marked as one. The FTP test (a ramp) goes on
  until you cannot. Your heart rate from your maximum, your age or your
  threshold.
- **Your trainer**: Bluetooth FTMS, or Tacx FE-C (which also hears your
  weight). Cobbles, gravel and dirt roll harder, and a trainer that follows
  the route gets heavier there; a Tacx NEO also shakes on them (its road
  feel). Other trainers only get heavier: none has a road feel an app can
  reach. Virtual gears, if you turn them on, for a trainer with one cog
  (such as a Zwift Cog), and a power meter of your own whose watts count,
  with a smart trainer or without one. Steering (Zwift Ride, Elite Sterzo)
  and the buttons of a Zwift Ride, Click or Play do not work in Waaier:
  their makers keep how they talk closed. Shift on the screen instead, with
  the virtual gears. A trainer or sensor that drops out during a ride is
  tried again by itself while the ride and its recording go on; the ride
  screen says so, and the settings connect it again or swap it.
- **Drafting**: up to 49% less wind in the line, and your speed only from
  your watts. Ride as hard as the wheel needs and you stay in it, less and
  you drop back; ride harder and you come past, ride easier at the front and
  you hand it over. Before the start, one of three ways to ride together:
  on the *FTP % level* (80% of your FTP as fast as 80% of anyone's), *keep
  together* (within a few metres: who rides harder pulls the others along)
  or *each on their own*, as outside. Alone, up to nine computer riders
  come along, like you or at a pace you set in W/kg or watts; in a race
  they answer an attack while their legs last, and sprint for the line.
- **A wide view**: a tap on the picture takes the camera back and up, over
  the rest of your group and who comes up behind you; a second tap, back.
  It stays on for later rides until you tap again. Not over street photos.
- **Zen**: a tap on *Zen* (a rider sitting cross-legged), top right, and
  only the picture with the riders stays: no numbers, tiles, notes,
  profile, buttons or names over the riders. The ride, its recording, the
  trainer and the call go on. A second tap, or Escape, brings it all back;
  it stays on for later rides until then. The credit of the photos or the
  map stays, as their licences ask.
- **One sheet of settings**, the same before the ride and on the way (top
  right, or a tap on your own name): your rider, your numbers, the trainer
  and its sensors, the picture and the screen over it.
- **A screen of your own** on the bike, in the settings (Screen): each
  part over the picture on or off (the riders, your place and the finish,
  the cycle computer, the workout, the height profile, the village or
  numbered bend you pass, the map, the resource meter), normal or large,
  light, dark or see-through. You choose what the five numbers of the
  cycle computer show: your power now, over 3 seconds, average, normalised
  or per kilo, work, cadence, heart rate, speed now or average, slope,
  VAM, distance ridden or to go, ascent, time or the clock; a tap on one
  in the ride gives the next of its kind. A small drawing shows it before
  you ride. With the workout off, its step, your target and the time stay
  on one line.
- **A map in the corner**, if you choose it in the settings (Screen): where
  you ride, in its middle, north up, with the route and everyone's dot on
  it. It stays on for later rides until you turn it off; a picture too
  small for it goes without.
- **A race**: to a line after a number of laps or kilometres, on real watts
  and kilos. On the bike your place, how far the finish is, and on each
  rider's picture how many seconds they are ahead of you or behind;
  after it the result, the quickest up each climb and in the sprint, and
  your records and a few badges, kept on your device. Alone, against
  company of a level you choose.
- **Roads**: 35 routes in eighteen countries, nine of them in Europe,
  among them the lap of the 2026 nationals, a lap through Nijmegen over the
  Waal, the Kwaremont and the Trouée d’Arenberg on their cobbles, the Alpe
  d’Huez, the Mont Ventoux, the Stelvio, the white gravel of Tuscany, and
  further away Chapman’s Peak, the Fuji, Willunga Hill and the Golden Gate
  to Hawk Hill, or your own GPX; chosen by part of the world and country,
  each with its heights and its road drawn from above, a tap away from the
  map. In the route's real
  surroundings in 3D, in 2D (the same road drawn in flat colours, with its
  fields, houses, water and hills, and the animals that graze there), or in
  street view: photos of the road where you ride,
  the 3D world where there are none (never on a GPX route of your own; with
  a Mapillary token of your own where the server has none). A GPX route of
  your own gets its 3D world made by the server as soon as you load it,
  where it offers it, with a bar of how far it is; and its heights, where
  the file has none, before you can ride it: a trial, for you and who rides with you. You need not
  wait: the ride goes 3D piece by piece as the server makes them. With the route
  the host picks the season, the time of day (morning, day, evening) and the
  weather (clear, cloudy, fog, rain, or changing on the way, from clear to a
  shower and back), for the whole group: summer, by day and clear unless chosen. The picture
  fills the screen, the numbers over it. A height
  profile shows the slope, the height you ride at, the next climb, how far
  round, who rides where and the seconds between the groups: the 1.5 km
  around you, a third of it behind you, or the whole route, with a scale bar;
  a tap changes it, and the map in the corner, if you turn it on, with it. A
  loop goes round, any other road is ridden back, until you stop or reach the
  finish. Lines across the road show the start, the finish, and where a
  climb, a sprint or a stretch of cobbles begins and ends. In the settings
  you choose how steep it feels: 100% is the real slope, 50% half of it; your
  speed follows the real road. The 3D world is built at the start, with a bar
  of how far it is; your ride goes on meanwhile, under a dark picture (on the
  drawn road while the server still makes a route of your own). In it each rider
  wears an outfit of their own, and rides relaxed, racing low in the drops
  as they push, or sprinting out of the saddle. You dress your own rider in
  the settings and see it turn as you do: a man or a woman, the skin and the
  hair, the jersey's design and its two colours, shorts, helmet, socks and
  bike, or all of it by surprise. The others see you so, in 3D and on the
  drawn road; two in the same jersey have dots of their own. The known
  riders who come along are as they are: a man or a woman, with their own
  skin and hair. Animals of the region stand in the fields, cars come by on
  their own side of the road, and on the climbs everyone knows names are
  painted on the road, your group's among them. In a race a crowd cheers on
  those climbs and at the finish. Its textures, the pictures
  of what the ground, the roads, the houses, the signs and the riders are
  made of, can be turned off in the settings, and how sharp it is drawn is
  chosen there too: by your screen, coarser for a weak device, or finer.
- **Sound and flags**: a countdown to the start and to every step, on the
  second; a flag with your time and your record at each climb, sprint and lap;
  a fanfare and confetti at the finish. Around you the wind, calmer in a
  wheel, the tyres on the road, rain and birds. How loud, you set for each; in
  a call the surroundings give way to who speaks. A voice that says the next
  step, if you turn it on.
- **Workouts**: eleven to start with, each with a sentence on what it does;
  change one, build your own from blocks and intervals, or open a Zwift
  `.zwo`, an `.erg` or an `.mrc` (ramps, free riding and the texts at their
  time come along). Save one as `.zwo`, or as a FIT workout for a Garmin.
  Three plans of four to eight weeks, kept on your device, put the next one
  on top. On the bike the next step in your watts, which interval of how
  many, your average of it and your line over the bars; ERG and the level
  by 1% a tap away.
- **Results**: your power, heart rate and cadence over the time ridden, each
  on its own axis, all three at a moment you tap or point at; the
  time in each zone, your best 5 seconds, 1, 5 and 20 minutes, each interval
  against its target, NP, IF and TSS with a tap for what they mean, how hard
  it felt (1 to 10), and the road on a map with its heights: CyclOSM,
  OpenStreetMap's bike map, which the server fetches for you, to zoom and
  move with the buttons, the mouse or two fingers. An FTP to take
  after a ramp test, or after a ride whose best 20 minutes say it is higher.
  In My rides: time, distance and work by week and by month, fitness, fatigue
  and form over the weeks, your FTP over time, and your records of power and
  of each road. Rides stay on your device: keep them all in one file and put
  it back on another device, where they join the rides there, none twice; or
  take them all out as FIT files. Or, when you stop, delete the ride: after
  a second question nothing of it is kept, its records neither, and it goes
  nowhere; in a group the others keep what they had, such as your times.
- **Koppelen**, on the home screen: each rider links their own Strava (with a
  Strava API app of their own), intervals.icu and Endurain (their own, on the
  internet), and a ride goes there with a tap or, when you switch it on, by
  itself after each ride (a ride on the demo trainer only with a tap;
  another's GPX route goes along without its places or name). Strava and
  intervals.icu get a few lines about it (the route or workout, how many rode
  along, the place in a race, the power and the TSS, and whether the FTP is
  estimated); Endurain gets its name only, as a key that may only upload
  cannot add more. Today's bike workout on your intervals.icu calendar is
  ready to ride; a run or a swim there stays out. Or a FIT file that you put
  on Strava or import at Garmin Connect yourself. Garmin has no other way in,
  and a ride imported there does not count for the training load: Koppelen
  says so, and to record the ride on the Garmin watch too when it should
  count.
- **Help**, the ? on the home screen: what the words mean, how a trainer
  connects, the iPhone app step by step, where your rides go, and who sees
  what. Beside it the language the app is in, NL or EN: a tap gives the
  other.
- **In colour**: the cream, celeste, yellow and red of old racing jerseys,
  with the champion's bands.
- **A log of the rides**, when the server is started with `-games`: who
  rode, when, which route and how far, in a group or alone
  ([the format](docs/server.md#game-log), [what it keeps](docs/privacy.md)).

## What it runs on

Connecting a trainer needs Web Bluetooth: Chrome or Edge on Android, Windows,
macOS, ChromeOS, and Linux (there, switch on
`chrome://flags/#enable-experimental-web-platform-features` if the button does
nothing; the app says so there). A computer needs Bluetooth LE (4.0 or newer):
a laptop without it can use a USB dongle, on Windows 10 or newer. Firefox has
no Web Bluetooth. Safari on an iPhone or iPad has no Bluetooth, nor has any
other browser there: in them you can join, call and coach. To ride on an
iPhone or iPad there is the Waaier app, through TestFlight: the same Waaier,
with Bluetooth added, and riding alone in it needs no internet
([how](docs/apps.md)). A browser there shows the way to
it step by step, from the server's `IOS_APP_URL`; a server without one says so.
Getting it into the App Store takes the owner's Apple account: the
checklist is in [docs/apps.md](docs/apps.md). On Android, Chrome is enough; there is an app
too, over the whole screen and with riding alone without internet, where the
server offers it (`ANDROID_APP_URL`). Where a trainer cannot be
connected, the trainer sheet says why and what to do.

Trainers that speak FTMS (most since about 2019) or Tacx's FE-C over
Bluetooth are controlled; one that only sends its power can ride along, and
then you shift yourself. ANT+ cannot: browsers have no way to it. A Tacx NEO
(also the 2, 2T, 3M and the NEO Bike) is driven over FE-C even when it
speaks FTMS too: only there does it make you feel the road
([how](docs/physics.md#the-roads-surface)).

## Run it

    make dev        # http://localhost:8111
    make worlds     # the 3D worlds of our routes, not in git: some 15 minutes
    make skies      # a model's skies in place of the app's own, not in git: with a GPU (docs/generate.md)
    make textures   # and its pictures of the ground, roads, riders, signs and houses, the same way
    make plants     # and of the trees and plants

The apps are built by the `ios` and `android` workflows on GitHub, which also
send the one to TestFlight and publish the other's apk; by hand it takes
`make ios` on a Mac, or `make apk` with Android's SDK ([how](docs/apps.md)).

## Host it yourself

One small binary in an otherwise empty image, with Node to bake the 3D
worlds of riders' own routes. Rooms live in memory, and a restart
ends the rides in progress. On disk it keeps the map's tiles of where riders
rode, four weeks each and not who asked, and the 3D worlds it baked of
riders' own routes, not who asked either (in `/cache`, a volume), and with
`-games` a log of the rides in groups and of those alone that the app keeps:
of each who rode the name, address and browser, the route and how far, for
twelve months ([the format](docs/server.md#game-log)).
The podman unit sets it; without it nothing of the sort is kept, and the
help tells each rider which it is. In front of it goes a reverse proxy
with https and websockets.

**The image.** The `image` workflow puts it on the GitHub Container Registry,
for x86-64: for a tag `v1.2.0` as `:1.2.0` and `:latest`, and when run by
hand as the branch (`:main`). Never on an ordinary push.

    podman pull ghcr.io/jaapkroe/waaier:latest

That works once a `v` tag has been pushed and the package made public: a new
package on ghcr.io is private until its owner makes it public in its package
settings, here as in a fork (whose runs go to `ghcr.io/<its owner>/waaier`).
Until then, or by choice, build it yourself: `make image`
(`localhost/waaier:current`). The 3D worlds of our routes are not in git,
so the image from ghcr.io has none,
and its riders ride our routes on the drawn road; `make image` takes those
`make worlds` made, and stops without them
([routes/README.md](routes/README.md)), and the pictures `make skies`,
`make textures` and `make plants` made, if any ([docs/generate.md](docs/generate.md));
without them the app paints its own.

**Podman, rootless, as your user's service.** `make install` builds the image,
installs [the quadlet](deploy/waaier.container) and starts it on
`127.0.0.1:8111`. A user's services stop when they log out, and start only
when they log in; to have it run all the time, from boot:

    loginctl enable-linger $USER

To update, `git pull && make deploy`: it builds the image, renews the unit
and restarts it. `make install` and `make deploy` copy the unit afresh each
time, so a change of your own goes in a drop-in next to it, which they leave
alone. To run the image from ghcr.io instead:

    mkdir -p ~/.config/containers/systemd/waaier.container.d
    printf '[Container]\nImage=ghcr.io/jaapkroe/waaier:latest\nPull=newer\n' \
      > ~/.config/containers/systemd/waaier.container.d/image.conf
    systemctl --user daemon-reload && systemctl --user restart waaier

**Compose.** [deploy/compose.yaml](deploy/compose.yaml), for docker compose or
podman compose. It builds the image from this checkout, with the worlds
`make worlds` made there; once the image is on ghcr.io, its `image:` line
can take its place.

    cp deploy/waaier.env.example deploy/waaier.env   # fill in what you use
    docker compose -f deploy/compose.yaml up -d --build

**Settings.** Street photos, the map's tiles (CyclOSM unless `TILE_URL`
names another source, off with `TILES=off`), TURN, STUN, Google and the
rest are optional, in `~/.config/waaier.env` ([the
example](deploy/waaier.env.example)). With podman, the TURN secret is a
podman secret ([the unit](deploy/waaier.container)); with compose it goes in
the env file. Strava, intervals.icu and Endurain are not among them: each
rider links their own in the app, and the server passes on what they bring
along. For Endurain that makes every server a narrow relay, to https hosts
on the internet only ([docs/server.md](docs/server.md)).
`ORIGINS` is only needed when the app is served from another address than
the server's, or the proxy changes the Host header. Linking Strava needs the
proxy to pass the Host header on, as the nginx example below does: the
server makes Strava's return address of it (the Authorization Callback
Domain of each rider's Strava app is this host), and with a Host of
127.0.0.1 it would be http. Who sees what:
[the server](docs/server.md), and [an example privacy statement](docs/privacy.md),
in Dutch and English, to adapt and put online. For the map after a ride the
server asks the tile host for the tiles of where you rode, without your
address; the browser asks no one but the server.

**The reverse proxy** passes websockets (`/ws`), and names the rider's
address, which the limits count. The server believes `X-Forwarded-For` and
`X-Real-IP` only from a proxy in `TRUSTED_PROXIES`: this machine when it is
not set. The unit and the compose file trust any address, as only the proxy
reaches the port, on `127.0.0.1`. That holds only while nothing else does:
every process on the machine, of any user, can reach that port and name an
address of its own, and so dodge the limits. On a machine you share with
others, put the proxy and Waaier on a network of their own, or set
`TRUSTED_PROXIES` to the address the proxy comes from (for the unit, in a
drop-in). So the proxy must set `X-Forwarded-For` or add the rider's
address to it: the last address there counts before `X-Real-IP`, and one the
rider wrote could dodge the limits. Nginx Proxy Manager, Caddy and Traefik do
that by themselves.

- Nginx Proxy Manager: a proxy host for your domain (`waaier.example.org`) to
  `127.0.0.1:8111`, *Websockets Support* on, and a certificate.
- Caddy, which does websockets and the certificate by itself:

      waaier.example.org {
          reverse_proxy 127.0.0.1:8111
      }

- Traefik, which does websockets by itself: the labels in
  [compose.yaml](deploy/compose.yaml), on a network Traefik shares, without
  publishing the port. Every container on that network reaches the port
  too, so `TRUSTED_PROXIES` is then Traefik's address on it, not any
  address: give Traefik a fixed one there, as the compose file shows.
- Nginx of your own, besides https: the Host header, websockets, and the
  rider's address added to `X-Forwarded-For` (`X-Real-IP` alone is not
  enough):

      location / {
          proxy_pass http://127.0.0.1:8111;
          proxy_http_version 1.1;
          proxy_set_header Host $host;
          proxy_set_header Upgrade $http_upgrade;
          proxy_set_header Connection $http_connection;
          proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      }

## More

[How fast you go](docs/physics.md), [the server](docs/server.md), [the apps](docs/apps.md), [the 3D world](docs/world3d.md), [sound](docs/sound.md), [the routes](routes/README.md), [privacy](docs/privacy.md).

The call comes from [jannie](https://github.com/jaapkroe/jannie). Routes:
© OpenStreetMap contributors (ODbL), by Valhalla, or over the roads of
Overture Maps; the NK 2026 lap as the Omloop der Zevenheuvelen published it.
The map after a ride and in the corner: [CyclOSM](https://www.cyclosm.org), © OpenStreetMap
contributors. Typeface: Overpass (OFL).

## Licence

Waaier is free to use, change, share and host for anyone who does not make
money with it: the [PolyForm Noncommercial License](LICENSE). A gym, a shop
or a company that wants to use it, or anyone who wants to sell it, asks the
owner first. The map data and the parts of others have
[their own licences](web/notices.txt). Versions up to 22 December 2026 were
published under the AGPL-3.0 and stay so.
