// Exploring: riding alone through a route's world and choosing one's turns
// (docs/world3d.md, "Exploring"). graphOf(world): the roads one can ride in it,
// joined where the map joins them, with their heights. Explorer: the road that
// grows as one rides it, a route as any other (route.js) that always lies
// some way ahead of the rider, and the turns off it.
import { surfaces } from './world/classes.js';
import { M } from './world/levels.js';
import { spot, wrap } from './world/maths.js';

const STEP = 10;     // m between the points of the route, and between the heights of a road at most
// Not for a bicycle; and what one rides only where the picked route itself does.
const NEVER = /^(motorway|steps|footway|pedestrian|bridleway|unknown)$/, SELDOM = /^(trunk|path)$/;
const EDGE = 300;    // m inside the edge of the world the roads end
const SMOOTH = 48;   // rounds of smoothing the heights: as much as a route's over 120 m (route.js's withHeights)
const STEEP = 0.2, FAR = 100; // a road that climbs more than this over so many m is no road to ride
const STEP_MOST = 0.18; // and between two of its heights no more than this

// {lat0, lon0, nodes: [[x, y]], edges: [{a, b, k, on, bridge, len, p, m, z}], at}: roads from node a to node b, of class k and surface on,
// through the points p, m[i] along it; z: its heights at even distances, both ends too. at: of each node its roads, [edge, 1 from a or -1
// from b]. In m east and north of (lat0, lon0).
export function graphOf(world) {
  const rides = new Set((world.own || []).map(o => o?.[0])), { near } = world;
  const [x0, x1, y0, y1] = [near.x0 + EDGE, near.x0 + near.w * near.cell - EDGE, near.y1 - near.h * near.cell + EDGE, near.y1 - EDGE];
  const lines = [];
  for (const [k, on, pts, bridge, walk] of world.roads || []) {
    if (NEVER.test(k) || (SELDOM.test(k) && !rides.has(k)) || walk) continue;
    for (const p of within(pts, x0, x1, y0, y1)) lines.push({ k, on: on || '', bridge: bridge === 1, p });
  }
  // Cut where another begins, ends or crosses at a point of its own.
  const ways = new Map();
  for (const { p } of lines) p.forEach((q, i) => ways.set(spot(q), (ways.get(spot(q)) || 0) + (i > 0) + (i < p.length - 1)));
  const nodes = [], ids = new Map(), edges = [];
  const node = q => { const k = spot(q); if (!ids.has(k)) { ids.set(k, nodes.length); nodes.push(q); } return ids.get(k); };
  for (const { p, ...of } of lines) for (let s = 0, i = 1; i < p.length; i++) {
    if (i < p.length - 1 && ways.get(spot(p[i])) === 2) continue;
    const q = p.slice(s, i + 1), m = [0];
    for (let j = 1; j < q.length; j++) m.push(m[j - 1] + Math.hypot(q[j][0] - q[j - 1][0], q[j][1] - q[j - 1][1]));
    s = i;
    if (m.at(-1) > 0.05) edges.push({ ...of, a: node(q[0]), b: node(q.at(-1)), len: m.at(-1), p: q, m });
  }
  heights(near, nodes, edges);
  const good = edges.filter(e => !tooSteep(e)), at = nodes.map(() => []);
  good.forEach((e, i) => { at[e.a].push([i, 1]); at[e.b].push([i, -1]); });
  return { lat0: world.lat0, lon0: world.lon0, nodes, edges: good, at };
}

// The parts of a line in the box, cut off at its edge.
function within(pts, x0, x1, y0, y1) {
  const inside = ([x, y]) => x > x0 && x < x1 && y > y0 && y < y1, out = [];
  if (pts.every(inside)) return [pts];
  // Where from a, in it, to b it leaves it.
  const cut = (a, b) => {
    const t = Math.min(...[[a[0], b[0], x0], [a[0], b[0], x1], [a[1], b[1], y0], [a[1], b[1], y1]].map(([u, v, w]) => (u !== v && (w - u) / (v - u) >= 0 ? (w - u) / (v - u) : 1)));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  let on = null;
  pts.forEach((q, i) => {
    const now = inside(q);
    if (now && !on) out.push(on = i ? [cut(q, pts[i - 1])] : []);
    if (now) on.push(q);
    else if (on) { on.push(cut(pts[i - 1], q)); on = null; }
  });
  return out.filter(p => p.length > 1);
}

// Each road's heights: the ground's, straight over the bridges, smoothed along the roads and over their junctions, so that a road is as
// high wherever one comes from, and ridden again.
function heights(near, nodes, edges) {
  // All of them in one list: the nodes', then each road's own between its ends.
  const z = nodes.map(q => near.at(...q)), pairs = [];
  const land = new Uint8Array(nodes.length); // the nodes a road on the ground comes to
  for (const e of edges) {
    const n = Math.max(1, Math.round(e.len / STEP)), ids = (e.z = [e.a]);
    for (let i = 1; i < n; i++) { ids.push(z.length); z.push(near.at(...pointOf(e, (e.len * i) / n))); }
    ids.push(e.b);
    if (!e.bridge) land[e.a] = land[e.b] = 1;
    for (let i = 1; i <= n; i++) pairs.push(ids[i - 1], ids[i]);
  }
  // A bridge, of one road or of more on end, runs from land to land: each of its points as high as those are, the nearer the more.
  const over = new Map();
  for (const e of edges) if (e.bridge) for (let i = 1; i < e.z.length; i++) {
    const [a, b] = [e.z[i - 1], e.z[i]], l = e.len / (e.z.length - 1);
    for (const [u, v] of [[a, b], [b, a]]) (over.get(u) || over.set(u, []).get(u)).push([v, l]);
  }
  const banks = [...over.keys()].filter(i => land[i]), sums = new Map();
  for (const bank of banks) {
    const far = new Map([[bank, 0]]);
    for (const [u, d] of far) for (const [v, l] of over.get(u)) {
      if (far.has(v) || land[v]) continue;
      far.set(v, d + l);
      const s = sums.get(v) || sums.set(v, [0, 0]).get(v);
      s[0] += z[bank] / (d + l); s[1] += 1 / (d + l);
    }
  }
  for (const [i, [s, w]] of sums) z[i] = s / w;
  const sum = new Float64Array(z.length), count = new Float64Array(z.length);
  for (let i = 0; i < pairs.length; i++) count[pairs[i]]++;
  for (let r = 0; r < SMOOTH; r++) {
    sum.fill(0);
    for (let i = 0; i < pairs.length; i += 2) { const a = pairs[i], b = pairs[i + 1]; sum[a] += z[b]; sum[b] += z[a]; }
    for (let i = 0; i < z.length; i++) if (count[i]) z[i] = (z[i] + sum[i] / count[i]) / 2;
  }
  // A step steeper than a road is, where it lies on a slope too narrow for the height map, comes out of what lies on both sides of it.
  const steps = edges.flatMap(({ len, z: ids }) => ids.slice(1).map((b, i) => [ids[i], b, (STEP_MOST * len) / (ids.length - 1)]));
  for (let r = 0, more = true; r < 200 && more; r++) {
    more = false;
    for (const [a, b, most] of steps) {
      const by = z[b] - z[a], off = (Math.abs(by) - most) / 2;
      if (off > 0.005) { z[a] += Math.sign(by) * off; z[b] -= Math.sign(by) * off; more = true; }
    }
  }
  for (const e of edges) e.z = Float32Array.from(e.z, i => z[i]);
}
function tooSteep({ len, z }) {
  const n = z.length - 1, k = Math.min(n, Math.ceil((FAR * n) / len));
  for (let i = 0; i + k <= n; i++) if (Math.abs(z[i + k] - z[i]) > (STEEP * len * k) / n) return true;
  return false;
}

// Where d m along a road is.
function pointOf({ p, m }, d) {
  let i = 1;
  while (i < p.length - 1 && m[i] < d) i++;
  const [a, b] = [p[i - 1], p[i]], t = Math.min(1, Math.max(0, (d - m[i - 1]) / (m[i] - m[i - 1] || 1)));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

const AHEAD = 1500, MORE = 100; // m the road lies ahead of the rider at least; and is laid on at a time
const BEHIND = 300;   // m of it behind the rider in a window
const START = 150;    // m of it behind the start, as startOf (route.js) has the line of a road that is no lap
const CLUSTER = 25;   // m: the junctions within this of one are one with it (a cycle path beside each road)
const LEAST = 15;     // m before a junction one chooses at the latest
const ON = 400;       // m a way must go on without turning back
const LIT = [70, 45]; // m before and after a junction, or where one turns round, that the way is lit
const WHOLE = 150;    // m from the road a window was made for its other roads are as finished as that (world/levels.js's LINES)
const SOON = 100, ROUND = 30; // m before the end of what is built one sees it, and turns round there if there is still no more
const CAME = 80;      // m at least that one then rides back as one came
const LEFT = 35, BACK = 150, FORK = 20; // degrees: from LEFT to BACK is a turn; of two ways on that differ by FORK the other is one too
const rad = Math.PI / 180;
// The larger road first; bicycles, tracks and paths are kinds of their own.
const RANK = ['service', 'living_street', 'residential', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk'];
const kindOf = k => (RANK.includes(k) ? 'road' : k);

// from: {lat, lon, dir} where one starts and which way one looks, degrees from the north. route: the road so far and AHEAD m on, a route
// that grows (route.js): START m of it lie behind the start.
export class Explorer {
  constructor(graph, { lat, lon, dir, name = '' }) {
    this.graph = graph;
    this.route = { name, loop: false, grows: 0, flat: false, step: STEP, n: 0, lat: [], lon: [], ele: [], total: 0, gain: 0 };
    this.own = [];     // of each point its road's class and surface, and whether it is on a bridge
    this.choice = null; // the turn that is chosen and can be taken back: {to, step: at whose end, plain: the steps without it}
    this.built = Infinity; // m along: up to where the world is built, while more of it is waited for (view/world3d.js)
    this.parted = 0;       // how often another road came ahead: by a choice, or where one turned round for want of a world
    this.deep = new Map();
    const [x, y] = this.#xy(lat, lon), first = nearest(graph, x, y, dir * rad);
    // The road behind the start: as if one rode off the other way, turned round.
    this.steps = this.#take([], [[first.e, -first.s]], first.s > 0 ? first.d - graph.edges[first.e].len : -first.d);
    this.#lay(this.steps, START);
    const last = this.steps.findIndex(q => q.end >= START), back = this.steps.slice(0, last + 1).reverse();
    this.steps = this.#take([], back.map(({ e, s }) => [e, -s]), START - back[0].end);
    this.go(START);
  }

  #xy(lat, lon) { const { lat0, lon0 } = this.graph; return [(lon - lon0) * M * Math.cos(lat0 * rad), (lat - lat0) * M]; }

  // The rider is d m along: the road goes on AHEAD m from there. Where the world is not built in time one turns round.
  go(d) {
    if (this.built > d && this.built < d + ROUND) this.#back(this.built, d);
    if (this.route.total < d + AHEAD) this.#on(d + AHEAD + MORE);
  }

  // Lays the road on to m along, and its points in the route from the last there is.
  #on(m) {
    this.#lay(this.steps, m);
    const { route, own, graph } = this, { lat0, lon0 } = graph, kx = M * Math.cos(lat0 * rad);
    for (let k = 0, i = route.n; i * STEP <= m; i++) {
      const d = i * STEP;
      while (this.steps[k].end < d) k++;
      const step = this.steps[k], q = graph.edges[step.e], u = along(step, d), [x, y] = pointOf(q, u);
      const f = (u / q.len) * (q.z.length - 1), j = Math.min(q.z.length - 2, Math.max(0, Math.floor(f)));
      route.lat.push(lat0 + y / M);
      route.lon.push(lon0 + x / kx);
      route.ele.push(q.z[j] + (q.z[j + 1] - q.z[j]) * (f - j));
      own.push([q.k, q.on, q.bridge]);
    }
    route.n = route.lat.length;
    route.total = (route.n - 1) * STEP;
    route.surface = surfaces({ own }, route);
    route.grows++;
  }

  // Lays steps on to m along, by the ways one rides without a choice.
  #lay(steps, m) {
    while (steps.at(-1).end < m) this.#take(steps, this.#ways(steps, steps.length - 1).on);
    return steps;
  }

  // The roads of a way after the last of steps, or from m along: each its road, which way, how far along it ends, and at how many m of its
  // road. Only at the end of the last of them one chooses again.
  #take(steps, way, from = steps.at(-1).end) {
    way.forEach(([e, s], i) => { const { len } = this.graph.edges[e]; steps.push({ e, s, end: (from += len), u: s > 0 ? len : 0, inner: i < way.length - 1 }); });
    return steps;
  }

  // The road ends m along, and one turns round there, for who is d m along: at first back over the road one came by, also through a
  // junction just before it, from where straight on may lead off what is built again.
  #back(m, d) {
    const i = this.steps.findIndex(q => q.end >= m), q = this.steps[i], u = along(q, m), { len } = this.graph.edges[q.e], way = [];
    const steps = [...this.steps.slice(0, i), { ...q, end: m, u, inner: true, ways: null }];
    for (let k = i - 1, far = q.s > 0 ? u : len - u; k > 0 && far < CAME && steps[k - 1].e !== steps[k].e; k--) {
      way.push([steps[k].e, -steps[k].s]);
      far += this.graph.edges[steps[k].e].len;
    }
    steps.push({ e: q.e, s: -q.s, end: m + (q.s > 0 ? u : len - u), u: q.s > 0 ? 0 : len, inner: !!way.length });
    this.choice = null;
    this.built = Infinity;
    this.#follow(this.#take(steps, way), d);
  }

  // From here on the road goes by these steps, for who is d m along: it stays up to where they part from those it had.
  #follow(steps, d) {
    const { route, own } = this, m = Math.max(route.total, d + AHEAD + MORE), n = Math.floor(parting(this.#lay(steps, m), this.steps) / STEP) + 1;
    this.steps = steps;
    this.parted++;
    for (const a of [route.lat, route.lon, route.ele, own]) a.length = Math.min(a.length, n);
    route.n = route.lat.length;
    this.#on(m);
  }

  // Where d m along steps is, east and north.
  #spot(steps, d) {
    const step = steps.find(q => q.end >= d) || steps.at(-1);
    return pointOf(this.graph.edges[step.e], along(step, d));
  }

  // The ways on at the end of step i of steps, each the roads it takes: {on, left, right}: on what one rides without a choice, there always (back,
  // where there is no other), left and right where there is one.
  #ways(steps, i) {
    const step = steps[i];
    if (step.ways) return step.ways;
    const { nodes, edges, at } = this.graph, to = ([e, s]) => (s > 0 ? edges[e].b : edges[e].a), J = to([step.e, step.s]);
    const back = [[step.e, -step.s]];
    if (at[J].length === 2) { // it only goes on
      const next = at[J].find(([e, s]) => e !== step.e || s === step.s);
      return (step.ways = { on: next ? [next] : back });
    }
    // Out of what lies within CLUSTER m of it, the nearest first.
    const seen = new Set([J]), out = [], heap = [{ n: J, way: [], far: 0 }];
    for (let q; (q = heap.sort((a, b) => a.far - b.far).shift());) for (const r of at[q.n]) {
      if (r[0] === step.e || q.way.some(([e]) => e === r[0])) continue;
      const far = q.far + edges[r[0]].len, n = to(r);
      if (far > CLUSTER) out.push({ way: [...q.way, r], far: q.far });
      else if (!seen.has(n)) { seen.add(n); heap.push({ n, way: [...q.way, r], far }); }
    }
    const [ax, ay] = this.#spot(steps, Math.max(0, step.end - 20)), [bx, by] = nodes[J], dir = Math.atan2(bx - ax, by - ay), now = this.#kind(steps, i);
    const all = out.filter(o => this.#goesOn(o.way.at(-1), ON, new Set([J]))).map(o => {
      const [e, s] = o.way.at(-1), q = edges[e], [px, py] = pointOf(q, s > 0 ? 0 : q.len), [qx, qy] = pointOf(q, s > 0 ? Math.min(30, q.len) : Math.max(0, q.len - 30));
      const turn = wrap(Math.atan2(qx - px, qy - py) - dir) / rad;
      return { ...o, turn, k: q.k, cost: (kindOf(q.k) !== kindOf(now) ? 4 : 0) + (q.k !== now ? 1.5 : 0) - 0.5 * RANK.indexOf(q.k) + o.far / 25 };
    }).filter(o => Math.abs(o.turn) <= BACK);
    // The likeliest of each: the same kind of road as now, the larger, the one that turns the least from where it should go.
    const best = (list, ideal) => list.reduce((a, b) => (!a || b.cost + Math.abs(b.turn - ideal) / 30 < a.cost + Math.abs(a.turn - ideal) / 30 ? b : a), null);
    const on = best(all.filter(o => Math.abs(o.turn) < LEFT), 0), side = e => {
      const turns = all.filter(o => o.turn * e >= LEFT);
      return best(turns.length || !on ? turns : all.filter(o => (o.turn - on.turn) * e >= FORK), 90 * e);
    };
    const [left, right] = [side(-1), side(1)], next = on || best([left, right].filter(Boolean), 0);
    return (step.ways = { on: next?.way || back, left: left?.way, right: right?.way });
  }

  // The class of the road ridden: the one of most of the last 150 m before the end of step i.
  #kind(steps, i) {
    const { edges } = this.graph, m = {}, end = steps[i].end;
    for (let k = i; k >= 0 && steps[k].end > end - 150; k--) {
      const { e, end: to } = steps[k], q = edges[e];
      m[q.k] = (m[q.k] || 0) + Math.min(to, to - end + 150, q.len);
    }
    return Object.keys(m).reduce((a, b) => (m[b] > m[a] ? b : a));
  }

  // Whether one can ride m on from a road, itself too, without turning back.
  #goesOn([e, s], m, seen) {
    const key = e * 2 + (s > 0), { edges, at } = this.graph;
    if (m === ON && this.deep.has(key)) return this.deep.get(key);
    const q = edges[e], n = s > 0 ? q.b : q.a;
    let yes = q.len >= m;
    if (!yes && !seen.has(n)) { seen.add(n); yes = at[n].some(r => r[0] !== e && this.#goesOn(r, m - q.len, seen)); }
    if (m === ON) this.deep.set(key, yes);
    return yes;
  }

  // The road without the turn that is chosen, up to LEAST m before that: from there on it is the road.
  #plain(d) {
    if (this.choice?.step.end < d + LEAST) this.choice = null;
    return this.choice ? this.#lay(this.choice.plain, d + AHEAD) : this.steps;
  }

  // Where the road ends next, for who rides d m along, or did in the last `past` m, and one turns round: a dead end, the edge of the
  // world, or that of what is built, near by.
  end(d, past = 0) {
    const { steps, built } = this, end = steps.find((q, i) => q.end > d - past && steps[i + 1]?.e === q.e && steps[i + 1].s !== q.s)?.end ?? Infinity;
    return built < Math.min(end, d + SOON) ? built : end;
  }

  // The turns there are, for who rides d m along: {left, right: {in: m from here}, chosen: the one that is, 'left', 'right' or '', back: in
  // how many m the road ends and one turns round}. One is chosen at a time: left and right are the next of each on the road without it, at
  // least LEAST m ahead and as far as it is laid.
  turns(d) {
    const steps = this.#plain(d), out = { left: null, right: null, chosen: this.choice?.to || '', back: this.end(d) - d };
    steps.forEach((q, i) => {
      if (q.inner || q.end < d + LEAST || q.end > d + AHEAD) return;
      const ways = this.#ways(steps, i);
      for (const to of ['left', 'right']) if (ways[to]) out[to] ||= { in: q.end - d };
    });
    return out;
  }

  // Takes the next turn that way, 'left' or 'right', in place of the one that was chosen; 'on': only takes that back. Whether there was one.
  turn(to, d) {
    const plain = this.#plain(d), { choice } = this;
    if (to === (choice?.to || 'on')) return !!choice;
    if (to === 'on') { this.choice = null; this.#follow(plain, d); return true; }
    const i = plain.findIndex((q, k) => !q.inner && q.end >= d + LEAST && q.end <= d + AHEAD && this.#ways(plain, k)[to]);
    if (i < 0) return false;
    this.choice = { to, step: plain[i], plain };
    this.#follow(this.#take(plain.slice(0, i + 1), plain[i].ways[to]), d);
    return true;
  }

  // Where the way is lit, from d m along up to `to`: [[from, to]], round each junction with a choice, and round the end of the road.
  lit(d, to) {
    const { steps, built } = this, end = this.end(d, LIT[1]), out = [];
    const add = (m, last) => { if (last + LIT[1] > d && m - LIT[0] < to) out.push([m - LIT[0], last + LIT[1]]); };
    steps.forEach((q, i) => {
      if (q.end === end) add(end, end);
      if (q.inner || q.end < d - LIT[1] - CLUSTER || q.end > to + LIT[0]) return;
      const { left, right } = this.#ways(steps, i);
      while (steps[i + 1]?.inner) i++; // through all of it
      if (left || right) add(q.end, steps[i].end);
    });
    if (end === built) add(end, end);
    // Those that meet are one; and nothing past the end of what is built.
    return out.sort((a, b) => a[0] - b[0]).reduce((all, [a, b]) => {
      const last = all.at(-1);
      if (a <= last?.[1]) last[1] = Math.max(last[1], b); else all.push([a, b]);
      return all;
    }, []).filter(([a]) => a < built).map(([a, b]) => [a, end === built ? Math.min(b, built) : b]);
  }

  // Up to where the world of a window is as finished round the road as it goes now as by the road it was made for, m along.
  whole(w) {
    const { route, graph: { lat0, lon0 } } = this, { until, route: own } = w;
    if (w.grew === route.grows) return w.whole;
    const xy = (r, i) => [(r.lon[i] - lon0) * M * Math.cos(lat0 * rad), (r.lat[i] - lat0) * M], near = Array.from({ length: own.n }, (_, i) => xy(own, i));
    let i = Math.ceil(until / STEP);
    while (i < route.n) { const [x, y] = xy(route, i); if (!near.some(q => Math.hypot(q[0] - x, q[1] - y) <= WHOLE)) break; i++; }
    w.grew = route.grows;
    return (w.whole = i < route.n ? (i - 1) * STEP : Infinity);
  }

  // The road round d as one small route of its own, for the 3D world: {route, from: where it begins, own, until: to where it is the road
  // ridden, less once another turn is chosen, to: up to where it has one}, m along.
  window(d) {
    const from = Math.max(0, Math.floor((d - BEHIND) / 30) * 30), i = from / STEP, { route, own } = this, cut = a => a.slice(i), n = route.n - i;
    const { total: to } = route, was = this.steps, now = () => this.steps;
    const w = { from, to, own: own.slice(i), get until() { return Math.min(to, parting(was, now())); } };
    w.route = { ...route, grows: 0, n, total: (n - 1) * STEP, lat: cut(route.lat), lon: cut(route.lon), ele: cut(route.ele) };
    w.route.surface = surfaces(w, w.route);
    return w;
  }
}

// Where on its road a step is, d m along.
const along = ({ s, end, u }, d) => u - s * (end - d);

// How far along two roads part, or the shorter ends.
function parting(a, b) {
  const i = a.findIndex(({ e, s, end }, k) => e !== b[k]?.e || s !== b[k].s || end !== b[k].end), p = a[i], q = b[i];
  if (p && q && p.e === q.e && p.s === q.s) return Math.min(p.end, q.end); // one of them turns round on it
  return (a[i - 1] || a.at(-1)).end;
}

// The road nearest (x, y) that runs along dir (rad), and where on it: {e, s: 1 along it, -1 against, d: m along it}.
function nearest({ edges }, x, y, dir) {
  let best = null;
  edges.forEach(({ p, m }, e) => {
    for (let i = 1; i < p.length; i++) {
      const [[ax, ay], [bx, by]] = [p[i - 1], p[i]], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (l * l)));
      const cos = (dx * Math.sin(dir) + dy * Math.cos(dir)) / l, off = Math.hypot(ax + dx * t - x, ay + dy * t - y) + (1 - Math.abs(cos)) * 40;
      if (!best || off < best.off) best = { e, s: cos < 0 ? -1 : 1, d: m[i - 1] + l * t, off };
    }
  });
  return best;
}
