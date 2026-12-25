// What was ridden, a sample a second, and the numbers made of it.
// A sample: [t, power, cadence, hr, v (m/s), d (m), lat, lon, ele], t in
// seconds since the start; lat and lon are null off the map. In a workout
// two more: the target in watts (0 where there is none) and the step, so
// the intervals can be held against their target afterwards.

export class Recorder {
  constructor(meta = {}) {
    this.meta = { start: Date.now(), ...meta };
    this.samples = [];
    this.laps = [0]; // the index of each lap's first sample
  }

  // ago: how many s back it was, when the page was held up.
  add(s) {
    const x = [
      Math.round((Date.now() - this.meta.start) / 1000 - (s.ago || 0)), Math.round(s.power || 0), Math.round(s.cadence || 0), Math.round(s.hr || 0),
      r(s.v, 2), r(s.d, 1), s.lat == null ? null : r(s.lat, 6), s.lon == null ? null : r(s.lon, 6), r(s.ele || 0, 1),
    ];
    if (s.step != null) x.push(Math.round(s.aim || 0), s.step);
    this.samples.push(x);
  }

  lap() { if (this.samples.length > this.laps[this.laps.length - 1]) this.laps.push(this.samples.length); }

  // The lap under way (in a workout its step), or what was ridden from
  // sample `from` on: how many seconds, at what average power.
  current(from = this.laps[this.laps.length - 1]) {
    const s = this.samples.slice(from);
    return { secs: s.length, watts: Math.round(avg(s.map(x => x[1]))) };
  }

  toJSON() { return { meta: this.meta, samples: this.samples, laps: this.laps }; }
  static from(o) { return Object.assign(new Recorder(), { meta: o.meta, samples: o.samples, laps: o.laps }); }
}

const r = (x, n) => Math.round((x || 0) * 10 ** n) / 10 ** n;
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// The best average power over `secs` samples.
export function best(power, secs) {
  if (power.length < secs) return 0;
  let sum = 0;
  let top = 0;
  for (let i = 0; i < power.length; i++) {
    sum += power[i] - (i >= secs ? power[i - secs] : 0);
    if (i >= secs - 1) top = Math.max(top, sum / secs);
  }
  return Math.round(top);
}

// Normalized power: the fourth-power mean of the 30 s rolling average.
export function normalized(power) {
  if (power.length < 30) return Math.round(avg(power));
  let sum = 0;
  const q = [];
  for (let i = 0; i < power.length; i++) {
    sum += power[i] - (i >= 30 ? power[i - 30] : 0);
    if (i >= 29) q.push((sum / 30) ** 4);
  }
  return Math.round(avg(q) ** 0.25);
}

const LIFT = 10;
export function stats(samples, ftp) {
  const power = samples.map(s => s[1]);
  const turning = samples.map(s => s[2]).filter(Boolean);
  const hearts = samples.map(s => s[3]).filter(Boolean);
  const secs = samples.length;
  const np = normalized(power);
  const work = power.reduce((a, b) => a + b, 0); // J, at a sample a second
  let up = 0;
  // Nobody climbs LIFT m in a second: that one was put along the road (Session.jump).
  for (let i = 1; i < secs; i++) { const by = samples[i][8] - samples[i - 1][8]; if (by > 0 && by < LIFT) up += by; }
  const dist = secs ? samples[secs - 1][5] - samples[0][5] : 0;
  return {
    secs, dist, up: Math.round(up), work, kj: Math.round(work / 1000),
    power: Math.round(avg(power)), maxPower: max(power), np,
    cadence: Math.round(avg(turning)), maxCadence: max(turning),
    hr: Math.round(avg(hearts)), maxHr: max(hearts),
    v: secs ? dist / secs : 0, maxV: max(samples.map(s => s[4])),
    if: ftp ? np / ftp : 0, tss: ftp ? Math.round((secs * np * np) / (ftp * ftp * 36)) : 0,
    best5: best(power, 5), best60: best(power, 60), best300: best(power, 300), best1200: best(power, 1200),
  };
}

const max = a => a.reduce((x, y) => Math.max(x, y), 0);
