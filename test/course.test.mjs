// The profile's riders and scale, and the clock.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ZOOMS, beads, scale } from '../web/js/view/course.js';
import { fmt } from '../web/js/ui.js';

test('riders too close together lie side by side, in their order, about where they ride', () => {
  const x = beads([{ x: 100, n: 'a' }, { x: 101, n: 'b' }, { x: 102, n: 'c' }, { x: 200, n: 'd' }], 16);
  assert.deepEqual(x.map(o => o.n), ['a', 'b', 'c', 'd']);
  assert.deepEqual(x.map(o => o.x), [85, 101, 117, 200], 'the three round where they are; the fourth stays');
  // Kept in at the edges, and still apart.
  assert.deepEqual(beads([{ x: 5 }, { x: 6 }], 16, 9, 300).map(o => o.x), [9, 25]);
  assert.deepEqual(beads([{ x: 299 }, { x: 300 }, { x: 250 }], 16, 9, 300).map(o => o.x), [250, 284, 300]);
  const many = beads(Array.from({ length: 9 }, (_, i) => ({ x: 300 - i * 0.5 })), 16, 9, 300);
  for (let i = 1; i < many.length; i++) assert.ok(many[i].x - many[i - 1].x >= 16 - 1e-9);
});

test('the profile shows 200 m around me, or 2 km ahead; the scale bar a round length', () => {
  assert.equal(ZOOMS.close.back + ZOOMS.close.len, 200);
  assert.equal(ZOOMS.near.back + ZOOMS.near.len, 2000);
  assert.deepEqual([200, 2000, 8800, 21000, 120000].map(scale), [50, 500, 2000, 5000, 20000]);
});

test('the clock goes round 24 hours, in every language', () => {
  assert.equal(fmt.clock(new Date(2026, 11, 12, 7, 5)), '07:05');
  assert.equal(fmt.clock(new Date(2026, 11, 12, 19, 45)), '19:45');
  assert.equal(fmt.clock(new Date(2026, 11, 12, 0, 0)), '00:00');
});
