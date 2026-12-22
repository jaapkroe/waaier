// The world of a long route, in pieces (docs/world3d.md, "A world in pieces").
import { place } from '../route.js';
import { M } from './levels.js';

// A road ridden again, a lap after a lap or out and back: of each of the
// route's points, the number of the first one the route came by within
// AGAIN m of it, after more than 40 m of other road (as the road's `twice`);
// else its own. In the frame of the route's first point: the same everywhere.
export const AGAIN = 15;
export function firstTime(route) {
  const n = route.n, kx = M * Math.cos((route.lat[0] * Math.PI) / 180), gap = 40 / route.step, first = new Int32Array(n), cells = new Map();
  const xs = Float64Array.from(route.lon, v => (v - route.lon[0]) * kx), ys = Float64Array.from(route.lat, v => (v - route.lat[0]) * M);
  const key = (i, j) => (i + 32768) * 65536 + j + 32768;
  for (let i = 0; i < n; i++) {
    const cx = Math.floor(xs[i] / AGAIN), cy = Math.floor(ys[i] / AGAIN);
    first[i] = i;
    for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) for (const k of cells.get(key(a, b)) || []) {
      if (k < first[i] && i - k > gap && (xs[k] - xs[i]) ** 2 + (ys[k] - ys[i]) ** 2 <= AGAIN ** 2) first[i] = k;
    }
    (cells.get(key(cx, cy)) || cells.set(key(cx, cy), []).get(key(cx, cy))).push(i);
  }
  return first;
}

// The world of a long route comes in pieces, each of a stretch of it, their
// grids overlapping (docs/world3d.md, "A world in pieces"). Each draws what
// lies nearer its own stretch than any other: nearestD(route, lat0, lon0)
// gives (x, y) → the d of the route's point nearest it, the first of those
// as near; where the route came by that point before, the d of the first
// time (firstTime): what lies by a road ridden again is the first time's,
// as that road is. The same in every piece, so no two draw the same and
// none leaves out what lies between them. Within 1.2 km every point
// counts; beyond, one every 200 m.
export function nearestD(route, lat0, lon0) {
  const kx = M * Math.cos((lat0 * Math.PI) / 180), n = route.n, xs = new Float64Array(n), ys = new Float64Array(n);
  for (let i = 0; i < n; i++) { xs[i] = (route.lon[i] - lon0) * kx; ys[i] = (route.lat[i] - lat0) * M; }
  const key = (i, j) => (i + 32768) * 65536 + j + 32768;
  const grid = (size, every) => {
    const cells = new Map();
    for (let i = 0; i < n; i += every) {
      const k = key(Math.floor(xs[i] / size), Math.floor(ys[i] / size));
      (cells.get(k) || cells.set(k, []).get(k)).push(i);
    }
    return { size, cells };
  };
  const fine = grid(200, 1), coarse = grid(2000, Math.max(1, Math.round(200 / route.step)));
  // Ring by ring round (x, y)'s square, till no square further out can hold a nearer point.
  const search = (x, y, { size, cells }, most) => {
    const cx = Math.floor(x / size), cy = Math.floor(y / size);
    let best = Infinity, at = -1;
    const look = (i, j) => {
      for (const k of cells.get(key(i, j)) || []) {
        const d2 = (xs[k] - x) ** 2 + (ys[k] - y) ** 2;
        if (d2 < best || (d2 === best && k < at)) { best = d2; at = k; }
      }
    };
    for (let r = 0; r <= most; r++) {
      if (!r) look(cx, cy);
      for (let i = cx - r; r && i <= cx + r; i++) { look(i, cy - r); look(i, cy + r); }
      for (let j = cy - r + 1; r && j < cy + r; j++) { look(cx - r, j); look(cx + r, j); }
      if (at >= 0 && best <= (r * size) ** 2) return at;
    }
    return -1;
  };
  const first = firstTime(route);
  return (x, y) => {
    const i = search(x, y, fine, 6);
    return first[i >= 0 ? i : search(x, y, coarse, Infinity)] * route.step;
  };
}

// Of a world in pieces ([{from, to}] in m along the route), the ones a ride
// holds where the rider is, d m along as ridden (route.js's place); first:
// firstTime's, or null for a world of one piece. Under the rider the piece
// of where the route first came by here (at), whose world is drawn there,
// and that of the road there if it is another (own); then the one the
// rider comes into next, that of AHEAD m on, else the one after (back from
// the end of a road: the one before); then the one behind, that of AHEAD m
// back, else the one before. want: those, in the order to build them.
export const AHEAD = 1000;
export function heldAt(pieces, route, d, first) {
  const N = pieces.length, way = place(route, Math.max(0, d)).back ? -1 : 1, wrap = k => (route.loop ? (k + N) % N : k);
  const of = (e, firstly = true) => {
    const x = place(route, Math.max(0, e)).x, k = Math.min(route.n - 1, Math.round(x / route.step));
    const m = firstly && first && first[k] !== k ? first[k] * route.step : x, f = pieces.findIndex(p => m < p.to);
    return f < 0 ? N - 1 : f;
  };
  const at = of(d), ahead = of(d + AHEAD), behind = of(d - AHEAD);
  const want = [at, of(d, false), ahead === at ? wrap(at + way) : ahead, behind === at ? wrap(at - way) : behind];
  return { at, own: want[1], want: [...new Set(want)].filter(k => k >= 0 && k < N) };
}

// The pieces drawn with piece k while it is the one under the rider
// (heldAt's at), there and back: its far ground lies under their near ground.
export function drawnWith(pieces, route, k, first) {
  const out = new Set([k]);
  for (let d = 0; d < 2 * route.total; d += 50) {
    const h = heldAt(pieces, route, d, first);
    if (h.at === k) for (const j of h.want) out.add(j);
  }
  return [...out];
}
