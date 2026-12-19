import test from 'node:test';
import assert from 'node:assert/strict';
import { follow } from '../web/js/engine/follow.js';

// Roads in metres, as the bake has them; and a route's points every 10 m along a line.
const road = (line, foot = false) => ({ line: line.flat(), foot });
const points = line => {
  const xs = [], ys = [];
  let left = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1], l = Math.hypot(bx - ax, by - ay);
    for (; left <= l; left += 10) { xs.push(ax + ((bx - ax) * left) / l); ys.push(ay + ((by - ay) * left) / l); }
    left -= l;
  }
  return [xs, ys];
};
const numbers = at => at.map(p => (p ? p[0] : null));

// A long road of which the route rides a part is the route's road there
// (NK 2026 was a cycle path for 530 m of a main road).
test('a route that rides a part of a long road, and turns off it, rides each of the two', () => {
  const roads = [road([[-2000, 0], [0, 0], [200, 0], [2000, 0]]), road([[200, 0], [200, 2000]])];
  const at = follow(roads, ...points([[0, 0], [200, 0], [200, 200]]));
  assert.deepEqual(numbers(at.slice(0, 20)), Array(20).fill(0));
  assert.deepEqual(numbers(at.slice(21)), Array(at.length - 21).fill(1));
  assert.ok(Math.abs(at[5][1] - 2050) < 0.01, `and where along it: ${at[5][1]} m`);
});

// The Waalkade at Nijmegen: a cycle path, the road 4 m beside it, a path on
// its other side; the route's points up to 2.5 m off, towards the road.
test('a route on a cycle path is not on the road beside it, also where its points lie nearer that', () => {
  const roads = [road([[-50, 0], [0, 0], [300, 0], [400, 0]]), road([[-50, 4], [0, 4], [300, 4], [400, 4]]), road([[-50, -3], [400, -3]], true)];
  const [xs, ys] = points([[0, 0], [300, 0]]);
  for (let i = 12; i < 15; i++) ys[i] = 2.5;
  assert.deepEqual(numbers(follow(roads, xs, ys)), Array(xs.length).fill(0));
});

// A road it crosses lies nearer to one of its points than its own.
test('a road the route crosses is not its own there', () => {
  const roads = [road([[0, 1], [100, 1], [200, 1]]), road([[100, -80], [100, 1], [100, 80]])];
  assert.deepEqual(numbers(follow(roads, ...points([[0, 0], [200, 0]]))), Array(21).fill(0));
});

// Off the map's roads there is none, and past them it goes on; nor does a
// gap between two roads that do not join stop it.
test('where no road is near there is none, and after a gap it goes on', () => {
  const roads = [road([[0, 0], [100, 0]]), road([[105, 0], [200, 0]]), road([[400, 0], [500, 0]])];
  const at = numbers(follow(roads, ...points([[0, 0], [500, 0]])));
  assert.deepEqual([at[5], at[15], at[30], at[45]], [0, 1, null, 2]);
  assert.deepEqual(follow([], [0, 10], [0, 0]), [null, null]);
});
