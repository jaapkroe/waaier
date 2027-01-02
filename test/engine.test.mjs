import test from 'node:test';
import assert from 'node:assert/strict';
import { BIKE_KG, BIKE_LEN, CRR, DRIVE, EVEN, ROLLING, crrOf, powerAt, saving, shelter, speedAt, step } from '../web/js/engine/physics.js';
import { Company, LIKE_SAVED, MOST, RIDERS, companyEffort, lastMinute, likeYou, pickRiders } from '../web/js/engine/company.js';
import { grid } from '../web/js/engine/race.js';
import { BAND, FULL, Ride, band, mostSpeed } from '../web/js/engine/ride.js';
import * as W from '../web/js/engine/workout.js';
import * as R from '../web/js/engine/route.js';
import { Recorder, best, normalized, stats } from '../web/js/engine/recorder.js';
import { crc, encode, utf8 } from '../web/js/engine/fit.js';
import { SCHEDULES, next, ridden } from '../web/js/engine/schedule.js';
import { ROADS } from './roads.mjs';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);

// Riders that each move themselves, as on their phones; power by the second.
function race(riders, secs, power, { grade = 0, width, act = () => {} } = {}) {
  const dt = 0.1;
  for (let i = 0; i < secs / dt; i++) {
    act(i * dt, riders);
    const seen = riders.map((r, id) => ({ id, d: r.d, v: r.v, power: power(id, i * dt) }));
    riders.forEach((r, id) => r.step(dt, { power: power(id, i * dt), grade, width, others: seen.filter(o => o.id !== id) }));
  }
}
// n riders in a line, already rolling at 200 W.
const roll = (n, o = {}) => Array.from({ length: n }, (_, i) => Object.assign(new Ride({ ftp: 260, kg: 75, d: (n - i) * 2.4, ...o }), { v: 9.3, power: 200 }));
const order = riders => riders.map((r, i) => [r.d, i]).sort((a, b) => b[0] - a[0]).map(x => x[1]).join('');

test('speed is that of a real road', () => {
  // A trainer's watts are at the hub: nothing more is lost to the chain.
  near(speedAt(200, 0, 75) * 3.6, 34.0, 0.1, '200 W on the flat');
  near(speedAt(260, 0.08, 75) * 3.6, 12.95, 0.05, '260 W up 8%');
  near(powerAt(10, 0, 75), 0.5 * 1.2 * 0.32 * 1000 + 84 * 9.80665 * 0.005 * 10, 1, 'all the power goes into the road');
  near(powerAt(speedAt(237, 0.03, 68), 0.03, 68), 237, 0.5);
  let v = 0;
  for (let i = 0; i < 1200; i++) v = step(v, 200, 0, 75, 1, 0.1);
  near(v, speedAt(200, 0, 75), 0.05, 'two minutes after a standing start');
});

// The steepest of our routes is the Angliru's 23%. Below 5.4 km/h the watts
// used to push ever less, and 150 W came to a stop on the Mur de Huy.
test('few watts up a steep road go slowly, and do not stop there', () => {
  for (const [watts, kg, grade] of [[150, 60, 0.194], [100, 75, 0.12], [200, 85, 0.23], [100, 75, 0.23]]) {
    for (let v of [0, 4]) {
      for (let i = 0; i < 300; i++) v = step(v, watts, grade, kg, 1, 0.1);
      near(v, speedAt(watts, grade, kg), 0.01, `${watts} W, ${kg} kg up ${grade * 100}%`);
    }
  }
});

test('the surface of the road: clinkers, gravel and dirt roll harder than asphalt', () => {
  assert.deepEqual([undefined, '', 'paved', 'metal', 'toString'].map(crrOf), [CRR, CRR, CRR, CRR, CRR], 'asphalt, and what is no kind of ours');
  assert.deepEqual(['paving_stones', 'gravel', 'dirt', 'unpaved'].map(crrOf), [0.007, 0.0075, 0.009, 0.009]);
  // 200 W on the flat: 34.0 km/h on asphalt, a kilometre an hour less on
  // clinkers, two on dirt; 30 km/h takes 14 W more on clinkers.
  near(speedAt(200, 0, 75, 1, ROLLING.paving_stones) * 3.6, 32.95, 0.05);
  near(speedAt(200, 0, 75, 1, ROLLING.gravel) * 3.6, 32.7, 0.05);
  near(speedAt(200, 0, 75, 1, ROLLING.dirt) * 3.6, 31.95, 0.05);
  near(powerAt(30 / 3.6, 0, 75, 1, ROLLING.paving_stones) - powerAt(30 / 3.6, 0, 75), 84 * 9.80665 * 0.002 * 30 / 3.6, 0.01);
  let v = 0;
  for (let i = 0; i < 1200; i++) v = step(v, 200, 0, 75, 1, 0.1, ROLLING.gravel);
  near(v, speedAt(200, 0, 75, 1, ROLLING.gravel), 0.05, 'riding on gravel');
  // My rider, and the company each where it rides.
  const [smooth, rough] = [CRR, ROLLING.dirt].map(crr => {
    const r = new Ride({ ftp: 250, kg: 75 });
    for (let i = 0; i < 1200; i++) r.step(0.1, { power: 200, grade: 0, crr });
    return r;
  });
  near(smooth.v, speedAt(200, 0, 75), 0.05);
  near(rough.v, speedAt(200, 0, 75, 1, ROLLING.dirt), 0.05);
  const c = new Company(['Fem', 'Wout'], { wkg: 2.5, random: () => 0.5 });
  c.bots[1].ride.d = 10000;
  const asked = [];
  for (let i = 0; i < 1200; i++) {
    c.step(0.1, { effort: 0.7, together: false, me: { id: 'me', d: 0, v: 0 },
      road: d => { asked.push(d); return { grade: 0, crr: d > 5000 ? ROLLING.dirt : CRR }; } });
  }
  assert.ok(asked.some(d => d < 5000) && asked.some(d => d > 5000), 'asked where each one is');
  near(c.bots[0].ride.v - c.bots[1].ride.v, speedAt(187.5, 0, 75) - speedAt(187.5, 0, 75, 1, ROLLING.dirt), 0.1, 'the one on dirt slower');
});

test('a wheel shelters as measured to 2 m, then less to nothing at 6 m; less beside it, more in a line', () => {
  assert.deepEqual([0.5, 1, 2, 3, 4, 5, 6].map(c => Math.round(100 * shelter(c))), [37, 35, 22, 17, 11, 6, 0]);
  assert.equal(shelter(6.1), 0);
  const me = { d: 0, v: 10 };
  const at = (...ds) => ds.map((d, id) => ({ id, d, v: 10 })); // their front wheels
  near(saving(me, at(BIKE_LEN + 0.5)).S, 0.37, 0.005, 'half a metre behind');
  near(saving(me, at(BIKE_LEN + 0.25)).S, shelter(0.25) / 2, 0.001, 'closer, half beside it');
  assert.equal(saving(me, at(BIKE_LEN - 0.3)).S, 0, 'overlapping: beside it');
  near(saving(me, at(2.2, 4.4, 6.6, 8.8, 11)).S, 0.49, 0.005, 'a line of four ahead and more: 49%');
  // Going round a slower one I overlap: out of the line, none at 0.5 m/s faster.
  const round = v => saving({ d: 0, v }, [{ id: 1, d: 1, v: 10 }, { id: 2, d: 3.2, v: 10 }]).S;
  near(round(10), shelter(1.5), 1e-9, 'as fast: the one 1.5 m ahead');
  near(round(10.25), shelter(1.5) / 2, 1e-9);
  assert.equal(round(10.5), 0);
});

test('the one in front: a line close behind takes 2, 3.5 or 5% off his drag (Blocken 2013, Barry 2015)', () => {
  const lead = { d: 100, v: 10 };
  const behind = (n, room = 0.5) => Array.from({ length: n }, (_, i) => ({ id: i, d: 100 - (i + 1) * (BIKE_LEN + room), v: 10 }));
  assert.deepEqual([0, 1, 2, 3, 4].map(n => saving(lead, behind(n)).cf), [1, 0.98, 0.965, 0.95, 0.95]);
  assert.equal(saving(lead, behind(1, 1.5)).cf, 1, 'not from 1.5 m back');
  assert.equal(saving(lead, [{ id: 0, d: 99, v: 10 }]).cf, 1, 'nor from beside');
  // Who has a wheel of his own keeps its shelter: the best of the two.
  near(saving({ d: 97.8, v: 10 }, [lead, ...behind(3).slice(1)]).cf, 0.63, 0.005);
});

test('a power meter at the crank loses 3% in the chain, a trainer nothing', () => {
  const [hub, crank] = [1, DRIVE].map(eta => new Ride({ ftp: 250, kg: 75, eta }));
  race([hub], 120, () => 200);
  race([crank], 120, () => 200);
  near(hub.v, speedAt(200, 0, 75), 0.05);
  near(crank.v, speedAt(194, 0, 75), 0.05);
});

test('the rider behind holds the wheel on a quarter less power', () => {
  const rs = roll(2);
  race(rs, 240, id => (id ? 150 : 200));
  assert.equal(order(rs), '01');
  assert.ok(rs[0].d - rs[1].d < BIKE_LEN + 2, `gap ${rs[0].d - rs[1].d}`);
  const alone = roll(2);
  alone[0].d += 20;
  race(alone, 240, id => (id ? 150 : 200));
  assert.ok(alone[0].d - alone[1].d > 150, 'without the wheel that power is not enough');
});

// One already riding: at `v` m/s on `watts`.
const rolling = (d, v, watts) => Object.assign(new Ride({ ftp: 260, kg: 75, d }), { v, power: watts });
// One wheel at 35 km/h, on the watts for that with one close behind it (2%
// less wind); me half a metre behind it on P, for secs: when past it, or
// else how far behind.
function onWheel(P, secs = 120) {
  const V = 35 / 3.6, front = powerAt(V, 0, 75, 0.98);
  const w = rolling(100, V, front);
  const me = rolling(100 - BIKE_LEN - 0.5, V, P);
  let past = null;
  race([w, me], secs, id => (id ? P : front), { act: t => { if (past === null && me.d - BIKE_LEN > w.d) past = t; } });
  return { past, room: w.d - BIKE_LEN - me.d, me, w };
}

test('on a wheel the watts decide: too few and you are dropped, a little more sits closer, harder rides through', () => {
  // 151 W holds a wheel of 213 W at 35 km/h half a metre behind it; nothing
  // pulls one who rides less back to it.
  assert.ok(onWheel(150).room > 50, 'dropped');
  for (const P of [152, 155]) {
    const { room, past, me } = onWheel(P, 600);
    assert.ok(past === null && room > 0.3 && room < 0.8 && me.cf < 0.7, `${P} W: on the wheel for ten minutes, ${room.toFixed(2)} m`);
  }
  const closer = onWheel(200);
  assert.ok(closer.past === null && closer.room < 0.3 && closer.me.cf > 0.8, `200 W: closer, partly beside it, in the wind: cf ${closer.me.cf.toFixed(2)}`);
  near(closer.me.v, closer.w.v, 0.05, 'and no faster than the wheel: the wind takes the rest');
  const through = onWheel(230);
  assert.ok(through.past !== null && through.past < 30, `230 W past in ${through.past?.toFixed(1)} s`);
  assert.ok(onWheel(300).past < 12);
});

test('520 W leaves a group riding 150 W in seconds, from the front and from the back, never slower than it', () => {
  for (const back of [false, true]) {
    const v = speedAt(150, 0, 75);
    const group = Array.from({ length: 5 }, (_, i) => rolling(100 - i * 2.2, v, 150));
    const me = rolling(back ? 100 - 5 * 2.2 : 102.2, v, 150);
    let front = back ? null : 0, clear = null, slowest = v;
    race([...group, me], 60, id => (id === 5 ? 520 : 150), {
      act: t => {
        const first = Math.max(...group.map(r => r.d));
        if (front === null && me.d > first) front = t;
        if (clear === null && me.d - BIKE_LEN - first > 10) clear = t;
        slowest = Math.min(slowest, me.v);
      },
    });
    assert.ok(front < 10 && clear < (back ? 15 : 10), `${back ? 'from the back' : 'from the front'}: at the front at ${front?.toFixed(1)} s, 10 m clear at ${clear?.toFixed(1)} s`);
    assert.ok(slowest > v - 0.05, `never slower than the group: ${(slowest * 3.6).toFixed(1)} km/h`);
    near(me.v, speedAt(520, 0, 75), 0.1, 'and then as fast as alone');
  }
});

// A group of three on each other's wheels at 35 km/h, at the watts of the
// front, and one more 30 m behind it at `from` m/s, on the watts that hold
// `legs` m/s alone in the wind, for `secs`.
function catchUp({ from, legs, secs, behind = 30 }) {
  const v = 35 / 3.6;
  const group = Array.from({ length: 3 }, (_, i) => rolling(100 + (4 - i) * 2.2, v, powerAt(v, 0, 75)));
  const me = rolling(100 - behind, from, powerAt(legs, 0, 75));
  const rs = [...group, me];
  const seen = { slowest: from, reach: null, past: null, groupSlowest: v };
  race(rs, secs, id => powerAt(id < 3 ? v : legs, 0, 75), {
    act: t => {
      const last = Math.min(...group.map(r => r.d)), first = Math.max(...group.map(r => r.d));
      if (seen.reach === null && me.d >= last - BIKE_LEN) seen.reach = t;
      if (seen.reach !== null && seen.past === null) seen.slowest = Math.min(seen.slowest, me.v);
      if (seen.past === null && me.d - BIKE_LEN > first) seen.past = t;
      seen.groupSlowest = Math.min(seen.groupSlowest, ...group.map(r => r.v));
    },
  });
  return { group, me, ...seen };
}

test('coming up faster, one goes past without slowing down', () => {
  const v = 35 / 3.6;
  for (const [more, within] of [[10 / 3.6, 6], [1, 20]]) {
    const fast = catchUp({ from: v + more, legs: v + more, secs: 60 });
    assert.ok(fast.slowest > v + more - 0.05, `+${more.toFixed(1)} m/s: no slower than it came, ${(fast.slowest * 3.6).toFixed(1)} km/h`);
    assert.ok(fast.past - fast.reach < within, `past the three in ${(fast.past - fast.reach).toFixed(1)} s`);
    assert.ok(fast.groupSlowest > v - 0.1, `the group does not brake for it: ${(fast.groupSlowest * 3.6).toFixed(2)} km/h`);
  }
  // Up a climb as well: 20 km/h against 15 at 6%.
  const v15 = 15 / 3.6, v20 = 20 / 3.6;
  const [p15, p20] = [v15, v20].map(x => powerAt(x, 0.06, 75));
  const up = Array.from({ length: 3 }, (_, i) => rolling(100 + (2 - i) * 2.2, v15, p15));
  const me = rolling(90, v20, p20);
  let slowest = v20;
  race([...up, me], 30, id => (id < 3 ? p15 : p20), { grade: 0.06, act: () => { slowest = Math.min(slowest, me.v); } });
  assert.ok(slowest > v20 - 0.05 && me.d > up[0].d + 10, `up the climb: ${(slowest * 3.6).toFixed(1)} km/h at the slowest`);
});

// No room, no pass: a row of `n` side by side at 32 km/h, each a little further
// on, and one from 8 m behind at 40 km/h, on the watts for `legs` km/h.
function upTo(n, { legs = 32.5, secs = 40, width } = {}) {
  const v = 32 / 3.6, watts = powerAt(legs / 3.6, 0, 75), row = Array.from({ length: n }, (_, i) => rolling(100 + 0.1 * i, v, powerAt(v, 0, 75))), me = rolling(90, 40 / 3.6, watts);
  let hardest = 0, was = me.v;
  race([...row, me], secs, id => (id < n ? powerAt(v, 0, 75) : watts), { width, act: () => { hardest = Math.max(hardest, (was - me.v) / 0.1); was = me.v; } });
  return { row, me, v, hardest };
}

test('where four ride side by side one more, about as fast, waits behind them: braked lightly, and pulled by nothing', () => {
  const three = upTo(3);
  assert.ok(three.me.d > three.row[2].d, 'three leave room: past');
  const four = upTo(4), c = four.row[3].d - BIKE_LEN - four.me.d;
  near(c, FULL.GAP, 0.1, 'four do not: this far behind the wheel of the first of them');
  near(four.me.v, four.v, 0.05, 'as fast as they go');
  assert.ok(four.hardest > 1 && four.hardest <= FULL.A + 1e-9, `braked by ${four.hardest.toFixed(2)} m/s²`);
  four.row.forEach(r => near(r.v, four.v, 0.1, 'and they ride on as they did'));
  // One of the four drops back: there is room, and on.
  race([...four.row, four.me], 40, id => (id === 4 ? powerAt(45 / 3.6, 0, 75) : id === 0 ? 0 : powerAt(four.v, 0, 75)));
  assert.ok(four.me.d > four.row[3].d + 20, 'past once there is room');
  // It never speeds anyone up: on too few watts for the wheel one is dropped.
  const weak = [...upTo(4).row, rolling(97.5, 32 / 3.6, 60)];
  Object.assign(weak[4], { d: weak[0].d - 2.2 });
  race(weak, 120, id => (id === 4 ? 60 : powerAt(32 / 3.6, 0, 75)));
  assert.ok(weak[0].d - weak[4].d > 50, 'dropped');
  // Only who is ahead counts: of five beside each other the last gives way, and nobody else.
  const five = [0, 0.1, 0.2, 0.3, 0.4].map((d, id) => ({ id, d: 100 + d, v: 9 }));
  assert.deepEqual(five.map(me => mostSpeed(me, five) < 9), [true, false, false, false, false]);
  // Three at the wheel leave room, also for one with others beside it: a second row may go past.
  const rows = [102, 102.1, 102.2, 100, 100.1, 100.2].map((d, id) => ({ id, d, v: 9 }));
  rows.forEach(me => assert.equal(mostSpeed(me, rows), Infinity));
  // And nothing at a wheel of a line, however long.
  const line = Array.from({ length: 9 }, (_, i) => ({ id: i, d: 100 + 2.2 * i, v: 9 }));
  line.forEach(me => assert.equal(mostSpeed(me, line), Infinity));
  // Up a wall at 3 km/h the last of five gives way, but does not stand still.
  assert.ok(mostSpeed({ d: 0, v: 0.9 }, [0.1, 0.2, 0.3, 0.4].map(d => ({ d, v: 0.8 }))) === 0.4);
  // The faster my own watts, the less it holds, without a leap; from FASTER on nothing.
  const at = x => mostSpeed({ d: 0, v: 9 }, [0.1, 0.2, 0.3, 0.4].map(d => ({ d, v: 9 })), 9 * (1 + x * FULL.FASTER)), steps = Array.from({ length: 11 }, (_, i) => at(i / 10));
  assert.ok(steps.slice(0, 10).every((v, i) => v < steps[i + 1]) && steps[9] > 9 && steps[10] === Infinity, steps.map(v => v.toFixed(2)).join(' '));
});

// A trail of 1.4 m, a cycle path of 2.6 m and a road: one, two and three beside
// each other leave no room for one more, and one less does. Clearly faster one
// comes past, on a trail too: the other makes way.
test('on a narrow road fewer ride side by side, and on a trail one waits behind one', () => {
  for (const [width, full] of [[1.4, 1], [2.6, 3], [5, 4]]) for (const n of [full - 1, full]) if (n) {
    const { me, row } = upTo(n, { width });
    if (n < full) assert.ok(me.d > row.at(-1).d, `past ${n} on ${width} m`);
    else near(row.at(-1).d - BIKE_LEN - me.d, FULL.GAP, 0.1, `behind ${n} on ${width} m`);
  }
  const { me, row } = upTo(1, { width: 1.4, legs: 36 });
  assert.ok(me.d > row[0].d + BIKE_LEN, 'past on a trail');
});

test('who is clearly faster is past four side by side within seconds, and not held behind them', () => {
  // 260 W up 15% behind four at 90 W (2.6 km/h), and up 6% and on the flat behind four at 200 W.
  for (const [grade, them, mine, within] of [[0.15, 90, 260, 5], [0.06, 200, 260, 7], [0, 200, 260, 8]]) {
    const v = speedAt(them, grade, 75), row = Array.from({ length: 4 }, (_, i) => rolling(100 + 0.1 * i, v, them)), me = rolling(94, v, mine), alone = rolling(0, v, mine);
    let up = null, past = null, held = 1;
    race([...row, me], 40, id => (id < 4 ? them : mine), { grade, act: t => {
      alone.step(0.1, { power: mine, grade });
      if (up === null && me.d > row[0].d - BIKE_LEN - 0.5) up = t;
      if (up !== null && past === null) held = Math.min(held, me.v / alone.v);
      if (past === null && me.d - BIKE_LEN > Math.max(...row.map(r => r.d))) past = t;
    } });
    assert.ok(past !== null && past - up < within, `${100 * grade}%, ${mine} W behind four at ${them} W: past in ${(past - up).toFixed(1)} s`);
    assert.ok(held > 0.95, `never under ${(100 * held).toFixed(0)}% of the speed I have alone`);
  }
});

test('twelve on the same watts ride in one bunch, four side by side, and a fifth gives way', () => {
  const rs = roll(12);
  let most = 0, over = 0, n = 0;
  race(rs, 240, () => 200, { act: t => {
    if (t < 60) return;
    const wide = Math.max(...rs.map(w => rs.filter(o => o.d <= w.d && w.d - o.d < BIKE_LEN).length));
    most = Math.max(most, wide);
    over += wide > FULL.N;
    n++;
  } });
  const back = Math.max(...rs.map(r => r.d)) - Math.min(...rs.map(r => r.d));
  assert.ok(most >= FULL.N && most <= FULL.N + 1, `${most} side by side`);
  assert.ok(over / n < 0.1, `five side by side ${(100 * over / n).toFixed(0)}% of the time`);
  assert.ok(back < 10, `the last ${back.toFixed(1)} m back`);
  const alone = speedAt(200, 0, 75);
  assert.ok(rs.every(r => r.v > alone - 0.05 && r.v < 1.02 * alone), 'as fast as alone, or a little faster');
});

test('equal watts ride beside each other; harder goes past and stays past', () => {
  const rs = roll(2);
  race(rs, 120, () => 200);
  assert.ok(Math.abs(rs[0].d - rs[1].d) < BIKE_LEN, 'side by side: behind would be faster');
  rs.forEach(r => near(r.v, speedAt(200, 0, 75), 0.05, 'and as fast as alone'));
  const before = rs[0].v;
  let slowest = before;
  race(rs, 25, id => (id ? 330 : 200), { act: () => { slowest = Math.min(slowest, rs[0].v); } });
  assert.ok(slowest > before - 0.05, 'who is passed does not brake');
  assert.ok(rs[1].d - rs[0].d > 10, 'a push takes the lead');
});

test('downhill nothing holds anyone: none slower than alone, together a little faster', () => {
  for (const grade of [-0.05, -0.1]) {
    const rs = roll(4);
    race(rs, 300, () => 0, { grade });
    const alone = speedAt(0, grade, 75);
    rs.forEach(r => assert.ok(r.v > alone - 0.05 && r.v < alone * 1.02, `${grade}: ${(r.v * 3.6).toFixed(2)} km/h, alone ${(alone * 3.6).toFixed(2)}`));
  }
});

test('keep together: the strong one pulls the group, who falls behind is pulled along, who stops is let go', () => {
  const forces = band([{ d: 0, v: 10 }, { d: 20, v: 9 }, { d: 5, v: 11 }]);
  near(forces.reduce((a, f) => a + f, 0), 0, 1e-9, 'what it takes from one it gives to the others');
  assert.deepEqual(band([{ d: 0, v: 10 }, { d: 1.5, v: 12 }]), [0, 0], 'within the slack nothing');
  // Never harder than A, also when a whole side is pulled back: three far
  // ahead of one. The one behind gets the most, and the three a third each.
  const most = BAND.A * (EVEN.kg + BIKE_KG);
  const apart = band([1000, 997.8, 995.6, 0].map(d => ({ d, v: 10 })));
  apart.forEach((f, i) => near(f, i < 3 ? -most / 3 : most, 1e-9, `rider ${i}`));
  // A group hears nobody's weight: 58 kg on 250 W and 110 kg on 150 W, each
  // on a phone of its own, work out the same forces, and they add up to 0.
  const two = [rolling(100, 9.5, 250), rolling(97.8, 9.5, 150)].map((r, i) => Object.assign(r, { kg: [58, 110][i], together: true }));
  race(two, 300, id => (id ? 150 : 250));
  assert.ok(two[0].band < -5, `the strong one pulls: ${two[0].band.toFixed(1)} N`);
  near(two[0].band + two[1].band, 0, 1e-9, 'and the forces add up to 0');
  // 520 W and 150 W: 42.0 km/h together, 5.6 m apart; without it 48.3 and 30.4.
  for (const together of [true, false]) {
    const V = 35 / 3.6;
    const rs = [rolling(100, V, 520), rolling(100 - BIKE_LEN - 0.5, V, 150)].map(r => Object.assign(r, { together }));
    race(rs, 300, id => (id ? 150 : 520));
    if (!together) { assert.ok(rs[0].d - rs[1].d > 1000); continue; }
    rs.forEach(r => near(r.v * 3.6, 42.0, 0.3));
    assert.ok(rs[0].d - rs[1].d < 7 && rs[0].band < 0 && rs[1].band > 0, `${(rs[0].d - rs[1].d).toFixed(1)} m apart, the strong one pulls`);
  }
  // Four at 200 W; the third stops for a minute, then pedals again.
  const four = roll(4, { together: true });
  let far = 0, back = null, hardest = 0;
  race(four, 300, (id, t) => (id === 2 && t >= 60 && t < 120 ? 0 : 200), {
    act: t => {
      const last = Math.min(...four.filter((_, i) => i !== 2).map(r => r.d));
      if (t < 120) far = last - four[2].d;
      if (t > 120 && back === null && four[2].d > last - 10) back = t;
      hardest = Math.max(hardest, ...four.map(r => Math.abs(r.band)));
    },
  });
  assert.ok(far > 150, `let go: ${far.toFixed(0)} m behind`);
  assert.ok(back !== null && back < 220, `and brought back once pedalling: at ${back?.toFixed(0)} s`);
  assert.ok(hardest <= most + 1e-9, `never harder than A: ${hardest.toFixed(1)} N`);
  // One weaker in a group of eight, the others bunched inside the slack:
  // held at its edge, where the group eases a little for him.
  const eight = roll(8, { together: true });
  race(eight, 600, id => (id === 7 ? 120 : 200));
  const behind = Math.min(...eight.slice(0, 7).map(r => r.d)) - eight[7].d;
  assert.ok(behind < 11, `held ${behind.toFixed(1)} m behind`);
  assert.ok(eight.slice(0, 7).every(r => r.band < 0 && r.band > -2) && eight[7].band > 0, 'the group eases a little');
});

// The same random numbers every time.
const seeded = (x = 7) => () => ((x = (x * 16807) % 2147483647) / 2147483647);
// My rider as the company sees it, with the watts I pedal now, as the
// session gives them.
const mine = (r, power) => ({ id: 'me', d: r.d, v: r.v, power, wind: r.wind, ftp: r.ftp });

test('the company rides round me as I ride round others: a group of a fixed level comes past, in a line', () => {
  const me = Object.assign(rolling(200, 9, 150), { ftp: 250, kg: 72 });
  const company = new Company(['A', 'B', 'C'], { ftp: 250, kg: 72, even: false, wkg: 4, random: seeded(3) });
  company.bots.forEach((b, i) => Object.assign(b.ride, { d: 150 - i * 2.2, v: 11, power: 288 }));
  let slowest = Infinity;
  for (let t = 0; t < 60; t += 0.1) {
    const seen = company.seen();
    company.step(0.1, { effort: 0.6, me: mine(me, 150) });
    me.step(0.1, { power: 150, grade: 0, others: seen });
    for (const b of company.bots) if (b.ride.d < me.d - 3 && b.ride.d > me.d - 10) slowest = Math.min(slowest, b.ride.v);
  }
  const at = company.seen().map(o => o.d - me.d).sort((a, b) => b - a);
  assert.ok(slowest > speedAt(0.94 * 288, 0, 72) - 0.05, `none slows coming up to me: ${(slowest * 3.6).toFixed(1)} km/h`);
  assert.ok(at.every(d => d > 20), `all past ${at.map(Math.round)}`);
  assert.ok(at[0] - at[1] > BIKE_LEN && at[1] - at[2] > BIKE_LEN && at[0] - at[2] < 6, `and still in a line, on each other's wheels ${at.map(d => d.toFixed(1))}`);
});

test('kept together with company: who stops pedalling is let go by the company too', () => {
  // Three of the company like me at 200 W; I stop after a minute. They let
  // me go as I let them go, and ride on as they would without the band.
  const ride = (together, me = new Ride({ ftp: 250, kg: 75, together, d: grid(0, 3) })) => {
    const company = new Company(['A', 'B', 'C'], { ftp: 250, kg: 75, even: false, random: seeded(3) });
    for (let t = 0; t < 120; t += 0.1) {
      const power = t < 60 ? 200 : 0;
      const seen = company.seen();
      company.step(0.1, { effort: 0.8, together, me: mine(me, power) });
      me.step(0.1, { power, grade: 0, others: seen });
    }
    return { me, bots: company.bots.map(b => b.ride) };
  };
  const kept = ride(true), free = ride(false);
  assert.ok([kept.me, ...kept.bots].every(r => r.band === 0), `no band pulls: ${kept.bots.map(b => b.band.toFixed(0))}`);
  kept.bots.forEach((b, i) => near(b.v, free.bots[i].v, 0.05, 'as fast as without it'));
  assert.ok(kept.bots.every(b => b.d - kept.me.d > 150), `away: ${kept.bots.map(b => (b.d - kept.me.d).toFixed(0))} m`);
});

test('the company sees each other where they are, and rides half a metre apart, not beside', () => {
  const company = new Company(['A', 'B', 'C'], { ftp: 250, kg: 72, even: false, wkg: 4, random: seeded(3) });
  company.bots.forEach((b, i) => Object.assign(b.ride, { d: 100 - i * 2.2, v: 11, power: 288 }));
  for (let t = 0; t < 60; t += 0.1) company.step(0.1, { effort: 0.6, me: { id: 'me', d: 1e5, v: 11, power: 300, wind: 300, ftp: 250 } });
  const at = company.seen().map(o => o.d).sort((a, b) => b - a);
  for (let i = 1; i < at.length; i++) near(at[i - 1] - at[i] - BIKE_LEN, 0.5, 0.15, `wheel gap ${i}`);
});

test('each of the company rides the slope where it is, not mine', () => {
  // One bot at the foot of a 6% climb, one on the flat 2 km back; I am far away.
  const c = new Company(['A', 'B'], { ftp: 250, kg: 72, even: false, wkg: 3, random: () => 0.5 });
  c.bots.forEach((b, i) => Object.assign(b.ride, { d: 2000 - i * 2000, v: 5, power: 216 }));
  for (let t = 0; t < 120; t += 0.1) c.step(0.1, { effort: 0.6, me: { id: 'me', d: 1e5, v: 0 }, road: d => ({ grade: d >= 2000 ? 0.06 : 0, crr: CRR }) });
  const [up, flat] = c.bots.map(b => b.ride);
  near(up.v, speedAt(216, 0.06, 72), 0.05, 'up the climb');
  near(flat.v, speedAt(216, 0, 72), 0.05, 'and on the flat');
});

test('the company: a letter each, at random, none with mine', () => {
  const names = Object.keys(RIDERS);
  assert.equal(new Set(names.map(r => r[0])).size, names.length, 'every first letter once');
  const random = seeded(3);
  const rides = Array.from({ length: 20 }, () => pickRiders(4, { mine: 'Jaap', random }));
  assert.ok(rides.every(r => r.length === 4 && new Set(r).size === 4 && !r.some(n => n[0] === 'J')));
  assert.ok(new Set(rides.map(r => r.join())).size > 15, 'not the same company every time');
  assert.ok(new Set(rides.flat()).size === names.length - 1, 'everyone comes along some time');
  assert.equal(pickRiders(2, { mine: '' }).length, 2);
  assert.ok(pickRiders(MOST, { mine: 'Jaap', random }).length === MOST && names.length - 1 >= MOST, 'as many as may come along');
});

// As many as may come along, like me, ride with me as I ride on at the
// front: from the start ahead of me, after two minutes in a line behind,
// at most beside me (2 m ahead), the last of nine within 20 m.
// Dragged up a mountain on the profile (Session.jump): its height was not climbed.
test('a ride put higher up the road has not climbed there', () => {
  const at = (k, ele) => [k, 200, 90, 140, 8, k * 8, 0, 0, ele];
  assert.equal(stats([at(0, 100), at(1, 101), at(2, 102), at(3, 700), at(4, 701)], 250).up, 3);
});

// Who pushes harder to get back to a group feels it at once: nothing but the weight is slow.
test('my watts count as the trainer says them, from the first moment', () => {
  const r = new Ride({ ftp: 250, kg: 75, d: 0 }), road = { grade: 0, others: [] };
  for (let t = 0; t < 120; t += 0.1) r.step(0.1, { power: 150, ...road });
  const v = r.v;
  r.step(0.1, { power: 450, ...road });
  assert.equal(r.power, 450);
  assert.ok(Math.abs((r.v - v) / 0.1 - 300 / v / (75 + BIKE_KG)) < 0.02, `${(r.v - v) / 0.1} m/s²`);
});

test('nine like me ride with me: in a line behind me, the last within 20 m', () => {
  for (const seed of [7, 8, 9]) {
    const back = [];
    withCompany(MOST, { watts: () => 200, secs: 900, seed, each: (t, { me, company }) => { if (t > 120) back.push(...company.seen().map(o => me.d - o.d)); } });
    assert.ok(Math.min(...back) > -2 && Math.max(...back) < 20, `seed ${seed}: ${Math.min(...back).toFixed(1)} to ${Math.max(...back).toFixed(1)} m back`);
  }
});

test('the company rides the workout as written, or my last minute', () => {
  assert.equal(companyEffort({ at: { p: 0.9, done: false }, avg: 1.2, secs: 300 }), 0.9, 'in a workout: its step');
  assert.equal(companyEffort({ at: { p: 0.45, done: true }, avg: 0.7, secs: 300 }), 0.7, 'after the workout: my pace');
  assert.equal(companyEffort({ avg: 0.7, secs: 10 }), 0.6, 'at the start, before there is a minute');
  assert.equal(companyEffort({ avg: 3, secs: 100 }), 1.2);
  // The first minute is soon followed: not the start from a standstill.
  let avg = null;
  [0.2, 0.6, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8].forEach((e, i) => { avg = lastMinute(avg, e, i + 1); });
  near(avg, 0.72, 0.001);
  for (let i = 10; i < 200; i++) avg = lastMinute(avg, 0.5, i + 1);
  near(avg, 0.5, 0.01, 'a minute on, only the last one counts');
  // Of the seconds in the wind, from the first I pedal.
  assert.deepEqual(likeYou({ avg: null, secs: 0 }, 0, 1), { avg: null, secs: 0 }, 'standing at the start: none');
  assert.deepEqual(likeYou({ avg: 0.8, secs: 90 }, 0.5, LIKE_SAVED + 0.01), { avg: 0.8, secs: 90 }, 'on a wheel: none');
  const wind = likeYou({ avg: 0.8, secs: 90 }, 0.5, LIKE_SAVED);
  assert.ok(wind.secs === 91 && Math.abs(wind.avg - 0.795) < 1e-9, 'in the wind: one more');
  // On a wheel 0.5 m ahead: at 35 km/h it saves me a third, up 10% next to nothing, so there each second counts.
  for (const [grade, counts] of [[0, false], [0.1, true]]) {
    const v = speedAt(200, grade, 75), w = rolling(100, v, 200), me = rolling(100 - BIKE_LEN - 0.5, v, 200);
    me.step(0.1, { power: 200, grade, others: [{ id: 0, d: w.d, v: w.v }] });
    assert.equal(likeYou({ avg: 0.8, secs: 90 }, 0.5, me.saved).secs === 91, counts, `${100 * grade}%: it saves ${(100 * me.saved).toFixed(0)}%`);
  }
});

test('after a soft minute I ride hard up a wall: past the company at once, and it comes after me, not at a walk', () => {
  // Six in no mood, in a line before me, up 15%: a minute at 90 W, then 260 W.
  let past = null, gap = 0;
  const slow = [];
  withCompany(6, { grade: 0.15, watts: t => (t < 60 ? 90 : 260), secs: 120, calm: true, at: { bots: [1, 2, 3, 4, 5, 6].map(i => ({ d: grid(0, 6) + i * 2.3 })) }, each: (t, { me, company }) => {
    const all = company.seen();
    if (t > 60 && past === null && all.every(o => o.d < me.d)) past = t - 60;
    if (past === null) return;
    if (t - 60 > past + 5) slow.push(...all.map(o => o.v));
    gap = me.d - Math.max(...all.map(o => o.d));
  } });
  assert.ok(past !== null && past < 25, `past all six in ${past} s`);
  assert.ok(Math.min(...slow) > 1.5, `behind me no slower than ${(3.6 * Math.min(...slow)).toFixed(1)} km/h`);
  assert.ok(gap < 25, `a minute on the first of them is ${gap.toFixed(0)} m behind`);
});

// The start: rows of two behind the line, the company before me, and nobody
// past it. The line of a lap that runs on into its own start is at 0 m, with
// the end of the lap behind it; of another road 150 m along it, or a tenth of
// a short one, so that there our own road lies behind the last of sixteen too.
test('all start behind the line, in rows of two', () => {
  const c = new Company(Object.keys(RIDERS).slice(0, 9), { start: 150 });
  assert.deepEqual(c.seen().map(o => o.d), [145, 145, 142.5, 142.5, 140, 140, 137.5, 137.5, 135]);
  assert.equal(grid(150, 9), 135, 'I, beside the ninth');
  assert.equal(grid(0, 15), -22.5, 'the last of sixteen');
  // A round and a square with its start in the middle of a side, one that starts on a corner, out and back, a road, a short one.
  const walk = (name, pts, loop) => R.build(name, pts.map(([x, y]) => ({ lat: 52 + y / 111195, lon: 5 + x / (111195 * Math.cos((52 * Math.PI) / 180)), ele: 0 })), { loop, spurs: 0 });
  const ring = Array.from({ length: 73 }, (_, i) => [400 * Math.sin((i * Math.PI) / 36), 400 * Math.cos((i * Math.PI) / 36)]);
  const side = [[0, 0], [500, 0], [500, 1000], [-500, 1000], [-500, 0], [0, 0]], corner = [[0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]];
  assert.deepEqual([walk('round', ring, true), walk('side', side, true)].map(R.startOf), [0, 0]);
  assert.deepEqual([walk('corner', corner, true), walk('back', [[0, 0], [0, 2000], [0, 0]], true), walk('road', [[0, 0], [0, 2000]], false)].map(R.startOf), [150, 150, 150]);
  near(R.startOf(walk('short', [[0, 0], [0, 800]], false)), 80, 0.01);
  assert.equal(R.startOf(null), 0, 'the open road');
  // Before 0 m a loop has the end of its lap, a road its first metre.
  const lap = walk('side', side, true), road = walk('road', [[0, 0], [0, 2000]], false);
  near(R.place(lap, -5).x, lap.total - 5, 1e-6);
  near(R.at(lap, -5).lon, R.at(lap, 0).lon - (R.at(lap, 5).lon - R.at(lap, 0).lon), 2e-6);
  assert.equal(R.place(road, -5).x, 0);
});

// Alone with company, as the session rides it: the legs of a demo trainer
// (±6 W), the company like me (likeYou).
function withCompany(n, { grade = 0, watts, wkg = 0, line = 0, secs = 300, seed = 7, calm = false, even = false, at = {}, each = () => {} }) {
  const ftp = 265, kg = 72;
  const me = new Ride({ ftp, kg, even, d: grid(0, n) });
  const company = new Company(Object.keys(RIDERS).slice(0, n), { ftp, kg, even, wkg, line, random: calm ? () => 0.5 : seeded(seed) });
  Object.assign(me, at.me);
  company.bots.forEach((b, i) => Object.assign(b.ride, at.bots?.[i]));
  const noise = seeded(seed + 1);
  let like = at.like ?? { avg: null, secs: 0 }, p = watts(0);
  for (let t = 0; t < secs; t++) {
    p += (watts(t) - p) * 0.4;
    const power = Math.max(0, p + (noise() - 0.5) * 12);
    const effort = companyEffort(like);
    for (let k = 0; k < 10; k++) {
      const others = company.seen(); // where they are now, not a step on
      company.step(0.1, { effort, grade, me: mine(me, power) });
      me.step(0.1, { power, grade, others });
    }
    like = likeYou(like, power / ftp, me.saved);
    each(t + 1, { me, company, like });
  }
  return { me, company, like };
}

// Me at the front at 200 W, three bots like me in my wheel.
const leading = { me: { d: 120, v: 9.4, power: 200 }, bots: [0, 1, 2].map(i => ({ d: 117.8 - i * 2.2, v: 9.4, power: 140 })), like: { avg: 200 / 265, secs: 60 } };

test('the company comes past when I ride 10% easier at the front, and stays in my wheel while I ride on', () => {
  // Bots in no mood: one 5% up would come past too.
  const past = ease => {
    let when = null;
    withCompany(3, { watts: t => (t < 60 ? 200 : 200 * (1 - ease)), secs: 120, at: leading, calm: true,
      each: (t, { me, company }) => { if (when === null && company.seen().some(o => o.d > me.d)) when = t - 60; } });
    return when;
  };
  assert.equal(past(0), null, 'riding on: they stay behind me');
  const ten = past(0.1);
  assert.ok(ten !== null && ten < 20, `10% easier: one past in ${ten} s`);
});

test('the company in my wheel rides as a rider does: easing, not stopping, and no leaps from nothing to a dig', () => {
  // Seven minutes at 200 W from the start (34 km/h), three like me; once a
  // minute in, their watts each second. My wheel needs some 140 W.
  const seen = [[], [], []];
  withCompany(3, { watts: () => 200, secs: 420, each: (t, { company }) => { if (t > 60) company.bots.forEach((b, i) => seen[i].push(b.ride.power)); } });
  const least = Math.min(...seen.flat());
  const leap = Math.max(...seen.flatMap(w => w.slice(10).map((_, k) => Math.max(...w.slice(k, k + 11)) - Math.min(...w.slice(k, k + 11)))));
  assert.ok(least > 0.4 * 265, `never under 40% of FTP at 34 km/h: ${least.toFixed(0)} W`);
  assert.ok(leap < 0.6 * 265, `never more than 60% of FTP apart in 10 s: ${leap.toFixed(0)} W`);
});

test('"like you" counts only my seconds in the wind: sitting in their wheel neither slows nor speeds them', () => {
  // I have ridden a minute at 200 W in the wind; now five at the back of their
  // line (bots in no mood), holding the last wheel as a rider does: harder as
  // the gap grows and the wheel goes faster, ten times a second, with the
  // demo trainer's ±6 W. Then two at 230 W, which takes me past them into
  // the wind. Their aim in W: companyEffort of my FTP.
  const ftp = 265;
  const me = Object.assign(new Ride({ ftp, kg: 72, d: 123.4 }), { v: 9.4, power: 142 });
  const company = new Company(['A', 'B', 'C'], { ftp, kg: 72, even: false, random: () => 0.5 });
  company.bots.forEach((b, i) => Object.assign(b.ride, { d: 130 - i * 2.2, v: 9.4 }));
  const noise = seeded(8);
  let like = { avg: 200 / 265, secs: 60 }, sheltered = 0, aim = 0;
  for (let t = 0; t < 420; t++) {
    const effort = companyEffort(like), n = (noise() - 0.5) * 12;
    let sum = 0;
    for (let k = 0; k < 10; k++) {
      const others = company.seen(), last = others.reduce((a, o) => (o.d < a.d ? o : a));
      const power = t < 300 ? Math.max(0, 142 + 30 * (last.d - BIKE_LEN - me.d - 0.45) + 300 * (last.v - me.v) + n) : 230 + n;
      sum += power;
      company.step(0.1, { effort, me: mine(me, power) });
      me.step(0.1, { power, grade: 0, others });
    }
    like = likeYou(like, sum / 10 / ftp, me.saved);
    if (t < 300 && me.saved > LIKE_SAVED + 0.1 && company.seen().every(o => o.d > me.d)) sheltered++;
    if (t === 299) aim = companyEffort(like) * ftp;
  }
  near(aim, 200, 2, `${sheltered} of 300 s at the back of their line: their aim is still my 200 W in the wind`);
  assert.ok(sheltered >= 290, `sheltered at the back of their line ${sheltered} of 300 s`);
  const after = companyEffort(like) * ftp;
  assert.ok(after > 220, `two minutes at 230 W, past them: their aim follows, ${after.toFixed(0)} W`);
  assert.ok(company.seen().every(o => Math.abs(o.d - me.d) < 30), 'and we ride together');
});

test('company of a fixed level rides its own pace: hang on, or be dropped', () => {
  const kept = withCompany(2, { wkg: 3, watts: () => 3 * 72, secs: 600 });
  const gaps = kept.company.seen().map(o => o.d - kept.me.d);
  assert.ok(gaps.every(g => Math.abs(g) < 20), `at their level: in the group ${gaps.map(Math.round)}`);
  const dropped = withCompany(2, { wkg: 3.5, watts: () => 2.5 * 72, secs: 600 });
  const away = dropped.company.seen().map(o => o.d - dropped.me.d);
  assert.ok(away.every(g => g > 300), `a whole W/kg below: dropped, and they do not wait ${away.map(Math.round)}`);
  const slow = withCompany(2, { wkg: 2, watts: () => 3 * 72, secs: 600 });
  assert.ok(slow.company.seen().every(o => slow.me.d - o.d > 300), 'above them: away, and they do not chase');
  // 5 W/kg with an FTP of 120 W at 75 kg: 375 W, more than three times my FTP.
  for (const wkg of [4.5, 5]) {
    const strong = new Company(['A', 'B'], { ftp: 120, kg: 75, even: false, wkg, random: seeded(5) });
    for (let i = 0; i < 600; i++) strong.step(0.1, { effort: 0.6, me: { id: 'me', d: 0, v: 0, power: 0, ftp: 120 } });
    const front = strong.seen().sort((a, b) => b.d - a.d)[0];
    near(front.power / (wkg * 75), 1, 0.07, `${wkg} W/kg as chosen in the wind, whatever my FTP`);
  }
});

// In a race: who rides 420 W for a minute out of a group at 200 W has them on
// the wheel after it, who come no further than a chase without one; up a
// climb of 10% their legs run out and they let go; and each time as strong as
// the pace they ride, so that a race against 2.5 W/kg is one too.
test('in a race the company answers an attack, as long as its legs last', () => {
  const attack = (over, secs, x) => {
    const gaps = {};
    withCompany(5, { ...x, watts: t => (t < 180 ? 200 : over), secs: 180 + secs, each: (t, { me, company }) => { gaps[t - 180] = company.seen().map(o => me.d - o.d); } });
    return gaps;
  };
  const near = gaps => gaps.filter(g => g < 15).length;
  const flat = attack(420, 60, { line: 1e5 })[60], ride = attack(420, 60)[60];
  assert.ok(near(flat) >= 3, `a race: on my wheel after a minute ${flat.map(Math.round)}`);
  assert.equal(near(ride), 0, `no race: ${ride.map(Math.round)}`);
  const climb = attack(400, 240, { line: 1e5, grade: 0.1 });
  assert.ok(near(climb[60]) >= 3, `a minute up a climb: ${climb[60].map(Math.round)}`);
  assert.ok(climb[240].every(g => g > 30), `four minutes up it: ${climb[240].map(Math.round)}`);
  const slow = attack(300, 40, { line: 1e5, wkg: 2.5 });
  assert.ok(near(slow[40]) >= 2, `at 2.5 W/kg, 40 s at 300 W: ${slow[40].map(Math.round)}`);
});

// To the line: at a steady 200 W all of them come past in the last metres,
// and none beats a sprint of 700 W; without a line nobody sprints.
test('in a race the company sprints for the line, and never for the one it starts behind', () => {
  const race = (watts, line) => {
    let first = 0, most = 0;
    withCompany(5, { watts: t => (t > 340 ? watts : 200), secs: 380, line, each: (t, { me, company }) => {
      if (me.d < 3500 && company.seen().every(o => o.d < 3500)) return;
      if (!first) first = 1 + company.seen().filter(o => o.d > me.d).length;
      most = Math.max(most, ...company.bots.map(b => b.ride.power));
    } });
    return [first, most];
  };
  const [steady, sprint] = [race(200, 3500), race(700, 3500)];
  assert.ok(steady[0] > 3 && steady[1] > 450, `at 200 W to the line: ${steady}`);
  assert.equal(sprint[0], 1, 'at 700 W: first');
  assert.ok(race(200, 0)[1] < 350, 'no line, no sprint');
  let most = 0;
  withCompany(4, { watts: () => 200, secs: 10, calm: true, each: (t, { company }) => { most = Math.max(most, ...company.bots.map(b => b.ride.power)); } });
  assert.ok(most < 200, `from the start, without a race: ${most.toFixed(0)} W`);
});

test('on the FTP % level: 80% of 160 W and of 320 W ride side by side', () => {
  const rs = [new Ride({ ftp: 320, kg: 80, even: true, d: 2 }), new Ride({ ftp: 160, kg: 58, even: true })];
  race(rs, 300, id => (id ? 128 : 256), { grade: 0.04 });
  assert.ok(Math.abs(rs[0].d - rs[1].d) < 5);
});

test('real watts and kilos: up the Alpe the light climber goes faster; on the FTP % level, as fast', () => {
  for (const even of [false, true]) {
    const rs = [new Ride({ ftp: 261, kg: 58, even, d: 2 }), new Ride({ ftp: 231, kg: 110, even })];
    race(rs, 300, id => 0.95 * rs[id].ftp, { grade: 0.08 });
    const gap = rs[0].d - rs[1].d;
    assert.ok(even ? Math.abs(gap - 2) < 3 : gap > 400, `${even}: ${gap.toFixed(0)} m`);
  }
  // Company alone rides as I do: at my effort, as fast as I go.
  const me = new Ride({ ftp: 261, kg: 58, d: grid(0, 1) });
  const company = new Company(['M'], { ftp: 261, kg: 58, even: false, random: seeded() });
  for (let t = 0; t < 300; t += 0.1) {
    company.step(0.1, { effort: 0.9, grade: 0.08, me: mine(me, 0.9 * 261) });
    me.step(0.1, { power: 0.9 * 261, grade: 0.08, others: company.seen() });
  }
  assert.ok(Math.abs(company.seen()[0].d - me.d) < 25, `${(company.seen()[0].d - me.d).toFixed(0)} m apart`);
});

test('a workout gives each rider their own watts', () => {
  const w = W.WORKOUTS.find(x => x.id === 'sweet');
  assert.ok(W.WORKOUTS.every(W.valid));
  const t = W.startOf(w, 1) + 60;
  const a = W.at(w, t);
  assert.equal(a.i, 1);
  assert.equal(a.left, 540);
  assert.equal(W.watts(260, a.p), 234);
  assert.equal(W.watts(180, a.p, { level: 0.95, adj: 0.9 }), Math.round(180 * 0.9 * 0.95 * 0.9));
  assert.ok(W.at(w, W.length(w) + 5).done);
  // Above FTP the best minute of a ramp counts, from 100% to fully at 120%.
  assert.equal(W.watts(250, 0.9, { map: 400 }), 225, 'under FTP: the FTP');
  assert.equal(W.watts(250, 1.1, { map: 400 }), 303, 'half way');
  assert.equal(W.watts(250, 1.25, { map: 400 }), 375, '125% of 0.75 × 400 W');
  assert.equal(W.watts(250, 1.25), 313, 'without a ramp, the FTP');
  // A best minute that does not fit the FTP is of another time: not used.
  assert.deepEqual([1, 1.05, 1.1, 1.15, 1.2].map(p => W.watts(300, p, { map: 300 })), [300, 315, 330, 345, 360], 'too low: a step above FTP stays above it');
  assert.equal(W.watts(220, 1.2, { map: 400 }), 264, 'too high, from fitter days');
  assert.ok(W.fits(250, 400) && W.fits(300, 360) && !W.fits(300, 300) && !W.fits(200, 90));
  assert.equal(W.watts(200, 2.96), 592, 'the last stair of the ramp');
  near(W.at(w, 240).p, 0.585, 0.001, 'half of the warm-up');
  assert.deepEqual([0.5, 0.7, 0.9, 1, 1.2, 1.3, 1.6].map(p => W.zone(p)), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(W.elapsed({ pos: 10, at: 1000, run: true }, 6000), 15);
  assert.equal(W.elapsed({ pos: 10, at: 1000, run: false }, 6000), 10);
});

// Zones and targets agree: the bounds of the zones in watts are the watts of
// their shares, so above FTP they lean on MAP as a step's target does.
test('the zone of watts ridden: a step ridden on target is in the zone of its colour, with MAP too', () => {
  // FTP 265 W and a best minute of 400 W: VO2max at 115% is 335 W, zone 5 as its bar.
  assert.equal(W.watts(265, 1.15, { map: 400 }), 335);
  assert.equal(W.zone(1.15), 5);
  assert.equal(W.zoneOf(335, 265, 400), 5);
  assert.equal(W.zoneOf(335, 265), 6, 'of the FTP alone, 126% is anaerobic');
  for (const w of [100, 140, 190, 230, 270, 310, 380, 500]) assert.equal(W.zoneOf(w, 250), W.zone(w / 250), `without MAP, of the FTP: ${w} W`);
  // Each share between two hundredths, on its target, with MAPs that fit
  // (above and below the FTP) and that do not.
  for (const map of [0, 300, 333, 360, 400, 420, 500]) {
    for (let i = 30; i < 200; i++) {
      const p = (i + 0.5) / 100;
      assert.equal(W.zoneOf(W.watts(265, p, { map }), 265, map), W.zone(p), `${p} with MAP ${map}`);
    }
  }
});

test('a workout in blocks, and back', () => {
  for (const w of W.WORKOUTS) assert.deepEqual(W.expand(W.blocksOf(w.steps)), w.steps, w.id);
  const b = W.blocksOf(W.WORKOUTS.find(w => w.id === 'vo2').steps);
  assert.deepEqual(b.map(x => [x.n, x.steps.length]), [[1, 1], [4, 2], [1, 1], [1, 1]], 'warm-up, 4 × on and off, the last one on, cool-down');
  assert.equal(W.load({ steps: [{ s: 3600, p: 1 }] }), 100);
  assert.equal(W.load({ steps: [{ s: 3600, p: [0.5, 0.5] }] }), 25);
  // A step from a file with words made shorter than where they come: they
  // stay out of the workout, and in the block for when it grows again.
  const block = { n: 2, steps: [{ s: 240, p: 0.9, say: [[10, 'Rustig ademen'], [300, 'Halverwege']] }] };
  assert.deepEqual(W.expand([block]), [{ s: 240, p: 0.9, say: [[10, 'Rustig ademen']] }, { s: 240, p: 0.9, say: [[10, 'Rustig ademen']] }]);
  assert.ok(W.valid({ steps: W.expand([block]) }));
  assert.equal(block.steps[0].say.length, 2);
  block.steps[0].say.shift();
  assert.deepEqual(W.expand([block])[0], { s: 240, p: 0.9 }, 'no words left: none at all');
});

test('on the bike in a workout: what comes next, how long still, which interval', () => {
  const vo2 = W.WORKOUTS.find(x => x.id === 'vo2');
  const t = W.startOf(vo2, 1) + 100;
  assert.deepEqual(W.nextStep(vo2, t), { i: 2, step: { s: 180, p: 0.45 }, in: 80 });
  assert.equal(W.nextStep(vo2, W.length(vo2) - 10), null, 'the last step');
  assert.equal(W.nextStep(vo2, W.length(vo2) + 10), null, 'done');
  assert.equal(W.remaining(vo2, t), W.length(vo2) - t);
  assert.equal(W.remaining(vo2, W.length(vo2) + 10), 0);
  const count = id => W.intervals(W.WORKOUTS.find(x => x.id === id)).length;
  assert.deepEqual(['easy', 'sweet', 'threshold', 'overunder', 'vo2', 'short', 'cadence', 'ramp'].map(count), [0, 3, 4, 3, 5, 20, 5, 0],
    'a steady ride and a ramp test have nothing to count; over and under in a row is one');
  assert.deepEqual(W.intervalOf(vo2, 0), { n: 0, of: 5, on: false, first: 0 }, 'the warm-up');
  assert.deepEqual(W.intervalOf(vo2, 3), { n: 2, of: 5, on: true, first: 3 });
  assert.deepEqual(W.intervalOf(vo2, 4), { n: 2, of: 5, on: false, first: 4 }, 'the rest after the second');
  assert.deepEqual(W.intervalOf(vo2, vo2.steps.length - 1), { n: 5, of: 5, on: false, first: vo2.steps.length - 1 }, 'cooling down');
  // Over and under: one interval of six steps, averaged from its first.
  const ou = W.WORKOUTS.find(x => x.id === 'overunder');
  assert.deepEqual([1, 2, 6].map(i => W.intervalOf(ou, i)), [1, 2, 6].map(() => ({ n: 1, of: 3, on: true, first: 1 })));
  assert.deepEqual(W.intervalOf(ou, 7), { n: 1, of: 3, on: false, first: 7 }, 'the rest after it');
  assert.deepEqual(W.intervalOf(ou, 9), { n: 2, of: 3, on: true, first: 8 });
  // A workout of one's own in ramps only, or two steps alike: nothing to count.
  assert.deepEqual(W.intervals({ steps: [{ s: 60, p: [0.5, 1] }, { s: 60, p: [1, 0.5] }] }), []);
  assert.deepEqual(W.intervals({ steps: [{ s: 60, p: 0.7 }, { s: 60, p: 0.72 }, { s: 60, p: 0.7 }] }), []);
});

test('the line of what was ridden over the workout, and the average of the step', () => {
  const tr = new W.Trace(5);
  for (let t = 0; t < 20; t++) tr.add(t, t < 10 ? 100 : 200);
  assert.deepEqual(tr.runs(), [[[2.5, 100], [7.5, 100], [12.5, 200], [17.5, 200]]]);
  // A step skipped: a gap in the line. Back: what lay ahead goes.
  for (let t = 40; t < 45; t++) tr.add(t, 300);
  assert.deepEqual(tr.runs().map(r => r.length), [4, 1]);
  for (let t = 15; t < 20; t++) tr.add(t, 150);
  assert.deepEqual(tr.runs(), [[[2.5, 100], [7.5, 100], [12.5, 200], [17.5, 150]]]);
  // The clock put right by a little is no step back.
  tr.add(20.2, 180);
  tr.add(19.9, 180);
  assert.deepEqual(tr.runs()[0].at(-1), [22.5, 180]);
  // Paused and pedalling on: the same slice.
  for (let i = 0; i < 4; i++) tr.add(21, 120);
  assert.deepEqual(tr.runs()[0].at(-1), [22.5, 140]);
  // A share of FTP stays a share: nothing rounded away.
  const sh = new W.Trace(5);
  sh.add(0, 0.9);
  assert.deepEqual(sh.runs(), [[[2.5, 0.9]]]);

  const rec = new Recorder({ ftp: 200 });
  assert.deepEqual(rec.current(), { secs: 0, watts: 0 });
  for (let i = 0; i < 30; i++) rec.add({ power: 100 });
  rec.lap();
  for (let i = 0; i < 20; i++) rec.add({ power: i < 10 ? 250 : 270 });
  assert.deepEqual(rec.current(), { secs: 20, watts: 260 }, 'the step under way, not the one before');
  rec.lap();
  for (let i = 0; i < 10; i++) rec.add({ power: 290 });
  assert.deepEqual(rec.current(30), { secs: 30, watts: 270 }, 'over and under: from the interval\'s first step');
  assert.deepEqual(rec.current(), { secs: 10, watts: 290 });
});

test('the time of a step: typed, and one up and down again', () => {
  assert.deepEqual(['', '0', '5', '90', '330', '1000', '3:305'].map(W.typedTime), ['', '', '0:05', '0:90', '3:30', '10:00', '33:05']);
  assert.deepEqual(['0:90', '3:30', '130:00'].map(W.fromMmss), [90, 210, 7800]);
  assert.equal(W.mmss(7800), '130:00');
  for (let s = 5; s < 14400; s = W.nextTime(s, 1)) assert.equal(W.nextTime(W.nextTime(s, 1), -1), s, `${s} s`);
});

test('how close to a target', () => {
  const st = (...a) => { const j = W.judge(...a); return j.state + j.way; };
  assert.deepEqual([140, 150, 165, 175, 200].map(v => st(v, 160, W.powerMargin(160))), ['far1', 'near1', 'good0', 'near-1', 'far-1']);
  assert.deepEqual([150, 160, 163, 170].map(v => st(v, 160, 5, { ceiling: true })), ['good0', 'good0', 'near-1', 'far-1']);
  assert.equal(W.powerMargin(100), 8);
});

test('the heart rate ceiling eases the watts and gives them back', () => {
  const g = new W.HrGuard();
  for (let i = 0; i < 60; i++) g.tick(170, 160);
  near(g.x, 0.82, 0.001);
  for (let i = 0; i < 400; i++) g.tick(150, 160);
  assert.equal(g.x, 1);
  for (let i = 0; i < 60; i++) g.tick(0, 160);
  assert.equal(g.x, 1, 'no strap, no change');
});

test('the FTP until it is known: a level, allometric in the weight', () => {
  assert.deepEqual([58, 75, 110].map(kg => W.ftpFor('some', kg)), [150, 175, 225], '2.4 W/kg at 75 kg, × (kg/75)^(2/3), to 25 W');
  assert.equal(W.ftpFor('race', 75), 300);
  assert.equal(W.ftpFor('?', 75), 175, 'an unknown level is now and then');
  // To 25 W, for every level and weight: what is ridden by (ERG) tells the
  // weight no finer, as 71 to 79 kg are all 175 W now and then.
  for (const [level] of W.LEVELS) for (let kg = 35; kg <= 160; kg++) assert.equal(W.ftpFor(level, kg) % 25, 0, `${level} ${kg} kg`);
  assert.deepEqual(new Set([71, 73, 76, 79].map(kg => W.ftpFor('some', kg))), new Set([175]));
  assert.equal(W.rampFtp(347), 260);
});

test('the ramp test goes on until you stop, and counts only as ridden', () => {
  const ramp = W.WORKOUTS.find(x => x.id === 'ramp');
  assert.deepEqual(W.stairsOf(ramp), { from: 1, n: 42 });
  assert.equal(ramp.steps[42].p, 2.96, 'no end at 164%: on to 296%');
  assert.ok(W.isTest(ramp) && W.valid(ramp));
  const a = W.startOf(ramp, 1);
  const b = W.afterStairs(ramp);
  assert.equal(b, 300 + 42 * 60);
  assert.equal(W.testJump(ramp, a + 600, b), 'end', 'from the stairs to the cool-down: you could not go on');
  assert.equal(W.testJump(ramp, 30, a), 'skip', 'past the warm-up');
  assert.equal(W.testJump(ramp, a + 60, a + 240), 'skip', 'over stairs');
  assert.equal(W.testJump(ramp, 30, b), 'skip', 'from the warm-up straight to the end');
  assert.equal(W.testJump(ramp, a + 240, a + 60), null, 'back is no skip');
  // An own version keeps its result while its stairs stay; changed, it is no test.
  const own = { name: 'x', test: true, steps: [{ s: 600, p: [0.4, 0.6] }, ...ramp.steps.slice(1)] };
  assert.ok(W.isTest(own));
  assert.ok(W.isTest({ steps: W.expand(W.blocksOf(own.steps)) }), 'through the editor and back');
  const changed = structuredClone(own);
  changed.steps[5].p = 0.8;
  assert.ok(!W.isTest(changed));
  assert.ok(!W.isTest(W.WORKOUTS.find(x => x.id === 'sweet')));
});

// One length of a ramp test, in the list and on the bike: as long as it
// lasts for the FTP it is ridden by, until the minute before is that FTP's
// best minute; past that it is up to you. The list said 25 minutes, the
// bike 51:57, all 42 stairs.
test('a ramp test lasts as long as it does at its FTP, and past that until you stop', () => {
  const ramp = W.WORKOUTS.find(x => x.id === 'ramp');
  const cool = W.length(ramp) - W.afterStairs(ramp);
  const end = W.remaining(ramp, 0) - cool; // where the stairs end at the FTP
  let sum = 0;
  for (let t = Math.round(end) - 60; t < Math.round(end); t++) sum += W.at(ramp, t).p;
  assert.ok(Math.abs(W.rampFtp(1000 * sum / 60) - 1000) <= 2, `the minute before is the best minute of the FTP: ${sum / 60}`);
  assert.equal(W.at(ramp, end).i, 15, 'in the 15th stair');
  assert.equal(Math.round(W.remaining(ramp, 0) / 60), 25, 'some 25 minutes, warm-up and cool-down with it');
  assert.equal(Math.round(W.remaining(ramp, 3)), 1490);
  assert.equal(W.remaining(ramp, end + 1), null, 'stronger than the FTP: as long as you can');
  assert.equal(W.remaining(ramp, W.afterStairs(ramp) + 10), cool - 10, 'the cool-down');
  // An own version of ten stairs ends at its last.
  const ten = { steps: [...ramp.steps.slice(0, 11), ramp.steps.at(-1)] };
  assert.ok(W.isTest(ten));
  assert.equal(W.remaining(ten, 0), W.length(ten));
  const sweet = W.WORKOUTS.find(x => x.id === 'sweet');
  assert.equal(W.remaining(sweet, 100), W.length(sweet) - 100);
});

test('a ramp test counts only as ridden: skips, an undo, a stall, level, heart rate, too short, the top', () => {
  const ramp = W.WORKOUTS.find(x => x.id === 'ramp');
  const a = W.startOf(ramp, 1); // the first stair
  // The clock as the server keeps it, after a countdown of 3 s, watched once a
  // second; seek sets it by hand, a stall is a phone that did not tick.
  const watch = (o = {}, pos = 0) => {
    const c = { pos, at: 3000, run: true };
    let now = 0;
    const w = new W.RampWatch(ramp, c, now, o);
    return {
      w, c,
      ride(n, x) { let deep = false; for (let i = 0; i < n; i++) { now += 1000; deep = w.tick(c, now, x); } return deep; },
      seek(to) { Object.assign(c, { pos: to, at: now }); },
      pause(run = false) { Object.assign(c, { pos: W.elapsed(c, now), at: now, run }); },
      stall(n) { now += n * 1000; },
      get t() { return W.elapsed(c, now); },
    };
  };
  let r = watch();
  r.ride(3 + a + 10 * 60);
  assert.equal(r.w.off, '', 'warm-up and ten stairs');
  assert.equal(r.w.high, 11);
  r = watch();
  assert.equal(r.ride(3 + a + 3 * 60 - 1), false, 'on the third stair an end is too soon');
  assert.equal(r.ride(1), true, 'from the fourth it counts');
  r = watch();
  r.ride(3 + a + 2 * 60 + 20);
  r.seek(W.afterStairs(ramp)); // 'I cannot go on' on the third stair
  r.ride(30);
  assert.equal(r.w.off, 'short');
  r = watch();
  r.ride(3 + 240); // and stopped
  assert.equal(r.w.off, 'short', 'the warm-up is no test');
  // Skipped and taken back within the undo's seconds: ridden after all.
  r = watch();
  r.ride(3 + 30);
  r.seek(a);
  r.ride(4);
  r.seek(30 + 4);
  r.ride(a + 5 * 60);
  assert.equal(r.w.off, '', 'an undo puts a skip right');
  // Two skips, and only the second taken back.
  r = watch();
  r.ride(3 + a + 2 * 60 + 10);
  const first = r.t;
  r.seek(a + 3 * 60);
  r.ride(10);
  const second = r.t;
  r.seek(a + 4 * 60);
  r.ride(3);
  r.seek(second + 3);
  r.ride(5 * 60);
  assert.equal(r.w.off, 'skip', `the rest of the third stair from ${first} s is still skipped`);
  // A phone that stalls and catches up skipped nothing; nor did a pause.
  r = watch();
  r.ride(3 + 100);
  r.stall(40);
  r.ride(a);
  r.stall(25);
  r.ride(1);
  r.pause();
  r.ride(120);
  r.pause(true); // and on again
  r.ride(5 * 60);
  assert.equal(r.w.off, '', 'a stall in the warm-up and on the stairs, and a pause');
  // But a skip in a stall is a skip.
  r = watch();
  r.ride(3 + a + 60);
  r.stall(20);
  r.seek(a + 5 * 60);
  r.ride(5 * 60);
  assert.equal(r.w.off, 'skip');
  // The level, on the stairs only, and a heart rate ceiling that held the watts back.
  r = watch();
  r.ride(3 + a - 1, { level: 0.9 });
  r.ride(5 * 60);
  assert.equal(r.w.off, '', 'a lighter warm-up is fine');
  r.ride(1, { level: 1.05 });
  assert.equal(r.w.off, 'level');
  r = watch();
  r.ride(3 + a + 5 * 60);
  r.ride(1, { guard: 0.97 });
  assert.equal(r.w.off, 'hr');
  // Who comes in past the first stairs missed them; back after a reload, not.
  assert.equal(watch({}, a + 100).w.off, 'skip');
  r = watch({ joined: false }, a + 8 * 60 + 10);
  assert.equal(r.w.high, 9);
  r.ride(60);
  assert.equal(r.w.off, '');
  // To the top as the clock ran: the FTP is at least that. Ended, not.
  r = watch();
  r.ride(3 + W.afterStairs(ramp) + 5);
  assert.ok(r.w.top && r.w.off === '');
  r = watch();
  r.ride(3 + a + 600);
  r.seek(W.afterStairs(ramp));
  r.ride(30);
  assert.ok(!r.w.top && r.w.off === '');
});

test('the heart: a maximum from the age, the zones, and a power meter matched', () => {
  assert.deepEqual([20, 40, 65].map(W.tanaka), [194, 180, 163]);
  assert.deepEqual([100, 120, 140, 150, 170].map(b => W.hrZone(b, { max: 180 })), [1, 2, 3, 4, 5]);
  assert.deepEqual([120, 135, 150, 157, 168].map(b => W.hrZone(b, { max: 180, lthr: 165 })), [1, 2, 3, 4, 5], 'of the threshold (Friel)');
  assert.deepEqual([119, 120, 139, 140, 170].map(b => W.hrZone(b, { max: 180, lthr: 165, own: [120, 130, 140, 150] })), [1, 2, 3, 4, 5], 'the rider’s own');
  const own = [50, 70, 85, 100, 115, 160];
  assert.deepEqual([125, 126, 250, 251, 288, 410].map(w => W.zoneOf(w, 250, 400, own)), [1, 2, 4, 5, 6, 7], 'of the FTP, without MAP');
  assert.deepEqual([0.5, 0.51, 1, 1.01, 1.7].map(p => W.zone(p, own)), [1, 2, 4, 5, 7]);
  // The meter reads 12 W more than the trainer: the trainer is told 12 W less.
  const m = new W.PowerMatch();
  for (let i = 0; i < 30; i++) m.tick(212 + (i % 3) - 1, 200);
  near(m.off, 12, 0.5);
  assert.equal(m.target(250), 238);
  m.tick(0, 200);
  near(m.off, 12, 0.5, 'not while freewheeling');
  const wild = new W.PowerMatch();
  for (let i = 0; i < 30; i++) wild.tick(400, 200);
  assert.equal(wild.target(200), 150, 'at most a quarter');
});

test('GPX in, the same road out, also over the wire', () => {
  // 3 km north, up 5%, with 2 m of noise.
  const pts = Array.from({ length: 151 }, (_, i) => `<trkpt lat="${51 + (i * 20) / 111195}" lon="5.9"><ele>${10 + i + (i % 2 ? 2 : 0)}</ele></trkpt>`).join('\n');
  const g = R.parseGpx(`<gpx><metadata><name>file</name></metadata><trk><name>Klim</name><trkseg>${pts}</trkseg></trk></gpx>`);
  assert.equal(g.name, 'Klim');
  const r = R.build(g.name, g.points);
  near(r.total, 3000, 5);
  for (const road of [r, R.unpack(JSON.parse(JSON.stringify(R.pack(r))))]) {
    const p = R.at(road, 1500);
    near(p.grade, 0.05, 0.008, 'grade');
    near(p.dir, 0, 0.5);
    near(road.gain, 150, 12);
    near(R.at(road, 3000 + 1500).grade, -0.05, 0.008, 'and back down');
  }
  const flat = R.unpack(R.pack(R.build('flat', g.points.map(p => ({ ...p, ele: NaN })))));
  assert.ok(flat.flat);
  // Its heights from the height map (worlds.js), one a point: the same road, now climbing.
  const up = R.withHeights(flat, flat.lat.map((_, i) => 10 + i * flat.step * 0.05));
  assert.ok(!up.flat);
  assert.deepEqual([up.lat, up.lon, up.n], [flat.lat, flat.lon, flat.n]);
  near(R.at(up, 1500).grade, 0.05, 0.008, 'grade of the height map');
  near(up.gain, 150, 12);
  assert.equal(R.build('short', g.points.slice(0, 2)), null);
  // Of 98 km: still a point every 10 m, sent and unpacked too.
  const long = R.build('lang', Array.from({ length: 9801 }, (_, i) => ({ lat: 46 + (i * 10) / 111195, lon: 8, ele: 400 })));
  near(long.step, 10, 0.01);
  assert.equal(R.unpack(R.pack(long)).n, long.n);
  assert.equal(R.unpack({ lat: [1], lon: [1], ele: [1], step: 10 }), null);
});

test("a height map's heights: a dip under a bridge and a dike crossed are no climbing, a climb is", () => {
  // A road of 3 km without heights: the map has 5 m, a bridge at 500 m over
  // water 10 m lower for 100 m, a climb of 50 m from 1 to 2 km, and a dike
  // of 6 m, 60 m wide, at 2.5 km. Only the climb counts.
  const flat = R.build('map', Array.from({ length: 301 }, (_, i) => ({ lat: 52 + (i * 10) / 111195, lon: 5 })));
  const ele = flat.lat.map((_, i) => {
    const d = i * flat.step;
    return 5 + (d > 450 && d < 550 ? -10 : 0) + Math.min(50, Math.max(0, (d - 1000) * 0.05)) + (d > 2470 && d < 2530 ? 6 : 0);
  });
  const map = R.withMapHeights(flat, ele), plain = R.withHeights(flat, ele);
  near(map.gain, 50, 2);
  near(R.at(map, 1500).grade, 0.05, 0.005, 'the climb as it is');
  assert.ok(plain.gain > map.gain + 5, `smoothed only: ${plain.gain} m`);
});

test('water on both sides as the road is ridden: round a loop, and back from the end', () => {
  const loop = { loop: true, total: 1000, water: [[0, 100, 0], [900, 1000, 1]] };
  assert.equal(R.waterAt(loop, 50), 1, 'a dam');
  assert.equal(R.waterAt(loop, 950), 2, 'on piers');
  assert.equal(R.waterAt(loop, 500), 0);
  assert.equal(R.waterAt(loop, -50), 2, 'behind the line: the end of the lap');
  assert.equal(R.waterAt(loop, 2050), 1, 'the third lap');
  const road = { loop: false, total: 1000, water: [[100, 200, 0]] };
  assert.equal(R.waterAt(road, 150), 1, 'out');
  assert.equal(R.waterAt(road, 1850), 1, 'back: 150 m from the start');
  assert.equal(R.waterAt(road, 1150), 0, 'back: 850 m from the start');
  assert.equal(R.waterAt(road, 2150), 1, 'out again');
  assert.equal(R.waterAt(road, -50), 0, 'before the start');
  assert.equal(R.waterAt({ loop: true, total: 1000 }, 50), 0, 'no water known');
});

test('how wide the road is, as it is ridden and over the wire: 5 m where nothing says', () => {
  const loop = { loop: true, total: 1000, width: [[0, 100, 3.2], [900, 1000, 7]] };
  assert.deepEqual([50, 500, 950, -50, 2050].map(d => R.widthAt(loop, d)), [3.2, 5, 7, 7, 3.2]);
  assert.equal(R.widthAt({ loop: false, total: 1000, width: [[100, 200, 3]] }, 1850), 3, 'back: 150 m from the start');
  assert.equal(R.widthAt(null, 5), 5, 'the open road');
  assert.deepEqual([850, 880, 950, 980].map(d => R.roomAt({ ...loop, width: [[0, 500, 7], [900, 1000, 1.4]] }, d)), [5, 1.4, 1.4, 1.4], 'as narrow as it gets just ahead');
  const road = R.build('w', [0, 0.01, 0.02].map(lat => ({ lat, lon: 5, ele: 3 }))), sent = R.pack({ ...road, width: [[0, 500, 6.4]] });
  assert.deepEqual(R.unpack(sent).width, [[0, 500, 6.4]]);
  for (const bad of ['x', [[5, 1, 3]], [[0, 5, 'x']], [[0, 5, 1e9]], [null]]) assert.deepEqual(R.unpack({ ...sent, width: bad }).width, []);
});

test('the surface of the road as it is ridden, and over the wire', () => {
  const loop = { loop: true, total: 1000, surface: [[0, 100, 'paving_stones'], [900, 1000, 'gravel']] };
  assert.equal(R.surfaceAt(loop, 50), 'paving_stones');
  assert.equal(R.surfaceAt(loop, 950), 'gravel');
  assert.equal(R.surfaceAt(loop, 500), '', 'asphalt');
  assert.equal(R.surfaceAt(loop, -50), 'gravel', 'behind the line: the end of the lap');
  assert.equal(R.surfaceAt(loop, 2050), 'paving_stones', 'the third lap');
  const road = { loop: false, total: 1000, surface: [[100, 200, 'dirt']] };
  assert.equal(R.surfaceAt(road, 1850), 'dirt', 'back: 150 m from the start');
  assert.equal(R.surfaceAt(road, -50), '', 'before the start');
  assert.equal(R.surfaceAt(null, 50), '', 'the open road');
  // roads/<id>.json has it beside the points; the host sends it on as it is.
  const pts = Array.from({ length: 101 }, (_, i) => ({ lat: 51 + (i * 10) / 111195, lon: 5.9, ele: 10 }));
  const r = { ...R.build('Klinkers', pts), surface: [[10, 300, 'paving_stones'], [400, 500, 'gravel']] };
  const back = R.unpack(JSON.parse(JSON.stringify(R.pack(r))));
  assert.deepEqual(back.surface, r.surface);
  assert.equal(R.surfaceAt(back, 450), 'gravel');
  // What is not a stretch of a kind we know is left out.
  const odd = R.unpack({ ...R.pack(r), surface: [[0, 10, 'toString'], [20, 10, 'gravel'], [-5, 10, 'dirt'], [0, 'x', 'dirt'], 'gravel', [30, 40, 'dirt']] });
  assert.deepEqual(odd.surface, [[30, 40, 'dirt']]);
  assert.deepEqual(R.unpack(R.pack(R.build('Glad', pts))).surface, [], 'none: asphalt all the way');
});

test('the road ahead: the next climb, the top, the lap', () => {
  // 1 km flat, 1 km up 5%, 1 km flat with a 3 m bump, 1 km down: a loop.
  const ele = x => (x < 1000 ? 0 : x < 2000 ? (x - 1000) * 0.05 : x < 3000 ? 50 + (x > 2400 && x < 2600 ? 3 : 0) : 50 - (x - 3000) * 0.05);
  const pts = Array.from({ length: 401 }, (_, i) => ({ lat: 51 + (i * 10) / 111195, lon: 5.9, ele: ele(i * 10) }));
  const r = R.build('heuvel', pts, { smooth: 20, loop: true });
  const cs = R.climbs(R.ahead(r, 0, { len: 3990, step: 20 }), 20);
  assert.equal(cs.length, 1, 'one climb: the bump is too small for one');
  near(cs[0].from * 20, 1000, 60);
  near(cs[0].gain, 50, 3);
  const a = R.outlook(r, 400);
  near(a.climb.in, 600, 60, 'climb in');
  near(a.climb.len, 1000, 80);
  near(a.climb.grade, 0.05, 0.005);
  assert.equal(a.top, null);
  assert.equal(a.lap, 1);
  near(a.toGo, r.total + R.startOf(r) - 400, 1, 'to the line');
  near(R.outlook(r, 100).toGo, r.total, 1, 'before it a whole lap');
  const b = R.outlook(r, 1500);
  near(b.top.in, 500, 60, 'top in');
  near(b.top.gain, 25, 3);
  const c = R.outlook(r, r.total + 200);
  assert.equal(c.lap, 2, 'round again');
  // A road that is not a loop is ridden back from its end, and out again from its start.
  const out = R.build('heen', pts.slice(0, 301), { smooth: 20, loop: false });
  const d = R.outlook(out, out.total + 1500);
  assert.ok(d.back);
  near(d.toGo, out.total - 1500 - R.startOf(out), 1, 'back to the line');
  assert.equal(d.top, null, 'riding back, the climb is a descent');
  near(d.climb.in, 2500, 60, 'and after turning at the start, it comes again');
  assert.equal(R.outlook(out, 2 * out.total + 10).lap, 2);
});

test('the top of a long climb is its real top, not where the look ends', () => {
  // 1 km flat, 14 km up 7.5%, 2 km down: an Alpe, further than the 5 km looked at first.
  const ele = x => (x < 1000 ? 0 : x < 15000 ? (x - 1000) * 0.075 : 1050 - (x - 15000) * 0.075);
  const pts = Array.from({ length: 1701 }, (_, i) => ({ lat: 51 + (i * 10) / 111195, lon: 5.9, ele: ele(i * 10) }));
  const r = R.build('alpe', pts, { smooth: 20, loop: false });
  const a = R.outlook(r, 1500);
  near(a.top.in, 13500, 60, 'top in');
  near(a.top.gain, 1012, 10);
  const b = R.outlook(r, 0);
  near(b.climb.len, 14000, 80, 'the next climb, all of it');
  near(b.climb.gain, 1050, 10);
  near(R.outlook(r, 14000).top.in, 1000, 60, 'near the top as before');
  // Never further than `most`.
  near(R.outlook(r, 1500, { most: 5000 }).top.in, 5000, 300);
});

test('a loop ends at the height it starts, without a step at the line', () => {
  // Round a square of 1 km a side, with a GPS height that drifts 2 m up.
  const side = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const pts = [];
  for (let i = 0; i <= 400; i++) {
    const s = side[Math.min(3, Math.floor(i / 100))];
    const l = pts[pts.length - 1] || { y: 0, x: 0 };
    const y = i ? l.y + s[0] * 10 : 0, x = i ? l.x + s[1] * 10 : 0;
    pts.push({ y, x, lat: 51 + y / 111195, lon: 5.9 + x / 69960, ele: 10 + 5 * Math.sin(i / 30) + i / 200 });
  }
  const r = R.build('rondje', pts, { smooth: 60 });
  assert.ok(r.loop);
  for (const road of [r, R.unpack(JSON.parse(JSON.stringify(R.pack(r))))]) {
    near(road.ele[road.n - 1], road.ele[0], 0.01, 'the same height at the line');
    near(R.at(road, road.total - 1).ele, R.at(road, road.total + 1).ele, 0.15, 'over the line');
  }
  // One whose line lies on a climb of 8%: smoothed round the line as elsewhere, it keeps to its own heights all the way.
  const hill = i => 100 + 51 * Math.sin((i / 200) * Math.PI);
  const h = R.build('heuvelrondje', pts.map((p, i) => ({ ...p, ele: hill(i) })), { smooth: 200 });
  for (let i = 0; i < 400; i += 20) near(R.at(h, i * h.step).ele, hill(i), 1.5, `${i * 10} m along`);
});

test('a road ridden again is as high as the first time, and so is a pass close beside it, but not a hairpin\'s other leg', () => {
  // Three laps of a square of 1 km a side, measured 3 m higher each lap, as
  // a GPS can drift: the same road, so the same heights.
  const at = (x, y, ele) => ({ lat: 51 + y / 111195, lon: 5.9 + x / 69960, ele });
  const corner = [[0, 0], [0, 1000], [1000, 1000], [1000, 0], [0, 0]], pts = [];
  for (let lap = 0; lap < 3; lap++) {
    for (let i = 0; i < 400; i++) {
      const [a, b] = [corner[Math.floor(i / 100)], corner[Math.floor(i / 100) + 1]], t = (i % 100) / 100;
      pts.push(at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 10 + 8 * Math.sin((i / 400) * 2 * Math.PI) + 3 * (lap + i / 400)));
    }
  }
  pts.push(at(0, 0, 10 + 9));
  const lapLen = 4000;
  for (const road of [R.build('rondjes', pts), R.unpack(JSON.parse(JSON.stringify(R.pack(R.build('rondjes', pts)))))]) {
    for (let d = 50; d < lapLen - 50; d += 50) {
      near(R.at(road, d + lapLen).ele, R.at(road, d).ele, 0.1, `lap 2 at ${d} m`);
      near(R.at(road, d + 2 * lapLen).ele, R.at(road, d).ele, 0.1, `lap 3 at ${d} m`);
    }
    // Where the first lap comes back onto its start, 3 m higher, it comes down to it gently.
    let kink = 0;
    for (let i = 2; i < road.n; i++) kink = Math.max(kink, Math.abs(road.ele[i] - 2 * road.ele[i - 1] + road.ele[i - 2]) / road.step);
    assert.ok(kink < 0.02, `the grade changes by up to ${(kink * 100).toFixed(1)}% from one point to the next`);
  }
  // Out 1 km and back on a path beside it, 4 m higher: 12 m off another road, its own heights; 8 m off one road, else a wall
  // stands between the two.
  for (const [y, back] of [[12, 14], [8, 10]]) {
    const by = [];
    for (let x = 0; x <= 1000; x += 10) by.push(at(x, 0, 10));
    for (let x = 1000; x >= 0; x -= 10) by.push(at(x, y, 14));
    const r = R.build('heen en terug', by, { loop: false });
    near(R.at(r, 1500).ele, back, 0.1, `the path back, ${y} m beside it`);
    near(R.at(r, 500).ele, 10, 0.1, 'the road out');
  }
  // Up a hairpin of 8% whose legs lie 8 m apart: the second is as much higher as the road has climbed.
  const up = [];
  for (let d = 0; d <= 400; d += 10) up.push(at(d, 0, 10 + 0.08 * d));
  for (let d = 10; d <= 400; d += 10) up.push(at(400 - d, 8, 42 + 0.08 * d));
  const bend = R.build('haarspeld', up, { loop: false, smooth: 20 });
  near(R.at(bend, 448).ele - R.at(bend, 360).ele, 0.08 * 88, 0.5, 'the leg above');
});

test('a lap whose later pass comes through the start is as high there as the start', () => {
  // Down a street of 6 % from 100 m before the start on, twice: the points of the second pass lie 6 m before and 4 m past it.
  const M0 = 111195, kx = M0 * Math.cos((51 * Math.PI) / 180), pts = [], z = x => 100 - 0.06 * x;
  const go = (x0, y0, x1, y1, up) => { const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 10); for (let i = 0; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; pts.push({ lat: 51 + (y0 + ((y1 - y0) * i) / n) / M0, lon: 5 + x / kx, ele: z(x) + up }); } };
  go(0, 0, 200, 0, 0); go(200, 0, 200, 100, 0); go(200, 100, -106, 100, 0); go(-106, 100, -106, 0, 0); go(-106, 0, 204, 0, 3); go(204, 0, 204, -100, 3); go(204, -100, 0, -100, 0);
  const r = R.build('x', pts, { smooth: 0 }), at = d => R.at(r, d);
  let best = [1e9, 0];
  for (let d = 400; d < r.total - 50; d++) { const p = at(d), e = Math.hypot((p.lon - 5) * kx, (p.lat - 51) * M0); if (e < best[0]) best = [e, d]; }
  assert.ok(best[0] < 1);
  near(at(best[1]).ele, at(0).ele, 0.15, 'as high as the start');
});

test('a route that crosses itself at a junction meets itself there; over a bridge it keeps its height', () => {
  // East 1 km, north 500 m, west 500 m, then south 1 km across the first
  // kilometre at 500 m, and `more` m on, which moves where its points fall
  // at the crossing. Its height at |y| m from the crossing: 1.5 m higher, a
  // junction as at the Cauberg (the 3D road drew one pass over the other);
  // down to it at 8% and up again, a junction that smoothing alone would
  // leave 3.4 m apart; 9 m higher, a bridge over it as at Sa Calobra's knot;
  // and so with the dip a height map has under it (smoothed as Sa Calobra).
  const at = (x, y, ele) => ({ lat: 51 + y / 111195, lon: 5.9 + x / 69960, ele });
  const cases = [
    ['1.5 m higher', () => 11.5, true],
    ['in a dip', y => 10 + 0.08 * Math.min(Math.abs(y), 150), true],
    ['9 m higher', () => 19, false],
    ['9 m higher, the map dipping under it', y => 19 - 9 * Math.max(0, 1 - Math.abs(y) / 60), false, 500],
  ];
  for (const [name, up, meets, smooth] of cases) for (const more of [0, 4, 7]) {
    const pts = [];
    for (let x = 0; x <= 1000; x += 10) pts.push(at(x, 0, 10));
    for (let y = 10; y <= 500; y += 10) pts.push(at(1000, y, up(500)));
    for (let x = 990; x >= 500; x -= 10) pts.push(at(x, 500, up(500)));
    for (let y = 490; y >= -500; y -= 10) pts.push(at(500, y, up(y)));
    pts.push(at(500, -500 - more, up(500)));
    const built = R.build('kruising', pts, { loop: false, smooth });
    for (const r of [built, R.unpack(JSON.parse(JSON.stringify(R.pack(built))))]) {
      const gap = R.at(r, 2500).ele - R.at(r, 500).ele;
      if (meets) near(gap, 0, 0.1, `${name}, ${more} m on: one height at the junction`);
      else assert.ok(gap > 7, `${name}, ${more} m on: the bridge ${gap.toFixed(1)} m over it`);
    }
  }
});

test('a lap measured higher meets the road ridden before, and runs on under our own bridge', () => {
  // A bridge 6 m up, first; then round to the road under it, ridden twice:
  // the second time measured 4 m higher, as a GPS drifts, so as high as the
  // first time, which leaves it as far under the bridge as the map has.
  const at = (x, y, ele) => ({ lat: 51 + y / 111195, lon: 5.9 + x / 69960, ele });
  const pts = [];
  const line = (x0, y0, x1, y1, e0, e1) => {
    const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 10);
    for (let j = pts.length ? 1 : 0; j <= n; j++) pts.push(at(x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n, e0 + ((e1 - e0) * j) / n));
  };
  line(500, -300, 500, 300, 16, 16);
  line(500, 300, -500, 300, 16, 10);
  line(-500, 300, -500, 0, 10, 10);
  line(-500, 0, 300, 0, 10, 10);
  line(300, 0, 300, -200, 10, 12);
  line(300, -200, -600, -200, 12, 14);
  line(-600, -200, -600, 0, 14, 14);
  line(-600, 0, 1000, 0, 14, 14);
  const r = R.build('ronde', pts, { loop: false });
  near(R.at(r, r.total - 1000).ele, R.at(r, 2400).ele, 0.1, 'as high as the first time');
  assert.ok(R.at(r, 300).ele - R.at(r, r.total - 500).ele > 6, 'the bridge over it as high as the map has it');
});

test('the heading of the road turns smoothly', () => {
  const r = R.unpack(ROADS.find(p => p.id === 'boxmeer'));
  let jump = 0;
  let old = 0;
  for (let d = 20; d < r.total - 20; d += 0.25) {
    jump = Math.max(jump, Math.abs(R.turn(R.heading(r, d), R.heading(r, d + 0.25))));
    old = Math.max(old, Math.abs(R.turn(R.at(r, d).dir, R.at(r, d + 0.25).dir)));
  }
  assert.ok(jump < 3.5, `at most ${jump.toFixed(2)}° in a quarter metre, even round a right-angled corner`);
  assert.ok(old > 20 * jump, `where each piece of road jumped up to ${old.toFixed(1)}°`);
});

test('a spur into a side street and straight back is cut out; a route out and back is kept', () => {
  // East 1 km, with 60 m up a side street to the north and back at 500 m.
  const pts = [];
  const at = (x, y) => ({ lat: 51 + y / 111195, lon: 5.9 + x / 69960, ele: 10 });
  for (let x = 0; x <= 500; x += 10) pts.push(at(x, 0));
  for (let y = 10; y <= 60; y += 10) pts.push(at(500.5, y));
  for (let y = 50; y >= 10; y -= 10) pts.push(at(499.5, y));
  for (let x = 500; x <= 1000; x += 10) pts.push(at(x, 0));
  const r = R.build('spur', pts, { spurs: 200 });
  near(r.total, 1000, 15, 'without the 120 m up and down the side street');
  const north = Math.max(...Array.from({ length: r.n }, (_, i) => (r.lat[i] - 51) * 111195));
  assert.ok(north < 5, `no longer ${north.toFixed(0)} m up the side street`);
  // Out 500 m and back the same way: that is the ride, not a spur.
  const back = [];
  for (let x = 0; x <= 500; x += 10) back.push(at(x, 0));
  for (let x = 490; x >= 0; x -= 10) back.push(at(x, 1));
  near(R.build('heen en terug', back, { spurs: 1000 }).total, 1000, 15, 'out and back');
});

test('our own roads', () => {
  const roads = ROADS.map(p => ({ id: p.id, ...R.unpack(p) }));
  const by = id => roads.find(r => r.id === id);
  near(by('bedoin').gain, 1706, 25);
  near(by('bedoin').total, 27770, 30);
  assert.ok(!by('bedoin').loop && by('amstel').loop && by('groesbeek').loop && by('veluwezoom').loop);
  assert.ok(by('oosterschelde').gain < 100);
  near(by('amstel').total, 18350, 60, 'the last lap of the Amstel Gold Race');
  assert.equal(R.climbs(R.ahead(by('amstel'), 0, { len: by('amstel').total, step: 20 }), 20).length, 4, 'Geulhemmerberg, the rise before Bemelen, Bemelerberg and Cauberg');
});

test('the numbers of a ride', () => {
  assert.equal(normalized(Array(600).fill(200)), 200);
  assert.equal(best([...Array(100).fill(100), ...Array(60).fill(300), ...Array(100).fill(100)], 60), 300);
  const rec = new Recorder({ ftp: 200 });
  for (let i = 0; i < 3600; i++) { rec.add({ power: 200, cadence: 90, hr: 150, v: 10, d: i * 10 }); rec.samples[i][0] = i; }
  const s = stats(rec.samples, 200);
  assert.equal(s.tss, 100);
  assert.equal(s.kj, 720);
});

test('a ride as a FIT file, with its name', () => {
  const rec = new Recorder({ ftp: 200, name: 'Dinsdag, rondje Ooij' });
  for (let i = 0; i < 120; i++) { rec.add({ power: 200, cadence: 90, hr: 0, v: 10, d: i * 10 }); rec.samples[i][0] = i; }
  const ride = { meta: rec.meta, samples: rec.samples, laps: rec.laps };
  const fit = encode(ride);
  assert.equal(String.fromCharCode(...fit.slice(8, 12)), '.FIT');
  assert.equal(crc(fit), 0, 'the CRC at the end makes the whole file add up to 0');
  assert.ok(Buffer.from(fit).includes(Buffer.from('Dinsdag, rondje Ooij\0')));
  assert.deepEqual(utf8('één', 5), [0xc3, 0xa9, 0xc3, 0xa9, 0], 'whole characters only');
});

test('our workouts: each says what it is for; long rides, and openers', () => {
  for (const w of W.WORKOUTS) {
    assert.ok(Array.isArray(w.about) && w.about.every(a => a.length > 30 && a.length <= W.ABOUT && /\.$/.test(a)), w.id);
    assert.ok(W.valid(w), w.id);
  }
  const by = id => W.WORKOUTS.find(w => w.id === id);
  assert.deepEqual(['long90', 'long120', 'openers'].map(id => W.length(by(id)) / 60), [90, 120, 30]);
  assert.ok(W.load(by('long120')) > W.load(by('long90')));
  assert.equal(W.intervals(by('long90')).length, 0, 'steady: nothing to count');
  assert.equal(W.intervals(by('openers')).length, 6, 'three of a minute, three sprints');
  // The four that were missing: easier than easy, a steady hour, strength with slow legs, and sprints the trainer lets go for.
  assert.ok(W.load(by('recover')) < W.load(by('easy')) / 1.5 && by('recover').steps.every(s => W.zone(Math.max(...[s.p].flat())) === 1));
  assert.deepEqual([W.length(by('tempo')) / 60, W.intervals(by('tempo')).length, W.zone(0.82)], [60, 2, 3]);
  assert.ok(by('force').steps.filter(s => s.p === 0.86).every(s => s.rpm === 60) && W.intervals(by('force')).length === 5);
  assert.equal(by('sprint').steps.filter(s => W.loose(s) && s.s === 12).length, 8);
});

// What a workout says of its length is its length: Rustig rijden said half
// an hour and lasted 40 minutes.
test('a workout that says how long it is lasts that long', () => {
  const said = [['Veertig minuten', 'Forty minutes', 40], ['Een half uur', 'Half an hour', 30], ['Anderhalf uur', 'An hour and a half', 90],
    ['Twee uur', 'Two hours', 120]];
  let n = 0;
  for (const w of W.WORKOUTS) {
    for (const [nl, en, min] of said) {
      if (!w.about[0].startsWith(nl) && !w.about[1].startsWith(en)) continue;
      n++;
      assert.ok(w.about[0].startsWith(nl) && w.about[1].startsWith(en), `${w.id}: the same in both languages`);
      assert.equal(W.length(w) / 60, min, w.id);
    }
  }
  assert.equal(n, 4, 'Rustig rijden, the recovery ride and the two long rides');
});

test('training plans: the next one, and on after riding it', () => {
  for (const s of SCHEDULES) {
    assert.ok(s.weeks.length >= 4 && s.weeks.length <= 8, s.id);
    assert.ok(s.weeks.flat().every(id => W.WORKOUTS.some(w => w.id === id)), s.id);
  }
  assert.equal(next(null), null);
  const by = id => W.WORKOUTS.find(w => w.id === id);
  const easy = by('easy');
  let at = { id: 'start', n: 0 };
  assert.deepEqual(next(at), { plan: SCHEDULES[0], id: 'easy', week: 1, of: 4, nth: 1, per: 3, done: false });
  assert.equal(ridden(at, easy, W.length(easy) / 2), at, 'half of it is not done');
  assert.equal(ridden(at, by('sweet'), W.length(by('sweet'))), at, 'another workout is not the next');
  assert.equal(ridden(at, { ...easy, id: undefined }, W.length(easy)), at, 'nor is a version of one’s own');
  at = ridden(at, easy, W.length(easy) * 0.9);
  assert.deepEqual([next(at).id, next(at).nth], ['cadence', 2]);
  at = { id: 'start', n: 11 };
  assert.deepEqual([next(at).id, next(at).week], ['ramp', 4]);
  // A ramp test as it goes: the stairs until the legs give out, on the
  // fifteenth, then the cool-down. Not half its length, yet it counts:
  // it gave an FTP. With stairs skipped, or stopped too soon, it did not.
  const ramp = by('ramp');
  const c = { pos: 0, at: 0, run: true };
  const watch = new W.RampWatch(ramp, c, 0);
  let t = 0;
  const ride = n => { for (let i = 0; i < n; i++) watch.tick(c, ++t * 1000); };
  ride(W.startOf(ramp, 1) + 14 * 60 + 30);
  Object.assign(c, { pos: W.afterStairs(ramp), at: t * 1000 }); // 'I cannot go on'
  ride(300);
  assert.equal(watch.off, '');
  assert.ok(t / W.length(ramp) < 0.5);
  assert.equal(ridden(at, ramp, t, 'skip'), at, 'stairs skipped');
  assert.equal(ridden(at, ramp, 240, 'short'), at, 'stopped in the warm-up');
  at = ridden(at, ramp, t, watch.off);
  assert.ok(next(at).done);
  assert.equal(ridden(at, easy, W.length(easy)), at, 'done is done');
  assert.deepEqual(ridden({ id: 'base', n: 0 }, ramp, t, ''), { id: 'base', n: 1 }, 'Basis begins with the test');
});

test('nine like me pass each other for a reason only, and their watts change without steps', () => {
  // Ten minutes at 200 W on the flat, once a line has formed: all the times
  // one goes from a bike's length behind another to one ahead of it.
  let passes = 0, step = 0;
  for (const seed of [7, 8]) {
    const side = new Map(), was = new Map();
    withCompany(9, { watts: () => 200, secs: 600, seed, each: (t, { company }) => {
      if (t < 120) return;
      const all = company.seen();
      for (const a of all) {
        if (was.has(a.id)) step = Math.max(step, Math.abs(a.power - was.get(a.id)));
        was.set(a.id, a.power);
        for (const b of all) {
          const x = a.d - b.d, k = a.id + b.id;
          if (Math.abs(x) < BIKE_LEN) continue;
          if (x > 0 && side.get(k) < 0) passes++;
          side.set(k, x);
        }
      }
    } });
  }
  assert.ok(passes / 16 < 4, `${(passes / 16).toFixed(1)} a minute`);
  assert.ok(step < 0.3 * 265, `${step.toFixed(0)} W in a second`);
});

test('up a steep climb the company waits for me riding, not standing still', () => {
  // 12%, I on 200 W; three like me start 40 m ahead of me.
  const slowest = [];
  withCompany(3, { grade: 0.12, watts: () => 200, secs: 90, at: { me: { d: 100, v: 2, power: 200 }, bots: [0, 1, 2].map(i => ({ d: 140 + 2.2 * i, v: 2, power: 200 })) },
    each: (t, { company }) => slowest.push(...company.seen().map(o => o.v)) });
  assert.ok(Math.min(...slowest) > 1.4, `${Math.min(...slowest).toFixed(2)} m/s`);
});
