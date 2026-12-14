// The profile's riders and scale, and the clock.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ZOOMS, scale, stacks } from '../web/js/view/course.js';
import { fmt } from '../web/js/ui.js';

test('every rider at the real place; too close together, one stack there, the front on top', () => {
  const at = (n, x, more = {}) => ({ n, x, d: x, ...more });
  const s = stacks([at('a', 100), at('d', 200), at('b', 92), at('c', 85)], 16);
  assert.deepEqual(s.map(st => st.x), [200, 100], 'where they ride, the one most ahead');
  assert.deepEqual(s.map(st => st.shown.map(o => o.n)), [['d'], ['a', 'b', 'c']]);
  assert.deepEqual(s.map(st => st.more), [0, 0]);
  // Not a chain: 16 px from the first of a stack starts the next.
  assert.deepEqual(stacks([at('a', 100), at('b', 90), at('c', 80), at('d', 70)], 16).map(st => [st.x, st.shown.length]), [[100, 2], [80, 2]]);
});

test('a stack shows three at most, me always among them, and how many more', () => {
  const group = Array.from({ length: 6 }, (_, i) => ({ n: 'abcdef'[i], x: 100 - i, d: 100 - i, me: i === 4 }));
  const [st] = stacks(group, 16);
  assert.deepEqual(st.shown.map(o => o.n), ['a', 'b', 'e'], 'the front two, and me behind them');
  assert.equal(st.more, 3);
  assert.equal(st.x, 100);
  const [front] = stacks(group.map(o => ({ ...o, me: o.n === 'b' })), 16);
  assert.deepEqual(front.shown.map(o => o.n), ['a', 'b', 'c']);
  // Ridden back on the whole route, further on the road is to the left: still the front on top.
  const [back] = stacks([{ n: 'a', x: 50, d: 9000 }, { n: 'b', x: 55, d: 8990 }], 16);
  assert.deepEqual(back.shown.map(o => o.n), ['a', 'b']);
});

test('the profile shows 200 m or 2 km around me, me at a third of it; the scale bar a round length', () => {
  assert.equal(ZOOMS.close.back + ZOOMS.close.len, 200);
  assert.equal(ZOOMS.near.back + ZOOMS.near.len, 2000);
  for (const z of Object.values(ZOOMS)) {
    assert.ok(Math.abs(z.back / (z.back + z.len) - 1 / 3) < 0.01, 'me at a third: who comes behind in view');
    assert.equal(z.back % z.step, 0, 'a height just where I am');
  }
  assert.equal(ZOOMS.near.step, 10, 'as many heights to draw as before');
  assert.deepEqual([200, 2000, 8800, 21000, 120000].map(scale), [50, 500, 2000, 5000, 20000]);
});

test('the clock goes round 24 hours, in every language', () => {
  assert.equal(fmt.clock(new Date(2026, 11, 12, 7, 5)), '07:05');
  assert.equal(fmt.clock(new Date(2026, 11, 12, 19, 45)), '19:45');
  assert.equal(fmt.clock(new Date(2026, 11, 12, 0, 0)), '00:00');
});
