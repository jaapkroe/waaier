// The world of a long route, in pieces (docs/world3d.md, "A world in pieces").
import { place } from '../route.js';
import { M } from './levels.js';
import { cellKey } from './maths.js';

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
// lies nearer its own stretch than those of the pieces that may be there with
// it (Held's beside). nearestD(route, lat0, lon0, spans) gives (x, y) → the d of
// the route's point nearest it in those stretches ([[from, to], ...] in m
// along it; all of it without them), the first of those as near, or -1 where
// they have none; near.any: of a box. Only of points where the route comes for the first time
// (firstTime): what lies by a road ridden again is the first time's, as that
// road is. So of two that know of each other never both draw the same. Within
// FINE m every point counts; beyond, one every 200 m.
const FINE = 1200, SQUARES = [80, 320, 1280, 5120];
export function nearestD(route, lat0, lon0, spans = null, first = firstTime(route)) {
  const kx = M * Math.cos((lat0 * Math.PI) / 180), n = route.n, xs = new Float64Array(n), ys = new Float64Array(n);
  for (let i = 0; i < n; i++) { xs[i] = (route.lon[i] - lon0) * kx; ys[i] = (route.lat[i] - lat0) * M; }
  const counts = i => first[i] === i && (!spans || spans.some(s => inSpan(route, i * route.step, s)));
  // One in every so many of its points; and of a square of SQUARES[k] m, (i, j), those of them that are the nearest to some place in it: of those
  // of the larger square it lies in all but the ones that another is nearer than at each of its corners, and so all over it. Mostly one to three.
  const nearest = every => {
    const all = [], made = SQUARES.map(() => new Map()), away = (p, x, y) => { const u = xs[p] - x, v = ys[p] - y; return u * u + v * v; };
    for (let i = 0; i < n; i += every) if (counts(i)) all.push(i);
    const least = (list, x, y) => {
      let best = Infinity, at = -1;
      for (const p of list) { const d2 = away(p, x, y); if (d2 < best) { best = d2; at = p; } }
      return at;
    };
    const few = (from, x0, y0, x1, y1) => {
      const by = [...new Set([least(from, x0, y0), least(from, x1, y0), least(from, x0, y1), least(from, x1, y1)])].map(q => (
        [away(q, x0, y0), away(q, x1, y0), away(q, x0, y1), away(q, x1, y1)].map(d2 => d2 + 0.001))); // more than a rounding
      const beyond = (p, q) => away(p, x0, y0) > q[0] && away(p, x1, y0) > q[1] && away(p, x0, y1) > q[2] && away(p, x1, y1) > q[3];
      return from.filter(p => !by.some(q => beyond(p, q)));
    };
    const square = (k, i, j) => {
      if (k === SQUARES.length) return all;
      const key = cellKey(i, j), size = SQUARES[k];
      let list = made[k].get(key);
      if (!list) {
        list = square(k + 1, Math.floor(i / 4), Math.floor(j / 4));
        if (list.length > 3) list = few(list, i * size, j * size, (i + 1) * size, (j + 1) * size);
        made[k].set(key, list);
      }
      return list;
    };
    return { square, at: (x, y) => least(square(0, Math.floor(x / SQUARES[0]), Math.floor(y / SQUARES[0])), x, y) };
  };
  const fine = nearest(1), coarse = nearest(Math.max(1, Math.round(200 / route.step)));
  const near = (x, y) => {
    let i = fine.at(x, y);
    if (i < 0 || (xs[i] - x) ** 2 + (ys[i] - y) ** 2 > FINE ** 2) i = coarse.at(x, y);
    return i < 0 ? -1 : i * route.step;
  };
  // Whether ok(d) of a point that is the nearest to some place in the box [x0, y0, x1, y1], or may be.
  near.any = (box, ok) => {
    const is = i => ok(i * route.step), some = (by, k) => {
      const [i0, j0, i1, j1] = box.map(v => Math.floor(v / SQUARES[k]));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (by.square(k, i, j).some(is)) return true;
      return false;
    };
    // Mostly the larger squares tell that there is none.
    return [fine, coarse].some(by => some(by, 1) && some(by, 0));
  };
  return near;
}
// Whether d m along the route lies in a stretch of it, [from, to]: of a lap one may begin before its line (from below 0).
const inSpan = (route, d, [a, b]) => (d >= a && (d < b || b >= route.total)) || (a < 0 && d >= route.total + a);

// What of a world a piece of it draws (scenery.js's build has what span, beside
// and held are): mine(x, y): whether what lies there is its; some(box): whether
// anything in [x0, y0, x1, y1] may be; ours(d): whether
// our road there is: where the route came by first in its own stretch, or in a
// piece that is not there with it; covered(x, y, most): how far (x, y) lies from
// the road of the piece drawn with it that has the ground there, m; Infinity
// where none has within `most`. Of a world in one piece (no span) all of it.
export function shareOf(world, route, span, beside, held) {
  if (!span) return { piece: false, mine: () => true, some: () => true, ours: () => true };
  const kx = M * Math.cos((world.lat0 * Math.PI) / 180), first = firstTime(route), within = (d, s) => inSpan(route, d, s);
  const point = d => Math.min(route.n - 1, Math.round((d < 0 ? d + route.total : d) / route.step));
  const at = d => { const i = point(d); return [(route.lon[i] - world.lon0) * kx, (route.lat[i] - world.lat0) * M]; };
  const rest = ([a, b]) => [...(a > 0 ? [[0, a]] : []), ...(b < route.total ? [[b, route.total + Math.min(0, a)]] : [])];
  const nearest = (own, others = rest(own)) => nearestD(route, world.lat0, world.lon0, [own, ...others], first);
  const near = nearest(span, beside), others = beside || rest(span), mine = (x, y) => within(near(x, y), span);
  const has = held.map(([own, more]) => {
    const box = [Infinity, -Infinity, Infinity, -Infinity];
    for (let d = own[0]; d < Math.min(own[1], route.total) + route.step; d += route.step) {
      const [x, y] = at(d);
      box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], y); box[3] = Math.max(box[3], y);
    }
    return { own, by: nearest(own, more), box };
  });
  return {
    piece: true, mine, some: box => near.any(box, d => within(d, span)),
    ours: d => {
      const i = point(d), e = first[i] === i ? d : first[i] * route.step;
      return within(e, span) || (!others.some(s => within(e, s)) && world.near.inside(...at(e)) && mine(...at(e)));
    },
    covered: (x, y, most) => {
      for (const { own, by, box } of has) {
        if (x < box[0] - most || x > box[1] + most || y < box[2] - most || y > box[3] + most) continue;
        const d = by(x, y), [px, py] = at(d), off = Math.hypot(px - x, py - y);
        if (within(d, own) && off < most) return off;
      }
      return Infinity;
    },
  };
}

// Of a world in pieces ([{from, to}] in m along the route), which ones a ride
// holds. at(d): where the rider is, d m along as ridden (route.js's place).
// Under the rider the piece of where the route first came by here (at), whose
// world is drawn there, and that of the road there if it is another (own);
// then the ones the rider comes into next, that of AHEAD m on, and came out
// of, that of AHEAD m back; the one after `at` (back from the end of a road:
// the one before) and the one before it; and those whose roads come by within
// BY m of the rider, more than twice that along the road, the nearest first,
// as in a town. want: the first MOST of those, in the order to build them:
// three on a road that comes by no place twice.
// Of each piece, by number: with: those held while it is `at`, there and back,
// itself too: its far ground lies under their near ground; beside: every other
// that is held with it at any time.
export const AHEAD = 1000;
const BY = 1600, MOST = 5, EVERY = 50;
export class Held {
  constructor(pieces, route) {
    Object.assign(this, { pieces, route, first: pieces.length > 1 ? firstTime(route) : null });
    this.by = this.#by();
    const all = pieces.map((_, k) => ({ with: new Set([k]), beside: new Set() }));
    for (let d = 0; d < 2 * route.total; d += EVERY) {
      const { at, want } = this.at(d);
      for (const j of want) { all[at].with.add(j); for (const k of want) if (k !== j) all[j].beside.add(k); }
    }
    this.with = all.map(o => [...o.with]);
    this.beside = all.map(o => [...o.beside]);
  }

  // What the build of piece k is told of what is its to draw (scenery.js's build): of a world in one piece nothing.
  share(k) {
    const { pieces, beside } = this, span = j => [pieces[j].from, pieces[j].to];
    return pieces.length < 2 ? {} : { span: span(k), beside: beside[k].map(span), held: this.with[k].map(j => [span(j), beside[j].map(span)]) };
  }

  // The number of the piece of m along the route: past the last the first, where that begins before the line.
  #of(m) { const { pieces } = this, f = pieces.findIndex(p => m < p.to); return f >= 0 ? f : pieces[0].from < 0 ? 0 : pieces.length - 1; }

  at(d) {
    const { pieces, route, first } = this, N = pieces.length, way = place(route, d).back ? -1 : 1, wrap = k => (route.loop ? (k + N) % N : k);
    const of = (e, firstly = true) => {
      const x = place(route, e).x, k = Math.min(route.n - 1, Math.round(x / route.step));
      return this.#of(firstly && first && first[k] !== k ? first[k] * route.step : x);
    };
    const at = of(d), own = of(d, false), all = [at, own, of(d + AHEAD), of(d - AHEAD), wrap(at + way), wrap(at - way),
      ...this.by[Math.round(place(route, d).x / EVERY)]];
    return { at, own, want: [...new Set(all)].filter(k => k >= 0 && k < N).slice(0, MOST) };
  }

  // Every EVERY m of the route which pieces come by there, the nearest first.
  #by() {
    const { pieces, route, first } = this, kx = M * Math.cos((route.lat[0] * Math.PI) / 180), all = [], cells = new Map(), key = (i, j) => i * 65536 + j;
    for (let d = 0; d < route.total + EVERY; d += EVERY) {
      const i = Math.min(route.n - 1, Math.round(d / route.step)), x = route.lon[i] * kx, y = route.lat[i] * M, c = key(Math.floor(x / BY), Math.floor(y / BY));
      all.push([x, y, d]);
      if (first && first[i] === i) (cells.get(c) || cells.set(c, []).get(c)).push([x, y, d, this.#of(d)]);
    }
    const along = (a, b) => { const d = Math.abs(a - b); return route.loop ? Math.min(d, route.total - d) : d; };
    return all.map(([x, y, d]) => {
      const near = new Array(pieces.length).fill(BY), u = Math.floor(x / BY), v = Math.floor(y / BY);
      for (let i = u - 1; i <= u + 1; i++) for (let j = v - 1; j <= v + 1; j++) for (const [a, b, e, q] of cells.get(key(i, j)) || []) {
        if (along(d, e) > 2 * BY) near[q] = Math.min(near[q], Math.hypot(a - x, b - y));
      }
      return [...near.keys()].filter(q => near[q] < BY).sort((a, b) => near[a] - near[b]);
    });
  }
}

// A route of more than LONG m whose world is one file is built in stretches of
// some STRETCH m, each from that file (crop.js): of [{from, to, url}], those
// as long cut up. Those of a lap begin AHEAD m before its line, so that who
// waits there for the start waits for one of them.
const LONG = 10000, STRETCH = 5000;
export const stretched = (pieces, total, loop = false) => pieces.flatMap(p => {
  const from = loop && pieces.length === 1 ? -AHEAD : p.from, long = Math.min(p.to, total) - p.from, n = long > LONG ? Math.round(long / STRETCH) : 1;
  return n === 1 ? [p] : Array.from({ length: n }, (_, k) => ({ ...p, from: from + (k * long) / n, to: from + ((k + 1) * long) / n, cut: true }));
});
