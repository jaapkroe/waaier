// What the ride sounds like, in numbers: the notes of each cue, which cue a
// moment gets, when a countdown ticks, how loud the wind, the tyres and the
// rain are, and what is heard of what stands beside the road. sound.js makes
// the sound of it. docs/sound.md. No DOM.
import { STILL } from './physics.js';
import { place, spot } from './route.js';
import { rainOf, snowLine } from './sky.js';
import { at, intervalOf, intervals } from './workout.js';

export const LOOP = 16; // s: of people along the road
export const FADE = 0.5; // s: in which the hands of the many come up, and go
const SHOUTS = [['hey', 0.7, 1], ['hey', 1.1, 1], ['yeah', 0.8, 1], ['yeah', 1.7, 1], ['woo', 0.9, 1], ['allez', 0.6, 2], ['hup', 0.2, 3], ['bravo', 0.75, 1]]; // [word, s, times]
// The cues. A note: [at, Hz, length, level, timbre], at and length in s, the
// level 0 to 1, the timbre one of sound.js. All in D and from 370 to 2400 Hz:
// over a fan, and within what older ears hear.
// People by the road, secs s of them, the same each time. A few stand near: one
// hears each of them clap, at a pace of their own, and what they call. The
// crowd behind them is the roar: many voices at once, and hands that no one
// tells apart. It swells and sinks; over: it bursts out and dies away.
// Their notes say from where too: [side, -1 to 1, how far, 0 to 1].
function cheering(secs, over = false) {
  let x = 11;
  const any = (a, b) => a + ((x = (x * 16807) % 2147483647) / 2147483647) * (b - a), one = list => list[Math.floor(any(0, list.length))], out = [];
  const loud = t => (over ? (1 - t / (secs + 1)) ** 1.3 : 0.78 + 0.22 * Math.sin((4 * Math.PI * t) / secs));
  const put = (t, hz, len, level, kind, side, far) => { if (!over || t + len < secs) out.push([t, hz, len, level * loud(Math.min(t, secs)), kind, [side, far]]); };
  const pitch = () => (any(0, 1) < 0.55 ? any(240, 380) : any(400, 600)); // men, and women and children
  const calls = (t, hz, level, side, far) => {
    const [word, len, times] = one(SHOUTS);
    for (let i = 0; i < times; i++) put(t + i * (len + 0.12), hz * any(0.97, 1.05), len, level, word, side, far);
  };
  out.push([0, 2048, secs + FADE, 0.5, 'hands', [0, 1]]);
  for (let t = 0; t < secs; t += (any(0.04, 0.12) / loud(t)) * (over ? Math.min(1, 0.3 + t / 2) : 1)) calls(t, pitch(), 1.6 * any(0.3, 1) ** 2, any(-1, 1), any(0.6, 1));
  for (let i = 0; i < 9; i++) {
    const [pace, hz, side, far, voice] = [any(0.2, 0.36), any(1100, 2100), any(-1, 1), any(0, 0.5), pitch()];
    // They clap for a while, and rest their hands.
    for (let t = any(0, 1), on = any(2, 6); t < secs; t += pace * any(0.93, 1.07)) {
      if ((on -= pace) < 0) { t += any(1, 3); on = any(2, 6); }
      if (t < secs) put(t, hz * any(0.9, 1.1), 0.09, 0.55 * (1 - far) * any(0.6, 1), 'clap', side, far);
    }
    for (let t = any(0, 5); t < secs; t += any(3, 8)) calls(t, voice * any(0.92, 1.12), 0.55 * (1 - far), side, far);
  }
  for (let t = any(0.3, 1.5); t < secs; t += any(2, 5)) put(t, any(2100, 2600), any(0.35, 0.8), any(0.05, 0.16), 'whistle', any(-1, 1), any(0.2, 0.8));
  return out.sort((p, q) => p[0] - q[0]);
}

export const CUES = {
  tick: [[0, 740, 0.12, 0.9, 'pip']],
  same: [[0, 1175, 0.16, 0.8, 'pip']], // a step as hard as the one before; the end of a sprint
  up: [[0, 587, 0.16, 0.5, 'bell'], [0.13, 880, 0.5, 0.6, 'bell']],
  down: [[0, 880, 0.16, 0.5, 'bell'], [0.13, 587, 0.5, 0.6, 'bell']],
  rest: [[0, 880, 0.2, 0.45, 'bell'], [0.15, 740, 0.2, 0.45, 'bell'], [0.3, 587, 0.7, 0.55, 'bell']],
  go: [[0, 1175, 0.6, 0.6, 'horn'], [0, 880, 0.6, 0.4, 'horn']],
  gun: [[0, 0, 0.7, 0.9, 'gun']],
  done: [[0, 587, 0.2, 0.5, 'brass'], [0.18, 740, 0.2, 0.5, 'brass'], [0.36, 880, 0.2, 0.5, 'brass'],
    [0.54, 1175, 0.9, 0.6, 'brass'], [0.54, 880, 0.9, 0.35, 'brass'], [0.54, 740, 0.9, 0.3, 'brass']],
  cheer: cheering(6, true),
  lap: [[0, 1175, 0.9, 0.6, 'hand']],
  bell: [0, 0.36, 0.72, 1.08, 1.44, 1.8].map((t, i) => [t, 1175, 0.9, i % 2 ? 0.45 : 0.6, 'hand']), // the last lap
  climb: [[0, 440, 0.22, 0.45, 'horn'], [0.2, 587, 0.5, 0.5, 'horn']],
  top: [[0, 880, 0.14, 0.45, 'bell'], [0.12, 1175, 0.14, 0.45, 'bell'], [0.24, 1480, 0.6, 0.5, 'bell']],
  sprint: [[0, 880, 0.08, 0.5, 'pip'], [0.1, 880, 0.08, 0.5, 'pip'], [0.2, 1175, 0.4, 0.55, 'horn']],
  pr: [[0, 1175, 0.12, 0.35, 'bell'], [0.09, 1480, 0.12, 0.35, 'bell'], [0.18, 1760, 0.12, 0.35, 'bell'], [0.27, 2349, 0.7, 0.4, 'bell']],
  word: [[0, 880, 0.25, 0.4, 'bell'], [0.16, 659, 0.5, 0.4, 'bell']], // the coach's
  thumb: [[0, 988, 0.07, 0.6, 'pip'], [0.07, 1319, 0.12, 0.6, 'pip']],
  lost: [[0, 494, 0.2, 0.5, 'pip'], [0.22, 370, 0.35, 0.5, 'pip']], // the trainer or the connection
  back: [[0, 370, 0.12, 0.4, 'pip'], [0.13, 494, 0.25, 0.4, 'pip']],
  gear: [[0, 0, 0.03, 0.9, 'click']],
};
// What calls beside the road now and then, in the same notes.
export const CALLS = {
  sheep: [[0, 260, 1.06, 0.4, 'baa']],
  bells: [0, 0.42, 1.3, 1.95, 2.3, 3.4].map((t, i) => [t, i % 3 ? 540 : 480, 0.5, i % 2 ? 0.2 : 0.32, 'clonk']),
  moo: [[0, 145, 1.4, 0.5, 'moo']],
  gull: [[0, 1250, 0.45, 0.25, 'gull'], [0.6, 1150, 0.22, 0.22, 'gull'], [0.9, 1150, 0.22, 0.2, 'gull'], [1.2, 1100, 0.24, 0.17, 'gull']],
  duck: [0, 0.22, 0.42, 0.6].map((t, i) => [t, 290 - i * 8, 0.15, 0.35 - i * 0.05, 'quack']),
  tit: [0, 0.24, 0.48].flatMap(t => [[t, 4100, 0.09, 0.2, 'bird'], [t + 0.11, 3200, 0.1, 0.18, 'bird']]),
  finch: [...Array.from({ length: 8 }, (_, i) => [i * 0.085, 4300 - i * 190, 0.07, 0.1 + i * 0.012, 'bird']), [0.7, 2700, 0.2, 0.2, 'bird']],
  sparrow: [[0, 3100, 0.09, 0.2, 'bird'], [0.13, 3500, 0.07, 0.2, 'bird'], [0.24, 2900, 0.12, 0.2, 'bird']],
  marmot: [0, 0.38, 0.74, 1.12].map((t, i) => [t, 2350, 0.17, 0.8 - i * 0.1, 'bird']),
  cuckoo: [[0, 660, 0.2, 0.25, 'flute'], [0.36, 540, 0.34, 0.22, 'flute']],
  crowd: cheering(LOOP), // round and round while people stand there
};

// ---------- a workout and the start: on the second ----------

const AHEAD = 4;    // s: so far ahead a countdown is put on the audio clock
const LATE = 0.1;   // s: later than this, and it no longer sounds
const SLIP = 0.05;  // s: the clock moved by more, and what was to come is planned anew
const SAME = 0.05;  // of FTP: a step this near the one before is as hard

// What sounds as step i begins: the end of the workout, rest after an
// interval, harder, easier, or as hard. reps: intervals().
export function stepCue(w, i, reps = intervals(w)) {
  const [a, b] = [w.steps[i - 1], w.steps[i]];
  if (!b) return 'done';
  if (!a) return 'go';
  if (intervalOf(w, i - 1, reps).on && !intervalOf(w, i, reps).on) return 'rest';
  const by = [b.p].flat()[0] - [a.p].flat().at(-1);
  return Math.abs(by) < SAME ? 'same' : by > 0 ? 'up' : 'down';
}

// The seconds before a change that tick: three, and one where a step under
// 30 s ends, as every 15 s of 30/15s changes.
export const ticks = s => (s < 30 ? [1] : [3, 2, 1]);

// What is to sound in the next seconds: [{key, cue, after}], after in s.
// Before the start (wait, s) the countdown to it, a gun for a race; then, as
// the workout's clock runs, that to the next step. t: s into the workout.
export function coming({ wait = 0, race = false, workout, t = 0, run = true, reps }) {
  const out = [];
  const put = (id, end, len, cue) => out.push(...ticks(len).map(n => ({ key: `${id}:${n}`, cue: 'tick', after: end - n })), { key: `${id}:0`, cue, after: end });
  if (wait > 0) put('start', wait, 60, race ? 'gun' : 'go');
  else if (workout && run) {
    const a = at(workout, t);
    if (!a.done) put(a.i, a.left, a.step.s, stepCue(workout, a.i + 1, reps));
  }
  return out.filter(x => x.after <= AHEAD && x.after > -LATE);
}

// Keeps what is planned in step with the clock: each sound once, and what
// is still to come stopped and planned anew when the clock is set, paused or
// skipped. A step skipped to sounds at once. play(cue, after) gives what
// stops it, {stop}, or nothing where it cannot sound yet: then it is asked
// again, so what a held audio clock missed stays missed and never piles up.
export class Countdown {
  constructor(play) { this.play = play; this.plan = new Map(); this.i = undefined; }

  // now: s, of a clock that only goes on; list: coming(); i: the step under
  // way, undefined for none; starts(i): what step i sounds as it begins.
  look(now, list, i, starts) {
    const change = this.plan.get(`${this.i}:0`);
    const told = change && change.at < now + LATE && change.at > now - 2;
    if (this.i !== undefined && i !== undefined && i !== this.i && !told) this.play(starts(i), 0);
    this.i = i;
    for (const [key, p] of this.plan) {
      const x = list.find(y => y.key === key);
      const moved = !x || Math.abs(p.at - now - x.after) > SLIP;
      const again = p.at < now - 2 || (moved && x?.after > LATE); // it has sounded, or begins to, and may once more: back in the step
      if (p.at > now + LATE ? moved : again) { p.stop?.(); this.plan.delete(key); }
    }
    for (const x of list) {
      if (this.plan.has(x.key)) continue;
      const on = this.play(x.cue, Math.max(0, x.after));
      if (on) this.plan.set(x.key, { at: now + x.after, stop: on.stop });
    }
  }

  stop() { for (const p of this.plan.values()) p.stop?.(); this.plan.clear(); }
}

// ---------- the lines across the road ----------

// The stretches (marks() of lines.js) of which the begin or the end is passed
// between d0 and d1, m as ridden, in the order of the road: [{...the stretch,
// end, at}]. Each lap again; of a road that is no loop not on the way back.
export function crossed(route, marks, d0, d1) {
  if (!route?.lat || !(d1 > d0)) return [];
  const every = route.loop ? route.total : 2 * route.total, out = [];
  // From one lap back, as the last stretch of a lap may end past the route's first metre, at the line; none before the first lap.
  for (let k = Math.max(0, Math.floor(d0 / every) - 1); k * every <= d1; k++) {
    for (const m of marks) for (const [x, end] of [[m.from, false], [m.to, true]]) if (d0 < k * every + x && k * every + x <= d1) out.push({ ...m, end, at: k * every + x });
  }
  return out.sort((a, b) => a.at - b.at);
}

// Of all that happens at one moment only the first of these sounds; the
// finish with a crowd and a fanfare.
const RANK = ['fin', 'bell', 'pr', 'lap', 'top', 'climb', 'sprint', 'same'];
export function loudest(cues) {
  const one = RANK.find(x => cues.includes(x));
  return one === 'fin' ? ['cheer', 'done'] : one ? [one] : [];
}

// ---------- the surroundings ----------

// What a tyre sounds like on each surface (surfaceAt): [level, Hz, how much
// it rattles 0 to 1].
export const TYRE = { '': [0.1, 1400, 0], metal: [0.12, 900, 0.2], paving_stones: [0.2, 500, 0.8], gravel: [0.3, 2200, 0.5], dirt: [0.2, 700, 0.3], unpaved: [0.2, 700, 0.3] };
const STONE = 0.12;               // m: a sett
const WHEEL = 2.1, PAWLS = 3;     // m a turn, and the ticks of the freewheel in one: few, so that one hears them tick
const HARD = 11;                  // m/s: some 40 km/h, where the wind is as loud as WIND
const WIND = 0.22;

// How loud each layer is, 0 to 1, and at what pitch, Hz. v: m/s; blows: the
// air where I ride (ride.js's air), so that the wind is as loud as the air goes
// past me, a headwind louder than a tailwind; cf: the share of it that is left
// in a wheel (ride.js), heard as calmer air; coasting: rolling without pedalling; rain: 0 to 1.
export function ambience({ v = 0, blows = STILL, cf = 1, surface = '', coasting = false, rain = 0 } = {}) {
  const past = Math.hypot(v + blows.head, blows.side), air = Math.min(1.25, (past / HARD) * Math.sqrt(cf)), roll = Math.min(1.3, v / HARD);
  const [level, hz, rough] = TYRE[surface] || TYRE[''];
  return { wind: WIND * air ** 2, windHz: 250 + 500 * air, tyre: level * roll, tyreHz: hz, rough, stones: v / STONE,
    hub: coasting && v > 1 ? 0.4 : 0, hubHz: (v / WHEEL) * PAWLS, rain: 0.06 * rain };
}

// How many times a minute a bird calls, and which: by the season, the time
// of day, the weather and the height (ele, m). None in the rain, in winter,
// or up where snow lies near.
export function birds(sky, ele = 0) {
  const { season, time, weather, lat = 52 } = sky;
  if (rainOf(sky) > 0.15 || season === 'winter' || ele > snowLine(season, lat) - 700) return { rate: 0, calls: [] };
  const rate = { spring: 9, summer: 6, autumn: 3 }[season] * { morning: 1.4, day: 1, evening: 0.7 }[time] * (weather === 'fog' ? 0.5 : 1);
  return { rate, calls: ['tit', 'finch', 'sparrow', ...(season === 'spring' && time === 'morning' && lat > 35 ? ['cuckoo'] : [])] };
}

// What of all that stands beside the road is heard: an animal's CALLS, or
// nothing where it sounds on and on (sound.js). Up on a mountain's meadows
// cows wear bells. Of all the animals together one calls about every CALL s,
// the first that is near enough then (callers): now and then in a ride, and most herds pass in silence.
export const NEAR = { cow: ['moo'], belled: ['bells', 'bells', 'moo'], sheep: ['sheep'], gull: ['gull'], duck: ['duck'], marmot: ['marmot'], crowd: [], stream: [] };
export const CALL = 240;
const CLEAR = 0.3; // of heard's gain, some 35 m off: who calls from further is not heard over the wind
const BELLS = 600; // m: from this height on
const REACH = 80;  // m: as far as something beside the road is heard
const MOST = 6;    // at once
const FANS = 12;   // people at a finish, where near has none there

// What is heard at d, m as ridden, of what stands by the road: near, a list
// [{d, side, kind, n}], d m along the route, side m to the right of the road
// (left: under 0), kind one of NEAR's (another makes no sound), n how many;
// and people at the finish (m as ridden, 0: none), also where near has none.
// The nearest few: [{kind, n, gain, pan}], gain 0 to 1, pan -1 (left) to 1.
export function heard(near, route, d, finish = 0) {
  const out = [];
  if (near?.length && route?.lat) {
    const { x, back } = place(route, d), { total, loop } = route;
    const high = spot(route, d).ele > BELLS;
    for (const { d: at, side = 0, kind, n = 1 } of near) {
      if (!NEAR[kind]) continue;
      const along = loop ? (((at - x) % total) + total * 1.5) % total - total / 2 : at - x;
      const m = Math.hypot(along, side);
      if (m < REACH) out.push({ kind: high && kind === 'cow' ? 'belled' : kind, n, m, pan: ((back ? -1 : 1) * side) / Math.max(8, m) });
    }
  }
  const line = Math.abs(finish - d);
  if (finish > 0 && line < REACH && !out.some(o => o.kind === 'crowd')) out.push({ kind: 'crowd', n: FANS, m: line, pan: 0 });
  return out.sort((a, b) => a.m - b.m).slice(0, MOST).map(({ m, ...o }) => ({ ...o, gain: (1 - m / REACH) ** 2 }));
}

// Of heard's list the animals that may call now.
export const callers = near => near.filter(o => NEAR[o.kind].length && o.gain > CLEAR);

// What makes a sound near the road, in the drawn world and the 3D one, for the sound of the ride:
// [{d, side, kind, n}], d in m along the route and side in m to the right of
// it, in order: each herd, the crowd every 25 m of road and side, the gulls,
// and the streams ([{d, side}]). kind: who is heard, by HEARD, or the animal.
const HEARD = { brown: 'cow', highland: 'cow', longhorn: 'cow', goat: 'sheep', person: 'crowd' };
export function nearby(list, streams = []) {
  const all = new Map();
  for (const a of list) {
    const who = a.kind || a.bird, kind = HEARD[who] || who, key = kind === 'crowd' ? `${Math.floor(a.d / 25)},${a.side > 0}` : a.herd || `${who}${a.d}`;
    const o = all.get(key) || all.set(key, { d: 0, side: 0, kind, n: 0, m: 0 }).get(key);
    o.d += a.d; o.side += a.side; o.n += a.n || 1; o.m++;
  }
  return [...all.values()].map(({ d, side, kind, n, m }) => ({ d: Math.round(d / m), side: Math.round(side / m), kind, n })).filter(o => o.kind !== 'crowd' || o.n > 2)
    .concat(streams.map(({ d, side }) => ({ d: Math.round(d), side: Math.round(side), kind: 'stream', n: 1 }))).sort((a, b) => a.d - b.d);
}
