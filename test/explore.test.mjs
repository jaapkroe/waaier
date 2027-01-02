// The roads one explores (web/js/engine/explore.js): made of a small world by
// hand, and, where they are made (make worlds), of a real one ridden with turns
// at random, and built a window at a time.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { Explorer, MOST_LAT, frameAt, graphOf, onward, startIn } from '../web/js/engine/explore.js';
import { at, build, outlook, place, startOf, surfaceAt, unpack } from '../web/js/engine/route.js';
import { crop, decode, raise } from '../web/js/engine/scenery.js';
import { BACK, LEVELS, PLANTS, THIN, camera, half, lens, look, pathAt, placer, room, trianglesOf } from '../web/js/engine/seen.js';
import { Grid } from '../web/js/engine/world/grids.js';
import { TREES } from '../web/js/engine/world/kinds.js';
import { packWorld } from '../web/js/engine/world/pack.js';
import { Guide } from '../web/js/view/guide3d.js';
import { CORNER, model } from '../web/js/view/trees3d.js';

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

// A route up the main road to y = 300, a metre beside the map's line and 7 m higher than that has it, its last 200 m of setts.
const UP = high => ({ ...build('Op', Array.from({ length: 101 }, (_, i) => ({ lat: where(1, -700 + i * 10).lat, lon: where(1, 0).lon, ele: high(i) }))),
  surface: [[800, 1000, 'paving_stones']] });
test('past the end of a route the road goes on, every metre of the route where it was and without a step', () => {
  const g = graphOf(worldOf(TOWN)), r = UP(i => 7 + i * 0.1), x = onward(g, r, r.total), q = x.route;
  assert.equal(x.since, r.total);
  for (let d = 0; d < r.total; d += 50) { near(xy(q, d), xy(r, d), 1.5); assert.ok(Math.abs(at(q, d).ele - at(r, d).ele) < 0.01, `as high at ${d} m`); }
  assert.deepEqual([700, 900, 1100].map(d => surfaceAt(q, d)), ['', 'paving_stones', '']);
  ride(x, 1600);
  near(xy(q, 1500), [0, 800]);
  for (let i = 1; i < 200; i++) assert.ok(Math.abs(q.ele[i] - q.ele[i - 1]) < 0.15, `a step of ${q.ele[i] - q.ele[i - 1]} m at ${i * 10} m`);
  assert.ok(Math.abs(q.ele[150] - r.ele.at(-1)) < 0.05, 'on as high as the route ended');
  // The next street is there to turn into, and the world is laid on its own height.
  assert.ok(x.turn('right', 1600));
  ride(x, 1900);
  near(xy(q, 1800), [100, 1000]);
  // Flat as chosen: flat up to the end, and then the land's own height.
  const flat = onward(g, { ...r, flat: true }, r.total).route;
  assert.ok(flat.ele.slice(0, 150).every(z => Math.abs(z - 10) < 0.01));
});

test('after laps of a loop, and there and back, as many metres as were ridden', () => {
  const g = graphOf(worldOf(TOWN)), r = UP(() => 10), back = onward(g, r, 2 * r.total - 150);
  near(xy(back.route, 1400), [0, -100]);
  near(xy(back.route, 2 * r.total - 150 + 200), [0, -750], 3);
  const round = [[0, 500], [0, 1000], [500, 1000], [500, 500]].flatMap(([a, b], i, all) => { const [c, d] = all[(i + 1) % 4]; return Array.from({ length: 50 }, (_, k) => [a + ((c - a) * k) / 50, b + ((d - b) * k) / 50]); });
  const loop = build('Rond', [...round, round[0]].map(([a, b]) => ({ ...where(a, b), ele: 10 })), { loop: true }), x = onward(g, loop, 2 * loop.total);
  assert.equal(loop.loop, true);
  near(xy(x.route, loop.total + 250), [0, 750]);
  assert.equal(x.route.loop, false);
  assert.ok(x.route.total > 2 * loop.total + 1500);
});

test('no road goes on from a velodrome, and in a group all ride the same one, whatever is built', () => {
  const g = graphOf(worldOf(TOWN)), r = UP(() => 10), off = { ...r, lon: r.lon.map(v => v + 60 / KX) };
  assert.equal(onward(g, off, off.total), null);
  const [a, b] = [onward(g, r, r.total, true), onward(g, r, r.total, true)];
  a.built = 1200;
  for (let d = 900; d < 2500; d += 7) a.go(d);
  for (let d = 900; d < 2500; d += 130) b.go(d);
  const n = Math.min(a.route.n, b.route.n);
  assert.deepEqual(a.route.lat.slice(0, n), b.route.lat.slice(0, n));
  assert.deepEqual(a.route.lon.slice(0, n), b.route.lon.slice(0, n));
});

// A group: who leads chooses, each phone goes through the same list, whenever it comes and however far each has laid the road by then; what the
// screen asks in between changes nothing. The land to the north comes as one of them, and the road that ended there goes on.
test('the turns and the land of a group give one road on every phone, also on one that comes in later', () => {
  const start = where(0, -200, 0), made = () => new Explorer(graphOf(worldOf(TOWN)), start, { shared: true });
  const north = graphOf({ ...worldOf([['tertiary', 'paved', [[-2000, 2000], [-2000, 3700]]], ['tertiary', 'paved', [[-2000, 3700], [-2000, 3900], [2500, 3900]]]]) }, { box: [-3700, 3700, 2000, 4000] });
  const list = [{ d: 400, to: 'right' }, { d: 420, to: 'left' }, { d: 900, to: 'on' }, { d: 950, to: 'left' }, { d: 1400, land: [0, 1] }, { d: 2000, to: 'right' }, { d: 2500, to: 'left' }];
  const heed = (x, { d, to, land }) => { x.go(d); if (to) x.turn(to, d); else x.add(land, structuredClone(north), 'north', d); };
  const [a, b, c] = [made(), made(), made()];
  let [i, j] = [0, 0];
  for (let d = 0; d < 4000; d += 5) { a.go(d); while (list[i]?.d <= d) heed(a, list[i++]); }
  // Ahead of the list, with a screen that looks; and the list a little late.
  for (let d = 0; d < 4000; d += 45) { b.go(d); b.turns(d + 40); b.wanted(d); b.junction(d); b.end(d); while (list[j]?.d <= d - 35) heed(b, list[j++]); }
  for (const x of list) heed(c, x);
  c.go(4000);
  const n = Math.min(a.route.n, b.route.n, c.route.n);
  assert.ok(n > 400);
  for (const x of [b, c]) for (const k of ['lat', 'lon', 'ele']) assert.deepEqual(x.route[k].slice(0, n), a.route[k].slice(0, n), k);
  const plain = made();
  plain.go(4000);
  assert.notDeepEqual(plain.route.lat.slice(0, n), a.route.lat.slice(0, n), 'the list matters');
});

// A place of one's own: the land the server makes has it near its middle, and one starts on the nearest road that leads somewhere.
test('who starts at a place of their own has land on every side, and the same land as who starts next to it', () => {
  for (const [lat, lon] of [[52.0016, 6.0092], [-33.92, 18.42], [0, 0], [MOST_LAT, 20], [-MOST_LAT, -70]]) {
    const { lat0, lon0 } = frameAt({ lat, lon }), x = (lon - lon0) * M * Math.cos((lat0 * Math.PI) / 180), y = (lat - lat0) * M;
    for (const v of [x, y]) assert.ok(v > 1400 && v < 2600, `${lat}, ${lon}: ${x}, ${y}`);
    for (const v of [lat0, lon0]) assert.equal(v, Math.round(v * 1e6) / 1e6, 'as the server takes it');
  }
  assert.deepEqual(frameAt({ lat: 52.0001, lon: 6.0001 }), frameAt({ lat: 51.9999, lon: 5.9999 }));
});

test('one starts on the road nearest to the place, away from its dead end, and not on a scrap that leads nowhere', () => {
  const roads = [...TOWN, ['residential', 'paved', [[500, -2000], [900, -2000]]], ['residential', 'paved', [[0, -1000], [-700, -1000]]], ['secondary', 'paved', [[0, -1000], [0, -999]]]];
  const g = graphOf({ ...worldOf(roads), land: 'NL', towns: [[100, 900, 'Dorp', 'locality', 'town'], [90, 900, 'Wijk', 'neighborhood', '']] });
  const start = (x, y) => { const s = startIn(g, where(x, y)); return [Math.round((s.lon - 6) * KX), Math.round((s.lat - 52) * M), Math.round(s.dir), s.town]; };
  assert.deepEqual(start(600, 1040).slice(0, 2), [600, 1000]);
  assert.equal(start(600, 1040)[3], 'Dorp', 'the town, not a part of it');
  assert.deepEqual(start(700, -1950).slice(0, 2), [8, -1950], 'not the 400 m that hang together with nothing');
  assert.equal(start(8, -3000)[3], '');
  assert.equal(startIn(graphOf(worldOf([['residential', 'paved', [[0, 0], [900, 0]]]])), where(0, 0)), null, 'no road to ride');
  assert.equal(startIn(graphOf(worldOf([])), where(0, 0)), null);
  // A road of 3 km with its end near the place, drawn either way: off to where it goes on, and one rides.
  for (const line of [[[0, 0], [1500, 0], [3000, 0]], [[3000, 0], [1500, 0], [0, 0]]]) {
    const far = graphOf(worldOf([['residential', 'paved', line], ['residential', 'paved', [[3000, 0], [3000, 2000]]]])), s = startIn(far, where(200, 30));
    assert.equal(Math.round(s.dir), 90);
    near(xy(new Explorer(far, s).route, 650), [700, 0]);
  }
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
    const before = x.turns(150), plain = [...x.route.lat], w = x.window(150, 6000), whole = x.until(w, 150), far = way => `${first}, ${then}, ${nearer} nearer: ${JSON.stringify(way)}`;
    assert.deepEqual([before.left.in, before.right.in], [y.left, y.right].map(Math.round), far(before));
    assert.ok(x.turn(first, 150));
    assert.deepEqual(x.turns(150), { ...before, chosen: first }, 'each button says how far its press goes, whichever is chosen');
    assert.ok(x.turn(then, 150));
    assert.deepEqual(x.turns(150), { ...before, chosen: then });
    near(xy(x.route, 150 + y[then] + 200), [side * 200, y[then]]);
    // And taken back: the road, and how far it is finished, are as they were.
    assert.ok(x.turn('on', 150));
    assert.deepEqual([x.turns(150), x.route.lat, x.until(w, 150)], [before, plain, whole]);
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

test('of the roads round the rider the nearest are finished, each a part of its street, whichever way one goes', () => {
  const x = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0)), J = 1350; // the crossing at y = 1000
  ride(x, 1000);
  const w = x.window(1000, 4000), long = w.rides.reduce((m, r) => m + r.to - r.from, 0), on = (r, d) => xy(r.route, d);
  assert.ok(long > 3700 && long < 4100, `${long} m`);
  // The main road is one street through the crossing, up to the road it ends on; of the one over it each arm ends on that.
  const main = w.rides.find(r => r.own[0][0] === 'secondary'), arm = v => v.rides.find(r => r.own[0][0] === 'residential' && on(r, r.from + 50)[0] < 0), side = arm(w);
  near(on(main, main.to), [0, 2000]);
  assert.ok(on(main, main.from)[1] < 700, 'also behind the rider');
  assert.equal(w.rides.filter(r => r.own[0][0] === 'residential').length, 2);
  assert.ok(side.to - side.from > 140 && Math.min(...[side.from, side.to].map(d => Math.abs(on(side, d)[0]))) < 3, `the street is finished from ${on(side, side.from)} to ${on(side, side.to)}`);
  assert.ok(x.until(w, 1000) > 1000 + 1200, `the way ahead up to ${x.until(w, 1000)}`);
  // A turn: the same of all of it that both have, sample for sample; and the way that is chosen further.
  x.turn('left', 1000);
  assert.ok(x.until(w, 1000) > J + 140 && x.until(w, 1000) < J + 1000, `${x.until(w, 1000)}`);
  const v = x.window(1000, 4000), again = arm(v);
  assert.deepEqual([again.route, again.seed, again.from % 2.5, side.from % 2.5], [side.route, side.seed, 0, 0]);
  assert.ok(again.to - again.from > side.to - side.from + 300);
});

test('the next junction with a choice, with every way on there and the one that is taken', () => {
  const x = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0)), J = 1350; // the crossing at y = 1000
  const seen = d => { const { at: m, to, mine, others } = x.junction(d); return [m, to, mine, ...others].map(v => Math.round(v) + 0); };
  assert.deepEqual(seen(400), [J, J, 0, -90, 90], 'the cycle path beside the road is one with it, and the drive before it is no choice');
  x.turn('left', 1200);
  assert.deepEqual(seen(1200), [J, J, -90, 0, 90]);
  assert.deepEqual([x.junction(J + 5).at, x.junction(J + 20)?.at === x.junction(J).at], [x.junction(J).at, false], 'until one is out of it, then the next');
  // Each says where one was out of the one before it; and a button's arrow goes the way its turn does.
  assert.equal(x.junction(400).since, 0);
  if (x.junction(J + 20)) assert.equal(Math.round(x.junction(J + 20).since), J);
  assert.deepEqual(['left', 'right'].map(e => Math.round(new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0)).turns(1200)[e].turn)), [-90, 90]);
  // The end of a road is no choice; that has its barrier.
  const y = new Explorer(graphOf(worldOf([['residential', 'paved', [[0, 0], [0, 1000]]]])), where(0, 300, 0));
  assert.equal(y.junction(700), null);
  assert.equal(Math.round(y.end(870, 30)), 850, 'the end just turned round at');
});

// A roundabout of 16 m radius with five roads, the way it is mapped: eight stretches, and none of its corners a crossing of two roads.
test('of a junction every way that leaves it can be taken, each by the shortest way through: pressed again, the next on that side', () => {
  const on = (deg, r) => [r * Math.sin(deg * Math.PI / 180), r * Math.cos(deg * Math.PI / 180)], arms = [180, 270, 0, 60, 120];
  const x = new Explorer(graphOf(worldOf([['tertiary', 'paved', Array.from({ length: 25 }, (_, i) => on(i * 15, 16))], ...arms.map(a => ['tertiary', 'paved', [on(a, 16), on(a, 3000)]])])), where(0, -500, 0));
  const t = x.turns(150), J = 150 + t.left.in, to = () => { const [a, b] = xy(x.route, J + 150); return Math.round(Math.atan2(a, b) / Math.PI * 180); };
  assert.deepEqual([t.left.of, t.right.of, Math.round(J)], [1, 2, 634]);
  assert.ok(Math.abs(to()) < 2, `straight on: ${to()}`);
  const gone = ['left', 'right', 'right', 'right'].map(w => { assert.ok(x.turn(w, 150)); return [to(), x.turns(150)[w].nth]; });
  assert.deepEqual(gone, [[-90, 0], [120, 0], [60, 1], [120, 0]].map(([a, k], i) => [gone[i][0] + (Math.abs(gone[i][0] - a) < 3 ? a - gone[i][0] : 0), k]), JSON.stringify(gone));
  for (let i = 1, d = 0; i < 20; i++, d = 0) { const [a, b] = [xy(x.route, J + i * 10 - 10), xy(x.route, J + i * 10)]; d = Math.hypot(...b) - Math.hypot(...a); if (i > 6) assert.ok(d > 5, 'and away from it'); }
});

test('where the world is not built in time one turns round, back over the road one came by; where it is, one rides on', () => {
  // A turn chosen just before the crossing: the window built has the road ahead, and some of the street beside it.
  const x = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0)), J = 1350;
  ride(x, 1200);
  const w = x.window(1200, 2200);
  x.turn('left', 1300);
  const E = x.until(w, 1300);
  assert.ok(E >= J + 140 && E <= J + 270, `finished up to ${E}`);
  const plain = [...x.route.lat];
  x.built = x.until(w, 1300);
  assert.equal(x.end(1300), Infinity, 'too far off to show');
  assert.equal(x.end(E - 80), E);
  assert.equal(x.turns(E - 80).back, 80);
  // It comes: nothing has changed.
  x.built = Infinity;
  x.go(E - 40);
  assert.deepEqual([x.end(E - 40), x.route.lat.slice(0, plain.length)], [Infinity, plain]);
  // It does not come: round, and at the crossing one can choose again, on land that is built.
  const y = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0));
  ride(y, 1200);
  const v = y.window(1200, 2200);
  y.turn('left', 1300);
  for (let d = 1300; d < 2 * E - J - 20; d += 5) {
    y.built = y.until(v, d);
    y.go(d);
    if (d > E - 20) assert.ok(y.built > d + 100, `turned round once, ${d} m along: ${y.built}`);
    if (d === 2 * E - J - 50) assert.ok(y.turns(d).left.in < 100 && y.turns(d).right.in < 100, 'the crossing again');
  }
  for (const m of [0, 50, 200]) near(xy(y.route, E + m), [J - E + m, 1000]);
  assert.deepEqual([x.parted, y.parted], [1, 2], 'how often another road came ahead: the turn, and the turn and round');
  for (let i = 1; i < y.route.n; i++) assert.ok(Math.abs(y.route.ele[i] - y.route.ele[i - 1]) < 0.1);
});

// The street comes on a larger road 145 m from ours, and the world is built up to 5 m past that: turned round there, straight on is not
// the street one came by but the larger road the other way, where nothing is built either.
test('turned round just past a junction one rides back through it as one came, and not round and round on the spot', () => {
  const x = new Explorer(graphOf(worldOf([['tertiary', 'paved', [[0, -3000], [0, 1000], [0, 3000]]], ['residential', 'paved', [[0, 1000], [-145, 1000]]],
    ['primary', 'paved', [[-2145, 3000], [-145, 1000]]], ['primary', 'paved', [[-145, 1000], [-1237, -2000]]]])), where(0, -200, 0));
  ride(x, 1200);
  const w = x.window(1200, 4000), J = 1350;
  x.turn('left', 1300);
  // As if no more were built.
  const E = J + 150;
  x.until = () => (x.parted > 1 ? Infinity : E);
  let rounds = 0;
  for (let d = 1300; d < E + 100; d += 5) {
    const was = (x.built = x.until(w));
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
  const { route } = new Explorer(graphOf(worldOf([['residential', 'paved', [[0, -3000], [0, 700]]]])), where(0, 0, 0)), there = placer({ ...route, exact: true }, 52, 6);
  for (let d = 0; d <= route.total; d += 50) near([there(d).x, there(d).y], xy(route, d), 6);
  near([there(850).x, there(850).y], [0, 700], 6);
});

// view/guide3d.js, with a GL that only keeps what it is given: a road 7 m wide, kept on the right or on the left.
test('50 m before a junction lies a plate with its directions, from there on the way one takes, which turns with it, and there an arrow for each other; the barrier is not painted anew each time', () => {
  let laid;
  const gl = new Proxy({}, { get: (_, k) => (k === 'bufferData' ? (_a, b) => { laid = b; } : /^[A-Z]/.test(k) ? 0 : () => ({})) });
  // North, with a street to the right at y = 100, 250 m along.
  const x = new Explorer(graphOf(worldOf([['tertiary', 'paved', [[0, -3000], [0, 100], [0, 700]]], ['residential', 'paved', [[0, 100], [3000, 100]]]])), where(0, 0, 0));
  const course = () => ({ place: placer({ ...x.route, exact: true }, 52, 6), path: { lane: 0, leeway: new Float32Array(9999).fill(2) }, route: x.route, from: 0 }), guide = new Guide(gl, () => null, '#1e6b62');
  // The box round the corners of the band, or of the other arrows: from west, from south, to east, to north.
  const box = mine => { const of = Array.from({ length: laid.length / 6 }, (_, i) => laid.subarray(i * 6, i * 6 + 6)).filter(q => (mine === undefined ? q[5] === -2 : mine ? q[5] >= 0 : q[5] === -1)); return [[0, Math.min], [1, Math.min], [0, Math.max], [1, Math.max]].map(([k, f]) => f(...of.map(q => q[k]))); };
  const within = (a, b) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 2), `${a.map(v => v.toFixed(1))} is not ${b}`);
  let on = course();
  guide.at(x, 150, on);
  assert.equal(guide.show, 0, 'not from 100 m before it');
  guide.at(x, 185, on);
  assert.equal(guide.show, 1, 'but from 65 m');
  within(box(), [-1.6, 50, 1.6, 63]);
  within(box(true), [-0.4, 63, 0.4, 110]);
  guide.at(x, 212, on);
  within(box(false), [0.6, 99, 2.4, 101]);
  x.turn('right', 212);
  guide.at(x, 212, (on = course()));
  within(box(true), [-0.4, 63, 10, 100.4]);
  within(box(false), [-0.5, 101.6, 0.5, 106.5]);
  x.turn('on', 212);
  const end = x.end(600);
  guide.at(x, end - 60, (on = course()));
  assert.equal(guide.show, 0, 'none at the end of the road');
  const [sign] = guide.signs;
  sign.map = 'its picture';
  guide.at(x, end + 20, on);
  assert.equal(guide.signs[0]?.map, 'its picture');
  guide.at(x, end + 40, on);
  assert.equal(guide.signs.length, 0, 'gone once one is round');
});

// The last finished road of a window ends 30 m past the start, and the way goes on over the land: where the two met there was no number,
// so no place for me or the camera from there on: a white picture.
test('past the last road that is finished one rides on over the land, everywhere on a place', () => {
  const x = new Explorer(graphOf(worldOf(TOWN)), where(0, -200, 0)), many = 153, roads = new Float32Array(many * 4);
  for (let k = 0; k < many; k++) roads.set([0, -350 + k * 2.5, 10, 0], k * 4);
  const made = { lat0: 52, lon0: 6, roads, leeway: new Float32Array(many).fill(2), falls: new Float32Array(many * 2) }, c = x.course(150, made, worldOf(TOWN).near, () => 3);
  for (let m = 100; m < 700; m++) { const off = pathAt({ ...c.path, lane: 0 }, c.route, m, 1.1), p = c.place.ride(m, off); assert.ok([off, p.x, p.y, p.z].every(Number.isFinite), `no place ${m} m along`); }
});

// The last few metres of a street, with none of the rest: rounded to where they begin they lay past its end, a road of no length, on which
// the build stopped, and with it the world.
test('every road that is finished has a length, however few of them there may be', () => {
  // A street of 68 m that ends on another, with a path off it 2 m before that.
  const g = graphOf(worldOf([['tertiary', 'paved', [[-3000, 68], [0, 68], [3000, 68]]], ['residential', 'paved', [[0, 0], [0, 66], [0, 68]]], ['service', 'paved', [[0, 66], [-90, 60]]]]));
  for (let roam = 5; roam < 700; roam += 5) for (const { from, to, route } of new Explorer(g, where(-60, 68, 90)).window(150, roam).rides) assert.ok(from < to && to <= route.total, `${from} to ${to} of ${route.total}, ${roam} m in all`);
});

// Round a corner as tight as two junctions side by side make one: the camera turns after the road softly, and there I rode out of the picture.
test('I stay in the picture through the tightest turn', () => {
  const x = new Explorer(graphOf(worldOf([['tertiary', 'paved', [[0, -3000], [0, 100], [5, 100], [5, -3000]]]])), where(0, 0, 0)), picture = { x: 0, y: 0, w: 1032, h: 700 };
  const route = { ...x.route, exact: true }, there = placer(route, 52, 6), path = { lane: 0, leeway: new Float32Array(9999).fill(2) };
  for (let d = 160, was = null; d < 400; d += 0.3) {
    const off = pathAt(path, route, d, 1.1), p = there.ride(d, off);
    was = camera(there, d, off, was, 1 / 30, room(1032, 700), BACK, half(picture));
    const q = lens(was, 1032, 700, picture).project(p.x, p.y, p.z + 1);
    assert.ok(q && q[0] > 0 && q[0] < 1032 && q[1] > 0 && q[1] < 700, `${d.toFixed(0)} m along I am at ${q}`);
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

// A turn changes nothing of the world that one sees: the next window comes in place of the one drawn, and has the same roads round the
// junction, with the same paint on them, and the same trees, cars and benches beside them. And on both one rides on the road as it lies.
test('left, straight on or right at a junction, the world round it is the same, and one rides on its roads', none, () => {
  const { world, x } = real(), sky = { season: 'summer', time: 'day', weather: 'clear', lat: 52 }, d = 350;
  const built = () => { const w = x.window(d, 8000); return { ...w, W: raise(crop(world, null, undefined, w.rides), null, { detail: 1, sky, rides: w.rides }) }; };
  ride(x, d);
  const a = built(), { in: m } = x.turns(d).right, { lat0, lon0 } = world, J = placer({ ...x.route, exact: true }, lat0, lon0)(d + m);
  assert.ok(m > 20 && m < 100, `the next to the right is in ${m} m`);
  x.turn('right', d);
  // Round it: where the way that is taken comes on another road farther on, that lies some 0.2 m otherwise.
  const b = built(), round = p => Math.hypot(p.x - J.x, p.y - J.y) < 100;
  const same = (list, what, by, least) => {
    const [A, B] = [a, b].map(({ W }) => list(W).filter(round)), has = new Map(), key = (i, j) => i * 1e6 + j;
    for (const q of B) { const k = key(Math.floor(q.x), Math.floor(q.y)); (has.get(k) || has.set(k, []).get(k)).push(q); }
    const one = A.filter(p => [-1, 0, 1].some(i => [-1, 0, 1].some(j => (has.get(key(Math.floor(p.x) + i, Math.floor(p.y) + j)) || []).some(q => Math.hypot(p.x - q.x, p.y - q.y) < by && !(Math.abs(p.z - q.z) > 0.2))))).length;
    assert.ok(A.length > 100 && one >= least * Math.max(A.length, B.length), `${what}: ${one} of ${A.length} and ${B.length} are the same`);
  };
  same(W => W.road.filter((_, n) => !W.between[n]), 'our roads', 0.01, 1);
  same(W => [...W.blocks.values()].flatMap(({ m: { mark } }) => (mark ? Array.from({ length: mark.nv }, (_, i) => ({ x: mark.p[i * 3], y: mark.p[i * 3 + 1], z: mark.p[i * 3 + 2] })) : [])), 'the paint', 0.02, 0.99);
  same(W => [...[...W.blocks.values()].flatMap(bl => TREES.flatMap(k => bl.trees?.[k] || []).flatMap(t => Array.from({ length: t.n }, (_, i) => ({ x: t.a[i * 8], y: t.a[i * 8 + 1] })))), ...W.life.still.map(({ x, y }) => ({ x, y }))],
    'trees, cars and people', 0.25, 0.97);
  // The way over it: on the middle of a finished road but where one turns, as high as it, and without a step.
  const { W } = b, packed = { lat0, lon0, roads: Float32Array.from(W.road.flatMap((p, n) => (W.between[n] ? [NaN, NaN, NaN, NaN] : [p.x, p.y, p.z, p.dir]))),
    leeway: new Float32Array(W.road.length).fill(2), falls: Float32Array.from(W.road.flatMap(p => p.fall)) };
  const c = x.course(d, packed, W.G, () => 1), to = Math.min(x.until(b, d), x.route.total);
  assert.ok(to > d + m + 300);
  let off = 0, was = null;
  for (let e = c.from; e < to - 5; e++) {
    const p = c.place(e - c.from), { n, d: by } = W.nearRoad(p.x, p.y, 20), q = W.road[n];
    assert.ok(by < 6, `${by} m from any road, ${e - d} m on`);
    off += by > 1.6;
    if (by < 1) assert.ok(Math.abs(p.z - W.surface(q, (p.x - q.x) * q.ca - (p.y - q.y) * q.sa)) < 0.25, `not as high as the road, ${e - d} m on`);
    if (was) assert.ok(Math.abs(p.z - was.z) < 0.25 && Math.hypot(p.x - was.x, p.y - was.y) < 1.6, `a step ${e - d} m on`);
    was = p;
  }
  assert.ok(off < 40, `${off} m beside a road`);
  // And no more in a picture than the detail may, as on a route (budget.test.mjs).
  const p = packWorld(W), models = Object.fromEntries([...TREES, ...PLANTS].map(kind => [kind, [...THIN.keys()].map(level => model(kind, level, 1, p.uses.bare.includes(kind)).length / CORNER / 3)]));
  for (let e = d - c.from; e < d - c.from + 400; e += 50) {
    const cam = camera(c.place, e, 0), view = lens(cam, 1280, 800);
    look(p, view, cam);
    const many = Object.values(trianglesOf(p, 1, cam, models, Math.atan2(1280, 2 * view.F), true)).reduce((s, v) => s + v, 0);
    assert.ok(many < LEVELS[1].tris, `${Math.round(many)} triangles ${e} m on`);
  }
});

// The nearest road was one up to 50 m off, whatever was asked: so rails crossed the line on which a road ended 30 m before them, and laying
// the slabs of that level crossing the build stopped, and with it the world.
test('the nearest road is one as near as is asked for, or none; and rails cross ours only where it is', none, () => {
  const { world } = real(), x = new Explorer(graphOf(world), { lat: world.lat0 + 1666 / M, lon: world.lon0 - 854 / (M * Math.cos((world.lat0 * Math.PI) / 180)), dir: -92 });
  const { rides } = x.window(150, 500), W = raise(crop(world, null, undefined, rides), null, { detail: 1, sky: { season: 'summer', time: 'day', weather: 'clear', lat: 52 }, rides });
  let none = 0, one = 0;
  for (let i = -30; i < 30; i++) for (let j = -30; j < 30; j++) {
    const [px, py] = [W.road[0].x + i * 5, W.road[0].y + j * 5], { n, d } = W.nearRoad(px, py, 12), by = Math.min(...W.road.filter((_, k) => !W.between[k]).map(p => Math.hypot(p.x - px, p.y - py)));
    if (n < 0) none++; else one++;
    assert.ok(n < 0 ? by > 12 : d <= 12 && Math.abs(d - by) < 1e-6, `${d} m for ${by} m`);
  }
  assert.ok(none > 100 && one > 100);
  for (const { x: a, y: b } of W.crossings) assert.ok(W.nearRoad(a, b, 12).n >= 0);
});
