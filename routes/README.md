# Routes

The app's own routes, and the tools that make them and their 3D worlds.

| File | What it is |
|---|---|
| `routes.txt` | roads as Valhalla gave them, leg by leg: the shape and the heights (its head says how) |
| `<id>.gpx` | a route from a GPX file: made by `route.py`, or published by others (the NK 2026 lap) |
| `routes.mjs` | builds `web/routes.json` and `web/roads/` from both; each route's name, country (`land`), hint and smoothing are in its `NAMES` |
| `route.py` | a route over the roads of Overture Maps, through the points in its `ROUTES`, as `<id>.gpx` |
| `bake.py` | what lies round a route, from Overture Maps, ESA WorldCover and Terrarium heights → `data/<id>/` |
| `bake_test.py` | its tests: what lies near a route, building parts, roofs |
| `pack.py` | `data/<id>/` → `web/worlds/<id>.bin`, the world the app loads ([the format](../docs/world3d.md)) |
| `Containerfile` | Python with the packages of `bake.py` and `pack.py`, pinned, for `make worlds` |
| `bake.mjs` | `bake.py` and `pack.py` in one, in JavaScript: how the server bakes a rider's own route, in pieces (below) |

## Making a route and its world

    python3 -m venv /tmp/v && /tmp/v/bin/pip install pyarrow shapely numpy pillow
    /tmp/v/bin/python routes/route.py ballon   # → routes/ballon.gpx, for a route over Overture's roads
    node routes/routes.mjs                     # → web/routes.json, web/roads/<id>.json
    /tmp/v/bin/python routes/bake_test.py      # bake.py's geometry (not in make test: it needs these packages)
    make worlds IDS=ballon                     # bake.py and pack.py in a container → data/ballon/, web/worlds/ballon.bin
    node routes/routes.mjs                     # again: the water and the road's surface come from the world

The worlds are not in git (`.gitignore`): a checkout has none until they are
made. `make worlds` makes them all, `bake.py` then `pack.py` for each route
of `web/routes.json`, in a podman container with Python and their packages
(`Containerfile`; the checkout is mounted, so a change to the bake needs no
new image); `IDS="alpe ballon"` for some. Once the map's data is at hand
(`ROUTES_DATA`), a world takes a minute or so (mountains longer), all of
them some 45 minutes. A test of a world not made skips it and
says so; `routes.mjs` without a world keeps the water and surface its
`roads/<id>.json` has; `make image` stops without any.

`web/routes.json` is light, what the route choice shows of each route: its
name, hint, country, length, climbing, steepest 100 m, credit, its
heights at 61 points for the small profile and its road from above as a
small drawing (`sketch` in `web/js/engine/tiles.js`). Its road (the points every 10 m,
water and surface) is `web/roads/<id>.json`, which the app fetches when the
route is chosen.

`bake.py` reads the route from `web/roads/<id>.json`. What it makes goes to
`ROUTES_DATA` (`routes/data/` when not set, outside git), with the height
tiles in `tiles/` there (or `TILE_CACHE`); Overture Maps is read from S3 as
it is needed. `routes.mjs` checks each leg of `routes.txt` (its length,
where it ends and joins the next) and says what it found of every route:
its length, climbing, water and surface.

A new route needs:

- in `routes.mjs`, its entry in `NAMES`, and its legs in `routes.txt` or a GPX file;
- in `route.py`, for a route over Overture's roads, its points and the roads it may take;
- in `bake.py`, how far round it to bake (`margin`), the zoom of the heights,
  whether the mountains 25 km round it are wanted (`far`), and in a dense town
  how far from the road the houses go (`houses`, else 450 m);
- in `pack.py`, its region, how far one sees and its signs (`PLACES`), and
  whether its grids are kept coarse away from the route (`COARSE`);
- in `web/js/view/world3d.js`, its id among the routes that have a world (`WORLDS`);
- in `web/js/engine/looks.js`, its region in `REGIONS` and its country in
  `LANDS`, if they are not there yet: how its houses, trees and ground look,
  and how its country marks its roads and on which side one keeps.

A world is made for the route as `roads/<id>.json` has it, point by point: when a
route changes, bake its world again.

`route.py` takes cycle paths before busy roads, skips tunnels (a route may
pass under one up to `tunnels` m long), and gives a bridge its height:
straight from bank to bank, with a slight rise. Each point goes to the
nearest crossing of roads (of the biggest network, not of a lane that only
joins tracks), so a point need not lie exactly on its road. A climb that
ends at its top (`top`) stops at the highest point. On a road cut into a
cliff the heights take in the slope above and the sea below: `median` keeps
the road's, the median over so many metres. Where the map has a bridge only
in part, `over` names its two ends. The roads it may take
and what each costs are in its entry: `ROAD` prefers cycle paths and quiet
roads, `PASS` the main road over a pass.

`pack.py` keeps of the heights away from the route only those the app
draws there (every 20, 40 and 80 m), and far away the kinds of land in
squares of 40 and 80 m: a long climb's world is then some 40 % smaller,
and looks the same. Nothing lies below 0 m, near or far: below it the
heights have the floor of the sea, and errors of their own. Only in the
Netherlands does land lie lower, behind the dikes; its sea is lifted to
0 m. The piers and towers of a bridge are no houses. Each world stays under
about 0.85 MB.

`bake.py` keeps what lies within so many metres of the route (`HOUSES`,
`THINGS`, `TALL`, `ROADS`), measured from the road in metres, as far east
and west as north and south, also where a route crosses itself; `bake.js`,
the server's, all that its box holds. Where the
map has a building's parts with their heights (OSM's Simple 3D Buildings: a
church's tower, the Golden Gate's pylons), it keeps those parts (all of a
building kept, however far they reach: `parts_of`), and the building only
where they cover half of it or less (`with_parts`). A roof
the map does not give is left empty (`''`), for the app to choose.

## Baking in JavaScript (a prototype)

`bake.mjs` bakes a world with `web/js/engine/bake.js`, as the server does
for a rider's own route ([3D world](../docs/world3d.md), "A route of one's
own"; [the server](../docs/server.md), "Worlds of one's own"):

    node routes/bake.mjs nijmegen --out /tmp/nijmegen.bin       # bake.py's and pack.py's settings
    node routes/bake.mjs ride.gpx                               # → ride.bin, bake.js's defaults
    node routes/bake.mjs --pieces /tmp/ride ride.gpx            # in pieces of some 5 km, as the server

It needs Node only, and reads Overture's bytes from S3, 16 requests at
once. Without `--server` it makes the plans itself: once, the last 64 KB of
each of the types' files, where GeoParquet gives the box of the file, kept
in `ROUTES_DATA/overture/`; then only the footers of the files round the
route. With `--server` the plans and heights come from a Waaier server,
which answers only the process it started itself (a token in its
environment). `--pieces <dir>` takes a GPX file, or a route as `POST
/api/worlds` takes it (a file, or `-` for stdin), and writes `<dir>/<i>.bin`
and `index.json`, whole or not at all, with a line of JSON on stdout as it
goes; `--cache <dir>` keeps the parts it reads there, `--cache-mb` MB at
most (1024). Without `--out` one of our routes goes to `web/worlds/`.
`bake.py` and `pack.py` stay what makes the app's worlds.

Data: Overture Maps Foundation, release 2026-11-18 (© OpenStreetMap
contributors, ODbL; ESA WorldCover, CC BY 4.0). Heights: Terrarium tiles
(Mapzen, AWS Open Data; among others SRTM, GMTED and EU-DEM). Valhalla's
roads: © OpenStreetMap contributors, ODbL.
