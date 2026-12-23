// How the map's other roads of the 3D world, and its railways, lie in the land near ours (heights.js): each on a line of its own, even along, and level
// from side to side, the land cut and filled to it, as in life; as high as ours where they meet, and as each other.
import { rankOf } from '../junction.js';
import { sideOf } from './classes.js';
import { Ground } from './grids.js';
import { RAIL_DECK } from './levels.js';
import { cellKey, smooth, spot } from './maths.js';

// Of a road, and of what is walked on, which follows the land closer.
const WALKED = /footway|path|bridleway|track|pedestrian/;
const SEEN = [250, 120];     // m from ours: they lie so up to there
const EVEN = [6, 2];         // how often a line's heights are evened out: over some 9 m, on foot over 5
const EASE = [25, 12];       // m over which one comes from the land's height to ours
const STEEP = [0.25, 0.6];   // m a m: no line goes up more steeply, where the height map is coarse
const FLAT = [5, 3];         // m beside its edge that the land is as high as it
const BANK = [12, 7];        // m on from there to where that is its own again
const FROM = [0.5, 5];       // m from ours' edge on which the land is ours' alone; 3 m on it is this one's. A path goes over our banks
const STEP = 5;              // m between the points of a line, at most
const LOW = 2;               // m under ours by the land's own height: at a bridge's end of ours such a one goes under it, a higher one crosses it
const RAMP = 60;             // m of what leads up to a bridge over ours
const BESIDE = 4;            // m between the edges of two that lie side by side, on one height
const CLOSE = 2.4;           // m beside its edge that the ground's small cells are as high as it
const BIN = 10;              // m: the squares the points and the lines are filed in

// How far (x, y) lies from the line from A to B, and how far along it that is, 0..1.
const onLine = (A, B, x, y) => {
  const dx = B.x - A.x, dy = B.y - A.y, t = Math.min(1, Math.max(0, ((x - A.x) * dx + (y - A.y) * dy) / (dx * dx + dy * dy || 1)));
  return [Math.hypot(x - A.x - t * dx, y - A.y - t * dy), t];
};
const binOf = (x, y) => cellKey(Math.floor(x / BIN), Math.floor(y / BIN)), file = (bins, k, v) => { if (bins.has(k)) bins.get(k).push(v); else bins.set(k, [v]); };
// Every so far along such a line, its middle and its edges: fn(x, y, how high it is).
const over = (A, B, hw, fn) => {
  const dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) || 1;
  for (let t = 0; t < 1; t += 0.25) for (const o of [-hw, 0, hw]) fn(A.x + dx * t + (dy / l) * o, A.y + dy * t - (dx / l) * o, A.z + (B.z - A.z) * t);
};

// The land (a Grid's data, on its samples) with those roads laid in it, in place; water they lie in is land there. ends: where the
// map's bridges over ours come down. own(x, y): our road there, {off: m from its edge, share: how much the land is brought to it,
// 0..1, z, dir, verge: m from its edge that the land is as high as it}, with top, how high they come at most, under its deck, or null. Gives:
//   laid(k, off)       how much the land at sample k, off m from ours' edge, lies as one of those roads does, 0..1
//   lineBy(x, y, off)  [how much it does at (x, y), for the ground's small cells, how high the road there is], or null
//   lift(x, y, z)      one there is no lower than z, on the bank up to a bridge (over.js)
//   uneven             of a cell, by its first sample, 1 where only the small ones can tell how a road lies
export function layRoads(W, land, ends, own) {
  const { near, isWet } = W, { w, h, cell } = near, N = w * h, uneven = new Uint8Array(N), roads = new Float32Array(N), L = new Ground(near, land);
  const { P, links, at } = linesOf(W, land), bins = new Map(), filed = new Map();
  P.forEach((p, i) => file(bins, binOf(p.x, p.y), i));
  const round = (x, y, fn) => { for (let a = -BIN; a <= BIN; a += BIN) for (let b = -BIN; b <= BIN; b += BIN) for (const i of bins.get(binOf(x + a, y + b)) || []) fn(i); };
  setHeights(P, ends.map(p => at.get(spot(p))).filter(i => i !== undefined), round, own);
  // The land at each sample: as high as the nearest of them, less so from FLAT m beside it on.
  const sum = new Float32Array(N), all = new Float32Array(N), most = new Float32Array(N), free = links.filter(([a, b]) => Math.min(P[a].pin, P[b].pin) < Infinity);
  for (const [a, b, foot, hw] of free) {
    const A = P[a], B = P[b], R = hw + FLAT[foot] + BANK[foot];
    const lo = [Math.min(A.x, B.x), Math.min(A.y, B.y)], hi = [Math.max(A.x, B.x), Math.max(A.y, B.y)], [i0, j0] = lo.map(v => Math.floor((v - hw - CLOSE) / BIN));
    for (let i = i0; i * BIN <= hi[0] + hw + CLOSE; i++) for (let j = j0; j * BIN <= hi[1] + hw + CLOSE; j++) file(filed, cellKey(i, j), [A, B, hw, foot]);
    for (let j = Math.max(0, Math.floor((near.y1 - hi[1] - R) / cell)); j < h && near.y(j) > lo[1] - R; j++) {
      for (let i = Math.max(0, Math.floor((lo[0] - R - near.x0) / cell)); i < w && near.x(i) < hi[0] + R; i++) {
        // Of the water beside it, the samples whose ground reaches under it are its bank; the others, as those under a bridge it goes on
        // over, lie as low as that does.
        const k = j * w + i, [d, t] = onLine(A, B, near.x(i), near.y(j)), by = isWet[k] ? +(d < (t > 0 && t < 1 ? hw + cell : cell / 2)) : smooth(R, hw + FLAT[foot], d);
        if (by <= 0) continue;
        const share = Math.exp(-((d / 5) ** 2)) * (foot ? 0.3 : 1) + 1e-6;
        sum[k] += share * (A.z + (B.z - A.z) * t);
        all[k] += share;
        most[k] = Math.max(most[k], by);
        if (!foot) roads[k] = Math.max(roads[k], by);
      }
    }
    // However steep the land is, all three samples of the ground's triangles that a road lies on are as high as it.
    if (!foot) over(A, B, hw, (x, y) => { const [k, , l, , m] = L.round(x, y); for (const q of [k, l, m]) if (all[q]) most[q] = roads[q] = 1; });
  }
  for (let k = 0; k < N; k++) if (all[k]) { land[k] += (sum[k] / all[k] - land[k]) * most[k]; isWet[k] = 0; }
  // Two of them close by at different heights, as the legs of a hairpin, are more than those samples can tell.
  for (const [a, b, foot, hw] of free) if (!foot) over(P[a], P[b], hw, (x, y, z) => { if (Math.abs(L.at(x, y) - z) > 0.25) uneven[L.round(x, y)[0]] = 1; });
  const from = (off, foot) => smooth(FROM[foot], FROM[foot] + 3, off);
  return {
    uneven,
    laid: (k, off) => Math.max(roads[k] * from(off, 0), most[k] * from(off, 1)),
    lineBy: (x, y, off) => {
      let best = CLOSE, z = 0, on = 0;
      for (const [A, B, hw, foot] of filed.get(binOf(x, y)) || []) {
        const [d, t] = onLine(A, B, x, y);
        if (d - hw < best) { best = d - hw; z = A.z + (B.z - A.z) * t; on = foot; }
      }
      return best < CLOSE ? [smooth(CLOSE, 0.3, best) * from(off, on), z] : null;
    },
    lift: (x, y, z) => round(x, y, i => { if (Math.hypot(P[i].x - x, P[i].y - y) < 3) P[i].z = Math.max(P[i].z, z); }),
  };
}

// Those roads as lines: their points P (of what: foot 1 where it is walked on, half its width, its weight; z: how high the land is there;
// next: the points next to it, with how far that is), the links between them [a, b, foot, hw], and each point by its place (at): two roads
// meet in a point of the map's.
function linesOf({ world, tracks, S, near, road, isWet, wet, cls }, land) {
  const { w, h, cell } = near, C = 50, P = [], links = [], at = new Map(), far = Math.ceil(SEEN[0] / C) + 1;
  // How far ours is, in squares of C m.
  const cw = Math.ceil((w * cell) / C) + 1, ch = Math.ceil((h * cell) / C) + 1, off = new Float32Array(cw * ch).fill(Infinity);
  for (let n = 0; n < road.length; n += 8) {
    const u = (road[n].x - near.x0) / C - 0.5, v = (near.y1 - road[n].y) / C - 0.5, i0 = Math.round(u) - far, j0 = Math.round(v) - far;
    for (let j = Math.max(0, j0); j < Math.min(ch, j0 + 2 * far + 1); j++) for (let i = Math.max(0, i0); i < Math.min(cw, i0 + 2 * far + 1); i++) {
      off[j * cw + i] = Math.min(off[j * cw + i], Math.hypot(i - u, j - v) * C);
    }
  }
  const away = (x, y) => (near.inside(x, y) ? off[Math.floor((near.y1 - y) / C) * cw + Math.floor((x - near.x0) / C)] : Infinity);
  // The land's height at (x, y), not that of the water beside it; wet: out in that, where the map has a road on
  // its quay, or up to its bridge.
  const dry = (x, y) => {
    const u = Math.min(w - 1.001, Math.max(0, (x - near.x0) / cell - 0.5)), v = Math.min(h - 1.001, Math.max(0, (near.y1 - y) / cell - 0.5)), i = Math.floor(u), j = Math.floor(v);
    let sum = 0, all = 0;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const k = (j + b) * w + i + a, by = ((a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j) + 1e-6) * (isWet[k] ? 1e-9 : 1);
      sum += by * land[k];
      all += by;
    }
    return { z: sum / all, wet: all < 1e-7 };
  };
  const point = (x, y, of) => {
    const key = spot([x, y]), there = at.get(key);
    if (there === undefined) { at.set(key, P.length); return P.push({ x, y, ...of, ...dry(x, y), next: [], beside: -1, close: 0, pin: 0, to: 0, top: Infinity }) - 1; }
    if (of.weight > P[there].weight) Object.assign(P[there], of);
    return there;
  };
  const lines = (world.roads || []).filter(([k, , , bridge]) => bridge !== 1 && k !== 'steps').map(([k, surf, pts]) => {
    const foot = +WALKED.test(k);
    return [pts, { foot, hw: sideOf([k, surf], S).w / 2, weight: foot ? 0.3 : rankOf(k) }];
  });
  // A railway too (rails.js).
  for (const { pts, bridge, gone } of tracks) if (!bridge && !gone) lines.push([pts, { foot: 0, hw: RAIL_DECK[0] / 2, weight: 6 }]);
  for (const [pts, of] of lines) {
    const { foot } = of;
    let last = -1;
    pts.forEach(([x1, y1], i) => {
      const [x0, y0] = pts[Math.max(0, i - 1)], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / STEP));
      for (let t = i ? 1 : n; t <= n; t++) {
        const x = x0 + ((x1 - x0) * t) / n, y = y0 + ((y1 - y0) * t) / n;
        if (away(x, y) > SEEN[foot] || (foot && wet(cls.nearest(x, y)))) { last = -1; continue; }
        const p = point(x, y, of);
        if (last >= 0 && last !== p) {
          const l = Math.max(1, Math.hypot(P[last].x - x, P[last].y - y));
          P[last].next.push([p, l]);
          P[p].next.push([last, l]);
          links.push([last, p, foot, of.hw]);
        }
        last = p;
      }
    });
  }
  return { P, links, at };
}

// How high they lie. ends: the points where a bridge over ours comes down; round(x, y, fn): the points round there.
function setHeights(P, ends, round, own) {
  // Out in the water one is as high as the land is where it comes from and goes to.
  const out = P.filter(p => p.wet && p.next.length);
  for (let t = 0; t < 40; t++) for (const p of t & 1 ? out.toReversed() : out) p.z = p.next.reduce((sum, [q]) => sum + P[q].z, 0) / p.next.length;
  // The land's own height along them (base), evened out; where a line ends, as it is.
  for (let t = 0; t < EVEN[0]; t++) {
    const even = P.map(p => {
      if (p.next.length < 2 || t >= EVEN[p.foot]) return p.z;
      let sum = 0, all = 0;
      for (const [q, l] of p.next) { sum += P[q].z / l; all += 1 / l; }
      return (p.z + sum / all) / 2;
    });
    P.forEach((p, i) => { p.z = p.base = even[i]; });
  }
  // What leads up to a bridge over ours is no part of the hollow that ours lies in there, nor lies beside who goes under it: m to where it is.
  const free = new Map(), go = ends.map(i => [i, RAMP]);
  for (const [i, left] of go) if (left > (free.get(i) || 0)) { free.set(i, left); for (const [q, l] of P[i].next) go.push([q, left - l]); }
  // Which way it runs there, as [east, north] of length 1.
  const way = p => { const q = P[p.next[0]?.[0]], l = q ? Math.hypot(q.x - p.x, q.y - p.y) : 1; return q ? [(q.x - p.x) / l, (q.y - p.y) / l] : [0, 0]; };
  P.forEach((p, i) => {
    // The nearest point of another line beside it that runs the same way: not the next to it, nor the one after that.
    const [wx, wy] = way(p);
    let best = Infinity;
    if (!free.has(i)) round(p.x, p.y, q => {
      const o = P[q], d = Math.hypot(o.x - p.x, o.y - p.y);
      if (q === i || d >= best || d > p.hw + o.hw + BESIDE || free.has(q) || p.next.some(([v]) => v === q || P[v].next.some(([u]) => u === q))) return;
      const [ox, oy] = way(o);
      if (Math.abs(wx * ox + wy * oy) < 0.85) return;
      best = d;
      p.beside = q;
      p.close = smooth(BESIDE, BESIDE / 2, d - p.hw - o.hw) * Math.min(3, o.weight / p.weight);
    });
    // On ours as high as that (pin Infinity), a path also on the land beside it that is, and where it ends by ours; one that
    // runs along it is drawn to it, the more the nearer it is.
    const o = own(p.x, p.y);
    if (!o) return;
    if (o.top && !(p.base > o.z - LOW)) { p.top = o.top; p.z = Math.min(p.z, p.top); return; }
    const along = Math.abs(wx * Math.sin(o.dir) + wy * Math.cos(o.dir));
    const share = o.share * (1 - smooth(0, RAMP / 2, free.get(i) || 0));
    p.pin = share > 0.5 && (o.off < Math.max(p.foot ? o.verge : 1.5, p.hw + 0.5) || (p.foot && p.next.length < 2)) ? Infinity : 40 * share * share * smooth(0.7, 0.95, along);
    p.to = o.z;
    if (p.pin === Infinity) p.z = p.to;
  });
  // Each as near to the land's height, to how that rises along it, to who lies beside it and to ours, as those pull at it.
  for (let t = 0, by = 1; t < 40 && by > 0.01; t++) for (let u = (by = 0); u < P.length; u++) {
    const p = P[t & 1 ? P.length - 1 - u : u], steep = STEEP[p.foot], was = p.z;
    if (p.pin === Infinity) continue;
    let sum = p.base + p.pin * p.to, all = 1 + p.pin, lo = -Infinity, hi = Infinity;
    for (const [q, l] of p.next) {
      const o = P[q], pull = EASE[p.foot] ** 2 / STEP / l;
      sum += pull * (o.z + p.base - o.base);
      all += pull;
      lo = Math.max(lo, o.z - steep * l);
      hi = Math.min(hi, o.z + steep * l);
    }
    if (p.beside >= 0) { sum += 10 * p.close * P[p.beside].z; all += 10 * p.close; }
    // Who is held to ours stays with it, and the others come up or down to it.
    p.z = Math.min(p.top, p.pin > 5 ? sum / all : lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, sum / all)));
    by = Math.max(by, Math.abs(p.z - was));
  }
}
