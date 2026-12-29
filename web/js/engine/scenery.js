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
// This is its door for who builds it, and seen.js for who draws it: all of it
// is in world/, by what it makes. build() goes
// through its stages in turn. Each is a function of W, the world being made:
// it takes from W, at its top, what the stages before it left there, and
// leaves there, at its end, what those after it need.
import { country } from './looks.js';
import { region } from './places.js';
import { snowLine } from './sky.js';
import { seasonColours } from './world/land.js';
import { LEVELS, M } from './world/levels.js';
import { smooth } from './world/maths.js';
import { farOf } from './world/crop.js';
import { shareOf } from './world/pieces.js';
import { cutBlocks } from './world/blocks.js';
import { findDecks, drawBridges } from './world/bridges.js';
import { sizeTiles, mixColours, drawGround, drawFarGround } from './world/ground.js';
import { layWater, settleTowns, shapeLand } from './world/heights.js';
import { joinParts, planStreets, drawHouses } from './world/houses.js';
import { fillLife } from './world/life.js';
import { packWorld, usesOf } from './world/pack.js';
import { drawOvers, liftBridges } from './world/over.js';
import { crossRails, drawRails, layTracks } from './world/rails.js';
import { drawRoofs } from './world/roofs.js';
import { layRidden } from './world/ridden.js';
import { sampleRoad, foldRoad, planMarks, cutRoad, drawRoad, drawLines } from './world/road.js';
import { drawQuays, planQuays } from './world/quays.js';
import { putRails } from './world/barriers.js';
import { planRails, shapeSides, tiltRoad } from './world/sides.js';
import { cutSmall, layGround } from './world/small.js';
import { putSigns } from './world/signs.js';
import { drawStreams, planStreams } from './world/streams.js';
import { drawPoints, drawAlong, drawRoadside, furnish } from './world/things.js';
import { plantTrees, growPlants } from './world/trees.js';
import { planSides, joinWays, fileWays, openSides, drawWays } from './world/ways.js';

export * from './seen.js';
export { DETAIL } from './things.js';
export { cutBlocks } from './world/blocks.js';
export { isTrail, steady, waters, SURFACES, surfaces, widths } from './world/classes.js';
export { crop, joined } from './world/crop.js';
export { decode } from './world/grids.js';
export { shareOf } from './world/pieces.js';
export { STAGES } from './world/levels.js';
export { hairpins, line } from './world/line.js';
export { Mesh, unpacked } from './world/mesh.js';

// world: decode()'s; route: unpacked (engine/route.js). Returns typed arrays
// for the GPU, and what is drawn over it (signs) and needs the ground.
// sky: of it only the season (engine/sky.js's skyOf; without one summer), in
// the colours: its ground and leaves, snow from its line up. The light and
// the weather are the shaders', and may change (view/light.js).
// span: [from, to] m along the route, for a piece of a long route's world: it
// draws our road from `from` to `to` and what lies nearer that stretch of it
// than those of beside, the spans of the pieces that may be drawn with it
// (pieces.js's besideOf; without them all the rest of the route); its
// world.own begins at `from`; cut from a whole world (crop.js) it is the whole
// route's. held: of the pieces drawn with it while the rider is in it, its own
// too, [span, beside]: its far ground lies under their near ground
// (docs/world3d.md, "A world in pieces").
// lines: those painted across our road (lines.js).
// rides: for who explores (explore.js), in place of a route the roads that are
// finished: [{ route, own: of each of its points the class and surface, from, to:
// which part of it, m along it, seed: m that chance goes on from on it }], so
// that what comes by chance beside a road stands there whatever part of it is.
export const build = (world, route, options) => packWorld(raise(world, route, options));
// The world as it is made, before it is packed: W (test/odd.mjs measures it).
export function raise(world, route, { detail = 1, step, sky, span, beside, held = [[span, beside]], lines = [], rides } = {}) {
  // Of a piece, some 5 km of the route, half the houses of a world in one, which has up to 10 (pieces.js's LONG).
  // Of the roads of who explores, of which there are more, no windows but on the houses along them.
  const t0 = Date.now(), all = LEVELS[detail], share = shareOf(world, route, span, beside, held);
  const DET = span ? { ...all, houses: all.houses / 2 } : rides ? { ...all, glass: Math.min(all.glass, 75), fine: Math.min(all.fine, 60) } : all;
  if (span) world = { ...world, far: farOf(world), whole: world.whole || (world.piece ? null : world.near) };
  if (span && world.own && !world.whole) {
    const own = Array(route.n).fill(null), o = Math.round(span[0] / route.step);
    world.own.forEach((x, k) => { if (o + k < route.n) own[o + k] = x; });
    world = { ...world, own };
  }
  rides ||= [{ route, own: world.own }];
  // How far it is: step(stage, usesOf()) as each of STAGES begins.
  const phase = stage => step?.(stage, usesOf(W));
  // How its region looks and its country marks its roads (looks.js).
  const style = world.style || 'nl', S = region(style, world.land, world.lat0), C = country(world.land), hill = S.hill;
  const season = sky?.season || 'summer', lat = sky?.lat ?? world.lat0, now = seasonColours(season, lat, hill, S), snowy = snowLine(season, lat);
  const own = now.ground;
  // Snow, 0..1, at height z on a slope this steep (0 flat): from the line
  // up, but not on a face too steep to hold it.
  const snowAt = (z, steep = 0) => Math.max(smooth(snowy + 200, snowy + 400, z), smooth(snowy, snowy + 150, z) * (1 - smooth(0.2, 0.45, steep)));
  // Which signs stand along it: the numbered hairpins of the Alpe ('bends'),
  // a post every kilometre of a climb ('km'): their numbers go by a whole route.
  const signsOf = new Set((route && world.signs || '').split(' '));
  // The side of the road the riders keep to, as its country drives: 1 right, -1 left.
  const riding = C.left ? -1 : 1;
  const { near, cls, far, view } = world;
  const kx = M * Math.cos((world.lat0 * Math.PI) / 180);
  const W = {
    world, route, rides, detail, ...share, lines, season, t0, DET, phase, style, S, C, hill, now, own, snowAt, snowy, signsOf, riding, near, cls, far,
    view, kx,
  };
  sampleRoad(W);
  layWater(W);
  findDecks(W);
  planMarks(W);
  layRidden(W);
  foldRoad(W);
  layTracks(W);
  shapeLand(W);
  liftBridges(W);
  settleTowns(W);
  tiltRoad(W);
  cutBlocks(W);
  sizeTiles(W);
  mixColours(W);
  planSides(W);
  joinWays(W);
  crossRails(W);
  fileWays(W);
  planStreams(W);
  planQuays(W);
  cutSmall(W);
  openSides(W);
  shapeSides(W);
  planRails(W);
  cutRoad(W);
  drawQuays(W);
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
  drawStreams(W);
  drawOvers(W);
  drawRails(W);
  drawRoofs(W);
  drawRoadside(W);
  furnish(W);
  plantTrees(W);
  growPlants(W);
  putSigns(W);
  fillLife(W);
  return W;
}
