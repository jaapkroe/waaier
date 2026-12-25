// A stretch of a route's world, cut from the whole of it (docs/world3d.md, "A world in pieces"): its grids and what lies in them, so that a
// build costs what the stretch does and not what the route does.
import { Grid } from './grids.js';
import { M, TILE } from './levels.js';

// m round the stretch, where the world goes as far: how far from the road its near ground goes. Beyond lies the far ground.
export const MARGIN = 1500;
const COARSE = 8; // samples of the heights, and of the classes, to one of the ground beyond

// Every COARSE-th sample of a grid.
function every(g) {
  const w = Math.ceil(g.w / COARSE), h = Math.ceil(g.h / COARSE), data = new g.data.constructor(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = g.data[j * COARSE * g.w + i * COARSE];
  const cell = g.cell * COARSE, off = (cell - g.cell) / 2;
  return new Grid({ x0: g.x0 - off, y1: g.y1 + off, cell, w, h }, data);
}
// The far ground of a world that has no mountains round it: its own near ground, coarse. It goes no further than that (rim: how far from
// the edge of the near ground, m, the far ground begins to go on from it).
export const farOf = world => world.far || Object.assign(every(world.near), { rim: 0 });

// A grid's part from cell (i, j) on, w × h.
function part(g, i, j, w, h) {
  const data = new g.data.constructor(w * h);
  for (let r = 0; r < h; r++) data.set(g.data.subarray((j + r) * g.w + i, (j + r) * g.w + i + w), r * w);
  return new Grid({ x0: g.x0 + i * g.cell, y1: g.y1 - j * g.cell, cell: g.cell, w, h }, data);
}

// The world (decode()'s, of the whole route) for the stretch [from, to] m along the route: MARGIN round it, on the lattice of its tiles, so
// that the ground of two stretches meets. whole: the near ground of all of it, which a stretch's can come to the edge of; wide: the classes
// of all of it, coarse, for the far ground's colours. rides: those of who explores (scenery.js), in place of a route.
export function crop(world, route, [from, to] = [0, 0], rides = [{ route, from, to }]) {
  const { near, cls } = world, kx = M * Math.cos((world.lat0 * Math.PI) / 180), side = TILE * near.cell;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const { route, from, to } of rides) for (let i = Math.floor(from / route.step); i <= Math.min(route.n - 1, Math.ceil(to / route.step)); i++) {
    const k = i < 0 ? i + route.n - 1 : i, x = (route.lon[k] - world.lon0) * kx, y = (route.lat[k] - world.lat0) * M;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  // In cells of the heights, whole tiles, and no further than there are.
  const down = (v, most) => Math.min(most, Math.max(0, Math.floor(v / side) * TILE)), up = (v, most) => Math.min(most, Math.max(0, Math.ceil(v / side) * TILE));
  const i0 = down(x0 - MARGIN - near.x0, near.w), i1 = up(x1 + MARGIN - near.x0, near.w), j0 = down(near.y1 - y1 - MARGIN, near.h), j1 = up(near.y1 - y0 + MARGIN, near.h);
  const n = near.cell / cls.cell, cut = part(near, i0, j0, i1 - i0, j1 - j0);
  // Whether a line comes in it, by the box round the line.
  const over = pts => {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const [x, y] of pts) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
    return b > cut.x0 && a < cut.x0 + cut.w * cut.cell && c < cut.y1 && d > cut.y1 - cut.h * cut.cell;
  };
  const spots = (list, at = 0) => (list || []).filter(o => cut.inside(o[at], o[at + 1])), lines = (list, at) => (list || []).filter(o => over(o[at]));
  return {
    ...world, near: cut, cls: part(cls, i0 * n, j0 * n, Math.min(cls.w, i1 * n) - i0 * n, Math.min(cls.h, j1 * n) - j0 * n), far: farOf(world), wide: every(cls),
    piece: { from, to, margin: MARGIN }, whole: near,
    houses: spots(world.houses), trees: spots(world.trees), pois: spots(world.pois), points: spots(world.points, 1), parts: lines(world.parts, 0),
    roads: lines(world.roads, 2), lines: lines(world.lines, 1), streams: lines(world.streams, 1), rails: lines(world.rails, 1),
  };
}
