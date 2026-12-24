// The roads one explores (web/js/engine/explore.js): made of a small world by
// hand, and, where they are made (make worlds), of a real one ridden with turns
// at random, and built a window at a time.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { Bunch } from '../web/js/engine/bunch.js';
import { Explorer, graphOf } from '../web/js/engine/explore.js';
import { at, outlook, place, startOf, unpack } from '../web/js/engine/route.js';
import { crop, decode, raise } from '../web/js/engine/scenery.js';
import { pathAt, placer } from '../web/js/engine/seen.js';
import { Grid } from '../web/js/engine/world/grids.js';
import { TREES } from '../web/js/engine/world/kinds.js';
import { Guide } from '../web/js/view/guide3d.js';

// A world of 8 by 8 km round (0, 0), level but for `hill`(x, y), with these roads, each [class, surface, points, ...].
const SIDE = 800;
function worldOf(roads, hill = () => 10, own = []) {
  const g = { x0: -4000, y1: 4000, cell: 10, w: SIDE, h: SIDE }, data = new Float32Array(SIDE * SIDE);
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) data[j * SIDE + i] = hill(-3995 + i * 10, 3995 - j * 10);
  return { lat0: 52, lon0: 6, near: new Grid(g, data), roads, own };
}
const M = 111195.08, KX = M * Math.cos((52 * Math.PI) / 180);
const where = (x, y, dir) => ({ lat: 52 + y / M, lon: 6 + x / KX, dir });
const xy = (r, d) => { const p = at(r, d); return [Math.round((p.lon - 6) * KX), Math.round((p.lat - 52) * M)]; };
const near = (a, b, m = 3) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) <= m, `${a} is not at ${b}`);
// Rides on to d, as the session does.
const ride = (x, d) => { for (let m = 0; m <= d; m += 40) x.go(m); x.go(d); };

// A main road to the north with a cycle path 8 m east of it, and over both, at y = 1000, a street from west to east; a farm's drive of
// 60 m at y = 500 to the west; at y = 2000 the main road ends on another, that runs west and east, and has a hump of a dead end north.
const TOWN = [
  ['secondary', 'paved', [[0, -3900], [0, 500], [0, 1000]]], ['secondary', 'paved', [[0, 1000], [0, 2000]]],
  ['cycleway', 'paved', [[8, -3900], [8, 1000], [8, 1990]]],
  ['residential', 'paving_stones', [[-3000, 1000], [0, 1000], [8, 1000], [3000, 1000]]],
  ['service', null, [[0, 500], [-60, 500]]],
  ['tertiary', 'paved', [[-3000, 2000], [0, 2000], [3000, 2000]]],
  ['motorway', 'paved', [[-3900, 1500], [0, 1500], [3900, 1500]]], ['footway', 'paved', [[0, 1200], [2000, 1200]]],
  ['cycleway', 'paved', [[0, 1400], [900, 1400]], 0, 'sidewalk'], ['trunk', 'paved', [[0, 1600], [2000, 1600]]],
];

test('the roads for a bicycle, joined where the map joins them, up to some way inside the edge', () => {
  const g = graphOf(worldOf(TOWN)), kinds = new Set(g.edges.map(e => e.k));
  assert.deepEqual([...kinds].sort(), ['cycleway', 'residential', 'secondary', 'service', 'tertiary']);
  assert.ok(graphOf(worldOf(TOWN, undefined, [['trunk', 'paved']])).edges.some(e => e.k === 'trunk'), 'a trunk road where the route itself rides one');
  for (const [x, y] of g.nodes) assert.ok(Math.abs(x) <= 3700 && Math.abs(y) <= 3700, `${x}, ${y} lies too near the edge`);
  const cross = g.nodes.findIndex(([x, y]) => x === 0 && y === 1000);
  assert.equal(g.at[cross].length, 4, 'four ways at the crossing');
});

test('a road is as high wherever one comes from: smooth, and level over a bridge', () => {
  // A ditch of 8 m deep and 60 m wide across, with a bridge over it; and noise of a metre.
  const hill = (x, y) => 20 + (Math.abs(y - 1500) < 30 ? -8 : 0) + ((Math.round(x / 10) * 7 + Math.round(y / 10) * 13) % 5) / 5;
  const g = graphOf(worldOf([['tertiary', 'paved', [[0, 0], [0, 1450]]], ['tertiary', 'paved', [[0, 1450], [0, 1550]], 1], ['tertiary', 'paved', [[0, 1550], [0, 3000]]]], hill));
  for (const e of g.edges) for (let i = 0; i < e.z.length; i++) {
    assert.ok(Math.abs(e.z[i] - 20.4) < 0.6, `${e.z[i]} m high`);
    if (i) assert.ok(Math.abs(e.z[i] - e.z[i - 1]) < 0.12, 'no step');
  }
});

test('one begins where the picked route does, with road behind, and it is straight on that always goes on', () => {
  const x = new Explorer(graphOf(worldOf(TOWN)), { ...where(3, -200, 0), name: 'Dorp' }), r = x.route;
  assert.equal(startOf(r), 150);
  near(xy(r, 150), [0, -200]);
  near(xy(r, 0), [0, -350]);
  assert.equal(r.name, 'Dorp');
  for (let d = 0; d < 3000; d += 10) { x.go(d); assert.ok(r.total >= d + 1500); }
  near(xy(r, 1650), [0, 1300]);
  assert.equal(Math.round(r.step * (r.n - 1)), r.total);
  // At the end of the main road it goes left or right, not off the map; the end of the road there is no place to ride back from.
  assert.ok(Math.abs(xy(r, 2600)[1] - 2000) <= 3);
  assert.equal(place(r, 1e6).back, false);
  assert.equal(outlook(r, 2000).toGo, undefined);
});

test('the next left and right with how far it is, past a drive that goes nowhere and a cycle path beside the road', () => {
  const x = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0)), t = x.turns(150);
  assert.ok(Math.abs(t.left.in - 1200) < 2 && Math.abs(t.right.in - 1200) < 2, JSON.stringify(t));
  assert.equal(t.chosen, '');
  assert.ok(x.turn('right', 150));
  assert.equal(x.turns(150).chosen, 'right');
  ride(x, 1500);
  near(xy(x.route, 1650), [300, 1000]);
  assert.equal(x.route.surface.at(-1)?.[2], 'paving_stones');
  // Taken back, and the other way.
  const y = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0)), was = [...y.route.lat];
  y.turn('right', 150);
  y.turn('on', 150);
  assert.deepEqual(y.route.lat, was, 'the road as it was');
  y.turn('left', 150);
  near(xy(y.route, 1650), [-300, 1000]);
  // Too late, 10 m before it: the next one then.
  const z = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0));
  z.go(1340);
  assert.ok(z.turns(1340).left.in > 100);
});

// One turn is chosen at a time: another takes its place, as if straight on had been chosen in between, also where the one chosen first
// comes before it on the road.
test('right and then left goes left, and left and then right goes right, whichever of the two comes first', () => {
  for (const [first, then, side] of [['left', 'right', 1], ['right', 'left', -1]]) for (const nearer of [first, then]) {
    // A road north with a street to each side of it, at 500 and at 900 m; the street of `first` has one the other way off it.
    const y = { [nearer]: 500, [nearer === first ? then : first]: 900 }, to = { left: -3000, right: 3000 };
    const x = new Explorer(graphOf(worldOf([['tertiary', 'paved', [[0, -3000], [0, 500], [0, 900], [0, 3000]]],
      ...['left', 'right'].map(w => ['residential', 'paved', [[0, y[w]], [to[w] / 10, y[w]], [to[w], y[w]]]]),
      ...[-3000, 3000].map(v => ['residential', 'paved', [[to[first] / 10, y[first]], [to[first] / 10, v]]])])), where(0, 0, 0));
    const before = x.turns(150), plain = [...x.route.lat], w = x.window(150), far = way => `${first}, ${then}, ${nearer} nearer: ${JSON.stringify(way)}`;
    assert.deepEqual([before.left.in, before.right.in], [y.left, y.right].map(Math.round), far(before));
    assert.ok(x.turn(first, 150));
    assert.deepEqual(x.turns(150), { ...before, chosen: first }, 'each button says how far its press goes, whichever is chosen');
    assert.ok(w.until < w.to);
    assert.ok(x.turn(then, 150));
    assert.deepEqual(x.turns(150), { ...before, chosen: then });
    near(xy(x.route, 150 + y[then] + 200), [side * 200, y[then]]);
    // And taken back: the road and its windows are as they were.
    assert.ok(x.turn('on', 150));
    assert.deepEqual([x.turns(150), x.route.lat, w.until], [before, plain, w.to]);
  }
});

test('where the road ends, or the world, one turns round, and rides back as high', () => {
  const x = new Explorer(graphOf(worldOf([['residential', 'paved', [[0, 0], [0, 1000]]]], (a, b) => 10 + b / 50)), where(0, 300, 0)), r = x.route;
  assert.ok(Math.abs(x.turns(600).back - 250) < 2);
  near(xy(r, 850), [0, 1000], 6);
  near(xy(r, 950), [0, 900], 6);
  assert.ok(Math.abs(at(r, 950).ele - at(r, 750).ele) < 0.3);
  assert.deepEqual([x.turns(150).left, x.turns(150).right], [null, null]);
});

test('a window is the road round the rider as a route of its own, and says from where another turn makes it wrong', () => {
  const x = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0));
  ride(x, 1000);
  const w = x.window(1000);
  assert.equal(w.from % 30, 0);
  assert.ok(w.from <= 700 && w.from > 660);
  assert.equal(w.own.length, w.route.n);
  assert.equal(w.until, x.route.total);
  near(xy(w.route, 1000 - w.from), xy(x.route, 1000), 1);
  x.turn('left', 1000);
  assert.ok(Math.abs(w.until - 1350) < 2 && w.to > w.until);
  assert.equal(x.window(1000).until, x.route.total);
});

test('the way is lit from some way before a junction with a choice until past it, and round the end of the road; not where one only rides on', () => {
  const x = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0)), J = 1350; // the crossing at y = 1000
  assert.deepEqual(x.lit(150, 400), []);
  const [[a, b]] = x.lit(1200, 1400);
  assert.ok(a < J - 50 && b > J + 35, `${a} to ${b}`);
  assert.deepEqual(x.lit(b + 1, b + 50), [], 'past it');
  x.turn('left', 1200);
  assert.deepEqual(x.lit(1200, 1400), [[a, b]], 'as much of a turn');
  // The end of a road, at y = 1000: there and back.
  const y = new Explorer(graphOf(worldOf([['residential', 'paved', [[0, 0], [0, 1000]]]])), where(0, 300, 0));
  assert.deepEqual(y.lit(700, 900).map(q => q.map(Math.round)), [[780, 895]]);
  assert.equal(Math.round(y.end(870, 30)), 850, 'the end just turned round at');
});

test('where the world is not built in time one turns round, back over the road one came by; where it is, one rides on', () => {
  // A turn chosen just before the crossing: the window built has the road ahead, and up to 150 m of the street beside it.
  const x = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0)), J = 1350;
  ride(x, 1200);
  const w = x.window(1200);
  assert.equal(x.whole(w), Infinity);
  x.turn('left', 1300);
  const E = x.whole(w);
  assert.ok(E >= J + 140 && E <= J + 150, `whole up to ${E}`);
  const plain = [...x.route.lat];
  x.built = x.whole(w);
  assert.equal(x.end(1300), Infinity, 'too far off to show');
  assert.equal(x.end(1420), E);
  assert.equal(x.turns(1420).back, E - 1420);
  assert.deepEqual(x.lit(1440, 1600), [[E - 70, E]], 'lit up to it');
  // It comes: nothing has changed.
  x.built = Infinity;
  x.go(1460);
  assert.deepEqual([x.end(1460), x.route.lat.slice(0, plain.length)], [Infinity, plain]);
  // It does not come: round, and at the crossing one can choose again, on land that is built.
  const y = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0));
  ride(y, 1200);
  const v = y.window(1200);
  y.turn('left', 1300);
  for (let d = 1300; d < J + 280; d += 5) {
    y.built = y.whole(v);
    y.go(d);
    if (d > E - 20) assert.ok(y.built > d + 100, `turned round once, ${d} m along: ${y.built}`);
    if (d === E + 50) assert.ok(y.turns(d).left.in < 100 && y.turns(d).right.in < 100, 'the crossing again');
  }
  for (const m of [0, 50, 200]) near(xy(y.route, E + m), [J - E + m, 1000]);
  assert.equal(Math.round(v.until), J);
  assert.deepEqual([x.parted, y.parted], [1, 2], 'how often another road came ahead: the turn, and the turn and round');
  for (let i = 1; i < y.route.n; i++) assert.ok(Math.abs(y.route.ele[i] - y.route.ele[i - 1]) < 0.1);
});

// The street comes on a larger road 145 m from ours, and the world is built up to 5 m past that: turned round there, straight on is not
// the street one came by but the larger road the other way, where nothing is built either.
test('turned round just past a junction one rides back through it as one came, and not round and round on the spot', () => {
  const x = new Explorer(graphOf(worldOf([['tertiary', 'paved', [[0, -3000], [0, 1000], [0, 3000]]], ['residential', 'paved', [[0, 1000], [-145, 1000]]],
    ['primary', 'paved', [[-2145, 3000], [-145, 1000]]], ['primary', 'paved', [[-145, 1000], [-1237, -2000]]]])), where(0, -200, 0));
  ride(x, 1200);
  const w = x.window(1200), J = 1350;
  x.turn('left', 1300);
  const E = x.whole(w);
  assert.ok(E > J + 145 && E < J + 155, `whole up to ${E}`);
  let rounds = 0;
  for (let d = 1300; d < E + 100; d += 5) {
    const was = (x.built = x.whole(w));
    assert.ok(was > d, `at ${d} m one is past what is built, ${was}`);
    x.go(d);
    rounds += x.built > was;
  }
  assert.equal(rounds, 1);
  for (const m of [5, 40, 80]) near(xy(x.route, E + m), xy(x.route, E - m));
});

// The line the 3D world draws the road along (world/line.js) leaves out the points of a straight road: not the one where one turns round.
test('a straight road ridden to its end and back is drawn to its end and back', () => {
  // From 150 m south to a dead end 700 m north, then back, and on as straight past where one began.
  const x = new Explorer(graphOf(worldOf([['residential', 'paved', [[0, -3000], [0, 700]]]])), where(0, 0, 0)), w = x.window(150), there = placer(w.route, 52, 6);
  for (let d = 0; d <= w.to; d += 50) near([there(d).x, there(d).y], xy(w.route, d), 6);
  near([there(850).x, there(850).y], [0, 700], 6);
});

// view/guide3d.js, with a GL that only keeps what it is given: a road 7 m wide, kept on the right or on the left.
test('the way lit lies where I ride, past a junction and round at the end, and the barrier there is not painted anew each time', () => {
  for (const keep of [1, -1]) {
    let band;
    const gl = new Proxy({}, { get: (_, k) => (k === 'bufferData' ? (_a, b) => { band = b; } : /^[A-Z]/.test(k) ? 0 : () => ({})) });
    const x = new Explorer(graphOf(worldOf([['tertiary', 'paved', [[0, -3000], [0, 100], [0, 700]]], ['residential', 'paved', [[0, 100], [3000, 100]]]])), where(0, 0, 0));
    const { route } = x.window(150), there = placer(route, 52, 6), path = { lane: keep * 1.1, leeway: new Float32Array(9999).fill(2) }, me = new Bunch({ keep }).of('me', 0).side;
    there.keep = keep;
    const guide = new Guide(gl, () => null, '#1e6b62'), course = { place: there, path, route, from: 0 }, end = x.end(600);
    for (const [d, from, to] of [[240, 240, 290], [end - 60, end - 60, end], [end + 5, end + 5, end + 40]]) {
      guide.at(x, d, () => course);
      for (let m = from; m < to; m += 7) {
        const p = there.ride(m, pathAt(path, route, m, me)), rows = Array.from({ length: band.length / 6 }, (_, i) => band.subarray(i * 6, i * 6 + 6)).filter(q => Math.abs(q[4] - m) <= 0.51);
        const mid = k => rows.reduce((a, q) => a + q[k], 0) / rows.length;
        assert.ok(rows.length && Math.hypot(mid(0) - p.x, mid(1) - p.y) < 0.4, `${m} m along it lies at ${mid(0)}, ${mid(1)}, I at ${p.x}, ${p.y}`);
      }
    }
    const [sign] = guide.signs;
    sign.map = 'its picture';
    guide.at(x, end + 20, () => course);
    assert.equal(guide.signs[0]?.map, 'its picture');
    guide.at(x, end + 40, () => course);
    assert.equal(guide.signs.length, 0, 'gone once one is round');
  }
});

// A real world: its roads, from the start of its route on.
const file = new URL('../web/worlds/groesbeek.bin', import.meta.url), none = { skip: !existsSync(file) && 'no world of groesbeek here (make worlds)' };
function real() {
  const b = gunzipSync(readFileSync(file)), r = unpack(JSON.parse(readFileSync(new URL('../web/roads/groesbeek.json', import.meta.url))));
  const world = decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  return { world, x: new Explorer(graphOf(world), at(r, startOf(r))) };
}

// A walk of 20 km with turns at random.
test('20 km through a real world: no step, no wall, no end', none, () => {
  const { x } = real(), q = x.route;
  let seed = 7, taken = 0;
  const chance = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let d = 150; d < 20000; d += 10) {
    x.go(d);
    assert.ok(q.total >= d + 1500, `the road ends at ${q.total}, ${d} m along`);
    if (chance() > 0.03) continue;
    const p = at(q, d);
    taken += x.turn(chance() < 0.5 ? 'left' : 'right', d);
    assert.deepEqual([at(q, d).lat, at(q, d).lon, at(q, d).ele], [p.lat, p.lon, p.ele], `nobody moves by a choice, ${d} m along`);
  }
  assert.ok(taken > 30, `${taken} turns`);
  for (let i = 1; i < q.n; i++) {
    const [a, b2] = [xy(q, (i - 1) * 10), xy(q, i * 10)];
    assert.ok(Math.hypot(a[0] - b2[0], a[1] - b2[1]) < 13, `a step at ${i * 10} m`);
    assert.ok(Math.abs(q.ele[i] - q.ele[i - 1]) <= 2, `a wall at ${i * 10} m`);
  }
});

// The next window comes in place of the one drawn, and so must have the same trees, cars and benches along the road, and the road itself.
test('what stands along the road by chance stands there in the next window too', none, () => {
  const { world, x } = real(), sky = { season: 'summer', time: 'day', weather: 'clear', lat: 52 };
  const [a, b] = [400, 1130].map(d => {
    ride(x, d);
    const w = x.window(d);
    return { ...w, W: raise({ ...crop(world, w.route, [0, w.route.total]), own: w.own, signs: '' }, w.route, { detail: 1, sky, from: w.from }) };
  });
  const from = b.from + 60, to = a.to - 60;
  // What stands within 60 m of the road that both have.
  const there = ({ W, from: f }) => {
    const trees = [...W.blocks.values()].flatMap(bl => TREES.flatMap(k => bl.trees?.[k] || []).flatMap(t => Array.from({ length: t.n }, (_, i) => ({ x: t.a[i * 8], y: t.a[i * 8 + 1] }))));
    return [...trees, ...W.life.still].filter(p => { const { n, d } = W.nearRoad(p.x, p.y, 60); return n >= 0 && d < 60 && W.road[n].d + f > from && W.road[n].d + f < to; });
  };
  const [A, B] = [there(a), there(b)], same = A.filter(p => B.some(q => Math.hypot(p.x - q.x, p.y - q.y) < 0.25)).length;
  assert.ok(A.length > 500 && same > 0.97 * Math.max(A.length, B.length), `${same} of ${A.length} and ${B.length} are the same`);
  for (const p of a.W.road) {
    const n = (p.d + a.from - b.from) / 2.5, q = b.W.road[n];
    if (p.d + a.from > from && p.d + a.from < to) assert.ok(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 1, `the road lies ${p.x - q.x}, ${p.y - q.y}, ${p.z - q.z} m aside`);
  }
});
