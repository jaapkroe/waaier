// Which of the map's roads ours rides (docs/world3d.md, "The roads"): each
// of them lies on our line there, and at each junction we pass it is known
// whether we keep to its main road or turn off it.
import { follow } from '../follow.js';
import { segDist2 } from '../geom.js';
import { mainOf, rankOf, wayOut } from '../junction.js';
import { lookOf } from './classes.js';
import { ROAD_STEP } from './levels.js';
import { smooth, spot } from './maths.js';

const FOOT = /footway|path|steps|bridleway|sidewalk|pedestrian/;
const EVERY = 4;             // samples from one point of ours to the next, by which its roads are looked for
const JOINS = 30;            // m along them from where ours leaves one road and comes onto the next to the point they share, at most; and the
                             // least a stretch without a road of the map is to have one of its own
const FREE = 10;
const ASIDE = 5;             // m from ours to the map's line of its road, on average, at most

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// How far along a line each of its points is, m.
const along = pts => { let m = 0; return pts.map((p, i) => (m += i ? far(p, pts[i - 1]) : 0)); };

// Lays the map's roads on ours where we ride them: W.world.roads anew, each
// point of theirs moved onto our line and ours' samples between them, but not
// where we turn; cut where ours is a bridge (its flag for that is ours), and
// where a road begins to look otherwise (stretches.js). Ours looks as the
// road it rides. Where the map has none under it there is one of ours. Gives:
//   rides(a, b)   our sample by a piece of such a road, from its point a to the next, or undefined where we do not ride it; ride(a, b, n) says it is n
//   lookOn(r)     how such a road looks (lookOf)
//   origin        of each such road the map's it was
//   passes        by its place (spot), of each junction of the map's we pass: [{ n: our sample there, on: whether we keep to its main road,
//                 bend: how much we turn there, degrees }]
export const HELD = 20;  // m along ours from where we turn off a road: up to FREE the map's roads keep their place, and from there on they lie on ours
export const BENT = 20;  // degrees: less is no turn
export function layRidden(W) {
  const { road, between, nearRoad, near, deck, onRoad, S, hintsAlong, dress, world } = W, N = road.length, roads = world.roads || [];
  const by = roads.filter(([, , pts]) => pts.some((p, i) => {
    for (let q = pts[i - 1] || p, m = Math.max(1, Math.ceil(far(p, q) / 20)), t = 1; t <= m; t++) {
      if (nearRoad(q[0] + ((p[0] - q[0]) * t) / m, q[1] + ((p[1] - q[1]) * t) / m, 25).n >= 0) return true;
    }
    return false;
  })).map(r => ({ r, pts: r[2], line: r[2].flat(), m: along(r[2]), foot: FOOT.test(r[0]), runs: [], more: [] }));
  // Our sample nearest to a place, of those within `wide` of n.
  const nearest = (p, n, wide) => {
    let best = Infinity, at = Math.min(N - 1, Math.max(0, n));
    for (let k = Math.max(0, n - wide); k <= Math.min(N - 1, n + wide); k++) { const d = far([road[k].x, road[k].y], p); if (d < best) { best = d; at = k; } }
    return at;
  };
  // The stretches ridden, in turn: of road `of` from m0 to m1 along it, by ours from sample n0 to n1, `way` along it (1) or back; `at`: [sample, m]
  // of each point of ours looked at; `from` where the one before it is on another road with a point in common: that one, and which point of each it is.
  let runs = [];
  const places = new Map(), off = (a, i, m) => Math.abs(by[a].m[i] - m);
  by.forEach(({ pts }, of) => pts.forEach((p, i) => { const k = spot(p); (places.get(k) || places.set(k, []).get(k)).push([of, i]); }));
  // Where road a, near m along it, goes over into road b: [[a, its point there, b, its point there]], or by one between them, two of those.
  const onto = (a, b, ma, mb) => {
    let best = null, least = JOINS;
    by[a].pts.forEach((p, i) => {
      if (off(a, i, ma) < least) for (const [k, j] of places.get(spot(p))) {
        if (k === b && off(a, i, ma) + off(b, j, mb) < least) { least = off(a, i, ma) + off(b, j, mb); best = [[a, i, b, j]]; }
        if (k !== a && k !== b) by[k].pts.forEach((q, u) => {
          for (const [o, v] of places.get(spot(q))) {
            const c = off(a, i, ma) + off(k, u, by[k].m[j]) + off(b, v, mb);
            if (o === b && u !== j && c < least) { least = c; best = [[a, i, k, j], [k, u, b, v]]; }
          }
        });
      }
    });
    return best;
  };
  for (let a = 0, b; a < N; a = b + 1) {
    b = a;
    const out = n => between[n] || !near.inside(road[n].x, road[n].y);
    if (out(a)) continue;
    while (b + 1 < N && !out(b + 1)) b++;
    const at = Array.from({ length: Math.ceil((b - a) / EVERY) + 1 }, (_, i) => Math.min(b, a + i * EVERY)), on = follow(by, at.map(n => road[n].x), at.map(n => road[n].y));
    let cur = null;
    on.forEach((q, i) => {
      if (!q) { cur = null; return; }
      const [of, m] = q, n = at[i], w = cur && Math.sign(m - cur.m1);
      if (cur?.of === of && (!cur.way || !w || w === cur.way || Math.abs(m - cur.m1) < 3)) { cur.way ||= w; cur.m1 = m; cur.n1 = n; cur.at.push([n, m]); return; }
      const next = { of, m0: m, m1: m, n0: n, n1: n, at: [[n, m]], way: 0, from: null }, steps = cur && cur.of !== of && onto(cur.of, of, cur.m1, m);
      if (cur?.of === of) next.m0 = cur.m1;
      for (const [a, i, b, j] of steps || []) {
        const at = by[a].pts[i], k = nearest(at, n, 3 * EVERY), to = b === of ? next : { of: b, at: [], way: 0 }, m = by[b].m[j];
        Object.assign(cur, { m1: by[a].m[i], n1: k, to });
        cur.at.push([k, cur.m1]);
        Object.assign(to, { m0: m, n0: k, from: [cur, i, j] });
        to.at.unshift([k, m]);
        if (to !== next) runs.push(to);
        cur = to;
      }
      runs.push((cur = next));
    });
  }
  // But not one that only lies beside ours where the map has none under it: too far off all along, or across it; or of another class than
  // the ride has there, but for a short one from one road to the next. Nor on where it leaves ours and there is none to go on.
  for (const q of runs) {
    const { pts, r } = by[q.of], long = (q.n1 - q.n0) * ROAD_STEP;
    q.off = q.at.map(([n]) => Math.sqrt(pts.reduce((d, p, i) => (i ? Math.min(d, segDist2(road[n].x, road[n].y, ...pts[i - 1], ...p)) : d), Infinity)));
    q.mean = q.off.reduce((s, d) => s + d, 0) / q.off.length;
    q.other = q.at.filter(([n]) => road[n].k && road[n].k !== r[0]).length > q.at.length / 2;
    q.gone = q.mean > ASIDE || Math.abs(q.m1 - q.m0) < long / 2 || (q.other && long > JOINS);
  }
  const joined = q => !!q && !q.gone;
  for (const q of runs) if (q.other && !(joined(q.from?.[0]) && joined(q.to))) q.gone = true;
  runs = runs.filter(q => !q.gone);
  for (const q of runs) {
    const { at, off } = q, leaves = i => at.length > 1 && off.at(i) > q.mean + 1.5;
    if (!joined(q.from?.[0])) { q.from = null; while (leaves(0)) { off.shift(); at.shift(); } [q.n0, q.m0] = at[0]; }
    if (!joined(q.to)) { while (leaves(-1)) { off.pop(); at.pop(); } [q.n1, q.m1] = at.at(-1); }
    q.way = Math.sign(q.m1 - q.m0) || q.way || 1;
    [q.lo, q.hi] = [Math.min(q.m0, q.m1), Math.max(q.m0, q.m1)];
  }
  // Ours by a place m along a run's road: its sample there, more or less.
  const sampleAt = (q, m) => Math.round(q.n0 + ((m - q.m0) / (q.m1 - q.m0 || 1)) * (q.n1 - q.n0));
  const sample = (q, p, m) => nearest(p, sampleAt(q, m), 8);
  // The junctions we pass: whether the way we come and the way we go on are the main road by the map (junction.js).
  const arms = new Map(), passes = new Map(), turns = [];
  by.forEach(({ r, pts }, of) => pts.forEach((p, i) => {
    const at = spot(p), list = arms.get(at) || arms.set(at, []).get(at), rank = rankOf(r[0], r[1]);
    if (i) list.push({ of, i, way: -1, rank, line: pts.slice(0, i + 1).reverse() });
    if (i < pts.length - 1) list.push({ of, i, way: 1, rank, line: pts.slice(i) });
  }));
  const pass = (p, n, back, ahead) => {
    const list = arms.get(spot(p)).map(a => ({ ...a, u: wayOut(a.line, 8) })).filter(a => a.u);
    const which = ([of, i, way]) => list.findIndex(a => a.of === of && a.i === i && a.way === way);
    const I = which(back), O = which(ahead);
    if (list.length < 3 || I < 0 || O < 0) return;
    list.forEach((a, i) => { a.from = list.findIndex((o, j) => j !== i && o.of === a.of && o.i === a.i); });
    const main = mainOf(list), on = !!main && main.includes(I) && main.includes(O);
    const bend = 180 - (Math.acos(Math.max(-1, Math.min(1, list[I].u[0] * list[O].u[0] + list[I].u[1] * list[O].u[1]))) * 180) / Math.PI;
    if (!on && bend >= BENT) turns.push(n);
    (passes.get(spot(p)) || passes.set(spot(p), []).get(spot(p))).push({ n, on, bend });
  };
  for (const q of runs) {
    const { pts, m } = by[q.of];
    if (q.from) { const [o, i, j] = q.from; pass(pts[j], nearest(pts[j], q.n0, 8), [o.of, i, -o.way], [q.of, j, q.way]); }
    pts.forEach((p, i) => { if (m[i] > q.lo + 0.01 && m[i] < q.hi - 0.01) pass(p, sample(q, p, m[i]), [q.of, i, -q.way], [q.of, i, q.way]); });
  }
  // How much a road of the map lies on ours at sample n, 0..1, and a place of it (where all that meet there go).
  const held = n => turns.reduce((w, t) => Math.min(w, smooth(FREE, HELD, Math.abs(t - n) * ROAD_STEP)), 1), moved = new Map();
  const move = (p, n) => {
    const at = spot(p), w = held(n);
    if (moved.has(at) || !w) return;
    let best = null;
    for (const [a, b] of [[road[n - 1], road[n]], [road[n], road[n + 1]]]) if (a && b) {
      const dx = b.x - a.x, dy = b.y - a.y, t = Math.min(1, Math.max(0, ((p[0] - a.x) * dx + (p[1] - a.y) * dy) / (dx * dx + dy * dy || 1))), to = [a.x + dx * t, a.y + dy * t];
      if (!best || far(to, p) < far(best, p)) best = to;
    }
    moved.set(at, [p[0] + (best[0] - p[0]) * w, p[1] + (best[1] - p[1]) * w]);
  };
  // Of each run its points (in ride's order), each { m, n }, with ours' own at an end that is no point of the map's, and ours between them; not where
  // an earlier one was already.
  const rode = new Uint8Array(N);
  for (const q of runs) {
    const o = by[q.of], own = o.m.map((m, i) => ({ m, p: o.pts[i] })).filter(({ m }) => m >= q.lo - 0.01 && m <= q.hi + 0.01).map(e => ({ ...e, n: sample(q, e.p, e.m) }));
    const free = m => !o.runs.some(r => m > r.lo - 0.01 && m < r.hi + 0.01), add = (m, n) => { if (free(m) && held(n) === 1) o.more.push({ m, p: [road[n].x, road[n].y] }); };
    for (const { p, n } of own) move(p, n);
    if (q.way < 0) own.reverse();
    for (const [m, n, end] of [[q.m0, q.n0, 0], [q.m1, q.n1, -1]]) {
      const by2 = own.at(end);
      if (by2 && Math.abs(by2.m - m) < 0.02) continue;
      add(m, n);
      if (end) own.push({ m, n }); else own.unshift({ m, n });
    }
    for (let i = 1; i < own.length; i++) {
      const [a, b] = [own[i - 1], own[i]];
      for (let n = a.n + 1; n < b.n; n++) add(a.m + ((b.m - a.m) * (n - a.n)) / (b.n - a.n), n);
    }
    rode.fill(1, own[0].n, own.at(-1).n + 1);
    o.runs.push(q);
  }
  // Our sample by each piece ridden, by the places of its two ends.
  const ridden = new Map(), rides = (a, b) => ridden.get(spot(a))?.get(spot(b)), ride = (a, b, n) => {
    for (const [p, q] of [[spot(a), spot(b)], [spot(b), spot(a)]]) (ridden.get(p) || ridden.set(p, new Map()).get(p)).set(q, n);
  };
  const at = p => moved.get(spot(p)) || p, looks = new Map(), origin = new Map(), out = [];
  // How a road looks m along it, { k, q }: another look for each other thing that stretches.js says of it.
  const lookAlong = r => {
    const has = hintsAlong(r[2]).map(([, to, own]) => [to, { k: r[0], q: lookOf(r, S, own) }]);
    return m => has.find(([to]) => m < to)[1];
  };
  // A road of these points, each m along it and of which on(i) is our sample by the piece from i - 1 to i, in parts.
  const cut = (r, pts, m, on, look) => {
    for (let i = 1, a = 0, was = null; i <= pts.length; i++) {
      const n = i < pts.length ? on(i) : undefined, is = i < pts.length ? { ...look((m[i - 1] + m[i]) / 2), bridge: n === undefined ? r[3] : deck[n] ? 1 : 0 } : null;
      if (n !== undefined) ride(pts[i - 1], pts[i], n);
      if (was && (!is || is.q !== was.q || !is.bridge !== !was.bridge)) {
        const part = [was.k, r[1], pts.slice(a, i), was.bridge, ...r.slice(4)];
        out.push(part);
        origin.set(part, r);
        looks.set(part, was.q);
        a = i - 1;
      }
      was = is;
    }
  };
  // A short link on foot from the one road we ride to the next looks as that before it: else ours has a neck there.
  for (const q of runs) if (q.from && by[q.of].foot && (q.n1 - q.n0) * ROAD_STEP < JOINS) { const [o] = q.from; q.like = o.like || lookAlong(by[o.of].r)(o.m1); }
  const mine = new Map(by.map(o => [o.r, o]));
  for (const r of roads) {
    const o = mine.get(r), its = lookAlong(r), look = m => o?.runs.find(q => q.like && m > q.lo && m < q.hi)?.like || its(m);
    if (!o) { if (r[2].length > 1) cut(r, r[2], along(r[2]), () => undefined, look); continue; }
    // As the map has it ours looks there too.
    for (const q of o.runs) for (let n = q.n0; n <= q.n1; n++) {
      const p = road[n], as = q.like || look(q.m0 + ((n - q.n0) * (q.m1 - q.m0)) / (q.n1 - q.n0 || 1));
      Object.assign(p, as, { has: dress(as.k, as.q, p.own) });
    }
    // Of two on one place one stays: the map's, where others may meet it.
    const all = [...o.pts.map((p, i) => ({ m: o.m[i], p: at(p), map: true })), ...o.more].sort((a, b) => a.m - b.m), close = (a, b) => far(a.p, b.p) < 0.1;
    const list = all.filter((e, i) => e.map || !(all[i - 1]?.map && close(all[i - 1], e)) && !(all[i + 1]?.map && close(all[i + 1], e)))
      .filter((e, i, left) => !i || !close(e, left[i - 1]));
    cut(r, list.map(e => e.p), list.map(e => e.m), i => {
      const m = (list[i - 1].m + list[i].m) / 2, q = o.runs.find(q => m > q.lo && m < q.hi);
      return q && sample(q, [(list[i - 1].p[0] + list[i].p[0]) / 2, (list[i - 1].p[1] + list[i].p[1]) / 2], m);
    }, look);
  }
  // Ours where the map has no road; it meets those that have a point on it.
  const met = new Map();
  for (const { pts } of by) for (const p of pts) {
    const { n, d } = nearRoad(p[0], p[1], 1), q = road[n];
    if (q && d < 1) met.set(spot(p), { n: n + ((p[0] - q.x) * q.sa + (p[1] - q.y) * q.ca) / ROAD_STEP, p: at(p) });
  }
  for (let a = 0, b; a < N; a = b + 1) {
    b = a;
    const none = n => !rode[n] && !onRoad[n];
    if (!none(a)) continue;
    while (b + 1 < N && none(b + 1)) b++;
    if ((b - a) * ROAD_STEP < JOINS) continue;
    const [from, to] = [Math.max(0, a - 1), Math.min(N - 1, b + 1)], { k, surf, q } = road[(a + b) >> 1], points = [...met.values()].filter(({ n }) => n > from && n < to);
    const own = road.slice(from, to + 1).map((q, i) => ({ n: from + i, p: [q.x, q.y] })).filter(({ n, p }) => n === from || n === to || !points.some(o => far(o.p, p) < 0.5));
    const list = [...own, ...points].sort((q, r) => q.n - r.n);
    cut([k, surf], list.map(q => q.p), list.map(q => q.n * ROAD_STEP), i => Math.floor(list[i - 1].n), () => ({ k, q }));
  }
  Object.assign(W, {
    world: { ...world, roads: out }, rides, ride, lookOn: r => looks.get(r) || lookOf(r, S), origin,
    passes: new Map([...passes].map(([k, list]) => [moved.has(k) ? spot(moved.get(k)) : k, list])),
  });
}
