// My rider on the road. Every phone moves its own rider and hears where the
// others are, so a slow connection never makes your own legs lag.
//
// Speed comes from power against resistance, as alone; a wheel ahead only
// takes some of the wind away (physics.js). Two rules of the game more
// (docs/physics.md), which the trainer does not feel: no room beside, no pass;
// and, when chosen before the start, a band that keeps a group together.
//
// others: [{id, d, v, power}] at this moment: where, how fast and its watts
// (0: not pedalling).
import { BIKE_KG, BIKE_LEN, CRR, EVEN, HOLD, RHO, STILL, cda, saving, speedAt, step } from './physics.js';
import { SEP } from './bunch.js';
import { fit } from './wind.js';

const IDLE = 3;           // s: who has not pedalled for this long is out of the band

// Keep together: a band to the middle of those who pedal, slack within a
// line of all of them and SLACK more; beyond it a pull towards V at most
// faster or slower than the middle, critically damped (W0); no force harder
// than A. In it every rider weighs as one of EVEN.kg: a group hears nobody's
// weight, and so every phone works out the same forces.
export const BAND = { W0: 0.5, A: 1, V: 2, SLACK: 1 };
const BAND_M = EVEN.kg + BIKE_KG;

// The band's force on each of riders [{d, v}], in newton: what it pulls on
// one it pulls the other way on all, in equal shares, so the forces add up
// to 0; when one would be harder than A, all are made smaller together.
export function band(riders) {
  const n = riders.length;
  if (n < 2) return riders.map(() => 0);
  const mid = riders.reduce((a, r) => a + r.d, 0) / n;
  const vm = riders.reduce((a, r) => a + r.v, 0) / n;
  const slack = BAND.SLACK + ((n - 1) * (BIKE_LEN + HOLD)) / 2;
  const pull = riders.map(r => {
    const e = r.d - mid;
    const over = Math.abs(e) - slack;
    if (over <= 0) return 0;
    const want = -Math.sign(e) * Math.min(BAND.V, (BAND.W0 / 2) * over);
    return 2 * BAND.W0 * (want - (r.v - vm));
  });
  const mean = pull.reduce((a, x) => a + x, 0) / n;
  const a = pull.map(x => x - mean);
  const k = Math.min(1, BAND.A / Math.max(...a.map(Math.abs)));
  return a.map(x => BAND_M * k * x);
}

// No room, no pass: where N ride side by side at a wheel ahead, or as many as
// have room to on a narrower road (one on a trail), one more waits
// GAP m behind it: no faster than that wheel and what is left to there in S s
// (BACK m at most to go back; and half its speed at the least, so that nobody
// stands still for it on a steep climb). It only brakes, by A m/s² at most, and
// pulls nobody on. It is for who is about as fast as they are: the more one's
// watts, alone in the wind, take one past them, the less it holds, and from
// FASTER on (a share of the fastest of them) not at all: they make room (bunch.js).
export const FULL = { N: 4, GAP: 0.3, S: 0.8, BACK: 0.4, A: 2.5, FASTER: 0.05 };

// How fast me may go for want of room, m/s, among others [{d, v}], when my
// watts hold `alone` m/s without them, where n ride side by side: only those ahead of me count, so of a
// row too full the last one gives way. Side by side at a wheel ride who
// overlap it from behind: all of those overlap each other.
export function mostSpeed(me, others, alone = 0, n = FULL.N) {
  const ahead = others.filter(o => o.d > me.d);
  let most = Infinity;
  for (const w of ahead) {
    const row = ahead.filter(o => o.d <= w.d && w.d - o.d < BIKE_LEN);
    if (row.length < n) continue;
    const held = Math.max(w.v / 2, w.v + (Math.max(-FULL.BACK, w.d - BIKE_LEN - me.d) - FULL.GAP) / FULL.S);
    const past = Math.max(0, (alone / Math.max(...row.map(o => o.v)) - 1) / FULL.FASTER);
    if (past < 1) most = Math.min(most, held + (alone - held) * past);
  }
  return most;
}

export class Ride {
  // eta: what of the watts reaches the wheel, DRIVE for a crank power meter.
  // together: keep together, chosen before the start.
  constructor({ ftp, kg, even = false, together = false, d = 0, eta = 1 }) {
    Object.assign(this, { ftp, kg, even, together, d, eta });
    this.v = 0;
    this.air = STILL;     // the wind where I am
    this.cf = 1;          // the share of the wind that is left
    this.S = 0;           // the share that a wheel ahead takes
    this.power = 0;       // smoothed over a second or so
    this.passing = false; // overlapping one ahead, and faster
    this.band = 0;        // the band's force, in newton
    this.t = 0;
    this.pedalled = new Map(); // id: when it last pedalled, mine too
  }

  get speed() { return this.v; }
  // The rider the physics sees.
  get body() { return this.even ? EVEN.kg : this.kg; }
  watts(p) { return this.even ? (p / this.ftp) * EVEN.ftp : p * this.eta; }
  // ... and back: the watts that move the physics' rider as w.
  real(w) { return this.even ? (w / EVEN.ftp) * this.ftp : w / this.eta; }
  // My watts in the wind: what I ride and what my shelter saves me (spare); not
  // what those behind me save me in front, as whoever comes past gets that too.
  // And the share of them that it saves (saved).
  get spare() { const u = this.v + this.air.head; return this.S * 0.5 * RHO * cda(this.body) * u * Math.hypot(u, this.air.side) * this.v; }
  get wind() { return this.watts(this.power) + this.spare; }
  get saved() { return this.spare / (this.wind || 1); }

  // grade, crr, air and width: the slope, the rolling resistance, the wind and
  // how wide the road is where I am. lee: what the others save me in a wind (wind.js, Lee.of).
  step(dt, { power, grade, crr = CRR, air = STILL, width = Infinity, others = [], lee = null }) {
    this.t += dt;
    this.power += (power - this.power) * Math.min(1, dt / 1.2);
    const kg = this.body;
    const seen = others.filter(o => o.v > 0.3);
    const { S, cf } = lee || saving(this, seen);
    this.air = air;
    this.S = S;
    this.cf = cf;
    this.band = this.together ? this.#band(seen, power) : 0;
    const v = step(this.v, this.watts(this.power), grade, kg, this.cf, dt, crr, this.band, air);
    const most = mostSpeed(this, seen, speedAt(this.watts(this.power), grade, kg, 1, crr, air), lee ? lee.room : Math.min(FULL.N, fit(width, SEP)));
    this.v = Math.min(v, Math.max(most, this.v - FULL.A * dt));
    this.d += this.v * dt;
    // Beside a wheel in its lee is no passing.
    this.passing = !(lee && S > 0) && seen.some(o => o.d > this.d && o.d - BIKE_LEN < this.d && this.v > o.v);
    return this;
  }

  // Kept together: my share of the band, among those who pedalled in the
  // last IDLE s; who stops is let go.
  #band(seen, power) {
    for (const o of [{ id: this, power }, ...seen]) if ((o.power ?? 1) > 0) this.pedalled.set(o.id, this.t);
    if (!(this.pedalled.get(this) >= this.t - IDLE)) return 0;
    return band([this, ...seen.filter(o => this.pedalled.get(o.id) >= this.t - IDLE)])[0];
  }
}
