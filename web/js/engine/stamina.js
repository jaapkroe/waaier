// How much a rider has left, by the watts and by what those watts cost the
// heart today, and the heart rate to expect of them: estimates.
// docs/physics.md, "Stamina". No DOM.

// What one can do above the FTP before it is gone, in seconds at the FTP (W′, the anaerobic work capacity).
export const RESERVE = 70;
const AN_HOUR = 3600; // s at the FTP that take all there is in the legs
const SMOOTH = 30;    // s over which the watts count for the legs, as for NP, and after which the heart follows them
const STEADY = 180;   // s of much the same watts before the heart rate says what they cost: after a hard effort it stays up for minutes
const EVEN = 0.1;     // of the FTP, much the same
const CALM = 60;      // s of that on end: a change of the watts passes by it too
const SETTLE = 300;   // s at the start that say nothing of the heart: it is still on its way up
export const TELLS = 300; // s that tell before they count: for a rider's own line, and for how far from it the heart beats
const SLOW = 300;     // s over which the FTP of today follows the heart
const LEAST = 0.7;    // of the FTP, the least it can be today: under it the strap is wrong rather than the rider
const RIDES = 3;      // rides at least that say so, for a line of one's own
const MODEL = [120, 3600]; // s between which the FTP and the reserve say what one can hold
const [REST, RISE] = [0.273, 0.74]; // the heart rate to expect, of the threshold heart rate: at no watts, and how much more at the FTP

// The heart rate that goes with a share of the FTP, of the threshold heart rate: the line through the edges of Coggan's zones, which
// give both. Null outside them: under half the FTP, over 105% of it, and of who gave no heart rate to count with.
export const usual = (share, lthr) => (lthr > 0 && share >= 0.5 && share <= 1.05 ? lthr * (REST + RISE * share) : null);
// And back: the share of the FTP that usually costs this heart rate.
export const shareOf = (hr, lthr) => (hr / lthr - REST) / RISE;

// A rider's ride, a second at a time. line: the threshold heart rate to expect by; 0: the one the start of this ride speaks for.
export class Stamina {
  constructor(ftp, line = 0) {
    Object.assign(this, { ftp, line, reserve: 1, legs: 1, slow: 0, even: 0, secs: 0, calm: 0, tells: false, last: [], sum: 0, n: 0, beats: 0, due: 0, did: 0, cost: 0 });
  }

  add(watts, hr = 0) {
    const share = watts / this.ftp;
    this.slow += (share - this.slow) / SMOOTH;
    this.even += (share - this.even) / STEADY;
    this.calm = Math.abs(this.slow - this.even) < EVEN ? this.calm + 1 : 0;
    this.tells = ++this.secs > SETTLE && this.calm > CALM && hr > 0 && usual(this.slow, 1) !== null;
    if (this.tells) this.#heart(hr);
    const now = this.ftp * Math.min(1, this.today ?? 1), over = watts / now - 1;
    // Above the FTP the reserve runs out; under it, it fills again, the faster the easier one rides and the emptier it is.
    this.reserve = over > 0 ? Math.max(0, this.reserve - over / RESERVE) : 1 - (1 - this.reserve) * Math.exp(over / RESERVE);
    this.last.push(watts);
    this.sum += watts - (this.last.length > SMOOTH ? this.last.shift() : 0);
    this.legs = Math.max(0, this.legs - (this.sum / this.last.length / now) ** 4 / AN_HOUR);
  }

  // The share of the FTP ridden, beside the one that goes with this heart rate.
  #heart(hr) {
    if (!this.line) {
      this.beats += hr;
      this.due += usual(this.slow, 1);
      if (++this.n === TELLS) this.line = this.beats / this.due;
      return;
    }
    const cost = Math.max(0.3, shareOf(hr, this.line));
    if (!this.cost) this.did = this.cost = this.slow;
    this.did += (this.slow - this.did) / SLOW;
    this.cost += (cost - this.cost) / SLOW;
  }

  // The FTP of today as a share of the one given, as the heart has it: 0.9 when 200 W cost what 222 W do otherwise. Null before it tells.
  get today() { return this.cost ? Math.max(LEAST, this.did / this.cost) : null; }
  // What is left now, 0 to 1; legs is what it comes back to after easy riding.
  get left() { return this.legs * this.reserve; }
}

// A rider's own line, from their rides ([[watts, beats] a second]): the middle one of the threshold heart rates that the start of each
// speaks for, at the FTP they have now; 0 of too few rides that tell.
export function ownLine(rides, ftp) {
  const lines = rides.map(ride => {
    const s = new Stamina(ftp);
    for (const [w, hr] of ride) { s.add(w, hr); if (s.line) break; }
    return s.line;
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
