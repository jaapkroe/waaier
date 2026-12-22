// How high the ground of the 3D world lies (scenery.js): the water flat, the
// land brought to our road.
import { Grid, Ground } from './grids.js';
import { SEA, WATER } from './land.js';
import { EX } from './levels.js';
import { smooth } from './maths.js';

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
  const { phase, near, road, N, flat, isWet, deck } = W;
  phase('land');
  // The ground under and beside the road follows the road's height (cut and
  // fill): flat to 8 m, the land itself from 40 m. Water keeps its own level
  // (moved as the land round it is), and the land under a bridge.
  const R = 45;
  const dist = new Float32Array(N).fill(1e9), top = new Float32Array(N), from = new Float32Array(N);
  const zn = new Float32Array(N), bridged = new Uint8Array(N);
  for (const [n, p] of road.entries()) {
    const ci = (p.x - near.x0) / near.cell - 0.5, cj = (near.y1 - p.y) / near.cell - 0.5, r = Math.ceil(R / near.cell);
    for (let j = Math.max(0, Math.floor(cj) - r); j <= Math.min(near.h - 1, Math.ceil(cj) + r); j++) {
      for (let i = Math.max(0, Math.floor(ci) - r); i <= Math.min(near.w - 1, Math.ceil(ci) + r); i++) {
        const dd = Math.hypot((i - ci) * near.cell, (j - cj) * near.cell), k = j * near.w + i;
        // Under the road itself a hand lower, so it never shows through between samples.
        if (dd < dist[k]) { dist[k] = dd; top[k] = p.z - (dd < p.q.w / 2 + 3 ? 0.2 : 0); from[k] = p.d; zn[k] = p.z; bridged[k] = deck[n]; }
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
  const shift = (() => {
    const C = 50, sx = Math.floor(near.x0 / C) * C, sy = Math.ceil(near.y1 / C) * C;
    const cw = Math.ceil((near.x0 + near.w * near.cell - sx) / C) + 1, ch = Math.ceil((sy - near.y1 + near.h * near.cell) / C) + 1;
    const B = 300, bins = new Map();
    // Not from a bridge, nor from its ramps (within 150 m): their height is
    // the bridge's, not the land's.
    const nearDeck = new Uint8Array(road.length);
    for (let n = 0; n < road.length; n++) if (deck[n]) for (let k = Math.max(0, n - 60); k <= Math.min(road.length - 1, n + 60); k++) nearDeck[k] = 1;
    for (const p of road.filter((_, n) => n % 10 === 0 && !nearDeck[n])) {
      const key = `${Math.floor(p.x / B)},${Math.floor(p.y / B)}`;
      (bins.get(key) || bins.set(key, []).get(key)).push([p.x, p.y, p.z - near.at(p.x, p.y)]);
    }
    const out = new Float32Array(cw * ch);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const x = sx + i * C, y = sy - j * C, bx = Math.floor(x / B), by = Math.floor(y / B);
      let sw = 0, so = 0, dmin = Infinity;
      for (let a = bx - 1; a <= bx + 1; a++) for (let b = by - 1; b <= by + 1; b++) for (const [px, py, o] of bins.get(`${a},${b}`) || []) {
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
  const land = new Float32Array(N), ground = new Float32Array(N);
  for (let j = 0; j < near.h; j++) for (let i = 0; i < near.w; i++) {
    const k = j * near.w + i, water = isWet[k];
    const dem = (land[k] = (water ? flat[k] : near.data[k]) + shift.at(near.x(i), near.y(j)));
    ground[k] = Math.min(cap[k], dist[k] > 1e8 || water || bridged[k] ? dem : top[k] + (dem - top[k]) * smooth(8, 40, dist[k]));
  }
  // It never comes up through the road: one sample up the bank of a cutting,
  // or by the higher leg of a hairpin, lifts the grass through the road's
  // edge. Where it is less than UNDER below the road, the samples round that
  // place go down, each by its share in the height there; as that lifts it
  // nowhere, once along the road is enough.
  const G = new Ground(near, ground), L = new Grid(near, land), UNDER = 0.15;
  // The way the ground faces at (x, y), as drawn: over a cell either way, so smooth.
  const upAt = (x, y, e = near.cell) => [((G.at(x - e, y) - G.at(x + e, y)) * EX) / (2 * e), ((G.at(x, y - e) - G.at(x, y + e)) * EX) / (2 * e), 1];
  for (const p of road) {
    const half = p.q.w / 2 + 0.45, n = Math.ceil((2 * half) / (near.cell / 6));
    for (let m = 0; m <= n; m++) {
      const o = -half + (2 * half * m) / n, x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
      const over = near.inside(x, y) ? G.at(x, y) - (p.z - UNDER) : 0;
      if (over <= 0) continue;
      const [a, u, b, v, c, w] = G.round(x, y), by = over / (u * u + v * v + w * w);
      ground[a] -= by * u; ground[b] -= by * v; ground[c] -= by * w;
    }
  }
  const D = (x, y) => {
    const i = Math.floor((x - near.x0) / near.cell), j = Math.floor((near.y1 - y) / near.cell);
    return i < 0 || j < 0 || i >= near.w || j >= near.h ? 1e9 : dist[j * near.w + i];
  };
  Object.assign(W, { dist, from, zn, ground, G, L, upAt });
}
