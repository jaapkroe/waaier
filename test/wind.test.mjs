// The wind (engine/wind.js, docs/physics.md "Wind"): what it does to who rides
// alone, whose lee is where, how many fit in it, and that nobody's shelter flickers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Bunch } from '../web/js/engine/bunch.js';
import { Company } from '../web/js/engine/company.js';
import { BIKE_KG, BIKE_LEN, CRR, G, STILL, drag, saving, slopeOf, speedAt, step } from '../web/js/engine/physics.js';
import { FELT, grid, wheels } from '../web/js/engine/race.js';
import { Ride } from '../web/js/engine/ride.js';
import { FORCES } from '../web/js/engine/sky.js';
import { Lee, airAt, fit, speedOf, windOf } from '../web/js/engine/wind.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);
const seeded = (x = 7) => () => ((x = (x * 16807) % 2147483647) / 2147483647);
const kmh = air => speedAt(200, 0, 75, 1, undefined, air) * 3.6;

test('a headwind slows, a tailwind pushes, a side wind slows a little; no wind changes nothing', () => {
  near(kmh(STILL), 34.0, 0.05);
  near(kmh({ head: 4, side: 0 }), 25.7, 0.05);
  near(kmh({ head: -4, side: 0 }), 43.4, 0.05);
  near(kmh({ head: 0, side: 6 }), 32.0, 0.05);
  for (let v = 0; v < 22; v += 0.37) assert.equal(drag(v, 0.03, 71, 0.63), drag(v, 0.03, 71, 0.63, undefined, { head: 0, side: 0 }));
  // Standing still in a wind from behind of 8 m/s one is pushed off, no faster than the wind goes.
  let v = 0;
  for (let t = 0; t < 600; t += 0.1) v = step(v, 0, 0, 75, 1, 0.1, undefined, 0, { head: -8, side: 0 });
  assert.ok(v > 3 && v < 8, `${v.toFixed(1)} m/s`);
});

test('a trainer is told any wind, from 1 to 9 Beaufort, as a slope that holds one back as much', () => {
  assert.deepEqual(FORCES, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(slopeOf(9, 71, 0.63, STILL), 0, 'none without a wind');
  let was = [Infinity, 0, Infinity];
  for (const bft of FORCES) {
    const h = speedOf(bft), now = [{ head: h, side: 0 }, { head: -h, side: 0 }, { head: 0, side: h }].map(air => {
      for (const v of [0, 1.5, 4, 9, 16]) for (const cf of [1, 0.6]) {
        const as = slopeOf(v, 71, cf, air);
        // The slope's own pull, as the trainer adds it: weight times slope.
        near((71 + BIKE_KG) * G * as + drag(v, 0, 71, cf, 0), drag(v, 0, 71, cf, 0, air), 1e-9, `N at ${v} m/s in ${bft} Beaufort`);
        assert.ok(Math.abs(as) < 0.25 && (air.side ? as >= 0 : as * air.head > 0), 'against one a climb, from behind a descent');
      }
      return speedAt(200, 0, 75, 1, CRR, air);
    });
    // Each force slows more against one and from the side, and pushes more from behind.
    assert.ok(now[0] < was[0] && now[1] > was[1] && now[2] < was[2], `${bft} Beaufort: ${now.map(v => (v * 3.6).toFixed(1))} km/h`);
    was = now;
  }
  near(was[0] * 3.6, 11.3, 0.05, '200 W straight against 9 Beaufort, km/h');
});

test('the wind of a plan: its force at a rider, and from which side of the road it comes', () => {
  near(speedOf(5), 6, 0.05, 'five Beaufort, m/s');
  near(speedOf(6), 7.9, 0.05);
  near(speedOf(9), 14.4, 0.05);
  assert.deepEqual([9, 12].map(bft => windOf({ bft, from: 0 }).bft), [9, 9], 'nine at the most');
  const north = windOf({ bft: 5, from: 0 }), air = dir => { const { head, side } = airAt(north, dir); return [head, side].map(x => Math.round(x) + 0); };
  assert.deepEqual([0, 90, 180, 270].map(air), [[6, 0], [0, 6], [-6, 0], [0, -6]], 'north against it, east from the left, south with it, west from the right');
  for (const none of [undefined, null, {}, { bft: 0, from: 0 }, { bft: 5 }, { bft: 'x', from: 0 }]) assert.equal(windOf(none), null);
});

// Riders one behind the other, back m from front wheel to front wheel, at v.
const file = (n, back, v = 9) => Array.from({ length: n }, (_, id) => ({ id, d: 100 - back * id, v }));
const settle = (riders, air, width) => { const lee = new Lee(); for (let i = 0; i < 6; i++) lee.step(0.1, riders, () => ({ air, width })); return lee; };

test('who is said to be in the echelon, and who in the gutter: only in a side wind, close behind others', () => {
  const v = 9, side = 8, back = (0.55 * v) / side + 0.01, W = 5 / 2 - 0.4, all = file(10, back, v), at = lee => all.map(r => lee.among(r.id));
  const full = at(settle(all, { head: 0, side }, 5)), first = full.indexOf('gutter');
  assert.equal(full[0], '', 'who leads has no lee and is in no gutter');
  assert.ok(first > 4 && full.slice(1, first).every(x => x === 'echelon'), full.join());
  assert.equal(fit(2 * W + 0.8), first, 'as many as fit, and then the gutter');
  assert.deepEqual(at(settle(all, { head: 8, side: 0 }, 5)), all.map(() => ''), 'none straight against the wind');
  const wheels = file(4, BIKE_LEN + 0.4, v), soft = settle(wheels, { head: 0, side: speedOf(3) }, 5);
  assert.ok(wheels.slice(1).every(r => soft.of(r.id).S > 0.25 && soft.among(r.id) === ''), 'nor in force 3 from the side, where one sits behind a wheel yet');
  const alone = settle([all[0], { ...all[1], d: 80 }], { head: 0, side }, 5);
  assert.deepEqual([0, 1].map(id => alone.among(id)), ['', ''], 'nor 20 m behind');
  const close = settle([all[0], { ...all[1], d: 94 }], { head: 0, side }, 5);
  assert.deepEqual([0, 1].map(id => close.among(id)), ['', ''], 'nor a few metres behind one with room beside it: a gap to close');
});

test('straight against the wind the lee is as in still air: behind the wheel, more in a line', () => {
  const line = file(6, BIKE_LEN + 0.5), lee = settle(line, { head: 5, side: 0 }, 5);
  for (const r of line) {
    const [a, b] = [lee.of(r.id), saving(r, line)];
    near(a.S, b.S, 1e-9, `S of ${r.id}`);
    near(a.cf, b.cf, 1e-9, `cf of ${r.id}`);
    assert.equal(a.wheel?.id, b.wheel?.id);
    assert.equal(lee.place(r.id), null, 'and each on a line of its own (bunch.js)');
  }
});

test('in a side wind the lee is aside of the wheel: an echelon, as many as the road is wide', () => {
  assert.deepEqual([3.2, 5, 6].map(w => fit(w)), [5, 8, 10]);
  for (const side of [6, -6, 8, -8]) for (const width of [3.2, 5, 6]) {
    // Each as far back as right beside the wheel ahead asks.
    const v = 9, back = (0.55 * v) / Math.abs(side) + 0.01, all = file(14, back, v), lee = settle(all, { head: 0, side }, width), at = i => lee.all.get(i);
    const first = all.findIndex((r, i) => i > 0 && lee.of(i).S < 0.2), W = width / 2 - 0.4;
    assert.ok(Math.abs(first - fit(width)) <= 1, `${side} m/s on ${width} m: ${first} in it`);
    near(at(0).y, -Math.sign(side) * W, 1e-9, 'who leads rides at the windward edge');
    for (let i = 1; i < first; i++) {
      assert.ok(Math.sign(side) * (at(i).y - at(i - 1).y) > 0.54, 'each to the lee of the one before');
      assert.ok(lee.of(i).S > 0.3 && lee.of(i).wheel.id < i, `${i}: ${lee.of(i).S.toFixed(2)}`);
    }
    for (const r of all) assert.ok(Math.abs(at(r.id).y) <= W + 1e-9, 'nobody off the road');
    // Right behind the wheel, as in still air, there is next to nothing on a road too narrow to move aside.
    assert.ok(settle(file(2, BIKE_LEN + 0.5, v), { head: 0, side }, 1).of(1).S === 0);
  }
  // Who sits in whose wheel, and who leads, on the screen too.
  const all = file(3, 0.85), lee = settle(all, { head: 0, side: 6 }, 5);
  assert.deepEqual([...wheels(all, lee)], [[0, null], [1, 0], [2, 1]]);
  assert.ok(lee.of(0).cf < 1 && lee.of(1).S > FELT);
});

// Ten: nine of the company on 2.9 W/kg, and I on as many watts, for secs s;
// each(t) after every step.
function ten({ air, width, secs, seed = 1, watts = 217, grade = 0, each }) {
  const co = new Company('ABCDEFGHI'.split(''), { ftp: 240, kg: 75, even: false, wkg: 2.9, random: seeded(seed) }), me = new Ride({ ftp: 240, kg: 75, d: grid(0, 9) }), lee = new Lee();
  const road = () => ({ grade, crr: 0.005, air, width }), all = [me, ...co.bots.map(b => b.ride)];
  for (let t = 0; t < secs; t += 0.1) {
    const seen = co.seen(), mine = { id: 'me', d: me.d, v: me.v, power: watts, wind: me.wind, ftp: 240 };
    lee.step(0.1, [mine, ...seen], road);
    co.step(0.1, { effort: 0.9, road, me: mine, lee });
    me.step(0.1, { power: watts, ...road(), others: seen, lee: lee.of('me') });
    each?.(t, all, lee, [{ id: 'me', d: me.d, v: me.v, me: true }, ...co.seen()]);
  }
  return all;
}

test('ten in a side wind: their shelter does not flicker, and who does not fit is dropped at the same watts', () => {
  for (const [side, seed] of [[6, 1], [8, 2]]) for (const width of [3.2, 5, 6]) {
    let jumps = 0, most = 0, was = null, room = 0, k = 0;
    const all = ten({ air: { head: 0, side }, width, secs: 420, seed, each: (t, all) => {
      if (t < 120) return; // from the start they first find their places
      all.forEach((r, i) => { const by = Math.abs(r.S - (was?.[i] ?? r.S)); jumps += by > 0.05; most = Math.max(most, by); });
      was = all.map(r => r.S);
      if (t > 240) { k++; room += all.filter(r => r.S > 0.2).length; }
    } });
    // A change of 0.05 in a tenth of a second is already one who rides across somebody's lee as fast as a rider can.
    assert.ok(jumps / 5 / 10 < 1, `${side} m/s on ${width} m: ${(jumps / 50).toFixed(2)} jumps of the shelter a rider a minute`);
    assert.ok(most < 0.2, `the largest in a tenth of a second ${most.toFixed(2)}`);
    // Those who hang together at the front are no more than fit there.
    const ds = all.map(r => r.d).sort((a, b) => b - a), first = ds.findIndex((d, i) => i > 0 && ds[i - 1] - d > BIKE_LEN);
    assert.ok(first === -1 ? fit(width) >= 10 : first <= fit(width), `${first} in the first echelon on ${width} m`);
    assert.ok(room / k > 0.4 * Math.min(10, fit(width)), `${(room / k).toFixed(1)} of ten in a lee`);
  }
});

// They overlap for the whole way past, with nowhere to go aside.
test('one who rides past another where there is no room keeps no lee of it, and nothing jumps', () => {
  for (const air of [{ head: 6, side: 0 }, { head: 0, side: 6 }]) {
    const lee = new Lee(), was = [0, 0];
    for (let x = -8; x < 8; x += 0.05) {
      lee.step(0.1, [{ id: 0, d: 100, v: 9 }, { id: 1, d: 100 + x, v: 9.5 }], () => ({ air, width: 1 }));
      for (const i of [0, 1]) {
        const { S } = lee.of(i);
        assert.ok(Math.abs(S - was[i]) < 0.1 && (Math.abs(x) > 1 || S < 0.1), `${i} saves ${S.toFixed(2)} after ${was[i].toFixed(2)}, ${x.toFixed(2)} m on`);
        was[i] = S;
      }
    }
  }
});

// Which place is free depends on who took one when. So each phone says where
// its own rider is, and one that came in later has them all in the same place.
test('every phone has a rider at the place that rider\'s own phone picked', () => {
  const air = { head: 1, side: 7 }, road = () => ({ air, width: 5 }), now = t => Array.from({ length: 6 }, (_, id) => ({ id, d: 100 + 9 * t - 1.3 * id + 0.5 * Math.sin(t / 5 + 2 * id), v: 9 }));
  const own = Array.from({ length: 6 }, () => new Lee()), late = new Lee();
  for (let t = 0; t < 60; t += 0.1) {
    const at = now(t), said = own.map((l, id) => (t ? l.of(id).y : undefined));
    own.forEach((l, id) => l.step(0.1, at.map(r => (r.id === id ? r : { ...r, y: said[r.id] })), road));
    if (t > 30) late.step(0.1, at.map(r => ({ ...r, y: said[r.id] })), road);
  }
  for (let id = 0; id < 6; id++) {
    near(late.of(id).y, own[id].of(id).y, 0.1, `rider ${id}`);
    near(late.of(id).S, own[id].of(id).S, 0.05, `its shelter`);
  }
  late.step(0.1, [{ id: 0, d: 700, v: 9, y: 40 }], road);
  assert.equal(late.of(0).y, 2.1, 'on the road, whatever is said');
});

test('downhill against the wind the company stops pedalling for a wheel rather than ride past it', () => {
  let S = 0, n = 0;
  for (const seed of [1, 2, 3]) ten({ air: { head: 6, side: 0 }, grade: -0.03, width: 5, secs: 300, seed, each: (t, all) => { if (t > 120) { n += 9; for (const r of all.slice(1)) S += r.S; } } });
  assert.ok(S / n > 0.27, `each saves ${(S / n).toFixed(2)}`);
});

test('drawn, an echelon lies across the road and nobody rides through another', () => {
  for (const keep of [1, -1]) {
    const bunch = new Bunch({ keep }), side = 7, width = 5, W = width / 2 - 0.4;
    let through = 0, n = 0, wide = 0;
    // How many get into a row is up to who finds a place first: from this start five, across most of the road.
    ten({ air: { head: 0, side }, width, secs: 240, seed: 3, each: (t, all, lee, on) => {
      bunch.step(0.1, on, () => ({ lo: -W - keep * 0.6, hi: W - keep * 0.6, mid: -keep * 0.6 }), lee);
      if (t < 120) return;
      const at = on.map(r => bunch.of(r.id, r.d));
      at.forEach((p, i) => { for (const q of at.slice(i + 1)) { n++; through += Math.abs(p.d - q.d) < BIKE_LEN && Math.abs(p.side - q.side) < 0.5; } });
      wide += Math.max(...at.map(p => p.side)) - Math.min(...at.map(p => p.side)) > 0.6 * 2 * W;
    } });
    assert.ok(through / n < 0.002, `${(100 * through / n).toFixed(2)}% of the pairs in each other`);
    assert.ok(wide > 0.8 * 1200, 'over most of the road');
  }
});
