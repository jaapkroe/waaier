// A stretch of a route's world, cut from the whole of it (docs/world3d.md, "A world in pieces"): its grids and what lies in them, so that a
// build costs what the stretch does and not what the route does.
import { Grid } from './grids.js';
import { M, TILE } from './levels.js';
import { SQUARE } from './squares.js';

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
export const farOf = world => world.far || Object.assign(every(world.near), { rim: 0, cls: every(world.cls) });

// A grid's part from cell (i, j) on, w × h.
function part(g, i, j, w, h) {
  const data = new g.data.constructor(w * h);
  for (let r = 0; r < h; r++) data.set(g.data.subarray((j + r) * g.w + i, (j + r) * g.w + i + w), r * w);
  return new Grid({ x0: g.x0 + i * g.cell, y1: g.y1 - j * g.cell, cell: g.cell, w, h }, data);
}

// The box `more` m round what is ridden, [x0, x1, y0, y1], in m of the world's frame.
export function round({ lat0, lon0 }, rides, more = 0) {
  const kx = M * Math.cos((lat0 * Math.PI) / 180), box = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { route, from, to } of rides) for (let i = Math.floor(from / route.step); i <= Math.min(route.n - 1, Math.ceil(to / route.step)); i++) {
    const k = i < 0 ? i + route.n - 1 : i, x = (route.lon[k] - lon0) * kx, y = (route.lat[k] - lat0) * M;
    box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], y); box[3] = Math.max(box[3], y);
  }
  return box.map((v, k) => v + (k % 2 ? more : -more));
}

const MIX = 200; // m inside its edge a world's ground is all its own; nearer, more and more that of the one it lies over
const LISTS = ['houses', 'trees', 'roads', 'parts', 'pois', 'points', 'lines', 'streams', 'rails', 'towns'];

// The world one began in with the squares of land beside it (squares.js, each decode()'s) as one world: of those that come in the box
// `want` ([x0, x1, y0, y1], m), as far as SQUARE m round that. Where two lie over each other the first goes before the next, the world before
// all. What they both have, whole as it is in each, there is once.
export function joined(world, squares, want) {
  const boxOf = ({ near: g }) => [g.x0, g.x0 + g.w * g.cell, g.y1 - g.h * g.cell, g.y1];
  const all = [world, ...squares].filter(w => { const [a, b, c, d] = boxOf(w); return a < want[1] && b > want[0] && c < want[3] && d > want[2]; });
  if (!all.length) all.push(world); // the land there did not come
  if (all.length === 1 && all[0] === world) return world;
  const boxes = all.map(boxOf);
  // Its grids on the lattice of the world's, so that nothing of it lies otherwise from one window to the next.
  const { near, cls } = world, side = TILE * near.cell, on = (v, from, f) => from + f((v - from) / side) * side;
  const edge = (k, f) => (k % 2 ? Math.min : Math.max)((k % 2 ? Math.max : Math.min)(...boxes.map(b => b[k])), want[k] + (k % 2 ? 1 : -1) * SQUARE);
  const [x0, x1, y0, y1] = [on(edge(0), near.x0, Math.floor), on(edge(1), near.x0, Math.ceil), on(edge(2), near.y1, Math.floor), on(edge(3), near.y1, Math.ceil)];
  const grid = (g, data) => { const w = Math.round((x1 - x0) / g.cell), h = Math.round((y1 - y0) / g.cell); return new Grid({ x0, y1, cell: g.cell, w, h }, new data(w * h)); };
  const high = grid(near, Float32Array), kinds = grid(cls, Uint8Array);
  // The nearest of them to a place, where none has it: held at its edge.
  const nearest = (x, y) => { const off = boxes.map(([a, b, c, d]) => Math.hypot(Math.max(0, a - x, x - b), Math.max(0, c - y, y - d))); return off.indexOf(Math.min(...off)); };
  const held = ([a, b, c, d], x, y) => [Math.min(b - 0.1, Math.max(a + 0.1, x)), Math.min(d - 0.1, Math.max(c + 0.1, y))];
  for (let j = 0, k = 0; j < high.h; j++) for (let i = 0; i < high.w; i++, k++) {
    const x = high.x(i), y = high.y(j);
    let z = NaN;
    for (let n = all.length - 1; n >= 0; n--) {
      const [a, b, c, d] = boxes[n], m = Math.min(x - a, b - x, y - c, d - y);
      if (m >= 0) { const own = all[n].near.at(x, y); z = z === z ? z + (own - z) * Math.min(1, m / MIX) : own; }
    }
    high.data[k] = z === z ? z : all[nearest(x, y)].near.at(x, y);
  }
  for (let j = 0, k = 0; j < kinds.h; j++) for (let i = 0; i < kinds.w; i++, k++) {
    const x = kinds.x(i), y = kinds.y(j), n = boxes.findIndex(([a, b, c, d]) => x > a && x < b && y > c && y < d), at = n < 0 ? nearest(x, y) : n;
    kinds.data[k] = all[at].cls.nearest(...(n < 0 ? held(boxes[at], x, y) : [x, y]));
  }
  // The far ground is that of the one the rides lie in, or nearest to.
  const { far, view } = all[nearest((want[0] + want[1]) / 2, (want[2] + want[3]) / 2)];
  const out = { ...world, near: high, cls: kinds, far, view };
  for (const name of LISTS) {
    const once = new Map();
    // (A house by its place and size: what it is used as may be known in one of them only.)
    for (const w of all) for (const o of w[name] || []) { const key = JSON.stringify(name === 'houses' ? o.slice(0, 5) : o); if (!once.has(key)) once.set(key, o); }
    out[name] = [...once.values()];
  }
  return out;
}

// The world (decode()'s, of the whole route) for the stretch [from, to] m along the route: MARGIN round it, on the lattice of its tiles, so
// that the ground of two stretches meets. whole: the near ground of all of it, which a stretch's can come to the edge of; wide: the classes
// of all of it, coarse, for the far ground's colours. rides: those of who explores (scenery.js), in place of a route.
export function crop(world, route, [from, to] = [0, 0], rides = [{ route, from, to }]) {
  const { near, cls } = world, side = TILE * near.cell, [x0, x1, y0, y1] = round(world, rides);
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
