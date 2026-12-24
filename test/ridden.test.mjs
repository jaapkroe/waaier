import test from 'node:test';
import assert from 'node:assert/strict';
import { spot } from '../web/js/engine/world/maths.js';
import { near, world } from './small-world.mjs';

// Which of the map's roads ours rides (web/js/engine/world/ridden.js), and
// that they lie on our line there.
const at = (way, step = 10) => {
  const pts = [way[0]];
  for (let i = 1; i < way.length; i++) {
    const [[a, b], [c, d]] = [way[i - 1], way[i]], k = Math.round(Math.hypot(c - a, d - b) / step);
    for (let j = 1; j <= k; j++) pts.push([a + ((c - a) * j) / k, b + ((d - b) * j) / k]);
  }
  return pts;
};
const laid = (way, roads, more = {}) => world({ z: () => 100, k: 'residential', pts: at(way), roads: roads.map(([k, ...pts]) => [k, null, pts]), ...more }).W;
// Of each road of the map we ride: how much of it, m, and how far our line lies from it there, at most; of the samples `of` says.
const ridden = (W, r) => r[2].reduce((m, p, i) => m + (i && W.rides(r[2][i - 1], p) !== undefined ? Math.hypot(p[0] - r[2][i - 1][0], p[1] - r[2][i - 1][1]) : 0), 0);
const off = (W, of = () => true) => {
  const lines = W.world.roads.flatMap(([, , pts]) => pts.slice(1).map((p, i) => [pts[i], p]).filter(([a, b]) => W.rides(a, b) !== undefined));
  return Math.max(...W.road.filter(of).map(p => Math.min(...lines.map(([[a, b], [c, d]]) => {
    const l = (c - a) ** 2 + (d - b) ** 2 || 1, t = Math.max(0, Math.min(1, ((p.x - a) * (c - a) + (p.y - b) * (d - b)) / l));
    return Math.hypot(a + (c - a) * t - p.x, b + (d - b) * t - p.y);
  }))));
};

test('the road we ride lies on our line, with the roads that end on it; one beside it stays where it is', () => {
  // The map has it a metre and a half aside, and in long pieces.
  const W = laid([[0, 0], [0, 600]], [['residential', [1.5, -50], [1.5, 200], [1.5, 640]], ['service', [1.5, 200], [60, 200]], ['footway', [8, 0], [8, 600]]]), [road, side, foot] = W.world.roads;
  near(ridden(W, road), 600, 5, 'ridden from end to end');
  assert.ok(off(W) < 0.1, `${off(W)} m off`);
  assert.equal(spot(side[2][0]), spot(road[2].find(p => Math.abs(p[1] - 200) < 0.1)), 'one point where they meet');
  near(side[2][0][0], 0, 0.01);
  assert.deepEqual([ridden(W, side), ridden(W, foot), foot[2]], [0, 0, [[8, 0], [8, 600]]]);
  assert.deepEqual([...W.passes.values()].flat().map(p => [p.on, Math.round(p.bend)]), [[true, 0]]);
});

test('where we turn off a road both keep their place, and it is known that we do', () => {
  const W = laid([[0, 0], [0, 300], [250, 300]], [['residential', [0, 0], [0, 300], [0, 640]], ['residential', [0, 300], [280, 300]]]), [main, side] = W.world.roads, turn = W.passes.get(spot([0, 300]));
  assert.equal(turn.length, 1);
  assert.ok(!turn[0].on && Math.abs(turn[0].bend - 90) < 2, JSON.stringify(turn));
  near(ridden(W, main), 300, 5);
  near(ridden(W, side), 250, 5);
  assert.ok(main[2].some(p => p[0] === 0 && p[1] === 300) && side[2][0][0] === 0, 'the point is where the map has it');
  assert.ok(off(W, p => Math.hypot(p.x, p.y - 300) > 25) < 0.1);
});

test('there and back, and a lap over its start, ride one road, each time', () => {
  const back = laid([[0, 0], [0, 400], [0, 0]], [['residential', [0, -20], [0, 420]]]);
  near(ridden(back, back.world.roads[0]), 400, 5);
  const ring = [[0, 200], [0, 300], [200, 300], [200, 100], [0, 100], [0, 200]], lap = laid(ring, [['residential', ...ring.slice(1, 5), ring[1]]], { loop: true });
  near(lap.world.roads.reduce((m, r) => m + ridden(lap, r), 0), 800, 15);
  assert.ok(off(lap, p => p.d > 5 && p.d < 750) < 0.3, `${off(lap, p => p.d > 5 && p.d < 750)} m off`);
});

test('on a bridge of ours its road is cut, and where the map has no road there is one of ours', () => {
  const deep = (x, y) => 100 - 12 * Math.min(1, Math.max(0, (y - 235) / 15) * Math.max(0, (365 - y) / 15));
  const over = world({ z: deep, runs: () => 100, k: 'residential', roads: [['residential', null, [[0, 0], [0, 240]]], ['residential', null, [[0, 240], [0, 360]], 1], ['residential', null, [[0, 360], [0, 640]]]] }).W;
  const decks = over.world.roads.filter(r => r[3] === 1);
  assert.ok(over.sides.filter(r => r.bridge === 1).every(r => r.ours), 'the deck is ours');
  near(decks.reduce((m, r) => m + ridden(over, r), 0), over.deck.reduce((n, v) => n + v, 0) * 2.5, 5);
  const gap = laid([[0, 0], [0, 600]], [['residential', [0, 0], [0, 200]], ['residential', [0, 400], [0, 640]], ['service', [0, 300], [50, 300]]]), own = gap.world.roads.at(-1);
  near(ridden(gap, own), 200, 6, 'as long as the gap');
  assert.ok(own[0] === 'residential' && off(gap) < 0.1 && own[2].some(p => spot(p) === spot([0, 300])), 'with a point where another comes to it');
  // Nor does it take a path beside it for the road.
  const none = laid([[0, 0], [0, 600]], [['footway', [4, 0], [4, 600]]]);
  assert.equal(ridden(none, none.world.roads[0]), 0);
});
