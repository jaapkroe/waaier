// Life along the road (web/js/engine/actors.js): that who stands there
// stands where it can, that it is the same twice and at every detail, and
// that no car drives through a rider. On a made-up road, and on some of our
// routes' worlds where those are made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as A from '../web/js/engine/actors.js';
import { Bunch } from '../web/js/engine/bunch.js';
import { lines } from '../web/js/engine/lines.js';
import { REGIONS } from '../web/js/engine/looks.js';
import * as R from '../web/js/engine/route.js';
import * as S from '../web/js/engine/scenery.js';
import { ALPE, KWAREMONT, LAKE, ROADS, leg } from './roads.mjs';

// A straight road north, 3 km, through meadows; a lake from 1 to 1.4 km on
// the right, a village with houses from 2 km; a road beside ours 60 m to the left.
const STEP = 2.5;
const flat = (over = {}) => {
  const total = 3000, wet = (x, y) => x > 12 && y > 1000 && y < 1400, inHouse = (x, y, r) => y > 2000 && Math.abs(Math.abs(x) - 16) < 5 + r && Math.abs(((y + 12) % 25) - 12) < 5 + r;
  const road = Array.from({ length: total / STEP + 1 }, (_, n) => ({ d: n * STEP, m: n * STEP, no: n, x: 0, y: n * STEP, z: 0, dir: 0, w: 6.4, k: 'secondary' }));
  const houses = [];
  for (let y = 2012; y < 3000; y += 25) for (const x of [-16, 16]) houses.push({ x, y, ca: 1, sa: 0, l: 5, w: 5 });
  const side = [];
  for (let y = 0; y <= total; y += 50) side.push([-60, y]);
  return {
    id: 'huez', code: 'FR', seed: 7, region: REGIONS.nl, keep: 1, total, loop: false, step: STEP, road, houses, yards: [], views: [],
    place: d => ({ x: 0, y: d, z: 0, dir: 0 }), half: () => 3.2, ours: () => true, again: () => false, town: n => n * STEP > 2000, bare: (n, e) => !!road[n] && !wet(e * 13, n * STEP),
    rise: () => 0, both: () => false, wheels: () => true, at: (x, y) => (wet(x, y) ? 'water' : y > 2000 ? 'town' : 'meadow'), z: () => 0, mine: () => true, inside: (x, y) => y >= 0 && y <= total && Math.abs(x) < 400,
    far: x => Math.abs(x), near: (x, y) => (y < 0 || y > total ? { d: 1e3, at: -1e9 } : { d: Math.abs(x), at: y }), width: () => 5.8, roads: [['tertiary', null, side, 0]], homes: houses.map(h => [h.x, h.y]),
    free: (x, y, r) => !wet(x, y) && !inHouse(x, y, r) && Math.abs(x) > 3.2 + r && Math.abs(x + 60) > 2.9 + r,
    street: (x, y) => ({ d: Math.abs(x) - 3.2, u: [-Math.sign(x), 0] }), inHouse, wet, ...over,
  };
};
// A route that climbs all the way, as crowds and the paint ask of it.
const climb = { id: 'huez', loop: false, total: 3000, step: 10, n: 301, lat: Array.from({ length: 301 }, (_, i) => 45 + i * 9e-5), lon: Array(301).fill(6), ele: Array.from({ length: 301 }, (_, i) => i * 0.8), flat: false };
const LINES = [{ at: 3000, kind: 'line', end: true, race: true }, { at: 0, kind: 'line', end: false }], QUIET = LINES.map(({ race, ...l }) => l);

test('a die gives the same numbers for the same seeds, spread over 0 to 1', () => {
  const a = A.dice(3, 1, 4), b = A.dice(3, 1, 4), all = Array.from({ length: 2000 }, a);
  assert.deepEqual(all.slice(0, 9), Array.from({ length: 9 }, b));
  assert.notEqual(A.dice(3, 1, 5)(), all[0]);
  assert.ok(Math.abs(all.reduce((x, y) => x + y) / 2000 - 0.5) < 0.03 && all.every(v => v >= 0 && v < 1));
});

test('all that lives on a made-up road stands where it can, and is the same twice', () => {
  const land = flat(), life = A.actors(climb, land, LINES, []), again = A.actors(climb, flat(), LINES, []);
  assert.deepEqual(life, again);
  const animals = life.still.filter(a => A.ANIMALS[a.kind]), cars = life.still.filter(a => A.VEHICLES[a.kind]), people = life.still.filter(a => a.kind === 'person');
  assert.ok(animals.length > 40 && cars.length > 10 && people.length > 300, `${animals.length} animals, ${cars.length} cars, ${people.length} people`);
  assert.ok(animals.some(a => A.ANIMALS[a.kind].swims), 'none on the lake');
  for (const a of animals) {
    assert.ok(Math.abs(a.x) > 3.2 + A.ANIMALS[a.kind].l / 2, `${a.kind} on the road at ${a.y}`);
    assert.equal(land.wet(a.x, a.y), !!A.ANIMALS[a.kind].swims, `${a.kind} at ${a.x}, ${a.y}`);
  }
  for (const a of life.still) assert.ok(!land.inHouse(a.x, a.y, 0), `${a.kind} in a house`);
  for (const c of cars) {
    const V = A.VEHICLES[c.kind], ax = Math.abs(Math.sin(c.dir)), ay = Math.abs(Math.cos(c.dir));
    assert.ok(Math.abs(c.x) - (V.wide * ay + V.long * ax) / 2 > 3.2, `a ${c.kind} on the road at ${c.y}`);
    assert.ok(c.y > 2000, 'parked out of town');
  }
  for (const p of people) assert.ok(Math.abs(p.x) > 3.7 && !cars.some(c => Math.hypot(c.x - p.x, c.y - p.y) < 1), 'a person on the road or in a car');
});

test('no car stands on a bank, and nothing wild by a crowd', () => {
  const cars = over => A.actors(climb, flat(over), LINES, []).still.filter(a => A.VEHICLES[a.kind]), level = cars(), bank = cars({ z: x => Math.max(0, x - 3.2) * 0.25 });
  assert.ok(level.some(c => c.x > 0) && bank.length > 5 && bank.every(c => c.x < 0), 'on the bank right of the road');
  // None stands behind a rail but on a drive: of those on the bank side of it, none along the road.
  assert.ok(cars({ railed: (n, e) => e > 0 }).every(c => c.x < 0 || c.x > 6), 'behind the rail');
  // The road may climb: so may the car that stands beside it.
  const road = flat().road.map(p => ({ ...p, z: p.d * 0.1 }));
  assert.ok(cars({ road, z: (x, y) => y * 0.1 }).length > level.length * 0.5);
  const wild = A.actors({ ...climb, id: 'x' }, flat({ id: 'x', at: () => 'forest' }), LINES, []).still.filter(a => a.kind === 'deer');
  assert.ok(wild.length > 5 && wild.every(a => a.d < 2940 && a.d > 40), wild.map(a => Math.round(a.d)).join());
});

test('in a race the crowd is full near the top of a climb everyone knows, and thin on any other', () => {
  const [famous, other] = ['huez', 'gpx:x'].map(id => A.crowds(climb, id, { lines: LINES, race: true }));
  assert.ok(famous(2900) > 0.6 && famous(1000) < 0.1, `${famous(2900)}, ${famous(1000)}`);
  assert.ok(other(2000) < 0.12 && other(2700) < 0.2 && other(2700) > other(2500), 'more of them towards the finish');
  // More of them the higher the detail; those of a lower one are all in a higher.
  const count = share => A.actors(climb, flat(), LINES, [], share).still;
  const [low, all] = [count(0.35), count(1)];
  assert.ok(low.length < all.length * 0.45 && low.length > all.length * 0.25);
  const key = a => `${a.kind} ${a.x} ${a.y}`, have = new Set(all.map(key));
  assert.ok(low.every(a => have.has(key(a))));
});

// A town's lawns and parks are no pasture, however green the map has them; and
// gulls fly where a rider by the water has them in the picture.
test('nothing grazes in a town, and gulls keep low over the road by the water', () => {
  const { still, birds } = A.actors(climb, flat({ at: (x, y) => (x > 12 && y > 1000 && y < 1400 ? 'sea' : 'grass'), wet: () => false }), QUIET, []);
  const grazers = still.filter(a => A.ANIMALS[a.kind] && !A.ANIMALS[a.kind].swims && Math.abs(a.x) < 80).map(a => a.y), gulls = birds.filter(b => b.bird === 'gull');
  assert.ok(grazers.some(y => y < 1900) && !grazers.some(y => y > 2100 && y < 2900), grazers.map(Math.round).join());
  assert.ok(gulls.length && gulls.every(b => Math.abs(b.side) < 20 && b.over < 12));
});

// A ride without a finish is no race: nobody cheers in every bend, but there are some to see.
test('on an ordinary ride one or two people stand here and there, and a few at the end and at a viewpoint', () => {
  const life = A.actors(climb, flat({ views: [{ x: 20, y: 500 }] }), QUIET, []), folk = life.still.filter(a => a.kind === 'person' && a.d < 2000);
  const near = (d, m) => life.still.filter(a => a.kind === 'person' && Math.abs(a.d - d) < m).length;
  assert.ok(near(500, 25) > 1 && near(500, 25) < 14 && near(3000, 25) > 3 && near(3000, 25) < 20, `${near(500, 25)} at the viewpoint, ${near(3000, 25)} at the end`);
  const most = Math.max(...folk.filter(a => Math.abs(a.d - 500) > 25).map(a => near(a.d, 10)));
  assert.ok(folk.length > 5 && folk.length < 40 && most < 5, `${folk.length} on 2 km, ${most} together`);
  // The arch says where the road ends; the paint of the last race is still there.
  assert.ok(life.gates.length === 1 && !life.fences.length);
});

// Its legs stand on level ground beside the road, further out where the kerb is in use, and a car parks clear of them; between a wall
// and a drop there is none.
test('the arch over the finish stands on the ground, not in a wall or a car', () => {
  const at = more => A.actors(climb, flat(more), QUIET, []);
  const [gate] = at().gates, [wide] = at({ free: (x, y, r) => Math.abs(x) > 5 + r }).gates;
  assert.ok(gate.w > 6.4 && gate.w < 8 && wide.w >= 10, `${gate.w} m and ${wide.w} m between its legs`);
  for (const wall of [1.3, -1.3]) assert.equal(at({ z: x => (x < -3.7 ? wall : 0) }).gates.length, 0);
  const { still, gates: [{ legs }] } = at({ town: () => true });
  for (const [x, y] of legs) assert.ok(still.every(a => Math.hypot(a.x - x, a.y - y) > (A.VEHICLES[a.kind] ? 1.2 : 0.9)), 'nothing stands in a leg');
});

test('the finish of a race has an arch over the road and barriers beside it', () => {
  const life = A.actors(climb, flat(), LINES, []);
  assert.equal(life.gates.length, 1);
  assert.ok(life.fences.length > 30 && life.fences.every(f => Math.abs(f.x) > 3.5 && Math.cos(f.dir) * f.x < 0), 'their boards to the road');
});

test('cars drive on their own side, each on from where it was, and never on two places at once', () => {
  const land = flat({ id: 'x' }), ways = A.ways(land), own = ways.filter(w => w.own !== null);
  assert.ok(own.length === 1 && ways.length === 3, `${ways.length} ways, ${own.length} on our road`);
  const seen = new Map();
  let most = 0;
  for (let t = 1e6; t < 1e6 + 600; t += 0.5) {
    const now = A.driving(ways, t);
    most = Math.max(most, now.length);
    for (const c of now) {
      const V = A.VEHICLES[c.kind];
      // Ours is ridden north on the right: a car comes south on the left, clear of the middle.
      // And it is as far along our road as it says.
      if (ways[c.way].own !== null) assert.ok(c.x + V.wide / 2 < -0.5 && c.x - V.wide / 2 > -3.4 && Math.cos(c.dir) < -0.99 && Math.abs(c.d - c.y) < 0.01, `${c.kind} at ${c.x}, ${c.y}: ${c.d}`);
      else assert.ok(c.d === null && Math.abs(c.x + 60) < 2.9);
      const was = seen.get(c.seed);
      if (was) assert.ok(Math.hypot(c.x - was.x, c.y - was.y) < 10, 'it jumps');
      seen.set(c.seed, c);
    }
    const line = now.filter(c => ways[c.way].own !== null).map(c => c.y).sort((a, b) => a - b);
    for (let i = 1; i < line.length; i++) assert.ok(line[i] - line[i - 1] > 12, 'one in another');
  }
  assert.ok(most > 3 && seen.size > 12, `${seen.size} cars, ${most} at most`);
  assert.deepEqual(A.driving(ways, 123456.7), A.driving(A.ways(flat({ id: 'x' })), 123456.7));
});

// Beside a pavement with a wall of 2.5 m behind it: a crowd is on the pavement and on top of the wall, none in its face.
test('where walls stand by the road a crowd finds room before them and on top, and one alone does not climb', () => {
  const z = x => (Math.abs(x) < 3.2 ? 0 : Math.abs(x) < 4.8 ? 0.12 : 2.5), folk = lines => A.actors(climb, flat({ z }), lines, []).still.filter(a => a.kind === 'person');
  const race = folk(LINES), high = race.filter(a => a.z > 2);
  assert.ok(race.every(a => (a.z === 0.12 || a.z === 2.5) && Math.abs(Math.abs(a.x) - 4.8) >= 0.24), 'in the wall');
  assert.ok(high.length > 50 && race.length - high.length > 100, `${high.length} of ${race.length} on the wall`);
  assert.ok(folk(QUIET).length > 0 && folk(QUIET).every(a => a.z < 1));
  // A low wall along the pavement, with level ground behind it: they stand before it or behind it.
  const low = A.actors(climb, flat({ railed: () => true }), LINES, []).still.filter(a => a.kind === 'person');
  assert.ok(low.length > 100 && low.every(a => Math.abs(a.x) - 3.2 < 1.26 || Math.abs(a.x) - 3.2 > 2.49), 'in the low wall');
});

// On land that hangs over to one side, and a road that falls to its edges: all wheels and feet on it.
test('all lean as the ground lies under them, and no car drives where a road hangs over far', () => {
  const at = over => A.actors(climb, flat({ id: 'x', z: x => over * x, rise: (n, off) => -0.04 * Math.abs(off) }), QUIET, []), life = at(0.06), kinds = new Set();
  for (const a of life.still) if (a.kind !== 'person') {
    const { swims } = A.ANIMALS[a.kind] || {};
    kinds.add(A.VEHICLES[a.kind] ? 'car' : swims ? 'swims' : 'animal');
    assert.ok(Math.abs(a.lean[0] - (swims ? 0 : 0.06)) < 1e-6 && Math.abs(a.lean[1]) < 1e-6, `${a.kind} leans ${a.lean}`);
  }
  assert.equal(kinds.size, 3);
  for (let t = 1e6; t < 1e6 + 300; t += 3) for (const c of A.driving(life.ways, t)) {
    const { own } = life.ways[c.way], over = c.over * Math.cos(c.dir);
    assert.ok(Math.abs(c.z - (own ? 0.04 * c.x : 0.06 * c.x + 0.04)) < 1e-3 && Math.abs(over - (own ? 0.04 : 0.06)) < 1e-3, `${c.kind} at ${c.x}, ${c.z} high, leans ${over}`);
  }
  assert.ok(at(0.06).ways.length > 1 && at(0.5).ways.every(w => w.own));
});

// Where the road is narrow only small cars come, slowly, and between one and
// a rider on the right of the road there is half a metre and more.
test('on a narrow road small cars come, at some distance from who keeps right', () => {
  const road = flat().road.map(p => ({ ...p, w: 4.6 })), ways = A.ways(flat({ id: 'x', road, half: () => 2.3 })).filter(w => w.own), kinds = new Set();
  assert.equal(ways.length, 1);
  for (let t = 1e6; t < 1e6 + 4000; t += 5) for (const c of A.driving(ways, t)) {
    const [to, there] = A.aside(c, [{ d: c.d, off: 0.6 }]), half = A.VEHICLES[c.kind].wide / 2, x = c.x - to;
    kinds.add(c.kind);
    assert.ok(there === 1 && 0.6 - 0.25 - (x + half) > 0.39 && x - half > -2.3 - 0.5, `a ${c.kind} at ${x}`);
  }
  assert.ok(kinds.size > 2 && !['bus', 'van', 'camper'].some(k => kinds.has(k)), [...kinds].join());
  for (const path of [{ w: 3 }, { k: 'cycleway' }]) assert.equal(A.ways(flat({ id: 'x', road: road.map(p => ({ ...p, ...path })) })).filter(w => w.own).length, 0, 'on a path');
});

test('a car moves aside for riders by the middle of the road, and is gone where one rides on its side', () => {
  // Coming down a road of 5.8 m, 1.7 m from its middle on its own side; the riders ride up it on the right.
  const car = d => ({ kind: 'suv', d, off: 1.7 }), half = A.VEHICLES.suv.wide / 2, up = (...offs) => offs.map(off => ({ d: 100, off }));
  assert.deepEqual(A.aside(car(120), up(1, 0.4)), [0, 1]);
  for (let d = 160; d > 60; d -= 0.5) for (const off of [-0.6, -0.2, 0]) {
    const [to, there] = A.aside(car(d), up(1, off)), at = -1.7 - to; // to its own right: our left
    assert.ok(there === 1 && to >= 0 && at - half > -3.2, `off the road at ${at}`);
    if (Math.abs(d - 100) < 5) assert.ok(off - 0.25 > at + half + 0.3, `${off}, beside a car at ${at}`);
  }
  assert.equal(A.aside(car(108), up(-1.6))[1], 0);
  assert.equal(A.aside(car(160), up(-1.6))[1], 1);
  // Where one keeps left, the mirror of it.
  const [to] = A.aside({ kind: 'suv', d: 103, off: -1.7 }, up(0.4), -1);
  assert.ok(to < 0 && 1.7 - to > 1.7);
});

// The roads of who explores are all the map's to its cars: they go both ways over them, on their surface, and know the rider by the place.
test('on the roads one explores cars go both ways, and none through the rider', () => {
  const road = flat().road.slice(0, 401), half = road.slice(0, 201), other = road.slice(0, 200).map(p => ({ ...p, d: p.d + 600, x: 40, m: p.m + 5000, no: p.no + 2000 }));
  const parts = [{ d: 0, m: 0, long: 500 }, { d: 600, m: 5000, long: 497.5 }], street = x => ['residential', 'paved', [[x, 0], [x, 500]]];
  const list = A.ways(flat({ id: 'x', road: [...half, ...other], parts, roads: [street(0), street(40)], width: () => 6, at: () => 'town', top: () => 0.2, far: () => 0, near: () => ({ d: 0, at: 0 }) }));
  assert.deepEqual(list.map(w => [w.own, Math.round(w.at[0]), Math.abs(w.at[2] - 0.2) < 1e-6]), [[null, 0, true], [null, 0, true], [null, 40, true], [null, 40, true]]);
  // Riding north 1.5 m right of the middle: one that comes towards us keeps to its side, one from behind is not there near us.
  const me = [{ x: 1.5, y: 100, ahead: [0, 1] }], car = (x, y, dir) => ({ kind: 'suv', d: null, off: 1.5, x, y, dir });
  assert.deepEqual([130, 104, 90].map(y => A.aside(car(-1.5, y, Math.PI), me)[1]), [1, 1, 1]);
  assert.deepEqual([10, 80, 110, 190].map(y => A.aside(car(1.5, y, 0), me)[1]), [1, 0, 0, 1]);
  assert.deepEqual(A.aside(car(8, 100, 0), me), [0, 1], 'nor is one on another road in our way');
});

// Four side by side on a road of 5 m, one of them over its middle: when a car
// comes they move over in time, on either side of the road, and it need not be gone.
test('riders who ride wide on a narrow road make room for a car before it is there', () => {
  for (const keep of [1, -1]) {
    const bunch = new Bunch({ keep }), car = { kind: 'suv', d: 180, off: 1.42 * keep }, v = 6, wide = [];
    let least = 1;
    for (let t = 0; t < 30; t += 0.05) {
      car.d -= 8.5 * 0.05;
      const all = [0, 0.3, -0.2, 0.1].map((x, i) => ({ id: `r${i}`, d: 20 + x + v * t, v, me: !i }));
      bunch.step(0.05, all, d => A.makeWay({ lo: -2.1 - 0.6 * keep, hi: 2.1 - 0.6 * keep, mid: -0.6 * keep }, d, [car]));
      const at = all.map(r => ({ d: r.d, off: bunch.of(r.id, r.d).side + 0.6 * keep }));
      least = Math.min(least, A.aside(car, at, keep)[1]);
      wide.push(Math.min(...at.map(r => r.off * keep)));
    }
    assert.ok(least === 1, `keeping ${keep > 0 ? 'right' : 'left'}: ${least} of the car`);
    assert.ok(wide[60] < -0.35, `${wide[60]} m from the middle: there was room already`);
  }
});

test('the sound gets what is near, in order along the road', () => {
  const { near } = A.actors(climb, flat(), LINES, []);
  assert.ok(near.some(n => n.kind === 'crowd') && near.some(n => n.kind === 'cow' && n.n > 1));
  assert.ok(near.every((n, i) => (!i || n.d >= near[i - 1].d) && Math.abs(n.side) > 3 && n.d >= 0 && n.d <= 3000));
});

// On real worlds: nobody on a road, in a house or, unless it swims, in water.
const toLine = ({ x, y }, [x0, y0], [x1, y1]) => {
  const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x0 + dx * t - x, y0 + dy * t - y);
};
const has = id => existsSync(new URL(`../web/worlds/${id}.bin`, import.meta.url));
// The world of a route and its road, or a leg of them.
function load(id, ends) {
  const b = gunzipSync(readFileSync(new URL(`../web/worlds/${id}.bin`, import.meta.url))), packed = ROADS.find(r => r.id === id);
  const all = { world: S.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), route: R.unpack(packed) };
  return { ...(ends ? leg(all, ...ends) : all), packed };
}
for (const [id, ends] of [['vevey', LAKE], ['ronde', KWAREMONT]]) {
  test(`on ${id} all of them stand on free ground, and none by the tracks of a railway`, has(id) ? {} : { skip: `no world of ${id}: make worlds` }, () => {
    const { world, route, packed } = load(id, ends), { life, cls } = S.raise(world, route, { detail: 2, lines: lines(route, 0, packed.land) });
    const place = S.placer(route, world.lat0, world.lon0), G = Array.from({ length: Math.floor(route.total / 5) }, (_, i) => place(i * 5));
    const name = (x, y) => cls.nearest(x, y); // the land as built: a puddle of the map's is grass there
    assert.ok(life.still.length > 100);
    for (const a of life.still) {
      const off = Math.min(...G.map(p => Math.hypot(p.x - a.x, p.y - a.y)));
      const least = (A.VEHICLES[a.kind]?.wide || 0.4) / 2 + 1.5; // the narrowest of our roads is 3 m wide
      assert.ok(off > least, `${a.kind} ${off.toFixed(1)} m from the road's middle`);
      assert.equal(S.WATERS.includes(name(a.x, a.y)), !!A.ANIMALS[a.kind]?.swims, `${a.kind} in the water`);
      if (!A.ANIMALS[a.kind]?.swims) assert.ok(world.rails.every(([, pts]) => pts.every((p, i) => !i || toLine(a, pts[i - 1], p) > 7)), `${a.kind} by the rails at ${a.d}`);
    }
    // And no way of a car comes onto ours but those that are ours.
    for (const w of life.ways) if (!w.own) for (let i = 0; i < w.at.length; i += 3 * A.POINT) {
      assert.ok(!G.some(p => Math.hypot(p.x - w.at[i], p.y - w.at[i + 1]) < 2.4), 'a car on our road');
    }
  });
}

// The legs of a hairpin lie near each other, but are not one road ridden there and back.
test('up the Alpe cars come down towards the riders all the way, but where the crowd is thick', has('huez') ? {} : { skip: 'no world of huez: make worlds' }, () => {
  const { world, route, packed } = load('huez', ALPE);
  const { life } = S.build(world, route, { detail: 0, lines: lines(route, route.total, packed.land) });
  const long = life.ways.filter(w => w.own).reduce((s, w) => s + (w.at.length / A.POINT) * w.gap, 0);
  assert.ok(long > route.total * 0.75 && long < route.total * 0.97, `on ${Math.round(long)} of ${Math.round(route.total)} m`);
});

test('of a world in pieces each has its own: nobody twice, nobody missing, and no two cars on one stretch', has('ronde') ? {} : { skip: 'no world of ronde: make worlds' }, () => {
  const { world, route, packed } = load('ronde', KWAREMONT), m = route.total / 2;
  const life = more => S.build(world, route, { detail: 2, lines: lines(route, 0, packed.land), ...more }).life;
  const whole = life(), [one, two] = [[0, m], [m, route.total]].map(span => life({ span }));
  const key = a => `${a.kind} ${a.x.toFixed(2)} ${a.y.toFixed(2)}`;
  assert.deepEqual([...one.still, ...two.still].map(key).sort(), whole.still.map(key).sort());
  const at = life => life.ways.filter(w => !w.own).flatMap(w => Array.from({ length: w.at.length / A.POINT }, (_, i) => `${Math.round(w.at[i * A.POINT] / 6)},${Math.round(w.at[i * A.POINT + 1] / 6)}`));
  const first = new Set(at(one)), twice = at(two).filter(k => first.has(k)).length;
  assert.ok(twice < 12, `${twice} places where both have cars`); // where one ends and the next begins
});
