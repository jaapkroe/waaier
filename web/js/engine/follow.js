// Which of the map's roads a route rides, at each of its points (bake.js;
// docs/world3d.md, "The road's surface"): not the nearest there, but the
// likeliest way along roads that join. So a road beside it, or one it
// crosses, is not taken for it, and a long road it rides a part of is.

import { Lines, along, project } from './geom.js';

export const NEAR = 15;  // m from the route at most: a road it may ride
const OFF = 2;           // m a route lies beside its road, more or less
const TURN = 2;          // what a road square to the route costs
const FOOT = 1;          // what a footway costs: the road beside it is likelier
const DETOUR = 1.5;      // m the way along the roads is longer or shorter than the route, for a cost of 1
const REACH = 60;        // m along the roads looked from one point to the next
const JUMP = 60;         // what it costs to go on where no road joins on

// roads: [{ line: [x, y, x, y, …], foot: whether it is for walking }]; roads
// join where their lines share a point, as Overture's do. xs, ys: the
// route's points. Of each point [road's number, m along it], or null where
// no road is near: the cheapest way through them all (Viterbi's).
export function follow(roads, xs, ys) {
  // The roads cut where they join: pieces from one node to the next.
  const key = (l, i) => `${l[i].toFixed(2)},${l[i + 1].toFixed(2)}`, used = new Map();
  for (const { line } of roads) for (let i = 0; i < line.length; i += 2) used.set(key(line, i), (used.get(key(line, i)) ?? 0) + 1);
  const pieces = [], at = new Map();
  for (const [road, { line, foot }] of roads.entries()) {
    for (let i = 2, m = 0, from = 0, s = 0, a = key(line, 0); i < line.length; i += 2) {
      m += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
      const b = key(line, i);
      if ((used.get(b) < 2 && i + 2 < line.length) || m - from < 0.01) continue;
      const p = { road, foot, from, a, b, line: line.slice(s, i + 2), long: m - from };
      for (const n of [a, b]) (at.get(n) ?? at.set(n, []).get(n)).push(p);
      pieces.push(p);
      from = m; s = i; a = b;
    }
  }
  // How far each node within REACH of node n lies from it, along the roads.
  const known = new Map();
  const from = n => {
    if (known.has(n)) return known.get(n);
    const far = new Map(), todo = [[0, n]];
    while (todo.length) {
      const [d, k] = todo.splice(todo.reduce((b, t, i) => (t[0] < todo[b][0] ? i : b), 0), 1)[0];
      if (far.has(k)) continue;
      far.set(k, d);
      for (const p of at.get(k)) { const o = p.a === k ? p.b : p.a; if (!far.has(o) && d + p.long <= REACH) todo.push([d + p.long, o]); }
    }
    known.set(n, far);
    return far;
  };
  // From one place on the roads to another, along them.
  const way = (p, q) => {
    let d = p.piece === q.piece ? Math.abs(p.m - q.m) : Infinity;
    for (const [n, s] of [[p.piece.a, p.m], [p.piece.b, p.piece.long - p.m]]) {
      const far = from(n);
      for (const [o, t] of [[q.piece.a, q.m], [q.piece.b, q.piece.long - q.m]]) d = Math.min(d, s + (far.get(o) ?? Infinity) + t);
    }
    return d;
  };
  const lines = new Lines(pieces.map(p => p.line)), N = xs.length, ways = [];
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), dx = xs[b] - xs[a], dy = ys[b] - ys[a], l = Math.hypot(dx, dy) || 1, here = [];
    lines.near(xs[i], ys[i], NEAR, (k, d) => {
      const piece = pieces[k], m = project(piece.line, xs[i], ys[i]), p = along(piece.line, Math.max(0, m - 1)), q = along(piece.line, Math.min(piece.long, m + 1));
      const same = Math.abs((q[0] - p[0]) * dx + (q[1] - p[1]) * dy) / (l * (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1));
      here.push({ piece, m, cost: (d / OFF) ** 2 / 2 + TURN * (1 - same) + (piece.foot ? FOOT : 0), was: null });
    });
    const before = ways[i - 1], step = Math.hypot(xs[i] - xs[a], ys[i] - ys[a]);
    if (before?.length) for (const q of here) {
      let best = Infinity;
      for (const p of before) {
        const t = p.cost + Math.min(JUMP, Math.abs(way(p, q) - step) / DETOUR);
        if (t < best) { best = t; q.was = p; }
      }
      q.cost += best;
    }
    ways.push(here);
  }
  // Back from the cheapest at its end (or where no road is near).
  const out = Array(N).fill(null);
  for (let i = N - 1, p = null; i >= 0; i--) {
    p ??= ways[i].reduce((a, b) => (a && a.cost <= b.cost ? a : b), null);
    if (p) out[i] = [p.piece.road, p.piece.from + p.m];
    p = p?.was ?? null;
  }
  return out;
}
