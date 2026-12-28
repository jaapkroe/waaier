// My best ride of a road, to ride against once more: where it was at each moment since the line. Taken from the ride itself, which this
// device keeps with a sample each second; nothing more is kept for it. No DOM.
import { startOf } from './route.js';

const OFF = 2; // s: a lap found in a ride is the one of the record when it took as long, this close

// The lap of a ride (its samples, recorder.js's) over route that took secs, from the line on; null where it has none. A road that is no
// loop is timed on the way out.
export function ghostOf(samples, route, secs) {
  samples = steady(samples);
  const start = startOf(route), long = route.loop ? route.total : route.total - start, every = route.loop ? route.total : 2 * route.total;
  // When it came by d, s.
  const when = d => {
    let lo = 0, hi = samples.length - 1;
    if (!(samples[lo]?.[5] <= d) || samples[hi][5] < d) return NaN;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (samples[m][5] <= d) lo = m; else hi = m; }
    const [a, b] = [samples[lo], samples[hi]];
    return b[5] > a[5] ? a[0] + ((d - a[5]) / (b[5] - a[5])) * (b[0] - a[0]) : a[0];
  };
  for (let from = start; from + long <= (samples.at(-1)?.[5] ?? 0) + 1e-6; from += every) {
    const t0 = when(from), t1 = when(from + long);
    if (Math.abs(t1 - t0 - secs) > OFF) continue;
    const t = [0], d = [0];
    for (const s of samples) if (s[0] > t0 && s[0] < t1) { t.push(s[0] - t0); d.push(s[5] - from); }
    return new Ghost([...t, t1 - t0], [...d, long]);
  }
  return null;
}

// The samples' times, which are whole seconds, drawn even, or it would ride in jerks: each a second after the one before, and a little of
// the way to what it says; after a pause as it says.
function steady(samples) {
  let t = samples[0]?.[0] ?? 0;
  return samples.map((s, i) => { if (i) { t += 1; t = Math.abs(s[0] - t) > OFF ? s[0] : t + 0.05 * (s[0] - t); } return [t, , , , , s[5]]; });
}

// t: s since the line, d: m since it, both rising.
export class Ghost {
  constructor(t, d) { Object.assign(this, { t, d, secs: t.at(-1), long: d.at(-1) }); }

  #between(xs, ys, x) {
    let lo = 0, hi = xs.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
    return xs[hi] > xs[lo] ? ys[lo] + ((x - xs[lo]) / (xs[hi] - xs[lo])) * (ys[hi] - ys[lo]) : ys[lo];
  }

  // Where it was t s after the line, m from it; null before it and once it was round.
  at(t) { return t < 0 || t > this.secs ? null : this.#between(this.t, this.d, t); }
  // When it was d m from the line, s.
  when(d) { return this.#between(this.d, this.t, Math.min(this.long, Math.max(0, d))); }
}
