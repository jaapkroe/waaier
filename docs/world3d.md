# The 3D world

Every route in 3D, made of what is really there: the ground, the road, the
houses, the woods, the water and the bridges. Nobody modelled it by hand: a
script reads the map, and the app builds the rest on your phone while you clip
in.

You see it unless you choose 2D or street view (*Settings → View → World*). It
is drawn in the season, the light and the weather of the ride.

Three steps:

1. **Bake.** A script takes what the map has round a route and packs it in one
   file (`routes/`).
2. **Build.** When a ride begins, a worker makes triangles of that file
   (`web/js/engine/scenery.js`).
3. **Draw.** The GPU draws them, some 30 times a second
   (`web/js/view/world3d.js`).

Numbers live in the code: what each level of detail builds and draws is one
table, `LEVELS` in `web/js/engine/world/levels.js`.

<img src="screenshots/strade.webp" width="600" alt="Four riders on a white gravel road in Tuscany, in the evening sun">

## From the map to the app

    <id>.json   all of a route: its road's points, the settings of its world
    route.py    Overture's roads → routes/<id>.gpx, for a route over them
    bake.mjs    Overture Maps (OpenStreetMap), ESA WorldCover, Mapterhorn's heights → web/worlds/<id>.bin

All three are in `routes/` ([how](../routes/README.md)). The worlds are not in
git: `make worlds` makes them. The bake itself is `web/js/engine/bake.js`, which
the server runs too.

A `.bin` is gzip. Inside: the length of the header (u32, little-endian), the
header as JSON, and grids:

- **near**: a height every 10 m, in decimetres, each as the step from the one to
  its left;
- **cls**: the kind of land every 5 m, one byte each;
- **far** and **view**: the mountains round it, coarser, and coarser still up to
  100 km off.

The bake sets right what the height map has wrong: the sea lies at 0 m
(`level`), a canal through a town a quay's height under its streets (`dig`), and
a mountain far off has no needles (`blunt`).

The header has the houses with what the map knows of each, the roads, rails,
streams, trees, fences, power lines, lamps and benches, the shops and churches
by name, the towns, and our own road with its class and surface. `decode` in
`scenery.js` reads it, and `bake.js` says how each part is packed.

### Overture in JavaScript

Overture Maps comes in Parquet files of many gigabytes, of which a route needs a
corner. So Indoor Tourist has its own small readers: `parquet.js` for the files, by
byte range, `zstd.js` for their pages and `wkb.js` for the shapes. A plan says
which parts of which file may hold something in a box. The server makes it, or
`bake.mjs` does without one. The tests read small files made by
`test/data/make.py` and `test/zstd.py`.

### A route of one's own

The server bakes the world of a rider's own GPX the same way (`routes/bake.mjs`;
[the server](server.md#worlds-of-ones-own)). It is a prototype. The settings
follow from the route: the country from Overture's borders, the region from the
country, the heights and what grows there (`styleOf` in `places.js`), and mountains round it when
it climbs far. It works anywhere on earth ([region and
country](#region-and-country)).

A route that fits in a box of 20 km a side (`SIDE` in `bake.js`) is baked whole. A
longer one is baked in pieces of some 5 km that fit together at their edges, so
the first is there sooner. One of ours is always one file, and may be longer
where its box is narrower. The bake reads the map a part at a time, so it needs
memory for the box and not for the country.

### Worlds from the server

Load a GPX or FIT file and the app sends its points to the server, if that bakes.
A bar under the route says how far the bake is. A world is known by the hash of its
points (`web/js/worlds.js`), so everyone who rides that route in a group gets
the same one, piece by piece as it comes. Until then they ride the drawn road.

A GPX without heights gets them from the server's height map, drawn straight
over the bridges and through the tunnels of the map (`profile.js`). Without a
server that can do this, the route is flat, and the app says so.

### A world in pieces

A ride on a long route holds a few pieces of its world and lets go of the rest,
so 100 km costs no more memory than 15. They come from one file or from many:

- **One file**, the usual: the world is built in stretches of some 5 km once the
  route is longer than 10 (`stretched` in `engine/world/pieces.js`). Before each
  build `crop.js` cuts the world to the stretch and 1500 m round it, so a build
  costs what the stretch does. Our own road is looked at all along the route, but
  shaped and drawn only there. On a lap the first stretch begins 1 km before the
  line, so whoever waits there for the start needs only that one.
- **Many files**, when the server baked a route of one's own in pieces: each is
  built whole.

`Held` says which are there: the one you are in, the next, the one behind, and
on a road that winds back past itself, as through a town, the ones beside you;
five at most. They are built one after the other, each by a worker that then
ends, so what it held is free again. Where the piece under you is not built yet,
as after a jump, the picture is dark, with a bar; where the server still bakes
it, the drawn road shows.

The pieces overlap, and each draws only what lies nearer its own stretch of road
than those of the pieces that can be there with it (`shareOf`). So nothing is
drawn twice, and a tile of the ground with nothing of its own, a third to two
thirds of them, is passed over with all that would lie on it (`tileOwn`). The far
ground comes from the piece you are in, and lies lower where a near one is: it
fills what is left. In a world without mountains it is the world's own ground,
coarse (`farOf`).

### Exploring

Who explores chooses the turns, alone or [for a group](#exploring-as-a-group). `graphOf` in
`web/js/engine/explore.js` joins the roads of a world where they share a point,
without those no bicycle may ride (a motorway, a footpath, steps), and stops
short of the edge of the world. Each road has heights of its own, so it is as
high wherever you come from.

You start where one of our routes does, or at any place you tap on the map
(`screens/start.js`). Such a place has no world: the server makes the square of
land round it as soon as you choose it, and that is the world you begin in
(`frameAt`). You begin on the nearest road that leads somewhere (`startIn`).

Past that edge lies more land, in squares of 4 km in the frame of the world you
began in (`world/squares.js`). While you ride the app asks the server for the
nearest one that is missing within 3 km, one at a time (`fetchLand` in
`screens/explore.js`), and the server [makes it](server.md#worlds-of-ones-own).
A square's file has the land round it too, so it lies over its neighbours, and
the files that come in a place are made into one world, in which the one goes
over into the other (`joined` in `world/crop.js`). A square's roads are read
from that, so they are as high as the ground that is drawn; they are cut at its
edge and joined to those that are there (`join`). Nothing that was there
changes, so nobody moves, and what stands beside a street stays where it is.
Where no land comes in time, or the server makes none, the road ends as at any
dead end.

`Explorer` lays a route over them that grows ahead of the rider. So speed, slope,
trainer, profile and recording know nothing of it.

A junction is everything within 30 m of where you come on it: a crossing, a
roundabout, two roads and their cycle paths. Its ways on are the roads that leave
that (`#ways`), of two side by side the likelier, and none that soon ends. You go
straight on, the same kind of road first, then the larger. Left and right take
the others, the squarest first and pressed again the next, until 15 m before it.
Where the road ends, or the land there is, you turn round.

50 m before a junction, or as soon as you are past the one before it, a plate
lies on the road with an arrow for each way on there, yours the clearest. From
the plate on lies the way you take, a band that turns with it until it is clear
of the others; at the junction a white arrow points along each of those. You see
them from some 90 m before it. The arrows on the buttons point the way their
turn goes. Where you turn round there is a barrier. All this
(`view/guide3d.js`) is drawn over the world and is no part of it: that looks the
same whichever turn you take.

The roads round the rider are finished as a route's own road is, with their
sides, lamps, trees and cars (`Explorer.window`): the nearest ones, and the way
ahead first, as many km as `roam` in `LEVELS`. Before that runs out the next
window is built from the world's file, and takes the place of the old one in one
picture (`#wander` in `view/world3d.js`). What stands beside a street goes by the
metre along that street, so in the next window it is still there. A window that
is not there in time makes the road end where the last one does, and you turn
round.

A server that makes no worlds has only the starts of our routes.

Who rides a route explores too once past its finish, or past the end of a road
that is no loop (`endOf` in `engine/race.js`). `onward` lays a route that begins
with the road as it was ridden, so every metre stays where it is, and goes on
over the roads of the same world, as high as the route ended. The app fetches
those roads some km before the end (`roadsOn` in `screens/explore.js`), and the
world of the route is the first window. You get the buttons past the line.
Where no road of the map goes on from the end, as on the track of a velodrome,
or the route has no world, you ride the road back.

#### Exploring as a group

A group rides one road, the same on every phone. Who leads, the coach or else the
host, has the three buttons, on the bike or from the side; the others see on the
road and in the line over it which way it goes. A turn counts for who rides in
front: it can be taken until 55 m before the first rider gets there. What was
chosen, and which land came, goes [through the server](server.md#exploring-together)
in one list, and each phone lays its road by that (`Way` in `screens/explore.js`,
and `shared` of `Explorer`). So it waits for no world: where a window is not
built in time the road goes on over the bare land. Who cannot ride yet, as the
roads are on their way, is [waited for](server.md#the-start).

## Region and country

A village in Tuscany should not look like one in Limburg. That is in two tables
in `web/js/engine/looks.js`, and no other code asks where it is. Each entry
names the photos its values rest on.

- **The region** (`REGIONS`): what the land and its builders make. Walls, roofs,
  windows, gardens, setts, verges, the colours of the land and which trees grow
  where. A place that builds differently from its region, as Podhale does, has
  an entry of its own (`OWN`).
- **The country** (`LANDS`): what the rules of its roads make. Lines, guard
  rails, posts, lamps, town signs, bus stops, number plates, and the side you
  keep to.

Our own routes name their region. Anywhere else on earth it follows from the
place (`styleOf`), by two things:

- **What grows there** (`biomes.js`): of each half degree the realm and biome of
  the Ecoregions map, such as taiga, steppe or monsoon forest. `NATURE` in
  `places.js` says which region's land that is: its trees, ground, verges, rocks and animals.
- **How the country builds** (`BUILDS` there), for the houses.

The two are joined, so a road in Colorado has North American houses of boards
among the pines of the Rockies, and one in Marrakech the flat roofs of the desert
among olives. Trees grow higher up a mountain nearer the equator (`treeline`).

A country without road rules of its own has those of one it is like (`LIKE` in
`countries.js`).
Only the side you keep to is always its own. The regions and rules without a photo
are as they are known, and say so.

What neither says about one stretch of road is in
`web/js/engine/stretches.js`, by its place on earth: no lines here, a rail on
that side there, red lanes for cyclists, a dike along it, a roof of rock. So
every route that rides there has it, a rider's own too (`stretchesOn`).

## Building it

`build` in `scenery.js` goes through the stages in turn, each in a file of its
own in `web/js/engine/world/`, named after what it makes. They hand on one
object, `W`: each takes from it what earlier stages left, and leaves what later
ones need. All of it runs in a worker, so the ride goes on.

### The roads

The map says how a road looks: as wide as its class, of its surface, with the
lines its country paints (`lookOf` in `classes.js`). `stretches.js` adds what
photos show and the map does not say. All are made by the same code (`ways.js`),
ours is one of them, and which one we ride changes nothing.

Each road is a band. Where two meet, the corners are filled with a round kerb, as
a road builder would do it (`junction.js`). Then all are cut out of each other,
the higher class on top, so that no two lie in the same place and flicker
(`paving.js`; Clipper2 and earcut in `web/vendor/` do the shapes). The map does
not say who gives way, so the likeliest main road keeps its lines through a
junction: the one of a higher class than the others, or else the one that goes
straight on. A road that stops in the map narrows there and is grown over.

A route's points wobble a little, so its line is thinned and its corners are
rounded: straight is straight and a hairpin is a curve. The camera and the riders
follow it, and the map's roads we ride are laid on it (`ridden.js`). Along a main
road ours is a strip of its own, a cheaper mesh of the same road (`road.js`);
where we turn off it or cross it, the junction lies there as for anyone.

A stretch you ride twice is drawn once, at one height. In a hairpin tighter than
the road is wide the two legs share their asphalt. Where the road passes over
itself it is a bridge that follows it round and up. A needless spur into a side
street is cut out (`route.js`).

Where ours rides a bridge of the map's, or runs high over water, it is a deck on
piers with a railing, or a low wall in the hills (`bridges.js`). The other roads
of that bridge lie on the same deck. At its ends the land comes up to it. The big
ones look like themselves (`BRIDGES` in `landmarks.js`), and a deck with two
towers astride it becomes a suspension bridge by itself.

### The road's cross-section

Beside every few metres of road lies what belongs there (`sides.js`,
`roadside.js`). In the country a worn edge of asphalt, grit and grass, and in the
Low Countries now and then a ditch. In town a kerb, a pavement and a garden or a
wall; a footway of the map right beside our road is that pavement. Between ours
and another road close beside it lies one level verge. The road itself is round, so
water runs off, and tilts into a bend; what stands or rides on it follows that
(`riseOf`).

In the hills the road was cut into the slope. Where the land rises beside it a
low face holds the foot of that slope: rock, a bank of earth or a wall of stone,
as the region has them (`faces.js`), and high only where the land is a cliff.
A bank is grown over as the land it is of, one in a wood with moss, as leaves
slide off it.
Where it drops there is one below you. A face comes up from nothing at its ends,
and where two kinds meet the firmer runs on before the other. Along a lake or a
river the side runs on down into the water. Inside a hairpin the land goes evenly
from the one leg to the other, or up in walls where they are close.

Over a drop or by the water stands the country's guard rail or wall
(`barriers.js`). Over a road hewn into a cliff, as Chapman's Peak Drive, hangs a
gallery or the rock itself (`roofs.js`).

### How the other roads lie

In life a road is level from side to side and even along, and the land is cut and
filled to it. So are the map's (`laid.js`): each has a line of its own in height,
which follows the land but not its bumps, leaves our road at its edge, and runs
level with who lies beside it. The land is then as high as that line, and its own
again a few metres on; our banks and walls are open for it. A path follows the
land closer, and is left out where that is too steep to walk. Steps go up in
treads. Where two roads lie close by at different heights, as the legs of a
hairpin, the land is as high as the lower one and the other stands on its edge.

A road that crosses over ours gets a bridge that clears it, with the land rising
to meet it (`over.js`): the map says that there is a bridge, not how high. A main
road on level land stays level, and there our own route dips under it
(`routes/under.mjs`). Any other bridge of the map's runs straight from where it
begins to where it ends (`planSides`), on a deck with a rail and columns.

Rails do the same (`rails.js`). Where a railway crosses ours level there is a
barrier on each side, but not for a tram. Where the land goes up as no railway
can it is in a tunnel, with a mouth at each end. Of one lifted or closed only the
bridges and the banks up to them stand.

### The track of a velodrome

Where `stretches.js` says that ours is a velodrome's track (`track`), as in the
finale of Paris–Roubaix, it is a banked one of concrete (`track.js`): flat from
edge to edge, steeper in its bends than along its straights, its inner edge as
high as the land. It has its blue strip and its lines, a flat strip and a field of
grass inside it, a wall round it and a bank of earth behind that in the bends. The
road that comes onto it rises to its edge, and there the wall is open. A lap more
runs over the same track.

How high the bank lifts a rider is only how it is drawn (`lifts` in `pack.js`): the
route's own heights, which the trainer feels, stay level.

### The ground

The height map and the route's own heights never quite agree. So the land is
moved to the road's height, over a wide stretch and then in each bend, and
further off it is its own again (`heights.js`): you look out over the valley, not
at a wall of land that is not there. Where a country has measured it closely
(`measured`, which the bake writes in the world) that is right beside the road;
elsewhere the map has treetops in it, and the land comes to its own height more slowly. The towers of a city, which the height map
has as hills under Ipanema and Marina Bay, go first (`bared.js`). Between two
legs of a hairpin the land stays below the lower one, and under a bridge clear of
the deck.

Water lies level, each lake, pond or river at its own height, and a brook falls
as its valley does, evenly along its own bends (`layWater`). It gives way to a road
beside it, and lies under none of the map's roads on its shore, but no further
than its bank, and one too small for the land's cells, or on a slope, is left
out. In a town the shore of a canal, a harbour or a large water is a quay
(`quays.js`): a straight wall from bridge to bridge, that stands out round a
street on its edge, and beside our road is no higher than that; so is a narrow
river's where the town is paved up to it. Elsewhere it is a bank, with reeds in
the Low Countries.
Where the map has the water as high as our road beside it, or too high for a low
bridge of ours, it lies lower there, under both (`lowerWater`). A stream or a
ditch goes down, never up, near our road in a bed of its own (`streams.js`), and
under a road as in a pipe.

The map's kinds of land are taken for what they can be (`settleTowns`): paved
only where it is nearly level, a crop only where a field is wide. In the heart of
a town, where the houses stand wall to wall (`heartOf`), the ground between them
is of stone, not of gardens; in a great city (`old`) all of it is, and its woods
are parks.

The ground is finest beside the road and coarser the further it lies (`small.js`,
`cells` in `LEVELS`), and far off the earth curves away, so that of a mountain
100 km off you see only the top. `G.at` gives the ground as it is drawn. Whatever
stands on it asks that, or it floats.

### Houses

The map knows where a house is, now and then how high, and rarely what its roof
is like. The region fills in the rest (`house.js`): walls and roof, the door on
the street, windows on every floor, shops with an awning and a sign, flats with
balconies, a church with its tower. Houses that touch are a row, with one eaves
line and no windows between them. On a slope the ground floor stays level and the
cellar shows. No two are quite the same, except in a region that likes them so.

The heart of a town can be built otherwise than what lies round it (`inner` in
`looks.js`), as in the Netherlands, with narrow homes under gables. What is large
in an old street is old too (`isOld`), as the blocks of Paris and London: rows of
tall windows over shops. What is higher, or of glass, is an office. Elsewhere a
large building is flats where people may live in it (`isRooms`).

Near the road a house has everything: a thick roof, gutters, steps, a hedge or a
wall round its garden with a path to the door. Where the region has them, courses
of pale stone run through the brick and a moulding lies under the eaves
(`dressed`). Further off it is walls and a
roof, and a wall that nobody sees from the road is bare (`hidden` in
`houses.js`). A house that the map puts in a road is moved to its edge, or left
out; a path goes in at its wall. One in the water is a works, as at a lock.

Some buildings are on the map in parts, as the towers of the Golden Gate. Each
part is then raised from its lower to its upper height. A block that stands over
all the width of our bridge, as Tower Bridge's towers do, gets an arch for the
road (`arched`).

### Fittings

Windows, doors, gutters, chimneys, lamps, benches, hedges and fences: thousands
of them, of a few shapes. So they are not triangles of their own but one model,
drawn many times, at 32 bytes each (`fittings.js`, `fittings3d.js`).

A window is one flat face. Its shader works out for each pixel how deep the
glass lies, what the curtains and the room look like, and what it mirrors. When
it gets dark or it rains, some have the light on.

### Landmarks

The buildings by which you know a road, and which the map has only as an outline
or not at all: the tower on the Ventoux, the church in the lake of Bled, the
winding towers of Arenberg, the stand by the track of Roubaix, the chapel on the
Muur of Geraardsbergen, the cyclists' chapel on the Ghisallo, the Eiffel Tower,
the Colosseum, the Piazza del Campo with its tower, the Rijksmuseum with the
road through its passage, the piers in the Oosterschelde. Each is at its place
on earth (`landmarks.js`), so a GPX of your own that passes there has them too.

### Signs

The town sign as its country has it, with the nearest place's name, a town's
sooner than a hamlet's. A stone at every kilometre of a climb, with how far it
is to the top. A board at each hairpin of the climbs that have them. Both stand
from the foot of the route's largest climb to its top (`climbOf` in `line.js`),
not on the run-in or the way down. They are drawn by the app, and worn by the
weather (`signs.js`, `signs3d.js`). The ride also says them as you pass
(`names.js`).

A name is in letters we read, never in another script (`latin.js`): of a name in
two scripts the Latin part, else the Dutch or the English name the map has, else
spelt in our letters; of what nobody can say there is no sign. One in Latin
letters stays as the map has it, as the sign there says it. The bake asks the map
for these names; a world made before gets them as it is read.

### Streets

The profile has each climb, sprint and stretch of cobbles in the colour of its
lines on the road (`lines.js`), and so has the route choice. Around me the title
over it says where that is: the climb, the sprint or the cobbles, and the street; of a road without a name its number, and where the
map has neither, the route's name (`course.js`, `names.js`). The streets of our
routes are in `web/roads/<id>.json` (`around.streets`, `[from, name]`), which
`routes/streets.mjs` finds among Overture's roads as the bake finds the road we
ride: not a side street, nor the road over a bridge. A cycle path without a name
goes by the street it lies beside, and a crossing or a few metres of another
street do not change the title. A route of your own has no street names, nor has
exploring.

### Trees and plants

Woods are as dense as the land has them, with the kinds of the region and, in
the mountains, of the height: beech in the valley, then spruce, larch, dwarf
pine, and nothing (`trees` in `looks.js`). What a region calls a broad tree is a
lime, a maple, an ash or another, each with its own shape, leaves and autumn,
and a bush may be a hazel or a hawthorn; in a land where they keep their leaves
all year some broad trees are figs and some pines stone pines (`kin.js`). By the
road trees stand close and hang over it, with bushes along the edge; further off
fewer and bigger ones do the job. None grows in a road, a house or a railway.
One that the map has stands where the map has it, at the kerb and on the edge of
a quay too. Elms stand along the canals of an old Dutch town, and palms by a
warm sea.

A tree is a trunk that parts into roots at its foot, boughs that curve out of it
and fork, and many cards in bunches, each light on top and darker below, each
with a [picture](#pictures) of a spray of leaves (`trees3d.js`). On a tall
tree's card that picture lies several times, so that a leaf is no larger than it
is, and the card has a ragged edge of its own (`spray` in `shaders/trees.js`). A
crown's cards stand to who looks, each turned its own way, so that none is seen
from its side; a birch's and a willow's hang; a fir's stand along their bough
and are thin from the side, dark at the trunk and light at the tip, so that its
boughs lie in layers under a pointed top (`STANDS`, `tiers`). There is one model
of each kind, and no two trees of it are alike: each bows its own way, is fuller
here and thinner there (`grown`), and has sprays of its own greens; a fir or a
cypress grows straight. The foot of a trunk has moss.

A tree gains detail all the way as you ride up to it. Every card and bough has a
rank: near by all are there, and the further off a tree is, the more of the last
ones are left out and the larger the others are, so that the crown stays as full
(`THINNED`). One that comes grows from nothing over many metres, so nothing
pops. For the triangles that are not there `forest.js` has models of the first
cards alone (`THIN` and `grades` in `world/drawn.js`). Furthest off a tree is a
flat picture, which the app takes itself from as much of its model as shows
there; that comes first, and then the cards before it shrink away. In winter
they are bare. Nothing hides you: what of a tree or a plant comes between the
camera and you is left out, and what hangs within some 2.5 m of the lens
(`shownAt` in `world/camera.js`). What you pass stays till it is out of the
picture.

Along the road grow the plants of its land: grass, cow parsley in spring,
poppies by the corn, daisies, nettles and dock, where a year has seasons
thistles and willowherb at a wood's edge, pale tussocks where it is high or dry, ferns, bilberry, heather, reeds.
Each kind grows in drifts of its own with little between them (`DRIFT` in
`trees.js`), and the long grass beside the road is high here, low there and worn
away in places. Their cards lean out from the middle, and heather and bilberry
are cushions, so that from the saddle one looks into them and not on their
edges. In the hills and in the south stones lie about. On the fields stand
vines, grain, maize and beets in rows, in spring young grain and rape in flower,
and flowers in the tubs along a town's street. Leaves and grass lean and sway
the way the ride's [wind](physics.md#wind) blows, more the harder it does, or in
a breeze without one (`blow` in `web/js/engine/sky.js`), unless you asked your
device for less motion.

A crown is lit as leaves are (`leaflit`): some of the sun goes from leaf to leaf
into its shade, and looking towards the sun you see it through them.

### The lawn

Round the camera all ground that has grass has blades of it, some 9 to a tuft
(`view/lawn.js`), at the normal and the high detail. They are not in the world
that is built. The ground near by is drawn once from above, with the shader it
has anyway, as a map of its colours, how high and how steep it lies and how high
its grass stands: high on a meadow, low in a wood, none on a road, on water or
in a crop. The blades' corners read that map (`shaders/lawn.js`), so they grow
on whatever ground there is, in its colours. When the camera has gone some way
the map is made again.

The tufts stand on grids over the whole land, closer together and finer near by
(`engine/world/lawn.js`), and one ring grows down as the next comes up, so
nothing pops. They sway in the wind, take the sun's shadows and let its light
through. While pictures come late there are none.

### Life along the road

Who lives, stands and drives there is one plan for every rider, made of the map
and a seed (`actors.js`). So you all see the same cow. There are herds by region
([the drawn road](#the-drawn-road) has the same ones), birds, hens, storks, cars
on the drives and a few people about.

People come out for a race: near the top, in the hairpins of the famous climbs,
at the timed lines, and thicker towards the finish. On an ordinary Tuesday you
get one or two. The arch (its word: `letters3d.js`) stands over the finish, or as
near to it as there is level ground for both its legs.

Cars drive on the roads near ours and towards us on our own, never through you:
they move aside, you make room, and if that fails the car is not there. They
follow the ride's clock, so everyone meets the same one.

`actors3d.js` draws them, each kind a small model at its real size
(`models3d.js`), with joints: cows graze, a marmot high in
the Alps sits up to look round. What is near is also what you [hear](sound.md).

The people are made [beforehand](generate.md#the-crowd): a man, an older one, a
woman and a child, in pieces of which each wears some (`folk.js`). By a seed, the
season and the weather one gets a jacket, a hooded sweater or a shirt, jeans,
shorts or a skirt, hair, a cap, a rucksack or glasses, and colours: most dark, as
beside a real race. Their faces, zips, folds and prints are painted
(`shaders/folk.js`). The same shader moves the arms: it is told where a wrist goes
and finds the elbow. Most stand and wait, with their arms folded or their hands in
their pockets, and clap, wave or cheer as you come near; some film you with their
phone. They look at who comes by. In the rain half of them have an umbrella, and
some have a flag, which streams with the ride's wind.

A car's model has what shows against the sky and the road: its outline, wheel
arches, pillars, mirrors. What lies flat on it (the gaps round its doors, lamps,
grille, spokes, the seats behind the glass) costs no triangles: the shader draws
it by where a pixel is on the car (`CAR` in `shaders/actors.js`), out of the
measures in `CARS`.

### A corner

Everything built becomes corners of triangles, 24 bytes each on the GPU: the
place, the way it faces, the colour, how open it lies to the sky, and what it is
made of (`Mesh.v` in `mesh.js`, `MESH_VS` in `shaders/ground.js`). Between two
materials a pixel shows some of each, so each corner knows all three of its
triangle.

The world is cut into blocks. One is drawn when any part of it is in sight, and
small things have small blocks that are drawn only near by.

### While it builds

The view is dark under a bar that says what is being done (`loading.js`), also
while the app still fetches the code of the 3D world. The start
[waits for it](server.md#the-start), a minute at most; a ride under way goes on.
When you change the detail on the way, the old world stays until the new one is
ready. A slow device shows the world before all its pictures are painted: those of
the leaves come first, and a tree without them yet has plain leaves (`tuft` in
`shaders/trees.js`).

## The season, the light and the weather

Each of our routes proposes the ones it is best known for or looks best in, in
`sky` of its entry (`routes/<id>.json`); the host may pick others. The choices,
and what each does, are in `web/js/engine/sky.js`.

The season is in what is built: the colour of the fields and the leaves, bare
trees, and snow above its line but never on the road. The time of day and the
weather are only light, so they can change while you ride. *Changing* does that:
clear, clouds, a shower, a wet road that dries, and round again, the same for
everyone in the group (`skyNow`). The first shower comes within twenty minutes.
You may as well know.

### The light

`lightOf` in `sky.js` turns a sky into numbers, and `view/light.js` hands them
to every shader once a picture.

- **The sun** is as high as it is there in that season, low and red in the
  morning and the evening. What faces it is lit, the sky lights the rest from
  above, and the ground throws a little back. By day the shade is some two
  fifths as light as the sun, as on a photo.
- **The eye** gets used to less light, as yours does. An evening is darker than
  noon, but you can still see.
- **Rain** makes things darker, and the road shines, with puddles where it lies
  low.
- **Haze** lies thick in the valley and thin up high, and turns blue what is far
  off.
- **A grade**, as a photographer would do it, last ([generated
  pictures](generate.md#the-grade)). It keeps the greens as quiet as on street
  photos of the same spots.

### The sky

The app paints it: blue, deeper overhead, the sun, and clouds that drift with
the wind: heaps on a flat foot with torn edges, in ranks down to the horizon, white on the side
of the sun, grey in their folds and shining at their edges before it, and high
over them thin streaks of ice.

To look through such clouds in steps, and from each step towards the sun, is far
too much for every pixel of every picture. So a picture of the whole sky is
painted ahead (`clouds.js`, `shaders/clouds.js`), a small part of it in each
picture of the ride. What shows is the last one that is whole, moved on with the
wind and with you, which then goes over into the new one; so a pixel of the sky
costs a look or two. The water, the windows and a wet road mirror that same
picture. How wide it is, `sky` in `LEVELS` says.

They go with the wind, as the rain falls aslant in it. How much of the sky they
cover is one number, so it can change slowly. They throw their shadows over the
land and over you. Of fog and of rain the server may have a photo made by [a
model](generate.md), and then that shows.

## Drawing it

One WebGL2 canvas fills the screen, with a 2D canvas on top for the names and
the rain. The code for it loads when you first plan a ride in 3D, so the home
page stays light (`choice3d.js`). The shaders are in `web/js/view/shaders/`.

### A picture, pass by pass

`PASSES` in `web/js/view/passes.js` is the order: a part of the clouds, the sun's
maps for the shadows, what the water mirrors and the map of the lawn, then the riders, who
is along the road, the trees and plants near by, the land, the roads and houses,
their fittings, what lies flat on the road, the lawn, the sky, the trees further off, what you can see through, and
last all of it to the screen, by way of the camera's film. What hides most goes
first, and what is near before what is far, so the GPU can skip what is hidden:
working out the light of the ground is most of its work. What is in sight is decided in one
place (`inSight` in `drawn.js`), for the page and for the test that counts
triangles.

### The camera's film

At the normal and the high detail the picture is drawn on a film first
(`view/film.js`), and what is done to all of it is done there
(`shaders/film.js`). Light spills round the sun and what is as light as it, and
shines past the trees that stand before it. What is dark for some way round is
opened up, as the eye and a phone's camera do, so that under trees one sees more
than black; at night it stays dark. At the high detail it is dimmer
where things meet: under a hedge, at the foot of a wall, in a corner, by how much
stands round each spot, but not while pictures come late.

### Fewer pixels than the screen

The screen of a phone, a tablet or a good laptop has more pixels than its GPU can draw at 30 pictures a
second without getting hot. So the picture is drawn of fewer (`FINE` in `choice3d.js`), at the low detail of
fewer still, and brought to those
of the screen last (`view/upscale.js`). Stretching it would blur it. Instead each
pixel of the screen looks at the twelve drawn ones round it for an edge, and
takes them wide along it and narrow across, so that edges are smooth and sharp
(`shaders/upscale.js`, after AMD's FSR 1). Where nothing changes it takes the four
nearest. The pictures of the ground and the walls are read somewhat finer than
the pixels drawn (`fine` in `passes.js`), or their grain would be gone.

It works on one picture alone. Building up detail over several of them, as games
do, smears the riders, who stay in place while the road runs under them. Where there
is a film, that is of the fewer pixels too, and this comes after it.

### Pictures

Grass, asphalt, brick, bark and skin are pictures of a few metres that go on in
every direction. The app paints them on the GPU as the world comes: a few lines
of shader for each (`paintings.js`), the leaves on a canvas (`leaves.js`), and
`paint.js` puts them on the GPU with how high and how steep each spot is, for
the light. It paints only what this world has: the build says what that is as
it goes (`usesOf`), and `pictures.js` keeps in which layer each picture lies.
The shaders look that up at the corners. When more comes than there was, as
another piece of a route or another way brings it, they go into a longer array,
the old layers painted over into it: copied, a phone's GPU read the first of
them for all. If the server has a photo of what a road, a wall or the ground is
made of, with its real relief ([the scans](generate.md#the-scans)), or a picture
by a [model](generate.md), it takes that one's place, in as many pixels.
*Settings → View → Textures* turns them off.

### Materials

Every corner of the ground, the roads and the houses says what it is made of
(`MATERIALS`, and `FRONTS` for houses). Its picture then takes on the colour
that the land has there and in that season, so one picture of grass does for
Zeeland and Tuscany.

To keep it from looking like wallpaper, each picture is laid twice, shifted,
with wide patches of wear over it: cracks and repairs in the asphalt, lush and
dry spots in the grass, some metres wide and some hundreds. Farmland lies in
parcels with straight sides, each with its own crop, its rows along it, tracks
of wheels and grass round it (`fieldAt` in `land.js`, `parcel` in the shader).
Too steep to till it is meadow (`TILLED` in `ground.js`).
The gusts of the ride's wind run over the crops and the grass, light where they
lay them over (`gusts`). Setts lie in rows across their road, and asphalt is worn where the wheels go.
Where two meet, the grass stands over the gravel instead of fading into it, in
tongues some metres long (`tongue` in the shader). On a slope the picture lies
against it: from above, at 45° or from the side, whichever is nearest, so that it
is not drawn out, with tufts and scrub over it (`tufts`), as one sees a slope
from the front. Rock has ledges where it is
steep, cracks and streaks of water (`ledges` in the shader). Far off it
is only its mean colour. A wet road mirrors the sky, a little.

Concrete and steel have no picture: the shader weathers them (`weathered`).
Kerbs, barriers, the edges of bridges and piers are cast in lengths, with a joint
between them, dirt that ran down and some moss; steel is dull in patches and rusts
here and there.

### The mountains far off

Beyond 100 m or so, where the pictures of what the land is made of end, a
mountain gets its shape and its colour from a relief: painted once on the GPU
from the heights the world has (`relief.js`, `shaders/relief.js`), one of the
near ground, one of the far ground and one of the far view. It adds what those
heights are too coarse for: gullies that run down a slope, the deeper the
steeper it is, and smaller ones into those, with sharp ridges between them. It
also has the shade that one mountain throws on another, and is painted again when
the sun has moved. The ground's shader (`mountain` in `shaders/ground.js`) then
puts rock where it is steep, in bands, grass and wood in the gullies, and snow
from its line up, first in the gullies and never on a face too steep for it. The
low detail has none of this, nor has a world without mountains.

What covers that land, its woods, meadows, fields, towns and lakes, the bake has
from ESA WorldCover (`engine/cover.js`), a cell every 100 m of the far ground and
every 400 m of the far view. The shader gives each its colour of the season: a
wood that of its crowns (`engine/world/crowns.js`), with tongues and clearings
along its edge, a town walls and roofs. A wood near by, where the trees of it are
no longer drawn, looks the same.

### Water

Water mirrors the land and the sky on its waves (`waves` in
`shaders/ground.js`), the more the flatter one looks along it. For that the land,
its houses and trees are drawn once more as they stand on their heads in it,
smaller (`mirror.js`): only where water is in sight, at the height of the one
you see most of, not while a hill, a house or a wood hides all of it (`ask`), and not at the low detail or while frames are slow. Any other
water mirrors the sky alone. From force 6 on (`galeOf` in `sky.js`) the sea runs before
the wind in long waves with foam on their crests and in streaks between them, water
inland half as much, and its spray blows over a road beside it (`spray` in
`world.js`). The wind ruffles it in patches and leaves it still
between them, near by in ripples and far off in lanes, the sea breaks on its shore, and waves too small to see from afar smear what it mirrors up and
down. At the shore you look through it at the wet bottom.

### Shadows

The world is drawn once more as the sun sees it, and what the sun does not see
is in the shade (`shadows.js`). There are three such maps: the riders, new in
every picture and as fine as who is there allows, so that the shadow of who rides
alone has spokes; what is near; and all of it further off. Through the leaves the
sun comes in flecks. The last two are
only drawn again when the camera has come some way, over some pictures with as
much in each, so nothing hitches. No sun, no shadows, but there is always a dim patch under your
wheels.

### The riders

A person on a racing bike, 1.7 m to the helmet, with bones, so the legs go
round as fast as yours do (`rider3d.js`). The body is that of a man or a
woman, one skin from the neck to the ankles, made beforehand from a model of
real people ([generated pictures](generate.md#the-riders)) in
`web/riders/body.bin`, which `human.js` reads. They are as lean as who rides a
lot; who weighs more has more of a belly. Each corner of the skin follows up to
four bones, so knees, hips and shoulders bend as one. `body3d.js` puts the
head's hair, helmet and glasses on it, the shoes, and the bike (`bike3d.js`):
an aero one, with deep rims, disc brakes, a chain over its cogs, bottles, and
taped bars, which the hands hold with their fingers round them.

The shader draws the rest as small as a pixel shows it (`DRESS`): the pockets
and the zip of the jersey, the air holes of the helmet, the brows and the eyes,
the turns of the tape. Cloth folds at the waist and from the arms, and the
light falls on the folds as on any shape. Light goes a little way through skin,
so it is redder where it turns from the sun. How much of the sky each spot of
the body sees is worked out beforehand, so it is darker under the arms and
between the legs. What is painted, glass or steel shines (`GLOSS`). Far off a
rider is a simpler model.

By how hard you ride you sit up, get down in
the drops, or stand and sprint; who pushes hard at a low cadence stands on the
pedals with the hands on the hoods (`MODES`). Nobody sits still: the back and the
shoulders give with each stroke, and now and then a rider looks about
(`glance`). How upright one sits, and how far the elbows and the knees are out,
is each one's own. You wear what you picked in the wardrobe
(`wardrobe.js`, `kit.js`), and who picked nothing gets an outfit from their
name, the same on every screen. Two in the same jersey? The second one's dot and
tile get a lighter or darker shade.

They keep to their side of the road and go round each other
([physics](physics.md#with-others)), and lean into a bend by their speed. In a
country that drives on the left, everything goes to the left.

Alone, without a workout or a wind, your best ride of the road rides along from
the line on (`engine/ghost.js`). It comes from the ride itself, which your device
keeps second by second. One sees through it; it throws no shadow, and no car or
bird minds it.

### The camera

It rides behind you, looks up with a climb and turns softly into a bend, no
further than keeps you in sight. In the wide view it is back over your group and
who is chasing it. Heights are drawn a little steeper than they are,
because on a screen even the Alpe looks flat.

Its three views are from your own bike, from behind you, and wide. A tap on the
left half of the picture goes one further out, on the right half one nearer, and
past the last they begin again. The camera glides from the one to the other
(`between` in `world/camera.js`): onto your bike it comes up behind you, and your
back fades just before it is where the camera goes.

From your bike (`onBike`) you look over your hands and the bars, from the height
of your chest: from your eyes only a very wide lens has both the bars and the
road in it, and that draws out all that is aside and makes who rides ahead thin.
The lens sees as far to its corners in every shape of picture. It looks along
the road, which ends in the middle of the picture, with the bars at its foot; in
a low picture it looks down a little, so that the bars stay in it. The camera
goes aside with the leaning bike while the horizon stays level, and looks into a
bend only a little. You and the road are seen through one lens, so the wheel
stands on it. What you see of yourself is a finer model of your arms and the
bike alone: no head, body or legs, also where you look down. The arms come from
under the picture. Who is so near the camera that the lens would cut a hole in
them is drawn last, through the same lens beginning nearer (`nearBy` in
`passes.js`).

A drag takes the camera round you, or from your bike turns your head
(`dragged`, `turnedBy`); a tap sets it straight again. Beside you it comes
nearer and sees wider, as there may be houses along the road. From your bike your
arms and bars go down out of the picture as you look aside.

## The drawn road

The 2D world, for an older phone or for who likes it that way: flat colours, few
shapes, the same roads (`web/js/view/world.js`, `blocks.js`). It has its own
colours by region (`flat.js`), the houses, woods, water and hills of the route,
the same animals (`herds.js`), and the same sky.

It loads no world. What it needs is in `web/roads/<id>.json`, some tens of
kilobytes, which `routes/around.mjs` takes from the 3D world when the routes are
built. `web/js/engine/around.js` makes a square of 20 m of it as it comes into
sight, and what it is painted with is kept while it is near. A GPX of your own
has no such file, so its land is made up along its real line and heights. The
open road and the home page ride through a polder.

It is painted from far to near, square by square, so a hill hides what is behind
it without any depth to check.

## The road's surface

Where a road is not plain asphalt, `web/roads/<id>.json` says so: `surface`,
`[from, to, kind]`, with Overture's names (`paving_stones`, `gravel`, `dirt`,
`unpaved`, `metal`). You feel it in the watts
([physics](physics.md#the-roads-surface)), see it in the profile, and hear it.
How wide it is stands there too, `width`, `[from, to, m]`, for who fits in whose
[lee](physics.md#wind). A path or track of which the map knows no surface counts
as `dirt`, but not a cycle path nor a short link; where photos know better,
`stretches.js` says it (`surfaces` in `web/js/engine/world/classes.js`).

Which of the map's roads the route rides is worked out by `follow.js`: the
likeliest way over roads that join, near the route and as long as it. So it
takes the cycle path, not the main road beside it.

Lines lie across the road where something begins or ends (`lines.js`): white at
the start, chequers at the finish, red for a climb, green for a sprint, yellow
for cobbles.

## When it gets heavy

A device starts at the detail that suits it: low on an old phone, high with a
graphics card of its own, else normal (`startLevel`). *Settings → View* has the
detail and the sharpness, which is how many pixels it draws. Low draws fewer
pixels, trees and houses and no shadows; high draws further and finer than normal, for some more work.

The aim is an even 30 pictures a second (`Beat` and `Pace` in `engine/pace.js`), and
between two of them the page sleeps (`pictures`). The page draws one some ms sooner or later than
its time, so where everyone is goes by that time and not by the clock (`since`), or the road
would go on by jerks.
When more than a few of them come late, for some seconds, it draws less, a step at a time: fewer pixels, then
no grass, no shade where things meet and fewer people, then no shadows, then fewer pixels still. The pictures of the
ground, the roads and the houses always stay. It takes the rest back when
there is room, and it waits longer each time so that it does not go back and
forth. In the apps a hot phone does the same.

*Settings → Screen → Resource meter* shows what it costs: pictures a second, the
time each takes, triangles, draws and pixels.

If the phone takes the GPU back, the world is built anew. If that happens again
soon, or the browser cannot do WebGL2, the ride goes on on the drawn road, and
the choice becomes 2D. Where the world could not be fetched the choice stays 3D,
and the next ride tries again.

## Checking it

- `#review` behind the app's address (`http://localhost:8112/#review` on
  `make dev`) opens a dashboard to look all of it through: every object, to
  turn and come near to, in any country, region, season, light, weather and
  level of detail; every texture; and every sound. What is good or needs work
  is kept on the device and copies as text. The lists are the app's own tables
  (`web/js/view/exhibits.js`, `web/js/view/swatches.js`), so a new tree, sign or
  material is there by itself, and `web/js/view/stage.js` draws it with the same
  builder and shaders as a ride. What takes its shape from the land, as bridges,
  walls and quays do, is not in it.
- `make views` draws every route at fixed spots and compares each picture with
  the one approved before. So a change for one place shows where else it changes
  something. With `--refs` it puts a street photo of the place beside it.
- `test/budget.test.mjs` counts the triangles at 40 spots against `LEVELS`.
- `node test/ui/profile.mjs` measures what it costs: loading, time, memory,
  triangles by kind, and with `--parts hour` whether an hour's ride leaks.
- `node test/odd.mjs` looks in every world for what cannot be: something that
  stands on nothing, a road that ends in the air, a step in it, a rail across a
  lane, land where the height map has none. Its laws are at its top (`LAWS`). It
  names each place by its metre, the most visible first, and with `--why` the
  line of the builder that made it. `test/scenery.test.mjs` holds each route to
  no more of it than it has.
- `node test/ten.mjs` sends ten riders over every route and counts what is odd.
- `test/ui/life.mjs` looks who is along the road at the top of the Ventoux.
