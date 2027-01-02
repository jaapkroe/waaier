// What the coach's own screen keeps of each rider during a ride, a second at
// a time, and the numbers, the intervals and the changes made of it for the
// coach to judge by. Of the packs the room sends anyway; nothing of it
// leaves the device. No DOM.
import { best, normalized } from './recorder.js';
import { judge, powerMargin } from './workout.js';

const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const some = a => a.filter(x => x > 0);

// A rider's second: [watts, cadence, heart rate, target in watts (0: none), the workout's step (-1: none)]; null: nothing heard.
const [W, RPM, HR, AIM, STEP] = [0, 1, 2, 3, 4];
const GONE = 5;      // s without a word from who rode: the connection is away
const DRIFT = 1200;  // s ridden at least for the drift of the heart rate, 20 minutes
const SETTLE = 120;  // s at the start that are no part of it: the heart is still on its way up
const RUN = 30;      // s: the average now, and the one before it that it is held against

export class Team {
  constructor() { this.secs = 0; this.riders = new Map(); }

  // One second of the ride: who is heard, [{id, power, cadence, hr, aim}], and the step of the workout that runs (-1: none).
  tick(list, step = -1) {
    for (const o of list) {
      const a = this.riders.get(o.id) || Array(this.secs).fill(null);
      this.riders.set(o.id, a);
      a[this.secs] = [Math.round(o.power || 0), Math.round(o.cadence || 0), Math.round(o.hr || 0), step < 0 ? 0 : Math.round(o.aim || 0), step];
    }
    this.secs++;
    for (const a of this.riders.values()) while (a.length < this.secs) a.push(null);
  }

  // From where a rider has ridden: what stood still before the first turn of the pedals is no part of it.
  ridden(id) {
    const a = this.riders.get(id) || [], from = a.findIndex(x => x && x[W] > 0);
    return from < 0 ? [] : a.slice(from);
  }

  // How long a rider who rode is silent, s; 0: still heard.
  silent(id) {
    const a = this.riders.get(id) || [];
    let n = 0;
    while (n < a.length && !a[a.length - 1 - n]) n++;
    return n < a.length && n >= GONE ? n : 0;
  }

  // A rider's ride so far in numbers; null before it began. ftp: in watts, maxhr: 0 when not given.
  numbers(id, { ftp, maxhr = 0 }) {
    const got = this.ridden(id).filter(Boolean);
    if (!got.length) return null;
    const w = got.map(x => x[W]), hearts = some(got.map(x => x[HR])), np = normalized(w), secs = got.length, hr = Math.round(mean(hearts));
    return { secs, power: Math.round(mean(w)), np, if: ftp ? np / ftp : 0, tss: ftp ? Math.round((secs * np * np) / (ftp * ftp * 36)) : 0,
      kj: Math.round(w.reduce((a, b) => a + b, 0) / 1000), cadence: Math.round(mean(some(got.map(x => x[RPM])))),
      hr, top: Math.max(0, ...hearts), share: maxhr ? hr / maxhr : 0, drift: drift(got), ...onTarget(got),
      best5: best(w, 5), best60: best(w, 60), best300: best(w, 300), best1200: best(w, 1200) };
  }

  // What changed: the watts and the heart of the last half minute against the one before it, and how long a rider has
  // been off target on end, with which way (1 under it, -1 over it). Null while there is too little to say.
  change(id) {
    const a = (this.riders.get(id) || []).slice(-2 * RUN);
    if (a.length < 2 * RUN || a.some(x => !x)) return null;
    const [was, now] = [a.slice(0, RUN), a.slice(RUN)], beats = x => some(x.map(y => y[HR]));
    const same = a.every(x => x[AIM] === a[0][AIM]); // over a change of the target the watts change because of it
    return { power: same ? Math.round(mean(now.map(x => x[W])) - mean(was.map(x => x[W]))) : null,
      hr: beats(now).length && beats(was).length ? Math.round(mean(beats(now)) - mean(beats(was))) : null };
  }
  off(id) {
    const a = this.riders.get(id) || [];
    let secs = 0, way = 0;
    for (let i = a.length - 1; i >= 2; i--) {
      const three = [a[i], a[i - 1], a[i - 2]];
      if (three.some(x => !x) || !a[i][AIM] || a[i][AIM] !== a[i - 2][AIM]) break;
      const j = judge(mean(three.map(x => x[W])), a[i][AIM], powerMargin(a[i][AIM]));
      if (j.state === 'good' || (way && j.way !== way)) break;
      way = j.way;
      secs++;
    }
    return { secs, way };
  }

  // The intervals of a workout (workout.js's: [[first step, end]]) as a rider rode them: of each its seconds, watts,
  // target, heart rate and cadence, and how it was judged; null of one not ridden. After a step back the last time counts.
  reps(id, reps) {
    const a = this.riders.get(id) || [];
    return reps.map(([first, end]) => {
      let to = a.findLastIndex(x => x && x[STEP] >= first && x[STEP] < end);
      if (to < 0) return null;
      const part = [];
      let step = Infinity;
      for (; to >= 0; to--) {
        const x = a[to];
        if (!x || x[STEP] < 0) continue; // not heard, or the workout paused
        if (x[STEP] < first || x[STEP] >= end || x[STEP] > step) break;
        step = x[STEP];
        part.push(x);
      }
      const watts = Math.round(mean(part.map(x => x[W]))), aim = Math.round(mean(part.map(x => x[AIM])));
      return { secs: part.length, watts, aim, hr: Math.round(mean(some(part.map(x => x[HR])))), cadence: Math.round(mean(some(part.map(x => x[RPM])))),
        ...(aim ? judge(watts, aim, powerMargin(aim)) : { state: '', way: 0, off: 0 }) };
    });
  }

  // For a graph: the last `span` seconds (all of them: 0) in at most n slices, each {t: its middle, w, rpm, hr, aim}, a
  // value null where there was none; the same seconds for every rider, so that they can be held beside each other.
  slices(id, span = 0, n = 120) {
    const a = this.riders.get(id) || [], from = span ? Math.max(0, this.secs - span) : 0, all = (span || this.secs) || 1, many = Math.min(n, all);
    return Array.from({ length: many }, (_, i) => {
      const [x, y] = [i, i + 1].map(k => from + Math.floor((k * all) / many)), part = a.slice(x, y).filter(Boolean);
      const of = (k, zero) => { const v = zero ? part.map(p => p[k]) : some(part.map(p => p[k])); return v.length ? mean(v) : null; };
      return { t: (x + y) / 2, w: of(W, true), rpm: of(RPM), hr: of(HR), aim: of(AIM) };
    });
  }
}

// How far the heart rate rose for the same watts, from the first half of the ride to the second, as a share (0.05 is 5%): watts a
// beat then against now. Null of a ride too short to tell, or without a heart rate.
function drift(got) {
  const all = got.slice(SETTLE).filter(x => x[HR] > 0 && x[W] > 0);
  if (all.length < DRIFT - SETTLE) return null;
  const half = Math.floor(all.length / 2), per = a => mean(a.map(x => x[W])) / mean(a.map(x => x[HR]));
  return per(all.slice(0, half)) / per(all.slice(half)) - 1;
}

// The seconds on target of those with one, judged as on the bike: over three seconds.
function onTarget(got) {
  let on = 0, aimed = 0;
  got.forEach((x, i) => {
    if (!x[AIM]) return;
    aimed++;
    if (judge(mean(got.slice(Math.max(0, i - 2), i + 1).map(y => y[W])), x[AIM], powerMargin(x[AIM])).state === 'good') on++;
  });
  return { on, aimed };
}
