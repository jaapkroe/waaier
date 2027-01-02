// What the coach’s screen keeps of each rider (engine/team.js) and makes of it (study.js): the numbers, the intervals, the changes and the gaps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Study } from '../web/js/engine/study.js';
import { Team } from '../web/js/engine/team.js';
import { stats } from '../web/js/engine/recorder.js';

// n seconds of one rider with these numbers, in this step.
const ride = (t, n, o, step = -1) => { for (let i = 0; i < n; i++) t.tick([{ id: 'a', ...o }], step); };

test('a rider’s numbers are those their own phone makes of the ride', () => {
  const t = new Team(), mine = [];
  ride(t, 20, { power: 0 }); // stood still before the first turn of the pedals: no part of the ride
  for (let i = 0; i < 400; i++) {
    const [power, cadence, hr] = [i % 60 < 30 ? 300 : 120, 90, 120 + Math.floor(i / 10)];
    t.tick([{ id: 'a', power, cadence, hr, aim: 0 }]);
    mine.push([i, power, cadence, hr, 0, 0, null, null, 0]);
  }
  const s = stats(mine, 250), n = new Study(t).numbers('a', { ftp: 250, maxhr: 190 });
  for (const k of ['secs', 'power', 'np', 'tss', 'if', 'kj', 'cadence', 'hr', 'best5', 'best60', 'best300']) assert.equal(n[k], s[k], k);
  assert.equal(n.top, s.maxHr);
  assert.equal(n.share, s.hr / 190);
  assert.equal(new Study(t).numbers('b', { ftp: 250 }), null, 'of who was never heard nothing');
});

test('the intervals against their target, over and under as one, paused or ridden again', () => {
  const t = new Team(), reps = [[1, 2], [3, 5], [6, 7]];
  ride(t, 60, { power: 100, aim: 100 }, 0);
  ride(t, 30, { power: 200, aim: 250, hr: 150, cadence: 90 }, 1);
  ride(t, 10, { power: 100, aim: 100 }, 2);
  ride(t, 20, { power: 248, aim: 250, hr: 160, cadence: 95 }, 1); // a step back: this time counts
  ride(t, 30, { power: 0 }); // the workout paused
  ride(t, 20, { power: 252, aim: 250, hr: 160, cadence: 95 }, 1);
  ride(t, 10, { power: 100, aim: 100 }, 2);
  ride(t, 30, { power: 300, aim: 260 }, 3);
  ride(t, 30, { power: 260, aim: 220 }, 4);
  const [one, two, three] = new Study(t).reps('a', reps);
  assert.deepEqual([one.secs, one.watts, one.aim, one.state, one.hr, one.cadence], [40, 250, 250, 'good', 160, 95]);
  assert.deepEqual([two.secs, two.watts, two.aim, two.state, two.way], [60, 280, 240, 'far', -1]);
  assert.equal(three, null, 'not ridden yet');
});

test('how long off target, and what changed over the last half minute', () => {
  const t = new Team();
  ride(t, 40, { power: 200, aim: 200, hr: 140 }, 0);
  assert.deepEqual(new Study(t).off('a'), { secs: 0, way: 0 });
  assert.equal(new Study(t).change('a'), null, 'too soon to tell');
  ride(t, 30, { power: 170, aim: 200, hr: 150 }, 0);
  assert.deepEqual(new Study(t).change('a'), { power: -30, hr: 10 });
  const { secs, way } = new Study(t).off('a');
  assert.ok(secs >= 28 && secs <= 30 && way === 1, `${secs} s ${way}`);
  ride(t, 30, { power: 260, aim: 260, hr: 150 }, 1);
  assert.equal(new Study(t).change('a').power, null, 'the target went up, so the watts say nothing');
  assert.equal(new Study(t).off('a').secs, 0);
});

test('who rode and is heard no more is silent, until heard again', () => {
  const t = new Team(), none = n => { for (let i = 0; i < n; i++) t.tick([]); };
  none(20);
  ride(t, 30, { power: 150 });
  none(4);
  assert.equal(t.silent('a'), 0);
  none(40);
  assert.equal(t.silent('a'), 44);
  ride(t, 1, { power: 150 });
  assert.equal(t.silent('a'), 0);
  assert.equal(t.silent('b'), 0, 'who never rode is not missed');
  assert.equal(new Study(t).numbers('a', { ftp: 200 }).secs, 31, 'only what was heard counts');
});

test('the heart that rises for the same watts, only of a ride long enough to tell', () => {
  const t = new Team();
  ride(t, 600, { power: 200, hr: 140 });
  assert.equal(new Study(t).numbers('a', { ftp: 250 }).drift, null);
  ride(t, 900, { power: 200, hr: 154 });
  const { drift } = new Study(t).numbers('a', { ftp: 250 });
  assert.ok(drift > 0.05 && drift < 0.1, String(drift));
});

test('a graph has the same seconds for every rider, with what is missing left open', () => {
  const t = new Team();
  for (let i = 0; i < 100; i++) t.tick([{ id: 'a', power: i }, ...(i < 50 ? [] : [{ id: 'b', power: 10, hr: 120 }])]);
  const [a, b] = ['a', 'b'].map(id => new Study(t).slices(id, 0, 10));
  assert.deepEqual(a.map(x => x.t), b.map(x => x.t));
  assert.deepEqual(b.map(x => x.w), [null, null, null, null, null, 10, 10, 10, 10, 10]);
  assert.equal(a[0].hr, null);
  assert.equal(new Study(t).slices('a', 20, 10)[0].w, 80.5, 'the last 20 s');
  assert.equal(new Study(t).slices('a', 200, 10).length, 10, 'of a span not ridden yet the rest is still open');
});
