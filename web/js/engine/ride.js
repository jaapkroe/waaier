// My rider on the road. Every phone moves its own rider and hears where the
// others are, so a slow connection never makes your own legs lag.
//
// others: [{id, d, v, off, pass, power, ftp}] at this moment: where, how fast
// its legs take it, whether it swung off (dropping back: not a wheel to
// follow), whether it is passing someone, and its watts and FTP.
import { BIKE_LEN, DRAFT_ZONE, EVEN, draft, step } from './physics.js';

const HOLD = 0.5;         // m of wheel gap at which one sits on the wheel
const BESIDE = -0.4;      // closer than this, one rides beside it, not behind it
// Holding a wheel at a steady power keeps you there: only clearly harder,
// for a few seconds, goes past, not a wheel that eases a few per cent.
const PUSH_V = 0.5;       // m/s faster than the wheel, alone in the wind: that is an attack
const PUSH_S = 3;         // ... for this long
const HARDER = 1.1;       // kept together, riding this much harder than the wheel goes past it
const FAIL_S = 5;         // an attack that gains nothing for this long is over
const PASS_S = 25;        // ... and any attack is after this, so two do not ride side by side for ever
const SETTLED_S = 40;     // kept together, nobody attacks before this: at the start every push is one
const GROUP = 40;         // m: riders this near are one group
const PASS_V = 0.9;       // m/s: how fast one goes to the front or the back of a group kept together
const DROP_V = 0.95;      // of the group's speed, while dropping back

export class Ride {
  // eta: what of the watts reaches the wheel, DRIVE for a crank power meter.
  constructor({ ftp, kg, even = false, together = false, d = 0, eta = 1 }) {
    Object.assign(this, { ftp, kg, even, together, d, eta });
    this.v = 0;           // what the legs give
    this.alone = 0;       // ... out in the wind, from how fast they went: a start or a hill as for the wheel
    this.speed = 0;       // how fast it goes: the group's speed, kept together
    this.cf = 1;          // the share of the wind that is left
    this.power = 0;       // smoothed over a second or so
    this.usual = 0;       // ... over half a minute
    this.passing = false; // out in the wind, on the way past
    this.lead = false;    // ... all the way to the front (the company's turns)
    this.off = false;     // swung off, dropping to the back
    this.pushFor = 0;
    this.failFor = 0;
    this.passFor = 0;
    this.age = 0;
    this.wheelId = null;  // the wheel ahead, and how hard it rides, smoothed
    this.wheelEffort = 0;
  }

  // The rider the physics sees.
  get body() { return this.even ? EVEN.kg : this.kg; }
  watts(p) { return this.even ? (p / this.ftp) * EVEN.ftp : p * this.eta; }

  // How hard: of one's own FTP for equal effort, in watts otherwise.
  effort(power, ftp) { return this.even ? power / (ftp || this.ftp) : power; }

  // Whether one can get past now: kept together, not before the start has
  // settled.
  get open() { return !this.together || this.age > SETTLED_S; }

  // For company: a turn at the front, and back to the tail after it.
  takeLead() { this.lead = this.passing = true; this.off = false; this.failFor = this.passFor = 0; }
  dropBack() { this.off = true; this.lead = this.passing = false; }

  step(dt, { power, grade, others = [] }) {
    this.age += dt;
    this.power += (power - this.power) * Math.min(1, dt / 1.2);
    this.usual += (power - this.usual) * Math.min(1, dt / 30);
    const w = this.watts(this.power);
    const kg = this.body;
    const ahead = others.filter(o => o.d > this.d && !o.off && o.v > 1).sort((a, b) => a.d - b.d);
    const wheels = ahead.filter(o => o.d - this.d - BIKE_LEN > BESIDE);
    const gap = wheels.length ? wheels[0].d - this.d - BIKE_LEN : Infinity;
    const wheel = gap <= DRAFT_ZONE ? wheels[0] : null;
    // Half beside someone who stays there: we are the one to slot in behind.
    const half = !this.passing && !this.off && ahead.find(o => o !== wheel && !o.pass && o.d - this.d - BIKE_LEN <= BESIDE);

    this.alone = step(this.alone, w, grade, kg, 1, dt);
    this.#decide(dt, { solo: this.alone, wheel, gap, ahead, others });

    const behind = wheel && !this.passing && !this.off;
    const cf = behind ? draft(gap, line(this.d, wheels)) : 1;
    this.cf += (cf - this.cf) * Math.min(1, dt / 0.8);
    this.v = step(this.v, w, grade, kg, this.cf, dt);

    if (this.together) {
      this.speed = this.#inGroup(half ? -0.5 : gap, others);
    } else {
      // On the wheel: as fast as the wheel, and no closer than HOLD.
      if (behind && gap < HOLD + 0.2) this.v = Math.min(this.v, wheel.v + Math.max(-0.5, (gap - HOLD) * 1.2));
      if (half) this.v = Math.min(this.v, half.v - 0.3);
      if (this.off) {
        const near = others.filter(o => Math.abs(o.d - this.d) < GROUP && o.v > 1);
        if (near.length) this.v = Math.min(this.v, DROP_V * Math.min(...near.map(o => o.v)));
      }
      this.speed = this.v;
    }
    if (this.cf > 0.97) this.alone = this.v;
    this.d += this.speed * dt;
    return this;
  }

  #decide(dt, { solo, wheel, gap, ahead, others }) {
    if (this.off) {
      // Past the last one of the group: on the wheel again, at its speed.
      const passing = others.some(o => !o.off && o.v > 1 && o.d < this.d + BIKE_LEN && this.d - o.d < 12);
      if (passing) return;
      this.off = false;
      if (wheel) this.v = Math.max(this.v, wheel.v);
      return;
    }
    if (wheel && !this.passing) {
      // Kept together, everyone goes as fast, so speed tells nothing: who
      // rides harder than the wheel goes past. Riding free, the legs do it.
      const theirs = this.effort(wheel.power ?? 0, wheel.ftp);
      if (wheel.id !== this.wheelId) { this.wheelId = wheel.id; this.wheelEffort = theirs; }
      this.wheelEffort += (theirs - this.wheelEffort) * Math.min(1, dt / 2);
      const harder = wheel.power === undefined ? solo > wheel.v + PUSH_V : this.effort(this.power) > HARDER * this.wheelEffort + (this.even ? 0.01 : 3);
      const push = gap < 1.5 && (this.together ? this.age > SETTLED_S && harder : solo > wheel.v + PUSH_V);
      this.pushFor = push ? this.pushFor + dt : 0;
      if (this.pushFor >= PUSH_S) {
        this.passing = true;
        this.failFor = this.passFor = 0;
      }
    }
    if (!this.passing) return;
    this.pushFor = 0;
    this.passFor += dt;
    const reach = this.lead ? GROUP : BIKE_LEN + 1;
    const beside = others.some(o => !o.off && o.v > 1 && o.d <= this.d && this.d - o.d < BIKE_LEN + 0.2);
    if ((!beside && !ahead.some(o => o.d - this.d < reach)) || this.passFor > (this.lead ? 2 : 1) * PASS_S) {
      this.passing = this.lead = false;
      return;
    }
    if (this.together) return; // the group lets us through
    this.failFor = wheel && solo < wheel.v + 0.05 ? this.failFor + dt : 0;
    if (this.failFor >= FAIL_S) this.passing = this.lead = false;
  }

  // Kept together, everyone rides at the average of all legs and closes up to
  // the wheel ahead. Whoever stops is left, and comes back once riding.
  #inGroup(gap, others) {
    if (this.v < 1) return this.v;
    const all = [this, ...others.filter(o => o.v > 1)];
    const pace = all.reduce((a, o) => a + o.v, 0) / all.length;
    if (this.passing) return pace + PASS_V;
    if (this.off) return Math.max(0, pace - PASS_V);
    if (gap === Infinity) return pace;
    return Math.max(0, pace + Math.max(-1, Math.min(Math.max(4, gap * 0.05), (gap - HOLD) * 0.4)));
  }
}

// How many ride in the line ahead, each within the zone of the next.
function line(d, wheels) {
  let n = 0;
  let at = d;
  for (const o of wheels) {
    if (o.d - at - BIKE_LEN > DRAFT_ZONE) break;
    n++;
    at = o.d;
  }
  return n;
}
