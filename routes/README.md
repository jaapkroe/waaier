# Routes

The app's own routes, and the tools that make them and their 3D worlds.

| File | What it is |
|---|---|
| `<id>.json` | a route's entry: all there is to say of it ([below](#an-entry)) |
| `entry.mjs` | reads and checks an entry, for all that use one: it says which field is missing or wrong |
| `<id>.gpx` | its road: made by `route.py` |
| `routes.mjs` | builds `web/routes.json` and `web/roads/` from these |
| `around.mjs` | what stands round a route, small, for the drawn road: `around` in `web/roads/<id>.json`, from its world ([the drawn road](../docs/world3d.md#the-drawn-road)) |
| `streets.mjs` | the names of the streets a route rides, for the title over the profile: `around.streets` in `web/roads/<id>.json`, from Overture's roads ([streets](../docs/world3d.md#streets)) |
| `under.mjs` | where a route goes under a main road on level land, for its heights: the height map has the road on top |
| `route.py` | a route over the roads of Overture Maps, through the points of its entry, as `<id>.gpx` |
| `previews.mjs` | the picture of a route in the route choice → `web/previews/<id>.webp`: its world at the spot its entry names, without riders |
| `countries.mjs` | the outlines of the countries on the globe there → `web/countries.json`, from Natural Earth |
| `biomes.mjs` | what grows where on earth → `web/js/engine/biomes.js`, from RESOLVE's Ecoregions 2017 |
| `stretch.mjs` | where a stretch of a route lies on earth, by its metres, for `web/js/engine/stretches.js` |
| `bake.mjs` | a route's world, with `web/js/engine/bake.js` → `web/worlds/<id>.bin` ([the format](../docs/world3d.md)); also as the server bakes a rider's own route, in pieces |

## An entry

`routes/<id>.json` holds all of a route: one file for each, so that who works
on one does not meet who works on another. `<id>` is its name for the record
book and for whoever's plan names it: it stays while its road does.

- `name`, `land` (its country, ISO 3166-1), `hint` in Dutch, English, German
  and French and `kind` (one of `KINDS` in `web/js/engine/lands.js`): what the route choice shows;
- `mood`: what a ride on it is like, for its filter there: any of `MOODS` in
  `web/js/engine/lands.js`, or left out;
- `sky`: the `season`, `time` of day and `weather` (`web/js/engine/sky.js`) it is best known
  for, as of its race, or looks best in: a ride on it starts out with them;
- `view`: where its picture there is taken, in that sky: `at`, m along the route;
- `note`: which way it goes, for who reads the entry;
- `src` and `licence`: the credit the app shows with it, and on what terms its road is ours to use;
- `smooth`: over how many metres its heights are smoothed;
- `way`: how `route.py` finds its road ([below](#over-overtures-roads)); a route without it has its road from elsewhere;
- `world`: how its 3D world is baked. `margin`: how far round the route, m;
  `far`: whether it has the mountains round it
  (`ROUND` in `web/js/engine/bake.js`); `style`: its region (`REGIONS` in
  `web/js/engine/looks.js`); `fog`: how far one sees, m; `signs`: `bends` (the
  Alpe's numbered hairpins), `km` (a post every kilometre of a climb).

## Making a route and its world

    python3 -m venv /tmp/v && /tmp/v/bin/pip install pyarrow shapely numpy
    /tmp/v/bin/python routes/route.py freiburg # → routes/freiburg.gpx, for a route over Overture's roads
    node routes/routes.mjs freiburg            # → web/roads/freiburg.json and its line in web/routes.json; without a name all of them
    make worlds IDS=freiburg                   # → web/worlds/freiburg.bin
    node routes/routes.mjs freiburg            # again: the water, the road's surface and width, what stands round it and its dips come from the world

The worlds are not in git (`.gitignore`): a checkout has none until they are
made. `make worlds` bakes them all with Node, `IDS="huez ronde"` some. It
reads Overture Maps from S3 and the heights from Mapterhorn, and keeps
what it read in `ROUTES_DATA` (`routes/data/` when not set): the map's
parts in `parts/`, the heights in `heights/`. A world takes 10 to 25 s, all
of them some 15 minutes; again, with what was read kept, less. A test of a
world not made skips it and says so; `routes.mjs` without a world keeps
what its `roads/<id>.json` has of it; `make image` stops where a route has
none, and names it.

`web/routes.json` is light, what the route choice shows of each route: its
name, hint, kind, mood, sky, country, where it starts, whether it has a world, length, climbing,
steepest 100 m, credit, its heights at 61 points for the small profile, its
climbs, sprint and cobbles (`segs`: which, from and to in m) and its road from above as a small drawing (`sketch` in
`web/js/engine/tiles.js`). It is made, a line for each route by id: where two
branches both changed it, take either and run `routes.mjs` for the routes of
the other. Its road (the points every 10 m, water, surface, width and what stands
round it) is `web/roads/<id>.json`, which the app fetches when the route is
chosen.

`routes.mjs` says what it found of every route: its length, climbing, water
and surface.

It asks Overture for the names of the streets once, where the route's road is new
or no longer as its `roads/<id>.json` has it; to have them anew, take `streets`
out of that file. Without a network it says so, and leaves them out.

A new route needs:

- its entry, `<id>.json`, and its road, `<id>.gpx`;
- its picture: `make previews IDS=freiburg`, at the best view along it;
- in `web/js/engine/stretches.js`, what photos show of its road that the map
  does not say: lines, rails, red lanes, its surface, by place on earth;
  `node routes/stretch.mjs freiburg 1200 1800` gives the place of a stretch by its metres;
- in `web/js/engine/looks.js`, its region in `REGIONS` and its country in
  `LANDS`, if they are not there yet: how its houses, trees and ground look,
  and how its country marks its roads and on which side one keeps;
  and the region's flat colours for the drawn road in `web/js/view/flat.js`;
- in `web/js/engine/actors.js`, for a famous climb, how many come to watch (`FAME`);
- a look at what cannot be in its world, `node test/odd.mjs --routes freiburg`, and in
  `MOST` in `test/scenery.test.mjs` how much of that is left.

A route that goes, or whose road becomes another (its old times then no
longer compare): its entry, its GPX, `web/roads/<id>.json` and its line
in `web/routes.json` go, the new road gets an id of its own, and `WENT` in
`web/js/roads.js` gets the old id, with the name it had and the route in its
place (the one most like it, when none follows it). A ride alone, a group's
plan or a club that still names the old one then gets that, and the record
book keeps its times under the old name. `FIRST` there is the route of who
never chose one.

A world is made for the route as `roads/<id>.json` has it, point by point: when a
route changes, bake its world again.

### Over Overture's roads

An entry's `way` is what `route.py` needs: `bbox`, the box of roads it reads
(west, south, east, north), `via`, the points it goes through (north, east),
and which roads it may take and what a metre of each costs: `roads` names one
of its tables (`bike`; `road`, of those only the paved ones, cycle paths and
quiet roads first; `pass`, the main road over a pass), `costs` changes some of
them, or says all without `roads`.

It takes cycle paths before busy roads, and of a road in two halves the one
that goes its way (a metre against a one-way street costs `AGAINST` times
as much, or what `against` in its costs says), skips tunnels (a route may
pass under one up to `tunnels` m long), and gives a bridge its height:
straight from bank to bank, with a slight rise; a tunnel its own, straight.
What else it passes over or under, and the map does not tell of, is a step in
the ground, up and down again in a few metres: over that it goes straight too
(`steady` in `web/js/engine/profile.js`).
Each point goes to the nearest crossing of roads (of the biggest network,
not of a lane that only joins tracks), so a point need not lie exactly on
its road. A climb that ends at its top (`top`) stops at the highest point.
On a road cut into a cliff, and between trees and houses where no laser
measured the ground, the heights take in what is beside the road: `median`
keeps the road's, the median over so many metres, all along it or between two
places (`[700, place, place]`). Where the map has a bridge only in part,
`over` names its two ends, and how many m it rises between them where that is
not the slight rise of the others; there and back, where a route rides it
twice. So too for a street between towers, which the
heights have on top: straight, with a rise of 0, as all of the lap in Singapore.
`track` ends the route on the track of a velodrome, which is no road of the map's:
so many `laps` of two straights and a half circle of `round` m about each of its
two `ends`, to the left, from where the last of `via` comes to it.

`bake.js` keeps all that the world's box holds: the route and its margin
round it. Away from the route it keeps only the heights the app draws
there (every 20, 40 and 80 m), and far away the kinds of land in squares of
40 and 80 m: a long climb's world is then much smaller, and looks the
same. Nothing lies below 0 m, near or far: below it the heights have the
floor of the sea, and errors of their own. Only in the Netherlands and
Belgium does land lie lower, behind the dikes; their sea is lifted to 0 m. The piers and
towers of a bridge are no houses. Where the map has a building's parts
with their heights (OSM's Simple 3D Buildings: a church's tower, the Golden
Gate's pylons), it keeps those parts, and the building only where they
cover half of it or less. A roof the map does not give is left empty
(`''`), for the app to choose.

`bake.mjs` also bakes as the server does for a rider's own route ([3D
world](../docs/world3d.md), "A route of one's own"; [the
server](../docs/server.md), "Worlds of one's own"):

    node routes/bake.mjs groesbeek --out /tmp/groesbeek.bin     # its settings in groesbeek.json
    node routes/bake.mjs ride.gpx                               # → ride.bin, bake.js's defaults
    node routes/bake.mjs --pieces /tmp/ride ride.gpx            # in pieces of some 5 km, as the server

It reads Overture's bytes from S3, 16 requests at once. Without `--server`
it makes the plans itself: once, the last 64 KB of each of the types'
files, where GeoParquet gives the box of the file, kept in
`ROUTES_DATA/overture/`; then only the footers of the files round the
route. With `--server` the plans and heights come from an Indoor Tourist server,
which answers only the process it started itself (a token in its
environment). `--pieces <dir>` takes a GPX file, or a route as `POST
/api/worlds` takes it (a file, or `-` for stdin), and writes `<dir>/<i>.bin`
and `index.json`, whole or not at all, with a line of JSON on stdout as it
goes; `--cache <dir>` keeps the parts it reads there, `--cache-mb` MB at
most (1024). Without `--out` one of our routes goes to `web/worlds/`.

Data: Overture Maps Foundation, the newest release that has been out a week, as
S3 keeps each for 60 days (`release` in `bake.mjs`; © OpenStreetMap
contributors, ODbL; ESA WorldCover, CC BY 4.0). Heights:
[Mapterhorn](https://mapterhorn.com), the national surveys of many countries, most by laser, and elsewhere
Copernicus GLO-30, which has the treetops and the roofs too; [whose they
are](https://mapterhorn.com/attribution).
