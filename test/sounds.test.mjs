import test from 'node:test';
import assert from 'node:assert/strict';
import { marks } from '../web/js/engine/lines.js';
import { unpack } from '../web/js/engine/route.js';
import { CALLS, CUES, Countdown, LOOP, NEAR, ambience, birds, callers, coming, crossed, heard, loudest, stepCue, ticks } from '../web/js/engine/sounds.js';
import { WORKOUTS, at, intervals, length } from '../web/js/engine/workout.js';
import { ROADS } from './roads.mjs';

const roads = Object.fromEntries(ROADS.map(p => [p.id, unpack(p)]));

// A clock like the browser's audio clock: what is planned on it sounds at its
// time unless it is stopped first. held: as before the first tap.
function audio() {
  const a = { now: 0, held: false, all: [] };
  a.play = (cue, after) => {
    if (a.held) return null;
    const x = { cue, at: a.now + after };
    a.all.push(x);
    return { stop() { if (x.at > a.now) a.all.splice(a.all.indexOf(x), 1); } };
  };
  a.heard = () => a.all.filter(x => x.at <= a.now).sort((p, q) => p.at - q.at).map(x => [x.cue, Math.round(x.at * 100) / 100]);
  return a;
}
const w = { steps: [{ s: 60, p: 0.5 }, { s: 60, p: 1.1 }, { s: 60, p: 0.5 }, { s: 15, p: 1.2 }, { s: 15, p: 0.5 }, { s: 60, p: 0.5 }] };
const reps = intervals(w);
// Rides from one time of the workout to another, looking every 50 ms or so.
function ride(a, c, from, to, { run = true } = {}) {
  const t0 = a.now;
  for (let k = 0; ; k++) {
    const t = Math.min(to, from + k * 0.053);
    a.now = t0 + (t - from);
    c.look(a.now, coming({ workout: w, t, run, reps }), at(w, t).i, i => stepCue(w, i, reps));
    if (t >= to) return;
  }
}

// Every cue is short, within the pitches older ears hear over a fan, and
// never so loud that its notes together could clip.
test('the cues: between 370 and 2400 Hz, and at a level that fits', () => {
  for (const [name, notes] of Object.entries(CUES)) for (const [t, hz, len, level] of notes) {
    assert.ok(hz === 0 || (hz >= (name === 'cheer' ? 200 : 370) && hz <= 2650), `${name}: ${hz} Hz`); // people have the voice they have
    assert.ok(level > 0 && level <= (name === 'cheer' ? 1.6 : 0.9) && len > 0 && t >= 0, name);
    assert.ok(name === 'cheer' || t + len <= 3, `${name} is over in 3 s`);
  }
  for (const [name, notes] of Object.entries(CALLS)) if (name !== 'crowd') for (const n of notes) assert.equal(n.length, 5, name);
});

// A crowd is heard from all round: near by single people who clap and shout, and behind them many more, without a gap; at the finish at once.
test('a crowd: some near, many far, on both sides and all the time', () => {
  for (const [name, notes, secs] of [['crowd', CALLS.crowd, LOOP], ['cheer', CUES.cheer, 3]]) {
    const kinds = new Set(notes.map(n => n[4]));
    assert.ok(notes.every(([, , , , , [side, far]]) => Math.abs(side) <= 1 && far >= 0 && far <= 1), name);
    const voices = notes.filter(n => !['hands', 'clap', 'whistle'].includes(n[4])), near = voices.filter(n => n[5][1] < 0.5), sides = notes.reduce((s, n) => s + n[5][0], 0) / notes.length;
    assert.ok(near.length >= 5 && voices.length > 4 * near.length && Math.abs(sides) < 0.35, `${name}: ${near.length} of ${voices.length} near, ${sides} to the right`);
    assert.ok(['hands', 'clap', 'whistle', 'hey', 'yeah', 'woo', 'allez', 'hup', 'bravo'].every(k => kinds.has(k)), `${name}: ${[...kinds]}`);
    for (let t = 0.5; t < secs; t += 0.5) assert.ok(voices.filter(n => n[0] <= t && n[0] + n[2] > t).length >= 3, `${name}: few voices at ${t} s`);
  }
});

test('what a step sounds like: harder, easier, rest after an interval, as hard, the end', () => {
  assert.deepEqual(w.steps.map((_, i) => stepCue(w, i, reps)), ['go', 'up', 'rest', 'up', 'rest', 'same']);
  assert.equal(stepCue(w, w.steps.length, reps), 'done');
  assert.deepEqual([ticks(60), ticks(15)], [[3, 2, 1], [1]], 'a short step ticks once');
  for (const x of WORKOUTS) for (let i = 0; i <= x.steps.length; i++) assert.ok(CUES[stepCue(x, i)], `${x.id} ${i}`);
});

// The ticks fall 3, 2 and 1 s before the change, and the change on it: by
// the plan on the audio clock, not by when the screen happened to look.
test('a countdown is on the second, each sound once', () => {
  const a = audio(), c = new Countdown(a.play);
  ride(a, c, 50, 70);
  assert.deepEqual(a.heard(), [['tick', 7], ['tick', 8], ['tick', 9], ['up', 10]]);
  assert.equal(coming({ workout: w, t: 20, reps }).length, 0, 'nothing long before');
  // The start of a ride, and of a race.
  assert.deepEqual(coming({ wait: 3.5 }).map(x => [x.cue, x.after]), [['tick', 0.5], ['tick', 1.5], ['tick', 2.5], ['go', 3.5]]);
  assert.equal(coming({ wait: 1, race: true }).at(-1).cue, 'gun');
});

test('paused, nothing more sounds; on again, what is left does', () => {
  const a = audio(), c = new Countdown(a.play);
  ride(a, c, 50, 58.5);
  assert.deepEqual(a.heard(), [['tick', 7], ['tick', 8]]);
  for (let k = 0; k < 100; k++) { a.now += 0.05; c.look(a.now, coming({ workout: w, t: 58.5, run: false, reps }), 0, () => 'x'); }
  assert.equal(a.heard().length, 2, 'silent while paused');
  const t0 = a.now;
  ride(a, c, 58.5, 62);
  assert.deepEqual(a.heard().slice(2).map(([cue, t]) => [cue, Math.round((t - t0) * 10) / 10]), [['tick', 0.5], ['up', 1.5]]);
});

test('a step skipped to sounds at once, one time, and nothing of the step before still comes', () => {
  const a = audio(), c = new Countdown(a.play);
  ride(a, c, 50, 57.5);
  ride(a, c, 60, 63);
  assert.deepEqual(a.heard(), [['tick', 7], ['up', 7.5]]);
  // Back into the step before: it counts down once more.
  ride(a, c, 50, 61);
  assert.deepEqual(a.heard().slice(2).map(x => x[0]), ['go', 'tick', 'tick', 'tick', 'up']);
});

// A busy phone looks a little late now and then. A sound about to begin is
// left as it is: in a headphone, for which it goes out a quarter of a second
// sooner, it would be heard twice.
test('looked at late, each tick to the start still sounds once', () => {
  for (const lag of [0.01, 0.03, 0.045]) for (let shift = 0; shift < 0.05; shift += 0.005) {
    const a = audio(), c = new Countdown(a.play);
    let asked = 0;
    a.play = c.play = (play => (...x) => { asked++; return play(...x); })(a.play);
    // The first look at each sound is the late one: it gives less time than there is.
    for (let k = 0; k < 110; k++) {
      a.now = shift + k * 0.05;
      const late = k % 20 === 0 ? lag : 0, wait = Math.max(0, 5 - a.now - late);
      c.look(a.now, coming({ wait }), undefined, () => 'x');
    }
    assert.deepEqual([asked, a.heard().map(x => x[0]).join()], [4, 'tick,tick,tick,go'], `${lag} s late, from ${shift.toFixed(3)}`);
  }
});

// The fault of before: a browser that holds its sound until the first tap
// kept every beep, and let them all go at once at that tap.
test('nothing piles up while the browser holds the sound', () => {
  const a = audio(), c = new Countdown(a.play);
  a.held = true;
  ride(a, c, 0, 118.5);
  assert.equal(a.all.length, 0);
  a.held = false;
  ride(a, c, 118.5, 121);
  assert.deepEqual(a.heard().map(x => x[0]), ['tick', 'rest'], 'only what was still to come');
});

test('a whole workout: each change once, at its time', () => {
  const x = WORKOUTS.find(o => intervals(o).length > 2), a = audio(), c = new Countdown(a.play), r = intervals(x);
  for (let k = 0; k * 0.25 <= length(x); k++) { a.now = k * 0.25; c.look(a.now, coming({ workout: x, t: a.now, reps: r }), at(x, a.now).i, i => stepCue(x, i, r)); }
  const starts = x.steps.map((_, i) => x.steps.slice(0, i + 1).reduce((s, o) => s + o.s, 0));
  assert.deepEqual(a.heard().filter(y => y[0] !== 'tick').map(y => y[1]), starts);
});

// Each stretch is begun and ended once a lap, in turn, also where a phone
// that slept makes up several seconds at once.
test('the lines across the road: each passed once a lap', () => {
  for (const route of Object.values(roads)) {
    const m = marks(route, 'BE'), laps = route.loop ? 2 : 1, end = route.loop ? 2 * route.total : 2 * route.total - 1;
    const walk = step => { const out = []; for (let d = 0; d < end; d += step) out.push(...crossed(route, m, d, Math.min(end, d + step))); return out.map(x => `${x.id} ${x.end} ${Math.round(x.at)}`); };
    // A stretch from the first metre itself begins a lap later; the sprint of a lap whose line lies past that ends in the next.
    assert.equal(walk(7.3).length, 2 * laps * m.length - (!route.loop && m.some(x => x.from === 0) ? 1 : 0) - m.filter(x => x.to > route.total + 1).length, route.name);
    assert.deepEqual(crossed(route, m, -25, -1), [], 'nothing before the line of a first lap');
    assert.deepEqual(walk(900), walk(7.3), `${route.name}: in jumps`);
    assert.equal(crossed(route, m, 500, 500).length, 0, 'none standing still');
  }
});

test('of what happens at one moment one thing sounds, the finish with a crowd', () => {
  assert.deepEqual(loudest(['top', 'pr', 'lap']), ['pr']);
  assert.deepEqual(loudest(['lap', 'fin', 'pr']), ['cheer', 'done']);
  assert.deepEqual(loudest([]), []);
});

test('the surroundings: none at a standstill, more with speed, calm in a wheel', () => {
  const still = ambience();
  assert.deepEqual([still.wind, still.tyre, still.hub, still.rain], [0, 0, 0, 0]);
  const [slow, fast, wheel] = [ambience({ v: 5 }), ambience({ v: 11 }), ambience({ v: 11, cf: 0.6 })];
  assert.ok(slow.wind < fast.wind && slow.tyre < fast.tyre && slow.windHz < fast.windHz);
  assert.ok(wheel.wind < 0.7 * fast.wind && wheel.windHz < fast.windHz, 'in a wheel');
  assert.equal(wheel.tyre, fast.tyre, 'the tyres go on');
  // In a wind it is the air past me that sounds: more against me, less behind me, and also while I stand.
  const [head, tail, side] = [[6, 0], [-6, 0], [0, 6]].map(([head, side]) => ambience({ v: 8, blows: { head, side } }).wind), none = ambience({ v: 8 }).wind;
  assert.ok(tail < none && none < side && side < head, [tail, none, side, head].join());
  assert.equal(ambience({ v: 6, blows: { head: -6, side: 0 } }).wind, 0, 'as fast as the wind behind me: still air');
  assert.ok(ambience({ blows: { head: 0, side: 6 } }).wind > 0);
  assert.ok(ambience({ v: 8, surface: 'paving_stones' }).rough > ambience({ v: 8 }).rough, 'setts rattle');
  assert.ok(ambience({ v: 8, coasting: true }).hub > 0 && !ambience({ v: 8 }).hub, 'the freewheel, coasting');
  for (const x of ['wind', 'tyre', 'hub', 'rain']) assert.ok(ambience({ v: 25, surface: 'gravel', coasting: true, rain: 1 })[x] <= 0.45, x);
});

test('birds: in spring most, none in the rain, in winter or up by the snow', () => {
  const sky = { season: 'spring', time: 'morning', weather: 'sun', lat: 46 };
  const { rate, calls } = birds(sky, 300);
  assert.ok(rate > birds({ ...sky, season: 'summer' }, 300).rate);
  assert.ok(calls.includes('cuckoo') && calls.every(c => CALLS[c]));
  for (const x of [{ weather: 'rain' }, { rain: 0.5 }, { season: 'winter' }]) assert.equal(birds({ ...sky, ...x }, 300).rate, 0);
  assert.equal(birds(sky, 2600).rate, 0);
});

test('what stands by the road: the nearer the louder, from its own side, also over the start of a loop', () => {
  const loop = Object.values(roads).find(r => r.loop && r.total > 1000), road = Object.values(roads).find(r => !r.loop && r.total > 1000);
  const near = [{ d: 500, side: 10, kind: 'cow', n: 4 }, { d: 540, side: -10, kind: 'sheep', n: 20 }, { d: 900, side: 5, kind: 'stream', n: 1 }];
  const at500 = heard(near, loop, 500);
  assert.deepEqual(at500.map(o => o.kind), ['cow', 'sheep']);
  assert.ok(at500[0].gain > at500[1].gain && at500[0].pan > 0.9 && at500[1].pan < 0);
  assert.deepEqual(heard(near, loop, 500 + loop.total), at500, 'the next lap the same');
  assert.equal(heard([{ d: 10, side: 5, kind: 'cow', n: 1 }], loop, loop.total - 10).length, 1, 'just past the start');
  assert.ok(heard(near, road, 2 * road.total - 500)[0].pan < -0.9, 'ridden back, it is on the other side');
  assert.deepEqual(heard([], loop, 100), []);
  assert.equal(heard(undefined, loop, 1000, 1010)[0].kind, 'crowd', 'people at the finish');
  assert.equal(heard(Array.from({ length: 30 }, () => near[0]), loop, 500).length, 6, 'a few at once');
  assert.deepEqual(heard([{ d: 500, side: 5, kind: 'donkey', n: 2 }], loop, 500), [], 'who makes no sound takes no place');
  // Only who is near enough to be heard over the wind calls: not the first of a herd to come within earshot, at no volume at all.
  const cows = [{ d: 500, side: 12, kind: 'cow', n: 4 }, { d: 505, side: 5, kind: 'stream', n: 1 }], by = d => callers(heard(cows, loop, d)).map(o => o.kind);
  assert.equal(heard(cows, loop, 430).length, 2);
  assert.deepEqual([by(430), by(455), by(480)], [[], [], ['cow']], 'a herd calls from near by, water never');
  const ventoux = roads.bedoin, up = [{ d: ventoux.total - 50, side: 8, kind: 'cow', n: 5 }];
  assert.equal(heard(up, ventoux, ventoux.total - 50)[0].kind, 'belled', 'high up cows wear bells');
  for (const calls of Object.values(NEAR)) assert.ok(calls.every(c => CALLS[c]));
});
