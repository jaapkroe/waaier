// What the ride's graph of the goals draws (web/js/engine/goals.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { asked, held, reach, rode } from '../web/js/engine/goals.js';

test('what a workout asks step by step, and a goal of one\'s own until the next', () => {
  const w = { steps: [{ s: 60, p: [0.5, 0.7] }, { s: 30, p: 0.7, rpm: 105 }, { s: 30, free: true, p: 0.5 }] };
  assert.deepEqual(asked(w, x => !x.free && x.p), [[0, 60, 0.5, 0.7], [60, 90, 0.7, 0.7]], 'a ramp, a step, and nothing where one rides free');
  assert.deepEqual(asked(w, x => x.rpm), [[60, 90, 105, 105]]);
  assert.deepEqual(held([[10, 200], [40, 220], [40, 230]], 600), [[10, 40, 200, 200], [40, 600, 230, 230]], 'two in one second: the last');
});

test('what was ridden: averages of 5 s, broken where nothing was measured', () => {
  const s = Array.from({ length: 20 }, (_, i) => [i, i < 10 ? 100 : 200, i >= 5 && i < 10 ? 0 : 90]);
  assert.deepEqual(rode(s, 1, 0, { zero: true }), [[[2.5, 100], [7.5, 100], [12.5, 200], [17.5, 200]]]);
  assert.deepEqual(rode(s, 2, 0), [[[2.5, 90]], [[12.5, 90], [17.5, 90]]]);
  assert.deepEqual(rode(s, 1, 12), [[[12.5, 200], [17.5, 200]]], 'from the slice that second is in');
});

test('how high the graph reaches: with room for who rides over it, up to twice as high', () => {
  const ask = [[0, 60, 1, 1]], top = x => reach('w', ask, [[[2.5, x]]])[1];
  assert.deepEqual([0.9, 1, 9].map(x => Math.round(top(x) * 100)), [110, 110, 220]);
  assert.ok(top(1.5) >= 1.5 && top(1.5) < 1.7);
  assert.deepEqual(reach('w', [], []), [0, 1.1], 'nothing asked: by the FTP');
  assert.deepEqual(reach('rpm', [[0, 60, 85, 85], [60, 90, 105, 105]]), [60, 130]);
});
