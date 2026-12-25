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
    bake.mjs    Overture Maps (OpenStreetMap, ESA WorldCover), Terrarium heights → web/worlds/<id>.bin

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

The header has the houses with what the map knows of each, the roads, rails,
streams, trees, fences, power lines, lamps and benches, the shops and churches
by name, the towns, and our own road with its class and surface. `decode` in
`scenery.js` reads it, and `bake.js` says how each part is packed.

### Overture in JavaScript

Overture Maps comes in Parquet files of many gigabytes, of which a route needs a
corner. So Waaier has its own small readers: `parquet.js` for the files, by
byte range, `zstd.js` for their pages and `wkb.js` for the shapes. A plan says
which parts of which file may hold something in a box. The server makes it, or
`bake.mjs` does without one. The tests read small files made by
`test/data/make.py` and `test/zstd.py`.

### A route of one's own

The server bakes the world of a rider's own GPX the same way (`routes/bake.mjs`;
[the server](server.md#worlds-of-ones-own)). It is a prototype. The settings
follow from the route: the country from Overture's borders, the region from the
country and the heights (`styleOf` in `looks.js`), and mountains round it when
it climbs far.

A route that fits in a box of 20 km a side (`SIDE` in `bake.js`) is baked whole. A
longer one is baked in pieces of some 5 km that fit together at their edges, so
the first is there sooner. One of ours is always one file, and may be longer
where its box is narrower. The bake reads the map a part at a time, so it needs
memory for the box and not for the country.

### Worlds from the server

Load a GPX and the app sends its points to the server, if that bakes. A bar
under the route says how far the bake is. A world is known by the hash of its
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
drawn twice. The far ground comes from the piece you are in, and lies lower where
a near one is: it fills what is left. In a world without mountains it is the
world's own ground, coarse (`farOf`).

### Exploring

Who explores rides alone and chooses the turns. The roads come from the world
itself: `graphOf` in `web/js/engine/explore.js` joins the map's roads where they
share a point, leaves out what is not for a bicycle (a motorway, a footpath,
steps) and stops 300 m inside the edge of the world. Each road has heights of its
own, the ground's, smoothed along the roads and over the junctions and straight
over the bridges: it is as high wherever you come from.

`Explorer` lays a route over them that is always 1500 m ahead of the rider, a
route as any other that grows as it is ridden. So speed, slope, trainer, profile
and recording know nothing of it. At a junction it goes straight on, the same
kind of road first, then the larger, unless another turn is chosen up to 15 m
before it. One is chosen at a time: the buttons say how far the next left and
right are on the road without it, and another takes its place. Junctions within
25 m are one, or every cycle path beside a road would ask for a choice, and a way
counts only where one can ride 400 m on. Where the road or the world ends, one
turns round.

The way one will ride is lit on the road from 70 m before a junction with a
choice until past it: a band with arrowheads, along the line one rides, of its
own light. Across the road where one turns round stands a barrier. Both are drawn
by the view (`view/guide3d.js`) for the road as it is chosen now, and are no part
of the world.

The world shows a place and not a way through it: which turn one takes changes
nothing in it but the lit way. `graphOf` joins the roads into streets, each
going on at a junction by its main road (`mainOf`), whichever way one rides. A
window of the world finishes the roads round the rider as a route's own road is,
with their sides, lamps, trees and cars: those nearest by bicycle, and the way
ahead first (`Explorer.window`), as many km as `LEVELS`' `roam` has. The builder
gets them as `rides`, a list of roads in place of the route (`raise` in
`web/js/engine/scenery.js`): of each street the parts to finish. All that comes
by chance beside a street goes by the metre along that street, so in the next
window it stands where it stood. Where a street ends on another, that is the main
road there, and the end of the first is paved as the map's other roads are.

The way one rides is laid over what is built (`Explorer.course`): on a finished
road as high and as wide as that is, and round the corner from the one to the
other. The next window is built, from the world's file, when less than 400 m of
the way ahead is finished (`#wander` in `view/world3d.js`), as after most turns.
Is it not there in time, then the road ends where the finished part does, as any
that ends: the barrier shows from 100 m before, and one turns round, at first
back as one came. The new window takes the
place of the old in one picture. The cars drive on all the roads both ways; one
that would ride through the rider is not there. Exploring is only for worlds
that are one file, of our own routes, and only in 3D.

## Region and country

A village in Tuscany should not look like one in Limburg. That is in two tables
in `web/js/engine/looks.js`, and no other code asks where it is. Each entry
names the photos its values rest on.

- **The region** (`REGIONS`): what the land and its builders make. Walls, roofs,
  windows, gardens, setts, verges, the colours of the land and which trees grow
  where. A place that builds differently from its region, as Podhale does, has
  an entry of its own (`OWN`).
- **The country** (`LANDS`): what the rules of its roads make. Lines, guard
  rails, posts, lamps, town signs, bus stops, number plates, and the side you keep to.
  But one side of an avenue, which the map has as two roads beside each other, has a broken
  white line between its lanes in every country, and nobody drives towards you
  there (`sidesOf` in `world/classes.js`).

What neither says about one stretch of road is in
`web/js/engine/stretches.js`, by its place on earth: no lines here, a rail on
that side there, red lanes for cyclists, a dike along it, a roof of rock, barriers and lamps
all the way up a mountain. So every route that
rides there has it, whichever way and however far it has come, a rider's own
too (`stretchesOn`).

## Building it

`build` in `scenery.js` goes through the stages in turn, each in a file of its
own in `web/js/engine/world/`, named after what it makes. They hand on one
object, `W`: each takes from it what earlier stages left, and leaves what later
ones need. All of it runs in a worker, so the ride goes on.

### The roads

The map says how a road looks: as wide as its class, of its surface, with the
lines its country paints (`lookOf` in `classes.js`), and what photos show that
the map does not say, by place (`stretches.js`). All are made by the same code
(`ways.js`), ours is one of them, and which one we ride changes nothing in it.
Each is a band; where they meet, at a point of the map's, the corners are filled
with a round kerb, as a road builder would do it (`junction.js`). Then all are cut
out of each other, the higher class on top, so that no two lie in the same place
and flicker (`paving.js`; the shapes are done by Clipper2 and earcut, in
`web/vendor/`). The likeliest main road keeps its lines through a junction, since
the map does not say who gives way: the two arms of a class above the others,
else the one that goes straight on. No edge line lies on asphalt that two roads
share. One that stops in the map narrows there and is grown over.

A route's points wobble a little, so its line is thinned and its corners are
rounded: straight is straight and a hairpin is a curve. The camera and the riders
follow it. The map's roads we ride are looked up (`ridden.js`) and laid on that
line, but not where we turn off one; where the map has none there is one of ours.
Along the main road ours is a strip of its own, a cheaper mesh of the same road,
with its sides (`road.js`). Where we turn off the main road, or cross it, the strip
is left out and the junction lies there as it does for who rides on.

In a hairpin tighter than the road is wide its two legs share their asphalt, one
surface from the lower to the higher. A stretch you ride twice is drawn once, at one
height, and where the road passes over itself, as at Sa Calobra's knot, it is a
bridge of rubble that follows it round and up. A needless spur into a side street is cut out (`route.js`).

Where ours rides a bridge of the map's, or runs high over water, it is a deck on piers with
a railing, or a low wall in the hills (`bridges.js`). The other roads of that
bridge lie on the same deck, which is as wide as all of them, and straight where
ours goes round the leg of a tower. At its ends the land comes up to it from side
to side, against a wall. The big ones look like themselves (`BRIDGES` in
`landmarks.js`), and a deck with two towers astride it becomes a suspension
bridge by itself.

### The road's cross-section

Beside every few metres of road lies what belongs there (`sides.js`,
`roadside.js`). In the country a worn edge of asphalt, grit and grass. In town a
kerb, a pavement and a garden or a wall; a footway of the map right beside our
road is that pavement, and not laid a second time. In the Low Countries now and then a
ditch, elsewhere where the map has one. The road itself is round, so water runs off, and tilts into a bend; what
stands or rides on it follows that (`riseOf`).

In the hills the road was cut into the slope. Where the land rises beside it a
low face holds the foot of the slope, which goes on up behind it with what grows
there; it is higher only where the land rises more than a slope lies, as at a
cliff. It is a face of rock, a bank of earth, as steep as earth lies and grown over
as the land it is of but for some bare patches, or a wall of stone
(`faces.js`): as the region has them, a wall where the map has one, and what is
high without one is rock. Where it drops there is one below you. A face comes
up from nothing at its ends, as at a street's mouth or where the slope turns
from up to down. Where two kinds meet, the firmer runs on low before the other,
a wall stone by stone. Along a lake or a river
the side runs on down into the water, its shore evened out. Inside a hairpin
the land goes evenly from the one leg to the other, over neither: the sides of both meet
halfway, and where they are close it goes up in walls. Over a drop or by the
water stands the country's guard rail or wall (`barriers.js`). Over a road hewn
into a cliff, as Chapman's Peak Drive, hangs a gallery or the rock itself
(`roofs.js`).

### How the other roads lie

In life a road is level from side to side and even along, and the land is cut and
filled to it. So are the map's (`laid.js`): each has a line of its own in height, which
follows the land but not its bumps, goes up or down from our road's edge where it
leaves that, a path too, also onto the bank of a sunken road, and runs level with who lies beside it. The land is then
as high as that line, and its own again a few metres on; our banks, faces and
walls are open for it (`sides.js`). A path and a track follow the land closer, and
are left out where that is too steep to walk. Steps go up in treads.
Near ours it is drawn as high as its line is just there, not as the points of the
ground beside it (`small.js`). Where two roads lie close by at different heights, as
the legs of a hairpin, the ground is finer there, and as high as the lower one: the
other stands on its edge.

A road that crosses over ours gets a bridge that clears it, with the land rising
to meet it (`over.js`): the map says that there is a bridge, not how high. The
roads that come to that bank go up to it, and it comes down to one that passes. A
main road on level land stays level, and there our own route dips under it
(`routes/under.mjs`). Rails do the same (`rails.js`), and where a railway
crosses ours level its rails go over it, with our sides open there, and but for
a tram's a barrier before it on each side. Where the land goes up as no railway
can, and on from there under the houses, it is in a tunnel and has a mouth at each end; of one lifted or closed only
the bridges and the banks up to them stand. A railway's bridge has a girder at each side of its tracks, with
ribs and a railing where it is near our road. Any other bridge of the map's runs
straight from the land or the bridge it begins on to where it ends
(`planSides`), on a deck with a rail and columns of its own; where the land
comes up to it, as on a ramp or a dike, its road lies on the land.

### The ground

The height map and the route's own heights never quite agree. So the land is
moved to the road's height, over a wide stretch and then in each bend, and
further off it is its own again (`heights.js`): one looks out over the valley,
not at a wall of land that is not there. Where the height map has the towers of a
city in it, as hills under the blocks of Ipanema and Marina Bay, they go first (`bared.js`). Between two legs of a hairpin it stays
below the lower one, and under a bridge clear of the deck. Where a route begins
or ends the land goes on from the road, and the map's road with it.

Water lies level, each lake, pond or river at its own height: a pond in a park does
not go down to the river beside it, and a brook falls as its valley does
(`layWater`); where the height map has a river in steps it goes down evenly. A river stays under our road on its quay, though the height map has
the two as high. Water gives way to a road beside it, also where that comes up to
its bridge, and none lies up the bank of a cutting of ours. One too small for the
land's cells, or on a slope, is left out. Where a town comes to a large water its
shore is a quay, a wall with paving behind it (`quays.js`); elsewhere it is a bank,
that comes down to it over some cells where the map is too coarse to have one.

A stream or a ditch goes down, never up, near our road in a bed and further off
on level land (`streams.js`). Under a road, and under what lies higher, it goes on
as in a pipe; on a steep slope it is not drawn. Its bed comes up at its ends,
between reeds or grass, and one right beside our road is the ditch of that side.
In the Low Countries reeds stand along the bank of any water by our road.

The map's kinds of land are taken for what they can be (`settleTowns`): what it has
as paved is that only where it is nearly level, and a crop grows only where a field
is wide, not in the verge between a road and a path or round a house. In the heart
of a town, where the houses stand wall to wall (`heartOf`), the ground among them is
of stone, not of gardens, up to the edge of a path, and so is a square or a quay
beside it; in a great city (`old`) all of it is, and its woods are parks, where a road has its pavement as in
the streets.

The ground is finest beside the road and coarser the further it lies (`small.js`,
`cells` in `LEVELS`), and far off the earth curves away, so that of a mountain
100 km off you see only the top.

`G.at` gives the ground as it is drawn. Whatever stands on it asks that, or it
floats.

### Houses

The map knows where a house is, now and then how high, and rarely what its roof
is like. The region fills in the rest (`house.js`): walls and roof, the door on
the street, windows on every floor, shops with an awning and a sign, flats with
balconies, a church with its tower. The heart of a town can be built otherwise
than what lies round it (`inner` in `looks.js`): in the Netherlands of narrow
homes with tall windows, their gables or a cornice on the street. What is large in
an old street is old too (`isOld`, by the region's `old`), whatever the map says is in
it now: rows of tall windows, shops along the pavement, its region's roof all round,
as the blocks of Paris, London and Copenhagen; only what is higher, or of glass, is
an office with bands of windows. Elsewhere a large building is flats where the map
says that one lives or sleeps there, or says nothing and it is no deeper than daylight
comes (`isRooms`), in a hill land under its region's roof. Houses that touch are a row, with one eaves
line and no windows between them. On a slope the ground floor stays level and
the cellar shows. No two are quite the same, except in a region that likes them
so.

Near the road a house has everything: a thick roof, gutters, steps, a hedge or a
wall round its garden with a path to the door. Further off it is walls and a
roof. A wall that nobody sees from the road, as the back of a block, is bare
(`hidden` in `houses.js`). A house that the map puts in our road is moved off it, or left out. One
that stands in another road, by its own outline where it is drawn by that, is
set back to its edge, and left out where cars or trains would drive through it; a path goes in at its wall. One in the water is a works,
as at a lock. No parked car or person stands in a hedge, a wall or a pole
(`life.js`), and no pole of the wires in a street or in water.

Some buildings are on the map in parts, as the towers of the Golden Gate. Each
part is then raised from its lower to its upper height. A block that stands over
all the width of our bridge, as Tower Bridge's towers do, gets an arch for the
road (`arched` in `houses.js`).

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
winding towers of Arenberg, the Colosseum, the piers in the Oosterschelde. Each is at its
place on earth (`landmarks.js`), so a GPX of your own that passes there has them too.

### Signs

The town sign as its country has it, with the nearest place's name, a town's
sooner than a hamlet's. A stone at every kilometre of a climb, with how far it
is to the top. A board at each hairpin of the climbs that have them. Both stand
from the foot of the route's largest climb to its top (`climbOf` in `line.js`),
not on the run-in or the way down. They are drawn by the app, and worn by the
weather (`signs.js`, `signs3d.js`). The ride also says them as you pass
(`names.js`).

### Trees and plants

Woods are as dense as the land has them, with the kinds of the region and, in
the mountains, of the height: beech in the valley, then spruce, larch, dwarf
pine, and nothing (`trees` in `looks.js`). By the road trees stand close and
hang over it, with bushes along the edge; further off fewer and bigger ones do
the job. None grows in a road, a house or a railway. One that the map has stands
where the map has it, at the kerb and on the edge of a quay too, and along the canals
of an old Dutch town where it has none stand elms; by a warm sea it is a palm. Where the scrub is
as close as a wood, as on Curaçao, a wall of it stands along the road.

A tree is a few branches and many cards, each with a [picture](#pictures) of a
spray of leaves (`trees3d.js`). `forest.js` draws it in three ways: all its
leaves near by, fewer and larger ones further off, and then a flat picture of
the tree, which the app takes itself from the near one. It changes over leaf by
leaf, so nothing pops. In winter they are bare. A branch between the camera and
you is left out.

Along the road grow the plants of its land: grass, cow parsley in spring,
poppies by the corn, ferns, heather, reeds. Vines and corn stand on their fields
in rows. Leaves and grass lean and sway the way the ride's [wind](physics.md#wind)
blows, more the harder it does, or in a breeze without one (`blow` in
`web/js/engine/sky.js`), unless you asked your device for less motion.

### Life along the road

Who lives, stands and drives there is one plan for every rider, made of the map
and a seed (`actors.js`). So you all see the same cow. There are herds by region
([the drawn road](#the-drawn-road) has the same ones), birds, hens, storks, cars
on the drives and a few people about.

People come out for a race: near the top, in the hairpins of the famous climbs,
at the timed lines, and thicker towards the finish. On an ordinary Tuesday you
get one or two. The arch (its word: `letters3d.js`) stands over the finish, or as
near to it as there is level ground for both its legs; between a wall and a drop
there is none.

Cars drive on the roads near ours and towards us on our own, never through you:
they move aside, you make room, and if that fails the car is not there. They
follow the ride's clock, so everyone meets the same one. Their number plates are of
the colours of the country.

`actors3d.js` draws them, each kind a small model at its real size
(`models3d.js`), with joints: cows graze, people clap, and in the rain half of
them have an umbrella. What is near is also what you [hear](sound.md).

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
ready.

## The season, the light and the weather

The host picks them with the route. The choices, and what each does, are in
`web/js/engine/sky.js`.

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
  above, and the ground throws a little back.
- **The eye** gets used to less light, as yours does. An evening is darker than
  noon, but you can still see.
- **Rain** makes things darker, and the road shines, with puddles where it lies
  low.
- **Haze** lies thick in the valley and thin up high, and turns blue what is far
  off.
- **A grade**, as a photographer would do it, last ([generated
  pictures](generate.md#the-grade)). It does little: the colours come from
  photos of the places already.

### The sky

The app paints it: blue, deeper overhead, the sun, and clouds that drift with
the wind, as the rain falls aslant in it. How
much of the sky the clouds cover is one number, so it can change slowly. The
same clouds throw their shadows over the land and over you. If the server has a
photo of such a sky made by [a model](generate.md), it shows that, except with
broken cloud, as a photo stands still.

## Drawing it

One WebGL2 canvas fills the screen, with a 2D canvas on top for the names and
the rain. The code for it loads when you first plan a ride in 3D, so the home
page stays light (`choice3d.js`). The shaders are in `web/js/view/shaders/`.

### A picture, pass by pass

`PASSES` in `web/js/view/passes.js` is the order: the sun's maps for the
shadows, then the land, the roads and houses, their fittings, what lies flat on
the road, the riders, who is along it, the sky, and last what you can see
through, the leaves and the plants. What is solid goes first, so the GPU can
skip what is hidden. What is in sight is decided in one place (`inSight` in
`drawn.js`), for the page and for the test that counts triangles.

### Pictures

Grass, asphalt, brick, bark and skin are pictures of a few metres that go on in
every direction. The app paints them on the GPU as the world comes: a few lines
of shader for each (`paintings.js`), the leaves on a canvas (`leaves.js`), and
`paint.js` puts them on the GPU with how high and how steep each spot is, for
the light. It paints only what this world has: the build says what that is as it
goes (`usesOf`), and `pictures.js` keeps where each picture lies. If the server
has a picture by a [model](generate.md), it takes that one's place. *Settings →
View → Textures* turns them off.

### Materials

Every corner of the ground, the roads and the houses says what it is made of
(`MATERIALS`, and `FRONTS` for houses). Its picture then takes on the colour
that the land has there and in that season, so one picture of grass does for
Zeeland and Tuscany.

To keep it from looking like wallpaper, each picture is laid twice, shifted,
with wide patches of wear over it: cracks and repairs in the asphalt, lush and
dry spots in the grass. Setts and slabs lie in rows across their road, and its
asphalt is worn where the wheels go, on ours as on any other. Where two meet, the grass stands over the gravel instead
of fading into it. On a steep face the picture lies against it, the way that
triangle itself faces, so that it is not drawn out. Far off it is only
its mean colour. Water mirrors the sky on waves (`waves` in
`shaders/ground.js`), and so does a wet road, a little.

### Shadows

The world is drawn once more as the sun sees it, and what the sun does not see
is in the shade (`shadows.js`). There are three such maps: the riders, fine and
new in every picture; what is near; and all of it further off. The last two are
only drawn again when the camera has come some way, a part each picture, so
nothing hitches. No sun, no shadows, but there is always a dim patch under your
wheels.

### The riders

A person on a racing bike, 1.7 m to the helmet, with bones, so the legs go round
as fast as yours do (`rider3d.js`). By how hard you ride you sit up, get down in
the drops, or stand and sprint. You wear what you picked in the wardrobe
(`wardrobe.js`, `kit.js`), and who picked nothing gets an outfit from their
name, the same on every screen. Two in the same jersey? The second one's dot and
tile get a lighter or darker shade.

They keep to their side of the road and go round each other
([physics](physics.md#with-others)), and lean into a bend by their speed. In a
country that drives on the left, everything goes to the left.

### The camera

It rides behind you, looks up with a climb and turns softly into a bend, no
further than keeps you in sight. A tap on the picture takes it back over your
group and who is chasing it. At the start too it stands over the road itself, as
the line lies [further on](physics.md#racing). Heights are drawn a little steeper than they are,
because on a screen even the Alpe looks flat.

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
[lee](physics.md#wind).
A path or track of which the map knows no surface counts as `dirt`, but not a
cycle path nor a short link; where photos know better, `stretches.js` says it
(`surfaces` in `web/js/engine/world/classes.js`).

Which of the map's roads the route rides is worked out by `follow.js`: the
likeliest way over roads that join, near the route and as long as it. So it
takes the cycle path, not the main road beside it.

Lines lie across the road where something begins or ends (`lines.js`): white at
the start, chequers at the finish, red for a climb, green for a sprint, yellow
for cobbles. In the 3D world each is straight, square to the road, and lies on top
of all the asphalt there, also where the road crosses itself (`drawLines`).

## When it gets heavy

A device starts at the detail that suits it: low on an old phone, high with a
graphics card of its own, else normal (`startLevel`). *Settings → View* has the
detail and the sharpness, which is how many pixels it draws.

The aim is an even 30 pictures a second (`Beat` and `Pace` in `engine/pace.js`).
When that does not work out it draws less, a step at a time: fewer pixels, then
no grass and fewer people, then no shadows and pictures. It takes them back when
there is room, and it waits longer each time so that it does not go back and
forth. In the apps a hot phone does the same.

*Settings → Screen → Resource meter* shows what it costs: pictures a second, the
time each takes, triangles, draws and pixels.

If the phone takes the GPU back, the world is built anew. If that happens again
soon, or the browser cannot do WebGL2, the ride goes on on the drawn road.

## Checking it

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
