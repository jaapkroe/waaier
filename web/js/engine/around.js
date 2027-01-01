// What stands round a route, for the drawn road (view/world.js), which loads
// no world, and for where the animals are (herds.js): open(route) gives the
// Land along it, in squares of CELL m. Where web/roads/<id>.json has
// `around`, what the map gives, made of the route's world when the routes
// are built (routes/around.mjs), it is that (Mapped); else land by rule, for
// a rider's own GPX file (Made) and the open road (Polder). docs/world3d.md,
// "The drawn road". No DOM.
//
// All in metres east and north of the route's first point; heights at the
// squares' corners.
import { FIELD, chance, herd, tractor } from './herds.js';
import { MOUNTAIN, country, region, treeline } from './looks.js';
import { surfaceAt, waterAt } from './route.js';
import { nearby } from './sounds.js';
import { hintsOf, stretchesOn } from './stretches.js';
import { leewayOf } from './world/camera.js';
import { beltAt, likeOf, pickOf } from './world/kinds.js';
import { EARTH, EX, ROAD_STEP } from './world/levels.js';
import { placer } from './world/line.js';

export const V = 1;        // of how it is packed
export const CELL = 20;
export const REACH = 240;  // m each side of the route
export const STEP = 0.5;   // m: heights are kept in steps of this
export const FLAT = 12;    // m from the road the ground is as high as it, then falls and rises to its own
// The classes of land, a letter each, by looks.js's names; the sea is water,
// a cemetery and a pitch are park.
export const LAND = { g: 'grass', a: 'farm', m: 'meadow', b: 'forest', h: 'heath', s: 'sand', r: 'rock', t: 'town', w: 'water', n: 'snow', q: 'wet', o: 'orchard',
  p: 'paved', k: 'park', u: 'scrub', v: 'vineyard' };
const CODES = Object.keys(LAND);
const hyp = Math.hypot;
export const key = (i, j) => (i + 32768) * 65536 + j + 32768;
const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// Our own road by its class: a letter, half as wide as drawn, whether it is a
// cycle path, and its lines. Drawn a little wider than it is, so that three
// ride abreast on it; but not a path of earth (e).
export const OWN = {
  e: { half: 0.9 }, p: { half: 1.9, path: true }, t: { half: 1.9 }, s: { half: 2.2 }, r: { half: 2.6, lines: true }, b: { half: 3, lines: true },
};
// The houses by their kind: a plain one, a farm, a flat block, a church.
export const HOUSES = ['house', 'farm', 'block', 'church'];

// Whole numbers as text, one letter each where they are small, and a run of
// the same as one: ['m' + 1000] is a thousand noughts.
export const small = v => (v >= -12 && v <= 13 ? String.fromCharCode(109 + v) : `(${v})`);
export const runs = s => s.replace(/m{4,}/g, m => `m${m.length}`);
function numbers(s) {
  const out = [];
  for (const m of s.matchAll(/\((-?\d+)\)|m(\d+)|([a-z])/g)) {
    if (m[1] !== undefined) out.push(+m[1]);
    else if (m[2]) for (let k = +m[2]; k--;) out.push(0);
    else out.push(m[3].charCodeAt(0) - 109);
  }
  return out;
}
// The skyline: in ROUND directions, a station every NEAR (FARS) m of road, how
// far and how high the land that stands out most from there, of what lies
// up to MID m off, and beyond. Far off in steps that grow.
export const ROUND = 72, NEAR = 250, FARS = 1000;
const MID = 3000;
export const NEARS = q => 250 * 1.12 ** q, FURTHER = q => MID * 1.16 ** q;

// ---------- the land along a route ----------

const letters = s => { let out = ''; for (const [, c, n] of s.matchAll(/([a-z.])(\d*)/gi)) out += c.repeat(+n || 1); return out; };
const sum = a => { let s = 0; return a.map(v => (s += v)); };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Smooth noise, 0..1, at a scale of s metres.
function noise(x, y, s, k = 0) {
  const X = x / s, Y = y / s, i = Math.floor(X), j = Math.floor(Y), f = t => t * t * (3 - 2 * t), u = f(X - i), v = f(Y - j);
  const a = chance(i, j, k), b = chance(i + 1, j, k), c = chance(i, j + 1, k), d = chance(i + 1, j + 1, k);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// Of a table {name: share} the one at r, 0..1.

// The parts of a house on each square it stands on, with its eaves, and a church's
// with its tower: {i, j, x, y, corners}, about the middle of the part and round it.
function ground({ x, y, l, w, turn, kind }) {
  const c = Math.cos(turn), s = Math.sin(turn), W = w / 2 + 0.5, on = [];
  const west = -l / 2 - (kind === 'church' ? 7 : 0.5), east = l / 2 + 0.5;
  const p = [[west, -W], [east, -W], [east, W], [west, W]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c, 0]);
  const [[i0, i1], [j0, j1]] = [0, 1].map(k => [Math.min, Math.max].map(f => Math.floor(f(...p.map(q => q[k])) / CELL)));
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const q = clip(p.flat(), i, j), mean = k => q.reduce((sum, v, n) => sum + (n % 3 === k ? v : 0), 0) / (q.length / 3);
    if (q) on.push({ i, j, x: mean(0), y: mean(1), corners: Array.from({ length: q.length / 3 }, (_, n) => [q[3 * n], q[3 * n + 1]]) });
  }
  return on;
}

// How far (x, y) is from the line a to b, and which share of it along (t).
function toLine(x, y, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return { t, off: hyp(x - a.x - dx * t, y - a.y - dy * t) };
}

// A flat polygon ([x, y, z, ...]) as far as it lies on square (i, j), or m past it.
export function clip(p, i, j, m = 0) {
  for (const [axis, edge, sign] of [[0, i * CELL - m, 1], [0, (i + 1) * CELL + m, -1], [1, j * CELL - m, 1], [1, (j + 1) * CELL + m, -1]]) {
    const out = [], n = p.length;
    for (let a = n - 3, b = 0; b < n; a = b, b += 3) {
      const u = (p[a + axis] - edge) * sign, v = (p[b + axis] - edge) * sign;
      if (u < 0 !== v < 0) { const t = u / (u - v); out.push(p[a] + (p[b] - p[a]) * t, p[a + 1] + (p[b + 1] - p[a + 1]) * t, p[a + 2] + (p[b + 2] - p[a + 2]) * t); }
      if (v >= 0) out.push(p[b], p[b + 1], p[b + 2]);
    }
    p = out;
    if (p.length < 9) return null;
  }
  return p;
}

// The land round a route, in squares, each made as it comes into sight and
// kept a while. What a square has (square(i, j)): k, its class (LAND); z,
// its corners' heights (SW, SE, NE, NW); flats, what lies on it, in the order
// it is painted: [what, polygon, to], drawn to `to` m off, of a bank its edge (edgeOf), and of our road which leg; stands: what stands on
// it, {what, x, y, z, r (as wide it is each way, m), near (how far
// round it a square may be that it comes with; else r), parts (of a house,
// ground()), road (above()), ...}.
// And it is what herds.js's animals live on.
export class Land {
  #squares = [new Map(), new Map()];
  #fields = [new Map(), new Map()];

  constructor(route) {
    this.route = route;
    this.total = route.total;
    this.place = placer(route, route.lat[0], route.lon[0]);
    this.hints = hintsOf(stretchesOn(route));
    // Our road in pieces, straight ones 10 m long, shorter in a bend.
    const P = this.P = [];
    for (let d = 0; ;) {
      const p = this.place(Math.min(route.total - 1e-6, d));
      P.push({ x: p.x, y: p.y, z: p.z, dir: p.dir, d });
      if (d >= route.total) break;
      let step = 10 - (d % 10) || 10;
      while (step > 1.3 && Math.abs(wrap(this.place(Math.min(route.total - 1e-6, d + step)).dir - p.dir)) > 0.14) step /= 2;
      d = Math.min(route.total, d + step);
    }
    this.byRoad = new Map(); // the pieces by cells of ROOM m
    const near = new Map();
    for (let n = 0; n + 1 < P.length; n++) {
      const a = P[n], b = P[n + 1], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
      // Ridden before, out and back or a lap's own stretch: it lies there already, from its one end to its other,
      // unless the road past the end of a route (explore.js's onward) is higher or lower there than the route has it.
      const k = (u, v) => key(Math.floor(u / 8), Math.floor(v / 8));
      if ([[a.x, a.y], [x, y], [b.x, b.y]].every(([u, v]) => [-1, 0, 1].some(q => [-1, 0, 1].some(r => (near.get(k(u, v) + q * 65536 + r) || [])
        .some(([o, to]) => o.d < a.d - 40 && Math.abs(o.z - a.z) < 2 && Math.abs(Math.cos(o.dir - a.dir)) > 0.98 && toLine(u, v, o, to).off < 0.6))))) continue;
      (near.get(k(x, y)) || near.set(k(x, y), []).get(k(x, y))).push([a, b]);
      const [i0, i1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)].map(v => Math.floor(v / ROOM)), [j0, j1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)].map(v => Math.floor(v / ROOM));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const c = key(i, j); (this.byRoad.get(c) || this.byRoad.set(c, []).get(c)).push(n); }
    }
    const xs = P.map(p => p.x), ys = P.map(p => p.y), span = (f, a) => a.reduce((m, v) => f(m, v));
    this.box = [span(Math.min, xs) - REACH, span(Math.min, ys) - REACH, span(Math.max, xs) + REACH, span(Math.max, ys) + REACH];
  }

  // Our road's class at d (OWN): the last one that begins before it.
  own(d) { let o = this.owns[0][1]; for (const [from, k] of this.owns) if (from <= d + 0.5) o = k; return OWN[o]; }

  // Where we ride across it, as the 3D world's build says it (world/pack.js; pathAt
  // and acrossAt in world/camera.js): lane, how far right of its middle the riders'
  // path is, 1.9 m in from its edge on their side, where most of the road is that
  // wide; leeway, how far from its middle one may ride, every ROAD_STEP m of it.
  get path() {
    if (this.ways) return this.ways;
    const half = Float32Array.from({ length: Math.ceil(this.total / ROAD_STEP) + 2 }, (_, k) => this.own(k * ROAD_STEP).half);
    const mid = Float32Array.from(half).sort()[half.length >> 1];
    return this.ways = { lane: (this.rules.left ? -1 : 1) * Math.max(0, mid - 1.9), leeway: leewayOf(this.place, half) };
  }

  sample(n) { return this.P[n]; }

  // Whether our road is a street at sample n, with houses by it in a town: then it has a pavement along it.
  street(n) {
    this.streets ||= new Map();
    let on = this.streets.get(n);
    if (on === undefined) {
      const { x, y } = this.sample(n), i = Math.floor(x / CELL), j = Math.floor(y / CELL);
      on = this.kind(x, y) === 'town' && [-1, 0, 1].some(a => [-1, 0, 1].some(b => this.houses(i + a, j + b).length > 0));
      this.streets.set(n, on);
    }
    return on;
  }

  // The pieces of our road within r m of (x, y), roughly.
  pieces(x, y, r) {
    const out = [];
    for (let i = Math.floor((x - r) / ROOM); i <= Math.floor((x + r) / ROOM); i++) for (let j = Math.floor((y - r) / ROOM); j <= Math.floor((y + r) / ROOM); j++) {
      for (const n of this.byRoad.get(key(i, j)) || []) if (!out.includes(n)) out.push(n);
    }
    return out.sort((a, b) => a - b);
  }

  // How far our road is from (x, y), r at most, and how high it is there.
  leg(x, y, r = 99) {
    const best = { off: r, z: null };
    for (const n of this.pieces(x, y, r)) {
      const a = this.sample(n), b = this.sample(n + 1), { t, off } = toLine(x, y, a, b);
      if (off < best.off) { best.off = off; best.z = a.z + (b.z - a.z) * t; }
    }
    return best;
  }

  off(x, y, r = 99) { return this.leg(x, y, r).off; }

  kind(x, y) { return LAND[this.letter(Math.floor(x / CELL), Math.floor(y / CELL))] || ''; }

  ele(x, y) {
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL), u = x / CELL - i, v = y / CELL - j;
    const [a, b, c, d] = [this.corner(i, j), this.corner(i + 1, j), this.corner(i + 1, j + 1), this.corner(i, j + 1)];
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * u * v + d * (1 - u) * v;
  }

  clear(x, y, r) {
    const wet = this.kind(x, y) === 'water';
    for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if ((this.kind(x + a, y + b) === 'water') !== wet) return false;
    if (this.off(x, y, 9 + r) < 5 + r) return false;
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      for (const h of this.houses(a, b)) if (hyp(h.x - x, h.y - y) < hyp(h.l, h.w) / 2 + r) return false;
      for (const [, w, x0, y0, x1, y1] of this.lines(a, b)) {
        const dx = x1 - x0, dy = y1 - y0, t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
        if (hyp(x - x0 - dx * t, y - y0 - dy * t) < w / 2 + r) return false;
      }
    }
    return true;
  }

  // Kept as long as it is asked for: the squares behind us go, some time on.
  // busy: undefined for one that is not there yet.
  #kept(two, k, busy, make) {
    let o = two[0].get(k);
    if (o === undefined) {
      o = two[1].get(k);
      if (o === undefined && busy) return undefined;
      if (o === undefined) o = make();
      if (two[0].size > 1600) { two[1] = two[0]; two[0] = new Map(); }
      two[0].set(k, o);
    }
    return o;
  }

  square(i, j, busy = false) { return this.#squares[0].get(key(i, j)) ?? this.#kept(this.#squares, key(i, j), busy, () => this.#square(i, j)); }

  // The animals on field (a, b), and its tractor.
  field(a, b, busy = false) {
    return this.#kept(this.#fields, key(a, b), busy, () => {
      const stands = herd(this, a, b).map(o => { const z = this.ele(o.x, o.y); return { ...o, what: 'animal', z, r: 1, road: this.above(o.x, o.y, z) }; }), t = tractor(this, a, b);
      if (t) stands.push({ ...t, what: 'tractor', r: 3 });
      return stands;
    });
  }

  // What makes a sound beside the road about d m along it, as the 3D world
  // gives it (nearby): the animals on the fields around, and in the hills the
  // nearest stream; a ditch in flat land stands still. high: where no animal is any more, as snow lies there.
  near(d, high = Infinity) {
    const p = this.place(d), [sin, cos] = [Math.sin(p.dir), Math.cos(p.dir)], animals = [];
    const by = (x, y) => ({ d: d + (x - p.x) * sin + (y - p.y) * cos, side: (x - p.x) * cos - (y - p.y) * sin });
    const [a, b, i, j] = [p.x / FIELD, p.y / FIELD, p.x / CELL, p.y / CELL].map(Math.floor);
    for (let q = a - 1; q <= a + 1; q++) for (let r = b - 1; r <= b + 1; r++) {
      for (const o of this.field(q, r)) if (o.what === 'animal' && o.z < high) animals.push({ kind: o.kind, herd: `${q} ${r}`, ...by(o.x, o.y) });
    }
    const streams = [];
    if (this.region.hill) for (let q = i - 2; q <= i + 2; q++) for (let r = j - 2; r <= j + 2; r++) {
      for (const [kind, , x0, y0, x1, y1] of this.lines(q, r)) if (kind === 'stream') streams.push(by((x0 + x1) / 2, (y0 + y1) / 2));
    }
    const far = o => hyp(o.d - d, o.side);
    return nearby(animals, streams.sort((o, u) => far(o) - far(u)).slice(0, 1));
  }

  #square(i, j) {
    const l = this.letter(i, j);
    if (!l) return null;
    const k = LAND[l], z = [this.corner(i, j), this.corner(i + 1, j), this.corner(i + 1, j + 1), this.corner(i, j + 1)];
    const o = { i, j, k, z, flats: [], stands: [] }, x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
    // Each a little further past the square's edge than what lies under it, so that no seam shows.
    const put = (what, p, to = Infinity, high = null, list = o.flats, edge = undefined, leg = undefined) => {
      p = clip(p, i, j, 0.3 + 0.12 * (OVER[what] ?? 5));
      if (p && high) for (let q = 0; q < p.length; q += 3) p[q + 2] = high(p[q], p[q + 1]);
      if (p) list.push([what, p, to, edge, leg]);
    };
    const at = (px, py) => {
      const u = px / CELL - i, v = py / CELL - j;
      return z[0] * (1 - u) * (1 - v) + z[1] * u * (1 - v) + z[2] * u * v + z[3] * (1 - u) * v;
    };
    // Rows of vines, up and down the slope.
    if (l === 'v') {
      const up = Math.abs(z[1] + z[2] - z[0] - z[3]) > Math.abs(z[2] + z[3] - z[0] - z[1]);
      for (let q = 0.125; q < 1; q += 0.25) {
        const [x0, y0, x1, y1] = up ? [i * CELL, (j + q) * CELL, (i + 1) * CELL, (j + q) * CELL] : [(i + q) * CELL, j * CELL, (i + q) * CELL, (j + 1) * CELL];
        if ([0, 0.25, 0.5, 0.75, 1].some(t => this.off(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 20) < 6)) continue;
        o.stands.push({ what: 'vines', x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: 0, r: 0, x0, y0, z0: at(x0, y0), x1, y1, z1: at(x1, y1) });
      }
    }
    // The streams, railways and roads beside ours.
    for (const kind of ['stream', 'deck', 'rail', 't', 'p', 'r']) for (const [of, w, x0, y0, x1, y1] of this.lines(i, j)) {
      if (of !== kind && (kind !== 'deck' || of === 'stream')) continue;
      const L = hyp(x1 - x0, y1 - y0) || 1, ex = (x1 - x0) / L, ey = (y1 - y0) / L, on = Math.min(w / 3, 1.5);
      // One beside ours over the water is as high as ours, and where ours is still on its bridge over the shore too.
      const ours = kind === 'stream' || !(l === 'w' || this.route.water?.length) ? NONE : this.pieces(x, y, 45), beside = l === 'w' ? ours[0]
        : ours.find(n => { const p = this.sample(n); return Math.abs(Math.sin(p.dir) * ex + Math.cos(p.dir) * ey) > 0.9 && this.wet(p.d) === 2; });
      const deck = beside === undefined ? null : this.sample(beside).z - 0.4;
      const high = (px, py) => (deck === null ? at(px, py) : deck);
      const [ax, ay, bx, by] = [x0 - ex * on, y0 - ey * on, x1 + ex * on, y1 + ey * on];
      const band = (what, a, b, up, to) => put(what, [[ax, ay, a], [bx, by, a], [bx, by, b], [ax, ay, b]].flatMap(([px, py, s]) => [px + ey * s, py - ex * s, 0]), to,
        (px, py) => high(px, py) + up);
      // The deck it lies on, there: under all of them, so that two lanes with a slit between them are one bridge.
      if (kind === 'deck') { if (deck !== null) band(kind, -w / 2 - 1.5, w / 2 + 1.5, 0.04); continue; }
      if (kind !== 'rail') { band(kind, -w / 2, w / 2, 0.08); continue; }
      band('ballast', -1.6, 1.6, 0.2);
      for (const e of [-0.75, 0.75]) band('steel', e - 0.06, e + 0.06, 0.35, 140);
    }
    this.#road(i, j, at, put, o);
    // What the map has here, and what grows.
    if (l !== 'w') for (const h of this.houses(i, j)) {
      o.stands.push({ what: 'house', ...h, parts: ground(h), r: hyp(h.l, h.w) / 2 + (h.kind === 'church' ? 7 : 0), z: at(h.x, h.y) });
    }
    for (const t of this.stood(i, j)) o.stands.push({ z: at(t.x, t.y), r: 1, ...t });
    this.#grow(o, l, at, x, y);
    // Among houses a tree keeps to its own square, so as not to come before the house it stands behind.
    let built = false;
    for (let a = i - 2; a <= i + 2 && !built; a++) for (let b = j - 2; b <= j + 2 && !built; b++) built = this.houses(a, b).length > 0;
    if (built) for (const t of o.stands) if (t.what === 'tree') t.near = 0;
    if (this.pieces(x, y, CELL).length) o.stands = o.stands.filter(t => {
      // Where it comes nearest to our road: a house, and each part of it, by its corners, a row of vines by its ends and middle.
      const nearest = (o, points) => {
        for (const [u, v, z] of points) { const road = this.above(u, v, z); if (road && road.off < (o.road?.off ?? 99)) Object.assign(o, { road, foot: [u, v, z] }); }
      };
      for (const p of t.parts || []) {
        nearest(p, p.corners.map(([u, v]) => [u, v, Math.min(t.z, this.ele(u, v))]));
        if (p.road && p.road.off < (t.road?.off ?? 99)) Object.assign(t, { road: p.road, foot: p.foot });
      }
      if (t.what === 'vines') nearest(t, [[t.x0, t.y0, t.z0], [t.x, t.y, (t.z0 + t.z1) / 2], [t.x1, t.y1, t.z1]]);
      else if (!t.parts) t.road = this.above(t.x, t.y, t.z);
      return !(t.what === 'tree' && t.road?.up > 2 && t.road.off < BANK + 3); // none on the road's bank
    });
    return o;
  }

  // Our road's edge where it runs by (x, y), higher than z: what stands
  // there may be behind it for who rides on that road. An edge (edgeOf) with
  // up, m over z, and off, m from the road's middle to there; or null.
  above(x, y, z) {
    let best = null;
    for (const n of this.pieces(x, y, 22)) {
      const a = this.sample(n), b = this.sample(n + 1), dx = b.x - a.x, dy = b.y - a.y, l = hyp(dx, dy) || 1;
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / l / l));
      const px = a.x + dx * t, py = a.y + dy * t, pz = a.z + (b.z - a.z) * t, off = hyp(x - px, y - py) || 1;
      if (pz - z > 0.5 && off < (best?.off ?? 22)) {
        const out = [(x - px) / off, (y - py) / off];
        best = { ...edgeOf(px, py, pz, Math.atan2(dx, dy), (b.z - a.z) / l, out, this.own(a.d).half + (this.street(n) ? PAVEMENT : VERGE)), off, up: pz - z };
      }
    }
    return best;
  }

  // Our own road on a square: its verge, a bank or a deck's edge where the
  // land lies lower, its surface, and its lines.
  #road(i, j, at, put, o) {
    const runs = [];
    for (const n of this.pieces((i + 0.5) * CELL, (j + 0.5) * CELL, CELL)) {
      const a = this.sample(n), b = this.sample(n + 1);
      if (Math.max(a.x, b.x) < i * CELL - 9 || Math.min(a.x, b.x) > (i + 1) * CELL + 9 || Math.max(a.y, b.y) < j * CELL - 9
        || Math.min(a.y, b.y) > (j + 1) * CELL + 9) continue;
      const own = this.own(a.d), kind = this.surface(a.d), wet = this.wet((a.d + b.d) / 2);
      const street = wet !== 2 && this.street(n), has = this.hints(a.d), last = runs.at(-1);
      if (last && last.to === n && last.own === own && last.kind === kind && last.wet === wet && last.street === street && last.has === has) last.to = n + 1;
      else runs.push({ from: n, to: n + 1, own, kind, wet, street, has, z: a.z });
    }
    // Two legs of it on one square: the lower one first. What goes on from
    // one to the next, or comes to another at its height, is one road: all its
    // banks under all its surfaces.
    const lists = [];
    const meets = (o, run) => o.S.some(a => run.S.some(b => Math.abs(a.z - b.z) < 1.5 && hyp(a.x - b.x, a.y - b.y) < 10));
    for (const [q, run] of runs.entries()) {
      run.S = Array.from({ length: run.to + 1 - run.from }, (_, n) => this.sample(run.from + n));
      run.list = (q && runs[q - 1].to === run.from ? runs[q - 1] : runs.slice(0, q).find(o => meets(o, run)))?.list;
      if (!run.list) lists.push(Object.assign(run.list = [], { z: run.z }));
    }
    lists.sort((a, b) => a.z - b.z);
    for (const { from, S, own, kind, wet, street, has, list } of runs) {
      // It begins a little before, under the end of the stretch before it.
      if (from) S[0] = { ...S[0], x: S[0].x - Math.sin(S[0].dir) * 0.3, y: S[0].y - Math.cos(S[0].dir) * 0.3 };
      // From l to r m right of the middle, [dz] over it; l, r: numbers, or one for each sample.
      // The road may leave the square and come back, higher up. So its ground
      // and its surface are in a piece for each part of a bend, each begun under
      // the one before it; and what goes up or down beside it ends where it is out
      // of the square: cut in one piece, a wall would stand along the square's side.
      const band = (what, l, r, zl = 0.05, zr = zl, T = S, far = undefined, edge = undefined) => {
        const at = (n, side, up) => {
          const { x, y, z, dir } = T[n], of = v => (typeof v === 'number' ? v : v[n]), e = of(side);
          return [x + Math.cos(dir) * e, y - Math.sin(dir) * e, z + of(up)];
        };
        const L = T.map((_, n) => at(n, l, zl)), R = T.map((_, n) => at(n, r, zr));
        const out = ([x, y]) => Math.max(Math.abs(x - (i + 0.5) * CELL), Math.abs(y - (j + 0.5) * CELL)) > CELL / 2 + 1;
        const flat = [1, 2].includes(OVER[what]);
        for (let a = 0, n = 1; n < T.length; n++) {
          if (n < T.length - 1 && (flat ? Math.abs(wrap(T[n].dir - T[a].dir)) < 0.6 : !out(L[n]) && !out(R[n]))) continue;
          const m = flat ? Math.max(0, a - 1) : a;
          put(what, [...L.slice(m, n + 1), ...R.slice(m, n + 1).reverse()].flat(), far, null, list, edge, from);
          a = n;
        }
      };
      const { half } = own, edge = half + (wet === 2 ? 0.9 : street ? PAVEMENT : VERGE);
      const between = (d0, d1) => [d0, ...S.map(q => q.d).filter(d => d > d0 + 0.01 && d < d1 - 0.01), d1].map(d => ({ ...this.place(d), d }));
      const each = (every, len, f) => {
        for (let d = Math.ceil((S[0].d - len) / every) * every; d < S.at(-1).d; d += every) {
          const a = Math.max(S[0].d, d), b = Math.min(S.at(-1).d, d + len);
          if (b > a + 0.01) f(between(a, b), d);
        }
      };
      // Upright at sample q, e m right of the middle, w m to each side of that.
      const upright = (name, q, e, w, z0, z1, to) => {
        const c = Math.cos(q.dir), v = Math.sin(q.dir), at = (o, z) => [q.x + c * (e + o), q.y - v * (e + o), q.z + z];
        put(name, [...at(-w, z0), ...at(w, z0), ...at(w, z1), ...at(-w, z1)], to, null, list, undefined, from);
      };
      // Whether e m right of the middle at sample q nothing of our road lies:
      // not where another leg of it runs into this one, nor inside a sharp
      // bend. What stands up beside the road stands only there: stretches of S.
      const free = (q, e) => this.leg(q.x + Math.cos(q.dir) * e, q.y - Math.sin(q.dir) * e, 9).off > Math.abs(e) - 0.6;
      const stretches = e => {
        const out = [];
        let T = null;
        for (const q of S) if (!free(q, e)) T = null; else if (T) T.push(q); else out.push(T = [q]);
        return out.filter(T => T.length > 1);
      };
      const rails = [];
      if (wet === 2) {
        for (const e of [-1, 1]) {
          each(24, 2.5, T => band('pier', e * edge, e * edge, -0.6, -9, T));
          band('beam', e * edge, e * edge, 0, -1.1);
          rails.push([e, 'deck rail', 0.95, 1.05]);
        }
      } else for (const e of [-1, 1]) {
        // Down to the land where it lies lower: grass, on a dam to the water;
        // steeper where that is far down. Not on to the leg of a hairpin below,
        // and none where one above comes down to ours.
        const foot = [], drop = S.map(({ x, y, z, dir }) => {
          const out = s => [x + Math.cos(dir) * e * (edge + s), y - Math.sin(dir) * e * (edge + s)];
          let last = 0, was = 0;
          if (!(this.region.hill && this.above(...out(3), z + 0.7)?.off < 7)) for (let s = 0; ; s += 1.5) {
            const p = out(s), leg = this.leg(...p, 24), other = s && leg.off < edge + s - 1;
            if (leg.off < edge + (s ? 0.4 : -0.6)) break;
            const g = z - Math.max(this.ele(...p), other ? leg.z - 0.2 : -Infinity);
            last = Math.max(0, g) + 0.1; was = s;
            if (g < s / 1.7 + 0.35 || s >= BANK || other) break;
          }
          foot.push(-last);
          return was;
        });
        const { of, side: always } = has.rail || { of: this.rules.rail }, falls = of && (Math.max(...drop) > 4 || always === e || always === 0);
        if (falls && this.region.hill && !own.path) rails.push(/wall|stones|barrier/.test(of) ? [e, 'wall', 0, 0.5] : [e, of === 'logs' ? of : 'rail', 0.45, 0.75]);
        // A fence round a meadow by the road, but where a ditch does for one.
        const out = edge + 2.4, [f] = S, side = [f.x + Math.cos(f.dir) * e * out, f.y - Math.sin(f.dir) * e * out];
        if (this.kind(...side) === 'meadow' && !(this.ditch && e > 0) && chance(Math.floor(side[0] / 80), Math.floor(side[1] / 80), 400) < 0.6) {
          const low = q => this.ele(q.x + Math.cos(q.dir) * e * out, q.y - Math.sin(q.dir) * e * out) - q.z;
          for (const T of stretches(e * out)) for (const z of [0.55, 0.95]) band('fence', e * out, e * out, T.map(q => low(q) + z), T.map(q => low(q) + z + 0.05), T, 90);
          each(4, 0.1, ([q]) => { if (free(q, e * out)) upright('fence', q, e * out, 0.08, low(q) - 0.1, low(q) + 1.15, 90); });
        }
        if (Math.max(...drop) > 0.4) {
          const { x, y, z, dir, d } = S[S.length >> 1], out = [Math.cos(dir) * e, -Math.sin(dir) * e];
          band('bank', e * edge, drop.map(s => e * (edge + s)), 0, foot, S, 220, edgeOf(x, y, z, dir, (this.place(d + 5).z - this.place(Math.max(0, d - 5)).z) / 10, out, edge));
        }
      }
      if (street) {
        for (const e of [-1, 1]) for (const T of stretches(e * edge)) band('pavement', e * half, e * edge, 0.02, 0.02, T, 170);
        band('kerb', -half - 0.15, half + 0.15, 0.03, 0.03, S, 90);
      } else band(wet === 2 ? 'deck' : 'verge', -edge, edge, 0.02, 0.02, S, wet === 2 ? Infinity : 170);
      const what = kind || (own.path && !has.path ? 'path' : 'road');
      band(what, -half, half);
      this.#marks(band, each, S, own, kind, street, has);
      const { posts } = this.rules;
      if (posts && own.lines && !street) each(50, 0.1, ([q]) => { for (const e of [-1, 1]) if (free(q, e * edge)) { upright('post', q, e * edge, 0.07, 0, posts[2], 130);
        upright('band', q, e * edge, 0.07, posts[2] * 0.7, posts[2] * 0.85, 90); } });
      // A rail or a low wall over the drop.
      for (const [e, name, z0, z1] of rails) {
        const at = e * (edge - 0.1);
        for (const T of stretches(at)) {
          band(name, at, at, z0, z1, T, 220);
          if (!z0) band('wall top', at, at + e * 0.35, z1, z1, T, 90);
        }
        if (z0) each(name === 'deck rail' ? 3 : 4, 0.1, ([q]) => { if (free(q, at)) upright(name, q, at, 0.05, 0, z0, 70); });
      }
    }
    for (const list of lists) o.flats.push(...list.sort((a, b) => (OVER[a[0]] ?? 5) - (OVER[b[0]] ?? 5)));
  }

  // The lines of our road over samples S, or its setts and stones. has: what that stretch has of its own (stretches.js).
  #marks(band, each, S, { half, path, lines }, kind, street, has) {
    // Setts: rows of them across the road, a joint between two rows, and half
    // of them darker or lighter than the rest.
    if (kind === 'cobble') {
      const row = 0.5, end = half - 0.1, w = end / 4; // up to a hair from its edge, which cuts the corners of a bend
      each(row, 0.07, T => band('joint', -end, end, 0.055, 0.055, T, 30));
      each(row, row, (T, d) => {
        const n = Math.round(d / row);
        for (let q = 0; q < 8; q++) {
          const r = chance(n, q, 7), e = -end + (q + (n & 1) / 2) * w;
          if (r < 0.5) band(r < 0.28 ? 'cobble dark' : 'cobble light', e, Math.min(end, e + w), 0.06, 0.06, T, 20);
        }
      });
      return;
    }
    // Gravel: the wheels have worn two tracks in it, and loose stones lie beside them.
    if (kind) {
      for (const e of [-1, 1]) band('track', e * 0.55, e * 1.15, 0.055, 0.055, S, 90);
      each(0.8, 0.14, (T, d) => { for (let q = 0; q < 3; q++) { const r = chance(d * 5, q, 7), e = q ? (q - 1.5) * 2 * (half - 0.1 - r * (half - 1.5)) : (r - 0.5) * 0.8;
        band('gravel dark', e, e + 0.16, 0.06, 0.06, T, 20); } });
      return;
    }
    if (path) { if (has.mid !== null) each(3, 1, T => band('white', -0.05, 0.05, 0.06, 0.06, T, 90)); return; }
    // A red lane for cyclists along each side.
    if (has.red) {
      for (const e of [-1, 1]) band('path', e * (half - 1.15), e * half, 0.055);
      each(3, 1, T => { for (const e of [-1, 1]) band('white', e * (half - 1.2), e * (half - 1.1), 0.06, 0.06, T, 90); });
      return;
    }
    // The country's lines where the road has any, or those of the stretch.
    const { rules } = this, mid = has.mid === undefined ? lines && rules.mid : has.mid, edge = has.edge === undefined ? lines && {} : has.edge;
    const line = (what, { c, dash }, l, to) => {
      const paint = T => band(!c || c === rules.mid.c ? what : 'white', l - 0.06, l + 0.06, 0.06, 0.06, T, to);
      if (dash) each(dash[1], dash[0], paint);
      else paint(S);
    };
    if (edge && !street) for (const e of [-1, 1]) if (edge.side !== -e) line('line edge', edge, e * (half - (edge.in ?? rules.edgeIn) - 0.06), 130);
    if (mid) for (const e of mid.double ? [-0.12, 0.12] : [0]) line('line mid', mid, e, 140);
  }

  // What grows on a square: trees by the region (looks.js), bushes, reed, stones.
  #grow(o, l, at, x, y) {
    const { i, j } = o, off = this.off(x, y), r = q => chance(i, j, q), T = this.region.trees, belt = beltAt(T, o.z[0]);
    if (o.stands.some(s => s.what === 'house' && s.r > 9)) return;
    const bare = l !== 'b' && o.z[0] > this.treeline;
    const n = { b: off < 70 ? 4 : 2, o: 4, t: r(1) < 0.35 ? 1 : 0, k: r(1) < 0.45 ? 1 : 0, u: 2, h: r(1) < 0.45 ? 1 : 0, r: r(1) < 0.3 ? 1 : 0, q: 2, s: r(1) < 0.3 ? 1 : 0,
      m: r(1) < 0.07 ? 1 : 0, g: r(1) < 0.09 ? 1 : 0, a: r(1) < 0.03 ? 1 : 0 }[l] || 0;
    const of = belt ? belt[1] : (l === 'b' && T.forest) || ('mga'.includes(l) && T.open) || (l === 'o' && T.orchard) || (l === 'h' && T.heath) || (l === 'q' && T.wet)
      || T.rest;
    for (let q = 0; q < n; q++) {
      // One in each quarter, so that no two stand in each other.
      const s = l === 'o' ? 0.5 : r(20 + q) * 0.8 + 0.1, t = l === 'o' ? 0.5 : r(30 + q) * 0.8 + 0.1, w = n > 2 ? q : (q * 3 + Math.floor(r(3) * 4)) & 3;
      const px = (i + ((w & 1) + s) / 2) * CELL, py = (j + ((w >> 1) + t) / 2) * CELL;
      let kind = l === 'u' ? 'bush' : l === 'r' ? 'stone' : l === 's' ? 'tuft' : l === 'q' && q ? 'reed' : of ? likeOf(pickOf(of, r(40 + q))) : 'stone',
        size = 0.8 + 0.45 * r(50 + q);
      if (bare && l !== 'r') { if (r(60 + q) < 0.75) continue; kind = 'stone'; }
      if (kind === 'pine' && !belt && l === 'h') size *= 0.7;
      const tall = { bush: 1.9, stone: 1.1, tuft: 0.7, reed: 1.7, fruit: 4.2, birch: 8, poplar: 11, willow: 6, pine: 10, fir: 11 }[kind] || 9;
      if (this.clear(px, py, tall > 3 ? 2.6 : 1)) o.stands.push({ what: 'tree', kind, x: px, y: py, z: at(px, py), s: tall * size, r: tall > 3 ? tall * size * 0.25 : 0.6,
        seed: r(70 + q) });
    }
    // Tufts of heather, flowers in the grass and corn's rows, near the road only.
    if ('hmgka'.includes(l) && off < 45) for (let q = 0; q < 3; q++) {
      if (r(80 + q) > (l === 'h' ? 0.9 : l === 'a' ? 0 : 0.4)) continue;
      const px = (i + r(90 + q)) * CELL, py = (j + r(100 + q)) * CELL;
      if (this.clear(px, py, 0.5)) o.stands.push({ what: 'tree', kind: l === 'h' ? 'heather' : 'flower', x: px, y: py, z: at(px, py), s: 0.5, r: 0.3, seed: r(110 + q) });
    }
  }

  // Water on both sides at d, by route.js's waterAt; and of what the road is, '' for asphalt.
  wet(d) { return waterAt(this.route, d); }
  surface(d) { return { paving_stones: 'cobble', gravel: 'gravel', dirt: 'gravel', unpaved: 'gravel' }[surfaceAt(this.route, d)] || ''; }
}
// An edge of our road, by m from its middle at (x, y, z), which goes dir and
// climbs `climb` m a m: its place, out, the way off the road there, and
// [sin, cos] of dir. Whether (x, y) is on the land beyond it; and how high the
// road is beside there.
const edgeOf = (x, y, z, dir, climb, out, by) => ({ x: x + out[0] * by, y: y + out[1] * by, z, climb, out, along: [Math.sin(dir), Math.cos(dir)] });
export const beyond = (e, x, y) => (x - e.x) * e.out[0] + (y - e.y) * e.out[1];
export const beside = (e, x, y) => e.z + e.climb * Math.max(-40, Math.min(40, (x - e.x) * e.along[0] + (y - e.y) * e.along[1]));

const ROOM = 50; // m: a cell of byRoad
const BANK = 9;  // m: as wide as a road's bank is at most
// m: the darker grass and grit along our road, and the pavement along a street.
const VERGE = 0.35, PAVEMENT = 1.5;
// What of our road and those beside it lies over what: the banks at the
// bottom, then the ground of it, its surface, that of its lanes and its
// setts, its lines; the rest stands on it (5).
const OVER = { stream: 0, ballast: 0, t: 0, p: 0, r: 0, fence: 0, bank: 0, pier: 0, beam: 0, steel: 1, verge: 1, pavement: 1, kerb: 1, deck: 1,
  road: 2, path: 2, cobble: 2, gravel: 2, joint: 3, 'cobble dark': 3, 'cobble light': 3, track: 3, 'gravel dark': 3, white: 4, 'line edge': 4, 'line mid': 4 };

// The land the map gives round a route (around()'s).
class Mapped extends Land {
  constructor(route, a) {
    super(route);
    Object.assign(this, { region: region(a.style, a.land), rules: country(a.land), style: a.style, by: a.by, owns: a.own, country: a.land,
      treeline: treeline(route.lat[0]), x: a.x, y: a.y, w: a.w });
    this.place.keep = this.rules.left ? -1 : 1; // which way round one turns at the end
    this.K = new Uint8Array(a.w * a.cls.length);
    a.cls.forEach((s, q) => { [...letters(s)].forEach((c, i) => { this.K[q * a.w + i] = CODES.indexOf(c) + 1; }); });
    // The heights, only at the corners of squares there are.
    const W = a.w + 1, has = (i, q) => i >= 0 && i < a.w && q >= 0 && q < a.cls.length && this.K[q * a.w + i];
    this.Z = new Float32Array(W * (a.cls.length + 1)).fill(NaN);
    a.ele.forEach((s, q) => {
      const steps = numbers(s);
      for (let i = 0, k = 0, z = null; i < W && k < steps.length; i++) {
        if (!(has(i, q) || has(i - 1, q) || has(i, q - 1) || has(i - 1, q - 1))) { z = null; continue; }
        z = (z ?? 0) + steps[k++];
        this.Z[q * W + i] = z * STEP;
      }
    });
    this.H = new Map(); this.L = new Map(); this.S = new Map();
    const to = (map, x, y, o) => { const k = key(Math.floor(x / CELL), Math.floor(y / CELL)); (map.get(k) || map.set(k, []).get(k)).push(o); };
    const points = (list, n, f) => { for (let q = 0, x = 0, y = 0; q < list.length; q += n) f(x += list[q], y += list[q + 1], ...list.slice(q + 2, q + n)); };
    points(a.houses, 7, (x, y, l, w, turn, high, kind) => to(this.H, x, y, { x, y, l, w, turn: (turn * Math.PI) / 18, high, kind: HOUSES[kind] }));
    points(a.trees, 2, (x, y) => to(this.S, x, y, { what: 'tree', kind: likeOf(pickOf(this.region.trees.map, chance(x, y, 1))), x, y, s: 6 + 5 * chance(x, y, 2),
      r: 2.4, seed: chance(x, y, 3) }));
    // The lines beside it, in pieces, by the squares they come by.
    this.tracks = [];
    const line = (kind, s) => {
      const v = s.split(',').map(Number), at = kind ? 0 : 1, pts = [[v[at + 1], v[at + 2]]];
      for (let q = at + 3; q < v.length; q += 2) pts.push([pts.at(-1)[0] + v[q], pts.at(-1)[1] + v[q + 1]]);
      return [v[at], pts];
    };
    const lay = (kind, w, pts) => {
      for (let q = 1; q < pts.length; q++) {
        const [[x0, y0], [x1, y1]] = [pts[q - 1], pts[q]], o = [kind, w, x0, y0, x1, y1], r = w / 2 + 1, dx = x1 - x0, dy = y1 - y0, L = hyp(dx, dy) || 1;
        for (let i = Math.floor((Math.min(x0, x1) - r) / CELL); i * CELL <= Math.max(x0, x1) + r; i++) for (let j = Math.floor((Math.min(y0, y1) - r) / CELL);
          j * CELL <= Math.max(y0, y1) + r; j++) {
          if (Math.abs(((i + 0.5) * CELL - x0) * dy - ((j + 0.5) * CELL - y0) * dx) / L < r + CELL * 0.71) to(this.L, (i + 0.5) * CELL, (j + 0.5) * CELL, o);
        }
      }
    };
    for (const s of a.streams) lay('stream', ...line(true, s));
    for (const s of a.roads) { const [w, pts] = line(false, s); lay(s[0], w, pts); }
    for (const s of a.rails) { const [, pts] = line(true, s); lay('rail', 3.2, pts); this.tracks.push(pts); }
    this.towers = a.towers.map(([kind, x, y, high]) => ({ kind, x, y, high }));
    for (const [d, name] of a.signs) {
      const p = this.place(d), e = (this.own(d).half + 1.6) * (this.rules.left ? -1 : 1);
      to(this.S, p.x + Math.cos(p.dir) * e, p.y - Math.sin(p.dir) * e, { what: 'sign', x: p.x + Math.cos(p.dir) * e, y: p.y - Math.sin(p.dir) * e, z: p.z, dir: p.dir, name });
    }
    const open2 = (list, unit) => list.map(([far, high]) => ({ far: [...far].map(c => c.charCodeAt(0) - 97), high: sum(numbers(high)).map(v => v * unit) }));
    this.view = { near: open2(a.near, 2), far: open2(a.far, 10), sea: a.sea.map(s => (s
      ? { from: [...letters(s[0])], far: [...letters(s[1])], high: sum(numbers(s[2])).map(v => v * 2) } : null)) };
  }

  letter(i, j) { const u = i - this.x, v = this.y - j; return u < 0 || v < 0 || u >= this.w || v * this.w >= this.K.length ? '' : CODES[this.K[v * this.w + u] - 1] || ''; }

  corner(i, j) { const u = i - this.x, v = this.y + 1 - j, z = u < 0 || v < 0 || u > this.w ? NaN : this.Z[v * (this.w + 1) + u]; return z === undefined || Number.isNaN(z)
    ? 0 : z; }

  houses(i, j) { return this.H.get(key(i, j)) || NONE; }

  lines(i, j) { return this.L.get(key(i, j)) || NONE; }

  stood(i, j) { return this.S.get(key(i, j)) || NONE; }

  // The skyline from d on the route, seen from z m high: for each of ROUND
  // directions how steep one looks up (as drawn, EX steeper) to the land nearer
  // by, that far off, and the water, from its near shore (coast) to its far one
  // (sea), or null: there is none; and of the tops over the snow line (line, m) how much is white.
  skyline(d, z, line = Infinity) {
    const at = (list, every, of) => {
      const u = Math.min(list.length - 1, d / every), k = Math.floor(u), t = u - k, A = list[k], B = list[Math.min(list.length - 1, k + 1)];
      return Array.from({ length: ROUND }, (_, q) => { const a = of(A, q), b = of(B, q); return a === null || b === null ? (t < 0.5 ? a : b) : a + (b - a) * t; });
    };
    const up = (h, r) => (EX * (h - (r * r) / (2 * EARTH) - z)) / r, { near, far, sea } = this.view;
    const wet = (o, q, c) => (!c || c === '.' ? null : up(o.high[q], c === 'z' ? 2e4 : c < 'a' ? FURTHER(c.charCodeAt(0) - 65) : NEARS(c.charCodeAt(0) - 97)));
    const snow = at(far, FARS, (o, q) => (Math.max(0, o.high[q] - line) / FURTHER(o.far[q] + 0.5)) * EX * (q & 1 ? 0.7 : 1));
    const hills = at(near, NEAR, (o, q) => up(o.high[q], NEARS(o.far[q] + 0.5)));
    // Water no farther than those hills is never over them.
    const here = sea[Math.min(sea.length - 1, Math.round(d / NEAR))], low = (v, q) => (v !== null && /[a-y]/.test(here?.far[q]) ? Math.min(v, hills[q]) : v);
    const shore = at(sea, NEAR, (o, q) => (o?.from[q] === 'a' ? Math.min(up(o.high[q], 60), wet(o, q, 'a')) : wet(o, q, o?.from[q])));
    return { near: hills, far: at(far, FARS, (o, q) => up(o.high[q], FURTHER(o.far[q] + 0.5))), snow: snow.some(Boolean) ? snow : null,
      sea: at(sea, NEAR, (o, q) => wet(o, q, o?.far[q])).map(low), coast: shore.map(low) };
  }
}
const NONE = [];

// ---------- where the map says nothing ----------

// The land by rule: meadows and fields, woods in the hills, rock over the
// tree line, a ditch along a flat road, a farm here and there; the
// road's own line and heights where the route has them.
class Made extends Land {
  constructor(route) {
    super(route);
    const lat = Math.abs(route.lat[0]), top = route.ele.reduce((a, b) => Math.max(a, b));
    this.hills = route.flat ? 0 : Math.min(1, Math.max(0, ((route.gain / route.total) * 1000 - 3) / 12));
    this.treeline = treeline(route.lat[0]);
    this.rule(top > MOUNTAIN && this.hills > 0.3 ? 'alps' : lat < 24 ? 'andes' : lat < 44 ? 'med' : 'nl');
  }

  rule(style) {
    Object.assign(this, { region: region(style), rules: country(style === 'alps' ? 'FR' : 'NL'), country: 'NL', style, by: '', owns: [[0, style === 'nl' ? 'p' : 'r']],
      towers: [],
      tracks: [], Zs: new Map() });
    this.ditch = this.hills < 0.15 && style === 'nl';
  }

  letter(i, j) {
    const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL, off = this.off(x, y, REACH);
    if (off >= REACH) return '';
    const z = this.corner(i, j), rough = noise(x, y, 150, 3);
    if (z > this.treeline) return rough > 0.55 ? 'r' : 'g';
    if (this.hills * 0.42 + (this.ditch ? -0.1 : 0.12) > noise(x, y, 110, 1)) return 'b';
    const f = chance(Math.floor(i / 4), Math.floor(j / 4), 2);
    return f < (this.hills > 0.6 ? 0.08 : 0.24) ? 'a' : f < 0.29 && this.hills > 0.3 ? 'u' : 'm';
  }

  // As high as the road near it, rolling away from it on both sides.
  corner(i, j) {
    if (this.route.flat || !this.hills) return -0.3;
    const k = key(i, j);
    let z = this.Zs.get(k);
    if (z !== undefined) return z;
    const x = i * CELL, y = j * CELL;
    let all = 0, up = Infinity, lo = -Infinity, near = Infinity;
    z = 0;
    for (const n of this.pieces(x, y, REACH + CELL)) {
      const p = this.sample(n), d = hyp(p.x - x, p.y - y), w = 1 / (d * d + 400) ** 1.5, e = Math.max(0, d - FLAT - 5);
      z += p.z * w; all += w; near = Math.min(near, d);
      up = Math.min(up, p.z - 0.4 + e * 0.6); lo = Math.max(lo, p.z - 0.4 - e * 0.8);
    }
    if (!all) return 0;
    const out = smooth(10, 140, near) * this.hills;
    z = Math.max(Math.min(up, Math.max(lo, z / all + out * ((noise(x, y, 260, 5) - 0.5) * 130 + (noise(x, y, 80, 6) - 0.5) * 24))), Math.min(up, lo));
    if (this.Zs.size > 20000) this.Zs.clear();
    this.Zs.set(k, z);
    return z;
  }

  // A farm in some of the fields, well off the road.
  houses(i, j) {
    const a = Math.floor(i / 4), b = Math.floor(j / 4);
    if ((i & 3) !== 1 || (j & 3) !== 2 || chance(a, b, 300) > 0.1 || !'ma'.includes(this.letter(i, j) || '-')) return NONE;
    const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
    if (this.off(x, y, 40) < 26) return NONE;
    return [{ x, y, l: 13, w: 8, turn: chance(a, b, 301) * 3, high: 7, kind: 'farm' },
      { x: x + 2, y: y + 14, l: 17, w: 9, turn: chance(a, b, 301) * 3, high: 6, kind: 'farm' }];
  }

  lines(i, j) {
    if (!this.ditch) return NONE;
    const out = [];
    for (const n of this.pieces((i + 0.5) * CELL, (j + 0.5) * CELL, CELL)) {
      const [p, q] = [this.sample(n), this.sample(n + 1)].map(s => [s.x + Math.cos(s.dir) * 5.5, s.y - Math.sin(s.dir) * 5.5]);
      if (this.off((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 9) > 5) out.push(['stream', 1.8, ...p, ...q]);
    }
    return out;
  }

  // A cycling node's post now and then, along a path.
  stood(i, j) {
    const out = [];
    if (this.owns[0][1] === 'p') for (const n of this.pieces((i + 0.5) * CELL, (j + 0.5) * CELL, CELL / 2)) {
      const p = this.sample(n), m = Math.round(p.d / 10);
      if (p.d % 10 || m % 10 !== 7) continue;
      const x = p.x + Math.cos(p.dir) * 2.9, y = p.y - Math.sin(p.dir) * 2.9;
      if (Math.floor(x / CELL) === i && Math.floor(y / CELL) === j) out.push({ what: 'post', x, y, z: p.z, r: 0.3, n: 10 + (m % 89) });
    }
    return out;
  }

  // As Mapped's: rolling hills, and behind mountains more of them.
  skyline() {
    const wave = (q, a, b) => 0.5 + 0.3 * Math.sin((q * a * 2 * Math.PI) / ROUND) + 0.2 * Math.sin((q * b * 2 * Math.PI) / ROUND + 2),
      round = f => Array.from({ length: ROUND }, (_, q) => f(q));
    return { near: round(q => this.hills * 0.09 * wave(q, 5, 13)), far: this.hills > 0.3
      ? round(q => 0.05 + this.hills * 0.16 * ((q & 1 ? 0.5 : 1) * (0.5 + chance(q >> 1, 5, 9) / 2))) : null, sea: null };
  }
}

// The open road, without a map: straight on north through the polder, for as
// long as one rides; and the home page's.
class Polder extends Made {
  constructor() {
    super({ lat: [52, 52], lon: [5, 5], ele: [0, 0], n: 2, step: 10, total: 10, gain: 0, flat: true, loop: false });
    this.place = d => ({ x: CELL / 2, y: d, z: 0, dir: 0 });
    this.total = Infinity;
    this.endless = true;
    // One sees more animals here than the region has.
    this.region = { ...this.region, herds: { ...this.region.herds, open: { cow: 0.4, sheep: 0.14, pig: 0.1, horse: 0.08 } } };
  }

  sample(n) { return { x: CELL / 2, y: n * 10, z: 0, dir: 0, d: n * 10 }; }

  pieces(x, y, r) { return Math.abs(x - CELL / 2) > r + 1 ? NONE : Array.from({ length: Math.floor((y + r) / 10) - Math.floor((y - r) / 10) + 1 },
    (_, k) => Math.floor((y - r) / 10) + k); }

  off(x, y, r = 99) { return Math.min(r, Math.abs(x - CELL / 2)); }

  letter(i, j) {
    if (Math.abs(i + 0.5) * CELL > 420) return '';
    const f = chance(Math.floor(i / 4), Math.floor(j / 4), 2);
    return i > -5 && i < 5 ? 'm' : f < 0.2 ? 'a' : f > 0.93 ? 'b' : 'm';
  }
}

// The land round a route: the map's where its road has it, else made; of the
// open road the polder.
export const open = route => (!route?.lat ? new Polder() : route.around?.v === V && route.around.n === route.n ? new Mapped(route, route.around) : new Made(route));
