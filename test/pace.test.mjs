import test from 'node:test';
import assert from 'node:assert/strict';
import { Beat, LATE, LOOK, MANY, Pace, ladder, pictures, since } from '../web/js/engine/pace.js';

// Refreshes of a screen of hz, 20 s of them, each up to shake ms off (the same
// each time), and after a drawn one as many missed as its work takes (work
// ms, and up to `more` on top): how many were drawn a second, over the last ten.
function drawn(hz, { shake = 0, work = 0, more = 0 } = {}) {
  const beat = new Beat(), one = 1000 / hz, at = [];
  let seed = 7, busy = 0;
  const chance = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let k = 0; k * one < 20000; k++) {
    if (k * one < busy) continue;
    const t = k * one + shake * chance();
    if (beat.due(t)) { at.push(k * one); busy = k * one + work + (more && more * Math.abs(chance())); }
  }
  const last = at.filter(t => t >= 10000);
  return { fps: last.length / 10, gaps: new Set(last.slice(1).map((t, i) => Math.round((t - last[i]) / one))) };
}

test('a picture at every so many refreshes, near 30 a second on any screen and never few', () => {
  for (const [hz, fps] of [[30, 30], [60, 30], [75, 37.5], [90, 30], [100, 33.3], [120, 30], [144, 36]]) {
    for (const shake of [0, 0.4]) {
      const got = drawn(hz, { shake });
      assert.ok(Math.abs(got.fps - fps) < 0.4, `${got.fps} a second at ${hz} Hz${shake ? ', its clock shaking' : ''}`);
      assert.equal(got.gaps.size, 1, `at ${hz} Hz evenly: ${[...got.gaps]}`);
    }
  }
  // Work that takes 20 ms of the 33 changes nothing; what takes 40 shows at the next refresh.
  assert.ok(Math.abs(drawn(60, { work: 20 }).fps - 30) < 0.4);
  assert.ok(Math.abs(drawn(60, { work: 40 }).fps - 20) < 0.4);
  // Nor does it on a phone's faster screen, of which the page misses now one refresh and then three: it once took that for a slower screen,
  // and drew after 25 ms and 33 by turns.
  for (const hz of [90, 120]) for (const [work, more] of [[10, 14], [17, 7], [17, 14]]) {
    const got = drawn(hz, { work, more });
    assert.ok(Math.abs(got.fps - 30) < 0.4 && got.gaps.size === 1, `${got.fps} at ${hz} Hz with ${work} to ${work + more} ms of work: ${[...got.gaps]}`);
  }
});

// The page is not woken for refreshes at which nothing is drawn, but for one a picture: a browser asked for a refresh between two gives
// that of the one before, late. `late` ms: how much later than asked it wakes from its sleep. Then the pictures come as evenly.
test('between two pictures the page sleeps, and draws as many', t => {
  for (const [hz, fps] of [[60, 30], [90, 30], [120, 30]]) for (const late of [0, 3]) {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const one = 1000 / hz;
    let now = 0, asked = null, answered = -1, woken = 0;
    const at = [], rest = pictures(d => at.push(d), f => { asked = f; return 1; }, () => { asked = null; }, () => now);
    for (; now < 10000; now++) {
      if (now >= late) t.mock.timers.tick(at.length && now - at.at(-1) < late ? 0 : 1);
      const k = Math.floor(now / one);
      if (asked && k > answered) { const f = asked; asked = null; answered = k; woken++; f(k * one); }
    }
    assert.ok(Math.abs(at.length / 10 - fps) < 0.5, `${at.length / 10} a second at ${hz} Hz`);
    assert.ok(woken <= at.length * 2 + 2, `${woken} times awake for ${at.length} pictures at ${hz} Hz`);
    rest();
    now = at.length;
    t.mock.timers.tick(1000);
    assert.ok(!asked && at.length === now, 'stopped');
    t.mock.timers.reset();
  }
});

// The page comes to a picture some ms sooner or later each time, and works out the ride 20 times a second at moments of its own. What
// moves goes on as far from each picture to the next all the same, also when the ride was worked out just after the picture's time.
test('the road goes on evenly however late the page draws', () => {
  let seed = 3, last = 0, d = 0, was = null;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647, v = 10;
  for (let k = 1; k < 600; k++) {
    const t = (k * 1000) / 30, drawn = t + 1 + 14 * chance(); // when the page draws the picture of t
    while (last + 50 < drawn) { const next = last + 50 + 5 * chance(); d += (v * (next - last)) / 1000; last = next; }
    const at = d + v * since(t, last);
    if (was !== null) assert.ok(Math.abs(at - was - v / 30) < 1e-6, `${at - was} m at picture ${k}`);
    was = at;
  }
  assert.deepEqual([since(5000, 1000), since(1000, 5000)], [0.12, -0.12], 'a ride that stands still is not carried on for ever');
});

// A weak GPU: 10 pictures a second of all that is chosen. It does less
// until it keeps up, more again later when it does, and not to and fro.
// One that misses a refresh now and then does less too: 28 a second is not smooth.
test('how much is drawn follows the frame rate, never more than chosen', () => {
  const p = new Pace([0.5, 0.75, 1, 1.5]);
  let t = 0;
  // `secs` of frames `ms` apart.
  const run = (ms, secs) => { for (const end = t + secs * 1000; t < end; t += ms) p.frame(ms, t); };
  assert.equal(p.step, 1.5, 'the chosen one first');
  run(100, 3.9);
  assert.equal(p.step, 1.5, 'not on a moment');
  run(100, 0.1);
  assert.equal(p.step, 1, 'a step down once it is slow for two looks');
  run(100, 4);
  assert.equal(p.step, 0.5, 'and down to the least, a step a look');
  run(100, 4);
  assert.equal(p.step, 0.5, 'not below it');
  run(25, 10);
  assert.equal(p.step, 0.5, 'keeping up, but it only just had to go down');
  run(25, 120);
  assert.equal(p.step, 1.5, 'later, up again, to the chosen one');
  run(25, 10);
  assert.equal(p.step, 1.5, 'never above it');
  const { n } = p;
  p.frame(5000, t);
  p.frame(NaN, t);
  assert.equal(p.n, n, 'a pause is no frame');
  // Down once more: now it waits two minutes before it tries more.
  while (p.step === 1.5) run(50, 0.05);
  assert.equal(p.step, 1, '20 pictures a second is slow');
  assert.equal(p.until - t, 120000 - 50);
  run(25, 116);
  assert.equal(p.step, 1);
  run(25, 6);
  assert.equal(p.step, 1.5);
  assert.equal(new Pace([1]).step, 1);
  assert.ok(1000 / 30 < LATE - 3 && LATE + 3 < 5 * (1000 / 120), 'on time is in time with room to spare; one refresh too late at 120 Hz is late');
  // `late` of every 60 pictures a refresh of 120 Hz too late, for a minute.
  const some = late => { const q = new Pace([1, 1.5]); q.i = late > MANY * 60 ? 1 : 0; for (let n = 0, now = 0; n < 1800; n++) { const ms = n % 60 < late ? 41.7 : 33.3; q.frame(ms, now += ms); } return q.step; };
  assert.equal(some(8), 1, '29 a second, of which 8 of 60 late: less');
  assert.equal(some(4), 1, 'a few late: no more than it does');
  assert.equal(some(1), 1.5, 'one late, as a piece of the world comes: more again');
});

// As something is built, or another window is busy, pictures come late for a moment. That once took a step for every 7 of them, so that
// 1.4 s of it left the road without its picture for two minutes.
test('a hitch of up to two seconds takes a step at most, whenever it comes', () => {
  for (const secs of [0.5, 1.4, 2]) for (let at = 0; at < LOOK; at += 100) {
    const p = new Pace([1, 2, 3, 4, 5]);
    let t = 0;
    const run = (ms, secs) => { for (const end = t + secs * 1000; t < end; t += ms) p.frame(ms, t); };
    run(33.3, 10 + at / 1000);
    run(50, secs);
    run(33.3, 10);
    assert.ok(p.step >= 4, `${secs} s of it, ${at} ms into a look: ${5 - p.step} steps`);
  }
});

test('less is drawn step by step: pixels, then the grass and people, then the shadows, then pixels again; and on a hot phone', () => {
  const scales = [0.5, 0.75, 1, 1.5, 2];
  assert.deepEqual(ladder(scales, 2).reverse(), [[2, 0], [1.5, 0], [1, 0], [1, 1], [1, 2], [0.75, 2], [0.5, 2]]);
  assert.deepEqual(ladder(scales, 1).reverse(), [[1, 0], [1, 1], [1, 2], [0.75, 2], [0.5, 2]]);
  assert.deepEqual(ladder(scales, 1.25).reverse().slice(0, 3), [[1.25, 0], [1, 0], [1, 1]], 'a screen of its own sharpness');
  assert.deepEqual(ladder(scales, 0.5).reverse(), [[0.5, 0], [0.5, 1], [0.5, 2]], 'the least chosen, still with less to leave out');
  assert.deepEqual(ladder(scales, 2, 1), ladder(scales, 2), 'warm is no matter');
  assert.deepEqual(ladder(scales, 2, 2).at(-1), [1, 1]);
  for (const heat of [3, 4, 6]) assert.deepEqual(ladder(scales, 2, heat).at(-1), [1, 2]);
});
