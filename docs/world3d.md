# The 3D world

Every route in 3D, from its real surroundings: the ground, the road, the
houses of the villages and towns, trees where the land has woods, water and
bridges. The Alpe d’Huez has its 21 hairpins with their signs, the Ballon
d’Alsace and the other long climbs a post every kilometre. It is on unless
you choose otherwise, at the normal detail. *Settings → View → World* (and
*Weather and view* with the route) has 2D (the drawn road), 3D or street
view (photos of the road, and this world where there are none), *Detail*
and the [resource meter](#the-resource-meter), off unless chosen, which
measures what it costs: before a ride, and on the way (the button top
right, or tap your own name). It is drawn in the [season, light and
weather](#the-season-the-light-and-the-weather) of the ride.

It has three levels of detail (*Settings → View → Detail*, in 3D):

| | Low | Normal (default) | High |
|---|---|---|---|
| Houses | the 3000 nearest the route, boxes with their roofs | the 6000 nearest; and windows, doors, shop fronts within 220 m | the 12,000 nearest; within 450 m; dormers, chimneys, solar panels |
| Other roads, streams | within 400 m | within 600 m | within 1200 m |
| Things of the map | towers, wind turbines, churches | and benches, lamps, bus stops, statues within 150 m | within 280 m; bins, bollards, bike racks, gates |
| Fences, hedges, wires | — | within 450 m | within 800 m |
| Trees | cones, out to 900 m | eight kinds, full within 200 m, out to 1000 m | full within 330 m, out to 1300 m; more bushes |

Higher costs more: on the Cauberg some 220 000, 420 000 and 540 000
triangles in the picture; building Nijmegen 0.9, 1.2 and 1.4 s on a
computer.

| Route | Region | Signs | World |
|---|---|---|---|
| Alpe d’Huez | `alps` | hairpins, km | 0.85 MB |
| Ballon d’Alsace | `vosges` | km | 0.70 MB |
| Oosterscheldekering | `coast` | | 0.17 MB |
| Zevenheuvelenweg, NK 2026, Sint Jansberg, Posbank | `nl` | | 0.16–0.45 MB |
| Nijmegen, twee bruggen | `nl` | | 0.40 MB |
| Cauberg en Sibbe | `marl` | | 0.22 MB |
| Kwaremont en Paterberg, Trouée d’Arenberg | `flemish` | | 0.15 MB |
| Mur de Huy | `meuse` | | 0.21 MB |
| Mont Ventoux | `med` | km | 0.85 MB |
| Angliru | `asturias` | km | 0.44 MB |
| Sa Calobra | `mallorca` | km | 0.25 MB |
| Monte Sante Marie | `med` | | 0.28 MB |
| Passo dello Stelvio, Furkapass, Großglockner | `tyrol` | km | 0.42–0.53 MB |
| Vršič, Kitzbüheler Horn, Schauinsland | `tyrol` | km | 0.35–0.57 MB |
| Bled | `tyrol` | | 0.28 MB |
| Lavaux | `vosges` | | 0.34 MB |
| Bernkastel-Kues | `mosel` | | 0.40 MB |
| Alto de Patios | `andes` | km | 0.44 MB |
| Vista Chinesa | `rio` | km | 0.28 MB |
| Mur de Kigali | `rwanda` | | 0.37 MB |
| Chapman’s Peak | `cape` | | 0.30 MB |
| Fuji Azami Line | `japan` | km | 0.44 MB |
| Japan Cup | `japan` | | 0.31 MB |
| Willunga Hill | `dry` | | 0.29 MB |
| Hawk Hill | `california` | | 0.20 MB |
| Crown Range | `otago` | km | 0.45 MB |
| Mont Royal | `america` | | 0.51 MB |

### Region and country

How a world looks comes from two tables in `web/js/engine/looks.js`, which
the build, the houses and the town signs all read; no code asks which place
it is in. Each entry says which photos of the route (the comparison with
Mapillary's, not in git) its values rest on, and where none showed it.

- **The region** (`REGIONS`, the world's `style`, chosen per route in
  `routes/pack.py`'s `PLACES`): what the land and its builders make. The
  colours of walls and roofs, the road, the verge, setts and gravel; whether
  it is a hill land (grey paths, a wall or rail where the land falls away,
  the cuts and banks of the road); for a house of which the map has no
  height, how many floors (a mix: in Kigali mostly one, in Montréal three),
  and for a roof the map does not give, its shape (a mix: hipped in Kigali,
  flat in Montréal; flat everywhere on 300 m² or more, and on garages,
  carports and roofs on posts); the pitch of every pitched roof and how far its eaves
  reach; upper floors of wood over the render (Tyrol); window frames,
  doors, shutters, balconies and half-timbering; brick farms, solar panels,
  garden walls, fences and churches (none in Japan); the colours of the
  land's classes where they differ, the trees that grow on each class and
  above which height, the mapped trees' kinds, and pollard willows along
  the ditches. The map has a height for 15 % of the houses and a roof shape
  for 1 %, so the region decides most of them.
- **The country** (`LANDS`, the route's `land` in `routes.json`): what the
  rules of its roads make. The line down the middle (its colour, single or
  double, solid or dashed and how), the edge lines' colour, a low stone wall
  or a steel guard rail (of its colour) where the land falls away beside a
  mountain road, posts every 50 m beside a road with edge lines outside
  town (delineators, snow poles), lamps, the town sign, kerbs and poles with
  wires along the road in town, masts over a railway, the bus stop's sign,
  and which side one keeps (`lands.js`'s `keepsLeft` reads it).

A road of setts or cobbles (`paving_stones`) or of gravel has the colour of
its place and no lines (the route's own road where `roads/<id>.json` says so,
below).

<img src="screenshots/alpe-3d-bocht.jpg" width="300" alt="Towards hairpin 20 of the Alpe d’Huez in 3D: its sign, the wall and the trees"> <img src="screenshots/alpe-3d-haarspeld.jpg" width="300" alt="Above hairpin 16: the road climbs on behind a low wall, the valley beside it">

In headless Chromium with software rendering (no GPU), at 1.5 pixels per CSS pixel.

Only drawing, never working out, happens while riding. The world is built
once, by a worker, at the start (a route too spread for one world, a piece
at a time, ahead of the rider: [A world in pieces](#a-world-in-pieces)). After that it is
triangles on the GPU, and each frame only says where the camera is.

## From the map to the app

    route.py  Overture's roads → routes/<id>.gpx, for a route over them
    bake.py   OpenStreetMap (Overture), ESA WorldCover, Terrarium heights → data/<id>/
    pack.py   data/<id>/ → web/worlds/<id>.bin (0.8 MB for the Alpe), not in git: make worlds
    bake.mjs  bake.py and pack.py in one, in JavaScript: the server's bake of a rider's own route (below)

All are in `routes/` ([how](../routes/README.md)).

`<id>.bin` is gzip with the following inside:

- a little-endian u32 with the length of the header;
- the header, as JSON;
- the grids, each at its offset and 4-byte aligned.

The grids:

- **near:** heights every 10 m, as decimetres above `base`. Each value is the
  step from the one to its left; the first of a row is the step from the first
  of the row above. The steps are u16 that wrap round.
- **cls:** the kind of land every 5 m, one byte each.
- **far:** heights every 200 m round it, packed as near.

Away from the route the app draws the ground in cells of 20, 40 and 80 m
(see *Tiles* below). For the worlds of the routes abroad `pack.py` keeps
there only the heights it draws (from 450, 950 and 2050 m off the route),
to 0.4, 1.6 and 6.4 m, and straight between them; beyond 1350 and 2050 m
the kinds of land in squares of 40 and 80 m. It draws the same, and the
steps between two kept heights are all alike, which gzip makes little of:
Mont Ventoux is 0.84 MB instead of 1.5.

Sample (i, j) of a grid lies at x0 + (i + ½)·cell east and y1 − (j + ½)·cell
north of (lat0, lon0). The header also has the houses, the trees on the map,
the roads, the route's own among them (and which of their parts are a
bridge), the class and surface of the route's own road at each of its points (`own`, see
[the road's surface](#the-roads-surface)), the country (`land`), the
region (`style`), the signs (`bends km`), how far one sees, and the credit shown
under the world. And what else the map has near the road:

- `points`: wind turbines (with their hub's height), towers, masts,
  statues and monuments, crosses, fountains, benches, lamps, bus stops,
  traffic lights, bins, bollards;
- `lines`: power lines and their poles, lifts, hedges, walls, fences,
  guard rails, city walls;
- `streams` (streams, ditches, drains, canals) and `rails` (with their
  bridges);
- `parts`: the parts of a building, each from its foot to its top, with
  their roofs and colours (a church's tower, its spire, the Golden Gate's
  pylons; see *Parts of buildings*). A building whose parts cover most of
  it is drawn as those parts and is no house;
- `pois`: cafés, shops, churches and monuments by name;
- `towns`: the names of the places round it, for their signs.

A house carries what the map knows of it: its height (marked where it is
measured), its roof's shape (empty where the map has none), the colour
and material of its walls and roof, its use (shop, café, church, farm).
What lies near the route is measured from the road in metres: houses
within 450 m, towers, masts and lifts within 1500 m, as far as the world
reaches (its margin round the route, `ROUTES` in `routes/bake.py`: 900 m
round the routes in the Low Countries, Arenberg and Montréal, 1000–1200 m
round a few more). A building's parts are kept with it, however far they reach.
The server's bake of a rider's own route (`bake.js`) keeps all that its
box holds, 1 km round the route at least (`defaults`): a world, with the
other roads, junctions and towns round it, not a road with what stands
beside it. A round of 5 × 5 km south of Nijmegen: in its box of 5.6 km
5054 roads and 15,600 houses, 779 kB, drawn in 1.1 million triangles at the
normal detail; within 600 m and 450 m of it were 1939 roads and 4847
houses, 360 kB.

The land is one of 19 classes (with cemeteries, sports pitches and vineyards). Heath is only where the map says heath:
shrubs seen from space (ESA WorldCover) are scrub, hedges and young wood.

### Overture in JavaScript

Three readers in `web/js/engine/` read Overture Maps as `bake.py` reads it,
in plain JavaScript: `parquet.js` reads its Parquet files by byte range,
`zstd.js` decompresses their pages (Zstandard) and `wkb.js` reads their
geometries. The comment at the top of each file says what it reads.

A bake reads no footer: the server does ([the server](server.md), "Worlds
of one's own"). Its plan of one of Overture's types and a box names the
row groups that may hold rows in the box, as `bake.py` picks them, and
where their columns lie; `fromPlan` in `parquet.js` makes the files of a
plan, whose row groups `readRows` reads.

Their tests read small files made by `test/data/make.py` and
`test/zstd.py`.

### A route of one's own

A prototype: the server bakes the world of a rider's own route
([the server](server.md), "Worlds of one's own"), with
`web/js/engine/bake.js` under Node (`routes/bake.mjs`). `bake.js` does what
`bake.py` and `pack.py` do, in plain JavaScript without a DOM, and gives
the world as `pack.py` writes it, for `scenery.js` as it is. Overture comes
as the server's plans and the bytes from S3, the heights as Terrarium PNGs,
which `png.js` decodes with the platform's own inflate. `bake.py` and
`pack.py` still make the worlds of the app's own routes.

**Whole, or in pieces.** A route whose world fits in one, a box of 20 ×
20 km with its margin (`SIDE` in `bake.js`), is baked whole, as one piece,
however often it rides the same roads: 15 laps of 10.7 km through
Nijmegen are one world of 5.3 × 5.3 km, 360 kB, baked in 3 s once the
map's bytes were kept. A route spread wider is baked in pieces of some 5 km
along it (the metres from point to point, as `meters` in `route.js`), one
after the other, each a world of its own: the box round its stretch of the route and
its margin, never one box round the whole route. All pieces have one
frame, the route's first point (`lat0`, `lon0`), so that each lies where
the road and the others lie, and the edges of its grids on the 160 m of the
app's tiles (*Tiles* below), so that where two meet their samples, coarse
bands and tiles are the same, and so is their ground. Its far ground
(where the route has one) is 25 km round its own stretch, its samples on a
lattice of 200 m of the frame: where two pieces' far grounds overlap, they
are the same. Its header also has `piece: {from, to, at, margin}`: the
metres along the route it covers, the number of its first point in the
route (its `own` begins there), and its margin. The settings (`defaults`)
are of the whole route; the country and region of each piece are of the
land under it. Where two pieces meet, both have the ground and what stands
near the road there.

**Bounded memory.** What a bake holds does not grow with the route's
length: a box of 20 × 20 km at most.

- It reads each type once per piece, a row group at a time, the next ones
  fetched meanwhile (8 at most, 24 MB of them compressed); of each row the
  box first, the other columns only of rows in the box, and a page of a
  column none of whose rows is in it is not even decompressed
  (`readRows`'s `where`).
- The ground is painted as the rows come: a cell takes an area of a type
  where it is no bigger than the one it has of that type, which is what
  painting them biggest first leaves. What it holds of the ground is a few
  arrays of as many values as the box has cells (16 million at most).
- Of the rest it keeps all that lies in the box: what it holds grows with
  how much the map has there, and no further than 20 × 20 km of it.

It does as `bake.py`, with `geom.js` for what shapely and Pillow do there:
a polygon is filled pixel for pixel as Pillow fills it, an outline
simplified as GEOS simplifies it, a house's rectangle the least one round
it. Where it differs from `bake.py`:

- `bake.py` clips each polygon to the world's box first, in degrees. GEOS
  then gives a hole that touches the outer ring, or crosses the box's
  edge, as part of the outer ring, and Pillow fills its edge, which as a
  hole stays unfilled: Nijmegen has 204 of its 755,505 cells of land
  otherwise, the Alpe 236 of 3.2 million.
- Where two rectangles round a house have the same area, which one GEOS
  takes depends on its rounding: of Nijmegen's 7021 houses 31 stand
  elsewhere, all but two by less than 0.5 m.
- Whether building parts cover more than half a building is counted on a
  grid of points over it, not measured as an area.
- A place as near to two buildings (inside both) goes to the one read
  first; shapely's tree may give it to the other (one café at Kitzbüheler
  Horn).
- Its coarse heights are kept to a multiple of 0.4, 1.6 and 6.4 m from
  0 m, `pack.py`'s from the lowest of the world: so the pieces of a route
  keep the same.
- In a coarse world, how far a sample lies from the route is measured;
  `pack.py` draws the route as a thick line: of Kitzbüheler Horn's
  348,195 heights 2223 differ, all within 20 m of where a coarser band
  begins.

For a route of one's own `defaults` in `bake.js` chooses the settings, and
the country and region come from the map: the country of Overture's
division points nearest the route, within 25 km of its box (`LANDS`: a
piece over a mountain can have none in its own), the region from `styleOf`
in `looks.js`.

### Worlds from the server

A prototype. Where the server bakes (`worlds` in `/api/config`; [the
server](server.md)), the world of a route of one's own is baked as soon as
the route is chosen, for who chooses it: alone, or the host. No button: the
app sends the route's points and name (`POST /api/worlds`) when a GPX file
is loaded, and when the plan of a ride shows a route whose world the server
does not have. Under the route a bar says how far it is: *Bezig met de
route bouwen: deel 3/41* (*Building the route: part 3/41*), or that it
waits in the queue and as which; the state is asked every 2 s while it is
being made (`stateNow` in `worlds.js`). Done, a line says *Route klaar*, and
small under it the numbers of the bake as the server measured them: the
time in all, the MB it fetched, its CPU time and its most memory, the
pieces and the world's size. Refused (too many from this address of late,
or too many waiting) or failed, one line says so; refused, it is asked
again once the server's `Retry-After` has passed, while the plan shows it.
Loading the same route again finds the same world. Nobody removes a world:
the server lets it go after a while (`WORLD_DAYS`).

A GPX file without heights, which `route.js` makes flat, gets them from
the server: the answer to the POST has the height of each point, and the
app gives them to the route (`withMapHeights` in `route.js`) before it
shows it or sends it to the group. They are the height map's, the bake's
Terrarium tiles, and a height map has the ground: over a bridge the water,
in a tunnel the hill. So the server draws them straight over each bridge
and through each tunnel of Overture's roads that the route rides, as
`route.py` draws the app's own routes: from the point before to the point
after, over a bridge with a gentle rise in the middle (`profile.js`, run
as `routes/bake.mjs --profile`; [the server](server.md), "Worlds of one's
own"). What is left of the ground, a dike crossed, a cutting, a bridge the
map does not have, the app takes out: the median over 400 m, which takes
out what is narrower than about 200 m and leaves a climb as it is, then
smoothed as a file's. Measured on the app's 35 routes, the climbing of the
map's heights at their points against their own: smoothed only, 14 % too
much on average (24 % on the flat ones, Nijmegen 76 m against 62); with the
median, 0 % on average, but Hawk Hill 369 m against 195, the sea under the
Golden Gate; with the bridges and tunnels straight too, Hawk Hill 202 m and
3 % too little on average (5 % on the flat ones), within 9 % for half the
flat ones and 0 % for half the mountains (the Ventoux 1576 m against 1571).
Five changed: Hawk Hill, Nijmegen (59 m to 49), the Mosel (74 to 70), Bled
(64 to 63) and Chapman's Peak (206 to 205). Over Nijmegen's two bridges
the water counted 10 m of climbing; straight over them it has what its
own heights have through the same median and smoothing (48 m), whose loss
of small rises the water hid. The route is chosen only once it has them, so nobody
starts on it flat while they come (`heightsOf` in the lobby, for a file and
for a kept route picked again); without them within 20 s, or where the
server builds no worlds, it is ridden flat, and a line says so. The key does
not count the heights, so it stays the same; the bake bakes with them too,
so a mountain route from such a file gets its far ground (`defaults`).

A world is known by its route's key: the SHA-256 of the JSON of the route's
points, `[[lat, lon], …]`, each rounded to 6 decimals and written as
JavaScript writes a number (`web/js/worlds.js`). The server works it out
itself from the points it gets, so whoever rides the route finds the same
world: a rider in a group whose host chose a GPX route works it out from
the route the server passed on, asks for the world every 10 s at most,
every 2 s while it is being made (`served`), and rides in 3D as its pieces
come, as the host does; until then on the drawn road.
`crypto.subtle` gives the hash only on https (or localhost).

### A world in pieces

The server bakes the world of a route too spread for one in pieces of a
few km of route each, all in one frame (the route's first point as
origin), each its own grids round its own stretch; its index says from
where to where along the route each one goes, and its first point (`at`),
where `pieces` in `worlds.js` begins it on the app's own measure. The ride
builds them as the rider goes (`go(d)` in `world3d.js`, each frame, with
`heldAt` in `scenery.js`): the piece under the rider first, and where the
route came by here before (a lap after a lap, out and back) that is the
piece of the first time, whose world is drawn there, with the piece of the
road ridden now if it is another; then the one the rider comes into next,
that of 1 km on (at a lap's end the first lap's start), else the next one
(back from the end of a road: the one before); then the one behind, that
of 1 km back, else the one before, where it is not there yet (a loop's
start, a jump), as the camera may look back at it; any other is let go,
its buffers off the GPU. One piece is built at a time, in a scenery worker
of its own that ends when it is done. So the ride holds three pieces'
meshes at most where it rides no road again, four where it does, and one
build's memory in a worker, however long the route. Under a
piece not built yet (a jump ahead, a slow phone) the drawn road shows, with
the bar of how far it is, until it is. A world of one piece, as all of ours,
is built once at the start, as before.

A world of one piece is there once it is baked whole; until then the
drawn road shows. The Ventoux from Bédoin as a GPX without heights (21.5
km, one world of 14 × 10 km), on a server of 4 cores that had read
Overture's footers but kept none of the map's bytes there: its heights
1.9 s after the file, the world 8 s later (6 s of CPU, 56 MB from S3, at
most 283 MB, 776 kB).

A world in pieces the ride need not wait for. While the server bakes, its
index lists all the pieces it will bake, from the route's start on, those
baked with their file (`pieces` in `worlds.js` gives one not baked yet no
url), and each piece can be had as soon as it is baked. The ride takes the
list anew as it grows and builds a piece once it is baked; under one that
is not, the drawn road shows (`waiting` in `world3d.js`), with a slim bar
over the picture in the lobby's words until the bake is done, over none of
the race, the tiles and the buttons (`measure` in `ride.js`); while the bar
of the 3D build shows, that one alone. The Ventoux from Bédoin as a GPX
without heights, cut in 4 pieces to measure them, Start pressed as soon as
it was loaded, on a Pixel 7's screen: in the lobby 0.1 s after the file
with 1609 m of climbing, 3D 2.2 s after Start with 2 of its 4 pieces baked,
the bake 6 s, the map's bytes kept on the server from before; on a server
that had none (Overture's footers read first): 1.1 s, 20 s and 25 s. The
resource meter says which pieces are there. A loop of 203 km through the
towns of the Randstad, its 41 pieces baked by the server, ridden in jumps
of 1 km on a Pixel 7's screen (Chromium, software rendering): each jump
came into a piece built already, the page's heap 15 to 43 MB after a
collection and all of Chromium 720 to 820 MB all the way.

The pieces' grids overlap, and each draws only its own (`build`'s `span`):
our road from its start to its end, and what lies nearer its own stretch of
the route than any other: `nearestD` gives the d of the route's point
nearest a place (the first of those as near; within 1.2 km of the route
every point counts, beyond it one every 200 m), and where the route came
by that point before, within 15 m after more than 40 m of other road
(`firstTime`), the d of the first time: what lies by a road ridden again
is the first time's piece's, as that road is. The same in every piece. So
no house, tree, sign or side road is drawn twice or left out, and what
lies round a road ridden again is in a piece the ride holds there. The ground
goes in squares: a piece draws each square with a corner of its own, so on
the line between two pieces both draw a row, and no gap shows. Its road is
laid along the whole route, so it meets the next piece's exactly and a road
ridden twice is drawn once; its `own` (the route's own road at each point)
begins at its start. Kwaremont's world (322,000 triangles, 0.6 s) built as
two halves of it takes 0.8 s a half, as each still works through the whole
world's grids; the ground on the line between them is 0.2% more.

**The far ground of pieces.** Where a route has far ground, a piece draws
its near ground out to its margin from the route (and as above only its
own), and its far ground all round, 25 km. The ride draws the far ground
of the piece under the rider alone (`world3d.js`): so the mountains beyond
the pieces it holds stay in sight, as in a world of one piece. It lies 25 m
lower under the near ground of the pieces drawn with it, the one before and
the one after (`build`'s `held`), but for the last 100 m of it, as a world
of one piece has it under all its near grid; elsewhere at its own height.
Into the next piece the far ground is that piece's: where the two overlap
the same, but lower under the piece after it and no longer under the one
let go. Under a piece held but not built yet it is a dent, until that is
baked and built: seconds, but behind a loop's start, while its world is
baked, until its last piece is. The Ventoux cut in four pieces: from Bédoin its top shows as in its own world; each piece drew only the far ground
nearest its own stretch before, and from there no top was drawn.

## Building it (`web/js/engine/scenery.js`, in a worker)

**The road.** The route's points lie 10 m apart, each rounded to 1e-5° in
`roads/<id>.json`: up to half a metre off the map. A curve through them all
wobbles, most on a long straight like a bridge. So the line is thinned
first (Douglas–Peucker: no point of it more than 1.2 m off), and its
corners rounded (a circle that cuts them by 2 m at most, but of a radius of
8 m at least, or less only where the legs are short): straight stays
straight, a hairpin is a curve, and a road that turns at a junction does
not fold over itself on its inside, as it did with a radius of 2 m. The
route's distance is carried over to it (each point of the route to where it
lies on the line), so the camera and the riders ride the same line. A part
ridden twice (out and back) is moved onto the first time it is ridden;
where a lap comes onto a road drawn before, or leaves it, at an angle, the
part of it on that road is only asphalt, a hand under it: else the edge
lines of both cross each other where laps part. A
section is cut every 2.5 m in bends, and up to 20 m apart where the road
runs straight and even (no point more than 3 cm off). Each section has:

- the asphalt, as wide as its kind of road (3 m to 7 m; a cycle path red in
  the Netherlands), with verges, and edge lines on the bigger roads;
- the line down the middle as the country paints it (a dash of 3 m in
  every 12 in the Netherlands, two solid yellow lines in the US), and on a
  cycle or foot path white dashes in every country;
- in the mountains, where the land falls away beside a road with edge
  lines, its country's low stone wall or guard rail, but not on the inside
  of a hairpin; a lane over the meadows has neither;
- on a bridge, in every place, the deck's edge 1.1 m of concrete straight
  down, and a parapet each side. A bridge is where the road runs 3 m or more over the
  land, or over water, for 20 m or more, and over water somewhere on the
  way. Under it the land is not filled up to the road (that made the
  Waalbrug a dike): a pier stands every 40 m. Where another road of the map
  lies on the same bridge beside ours (the cars on the Waalbrug and De
  Oversteek), the deck is as wide as both, with a steel rail between. Over 250 m or more of river
  (not the sea) there is a steel arch: at most 290 m long and a sixth of
  that high, a rib beside our road and one beyond the roadway of the
  bridge, with hangers and braces (the Waalbrug and De Oversteek). A road
  beside ours on the same bridge (the cars on the Waalbrug) lies at our
  height; another bridge goes straight from end to end.
- a bank under each edge, down to the ground where the land falls away: out
  at 1 in 1, in the colour of the land; where another leg of the road comes
  first, it ends there, steeper, as a stone wall. Without it, the leg above
  a hairpin hangs in the air over the ground kept under the leg below (see
  3 below), and from below you see its underside. Between two legs side by
  side at the same height (out and back), there is none.

Where the road is ridden a second time (out and back, or a lap's end on its
start), it is drawn once, and ridden at the height it has the first time
(`engine/route.js`, `oneHeight`): a file's heights, or a map's, differ by
the lap where they were measured, by up to 6 m on a town's round of 15 laps
(a GPX of Nijmegen: 12 km of its later laps more than 1 m above or under the
road drawn; after it none more than 0.42 m). What a stretch of road of its
own is then off where it joins such a road, or leaves it, is spread evenly
along it; so a lap ends at the height it starts, without a step across the
line. A lap's road runs on to its very end, into its start: the last section
is not 2.5 m but what is left.

**The ground.**

1. The height map and the route's heights differ by up to 25 m over whole
   stretches. So the land, and the water on it, is moved to the road's
   height near the road: a weighted mean of the differences, every 25 m of
   road, on a 50 m grid of the world's frame (the same in every piece of a
   long route's). The move is complete up to 100 m from the road and fades
   out by 300 m.
2. Cut and fill: flat at the road's height up to 8 m from it, the land itself
   from 40 m. Under the road it is 20 cm lower.
3. The ground never stands up through the road. In a hairpin, the ground
   between the two legs follows the nearer one. So within a cell of any leg,
   it stays under that leg too. And the ground is drawn straight between its
   samples, 10 m apart: one up the bank of a cutting would lift the grass
   through the road's edge. So each sample of a square the road crosses
   stays a hand under the road.
4. Water keeps its own height, and lies flat: each cell of it as low as the
   lowest water within 150 m. A height map can be older than its water (the
   Spiegelwaal at Lent was dug since), and a cell on the shore can have the
   land's height: else the water stands up its banks in steps, or on a
   slope.

**Tiles.** The ground is cut into tiles of 160 m. A tile is fine or coarse
by how near the road it comes:

| Distance to the road | Cell |
|---|---|
| under 200 m | 10 m |
| under 700 m | 20 m |
| under 1800 m | 40 m |
| further | 80 m |

Where a tile meets a tile of another cell size, it hangs a skirt, so no gap
shows. The far ground goes on round it at 200 m.

**Colour.** The light is baked into the colours, so no light is worked out
per frame. Each corner gets:

- the colour of its land, mixed over its cell; past the map of the land,
  the sea where the ground lies at 0 m, else wood, or meadow up high;
- rock where it is steep, and on the bank of a few metres over a mountain
  road with edge lines (the road was cut into the slope);
- snow over the snow line, and the light of the sun where it stands, both
  as in [the season, the light and the
  weather](#the-season-the-light-and-the-weather).

**Houses.** From the map, which can lie a few metres off the route's line.
A house that stands into the road, or within 1 m of its verge, is moved
straight off it, and again where that brings it into another bit of the
road (round a bend), if that is 4 m in all or less; else it is left out.
On the Alpe that moves 29 of some 1200 and leaves out 3; in Nijmegen 4
and 3 of 7000. A house under a bridge, its roof more than 2 m below the
deck, is in no one's way (Fort Point under the Golden Gate).
A building out in the water, or a works building by it (the piers of the
Oosterscheldekering), is concrete with a flat top.

**Parts of buildings.** Where the map has a building in parts (`parts`:
the towers of the Golden Gate, some 22 parts each from the water to
225 m; the Topshuis on the Oosterscheldekering; the Stevenskerk's tower; a
few houses), each part is its outline raised from its lower height to its
upper, in the map's colours, else the place's, without windows. Its roof:
gabled or hipped on four corners, a pyramid on any other outline and a low
one for a dome or an onion, else flat. A part that stands off the ground
is closed below. The parts that touch are one building and stand
together, off the road as a house is, but with only the road and 0.3 m
beside it kept clear: a path can squeeze past one, as on the Golden Gate
round a leg of each tower (which moves each tower 2 to 3 m). A part 4 m or
more over the road, a beam across it, is in no one's way. Where our road
crosses a bridge through a building's parts, a slab 3 m thick or less from
level with the road to 15 m over it is the bridge's deck as the map has it
(the Golden Gate's at 73 m, 11 m over our path, between and round the legs
of its towers): the road draws that deck, so the slab is left out. A
building whose parts cover most of it is not among the houses (the bake
leaves it out), so it is not drawn twice. Fourteen worlds have parts, 202 in all; the Golden Gate's cost some 1,650
triangles, and in Zeeland and near Groesbeek the plain parts cost fewer
than the houses with windows they replace.

**What a house looks like** (`web/js/engine/things.js`). Its walls and roof
in the colour or material the map gives, else the place's: brick in the
Netherlands and Flanders (farms too, and farms in the Vosges), marl in
Limburg, stone along the Meuse, render and slate in the mountains, ochre
and terracotta in the south. Its roof gabled, hipped, a pyramid, a lean-to
or flat, with eaves; a footprint that is no rectangle has its own outline,
flat on top.
Near the road (see the levels above):

- windows on each floor of each wall, as many as fit, with white frames in
  the Netherlands and Flanders, shutters in the Vosges, the Alps and the
  south, a wooden balcony on an Alpine or Tyrolean house;
- on the Moselle, most houses of two floors or more half-timbered: dark
  beams along each floor, a post every 1.5 m and a brace at each end;
- a door on the side that faces the street, in a colour of the place;
  a barn door in a farm, a garage door in a garage;
- a shop, a café or a hotel: a glass front, a name board, an awning, and
  for a café a terrace with parasols where there is room in front of it;
- a church: a nave with a steep roof, and at its west end a tower with a
  spire or a saddle roof, in slate or copper, a clock and a cross, tall
  windows; a chapel has a little turret on its ridge (in Japan a shrine or
  a temple is a house of its own);
- a windmill with its sails;
- at the high detail: dormers, a chimney, solar panels on the south side
  of a roof in the Netherlands.

**Things of the map.** Where the map has them, not on the road and not on
a roof: wind turbines as tall as mapped, facing the south-west wind; water
towers, bell towers, lighthouses, masts; monuments and statues; crosses
and shrines by the road; fountains, benches, bus shelters, traffic lights,
lamps. A crossing on our road is a zebra; the line down the middle stops
2.5 m either side of it.

**Lines.** Power lines on lattice pylons, a minor one on poles in its
country's colour (`wires` in `LANDS`; wood where it gives none), each
where the map has its points, and none in the road; their wires hang 3 %
of the span. A lift has its masts and its cable. Hedges, walls, fences and
guard rails follow the map. Near the road a vineyard has its vines, rows
2.5 m apart down the slope, out to 80 m (150 m at the high detail). A
stream or ditch has its banks and water, a railway its ballast, rails and,
where its country has them (`masts` in `LANDS`), the masts of its wires; a
railway bridge over our
road keeps 4 m clear under it. In town there is a lamp every 32 m where
the map has none, and on a bridge every 36 m each side.

**Town signs.** Where the road comes into a built-up place (most of the
land round it town, and houses), a sign on the verge of the side the riders
keep to (see *Drawing it*) with the name of the nearest place of the map,
as the country (`land` in the header) signs it: white on blue in the
Netherlands and Switzerland, black on white with a red rim in France and
Belgium (capitals in France), black on yellow in Germany, black on white
elsewhere. Not twice for the same place within 2.5 km.

**Other roads.** On the ground, or at their deck, each a band with mitred
corners, 2 m apart near our road and 6 m further, one piece where it runs
straight and even (no point more than 3 cm off). The map's roads that the
route rides are among them: where one runs along ours (its middle on ours,
the same way; or a road of the class ours has there, the same way, over it,
such as the ring of a roundabout the route cuts inside) it is ours and not
drawn, nor a piece of it under 20 m between two such stretches, or to its
end near ours (the corner of the map's that ours cuts where it turns). The
rider's line stays the road: on the map's within a metre or two, and not
every route is made from a map. One beside ours is narrowed on our side so
the two never overlap; two beside each other (the halves of a dual
carriageway, a cycle path along a road) each give up half of how far they
would lie over each other. Not on the water but on a bridge. Within 150 m
of ours (`LINES`; further they are thinner than a pixel) each has the lines
its class has on ours: edge lines, not on a side narrowed, and the line
down the middle, whole or in dashes.

**Junctions** (`engine/junction.js`). Where a road meets ours (it ends on
ours, leaves ours where it ran along it, its own way, or crosses ours where
ours is no bridge of the map's), or three roads meet each other at a point
of the map, the junction is one piece of road built from its arms: which
way each leaves the middle, how wide it is, and the radius of its kerbs
(1.5 m by a path, 2.5 by a track or service road, 6 by a road of the
tertiary class or more, else 4). Between two arms the edges meet in a kerb
as round as the arms leave room for; straight on, and round the outside of
a bend, they run on. Each arm's own road begins where the junction ends,
past its kerbs: a T, a Y, a crossing, the arms of a roundabout are all one
model. Arms within 6 m of each other along ours meet in one junction. On
ours it follows our road (along it, and to its left), so its mouths follow
a bend and a roundabout's ring; where ours turns off there (more than 45°
within 15 m either way, and less than half that in the 25 m before and
after: a corner, not a ring), it is built as the map has it, and our two
arms without a kerb between them. The arms of another road are moved onto
our line at their end, less and less over 30 m (or half of the piece, whose
other end may meet another); a scrap with both its ends in one junction
lies on ours, and is not drawn. Arms within 20° of each other (the two
halves of a dual carriageway, a cycle path along a road) are one arm, as
wide as both reach 8 m out; our arms reach halfway to the next junction
along ours at most, so that two never lie over each other (where ours
crosses a dual carriageway: one at each half, as their marks are). Our road
has no verge, bank, edge line, guard rail, post or kerb where another arm
leaves it.

Two arms are the main road: of those at least 120° apart, the highest
class; of equals one road through (a road that ran along another before the
junction runs on in it) before a straighter pair; else the straighter. The
junction has the main road's colour, and its lines run through (where it is
not ours both ways: the line down the middle from throat to throat, bent
through the middle, and the edge along a side where no other road leaves);
the other arms give way: teeth across the half that comes in (the side the
riders keep to, all of a narrow road), but not on a path, nor where the
main road is one. Where ours gives way, it has no lines in the junction.
The map has no right of way: this is the likely one. A road that meets
another without a junction (a bend between two of the map's pieces) has a
round end, a little lower, in its corner. A piece shorter than 20 m between
two loose ends is left out.

**The route itself** (`engine/route.js`). A route made from a map's roads
can turn into a side street and come straight back (a via point a little
off its way). Such a spur, up to 30 m each way (1 km for our own routes,
`routes/routes.mjs`), is cut out: where the way turns back on itself and
runs back within 6 m of where it came, then parts. A route that rides out
and back as a whole is kept.

**Trees.** As dense as the land has woods, out to 900 m (1300 m at the
high detail). Within 5 m of the road's edge there are none (a fir, whose
lowest boughs reach a third of its height out, further), nor on a steep
cut beside it, nor in a house. Which kind grows where is the region's
(`trees` in `REGIONS`): a mix for each class of land, another above a
height (firs high in the mountains), and the kinds of the trees on the map.
In the Low Countries that is pine and birch on the heath, willows by the
water, oak and beech in the woods, poplars and willows along the fields and
fruit trees in the orchards; in a vineyard no trees but vines, and pollard
willows along the ditches where the region has them.

Each is its own shape (a broad crown of a few lumps, a pine's crown high on
its bare trunk, a fir's tiers, a poplar's column), turned and sized at
random; under trees and in scrub there are bushes. A birch's trunk is white,
a pine's orange-brown. They are kept in groves of 400 m.

**Blocks.** All of it is gathered by blocks of 1280 m, in four meshes:

- road, paths and walls;
- the lines;
- the near ground and houses;
- the far ground.

What is small (windows, doors, lamps, fences, wires) is kept apart, in
blocks of 320 m, and drawn only near: within 450 m, or 800 m at the high
detail.

For the Alpe that comes to 850 000 corners, 630 000 triangles and 29 000
trees at the normal detail. The other worlds have from 240 000 triangles
(the Posbank) to a million (Nijmegen, the Moselle) and 1.1 million (Mont
Royal, of three floors), most of them in the windows and doors of their
houses; Kigali, of one floor, has 860 000. The data goes to the page as typed arrays,
handed over without a copy.

**While it builds** the ride goes on, on the drawn road, and a bar over the
picture (`web/js/view/loading.js`) says how far it is and what is being
done: the map fetched (by its bytes, when the server gives its size),
unfolded, then the stages of `build` (`STAGES`: the water, the hills, the
grass, the road, the other roads, the houses, the lamps and benches, the
trees, the signs, all packed). `build(world, route, { step })` calls
`step(stage)` as each begins; the worker sends `{progress: {stage, at, to}}`
on, how far of all as it begins and once it is done, by each stage's share
of the time (measured on the worlds here: the water takes longest in
Zeeland, the houses in Nijmegen). Between two words the bar creeps on
towards the stage's end, never to it. Built: full, "Klaar", and gone.

## The season, the light and the weather (`web/js/engine/sky.js`)

With the route the host picks the season, the time of day and the weather
(the plan's `sky`, [docs/server.md](server.md)); unless chosen, the season
of today where the route lies, by day, clear. All of it is worked out once,
at the start, and costs nothing a frame:

- **In the colours, by the build**: the light of each face comes from where
  the sun stands (`lightOf`). By day it stands as high as at noon where the
  route lies: 90° less how far that lies from where the sun stands overhead
  in the season (on average 19° north of the equator in the northern
  summer, 9° north in its spring, 9° and 19° south in its autumn and
  winter). It stands no higher than 49°, as on a Dutch summer's afternoon:
  the colours were made in that light, and with no shadows a higher sun
  would only make the walls duller. So at 52° N it stands 19° in winter,
  29° in autumn, 47° in spring and 49° in summer; in the Alps 26° in
  winter; in the tropics 48 to 49° all year (48° in Rio's winter, at the
  tropic); and south of them the high sun is December's. It stands
  south-west by day where the noon sun stands to the south, north-west
  where it stands to the north: beyond the tropic in the south, and in the
  tropics while the sun is overhead north of them. Low in
  the east in the morning (14°) and in the west in the evening (11°). Flat
  ground is brought near the light of the 49° sun (to the power 0.6), so
  only the slopes show a low one. Under a grey sky the light comes from
  nearly above, with more of it in the shade. The ground, the fields and the
  leaves are the season's (`seasonColours`): fresh green and a field of
  rapeseed in spring, fruit trees in blossom; stubble, ploughed land and
  turning leaves in autumn; dull grass, bare fields and bare woods in
  winter. In the mountains the woods are mostly fir and keep their green.
  A region's own ground and trees (dune grass on the coast, the limestone,
  holm oaks, olives and cypresses of the south) are where the season starts
  from, and its own trees keep their leaves all year. The vines are fresh
  green in spring, gold in autumn and bare stocks in winter.
  Snow lies from its line up (`snowLine`): from 1200 m in the Alps in
  winter, 1800 m in spring, 2650 m in summer; on the land, the roofs and a
  little on the firs, never on the road nor on a face too steep for it. How
  much of a season there is goes by the latitude (`seasonal`): none in the
  tropics, all of it beyond 40°. In the rain the road, its verge and its
  lines are darker: wet.
- **In a few numbers set once**: the sky from the top to the horizon, the
  haze far off, how far one sees (fog 240 m, rain 1.6 km, clouds 9 km, or
  the world's own), the colour of the light (warm in the evening, darker in
  the rain) and how much colour stays under a grey sky. The shaders multiply
  and mix with them.
- **Bare trees**: in winter what loses its leaves (all but the pines and
  firs) has its boughs drawn, out into a crown of twigs: a haze of the
  crown's colour that what lies behind shows through, drawn after the sky,
  thicker where its lumps lie over each other.
- **Rain** falls as streaks over the picture, drawn with the riders on the
  2D canvas.

The drawn road (`view/world.js`) has the same sky, light and season in its
own colours (`palette`), bare oaks and poplars in winter and no cows then,
snow over its snow line, fog that thickens towards the horizon and fades
what stands in it by how far it is, and the same rain. Street view shows the
photos as they are. Night is not among the times: a world lit by street
lamps alone is not cheap to draw well.

## Drawing it (`web/js/view/world3d.js`)

The picture fills the screen, edge to edge; the riders' row, the numbers,
the profile and the buttons lie over it, see-through. The camera aims at
the part left free between them (`lens(cam, w, h, frame)` moves the middle
of the picture there), so you ride in the middle of what you see, on any
screen. The drawn road does the same. In zen nothing lies over the picture
but its button and the credit: the camera aims at the whole of it, and
nobody has a name tag.

One WebGL2 canvas, under the drawn world's 2D canvas. The riders, the signs
and the names go on the 2D canvas as before, with the same rider; a rider in
a bend is drawn from the side. In street view it waits, hidden, under a
photo, for where there is none; over a photo only the riders are drawn.
The signs stand on the verge, in front of any wall: drawn over the
picture, a sign behind a wall seems to stand on it. A hairpin's board is on
the side of the bend from which it is seen most, and nearest the middle of
the picture, on the way up to it; a kilometre post on the side the riders
keep to, or on the other where the land falls away on theirs and not on the
other.
A hairpin's board stays wholly in the picture while its post is, by
sliding along its post, and its text is made smaller where it would not fit
on it. The text of a sign is there from afar, small, so it does not pop up
late. A name over a rider stays in the picture too.

The riders keep to the right half of the road, and the camera with them:
the middle of their path lies 1.9 m in from the edge of the road at its
usual width along the route, or on the middle of a road of 3.8 m or less
(`lane`, of the build). On it I ride out toward the verge, and those ahead
fan out from me toward the middle of the road (`abreast` in
`engine/scenery.js`). In a country that drives on the left (`keepsLeft` in
`engine/lands.js`) the group is the mirror image of that: it keeps to the
left half, I ride nearest the left verge and those ahead fan out to my
right, each as far from the edge as on the right; and the kilometre posts
and town signs stand on the left. Who rides beside whom stays, and the road
and the world are not mirrored. The drawn road, and the riders drawn over
street photos, have no lane: there the group rides round the middle of the
path, mirrored the same way.

The camera:

- rides 7 m behind on the road, 2.4 m up; at the start of a lap on the
  lap's end, at the start of a road (or of a lap that ends back down its
  stem) on the line back from it;
- looks 20 m ahead, 0.1 rad down;
- looks up with a climb, and turns after the road softly;
- in a hairpin, turns no further than keeps you in sight.

The wide view, on a tap on the picture (not over street photos; it stays on
the device until the next tap), takes the camera back over the rest of your
group behind you (no gap over 10 m) and the nearest group coming up, its
first within 80 m, with 15 m to spare, 90 m at most (`wideBack`), and 0.3 m
higher for each metre further back (`upFor`); who rides further back than
that is only on the profile. It then looks at the middle of the last
of you, you, who rides 5 m ahead of you and the road between the last and
you every 8 m (round a hairpin who rides in the bend lies outside the
three), through the usual lens, or one opened as far as it must (to 0.4 of
it) to keep you all in, feet to head with a little to spare; you first. Up
and down are reckoned as the picture shows them: the picture is flat, so
who rides aside of where it looks lies further up or down in it, as one
straight ahead as far ahead. In a low picture (a phone on its side) it
stands no higher than lets you all in through the usual lens. Just past
the end of a road ridden back it stands on the way back, beyond the
furthest of you, and looks back up. The picture it is made for lies
between the riders' row and the profile with the line over it (out of the
wind, the coach), so nobody is drawn under them; in a low picture under the
race and the buttons at its top too, the race then in one line (your place
and the nearest gap; all on a tap). Where that leaves no picture, it lies
under less of them. The line keeps its place while it has nothing to say,
so the picture stays as it comes and goes. You get a name tag ('Jij'), and
so does everyone from 4 px a metre (else 9).

The drawn road does the same in its own way: the camera goes back as far,
and up, the horizon rises up to a quarter of the picture, the road from the
camera to you is drawn straight (so who rides behind you is in sight round
a hairpin too), and the camera is no higher than keeps the last of you over
the frame's foot.

Heights are drawn 1.25× (slopes look flat on a screen), in the shader, about
the ground under the camera.

Each frame:

1. A block out of sight is left out, by its box. Blocks in sight that lie
   next to each other in the buffer are one draw.
2. The road is drawn 10 cm up, and further up further off, with a polygon
   offset; the lines on top of it.
3. Trees in groves within 150 m are in full: at the low detail six sides
   and a trunk, 20 triangles; else their own shape, of some 40 to 100. The
   rest are simpler and have no trunk, and shrink away towards 900 m (1000 m,
   1300 m). Each tree is turned its own way.
4. The small things of the blocks of 320 m near enough, a hand in front of
   their wall (a polygon offset), so a window never flickers in it.
5. The sky is one triangle, drawn behind everything else; in winter the
   bare crowns' twigs over it all, see-through.
6. Haze over the distance.

On the Alpe that is 110 000 to 250 000 triangles in about 20 draws; on the
other routes 50 000 to 300 000, in 8 to 25. Of the
main thread it takes 0.5–1 ms a frame. While nothing moves, the 3D picture is
not drawn again.
Pixels: as many per CSS pixel as the screen has, up to 2 (`SHARP`): at 1.5 on
a screen of 2 the picture is blurred. A tap on the meter chooses otherwise.

A world is made for a route of `routes.json` by its id (`worldOf` in
`world3d.js`), and only when the route lies in it.

Where it cannot be drawn, the drawn road goes on and the setting goes off.
That is the case:

- without WebGL2;
- without module workers;
- without `DecompressionStream`;
- when the GPU is lost.

## Water in the drawn road

The drawn road (`web/js/view/world.js`) loads no world, but it knows from
`roads/<id>.json` where the road has water on both sides: `water`, a list of
`[from, to, piers]` in metres, made from the route's world by `waters` in
`scenery.js` when `node routes/routes.mjs` builds the routes. Every 10 m a
side is wet when two of four spots, 15 to 60 m out, are water or sea, so a
ditch is no water; where the road itself lies over the water it is on piers
(a bridge, the barrier in the Oosterschelde), else on a dam. A stretch counts
from 60 m, and a gap of 20 m in it is closed. The metres are those of the
road itself: `waterAt` in `route.js` finds them round a loop, and on the way
back of a road that is no loop (the barrier is ridden there and back). On a
dam the grass runs down to the water each side, with stones where it meets
it; on piers the deck has a rail each side and a pier every 24 m, and the
water lies 6 m below. Nothing of the land (trees, cows, ditches) stands in
the water, and the far view turns to water. A GPX of your own has no world,
and no water.

## The road's surface

`roads/<id>.json` has, for each route with a world, where its road is no plain
asphalt: `surface`, a list of `[from, to, kind]`, from and to in metres of
the road itself, as for `water`. `surfaces` in `scenery.js` makes it when
`node routes/routes.mjs` builds the routes; a road paved all the way has
none. The kinds are the few of Overture Maps' `road_surface`, which it
takes from OpenStreetMap's `surface`:

- `paving_stones`: paving stones and bricks (Dutch clinkers); setts and
  cobbles have no kind of their own there;
- `gravel`, `dirt` and `unpaved`;
- `metal`: a metal deck (a bridge).

Asphalt and concrete are one kind there, `paved`: left out, as is a road
whose surface the map does not know.

`bake.py` finds them for every point of the route (`own`: `[class,
surface]`). A road of the map that lies along the route for more than 60%
of its length is one the route rides; the nearest of those within 8 m gives
the point its class, and its surface there (a road's surface can change
along it: `road_surface` with `between`). Where the route rides only a part
of a road, the class stays unknown, and the surface is that of the nearest
road within 5 m that runs the same way. `surfaces` makes stretches of them:
a gap of two points (20 m) or less between two of a kind is closed, and a
stretch of fewer than three points (30 m) is left out.

The app rides them: they roll harder, a trainer is told so, and a Tacx NEO
shakes on them ([docs/physics.md](physics.md#the-roads-surface)); the
height profile names them beside the slope (paving stones in Dutch
*klinkers* in the Netherlands, *kasseien* elsewhere). In the 3D world the
road looks it over the same stretches, in its colour alone: setts and
clinkers in the colour of the place's region (red-brown in the Netherlands,
grey-brown in Flanders, grey stone in the mountains), red ones on a cycle
path, gravel sandy (white by the Mediterranean) and dirt; without lines on
it. Its class, for how it looks, is the map's at each point without the
map's slips (`steady`): up to three points of no class (no road within
reach) take the class and surface of those before and after them, half
each; one or two of another class between two of one (a road the route
crosses) take that one. The roads beside it take their class and surface
from the map at each point, and a road or cycle path looks as it would as
ours (`roadOf`): the same road looks the same where the route leaves it.

## The resource meter

Off unless chosen: *Settings → View → Resource meter*, before a ride or on the way. Once
a second, it shows:

- frames drawn a second, and the time from one to the next;
- the main thread's time a frame, on average and at most, and how much of
  all the time that is (not the CPU's: the page's own work, drawing included);
- the GPU's time, where the browser tells it (`EXT_disjoint_timer_query_webgl2`);
- triangles and draws;
- the pixels per CSS pixel, with *auto* when it went coarser by itself;
- the level of detail;
- how long building took;
- of a world in pieces, which are there, as "pieces 2+3+4 of 40".

Top left; on a narrow screen in a group with the call's buttons beside
it, only its first line. Tap it for sharper or
coarser: 0.5, 0.75, 1, 1.5, 2, … up to the screen's own.

### Sharpness by itself

A weak GPU, or software rendering, may draw 10 frames a second. Then the
world is drawn coarser by itself (`Pace` in `engine/scenery.js`), never
sharper than chosen. Over each two seconds of moving pictures: more than
55 ms from one to the next is a step coarser (down to 0.5); less than
45 ms, a step sharper again, but not within 20 s of going coarser. That
wait doubles each time it goes coarser, up to two minutes, so it does not
swing to and fro. The ride draws at most every 30 ms, so 33 or 40 ms is
keeping up. A pause, or a hidden page, is no frame.

It also measures the drawn road, to compare.

## Checking it

`make views` (`test/ui/views.mjs`) draws every route's world at fixed spots,
as the rider sees it, and compares each picture with the one approved
before: a change made for one place shows where else it changes the world.
The spots are a few spread along each route, its first bridge, stretch of
setts and hairpin, and those the check names. Its report shows what changed
beside what was approved; with `--refs` beside a street photo of the place
and Google's 3D map of it, where a token and key are given. The pictures
stay outside git, with the worlds' data.
