// The roads of the map in the 3D world (scenery.js; docs/world3d.md, "The
// roads"), those we ride among them: where they run and meet, their surface
// and their lines. A finished stretch of ours is a strip of its own over them
// (road.js), a cheaper mesh of the same road.
import { kerbs, mainOf, rankOf } from '../junction.js';
import { band, covers, cutShort, outside, pave, shape } from '../paving.js';
import { FRONTS } from '../things.js';
import { GROUND, MAT, PAINT_MAT, PAVED } from './land.js';
import { ALONG, EX, LAID, LINES, MIN_PIECE, MOUTH, OVER_SELF, RAIL_DECK, ROAD_STEP, TILE } from './levels.js';
import { cellKey, hex, spot, toLine } from './maths.js';
import { LEVEL } from './mesh.js';
import { deckAt, runOf } from './over.js';
import { WALL } from './quays.js';
import { BENT, HELD } from './ridden.js';
import { LANE, LINE, RED, bendsIn, laneOf } from './road.js';
import { PAVEMENT } from './sides.js';

const WALKED = /footway|path|bridleway|steps|track|pedestrian/, FOOT = /^(footway|sidewalk|path)$/;
const STRIP = 0.7; // m of grass between a pavement and a footway, at least

// Where they run.
export function planSides(W) {
  const { world, overs, DET, near, cls, road, nearRoad, inTown, kerbed, footway, wet, deck, byDeck, tips, G, waterAt, lineBy, lost, afloat, far2, past, rides, lookOn } = W;
  // Its roads and paths as points, 2 m apart near ours and 6 m elsewhere,
  // the map's own among them (corner): which way, and where they run. Not on
  // the water but on a bridge. Its runs: from a point drawn to the last
  // before one not. One we ride (ridden.js) is whole; on a deck of ours it is
  // as high as that, and its surface is ours (road.js).
  const sides = [];
  // How high the map's bridges lie that do not go over ours, as over.js's runs, and whether each point is on our deck: as that
  // where they are on it, and from there, or from the land they end on, straight on to the next. An end where only bridges meet
  // lies between those; one where nothing does on the land or just over the water (a jetty), but as high as its other end if that
  // is on our deck. `ends` has each, with the lines to it.
  const close = (world.roads || []).filter(([, , pts]) => pts.some(([x, y]) => far2(x, y) <= DET.roads));
  const bridges = new Map(), ends = new Map(), tied = new Map(), landed = new Set();
  // Down to the land at our deck's ends (bridges.js's tipAt): 1 there, 0 from 10 m on.
  const nearTip = n => Math.max(0, ...tips.map(t => 1 - Math.abs(n - t.n) / 4));
  for (const r of world.roads || []) if (r[3] !== 1) for (const p of r[2]) landed.add(spot(p));
  for (const r of close) if (r[3] === 1 && !overs.has(r)) {
    const run = runOf(r[2], () => NaN), last = run.length - 1;
    run.forEach((p, i) => {
      const a = run[Math.max(0, i - 1)], b = run[Math.min(last, i + 1)], { n, d } = nearRoad(p[0], p[1], 30), o = road[n];
      const along = o && Math.abs((b[0] - a[0]) * o.sa + (b[1] - a[1]) * o.ca) >= 0.7 * Math.hypot(b[0] - a[0], b[1] - a[1]);
      // On our deck along with us; or on our asphalt where that is no deck, as the map has some bridges that begin on our road.
      if (!(deck[n] === 1 ? along && byDeck(p[0], p[1]) : o && !deck[n] && d < o.q.w / 2)) return;
      // As high as ours is just there, between two samples.
      const on = road[n + 1] || road[n - 1], m = (p[0] - o.x) * o.sa + (p[1] - o.y) * o.ca;
      p[2] = o.z + ((on.z - o.z) * m) / (on.d - o.d) - 0.05 - 0.12 * nearTip(n);
      p[5] = true;
      if (p[4]) tied.set(spot(p), p[2]);
    });
    bridges.set(r, run);
    for (const p of [run[0], run[last]]) { const at = spot(p); (ends.get(at) || ends.set(at, []).get(at)).push([run, p]); }
  }
  const known = p => p[2] === p[2];
  // As high as the road lies that goes on there (laid.js), else as the land.
  const endAt = ([x, y]) => { const line = lineBy(x, y, Infinity); return line?.[0] > 0.9 ? line[1] : G.at(x, y); };
  for (const [at, list] of ends) {
    const [run, p] = list[0];
    if (tied.has(at) || (!landed.has(at) && (list.length > 1 || run[0][5] || run.at(-1)[5]))) continue;
    tied.set(at, endAt(p) + (!landed.has(at) && wet(cls.nearest(p[0], p[1])) ? 0.6 : 0));
  }
  const high = new Map([...ends].map(([at, list]) => [at, tied.get(at) ?? endAt(list[0][1])]));
  for (let t = 0; t < 40; t++) for (const [at, list] of ends) if (!tied.has(at)) {
    let sum = 0, all = 0;
    for (const [run, p] of list) {
      const out = p === run[0] ? run : [...run].reverse(), q = out.find(known) || out.at(-1), w = 1 / Math.max(1, Math.abs(q[3] - p[3]));
      sum += w * (known(q) ? q[2] : high.get(spot(q)));
      all += w;
    }
    high.set(at, sum / all);
  }
  for (const run of bridges.values()) {
    for (const p of [run[0], run.at(-1)]) if (!known(p)) p[2] = high.get(spot(p));
    for (let a = 0, b = 1; b < run.length; b++) if (known(run[b])) {
      for (let i = a + 1; i < b; i++) run[i][2] = run[a][2] + ((run[b][2] - run[a][2]) * (run[i][3] - run[a][3])) / (run[b][3] - run[a][3]);
      a = b;
    }
  }
  // Such a road in parts, each with how high it lies: where the land comes up to it for a while (a ramp, a dike) it is a road on the land.
  const oursOn = r => rides(r[2][0], r[2][1]) !== undefined, onLand = (x, y) => G.at(x, y), LANDED = 10; // m
  const partsOf = r => {
    if (r[3] !== 1) return [[r[2], r[3], onLand]];
    if (oursOn(r)) return [[r[2], 1, deckAt({ run: bridges.get(r) })]];
    const line = bridges.get(r), zOf = deckAt({ run: line }), n = line.length, parts = [], up = line.map(([x, y, z, , , ours]) => {
      const hit = nearRoad(x, y, 30), o = road[hit.n];
      return ours || !near.inside(x, y) || wet(cls.nearest(x, y)) || !!(o && hit.d < o.q.w / 2) || z - G.at(x, y) >= 1;
    });
    // From where it stands clear on to where the land is as high as it: no step there.
    const clear = i => line[i][2] - G.at(line[i][0], line[i][1]) > 0.1;
    for (let i = 1; i < n; i++) up[i] ||= up[i - 1] && clear(i);
    for (let i = n - 2; i >= 0; i--) up[i] ||= up[i + 1] && clear(i);
    const last = i => { while (i + 1 < n && up[i + 1] === up[i]) i++; return i; };
    for (let i = 0, j; i < n; i = j + 1) { j = last(i); if (!up[i] && i > 0 && j < n - 1 && line[j][3] - line[i][3] < LANDED) up.fill(true, i, j + 1); }
    for (let i = 0, j; i < n; i = j + 1) {
      j = last(i);
      // On the land it goes on to where the deck begins.
      const own = up[i], a = own ? i : Math.max(0, i - 1), b = own ? j : Math.min(n - 1, j + 1);
      const part = line.slice(a, b + 1).filter((p, t) => p[4] || t === 0 || t === b - a).map(([x, y]) => [x, y]);
      if (b > a) parts.push([part, own ? 1 : 0, own ? zOf : onLand]);
    }
    return parts;
  };
  const parts = close.flatMap(r => (overs.has(r) ? [[r, r[2], 1, deckAt(overs.get(r))]] : partsOf(r).map(p => [r, ...p])));
  for (const [r, pts, bridge, zOf] of parts) {
    const [k, surf] = r, q = lookOn(r), hw = q.w / 2;
    const P = [];
    for (let i = 0, was = false; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      if (l < 0.05) continue;
      const m = Math.max(1, Math.ceil(l / (Math.min(far2(x0, y0), far2(x1, y1)) < 40 ? 2 : 6))), ours = rides(pts[i], pts[i + 1]) !== undefined;
      for (let s2 = 0; s2 < m; s2++) P.push({ x: x0 + ((x1 - x0) * s2) / m, y: y0 + ((y1 - y0) * s2) / m, corner: s2 === 0, ours: ours || (s2 === 0 && was) });
      was = ours;
    }
    if (!P.length) continue;
    P.push({ x: pts.at(-1)[0], y: pts.at(-1)[1], corner: true, ours: P.at(-1).ours });
    const n = P.length;
    for (let i = 0; i < n; i++) {
      const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      // The mitre (of a bridge's band): wider by 1/cos of half the turn at a corner of the map's line.
      let k2 = 1;
      if (p.corner && i > 0 && i < n - 1) {
        const ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y, lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
        k2 = 1 / Math.max(0.5, Math.sqrt((1 + (ux * vx + uy * vy) / (lu * lv)) / 2));
      }
      p.s = i ? P[i - 1].s + Math.hypot(p.x - P[i - 1].x, p.y - P[i - 1].y) : 0;
      p.rx = dy * k2; p.ry = -dx * k2;
      p.z = zOf(p.x, p.y);
      p.off = !near.inside(p.x, p.y);
      if (p.off || p.ours) continue;
      // Out in the water there is none that is no bridge, but a road on its quay, or up to its bridge (laid.js).
      p.off = bridge !== 1 && (afloat(p.x, p.y, WALKED.test(k), dx, dy) || (wet(cls.nearest(p.x, p.y)) && G.at(p.x, p.y) < (waterAt(p.x, p.y) ?? -Infinity) + 0.2));
      // Nobody walks up a wall: a path the map has over one ends below it, and goes on above (laid.js).
      if (bridge !== 1 && WALKED.test(k) && lost(p.x, p.y)) p.off = true;
      if (far2(p.x, p.y) >= 30) continue;
      const hit = nearRoad(p.x, p.y, 25), o = road[hit.n];
      if (!o || past(hit.n, p.x, p.y)) continue;
      const along = Math.abs(dx * Math.sin(o.dir) + dy * Math.cos(o.dir)) > 0.85;
      // A little bridge level with ours lies under it.
      if (bridge === 1 && hit.d < o.q.w / 2 - 0.2 && (along || Math.abs(p.z - o.z) < 1)) p.off = true;
      // A footway right beside ours is its pavement, and not drawn as well; one further off, past a strip of grass, is its own.
      const aside = (p.x - o.x) * o.ca - (p.y - o.y) * o.sa, e = aside > 0 ? 1 : 0;
      const walk = FOOT.test(k) && bridge !== 1 && (k !== 'path' || (inTown[hit.n] && q.mat !== 'asphalt')) && !deck[hit.n] && kerbed(hit.n, e);
      if (along && walk && Math.abs(aside) < o.q.w / 2 + PAVEMENT + hw + STRIP) {
        p.off = p.paved = true;
        footway[e].fill(1, Math.max(0, hit.n - 1), hit.n + 2);
      }
    }
    // Not of a bridge less than 4 m from ours all along, nor the stairs down from our deck with the few metres of path to them.
    const runs = [];
    for (let i = 0, j; i < n; i = j + 1) {
      j = i;
      if (P[i].off) continue;
      while (j + 1 < n && !P[j + 1].off) j++;
      const part = P.slice(i, j + 1), down = k === 'steps' || (P[j].s - P[i].s < 20 && FOOT.test(k) && (P[i - 1] || P[j + 1]));
      if (j > i && !(bridge === 1 && !part[0].ours && (part.every(p => nearRoad(p.x, p.y, 15).d < 4) || (down && part.every(p => byDeck(p.x, p.y)))))) runs.push({ i, j });
    }
    sides.push({ r, k, surf, q, hw, bridge, pts, P, zOf, runs, ours: bridge === 1 && oursOn(r) });
  }
  const decked = n => { for (let t = Math.max(0, n - 4); t <= Math.min(road.length - 1, n + 4); t++) if (deck[t] === 2) return true; return deck[n] === 1; };
  Object.assign(W, { sides, decked, atTip: (n, by) => tips.some(t => Math.abs(t.n - n) <= by) });
}

// Those as ways, and the junctions where they meet.
export function joinWays(W) {
  const { road, place, detail, inOwn, parts, between, around, nearRoad, deck, onRoad, twice, sides, decked, overs, G, cls, wet, rides, ride, origin, passes } = W;
  // Each run a way (paving.js): its line widened to its width, square across
  // where the run was cut off (the water, the edge of the world), round where
  // its road ends. Two ways of the same road end to end are one; where more
  // meet, or one ends on another, a junction, by the map alone: which of them
  // we ride makes no difference. In each the kerbs between its arms
  // (junction.js): a rider turns wider than who walks.
  const kerbOf = k => (k === 'cycleway' ? 4 : /path|bridleway|track|service/.test(k) ? 2.5 : WALKED.test(k) || k === 'sidewalk' ? 1.5 : rankOf(k) >= 4 ? 6 : 4);
  const boxOf = (pts, m) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    return [x0 - m, y0 - m, x1 + m, y1 + m];
  };
  const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // Each end of a way: 'cut' (square), 'paved' (there it is our pavement), 'end' of its road (round), or 'knot', a junction. of: the map's road it is of at each end.
  const ways = [];
  for (const r of sides) if (r.bridge !== 1) for (const { i, j } of r.runs) {
    const { P } = r, of = origin.get(r.r) || r.r, how = (q, own) => (own ? 'end' : q?.paved ? 'paved' : 'cut');
    const pts = P.slice(i, j + 1).filter((p, t) => p.corner || t === 0 || t === j - i).map(p => [p.x, p.y]);
    ways.push({ r, rank: rankOf(r.k, r.surf), pts, ends: [how(P[i - 1], i === 0), how(P[j + 1], j === P.length - 1)], of: [of, of], len: P[j].s - P[i].s });
  }
  // One that stops by itself on another road or just short of it comes out on that: it gets a point there.
  const many = new Map();
  for (const { pts } of sides) for (const p of pts) many.set(spot(p), (many.get(spot(p)) || 0) + 1);
  const SQUARE = 40, filed = new Map();
  for (const o of ways) o.pts.forEach((b, i) => { if (i) squares(boxOf([o.pts[i - 1], b], 0), SQUARE, k => (filed.get(k) || filed.set(k, new Set()).get(k)).add(o)); });
  for (const w of ways) for (const e of [0, 1]) {
    const [p, q] = e ? [w.pts.at(-1), w.pts.at(-2)] : w.pts, drives = !WALKED.test(w.r.k);
    if (w.ends[e] !== 'end' || many.get(spot(p)) > 1) continue;
    let hit = null;
    const by = new Set();
    squares(boxOf([p], SHORT + 4), SQUARE, k => filed.get(k)?.forEach(o => by.add(o)));
    for (const o of by) for (let i = 1, s = 0; i < o.pts.length; i++) {
      const [a, b] = [o.pts[i - 1], o.pts[i]], l = far(a, b), t = Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (l * l || 1)));
      const to = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = far(p, to), off = d - o.r.hw, m = s + l * t;
      s += l;
      // Not back along itself, but for a little past the middle of that one.
      const back = (o === w && Math.abs(m - (e ? w.len : 0)) < 20) || (off > 0 && (to[0] - p[0]) * (p[0] - q[0]) + (to[1] - p[1]) * (p[1] - q[1]) < -0.3 * d * far(p, q));
      if (back || off >= (hit?.off ?? Infinity) || off > (drives && !WALKED.test(o.r.k) && Math.abs(G.at(...p) - G.at(...to)) < 1 ? SHORT : 3)) continue;
      hit = { o, i, to, d, off };
    }
    if (!hit) continue;
    const { o, i, d } = hit, [a, b] = [o.pts[i - 1], o.pts[i]], to = [a, b].find(q => far(q, hit.to) < 0.5) || hit.to, n = rides(a, b);
    if (to === hit.to) {
      o.pts.splice(i, 0, to);
      if (n !== undefined) { ride(a, to, n); ride(to, b, n); }
    }
    // In place of its last point, where that lies on it.
    const own = rides(p, q), on = d < o.r.hw && w.pts.length > (o === w ? 3 : 1);
    if (own !== undefined) ride(on ? q : p, to, own);
    if (e) w.pts.splice(w.pts.length - (on ? 1 : 0), on ? 1 : 0, [...to]); else w.pts.splice(0, on ? 1 : 0, [...to]);
    many.set(spot(to), 2);
    w.of[e] = null;
    // On itself: two of them, from there on.
    const v = o === w ? o.pts.findIndex((q, k) => k && k < o.pts.length - 1 && far(q, to) < 0.05) : 0;
    if (v > 0) {
      ways.push({ ...w, pts: w.pts.slice(v), ends: ['end', w.ends[1]], of: [origin.get(w.r.r), w.of[1]], len: w.len / 2 });
      Object.assign(w, { pts: w.pts.slice(0, v + 1), ends: [w.ends[0], 'end'], of: [w.of[0], origin.get(w.r.r)], len: w.len / 2 });
    }
  }
  // The ends and the map's points of the ways, by where they lie: [{ w, e }] an end, [{ w, v }] a point between.
  const byPoint = () => {
    const at = new Map(), add = (p, x) => { const k = spot(p); (at.get(k) || at.set(k, []).get(k)).push(x); };
    for (const w of ways) {
      if (w.gone) continue;
      w.pts.forEach((p, v) => (v === 0 || v === w.pts.length - 1 ? add(p, { w, e: v ? 1 : 0 }) : add(p, { w, v })));
    }
    return at;
  };
  // Two ways of a road that end on each other, and nothing else there: one,
  // along each chain of them from its first.
  const alike = ({ r: a }, { r: b }) => a.k === b.k && a.surf === b.surf && a.hw === b.hw && a.q.colour === b.q.colour && a.q.mat === b.q.mat;
  for (const list of byPoint().values()) {
    const [a, b] = list;
    if (list.length !== 2 || a.e === undefined || b.e === undefined || a.w === b.w) continue;
    if (a.w.ends[a.e] !== 'end' || b.w.ends[b.e] !== 'end' || !alike(a.w, b.w)) continue;
    (a.w.next ||= [null, null])[a.e] = [b.w, b.e];
    (b.w.next ||= [null, null])[b.e] = [a.w, a.e];
  }
  for (const w of ways) {
    if (!w.next || w.seen) continue;
    // Back to its first (or round a ring to itself), then on from there.
    let first = w, e = 0;
    while (first.next?.[e] && first.next[e][0] !== w) [first, e] = [first.next[e][0], 1 - first.next[e][1]];
    const pts = e ? [...first.pts].reverse() : [...first.pts], ends = [first.ends[e], null], of = [first.of[e], null];
    let cur = first, o = 1 - e, len = first.len;
    first.seen = true;
    while (cur.next?.[o] && !cur.next[o][0].seen) {
      const [nw, ne] = cur.next[o];
      for (const p of (ne ? [...nw.pts].reverse() : nw.pts).slice(1)) pts.push(p);
      nw.seen = nw.gone = true;
      len += nw.len;
      [cur, o] = [nw, 1 - ne];
    }
    ends[1] = cur.ends[o];
    of[1] = cur.of[o];
    Object.assign(first, { pts, ends, of, len });
  }
  // An arm of a way, from its point v out, one way (dir); n: our sample there, where we ride it.
  const armOf = (w, v, dir) => {
    const line = dir > 0 ? w.pts.slice(v) : w.pts.slice(0, v + 1).reverse();
    return { line, w: w.r.hw, r: kerbOf(w.r.k), rank: w.rank, q: w.r.q, way: w, n: rides(line[0], line[1]) };
  };
  const knots = [];
  // Where they meet: a point with three arms or more.
  // A road that stops there, or a path that is left out from there on, grows over, but by a bridge: over how many metres.
  const decks = new Set(sides.filter(r => r.bridge === 1).flatMap(({ P }) => [P[0], P.at(-1)].map(p => spot([p.x, p.y]))));
  for (const [at, list] of byPoint()) {
    const [{ w, e }] = list;
    if (list.length === 1 && (w.ends[e] === 'end' || w.ends[e] === 'cut') && !decks.has(at)) (w.frays ||= [0, 0])[e] = Math.min(4 * w.r.hw, w.len / 3);
    if (list.length > 1 || decks.has(at)) for (const x of list) x.w.met = true;
    if (list.reduce((t, x) => t + (x.e === undefined ? 2 : 1), 0) < 3) continue;
    const arms = [];
    for (const x of list) {
      if (x.e !== undefined) { x.w.ends[x.e] = 'knot'; arms.push({ ...armOf(x.w, x.e ? x.w.pts.length - 1 : 0, x.e ? -1 : 1), of: x.w.of[x.e], e: x.e }); continue; }
      // A road through: its two arms, the one the other's.
      arms.push({ ...armOf(x.w, x.v, -1), from: arms.length + 1 }, { ...armOf(x.w, x.v, 1), from: arms.length });
    }
    // As are two ends of one road of the map's that we had in two.
    arms.forEach((a, i) => { a.from ??= arms.findIndex((b, j) => j !== i && b.of && b.of === a.of); });
    // Its kerbs begin HEM m in under the edges of its roads, as in a bend ours is drawn in longer pieces than its line has.
    knots.push({ at: arms[0].line[0], arms, K: kerbs(arms.map(a => ({ ...a, w: a.w - HEM }))), passes: passes.get(at) || [] });
  }
  // A scrap of a way that meets nothing at either end is left out.
  for (const w of ways) if (w.len < MIN_PIECE && !w.met) w.gone = true;
  // A bridge on foot that would begin or end in the air, for what leads to it there is not on the land we have, is left out.
  const over = new Set([...overs.keys()].map(r => r[2])), little = sides.filter(r => r.bridge === 1 && !r.ours && r.runs.length && WALKED.test(r.k) && !over.has(r.pts));
  for (let left = Infinity; left > (left = little.filter(r => r.runs.length).length);) {
    const met = new Map([...byPoint().keys()].map(at => [at, 2])), at = p => spot([p.x, p.y]);
    for (const { bridge, runs, P } of sides) if (bridge === 1 && runs.length) for (const p of [P[0], P.at(-1)]) met.set(at(p), (met.get(at(p)) || 0) + 1);
    const hangs = p => {
      const { n, d } = nearRoad(p.x, p.y, 15);
      return p.z - G.at(p.x, p.y) > HANGS && !wet(cls.nearest(p.x, p.y)) && met.get(at(p)) < 2 && !(n >= 0 && d < road[n].q.w / 2 + 3);
    };
    for (const r of little) if (hangs(r.P[0]) || hangs(r.P.at(-1))) r.runs = [];
  }
  for (const J of knots) for (const { way } of J.arms) (way.knots ||= []).push(J);
  // The main road of each junction (with arms too short to tell, none).
  // A kerb between it and another road is that road's, under the main
  // road, so that the main road's edge runs on along it; else of the
  // higher of its two arms. Where we do not keep to the main road ours is
  // not finished (bare): there it is paved as the others are, HELD m each way
  // where we turn, else between its kerbs.
  const bare = new Uint8Array(road.length);
  // Whether the stretch of ours with sample n ends without coming to (x, y).
  const short = (n, [x, y]) => {
    const q = parts.find(p => n >= p.n && n <= p.to);
    let at = -1, least = 12;
    around(x, y, least, (p, k) => { const d = Math.hypot(p.x - x, p.y - y); if (d < least && k >= q?.n && k <= q.to) { least = d; at = k; } });
    return (at === q?.n || at === q?.to) && least > ROAD_STEP / 2;
  };
  for (const J of knots) {
    const { arms, K } = J;
    J.main = arms.every((_, i) => K.u[i]) ? mainOf(arms.map((a, i) => ({ ...a, u: K.u[i] }))) : null;
    // That one has its corner itself.
    K.kerbs = K.kerbs.filter(k => !(J.main?.includes(k.i) && J.main.includes(k.j)));
    for (const k of K.kerbs) {
      const [A, B] = [arms[k.i], arms[k.j]], side = J.main && J.main.includes(k.i) !== J.main.includes(k.j);
      const lead = side ? (J.main.includes(k.i) ? B : A) : A.rank >= B.rank ? A : B, yields = !!J.main && !J.main.includes(arms.indexOf(lead));
      Object.assign(k, { shape: shape(k.ring), box: boxOf(k.ring, 0), rank: lead.rank, colour: lead.q.colour, mat: lead.q.mat, yields });
    }
    // A way that gives way here lies under the others of its class; one of a higher class that ends on the main road, as a street on a
    // cycle path, stops at its edge.
    if (J.main) arms.forEach(({ way, rank, e }, i) => {
      if (J.main.includes(i)) return;
      way.yields = true;
      const [a, b] = J.main.map(k => arms[k]);
      if (e !== undefined && rank > Math.min(a.rank, b.rank)) (way.short ||= [0, 0])[e] = Math.max(0, Math.min(way.len / 3, Math.max(a.w, b.w) - HEM));
    });
    // Where ours has no road of the map's we go straight on.
    const ours = arms.flatMap((a, i) => (a.n === undefined ? [] : [i]));
    if (!J.passes.length && ours.length === 2) J.passes = [{ n: arms[ours[0]].n, on: ours.every(i => J.main?.includes(i)), bend: 0 }];
    for (const { n, on, bend } of J.passes) if (!on) {
      const p = road[n], along = arms.map((a, i) => (a.n === undefined || !K.u[i] ? 0 : K.u[i][0] * p.sa + K.u[i][1] * p.ca));
      const out = m => Math.max(3, bend < BENT ? K.throat[along.indexOf(m)] : HELD);
      const [a, b] = [n - out(Math.min(...along)) / ROAD_STEP, n + out(Math.max(...along)) / ROAD_STEP];
      for (let k = Math.max(0, Math.round(a)); k <= Math.min(road.length - 1, b); k++) if (!deck[k]) bare[k] = 1;
    }
    // One of ours that ends there, on the main road, or a little aside of the junction: between its kerbs too.
    arms.forEach(({ line, n: first }, i) => {
      if (J.main?.includes(i) || (first !== undefined && !short(first, J.at))) return;
      for (let k = 1, s = 0; k < line.length && s < Math.max(3, K.throat[i]); k++) {
        const n = rides(line[k - 1], line[k]);
        if (n !== undefined) for (const m of [n - 1, n, n + 1]) if (road[m] && !deck[m]) bare[m] = 1;
        s += far(line[k - 1], line[k]);
      }
    });
  }
  // Where we ride it again it is the road of the first time.
  road.forEach((p, n) => {
    let least = 9;
    if (onRoad[n]) around(p.x, p.y, 3, (q, k) => {
      const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
      if (d < least && !onRoad[k] && Math.abs(q.z - p.z) < OVER_SELF) { least = d; bare[n] = bare[k]; }
    });
  });
  // Each way's band, made when it is first asked for, and its box, [x0, y0, x1, y1], with whether that comes in a tile we draw (own).
  for (const w of ways) {
    w.knots ||= [];
    if (w.gone) continue;
    const { short = [0, 0] } = w;
    w.line = [0, 1].reduce((l, e) => cutShort(l, e, short[e]), w.pts);
    w.round = w.ends.map((e, i) => !short[i] && (e === 'end' || e === 'knot'));
    w.bandOf = () => (w.band ||= band(w.line, w.r.hw + SEAM, w.round, w.frays));
    w.box = boxOf(w.pts, w.r.hw);
    w.own = inOwn(boxOf(w.pts, w.r.hw + 1));
  }
  // Our strip, where it lies: the others go on to HEM m in under its edge. low: ours where it is bare, under all others, for where they
  // leave something of it open. Where the one goes over into the other, at sample i, j the next, the paving lies in under our strip, HEM m
  // and as much as that ends aslant to its line in a bend.
  const strip = [], low = [], under = (i, j) => {
    const [p, q] = [road[i], road[j]], [x, y] = [q.x - p.x, q.y - p.y];
    return HEM + (Math.abs((x * p.ca - y * p.sa) / (x * p.sa + y * p.ca || 1)) * p.q.w) / 2;
  };
  // Our line from sample i to j, in a sharp bend with the points between two of them that it is drawn by.
  const lineOf = (i, j) => road.slice(i, j + 1).flatMap((p, k, all) => {
    const q = all[k + 1], many = q ? bendsIn(p, q, detail) : 0;
    return Array.from({ length: Math.max(1, many) }, (_, t) => { const { x, y } = t ? place(p.d + ((q.d - p.d) * t) / many) : p; return [x, y]; });
  });
  for (let a = 0, b; a < road.length; a = b + 1) {
    b = a;
    const same = n => road[n].q.w === road[a].q.w && decked(n) === decked(a) && bare[n] === bare[a] && twice[n] === twice[a] && !between[n];
    while (b + 1 < road.length && same(b + 1)) b++;
    if (decked(a) || between[a]) continue;
    const { q } = road[a], on = !bare[a], pts = on ? road.slice(a, b + 1).map(p => [p.x, p.y]) : lineOf(Math.max(0, a - 1), b + 1);
    const ends = [a - 1, b + 1].map(n => !!road[n] && !between[n] && bare[n] === bare[a]);
    if (pts.length < 2) continue;
    // Round at its ends: where ours changes in a bend, no wedge between the two; but not where it stops, and the map's goes on.
    if (!on) {
      const [s, t] = [Math.max(0, a - 1), Math.min(road.length - 1, b + 1)], past = (i, j) => {
        const [p, o] = [road[i], road[j]], m = under(i, j) / (Math.hypot(p.x - o.x, p.y - o.y) || 1);
        return [p.x + (p.x - o.x) * m, p.y + (p.y - o.y) * m];
      };
      low.push({ q, shape: band([past(s, s + 1), ...pts.slice(1, -1), past(t, t - 1)], q.w / 2, [false, false]) });
      continue;
    }
    if (twice[a]) continue; // it is not drawn again
    const line = [0, 1].reduce((l, e) => (ends[e] ? l : cutShort(l, e, e ? under(b, b - 1) : under(a, a + 1))), pts);
    strip.push({ shape: band(line, q.w / 2 - HEM, ends), box: boxOf(pts, q.w / 2) });
  }
  // Where ours meets ours, on its other passes: those roads within CROSS m of there, [from, to, half as wide, our sample there].
  const selves = [];
  for (const J of knots) if (J.passes.some(p => !p.on) || J.arms.filter(a => a.n !== undefined).length > 2) for (const { line, w } of J.arms) {
    for (let i = 1, s = 0; i < line.length && s < CROSS; i++) {
      const n = rides(line[i - 1], line[i]);
      if (n === undefined) break;
      selves.push([line[i - 1], line[i], w, n]);
      s += far(line[i - 1], line[i]);
    }
  }
  Object.assign(W, { mouth: [new Uint8Array(road.length), new Uint8Array(road.length)], bare, ways, knots, boxOf, meet, strip, low, selves });
}

// Where they lie, those we do not ride and those we do apart, to ask whether something stands on one.
export function fileWays(W) {
  const { road, nearRoad, sides, ways, knots, boxOf, rides } = W;
  const allKerbs = knots.flatMap(J => J.K.kerbs);
  // Whether (x, y) lies pad m or more off our road, of which half is no wider than 12 m.
  const offRoad = pad => (x, y) => { const h2 = nearRoad(x, y, 12 + pad); return h2.n < 0 || h2.d > road[h2.n].q.w / 2 + pad; };
  // Whether (x, y) lies pad m or more off the map's other roads: their
  // bands and the kerbs of their junctions, filed in squares of BIN m.
  // Of each square the lines, five numbers each (its ends, half its width), as these are asked some millions of times, and the kerbs.
  const BIN = 32, filed = new Map(), ridden = new Map(), decks = new Map();
  const file = (box, s, at = filed) => squares(box, BIN, k => {
    const its = at.get(k) || at.set(k, { lines: [], kerbs: [] }).get(k);
    if (s.shape) its.kerbs.push(s); else its.lines.push(s[0][0], s[0][1], s[1][0], s[1][1], s[2]);
  });
  for (const w of ways) if (!w.gone) for (let i = 1; i < w.pts.length; i++) {
    file(boxOf(w.pts.slice(i - 1, i + 1), w.r.hw), [w.pts[i - 1], w.pts[i], w.r.hw], rides(w.pts[i - 1], w.pts[i]) === undefined ? filed : ridden);
  }
  for (const k of allKerbs) {
    file(k.box, k);
    k.ring.forEach((p, i) => file(boxOf([p, k.ring[(i + 1) % k.ring.length]], 0), [p, k.ring[(i + 1) % k.ring.length], 0]));
  }
  // The map's bridges, the same way: nothing grows through their decks; nor
  // on a railway, on a bridge or not (RAIL_DECK wide).
  for (const r of sides) if (r.bridge === 1 && !r.ours) for (const { i, j } of r.runs) for (let t = i + 1; t <= j; t++) {
    const seg = [[r.P[t - 1].x, r.P[t - 1].y], [r.P[t].x, r.P[t].y]];
    file(boxOf(seg, r.hw), [...seg, r.hw], decks);
  }
  for (const { pts } of W.tracks) for (let i = 1; i < pts.length; i++) {
    file(boxOf(pts.slice(i - 1, i + 1), RAIL_DECK[0] / 2), [pts[i - 1], pts[i], RAIL_DECK[0] / 2], decks);
  }
  const offWays = (pad, at = filed) => (x, y) => {
    for (let i = Math.floor((x - pad) / BIN); i <= Math.floor((x + pad) / BIN); i++) for (let j = Math.floor((y - pad) / BIN); j <= Math.floor((y + pad) / BIN); j++) {
      const its = at.get(cellKey(i, j));
      if (!its) continue;
      const { lines, kerbs } = its;
      for (let k = 0; k < lines.length; k += 5) {
        const ax = lines[k], ay = lines[k + 1], dx = lines[k + 2] - ax, dy = lines[k + 3] - ay, r = lines[k + 4] + pad;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), u = x - ax - t * dx, v = y - ay - t * dy;
        if (r > 0 && u * u + v * v < r * r) return false;
      }
      for (const { shape: s, box } of kerbs) if (x > box[0] && x < box[2] && y > box[1] && y < box[3] && covers([s], x, y)) return false;
    }
    return true;
  };
  Object.assign(W, { allKerbs, offRoad, decks, ridden, file, offWays });
}

// Where another road leaves ours, its side is open (mouth, 0 left, 1 right): where one lies just beside its edge, or a kerb, or a path
// that comes out between two of our samples; where ours is bare too, where the roads we ride reach a good deal further than its edge round a
// corner. And where one of ours does that we ride another time. But not where that lies higher or lower.
export function openSides({ road, around, deck, mouth, bare, small, selves, atTip, offWays, ridden }) {
  const AGAIN = 16 /* samples */, free = offWays(-0.5, ridden), level = (p, q) => Math.abs(p.z - q.z) < 0.5;
  const evenAt = (p, x, y) => { let even = true; around(x, y, 5, q => { even &&= level(p, q) || Math.hypot(x - q.x, y - q.y) > q.q.w / 2 + 1; }); return even; };
  const edge = (p, e) => { const o = (e ? 1 : -1) * (p.q.w / 2 + 0.3); return [p.x + p.ca * o, p.y - p.sa * o]; }, over = n => deck[n] && !atTip(n, 2); // they go under it
  road.forEach((p, n) => {
    if (!over(n)) for (const e of [0, 1]) {
      const [x, y] = edge(p, e);
      if ([0, 0.8, -0.8].some(m => !small.offWay(x + p.sa * m, y + p.ca * m, 0)) || (bare[n] && !free(x, y) && evenAt(p, x, y))) mouth[e][n] = 1;
    }
  });
  for (const [a, b, hw, k] of selves) around(a[0], a[1], 15, (p, n) => {
    if (Math.abs(k - n) > AGAIN && !over(n) && level(p, road[k])) for (const e of [0, 1]) if (toLine(...edge(p, e), a, b) < hw - 0.15) mouth[e][n] = 1;
  });
}

const SHORT = 8; // m from another road's edge: one to drive on that stops there comes out on it, if that is as high
const CROSS = 26; // m
const HANGS = 1.5; // m over the ground
// So that no slit shows between two: how far another road goes on in under ours, whose edge is drawn in longer pieces than its
// line has, and how much wider each is, m.
const HEM = 0.08, SEAM = 0.03;
const RISER = 0.17; // m: how high a step is
const WALLED = 0.8; // m
const RIMS = 32; // m from our road: further off the edge of another is only its colour's
// The other roads and paths, as one surface, and their lines.
export function drawWays(W) {
  const {
    DET, S, mine, phase, near, cls, road, G, upAt, blockAt, meshOf, grow, far2, tileStep, tileOwn, sides, decked, ways, meet, strip, low, bare, dress, hintsAlong,
    allKerbs, small: near2, reach, verge, offRoad, offWays, ridden, rides, rough, beside, mouth, settled, walked, zebras, onStrip, onTop,
    quayAt, lineBy,
  } = W;
  phase('roads');
  // The surface (paving.js) in layers: our strip on top, not drawn here
  // (road.js), then of each colour, the higher its class the higher; in the
  // ground's tiles and cells, THICK over the ground, or at ours where it
  // lies on ours' edge (top: of a mark on it).
  const stone = hex(S.stone), stoneMat = FRONTS.find(f => f.name === 'stone').at;
  const THICK = 0.035, free = offRoad(-0.1), freeOfOurs = offWays(0, ridden);
  const zAt = (x, y, top = false) => {
    let thick = THICK;
    if (far2(x, y) < 20) {
      const n = near2.sample(x, y), p = road[n];
      // From ours' edge on, just under which it begins, thicker over half a metre; as far as our own side lies under it, whose points
      // are not its own, twice as thick.
      const aside = p ? (x - p.x) * p.ca - (y - p.y) * p.sa : 0, off = p ? Math.abs(aside) - p.q.w / 2 : 0;
      // Where ours is not finished it lies as high as that would be, up to where that begins, as on a deck; there also over the verge of that,
      // beside which the land lies lower at once.
      if (p && off < (decked(n) ? 0.45 : 0.05) && (bare[n] || bare[n - 1] || bare[n + 1])) {
        const d = p.d + (x - p.x) * p.sa + (y - p.y) * p.ca;
        return onTop(Math.min(road.at(-1).d, Math.max(0, d)), aside)[2] - 0.01 + (top ? 0.004 : 0);
      }
      if (p && !decked(n)) thick = Math.min(THICK * (off < MOUTH + 0.6 ? 2 : 1), off * 0.09 - 0.01);
      if (thick < -0.01) thick = -0.01;
    }
    // Over the ground that goes down behind the wall of a quay as its own line has it (small.js).
    const quay = quayAt?.(x, y), line = quay && quay[0] > -0.5 && quay[0] < WALL + 2.6 ? lineBy(x, y, Infinity) : null, own = line?.[0] === 1 ? line[1] : null;
    return (own ?? (rough ? Math.max(G.at(x, y), rough.at(x, y)) : G.at(x, y))) + thick + (top ? 0.004 : 0);
  };
  const colours = new Map();
  // A layer: of a class (rank; 0 under all), a colour and a material, the roads that give way somewhere under those that do not, and red lanes
  // under what they are beside.
  const layer = (c, mat, rank, s, { yields = false, red = false } = {}) => {
    const key = `${rank} ${red} ${yields} ${c} ${mat}`;
    const L = colours.get(key) || colours.set(key, { c: hex(c), colour: c, of: mat, mat: MAT[mat] || 0, rank, yields, red, shapes: [] }).get(key);
    L.shapes.push(s);
  };
  // What each has along it: [[from, to, what]] in m along its line (stretches.js), as ours has it (road.js's dress).
  const hasOf = (pts, { k, q }) => hintsAlong(pts).map(([a, b, own]) => [a, b, dress(k, q, own)]);
  // The parts of a line that do not lie under our strip, with a piece more at each end.
  const open = line => {
    const out = [], under = line.map((p, i) => {
      const n = i ? rides(line[i - 1], p) : undefined;
      return n !== undefined && !decked(n) && [-2, -1, 0, 1, 2].every(k => !bare[n + k]);
    });
    for (let i = 1, a; i < line.length; i++) if (!under[i]) {
      for (a = Math.max(0, i - 2); i + 1 < line.length && !under[i + 1];) i++;
      out.push(line.slice(a, i + 2));
    }
    return out;
  };
  for (const w of ways) if (!w.gone) {
    const { q, hw } = w.r, of = { yields: !!w.yields }, on = w.pts.some((p, i) => i && rides(w.pts[i - 1], p) !== undefined);
    Object.assign(w, { on, has: hasOf(w.pts, w.r) });
    if (!on && !w.has.some(([, , { red }]) => red)) { layer(q.colour, q.mat, w.rank, w.own ? w.bandOf() : [], of); continue; }
    const first = w.short?.[0] || 0;
    for (const [a, b, { red }] of w.has) for (const part of open(piece(w.line, a - first, b - first))) {
      const at = e => part.at(-e) === w.line.at(-e);
      layer(q.colour, q.mat, w.rank, band(part, hw + SEAM - (red ? laneOf(q) : 0), [0, 1].map(e => !at(e) || w.round[e]), [0, 1].map(e => (at(e) && w.frays?.[e]) || 0)), of);
      if (red) layer(RED, 'asphalt', w.rank, band(part, hw + SEAM, [false, false]), { ...of, red });
    }
  }
  for (const k of allKerbs) layer(k.colour, k.mat, k.rank, k.shape, { yields: k.yields });
  for (const { q, shape } of low) layer(q.colour, q.mat, 0, shape, { yields: true });
  const layers = [...colours.values()].sort((a, b) => b.rank - a.rank || a.yields - b.yields || a.red - b.red);
  const runAt = runsOf(W), lattice = { x0: near.x0 + near.cell / 2, y0: near.y1 - near.cell / 2, size: TILE * near.cell };
  pave(strip.map(b => b.shape), layers.map(L => L.shapes), lattice, (i, j) => (tileOwn(i, j) ? tileStep(i, j) * near.cell : 0), (l, pts, tris, close) => {
    let cx = 0, cy = 0;
    for (const [x, y] of pts) { cx += x / pts.length; cy += y / pts.length; }
    if (!mine(cx, cy)) return;
    const { c, mat } = layers[l], b = blockAt(cx, cy), m = meshOf(b, close ? 'close' : close === false ? 'plain' : 'road'), run = close && runAt(cx, cy, layers[l]);
    const s = run && pts.map(([x, y]) => run.m + (x - run.x) * run.ux + (y - run.y) * run.uy), from = run && Math.floor(Math.min(...s) / LAID) * LAID;
    // A point keeps its height and which way it faces, as a piece in small cells has those of the large ones again.
    const v = pts.map((p, i) => {
      const [x, y] = p, z = (p[2] ??= zAt(x, y));
      grow(b, x, y, z);
      // Where roads meet it faces as the land does some way round: of its bumps of a few cm the light made waves.
      if (!run) return m.v(x, y, z, (p[3] ??= upAt(x, y, 2.5 * near.cell)), c, mat);
      return m.v(x, y, z, run.up(x, y), c, mat, 1, 0.5 + ((x - run.x) * run.uy - (y - run.y) * run.ux) / 16, (s[i] - from) / ALONG, 4);
    });
    for (let k = 0; k < tris.length; k += 3) m.tri(v[tris[k]], v[tris[k + 2]], v[tris[k + 1]]);
  }, { small, rim });
  // Beside ours in the ground's small cells; far off it need not lie as flat on them (passes.js draws it a little nearer).
  function small(x, y) {
    const k = Math.round((lattice.y0 - y) / near.cell) * near.w + Math.round((x - lattice.x0) / near.cell);
    return !DET.rough && near2.by[k] & 6 ? 4 : reach[k] < 160 ? 1 : 0;
  }
  // Its edge, near ours: a hand of grit beside it, down into the ground, so that it lies on the land with a thickness of its own (where the
  // land is paved, of that); where it stands WALLED m or more over that, a wall of stone.
  function rim(l, [x0, y0], [x1, y1]) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, len = Math.hypot(x1 - x0, y1 - y0);
    if (DET.rough || len < 0.02 || far2(cx, cy) > RIMS || !mine(cx, cy)) return;
    const { c, mat } = layers[l], b = blockAt(cx, cy), m = meshOf(b, 'close'), nx = (y1 - y0) / len, ny = -(x1 - x0) / len;
    const [col, grit, sward] = cls.nearest(cx + nx * 0.5, cy + ny * 0.5) === PAVED ? [GROUND[PAVED][0], MAT.slabs, MAT.slabs] : [verge, MAT.dirt, MAT.verge];
    const row = t => {
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, z = zAt(x, y), at = o => [x + nx * o, y + ny * o];
      const [ex, ey] = at(0.26), low = Math.min(z, G.at(ex, ey) + 0.012), way = (out, up) => [nx * out, ny * out, up], wall = z - low > WALLED;
      return [[x, y, z, c, mat, way(0, 1), 0.9], [...at(0.04), z - 0.03, ...(wall ? [stone, stoneMat, way(1, 0)] : [col, grit, way(0.7, 1)]), 0.8],
        [ex, ey, low, ...(wall ? [stone, stoneMat, way(1, 0)] : [col, sward, way(0.1, 1)]), 1], [...at(0.32), low - 0.25, col, sward, way(1, 0.3), 0.8]]
        .map(([px, py, pz, own, of, n, ao]) => { grow(b, px, py, pz); return m.v(px, py, pz, n, own, of, ao); });
    };
    // Not where the road goes on beyond it, or ours: a hair of an opening between two pieces of it is no edge. Nor where the side of ours is.
    const off = t => {
      const x = x0 + (x1 - x0) * t + nx * 0.3, y = y0 + (y1 - y0) * t + ny * 0.3, n = near2.sample(x, y), p = road[n];
      const o = p ? (x - p.x) * p.ca - (y - p.y) * p.sa : 0, e = o > 0 ? 1 : 0;
      return near2.offWay(x, y, 0) && free(x, y) && freeOfOurs(x, y) && !(p && Math.abs(o) < p.q.w / 2 + 1 && beside[n][e] && !mouth[e][n]);
    };
    const by = far2(cx, cy) < 16, many = Math.max(1, Math.ceil(len / (by ? 0.5 : 1.5))), most = by ? 5 : 4;
    for (let k = 0, j; k < many; k = j) {
      const is = off((k + 0.5) / many);
      for (j = k + 1; j < many && j - k < most && off((j + 0.5) / many) === is;) j++;
      if (!is) continue;
      const a = row(k / many), d = row(j / many);
      for (let i = 0; i < 3; i++) m.quad(a[i], d[i], d[i + 1], a[i + 1]);
    }
  }
  // A mark, a quad [[x, y] × 4], within LINES m of ours; zf its height, on: whether that is of a road we ride, whose strip it may lie on.
  const markAt = (quad, col, zf, on) => {
    const cx = (quad[0][0] + quad[2][0]) / 2, cy = (quad[0][1] + quad[2][1]) / 2, off = far2(cx, cy);
    if (!mine(cx, cy) || off > LINES || (on && onStrip(quad, col, zf(cx, cy)))) return;
    // In pieces as short as the ground's small cells near ours, so that it lies on them.
    const many = off < 25 ? Math.ceil(Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]) / 1.3) : 1;
    const at = (a, b, t) => [quad[a][0] + (quad[b][0] - quad[a][0]) * t, quad[a][1] + (quad[b][1] - quad[a][1]) * t], b = blockAt(cx, cy), mk = meshOf(b, 'mark');
    const row = t => [at(0, 3, t), at(1, 2, t)].map(([x, y], i) => { const z = zf(x, y, true); grow(b, x, y, z); return mk.v(x, y, z, upAt(x, y), col, PAINT_MAT, 1, i, 1); });
    for (let k = 0, was = row(0); k < many; k++) { const next = row((k + 1) / many); mk.quad(was[0], was[1], next[1], next[0]); was = next; }
  };
  // A line [[x, y]] o m to its right.
  const aside = (pts, o) => pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] + (dy / l) * o, p[1] - (dx / l) * o];
  });
  // The lines of all of them, as the country or the stretch paints them (road.js's dress), by the map alone. Down the middle but where a road
  // of a higher class lies over it, the main road of a junction it is not (it ends a car's bonnet before that), or a crossing on foot;
  // along the edges, and of the red lanes, where no other road nor kerb lies, and no edge line where the kerb of a town is. The two
  // arms of a main road are one. Of those on a bridge all that they have. zf: how high it lies; on: whether we ride it.
  const HALF = LINE / 2, inTown = (x, y, hw) => {
    const n = near2.sample(x, y), p = road[n], o = p ? (x - p.x) * p.ca - (y - p.y) * p.sa : 0;
    return p && Math.abs(o) < p.q.w / 2 ? walked(n, o > 0 ? 1 : 0) : hw > 2.2 && settled(x, y);
  };
  const lines = (pts, has, hw, { mids = [], edges = [], zf = zAt, on = false, deck = false }) => {
    const long = pts.reduce((m, p, i) => m + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
    for (const [a, b, { mid, edge, red, kerb }] of has) {
      const lay = (os, { c, dash }, over, town) => {
        const parts = dash ? [] : [[a, b]];
        if (dash) for (let s = Math.ceil((a - dash[0]) / dash[1]) * dash[1]; s < Math.min(b, long); s += dash[1]) parts.push([Math.max(a, s), Math.min(b, s + dash[0])]);
        const all = parts.map(([s, t]) => piece(pts, s, t)).filter(l => l.length > 1 && l.some(([x, y]) => far2(x, y) < LINES));
        for (const l of outside(all.flatMap(p => os.map(o => thin(aside(p, o)))), over)) for (const quad of stripsAlong(l, HALF)) {
          if (!town || !inTown((quad[0][0] + quad[2][0]) / 2, (quad[0][1] + quad[2][1]) / 2, hw)) markAt(quad, c, zf, on);
        }
      };
      if (mid) lay(mid.at.map(([o0, o1]) => (o0 + o1) / 2), mid, mids);
      if (edge) lay([-1, 1].filter(s => edge.side !== -s).map(s => s * (hw - edge.in - HALF)), edge, edges, !deck && kerb !== false);
      if (red) lay([-1, 1].map(s => s * (hw - laneOf({ w: 2 * hw }))), LANE, edges);
    }
  };
  const crossed = zebras.map(d => {
    const p = road[Math.min(road.length - 1, Math.round(d / ROAD_STEP))], o = p.q.w / 2;
    return { box: [p.x - 8, p.y - 8, p.x + 8, p.y + 8], shape: band([-o, o].map(m => [p.x + p.ca * m, p.y - p.sa * m]), 2.5, [false, false]) };
  });
  const shapes = (list, w) => list.filter(o => meet(o.box, w.box)).map(o => o.shape);
  const seen = ways.filter(w => !w.gone && w.pts.some(([x, y]) => far2(x, y) < LINES + 20));
  for (const w of seen) {
    if (!w.own || !w.has.some(([, , { mid, edge, red }]) => mid || edge || red)) continue;
    const { on, r: { hw } } = w, over = on ? [] : shapes(strip, w), pts = [0, 1].reduce((l, e) => cutShort(l, e, (w.frays?.[e] || 0) * 1.3), w.pts);
    // Where it is the main road: who is one with it there, and what comes to it from the side of itself and them.
    const leads = w.knots.filter(J => J.main?.some(i => J.arms[i].way === w)), one = new Set(leads.flatMap(J => J.main.map(i => J.arms[i].way)));
    const again = leads.flatMap(J => J.arms.filter((a, i) => !J.main.includes(i) && one.has(a.way))).map(a => band(a.line.slice(0, 14), a.w, [false, false]));
    // Where it is not: the main road, 2 m wider.
    const main = w.knots.filter(J => J.main && !leads.includes(J)).map(({ main: [i, j], arms }) => {
      const line = [...arms[i].line.slice(1, 14).reverse(), ...arms[j].line.slice(0, 14)];
      return band(line, Math.max(arms[i].w, arms[j].w) + 2, [false, false]);
    });
    // One that is mapped on it all along takes nothing from its edges.
    const others = seen.filter(o => o !== w && meet(o.box, w.box)), beside = others.filter(o => !one.has(o) && !(o.rank <= w.rank && o.pts.every(p => covers([w.bandOf()], ...p))));
    lines(pts, w.has, hw, { on, mids: [...over, ...shapes(crossed, w), ...others.filter(o => o.rank > w.rank).map(o => o.bandOf()), ...main],
      edges: [...over, ...beside.map(o => o.bandOf()), ...again, ...w.knots.flatMap(J => J.K.kerbs.map(k => k.shape))] });
  }
  // Steps, near ours, go up in treads on the slope their surface has there, but on no road that they come to.
  if (!DET.rough) for (const w of ways) if (w.r.k === 'steps' && !w.gone && w.own) {
    const roads = ways.filter(o => !o.gone && o.rank > w.rank && meet(o.box, w.box)).map(o => o.bandOf());
    for (const pts of outside([w.pts], [...shapes(strip, w), ...roads])) for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1], pts[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]), many = Math.ceil(l / 2), at = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      for (let k = 0; k < many; k++) flight(at(k / many), at((k + 1) / many), w);
    }
  }
  function flight(p, q, { r: { hw, q: { colour, mat } } }) {
    const c = hex(colour);
    let a = [...p, zAt(...p)], b = [...q, zAt(...q)];
    if (a[2] > b[2]) [a, b] = [b, a];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), up = b[2] - a[2], many = Math.round(up / RISER);
    if (!many || !mine(a[0], a[1]) || far2(a[0], a[1]) > RIMS) return;
    const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, block = blockAt(a[0], a[1]), m = meshOf(block, 'close');
    // A corner of tread k: t treads on from its foot, on side o, so many high.
    const v = (t, o, high, n, ao = 1) => {
      const s = (l * t) / many, x = a[0] + ux * s + uy * hw * o, y = a[1] + uy * s - ux * hw * o, z = a[2] + (up * high) / many;
      grow(block, x, y, z);
      return m.v(x, y, z, n, c, MAT[mat], ao);
    };
    for (let k = 0; k < many; k++) {
      const front = [-ux, -uy, 0.2];
      m.quad(v(k, -1, k + 1, LEVEL), v(k + 1, -1, k + 1, LEVEL), v(k + 1, 1, k + 1, LEVEL), v(k, 1, k + 1, LEVEL));
      m.quad(v(k, -1, k, front, 0.6), v(k, -1, k + 1, front, 0.85), v(k, 1, k + 1, front, 0.85), v(k, 1, k, front, 0.6));
      const [left, right] = [-1, 1].map(o => { const n = [uy * o, -ux * o, 0.2]; return [v(k, o, k, n, 0.7), v(k + 1, o, k + 1, n, 0.8), v(k, o, k + 1, n, 0.8)]; });
      m.tri(left[0], left[1], left[2]);
      m.tri(right[0], right[2], right[1]);
    }
  }
  // The map's bridges: each a band on its deck, but where it is ours (road.js), with its lines.
  for (const r of sides) {
    if (r.bridge !== 1) continue;
    const c = hex(r.q.colour), { hw } = r;
    for (const { i, j } of r.runs) {
      const P = r.P.slice(i, j + 1), pts = P.map(p => [p.x, p.y]);
      if (P.at(-1).s - P[0].s < 0.5) continue;
      if (!r.ours) for (let t = 0; t + 1 < P.length; t++) {
        const A = P[t], B = P[t + 1];
        if (!mine((A.x + B.x) / 2, (A.y + B.y) / 2)) continue;
        const b = blockAt((A.x + B.x) / 2, (A.y + B.y) / 2), m = meshOf(b, 'road');
        const v = [[A.x - A.rx * hw, A.y - A.ry * hw, A.z], [B.x - B.rx * hw, B.y - B.ry * hw, B.z], [B.x + B.rx * hw, B.y + B.ry * hw, B.z],
          [A.x + A.rx * hw, A.y + A.ry * hw, A.z]].map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, LEVEL, c, MAT[r.q.mat]); });
        m.quad(v[0], v[1], v[2], v[3]);
      }
      lines(pts, hasOf(pts, r), hw, { zf: r.zOf, on: r.ours, deck: true });
    }
  }
}

// The squares of `size` m that a box [x0, y0, x1, y1] lies in, by their keys.
function squares(box, size, fn) {
  const [i0, j0, i1, j1] = box.map(v => Math.floor(v / size));
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) fn(cellKey(i, j));
}

// Which road runs at a place on them, by which it is laid and worn there: at(x, y, { colour, of }), a straight piece of one: it begins at (x, y), m
// along that road, runs (ux, uy), and faces up(x, y), along by its slope and level from side to side. It is the one whose edge is furthest beyond
// that place, of those of that colour and material if any is; and where one gives way to a main road that is it.
function runsOf({ ways, far2, G, boxOf }) {
  const runs = new Map(), SQUARE = 12, CLOSE = 40 /* m from our road */, REACH = 8 /* m from its edge, out to a kerb */;
  for (const w of ways) if (!w.gone) {
    const main = new Map(w.knots.filter(J => J.main && !J.main.some(i => J.arms[i].way === w)).map(J => [spot(J.at), Math.max(...J.main.map(i => J.arms[i].w))]));
    let m = 0;
    const at = w.pts.map((p, i) => (m += i ? Math.hypot(p[0] - w.pts[i - 1][0], p[1] - w.pts[i - 1][1]) : 0));
    const gaps = w.pts.flatMap((p, i) => { const o = main.get(spot(p)); return o ? [[at[i] - o, at[i] + o]] : []; });
    for (let i = 1; i < w.pts.length; i++) if (far2(...w.pts[i - 1]) < CLOSE || far2(...w.pts[i]) < CLOSE) {
      const [[x0, y0], [x1, y1]] = [w.pts[i - 1], w.pts[i]], l = at[i] - at[i - 1], ux = (x1 - x0) / l, uy = (y1 - y0) / l;
      const up = (x, y) => { const g = ((G.at(x + ux * 2.5, y + uy * 2.5) - G.at(x - ux * 2.5, y - uy * 2.5)) * EX) / 5; return [-g * ux, -g * uy, 1]; };
      let parts = l > 0.01 ? [[at[i - 1], at[i]]] : [];
      for (const [g, h] of gaps) if (g < at[i] && h > at[i - 1]) parts = parts.flatMap(([a, b]) => [[a, Math.min(b, g)], [Math.max(a, h), b]]).filter(([a, b]) => b - a > 0.01);
      for (const [a, b] of parts) {
        const t = a - at[i - 1], run = { x: x0 + ux * t, y: y0 + uy * t, ux, uy, l: b - a, m: a, up, hw: w.r.hw, q: w.r.q };
        squares(boxOf([[run.x, run.y], [run.x + ux * run.l, run.y + uy * run.l]], w.r.hw + REACH), SQUARE, k => (runs.get(k) || runs.set(k, []).get(k)).push(run));
      }
    }
  }
  return (x, y, { colour, of }) => {
    let best = null, least = Infinity;
    for (const r of runs.get(cellKey(Math.floor(x / SQUARE), Math.floor(y / SQUARE))) || []) {
      const t = Math.min(r.l, Math.max(0, (x - r.x) * r.ux + (y - r.y) * r.uy)), u = r.x + r.ux * t - x, v = r.y + r.uy * t - y;
      const off = Math.sqrt(u * u + v * v) - r.hw + (r.q.colour === colour && r.q.mat === of ? 0 : 2 * REACH);
      if (off < least) { least = off; best = r; }
    }
    return best;
  };
}

// A line [[x, y]] from a to b m along it.
function piece(line, a, b) {
  const out = [];
  for (let i = 1, s = 0; i < line.length && s < b; i++) {
    const [p, q] = [line[i - 1], line[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]), at = m => [p[0] + ((q[0] - p[0]) * (m - s)) / l, p[1] + ((q[1] - p[1]) * (m - s)) / l];
    if (s + l > a && l > 1e-6) { if (!out.length) out.push(s >= a ? p : at(a)); out.push(s + l <= b ? q : at(b)); }
    s += l;
  }
  return out;
}

// A line without the points that lie on it as straight as it is drawn, in pieces of 10 m at most.
function thin(line) {
  const out = [line[0]];
  for (let i = 1, a = 0; i + 1 < line.length; i++) {
    const far = Math.hypot(line[i + 1][0] - line[a][0], line[i + 1][1] - line[a][1]) > 10;
    if (!far && line.slice(a + 1, i + 1).every(p => toLine(p[0], p[1], line[a], line[i + 1]) < 0.01)) continue;
    out.push(line[i]);
    a = i;
  }
  return [...out, line.at(-1)];
}

// Along a line [[x, y]], half m to each side of it: quads [[x, y] × 4], on its left first, each of 20 m at most.
function stripsAlong(line, half) {
  const out = [];
  for (let i = 1; i < line.length; i++) {
    const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]], l = Math.hypot(x1 - x0, y1 - y0), many = Math.ceil(l / 20), nx = (-(y1 - y0) / l) * half, ny = ((x1 - x0) / l) * half;
    const at = (t, s) => [x0 + ((x1 - x0) * t) / many + nx * s, y0 + ((y1 - y0) * t) / many + ny * s];
    for (let k = 0; k < many && l > 1e-6; k++) out.push([at(k, 1), at(k, -1), at(k + 1, -1), at(k + 1, 1)]);
  }
  return out;
}
