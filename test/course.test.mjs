// The profile's riders and scale, and the clock.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ZOOMS, pile, scale, stacks } from '../web/js/view/course.js';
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

test('my letter reads in a tight stack: the dot above mine stays up, the front-most still on top', () => {
  const R = 9;
  const st = (n, m) => stacks(Array.from({ length: n }, (_, i) => ({ x: 100 - i, d: 100 - i, me: i === m })), 16)[0];
  // The road high up: no room to spread, R/2 apart, as before when I am in front.
  const top = pile(st(3, 0), R + 1, R, 60);
  assert.deepEqual(top.ys.map(y => Math.round(y * 10) / 10), [10, 14.5, 19]);
  // Me last of three: the one above me 1.4 R up, the front two tight, all in the canvas.
  const last = pile(st(3, 2), R + 1, R, 60);
  assert.deepEqual(last.shown.map(o => o.me), [false, false, true], 'the order stays');
  assert.ok(last.ys[2] - last.ys[1] >= 1.4 * R - 1e-9);
  assert.ok(last.ys[0] - R >= 1 && last.ys[2] + R <= 60);
  // Me in the middle: room above me, the one behind me may hide under me.
  const mid = pile(st(3, 1), R + 1, R, 60);
  assert.ok(mid.ys[1] - mid.ys[0] >= 1.4 * R - 1e-9);
  // A low canvas has no room for three so: the front one and me, +2.
  const low = pile(st(4, 3), R + 1, R, 34);
  assert.deepEqual(low.shown.map(o => o.d), [100, 97]);
  assert.equal(low.more, 2);
  assert.ok(low.ys[1] - low.ys[0] >= 1.4 * R - 1e-9 && low.ys[1] + R <= 35);
  // On the road with room to spare: as before, up to 1.6 R apart.
  const room = pile(st(3, 2), 50, R, 60);
  assert.deepEqual(room.ys.map(y => Math.round(y * 10) / 10), [21.2, 35.6, 50]);
});

test('the clock goes round 24 hours, in every language', () => {
  assert.equal(fmt.clock(new Date(2026, 11, 12, 7, 5)), '07:05');
  assert.equal(fmt.clock(new Date(2026, 11, 12, 19, 45)), '19:45');
  assert.equal(fmt.clock(new Date(2026, 11, 12, 0, 0)), '00:00');
});
