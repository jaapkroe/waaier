import test from 'node:test';
import assert from 'node:assert/strict';
import { ghostOf } from '../web/js/engine/ghost.js';
import { Splits } from '../web/js/engine/race.js';
import { startOf, unpack } from '../web/js/engine/route.js';
import { ROADS } from './roads.mjs';

const road = id => unpack(ROADS.find(r => r.id === id));
// A ride from behind the line, a sample a second, at speed(lap) m/s: its samples, and the times of its laps as the ride has them.
function ridden(route, speed, laps) {
  const every = route.loop ? route.total : 2 * route.total, clock = new Splits(route), samples = [], times = [];
  for (let d = startOf(route) - 6, t = 0; d < startOf(route) + laps * every + 40; t++) {
    samples.push([t, 200, 90, 140, 8, Math.round(d * 10) / 10]);
    const next = d + speed(Math.max(0, Math.floor((d - startOf(route)) / every)), t);
    times.push(...clock.step(d, next, t, t + 1).filter(x => x.id === 'lap').map(x => x.secs));
    d = next;
  }
  return { samples, times };
}

// The ride the record is of comes back as it was: of three laps the fastest, at the line as the clock starts, where it was at any second
// and when at any metre, and gone once it is round.
test('my best lap rides again', () => {
  for (const id of ['boxmeer', 'nocturne']) {
    const route = road(id), { samples, times } = ridden(route, (lap, t) => [8, 11, 9][lap] + Math.sin(t / 7), 3), best = Math.min(...times);
    assert.equal(times.length, 3);
    const g = ghostOf(samples, route, Math.round(best * 10) / 10);
    assert.ok(Math.abs(g.secs - best) < 0.3 && Math.abs(g.long - route.total) < 1e-9, `${id}: ${g.secs} for ${best}`);
    assert.deepEqual([g.at(0), g.at(-1), g.at(g.secs + 1)], [0, null, null]);
    assert.ok(Math.abs(g.at(g.secs) - route.total) < 1e-6);
    for (const t of [3.3, 47.5, g.secs * 0.7]) assert.ok(Math.abs(g.when(g.at(t)) - t) < 0.01 && Math.abs(g.at(t) / t - 11) < 3.5, `${t} s: ${g.at(t)} m`);
    assert.equal(ghostOf(samples, route, best - 20), null, 'a time this ride does not have');
  }
});

// A road that is no loop is timed on the way out only, though one rides it back.
test('on a road there and back, the way out', () => {
  const route = road('riosa');
  assert.ok(!route.loop);
  const { samples, times } = ridden(route, () => 14, 1), g = ghostOf(samples, route, times[0]);
  assert.equal(times.length, 1);
  assert.ok(Math.abs(g.secs - times[0]) < 0.3 && Math.abs(g.at(100) - 1400) < 1);
  assert.equal(ghostOf([], route, 100), null);
});
