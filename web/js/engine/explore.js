// Exploring: riding through a route's world and choosing one's turns
// (docs/world3d.md, "Exploring"). graphOf(world): the roads one can ride in it,
// joined where the map joins them, with their heights; also those of a square
// of land beside it (world/squares.js), and join puts the two together.
// startIn: where in them one starts who names a place.
// Explorer: the road that grows as one rides it, a route as any other (route.js)
// that always lies some way ahead of the rider, the turns off it, and which
// land is wanted next. onward: the same past the end of a route one rode.
import { mainOf, rankOf, wayOut } from './junction.js';
import { at, meters, surfaceAt, waterAt, widthAt } from './route.js';
import { leewayOf } from './world/camera.js';
import { surfaces } from './world/classes.js';
import { M, ROAD_STEP } from './world/levels.js';
import { placer } from './world/line.js';
import { cellKey, spot, wrap } from './world/maths.js';
import { MARGIN, round } from './world/crop.js';
import { townAt } from './world/signs.js';
import { BEYOND, SQUARE, boxOf } from './world/squares.js';

const STEP = 10;     // m between the points of the route, and between the heights of a road at most
// Not for a bicycle; and what one rides only where the picked route itself does.
const NEVER = /^(motorway|steps|footway|pedestrian|bridleway|unknown)$/, SELDOM = /^(trunk|path)$/;
const EDGE = 300;    // m inside the edge of the world the roads end: the heights along them come of what lies on both sides
const SMOOTH = 48;   // rounds of smoothing the heights: as much as a route's over 120 m (route.js's withHeights)
const STEEP = 0.2, FAR = 100; // a road that climbs more than this over so many m is no road to ride
const STEP_MOST = 0.18; // and between two of its heights no more than this
const BESIDE = 12;   // m between the middles of two roads side by side, at most

// {lat0, lon0, nodes: [[x, y]], edges: [{a, b, k, on, bridge, len, p, m, z}], at}: roads from node a to node b, of class k and surface on,
// through the points p, m[i] along it; z: its heights at even distances, both ends too. at: of each node its roads, [edge, 1 from a or -1
// from b]; streets, on: streetsOf's. In m east and north of (lat0, lon0). box: [x0, x1, y0, y1], where they end, EDGE inside the edge of the
// world; rides: the kinds of road the route itself rides; far: whether it has mountains round it;
// land: its country; towns: the localities in it. Of a square, joined to the land it lies
// beside (world/crop.js), the box is given, and the rides and the box (hole) of the first of that: what lies in the hole is not the square's.
export function graphOf(world, { box = edgeOf(world), hole = null, rides = [...new Set((world.own || []).map(o => o?.[0]))] } = {}) {
  const { near } = world, seen = edgeOf(world, 0), lines = [], inside = ([a, b, c, d], x, y) => x >= a && x < b && y >= c && y < d;
  // 2: its own; 1: not, but in the world; 0: beyond that, where no height is known.
  const kind = (x, y) => (!inside(seen, x, y) ? 0 : inside(box, x, y) && !(hole && inside(hole, x, y)) ? 2 : 1);
  const boxes = [box, seen, ...(hole ? [hole] : [])], xs = boxes.flatMap(b => b.slice(0, 2)), ys = boxes.flatMap(b => b.slice(2));
  for (const [k, on, pts, bridge, walk] of world.roads || []) {
    if (NEVER.test(k) || (SELDOM.test(k) && !rides.includes(k)) || walk) continue;
    for (const [mine, p] of cut(pts, xs, ys, kind)) if (mine) lines.push({ k, on: on || '', bridge: bridge === 1, mine: mine === 2, p });
  }
  // Cut where another begins, ends or crosses at a point of its own.
  const ways = new Map();
  for (const { p } of lines) p.forEach((q, i) => ways.set(spot(q), (ways.get(spot(q)) || 0) + (i > 0) + (i < p.length - 1)));
  const nodes = [], ids = new Map(), edges = [];
  const node = q => { const k = spot(q); if (!ids.has(k)) { ids.set(k, nodes.length); nodes.push(q); } return ids.get(k); };
  for (const [line, { p, ...of }] of lines.entries()) for (let s = 0, i = 1; i < p.length; i++) {
    if (i < p.length - 1 && ways.get(spot(p[i])) === 2) continue;
    const q = p.slice(s, i + 1), m = [0];
    for (let j = 1; j < q.length; j++) m.push(m[j - 1] + Math.hypot(q[j][0] - q[j - 1][0], q[j][1] - q[j - 1][1]));
    s = i;
    if (m.at(-1) > 0.05) edges.push({ ...of, line, a: node(q[0]), b: node(q.at(-1)), len: m.at(-1), p: q, m });
  }
  heights(near, nodes, edges);
  // Of those beside its own no more than their share in the heights.
  const good = edges.filter(e => e.mine && !tooSteep(e)), { lat0, lon0, far } = world;
  const graph = { lat0, lon0, far: !!far, nodes: [], edges: [], at: [], streets: [], on: [], box, rides,
    land: world.land || '', towns: (world.towns || []).filter(t => t[3] === 'locality') };
  const to = new Map(), id = n => { if (!to.has(n)) { to.set(n, graph.nodes.length); graph.nodes.push(nodes[n]); graph.at.push([]); } return to.get(n); };
  good.forEach(({ mine, ...e }, i) => { e.a = id(e.a); e.b = id(e.b); graph.edges.push(e); graph.at[e.a].push([i, 1]); graph.at[e.b].push([i, -1]); });
  return Object.assign(graph, streetsOf(graph));
}
const edgeOf = ({ near }, in_ = EDGE) => [near.x0 + in_, near.x0 + near.w * near.cell - in_, near.y1 - near.h * near.cell + in_, near.y1 - in_];

// Puts the roads of the land beside it, more, into graph: a road cut at the edge between the two goes on there. Nothing that was in it
// changes, nor its number: not the roads, nor the streets, and so not what stands beside them.
export function join(graph, more) {
  const { nodes, edges, at, streets, on } = graph, there = new Map(nodes.map((q, i) => [spot(q), i])), e0 = edges.length, s0 = streets.length, known = nodes.length;
  const id = more.nodes.map(q => there.get(spot(q)) ?? (at.push([]), nodes.push(q) - 1));
  // Where they meet as high as the road that is there already: both have their heights of the same ground (joined, world/crop.js).
  const high = n => { const [[e, s]] = at[n]; return edges[e].z.at(s > 0 ? 0 : -1); }, was = new Map(id.filter(n => n < known).map(n => [n, high(n)]));
  more.edges.forEach((e, i) => {
    const [a, b] = [id[e.a], id[e.b]], z = Float32Array.from(e.z);
    if (was.has(a)) z[0] = was.get(a);
    if (was.has(b)) z[z.length - 1] = was.get(b);
    edges.push({ ...e, a, b, z });
    at[a].push([e0 + i, 1]); at[b].push([e0 + i, -1]);
  });
  for (const street of more.streets) streets.push(street.map(([e, s]) => [e + e0, s]));
  for (const [k, m, s] of more.on) on.push([k + s0, m, s]);
}

// All of them as streets, each going on at a junction by its main road (junction.js's mainOf). streets: of each its roads, [road, 1 along it or
// -1 back]; on: of each road its street, m along that where it begins, and which way it runs in it. So the 3D world, which finishes streets
// (Explorer's window), is the same whichever way one rides through a junction.
function streetsOf({ edges, at }) {
  // The way on past a road's end: of [road, 1 along it or -1 back] what comes after it.
  const next = new Map(), key = ([e, s]) => e * 2 + (s > 0);
  for (const arms of at) {
    const list = arms.map(([e, s]) => { const { p, k, on, line } = edges[e]; return { u: wayOut(s > 0 ? p : [...p].reverse(), 8), rank: rankOf(k, on), of: line }; });
    list.forEach((a, i) => { a.from = list.findIndex((b, j) => j !== i && b.of === a.of); });
    const [i, j] = (arms.length === 2 ? [0, 1] : list.every(a => a.u) && mainOf(list)) || [];
    if (j === undefined) continue;
    for (const [p, q] of [[arms[i], arms[j]], [arms[j], arms[i]]]) next.set(key([p[0], -p[1]]), q);
  }
  const streets = [], on = [];
  edges.forEach((_, e) => {
    if (on[e]) return;
    // Back to where it begins (or round a ring to itself), then on from there.
    let first = [e, -1];
    for (let q; (q = next.get(key(first))) && q[0] !== e;) first = q;
    const street = [];
    for (let q = [first[0], -first[1]], m = 0; q && !on[q[0]]; q = next.get(key(q))) { on[q[0]] = [streets.length, m, q[1]]; m += edges[q[0]].len; street.push(q); }
    streets.push(street);
  });
  return { streets, on };
}

// A line in parts, cut where it comes from one kind of land on another (kind(x, y)), whose edges lie at xs and ys: [[kind, points]].
function cut(pts, xs, ys, kind) {
  const out = [];
  let now = null;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], over = (list, k) => list.map(v => (v - a[k]) / (b[k] - a[k])).filter(t => t > 0 && t < 1);
    let from = a;
    for (const t of [...over(xs, 0), ...over(ys, 1), 1].sort((p, q) => p - q)) {
      const to = t === 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], k = kind((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
      if (now?.[0] !== k) { if (now && now[1].at(-1) !== from) now[1].push(from); out.push(now = [k, [from]]); }
      from = to;
    }
    now[1].push(b);
  }
  return out;
}

// Each road's heights: the ground's, straight over the bridges, smoothed along the roads and over their junctions, and with those that run
// beside it, so that a road is as high wherever one comes from, and ridden again.
function heights(near, nodes, edges) {
  // All of them in one list: the nodes', then each road's own between its ends.
  const z = nodes.map(q => near.at(...q)), pairs = [], spots = [...nodes], decks = new Set();
  const land = new Uint8Array(nodes.length); // the nodes a road on the ground comes to
  for (const e of edges) {
    const n = Math.max(1, Math.round(e.len / STEP)), ids = (e.z = [e.a]);
    for (let i = 1; i < n; i++) { ids.push(z.length); spots.push(pointOf(e, (e.len * i) / n)); z.push(near.at(...spots.at(-1))); }
    ids.push(e.b);
    if (!e.bridge) land[e.a] = land[e.b] = 1; else for (const i of ids) decks.add(i);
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
  // Each with the nearest of the points of others beside it, that lies no more than STEP_MOST from side to side.
  const by = new Map(), key = (i, j) => i * 1e6 + j, at = ([x, y]) => [Math.floor(x / BESIDE), Math.floor(y / BESIDE)];
  spots.forEach((q, i) => { const k = key(...at(q)); if (!decks.has(i)) (by.get(k) || by.set(k, []).get(k)).push(i); });
  for (const e of edges) if (!e.bridge) for (const i of e.z) {
    const [a, b] = at(spots[i]);
    let least = BESIDE, near1 = -1;
    for (const u of [a - 1, a, a + 1]) for (const v of [b - 1, b, b + 1]) for (const j of by.get(key(u, v)) || []) {
      const d = Math.hypot(spots[i][0] - spots[j][0], spots[i][1] - spots[j][1]);
      if (d < least && !e.z.includes(j) && Math.abs(z[i] - z[j]) < STEP_MOST * d + 0.5) { least = d; near1 = j; }
    }
    if (near1 >= 0) pairs.push(i, near1);
  }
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
const START = 150;    // m of it behind the start, as startOf (route.js) has the line of a road that is no lap
const JUNCTION = [16, 28]; // m: a junction's middle lies so far on from where one comes on it, and reaches so far: a roundabout of 22 m radius
const ABOUT = 75;     // m through one at most, half round that; farther is no turn but a way about
const PASSED = 15;    // m past where the ways part that one is out of it
const LEADS = 30;     // m on from where a way leaves a junction: the way to there is the turn one makes
const LEAST = 15;     // m before a junction one chooses at the latest
const ON = 400, SHORT = 80; // m a way must go on without turning back: of a drive or a track, and of a road
const LATELY = 1500;  // m: a road ridden within so many is one just come from
const WANTED = 3000;  // m round the rider that there should be land: what one sees there, and some minutes' riding
const PIECE = 100;    // m: a road is finished in the 3D world in pieces of at most this
const REACH = 1000;   // m of riding from the rider: no road further off is; the way ahead counts AWAY of its metres
const AWAY = 1 / 5;
const SOON = 100, TURNS = 30; // m before the end of what is built one sees it, and turns round there if there is still no more
const CAME = 80;      // m at least that one then rides back as one came
const STRAIGHT = 35, BACK = 150, FORK = 22; // degrees: up to STRAIGHT is straight on, past BACK back; ways on side by side differ less than FORK
const rad = Math.PI / 180;
// The larger road first; bicycles, tracks and paths are kinds of their own.
const RANK = ['service', 'living_street', 'residential', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk'];
const kindOf = k => (RANK.includes(k) ? 'road' : k);

// from: {lat, lon, dir} where one starts and which way one looks, degrees from the north. route: the road so far and AHEAD m on, a route
// that grows (route.js), explored from `begun` m on: START m of it lie behind the start. ridden: {end, route}, in place of those the road up to there, `end` m along (onward).
// shared: a group rides it, and every phone lays the same: it waits for no world, and turns and land come for the same d on each, in one
// order (screens/explore.js's Way). So what is asked of it in between (turns, wanted) changes nothing.
export class Explorer {
  constructor(graph, { lat, lon, dir, name = '' }, { ridden = null, shared = false } = {}) {
    this.graph = graph;
    this.shared = shared;
    this.since = ridden ? ridden.end : 0; // m along: from where on one explores
    this.off = 0; // m that the road there was higher than the map's: so from there on all of it is, without a step
    this.route = { name, loop: false, grows: 0, flat: false, step: STEP, n: 0, lat: [], lon: [], ele: [], total: 0, gain: 0 };
    this.own = [];     // of each point its road's class and surface, and whether it is on a bridge
    this.choice = null; // the turn that is chosen and can be taken back: {to, step: at whose end, plain: the steps without it}
    this.built = Infinity; // m along: up to where the world is built, while more of it is waited for (view/world3d.js)
    this.parted = 0;       // how often another road came ahead: by a choice, or where one turned round for want of a world
    this.deep = new Map();
    this.land = new Map(); // the squares of land beside the world one began in, by [i, j] as text: {square, url: its file}, in the order they came
    const [x, y] = this.#xy(lat, lon), first = nearest(graph, x, y, dir * rad);
    // The road behind the start: as if one rode off the other way, turned round.
    this.steps = this.#take([], [[first.e, -first.s]], first.s > 0 ? first.d - graph.edges[first.e].len : -first.d);
    this.#lay(this.steps, START);
    const last = this.steps.findIndex(q => q.end >= START), back = this.steps.slice(0, last + 1).reverse(), start = ridden ? ridden.end : START;
    this.steps = this.#take([], back.map(({ e, s }) => [e, -s]), start - back[0].end);
    if (ridden) {
      const { route } = ridden, { z } = graph.edges[first.e], f = (first.d / graph.edges[first.e].len) * (z.length - 1), i = Math.min(z.length - 2, Math.floor(f));
      const high = z[i] + (z[i + 1] - z[i]) * (f - i);
      if (route.flat) route.ele.fill(high); else this.off = route.ele.at(-1) - high;
      Object.assign(this.route, route, { flat: false, n: route.lat.length, total: (route.lat.length - 1) * STEP });
      this.own = route.lat.map(() => ['', '', false]);
      this.before = route.surface;
    }
    this.route.begun = start;
    this.go(start);
  }

  #xy(lat, lon) { const { lat0, lon0 } = this.graph; return [(lon - lon0) * M * Math.cos(lat0 * rad), (lat - lat0) * M]; }

  // The rider is d m along: the road goes on AHEAD m from there. Where the world is not built in time one turns round.
  go(d) {
    if (!this.shared && this.built > d && this.built < d + TURNS) this.#back(this.built, d);
    if (this.route.total < d + AHEAD) this.#on(d + AHEAD + MORE);
  }

  // Lays the road on to m along, and its points in the route from the last there is.
  #on(m) {
    this.#lay(this.steps, m);
    const { route, own, graph } = this;
    for (let k = 0, i = route.n; i * STEP <= m; i++) {
      while (this.steps[k].end < i * STEP) k++;
      own.push(put(graph, this.steps[k], i * STEP, route));
      route.ele[i] += this.off;
    }
    route.n = route.lat.length;
    route.total = (route.n - 1) * STEP;
    route.surface = [...(this.before || []), ...surfaces({ own }, route)];
    route.grows++;
  }

  // Lays steps on to m along, by the ways one rides without a choice.
  #lay(steps, m) {
    while (steps.at(-1).end < m) this.#take(steps, this.#ways(steps, steps.length - 1).on.way);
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

  // The land that is wanted next, for who rides d m along: the nearest square that is not there yet, [i, j], or null where there is none
  // within WANTED m. not([i, j]): which not to name now.
  wanted(d, not = () => false) {
    const [x, y] = this.#spot(this.steps, d), at = v => [Math.floor((v - WANTED) / SQUARE), Math.floor((v + WANTED) / SQUARE)], [[i0, i1], [j0, j1]] = [at(x), at(y)];
    let least = WANTED, best = null;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const m = this.land.has([i, j].join()) || not([i, j]) ? Infinity : offBeside(boxOf([i, j]), this.graph.box, x, y);
      if (m < least) { least = m; best = [i, j]; }
    }
    return best;
  }

  // That square, as it came, for who rides d m along: its roads (graphOf's) and its file. What lies ahead goes by the roads there are now,
  // and a road that ended goes on; what one rides on and the turn that is chosen stay.
  add(square, roads, url, d) {
    this.land.set(square.join(), { square, url });
    join(this.graph, roads);
    this.deep.clear();
    const { steps } = this, plain = this.#plain(d), choice = this.#chosen(d), c = choice ? plain.indexOf(choice.step) : -1;
    const again = (list, keep) => {
      const out = list.slice(0, Math.max(keep, list.findIndex(q => !q.inner && q.end >= d + LEAST)) + 1);
      out.forEach((q, i) => { if (!q.inner && q.end >= d) { q.ways = null; this.#ways(out, i); } });
      return this.#lay(out, Math.max(this.route.total, d + AHEAD + MORE));
    };
    if (choice) choice.plain = again(plain, c);
    const now = again(steps, choice ? steps.findIndex((q, i) => i > c && !q.inner) : -1);
    if (parting(now, steps) < this.route.total) this.#follow(now, d); else this.steps = now;
  }

  // Where d m along steps is, east and north.
  #spot(steps, d) {
    const step = steps.find(q => q.end >= d) || steps.at(-1);
    return pointOf(this.graph.edges[step.e], along(step, d));
  }

  // The ways on at the end of step i of steps: {on: the roads of what one rides without a choice, there always (back, where there is no other);
  // left, right: of what else leaves the junction, on each side of that, the one nearest to square first; all: every one of these}, each
  // {way: its roads, turn: degrees to the right of straight on, mouth: where it leaves the junction, from: m to where it parts from
  // the others, cost: the less the likelier}.
  #ways(steps, i) {
    const step = steps[i];
    if (step.ways) return step.ways;
    const { nodes, edges, at } = this.graph, to = ([e, s]) => (s > 0 ? edges[e].b : edges[e].a), J = to([step.e, step.s]);
    const back = { way: [[step.e, -step.s]] }, none = { left: [], right: [], all: [] };
    if (at[J].length === 2) { // it only goes on
      const next = at[J].find(([e, s]) => e !== step.e || s === step.s);
      return (step.ways = { ...none, on: next ? { way: [next] } : back });
    }
    // The junction is all that lies round its middle, a roundabout or two roads and their cycle paths; what leaves that is a way on.
    const [x0, y0] = nodes[J], [ax, ay] = this.#spot(steps, Math.max(0, step.end - 20)), dir = Math.atan2(x0 - ax, y0 - ay), now = this.#kind(steps, i);
    const mid = [x0 + Math.sin(dir) * JUNCTION[0], y0 + Math.cos(dir) * JUNCTION[0]];
    const seen = new Set([J]), out = [], heap = [{ n: J, way: [], far: 0 }], lately = new Set();
    for (let k = i; k >= 0 && steps[k].end > step.end - LATELY; k--) lately.add(steps[k].e);
    for (let q; (q = heap.sort((a, b) => a.far - b.far).shift());) for (const r of at[q.n]) {
      if (r[0] === step.e || q.way.some(([e]) => e === r[0])) continue;
      const way = [...q.way, r], { k, len } = edges[r[0]], m = leaves(edges[r[0]], r[1], ...mid), n = to(r);
      if (m === null) { if (!seen.has(n)) { seen.add(n); heap.push({ n, way, far: q.far + len }); } continue; }
      const far = q.far + m;
      if (far > ABOUT) continue;
      const [mouth, [x, y]] = [m, Math.min(len, m + LEADS)].map(v => pointOf(edges[r[0]], r[1] > 0 ? v : len - v)), goes = this.#goes(r, new Set([J]));
      // The likelier one: the same kind of road as now, the larger, the shorter way there; no dead end, nor where one just came from.
      const cost = (kindOf(k) !== kindOf(now) ? 4 : 0) + (k !== now ? 1.5 : 0) - 0.5 * RANK.indexOf(k) + far / 25 + (goes < ON ? 6 : 0) + (lately.has(r[0]) ? 3 : 0);
      if (goes < (RANK.indexOf(k) > 0 || k === 'cycleway' ? SHORT : ON)) continue;
      out.push({ way, turn: wrap(Math.atan2(x - x0, y - y0) - dir) / rad, mouth, from: q.far, cost });
    }
    // Of two that leave it side by side, as a road and its cycle path, the likelier.
    const all = [];
    for (const o of out.sort((a, b) => a.cost - b.cost)) if (Math.abs(o.turn) <= BACK && !all.some(q => beside(q, o))) all.push(o);
    const ahead = all.filter(o => Math.abs(o.turn) < STRAIGHT), like = o => o.cost + Math.abs(o.turn) / 30;
    const on = (ahead.length ? ahead : all).reduce((a, b) => (!a || like(b) < like(a) ? b : a), null);
    // Where nothing goes straight on, what one rides without a choice is a turn as well.
    const straight = ahead.length ? on.turn : 0, side = e => all.filter(o => (o.turn - straight) * e > 0).sort((a, b) => Math.abs(a.turn * e - 90) - Math.abs(b.turn * e - 90));
    return (step.ways = on ? { on, left: side(-1), right: side(1), all } : { ...none, on: back });
  }

  // The files of the squares that come in a box.
  files([a, b, c, d]) {
    return [...this.land.values()].filter(o => { const [x0, x1, y0, y1] = boxOf(o.square, BEYOND); return x0 < b && x1 > a && y0 < d && y1 > c; }).map(o => o.url);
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

  // How many m one can ride on from a road, itself too, without turning back: ON at most.
  #goes([e, s], seen, m = ON) {
    const { edges, at } = this.graph, key = e * 2 + (s > 0), q = edges[e], n = s > 0 ? q.b : q.a;
    if (m === ON && this.deep.has(key)) return this.deep.get(key);
    let most = 0;
    if (q.len < m && !seen.has(n)) { seen.add(n); for (const r of at[n]) if (most < m - q.len && r[0] !== e) most = Math.max(most, this.#goes(r, seen, m - q.len)); }
    const goes = Math.min(m, q.len + most);
    if (m === ON) this.deep.set(key, goes);
    return goes;
  }

  // The turn that is chosen, up to LEAST m before it; and the road without it: from there on it is the road.
  #chosen(d) { return this.choice?.step.end >= d + LEAST ? this.choice : null; }
  #plain(d) { const c = this.#chosen(d); return c ? this.#lay(c.plain, d + AHEAD) : this.steps; }

  // Where the road ends next, for who rides d m along, or did in the last `past` m, and one turns round: a dead end, the edge of the
  // world, or that of what is built, near by.
  end(d, past = 0) {
    const { steps } = this, built = this.shared ? Infinity : this.built;
    const end = steps.find((q, i) => q.end > d - past && steps[i + 1]?.e === q.e && steps[i + 1].s !== q.s)?.end ?? Infinity;
    return built < Math.min(end, d + SOON) ? built : end;
  }

  // The turns there are, for who rides d m along: {left, right: {in: m from here, of: how many there are on that side, nth: which of them
  // is chosen, turn: which way that goes, degrees to the right of straight on}, chosen: the side that is, 'left', 'right' or '', back: in
  // how many m the road ends and one turns round}. One is chosen at a time: left and right are the next of each on the road without it, at
  // least LEAST m ahead and as far as it is laid.
  turns(d) {
    const steps = this.#plain(d), { to = '', nth = 0, step } = this.#chosen(d) || {}, out = { left: null, right: null, chosen: to, back: this.end(d) - d };
    steps.forEach((q, i) => {
      if (q.inner || q.end < d + LEAST || q.end > d + AHEAD) return;
      const ways = this.#ways(steps, i);
      // (Of the side that is chosen that one, also where land that came since has another before it.)
      for (const e of ['left', 'right']) if (e === to ? q === step : ways[e].length) {
        const k = e === to ? nth : 0;
        out[e] ||= { in: q.end - d, of: ways[e].length, nth: k, turn: ways[e][k].turn };
      }
    });
    return out;
  }

  // Takes the next turn that way, 'left' or 'right', in place of the one that was chosen; asked for again, the next one on that side of the
  // junction, if there are more. 'on': only takes that back. Whether there is one.
  turn(to, d) {
    const plain = this.#plain(d), choice = this.#chosen(d);
    if (to === 'on') { this.choice = null; if (choice) this.#follow(plain, d); return !!choice; }
    const i = plain.findIndex((q, k) => !q.inner && q.end >= d + LEAST && q.end <= d + AHEAD && this.#ways(plain, k)[to].length);
    if (i < 0) return false;
    const ways = plain[i].ways[to], again = choice?.to === to && choice.step === plain[i], nth = again ? (choice.nth + 1) % ways.length : 0;
    if (again && choice.nth === nth) return true;
    this.choice = { to, nth, step: plain[i], plain };
    this.#follow(this.#take(plain.slice(0, i + 1), ways[nth].way), d);
    return true;
  }

  // The next junction with a choice, for who rides d m along, up to where one is out of it: {at, to: m along where it begins and where the way
  // one takes parts from all others, since: where one was out of the junction before it, mine: that one's turn, degrees to the right of
  // straight on, others: those of the other ways on}; or null.
  junction(d) {
    const { steps } = this, mine = ({ ways: { all, on } }, i) => all.find(({ way }) => way.every(([e, s], k) => steps[i + 1 + k]?.e === e && steps[i + 1 + k].s === s)) || on;
    const is = q => !q.inner && q.ways?.all.length > 1, i = steps.findIndex((q, k) => is(q) && q.end + mine(q, k).from + PASSED > d);
    if (i < 0) return null;
    const last = steps.findLastIndex((q, k) => k < i && is(q)), since = last < 0 ? 0 : steps[last].end + mine(steps[last], last).from;
    const { end, ways } = steps[i], my = mine(steps[i], i);
    return { at: end, to: end + my.from, since, mine: my.turn, others: ways.all.filter(o => o !== my).map(o => o.turn) };
  }

  // What of the roads round d is finished in the 3D world, roam m of them at most, those nearest by bicycle first: {rides: scenery.js's, has: the
  // pieces of road in them, box: MARGIN m round them, land: the files of the squares that come in that}. Of each road its street has a part,
  // which is the same whichever way one rides: so is what is built of it.
  window(d, roam) {
    const { graph: { edges, at }, steps } = this, k = steps.findIndex(q => q.end >= d), far = new Map(), todo = [], pieces = new Map();
    const come = (n, m) => { if (m < Math.min(REACH, far.get(n) ?? Infinity)) { far.set(n, m); todo.push([m, n]); } };
    const add = (key, e, m) => { if (!(pieces.get(key)?.m <= m)) pieces.set(key, { e, m }); }, to = ({ e, s }) => (s > 0 ? edges[e].b : edges[e].a);
    come(to({ e: steps[k].e, s: -steps[k].s }), d - steps[k].end + edges[steps[k].e].len);
    for (let i = k; i < steps.length && steps[i].end < d + AHEAD; i++) come(to(steps[i]), (steps[i].end - d) * AWAY);
    for (let m = 0; m < AHEAD; m += STEP) { const [key, e] = this.#piece(d + m); add(key, e, m * AWAY); }
    while (todo.length) {
      const [m, n] = todo.splice(todo.reduce((b, t, i) => (t[0] < todo[b][0] ? i : b), 0), 1)[0];
      if (far.get(n) < m) continue;
      for (const [e, s] of at[n]) {
        const { len } = edges[e], many = manyOf(len);
        for (let i = 0; i < many; i++) add(keyOf(e, s > 0 ? i : many - 1 - i), e, m + (i * len) / many);
        come(to({ e, s }), m + len);
      }
    }
    const has = new Set();
    let sum = 0;
    for (const [key, { e }] of [...pieces].sort((a, b) => a[1].m - b[1].m)) {
      if ((sum += edges[e].len / manyOf(edges[e].len)) > roam) break;
      has.add(key);
    }
    const rides = ridesOf(this.graph, has), box = round(this.graph, rides, MARGIN);
    return { rides, has, box, land: this.files(box) };
  }

  // The piece of road m along the ride, by its key, and its road.
  #piece(m) {
    const q = this.steps.find(q => q.end >= m) || this.steps.at(-1), { len } = this.graph.edges[q.e], many = manyOf(len);
    return [keyOf(q.e, Math.min(many - 1, Math.max(0, Math.floor((along(q, m) / len) * many)))), q.e];
  }

  // Up to where the way from d m along is finished in a window, as it goes now.
  until(w, d) {
    const { grows, total } = this.route;
    if (w.grew === grows && w.until >= d) return w.until;
    let m = Math.floor(d / STEP) * STEP; // at a point of the route, as one may turn round there
    while (m < total && w.has.has(this.#piece(m + STEP / 2)[0])) m += STEP;
    w.grew = grows;
    return (w.until = m < total ? m : Infinity);
  }

  // The way from some way behind d m along to its end, as one rides it over what is built of the window w ({lat0, lon0, roads, leeway, falls}:
  // the build's; ground: how high the land lies there): {from: m along where it begins, route, place, path: {leeway, falls}} (scenery.js's
  // placer, pathAt and riseAt). On a finished road it lies as that does; elsewhere on the land, with room for halfOf(its road) m to each side.
  course(d, { lat0, lon0, roads, leeway, falls }, ground, halfOf) {
    const from = Math.max(0, Math.floor((d - THERE) / STEP) * STEP), i = from / STEP, cut = a => a.slice(i), n = this.route.n - i, own = cut(this.own);
    const { lat, lon, ele } = this.route;
    const route = { ...this.route, exact: true, grows: 0, n, total: (n - 1) * STEP, lat: cut(lat), lon: cut(lon), ele: cut(ele).map(z => z - this.off) };
    const there = placer(route, lat0, lon0), many = Math.ceil(route.total / ROAD_STEP) + 2;
    const z = new Float64Array(many), half = new Float32Array(many), sides = new Float32Array(2 * many);
    const SQUARE = 8, by = new Map(), key = (x, y) => cellKey(Math.floor(x / SQUARE), Math.floor(y / SQUARE));
    const is = k => Number.isFinite(roads[k * 4]); // no road lies there between two, nor past the last
    for (let k = 0; k * 4 < roads.length; k++) if (is(k)) { const at = key(roads[k * 4], roads[k * 4 + 1]); (by.get(at) || by.set(at, []).get(at)).push(k); }
    const others = [];
    for (let q = 0, was = -1; q < many; q++) {
      const { x, y, z: high, dir } = there(Math.min(route.total - 1e-6, q * ROAD_STEP));
      let least = ON_IT, k = -1;
      for (const a of [-SQUARE, 0, SQUARE]) for (const b of [-SQUARE, 0, SQUARE]) for (const c of by.get(key(x + a, y + b)) || []) {
        const off = Math.hypot(roads[c * 4] - x, roads[c * 4 + 1] - y);
        if (off < least) { least = off; k = c; }
      }
      if (k < 0) {
        const [kind, on, bridge] = own[Math.min(n - 1, Math.round((q * ROAD_STEP) / STEP))];
        z[q] = !bridge && ground.inside(x, y) ? ground.at(x, y) : high;
        half[q] = halfOf([kind, on]);
      } else {
        // Between it and the one before or after it.
        const [px, py, , way] = roads.subarray(k * 4, k * 4 + 4), m = (x - px) * Math.sin(way) + (y - py) * Math.cos(way), o = k + Math.sign(m);
        const t = o >= 0 && is(o) ? Math.min(1, Math.abs(m) / ROAD_STEP) : 0;
        const mix = (a, i, j) => a[i] + ((t && a[j]) - a[i]) * t, back = Math.cos(way - dir) < 0 ? 1 : 0;
        z[q] = mix(roads, k * 4 + 2, o * 4 + 2);
        half[q] = mix(leeway, k, o);
        for (const e of [0, 1]) sides[q * 2 + e] = mix(falls, k * 2 + (e ^ back), o * 2 + (e ^ back));
      }
      if (q && (k < 0 || was < 0 ? k !== was : Math.abs(k - was) > 3)) others.push(q);
      was = k;
    }
    // From one road to the next without a step.
    for (const [q, step] of others.map(q => [q, (z[q] - 2 * z[q - 1] + z[Math.max(0, q - 2)]) / 2])) for (let i = 0; i < EVEN; i++) {
      const by = step * (1 - (i + 0.5) / EVEN);
      if (q - 1 - i >= 0) z[q - 1 - i] += by;
      if (q + i < many) z[q + i] -= by;
    }
    const place = placer(route, lat0, lon0, { step: ROAD_STEP, ele: z });
    return { from, route, place, path: { leeway: leewayOf(place, half.map(v => v + 0.4)), falls: sides } };
  }

  // What is heard along the roads of a window (sounds.js's nearby, d m along all of them), as it lies by a way over it (course): d m along the ride.
  heard({ from, route, place }, roads, list) {
    const way = Array.from({ length: Math.floor(route.total / STEP) }, (_, i) => ({ d: from + i * STEP, ...place(i * STEP) }));
    return list.flatMap(o => {
      const [px, py, , dir] = roads.subarray(Math.round(o.d / ROAD_STEP) * 4), x = px + Math.cos(dir) * o.side, y = py - Math.sin(dir) * o.side;
      const by = way.reduce((a, p) => (Math.hypot(p.x - x, p.y - y) < Math.hypot(a.x - x, a.y - y) ? p : a)), side = (x - by.x) * Math.cos(by.dir) - (y - by.y) * Math.sin(by.dir);
      return Math.hypot(by.x - x, by.y - y) < NEAR ? [{ ...o, d: by.d, side }] : [];
    });
  }
}

// Who rode route up to `end` m, its finish or its end, rides on from there over these roads: an Explorer whose road begins with the one
// ridden, so that every place on that stays the same many m along. Null where no road of the map goes on from there, as on a velodrome.
const JOINS = 15;     // m from the end to that road at most
export function onward(graph, route, end, shared = false) {
  const p = at(route, end - 0.01), { dir } = at(route, end - 20);
  const x = new Explorer(graph, { lat: p.lat, lon: p.lon, dir, name: route.name }, { ridden: { end, route: riddenTo(route, end) }, shared }), q = at(x.route, end + STEP);
  return meters(p.lat, p.lon, q.lat, q.lon) < JOINS + STEP ? x : null;
}
// That road, in laps or there and back as it was ridden: a route's points, one every STEP m, and its lists.
function riddenTo(route, end) {
  const lat = [], lon = [], ele = [], list = of => {
    const out = [];
    for (let d = 0; d < end; d += STEP) {
      const k = of(route, d), to = Math.min(end, d + STEP);
      if (out.at(-1)?.[2] === k) out.at(-1)[1] = to; else out.push([d, to, k]);
    }
    return out;
  };
  for (let d = 0; d < end; d += STEP) { const p = at(route, d); lat.push(p.lat); lon.push(p.lon); ele.push(p.ele); }
  return { lat, lon, ele, flat: route.flat, gain: route.gain * (end / route.total), surface: list(surfaceAt).filter(s => s[2]), width: list(widthAt),
    water: list(waterAt).filter(s => s[2]).map(([a, b, k]) => [a, b, k - 1]), ...(route.loop || end > route.total ? {} : { around: route.around }) };
}

const NEAR = 120;     // m: a sound further from the road is not heard
const THERE = 100;    // m of the road behind the rider that is still ridden on
const ON_IT = 5;      // m from the middle of a finished road one is on it, at most
const EVEN = 4;       // samples in which one comes up or down from one road to the next, on each side
const manyOf = len => Math.max(1, Math.ceil(len / PIECE)), keyOf = (e, i) => e * 1024 + i;

// The rides of scenery.js that have those pieces of road: of each street the parts with one.
function ridesOf(graph, has) {
  const parts = new Map(), { edges, streets, on } = graph;
  for (const key of has) {
    const e = Math.floor(key / 1024), i = key % 1024, [k, m, s] = on[e], { len } = edges[e], l = len / manyOf(len), from = m + (s > 0 ? i * l : len - (i + 1) * l);
    (parts.get(k) || parts.set(k, []).get(k)).push([from, from + l]);
  }
  return [...parts].flatMap(([k, list]) => {
    const { route, own } = (streets[k].laid ||= streetOf(graph, streets[k])), { total } = route, whole = [];
    // From one STEP to another, all of each piece in it: a street's own places, whichever pieces of it there are.
    for (const [a, b] of list.map(([a, b]) => [Math.floor(a / STEP) * STEP, b > total - 1 ? total : Math.min(total, Math.ceil(b / STEP) * STEP)]).sort((p, q) => p[0] - q[0])) {
      if (a <= whole.at(-1)?.[1]) whole.at(-1)[1] = Math.max(b, whole.at(-1)[1]); else whole.push([a, b]);
    }
    // By a number of its own, so that not all begin with the same things beside them.
    return whole.map(([from, to]) => ({ route, own, from, to, seed: ((k * 37) % 997) * STEP }));
  });
}

// A street as a route, a point some STEP m apart from end to end, with the class and surface of its road at each.
function streetOf(graph, ways) {
  let m = 0;
  const steps = ways.map(([e, s]) => { const { len } = graph.edges[e]; return { e, s, end: (m += len), u: s > 0 ? len : 0 }; });
  const n = Math.max(1, Math.round(m / STEP)) + 1, step = m / (n - 1);
  const route = { exact: true, loop: false, n, step, total: m, lat: [], lon: [], ele: [] }, own = [];
  for (let i = 0, k = 0; i < n; i++) {
    while (k < steps.length - 1 && steps[k].end < i * step) k++;
    own.push(put(graph, steps[k], Math.min(m, i * step), route));
  }
  return { route, own };
}

// The point d m along on a step, onto the end of a route; its road's class and surface, and whether it is on a bridge.
function put({ edges, lat0, lon0 }, step, d, { lat, lon, ele }) {
  const q = edges[step.e], u = along(step, d), [x, y] = pointOf(q, u), f = (u / q.len) * (q.z.length - 1), j = Math.min(q.z.length - 2, Math.max(0, Math.floor(f)));
  lat.push(lat0 + y / M);
  lon.push(lon0 + x / (M * Math.cos(lat0 * rad)));
  ele.push(q.z[j] + (q.z[j + 1] - q.z[j]) * (f - j));
  return [q.k, q.on, q.bridge];
}

// The frame (squares.js) for who starts at a place of their own, {lat, lon}: the one of which that place lies near the middle of the square [0, 0], so
// that there is land on every side. By hundredths of a degree: who starts nearby gets the same squares. MOST_LAT: as far north and south as
// the server makes land.
const GRID = 100; // parts of a degree
export const MOST_LAT = 79.9;
export function frameAt({ lat, lon }) {
  const lat0 = Math.round((lat - SQUARE / 2 / M) * GRID) / GRID;
  return { lat0, lon0: Math.max(-180, Math.round((lon - SQUARE / 2 / (M * Math.cos((lat * Math.PI) / 180))) * GRID) / GRID) };
}

// Where who starts at a place of their own ({lat, lon}) begins: {lat, lon, dir, town: the name of the one it lies at, or ''}, on the road nearest
// to it, away from its dead end where it has one. No road of a bit of them that hangs together for less than ROOM m: one would go up and down
// it. null where there is none.
const ROOM = 2000;
export function startIn(graph, { lat, lon }) {
  const { edges, at, lat0, lon0, towns } = graph, kx = M * Math.cos(lat0 * rad), [x, y] = [(lon - lon0) * kx, (lat - lat0) * M], bit = [], long = [];
  edges.forEach((_, first) => {
    if (bit[first] !== undefined) return;
    const todo = [first], k = long.push(0) - 1;
    bit[first] = k;
    for (const e of todo) {
      long[k] += edges[e].len;
      for (const n of [edges[e].a, edges[e].b]) for (const [q] of at[n]) if (bit[q] === undefined) { bit[q] = k; todo.push(q); }
    }
  });
  const on = nearest(graph, x, y, null, e => long[bit[e]] >= ROOM);
  if (!on) return null;
  const q = edges[on.e], [px, py] = pointOf(q, on.d), s = at[q.b].length === 1 ? -1 : 1, i = Math.max(1, q.m.findIndex(m => m >= on.d)), [a, b] = [q.p[i - 1], q.p[i]];
  return { lat: lat0 + py / M, lon: lon0 + px / kx, dir: Math.atan2((b[0] - a[0]) * s, (b[1] - a[1]) * s) / rad, town: townAt(towns, px, py)?.[2] || '' };
}

// Where on its road a step is, d m along.
const along = ({ s, end, u }, d) => u - s * (end - d);

// How far along two roads part, or the shorter ends.
function parting(a, b) {
  const i = a.findIndex(({ e, s, end }, k) => e !== b[k]?.e || s !== b[k].s || end !== b[k].end), p = a[i], q = b[i];
  if (p && q && p.e === q.e && p.s === q.s) return Math.min(p.end, q.end); // one of them turns round on it
  return (a[i - 1] || a.at(-1)).end;
}

const beside = (a, b) => Math.abs(a.turn - b.turn) < FORK && Math.hypot(a.mouth[0] - b.mouth[0], a.mouth[1] - b.mouth[1]) < BESIDE;

// How far (x, y) lies from what of a box is not in another, m: Infinity where all of it is.
function offBeside([a, b, c, d], [p, q, r, s], x, y) {
  const left = [[a, Math.min(b, p), c, d], [Math.max(a, q), b, c, d], [a, b, c, Math.min(d, r)], [a, b, Math.max(c, s), d]].filter(([u, v, w, z]) => v - u > 1 && z - w > 1);
  return Math.min(Infinity, ...left.map(([u, v, w, z]) => Math.hypot(Math.max(0, u - x, x - v), Math.max(0, w - y, y - z))));
}

// How many m along a road, 1 from its beginning or -1 back, it gets out of a junction with its middle at (x, y); null where it does not.
function leaves({ p, m, len }, s, x, y) {
  const n = p.length, at = i => (s > 0 ? i : n - 1 - i), R = JUNCTION[1];
  for (let i = 1; i < n; i++) {
    const [a, b] = [p[at(i - 1)], p[at(i)]], [ux, uy, vx, vy] = [a[0] - x, a[1] - y, b[0] - a[0], b[1] - a[1]];
    if (Math.hypot(b[0] - x, b[1] - y) <= R) continue;
    // Where on this piece, 0 to 1, it is R from the middle.
    const vv = vx * vx + vy * vy, uv = ux * vx + uy * vy, t = (Math.sqrt(Math.max(0, uv * uv - vv * (ux * ux + uy * uy - R * R))) - uv) / vv;
    const [from, to] = [i - 1, i].map(k => (s > 0 ? m[at(k)] : len - m[at(k)]));
    return from + (to - from) * Math.min(1, Math.max(0, t));
  }
  return null;
}
// The road nearest (x, y) that runs along dir (rad; null: any way), of those that will do (is(road)), and where on it: {e, s: 1 along it, -1
// against, d: m along it}; null without one.
function nearest({ edges }, x, y, dir, is = () => true) {
  let best = null;
  edges.forEach(({ p, m }, e) => {
    if (!is(e)) return;
    for (let i = 1; i < p.length; i++) {
      const [[ax, ay], [bx, by]] = [p[i - 1], p[i]], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (l * l)));
      const cos = dir === null ? 1 : (dx * Math.sin(dir) + dy * Math.cos(dir)) / l, off = Math.hypot(ax + dx * t - x, ay + dy * t - y) + (1 - Math.abs(cos)) * 40;
      if (!best || off < best.off) best = { e, s: cos < 0 ? -1 : 1, d: m[i - 1] + l * t, off };
    }
  });
  return best;
}
