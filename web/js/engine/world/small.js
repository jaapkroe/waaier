// The ground near our road in the 3D world (scenery.js), in cells of its own,
// FINE to a side of the others: a lattice of points, that knows of each how
// far the road and the other roads are. As uneven as its land is, and under
// what lies on it: the road's sides (sides.js), which it meets where they
// end, and the other roads.
import { Grid, Ground } from './grids.js';
import { CLOSE } from './laid.js';
import { CEMETERY, FARM, FOREST, GRASS, HEATH, MEADOW, ORCHARD, PARK, PAVED, PITCH, ROCK, SAND, SCRUB, TOWN } from './land.js';
import { ROAD_STEP } from './levels.js';
import { noise, smooth, toLine } from './maths.js';
import { WALL, WIDE } from './quays.js';
import { LAST, OUT } from './sides.js';

export const FINE = 4;
const STEEP = 3; // times as far from the road as DET.small there can be some by another road
export const APART = 14; // m along the route: further than this, another stretch of the road
const VERGE = CLOSE[1]; // m beside another road the land is even
const REACH = 19; // m from the road's middle, within which each point knows its nearest sample
// How uneven each land is, m.
const ROUGH = { [ROCK]: 0.5, [SCRUB]: 0.34, [FOREST]: 0.3, [HEATH]: 0.36, [MEADOW]: 0.24, [GRASS]: 0.24, [SAND]: 0.3, [ORCHARD]: 0.16, [FARM]: 0.14,
  [PARK]: 0.12, [CEMETERY]: 0.08, [TOWN]: 0.06, [PITCH]: 0, [PAVED]: 0 };

// The points: slots, of each of the grid's cells where its sixteen are, or -1; by: of a cell 1, it is of small ones,
// 2, and near the road's sides, 4, and another road lies there on land not as the large cells have it; far, from: how far the
// road's middle is, and its sample there; way: how far the edge of another road, less than 0 on it; own: how high the
// ground is, drawn: and is drawn, under what lies on it, hid: 1 where that hides it; steep: of a cell, 1 where it is of small ones for another
// road's sake.
export function cutSmall(W) {
  const { near, reach, route, road, deck, onRoad, DET, ways, rides, selves, allKerbs, offWays, uneven } = W, w = near.w, N = w * near.h, e = near.cell / FINE;
  const X0 = near.x0 + near.cell / 2, Y0 = near.y1 - near.cell / 2;
  const by = new Uint8Array(N), slots = new Int32Array(N).fill(-1);
  // The cells it takes: those with a corner nearer the road than DET.small. Of each its points but those on its far edges, which the next have.
  // And further off those by which another road lies in steep land (laid.js), and those round them; and those at a quay (quays.js).
  let many = 0;
  const steep = new Uint8Array(N);
  if (!DET.rough) for (let j = 1; j + 2 < near.h; j++) for (let k = j * w + 1; k < j * w + w - 2; k++) {
    if (uneven[k] && reach[k] < STEEP * DET.small) for (const q of [k - w, k, k + w]) steep.fill(1, q - 1, q + 2);
  }
  for (let k = 0; k < N; k++) if (W.quayed[k]) steep[k] = 1;
  for (let j = 0; j + 1 < near.h; j++) for (let i = 0; i + 1 < w; i++) {
    const k = j * w + i;
    if (Math.min(reach[k], reach[k + 1], reach[k + w], reach[k + w + 1]) >= DET.small && !steep[k]) continue;
    by[k] = 1;
    for (const q of [k, k + 1, k + w, k + w + 1]) if (slots[q] < 0) slots[q] = many++;
  }
  const many16 = many * 16, far = new Float32Array(many16).fill(1e9), from = new Int32Array(many16).fill(-1), way = new Float32Array(many16).fill(9);
  const id = (I, J) => {
    const i = I >> 2, j = J >> 2, s = I < 0 || J < 0 || i >= w || j >= near.h ? -1 : slots[j * w + i];
    return s < 0 ? -1 : s * 16 + (J & 3) * 4 + (I & 3);
  };
  // Every point in the box round (x, y), r m each way: fn(its number, its place from there).
  const round = (x0, y0, x1, y1, fn) => {
    for (let J = Math.max(0, Math.floor((Y0 - y1) / e)); J <= (Y0 - y0) / e + 1; J++) for (let I = Math.max(0, Math.floor((x0 - X0) / e)); I <= (x1 - X0) / e + 1; I++) {
      const v = id(I, J);
      if (v >= 0) fn(v, X0 + I * e, Y0 - J * e);
    }
  };
  road.forEach((p, n) => {
    if (!onRoad[n] && deck[n] !== 2) round(p.x - REACH, p.y - REACH, p.x + REACH, p.y + REACH, (v, x, y) => {
      const dx = x - p.x, dy = y - p.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < far[v]) { far[v] = d; from[v] = n; }
    });
  });
  // And the nearest of another stretch of the road, as the other leg of a hairpin, or -1: far from it along the route, and nearer as
  // the crow flies, else it is this one a little further on. One before it and, `many16` on, one after it: round a bend there is both.
  const apart = (a, b) => {
    const p = road[a], q = road[b], d = Math.abs(p.d - q.d), along = route.loop ? Math.min(d, route.total - d) : d;
    return along > APART && Math.hypot(p.x - q.x, p.y - q.y) < along * 0.8;
  };
  const far2 = new Float32Array(2 * many16).fill(1e9), from2 = new Int32Array(2 * many16).fill(-1);
  road.forEach((p, n) => {
    if (!onRoad[n] && deck[n] !== 2) round(p.x - REACH, p.y - REACH, p.x + REACH, p.y + REACH, (v, x, y) => {
      const dx = x - p.x, dy = y - p.y, d = Math.sqrt(dx * dx + dy * dy);
      const u = n < from[v] ? v : v + many16;
      if (d < far2[u] && apart(n, from[v])) { far2[u] = d; from2[u] = n; }
    });
  });
  const segment = (a, b, hw) => {
    const m = hw + VERGE;
    round(Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, (v, x, y) => {
      const d = toLine(x, y, a, b) - hw;
      if (d >= way[v]) return;
      way[v] = d;
    });
  };
  for (const o of ways) if (!o.gone) for (let i = 1; i < o.pts.length; i++) if (rides(o.pts[i - 1], o.pts[i]) === undefined) segment(o.pts[i - 1], o.pts[i], o.r.hw);
  for (const [a, b, hw] of selves) segment(a, b, hw);
  for (const k of allKerbs) round(...k.box.map((v, i) => v + (i < 2 ? -2 : 2)), (v, x, y) => {
    if (way[v] > -0.2) way[v] = Math.min(way[v], offWays(0)(x, y) ? 1 : -0.2);
  });
  for (let j = 0; j < near.h; j++) for (let i = 0; i < w; i++) {
    const s = slots[j * w + i];
    if (s < 0) continue;
    let close = false;
    for (let v = s * 16; v < s * 16 + 16; v++) close ||= far[v] < 13;
    if (close) for (const q of [0, -1, -w, -w - 1]) if (by[j * w + i + q]) by[j * w + i + q] |= 2;
  }
  // The point nearest (x, y), or -1; the road's sample nearest it, as far as OUT and a bit beside the road, or -1.
  const at = (x, y) => id(Math.round((x - X0) / e), Math.round((Y0 - y) / e));
  const nearest = (x, y, by, ok = () => true) => {
    let n = by, best = Infinity;
    for (let k = Math.max(0, by - 3), to = Math.min(road.length - 1, by + 3); k <= to; k++) {
      const dx = road[k].x - x, dy = road[k].y - y, d = onRoad[k] ? Infinity : dx * dx + dy * dy;
      if (d < best && ok(k)) { best = d; n = k; }
    }
    return n;
  };
  const sample = (x, y) => { const v = at(x, y); return v < 0 || from[v] < 0 ? -1 : nearest(x, y, from[v]); };
  // The nearest of another stretch of the road by (x, y) than that of sample n, or null.
  const other = (x, y, n) => {
    const v = at(x, y);
    let q = null, best = Infinity;
    // Within these few samples of ours all is this stretch.
    if (v >= 0) for (const k of [from[v], from2[v], from2[v + many16]]) if (k >= 0 && (Math.abs(k - n) + 3) * ROAD_STEP > APART) {
      const m = nearest(x, y, k, i => apart(i, n)), d = apart(m, n) ? Math.hypot(road[m].x - x, road[m].y - y) : Infinity;
      if (d < best) { best = d; q = road[m]; }
    }
    return q;
  };
  // Whether (x, y) lies pad m or more off the other roads: as offWays, but asked there only close by.
  const offWay = (x, y, pad) => { const v = at(x, y); return v < 0 || way[v] > pad + e * 0.75 || offWays(pad)(x, y); };
  Object.assign(W, { small: { by, slots, steep, far, from, way, id, sample, other, offWay, X0, Y0, e } });
}

// The ground as high as it is drawn, with what lies on it; on another road (onWay) as high as that, level from side to side, however steep
// the land is that the points beside it are of.
class Drawn extends Ground {
  constructor(g, data, small, topAt, onWay) { super(g, data); Object.assign(this, { small, topAt, onWay }); }
  at(x, y) {
    const { by } = this.small, fi = (x - this.x0) / this.cell - 0.5, fj = (this.y1 - y) / this.cell - 0.5;
    const i = Math.floor(fi), j = Math.floor(fj);
    if (i < 0 || j < 0 || i >= this.w - 1 || j >= this.h - 1) return super.at(x, y);
    const k = j * this.w + i;
    if (!(by[k] & 1)) return super.at(x, y);
    if (by[k] & 2) { const t = this.topAt(x, y); if (t !== null) return t; }
    if (by[k] & 4) { const t = this.onWay(x, y, k); if (t !== null) return t; }
    // In the small cell's two triangles, as Ground's.
    const a = Math.min(FINE - 1, Math.floor((fi - i) * FINE)), b = Math.min(FINE - 1, Math.floor((fj - j) * FINE));
    const u = (fi - i) * FINE - a, v = (fj - j) * FINE - b;
    return u >= v ? this.#own(k, a, b) * (1 - u) + this.#own(k, a + 1, b) * (u - v) + this.#own(k, a + 1, b + 1) * v
      : this.#own(k, a, b) * (1 - v) + this.#own(k, a, b + 1) * (v - u) + this.#own(k, a + 1, b + 1) * u;
  }
  // The height of point p, q of the small ones of cell k.
  #own(k, p, q) {
    const { slots, own } = this.small;
    return own[slots[k + (q >> 2) * this.w + (p >> 2)] * 16 + (q & 3) * 4 + (p & 3)];
  }
}

// How high its points are: W's G from here on.
export function layGround(W) {
  const { near, ground, road, reach, onRoad, deck, G: low, DET, beside, sideBase, surface, topAt, waterAt, bedAt } = W;
  const { cls, small, past, land, tipAt, pastTip, lineBy, roadBy, offOurs, quayAt, inletAt } = W, w = near.w;
  const { by, slots, steep, far, from, way, id, X0, Y0, e } = small, out = new Grid(near, reach);
  const own = new Float32Array(far.length), drawn = new Float32Array(far.length), cap = new Float32Array(far.length).fill(Infinity), hid = new Uint8Array(far.length);
  // Beside each sample a point stays as low as the road's side is within
  // EDGE m of it, so that no edge of a small cell cuts through its faces and
  // banks; less and less so to where the side ends.
  const EDGE = 3.6, step = new Float32Array(2 * OUT + 4);
  road.forEach((p, n) => {
    if (onRoad[n]) return;
    const ca = Math.cos(p.dir), sa = Math.sin(p.dir), hw = p.q.w / 2, inside = [-hw, hw].map(off => Math.min(p.z, surface(p, off)));
    const ahead = road[n + 1] || p, behind = road[n - 1] || p, rise = (ahead.z - behind.z) / Math.max(1, ahead.d - behind.d);
    const ci = (p.x - X0) / e, cj = (Y0 - p.y) / e, r = Math.ceil((hw + OUT + 1) / e);
    for (const k of [0, 1]) {
      const o = beside[n][k];
      // On the asphalt of another stretch: the ground stays under both; so it does under our deck, where that begins.
      if (!o || deck[n] === 1) for (let J = Math.floor(cj) - r; J <= cj + r + 1; J++) for (let I = Math.floor(ci) - r; I <= ci + r + 1; I++) {
        const dx = (I - ci) * e, dy = (cj - J) * e, off = (dx * ca - dy * sa) * (k ? 1 : -1), v = id(I, J);
        if (v >= 0 && off >= 0 && off < hw + (o ? 0.5 : 2) && Math.abs(dx * sa + dy * ca) < 2) cap[v] = Math.min(cap[v], inside[k] - 0.35);
      }
      if (!o || deck[n]) continue;
      const { E, Z, to } = o, at = m => {
        if (m <= 0) return inside[k];
        for (let j = 1; j < LAST; j++) if (m <= E[j]) return Z[j - 1] + (Z[j] - Z[j - 1]) * (E[j] > E[j - 1] ? (m - E[j - 1]) / (E[j] - E[j - 1]) : 1);
        return Z[LAST - 1];
      };
      const last = Math.min(step.length - 1, Math.ceil((to + 1) * 2));
      for (let q = 0; q <= last; q++) step[q] = at(q / 2);
      const wide = Math.max(0, -p.bend * o.s);
      // As far out as the sides just before and after it are there too.
      const least = [-2, -1, 1, 2].reduce((t, q) => { const b = beside[n + q]?.[k]; return !b || b.deck || onRoad[n + q] ? 0 : Math.min(t, b.to); }, to);
      for (let J = Math.floor(cj) - r; J <= cj + r + 1; J++) for (let I = Math.floor(ci) - r; I <= ci + r + 1; I++) {
        const dx = (I - ci) * e, dy = (cj - J) * e, off = (dx * ca - dy * sa) * o.s, m = off - hw;
        // Beyond the end of a side cut short (sides.js) the land comes up no steeper than so.
        if (o.short && off >= 0 && m > to && m < to + 4 && Math.abs(dx * sa + dy * ca) < 2) {
          const v = id(I, J);
          if (v >= 0) cap[v] = Math.min(cap[v], at(to) - 0.3 + 1.2 * Math.max(0, m - to - 1.2));
          continue;
        }
        // Where the side of another stretch of ours goes on from it, as low for as far beyond.
        if (off < 0 || m > to + (o.meets ? EDGE : 0) || Math.abs(dx * sa + dy * ca) > 1.5 * (1 + wide * off)) continue;
        const v = id(I, J);
        if (v < 0) continue;
        // (A pavement is level but for its kerb: a hand under it is enough, and more would show beside it as a hole in the paving of an island;
        // up a steep street a hand under where it is there, not at the sample beside it. But within a cell of the kerb, where the pavement goes on
        // over it, as low as the road: from there to a point under the asphalt the ground would come up through the edge of that.)
        const level = o.town && !o.meets, kerb = m < Math.min(EDGE, to - 0.7) ? Math.max(0.7, m + 0.01) : 0.7;
        const l = level ? kerb : o.meets || m < 4 ? EDGE : EDGE * Math.max(0, (to - m) / Math.max(0.5, to - 4));
        let z = Math.min(at(Math.min(to, m)), at(Math.min(to, m + l)), at(m - l));
        for (let q = Math.max(0, Math.ceil((m - l) * 2)), end = Math.min(last, Math.floor((m + l) * 2)); q <= end; q++) z = Math.min(z, step[q]);
        // Of a shore only just: it comes down to the water, and lies nowhere under it.
        cap[v] = Math.min(cap[v], z - (o.water ? 0.04 : level ? 0.1 + Math.max(0, -rise * (dx * sa + dy * ca)) : 0.32 * Math.min(1, l / EDGE)));
        // Not beside another road: between its edge and the road's sides the ground can show.
        if (m < least - 1.2 && way[v] > 2.5) hid[v] = 1;
      }
    }
  });
  // The land by itself, as the large cells have it, but at once its own past the end of a bridge.
  const rest = (x, y) => (pastTip(x, y) ? Math.min(low.at(x, y), land.at(x, y)) : low.at(x, y));
  // How much another road in cell k is one of the small cells, 0..1.
  const fine = (k, x, y) => steep[k] || smooth(DET.small - 1, DET.small - 7, out.at(x, y));
  // On the paving of a quay it lies as that does; behind it on its own, also where the ground under that paving goes down to the water beside it.
  const quayed = (x, y) => { const q = quayAt?.(x, y); return !!q && q[0] < q[3]; };
  const onWay = (x, y, k) => {
    const z = fine(k, x, y) === 1 ? roadBy(x, y) : null;
    return z === null || tipAt(x, y) !== null || quayed(x, y) ? null : z;
  };
  // How high the road would lie m beyond its end at sample n.
  const goesOn = (n, m) => { const p = road[n], q = road[n ? n - 1 : 1]; return p.z + ((p.z - q.z) * m) / Math.abs(p.d - q.d); };
  for (let j = 0; j < near.h; j++) for (let i = 0; i < w; i++) {
    const s = slots[j * w + i];
    if (s < 0) continue;
    for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
      const v = s * 16 + b * 4 + a, x = X0 + i * near.cell + a * e, y = Y0 - j * near.cell - b * e, d = far[v];
      let z = rest(x, y);
      const after = d < 18 && past(from[v], x, y);
      if (after) z += (goesOn(from[v], after) - z) * smooth(12, 1, d) * smooth(0.2, 0.8, after / d);
      else if (d < 18 && !deck[from[v]]) z += (sideBase(x, y, d, from[v]) - z) * smooth(18, 14, d);
      // Up to a bridge's end as high as its deck, from side to side, also where the map's water begins before that, or its wall stands in it.
      const tip = tipAt(x, y), wet = waterAt(x, y), atTip = tip !== null && tip >= z && (wet === null || (d < 1e8 && tip > road[from[v]].z - 0.5)), water = atTip ? null : wet;
      if (atTip) z = tip;
      else if (water !== null) z = water;
      else if (d > 13 && way[v] > VERGE) {
        const rough = (ROUGH[cls.nearest(x, y)] || 0) * smooth(13, 19, d) * smooth(DET.small - 1, DET.small - 8, out.at(x, y));
        z += rough * (noise(x, y, 6) + 0.4 * noise(y, x, 2.6) - 0.7);
      }
      // Another road goes along a slope level from side to side, its bed cut in and filled up; under a deck of ours too.
      const line = way[v] < VERGE && !atTip ? lineBy(x, y, d < 1e8 ? offOurs(x, y, d, from[v]) : Infinity) : null;
      if (line) z += (line[1] - z) * line[0] * fine(j * w + i, x, y);
      // The bed of a stream, but where such a road goes over it.
      if (water === null && !atTip) z += (bedAt(x, y, z) - z) * (1 - (line?.[0] || 0)) * smooth(DET.small - 1, DET.small - 6, out.at(x, y));
      // Under the paving of a quay down to the water, but not under a road that comes over it, and behind it up to the land; an inlet it goes on
      // over, or a corner of the map's steps, is none there.
      const quay = quayAt?.(x, y), off = quay?.[0], wide = quay?.[3];
      if (quay && off < Math.min(WALL, wide)) z = way[v] < 0.5 && (line || off > 0) ? (off > 0 ? quay[1] : z) : (off < -1 ? water : null) ?? quay[2];
      else if (quay && water !== null && !(way[v] < 0.5 && line) && (off < WIDE + 4 || (off < 18 && inletAt(x, y)))) z = quay[1];
      else if (quay && off < (way[v] < VERGE ? wide : wide + 3)) z = quay[1] - 0.05 + (z - quay[1] + 0.05) * smooth(wide, wide + 3, off);
      // Where it is not as the large cells have it, a road on it is cut at the small ones (ways.js).
      if (way[v] < VERGE && Math.abs(z - low.at(x, y)) > 0.02) for (const q of [0, -1, -w, -w - 1]) by[j * w + i + q] |= 4;
      own[v] = z;
      // The water lies level up to under the side of ours. Under another road the land lies lower, near its edge only a little: from
      // there it rises to the paving beside the road, which would hang.
      drawn[v] = z === water ? Math.max(z - 0.04, Math.min(z, cap[v])) : Math.min(way[v] < 0.1 && d < 1e8 ? z - Math.min(0.2, 0.02 + 0.25 * Math.max(0, -way[v])) : z, cap[v]);
    }
  }
  Object.assign(small, { own, drawn, hid });
  // At low detail the large cells are drawn, there as well: how high those lie.
  if (DET.rough) W.rough = new Ground(near, ground.map((z, k) => (slots[k] < 0 ? z : Math.min(z, drawn[slots[k] * 16]))));
  Object.assign(W, { G: new Drawn(near, ground, small, topAt, onWay) });
}
