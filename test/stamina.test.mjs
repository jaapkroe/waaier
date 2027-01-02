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
  const left = ftp => s.stamina('a', { ftp }).out.map(x => x && x[0]), was = left(240).at(-1);
  assert.equal(left(240)[5], null, 'not yet riding');
  tick(60);
  assert.equal(left(240).at(-1), null, 'not heard');
  tick(1, { power: 280 });
  assert.ok(Math.abs(left(240).at(-1) - was) < 0.01, 'goes on from there');
  assert.ok(left(300).at(-1) > was + 0.2, 'stronger than thought');
  const n = s.numbers('a', { ftp: 240 }), [cut] = s.slices('a', 1, 1, { ftp: 240 });
  assert.ok(n.left === n.lowest && Math.abs(cut.left - n.left) < 1e-9);
  assert.deepEqual([n.beats, n.today], [null, null], 'no heart rate');
});

// The FTP of today at the end of a ride at one share of the FTP, the heart rising from `from` s on to `up` more of it at the end, against its own start.
const risen = (share, secs, from, up) => {
  const s = new Stamina(FTP), beats = usual(share, 170);
  for (let t = 0; t < secs; t++) s.add(FTP * share, beats * (1 + Math.max(0, up * (t - from) / (secs - from))));
  return s;
};

// Stevenson et al. (2022), Eur J Appl Physiol: two hours at 90% of the first threshold took 8.2% more beats at the end than after 15 minutes, and
// 10.0 ± 5.8% of the power at that threshold. Wingo et al. (2005): 12% more in 30 minutes of heat, and 19% of the VO2max.
test('the FTP of today falls as much with the heart rate as was measured of riders', () => {
  for (const share of [0.6, 0.65, 0.7, 0.75]) assert.ok(Math.abs(risen(share, 7200, 900, 0.082).today - 0.9) < 0.02, String(share));
  const heat = risen(0.82, 2700, 900, 0.12).today;
  assert.ok(heat > 0.81 && heat < 0.89, `more careful than measured: ${heat}`);
  assert.equal(risen(0.7, 7200, 900, 0).today.toFixed(2), '1.00');
  assert.ok(risen(0.7, 7200, 900, 0.082).legs < risen(0.7, 7200, 900, 0).legs - 0.03, 'and the legs empty sooner');
});

test('on a day the heart beats faster there is less left of the same workout, on one it beats slower no more', () => {
  const sweet = WORKOUTS.find(w => w.id === 'sweet'), low = more => {
    const s = new Stamina(FTP, 170);
    let least = 1;
    for (const x of sweet.steps) for (let t = 0; t < x.s; t++) {
      const p = [x.p].flat()[0];
      s.add(FTP * p, 170 * (0.273 + 0.74 * p) + more);
      least = Math.min(least, s.left);
    }
    return [s.today, least];
  };
  const [usually, worse, better] = [low(0), low(10), low(-10)];
  assert.ok(Math.abs(usually[0] - 1) < 0.02 && worse[0] < 0.93 && better[0] > 1.05, String([usually, worse, better]));
  assert.ok(worse[1] < usually[1] - 0.05 && Math.abs(better[1] - usually[1]) < 0.01);
  const bad = new Stamina(FTP, 170);
  for (let t = 0; t < 3600; t++) bad.add(FTP * 0.7, 230);
  assert.equal(bad.today, 0.7, 'a strap that counts double');
});

test('after a hard effort the heart says nothing until the watts are even again', () => {
  const s = new Stamina(FTP, 170), at = (share, hr, secs) => { let n = 0; for (let i = 0; i < secs; i++) { s.add(FTP * share, hr); n += s.tells; } return n; };
  assert.equal(at(0.7, 135, 300), 0, 'the start');
  assert.ok(at(0.7, 135, 300) > 150);
  assert.ok(at(1.3, 170, 180) < 20);
  assert.equal(at(0.55, 165, 120), 0, 'easy, with the heart still up');
  assert.ok(at(0.55, 120, 600) > 300);
});

test('how far the heart beats from what one expects, only once it has settled and there is enough of it', () => {
  const t = new Team(), s = new Study(t), x = { ftp: 200, lthr: 170 }, go = (n, hr) => { for (let i = 0; i < n; i++) t.tick([{ id: 'a', power: 150, hr }]); };
  const beat = Math.round(usual(0.75, 170)) + 8;
  go(300, 90); // still on its way up
  go(250, beat);
  assert.equal(s.numbers('a', x).beats, null);
  go(250, beat);
  assert.equal(s.numbers('a', x).beats, 8);
  assert.equal(s.numbers('a', { ...x, beat: 180 }).beats, 0, 'against one’s own earlier rides, where those are shared');
  // Who gave no threshold (90% of the maximum is the app's guess): against the start of this ride.
  go(600, beat + 6);
  const n = s.numbers('a', { ftp: 200, maxhr: 190, lthr: 171 });
  assert.ok(n.beats > 1 && n.beats < 6 && n.today < 0.97, `${n.beats} ${n.today}`);
  assert.equal(s.numbers('a', { ftp: 200 }).beats, n.beats, 'nor a maximum');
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
