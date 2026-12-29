# Host it yourself

Velovous is one small program with the web app inside. It needs a machine that
stays on, a domain name, and a reverse proxy in front for https and websockets.
No database, no accounts.

Groups live in memory. Restart or update the server and they wait in a file
until it is back: who rides goes on, and has the others again within some
seconds ([server.md](server.md#over-a-restart)). After a crash they are gone,
and each rides on alone. The clubs made in the app are there again after both,
from a small file. The two files have a volume of their own. What else it keeps on disk is in
[privacy.md](privacy.md), and what each part of it does in
[server.md](server.md).

## The image

Build it on the machine itself:

    make worlds     # the 3D worlds of our routes: some 15 minutes, once
    make image      # localhost/waaier:current

After an update with new routes `make image` stops and names the routes that
have no world yet, with the command that makes only those.

There is also an image for x86-64 on GitHub's registry, once a `v` tag has been
pushed and the owner has made the package public. It comes without the 3D
worlds, as they are not in git: riders see our routes as the drawn road.

    podman pull ghcr.io/jaapkroe/waaier:latest

Nicer skies, textures and plants, made with a model on a GPU, go into the image
as well if you made them ([generate.md](generate.md)). Without them the app
paints its own.

## Start it

**With podman**, as a service of your own user:

    make install                    # builds the image, starts it on 127.0.0.1:8111
    loginctl enable-linger $USER    # keeps it on when you log out, and after a reboot

To update: `git pull && make deploy`. Both commands renew [the
unit](../deploy/waaier.container), so put changes of your own in a drop-in
beside it. To run the image from GitHub's registry, for instance:

    mkdir -p ~/.config/containers/systemd/waaier.container.d
    printf '[Container]\nImage=ghcr.io/jaapkroe/waaier:latest\nPull=newer\n' \
      > ~/.config/containers/systemd/waaier.container.d/image.conf
    systemctl --user daemon-reload && systemctl --user restart waaier

The unit turns on [the game log](server.md#game-log): who rode, when and how
far, and [the reports](server.md#blocking-and-reporting) riders make of each
other. A drop-in with `Exec=-games ""` turns it off, and reporting with it.

**With compose**, docker's or podman's:

    cp deploy/waaier.env.example deploy/waaier.env   # fill in what you use
    GIT_SHA=$(git rev-parse --short HEAD) docker compose -f deploy/compose.yaml up -d --build

`GIT_SHA` has the app say which version runs.
[The compose file](../deploy/compose.yaml) keeps no game log.

## The reverse proxy

It has three jobs besides https: pass websockets on (`/ws`), keep the Host
header, and add the rider's address to `X-Forwarded-For`. The server counts its
limits by that address, and Strava's way back needs the Host header.

Nginx Proxy Manager, Caddy and Traefik do this by themselves:

- **Nginx Proxy Manager**: a proxy host for your domain to `127.0.0.1:8111`,
  with *Websockets Support* on and a certificate.
- **Caddy**:

      velovous.example.org {
          reverse_proxy 127.0.0.1:8111
      }

- **Traefik**: the labels are in [the compose file](../deploy/compose.yaml).
- **Your own nginx**:

      location / {
          proxy_pass http://127.0.0.1:8111;
          proxy_http_version 1.1;
          proxy_set_header Host $host;
          proxy_set_header Upgrade $http_upgrade;
          proxy_set_header Connection $http_connection;
          proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      }

**Do you share the machine?** The unit and the compose file believe any address
that reaches the port, as only the proxy should. Another user on the same
machine reaches it too, and could make addresses up to get round the limits.
Then set `TRUSTED_PROXIES` to your proxy's own address. With Traefik that is its
address on the network the two share.

## Settings

All of them are optional, in `~/.config/waaier.env` for podman and
`deploy/waaier.env` for compose. [The example](../deploy/waaier.env.example)
says what each one does. The ones you are likely to want:

| | |
|---|---|
| `TURN_URL`, `TURN_SECRET` | a TURN server, for calls from networks that allow no direct connection. With podman the secret is a podman secret ([the unit](../deploy/waaier.container)) |
| `MAPILLARY_TOKEN` | street photos for everyone; without it each rider can bring a token |
| `CLUBS` | fixed club links that never go, with a key for the host |
| `CLUBS_FILE` | where the clubs made in the app are kept over a restart; the unit and the compose file set it already |
| `ROOMS_FILE` | where the groups wait while the server restarts; the unit and the compose file set it already |
| `IOS_APP_URL`, `ANDROID_APP_URL` | where your riders get the apps ([apps.md](apps.md)) |
| `BAKE=off` | no 3D worlds for riders' own routes, nor past the edge of ours for who explores, on a small machine: a bake takes up to 4 GB of memory |

Strava, intervals.icu and Endurain need nothing here. Each rider links their own
account in the app.

## Tell your riders

You run it, so the rides are your responsibility. [privacy.md](privacy.md) is an
example statement in Dutch and English: fill in your name, leave out what your
server does not do, and put it online.
