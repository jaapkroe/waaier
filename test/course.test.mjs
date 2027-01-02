// The profile's riders and scale, and the clock.
import assert from 'node:assert/strict';
import test from 'node:test';
import { spans } from '../web/js/engine/lines.js';
import { Trail } from '../web/js/engine/race.js';
import { NEAR, apart, blowing, pile, scale, scaleAt, secs, stacks, tags } from '../web/js/view/course.js';
import { fmt, slopeColour } from '../web/js/ui.js';

test('every rider at the real place; too close together, one stack there, the front on top', () => {
  const at = (n, x, more = {}) => ({ n, x, d: x, ...more });
  const s = stacks([at('a', 100), at('d', 200), at('b', 92), at('c', 85)], 16);
  assert.deepEqual(s.map(st => st.x), [200, 100], 'where they ride, the one most ahead');
  assert.deepEqual(s.map(st => st.shown.map(o => o.n)), [['d'], ['a', 'b', 'c']]);
  assert.deepEqual(s.map(st => st.more), [0, 0]);
  // Not a chain: 16 px from the first of a stack starts the next.
  assert.deepEqual(stacks([at('a', 100), at('b', 90), at('c', 80), at('d', 70)], 16).map(st => [st.x, st.shown.length]), [[100, 2], [80, 2]]);
});

// What the profile lights up: a climb in each lap of a loop, also one over its start; on a road there and back only on the way there.
test('where a stretch lies on the way as ridden', () => {
  const loop = { loop: true, total: 1000 }, road = { loop: false, total: 1000 }, climb = { from: 200, to: 400 };
  assert.deepEqual(spans(loop, climb, 0, 1000), [[200, 400]]);
  assert.deepEqual(spans(loop, climb, 300, 1500), [[300, 400], [1200, 1400]], 'from within it, and the next lap');
  assert.deepEqual(spans(loop, { from: 900, to: 1100 }, 0, 1000), [[0, 100], [900, 1000]], 'the sprint over the start');
  assert.deepEqual(spans(road, climb, 0, 3000), [[200, 400], [2200, 2400]], 'not on the way back');
  assert.deepEqual(spans(road, climb, -500, 100), []);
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

// Up is ahead: the arrow points where the air goes, and the words say where it comes from.
test('the arrow of the wind turns with the way I ride', () => {
  const at = (head, side) => { const { turn, from } = blowing({ head, side }); return [((turn % 360) + 360) % 360, from]; };
  assert.deepEqual([[6, 0], [0, -6], [-6, 0], [0, 6]].map(x => at(...x)), [[180, 0], [270, 2], [0, 4], [90, 6]], 'against me, from the right, with me, from the left');
  assert.deepEqual([[4, -4], [-4, -4], [-4, 4], [4, 4]].map(x => at(...x)), [[225, 1], [315, 3], [45, 5], [135, 7]]);
});

test('the profile shows the 1.5 km around me, 500 m of it behind me; the scale bar a round length', () => {
  assert.deepEqual([NEAR.back, NEAR.len], [500, 1000]);
  assert.equal(NEAR.back % NEAR.step, 0, 'a height just where I am');
  assert.deepEqual([1500, 8800, 21000, 120000].map(scale), [200, 2000, 5000, 20000]);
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

test('between two groups the gap in seconds, from the last of the one ahead to the first of the one behind', () => {
  const at = (x, d, more = {}) => ({ x, d, ...more });
  // 1 m a pixel: two at 300 and 290 m, one alone at 200, me with one more at 100 and 95.
  const sts = stacks([at(300, 300, { speed: 10 }), at(290, 290, { speed: 10 }), at(200, 200, { speed: 8 }), at(100, 100, { speed: 10, me: true }), at(95, 95)], 16);
  assert.deepEqual(sts.map(st => st.all.length), [2, 1, 2]);
  assert.deepEqual(apart(sts, 1), [90 / 8, 100 / 10], 'the metres at the speed of the one behind');
  assert.deepEqual(['', '1 s', '12 s', '59 s', '1:00', '1:05:00'], [0.4, 1, 11.6, 59.4, 59.6, 3900].map(secs));
  // Where each was when, as the race box: how long ago the one ahead was where the one behind is.
  const trail = new Trail();
  for (let t = 0; t <= 30; t++) trail.add(t * 10, t);
  const [b] = apart(stacks([at(290, 290, { trail }), at(200, 200, { speed: 8 })], 16), 1, 31);
  assert.equal(b, 11, 'at 200 m at 20 s, 31 now');
  // On the whole route of a loop one a lap ahead is near on the canvas, far on the road: no gap there.
  assert.deepEqual(apart(stacks([at(150, 5150, { speed: 10 }), at(100, 100, { speed: 10 })], 16), 1), [null]);
  // Ridden back, further on is to the left: the gap all the same.
  assert.deepEqual(apart(stacks([at(150, 9850, { speed: 10 }), at(100, 9900, { speed: 10 })], 16), 1), [5]);
});

test('a gap goes between the groups, clear of the finish post and the scale bar, or not at all', () => {
  const road = () => 40;
  const hgt = 50;
  // In the middle of the room, on the road.
  assert.deepEqual(tags([{ from: 100, to: 160, w: 30 }], [], road, hgt), [{ x: 130, y: 30 }]);
  // No room: none.
  assert.deepEqual(tags([{ from: 100, to: 125, w: 30 }], [], road, hgt), [null]);
  // The finish post in the middle: beside it, on the side nearest the middle.
  const post = { x0: 124, y0: 0, x1: 136, y1: hgt };
  assert.deepEqual(tags([{ from: 80, to: 170, w: 30 }], [post], road, hgt), [{ x: 109, y: 30 }]);
  // The post leaves no room either side: none.
  assert.deepEqual(tags([{ from: 100, to: 160, w: 30 }], [post], road, hgt), [null]);
  // The scale bar under it: lifted over the bar.
  const bar = { x0: 90, y0: 30, x1: 200, y1: hgt };
  assert.deepEqual(tags([{ from: 100, to: 160, w: 30 }], [bar], road, hgt), [{ x: 130, y: 21 }]);
  // Too low a canvas to lift it, but room beside the bar: there.
  assert.deepEqual(tags([{ from: 40, to: 160, w: 30 }], [{ ...bar, y0: 14, y1: 34 }], () => 34, 34), [{ x: 75, y: 24 }]);
  // Each room its own: the one with no place is left out, the rest stays.
  assert.deepEqual(tags([{ from: 0, to: 20, w: 30 }, { from: 40, to: 80, w: 30 }], [], road, hgt), [null, { x: 60, y: 30 }]);
});

test('the scale bar gives way to riders low at the right: to the top, unless they are there too', () => {
  const at = piles => scaleAt(piles, 300, 80);
  assert.equal(at([]), 75);
  assert.equal(at([{ r: 340, ys: [66] }]), 15, 'one low in the corner');
  assert.equal(at([{ r: 340, ys: [40] }, { r: 200, ys: [66] }]), 75, 'one over it, and one low beside it');
  assert.equal(at([{ r: 340, ys: [20, 66] }]), 75, 'a pile over all of it');
});

test('the clock goes round 24 hours, in every language', () => {
  assert.equal(fmt.clock(new Date(2026, 11, 12, 7, 5)), '07:05');
  assert.equal(fmt.clock(new Date(2026, 11, 12, 19, 45)), '19:45');
  assert.equal(fmt.clock(new Date(2026, 11, 12, 0, 0)), '00:00');
});

test('a flat road, a little down by the metre, is 0.0% and no less', () => {
  assert.deepEqual([fmt.num(-0.04, 1), fmt.num(-0.4), fmt.num(-0), fmt.num(-0.06, 1), fmt.num(0.04, 1)], ['0.0', '0', '0', '-0.1', '0.0']);
});

// Who sees no red from green still sees which is the steeper: each colour up a climb is darker than the one before.
test('a steeper slope is darker, to 12% and more', () => {
  const light = g => { const c = slopeColour(g); return [1, 3, 5].reduce((sum, i, k) => sum + (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2 * [0.2126, 0.7152, 0.0722][k], 0); };
  const climb = [0.03, 0.06, 0.09, 0.13].map(light);
  for (let i = 1; i < climb.length; i++) assert.ok(climb[i] < climb[i - 1] * 0.75, climb.map(x => x.toFixed(2)).join(' '));
});
