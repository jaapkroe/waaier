// How the map's other roads of the 3D world, and its railways, lie in the land near ours (heights.js): each on a line of its own, even along, and level
// from side to side, the land cut and filled to it, as in life; as high as ours where they meet, and as each other.
import { rankOf } from '../junction.js';
import { lookOf } from './classes.js';
import { Ground } from './grids.js';
import { MOUTH, RAIL_DECK } from './levels.js';
import { cellKey, smooth, spot } from './maths.js';

// Of a road, and of what is walked on, which follows the land closer.
const WALKED = /footway|path|bridleway|steps|track|pedestrian/;
const SEEN = [250, 120];     // m from ours: they lie so up to there
const EVEN = [6, 2];         // how often a line's heights are evened out: over some 9 m, on foot over 5
const EASE = [25, 12];       // m over which one comes from the land's height to ours
const STEEP = [0.25, 0.45, 0.7]; // m a m: no line goes up more steeply, where the height map is coarse; the last of steps
const WALL = 1.2;            // m a m: nor does one walk so straight up from our road to a path: that is left out there
const DEEP = 3;              // m a road is cut in or raised at most, but by ours, where the land comes to that; a path where it would be more
                             // goes up where nobody walks, and is left out there
const FLAT = [5, 3];         // m beside its edge that the land is as high as it
const BANK = [12, 7];        // m on from there to where that is its own again
const FROM = MOUTH;          // m from ours' edge by which the land is this one's: no further than ours' own sides go there
const STEP = 5;              // m between the points of a line, at most, and by ours half of that: it goes up or down from ours' edge on
const LOW = 2;               // m under ours by the land's own height: at a bridge's end of ours such a one goes under it, a higher one crosses it
const RAMP = 60;             // m of what leads up to a bridge over ours
const BESIDE = 4;            // m between the edges of two that lie side by side, on one height
export const CLOSE = [2.5, 5];      // m beside its edge to where the ground's small cells are as high as it, a cell wide, and to where they are their own again
const RAILS = 6;             // what a railway weighs, more than any road
const BIN = 10;              // m: the squares the points and the lines are filed in
const NONE = [];

// How far along the line from A to B (x, y) lies, 0..1 beside it, and how far from the place t along it: both are asked some millions of
// times, so without a list for the two.
const alongLine = (A, B, x, y) => { const dx = B.x - A.x, dy = B.y - A.y; return ((x - A.x) * dx + (y - A.y) * dy) / (dx * dx + dy * dy || 1); };
const offLine = (A, B, x, y, t) => { const u = x - A.x - t * (B.x - A.x), v = y - A.y - t * (B.y - A.y); return Math.sqrt(u * u + v * v); };
const onIt = u => Math.min(1, Math.max(0, u));
const binOf = (x, y) => cellKey(Math.floor(x / BIN), Math.floor(y / BIN)), file = (bins, k, v) => { if (bins.has(k)) bins.get(k).push(v); else bins.set(k, [v]); };
// Every metre or so along such a line, its middle and its edges: fn(x, y, how high it is).
const over = (A, B, hw, fn) => {
  const dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) || 1, by = 1 / Math.ceil(l / 1.3);
  for (let t = 0; t < 0.999; t += by) for (let e = -1; e <= 1; e++) fn(A.x + dx * t + (dy / l) * (e * hw), A.y + dy * t - (dx / l) * (e * hw), A.z + (B.z - A.z) * t);
};

// The land (a Grid's data, on its samples) with those roads laid in it, in place; water they lie in is land there. bank(x, y): how high a bank
// stands on that there, m (heights.js), which they go up on and down from as well. ends: where the
// map's bridges over ours come down. own(x, y): our road there, {off: m from its edge, share: how much the land is brought to it,
// 0..1, z, dir, verge: m from its edge that the land is as high as it}, with tip at a bridge's end, with top, how high they come at most, under its
// deck, and on: whether that lies over (x, y); or null. Gives:
//   laid(k, off)       how much the land at sample k, off m from ours' edge, lies as one of those roads does, 0..1
//   lineBy(x, y, off)  [how much it does at (x, y), for the ground's small cells, how high the road there is], or null; of two that lie by it at
//                      different heights the lower: the ground does not come up through that, and the other stands on its edge (ways.js's rim)
//   roadBy(x, y)       how high the road at (x, y) lies, the lower of two over each other, or null where there is none, a railway, or two meet
//   lost(x, y)         whether a path is left out there
//   lift(x, y, z)      one there is no lower than z, on the bank up to a bridge (over.js), and who comes to it goes up to that
//   cap(x, y)          how high a bank can stand at (x, y): it comes down to each of them that lies lower, its sides 2 in 3
//   uneven             of a cell, by its first sample, 1 where only the small ones can tell how a road lies
//   afloat(x, y, foot, dx, dy) whether the map has a path through water there, or a road that runs along with our bridge and is on none: it is
//                      left out, and no land comes up to it
export function layRoads(W, land, bank, ends, own) {
  const { near, isWet } = W, { w, h, cell } = near, N = w * h, uneven = new Uint8Array(N), L = new Ground(near, land);
  const afloat = (x, y, foot, dx, dy) => {
    if (foot || !W.wet(W.cls.nearest(x, y))) return !!foot && W.wet(W.cls.nearest(x, y));
    const { n } = W.nearRoad(x, y, 20), p = W.road[n];
    return !!p && [-6, 0, 6].some(k => W.deck[n + k] === 1) && Math.abs(dx * p.sa + dy * p.ca) > 0.85 * Math.hypot(dx, dy);
  };
  const { P, links, at } = linesOf(W, land, bank), bins = new Map(), filed = new Map();
  P.forEach((p, i) => file(bins, binOf(p.x, p.y), i));
  const round = (x, y, fn) => { for (let a = -BIN; a <= BIN; a += BIN) for (let b = -BIN; b <= BIN; b += BIN) for (const i of bins.get(binOf(x + a, y + b)) || NONE) fn(i); };
  setHeights(P, ends.map(p => at.get(spot(p))).filter(i => i !== undefined), round, own);
  // The land at each sample: as high as the nearest of them, less so from FLAT m beside it on.
  const sum = new Float32Array(N), all = new Float32Array(N), most = new Float32Array(N);
  const free = links.filter(([a, b]) => !(P[a].ours && P[b].ours) && !P[a].lost && !P[b].lost);
  for (const [a, b, foot, hw, weight] of free) lay(P[a], P[b], foot, hw, weight);
  function lay(A, B, foot, hw, weight) {
    const R = hw + FLAT[foot] + BANK[foot], shore = hw + cell, end = cell / 2;
    const lo = [Math.min(A.x, B.x), Math.min(A.y, B.y)], hi = [Math.max(A.x, B.x), Math.max(A.y, B.y)], [i0, j0] = lo.map(v => Math.floor((v - hw - CLOSE[1]) / BIN));
    const joint = weight === RAILS || A.next.length > 2 || B.next.length > 2; // where roads meet, or of a railway, which has no edge of its own
    // With its middle and how far from that it reaches, as most of a square lies beside it.
    const its = { A, B, hw, joint, weight, x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, r: Math.max(hi[0] - lo[0], hi[1] - lo[1]) / 2 + hw };
    if (afloat(its.x, its.y, foot, B.x - A.x, B.y - A.y)) return;
    for (let i = i0; i * BIN <= hi[0] + hw + CLOSE[1]; i++) for (let j = j0; j * BIN <= hi[1] + hw + CLOSE[1]; j++) file(filed, cellKey(i, j), its);
    for (let j = Math.max(0, Math.floor((near.y1 - hi[1] - R) / cell)); j < h && near.y(j) > lo[1] - R; j++) {
      for (let i = Math.max(0, Math.floor((lo[0] - R - near.x0) / cell)); i < w && near.x(i) < hi[0] + R; i++) {
        // Of the water beside it, the samples whose ground reaches under it are its bank; the others, as those under a bridge it goes on
        // over, lie as low as that does.
        const k = j * w + i, x = near.x(i), y = near.y(j), t = onIt(alongLine(A, B, x, y)), d = offLine(A, B, x, y, t);
        const by = isWet[k] ? +(d < (t > 0 && t < 1 ? shore : end)) : smooth(R, hw + FLAT[foot], d);
        if (by <= 0) continue;
        const share = Math.exp(-((d / 5) ** 2)) * (foot ? 0.3 : 1) + 1e-6;
        sum[k] += share * (A.z + (B.z - A.z) * t);
        all[k] += share;
        most[k] = Math.max(most[k], by);
      }
    }
    // However steep the land is, all three samples of the ground's triangles that a road lies on are as high as it.
    if (!foot) over(A, B, hw, (x, y) => { const [k, , l, , m] = L.round(x, y); for (const q of [k, l, m]) if (all[q]) most[q] = 1; });
  }
  for (let k = 0; k < N; k++) if (all[k]) { land[k] += (sum[k] / all[k] - bank(near.x(k % w), near.y(Math.floor(k / w))) - land[k]) * most[k]; isWet[k] = 0; }
  // Two of them close by at different heights, as the legs of a hairpin, are more than those samples can tell.
  for (const [a, b, foot, hw] of free) if (!foot) over(P[a], P[b], hw, (x, y, z) => { if (Math.abs(L.at(x, y) + bank(x, y) - z) > 0.25) uneven[L.round(x, y)[0]] = 1; });
  const from = off => smooth(0, FROM, off);
  return {
    uneven, afloat,
    laid: (k, off) => most[k] * from(off),
    lineBy: (x, y, off) => {
      let best = CLOSE[1], z = 0, low = Infinity;
      for (const by of filed.get(binOf(x, y)) || NONE) {
        if (Math.abs(x - by.x) > by.r + CLOSE[1] || Math.abs(y - by.y) > by.r + CLOSE[1]) continue;
        const { A, B, hw, joint } = by;
        const u = alongLine(A, B, x, y), t = onIt(u), d = offLine(A, B, x, y, t), beside = Math.abs(u - t) < 0.01, its = A.z + (B.z - A.z) * t;
        // Beyond where a road stops, as by its bridge, no further than beside it.
        const m = d - (beside || (t ? B : A).next.length > 1 ? hw : 0);
        if (m < best) { best = m; z = its; }
        if (m < CLOSE[0] && !joint && beside) low = Math.min(low, its);
      }
      return best < CLOSE[1] ? [smooth(CLOSE[1], CLOSE[0], best) * from(off), Math.min(z, low)] : null;
    },
    roadBy: (x, y) => {
      let best = Infinity, z = null, top = 0, high = Infinity;
      for (const by of filed.get(binOf(x, y)) || NONE) {
        if (Math.abs(x - by.x) > by.r + 0.15 || Math.abs(y - by.y) > by.r + 0.15) continue;
        const { A, B, hw, joint, weight } = by;
        const t = onIt(alongLine(A, B, x, y)), d = offLine(A, B, x, y, t), its = A.z + (B.z - A.z) * t;
        // Its band is a hair wider, and its kerbs; of two that cross the larger lies on top, but of one over the other it is the lower.
        if (d - hw > 0.15 || its > high + 1.2 || (its > high - 1.2 && (weight < top || (weight === top && d - hw >= best)))) continue;
        best = d - hw; top = weight; high = its;
        z = joint ? null : its;
      }
      return z;
    },
    lost: (x, y) => { let is = false; round(x, y, i => { is ||= P[i].lost && Math.hypot(P[i].x - x, P[i].y - y) < STEP / 2; }); return is; },
    lift: (x, y, z) => {
      const up = [];
      round(x, y, i => { if (P[i].z < z && Math.hypot(P[i].x - x, P[i].y - y) < 3) { P[i].z = z; up.push(i); } });
      for (const i of up) for (const [q, l] of P[i].all) {
        const p = P[q], least = Math.min(p.top, P[i].z - p.steep * l);
        if (p.pin <= 5 && p.z < least - 0.01) { p.z = least; up.push(q); }
      }
    },
    cap: (x, y) => {
      let z = Infinity;
      round(x, y, i => { const p = P[i]; if (!p.lost) z = Math.min(z, p.z + Math.max(0, Math.hypot(p.x - x, p.y - y) - p.hw - 1) / 1.5); });
      return z;
    },
  };
}

// Those roads as lines: their points P (of what: foot 1 where it is walked on, half its width, its weight; z: how high the land is there;
// next: the points next to it, with how far that is; all: those, and who is at the other end of a bridge), the links between them
// [a, b, foot, hw, weight], and each point by its place (at): two roads meet in a point of the map's.
function linesOf({ world, tracks, S, near, road, isWet, wet, cls }, land, bank) {
  const { w, h, cell } = near, C = 25, P = [], links = [], at = new Map(), far = Math.ceil(SEEN[0] / C) + 1;
  // How far ours is, in squares of C m of the frame, so that they are the same in every piece of a world.
  const X0 = Math.floor(near.x0 / C) * C, Y1 = Math.ceil(near.y1 / C) * C, cw = Math.ceil((w * cell) / C) + 2, ch = Math.ceil((h * cell) / C) + 2;
  const off = new Float32Array(cw * ch).fill(Infinity);
  for (let n = 0; n < road.length; n += 8) {
    const u = (road[n].x - X0) / C - 0.5, v = (Y1 - road[n].y) / C - 0.5, i0 = Math.round(u) - far, j0 = Math.round(v) - far;
    for (let j = Math.max(0, j0); j < Math.min(ch, j0 + 2 * far + 1); j++) for (let i = Math.max(0, i0); i < Math.min(cw, i0 + 2 * far + 1); i++) {
      off[j * cw + i] = Math.min(off[j * cw + i], Math.hypot(i - u, j - v) * C);
    }
  }
  const away = (x, y) => (near.inside(x, y) ? off[Math.floor((Y1 - y) / C) * cw + Math.floor((x - X0) / C)] : Infinity);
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
    return { z: sum / all + bank(x, y), wet: all < 1e-7 };
  };
  const point = (x, y, of) => {
    const key = spot([x, y]), there = at.get(key);
    if (there === undefined) {
      at.set(key, P.length);
      return P.push({ x, y, ...of, ...dry(x, y), next: [], beside: -1, close: 0, share: 0, pin: 0, to: 0, ours: false, top: Infinity }) - 1;
    }
    if (of.weight > P[there].weight) Object.assign(P[there], of);
    return there;
  };
  const lines = (world.roads || []).filter(([, , , bridge]) => bridge !== 1).map(([k, surf, pts]) => {
    const foot = +WALKED.test(k);
    return [pts, { foot, steep: STEEP[k === 'steps' ? 2 : foot], hw: lookOf([k, surf], S).w / 2, weight: foot ? 0.3 : rankOf(k) }];
  });
  // A railway too (rails.js).
  for (const { pts, bridge, gone } of tracks) if (!bridge && !gone) lines.push([pts, { foot: 0, steep: STEEP[0], hw: RAIL_DECK[0] / 2, weight: RAILS }]);
  for (const [pts, of] of lines) {
    const { foot } = of;
    let last = -1;
    pts.forEach(([x1, y1], i) => {
      const [x0, y0] = pts[Math.max(0, i - 1)], long = Math.hypot(x1 - x0, y1 - y0), parts = Math.ceil(long / C) || 1;
      let least = Infinity;
      for (let t = 0; t <= parts; t++) least = Math.min(least, away(x0 + ((x1 - x0) * t) / parts, y0 + ((y1 - y0) * t) / parts));
      const n = Math.max(1, Math.ceil(long / (least > C ? STEP : STEP / 2)));
      for (let t = i ? 1 : n; t <= n; t++) {
        const x = x0 + ((x1 - x0) * t) / n, y = y0 + ((y1 - y0) * t) / n;
        if (away(x, y) > SEEN[foot] || (foot && wet(cls.nearest(x, y)))) { last = -1; continue; }
        const p = point(x, y, of);
        if (last >= 0 && last !== p) {
          const l = Math.max(1, Math.hypot(P[last].x - x, P[last].y - y));
          P[last].next.push([p, l]);
          P[p].next.push([last, l]);
          links.push([last, p, foot, of.hw, of.weight]);
        }
        last = p;
      }
    });
  }
  // A bridge holds the roads at its two ends together: from the one to the other it goes up no more steeply than they do.
  for (const p of P) p.all = p.next;
  const tie = (a, b, l) => { P[a].all = [...P[a].all, [b, Math.max(1, l)]]; };
  for (const [, , pts, bridge] of world.roads || []) if (bridge === 1) {
    const [a, b] = [pts[0], pts.at(-1)].map(p => at.get(spot(p))), l = pts.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
    if (a !== undefined && b !== undefined && a !== b) { tie(a, b, l); tie(b, a, l); }
  }
  return { P, links, at };
}

// Who each of the points is tied to (all: those next to it first), as numbers: those of point i from first[i] to first[i + 1], who (to) and
// how far (far).
function tiesOf(P) {
  const first = new Int32Array(P.length + 1);
  P.forEach((p, i) => { first[i + 1] = first[i] + p.all.length; });
  const to = new Int32Array(first[P.length]), far = new Float64Array(first[P.length]);
  P.forEach((p, i) => p.all.forEach(([q, l], n) => { to[first[i] + n] = q; far[first[i] + n] = l; }));
  return { first, to, far };
}

// How high they lie. ends: the points where a bridge over ours comes down; round(x, y, fn): the points round there.
function setHeights(P, ends, round, own) {
  // Out in the water one is as high as the land is where it comes from and goes to.
  const out = P.filter(p => p.wet && p.next.length);
  for (let t = 0; t < 40; t++) for (const p of t & 1 ? out.toReversed() : out) p.z = p.next.reduce((sum, [q]) => sum + P[q].z, 0) / p.next.length;
  // The land's own height along them (base), evened out; where a line ends, as it is.
  const { first, to, far } = tiesOf(P), base = Float64Array.from(P, p => p.z);
  const even = (i, was) => {
    let sum = 0, all = 0;
    for (let n = first[i], end = n + P[i].next.length; n < end; n++) { sum += was[to[n]] / far[n]; all += 1 / far[n]; }
    base[i] = (was[i] + sum / all) / 2;
  };
  for (let t = 0; t < EVEN[0]; t++) { const was = base.slice(); for (let i = 0; i < P.length; i++) if (P[i].next.length > 1 && t < EVEN[P[i].foot]) even(i, was); }
  P.forEach((p, i) => { p.z = p.base = base[i]; });
  // What leads up to a bridge over ours is no part of the hollow that ours lies in there, nor lies beside who goes under it: m to where it is.
  const free = new Map(), go = ends.map(i => [i, RAMP]);
  for (const [i, left] of go) if (left > (free.get(i) || 0)) { free.set(i, left); for (const [q, l] of P[i].next) go.push([q, left - l]); }
  // Which way it runs there, as [east, north] of length 1.
  const way = p => { const q = P[p.next[0]?.[0]], l = q ? Math.hypot(q.x - p.x, q.y - p.y) : 1; return q ? [(q.x - p.x) / l, (q.y - p.y) / l] : [0, 0]; };
  const dir = P.map(way);
  P.forEach((p, i) => {
    // The nearest point of another line beside it that runs the same way: not the next to it, nor the one after that; but first of a larger
    // road that it lies on: a side road goes up or down from that one's edge, not from its middle.
    const [wx, wy] = dir[i];
    let best = Infinity;
    if (!free.has(i)) round(p.x, p.y, q => {
      const o = P[q], ox = o.x - p.x, oy = o.y - p.y, far = Math.sqrt(ox * ox + oy * oy), on = o.weight > p.weight && far < o.hw, d = on ? far - BIN : far;
      if (q === i || d >= best || free.has(q)) return;
      if (!on) {
        if (d > p.hw + o.hw + BESIDE || p.next.some(([v]) => v === q || P[v].next.some(([u]) => u === q))) return;
        if (Math.abs(wx * dir[q][0] + wy * dir[q][1]) < 0.85) return;
      }
      best = d;
      p.beside = q;
      p.close = on ? 5 : smooth(BESIDE, BESIDE / 2, d - p.hw - o.hw) * Math.min(3, o.weight / p.weight);
    });
    // On ours as high as that (pin Infinity), a path also on the land beside it that is, and where it ends by ours; one that
    // runs along it is drawn to it, the more the nearer it is.
    const o = own(p.x, p.y);
    if (!o) return;
    const along = Math.abs(wx * Math.sin(o.dir) + wy * Math.cos(o.dir));
    // The map's own line of the road that ours rides over a bridge: that is on the deck, and nothing under it.
    p.ours = o.on && along > 0.85;
    if (o.top && !(p.base > o.z - LOW)) { p.top = o.top; p.z = Math.min(p.z, p.top); return; }
    const share = (p.share = o.share * (1 - smooth(0, RAMP / 2, free.get(i) || 0)));
    p.pin = share > 0.5 && (o.off < Math.max(p.foot ? o.verge : 1.5, p.hw + 0.5) || (p.foot && p.next.length < 2)) ? Infinity : 40 * share * share * smooth(0.7, 0.95, along);
    p.to = o.z;
    p.off = o.off;
    // The ground beside ours, up to FROM m, has all of it there; but not of one that runs along ours, nor on a bridge.
    p.ours ||= p.pin === Infinity && !o.top && (o.tip || (p.foot ? o.off < 1.5 : o.off + along * p.hw < FROM));
    if (p.pin === Infinity) p.z = p.to;
  });
  // Each as near to the land's height, to how that rises along it, to who lies beside it and to ours, as those pull at it.
  const Z = Float64Array.from(P, p => p.z);
  const pulled = i => {
    const p = P[i], was = Z[i], ease = EASE[p.foot] ** 2 / STEP;
    if (p.pin === Infinity) return 0;
    let sum = p.base + p.pin * p.to, all = 1 + p.pin;
    for (let n = first[i]; n < first[i + 1]; n++) {
      const q = to[n], pull = ease / far[n];
      sum += pull * (Z[q] + base[i] - base[q]);
      all += pull;
    }
    if (p.beside >= 0) { sum += 10 * p.close * Z[p.beside]; all += 10 * p.close; }
    Z[i] = Math.min(p.top, sum / all);
    return Math.abs(Z[i] - was);
  };
  for (let t = 0, by = 1; t < 40 && by > 0.01; t++) for (let u = (by = 0); u < P.length; u++) by = Math.max(by, pulled(t & 1 ? P.length - 1 - u : u));
  // None goes up more steeply than STEEP: who is held to ours stays with it, and the others come up or down to it, cut in above and
  // on a bank below as much. bound: how high each can be at most (way 1) or at least (-1), by how high all are.
  const held = Uint8Array.from(P, p => p.pin > 5), steep = Float64Array.from(P, p => p.steep), bound = (z, way) => {
    for (let t = 0, more = true; more && t < 40; t++) for (let u = (more = false, 0); u < z.length; u++) {
      const i = t & 1 ? z.length - 1 - u : u;
      if (!held[i]) for (let n = first[i]; n < first[i + 1]; n++) {
        const by = steep[i] * far[n], at = z[to[n]];
        if ((z[i] - at) * way > by + 0.01) { z[i] = at + way * by; more = true; }
      }
    }
    return z;
  };
  const most = bound(Z.map((z, i) => (held[i] ? z : Infinity)), 1), least = bound(Z.map((z, i) => (held[i] ? z : -Infinity)), -1);
  const by = Z.map((z, i) => (held[i] ? z : least[i] > most[i] ? (least[i] + most[i]) / 2 : Math.min(most[i], Math.max(least[i], z))));
  const under = bound(by.slice(), 1), over = bound(by, -1);
  P.forEach((p, i) => {
    const z = (under[i] + over[i]) / 2, deep = held[i] ? Infinity : DEEP + 20 * p.share, off = Math.abs(z - p.base) - deep;
    p.z = Math.min(p.top, off > 0 ? z - Math.sign(z - p.base) * off : z);
    p.lost = !!p.foot && (off > 0 || Math.abs(p.z - p.to) > 2 + WALL * Math.max(0, p.off));
  });
}
