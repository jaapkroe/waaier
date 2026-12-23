# The 3D world

Every route in 3D, from its real surroundings: the ground, the road and the
other roads, the houses of the villages and towns, trees where the land has
woods, water and bridges, and the signs of a climb (the Alpe d’Huez's
hairpins, a post every kilometre). It is on unless chosen otherwise:
*Settings → View → World* has 2D (the drawn road), 3D or street view (photos
of the road, and this world where there are none). It is drawn in the [season, light and
weather](#the-season-the-light-and-the-weather) of the ride; the [resource
meter](#the-resource-meter) shows what it costs.

It has three levels of detail (*Settings → View → Detail*):

| | Low | Normal | High |
|---|---|---|---|
| Houses | those nearest the route; windows and doors by the road | twice as many; windows further; by the road whole: thick roofs, gutters, steps, dormers, chimneys | twice as many again; all of that further |
| Other roads, streams | near the route | further | further still |
| Things of the map | towers, wind turbines, churches | and benches, lamps, bus stops, statues near the road | and bins, bollards, bike racks, gates |
| Fences, hedges, wires | — | near the road | further |
| Trees | their pictures, but the nearest | in all their leaves near by | fuller and further; more bushes |
| Plants along the road | — | near | further |
| Riders | coarse | fine where drawn large | fine where drawn large |

How many, how far, and how many triangles a picture has at most: one table,
`LEVELS` in `web/js/engine/world/levels.js`; when a rider is drawn fine, `FINE`
in `web/js/view/world3d.js`. Unless the rider chooses, a device starts at normal, an old phone or
tablet at low and a computer with a graphics card of its own at high
(`startLevel`). A world holds all its box
has; the detail chooses how much of it is built, so a dense town gets the
houses nearest the route. Each route's region and signs are in
`routes/worlds.mjs`.

### Region and country

How a world looks comes from two tables in `web/js/engine/looks.js`, which
the build, the houses and the town signs read; no code asks which place it
is in. Each entry says which photos of the route its values rest on.

- **The region** (`REGIONS`, the world's `style`): what the land and its
  builders make. Walls and roofs (the map gives the height of few houses
  and the roof of fewer, so the region decides most), how wide a home in a
  row is, windows, doors, shutters, balconies and shops, the road, the verge,
  setts and gravel, whether it is a hill land, the land's colours, whether its
  bare land is rock or sand, and which trees grow where. Where a country
  builds otherwise than the rest of its region (the Black Forest, Bled,
  Lavaux) it has an entry of its own (`OWN`).
- **The country** (`LANDS`, the route's `land` in `routes.json`): what the
  rules of its roads make. The lines, a low wall or guard rail where the
  land falls away, posts, lamps, the town sign, kerbs and poles with wires
  in town, masts over a railway, the bus stop's sign, and which side one
  keeps (`keepsLeft` in `lands.js`).

<img src="screenshots/alpe-3d-bocht.jpg" width="300" alt="Towards hairpin 20 of the Alpe d’Huez in 3D: its sign, the wall and the trees"> <img src="screenshots/alpe-3d-haarspeld.jpg" width="300" alt="Above hairpin 16: the road climbs on behind a low wall, the valley beside it">

In headless Chromium with software rendering (no GPU), at 1.5 pixels per CSS pixel.

Only drawing happens while riding. The world is built once, by a worker,
at the start (a route too spread for one world, a piece at a time: [A
world in pieces](#a-world-in-pieces)); after that it is triangles on the
GPU, and each frame only says where the camera is. Meanwhile the shaders'
programs are made, side by side (`web/js/view/programs.js`), and what is
built goes onto the GPU a part at a time (`#take` in `world3d.js`): the page
never waits for it, so the ride and its recording go on.

## From the map to the app

    route.py    Overture's roads → routes/<id>.gpx, for a route over them
    bake.mjs    Overture Maps (OpenStreetMap, ESA WorldCover), Terrarium heights → web/worlds/<id>.bin
    worlds.mjs  each route's settings for its world

All are in `routes/` ([how](../routes/README.md)). The bake is
`web/js/engine/bake.js`, which the server runs too, for a rider's own
route. The worlds are not in git: `make worlds` makes them.

`<id>.bin` is gzip with inside a little-endian u32, the length of the
header; the header, as JSON; and the grids, each at its offset and 4-byte
aligned:

- **near:** heights every 10 m, as decimetres above `base`. Each value is
  the step from the one to its left, the first of a row from the first of
  the row above, as u16 that wrap round.
- **cls:** the kind of land every 5 m, a byte each.
- **far:** the heights of the mountains round it, coarser, packed as near;
  and **view** round that, coarser still, out to 100 km round (`ROUND` in
  `bake.js`).

Sample (i, j) of a grid lies at x0 + (i + ½)·cell east and y1 − (j + ½)·cell
north of (lat0, lon0). Away from the route the bake keeps only the heights
the app draws there, and far off the kinds of land in squares (`coarse` in
`bake.js`): it looks the same, and gzip makes little of it.

The header has the houses, with what the map knows of each (height, roof,
colours and materials, use); the parts of buildings; the trees on the map;
the roads, in stretches on the ground and over bridges (`stretches` in
`bake.js`, as the `rails`); the route's own road at each of its points
(`own`: its class and surface); and the map's `points`
(towers, wind turbines, statues, crosses, benches, lamps, bus stops),
`lines` (power lines, lifts, hedges, walls, fences, guard rails),
`streams`, `rails`, `pois` (cafés, shops, churches by name) and `towns`.
Also the country (`land`), the region (`style`), the signs, how far one
sees and the credit shown under the world. `decode` in `scenery.js` reads
it. Heath is only where the map says heath: shrubs seen from space are
scrub, hedges and young wood.

### Overture in JavaScript

Three readers in `web/js/engine/` read Overture Maps: `parquet.js` its
Parquet files by byte range, `zstd.js` their pages, `wkb.js` their
geometries. A plan of one of Overture's types and a box names the row
groups that may hold rows in the box and where their columns lie (the
server makes it, [the server](server.md), "Worlds of one's own"; or
`bake.mjs` without one);
`fromPlan` makes the files of a plan, whose row groups `readRows` reads.
Their tests read small files made by `test/data/make.py` and `test/zstd.py`.

### A route of one's own

A prototype: the server bakes the world of a rider's own route ([the
server](server.md), "Worlds of one's own") as `make worlds` bakes the
app's own, with `routes/bake.mjs`. `defaults` in `bake.js` chooses its
settings (how far round the route; for a route that climbs far, the
mountains round it); the country comes from Overture's divisions nearest
the route, the region from `styleOf` in `looks.js`.

A route whose world fits in one (`SIDE` in `bake.js`) is baked whole,
however often it rides the same roads. A route spread wider is baked in
pieces of some 5 km along it (`piecesOf` in `bake.mjs`), each a world of
the box round its own stretch. All pieces share one frame, the route's
first point, and the edges of their grids lie on the app's tiles, so where
two meet their ground is the same; a piece's header says which stretch it
covers (`piece`).

What a bake holds is bounded by its box: it reads each type once, a row
group at a time, the columns of a row only where its box is in the world's,
and paints the ground as the rows come. `geom.js` has the plane geometry it
needs: a polygon filled pixel for pixel as Pillow fills it, an outline
simplified as GEOS simplifies it, a house's least rectangle.

### Worlds from the server

A prototype. Where the server bakes (`worlds` in `/api/config`), the app
sends a route of one's own (`POST /api/worlds`) when a GPX file is loaded,
or when the plan of a ride shows a route the server has no world of. Under
the route a bar says how far the bake is (`stateNow` in `worlds.js`), and
once done its numbers; refused or failed, a line says so. A world is known
by its route's key, the SHA-256 of its points (`web/js/worlds.js`), so
whoever rides the route finds the same world: the others in a group ride in
3D as its pieces come, on the drawn road until then. `crypto.subtle` gives
the hash only on https (or localhost).

A GPX file without heights gets the height map's from the server, drawn
straight over each bridge and through each tunnel of Overture's roads that
the route rides (`profile.js`, as `route.py` does for our routes). What is
left of the ground (a dike, a cutting, a bridge the map lacks) the app takes
out with a median (`withMapHeights` in `route.js`). The route is chosen
only once it has them (`heightsOf` in the lobby); without them, or where
the server builds no worlds, it is ridden flat, and a line says so.

### A world in pieces

The ride builds a world in pieces as the rider goes (`go` in `world3d.js`,
with `heldAt` in `scenery.js`): the piece under the rider (where the route
came by before, the first time's piece), the next one and the one behind;
any other is let go. One is built at a time, in a worker of its own, so a
ride holds three or four pieces however long the route. Under a piece not
there yet the drawn road shows (`waiting`), with a bar of how far it is. The
ride need not wait for the whole bake: it takes the list of pieces anew as
it grows (`pieces` in `worlds.js`).

The pieces' grids overlap, and each draws only its own (`build`'s `span`):
what lies nearer its own stretch of the route than another's (`nearestD`),
and by a road ridden again what the first time's piece has (`firstTime`).
So nothing is drawn twice or left out. On the line between two pieces both
draw the squares of ground they share a corner of, so no gap shows. Where a
route has far ground, only the piece under the rider draws it and its far
view, all round, and a little lower under the pieces held with it (`build`'s
`held`).

## Building it (`web/js/engine/scenery.js`, in a worker)

`build` in `scenery.js` goes through the stages in turn; each is a function
in `web/js/engine/world/`, in the file of what it makes: `heights`,
`over`, `blocks`, `ground`, `road`, `bridges`, `ways` (the other roads), `houses`,
`things`, `rails`, `trees`, `signs`, `life`, `pack`; and round our own road
`sides`, `roadside`, `faces`, `barriers` and `small`. They share one object,
`W`, the world being made: a stage takes from it, in its first lines, what the
stages before it left, and leaves on it, in its last, what those after it
need. What they have in common is there too: the kinds of land, their
materials and colours (`land`), sizes and limits (`levels`), the road classes
(`classes`), the route's line (`line`), a long route's pieces (`pieces`), the
meshes (`mesh`) and the camera (`camera`). All others take it from
`scenery.js`, which passes it on.

**The road.** The route's points are rounded and wobble, so its line is
thinned and its corners rounded: straight stays straight, and a hairpin is
a curve. The route's distance is carried over to it, so the camera and the
riders ride the same line; the metres a rounded corner is shorter are spread
over the road round it. A stretch ridden again is drawn once, at the
height of the first time, whose line the later one comes onto over some
metres (`ONTO`); where it passes high over itself, as at Sa Calobra's knot,
it is a bridge over it (`OVER_SELF`); and where the route crosses itself at a junction
(not a bridge, `CROSS`) the later pass meets the first there (`oneHeight` in
`route.js`). Along it:

- the asphalt as wide as its kind of road, edge lines on the bigger roads
  (but along a kerb), and the line down the middle as the country paints it,
  or as that stretch of the route has them;
- on a bridge (where the road runs high over the land for a while, and over
  water somewhere on the way) a deck on piers, at its edge a railing, or in the hills a parapet; another road
  of the map on the same bridge on the same deck; over a wide river a steel
  arch, of lattice on the Waalbrug and one rib on De Oversteek (`BRIDGES` in `landmarks.js`); where
  it goes over itself (the knot on Mallorca) an arch of rubble; where its deck runs through two or more of the map's towers (tall
  parts of buildings), a suspension bridge: a cable on each side over their
  tops, sagging between them and down to the deck beyond them, with hangers
  to it and no piers under it;
- elsewhere its own cross-section, to each side.

**The road's cross-section** (`world/sides.js`; `roadside.js` draws it). The
road is round: it falls to both sides (`camberOf`; setts more than asphalt),
and in a bend over to the inside (`CANT`). `riseOf` says how high its surface
lies off its middle; all that is on the road asks that: the build by
`surface`, the page by `riseAt` (`camera.js`) with the build's `falls`, as
`place.on(d, off)` and `place.ride(d, off)` do. Beside every sample of the
road lie, on each side, `COLUMNS` points out to `OUT` m, or to where another
stretch of our road, another road or water comes sooner. They are what is there: a worn
lip of asphalt, a shoulder of grit and grass, and the land; in town (where
houses stand: `settled`) a kerb, a pavement, and behind it the garden or a
wall; along the fields of the Low Countries here and there a ditch
(`ditches` in `looks.js`). In a hill land the road was cut into the slope:
where the land rises beside it there is a face (`world/faces.js`), of rock
in beds with ledges, a bank of earth, or a wall of stone with its coping, in
the shares its region has (`cut` in `looks.js`), a stretch at a time; where
it falls away the same downward, as under the upper leg of a hairpin. A side
road leaves through an even gap in it.

Where the land falls a few metres (`FALL`) beside a road with edge lines, or
to the water, the country's guard rail or low wall stands
(`world/barriers.js`), on posts, its ends let down; `planRails` leaves no
scraps and closes short gaps.

What neither the map nor a country's rules say of a stretch of one of our
routes is in one list, `web/js/engine/stretches.js`, by its metres: other
lines or none, the kind of rail and the side it stands on, red lanes for
cyclists, what its cut slopes are of, and the banks of a sunken road, which the height map does not
have (`raiseBanks` in `world/heights.js`). A pavement over a drop has its wall in every country.

**The ground.** The height map and the route's heights differ, so near the
road the land is moved to the road's height, less and less further off. It
is brought to the road's height beside it, sooner the land's own again in a
hill land; between the two legs of a hairpin it stays under the lower one,
and under a bridge clear of its deck. Where a route begins and ends the land
goes on from the road's height, and with it the map's road there.
Water keeps its own height and lies flat: what lies over it on a bank is of the land. Near the road (`small` in
`LEVELS`) its cells are a quarter as wide (`world/small.js`): as uneven as
their land is, level from side to side under another road, and under all
that lies on it: the road's sides, which it meets where they end, and the
other roads. `G.at` gives the ground as it is drawn, with all of that, for
whatever stands on it. The
ground is cut into tiles (`TILE`), coarser the further they lie from the
road (`tileFar`), with a skirt where two sizes meet; the far ground lies
round it, and round that the far view, of cells twice as big from half way
out, which reaches under the far ground's edge (`belt`). Far off the earth
curves away below the eye (`EARTH`, in `lens` and the shaders): of a
mountain 100 km off only its upper part shows.

**Colour.** Of the land, the season's: rock where it is steep, snow over the
snow line. A colour in the tables (`GROUND`, `LEAF`, `looks.js`) is what a
photo of the place shows of it in the full sun by day, as measured on photos
along the routes; the light, the shade and the rain on it are the shaders'
([below](#the-light)). A corner's land is that
round it of its own material, so a corner of wood beside a meadow has the
wood's colour, which its picture is changed by. The map's land is set right by its houses
(`settleTowns` in `world/heights.js`): built up without one it is no town, bare rock among them is
grass, and above the last plants (`high` in `looks.js`) what is built on is as bare as the rest.

**Houses.** From the map, which can lie a little off the route's line. A
house in the road, or on its verge, is moved straight off it (`moveOff`), or
left out where that is too far. A house under a bridge is in no one's way;
one out in the water, or a works building by it, is concrete.

**Parts of buildings.** Where the map has a building in parts (the towers
of the Golden Gate, a church's tower), each part is its outline raised from
its lower height to its upper, with its roof, in the map's colours, else
the place's. The parts that touch stand together, off the road as a house,
but with only the road kept clear; a slab where our road crosses a bridge
through the parts is the bridge's deck, which the road draws. A big part with a flat top has bands of
windows, a thin roof over an open floor posts. A building drawn as its parts is no house.

**What a house looks like** (`web/js/engine/house.js`). Its walls and
roof of the colour and material the map gives, else of one of its region's
colours and what that is of (looks.js's `front` and `roofing`): brick,
plaster, stone or wood, roof tiles, slate or iron (`FRONTS`), or plain. A big shed
of metal or concrete is plain, a greenhouse and a house on the water too, and
a house of more than three floors is not of stone or wood. Its roof
gabled, with or without its tips cut off, hipped, a mansard, a pyramid, a lean-to
or flat behind a low wall, or its own outline flat on top. No two are of quite
the same paint, height, door and windows, but those of a row where its region's
rows are alike.

- **Rows** (`drawHouses` in `world/houses.js`). Houses that stand against each
  other are a row: of one shape, their eaves to the street and nothing in the wall
  between them. A house on the map longer than its region's homes are wide is a
  row itself (`homes`).
- **On a slope** its ground floor lies a step over the ground at its front,
  its foot down to the lowest ground round it, with cellar windows or steps where that is
  far; nothing opens where the ground covers the wall, and no roof lies in a hill.
- **Whole**, near the route (`whole` in `LEVELS`): a roof as thick as it is with
  the boards along its edges, a foot under its walls, gutters and pipes, steps, a lid over
  the door, a ridge; further off its walls and a sheet over them.
- **Fronts.** Its side to the street has its door, its windows one to a bay
  on every floor, or a shop, with its sign, awning and terrace; flats
  have balconies, a school or an office bands of windows, a farm big doors. A church (what the map calls one, or a place of
  worship with none within 60 m: beside one it is the parish's office) has
  buttresses, a round end and a tower, a mill sails, houses on the Moselle
  half-timbering.
- **Its garden.** Before a house that stands back from the street a hedge, a wall or
  a fence, as its region has them (`garden` in looks.js), along the footway and back to its corners, open where a path of slabs leads to
  the door. In a town a front without one, a few metres from the pavement or nearer, stands on paved ground (`yard` in `world/houses.js`).

Houses, lamps and what else stands alone are as high as they
are, beside the trees and the riders, though the ground is drawn steeper
(`Pen`'s `foot`).

**Fittings** (`web/js/engine/fittings.js`, `web/js/view/fittings3d.js`). What there
is much of and is of few shapes (windows and doors with their sills and shutters;
boxes and round things: gutters, chimneys, balconies, steps, posts, lamps, benches,
hedges, fences) is not made of triangles of its own but one of a few models, drawn as
often as there are of it: 32 bytes each, for where it stands, its size, how it is turned and
tilted, two colours and what it is (`OPENINGS`, `STUFFS`). A `Fitter` takes the
same calls as a `Pen`, so a thing is drawn by either. A window is one flat face, and its shader
(`view/shaders/fittings.js`) works out for each pixel by where one looks from: how
deep it lies in the wall, with the shadow of its edges on it; its frame and bars; the
curtains and the room behind; what of the sky and the street its glass shows. As it gets dark, or in the
rain, some are lit, and so are the lamps. Boxes have worn edges that catch the
light, and are of boards, brick, stone, metal or leaves. What a shop's sign says is a word
of its country (`wordsOf`). The smallest are drawn only near (`bits` in
`LEVELS`), and of a window far off its face alone.

**Landmarks** (`web/js/engine/landmarks.js`). The buildings one knows a road by, of
which the map has a bare outline or nothing, each at its place on the earth (`LANDMARKS`), so
also beside a road of one's own: the tower on the Ventoux, the Belvédère on the
Furka, the memorial on the Fuscher Törl, the island church and the castle of Bled, the winding towers of
Arenberg, the name of the sundial's slope in white letters over the Moselle, the cross on Mount Royal. What the map itself has there makes room (`clear`), and trees do (`bare`), or its buildings look
as they do in life (`dress`: Monte Sante Marie of brick, the inn on the Ballon
clad in slate). The piers of the barrier in the Oosterschelde are found by how
they stand, square ones in the water in a row (`piersOf`): two pillars one looks
through between, a steel box and two cylinders on them, and a gate from each to the next.

**Things of the map.** Where the map has them, not on the road nor on a
roof: wind turbines facing the south-west, towers, masts, monuments, crosses,
fountains, benches, bus shelters, traffic lights, lamps; a crossing on our
road is a zebra. In town a lamp where the map has none, and along the footway letter boxes in
their country's colour, bins, benches, tubs of flowers and bollards (`furnish`); in some fields
in summer and autumn bales of straw.

**Lines.** Power lines on pylons or poles, their wires hanging; lifts;
hedges, walls, fences and guard rails as the map has them, a
hedge on no road; a stream's banks and water; a
railway's ballast, rails and, where its country has them, the masts of its
wires. On a bridge it lies on a girder of steel (`RAIL_DECK`) on pairs of
columns, one just beside each road under it; one over our road clears it
(`RAIL_CLEAR`), and the railway on either side climbs to it on a bank, a wall
where our road runs along its foot, which ends at its own slope where the
map's railway ends.

**Signs** (`world/signs.js`). Where the road comes into a built-up place, a sign
with the nearest place's name as its country signs it, on the side the riders
keep to; a stone every kilometre of a climb; and at each hairpin its board, on
the roads whose hairpins have one (`BENDS` in `landmarks.js`: the Alpe, the
Stelvio, the Vršič, the Glockner, the Kitzbüheler Horn, each as there). The
ride's line says both as one passes them (`engine/names.js`). The board, its
posts and the stone are fittings; what is on them is a picture
(`view/signs3d.js`).

**Other roads, as one surface** (`web/js/engine/paving.js`,
`web/js/engine/junction.js`). Each of the map's roads near ours is a band
as wide as its class, round where it ends or meets another road, square
where it is cut (at water, the world's edge, or where it runs on along
ours: there it is ours and not drawn). Where roads meet, at ours or where
three meet at a point of the map, each corner between two arms is filled
by a kerb: the circle that touches both edges, of the radius their classes
have, smaller where it would reach too far out along them (`kerbs`). All of
it is then one surface in layers: ours on top (drawn on its own), then the
others by class, of a class those that give way under the others, each less
what lies above it. It is cut tile by tile into
the ground's cells and along their diagonal, so that it lies flat on them a
few centimetres thick (`THICK`), and in triangles (`pave`); near ours with a
hand of grit along its edge (`rim`). The
shapes are Clipper2's, the triangles earcut's, both in `web/vendor/`, as
`make vendor` bundles them from npm (with a fix to Clipper2's `rectClip`).

Two arms of a junction are the main road (`mainOf`), its lines on through;
the others, and their kerbs, end at its edge, in their own colour. The map
has no right of way: this is the likely one. A road's lines stop where
another road lies over them. A road on a bridge is its own
deck, apart from the surface, but where the land comes up to it, as on a ramp
or a dike, it lies on that (`partsOf`). One that crosses over ours goes clear over it
(`world/over.js`): the map does not say how high a bridge is, so it is
`OVER_CLEAR` m over ours, on a deck with rails and columns that goes on
along its road to where the land is its own again, and there the land comes
up to it. Where our road comes onto itself, a stretch it
rode before, that is a junction like any other. A path stops below a cut too
steep to walk up.

**The route itself** (`web/js/engine/route.js`). A spur, where a route made
from a map's roads turns into a side street and comes straight back, is
cut out; a route that rides out and back as a whole is kept.

**Trees** (`world/trees.js`, `world/kinds.js`). As dense as the land has
woods, of the region's kinds for each class of land and, in the mountains, for
each belt of height (`trees` in `looks.js`: beech in the valley, spruce,
larch, dwarf pine, then nothing), and the map's own trees. A wood comes to 1.5
m from the road: near it a tree a few metres from the next, its crown over the
road where that hangs higher than `CLEAR` over it, on a slope too, and at its
edge bushes that close it down to the ground; further off fewer and larger
ones (`BANDS`), as many as it takes to look like a wood. On open land they
stand in groups, dwarf pine and bushes on a mountain in patches, and none
where a route is known to lie open (`open` in `web/js/engine/stretches.js`),
in an orchard in rows, and beside some stretches of a road in a row (`rows`),
where the region has those. None on our road, any other or a railway, a cut
beside it, or in a house, nor with its crown through a bridge's deck. They are
kept in groves.

**Plants.** Along our road, what its land grows (`GROWS`, of `PLANTS`): from
the edge of the asphalt on the sward, long grass without a gap, higher and
lower by the stretch as it was mown, not in town; behind it tufts of grass,
flowers but in a place's autumn and winter, cow parsley most in spring,
poppies by the corn in summer, ferns in a wood but where the summers are dry,
heather on the heath, reeds in a marsh. Grass and flowers have the colour of
the ground they stand in and of grass there, a little darker; ferns and reeds
their own, changed as their land (`LAND_OF`) is now from summer. They are kept
with the trees, each kind as a kind of tree.

**Crops.** Vines stand one by one, in rows down the slope, on no road; wheat
and maize on the fields near our road that have their colour (`fieldAt`), in
the seasons they stand there. They are drawn as trees are.

**Life along the road** (`web/js/engine/actors.js`, from `world/life.js`). Who
lives, stands and drives there, from the map, the route and a seed that comes
of them, so every rider sees the same cow at the same place. The herds, the
flocks that fly up and the tractors on the land are those of the drawn road
(`web/js/engine/herds.js`), field by field, on ground that is not too steep for
them, and not in a town (`HOMES`); besides them storks, herons and geese in the
meadows, hens by a farm, and birds that circle over the hills and the water,
gulls low where the road runs along it. Cars stand along a village's streets,
on the drives of its houses and, with a camper, at a viewpoint and where the
verge of a hill road is level. What is wild keeps away from a crowd (`SHY`). A
ride with a finish is a race, and then people come to watch (`crowds`): near
the top, on the steepest ramps and in the hairpins of the climbs everyone knows
(`FAME`), at the timed lines and more and more towards the finish, with
barriers beside it; they stand where the road's side has room, a thick crowd
also on top of a cutting's face. On any other ride one or two stand here and
there on such a climb, and a few at the end of the route and at a viewpoint.
The arch over the finish and the names and cheers on those climbs (`painted`)
are there on any day. None stands on a road, in a house, a tree or, but those
that swim, in water; an animal and a car lean as the ground lies under their
feet or wheels (`leanOn`), and people stand upright. A lower detail has fewer
of the same ones (`life` in `LEVELS`). What moves has a way and a time:
`driving` says where the cars are at a time of the ride's clock, on the roads
near ours but never over it, and towards the riders on our own road, on their
own side, but not where a crowd stands or on a path; where it is narrow
(`ROOMY`) only small ones, slowly. They drive at the height of the road on
their side of it and lean as it does, and not where a road hangs over far
(`HANG`). They move aside for a rider by the middle of the road, the riders
make room for them (`makeWay`), and one is not there where a rider is on its
side all the same (`aside`). `near` lists for the sound what is near the road.

**Materials.** Each corner of the ground and the roads has its material
beside its colour (`MATERIALS`), for its picture ([below](#materials)): the
ground's by its kind of land, or rock or snow where they lie; a road's by its
surface and class, on a bridge too; the shoulder dirt and verge, pavements of slabs,
footpaths and tracks of dirt; a face dirt, rock or stone. A house's faces
have theirs of `FRONTS` ([below](#materials)). Without a picture are the
lines' paint (`PAINT_MAT`), water (`WATER_MAT`) and 0, but a colour.

**A corner** (`Mesh.v`) is its place, the way it faces, its colour, how open
it lies to the sky, its material and two numbers its material may use. On
the GPU, 24 bytes: its place (`pos`, three floats: metres east, north and
up, heights as they are, `EX` in the shader), the way it faces as drawn
(`nrm`, INT_2_10_10_10_REV; its last two bits say that it is a sheet, seen
from both sides), its colour and in its alpha how open it lies (`col`), and
its material (`mat`). A pixel between corners of different materials shows a
part of each, so each corner of such a triangle knows all three and which is
its own (`Packed`); else it has its own, its two numbers, and 3, or 4: then
the two are its place on our road, across it and along it, by which what is
laid in rows lies across the road (`ROWS` in `view/shaders/ground.js`), and
wheels have worn it. MESH_VS there reads it.

**Blocks.** All of it is gathered by blocks (`BLOCK` tiles a side), each in
four meshes: the road, paths and walls; the lines; the near ground and
houses; the far ground and the far view, in bigger blocks of their own
(`FAR_BLOCK`, `VIEW_BLOCK`). What is small (wires, garden walls, and the
fittings) is kept in blocks of its own (`DECO`), drawn only near. A block is
drawn whole wherever a part of it is in sight, so what runs on for long (a
hedge, a stream, a railway) is cut to the blocks it goes through (`cut`). The
data goes to the page as typed arrays, handed over without a copy.

**While it builds** the ride goes on, the view dark under a bar that says
what is being done (`web/js/view/loading.js`): the map fetched, unfolded,
then each stage of `build` (`STAGES`, each with its share of the time).
Built anew for another detail or the textures turned, the world before is
drawn under the bar until the new one is ready; while the server still
bakes it, the ride goes on on the drawn road (`web/js/screens/ride.js`).

## The season, the light and the weather

In `web/js/engine/sky.js`. With the route the host picks the season, the time of day and the weather
(the plan's `sky`, [the server](server.md)); unless chosen, summer, by day,
clear.

- **The season** is in the build's colours: the ground, the fields and the
  leaves (`seasonColours` in `scenery.js`), as much as the latitude has
  seasons (`seasonal`); snow lies from its line up (`snowLine`), never on
  the road. **Bare trees** in winter: boughs and a haze of twigs.
- **The time of day and the weather** are numbers the shaders have, which may
  change while one rides (below).
- **The sky's picture** of the time of day and the weather
  ([below](#the-sky)).
- **Rain** as streaks over the picture, the more the harder it rains.
- **Weather that changes** (*Changing*, the plan's `changing`; `skyNow`) goes
  through a course of its own from that number, by the ride's clock, the same
  for every rider: clear, broken cloud, overcast, a shower and a wet road that
  dries, clear again, each some 5 to 10 minutes (`STAGE`), going over into the
  next in the last three. The first shower comes within some twenty minutes, so a
  ride of half an hour has one. It is always under the painted sky. Whoever
  comes in later, or whose coach skips a step, has the weather of that moment;
  it goes there quickly, not at once (`weather` in `screens/ride.js`). The
  drawn road and the sound of the ride follow it.

### The light

`lightOf` in `sky.js` gives the light of a sky, also of one on its way to another.
`view/light.js` writes it once a frame into one block of uniforms that
every program has (`SCENE` in `view/shaders/scene.js`, where each is
explained), so `setSky` of `world3d.js` gives it another light with nothing
built again.

- **The sun** stands by day as high as at noon where the route lies in the
  season, no higher than on a Dutch summer's afternoon, low in the morning and the evening.
  It lights what faces it and is not in the [shade](#shadows), and a little
  what is behind a leaf; low it is weaker and redder; under a grey
  sky there is hardly any. **The sky's** light falls from above, bluish when
  clear and as strong as all of it when grey, and what **the ground** throws
  back from below, as much as a place lies open to them (a wall less at its
  foot). They add up as light does, so a colour is multiplied by the root of
  their sum (`light`, in `scene.js` and, for Node, `shade` in `sky.js`). The
  eye goes along with less light (`EYE`), so an evening is darker than noon
  but not as much as it is.
- **Wet**, each material is darker (`dark` in `MATERIALS`), and a road shows
  the sky, with puddles in its low spots; it dries from the high ones.
- **The haze** thins with height
  above the eye: looking up at a peak it is thinner than on the level,
  looking down into a valley thicker (`HAZE`). Towards a low sun it is
  warmer and lighter, away from it cooler (`hazeTo`). Clear air
  dims blue more than red, so what lies far off turns blue before it fades;
  a grey sky's droplets dim them alike (`AIR` in `sky.js`).
- **A colour grade** of the time of day and the weather (`GRADE`), as a
  camera has: how light, how contrasty and how colourful the world's own
  colours come out, lit, along an S from black to white that keeps both ends'
  detail. It does little, as the colours are photos' own. Before it what is
  lit past `SOFT` gets lighter ever slower, so a white wall in a low sun is no
  white patch. The sky is a
  picture made like a photo and the haze meets it at the horizon: both are
  only made lighter or darker, as fitted on photos
  ([generated](generate.md#the-grade)). The names and the rain on the canvas
  over it have none.

The drawn road (`view/world.js`) has the same sky, light and season in its
own colours (`palette`), greyer and darker in the weather (`tone`), without
the grade, which is of the 3D world's colours. Night is not among the times.

## Drawing it (`web/js/view/world3d.js`)

Its code comes with the first ride in 3D that is planned or begins
(`load3d` in `web/js/view/choice3d.js`): the home page and a ride on the drawn
road load neither this nor what builds the world, which only the worker does
(`test/files.test.mjs` holds them to it).

One WebGL2 canvas fills the screen, under the drawn world's 2D canvas, on
which the names and the rain are drawn as on the drawn road. Its shaders are
in `view/shaders/`, by what they draw: the ground, roads and houses, the
trees, the riders, who is along the road, the boards (signs), the sky. The textures' units: 0 a
sign's own, 1 the shadows, 3 the sky's, 11 the shops' words, 12 and 13 the pictures of the
trees far off, 14 and 15 while the pictures are painted, and those of the [pictures](#pictures) (`UNITS`).

**A picture, pass by pass** (`web/js/view/passes.js`). `PASSES` is what is
drawn, in order: into the sun's maps; the land, the roads and the houses; their
fittings; what lies flat on the road; the riders, who is along the road; the
sky, where nothing is; then what one sees through: the trees and the plants,
the signs. What is whole comes first and throws no pixel away, so a GPU knows
soon what is hidden. Each pass gets the `Frame`: who looks and from where,
the programs with their numbers set (`use`), and what to count. What is in
sight, by `LEVELS`, is said in one place for the page and for the test that
counts it (`inSight` in `engine/world/drawn.js`): of the ground, the roads and
the houses the blocks in the picture, those further than `FAR_AT` with a
program that has their pictures' means but not their detail nor shadows. The
models of the riders and the trees have each corner once (`indexed.js`).

The camera aims at the part of the picture the riders' row, the numbers and
the buttons leave free (`lens`).

**The riders** (`web/js/view/rider3d.js`) are a model of a person on a racing
bike, 1.7 m to the helmet relaxed in the saddle: a man or a woman, fine where it is
drawn large (`FINE` in `world3d.js`), and coarse further off, at the low
detail, while frames are slow and for its shadow.
Its parts hang on bones that `pose` puts where the cranks are, as fast as
the rider pedals; the wheels turn as far as the rider goes. By its effort a
rider rides relaxed, its back some 45° ahead and its hands on the hoods;
racing, low and in the drops, its elbows bent, its hands going there round
the front of the bars; or sprinting, as low, out of the saddle and ahead of
it, the bike rocking under it (`riding`, `MODES`). It looks as its
name says (`lookOf`; its id where it has none), the same on every screen,
as a man or a woman, with the skin, the hair and the kit the rider chose
in the wardrobe (below), or the company of a ride alone has as the riders
they are named after (`RIDERS` in `engine/company.js`), in a kit by chance
that goes together (`outfit`); and where nobody chose, by its name:
its jersey in its colour, with a second in one of the first `DESIGNS`; its
shorts, socks, shoes, gloves, helmet and glasses, skin and hair, as they
go together; how long its sleeves, shorts and socks are, and how it holds
its head, elbows and back. Mine is a little thicker as I am heavier, by
the weight in my settings, which only my device knows; the others, whose
weight is not sent, are of one build. A corner of the model knows only its part
(`PARTS`): the shader dresses it by where on its bone it is (`DRESS`), the
jersey's design too, soft at its edges, so ten riders in ten kits are the
same ten draws; and lights each pixel by the way it faces there, in the sun
and in the shade.
The skin, the hair and the tyres are of something (`KIT`): its
[picture](#pictures) is laid on it in the part's own frame, along its
three axes, each counting as much as the part faces along it, and gives its
paint the skin's, the hair's or the rubber's light and dark, the colour as it
was (`worn` in `RIDER_FS`). The bike's frame, the helmet, the shoes and
the clothes are their smooth paint alone, and when frames are slow
(`plain`) all is.

**The wardrobe** (`web/js/screens/wardrobe.js`, in the settings' tab of the
rider and in the first questions) shows the rider, on a canvas of its own
that turns slowly or by a swipe (`web/js/view/fitting.js`; the drawn road's
flat rider without WebGL2), and what it wears: small numbers that
`web/js/engine/kit.js` names, kept with the rider's settings and sent to the
group with the profile. The drawn road's riders (`web/js/view/rider2d.js`)
wear the same. In a group two may wear the same jersey: each keeps it, but the
later one's dots, tiles and lists have its colour lighter or darker (`apart`).

**The signs** (`web/js/view/signs3d.js`): what is on each board or stone, a picture
drawn by the app, lit as it faces. It is worn by the weather as what it is made of
is (`SURFACES`, `weather`), of only its light and dark, so it keeps
its paint's colour; with a model's picture of it, where there is one, it is
drawn again (`surfaceOf`).

### Pictures

What the ground and the roads, the houses, the riders, the trunks and the
leaves are of is in pictures, each some metres to a side with edges that
meet, which the app paints itself, on the GPU, once a world comes
(`web/js/view/pictures.js`), one by one, so that the page goes on; the world
waits for them, a few seconds at most (`PAINT_WAIT`). What
each shows is a few lines of shader, `web/js/view/paintings.js`: stones,
bricks and grains from noise that repeats, and over it what is strewn there,
blades of grass or fallen leaves, one by one. The sprays of leaves and the
plants are drawn on a canvas (`web/js/view/leaves.js`). `web/js/view/paint.js`
paints them, all of a kind in one array, in 8 bits with mipmaps: each brought
to the colour it is to have on the whole (`plain`), so that far off and near by
it is the same land, its larger patches evened out, so that it shows no pattern, in its alpha how high each spot is, and in a second array
how steep, from which the ground, the roads and the houses near by take the way
they face in the light. Of what lies over a paint of any colour (a house's
front, the riders' kit; `worn`) it holds how light it makes the paint, and
what is mortar.

One more kind is wider than all of these: the wear of the land and the roads,
and the clouds (`WIDE`).

Where the server has a model's picture of one of them
([generated pictures](generate.md)), that takes the place of the app's own as
it comes, of a photo only a part of its light and dark (`PHOTO`), as high as it
is light. They are asked for each time, one by one: what is not there stays
painted. With the textures turned off (*Settings → View → Textures*,
`textures3d`) only the trees, the plants and the sky have theirs, and when
frames are slow (`plain`) none but the sky.

### Life along the road

Who stands and drives there
([above](#building-it-webjsenginesceneryjs-in-a-worker)) is drawn by
`web/js/view/actors3d.js`: each kind a model made in code
(`web/js/view/models3d.js`) at its real size, in full near by, plainer
further on and a few faces far off (`REACH`), as many times as there are of
it in one draw, each with its own colours (`COATS`, `looks`), as its seed
has them. In the cold and the rain people are covered, and in the rain half
of them stand under an umbrella. The shader (`view/shaders/actors.js`) moves
them, each part about its joint: heads go down to the grass and up again, a
cow walks on a little and turns round, tails, wings and wheels, arms that
wave and clap, flags. Who stands still is looked for again only when the
camera has gone some way; the cars, the flocks that fly up and the birds
that circle are put in their place for each picture, by the ride's clock,
which is the same for all. They are lit and throw shadows as the riders do.
One that comes or goes covers more or less of each pixel, at its full size.
They have a dim patch under them, so they stand on the ground also where no
shadow falls. While the riders stand still they go on, at fewer pictures a
second (`ALIVE` in `world3d.js`); at the low detail, and while frames are
slow (`plain`), there are fewer, plainer ones.

What fans painted on the road (`web/js/view/letters3d.js`) lies on it as
strips that follow it, all words in one picture made in the app, worn by the
wheels. In some of the places for a name stands the first name of a rider of
the group, but not of the company, who have those of known riders.

### Trees and plants

`web/js/view/trees3d.js` has the shape of each kind: limbs that taper and
fork, and cards, each with the [picture](#pictures) of a spray of leaves,
needles or, of a tree bare in winter, twigs (`SHEETS`), in bunches at the ends
of its boughs. Each spot faces out from the crown and is the darker the deeper
it lies, so a crown is lit as one round thing, warm where the sun falls on it
and cooler within, and a leaf with the sun behind it lets some through.
`web/js/view/forest.js` draws them, at three distances (`LEVELS`): near by in
all their leaves; further on in fewer, larger ones, at the same places; and
from `mid` on as a picture of the kind, two triangles turned to who looks.
Those pictures it makes itself at the start, once the leaves are painted, of
the near models, from eight sides, with their colour and the way each spot
faces, so that they have the light, the shade and the season of what stands
near. One goes over into the next card by card, each tree at a distance of its
own, so nothing pops. Which trees are near is looked for again as the camera
goes and turns; those out of its sight are left out.

A plant is cards that stand on their foot, with its picture, and grow out of
the ground as the rider comes nearer, up to `plants` off. Each picture is
changed as the tree's or the plant's colour is from the plain one of the
picture, as the ground's are ([materials](#materials)); on a card only as much
as a pixel has colour, so that the season turns the leaves and not their grey
twigs. Leaves and plants go with the wind, in gusts that run over the land,
near by; not for who asked the device for less motion. What hangs between the
camera and the rider is left out, so that a crown over the road hides nobody.
When frames are slow (`plain`), all but the nearest are their pictures, and
there are no plants.

### The sky

The app paints it for each pixel that nothing else covers, by the way that
looks (`rays`, from `lens`; `painted` in `view/shaders/sky.js`): the colours of
the sky (`lightOf`'s top and low), deeper overhead, the haze's at the horizon
and below it, where the land fades into it; the sun; and the clouds. These are
one picture as wide as `SKY_WIDE` (`WIDE`, `CLOUDS` in `view/shaders/scene.js`),
seen from below, that drifts with the wind as one rides. How much of the sky
they cover, from none to all, is one number of the light (`cover` in
`engine/sky.js`), so it may change on the way: what of the picture is thicker
than that leaves is cloud. *Cloudy* is broken cloud: nearly half of the sky,
blue between them, so the sun is out most of the time. A cloud is lit by how much of it lies towards the
sun and the top of the sky: a bright rim, a grey foot. While the sun shines
the same clouds throw their shadows over the land, the trees and the riders
(`shaded`).

Where the server has a model's photo of the sky all the way round for this
time of day and weather (`web/skies/`, `skyPicture` in `engine/sky.js`;
[generated pictures](generate.md)), that takes the place of the painted one,
but not under broken cloud: a photo's clouds stand still.
It reaches from the horizon some 60° up, as many pixels a degree up as round;
its middle is where its sun is, or the light behind its clouds, and the app
turns that towards the sun of the ride (`lightOf`). Near its top it goes over
into the sky's colours; just over the horizon it has the haze's.

### Materials

Each material has its [picture](#pictures) seen from above and
a plain colour: the one the world gives that land in summer, or that road
where nothing changes it. A point of the ground shows the pictures of its
triangle's corners' materials, each changed as the colours of its own corners
are from its plain one (`toward`, `tint`): as much lighter or darker, and what
of their colour that leaves added, as much as a spot is light; under what is
lighter, as snow, its own hues fade. So a picture shows its own colours in
summer, also where it borders another land, and the season and the region
change it as they change the world's colour, its details as they are. Where two
meet, the higher spots of each stand over the lower of the other: grass over
gravel, not a blur of both. Water ends at a shore, at the foot of a steep one, else drawn where it is half of
what lies there, with the land dark beside it. On a steep face a picture is
seen from the face's front, not from above. The lines' paint wears off at its
edges, and the road shows through (`paint`). A wood's floor and a vineyard's soil (`under`) take
only how light it is: their land's colour is that of the crowns and the vines
over them, which turn in autumn while what lies under them does not. Some
hundred metres off, where one sees those and not the floor, it has their colour.

So that no two metres are the same, each picture is laid twice, shifted by a
noise fixed to the ground, the higher of the two where both are as near, and
by whole stones where they lie in a bond (`step`); and over all lies the wear,
much wider and turned: the cracks, seals and patches of asphalt, the lush and
the dry of the land (`GROUND_FS`), and far off one wider still. On a steep face
the pictures lie against it, their rows level, not from above, so a rock's beds
are not drawn out. Near by the light falls on their stones and
furrows by how steep they are; some hundred metres off a picture goes over
into its mean colour, which the far ground has too. In the rain a road shows
the sky, blurred, the more the flatter one looks along it, as much as its
material shines; where it lies low, by the wear and its picture's height,
stands water, a mirror.

Water (`waves` in `GROUND_FS`) is its own colour under what it mirrors: the
sky, the more the flatter one looks along it, on waves of a few lengths that
go as fast as such waves do, and a low sun, in a path as wide as the waves are
steep. The far ones are too small to see; there they make the mirror rougher
instead. A ditch lies still between its banks, and mirrors less of the sky.

Paving stones are clinkers of baked brick, in herringbone, where a region has
those (`paving` in `engine/looks.js`), else setts.

A house's walls and roofs have pictures of what they are made of too
(`FRONTS`), their rows level along each face, the picture's top up: down a
wall by the height, down a roof's slope by the way seen from above, so on a
steep roof it is drawn longer (`front` in `GROUND_FS`). They lie over the face's
own colour, so a region's houses keep their colours.

### Shadows

`web/js/view/shadows.js`, as games do it: the world is drawn as the sun sees
it, keeping only how far off things are, and a spot further from the sun
than what is kept there lies in the shade. Three such maps lie round the
camera (`LAYERS`): the riders alone, fine, every picture; what stands still
near by, with the leaves, between which the sun comes in flecks (`fleck` in
`shaders/trees.js`), and the bridges and walls of the road; and all of
it further off, coarse. The last two are drawn again only when the camera
has come some way, the sun has gone round a little, or a piece of the world
comes, and then beside the ones that show, a part each picture (`parts`), so that
no picture takes longer for it. Their edges are soft, over some pixels of the
map, and where one map ends it goes over into the next (`sunlit`). What is less
wide than `THIN` (wires, bars; `Pen` in `things.js`) throws none: a map would
keep a row of dashes of it. What lies in a shadow has no sun, so the shadows
fade as the sun does; on water only some less (`WATER_SHADOW`). There are none
under a grey sky nor at the low detail; under a rider there is always a dim
patch on the road.

### Riders and camera

The riders keep to their side of the road (`lane` of the build), each on a
line of its own across it, and go round each other
([physics](physics.md), "Across the road"), on the asphalt also where it is
narrow, and near its middle in a tight bend (`leewayOf`, `acrossAt`,
`pathAt`); they lean into a bend by their speed,
and a little as they move aside (`leaning` in `bunch.js`); in
a country that keeps left (`keepsLeft` in `lands.js`) the mirror of it, and
its posts and signs stand on the left. The road and the world are not
mirrored. Every rider in front of the camera is drawn, behind me too, so
one coming up shows as soon as it is in the picture
(`web/js/screens/ride.js`).

Where the road turns back on itself (the end of a road ridden back, the seam
of a lap that goes out and back) everyone rides a half circle just before the
end, from one side of the road to the other, as long as the metres ridden
meanwhile (`placer`'s `ride`); the camera rides it too, further out.

The camera rides behind and above on the road, looks ahead and a little
down, looks up with a climb, and turns after the road softly, in a hairpin
no further than keeps you in sight. A tap on the picture gives the wide
view: the camera back over your group and the nearest group behind
(`wideBack`), higher the further back (`upFor`), the lens opened as far as
it must to keep you all in. Heights are drawn a little higher than they are
(slopes look flat on a screen), in the shader.

Each frame a block out of sight is left out by its box; the road is drawn a
little up with a polygon offset, the lines on it; the small things of the
blocks near enough; the sky; the trees, near by as models, the rest as their
pictures; the haze. While nothing moves, the riders neither, the
picture is not drawn again. Pixels: as many per CSS pixel as the screen has,
up to `SHARP`.

A world is made for a route of `routes.json` by its id (`worldOf`), and only
when the route lies in it. A phone takes the GPU from an app that is away, or
when it is short of memory: then the world is built anew. Without WebGL2,
module workers or `DecompressionStream`, or when the GPU is taken again soon
(`LOST_AGAIN` in `web/js/screens/ride.js`), the drawn road goes on and the
setting goes off.

## The drawn road

In 2D the road goes through its own land too, in flat colours and few
shapes: fields, woods and vineyards in squares of 20 m, the houses, churches
and roads beside it, water with dams and piers, rails with a train now and
then, and the hills or the skyline all round. `web/js/view/world.js` paints
it on a 2D canvas, with `web/js/view/blocks.js` for what stands on the land,
along the line of the 3D world, with its camera and lens (`line`, `camera`,
`lens` in `scenery.js`); the riders keep to their side of it, as wide as it
is (`path` in `around.js`). Its colours are its own, by region
(`web/js/view/flat.js`), not the photos' of the 3D world.

It loads no world. What it needs is in `roads/<id>.json`, some 7 to 33 kB
gzipped: `around`, which `routes/around.mjs` makes of the route's world when
`node routes/routes.mjs` builds the routes (its parts are named there), and
`water`, `[from, to, piers]` in metres of the road, where it has water on both
sides (`waters` in `scenery.js`, `waterAt` in `route.js`). A road by a slope
lies on the land as in 3D: near it the ground is as high as the road, of two
legs of a hairpin the lower.

`web/js/engine/around.js` opens it as a `Land`, and makes each square as it
comes into sight. Our road is what the map says it is: setts in rows, gravel
with two worn tracks, a red cycle path in the Low Countries, the lines, red
lanes and rails that stretch has, as in 3D (`stretches.js`); a pavement along
it where houses stand by it in a town (`street`), elsewhere an edge of darker
grass and grit; a rail or a low wall over a drop. Where the route comes back
on its own road the road is drawn once, and where it runs into itself the two
are one surface. A road beside ours over the water lies on a deck as ours
does. A rider's own GPX file has no `around`: its land is made by rule along
its real line and heights (`Made`), and the open road and the home page go
straight through a polder (`Polder`).

The squares are painted from far to near by how many squares off they are,
across and along together: nothing on a square can hide what is on one farther
both ways, so a hairpin's upper leg, a dip and a bridge come out right at any
height. The road is cut along the squares and painted with the one it lies
on, and so is a house that is long or near by. What else stands on the land
follows the nearest square it touches; what has its foot behind the road's
edge, as a tree below it, comes before the road there.

Who grazes where is one for both pictures: `web/js/engine/herds.js` places
the animals of the region (`herds` in `looks.js`) field by field, the same for
every rider; also the flocks that fly up as one comes by, the tractor and
the train. They stand still for who asked the device for less motion.

Where a device does not keep up, the picture is drawn coarser (`Pace` in
`engine/pace.js`), as the 3D world.

## The road's surface

`roads/<id>.json` has where a route's road is no plain asphalt: `surface`,
`[from, to, kind]`, made by `surfaces` in `scenery.js` from the route's own
road in its world (`own`). The kinds are those of Overture's
`road_surface`: `paving_stones` (clinkers, setts and cobbles), `gravel`,
`dirt`, `unpaved` and `metal`. The bake takes them, as the road's class, from
the map's road that the route rides at each point (below); `surfaces` closes
small gaps and leaves out short stretches.

The app rides them: they roll harder ([physics](physics.md#the-roads-surface)),
the profile names them, the road has their colour and no lines, and in 3D
their picture.
Its class for how it looks is the map's without its slips (`steady`); a
road looks the same where the route leaves it (`roadOf`).

Lines lie across it, in 3D and on the drawn road alike
(`web/js/engine/lines.js`): a white one at the start, black and white
chequers at the finish, and where a climb (red), a sprint (green) or a
stretch of cobbles (yellow) begins a band, where it ends chequers. The climbs
and the sprint are those that are timed ([physics](physics.md#racing)); the
cobbles are not timed. Clinkers of a Dutch street are no cobbles here.

Which road that is, `follow.js` finds: the likeliest way along the map's
roads as they join, near the route and as long as it between two points. So
we ride the cycle path, not the road beside it or one we cross. Roads join
where their lines share a point. Where no road is near, the class is not known.

## The resource meter

Off unless chosen: *Settings → Screen → Resource meter*. Once a second it
shows the frames a second, the main thread's time a frame, the GPU's time
where the browser tells it, the picture's triangles (without those of the
sun's maps) and draws, the pixels per CSS pixel,
the level of detail, how long building took and, of a world in pieces,
which are there. It is there to read: a tap on it is one on the picture.

### Sharpness

How many pixels are drawn to a CSS pixel is chosen under *Settings → View →
Sharpness* (`SCALES` in `choice3d.js`), the next frame has it. *Automatic*
is the screen's own, up to 2; a choice above that is drawn finer than the screen and
shown smaller, which smooths the edges and costs that much more.

The picture is drawn some 30 times a second, at every so many refreshes of
the screen (`Beat` in `engine/pace.js`). Where that does not work out, on a
weak GPU or with software rendering, less is drawn by itself (`Pace` there),
step by step (`ladder`): fewer pixels, down to one a CSS pixel; no grass and
fewer people and animals; no shadows, loose leaves and pictures of the ground
and the houses; and then fewer pixels than one. More again when it keeps
up, waiting longer each time so it does not swing to and fro, and never more
than chosen. A phone that gets hot, which only the apps can tell, is down some of
these steps until it is cooler. The drawn road has fewer pixels the same way.

## Checking it

`test/ui/life.mjs` looks at who is along the road at the top of the Alpe.
`test/budget.test.mjs` counts the triangles of a picture at 40 spots of three
routes, against `LEVELS`.
`make views` (`test/ui/views.mjs`) draws every route's world at fixed spots,
as the rider sees it, and compares each picture with the one approved
before: a change made for one place shows where else it changes the world.
The spots are many spread along each route, its first bridge, stretch of
setts and hairpin, and those the check names. Its report shows few: the
views that changed most, beside what was approved, and some other changed
ones at random; with `--refs` beside a street photo of the place and
Google's 3D map of it, where a token and key are given. The pictures stay
outside git, with the worlds' data.

`node test/ui/profile.mjs` says what it all costs, to look for waste after a
large change: what the home page and a ride load, the main thread's time and
the garbage of a picture and by which functions, and of each world and level
of detail its build, its memory, its triangles and draws by kind; with
`--parts hour`, whether an hour's ride leaks. `--root` measures another
checkout, `--beside` sets the numbers of an earlier run beside these.
