// Our own road in the 3D world (scenery.js): the asphalt, its verges and
// banks, walls and rails, and the lines on it.
import { pattern } from '../lines.js';
import { PATH } from '../looks.js';
import { hintsOf, stretchesFrom, stretchesOn } from '../stretches.js';
import { ONE, isThrough, looksOf, sidesOf } from './classes.js';
import { CONCRETE_MAT, MAT, PAINT_MAT, runAt } from './land.js';
import { ALONG, EX, LAID, OVER_SELF, ROAD_STEP } from './levels.js';
import { placer } from './line.js';
import { cellKey, hex, wrap } from './maths.js';
import { LEVEL } from './mesh.js';
import { roadside } from './roadside.js';
import { LAST, OUT } from './sides.js';
import { BLUE, drawTrack, ontoTrack } from './track.js';

const FAR_CUT = 40, FAR_STRAY = 0.4; // m: how long a piece of the road is far off, at most, and how far it may stray from its line
const TIGHT = 1.2, ACROSS = 30; // rad that it turns within 15 m either way, to be a hairpin; m along it from a place to the one across, at most
const AVENUE = 80; // m: how long one side of an avenue is, at least; and a gap in it, for a street across, at most
export const LINE = 0.12;
const PAINTED = 0.004; // m: how wide a line is, and how thick it lies on the road

// A line of paint as looks.js has it, in numbers: at: from where to where it lies, m right of the middle.
const marksOf = l => ({ ...l, c: hex(l.c), at: l.double ? [[-0.17, -0.07], [0.07, 0.17]] : [[-0.06, 0.06]] });

// How steeply the road's surface falls to the right, off m right of its middle, as drawn.
const riseSlope = (p, off) => (off === 0 ? 0 : p.fall[off > 0 ? 1 : 0] * Math.sign(off) * EX);

const APART = 40; // samples from one of our roads to the next, that lie on their ends: more than anything looks along one
// Our road, sampled, and how to find the nearest of it. Of more than one (scenery.js's rides) one after another, with APART samples between
// that are of neither (between). p.d: m along all of it; p.m and p.no: m along its own road and its number on that, by which chance goes.
export function sampleRoad(W) {
  const { world, rides, piece, near, S, C } = W;
  // The road every ROAD_STEP m: where, how high, which way, what kind.
  const road = [], ends = new Map(), parts = [], stretches = [], laid = rides.map(({ route, own, from = 0, to = route.total, seed = 0 }) => {
    const there = placer(route, world.lat0, world.lon0), on = stretchesOn(route), look = looksOf({ own }, route, S, on), last = Math.min(to, route.total - 1e-6);
    // And one at its very end, so a lap's road runs on into its start.
    const ds = [];
    for (let d = from; d <= to + 1e-6; d += ROAD_STEP) ds.push(d);
    if (ds.at(-1) < to - 0.05) ds.push(to);
    return { all: ds.map((d, i) => ({ d, m: d + seed, no: (from + seed) / ROAD_STEP + i, ...there(Math.min(d, last)), ...look(d) })), there, on, last };
  });
  if (laid.length > 1) trim(laid);
  for (const { all, there, on, last } of laid) if (all.length > 1) {
    const put = (p, d) => road.push({ ...p, d });
    if (road.length) {
      for (let i = 0, p = road.at(-1); i < APART / 2; i++) put(p, road.length * ROAD_STEP);
      for (let i = 0; i < APART / 2; i++) put(all[0], road.length * ROAD_STEP);
    }
    const n = road.length, [{ d: from }] = all, by = n * ROAD_STEP - from;
    for (const p of all) road.push(by ? { ...p, d: p.d + by } : p);
    ends.set(n, -1).set(road.length - 1, 1);
    parts.push({ n, to: road.length - 1, place: d => there(Math.max(from, Math.min(d - by, last))) });
    for (const [a, b, has] of on) stretches.push([a + by, b + by, has]);
  }
  const between = new Uint8Array(road.length).fill(1);
  for (const { n, to } of parts) between.fill(0, n, to + 1);
  const route = (W.route ||= { loop: false, total: road.at(-1).d });
  const place = route.n ? laid[0].there : d => parts.findLast(({ n }, i) => !i || d >= (n - APART / 2) * ROAD_STEP).place(d);
  // The road's samples in buckets of 25 m, to find the nearest quickly.
  const BUCKET = 25;
  const buckets = new Map();
  road.forEach((p, n) => {
    const key = cellKey(Math.floor(p.x / BUCKET), Math.floor(p.y / BUCKET));
    if (!between[n]) (buckets.get(key) || buckets.set(key, []).get(key)).push(n);
  });
  // Each sample of the road within R m of (x, y).
  const around = (x, y, R, fn) => {
    const r = Math.ceil(R / BUCKET), bx = Math.floor(x / BUCKET), by = Math.floor(y / BUCKET);
    for (let i = bx - r; i <= bx + r; i++) for (let j = by - r; j <= by + r; j++) for (const n of buckets.get(cellKey(i, j)) || []) fn(road[n], n);
  };
  // Ridden again it is the same road: of the class, and as wide, as the first time.
  for (const p of road) {
    let first = null;
    around(p.x, p.y, 2, o => {
      if (o.d >= p.d - 40 || o.has.track !== p.has.track) return;
      if (Math.abs(o.z - p.z) < OVER_SELF && Math.abs(Math.cos(o.dir - p.dir)) > 0.97 && Math.hypot(o.x - p.x, o.y - p.y) < 2) first ||= o;
    });
    if (first) Object.assign(p, { k: first.k, q: first.q });
  }
  // What a road of class k has there, that looks as q says, by what stretches.js says of it (own): its lines, its country's where that says
  // nothing, and its rail. No road but one that is driven through has another's, and none of setts, gravel or earth has any.
  const has = new Map(), marks = (l, c) => l && { in: C.edgeIn, side: 0, ...marksOf({ c, ...l }) };
  const rail = C.rail === 'wall' ? { of: 'wall' } : { of: C.tubes ? 'tubes' : 'beam', c: C.rail };
  const dress = (k, { mid, edge, mat }, own) => {
    if (!has.has(own)) has.set(own, new Map());
    const at = has.get(own), bare = mat !== 'asphalt', path = mid === 'path', through = isThrough(k), lesser = k === 'tertiary' && C.lesser;
    const key = `${mid} ${edge} ${bare} ${through} ${!!lesser}`;
    if (!at.has(key)) {
      if (lesser) own = { ...lesser, ...own };
      const line = bare || (own.mid === null && (path || through)) ? null : path ? PATH : (through && own.mid) || (mid && C.mid);
      const by = bare ? null : through && own.edge !== undefined ? own.edge : edge && {};
      at.set(key, { rail, ...own, red: through && own.red, mid: marks(line, C.mid.c), edge: marks(by, C.edge) });
    }
    return at.get(key);
  };
  // Where it is one side of an avenue, for AVENUE m or more, that (classes.js's ONE) under what stretches.js says of it.
  const oneSide = sidesOf(world), ones = new Map(), oneOf = own => ones.get(own) || ones.set(own, { ...ONE, ...own }).get(own);
  for (let a = 0, on = road.map((p, n) => !between[n] && isThrough(p.k) && oneSide(p.x, p.y, p.dir)); a < road.length; a++) {
    let b = a, last = a;
    if (on[a]) while (b < road.length && (b - last) * ROAD_STEP < AVENUE) { if (on[b]) last = b; b++; }
    if ((last - a) * ROAD_STEP >= AVENUE) for (let n = a; n <= last; n++) road[n].has = oneOf(road[n].has);
    a = last;
  }
  for (const p of road) Object.assign(p, { own: p.has, has: dress(p.k, p.q, p.has) });
  // And by the line of any road, as who goes along it has them: [[from, to, what stretches.js says]] in m along it, all of it;
  // but what it says of a velodrome's track is of ours alone, not of the paths round that.
  const stretchesBy = stretchesFrom(world.lat0, world.lon0), NONE = {}, hintsAlong = pts => {
    // One side of an avenue all along, or most of it.
    const one = [0.2, 0.4, 0.6, 0.8].filter(t => {
      const i = Math.ceil(t * (pts.length - 1)), [[x, y], [u, v]] = [pts[i - 1], pts[i]];
      return oneSide((x + u) / 2, (y + v) / 2, Math.atan2(u - x, v - y));
    }).length > 2;
    const on = stretchesBy(pts).filter(([, , own]) => !own.track), hints = on.length ? hintsOf(on) : () => NONE;
    const cuts = [...new Set([0, Infinity, ...on.flatMap(([a, b]) => [a, b])])].sort((a, b) => a - b);
    return cuts.slice(1).map((to, i) => [cuts[i], to, one ? oneOf(hints(cuts[i])) : hints(cuts[i])]);
  };
  // The way it faces there, up its slope as drawn (EX), and which way is right of it: (ca, -sa).
  road.forEach((p, n) => {
    const a = road[Math.max(0, n - 1)], b = road[Math.min(road.length - 1, n + 1)], g = ((b.z - a.z) * EX) / Math.max(1, b.d - a.d);
    p.up = [-g * Math.sin(p.dir), -g * Math.cos(p.dir), 1];
    p.ca = Math.cos(p.dir);
    p.sa = Math.sin(p.dir);
  });
  // The nearest within R m, {d: m, n: its number, -1 where there is none}: in the buckets round it, further and further out: what lies
  // k buckets off is k - 1 of them away or more.
  const nearRoad = (x, y, R) => {
    const r = Math.ceil(R / BUCKET), bx = Math.floor(x / BUCKET), by = Math.floor(y / BUCKET);
    let best = Infinity, at2 = -1;
    for (let k = 0; k <= r && best > (k - 1) * BUCKET; k++) for (let i = bx - k; i <= bx + k; i++) for (let j = by - k; j <= by + k; j += k && Math.abs(i - bx) < k ? 2 * k : 1) {
      const all = buckets.get(cellKey(i, j));
      if (all) for (const n of all) { const u = road[n].x - x, v = road[n].y - y, d = Math.sqrt(u * u + v * v); if (d < best) { best = d; at2 = n; } }
    }
    return best <= R ? { d: best, n: at2 } : { d: Infinity, n: -1 };
  };
  // Of a piece of a world, what of it lies beyond its ground: not its to draw.
  const beyond = p => piece && !near.inside(p.x, p.y);
  // Whether it runs on into itself: a lap that ends the way it came is no ring, there the road has an end.
  const ring = route.loop && Math.abs(wrap(road[0].dir - road.at(-1).dir)) < 1.6;
  // How far (x, y) lies beyond an end of the road, if n is the sample at that end, m; else 0.
  const past = (n, x, y) => {
    const s = !ring && ends.get(n), p = road[n];
    return s ? Math.max(0, s * ((x - p.x) * p.sa + (y - p.y) * p.ca)) : 0;
  };
  Object.assign(W, { road, between, parts, place, BUCKET, around, nearRoad, ring, past, beyond, stretches, dress, hintsAlong });
}

// Of our roads, [{ all: samples }], each that ends on another begins CLEAR m beside that one's asphalt: from there on it is as the map's other roads
// are (ways.js). The narrowest first, so that of two on one line the wider stays. Not beside one it goes on in, end to end, as where it was cut
// between two lands (explore.js's join): they are one road.
const CLEAR = 1;
function trim(laid) {
  const SQUARE = 16, by = new Map(), key = (x, y) => cellKey(Math.floor(x / SQUARE), Math.floor(y / SQUARE));
  for (const l of laid) for (const p of l.all) { const k = key(p.x, p.y); (by.get(k) || by.set(k, []).get(k)).push([p, l]); }
  const tips = laid.flatMap(l => (l.all.length ? [[l, l.all[0], Math.PI], [l, l.all.at(-1), 0]] : [])).map(([l, p, turn]) => ({ l, p, out: p.dir + turn }));
  const next = tips.map(({ l, p, out }) => tips.find(t => t.l !== l && Math.hypot(t.p.x - p.x, t.p.y - p.y) < 0.5 && Math.cos(t.out - out) < -0.9)?.l);
  const on = (p, l, but) => {
    for (const i of [-SQUARE, 0, SQUARE]) for (const j of [-SQUARE, 0, SQUARE]) for (const [q, o] of by.get(key(p.x + i, p.y + j)) || []) {
      if (o !== l && o !== but && !q.out && Math.abs(q.z - p.z) < OVER_SELF && Math.hypot(q.x - p.x, q.y - p.y) < q.q.w / 2 + CLEAR) return true;
    }
    return false;
  };
  for (const l of [...laid].sort((a, b) => a.all[0].q.w - b.all[0].q.w)) {
    let { all } = l;
    const [first, last] = [0, 1].map(k => next[tips.findIndex(t => t.l === l) + k]);
    while (all.length && on(all[0], l, first)) { all[0].out = true; all = all.slice(1); }
    while (all.length && on(all.at(-1), l, last)) { all.at(-1).out = true; all = all.slice(0, -1); }
    l.all = all;
  }
}

// Round a hairpin tighter than the road is wide its cross-sections would run through each other on the inside: there each goes no
// further than halfway to the stretch across from it, reach [left, right] m from the middle (elsewhere half its width), and to
// the height halfway to that one's (rise: m over its own), so that the asphalt is one surface. Where it is not that tight,
// gap: m from its edge to where that stretch's asphalt begins.
export function foldRoad({ road, route, place, beyond }) {
  const halves = [], halfway = k => (halves[k] ||= { ...place(k / 2), half: road[Math.round(k / 2 / ROAD_STEP)].q.w / 2 }); // k half metres along it
  road.forEach((p, n) => {
    p.reach = [p.q.w / 2, p.q.w / 2];
    p.rise = [0, 0];
    p.gap = [Infinity, Infinity];
    if (beyond(p)) return;
    const dir = k => road[Math.min(road.length - 1, Math.max(0, k))].dir, bend = wrap(dir(n + 6) - p.dir) + wrap(p.dir - dir(n - 6));
    if (Math.abs(bend) < TIGHT) return;
    const e = bend > 0 ? 1 : 0, s = e ? 1 : -1, hw = p.q.w / 2, line = [];
    for (let k = Math.ceil(Math.max(0, p.d - ACROSS) * 2); k / 2 <= Math.min(route.total - 1e-6, p.d + ACROSS); k++) line.push(halfway(k));
    for (let m = 0.5; m < hw + OUT; m += 0.1) {
      const x = p.x + p.ca * s * m, y = p.y - p.sa * s * m;
      let least = Infinity, z = null;
      for (const q of line) { const u = q.x - x, v = q.y - y, d = u * u + v * v; if (d < least && d < (Math.min(m, q.half) - 0.03) ** 2) { least = d; z = q.z; } }
      if (z === null) continue;
      if (m < hw) p.reach[e] = m;
      p.rise[e] = (z - p.z) / 2;
      p.gap[e] = Math.max(0, m - hw);
      return;
    }
  });
}

// The lines across our road, and where it runs over itself.
export function planMarks(W) {
  const { world, route, detail, beyond, lines, ours, S, near, road, between, around, nearRoad, deck, ring } = W;
  const verge = hex(S.verge);
  // Where a zebra crosses it (drawn with the things, below), or one of
  // lines: the line down the middle stops 2.5 m either side. zebra[n]: one
  // at sample n.
  const zebra = new Uint8Array(road.length), zebras = [];
  for (const [kind, x, y] of detail > 0 ? world.points || [] : []) {
    const hit = kind === 'crossing' && near.inside(x, y) ? nearRoad(x, y, 30) : { n: -1 }, p = road[hit.n];
    if (p && hit.d <= p.q.w / 2 && p.q.w >= 5 && !deck[hit.n]) { zebra[hit.n] = 1; zebras.push(p.d); }
  }
  const sampleAt = d => Math.min(road.length - 2, Math.max(0, Math.floor(d / ROAD_STEP))); // the one at d, or just before it
  // At the ends of a road that is no loop, whole on it.
  const onIt = d => (route.loop ? d : Math.min(route.total - 1.3, Math.max(1.3, d)));
  const painted = lines.filter(l => ours(l.at)).map(l => ({ ...l, at: onIt(l.at), n: sampleAt(onIt(l.at)) }));
  for (const { at, n } of painted) { zebra[n] = zebra[n + 1] = 1; zebras.push(at, ...(at < 3 && route.loop ? [route.total] : [])); }
  // Where the road has been ridden before, more than 40 m back (out and
  // back, or a lap's end on its start), up to within(it) m beside that: it is there already, drawn once,
  // but where so much of a narrow one lies beside it.
  const before = (A, r, within) => {
    let hit = false;
    around(A.x, A.y, r, p => {
      const back = A.d - p.d, dx = A.x - p.x, dy = A.y - p.y;
      hit ||= back > 40 && p.has.track === A.has.track && !(ring && route.total - back < 40) && Math.abs(p.z - A.z) < OVER_SELF
        && Math.abs(dx * p.ca - dy * p.sa) < within(p) && Math.abs(dx * p.sa + dy * p.ca) < ROAD_STEP * 0.6;
    });
    return hit;
  };
  const twice = road.map((A, n) => !!between[n] || before(A, 2, p => Math.min(1, p.q.w / 4)));
  for (const { n, off } of ontoTrack(W)) if (off < 0) twice[n] = true; // there the track has it
  // And where it lies on that road, off its middle (a lap that joins it, or
  // leaves it, at an angle): only its surface is drawn, a hand under that
  // road; the lines, the verges and what stands along it are that road's.
  // Else where laps part, the edge lines of both cross over each other.
  const closes = [], onRoad = road.map((A, n) => twice[n] || beyond(A) || before(A, 8, p => p.q.w / 2));
  // A velodrome's track, which closes on itself, goes on over its own beginning by a sample, so that nothing is open between.
  road.forEach((p, n) => { if (p.has.track && twice[n] && road[n - 1]?.has.track && !onRoad[n - 1]) closes.push(n); });
  for (const n of closes) twice[n] = onRoad[n] = false;
  Object.assign(W, { verge, zebra, zebras, painted, twice, onRoad, closes });
}

// Where on it a place `off` m right of its middle lies, inside a hairpin as far in as its surface goes there (sampleRoad's reach).
const onIt = (p, off) => (off * p.reach[off > 0 ? 1 : 0]) / (p.q.w / 2);
// A red lane, and the broken line along it.
export const RED = '#93705f', LANE = { c: hex('#c8c8c0'), dash: [1, 3] }, laneOf = q => Math.min(1.5, q.w * 0.27);
// How the road's surface is drawn across: straight between these points, m right of its middle; the outer ones of a red lane.
const crossOf = (p, detail) => {
  const w = p.q.w / 2;
  if (p.has.track) return [-w, BLUE.w - w, 0, w - BLUE.w, w];
  const l = p.has.red ? w - laneOf(p.q) : detail && w > 1.2 ? w - 0.45 : 0;
  return (l ? [-w, -l, 0, l, w] : [-w, 0, w]).map(off => onIt(p, off));
};
const like = (p, q) => p.has === q.has && ['w', 'colour', 'mat', 'edge', 'mid'].every(k => p.q[k] === q.q[k]);

// In how many pieces the road goes from one sample to another, by how much it turns there.
const KINK = 0.11, FINE = 0.05; // of a velodrome's track, by its lines
export const bendsIn = (p, q, detail) => Math.min(detail ? 5 : 2, Math.ceil(Math.abs(wrap(q.dir - p.dir)) / (p.has.track ? FINE : KINK)));

// The stops along it at which its cross-section is drawn: every 2.5 m in a
// bend, and more in a sharp one (KINK), further apart where it runs straight
// and even and its sides do, as long as no point between strays more than
// STRAY; at each LAID m, where what it is laid of begins anew; on either side
// of a zebra, where it comes onto a road drawn before, where a junction's
// mouth begins or ends, or another road lies by its side. A stop: {i, its
// number; n, the sample it is at or after; p, that sample, or one like it
// between two; o, its two sides (sides.js)}.
export function cutRoad(W) {
  const { detail, route, road, place, onRoad, zebra, mouth, bare, beside, rails, surface, deck, rimAt } = W, STRAY = 0.05, every = Math.round(LAID / ROAD_STEP);
  const across = (p, off) => [p.x + p.ca * off, p.y - p.sa * off];
  Object.assign(W, { across });
  const side = roadside(W), points = [...Array(LAST).keys()];
  const busy = Uint8Array.from(beside, sides => (sides.some(o => o?.low) ? 1 : 0));
  const stray = (a, c, p) => {
    const t = (p.d - a.d) / (c.d - a.d), dx = c.x - a.x, dy = c.y - a.y, l = Math.hypot(dx, dy) || 1;
    return Math.max(Math.abs(((p.x - a.x) * dy - (p.y - a.y) * dx) / l), Math.abs(a.z + (c.z - a.z) * t - p.z) * 2, Math.abs(wrap(c.dir - p.dir)) * 1.5);
  };
  // Whether the sides at n are as they would be drawn from a to c.
  const even = (n, a, c) => [0, 1].every(e => {
    const [o, p, q] = [n, a, c].map(k => beside[k][e]), t = (n - a) / (c - a);
    if (!o || !p || !q) return !o === !p && !p === !q;
    // The edge of a deck too.
    if (o.deck) {
      const [f, g, h] = [n, a, c].map(k => rimAt(k, o.s));
      if (Math.hypot(g[0] + (h[0] - g[0]) * t - f[0], g[1] + (h[1] - g[1]) * t - f[1]) > 0.12) return false;
    }
    if (o.toe || p.toe || q.toe || ['deck', 'face', 'of'].some(k => o[k] !== p[k] || p[k] !== q[k]) || (rails[e][a] > 0) !== (rails[e][c] > 0)) return false;
    if (side.kerbed(p) !== side.kerbed(q) || side.kerbed(p) !== side.kerbed(o)) return false;
    return points.every(j => Math.abs(p.Z[j] + (q.Z[j] - p.Z[j]) * t - o.Z[j]) < 0.08 + 0.04 * o.E[j]
      && Math.abs(p.E[j] + (q.E[j] - p.E[j]) * t - o.E[j]) < 0.15 + 0.12 * o.E[j]);
  });
  const none = n => !zebra[n] && !busy[n], cuts = fits => {
    const keep = [0];
    for (let a = 0, b = 1; b < road.length - 1; b++) if (!fits(a, b, b + 1)) { keep.push(b); a = b; }
    return [...keep, road.length - 1];
  };
  const all = (a, c, fits) => { for (let i = a + 1; i < c; i++) if (!fits(i)) return false; return true; }, flags = [onRoad, bare, ...mouth];
  const keep = cuts((a, b, c) => road[b].no % every !== 0 && like(road[a], road[c]) && none(a) && none(b - 1) && none(b) && none(c) && flags.every(f => f[c] === f[a])
    && all(a, c, i => stray(road[a], road[c], road[i]) < STRAY && (onRoad[a] || even(i, a, c))));
  // The few of the road as it is far off (levels.js's KINDS): samples.
  const other = (o, q) => !o !== !q || (o && (o.deck !== q.deck || o.face !== q.face));
  const farCuts = cuts((a, b, c) => c - a <= FAR_CUT / ROAD_STEP && like(road[a], road[c]) && onRoad[a] === onRoad[c] && bare[a] === bare[c]
    && !beside[a].some((o, e) => other(o, beside[c][e])) && all(a, c, i => stray(road[a], road[c], road[i]) < FAR_STRAY));
  // The stops, with those between two samples in a sharp bend.
  const stops = [], stop = (n, p, o) => stops.push({ i: stops.length, n, p, o }), mix = (a, b, t) => a + (b - a) * t;
  const between = (a, c, t) => {
    const A = road[a], C = road[c], d = mix(A.d, C.d, t), { x, y, dir } = place(Math.min(d, route.total - 1e-6));
    const p = { ...A, d, m: mix(A.m, C.m, t), x, y, z: mix(A.z, C.z, t), dir, ca: Math.cos(dir), sa: Math.sin(dir), up: A.up.map((v, i) => mix(v, C.up[i], t)),
      fall: A.fall.map((v, i) => mix(v, C.fall[i], t)), reach: A.reach.map((v, i) => mix(v, C.reach[i], t)) };
    const o = [0, 1].map(e => {
      const [u, v] = [beside[a][e], beside[c][e]];
      if (!u || !v || u.deck || v.deck) return u && { ...u, z: surface(p, u.s * p.q.w / 2) };
      const all2 = k => u[k].map((q, i) => mix(q, v[k][i], t));
      const of = { h: mix(u.h, v.h, t), own: mix(u.own, v.own, t), out: mix(u.out, v.out, t), E: all2('E'), Z: all2('Z'),
        of: u.of || v.of, toe: u.toe && v.toe && [u.toe[0], mix(u.toe[1], v.toe[1], t)], low: u.low & v.low, seam: u.seam || v.seam };
      return side.placed({ ...u, ...of }, p);
    });
    return [p, o];
  };
  for (let k = 0; k < keep.length; k++) {
    const a = keep[k], c = keep[k + 1];
    stop(a, road[a], beside[a]);
    const many = c === undefined || c - a > 2 || road[a].q.w !== road[c].q.w ? 0 : bendsIn(road[a], road[c], detail);
    for (let i = 1; i < many; i++) stop(a, ...between(a, c, i / many));
  }
  // The road as it is drawn, d m along and off m right of its middle: [x, y, z], flat from one stop to the next.
  const from = new Int32Array(road.length);
  for (const { i, n } of stops) if (!from[n]) from[n] = i;
  for (let n = 1; n < from.length; n++) from[n] ||= from[n - 1];
  const topOf = (p, off) => {
    const c = crossOf(p, detail), i = Math.min(c.length - 2, Math.max(0, c.findIndex(v => v > off) - 1)), [z0, z1] = [surface(p, c[i]), surface(p, c[i + 1])];
    return z0 + ((z1 - z0) * (off - c[i])) / (c[i + 1] - c[i]);
  };
  const onTop = (d, off) => {
    let i = Math.min(stops.length - 2, from[Math.min(road.length - 1, Math.max(0, Math.floor(d / ROAD_STEP + 1e-6)))]);
    while (i < stops.length - 2 && stops[i + 1].p.d <= d) i++;
    const [A, B] = [stops[i].p, stops[i + 1].p], t = Math.min(1, Math.max(0, (d - A.d) / (B.d - A.d))), a = [...across(A, off), topOf(A, off)];
    return [...across(B, off), topOf(B, off)].map((v, k) => mix(a[k], v, t));
  };
  // How far along the road's cross-sections are between d0 and d1, both included.
  const cutsAt = (d0, d1) => {
    const i = from[Math.max(0, Math.floor(d0 / ROAD_STEP))];
    return [d0, ...stops.slice(i, i + 40).map(s => s.p.d).filter(d => d > d0 + 0.01 && d < d1 - 0.01), d1];
  };
  Object.assign(W, { stops, farCuts, side, topOf, onTop, cutsAt });
}

// Our road: its asphalt and its sides, as one ground, its lines that run on,
// and the edge of its deck.
export function drawRoad(W) {
  const {
    phase, ours, road, stops, farCuts, side, across, surface, deck, wideAt, rimAt, openAt, carsAt, blockAt, meshOf, grow, twice, onRoad, mouth, bare, beside,
    rails, detail, S, railing,
  } = W;
  phase('road');
  const CONCRETE = hex('#bdbab2'), DECK = hex('#a9a7a0'), TAR = hex(S.road), RAIL = hex('#9aa3a8'), lane = hex(RED);
  // The corners a block has already, by what they are, so that what lies side by side shares them: anew for each block.
  let shared = new Map(), last = null;
  for (let i = 0; i + 1 < stops.length; i++) {
    const [P, Q] = [stops[i], stops[i + 1]], A = P.p, B = Q.p, a = P.n, c = Math.min(road.length - 1, Q.p === road[Q.n] ? Q.n : Q.n + 1);
    if ((twice[a] && twice[c]) || !ours(A.d)) continue;
    const b = blockAt((A.x + B.x) / 2, (A.y + B.y) / 2), under = onRoad[a] && onRoad[c], m = meshOf(b, 'close');
    if (b !== last) { shared = new Map(); last = b; }
    const put = (mesh, [x, y, z], ...more) => { grow(b, x, y, z); return mesh.v(x, y, z, ...more); };
    // The asphalt, round from side to side, a little under a road ridden
    // before that it lies on. Its corners know where they lie on it (Mesh.v's laid).
    const from = Math.floor(A.m / LAID + 1e-6) * LAID, tar = hex(B.q.colour), mat = MAT[B.q.mat];
    const track = A.has.track === B.has.track && A.has.track, edge = track ? BLUE.c : lane, top = ({ i: k, p, o: sides }, red) => crossOf(p, detail).map((off, j, all) => {
      const o = (j === 0 || j === all.length - 1) && !under ? sides[off > 0 ? 1 : 0] : null, at = o ? off + o.s * o.out : off, slope = riseSlope(p, off);
      const key = k * 8192 + 512 + j * 16 + (p === B ? (p.m - from >= LAID - 1e-6 ? 1 : 0) : like(A, B) ? 0 : 2) + (red ? 4 : 0);
      if (!shared.has(key)) {
        const way = [p.up[0] + slope * p.ca, p.up[1] - slope * p.sa, 1], open = !o || o.deck || o.open ? 1 : 0.86;
        shared.set(key, put(m, [...across(p, at), surface(p, off) - (under ? 0.05 : 0)], way, red ? edge : tar, mat, open, 0.5 + at / 16, (p.m - from) / ALONG, 4));
      }
      return shared.get(key);
    });
    // Not where another road has the way: there ours is paved as the others are (ways.js).
    const none = bare[a] || bare[c], [ta, tb] = none ? [[], []] : [top(P), top(Q)];
    const lanes = !none && ((B.has.red && A.has.red && !under) || track) ? [top(P, true), top(Q, true)] : null;
    if (ta.length === tb.length) for (let j = 0; j + 1 < ta.length; j++) {
      const [a2, b2] = lanes && (track ? j === (track < 0 ? 0 : ta.length - 2) : j === 0 || j + 2 === ta.length) ? lanes : [ta, tb];
      m.quad(a2[j], a2[j + 1], b2[j + 1], b2[j]);
    }
    else m.quad(ta[0], ta.at(-1), tb.at(-1), tb[0]);
    if (under) continue;
    side.strips(P, Q, b, shared);
    const open = e => mouth[e][a] || mouth[e][c]; // where another road leaves ours
    // On a bridge, or over water, the deck's verge and a parapet of
    // concrete each side, at the deck's outer edge; where other roads of the
    // bridge lie beside ours, the deck between, a hand lower, and before the cars a barrier.
    for (const e of [-1, 1]) {
      const o = P.o[e > 0 ? 1 : 0], q = Q.o[e > 0 ? 1 : 0], off = open(e > 0 ? 1 : 0);
      if (!(o?.deck || q?.deck)) continue;
      const wa = A.q.w / 2, wb = B.q.w / 2, aside = (k, both) => [A.ca * k, -A.sa * k, 0, both];
      // From line [at A, at B] to line, each a place [x, y] and how high over the road.
      const wall = ([a0, b0], [a1, b1], z0, z1, way, col = CONCRETE, mat = CONCRETE_MAT) => m.quad(...[[A, a0, z0], [A, a1, z1], [B, b1, z1], [B, b0, z0]]
        .map(([p, at, z]) => put(m, [...at, p.z + z], way, col, mat, 1, ...(mat === MAT.asphalt ? [] : [1, runAt(p.m)]))));
      const verge = [across(A, e * (wa + 0.45)), across(B, e * (wb + 0.45))];
      if (!off || wideAt(a, e)) wall([across(A, e * wa), across(B, e * wb)], verge, 0, 0, LEVEL, DECK);
      // Over itself it has an arch with a parapet (bridges.js).
      if (!o?.deck || !q?.deck || deck[a] === 2) continue;
      const wide = wideAt(a, e) || wideAt(c, e), rim = more => [rimAt(a, e, more), rimAt(c, e, more)];
      if (off && !wide) continue;
      // Of concrete all the way up, or a kerb under a railing (bridges.js); neither where a road comes onto it.
      const up = openAt(a, c, e) ? -0.1 : railing(a) ? 0.24 : 1.05, [w0, w1] = [rim(-0.15), rim(0.05)];
      wall(w0, w0, -0.22, up, aside(-e));
      wall(w0, w1, up, up, LEVEL);
      wall(w1, w1, up, -1.1, aside(e));
      if (!wide) continue;
      wall(verge, verge, -0.22, 0, aside(e, 1), DECK);
      wall(verge, w0, -0.22, -0.22, LEVEL, TAR, MAT.asphalt); // what no road of it lies on
      const cars = [carsAt(a, e), carsAt(c, e)];
      if (off || !cars[0] || !cars[1] || Math.hypot(cars[1][0] - cars[0][0], cars[1][1] - cars[0][1]) > 1.3 * (B.d - A.d)) continue;
      const over = cars.map(([x, y]) => [x + A.ca * e * 0.12, y - A.sa * e * 0.12]);
      wall(cars, cars, -0.22, 0.75, aside(e, 1), RAIL);
      wall(cars, over, 0.75, 0.75, LEVEL, RAIL);
    }
    // And the deck from below.
    if (deck[a] === 1 && deck[c] === 1) {
      m.quad(...[[A, a, -1], [B, c, -1], [B, c, 1], [A, a, 1]].map(([p, n, e]) => put(m, [...rimAt(n, e, 0.05), p.z - 1.1], [0, 0, -1], CONCRETE, CONCRETE_MAT, 0.6)));
    }
  }
  // The road far off: flat, with its sides plain, its rails a strip, and its deck's edges.
  for (let n = 0; n + 1 < farCuts.length; n++) {
    const a = farCuts[n], c = farCuts[n + 1], A = road[a], B = road[c], b = blockAt((A.x + B.x) / 2, (A.y + B.y) / 2), m = meshOf(b, 'plain');
    if ((twice[a] && twice[c]) || !ours(A.d)) continue;
    // From m right of the middle to m right of it, at A and at B; or to a place there.
    const flat = (o0, o1, p0, p1, z0, z1, way, col, mat = 0) => m.quad(...[[A, o0, z0], [A, o1, z1], [B, p1, z1], [B, p0, z0]].map(([p, off, up]) => {
      const there = typeof off !== 'number', [x, y] = there ? off : across(p, off), z = (there ? p.z : surface(p, Math.sign(off) * Math.min(Math.abs(off), p.q.w / 2))) + up;
      grow(b, x, y, z);
      return m.v(x, y, z, way || p.up, col, mat);
    }));
    const wa = A.q.w / 2, wb = B.q.w / 2, dz = onRoad[a] && onRoad[c] ? -0.05 : 0, { rail } = A.has, wall = !rail.c, la = A.has.red && !dz ? laneOf(A.q) : 0;
    if (!bare[a] && !bare[c]) flat(la - wa, wa - la, la - wb, wb - la, dz, dz, null, hex(B.q.colour), MAT[B.q.mat]);
    if (la && !bare[a] && !bare[c]) for (const s of [-1, 1]) {
      flat(s > 0 ? wa - la : -wa, s > 0 ? wa : la - wa, s > 0 ? wb - la : -wb, s > 0 ? wb : la - wb, 0, 0, null, lane, MAT.asphalt);
    }
    const track = A.has.track === B.has.track && !dz && A.has.track;
    if (track) { const [i, o] = [track * wa, track * (wa - BLUE.w)].sort((u, v) => u - v); flat(i, o, i, o, 0.02, 0.02, null, BLUE.c, MAT.asphalt); }
    if (dz) continue;
    side.plain(a, c, b);
    for (const e of [0, 1]) {
      const s = e ? 1 : -1, decked = beside[a][e]?.deck && beside[c][e]?.deck, out = [A.ca * s, -A.sa * s, 0, 1];
      if (deck[a] === 2 || (!decked && !(rails[e][a] && rails[e][c]))) continue;
      // Of a deck its far edge; the deck to there under the roads beside ours on it, well clear of them.
      const [fa, fb] = decked ? [rimAt(a, s), rimAt(c, s)] : [s * (wa + 0.6), s * (wb + 0.6)];
      if (decked) flat(s * wa, fa, s * wb, fb, -0.3, -0.3, null, DECK);
      flat(fa, fa, fb, fb, decked || wall ? -1.1 : 0.45, decked ? (railing(a) ? 0.24 : 1.05) : 0.75, out, decked ? CONCRETE : hex(wall ? S.stone : rail.c));
    }
  }
  // How the side of the road lies in its first metres, for who stands or
  // grows there: drop, how far up or down it goes there, and o1, m from the
  // middle of the road, up to where it does.
  const bankOf = (n, e) => {
    const o = beside[n][e > 0 ? 1 : 0], hw = road[n].q.w / 2;
    if (!o || o.deck) return { drop: 1.1, o1: hw + 0.5 };
    let drop = 0, o1 = hw + 0.45;
    for (let j = 1; j < LAST && o.E[j - 1] < 2.6; j++) if (Math.abs(o.Z[j] - o.z) > Math.max(0.7, drop)) { drop = Math.abs(o.Z[j] - o.z); o1 = hw + o.E[j]; }
    return { drop, o1 };
  };
  Object.assign(W, { CONCRETE, bankOf });
}

// The lines across the road, and how those along it lie on it (ways.js).
export function drawLines(W) {
  const { road, parts, place, around, blockAt, meshOf, grow, painted, onRoad, bare, onTop, cutsAt } = W;
  // Where on ours (x, y) lies, z high: [m along it, m right of its middle], by the sample nearest of those that are drawn, or null.
  const onOurs = (x, y, z) => {
    let best = 6, by = null;
    around(x, y, 6, (p, n) => {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < best && !onRoad[n] && Math.abs(p.z - z) < OVER_SELF / 2) { best = d; by = p; }
    });
    return by && [by.d + (x - by.x) * by.sa + (y - by.y) * by.ca, (x - by.x) * by.ca - (y - by.y) * by.sa, by];
  };
  // A piece of a line, [[x, y] × 4] from its left edge round, about z high, on our strip: in as many as that has pieces there, so that it lies on
  // it. False where our strip is not under it.
  W.onStrip = (quad, col, z) => {
    const ends = [[0, 1], [3, 2]].map(([l, r]) => onOurs((quad[l][0] + quad[r][0]) / 2, (quad[l][1] + quad[r][1]) / 2, z));
    const wide = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]) / 2;
    if (!ends[0] || !ends[1]) return false;
    const [[d0, o0, p], [d1, o1]] = ends[0][0] < ends[1][0] ? ends : ends.reverse(), i = Math.floor((d0 + d1) / 2 / ROAD_STEP);
    if (!road[i + 1] || bare[i] || bare[i + 1] || Math.abs(d1 - d0) > 25 || Math.max(Math.abs(o0), Math.abs(o1)) > p.q.w / 2) return false;
    const b = blockAt(p.x, p.y), mk = meshOf(b, 'mark'), own = parts.findLast((q, k) => !k || q.n <= i), to = Math.min(d1, road[own.to].d), from = Math.max(road[own.n].d, d0);
    if (to - from < 0.01) return true;
    const rows = cutsAt(from, to).map(d => [-wide, wide].map((w, k) => {
      const [x, y, h] = onTop(d, o0 + ((o1 - o0) * (d - d0)) / (d1 - d0) + w);
      grow(b, x, y, h + PAINTED);
      return mk.v(x, y, h + PAINTED, p.up, col, PAINT_MAT, 1, k, 1);
    }));
    for (let k = 1; k < rows.length; k++) mk.quad(rows[k - 1][0], rows[k - 1][1], rows[k][1], rows[k][0]);
    return true;
  };
  // How high the road lies at (x, y), as drawn: the highest there of all its passes (OVER_SELF) by z, each from its sample most square to it.
  const topAt = (x, y, z) => {
    const ahead = p => (p ? (x - p.x) * p.sa + (y - p.y) * p.ca : Infinity);
    let top = -Infinity;
    around(x, y, 8, (p, n) => {
      const m = ahead(p), off = (x - p.x) * p.ca - (y - p.y) * p.sa, on = d => onTop(Math.min(road.at(-1).d, Math.max(0, d)), off);
      if (Math.abs(p.z - z) > OVER_SELF || Math.abs(off) > p.q.w / 2 + 0.05 || Math.abs(m) > ROAD_STEP) return;
      if ([n - 1, n + 1].some(k => Math.abs(ahead(road[k])) < Math.abs(m))) return;
      const [u, v] = on(p.d + m);
      top = Math.max(top, on(p.d + m + (x - u) * p.sa + (y - v) * p.ca)[2]);
    });
    return top > -Infinity ? top : z;
  };
  drawTrack(W);
  // The lines across it: each straight, square to the road where it lies, and over all of the road there, in pieces of half a metre at most.
  const cuts = (a, b, n = Math.ceil((b - a) / 0.5 - 1e-6)) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  for (const l of painted) {
    const at = place(l.at), n = road[l.n], [sa, ca] = [Math.sin(at.dir), Math.cos(at.dir)], b = blockAt(at.x, at.y), mk = meshOf(b, 'mark');
    for (const [o0, o1, f0, f1, c] of pattern(l, n.q.w / 2)) {
      const [os, fs, col] = [cuts(o0, o1), cuts(f0, f1), hex(c)];
      const corners = fs.map(f => os.map(o => {
        const x = at.x + ca * o + sa * f, y = at.y - sa * o + ca * f, z = topAt(x, y, at.z) + 0.01;
        grow(b, x, y, z);
        return mk.v(x, y, z, n.up, col, PAINT_MAT, 1, 0.5, 0);
      }));
      for (let j = 0; j + 1 < fs.length; j++) for (let i = 0; i + 1 < os.length; i++) mk.quad(corners[j][i], corners[j][i + 1], corners[j + 1][i + 1], corners[j + 1][i]);
    }
  }
}
