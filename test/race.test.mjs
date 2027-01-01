import test from 'node:test';
import assert from 'node:assert/strict';
import { build, climbs, outlook, spot, unpack } from '../web/js/engine/route.js';
import { lines, passes, pattern } from '../web/js/engine/lines.js';
import * as X from '../web/js/engine/race.js';
import { ALPE, ROADS, leg, metreAt } from './roads.mjs';

const roads = Object.fromEntries(ROADS.map(p => [p.id, unpack(p)]));
roads.alpe = leg({ route: roads.huez }, ...ALPE).route; // a road that is no loop, all climb
// A lap that ends back down its stem, 400 m of it, with a hill of 41 m on the ring round which it goes: 13.4 km.
const STEM = build('Steel', Array.from({ length: 1337 }, (_, i) => {
  const d = i * 10, on = d - 400, T = 4000 * Math.PI, a = on / 2000, m = 111195, down = Math.min(1, Math.max(0, (9000 - d) / 6000));
  const [x, y] = on < 0 ? [0, d] : on < T ? [2000 * Math.sin(a), 2400 - 2000 * Math.cos(a)] : [0, 400 - (on - T)];
  return { lat: 51.8 + y / m, lon: 5.9 + x / (m * Math.cos((51.8 * Math.PI) / 180)), ele: 20 + 41 * Math.min(Math.max(0, (d - 1530) / 1090), down) };
}));
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);

test('the gap in seconds: the distance at the speed of the one behind', () => {
  assert.equal(X.gap({ d: 130 }, { d: 100, speed: 10 }), 3);
  assert.equal(X.gap({ d: 130 }, { d: 100, speed: 0 }), 20, 'standing still: at walking pace');
  const me = { d: 500, speed: 10 };
  const others = [{ id: 'a', d: 540, speed: 9 }, { id: 'b', d: 520, speed: 9 }, { id: 'c', d: 470, speed: 6 }, { id: 'd', d: 900, fin: 300 }];
  const { ahead, behind } = X.around(me, others);
  assert.deepEqual([ahead.id, ahead.secs, behind.id, behind.secs], ['b', 2, 'c', 5], 'the nearest each way; the finished one rides no more');
  assert.deepEqual(X.around(me, []), { ahead: null, behind: null });
  // Everyone, from the front to the back, in metres and seconds.
  assert.deepEqual(X.gaps(me, others).map(o => [o.id, o.up, o.m, o.secs]), [['a', true, 40, 4], ['b', true, 20, 2], ['c', false, 30, 5]]);
  assert.deepEqual(X.standings([...others, { id: 'me', ...me }, { id: 'e', d: 950, fin: 280 }]).map(o => o.id).join(''), 'edabmec');
  // Side by side the order of the bunch holds, by a little: b just ahead of
  // me stays behind me; who is not in it goes by where it is.
  const by = [{ id: 'b', d: 500.4, speed: 10 }, { id: 'a', d: 540, speed: 9 }, { id: 'x', d: 490, speed: 9 }], order = ['a', 'me', 'b'];
  assert.deepEqual(X.gaps({ id: 'me', ...me }, by, null, order).map(o => [o.id, o.up]), [['a', true], ['b', false], ['x', false]]);
  assert.equal(X.standings([...by, { id: 'me', ...me }], order).map(o => o.id).join(' '), 'a me b x');
});

// The words on the bike go by the shelter the physics gives: in a wheel is
// more than FELT less air drag, leading is someone in mine and I in nobody's.
// The cases the panel met at 33 km/h: beside each other, a gap under a
// second of 9 m, 6 m back with 6%, 15 to 20 m back; 4 m back (11%) is in it.
test('in the wheel and leading: by the shelter, not by the gap', () => {
  const v = 33 / 3.6;
  const at = (...ds) => ds.map((d, i) => ({ id: 'abcde'[i], d, v }));
  const w = (...ds) => Object.fromEntries(X.wheels(at(...ds)));
  assert.deepEqual(w(500, 497.3), { a: null, b: 'a' }, '1 m between the wheels: b in a\'s wheel');
  assert.equal(X.leads('a', X.wheels(at(500, 497.3))), true, 'a leads');
  assert.equal(X.leads('b', X.wheels(at(500, 497.3))), false);
  assert.deepEqual(w(500, 499), { a: null, b: null }, 'beside each other: nobody in a wheel');
  assert.equal(X.leads('a', X.wheels(at(500, 499))), false, 'and nobody leads');
  assert.deepEqual(w(500, 491), { a: null, b: null }, '9 m: under a second, and no shelter');
  assert.deepEqual(w(500, 493.3), { a: null, b: null }, '6.7 m: 5 m between the wheels, 6%');
  assert.equal(X.leads('a', X.wheels(at(500, 485, 480))), false, '15 and 20 m back: nobody in my wheel');
  assert.deepEqual(w(500, 494.3), { a: null, b: 'a' }, '4 m between the wheels, 11%: in it');
  // A line: the first leads, the one in the middle does not.
  const line = X.wheels(at(500, 497.3, 494.6));
  assert.deepEqual(Object.fromEntries(line), { a: null, b: 'a', c: 'b' });
  assert.deepEqual(['a', 'b', 'c'].map(id => X.leads(id, line)), [true, false, false]);
  // One who stands still shelters nobody.
  assert.deepEqual(Object.fromEntries(X.wheels([{ id: 'a', d: 500, v: 0 }, { id: 'b', d: 497.3, v }])), { a: null, b: null });
});

test('the gap at one spot: how long ago the one ahead was where the one behind is, which a hill does not stretch', () => {
  const trail = new X.Trail();
  const short = new X.Trail(5);
  // 10 m/s, then up a hill at 4 m/s from 100 m on.
  for (let t = 0; t <= 30; t += 0.5) [trail, short].forEach(x => x.add(t <= 10 ? t * 10 : 100 + (t - 10) * 4, t));
  assert.deepEqual([trail.d.length, short.d.length], [31, 5], 'a point a second, the last ones');
  near(trail.when(170), 27.5, 1e-9, 'between two points');
  assert.equal(short.when(150), null, 'before what it keeps');
  assert.equal(trail.when(190), null, 'beyond where it is');
  const ahead = { d: 180, speed: 4, trail };
  // 10 s behind, on the flat at 10 m/s: 100 m apart, not 25 s.
  near(X.gap(ahead, { d: 140, speed: 10 }, 30), 10, 1e-9);
  assert.equal(X.gap(ahead, { d: 140, speed: 10 }), 4, 'without the time now: the distance at its speed');
  assert.equal(X.gap(ahead, { d: 60, speed: 10 }, 30), 24);
  assert.equal(X.gap({ ...ahead, trail: short }, { d: 60, speed: 10 }, 30), 12, 'beyond the trail: the distance at its speed');
  const { ahead: a } = X.around({ d: 140, speed: 10 }, [ahead], 30);
  near(a.secs, 10, 1e-9, 'around() too');
  trail.add(185, 31);
  trail.add(184, 31.4);
  assert.equal(trail.d.at(-1), 185, 'a step back (a late position) is no point');
  trail.add(5, 40);
  assert.deepEqual([trail.d, trail.t], [[5], [40]], 'back at the start: a new trail');
});

test('a finish after laps or kilometres', () => {
  // A lap that runs on into its own start, one that ends back down its stem (the line 150 m along it), and a road.
  const loop = roads.amstel, stem = STEM, road = roads.alpe;
  assert.equal(X.finishLine({ laps: 3 }, loop), 3 * loop.total);
  assert.equal(X.finishLine({ laps: 3 }, stem), 150 + 3 * stem.total);
  assert.equal(X.finishLine({ laps: 1 }, road), road.total, 'the end of a road that is no loop');
  assert.equal(X.finishLine({ laps: 2 }, road), 2 * road.total - 150, 'back at the line');
  assert.equal(X.finishLine({ km: 5 }, road), 5150);
  // How long each is: whole laps, of the road what lies after the line, there and back.
  assert.deepEqual([[3, loop], [3, stem], [1, road], [2, road]].map(([laps, r]) => X.raceLength({ laps }, r)), [3 * loop.total, 3 * stem.total, road.total - 150, 2 * (road.total - 150)]);
  assert.equal(X.finishLine({ km: 20 }, null), 20000);
  assert.equal(X.finishLine({ laps: 2 }, null), 0, 'the open road has no laps');
  assert.equal(X.finishLine(undefined, loop), 0);
  assert.deepEqual(X.finishes(loop), [null, ...[1, 2, 3, 4, 5].map(laps => ({ laps }))], 'six of its laps are over 100 km');
  // A short lap has more of them; of a long one there is always one.
  const lap = (total, loop = true) => ({ lat: [52, 52], lon: [5, 5.1], step: total, n: 2, loop, total }), most = r => X.finishes(r).at(-1).laps;
  assert.deepEqual([1200, 2650, 3600, 4999, 9000, 40000, 60000, 120000].map(m => most(lap(m))), [30, 30, 25, 20, 10, 2, 1, 1]);
  assert.equal(most(lap(60000, false)), 2, 'a road: there and back');
  // The laps of a short one, on a longer route chosen after it.
  assert.deepEqual([lap(1200), lap(40000), lap(40000, false), road, null].map(r => X.lapsOf({ laps: 30 }, r)), [30, 2, 2, 2, 0]);
  assert.equal(X.finishLine({ laps: 30 }, loop), 5 * loop.total);
  assert.deepEqual(X.finishes(road), [null, { laps: 1 }, { laps: 2 }]);
  assert.deepEqual(X.finishes(null)[1], { km: 5 });
});

// Where one leaves the route for the roads beyond: at the finish, or at the end of a road; a loop without a finish goes round.
test('where a ride goes on past the route', () => {
  const [loop, road] = [roads.amstel, roads.alpe];
  assert.deepEqual([[0, road], [X.finishLine({ laps: 1 }, road), road], [0, loop], [2 * loop.total, loop], [5000, null]].map(([f, r]) => X.endOf(f, r)),
    [road.total, road.total, Infinity, 2 * loop.total, Infinity]);
});

// A round is ridden as the line is passed again; of a road at its end, and back at the line.
test('the rounds ridden', () => {
  const [loop, stem, road] = [roads.amstel, STEM, roads.alpe], T = road.total;
  assert.deepEqual([-20, 0, loop.total - 1, loop.total + 1, 2 * loop.total + 1].map(d => X.rounds(loop, d)), [0, 0, 0, 1, 2]);
  assert.deepEqual([130, stem.total + 149, stem.total + 151].map(d => X.rounds(stem, d)), [0, 0, 1]);
  assert.deepEqual([130, T - 1, T + 1, 2 * T - 151, 2 * T - 149, 3 * T - 1, 3 * T + 1].map(d => X.rounds(road, d)), [0, 0, 1, 1, 2, 2, 3]);
  assert.equal(X.rounds(null, 5000), 0, 'the open road has none');
});

test('the climbs and the sprint of a route', () => {
  const z = X.segments(STEM);
  assert.deepEqual(z.map(s => [s.id, s.kind, Math.round(s.from / 10) * 10, Math.round(s.to / 10) * 10, s.gain]), [['k1', 'kom', 1530, 2740, 40],
    ['s', 'sprint', ...[-350, 150].map(d => Math.round((STEM.total + d) / 10) * 10), 0]], 'the sprint to the line');
  assert.deepEqual(X.segments(roads.amstel).map(s => s.id), ['k1', 'k2', 'k3', 's']);
  assert.deepEqual(X.segments(roads.alpe).map(s => s.id), ['k1', 's']);
  // A climb that begins before the line is timed from the line, over what is left of it: at the wall of one that was all before it, none.
  const [up] = X.segments(roads.alpe), whole = climbs(roads.alpe.ele, roads.alpe.step)[0], at = d => spot(roads.alpe, d).ele;
  assert.ok(whole.from * roads.alpe.step < 150);
  assert.equal(up.from, 150);
  near(up.gain, at(up.to) - at(150), 1);
  near(up.grade, up.gain / (up.to - 150), 1e-4);
  const hill = build('Muur', Array.from({ length: 300 }, (_, i) => ({ lat: 52 + i * 0.0001, lon: 5, ele: Math.min(i, 14) * 2 })), { smooth: 20 });
  assert.ok(climbs(hill.ele, hill.step)[0].gain > 20);
  assert.deepEqual(X.segments(hill).map(s => s.id), ['s']);
  // Up a hill to the line is a climb, not a sprint.
  const steep = build('Op', Array.from({ length: 300 }, (_, i) => ({ lat: 52 + i * 0.0001, lon: 5, ele: i < 250 ? 0 : (i - 250) * 1.2 })), { smooth: 20 });
  assert.deepEqual(X.segments(steep).map(s => s.id), ['k1']);
  assert.deepEqual(X.segments(null), []);
  // Of a long road with fourteen climbs the ten highest, each by its own number: the server keeps 16 times of a rider.
  const ups = Array.from({ length: 14 }, (_, k) => 24 + 6 * ((k * 5) % 14)), long = build('Lang', Array.from({ length: 2821 }, (_, i) => {
    const m = Math.max(0, i - 20), k = Math.min(13, Math.floor(m / 200)), t = (m - 200 * k) / 100; // flat past the line
    return { lat: 50 + i * 0.0001, lon: 5, ele: ups[k] * (t < 1 ? t : 2 - t) };
  })), timed = X.segments(long).filter(s => s.kind === 'kom');
  assert.deepEqual(timed.map(s => s.id), ups.map((up, k) => [up, 'k' + (k + 1)]).filter(([up]) => up > 24 + 6 * 3).map(([, id]) => id));
});

// A climb starts where the road gets steep, not on the flat road to it: in Beek past the main street, at the bend up the hill; and what a
// climb is called and timed as is what the profile says one is on, from its start to its top.
test('a climb starts at its foot, and the profile says so all the way up', () => {
  const r = roads.groesbeek, beek = X.segments(r).find(s => Math.abs(s.to - metreAt(r, [51.82265, 5.92230])) < 30), high = d => spot(r, d).ele;
  near(beek.from, metreAt(r, [51.82800, 5.92690]), 30, 'the bend in Beek');
  assert.ok(high(beek.from) - high(beek.from - 300) < 2 && high(beek.from + 200) - high(beek.from) > 7, 'flat before it, steep after it');
  // Mont Ventoux from Bédoin and the Poggio, at the length they are known by; the way there is flatter.
  for (const [id, km] of [['bedoin', 21.6], ['sanremo', 3.6]]) {
    const s = X.segments(roads[id]).filter(s => s.kind === 'kom').at(-1);
    near((s.to - s.from) / 1000, km, 0.3, id);
  }
  for (const id of ['groesbeek', 'amstel', 'heuvelland', 'bedoin', 'sanremo', 'huez']) for (const s of X.segments(roads[id]).filter(x => x.kind === 'kom')) {
    for (let d = s.from + 30; d < s.to - 30; d += 50) assert.ok(outlook(roads[id], d).top, `${id} ${s.id}: ${Math.round(d - s.from)} m up`);
  }
});

test('times over a lap, a climb, the sprint and to the finish', () => {
  const r = STEM, line = 150, from = X.grid(line, 0);
  const [k1, s] = X.segments(r);
  const fin = X.finishLine({ laps: 2 }, r);
  const sp = new X.Splits(r, { finish: fin, from });
  const got = [];
  const together = []; // what ends in the same step: the screen says it in one note
  // 10 m/s, in steps of a tenth of a second, and one long one of 4 s.
  let d = from;
  let t = 0;
  while (d < fin + 3000) {
    const dt = Math.abs(d - 9000) < 5 ? 4 : 0.1;
    const [d0, t0] = [d, t];
    d += 10 * dt;
    t += dt;
    const e = sp.step(d0, d, t0, t);
    if (e.length > 1) together.push(e.map(x => x.id).join(' '));
    got.push(...e);
    if (Math.abs(d - (r.total + k1.from + 300)) < 0.5) assert.deepEqual(sp.now(t).map(x => [x.id, Math.round(x.secs)]), [['k1', 30]], 'on the climb');
  }
  const of = id => got.filter(e => e.id === id).map(e => Math.round(e.secs * 10) / 10);
  const tenth = x => Math.round(x * 10) / 10;
  assert.deepEqual(of('lap'), [tenth(r.total / 10), tenth(r.total / 10)], 'both from line to line');
  assert.deepEqual(of('k1'), [1, 2, 3].map(() => Math.round(k1.to - k1.from) / 10));
  near(s.to - s.from, 500, r.step, 'the last 500 m');
  assert.deepEqual(of('s'), [1, 2].map(() => tenth((s.to - s.from) / 10)));
  near(of('fin')[0], (fin - from) / 10, 0.05, 'the finish, once, from the gun');
  assert.equal(of('fin').length, 1);
  assert.deepEqual(together, ['lap s', 'fin lap s'], 'the sprint ends on the line, the finish first');

  // A road that is no loop: up, and down the same way, which is not timed.
  const a = roads.alpe;
  const up = new X.Splits(a, { from });
  const done = [];
  for (let x = from, ts = 0; x < 2 * a.total + 100; x += 5, ts += 1) done.push(...up.step(x, x + 5, ts, ts + 1));
  assert.deepEqual(done.map(e => e.id).sort(), ['k1', 'lap', 's'], 'up once; down it is no climb');
  near(done.find(e => e.id === 'lap').secs, (a.total - line) / 5, 1, 'the whole of it from the line on');
  // A lap that runs on into its own start: from behind its first metre.
  const n = roads.amstel, round = new X.Splits(n, { from: X.grid(0, 0) }), once = [];
  for (let x = X.grid(0, 0), ts = 0; x < n.total + 50; x += 5, ts += 1) once.push(...round.step(x, x + 5, ts, ts + 1));
  assert.deepEqual([once.map(e => e.id).sort(), once.filter(e => e.id === 'lap').map(e => Math.round(e.secs))], [['k1', 'k2', 'k3', 'lap', 's'], [Math.round(n.total / 5)]]);
  // Who comes in later, past the start, times only what they ride whole.
  const late = new X.Splits(r, { from: 900 });
  const seen = [];
  for (let x = 900; x < r.total + 200; x += 5) seen.push(...late.step(x, x + 5, x / 10, x / 10 + 0.5));
  assert.deepEqual(seen.map(e => e.id), ['k1', 's']);
});

test('the result: who is in first, the gaps, and who is not in yet', () => {
  const res = X.result([{ id: 'a', times: { k1: 80 } }, { id: 'b', times: { fin: 612.5 } }, { id: 'c', times: { fin: 600 } }, { id: 'd' }]);
  assert.deepEqual(res.map(r => [r.id, r.place, r.secs, r.behind]), [['c', 1, 600, 0], ['b', 2, 612.5, 12.5], ['a', 0, 0, 0], ['d', 0, 0, 0]]);
  assert.deepEqual(X.ranking([{ id: 'a', times: { k1: 80 } }, { id: 'b', times: { k1: 75, fin: 1 } }, { id: 'c', times: {} }], 'k1').map(r => [r.id, r.secs]), [['b', 75], ['a', 80]]);
  // Kept with my ride when I was in second; then the room says who came in after.
  const race = { line: 5000, riders: [{ id: 'a', times: { fin: 590 } }, { id: 'me', me: true, times: { fin: 600 } }, { id: 'b', times: { k1: 70 } }], place: 2, of: 3 };
  assert.equal(X.update(race, [{ id: 'a', times: { fin: 590 } }, { id: 'b', times: { k1: 70 } }]), null, 'nothing new');
  const late = X.update(race, [{ id: 'b', times: { k1: 70, fin: 580 } }, { id: 'me', times: { fin: 1 } }, { id: 'x', times: { fin: 1 } }]);
  assert.deepEqual([late.place, late.of, late.line, late.riders.map(r => r.times.fin).join()], [3, 3, 5000, '590,600,580'], 'mine stay mine; who was not in the race is not');
  // Sanne's place was freed, and she rode on in a new one: hers by her name,
  // unless that could be two.
  const named = { ...race, riders: race.riders.map((r, i) => ({ ...r, name: ['Jaap', 'Ik', 'Sanne'][i] })) };
  const back = X.update(named, [{ id: 'a', name: 'Jaap', times: { fin: 590 } }, { id: 'b2', name: 'Sanne', times: { k1: 70, fin: 595 } }]);
  assert.deepEqual(back.riders.map(r => [r.id, r.times.fin]), [['a', 590], ['me', 600], ['b2', 595]]);
  assert.equal(back.place, 3);
  assert.equal(X.update(back, [{ id: 'b2', name: 'Sanne', times: { k1: 70, fin: 595 } }]), null, 'then by her new place');
  assert.equal(X.update(named, [{ id: 'b2', name: 'Sanne', times: { fin: 595 } }, { id: 'b3', name: 'Sanne', times: { fin: 640 } }]), null, 'two of that name: neither');
});

test('who is not in yet: the furthest first, as far as last known', () => {
  const res = X.result([{ id: 'a', d: 900 }, { id: 'b', times: { fin: 600 } }, { id: 'c' }, { id: 'e', d: 4000, times: { k1: 80 } }, { id: 'f', d: 2500 }]);
  assert.deepEqual(res.map(r => [r.id, r.place]), [['b', 1], ['e', 0], ['f', 0], ['a', 0], ['c', 0]], 'not as they first showed up');
  // After the ride the room's last pack moves them on: the order follows.
  const race = { line: 5000, riders: [{ id: 'me', me: true, times: { fin: 600 }, d: 5000 }, { id: 'a', times: {}, d: 1200 }, { id: 'b', times: {}, d: 3000 }], place: 1, of: 3 };
  const on = X.update(race, [{ id: 'a', times: {}, d: 4100.4 }, { id: 'b', times: {}, d: 3000 }]);
  assert.deepEqual(on.riders.map(r => r.d), [5000, 4100, 3000]);
  assert.deepEqual(X.result(on.riders).map(r => r.id), ['me', 'a', 'b']);
  assert.equal(X.update(on, [{ id: 'a', times: {}, d: 4100 }, { id: 'b', times: {} }]), null, 'nothing new: no distance is no news');
});

test('records: the best per road, and a PR only when one is beaten', () => {
  const book = {};
  assert.equal(X.roadKey('amstel', roads.amstel), 'amstel');
  assert.equal(X.roadKey('gpx', { lat: [1], name: 'Rondje', loop: true, total: 12345.6 }), 'gpx:Rondje:12346');
  assert.equal(X.roadKey('gpx', { ...roads.alpe, name: 'Op' }), `gpx:Op:${Math.round(roads.alpe.total - 150)}`, 'of a road that is no loop from the line on, as it is timed');
  assert.equal(X.roadKey('open', null), 'open');
  assert.deepEqual(X.record(book, 'amstel', 700.04, 1), { was: 0, pr: false }, 'the first time is a time, not a record beaten');
  assert.deepEqual(X.record(book, 'amstel', 720, 2), { was: 700, pr: false });
  assert.deepEqual(X.record(book, 'amstel', 690, 3), { was: 700, pr: true });
  // A climb's is kept with its length: a time over it as it started before, or before that was kept, is none to beat.
  const climb = { id: 'k1', kind: 'kom', from: 4630.3, to: 5490 }, key = X.stretchKey('groesbeek', climb);
  assert.deepEqual([key, X.stretchKey('groesbeek', { ...climb, from: 4310 }), X.stretchKey('groesbeek', { id: 's', kind: 'sprint', from: 0, to: 500 })],
    ['groesbeek:k1-860', 'groesbeek:k1-1180', 'groesbeek:s']);
  assert.deepEqual(X.record({ 'groesbeek:k1': { secs: 90, at: 1 } }, key, 150, 2), { was: 0, pr: false });
  assert.deepEqual(book, { amstel: { secs: 690, at: 3 } });
});

test('weeks in a row and what riding earns', () => {
  const day = (y, m, d, h = 19) => new Date(y, m - 1, d, h).getTime();
  const now = day(2026, 12, 16); // a Wednesday
  assert.equal(X.streak([day(2026, 12, 14), day(2026, 12, 9), day(2026, 12, 2), day(2026, 11, 18)], now), 3, 'this week and two before; then a week without');
  assert.equal(X.streak([day(2026, 12, 9), day(2026, 12, 2)], now), 2, 'none yet this week: still going');
  assert.equal(X.streak([day(2026, 12, 2)], now), 0);
  assert.equal(X.streak([day(2026, 12, 13, 23)], day(2026, 12, 14, 1)), 1, 'Sunday night is last week');
  const ride = (t, dist, meta = {}) => ({ id: t, stats: { dist }, meta });
  const rides = [
    ride(day(2026, 11, 2), 40000), ride(day(2026, 11, 9), 40000, { partners: ['Sanne'] }),
    ride(day(2026, 11, 16), 30000, { race: { place: 2, of: 3 }, records: [{ pr: false }] }),
    ride(day(2026, 11, 23), 20000, { race: { place: 1, of: 1 }, records: [{ pr: true }] }),
    ride(day(2026, 11, 30), 10000, { race: { place: 1, of: 4 } }),
    // The demo trainer earns nothing, first and fastest as it was.
    ride(day(2026, 11, 1), 200000, { demo: true, race: { place: 1, of: 4 }, records: [{ pr: true }] }),
  ];
  const got = X.earned(rides.reverse());
  assert.deepEqual(got, { first: day(2026, 11, 2), group: day(2026, 11, 9), finish: day(2026, 11, 16), km100: day(2026, 11, 16), pr: day(2026, 11, 23),
    weeks4: day(2026, 11, 23), win: day(2026, 11, 30) });
  assert.deepEqual(Object.keys(got).filter(b => !X.BADGES.includes(b)), []);
});

// What a screen shows of everyone in a ride on the road: for a rider the gaps
// to them, for who watches those to the first who is still on the road.
test('each one\'s place and gap, for a rider and for who watches', () => {
  const all = [{ id: 'a', d: 480, speed: 10, fin: 0 }, { id: 'b', d: 460, speed: 10, fin: 0 }, { id: 'c', d: 500, speed: 0, fin: 71 }, { id: 'd', d: 400, speed: 10, fin: 0 }];
  const seen = X.field(all, 80);
  assert.equal(seen.from.id, 'a');
  assert.deepEqual(['c', 'a', 'b', 'd'].map(id => seen.by.get(id).place), [1, 2, 3, 4]);
  assert.deepEqual(['b', 'd'].map(id => [seen.by.get(id).up, seen.by.get(id).m, seen.by.get(id).secs]), [[false, 20, 2], [false, 80, 8]]);
  assert.equal(seen.by.get('c').fin, 71);
  const mine = X.field(all.map(o => (o.id === 'b' ? { ...o, me: true } : o)), 80);
  assert.equal(mine.from.id, 'b');
  assert.deepEqual([mine.by.get('a').up, mine.by.get('a').secs, mine.by.get('b').place], [true, 2, 3]);
  assert.equal(X.field(all.map(o => ({ ...o, me: o.id === 'b' })), 80, null, true).from.id, 'a', 'on the screen of a coach who rides along too');
  const done = X.field(all.map((o, i) => ({ ...o, fin: 70 + i })), 90);
  assert.equal(done.from, null, 'all in');
  assert.equal(done.by.size, 4);
  assert.equal(X.field([], 0).from, null, 'nobody there');
  const left = X.field(all.map(o => (o.id === 'a' ? { ...o, gone: true } : o)), 80);
  assert.deepEqual([left.from.id, left.by.get('a').place], ['b', 2], 'who stopped before the line keeps the place, and leads nobody');
});

// The lines across the road lie where the finish and the segments are timed,
// and at the ends of each stretch of setts: one on one spot.
test('the lines across the road: the start, the finish, the climbs, the sprint and the cobbles', () => {
  const at = (id, finish, land) => lines(roads[id], finish, land).map(l => `${Math.round(l.at)} ${l.kind}${l.end ? ' end' : ''}`);
  // Each where it lies on earth: what, and its place.
  const lies = (id, land, want, why) => {
    const all = lines(roads[id], 0, land);
    assert.deepEqual(all.map(l => l.kind + (l.end ? ' end' : '')), want.map(([what]) => what), why);
    want.forEach(([what, spot], i) => near(all[i].at, typeof spot === 'number' ? (spot < 0 ? roads[id].total : 0) + spot : metreAt(roads[id], spot), 15, `${id}: ${what}`));
  };
  lies('ronde', 'BE', [['line end', 150], ['kom', [50.81284, 3.57200]], ['kom end', [50.81063, 3.58127]], ['kom', [50.80551, 3.61036]],
    ['kom end', [50.79523, 3.59946]], ['kom', [50.78565, 3.52488]], ['kom end', [50.76921, 3.53089]], ['kom', [50.78224, 3.54405]],
    ['kom end', [50.78267, 3.54889]], ['sprint', -350], ['cobbles', [50.81307, 3.57156]], ['cobbles end', [50.81082, 3.57960]], ['cobbles', [50.80514, 3.60847]],
    ['cobbles end', [50.80262, 3.61235]], ['cobbles', [50.78091, 3.52570]], ['cobbles end', [50.76870, 3.53070]], ['cobbles', [50.78266, 3.54405]],
    ['cobbles end', [50.78214, 3.54897]], ['cobbles', [50.79089, 3.51219]], ['cobbles end', [50.78995, 3.50984]], ['cobbles', [50.84116, 3.59770]],
    ['cobbles', [50.84223, 3.60281]], ['cobbles end', -1]], 'a loop: its start is its finish, and the end of the sprint');
  const nl = at('groesbeek', 0, 'NL');
  assert.ok(roads.groesbeek.surface.some(([a, b, k]) => k === 'paving_stones' && b - a > 100) && !nl.some(l => l.includes('cobbles')), 'the clinkers of a Dutch street are no cobbles');
  assert.ok(roads.freiburg.surface.some(([a, b, k]) => k === 'paving_stones' && b - a < 100) && !at('freiburg', 0, 'DE').some(l => l.includes('cobbles')), 'nor is a short piece of setts a stretch');
  const road = roads.alpe, end = Math.round(road.total);
  lies('alpe', 'FR', [['line end', ALPE[1]], ['line', 150], ['kom end', [45.09012, 6.06836]], ['sprint', -500]], 'its climb begins at the line');
  assert.deepEqual(at('alpe', X.finishLine({ laps: 1 }, road), 'FR').slice(0, 2), [`${end} line end`, '150 line']);
  assert.deepEqual(at('alpe', X.finishLine({ laps: 2 }, road), 'FR').slice(0, 2), ['150 line end', `${Math.round(lines(road, 0, 'FR')[2].at)} kom end`], 'back at the line');
  assert.deepEqual(at('alpe', 20000, 'FR').slice(0, 2), [`${Math.round(2 * road.total - 20000)} line end`, '150 line'], 'on the way back');
  // After any number of laps the finish is the line of the start, whatever the rounding.
  for (let n = 1; n <= 30; n++) for (const [r, at] of [[roads.ronde, 150], [STEM, 150], [roads.amstel, 0]]) {
    const all = lines(r, X.finishLine({ laps: n }, r), 'BE').filter(l => l.kind === 'line');
    assert.ok(all.length === 1 && Math.abs(all[0].at - at) < 1e-6, `${n} laps`);
  }
  assert.deepEqual(at('ronde', 50000, 'BE').slice(0, 2), [`${Math.round(50000 - roads.ronde.total)} line end`, '150 line'], 'a finish after kilometres');
  assert.deepEqual(lines(null, 5000), [{ at: 0, kind: 'line', end: false }, { at: 5000, kind: 'line', end: true }], 'the open road');
  assert.deepEqual(lines(null), [{ at: 0, kind: 'line', end: false }]);
});

test('a line is passed on every lap, and there and back', () => {
  const loop = { lat: [0], loop: true, total: 1000 }, road = { lat: [0], loop: false, total: 1000 };
  assert.deepEqual(passes(loop, 300, 0, 2400), [300, 1300, 2300]);
  assert.deepEqual(passes(loop, 0, -50, 1100), [0, 1000]);
  assert.deepEqual(passes(loop, 990, -50, 1100), [-10, 990], 'behind the start of a loop lies the end of its lap');
  assert.deepEqual(passes(road, 30, -50, 100), [30], 'behind that of a road nothing');
  assert.deepEqual(passes(road, 300, 0, 2400), [300, 1700, 2300]);
  assert.deepEqual(passes(road, 1000, 900, 1100), [1000], 'at the turn once');
  assert.deepEqual(passes(null, 300, 0, 2400), [300]);
});

test('a line covers the road from edge to edge, each spot once', () => {
  for (const hw of [1.25, 1.9, 3.5]) for (const kind of ['line', 'kom', 'sprint', 'cobbles']) for (const end of [false, true]) {
    const p = pattern({ kind, end }, hw), what = `${kind} ${end} ${hw}`;
    const deep = Math.max(...p.map(r => r[3])) - Math.min(...p.map(r => r[2]));
    near(p.reduce((t, [a, b, c, d]) => t + (b - a) * (d - c), 0), 2 * hw * deep, 1e-9, what);
    near(Math.min(...p.map(r => r[0])), -hw, 1e-9, what);
    near(Math.max(...p.map(r => r[1])), hw, 1e-9, what);
  }
});
