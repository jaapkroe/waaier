// What a rider has left, the heart rate to expect and the power curve (engine/stamina.js), and as the coach's screen reads them (study.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { best } from '../web/js/engine/recorder.js';
import { Stamina, curve, holds, ownLine, usual } from '../web/js/engine/stamina.js';
import { Study } from '../web/js/engine/study.js';
import { Team } from '../web/js/engine/team.js';
import { WORKOUTS, loose, rampFtp, stairsOf } from '../web/js/engine/workout.js';

const FTP = 240;
// A workout ridden as it asks, riding free at 60%: a second at a time; each(s) after every one.
const ride = (w, each) => {
  const s = new Stamina(FTP);
  for (const x of w.steps) {
    const [a, b] = Array.isArray(x.p) ? x.p : [x.p, x.p];
    for (let t = 0; t < x.s; t++) { s.add(FTP * (loose(x) ? 0.6 : a + ((b - a) * t) / x.s)); if (each(s, x) === false) return; }
  }
};
const steady = (share, secs) => { const s = new Stamina(FTP); for (let i = 0; i < secs; i++) s.add(FTP * share); return s; };

test('each of our workouts, ridden on target, leaves something: its FTP is the one it was made for', () => {
  for (const w of WORKOUTS.filter(x => !stairsOf(x) || stairsOf(x).n < 10)) {
    let low = 1;
    ride(w, s => { low = Math.min(low, s.left); });
    assert.ok(low > 0.1, `${w.id}: ${low.toFixed(2)}`);
  }
});

test('a ramp test empties the reserve in the minute that gives this FTP', () => {
  const ramp = WORKOUTS.find(w => w.id === 'ramp');
  let step = null;
  ride(ramp, (s, x) => { step = x; return s.reserve > 0; });
  assert.ok(Math.abs(rampFtp(step.p * FTP) / FTP - 1) < 0.06, `empty at ${step.p}`);
});

test('the reserve comes back with easy riding, the legs do not', () => {
  const s = steady(1.2, 240), hard = { left: s.left, legs: s.legs };
  assert.ok(hard.left < 0.35);
  for (let i = 0; i < 600; i++) s.add(FTP * 0.5);
  assert.ok(s.left > 0.95 * s.legs && s.left <= s.legs && s.legs < hard.legs, String(s.left));
  assert.ok(steady(1, 3600).legs < 0.01, 'an hour at the FTP');
  const long = steady(0.75, 3 * 3600).legs;
  assert.ok(long > 0 && long < 0.1, `three hours at 75%: ${long}`);
  assert.ok(steady(0.5, 3600).left > 0.9, 'an easy hour');
  assert.equal(steady(1.5, 600).left, 0, 'never under nothing');
});

test('the heart rate to expect runs through the edges of the zones', () => {
  for (const [share, beat] of [[0.55, 0.68], [0.75, 0.83], [0.9, 0.94], [1.05, 1.05]]) assert.ok(Math.abs(usual(share, 170) / 170 - beat) < 0.005, String(share));
  assert.equal(usual(0.3, 170), null);
  assert.equal(usual(1.3, 170), null);
  assert.equal(usual(0.8, 0), null, 'of who gave no heart rate');
});

test('the power curve is the best average over each time, open past the end of the ride', () => {
  const w = Array.from({ length: 900 }, (_, i) => 150 + ((i * 37) % 211)), c = curve(w, 1800);
  assert.deepEqual([c[0].t, c.at(-1).t], [5, 1800]);
  for (const p of c) assert.equal(p.w === null ? null : Math.round(p.w), p.t > 900 ? null : best(w, p.t), `${p.t} s`);
  assert.equal(holds(60), null);
  assert.ok(Math.abs(holds(300) - 1.233) < 0.001 && holds(3600) < 1.02);
});

test('of a rider: what is left each second, over seconds not heard, and made again with another FTP', () => {
  const t = new Team(), s = new Study(t), tick = (n, o) => { for (let i = 0; i < n; i++) t.tick(o ? [{ id: 'a', ...o }] : []); };
  tick(10, { power: 0 });
  tick(200, { power: 280 });
  const was = s.stamina('a', 240).at(-1)[0];
  assert.equal(s.stamina('a', 240)[5], null, 'not yet riding');
  tick(60);
  assert.equal(s.stamina('a', 240).at(-1), null, 'not heard');
  tick(1, { power: 280 });
  assert.ok(Math.abs(s.stamina('a', 240).at(-1)[0] - was) < 0.01, 'goes on from there');
  assert.ok(s.stamina('a', 300).at(-1)[0] > was + 0.2, 'stronger than thought');
  const n = s.numbers('a', { ftp: 240 }), [cut] = s.slices('a', 1, 1, { ftp: 240 });
  assert.ok(n.left === n.lowest && Math.abs(cut.left - n.left) < 1e-9);
  assert.equal(n.beats, null, 'no heart rate');
});

test('how far the heart beats from what one expects, only once it has settled and there is enough of it', () => {
  const t = new Team(), s = new Study(t), x = { ftp: 200, lthr: 170 }, go = (n, hr) => { for (let i = 0; i < n; i++) t.tick([{ id: 'a', power: 150, hr }]); };
  go(120, 90); // still on its way up
  go(200, Math.round(usual(0.75, 170)) + 8);
  assert.equal(s.numbers('a', x).beats, null);
  go(200, Math.round(usual(0.75, 170)) + 8);
  assert.equal(s.numbers('a', x).beats, 8);
  assert.equal(s.numbers('a', { ftp: 200 }).beats, null, 'of who gave no threshold or maximum');
  assert.equal(s.numbers('a', { ...x, beat: 180 }).beats, 0, 'against one’s own earlier rides, where those are shared');
});

// A heart that beats as if its threshold were 158: a ride of it says so, whatever the watts.
test('the usual heart rate of a rider’s own rides: the middle of three or more that tell something', () => {
  const past = (share, lthr, secs = 900) => Array.from({ length: secs }, () => [200 * share, Math.round(usual(share, lthr))]);
  const rides = [past(0.6, 158), past(0.75, 158), past(0.9, 175)];
  assert.equal(ownLine(rides, 200), 158, 'one off day does not move it');
  assert.equal(ownLine(rides.slice(1), 200), 0, 'two are too few');
  assert.equal(ownLine([...rides.slice(1), past(0.7, 158, 300)], 200), 0, 'too short a ride tells nothing');
  assert.equal(ownLine([...rides.slice(1), past(0.7, 158).map(([w]) => [w, 0])], 200), 0, 'nor does one without heart rate');
});
