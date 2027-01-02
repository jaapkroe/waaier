// A rider's own numbers from their last rides, which are seldom all out: the FTP by what the watts cost the heart, and the best powers as
// ridden. docs/physics.md, "The FTP from your rides". No DOM.
import { shareOf } from './stamina.js';

export const LAST = 20;       // rides that count, the last ones
export const FEWEST = 5;      // of those, with heart rate, before they say anything
const LONG = 1200;            // s of the effort of a ride that speaks for the FTP: its best 20 minutes
const TWENTY = 0.95;          // of the best 20 minutes: an FTP at the least
const LOW = 0.66;             // of the threshold heart rate, under which the beats say little of the watts
const HARDER = 20;            // how much more a harder effort counts: e times as much for each 5% of the threshold heart rate
const FRESH = 0.963;          // a usual ride's watts for its beats, of what one does on the day one goes for it
const HARD = 0.97;            // of the threshold heart rate: an effort from here on was about all out
const GIVE = [0.1, 0.06];     // what it is off by at most for two in three: without such an effort, and with
const SPRINT = 5, FIVE = 300; // s of the other two

// The best effort of `secs` in a ride, samples of [t, watts, cadence, beats, …] a second each: {w, hr}, hr 0 where it was not measured
// nearly throughout.
function effort(samples, secs) {
  let [w, hr, n, top] = [0, 0, 0, { w: 0, hr: 0 }];
  samples.forEach((x, i) => {
    const y = samples[i - secs];
    w += x[1] - (y ? y[1] : 0);
    hr += (x[3] || 0) - (y?.[3] || 0);
    n += (x[3] > 0) - (y?.[3] > 0);
    if (i >= secs - 1 && w / secs > top.w) top = { w: w / secs, hr: n > 0.9 * secs ? hr / n : 0 };
  });
  return { w: Math.round(top.w), hr: Math.round(top.hr) };
}

// What is kept of a ride for these numbers: {t, long, five, sprint, top}, top the highest heart rate held for 20 s: no odd beat.
export function gist(t, samples) {
  let top = 0;
  for (let i = 19, low; i < samples.length; i++) {
    low = Infinity;
    for (let j = i; j > i - 20 && low > top; j--) low = Math.min(low, samples[j][3] || 0);
    top = Math.max(top, low);
  }
  return { t, long: effort(samples, LONG), five: effort(samples, FIVE).w, sprint: effort(samples, SPRINT).w, top };
}

// The numbers of the last rides: null of none. maxhr and lthr: as the rider gave them, else 0. Without either no FTP: the highest heart rate
// of these rides will not do for the maximum, as who rides to an FTP that is too low never gets there, and it would sink on.
// {ftp: 0 when they do not say, give: W it may well be off by, n: rides that say so, hard: one of them was about all out, lthr, top,
// sprint, five, dots: [[beats, watts]] of each ride's best 20 minutes}
export function numbers(gists, { maxhr = 0, lthr = 0 } = {}) {
  const all = [...gists].sort((a, b) => b.t - a.t).slice(0, LAST), top = Math.max(0, ...all.map(g => g.top));
  if (!all.length) return null;
  const line = lthr || 0.9 * maxhr, told = all.filter(g => line && g.long.w > 0 && g.long.hr > LOW * line);
  let [sum, weight] = [0, 0];
  for (const { long } of told) {
    const x = Math.exp(HARDER * (long.hr / line - 1));
    sum += (x * long.w) / shareOf(long.hr, line);
    weight += x;
  }
  const most = Math.max(...all.map(g => g.long.w)), hard = told.some(g => g.long.hr >= HARD * line);
  const ftp = told.length < FEWEST ? 0 : Math.max(sum / weight / FRESH, TWENTY * most);
  return { ftp: Math.round(ftp), give: Math.round(ftp * GIVE[+hard]), n: told.length, hard, lthr: Math.round(line), top,
    sprint: Math.max(...all.map(g => g.sprint)), five: Math.max(...all.map(g => g.five)), dots: told.map(g => [g.long.hr, g.long.w]) };
}
