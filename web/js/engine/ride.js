// My rider on the road. Every phone moves its own rider and hears where the
// others are, so a slow connection never makes your own legs lag.
//
// others: [{id, d, v, speed, off, pass, power, ftp}] at this moment: where,
// how fast its legs take it and it goes (kept together, the group's speed;
// else the same, and v without it), whether it swung off (dropping back: not
// a wheel to follow), whether it is passing someone, and its watts and FTP.
import { BIKE_LEN, CRR, DRAFT_ZONE, EVEN, draft, speedAt, step } from './physics.js';

const HOLD = 0.5;         // m of wheel gap at which one sits on the wheel
const BESIDE = -0.4;      // closer than this, one rides beside it, not behind it
// Coming up to a wheel one eases off, and the drag alone takes 0.2 m/s off
// a second: in the wheel at 35 km/h, 16 N on 84 kg. From 3 m, where Olds
// measured the shelter to begin, to HOLD that is 1 m/s. Closing faster, one
// would have to brake: riding free, whose legs go faster goes round instead,
// at once, and past the lot.
const EASE = 0.2;         // m/s²
const CLOSE = 1;          // m/s: √(2 · EASE · (3 − HOLD))
const SIDE = 0.25;        // going round: this much of the shelter of who is beside or just ahead
const BRAKE = 2;          // m/s²: behind a wheel or beside one, nobody stops dead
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

  // grade and crr: the slope and the rolling resistance where I am.
  step(dt, { power, grade, crr = CRR, others = [] }) {
    this.age += dt;
    this.power += (power - this.power) * Math.min(1, dt / 1.2);
    this.usual += (power - this.usual) * Math.min(1, dt / 30);
    const w = this.watts(this.power);
    const kg = this.body;
    const ahead = others.filter(o => o.d > this.d && !o.off && o.v > 1).sort((a, b) => a.d - b.d);
    const wheels = ahead.filter(o => o.d - this.d - BIKE_LEN > BESIDE);
    const gap = wheels.length ? wheels[0].d - this.d - BIKE_LEN : Infinity;
    const wheel = gap <= DRAFT_ZONE ? wheels[0] : null;

    // How fast the legs hold, alone in the wind, once there.
    let top;
    const fast = () => (top ??= speedAt(w, grade, kg, 1, crr));
    this.alone = step(this.alone, w, grade, kg, 1, dt, crr);
    this.#decide(dt, { solo: this.alone, wheel, gap, ahead, others, fast });
    // Half beside someone who stays there: we are the one to slot in behind.
    const half = !this.passing && !this.off && ahead.find(o => o !== wheel && !o.pass && o.d - this.d - BIKE_LEN <= BESIDE);

    const behind = wheel && !this.passing && !this.off;
    // Going round, riding free: on the wheel of one ahead who goes round too,
    // or whom one does not get past; else a little of the shelter of who is
    // beside or just ahead.
    const out = this.passing && !this.together;
    const lane = out && wheels.find(o => o.d - this.d - BIKE_LEN <= DRAFT_ZONE && ((o.pass && !this.#round(o, fast)) || !this.#by(o, fast)));
    let cf = 1;
    if (behind) cf = draft(gap, line(this.d, wheels));
    else if (lane) cf = draft(lane.d - this.d - BIKE_LEN, line(this.d, wheels.filter(o => o.d >= lane.d)));
    else if (out && ahead.length) cf = 1 - SIDE * (1 - draft(ahead[0].d - this.d - BIKE_LEN));
    this.cf += (cf - this.cf) * Math.min(1, dt / 0.8);
    this.v = step(this.v, w, grade, kg, this.cf, dt, crr);

    if (this.together) {
      this.speed = this.#inGroup(half ? -0.5 : gap, others);
    } else {
      // On the wheel: as fast as the wheel, and no closer than HOLD; coming
      // up to it, easing off. What that takes is the speed one came with,
      // not the legs: those still go past, if they are clearly faster.
      const most = Math.min(behind ? wheel.v + ease(gap - HOLD) : Infinity, half ? half.v - 0.3 : Infinity,
        lane ? lane.v + ease(lane.d - this.d - BIKE_LEN - HOLD) : Infinity);
      if (this.v > most) {
        this.v = Math.max(most, this.v - BRAKE * dt);
        this.alone = Math.min(this.alone, Math.max(this.v, fast()));
      }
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

  #decide(dt, { solo, wheel, gap, ahead, others, fast }) {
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
      if ((!this.together && this.#round(wheel, fast)) || this.pushFor >= PUSH_S) {
        this.passing = true;
        this.failFor = this.passFor = 0;
      }
    }
    if (!this.passing) return;
    this.pushFor = 0;
    this.passFor += dt;
    // Riding free, one goes past those in the line (not those going round
    // too), beside or in the zone ahead, while the speed or the legs carry
    // one past them. Else past who is within reach.
    const free = !this.together && !this.lead;
    const them = others.filter(o => !o.off && o.v > 1 && !(free && o.pass));
    const reach = this.lead ? GROUP : BIKE_LEN + 1;
    const still = free ? o => o.d - this.d - BIKE_LEN <= DRAFT_ZONE && this.#by(o, fast) : o => o.d - this.d < reach;
    const beside = them.some(o => o.d <= this.d && this.d - o.d < BIKE_LEN + 0.2);
    if ((!beside && !them.some(o => o.d > this.d && still(o))) || this.passFor > (this.lead ? 2 : 1) * PASS_S) {
      this.passing = this.lead = false;
      return;
    }
    if (this.together) return; // the group lets us through
    const to = free ? ahead.find(o => !o.pass && o.d - this.d - BIKE_LEN <= DRAFT_ZONE) : wheel;
    this.failFor = to && solo < to.v + 0.05 ? this.failFor + dt : 0;
    if (this.failFor >= FAIL_S) this.passing = this.lead = false;
  }

  // Riding free, whether one goes round o at once: coming up too fast to ease
  // off, with legs that alone in the wind go clearly faster, as for an
  // attack. How fast one goes, not the legs: kept together until now, that
  // was the group's speed.
  #round(o, fast) { return this.speed - (o.speed ?? o.v) > CLOSE && fast() > o.v + PUSH_V; }
  // ... whether, once round, the speed or the legs carry one past o.
  #by(o, fast) { return this.speed - (o.speed ?? o.v) > PUSH_V || fast() > o.v + PUSH_V; }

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

// How much faster than the wheel one may still go, x m before HOLD: what
// easing off takes away by then, and close to it a settling in; nearer than
// HOLD, back a little.
const ease = x => (x < 0 ? Math.max(-0.5, 1.2 * x) : Math.min(1.2 * x, Math.sqrt(2 * EASE * x)));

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
