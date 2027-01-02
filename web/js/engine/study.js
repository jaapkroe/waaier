// What the coach's screen makes of what it kept of the riders (team.js): the
// numbers, the intervals, the changes, what each has left and the slices of a
// graph, for the coach to judge by. No DOM.
import { best, normalized } from './recorder.js';
import { Stamina, TELLS, curve, usual } from './stamina.js';
import { AIM, HR, RPM, STEP, W } from './team.js';
import { judge, powerMargin } from './workout.js';

const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const some = a => a.filter(x => x > 0);

const DRIFT = 1200;  // s ridden at least for the drift of the heart rate, 20 minutes
const SETTLE = 120;  // s at the start that are no part of it: the heart is still on its way up
const RUN = 30;      // s: the average now, and the one before it that it is held against
export const SOME = 200; // W: the FTP of who gave none

// The threshold heart rate a rider gave; 0 for the 90% of the maximum that the app sends of who gave none.
export const given = ({ lthr = 0, maxhr = 0 }) => (lthr === Math.round(0.9 * maxhr) ? 0 : lthr);
// The one the heart rate to expect counts with: as the rider's own rides have it, where they share that (beat, session.js), else as given;
// 0: as the start of this ride has it (stamina.js).
const lineOf = x => x.beat || given(x);

export class Study {
  constructor(team) { this.team = team; this.made = new Map(); }
  get secs() { return this.team.secs; }
  get riders() { return this.team.riders; }

  // What a rider had left each second, as Stamina has it: [left, legs, share of the FTP as the heart follows it, the FTP of today, whether
  // the heart rate tells]; null of a second not heard, and before the ride began. Kept, and only what is new added; with another FTP or line
  // made again. x: the rider's ftp, maxhr, lthr and beat, 0 or left out when not given. → {out: of each second, now: Stamina}
  stamina(id, x) {
    const ftp = x.ftp || SOME, line = lineOf(x);
    let m = this.made.get(id);
    if (m?.ftp !== ftp || m.line !== line) this.made.set(id, m = { ftp, line, now: new Stamina(ftp, line), on: false, out: [] });
    const a = this.riders.get(id) || [];
    for (let i = m.out.length; i < a.length; i++) {
      m.on ||= a[i]?.[W] > 0;
      if (m.on && a[i]) m.now.add(a[i][W], a[i][HR]);
      m.out.push(m.on && a[i] ? [m.now.left, m.now.legs, m.now.slow, m.now.today, m.now.tells] : null);
    }
    return m;
  }

  // The power curve of a rider's ride so far, over times up to `to` seconds (curve() in stamina.js).
  curve(id, to) { return curve(this.team.ridden(id).filter(Boolean).map(x => x[W]), to); }

  // A rider's ride so far in numbers; null before it began. ftp: in watts, maxhr, lthr and beat: 0 or left out when not given.
  numbers(id, x) {
    const { ftp, maxhr = 0 } = x;
    const got = this.team.ridden(id).filter(Boolean);
    if (!got.length) return null;
    const { out, now } = this.stamina(id, x), rest = out.filter(Boolean).map(y => y[0]);
    const w = got.map(x => x[W]), hearts = some(got.map(x => x[HR])), np = normalized(w), secs = got.length, hr = Math.round(mean(hearts));
    return { secs, power: Math.round(mean(w)), np, if: ftp ? np / ftp : 0, tss: ftp ? Math.round((secs * np * np) / (ftp * ftp * 36)) : 0,
      kj: Math.round(w.reduce((a, b) => a + b, 0) / 1000), cadence: Math.round(mean(some(got.map(x => x[RPM])))),
      hr, top: Math.max(0, ...hearts), share: maxhr ? hr / maxhr : 0, drift: drift(got), ...onTarget(got),
      left: rest.at(-1), lowest: rest.reduce((a, b) => Math.min(a, b)), beats: this.#beats(id, out, now.line), today: now.today,
      best5: best(w, 5), best60: best(w, 60), best300: best(w, 300), best1200: best(w, 1200) };
  }

  // How many beats a minute the heart was over what one expects of the watts (usual() in stamina.js), on average; null of too little to tell.
  #beats(id, out, line) {
    const a = this.riders.get(id), got = line ? out.flatMap((y, i) => (y?.[4] ? [a[i][HR] - usual(y[2], line)] : [])) : [];
    return got.length < TELLS ? null : Math.round(mean(got)) || 0; // no −0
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

  // For a graph: the last `span` seconds (all of them: 0) in at most n slices, each {t: its middle, w, rpm, hr, aim,
  // left, legs, today: the FTP of today, usual: the heart rate to expect}, a value null where there was none; the same seconds for every
  // rider, so that they can be held beside each other. x: the rider's numbers as for stamina().
  slices(id, span = 0, n = 120, x = {}) {
    const a = this.riders.get(id) || [], from = span ? Math.max(0, this.secs - span) : 0, all = (span || this.secs) || 1, many = Math.min(n, all);
    const { out, now } = this.stamina(id, x);
    return Array.from({ length: many }, (_, i) => {
      const [start, end] = [i, i + 1].map(k => from + Math.floor((k * all) / many)), part = a.slice(start, end).filter(Boolean);
      const of = (k, zero) => { const v = zero ? part.map(p => p[k]) : some(part.map(p => p[k])); return v.length ? mean(v) : null; };
      const rest = out.slice(start, end).filter(Boolean), has = k => (rest.length ? mean(rest.map(p => p[k])) : null);
      return { t: (start + end) / 2, w: of(W, true), rpm: of(RPM), hr: of(HR), aim: of(AIM), left: has(0), legs: has(1), today: rest.at(-1)?.[3] ?? null,
        usual: usual(has(2) || 0, now.line) };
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
