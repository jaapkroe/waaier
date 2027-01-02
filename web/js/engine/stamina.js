// How much a rider has left, and the heart rate to expect of their watts:
// estimates of the FTP and the watts alone, and of the threshold heart rate,
// so that they can be made of every rider. docs/physics.md, "Stamina". No DOM.

// What one can do above the FTP before it is gone, in seconds at the FTP (W′, the anaerobic work capacity).
export const RESERVE = 70;
const AN_HOUR = 3600; // s at the FTP that take all there is in the legs
const SMOOTH = 30;    // s over which the watts count for the legs, as for NP, and after which the heart follows them
const SETTLE = 120;   // s ridden at the start that say nothing of the heart: it is still on its way up
const TELLS = 300;    // s with a heart rate to expect at least, to say how the heart beats
const RIDES = 3;      // rides at least that say so, for a line of one's own
const MODEL = [120, 3600]; // s between which the FTP and the reserve say what one can hold

// A rider's ride, a second at a time.
export class Stamina {
  constructor(ftp) { Object.assign(this, { ftp, reserve: 1, legs: 1, slow: 0, last: [], sum: 0 }); }

  add(watts) {
    const over = watts / this.ftp - 1;
    // Above the FTP the reserve runs out; under it, it fills again, the faster the easier one rides and the emptier it is.
    this.reserve = over > 0 ? Math.max(0, this.reserve - over / RESERVE) : 1 - (1 - this.reserve) * Math.exp(over / RESERVE);
    this.last.push(watts);
    this.sum += watts - (this.last.length > SMOOTH ? this.last.shift() : 0);
    this.legs = Math.max(0, this.legs - (this.sum / this.last.length / this.ftp) ** 4 / AN_HOUR);
    this.slow += (watts / this.ftp - this.slow) / SMOOTH;
  }

  // What is left now, 0 to 1; legs is what it comes back to after easy riding.
  get left() { return this.legs * this.reserve; }
}

// The heart rate that goes with a share of the FTP, of the threshold heart rate: the line through the edges of Coggan's zones, which
// give both. Null outside them: under half the FTP, over 105% of it, and of who gave no heart rate to count with.
export const usual = (share, lthr) => (lthr > 0 && share >= 0.5 && share <= 1.05 ? lthr * (0.273 + 0.74 * share) : null);

// Of each second of a ride, [watts, beats], by a rider's `slow` of it, what the heart did and what one expects of it, [beats, expected]: those
// that tell, with lthr 1 as shares of the threshold; null of too few.
export function beside(seconds, lthr) {
  const out = seconds.slice(SETTLE).map(([slow, hr]) => [hr, usual(slow, lthr)]).filter(([hr, aim]) => hr > 0 && aim);
  return out.length < TELLS ? null : out;
}

// A rider's own line, from their rides ([[watts, beats] a second]): the threshold heart rate that puts the line above through the middle
// one of them, at the FTP they have now; 0 of too few rides that tell.
export function ownLine(rides, ftp) {
  const lines = rides.map(ride => {
    const s = new Stamina(ftp), got = beside(ride.map(([w, hr]) => { s.add(w); return [s.slow, hr]; }), 1);
    return got && got.reduce((t, x) => t + x[0], 0) / got.reduce((t, x) => t + x[1], 0);
  }).filter(Boolean).sort((a, b) => a - b);
  return lines.length < RIDES ? 0 : Math.round(lines[Math.floor(lines.length / 2)]);
}

// The watts the FTP says one can hold for so many seconds, as a share of it; null where it says nothing.
export const holds = secs => (secs >= MODEL[0] && secs <= MODEL[1] ? 1 + RESERVE / secs : null);

// The power curve: the best average watts over n times from 5 s to `to`, each so many times the one before: [{t, w}], w null for a
// time longer than the ride. power: watts, a second each.
export function curve(power, to, n = 40) {
  const sum = [0];
  for (const w of power) sum.push(sum.at(-1) + w);
  return Array.from({ length: n }, (_, i) => {
    const t = Math.round(5 * (Math.max(to, 10) / 5) ** (i / (n - 1)));
    let top = t > power.length ? null : 0;
    for (let k = t; k < sum.length; k++) top = Math.max(top, sum[k] - sum[k - t]);
    return { t, w: top === null ? null : top / t };
  });
}
