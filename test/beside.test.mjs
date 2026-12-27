// The land beside a route's world (web/js/engine/world/squares.js): a world taken apart, into a middle and the squares round it as the
// server makes them, is the same once it is put together again, its roads (explore.js's join) and all that stands on it (crop.js's joined);
// and who explores rides on where the first of them ended.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { Explorer, graphOf, join } from '../web/js/engine/explore.js';
import { at } from '../web/js/engine/route.js';
import { crop, decode, raise } from '../web/js/engine/scenery.js';
import { joined } from '../web/js/engine/world/crop.js';
import { Grid } from '../web/js/engine/world/grids.js';
import { BEYOND, boxOf } from '../web/js/engine/world/squares.js';

const M = 111195.08, KX = M * Math.cos((52 * Math.PI) / 180), LISTS = ['houses', 'trees', 'roads', 'parts', 'pois', 'points', 'lines', 'streams', 'rails', 'towns'];
const where = (x, y, dir) => ({ lat: 52 + y / M, lon: 6 + x / KX, dir });
const xy = (r, d) => { const p = at(r, d); return [(p.lon - 6) * KX, (p.lat - 52) * M]; };

// What of a world a bake of the box [x0, x1, y0, y1] would have: all of each thing that comes in it.
function part(world, [x0, x1, y0, y1]) {
  const cut = g => {
    const i = Math.round((x0 - g.x0) / g.cell), j = Math.round((g.y1 - y1) / g.cell), w = Math.round((x1 - x0) / g.cell), h = Math.round((y1 - y0) / g.cell), data = new g.data.constructor(w * h);
    for (let r = 0; r < h; r++) data.set(g.data.subarray((j + r) * g.w + i, (j + r) * g.w + i + w), r * w);
    return new Grid({ x0, y1, cell: g.cell, w, h }, data);
  };
  const spot = k => o => o[k] > x0 && o[k] < x1 && o[k + 1] > y0 && o[k + 1] < y1;
  const line = k => o => { const [xs, ys] = [0, 1].map(e => o[k].map(p => p[e])); return Math.max(...xs) > x0 && Math.min(...xs) < x1 && Math.max(...ys) > y0 && Math.min(...ys) < y1; };
  const has = { houses: spot(0), trees: spot(0), pois: spot(0), points: spot(1), towns: spot(0), parts: line(0), roads: line(2), lines: line(1), streams: line(1), rails: line(1) };
  return { ...world, near: cut(world.near), cls: world.cls && cut(world.cls), ...Object.fromEntries(LISTS.map(k => [k, (world[k] || []).filter(has[k])])) };
}
// The squares of a list, each with its roads as they are read as it comes: of the land that is there by then, `first` (a world, its graph g) before all.
function squaresOf(world, first, g, list) {
  const out = [];
  for (const sq of list) {
    const w = part(world, boxOf(sq, BEYOND));
    out.push({ sq, world: w, roads: graphOf(joined(first, [...out.map(o => o.world), w], boxOf(sq, BEYOND)), { box: boxOf(sq), hole: g.box, rides: g.rides }) });
  }
  return out;
}

// 16 km a side, hilly: a road north and one east through it, a bridge over a valley just where two squares meet, a road that winds in and out
// of the middle at its corner, a cycle path beside the road north, and a farm's drive.
function big() {
  const hill = (x, y) => 60 + 40 * Math.sin(x / 700) * Math.cos(y / 900) - (Math.abs(x - 4000) < 40 ? 15 : 0), w = 1600, data = new Float32Array(w * w);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) data[j * w + i] = hill(-7995 + i * 10, 7995 - j * 10);
  const wind = Array.from({ length: 200 }, (_, i) => [400 + i * 8, 1200 + 260 * Math.sin(i / 7)]);
  return { lat0: 52, lon0: 6, near: new Grid({ x0: -8000, y1: 8000, cell: 10, w, h: w }, data), cls: new Grid({ x0: -8000, y1: 8000, cell: 20, w: w / 2, h: w / 2 }, new Uint8Array(w * w / 4)), own: [], roads: [
    ['tertiary', 'paved', [[0, -7900], [0, 0], [0, 1200], [0, 2500], [0, 7900]]], ['cycleway', 'paved', [[7, -7900], [7, 0], [7, 7900]]],
    ['secondary', 'paved', [[-7900, 0], [0, 0], [7, 0], [3950, 0]]], ['secondary', 'paved', [[3950, 0], [4050, 0]], 1], ['secondary', 'paved', [[4050, 0], [7900, 0]]],
    ['residential', 'paving_stones', wind], ['residential', 'paved', [[0, 1200], [400, 1200]]], ['service', null, [[0, 2500], [-90, 2500]]] ] };
}
const MIDDLE = [-1800, 1900, -1500, 1700], AROUND = [[0, 0], [-1, 0], [0, -1], [-1, -1]];
const sum = (list, f) => list.reduce((t, o) => t + f(o), 0);

test('roads cut at the edge of the land go on in that beside it: as long, as high, and joined as in one world', () => {
  const world = big(), whole = graphOf(world), base = part(world, MIDDLE), g = graphOf(base), first = structuredClone({ edges: g.edges, on: g.on, streets: g.streets });
  // (Two of the roads run just along the edge between two squares: they are in one of them.)
  for (const { roads } of squaresOf(world, base, g, AROUND)) join(g, roads);
  assert.deepEqual({ edges: g.edges.slice(0, first.edges.length), on: g.on.slice(0, first.on.length), streets: g.streets.slice(0, first.streets.length) }, first, 'what was there is as it was');
  const metres = (h, k) => sum(h.edges.filter(e => e.k === k && e.p.every(([x, y]) => Math.abs(x) < 4000.1 && Math.abs(y) < 4000.1)), e => e.len);
  assert.ok(Math.abs(metres(g, 'residential') - metres(whole, 'residential')) < 0.5, `${metres(g, 'residential')} m of streets, ${metres(whole, 'residential')} in one world`);
  assert.ok(Math.abs(metres(g, 'tertiary') - 8000) < 0.5 && Math.abs(metres(g, 'cycleway') - 8000) < 0.5, `${metres(g, 'tertiary')} and ${metres(g, 'cycleway')} m north`);
  // Every node but the ends of the roads themselves and of the land has a way on; and all hangs together.
  const ends = g.nodes.filter((_, i) => g.at[i].length === 1).map(q => q.map(Math.round));
  assert.ok(ends.every(([x, y]) => Math.abs(x) === 4000 || Math.abs(y) === 4000 || x === -90 || x === 1992), JSON.stringify(ends));
  const seen = new Set([0]);
  for (const n of seen) for (const [e, s] of g.at[n]) seen.add(s > 0 ? g.edges[e].b : g.edges[e].a);
  assert.equal(seen.size, g.nodes.length);
  // The height of a place on a road, in one world and in the parts of it.
  const high = (h, x, y) => { let best = [1e9]; for (const e of h.edges) for (let i = 1; i < e.p.length; i++) {
    const [a, b] = [e.p[i - 1], e.p[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = Math.max(0, Math.min(l, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l)), off = Math.hypot(a[0] + ((b[0] - a[0]) * t) / l - x, a[1] + ((b[1] - a[1]) * t) / l - y);
    if (off < best[0]) { const f = ((e.m[i - 1] + t) / e.len) * (e.z.length - 1), n = Math.min(e.z.length - 2, Math.floor(f)); best = [off, e.z[n] + (e.z[n + 1] - e.z[n]) * (f - n)]; } }
  return best[1]; };
  for (let v = -3800; v <= 3800; v += 45) for (const [x, y] of [[0, v], [v, 0]]) assert.ok(Math.abs(high(g, x, y) - high(whole, x, y)) < 0.3, `${high(g, x, y)} m for ${high(whole, x, y)} at ${x}, ${y}`);
});

test('who explores rides on where the world ended, once the land beside it is there: nobody moves, and the turn that was chosen is still taken', () => {
  const world = big(), base = part(world, MIDDLE), x = new Explorer(graphOf(base), where(0, -400, 0)), r = x.route, E = 150 + 400 + 1400;
  assert.equal(x.wanted(150)[1], -1, 'the nearest first: south, 800 m off');
  const alone = new Explorer(graphOf(base), where(0, -400, 0));
  alone.go(1000);
  assert.ok(Math.abs(xy(alone.route, E + 100)[1] - 1300) < 12, `round at the edge: ${xy(alone.route, E + 100)}`);
  const list = squaresOf(world, base, x.graph, AROUND), before = [...r.lat.slice(0, 60)];
  assert.ok(x.turn('left', 300));
  const chosen = x.turns(300), was = xy(r, 303);
  for (const { sq, roads } of list) x.add(sq, roads, `/${sq}`, 300);
  assert.deepEqual([x.turns(300).chosen, x.turns(300).left, xy(r, 303)], ['left', chosen.left, was]);
  x.turn('on', 300);
  assert.deepEqual(r.lat.slice(0, 40), before.slice(0, 40));
  for (let d = 300; d < 3500; d += 10) { x.go(d); const [a, b] = [xy(r, d), xy(r, d + 10)]; assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 10.5 && Math.abs(at(r, d + 10).ele - at(r, d).ele) < 1.9, `a step at ${d} m`); }
  assert.ok(xy(r, E + 1000)[1] > 2300, `on past the edge: ${xy(r, E + 1000)}`);
  // The next square north is wanted before one is there; what waits is passed over; and the window says which files it takes.
  const next = x.wanted(3400);
  assert.equal(next[1], 1);
  assert.notDeepEqual(x.wanted(3400, q => String(q) === String(next)), next);
  x.add([-1, -2], { ...x.graph, nodes: [], edges: [], streets: [], on: [] }, 'far', 3400);
  assert.deepEqual(x.window(3480, 3000).land.sort(), ['/-1,-1', '/-1,0', '/0,-1', '/0,0'], 'as far as one sees, and no further');
  // It comes while one rides back from the edge of a world without it: that ride is as it was.
  const y = new Explorer(graphOf(base), where(0, 1200, 0)), d = 150 + 200 + 20, here = xy(y.route, d);
  y.go(d);
  for (const { sq, roads } of list) y.add(sq, roads, `/${sq}`, d);
  assert.deepEqual([xy(y.route, d), Math.round(xy(y.route, d + 100)[1])], [here, 1280]);
});

// A street to the west that ended at the edge, too soon to be offered as a turn, goes on once the land is there: before the left that was chosen.
test('a nearer turn that comes with the land does not take the place of the one that is chosen; asked for again, it does', () => {
  const world = { ...big(), roads: [['tertiary', 'paved', [[-1450, -7900], [-1450, 300], [-1450, 700], [-1450, 7900]]], ['residential', 'paved', [[-1450, 300], [-7900, 300]]],
    ['residential', 'paved', [[-1450, 700], [-1480, 700], [-1480, 1250]]]] }, base = part(world, MIDDLE), x = new Explorer(graphOf(base), where(-1450, 0, 0));
  const left = () => { const t = x.turns(150); return [t.chosen, Math.round(t.left.in)]; };
  assert.ok(x.turn('left', 150));
  assert.deepEqual(left(), ['left', 700]);
  for (const { sq, roads } of squaresOf(world, base, x.graph, AROUND)) x.add(sq, roads, `/${sq}`, 150);
  assert.deepEqual(left(), ['left', 700], 'the one that is taken');
  assert.ok(Math.abs(xy(x.route, 150 + 700 + 200)[1] - 870) < 15, `${xy(x.route, 150 + 700 + 200)}`);
  assert.ok(x.turn('left', 150));
  assert.deepEqual(left(), ['left', 300]);
  assert.ok(xy(x.route, 150 + 300 + 400)[0] < -1800, `${xy(x.route, 150 + 300 + 400)}`);
});

// The heights a route's world has away from the route are coarse, and those of a square are not: some metres apart in a town of towers. A
// road rose 8 m in the 8 m between the edge and the next junction.
test('where the ground of the land beside lies otherwise, the road goes over into it as the ground does', () => {
  const world = big(), base = part(world, MIDDLE), off = { ...world, near: new Grid(world.near, world.near.data.map(z => z + 6)) }, x = new Explorer(graphOf(base), where(0, 900, 0)), r = x.route;
  // (With a junction 8 m past the edge at y = 1400.)
  off.roads = [...world.roads.slice(1), ['tertiary', 'paved', [[0, -7900], [0, 0], [0, 1200], [0, 1408], [0, 2500], [0, 7900]]], ['residential', 'paved', [[0, 1408], [300, 1408]]]];
  const list = squaresOf(off, base, x.graph, AROUND), box = [-300, 300, 900, 3000], ground = joined(base, list.map(o => o.world), box).near;
  for (const { sq, roads } of list) x.add(sq, roads, `/${sq}`, 160);
  for (let d = 160; d < 1500; d += 10) x.go(d);
  assert.ok(xy(r, 1400)[1] > 2100, `on past the edge: ${xy(r, 1400)}`);
  for (let d = 200; d < 1400; d += 10) {
    const [a, b] = [at(r, d).ele, at(r, d + 10).ele], [u, v] = xy(r, d);
    assert.ok(Math.abs(b - a) < 1.2, `${(b - a).toFixed(1)} m up in 10 m, ${d} m along, at y = ${v.toFixed(0)}`);
    assert.ok(Math.abs(a - ground.at(u, v)) < 1.5, `the road ${(a - ground.at(u, v)).toFixed(1)} m over the ground at y = ${v.toFixed(0)}`);
  }
});

const file = new URL('../web/worlds/bollenstreek.bin', import.meta.url), none = { skip: !existsSync(file) && 'no world of bollenstreek here (make worlds)' };
test('a real world taken apart and put together is the same world: its ground, all that stands on it, and what is built of it', none, () => {
  const b = gunzipSync(readFileSync(file)), whole = decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  // 3 km round where two squares of it meet, and those two: this world has its samples where the server has those of a square.
  const base = part(whole, [-3500, -500, 2500, 5500]), all = [[-1, 0], [-1, 1]];
  const start = { lat: whole.lat0 + 4000 / M, lon: whole.lon0 - 2000 / (M * Math.cos((whole.lat0 * Math.PI) / 180)), dir: 0 }, g = graphOf(base), [x, y] = [new Explorer(g, start), new Explorer(graphOf(whole), start)];
  const squares = squaresOf(whole, base, g, all);
  for (const { sq, roads } of squares) x.add(sq, roads, sq.join(), 150);
  const { rides, box } = x.window(150, 6000), W = joined(base, squares.map(q => q.world), box), C = crop(W, null, undefined, rides), O = crop(whole, null, undefined, rides);
  let far = 0, other = 0, n = 0;
  for (let i = 0; i < C.near.w; i += 3) for (let j = 0; j < C.near.h; j += 3) {
    const [px, py] = [C.near.x(i), C.near.y(j)];
    if (!squares.some(q => q.world.near.inside(px, py)) && !base.near.inside(px, py)) continue;
    n++; far = Math.max(far, Math.abs(C.near.at(px, py) - whole.near.at(px, py))); other += C.cls.nearest(px, py) !== whole.cls.nearest(px, py);
  }
  assert.ok(n > 5000 && far < 1e-3 && other < n / 500, `of ${n} places the ground is ${far} m off at most, and ${other} of another kind`);
  const inside = ([px, py]) => C.near.inside(px, py) && O.near.inside(px, py) && (base.near.inside(px, py) || squares.some(q => q.world.near.inside(px, py)));
  for (const [name, k] of [['houses', 0], ['trees', 0], ['points', 1]]) {
    const [A, B] = [C, O].map(w => w[name].map(o => [o[k], o[k + 1]]).filter(inside).map(String).sort());
    assert.ok(A.length && A.join(' ') === B.join(' '), `${name}: ${A.length} for ${B.length}`);
  }
  assert.equal(new Set(C.roads.map(o => JSON.stringify(o))).size, C.roads.length, 'each road once');
  // Built, it is the ground and the road one rides on; as high as in the whole world to some centimetres but near the edges of the land.
  const sky = { season: 'summer', time: 'day', weather: 'clear', lat: 52 }, built = raise(C, null, { detail: 1, sky, rides });
  assert.ok(built.road.length > 1000 && built.road.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
  // A road that was cut at an edge comes to it from both sides, and is no junction there: none of it is left to the map's own roads, without a kerb.
  const edge = ([u, v]) => Math.min(Math.abs(v - 4000), ...g.box.map((w, k) => Math.abs((k < 2 ? u : v) - w))) < 0.05, tips = built.parts.flatMap(({ n, to }) => [built.road[n], built.road[to]]);
  const cut = g.nodes.filter((q, i) => g.at[i].length === 2 && edge(q) && built.nearRoad(...q, 8).n >= 0).map(q => tips.filter(p => Math.hypot(p.x - q[0], p.y - q[1]) < 0.5).length);
  assert.ok(cut.length && cut.every(many => many === 2), `${cut} ends at the roads cut`);
  assert.ok(y.route.total && Math.abs(x.route.ele[20] - y.route.ele[20]) < 0.3);
});
