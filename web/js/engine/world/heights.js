// How high the ground of the 3D world lies (scenery.js): the water flat, the
// land brought to our road.
import { Grid, Ground } from './grids.js';
import { beltAt } from './kinds.js';
import { layRoads } from './laid.js';
import { FARM, FOREST, GRASS, PARK, PAVED, ROCK, SEA, TOWN, WATER } from './land.js';
import { EX, ROAD_STEP } from './levels.js';
import { cellKey, smooth, spot, toLine } from './maths.js';
import { crossingOf } from './over.js';
import { BENDS, infield, moundAt, slopesOf } from './track.js';

const POND = 300, FALLS = 0.01; // m; m a m: how steeply a water that is longer falls, where it falls at once
const CITY = new Set([TOWN, PAVED, PARK]), LOW = 0.9; // m
const LEAST = 4, STEEP = 0.05; // cells; m a m: a water of less, or on land that falls more, cannot lie level there and is left out
const UNDER_DECK = 1.3; // m that the land stays under a deck of ours, at least

// How high the water lies: flat, which the map's heights do not know. They can be older than its water (a channel dug since), and a
// cell on the shore can have the land's: else it stands up its banks in steps, or on a slope. Each water of the map by itself, what
// of it hangs together (body: of a cell, the first of it): no pond in a park goes down to the river beside it. One less than POND m
// long and no brook is as low as its lowest cells; a longer one goes up from its low cells, along the water however that winds, by no
// more than FALLS or as steeply as it does as a whole. lakes: the cells of each that lies at one height, a lake too.
// One too small for the land's cells, or on a slope, would be a puddle with straight edges, a pit or a tongue up the bank: there lies
// the land that is round it.
export function layWater(W) {
  const { phase, near } = W, { w, h, cell } = near;
  const wet = k => k === WATER || k === SEA;
  const N = w * h;
  phase('water');
  noSpecks(W, wet);
  const { cls } = W;
  const flat = Float32Array.from(near.data), isWet = new Uint8Array(N), body = new Int32Array(N).fill(-1), lakes = [];
  const column = Int32Array.from({ length: w }, (_, i) => Math.floor((near.x(i) - cls.x0) / cls.cell));
  for (let j = 0; j < h; j++) {
    const at = Math.floor((cls.y1 - near.y(j)) / cls.cell) * cls.w;
    if (at >= 0 && at < cls.data.length) for (let i = 0; i < w; i++) if (column[i] >= 0 && column[i] < cls.w && wet(cls.data[at + column[i]])) isWet[j * w + i] = 1;
  }
  // The water that `first` is of.
  const lay = first => {
    const its = [first];
    let i0 = w, i1 = 0, j0 = h, j1 = 0;
    body[first] = first;
    for (const k of its) {
      const i = k % w, j = (k - i) / w;
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
      for (let y = Math.max(0, j - 1); y <= Math.min(h - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(w - 1, i + 1); x++) {
        const q = y * w + x;
        if (isWet[q] && body[q] < 0) { body[q] = first; its.push(q); }
      }
    }
    // How long it is, how high its cells lie, and how steeply it falls: from the highest but a few to the lowest.
    const long = Math.hypot(i1 - i0 + 1, j1 - j0 + 1) * cell, sorted = data => Float32Array.from(its, k => data[k]).sort(), map = sorted(near.data);
    const share = (f, of = map) => of[Math.floor(f * (its.length - 1))];
    if (i0 && j0 && i1 < w - 1 && j1 < h - 1 && (its.length < LEAST || share(0.95) - share(0.05) > STEEP * long)) {
      for (const k of its) isWet[k] = 0;
      return;
    }
    // The water of a town's park, as high as its shore in the map, lies LOW m under the middle of that.
    const under = (its, z) => {
      const shore = [];
      let green = 0;
      for (const k of its) for (const q of [k - 1, k + 1, k - w, k + w]) if (near.data[q] !== undefined && !isWet[q]) {
        shore.push(near.data[q]);
        green += CITY.has(cls.nearest(near.x(q % w), near.y(Math.floor(q / w))));
      }
      shore.sort((a, b) => a - b);
      return green < shore.length / 2 || !shore.length || z <= 0 ? z : Math.min(z, Math.max(0, shore[shore.length >> 1] - LOW));
    };
    if (long < POND && long * long < 4 * cell * cell * its.length) {
      const z = under(its, share(0.2));
      for (const k of its) flat[k] = z;
      lakes.push(its);
      return;
    }
    // Its cells lie in order of how far they are from the first: so once on and once back is mostly enough.
    const falls = cell * Math.max(FALLS, (1.5 * (share(0.95) - share(0.05))) / long);
    const round = [-1, 0, 1].flatMap(b => [-1, 0, 1].map(a => [a, b * w + a, Math.hypot(a, b) * falls])).filter(([, q]) => q);
    const lower = k => {
      let z = flat[k];
      const i = k % w;
      for (const [a, q, up] of round) if (i + a >= 0 && i + a < w && body[k + q] === first && flat[k + q] + up < z) z = flat[k + q] + up;
      const by = flat[k] - z;
      if (by > 0) flat[k] = z;
      return by > 0.01;
    };
    for (let some = map[its.length - 1] - map[0] > 0.01; some;) {
      some = false;
      for (let n = 0; n < its.length; n++) some = lower(its[n]) || some;
      for (let n = its.length - 1; n >= 0; n--) some = lower(its[n]) || some;
    }
    // A lake that the map has at one height is that high up to its shore, also where the brook leaves it. A river on level land, whose
    // lower half lies level, is so as high as that; and where it was dug since, its bed as high as the land beside it there: not a ditch
    // that comes out in it, nor its reach over a weir, whose banks are higher. Not one that goes on in another piece of the world: that
    // may have it at another height.
    const own = sorted(flat), one = share(0.5) - share(0.2) < 0.1, z = under(its, share(0.5, one ? map : own));
    if ((!one && z - share(0.1, own) > 1) || (W.world.piece && (!i0 || !j0 || i1 === w - 1 || j1 === h - 1))) return;
    const beside = k => [k - 1, k + 1, k - w, k + w], wide = k => beside(k).every(q => body[q] === first);
    const lake = its.filter(k => flat[k] < z + 1.5 && Math.max(flat[k], near.data[k]) > z - (one ? 3 : 1.5));
    const high = its.filter(k => flat[k] >= z + 1.5 && (wide(k) || beside(k).some(q => body[q] === first && wide(q))));
    let up = 0, banks = 0;
    for (const k of high) for (const q of beside(k)) if (isWet[q] === 0) { up += near.data[q] - near.data[k]; banks++; }
    if (up < banks) for (const k of high) lake.push(k);
    for (const k of lake) flat[k] = z;
    lakes.push(lake);
    // A brook that leaves such a lake, or comes to it, falls by itself: a water of its own (it comes further on in the list).
    if (one && lake.length) {
      const of = new Set(lake);
      for (const k of its) if (!of.has(k)) { body[k] = -1; flat[k] = near.data[k]; }
    }
  };
  for (let first = 0; first < N; first++) if (isWet[first] && body[first] < 0) lay(first);
  const F = new Grid(near, flat);
  Object.assign(W, { wet, N, flat, isWet, body, lakes, F });
  dryClasses(W);
}

// Land of less than SPECK cells of the map's in the midst of water, as under a houseboat, is water: too small to stand there as an island.
const SPECK = 13;
function noSpecks(W, wet) {
  const { cls } = W, { w, h } = cls, data = cls.data.slice(), seen = new Uint8Array(data.length);
  let some = false;
  for (let first = 0; first < data.length; first++) if (!wet(data[first]) && !seen[first] && wet(data[first - 1])) {
    const its = [first];
    let out = false;
    seen[first] = 1;
    for (let n = 0; n < its.length && its.length <= SPECK; n++) {
      const k = its[n], i = k % w;
      if (i < 1 || i > w - 2 || k < w || k >= w * (h - 1)) { out = true; break; }
      for (const q of [k - 1, k + 1, k - w, k + w]) if (!wet(data[q]) && !seen[q]) { seen[q] = 1; its.push(q); }
    }
    if (out || its.length > SPECK) continue;
    for (const k of its) data[k] = data[first - 1];
    some = true;
  }
  if (some) W.cls = new Grid(cls, data);
}

// How much lower the banks of the water lie than the map has them, by their sample. Where the water lies lower than the map has it, also a
// cell out from its shore, the map is too coarse for the bank, and that would be a cliff of one cell, in steps: it goes down with it, less
// and less so over BANK cells. Not in a town, which holds it with a quay, nor by our road or beyond it.
const BANK = 3, SHARE = [0.75, 0.4, 0.15];
function banksOf({ near, cls, flat, isWet, nearRoad }) {
  const { w, h, data } = near, out = new Map(), built = k => {
    const x = near.x(k % w), y = near.y(Math.floor(k / w)), c = cls.nearest(x, y);
    return c === TOWN || c === PAVED || nearRoad(x, y, 12).d < 9;
  };
  let edge = [];
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const k = j * w + i;
    if (!isWet[k] || (isWet[k - 1] && isWet[k + 1] && isWet[k - w] && isWet[k + w])) continue;
    let down = Infinity;
    for (const q of [k, k - 1, k + 1, k - w, k + w]) if (isWet[q]) down = Math.min(down, data[q] - flat[q]);
    if (down > 0.5) edge.push([k, down]);
  }
  for (let ring = 0; ring < BANK; ring++) {
    const next = new Map();
    for (const [k, down] of edge) for (const q of [k - 1, k + 1, k - w, k + w, k - w - 1, k - w + 1, k + w - 1, k + w + 1]) {
      if (q >= 0 && q < isWet.length && !isWet[q] && !out.has(q) && !built(q)) next.set(q, Math.max(next.get(q) || 0, down));
    }
    for (const [k, down] of next) out.set(k, down * SHARE[ring]);
    edge = [...next];
  }
  return out;
}

// The map's classes without the water that is left out, which no cell of the land's is wet by: from its shore in, the land beside it.
function dryClasses(W) {
  const { near, cls, wet, isWet } = W, { w, h, cell } = near, data = cls.data.slice(), left = [];
  for (let k = 0; k < data.length; k++) if (wet(data[k])) {
    const i = Math.floor((cls.x(k % cls.w) - near.x0) / cell), j = Math.floor((near.y1 - cls.y(Math.floor(k / cls.w))) / cell);
    if (i < 1 || j < 1 || i >= w - 1 || j >= h - 1) continue;
    let some = 0;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) some |= isWet[(j + y) * w + i + x];
    if (!some) left.push(k);
  }
  if (!left.length) return;
  for (let todo = left, was = Infinity; todo.length < was;) {
    was = todo.length;
    const by = todo.map(k => [k - 1, k + 1, k - cls.w, k + cls.w].map(q => data[q]).find(v => v !== undefined && !wet(v)));
    todo.forEach((k, i) => { if (by[i] !== undefined) data[k] = by[i]; });
    todo = todo.filter((_, i) => by[i] === undefined);
  }
  W.cls = new Grid(cls, data);
}

// The height map has land and water in one, so a water can come out as high as our road beside it, or too high for a low bridge of ours: it lies
// UNDER_ROAD m under a road within BESIDE m of it, UNDER_DECK m under a bridge. So that nobody sees it go down to that, the rest of that water
// does too, less and less: beside a road over SLOPE m for each m down, at a bridge in full within REACH[1] m, to nothing at REACH[0].
// What lies more than MOST m too high is another water, up a slope or behind a dike.
const UNDER_ROAD = 0.5, BESIDE = 15, MOST = 2.5, SLOPE = 48, REACH = [160, 40]; // m
function lowerWater({ near, road, deck, isWet, body }, land, { dist, at, zn }) {
  const { w, h, cell } = near, here = p => [Math.floor((p.x - near.x0) / cell), Math.floor((near.y1 - p.y) / cell)], low = new Map();
  const over = (i, j) => i >= 0 && j >= 0 && i < w && j < h && isWet[j * w + i];
  const lower = (p, down, none, full) => {
    const [ci, cj] = here(p), r = Math.ceil(none / cell), its = body[cj * w + ci];
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) if (over(i, j) && body[j * w + i] === its) {
      low.set(j * w + i, Math.max(low.get(j * w + i) || 0, down * smooth(none, full, Math.hypot(near.x(i) - p.x, near.y(j) - p.y))));
    }
  };
  for (let k = 0; k < land.length; k++) if (isWet[k] && dist[k] < 1e8 && !deck[at[k]] && dist[k] < road[at[k]].q.w / 2 + BESIDE) {
    const down = land[k] + UNDER_ROAD - zn[k];
    if (down > 0 && down < MOST) lower({ x: near.x(k % w), y: near.y(Math.floor(k / w)) }, down, cell + SLOPE * down, cell);
  }
  for (let a = 0, b; a < road.length; a = b + 1) {
    for (b = a; deck[a] === 1 && deck[b + 1] === 1;) b++;
    if (deck[a] !== 1) continue;
    const its = road.slice(a, b + 1).filter(p => over(...here(p)));
    const down = Math.min(MOST, Math.max(0, ...its.map(p => { const [i, j] = here(p); return land[j * w + i] + UNDER_DECK + 0.1 - p.z; })));
    if (down) for (const p of its.filter((_, n) => n % 4 === 0)) lower(p, down, ...REACH);
  }
  for (const [k, by] of low) land[k] -= by;
}

// How high the ground is drawn: the map's, brought to our road's.
export function shapeLand(W) {
  const { phase, near, hill, wet, road, between, nearRoad, N, flat, isWet, body, lakes, deck, edgeOf, tips, tipAt, past } = W;
  phase('land');
  // The ground under and beside the road follows the road's height (cut and fill): flat to 5 m, the land itself from 15 m on. Where that is
  // not closely measured (bake.js: a map of 30 m, with treetops in it) the two do not agree, and it is flat to 8 m and the land itself from 40 m;
  // but not in a hill land, whose roads are cut into the slope, with a face beside them (sides.js). Water keeps its own level (moved as the land
  // round it is), and the land under a bridge.
  const R = 45, close = hill || W.world.measured, blendTo = d => smooth(close ? 5 : 8, close ? 15 : 40, d);
  // Up to a bridge's end it lies as flat as the bridge is wide there, and less and less wide over RAMP m back from it:
  // spare(n, x, y), how much further it does so at sample n, on the side of (x, y).
  const RAMP = 80, broad = [new Float32Array(road.length), new Float32Array(road.length)];
  for (const { n, out, wide } of tips) for (let k = 0; k * ROAD_STEP < RAMP; k++) {
    const m = n + out * k;
    if (road[m]) wide.forEach((v, e) => { broad[e][m] = Math.max(broad[e][m], (v - road[m].q.w / 2 - 0.45) * (1 - (k * ROAD_STEP) / RAMP)); });
  }
  const spare = (n, x, y) => broad[(x - road[n].x) * road[n].ca - (y - road[n].y) * road[n].sa > 0 ? 1 : 0][n];
  const dist = new Float32Array(N).fill(1e9), off = new Float32Array(N).fill(1e9), top = new Float32Array(N), from = new Float32Array(N), at = new Uint32Array(N);
  const zn = new Float32Array(N), bridged = new Uint8Array(N);
  for (const [n, p] of road.entries()) if (deck[n] !== 2 && !between[n]) {
    const ci = (p.x - near.x0) / near.cell - 0.5, cj = (near.y1 - p.y) / near.cell - 0.5, r = Math.ceil((R + Math.max(broad[0][n], broad[1][n])) / near.cell);
    for (let j = Math.max(0, Math.floor(cj) - r); j <= Math.min(near.h - 1, Math.ceil(cj) + r); j++) {
      for (let i = Math.max(0, Math.floor(ci) - r); i <= Math.min(near.w - 1, Math.ceil(ci) + r); i++) {
        const u = (i - ci) * near.cell, v = (j - cj) * near.cell, dd = Math.sqrt(u * u + v * v), k = j * near.w + i;
        // Under the road itself a hand lower, so it never shows through between samples.
        if (dd < dist[k]) {
          off[k] = dd - spare(n, near.x(i), near.y(j));
          dist[k] = dd; top[k] = p.z - (dd < p.q.w / 2 + 3 ? 0.2 : 0); from[k] = p.d; at[k] = n; zn[k] = p.z; bridged[k] = deck[n];
        }
      }
    }
  }
  // Between two legs of a hairpin the ground stays under the lower one, and
  // the upper stands on its bank (below): as high as the upper it would be a
  // terrace, that hides from the lower leg who rides up there.
  const cap = new Float32Array(N).fill(Infinity);
  for (const [n, p] of road.entries()) if (!between[n]) {
    const under = p.q.w / 2 + near.cell * 1.2;
    const ci = (p.x - near.x0) / near.cell - 0.5, cj = (near.y1 - p.y) / near.cell - 0.5, r = Math.ceil(under / near.cell);
    for (let j = Math.max(0, Math.floor(cj) - r); j <= Math.min(near.h - 1, Math.ceil(cj) + r); j++) {
      for (let i = Math.max(0, Math.floor(ci) - r); i <= Math.min(near.w - 1, Math.ceil(ci) + r); i++) {
        const k = j * near.w + i;
        if (Math.abs(p.d - from[k]) > under + 1 && Math.hypot((i - ci) * near.cell, (j - cj) * near.cell) < under) cap[k] = Math.min(cap[k], p.z - 0.3);
      }
    }
  }
  // Where a road of the map's goes over ours: our sample there, and its line.
  const over = (W.world.roads || []).filter(r => r[3] === 1).map(r => [crossingOf(W, r[2]), r[2]]).filter(([n]) => n >= 0);
  // Not from a bridge, nor from its ramps (within 150 m), nor from where
  // ours goes down under another: their height is not the land's.
  const counts = Uint8Array.from(between, v => 1 - v), not = n => counts.fill(0, Math.max(0, n - 60), n + 61);
  for (let n = 0; n < road.length; n++) if (deck[n] === 1) not(n);
  for (const [n] of over) not(n);
  // The height map and the route's own heights can differ by tens of
  // metres over a stretch (a map of 10 m to 30 m on a steep face; a route's
  // heights from elsewhere): the land round the road is moved to the road's
  // height, smoothly: over a wide stretch first (near300: how much so, 1 to 0 at 300 m from it), and then what that leaves in a
  // bend or at a corner of the slope. Else the road lies in a trench of it, or on a dike, on both its sides. Water moves only with the first.
  // [m of the grid, of the frame so that it is the same in every piece of a world; m that a sample of the road weighs over;
  // m from the road to where it goes in full; to where not at all].
  const WIDE = [50, 80, 100, 300], FINE = [20, 20, 30, 130];
  const moving = ([C, wide, all, none], lies) => {
    const x0 = Math.floor(near.x0 / C) * C, y1 = Math.ceil(near.y1 / C) * C;
    const w = Math.ceil((near.x0 + near.w * near.cell - x0) / C) + 1, h = Math.ceil((y1 - near.y1 + near.h * near.cell) / C) + 1;
    const by = new Float32Array(w * h), weight = new Float32Array(w * h), least = new Float32Array(w * h).fill(Infinity);
    // From the difference every 10 m of road, each weighed by how near.
    for (const p of road.filter((_, n) => n % 4 === 0 && counts[n])) {
      const rest = p.z - lies(p.x, p.y);
      for (let j = Math.max(0, Math.ceil((y1 - p.y - none) / C)); j <= Math.min(h - 1, (y1 - p.y + none) / C); j++) {
        for (let i = Math.max(0, Math.ceil((p.x - none - x0) / C)); i <= Math.min(w - 1, (p.x + none - x0) / C); i++) {
          const q = (x0 + i * C - p.x) ** 2 + (y1 - j * C - p.y) ** 2, k = j * w + i, v = Math.exp(-q / (2 * wide * wide));
          weight[k] += v; by[k] += v * rest;
          if (q < least[k]) least[k] = q;
        }
      }
    }
    const g = { x0: x0 - C / 2, y1: y1 + C / 2, cell: C, w, h }, close = least.map((q, k) => (weight[k] > 0 ? smooth(none, all, Math.sqrt(q)) : 0));
    return [new Grid(g, by.map((v, k) => (close[k] ? (v / weight[k]) * close[k] : 0))), new Grid(g, close)];
  };
  const [first, near300] = moving(WIDE, (x, y) => near.at(x, y)), [rest] = moving(FINE, (x, y) => near.at(x, y) + first.at(x, y));
  const shift = (x, y) => first.at(x, y) + rest.at(x, y);
  // Beyond an end of our road the land goes on from its height, and is its own again R m on, so that the map's road that goes
  // on there does so without a step: of a cell there, how high.
  const beyond = (k, x, y, dem, z) => {
    const n = dist[k] < 1e8 ? at[k] : -1, on = n < 0 ? 0 : past(n, x, y) / Math.max(1, dist[k]), p = road[n];
    return on < 0.2 ? z : z + (dem + (p.z - near.at(p.x, p.y) - shift(p.x, p.y)) * smooth(R, 5, dist[k]) - z) * smooth(0.2, 0.8, on);
  };
  // Where ours goes down there, no water lies beside it that would stand over it: a brook goes on under it, in a pipe.
  const drains = (x, y, z) => {
    if (!over.some(([n]) => Math.hypot(x - road[n].x, y - road[n].y) < 150)) return false;
    const { n } = nearRoad(x, y, 60);
    return n >= 0 && z > road[n].z + 0.1;
  };
  const land = new Float32Array(N), ground = new Float32Array(N), sunk = banksOf(W);
  const move = (k, x, y) => { land[k] = isWet[k] ? flat[k] + first.at(x, y) : near.data[k] + shift(x, y); };
  for (let k = 0; k < N; k++) move(k, near.x(k % near.w), near.y(Math.floor(k / near.w)));
  for (const [k, down] of sunk) if (!isWet[k]) land[k] -= down;
  // A lake stays level: moved as a whole, as its part nearest our road is; but not where the land round it moves by APART m more in one place
  // than in another (a route whose heights are not the map's).
  // Up a river or a large lake goes no further than UNDER_QUAY m under our road beside it: the height map can have the quay as low as the river,
  // and the route some 6 m higher.
  const APART = 8, UNDER_QUAY = 2, LARGE = 300; // m; cells
  for (const its of lakes) {
    let sum = 0, all = 1e-6, quay = Infinity;
    for (const k of its) {
      if (dist[k] < R && !bridged[k]) quay = Math.min(quay, zn[k]);
      const by = near300.at(near.x(k % near.w), near.y(Math.floor(k / near.w))) ** 3;
      sum += by * (land[k] - flat[k]);
      all += by;
    }
    if (its.some(k => Math.abs(land[k] - flat[k] - sum / all) > APART)) continue;
    const up = Math.min(sum / all, its.length < LARGE ? Infinity : Math.max(0, quay - UNDER_QUAY - flat[its[0]]));
    for (const k of its) land[k] = flat[k] + up;
  }
  lowerWater(W, land, { dist, at, zn });
  let drained = false;
  if (over.length) for (let k = 0; k < N; k++) if (isWet[k]) {
    const x = near.x(k % near.w), y = near.y(Math.floor(k / near.w));
    if (drains(x, y, land[k])) { isWet[k] = 0; land[k] = near.data[k] + shift(x, y); drained = true; }
  }
  if (drained) dryClasses(W);
  const { cls } = W;
  // How far (x, y) lies from our road's edge, d m from its middle at sample n: beyond its end and under its bridges there is none.
  const offOurs = (x, y, d, n) => (past(n, x, y) > 0 || deck[n] === 1 ? Infinity : d - road[n].q.w / 2);
  const railsOver = W.tracks.filter(({ pts, bridge }) => bridge && crossingOf(W, pts) >= 0).map(({ pts }) => pts);
  const bridges = [...over.map(([, pts]) => pts), ...railsOver].flatMap(pts => [pts[0], pts.at(-1)]);
  planBanks(W);
  const bank = W.bankAt || (() => 0);
  // How high the water lies, by its samples; NaN elsewhere. A road on its shore makes some of those land (layRoads): the water goes on there.
  const lies = land.map((z, k) => (isWet[k] ? z : NaN));
  const { laid, lineBy, roadBy, lost, lift, cap: capped, uneven, afloat } = layRoads(W, land, bank, bridges, (x, y) => {
    if (dist[Math.floor((near.y1 - y) / near.cell) * near.w + Math.floor((x - near.x0) / near.cell)] > 1e8) return null;
    const { n, d } = nearRoad(x, y, R), p = road[n], tip = p ? tipAt(x, y) : null;
    // What comes onto a bridge with ours does so at its end, beside us.
    if (tip !== null && tip > p.z - 0.5) return { off: 0, share: 1, z: tip, dir: p.dir, tip: true };
    if (!p || deck[n] === 2) return null;
    const under = deck[n] && d < Math.max(edgeOf(n, -1), edgeOf(n, 1)) + 1 ? { top: p.z - UNDER_DECK - 0.3, dir: p.dir, on: d < p.q.w / 2 } : null;
    // At a bridge's end it can cross ours, under its asphalt there so that this lies on top to its edge, or go under it.
    if (deck[n] && (d > p.q.w / 2 + 2 || !tips.some(t => Math.abs(t.n - n) < 4))) return under;
    // On the bank over a sunken road it lies as that does, but evenly.
    const up = bank(x, y);
    const z = p.z + up - (deck[n] && d < p.q.w / 2 ? 0.4 : 0);
    return { off: d - p.q.w / 2, verge: close ? 1.5 : 8, share: up ? 0.3 : 1 - blendTo(d - spare(n, x, y)), z, dir: p.dir, ...under };
  });
  for (let j = 0; j < near.h; j++) for (let i = 0; i < near.w; i++) {
    const k = j * near.w + i, x = near.x(i), y = near.y(j), dem = land[k];
    const own = off[k] > R || bridged[k] ? 0 : (1 - blendTo(off[k])) * (1 - laid(k, offOurs(x, y, dist[k], at[k]))), its = dem + (top[k] - dem) * own;
    // Where ours lies in a cutting there is no water up its bank; else that keeps its own height.
    if (isWet[k] && its < dem - 0.3) { isWet[k] = 0; lies[k] = NaN; }
    const high = isWet[k] || off[k] > R || bridged[k] ? (isWet[k] ? dem : its) : beyond(k, x, y, dem, its);
    ground[k] = Math.min(cap[k], high);
  }
  raiseBanks(W, ground);
  // It never comes up through the road: one sample up the bank of a cutting,
  // or by the higher leg of a hairpin, lifts the grass through the road's
  // edge. Where it is less than UNDER below the road, the samples round that
  // place go down, each by its share in the height there; as that lifts it
  // nowhere, once along the road is enough. Under a bridge it stays clear of the whole deck, but at its ends.
  const G = new Ground(near, ground), L = new Grid(near, land), UNDER = 0.15;
  // The way the ground faces at (x, y), as drawn: over a cell either way, so smooth.
  const upAt = (x, y, e = near.cell) => [((G.at(x - e, y) - G.at(x + e, y)) * EX) / (2 * e), ((G.at(x, y - e) - G.at(x, y + e)) * EX) / (2 * e), 1];
  const atTip = new Uint8Array(road.length);
  for (const { n, out } of tips) for (let k = 0; k < 4; k++) if (road[n - out * k]) atTip[n - out * k] = 1;
  for (const [k, p] of road.entries()) {
    const left = deck[k] ? edgeOf(k, -1) : p.q.w / 2 + 0.45, wide = left + (deck[k] ? edgeOf(k, 1) : left), n = Math.ceil(wide / (near.cell / 6));
    for (let m = 0; m <= n; m++) {
      const o = (wide * m) / n - left, x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
      const over = near.inside(x, y) ? G.at(x, y) - (p.z - (deck[k] && !atTip[k] ? UNDER_DECK : UNDER)) : 0;
      if (over <= 0) continue;
      const [a, u, b, v, c, w] = G.round(x, y), by = over / (u * u + v * v + w * w);
      ground[a] -= by * u; ground[b] -= by * v; ground[c] -= by * w;
    }
  }
  // How high the water lies by (x, y), from its samples round there, of the nearest water; null where there is none within a cell or so.
  const levelBy = (x, y) => {
    const ci = (x - near.x0) / near.cell - 0.5, cj = (near.y1 - y) / near.cell - 0.5, i = Math.round(ci), j = Math.round(cj);
    const round = [];
    for (let b = Math.max(0, j - 1); b <= Math.min(near.h - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(near.w - 1, i + 1); a++) {
      if (lies[b * near.w + a] === lies[b * near.w + a]) round.push([b * near.w + a, (a - ci) ** 2 + (b - cj) ** 2 + 0.01]);
    }
    let sum = 0, all = 0;
    const its = round.length && body[round.reduce((p, q) => (q[1] < p[1] ? q : p))[0]];
    for (const [k, d] of round) if (body[k] === its) { sum += lies[k] / d; all += 1 / d; }
    return all ? sum / all : null;
  };
  // The land itself, flat between its samples as the ground is drawn; and how high the water lies at (x, y), null where there is none,
  // as up the bank of a cutting, or where a road lies over it on the shore, whose land the map's cells have as water.
  const own = new Ground(near, land), waterAt = (x, y) => {
    if (!wet(cls.nearest(x, y)) || !near.inside(x, y)) return null;
    const z = levelBy(x, y);
    if (z === null || G.at(x, y) < z - 0.3) return null;
    const line = lineBy(x, y, Infinity);
    return line?.[0] === 1 && line[1] > z + 0.2 ? null : z;
  };
  Object.assign(W, { dist, from, zn, ground, G, L, land: own, waterAt, levelBy, lies, lineBy, roadBy, lost, afloat, lift, capped, uneven, offOurs, blendTo, spare, upAt });
}

// The land over a sunken road, which no map has (stretches.js's banks): from BRINK m from its edge up as steep as earth
// lies, level to 30 m, and down to its own at 70 m; or a dike along it (dike), of a slope of grass on each side of its crest.
// It comes and goes over some 40 m along, and another road goes through it, also a path, where that comes to ours or leads from
// one that does to another: any other goes over it. No mound of it is left between two that come out within MOUND m of each other.
const BRINK = 0.8, MOUND = 30, DIKE = { foot: 2.5, slope: 3, crest: 9 }; // m from the road, m a m up, m wide
function planBanks(W) {
  const { world, road, near, cls, wet, nearRoad } = W, N = road.length, through = [];
  W.bankAt = null;
  // Outside the bends of a velodrome's track one too, as high as that is banked.
  const tracks = slopesOf(W).map((c, n) => c > BENDS && (road[n].has.track < 0 ? [0, c * road[n].q.w] : [c * road[n].q.w, 0]));
  const its = (p, n) => tracks[n] || p.has.dike || p.has.banks;
  if (!road.some(its)) return;
  for (const [n, p] of road.entries()) {
    p.bank = [0, 1].map(e => { let t = 0; for (let k = -8; k <= 8; k++) { const i = Math.min(N - 1, Math.max(0, n + k)); t += its(road[i], i)?.[e] || 0; } return t / 17; });
  }
  const high = (x, y) => { const p = road[nearRoad(x, y, 70).n]; return !!p && p.bank[0] + p.bank[1] > 0; };
  const meets = ([x, y]) => { const { n, d } = nearRoad(x, y, 10); return n >= 0 && d < road[n].q.w / 2 + 1; };
  const roads = (world.roads || []).filter(r => !r[3]), open = roads.filter(([k, , pts]) => !/footway|path|steps|track|bridleway/.test(k) || pts.some(meets));
  // Nor does one go up over it, by itself or with others, that leads from such a one to such a one: those that are left when all are taken
  // away that end elsewhere, or in nothing.
  const lead = new Set(open.flatMap(([, , pts]) => pts.map(spot))), from = new Set(open), ends = pts => [pts[0], pts.at(-1)];
  let links = roads.filter(r => !from.has(r) && ends(r[2]).every(p => high(...p)));
  for (let was = -1; was !== links.length;) {
    const many = new Map();
    was = links.length;
    for (const [, , pts] of links) for (const k of new Set(pts.map(spot))) many.set(k, (many.get(k) || 0) + 1);
    links = links.filter(([, , pts]) => ends(pts).every(p => lead.has(spot(p)) || many.get(spot(p)) > 1));
  }
  for (const [, , pts] of [...open, ...links]) for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], hit = nearRoad((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 40);
    const ours = hit.n >= 0 && hit.d < 4 && Math.abs(Math.cos(road[hit.n].dir - Math.atan2(b[0] - a[0], b[1] - a[1]))) > 0.85;
    if (!ours && (high(...a) || high(...b))) through.push([a, b]);
  }
  // That of a track lies clear of the paths round it too.
  const paths = tracks.some(Boolean) ? roads.filter(r => !from.has(r)).flatMap(([, , pts]) => pts.slice(1).map((b, i) => [pts[i], b])).filter(ab => ab.some(p => high(...p))) : [];
  // Where those come to ours, on each side; between two that do so close by there is none.
  const come = [[], []];
  for (const [a, b] of through) for (let t = 0, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; t <= l; t += 3) {
    const x = a[0] + ((b[0] - a[0]) * t) / l, y = a[1] + ((b[1] - a[1]) * t) / l, { n, d } = nearRoad(x, y, 15), p = road[n];
    if (p && d > p.q.w / 2 && d < p.q.w / 2 + 6) come[(x - p.x) * p.ca - (y - p.y) * p.sa > 0 ? 1 : 0].push(n);
  }
  come.forEach((list, e) => list.sort((a, b) => a - b).forEach((n, i) => {
    if (i && (n - list[i - 1]) * ROAD_STEP <= MOUND) for (let k = list[i - 1]; k <= n; k++) road[k].bank[e] = 0;
  }));
  // The squares with a place in them that is within 70 m of a bit of road with a bank: anywhere else there is none.
  const by = new Set(), squareOf = v => Math.floor(v / 70);
  for (const p of road) if (p.bank[0] + p.bank[1] > 0) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) by.add(cellKey(squareOf(p.x) + i, squareOf(p.y) + j));
  W.bankAt = (x, y) => {
    if (!by.has(cellKey(squareOf(x), squareOf(y)))) return 0;
    const hit = nearRoad(x, y, 70), p = road[hit.n], h = p ? p.bank[(x - p.x) * p.ca - (y - p.y) * p.sa > 0 ? 1 : 0] : 0;
    if (!h || (p.has.dike && wet(cls.nearest(x, y)))) return 0;
    const off = hit.d - p.q.w / 2, over = 2 * h * DIKE.slope + DIKE.foot + DIKE.crest - off;
    let up = p.has.track ? moundAt(h, off) : p.has.dike ? Math.max(0, Math.min(h, (off - DIKE.foot) / DIKE.slope, over / DIKE.slope))
      : Math.min(h, Math.max(0, off - BRINK) / 1.15) * smooth(70, 30, hit.d);
    // Wider further off, where the ground has only its large cells.
    for (const [a, b] of p.has.track ? [...through, ...paths] : through) up = Math.min(up, Math.max(0, toLine(x, y, a, b) - 3.5 - near.cell * smooth(12, 22, hit.d)) / 1.4);
    return up;
  };
}
// The ground there, only round the stretches that have one.
function raiseBanks({ road, near, bankAt }, ground) {
  if (!bankAt) return;
  const done = new Uint8Array(near.w * near.h), r = Math.ceil(70 / near.cell) + 1;
  for (const p of road) if (p.bank[0] + p.bank[1] > 0) {
    const ci = Math.floor((p.x - near.x0) / near.cell), cj = Math.floor((near.y1 - p.y) / near.cell);
    for (let j = Math.max(0, cj - r); j <= Math.min(near.h - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(near.w - 1, ci + r); i++) {
      const k = j * near.w + i;
      if (!done[k]) { done[k] = 1; ground[k] += bankAt(near.x(i), near.y(j)); }
    }
  }
}

// The fields of the map that are too narrow for one (FIELD) made grass.
function narrow({ world, road, cls }, data) {
  const { w, h, cell } = cls, field = new Uint8Array(data.length);
  for (let k = 0; k < data.length; k++) if (data[k] === FARM) field[k] = 1;
  const clear = (x, y) => { const i = Math.floor((x - cls.x0) / cell), j = Math.floor((cls.y1 - y) / cell); if (i >= 0 && j >= 0 && i < w && j < h) field[j * w + i] = 0; };
  for (const p of road) clear(p.x, p.y);
  for (const [, , pts] of world.roads || []) for (let n = 1; n < pts.length; n++) {
    const [[x0, y0], [x1, y1]] = [pts[n - 1], pts[n]], many = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (cell / 2)) || 1;
    for (let t = 0; t <= many; t++) clear(x0 + ((x1 - x0) * t) / many, y0 + ((y1 - y0) * t) / many);
  }
  // A house with a cell round it.
  for (const [x, y, len, wid, ang] of world.houses || []) {
    const ca = Math.cos(ang), sa = Math.sin(ang), [a, b] = [len / 2 + cell, wid / 2 + cell];
    for (let u = -a; u <= a; u += cell / 2) for (let v = -b; v <= b; v += cell / 2) clear(x + u * ca - v * sa, y + u * sa + v * ca);
  }
  // What some square of FIELD by FIELD such cells has in it is field.
  const kept = new Uint8Array(w * h);
  for (let j = 0; j + FIELD <= h; j++) for (let i = 0, wide = 0; i < w; i++) {
    // How many of its columns, up to this one, are field from row j on for FIELD rows.
    let all = field[j * w + i];
    for (let b = 1; all && b < FIELD; b++) all = field[(j + b) * w + i];
    wide = all ? wide + 1 : 0;
    if (wide >= FIELD) for (let b = 0; b < FIELD; b++) kept.fill(1, (j + b) * w + i - FIELD + 1, (j + b) * w + i + 1);
  }
  for (let k = 0; k < data.length; k++) if (data[k] === FARM && !kept[k]) data[k] = GRASS;
}

// (x, y) => whether it lies in the heart of a town, where the houses stand wall to wall: they fill FULL of the land of some HEART
// squares each way round it, without its water, and to HIGH m high over all of it. A suburb of rows, or flats in a green, does not come to that.
const SQUARE = 32, HEART = 2, FULL = 0.2, HIGH = 2.4;
export function heartOf({ world, cls }) {
  const n = SQUARE / cls.cell, w = Math.ceil(cls.w / n), h = Math.ceil(cls.h / n), [land, area, room] = [0, 1, 2].map(() => new Float64Array(w * h));
  const of = (x, y) => [Math.floor((x - cls.x0) / SQUARE), Math.floor((cls.y1 - y) / SQUARE)];
  for (let j = 0; j < cls.h; j++) for (let i = 0, to = Math.floor(j / n) * w; i < cls.w; i++) {
    const k = cls.data[j * cls.w + i];
    if (k !== WATER && k !== SEA) land[to + Math.floor(i / n)] += cls.cell ** 2;
  }
  for (const [x, y, len, wid, , ht] of world.houses || []) if (cls.inside(x, y)) {
    const [i, j] = of(x, y);
    area[j * w + i] += len * wid;
    room[j * w + i] += len * wid * ht;
  }
  const known = new Int8Array(w * h).fill(-1);
  return (x, y) => {
    const [i, j] = of(x, y);
    if (i < 0 || j < 0 || i >= w || j >= h) return false;
    if (known[j * w + i] < 0) {
      let l = 0, a = 0, r = 0;
      for (let q = Math.max(0, j - HEART); q <= Math.min(h - 1, j + HEART); q++) for (let p = Math.max(0, i - HEART); p <= Math.min(w - 1, i + HEART); p++) {
        l += land[q * w + p]; a += area[q * w + p]; r += room[q * w + p];
      }
      // Not on a bridge or a pier, with hardly any land round it.
      known[j * w + i] = l > (2 * HEART + 1) ** 2 * SQUARE ** 2 * 0.25 && a > FULL * l && r > HIGH * l ? 1 : 0;
    }
    return known[j * w + i] === 1;
  };
}

// The map has land built up along a cliff road for a wall or a lay-by, with no
// house near: town only where two houses or more stand within 80 m, else
// rock where it is steep and the land round it where it is not. The other way
// round no bare rock lies level among houses, but up where nothing grows
// (looks.js's high): there also what is built on is bare. In the heart of a
// town the ground among its houses is paved (inner), and a square or a quay beside it; in a great city (looks.js's old) all of it, and its woods are parks.
// settled(x, y): whether that is in a town: town or paved land round it, or such a park; inTown[n]: our road.
// walked(n, e): whether it has a pavement on side e, there or where the map
// has a footway right beside it (footway: ways.js).
// Nobody paves a hillside: what the map has as paved is that only where it
// lies nearly level (PAVES, over 20 m), else as the rest of the town. No square
// is made on a slope either, nor the ground among the houses of a town's heart
// where it is as steep as stairs (STEPS).
const PAVES = 0.1, STEPS = 0.25; // m a m
// And a field is as wide as FIELD of its cells somewhere, clear of roads and
// houses: what is left between those is a verge or a garden.
const FIELD = 3;
const PATCH = 40; // m
const SQUARES = 220; // m
export function settleTowns(W) {
  W.inner = heartOf(W);
  const { world, S, inner, near, cls, dist, land, road } = W, B = 40, houses = new Map(), key = (x, y) => cellKey(Math.floor(x / B), Math.floor(y / B));
  for (const [x, y] of world.houses || []) { const k = key(x, y); (houses.get(k) || houses.set(k, []).get(k)).push([x, y]); }
  const lived = (x, y) => {
    let n = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      for (const h of houses.get(key(x + i * B, y + j * B)) || []) if (Math.hypot(h[0] - x, h[1] - y) < 80 && ++n > 1) return true;
    }
    return false;
  };
  // A square, a quay or a wide avenue in the midst of a town: no house near, but its heart no further than SQUARES.
  const besideHeart = (x, y) => [0, 1, 2, 3, 4, 5, 6, 7].some(a => [0.5, 1].some(r => inner(x + Math.cos(a * 0.785) * r * SQUARES, y + Math.sin(a * 0.785) * r * SQUARES)));
  const data = cls.data.slice(), built = k => k === TOWN || k === PAVED;
  for (let j = 0; j < cls.h; j++) for (let i = 0; i < cls.w; i++) {
    const k = j * cls.w + i;
    if (S.old && cls.data[k] === FOREST) { data[k] = PARK; continue; }
    if (cls.data[k] !== TOWN && cls.data[k] !== ROCK && cls.data[k] !== PAVED) continue;
    const x = cls.x(i), y = cls.y(j), gi = Math.floor((x - near.x0) / near.cell), gj = Math.floor((near.y1 - y) / near.cell);
    if (gi < 0 || gj < 0 || gi >= near.w || gj >= near.h || dist[gj * near.w + gi] > 1e8) continue;
    const grade = Math.hypot(land.at(x + 10, y) - land.at(x - 10, y), land.at(x, y + 10) - land.at(x, y - 10)) / 20;
    if (cls.data[k] === PAVED) {
      if (grade < PAVES) continue;
      data[k] = TOWN;
    }
    const lives = lived(x, y);
    if (cls.data[k] === ROCK && !lives) continue;
    const high = beltAt(S.trees, land.at(x, y))?.[1] === null, steep = Math.abs(land.at(x + 6, y) - land.at(x - 6, y)) + Math.abs(land.at(x, y + 6) - land.at(x, y - 6)) > 9;
    if (cls.data[k] === ROCK) { if (!high && !steep) data[k] = GRASS; continue; }
    if (high || (steep && !lives)) { data[k] = ROCK; continue; }
    if (grade < (lives ? STEPS : PAVES) && (S.old || (lives ? inner(x, y) : besideHeart(x, y)))) { data[k] = PAVED; continue; }
    if (lives) continue;
    let own = GRASS;
    look: for (let r = 2; r < 24; r += 2) for (let a = 0; a < 8; a++) {
      const o = cls.nearest(x + Math.cos(a * 0.785) * r * cls.cell, y + Math.sin(a * 0.785) * r * cls.cell);
      if (o >= 0 && !built(o) && o !== WATER && o !== SEA) { own = o; break look; }
    }
    data[k] = own;
  }
  narrow(W, data);
  infield(W, data);
  const grid = new Grid(cls, data);
  const street = k => built(k) || (k === PARK && S.old > 0);
  const settled = (x, y) => [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15]].filter(([a, b]) => street(grid.nearest(x + a, y + b))).length >= 3;
  const inTown = Uint8Array.from(road, p => settled(p.x, p.y));
  // A pavement does not come and go: no gap in a town shorter than PATCH, and then no scrap of one.
  for (const v of [0, 1]) for (let a = 0, N = road.length; a < N;) {
    let b = a;
    while (b + 1 < N && inTown[b + 1] === inTown[a]) b++;
    if (inTown[a] === v && a > 0 && b < N - 1 && (b - a + 1) * ROAD_STEP < PATCH) inTown.fill(1 - v, a, b + 1);
    a = b + 1;
  }
  // Whether a bank stands over it there (stretches.js's banks).
  const bankedAt = (n, e) => road[n].bank?.[e] > 0.8, kerbed = (n, e) => road[n].q.w > 4.4 && !bankedAt(n, e) && road[n].has.kerb !== false;
  const footway = [0, 1].map(() => new Uint8Array(road.length)), walked = (n, e) => (inTown[n] || footway[e][n]) && kerbed(n, e);
  Object.assign(W, { cls: grid, settled, inTown, bankedAt, kerbed, footway, walked });
}
