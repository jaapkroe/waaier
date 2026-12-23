# Routes

The app's own routes, and the tools that make them and their 3D worlds.

| File | What it is |
|---|---|
| `routes.txt` | roads as Valhalla gave them, leg by leg: the shape and the heights (its head says how) |
| `<id>.gpx` | a route from a GPX file: made by `route.py`, or published by others (the NK 2026 lap) |
| `routes.mjs` | builds `web/routes.json` and `web/roads/` from both; each route's name, country (`land`), hint and smoothing are in its `NAMES` |
| `around.mjs` | what stands round a route, small, for the drawn road: `around` in `web/roads/<id>.json`, from its world ([the drawn road](../docs/world3d.md#the-drawn-road)) |
| `under.mjs` | where a route goes under a main road on level land, for its heights: the height map has the road on top |
| `route.py` | a route over the roads of Overture Maps, through the points in its `ROUTES`, as `<id>.gpx` |
| `worlds.mjs` | how each route's world is baked: how far round it, the zoom of its heights, its region, how far one sees, its signs |
| `bake.mjs` | a route's world, with `web/js/engine/bake.js` → `web/worlds/<id>.bin` ([the format](../docs/world3d.md)); also as the server bakes a rider's own route, in pieces |

## Making a route and its world

    python3 -m venv /tmp/v && /tmp/v/bin/pip install pyarrow shapely numpy pillow
    /tmp/v/bin/python routes/route.py ballon   # → routes/ballon.gpx, for a route over Overture's roads
    node routes/routes.mjs                     # → web/routes.json, web/roads/<id>.json
    make worlds IDS=ballon                     # → web/worlds/ballon.bin
    node routes/routes.mjs                     # again: the water, the road's surface, what stands round it and its dips come from the world

The worlds are not in git (`.gitignore`): a checkout has none until they are
made. `make worlds` bakes them all with Node, `IDS="alpe ballon"` some. It
reads Overture Maps from S3 and the heights as Terrarium tiles, and keeps
what it read in `ROUTES_DATA` (`routes/data/` when not set): the map's
parts in `parts/`, the tiles in `tiles/`. A world takes some 20 s, all
of them some 15 minutes; again, with what was read kept, less. A test of a
world not made skips it and says so; `routes.mjs` without a world keeps
what its `roads/<id>.json` has of it; `make image` stops without any.

`web/routes.json` is light, what the route choice shows of each route: its
name, hint, country, length, climbing, steepest 100 m, credit, its
heights at 61 points for the small profile and its road from above as a
small drawing (`sketch` in `web/js/engine/tiles.js`). Its road (the points every 10 m,
water, surface and what stands round it) is `web/roads/<id>.json`, which the app fetches when the
route is chosen.

`routes.mjs` checks each leg of `routes.txt` (its length,
where it ends and joins the next) and says what it found of every route:
its length, climbing, water and surface.

A new route needs:

- in `routes.mjs`, its entry in `NAMES`, and its legs in `routes.txt` or a GPX file;
- in `route.py`, for a route over Overture's roads, its points and the roads it may take;
- in `worlds.mjs`, how its world is baked (`make test` checks that every route has it);
- in `web/js/view/world3d.js`, its id among the routes that have a world (`WORLDS`);
- in `web/js/engine/looks.js`, its region in `REGIONS` and its country in
  `LANDS`, if they are not there yet: how its houses, trees and ground look,
  and how its country marks its roads and on which side one keeps;
  and the region's flat colours for the drawn road in `web/js/view/flat.js`.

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

`bake.js` keeps all that the world's box holds: the route and its margin
round it. Away from the route it keeps only the heights the app draws
there (every 20, 40 and 80 m), and far away the kinds of land in squares of
40 and 80 m: a long climb's world is then much smaller, and looks the
same. Nothing lies below 0 m, near or far: below it the heights have the
floor of the sea, and errors of their own. Only in the Netherlands does
land lie lower, behind the dikes; its sea is lifted to 0 m. The piers and
towers of a bridge are no houses. Where the map has a building's parts
with their heights (OSM's Simple 3D Buildings: a church's tower, the Golden
Gate's pylons), it keeps those parts, and the building only where they
cover half of it or less. A roof the map does not give is left empty
(`''`), for the app to choose.

`bake.mjs` also bakes as the server does for a rider's own route ([3D
world](../docs/world3d.md), "A route of one's own"; [the
server](../docs/server.md), "Worlds of one's own"):

    node routes/bake.mjs nijmegen --out /tmp/nijmegen.bin       # its settings in worlds.mjs
    node routes/bake.mjs ride.gpx                               # → ride.bin, bake.js's defaults
    node routes/bake.mjs --pieces /tmp/ride ride.gpx            # in pieces of some 5 km, as the server

It reads Overture's bytes from S3, 16 requests at once. Without `--server`
it makes the plans itself: once, the last 64 KB of each of the types'
files, where GeoParquet gives the box of the file, kept in
`ROUTES_DATA/overture/`; then only the footers of the files round the
route. With `--server` the plans and heights come from a Waaier server,
which answers only the process it started itself (a token in its
environment). `--pieces <dir>` takes a GPX file, or a route as `POST
/api/worlds` takes it (a file, or `-` for stdin), and writes `<dir>/<i>.bin`
and `index.json`, whole or not at all, with a line of JSON on stdout as it
goes; `--cache <dir>` keeps the parts it reads there, `--cache-mb` MB at
most (1024). Without `--out` one of our routes goes to `web/worlds/`.

Data: Overture Maps Foundation, release 2026-11-18 (© OpenStreetMap
contributors, ODbL; ESA WorldCover, CC BY 4.0). Heights: Terrarium tiles
(Mapzen, AWS Open Data; among others SRTM, GMTED and EU-DEM). Valhalla's
roads: © OpenStreetMap contributors, ODbL.
