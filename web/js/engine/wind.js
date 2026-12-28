// The wind over a ride, and who rides in whose lee in it (docs/physics.md,
// "Wind"). Nobody steers: one's place across the road follows from who rides
// where along it, as one's own phone has it, which tells the others.
import { MIN, VY, inOrder } from './bunch.js';
import { BIKE_LEN, HOLD, LEAD, LINE, LINE_N, ZONE, shelter } from './physics.js';
import { FELT } from './race.js';
import { FORCES } from './sky.js';

// Beaufort to m/s at 10 m (0.836 · B^1.5), where a forecast has it, and from
// there to a rider's height, 1.2 m over open grassland (the logarithmic profile).
const LOW = 0.64;
export const speedOf = bft => LOW * 0.836 * bft ** 1.5;

// A plan's wind: {bft, from: the degrees it blows from, 0 the north, 90 the
// east}, the same everywhere, all ride long; null: none.
export const windOf = w => (w?.bft > 0 && Number.isFinite(w.from) ? { bft: Math.min(FORCES.at(-1), w.bft), from: w.from } : null);
// The air for who rides `dir` degrees in it.
export function airAt({ bft, from }, dir) {
  const v = speedOf(bft), a = ((dir - from) * Math.PI) / 180;
  return { head: v * Math.cos(a), side: v * Math.sin(a) };
}

const EDGE = 0.4;         // m left free at each edge of the road
const TURN = [0.1, 0.35]; // the side wind over the headwind: from where to where who leads moves to the windward edge
const KEEP = 0.1;         // of shelter a metre: what moving across must bring
const CLEAR = 0.8;        // m: who holds a place keeps it until another leads by this much
const SPARE = 0.15;       // m further back than right beside the wheel ahead: there the lee is steady
const PAST = BIKE_LEN + 0.25; // m: clear of a wheel, and free to go across behind or before it
const CLOSE = 0.5;        // m behind the one ahead, at the least, in a wind from right beside it
const SLOW = 1;           // m/s: in air that comes slower than this the lee fades

// How many ride side by side on a road of so many m, so many m apart.
export const fit = (width, apart = MIN) => Math.max(1, Math.floor((width - 2 * EDGE) / apart + 1e-9) + 1);

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// How far aside of p one must be: MIN beside it, less from HOLD behind its wheel.
const aside = (p, s) => MIN * clamp((BIKE_LEN + HOLD - Math.abs(p.d - s.d)) / HOLD, 0, 1);
// How far behind another's front wheel s best rides in its lee: right beside it
// and a little back, or behind its wheel. And whether the road ends before that.
const aback = s => Math.min(BIKE_LEN + HOLD, Math.max(CLOSE, MIN / s.tan + SPARE));
const full = (s, p, back) => s.lee * p.to + back * s.tan > s.half + 0.1;
// The shelter of s at y in the lee of p at py. That lies along the air's own
// way: worth shelter() at its middle and nothing MIN aside of it, and a tenth
// more for each more in the line.
function inLee(s, y, p, py) {
  const a = p.d - s.d, b = s.lee * (y - py), on = a * s.cos + b * s.sin, off = Math.abs(a * s.sin - b * s.cos);
  return on <= 0 || off >= MIN ? 0 : shelter(Math.max(0, on - BIKE_LEN)) * (1 - off / MIN) * (1 + LINE * Math.min(LINE_N, p.n - 1));
}

export class Lee {
  constructor() {
    // id: {y: m right of the middle of the road, to: where it goes, S: the share of
    // the air drag that is saved, wheel: whose lee it is in, n: how many from it
    // forward in the line, tail: ... and behind it}
    this.all = new Map();
    this.order = []; // the ids from the front to the back
  }

  // riders: [{id, d, v, y: where its own phone says it goes across}], dt s on.
  // road(d): {air, width} there.
  step(dt, riders, road) {
    const { all } = this, on = new Set(riders.map(r => r.id));
    for (const id of all.keys()) if (!on.has(id)) all.delete(id);
    const list = inOrder(riders, this.order, (a, b, first) => (Math.abs(a.d - b.d) > CLEAR ? a.d > b.d : first)).map(r => {
      if (!all.has(r.id)) all.set(r.id, { id: r.id, y: null, to: null, S: 0, wheel: null, n: 1, tail: 0 });
      const { air, width } = road(r.d), u = r.v + air.head, tan = Math.abs(air.side) / Math.max(SLOW, u), cos = 1 / Math.hypot(1, tan);
      const half = Math.max(0, width / 2 - EDGE), lee = air.side < 0 ? -1 : 1, turn = clamp((tan - TURN[0]) / (TURN[1] - TURN[0]), 0, 1);
      return Object.assign(all.get(r.id), { d: r.d, said: r.y, rides: r.v > 0.3, fade: clamp(u / SLOW, 0, 1), tan, cos, sin: tan * cos, half, lee, turn, room: fit(width) });
    });
    this.order = list.map(s => s.id);
    // Each picks its place, those in front first, and moves there no faster than a
    // rider does. A rider on another phone has the place that phone picked.
    list.forEach((s, i) => {
      s.to = Number.isFinite(s.said) ? clamp(s.said, -s.half, s.half) : this.#pick(s, i, list);
      s.y = s.y === null ? s.to : s.y + clamp(s.to - s.y, -VY * dt, VY * dt);
    });
    this.#shelter(list);
    return this;
  }

  // The best place across for s: in the lee of one before it, round those
  // beside it, and not through them; else at the windward edge, where it leaves room.
  #pick(s, i, list) {
    const { half } = s, home = -s.lee * half * s.turn, fresh = s.y === null;
    const before = list.slice(0, i).filter(p => p.d - s.d < BIKE_LEN + ZONE + 2 * half), beside = before.map(p => [p.to, aside(p, s)]).filter(([, m]) => m > 0);
    let from = -half, till = half;
    for (const p of fresh ? [] : list) {
      if (p === s || p.y === null || Math.abs(p.d - s.d) > PAST) continue;
      if (p.y < s.y) from = Math.max(from, Math.min(s.y, p.y + MIN));
      else till = Math.min(till, Math.max(s.y, p.y - MIN));
    }
    let best = home, most = -Infinity;
    for (const y0 of [home, ...(fresh ? [] : [s.to]), ...before.map(p => p.to + s.lee * (p.d - s.d) * s.tan), ...beside.flatMap(([y, m]) => [y - m, y + m])]) {
      const y = Math.max(from, Math.min(till, y0)), S = Math.max(0, ...before.map(p => inLee(s, y, p, p.to)));
      const worth = Math.max(S - (fresh ? 0 : KEEP * Math.abs(y - s.to)), -0.01 * Math.abs(y - home)) - Math.max(0, ...beside.map(([o, m]) => (m - Math.abs(y - o)) / MIN));
      if (worth > most + 1e-6) [best, most] = [y, worth];
    }
    return best;
  }

  // What each saves where it is now: nothing behind who stands still, nor
  // where it has no room beside another: the more the further it is behind that
  // one, so that nothing jumps when one rides past. And the lines they make.
  #shelter(list) {
    const now = list.map(s => {
      let S = 0, wheel = null, lack = 0;
      for (const p of list) {
        if (p === s || !p.rides) continue;
        const short = clamp((aside(p, s) - Math.abs(s.y - p.y)) / MIN, 0, 1), x = inLee(s, s.y, p, p.y) * (1 - short);
        if (x > 0 && x > S - 1e-6) [S, wheel] = [x, p]; // of two as good the nearest
        lack = Math.max(lack, short * clamp(0.5 + (p.d - s.d) / (2 * CLEAR), 0, 1));
      }
      return { S: S * s.fade * (1 - lack), wheel };
    });
    const tail = new Map(); // by who leads it: the longest close behind
    list.forEach((s, i) => { const { S, wheel: p } = now[i]; if (S > FELT && p.d - s.d < BIKE_LEN + 1) tail.set(p, Math.max(tail.get(p) || 0, 1 + s.tail)); });
    list.forEach((s, i) => {
      const { S, wheel } = now[i];
      Object.assign(s, { S, wheel, n: 1 + (wheel ? Math.min(LINE_N, wheel.n) * Math.min(1, S / 0.2) : 0), tail: Math.min(LEAD.length - 1, tail.get(s) || 0) });
    });
  }

  // As physics.js's saving, for the rider: S, the wheel, and cf, what is left of
  // its air drag. And how many ride side by side there (room), and where it goes
  // across, m right of the middle of the road (y).
  of(id) {
    const s = this.all.get(id);
    return s ? { S: s.S, wheel: s.wheel, cf: 1 - Math.max(s.S, LEAD[s.tail]), room: s.room, y: s.to } : { S: 0, wheel: null, cf: 1, room: Infinity, y: 0 };
  }

  // Where the picture has it go across, as y; null without a side wind.
  place(id) { const s = this.all.get(id); return s?.turn > 0 ? s.to : null; }

  // In a side wind so strong that one sits beside a wheel rather than behind it (TURN):
  // 'echelon' for who is in a lee, 'gutter' for who comes close behind one in such a lee
  // and finds no room left in that one's; else ''.
  among(id) {
    const s = this.all.get(id), p = this.all.get(this.before(id)[0]);
    if (s?.turn !== 1) return '';
    return s.S > FELT ? 'echelon' : p?.S > FELT && p.d - s.d < BIKE_LEN + ZONE && full(s, p, aback(s)) ? 'gutter' : '';
  }

  // Who have their places before it, the nearest first.
  before(id) { return this.order.slice(0, Math.max(0, this.order.indexOf(id))).reverse(); }

  // Where it would sit in another's lee: how far behind its wheel (hold; under 0:
  // beside it), and what that saves: nothing where the road ends before it. On
  // the windward side of it: first behind its wheel, and then across.
  behind(id, other) {
    const s = this.all.get(id), p = this.all.get(other), back = s && aback(s);
    if (!s || !p || (s.turn > 0 && s.lee * (s.y - p.y) < 0)) return { hold: HOLD, S: shelter(HOLD) };
    if (full(s, p, back)) return { hold: HOLD, S: 0 };
    return { hold: back - BIKE_LEN, S: shelter(Math.max(0, back / s.cos - BIKE_LEN)) };
  }
}
