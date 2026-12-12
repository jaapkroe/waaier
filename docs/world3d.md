# The 3D world (a trial)

The Alpe d’Huez in 3D, from its real surroundings: the ground, the road
with its 21 hairpins and their signs, the houses of the villages, and trees
where the land has woods. Switch it on while riding the Alpe: *Settings →
View → 3D world (trial)*. *Meter* shows what it costs. It is a trial: one
route, and the drawn road stays the default.

<img src="screenshots/alpe-3d-bocht.jpg" width="300" alt="Hairpin 20 of the Alpe d’Huez in 3D, with its sign, trees and the valley"> <img src="screenshots/alpe-3d-haarspeld.jpg" width="300" alt="Out of hairpin 16: the road climbs on along the wooded slope">

In headless Chromium with software rendering (no GPU), at 1.5 pixels per CSS pixel.

Only drawing, never working out, happens while riding. The world is built
once, by a worker, at the start. After that it is triangles on the GPU, and
each frame only says where the camera is.

## From the map to the app

    bake.py   OpenStreetMap (Overture), ESA WorldCover, Terrarium heights → data/<id>/
    pack.py   data/<id>/ → web/worlds/<id>.bin (0.8 MB for the Alpe)

Both are in `docs/mockups/o8/` ([how](mockups/o8/README.md#maken)).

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

Sample (i, j) of a grid lies at x0 + (i + ½)·cell east and y1 − (j + ½)·cell
north of (lat0, lon0). The header also has the houses, the trees on the map,
the other roads, the class of the route's own road at each of its points,
the style (`alps`), how far one sees, and the credit shown under the world.

## Building it (`web/js/engine/scenery.js`, in a worker)

**The road.** A Catmull-Rom curve through the route's points, which are
10 m apart: drawn straight from point to point, a hairpin has corners, and
the camera and riders turn in jerks. A section is cut every 2.5 m in bends,
and up to 20 m apart where the road runs straight and even (no point more
than 3 cm off). Each section has:

- the asphalt, 6.4 m wide, with verges and edge lines;
- a dash down the middle, 3 m in every 12;
- a low stone wall where the land falls away, but not on the inside of a hairpin.
- a bank under each edge, down to the ground where the land falls away: out
  at 1 in 1, in the colour of the land; where another leg of the road comes
  first, it ends there, steeper, as a stone wall. Without it, the leg above
  a hairpin hangs in the air over the ground kept under the leg below (see
  3 below), and from below you see its underside.

**The ground.**

1. The height map and the route's heights differ by up to 25 m over whole
   stretches. So the land is moved to the road's height near the road: a
   weighted mean of the differences, every 25 m of road, on a 50 m grid. The
   move is complete up to 100 m from the road and fades out by 300 m.
2. Cut and fill: flat at the road's height up to 8 m from it, the land itself
   from 40 m. Under the road it is 20 cm lower.
3. The ground never stands up through the road. In a hairpin, the ground
   between the two legs follows the nearer one. So within a cell of any leg,
   it stays under that leg too.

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

- the colour of its land, mixed over its cell;
- rock where it is steep, and snow from 2850 m;
- the sun from the south-west.

**Houses.** From the map, which can lie a few metres off the route's line.
A house that stands into the road, or within 1 m of its verge, is moved
straight off it, if that is 4 m or less; else it is left out. On the Alpe
that moves 26 of some 1000 and leaves out 4.

**Trees.** As dense as the land has woods, out to 900 m. Within 5 m of the
road's edge there are none, nor on a steep cut beside it. They are kept in
groves of 400 m.

**Blocks.** All of it is gathered by blocks of 1280 m, in four meshes:

- road, paths and walls;
- the lines;
- the near ground and houses;
- the far ground.

For the Alpe that comes to 390 000 corners, 395 000 triangles and 23 000
trees, built in 0.6 s on a computer, a few seconds on a phone. The data goes to the page as typed arrays,
handed over without a copy.

## Drawing it (`web/js/view/world3d.js`)

One WebGL2 canvas, under the drawn world's 2D canvas. The riders, the signs
and the names go on the 2D canvas as before, with the same rider; a rider in
a bend is drawn from the side.
A hairpin's board stays wholly in the picture while its post is, by
sliding along its post, and its text is made smaller where it would not fit
on it. A name over a rider stays in the picture too.

The camera:

- rides 7 m behind on the road, 2.4 m up;
- looks 20 m ahead, 0.1 rad down;
- looks up with a climb, and turns after the road softly;
- in a hairpin, turns no further than keeps you in sight.

Heights are drawn 1.25× (slopes look flat on a screen), in the shader, about
the ground under the camera.

Each frame:

1. A block out of sight is left out, by its box. Blocks in sight that lie
   next to each other in the buffer are one draw.
2. The road is drawn 10 cm up, and further up further off, with a polygon
   offset; the lines on top of it.
3. Trees in groves within 150 m are in full: six sides and a trunk, 20
   triangles. The rest have four sides and no trunk, and shrink away from
   630 m to 900 m.
4. The sky is one triangle, drawn last, behind everything else.
5. Haze over the distance.

On the Alpe that is 110 000 to 250 000 triangles in about 20 draws. Of the
main thread it takes 0.5–1 ms a frame. While nothing moves, the 3D picture is
not drawn again.
Pixels: 1.5 per CSS pixel, or fewer where the screen has fewer.

A world is made for a route of `routes.json` by its id (`worldOf` in
`world3d.js`), and only when the route lies in it.

Where it cannot be drawn, the drawn road goes on and the setting goes off.
That is the case:

- without WebGL2;
- without module workers;
- without `DecompressionStream`;
- when the GPU is lost.

## The meter

Once a second, it shows:

- frames drawn a second;
- the main thread's time a frame, on average and at most;
- how much of a second that is (CPU %);
- the GPU's time, where the browser tells it (`EXT_disjoint_timer_query_webgl2`);
- triangles and draws;
- the pixels per CSS pixel;
- how long building took.

Tap it for sharper or coarser: 1, 1.5, 2, … up to the screen's own.

It also measures the drawn road, to compare.
