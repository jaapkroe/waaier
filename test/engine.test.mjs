import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BIKE_LEN, CRR, DRIVE, ROLLING, crrOf, draft, powerAt, speedAt, step } from '../web/js/engine/physics.js';
import { Company, MOOD, RIDERS, companyEffort, lastMinute, pickRiders } from '../web/js/engine/company.js';
import { Ride } from '../web/js/engine/ride.js';
import * as W from '../web/js/engine/workout.js';
import * as R from '../web/js/engine/route.js';
import { Recorder, best, normalized, stats } from '../web/js/engine/recorder.js';
import { crc, encode, utf8 } from '../web/js/engine/fit.js';
import { SCHEDULES, next, ridden } from '../web/js/engine/schedule.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);

// Riders that each move themselves, as on their phones; power by the second.
function race(riders, secs, power, { grade = 0, act = () => {} } = {}) {
  const dt = 0.1;
  for (let i = 0; i < secs / dt; i++) {
    act(i * dt, riders);
    const seen = riders.map((r, id) => ({ id, d: r.d, v: r.v, off: r.off, pass: r.passing, power: r.power, ftp: r.ftp }));
    riders.forEach((r, id) => r.step(dt, { power: power(id, i * dt), grade, others: seen.filter(o => o.id !== id) }));
  }
}
// n riders in a line, already rolling at 200 W.
const roll = (n, o = {}) => Array.from({ length: n }, (_, i) => Object.assign(new Ride({ ftp: 260, kg: 75, d: (n - i) * 2.4, ...o }), { v: 9.3, power: 200, usual: 200 }));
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

test('a wheel shelters, less with every metre, more in a longer line', () => {
  near(draft(0), 0.62, 0.001);
  assert.deepEqual([2, 3, 4, 5].map(g => Math.round(100 * (1 - draft(g)))), [35, 29, 22, 12], 'Olds stretched to 6 m');
  assert.ok(draft(1) < draft(3) && draft(3) < draft(5.9));
  assert.equal(draft(6.1), 1);
  assert.ok(draft(0.5, 4) < draft(0.5, 2));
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
const rolling = (d, v, watts) => Object.assign(new Ride({ ftp: 260, kg: 75, d }), { v, speed: v, alone: v, power: watts });

// A group of five on each other's wheels at 35 km/h, at the watts of the
// front, and one more 30 m behind it at `from` m/s, on the watts that hold
// `legs` m/s alone in the wind, for `secs`.
function catchUp({ from, legs, secs, behind = 30 }) {
  const v = 35 / 3.6;
  const group = Array.from({ length: 5 }, (_, i) => rolling(100 + (4 - i) * 2.2, v, powerAt(v, 0, 75)));
  const me = rolling(100 - behind, from, powerAt(legs, 0, 75));
  const rs = [...group, me];
  const seen = { slowest: from, brake: 0, groupSlowest: v, reach: null, past: null, passed: false };
  let was = from;
  race(rs, secs, id => powerAt(id < 5 ? v : legs, 0, 75), {
    act: t => {
      const last = Math.min(...group.map(r => r.d)), first = Math.max(...group.map(r => r.d));
      if (seen.reach === null && me.d >= last - BIKE_LEN) seen.reach = t;
      if (seen.reach !== null && seen.past === null) seen.slowest = Math.min(seen.slowest, me.v);
      if (seen.past === null && me.d - BIKE_LEN > first) seen.past = t;
      if (me.d > last) seen.passed = true;
      seen.brake = Math.max(seen.brake, (was - me.v) / 0.1);
      was = me.v;
      seen.groupSlowest = Math.min(seen.groupSlowest, ...group.map(r => r.v));
    },
  });
  return { group, me, rs, ...seen };
}

test('coming up fast, one rides round a group at once and past it, without braking', () => {
  const v45 = 45 / 3.6;
  const fast = catchUp({ from: v45, legs: v45, secs: 30 });
  assert.ok(fast.slowest > v45 - 0.3, `no slower than ${(fast.slowest * 3.6).toFixed(1)} km/h, from 45`);
  assert.ok(fast.past - fast.reach < 6, `past the five in ${(fast.past - fast.reach).toFixed(1)} s`);
  assert.ok(fast.groupSlowest > 35 / 3.6 - 0.1, `the group does not brake for it: ${(fast.groupSlowest * 3.6).toFixed(2)} km/h`);
  assert.ok(!fast.me.passing && fast.me.d > Math.max(...fast.group.map(r => r.d)) + 20, 'and is away');
  // Up a climb as well: 20 km/h against 15 at 6%.
  const v15 = 15 / 3.6, v20 = 20 / 3.6;
  const [p15, p20] = [v15, v20].map(v => powerAt(v, 0.06, 75));
  const up = Array.from({ length: 3 }, (_, i) => rolling(100 + (2 - i) * 2.2, v15, p15));
  const me = rolling(90, v20, p20);
  let slowest = v20;
  race([...up, me], 30, id => (id < 3 ? p15 : p20), { grade: 0.06, act: () => { slowest = Math.min(slowest, me.v); } });
  assert.ok(slowest > v20 - 0.2 && me.d > up[0].d + 10, `up the climb: ${(slowest * 3.6).toFixed(1)} km/h at the slowest`);
});

test('closing slowly, one gets on the train and stays; clearly harder still comes past', () => {
  const v = 35 / 3.6;
  // 0.5 m/s faster, on legs for 0.3 m/s more: on the wheel, easing off, and
  // there for three minutes.
  const slow = catchUp({ from: v + 0.5, legs: v + 0.3, secs: 240, behind: 10 });
  assert.ok(!slow.passed && !slow.me.passing, 'behind the last one');
  near(slow.me.v, v, 0.05, 'at the speed of the group');
  near(Math.min(...slow.group.map(r => r.d)) - slow.me.d - BIKE_LEN, 0.5, 0.1, 'half a metre behind it');
  assert.ok(slow.brake < 0.6, `easing off, ${slow.brake.toFixed(2)} m/s² at most`);
  // Too fast to ease off, but on legs that do not go faster alone: a touch of
  // the brakes, and on the wheel all the same.
  const late = catchUp({ from: v + 2, legs: v + 0.2, secs: 60, behind: 15 });
  assert.ok(!late.passed && late.brake < 2.5, `on the wheel, braking ${late.brake.toFixed(2)} m/s² at most`);
  // On the wheel, clearly harder (1 m/s more alone): past the wheel, and the
  // whole group, in under half a minute.
  const { group, me, rs } = slow;
  const hard = powerAt(v + 1, 0, 75);
  let past = null;
  race(rs, 40, id => (id < 5 ? powerAt(v, 0, 75) : hard), { act: t => { if (past === null && me.d - BIKE_LEN > Math.max(...group.map(r => r.d))) past = t; } });
  assert.ok(past !== null && past < 30, `at the front after ${past?.toFixed(1)} s`);
});

test('the company rides round me as I ride round others: a group of a fixed level comes past, in a line', () => {
  const me = Object.assign(rolling(200, 9, 150), { ftp: 250, kg: 72 });
  const company = new Company(['A', 'B', 'C'], { ftp: 250, kg: 72, even: false, wkg: 4, random: seeded(3) });
  company.bots.forEach((b, i) => Object.assign(b.ride, { d: 150 - i * 2.2, v: 11, speed: 11, alone: 11 }));
  let slowest = Infinity;
  for (let t = 0; t < 60; t += 0.1) {
    const seen = company.seen();
    company.step(0.1, { effort: 0.6, together: false, me: { id: 'me', d: me.d, v: me.v, off: me.off, pass: me.passing, power: me.power, ftp: me.ftp } });
    me.step(0.1, { power: 150, grade: 0, others: seen });
    for (const b of company.bots) if (Math.abs(b.ride.d - me.d) < 10) slowest = Math.min(slowest, b.ride.v);
  }
  const at = company.seen().map(o => o.d - me.d);
  assert.ok(slowest > 10.7, `none brakes for me: ${(slowest * 3.6).toFixed(1)} km/h`);
  assert.ok(at.every(d => d > 20), `all past ${at.map(Math.round)}`);
  assert.ok(at[0] - at[1] > BIKE_LEN && at[1] - at[2] > BIKE_LEN && at[0] - at[2] < 6, `and still in a line, on each other's wheels ${at.map(d => d.toFixed(1))}`);
});

test('equal legs sit on the wheel, pushing goes past and stays past', () => {
  const rs = roll(2);
  race(rs, 120, () => 200);
  assert.equal(order(rs), '01', 'the same power does not ride over the wheel');
  const before = rs[0].v;
  race(rs, 25, id => (id ? 330 : 200));
  assert.ok(rs[0].v > before - 0.3, 'who is passed does not brake');
  assert.equal(order(rs), '10', 'a push takes the lead');
  assert.ok(rs[1].d - rs[0].d >= BIKE_LEN);
});

test('a turn at the front needs the legs for it', () => {
  const make = () => roll(2);
  const strong = make();
  race(strong, 60, () => 200);
  strong[1].takeLead();
  race(strong, 60, id => (id ? 260 : 200));
  assert.equal(order(strong), '10');
  const weak = make();
  race(weak, 60, () => 200);
  weak[1].takeLead();
  race(weak, 60, id => (id ? 170 : 200));
  assert.equal(order(weak), '01');
  assert.equal(weak[1].lead, false, 'gives up, and may shelter again');
});

test('dropping back goes to the tail, the others ride on', () => {
  const rs = roll(3);
  race(rs, 60, () => 200);
  assert.equal(order(rs), '012');
  rs[0].dropBack();
  race(rs, 60, () => 200);
  assert.equal(order(rs), '120');
  assert.equal(rs[0].off, false);
  assert.ok(rs[1].d - rs[0].d < 15, 'and is still in the group');
});

// The same random numbers every time.
const seeded = (x = 7) => () => ((x = (x * 16807) % 2147483647) / 2147483647);

test('the company goes to the front when you ride easier, and stays behind when you ride harder', () => {
  const company = new Company(['M', 'T', 'D', 'A'], { random: seeded() });
  const me = new Ride({ ftp: 260, kg: 75, even: true, together: true, d: 7.7 });
  const ride = (secs, mine) => {
    for (let t = 0; t < secs; t += 0.1) {
      company.step(0.1, { effort: 0.8, me: { id: 'me', d: me.d, v: me.v, off: me.off, pass: me.passing, power: me.power, ftp: me.ftp } });
      me.step(0.1, { power: 260 * mine, grade: 0, others: company.seen() });
    }
  };
  const place = () => company.seen().filter(o => o.d > me.d).length; // how many ride ahead of me
  ride(60, 0.8);
  ride(240, 0.7);
  assert.equal(place(), 4, 'easier than the workout: all four go past');
  // Clearly harder than each, in a mood of 6% up too.
  ride(300, 0.95);
  assert.equal(place(), 0, 'harder: I go past them all, and none comes back');
  ride(240, 0.95);
  assert.equal(place(), 0);
  const bots = company.bots;
  assert.ok(bots.every(b => Math.abs(b.mood) <= MOOD), 'moods stay within reach');
  assert.ok(bots.every(b => b.cadence > 80 && b.cadence < 100), bots.map(b => b.cadence.toFixed(0)).join(' '));
  assert.equal(new Set(bots.map(b => b.mood.toFixed(3))).size, 4, 'each in a mood of its own');
});

test('the company sees each other where they are, and rides half a metre apart, not beside', () => {
  const company = new Company(['A', 'B', 'C'], { ftp: 250, kg: 72, even: false, wkg: 4, random: seeded(3) });
  // The first one first: the others step after it has moved on.
  company.bots.forEach((b, i) => Object.assign(b.ride, { d: 100 - i * 2.2, v: 11, speed: 11, alone: 11, power: 288 }));
  for (let t = 0; t < 60; t += 0.1) company.step(0.1, { effort: 0.6, together: false, me: { id: 'me', d: 1e5, v: 11, power: 300, ftp: 250 } });
  const at = company.seen().map(o => o.d).sort((a, b) => b - a);
  for (let i = 1; i < at.length; i++) near(at[i - 1] - at[i] - BIKE_LEN, 0.5, 0.15, `wheel gap ${i}`);
});

test('the company: a letter each, at random, none with mine', () => {
  assert.equal(new Set(RIDERS.map(r => r[0])).size, RIDERS.length, 'every first letter once');
  const random = seeded(3);
  const rides = Array.from({ length: 20 }, () => pickRiders(4, { mine: 'Jaap', random }));
  assert.ok(rides.every(r => r.length === 4 && new Set(r).size === 4 && !r.some(n => n[0] === 'J')));
  assert.ok(new Set(rides.map(r => r.join())).size > 15, 'not the same company every time');
  assert.ok(new Set(rides.flat()).size === RIDERS.length - 1, 'everyone comes along some time');
  assert.equal(pickRiders(2, { mine: '' }).length, 2);
});

test('the company rides the workout as written, or my last minute', () => {
  assert.equal(companyEffort({ at: { p: 0.9, done: false }, avg: 1.2, secs: 300 }), 0.9, 'in a workout: its step');
  assert.equal(companyEffort({ at: { p: 0.45, done: true }, avg: 0.7, secs: 300 }), 0.7, 'after the workout: my pace');
  assert.equal(companyEffort({ avg: 0.7, secs: 10 }), 0.6, 'at the start, before there is a minute');
  assert.equal(companyEffort({ avg: 3, secs: 100 }), 1.2);
});

// Alone with company, as the session rides it: a start from a standstill,
// the legs of a demo trainer (±6 W), kept together for the first 45 s, the
// company at my last minute.
function withCompany(n, { grade = 0, watts, wkg = 0, secs = 300, seed = 7, even = false }) {
  const ftp = 265, kg = 72;
  const me = new Ride({ ftp, kg, even, together: true, d: 7.7 });
  const company = new Company(Array.from({ length: n }, (_, i) => 'ABCD'[i]), { ftp, kg, even, wkg, random: seeded(seed) });
  const noise = seeded(seed + 1);
  let avg = null, p = 0, front = 0;
  for (let t = 0; t < secs; t++) {
    p += (watts(t) - p) * 0.4;
    const power = Math.max(0, p + (noise() - 0.5) * 12);
    const effort = companyEffort({ avg, secs: t });
    me.together = t < 45;
    for (let k = 0; k < 10; k++) {
      company.step(0.1, { effort, grade, together: me.together, me: { id: 'me', d: me.d, v: me.v, off: me.off, pass: me.passing, power: me.power, ftp } });
      me.step(0.1, { power, grade, others: company.seen() });
    }
    avg = lastMinute(avg, power / ftp, t + 1);
    if (company.seen().every(o => o.d < me.d)) front++;
  }
  return { me, company, front };
}

test('holding a wheel at a steady power keeps you there; who eases off clearly gives up the lead', () => {
  for (const grade of [0, 0.05]) {
    for (const seed of [3, 7, 11, 19, 23]) {
      const { front } = withCompany(2, { grade, seed, watts: () => 220 });
      assert.equal(front, 0, `${grade} ${seed}: in the wheel at 83% for 5 minutes, never out in front`);
    }
  }
  // The first minute is soon followed: not the start from a standstill.
  let avg = null;
  [0.2, 0.6, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8].forEach((e, i) => { avg = lastMinute(avg, e, i + 1); });
  near(avg, 0.72, 0.001);
  for (let i = 10; i < 200; i++) avg = lastMinute(avg, 0.5, i + 1);
  near(avg, 0.5, 0.01, 'a minute on, only the last one counts');
  // At the front at 85%, then at half: the one behind at 85% goes past, kept
  // together at once, riding free once the wheel has slowed down.
  for (const together of [false, true]) {
    const rs = roll(2, { together, ftp: 260 });
    let level = 0;
    race(rs, 60, () => 220);
    assert.equal(order(rs), '01');
    race(rs, 25, id => (id ? 220 : 130), { act: (t, r) => { if (!level && r[1].d > r[0].d) level = t; } });
    assert.equal(order(rs), '10', `together ${together}: the lead given up`);
    assert.ok(level < (together ? 10 : 20), `together ${together}: level after ${level.toFixed(1)} s`);
  }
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
    for (let i = 0; i < 600; i++) strong.step(0.1, { effort: 0.6, together: false, me: { id: 'me', d: 0, v: 0, power: 0, ftp: 120 } });
    for (const o of strong.seen()) near(o.power / (wkg * 75), 1, 0.07, `${wkg} W/kg as chosen, whatever my FTP`);
  }
});

test('two who attack at once do not stay side by side', () => {
  for (const together of [false, true]) {
    const rs = roll(3, { together });
    rs[1].takeLead();
    rs[2].takeLead();
    race(rs, 120, () => 210);
    const at = rs.map(r => r.d).sort((a, b) => b - a);
    assert.ok(at[0] - at[1] > BIKE_LEN - 0.5 && at[1] - at[2] > BIKE_LEN - 0.5, `${together}: ${at.map(d => (d - at[0]).toFixed(1))}`);
    assert.ok(rs.every(r => !r.passing));
  }
});

test('equal effort: 80% of 160 W and of 320 W ride side by side', () => {
  const rs = [new Ride({ ftp: 320, kg: 80, even: true, d: 2 }), new Ride({ ftp: 160, kg: 58, even: true })];
  race(rs, 300, id => (id ? 128 : 256), { grade: 0.04 });
  assert.ok(Math.abs(rs[0].d - rs[1].d) < 5);
});

test('real watts and kilos: up the Alpe the light climber goes faster; equal effort, as fast', () => {
  for (const even of [false, true]) {
    const rs = [new Ride({ ftp: 261, kg: 58, even, d: 2 }), new Ride({ ftp: 231, kg: 110, even })];
    race(rs, 300, id => 0.95 * rs[id].ftp, { grade: 0.08 });
    const gap = rs[0].d - rs[1].d;
    assert.ok(even ? Math.abs(gap - 2) < 3 : gap > 400, `${even}: ${gap.toFixed(0)} m`);
  }
  // Company alone rides as I do: at my effort, as fast as I go.
  const me = new Ride({ ftp: 261, kg: 58, together: false, d: 7.7 });
  const company = new Company(['M'], { ftp: 261, kg: 58, even: false, random: seeded() });
  for (let t = 0; t < 300; t += 0.1) {
    company.step(0.1, { effort: 0.9, together: false, grade: 0.08, me: { id: 'me', d: me.d, v: me.v, off: me.off, pass: me.passing, power: me.power, ftp: me.ftp } });
    me.step(0.1, { power: 0.9 * 261, grade: 0.08, others: company.seen() });
  }
  assert.ok(Math.abs(company.seen()[0].d - me.d) < 25, `${(company.seen()[0].d - me.d).toFixed(0)} m apart`);
});

test('kept together: a weak day stays in the group, who rides hardest leads', () => {
  const rs = [0, 1, 2].map(i => new Ride({ ftp: 260, kg: 75, together: true, d: 5 - i * 2.4 })); // from a standstill
  const legs = [230, 200, 110];
  race(rs, 300, id => legs[id]);
  assert.ok(Math.max(...rs.map(r => r.d)) - Math.min(...rs.map(r => r.d)) < 25);
  assert.equal(order(rs), '012', 'the hardest at the front');
  legs[2] = 250;
  race(rs, 45, id => legs[id]);
  assert.equal(order(rs)[0], '2', 'from the back to the front, one by one, without a button');
  race(rs, 60, id => legs[id]);
  assert.equal(order(rs)[0], '2', 'and the place is kept');
  legs[2] = 225; // a little less than the wheel it was: no change
  race(rs, 30, id => legs[id]);
  assert.equal(order(rs)[0], '2');
  legs[2] = 150;
  race(rs, 45, id => legs[id]);
  assert.equal(order(rs)[0], '0', 'easing off: the next one goes past');
});

test('kept together, nobody gets past in the first 40 s; riding free, at once', () => {
  const rs = [0, 1].map(i => new Ride({ ftp: 260, kg: 75, together: true, d: 5 - i * 2.4 }));
  race(rs, 38, id => (id ? 250 : 150));
  assert.ok(!rs[1].open, 'not open yet');
  assert.equal(order(rs), '01', 'harder from the start, and still behind');
  race(rs, 20, id => (id ? 250 : 150));
  assert.ok(rs[1].open, 'open');
  assert.equal(order(rs), '10', 'then past');
  assert.ok(new Ride({ ftp: 260, kg: 75 }).open, 'riding free');
});

test('kept together, equal effort: of each one’s own FTP', () => {
  const rs = [new Ride({ ftp: 300, kg: 75, even: true, together: true, d: 5 }), new Ride({ ftp: 200, kg: 75, even: true, together: true, d: 2.6 })];
  race(rs, 120, id => (id ? 160 : 240)); // both 80%
  assert.equal(order(rs), '01', '160 W is not harder than 240 W here');
  race(rs, 30, id => (id ? 180 : 240)); // 90% against 80%
  assert.equal(order(rs), '10');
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
  assert.deepEqual([0.5, 0.7, 0.9, 1, 1.2, 1.3, 1.6].map(W.zone), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(W.elapsed({ pos: 10, at: 1000, run: true }, 6000), 15);
  assert.equal(W.elapsed({ pos: 10, at: 1000, run: false }, 6000), 10);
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
  assert.ok(R.build('flat', g.points.map(p => ({ ...p, ele: NaN }))).flat);
  assert.equal(R.build('short', g.points.slice(0, 2)), null);
  assert.equal(R.unpack({ lat: [1], lon: [1], ele: [1], step: 10 }), null);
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
  // routes.json has it beside the points; the host sends it on as it is.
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
  near(a.toGo, r.total - 400, 1);
  const b = R.outlook(r, 1500);
  near(b.top.in, 500, 60, 'top in');
  near(b.top.gain, 25, 3);
  const c = R.outlook(r, r.total + 200);
  assert.equal(c.lap, 2, 'round again');
  // A road that is not a loop is ridden back from its end, and out again from its start.
  const out = R.build('heen', pts.slice(0, 301), { smooth: 20, loop: false });
  const d = R.outlook(out, out.total + 1500);
  assert.ok(d.back);
  near(d.toGo, out.total - 1500, 1, 'back to the start');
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
});

test('the heading of the road turns smoothly', () => {
  const r = R.unpack(JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url))).find(p => p.id === 'nk2026'));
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
  const roads = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url))).map(p => ({ id: p.id, ...R.unpack(p) }));
  const by = id => roads.find(r => r.id === id);
  near(by('alpe').gain, 1105, 25);
  near(by('alpe').total, 13800, 30);
  assert.ok(!by('alpe').loop && by('cauberg').loop && by('zevenheuvelen').loop && by('posbank').loop);
  assert.ok(by('zeeland').gain < 45);
  near(by('nk2026').total, 10800, 60, 'the NK 2026 lap');
  assert.ok(by('nk2026').loop);
  assert.equal(R.climbs(R.ahead(by('nk2026'), 0, { len: by('nk2026').total, step: 20 }), 20).length, 2, 'Oude Holleweg and Van Randwijckweg');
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
