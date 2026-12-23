// How high the ground of the 3D world lies (scenery.js): the water flat, the
// land brought to our road.
import { Grid, Ground } from './grids.js';
import { beltAt } from './kinds.js';
import { GRASS, PAVED, ROCK, SEA, TOWN, WATER } from './land.js';
import { EX, ROAD_STEP } from './levels.js';
import { cellKey, smooth, toLine } from './maths.js';
import { crossingOf } from './over.js';

// How high the water lies.
export function layWater(W) {
  const { phase, near, cls } = W;
  const wet = k => k === WATER || k === SEA;
  const N = near.w * near.h;
  phase('water');
  // Water lies flat: each cell of it as low as the lowest water within
  // 150 m. A map's heights can be older than its water (a channel dug
  // since), and a cell on the shore can have the land's height: else the
  // water stands up its banks in steps, or on a slope.
  const flat = Float32Array.from(near.data), isWet = new Uint8Array(N);
  {
    const { w, h } = near, r = Math.round(150 / near.cell), row = new Float32Array(N).fill(Infinity);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) isWet[j * w + i] = wet(cls.nearest(near.x(i), near.y(j))) ? 1 : 0;
    for (let j = 0; j < h; j++) {
      if (!isWet.subarray(j * w, (j + 1) * w).includes(1)) continue;
      for (let i = 0; i < w; i++) {
        let m = Infinity;
        for (let x = Math.max(0, i - r); x <= Math.min(w - 1, i + r); x++) if (isWet[j * w + x]) m = Math.min(m, near.data[j * w + x]);
        row[j * w + i] = m;
      }
    }
    for (let k = 0; k < N; k++) {
      if (!isWet[k]) continue;
      const i = k % w, j = (k - i) / w;
      for (let y = Math.max(0, j - r); y <= Math.min(h - 1, j + r); y++) flat[k] = Math.min(flat[k], row[y * w + i]);
    }
  }
  const F = new Grid(near, flat);
  Object.assign(W, { wet, N, flat, isWet, F });
}

// How high the ground is drawn: the map's, brought to our road's.
export function shapeLand(W) {
  const { phase, near, cls, hill, wet, road, N, flat, isWet, deck, edgeOf, tips, past } = W;
  phase('land');
  // The ground under and beside the road follows the road's height (cut and
  // fill): flat to 8 m, the land itself from 40 m; from 5 m to 15 m in a hill
  // land, whose roads are cut into the slope, with a face beside them
  // (sides.js). Water keeps its own level (moved as the land round it is),
  // and the land under a bridge.
  const R = 45, blendTo = d => smooth(hill ? 5 : 8, hill ? 15 : 40, d);
  // Up to a bridge's end it lies as flat as the bridge is wide there, and less and less wide over RAMP m back from it:
  // spare(n, x, y), how much further it does so at sample n, on the side of (x, y).
  const RAMP = 80, broad = [new Float32Array(road.length), new Float32Array(road.length)];
  for (const { n, out, wide } of tips) for (let k = 0; k * ROAD_STEP < RAMP; k++) {
    const m = n + out * k;
    if (road[m]) wide.forEach((v, e) => { broad[e][m] = Math.max(broad[e][m], (v - road[m].q.w / 2 - 0.45) * (1 - (k * ROAD_STEP) / RAMP)); });
  }
  const spare = (n, x, y) => broad[(x - road[n].x) * road[n].ca - (y - road[n].y) * road[n].sa > 0 ? 1 : 0][n];
  const dist = new Float32Array(N).fill(1e9), off = new Float32Array(N).fill(1e9), top = new Float32Array(N), from = new Float32Array(N);
  const zn = new Float32Array(N), bridged = new Uint8Array(N);
  for (const [n, p] of road.entries()) if (deck[n] !== 2) {
    const ci = (p.x - near.x0) / near.cell - 0.5, cj = (near.y1 - p.y) / near.cell - 0.5, r = Math.ceil((R + Math.max(broad[0][n], broad[1][n])) / near.cell);
    for (let j = Math.max(0, Math.floor(cj) - r); j <= Math.min(near.h - 1, Math.ceil(cj) + r); j++) {
      for (let i = Math.max(0, Math.floor(ci) - r); i <= Math.min(near.w - 1, Math.ceil(ci) + r); i++) {
        const u = (i - ci) * near.cell, v = (j - cj) * near.cell, dd = Math.sqrt(u * u + v * v), k = j * near.w + i;
        // Under the road itself a hand lower, so it never shows through between samples.
        if (dd < dist[k]) {
          off[k] = dd - spare(n, near.x(i), near.y(j));
          dist[k] = dd; top[k] = p.z - (dd < p.q.w / 2 + 3 ? 0.2 : 0); from[k] = p.d; zn[k] = p.z; bridged[k] = deck[n];
        }
      }
    }
  }
  // Between two legs of a hairpin the ground stays under the lower one, and
  // the upper stands on its bank (below): as high as the upper it would be a
  // terrace, that hides from the lower leg who rides up there.
  const cap = new Float32Array(N).fill(Infinity);
  for (const p of road) {
    const under = p.q.w / 2 + near.cell * 1.2;
    const ci = (p.x - near.x0) / near.cell - 0.5, cj = (near.y1 - p.y) / near.cell - 0.5, r = Math.ceil(under / near.cell);
    for (let j = Math.max(0, Math.floor(cj) - r); j <= Math.min(near.h - 1, Math.ceil(cj) + r); j++) {
      for (let i = Math.max(0, Math.floor(ci) - r); i <= Math.min(near.w - 1, Math.ceil(ci) + r); i++) {
        const k = j * near.w + i;
        if (Math.abs(p.d - from[k]) > under + 1 && Math.hypot((i - ci) * near.cell, (j - cj) * near.cell) < under) cap[k] = Math.min(cap[k], p.z - 0.3);
      }
    }
  }
  // The height map and the route's own heights can differ by tens of
  // metres over a stretch (a map of 10 m to 30 m on a steep face; a route's
  // heights from elsewhere): the land round the road is moved to the road's
  // height, smoothly, and less and less up to 300 m from it. On a grid of
  // 50 m of the frame (so the same in every piece of a world), from the
  // difference every 25 m of road, each weighed by how near.
  // Where a road of the map's goes over ours, our sample there.
  const under = (W.world.roads || []).filter(r => r[3] === 1).map(r => crossingOf(W, r[2])).filter(n => n >= 0);
  const shift = (() => {
    const C = 50, sx = Math.floor(near.x0 / C) * C, sy = Math.ceil(near.y1 / C) * C;
    const cw = Math.ceil((near.x0 + near.w * near.cell - sx) / C) + 1, ch = Math.ceil((sy - near.y1 + near.h * near.cell) / C) + 1;
    const B = 300, bins = new Map();
    // Not from a bridge, nor from its ramps (within 150 m), nor from where
    // ours goes down under another: their height is not the land's.
    const own = new Uint8Array(road.length).fill(1), not = n => own.fill(0, Math.max(0, n - 60), n + 61);
    for (let n = 0; n < road.length; n++) if (deck[n] === 1) not(n);
    under.forEach(not);
    for (const p of road.filter((_, n) => n % 10 === 0 && own[n])) {
      const key = cellKey(Math.floor(p.x / B), Math.floor(p.y / B));
      (bins.get(key) || bins.set(key, []).get(key)).push([p.x, p.y, p.z - near.at(p.x, p.y)]);
    }
    const out = new Float32Array(cw * ch);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const x = sx + i * C, y = sy - j * C, bx = Math.floor(x / B), by = Math.floor(y / B);
      let sw = 0, so = 0, dmin = Infinity;
      for (let a = bx - 1; a <= bx + 1; a++) for (let b = by - 1; b <= by + 1; b++) for (const [px, py, o] of bins.get(cellKey(a, b)) || []) {
        const q = (px - x) ** 2 + (py - y) ** 2;
        if (q > 90000) continue;
        const w = Math.exp(-q / 12800);
        sw += w; so += w * o;
        if (q < dmin) dmin = q;
      }
      out[j * cw + i] = sw > 0 ? (so / sw) * smooth(300, 100, Math.sqrt(dmin)) : 0;
    }
    return new Grid({ x0: sx - C / 2, y1: sy + C / 2, cell: C, w: cw, h: ch }, out);
  })();
  // Beyond an end of our road the land goes on from its height, and is its own again R m on, so that the map's road that goes
  // on there does so without a step: of a cell there, how high.
  const last = road.length - 1, beyond = (k, x, y, dem, z) => {
    const n = from[k] === 0 ? 0 : from[k] === Math.fround(road[last].d) ? last : -1, on = n < 0 ? 0 : past(n, x, y) / Math.max(1, dist[k]), p = road[n];
    return on < 0.2 ? z : z + (dem + (p.z - near.at(p.x, p.y) - shift.at(p.x, p.y)) * smooth(R, 5, dist[k]) - z) * smooth(0.2, 0.8, on);
  };
  // Where ours goes down there, the water beside it (within 60 m) lies lower than ours, and at its own height again 150 m off: how much lower.
  const sinks = under.map(n => {
    const p = road[n], c = near.cell, i0 = Math.round((p.x - near.x0) / c), j0 = Math.round((near.y1 - p.y) / c), r = Math.ceil(60 / c);
    let high = -Infinity;
    for (let j = Math.max(0, j0 - r); j <= Math.min(near.h - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(near.w - 1, i0 + r); i++) {
      if (isWet[j * near.w + i]) high = Math.max(high, flat[j * near.w + i] + shift.at(near.x(i), near.y(j)));
    }
    return [p, high + 0.6 - p.z];
  }).filter(([, by]) => by > 0);
  const sunk = (x, y) => Math.max(0, ...sinks.map(([p, by]) => by * smooth(150, 60, Math.hypot(x - p.x, y - p.y))));
  const land = new Float32Array(N), ground = new Float32Array(N);
  for (let j = 0; j < near.h; j++) for (let i = 0; i < near.w; i++) {
    const k = j * near.w + i, water = isWet[k];
    const dem = (land[k] = (water ? flat[k] - sunk(near.x(i), near.y(j)) : near.data[k]) + shift.at(near.x(i), near.y(j)));
    const its = off[k] > R || water || bridged[k] ? dem : beyond(k, near.x(i), near.y(j), dem, top[k] + (dem - top[k]) * blendTo(off[k]));
    ground[k] = Math.min(cap[k], its);
  }
  raiseBanks(W, ground);
  // It never comes up through the road: one sample up the bank of a cutting,
  // or by the higher leg of a hairpin, lifts the grass through the road's
  // edge. Where it is less than UNDER below the road, the samples round that
  // place go down, each by its share in the height there; as that lifts it
  // nowhere, once along the road is enough. Under a bridge it stays clear of the whole deck, but at its ends.
  const G = new Ground(near, ground), L = new Grid(near, land), UNDER = 0.15, UNDER_DECK = 1.3;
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
  // The land itself, flat between its samples as the ground is drawn; and how high the water lies at (x, y), null where there is none.
  const own = new Ground(near, land);
  const waterAt = (x, y) => {
    if (!wet(cls.nearest(x, y)) || !near.inside(x, y)) return null;
    const [a, , b, , c] = own.round(x, y), at = [a, b, c].filter(k => isWet[k]);
    return Math.min(...(at.length ? at.map(k => land[k]) : [own.at(x, y) - 0.4]));
  };
  Object.assign(W, { dist, from, zn, ground, G, L, land: own, waterAt, blendTo, spare, upAt });
}

// The land over a sunken road, which no map has (stretches.js's banks): from BRINK m from its edge up as steep as earth
// lies, level to 30 m, and down to its own at 70 m; it comes and goes over some 40 m along, and another road goes through it.
const BRINK = 0.8;
function raiseBanks(W, ground) {
  const { world, road, near, nearRoad } = W, N = road.length, through = [];
  W.bankAt = null;
  if (!road.some(p => p.has.banks)) return;
  for (const [n, p] of road.entries()) {
    p.bank = [0, 1].map(e => { let t = 0; for (let k = -8; k <= 8; k++) t += road[Math.min(N - 1, Math.max(0, n + k))].has.banks?.[e] || 0; return t / 17; });
  }
  const high = (x, y) => { const p = road[nearRoad(x, y, 70).n]; return !!p && p.bank[0] + p.bank[1] > 0; };
  for (const [k, , pts, bridge] of world.roads || []) if (!bridge && !/footway|path|steps|track|bridleway/.test(k)) for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], hit = nearRoad((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 40);
    const ours = hit.n >= 0 && hit.d < 4 && Math.abs(Math.cos(road[hit.n].dir - Math.atan2(b[0] - a[0], b[1] - a[1]))) > 0.85;
    if (!ours && (high(...a) || high(...b))) through.push([a, b]);
  }
  W.bankAt = (x, y) => {
    const hit = nearRoad(x, y, 70), p = road[hit.n], h = p ? p.bank[(x - p.x) * p.ca - (y - p.y) * p.sa > 0 ? 1 : 0] : 0;
    if (!h) return 0;
    let up = Math.min(h, Math.max(0, hit.d - p.q.w / 2 - BRINK) / 1.15) * smooth(70, 30, hit.d);
    for (const [a, b] of through) up = Math.min(up, Math.max(0, toLine(x, y, a, b) - 3.5) / 1.4);
    return up;
  };
  // Only round the stretches that have one.
  const done = new Uint8Array(near.w * near.h), r = Math.ceil(70 / near.cell) + 1;
  for (const p of road) if (p.bank[0] + p.bank[1] > 0) {
    const ci = Math.floor((p.x - near.x0) / near.cell), cj = Math.floor((near.y1 - p.y) / near.cell);
    for (let j = Math.max(0, cj - r); j <= Math.min(near.h - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(near.w - 1, ci + r); i++) {
      const k = j * near.w + i;
      if (!done[k]) { done[k] = 1; ground[k] += W.bankAt(near.x(i), near.y(j)); }
    }
  }
}

// The map has land built up along a cliff road for a wall or a lay-by, with no
// house near: town only where two houses or more stand within 80 m, else
// rock where it is steep and the land round it where it is not. The other way
// round no bare rock lies level among houses, but up where nothing grows
// (looks.js's high): there also what is built on is bare. settled(x, y):
// whether our road runs through a town there: town or paved land round it.
export function settleTowns(W) {
  const { world, S, near, cls, dist, land } = W, B = 40, houses = new Map(), key = (x, y) => cellKey(Math.floor(x / B), Math.floor(y / B));
  for (const [x, y] of world.houses || []) { const k = key(x, y); (houses.get(k) || houses.set(k, []).get(k)).push([x, y]); }
  const lived = (x, y) => {
    let n = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      for (const h of houses.get(key(x + i * B, y + j * B)) || []) if (Math.hypot(h[0] - x, h[1] - y) < 80 && ++n > 1) return true;
    }
    return false;
  };
  const data = cls.data.slice(), built = k => k === TOWN || k === PAVED;
  for (let j = 0; j < cls.h; j++) for (let i = 0; i < cls.w; i++) {
    const k = j * cls.w + i;
    if (cls.data[k] !== TOWN && cls.data[k] !== ROCK) continue;
    const x = cls.x(i), y = cls.y(j), gi = Math.floor((x - near.x0) / near.cell), gj = Math.floor((near.y1 - y) / near.cell);
    if (gi < 0 || gj < 0 || gi >= near.w || gj >= near.h || dist[gj * near.w + gi] > 1e8) continue;
    const lives = lived(x, y);
    if (cls.data[k] === ROCK && !lives) continue;
    const high = beltAt(S.trees, land.at(x, y))?.[1] === null, steep = Math.abs(land.at(x + 6, y) - land.at(x - 6, y)) + Math.abs(land.at(x, y + 6) - land.at(x, y - 6)) > 9;
    if (cls.data[k] === ROCK) { if (!high && !steep) data[k] = GRASS; continue; }
    if (high || (steep && !lives)) { data[k] = ROCK; continue; }
    if (lives) continue;
    let own = GRASS;
    look: for (let r = 2; r < 24; r += 2) for (let a = 0; a < 8; a++) {
      const o = cls.nearest(x + Math.cos(a * 0.785) * r * cls.cell, y + Math.sin(a * 0.785) * r * cls.cell);
      if (o >= 0 && !built(o) && o !== WATER && o !== SEA) { own = o; break look; }
    }
    data[k] = own;
  }
  const grid = new Grid(cls, data);
  const settled = (x, y) => [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15]].filter(([a, b]) => built(grid.nearest(x + a, y + b))).length >= 3;
  Object.assign(W, { cls: grid, settled });
}
