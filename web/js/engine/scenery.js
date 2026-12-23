// The world along a route, built once and from then on only drawn: the
// ground, the road and what stands beside it, as triangles for the GPU
// (view/world3d.js). From a route's surroundings, baked beforehand
// (engine/bake.js). No DOM: a worker runs it, and the
// tests.
//
// The camera never leaves the road, so the ground can be fine near the road
// and coarse away from it, once, instead of anew for every frame: tiles of
// 160 m, of 10 m cells near the road and of 80 m ones far from it. A tile
// hangs a skirt from its edges, so no gap shows where it meets a coarser one.
//
// This is its door: all of it is in world/, by what it makes. build() goes
// through its stages in turn. Each is a function of W, the world being made:
// it takes from W, at its top, what the stages before it left there, and
// leaves there, at its end, what those after it need.
import { country, region } from './looks.js';
import { snowLine } from './sky.js';
import { seasonColours } from './world/land.js';
import { LEVELS, M } from './world/levels.js';
import { smooth } from './world/maths.js';
import { nearestD } from './world/pieces.js';
import { cutBlocks } from './world/blocks.js';
import { findDecks, drawBridges } from './world/bridges.js';
import { sizeTiles, mixColours, drawGround, drawFarGround } from './world/ground.js';
import { layWater, settleTowns, shapeLand } from './world/heights.js';
import { joinParts, planStreets, drawHouses } from './world/houses.js';
import { fillLife } from './world/life.js';
import { packWorld } from './world/pack.js';
import { drawOvers, liftBridges } from './world/over.js';
import { drawRails } from './world/rails.js';
import { sampleRoad, planMarks, cutRoad, drawRoad, drawLines } from './world/road.js';
import { putRails } from './world/barriers.js';
import { planRails, shapeSides, tiltRoad } from './world/sides.js';
import { cutSmall, layGround } from './world/small.js';
import { putSigns } from './world/signs.js';
import { drawPoints, drawAlong, drawRoadside, furnish } from './world/things.js';
import { plantTrees, growPlants } from './world/trees.js';
import { planSides, joinWays, fileWays, drawWays } from './world/ways.js';

export { DETAIL } from './things.js';
export { BACK, UP, LOOK, DOWN, NEAR, FAR, camera, half, WIDE, wideBack, tailOf, upFor, leewayOf, pathAt, acrossAt,
  riseAt, liftOf, lens, rays, room, hidden, sight, Pace } from './world/camera.js';
export { steady, waters, SURFACES, surfaces } from './world/classes.js';
export { decode, Grid, Ground } from './world/grids.js';
export { KIND, TREES, BARE, LOW, CROP, beltAt, likeOf, pickOf } from './world/kinds.js';
export { GROUND, WATER } from './world/land.js';
export { ORIGIN, MATERIALS, materialPicture, WATERS, PAINT_MAT, WATER_MAT, CLASSES, PLANTS, SHEETS, sheetPicture, seasonColours } from './world/land.js';
export { EX, LAID, EARTH, TILE, LEVELS, FAR_AT, KINDS, STAGES, startLevel } from './world/levels.js';
export { OVER, STEP, TURN, inSight, look, reachOf, trianglesOf, within, woodsOf } from './world/drawn.js';
export { cutBlocks } from './world/blocks.js';
export { hairpins, line, placer } from './world/line.js';
export { Mesh, unpacked } from './world/mesh.js';
export { firstTime, nearestD, heldAt, drawnWith } from './world/pieces.js';

// world: decode()'s; route: unpacked (engine/route.js). Returns typed arrays
// for the GPU, and what is drawn over it (signs) and needs the ground.
// sky: of it only the season (engine/sky.js's skyOf; without one summer), in
// the colours: its ground and leaves, snow from its line up. The light and
// the weather are the shaders', and may change (view/light.js).
// span: [from, to] m along the route, for a piece of a long route's world
// (nearestD): it draws our road from `from` to `to` and what lies nearest
// that stretch of it; its world.own begins at `from`. held: the spans of
// the pieces drawn with it, its own and its neighbours': its far ground
// lies under their near ground (docs/world3d.md, "A world in pieces").
// lines: those painted across our road (lines.js).
export function build(world, route, { detail = 1, step, sky, span, held = span && [span], lines = [] } = {}) {
  const t0 = Date.now(), DET = LEVELS[detail];
  const [s0, s1] = span || [0, Infinity];
  const within = (d, [a, b]) => d >= a && (d < b || b >= route.total);
  const ours = d => within(d, [s0, s1]);
  const nearest = span && nearestD(route, world.lat0, world.lon0);
  const mine = nearest ? (x, y) => ours(nearest(x, y)) : () => true;
  if (span && world.own && world.own.length !== route.n) {
    const own = Array(route.n).fill(null), o = Math.round(s0 / route.step);
    world.own.forEach((x, k) => { if (o + k < route.n) own[o + k] = x; });
    world = { ...world, own };
  }
  // How far it is: step(stage) as each of STAGES begins.
  const phase = stage => step?.(stage);
  // How its region looks and its country marks its roads (looks.js).
  const style = world.style || 'nl', S = region(style, world.land), C = country(world.land), hill = S.hill;
  const season = sky?.season || 'summer', lat = sky?.lat ?? world.lat0, now = seasonColours(season, lat, hill, S), snowy = snowLine(season, lat);
  const own = now.ground;
  // Snow, 0..1, at height z on a slope this steep (0 flat): from the line
  // up, but not on a face too steep to hold it.
  const snowAt = (z, steep = 0) => Math.max(smooth(snowy + 200, snowy + 400, z), smooth(snowy, snowy + 150, z) * (1 - smooth(0.2, 0.45, steep)));
  // Which signs stand along it: the numbered hairpins of the Alpe ('bends'),
  // a post every kilometre of a climb ('km').
  const signsOf = new Set((world.signs || '').split(' '));
  // The side of the road the riders keep to, as its country drives: 1 right, -1 left.
  const riding = C.left ? -1 : 1;
  const { near, cls, far, view } = world;
  const kx = M * Math.cos((world.lat0 * Math.PI) / 180);
  const W = {
    world, route, detail, held, lines, season, t0, DET, within, ours, nearest, mine, phase, style, S, C, hill, now, own, snowAt, signsOf, riding, near, cls, far,
    view, kx,
  };
  sampleRoad(W);
  layWater(W);
  findDecks(W);
  shapeLand(W);
  liftBridges(W);
  settleTowns(W);
  tiltRoad(W);
  cutBlocks(W);
  sizeTiles(W);
  mixColours(W);
  planMarks(W);
  planSides(W);
  joinWays(W);
  fileWays(W);
  cutSmall(W);
  shapeSides(W);
  planRails(W);
  cutRoad(W);
  layGround(W);
  drawGround(W);
  drawFarGround(W);
  drawRoad(W);
  putRails(W);
  joinParts(W);
  drawBridges(W);
  drawLines(W);
  drawWays(W);
  planStreets(W);
  drawHouses(W);
  drawPoints(W);
  drawAlong(W);
  drawOvers(W);
  drawRails(W);
  drawRoadside(W);
  furnish(W);
  plantTrees(W);
  growPlants(W);
  putSigns(W);
  fillLife(W);
  return packWorld(W);
}
