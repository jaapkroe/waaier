// Where each of us rides across the road, in every picture of it
// (docs/physics.md, "With others"). The physics knows only how far along
// each one is, and riders come up beside each other and past; here each
// keeps a line of its own, and who comes up from behind goes round, with
// room and no faster aside than a rider moves. No speed, gap or shelter
// changes: only where we are drawn. In a side wind one's place does matter,
// and wind.js says it: here it is only ridden to.
//
// The physics lets at most four ride side by side (ride.js's FULL), but on the
// same watts they overlap by any part of a bike, and moving aside takes time.
// So who has no room beside yet is drawn behind the wheel ahead, and those
// ahead a little further on: at most ALONG m from where the ride has them. I am
// always drawn where I am.
//
// In a group each one's own phone picks where it goes across and tells the
// others (goes, `across` in step), so that everyone sees us on the same side
// of each other.
//
// In here a place across is m toward the verge that we keep to (+) from the
// riders' path (scenery.js's lane), the same on the left as on the right.
import { BIKE_LEN, G } from './physics.js';

export const MIN = 0.55;  // m: two beside each other come no closer, elbow to elbow
export const VY = 0.6;    // m/s: no faster aside, ...
export const AY = 0.8;    // m/s²: ... and no sooner; ours, no source gives how fast riders move aside
export const ALONG = 1;   // m: drawn no further ahead of or behind where the ride has one
export const LEAD = 0.8;  // m: who was behind is in front once this far ahead
export const MINE = 0.75; // m: my own line, out toward the verge
export const SEP = 0.8;   // m between two beside each other, where there is room
const BACK = 0.35;        // m/s: back to one's own line
const LINES = [-0.95, 0.1]; // m: from where to where the others' own lines lie: beside mine, so nobody hides right in front of me, nor rides into the camera
const SPREAD = 1.7;       // m: in a group our lines lie from MINE to this much further from the verge, ...
const GOLDEN = 0.618;     // ... each this share of it on from the one before, round: any few of them lie apart
const SAID = 0.3;         // m: as far as one moves aside while word of it is under way
const DRIFT = 0.1;        // m: nobody rides dead straight: this far either way of it, over some 20 s
const STEER = 0.25;       // of one's speed, at most, aside: a bike that stands does not slide
const SOON = 2.5;         // s before the wheel ahead: time enough to move out for it
const NARROW = [5, 3.5, 2, 1, 0]; // s ahead: who rides wide moves in before the road narrows
const CLEAR = 0.8;        // m past one, before coming back in
const TAIL = 0.25;        // m behind a wheel, drawn there for want of room
const SLIP = 1.2;         // m/s: back to where the ride has one, ...
const MOST = 2;           // ... behind one it comes up to fast; ours
const SLOW = 2.5;         // m/s²: ... and no sooner

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// 0..1, the same each time for the same text.
const seeded = text => {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
};
// Beside each other with room; and how far ahead one must be of who is dy m
// aside of it: a bike's length and a little, less where they are almost clear.
const clear = dy => Math.abs(dy) > MIN - 0.02;
const need = dy => (BIKE_LEN + TAIL) * clamp((MIN - 0.02 - Math.abs(dy)) / 0.05, 0, 1);
// How sharp the road bends where one rides, rad to the right a metre; dir(m):
// which way one goes m further on. Over some metres, as a rider leans in and
// comes up again, not at once; and in steps: at the end of a road one turns
// right round in some 4 m, which all at once has no side.
const between = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const bending = dir => [-5, -2.5, 0, 2.5].reduce((sum, m) => sum + between(dir(m), dir(m + 2.5)), 0) / 10;
// How far a rider leans over, rad to the right: as far as the bend (turn, rad
// to the right a metre) at v m/s takes, and moving aside (ay, m/s² to the
// right); no further than a rider dares.
export const leaning = (v, turn, ay = 0) => clamp(Math.atan((v * v * turn + ay) / G), -0.5, 0.5);
// How far y is outside a..b.
const away = (y, { a, b }) => (y < a ? a - y : y > b ? y - b : 0);
// The riders from the front to the back, was the ids as they were before, who is
// new by where they ride: ahead(a, b, first) says whether a goes before b, first
// whether it did.
export function inOrder(riders, was, ahead) {
  const on = new Map(riders.map(r => [r.id, r])), known = new Set(was), out = [];
  const left = [...was.filter(id => on.has(id)).map(id => on.get(id)), ...riders.filter(r => !known.has(r.id)).sort((a, b) => b.d - a.d)];
  const rank = new Map(left.map((r, i) => [r, i]));
  while (left.length) {
    const i = left.findIndex(r => !left.some(o => o !== r && ahead(o, r, rank.get(o) < rank.get(r))));
    out.push(...left.splice(Math.max(0, i), 1));
  }
  return out;
}
// The road where nothing says how wide it is: a path as the drawn road's.
export const PATH = () => ({ lo: -1.5, hi: 1.5, mid: 0 });

export class Bunch {
  // keep: 1 on a road kept on the right, −1 on the left.
  constructor({ keep = 1 } = {}) {
    this.keep = keep;
    this.t = 0;
    this.all = new Map(); // id: {y, vy, ay: across; a, va: ahead of the ride's place; to: where it goes; line, phase}
    this.order = [];      // the ids from the front to the back, without who is beside changing about
  }

  // riders: [{id, d, v, me, n, across}], where each is now, dt s on. n: its
  // number in a group, the same on every phone, which gives it its line; none
  // in a ride alone, where the company's lie beside mine. across: where its own
  // phone says it goes (goes). room(d): how far right (hi) and left (lo) of the
  // riders' path one can ride there, and where the middle of the road is (mid).
  // lee: who has what place in a wind (wind.js), stepped already: in a side
  // wind each goes there.
  step(dt, riders, room = PATH, lee = null) {
    const { all } = this;
    this.t += dt;
    const on = new Map(riders.map(r => [r.id, r]));
    for (const id of all.keys()) if (!on.has(id)) all.delete(id);
    const list = this.#ordered(on).map(r => {
      if (!all.has(r.id)) {
        const line = r.me ? MINE : LINES[0] + (LINES[1] - LINES[0]) * seeded(r.id);
        all.set(r.id, { y: null, vy: 0, ay: 0, a: 0, va: 0, to: null, line, phase: 6.283 * seeded(r.id + ' ') });
      }
      const s = all.get(r.id);
      const group = r.n >= 0;
      if (group) s.line = MINE - SPREAD * ((r.n * GOLDEN) % 1);
      return Object.assign(s, { id: r.id, d: r.d, v: r.v, me: !!r.me, group, across: r.across });
    });
    this.order = list.map(s => s.id);
    // The road each has, the least of the next few seconds: out of its way in time.
    // wide: all of it, before who rides beside takes some.
    for (const s of list) {
      let lo = -Infinity, hi = Infinity, mid = 0;
      for (const k of NARROW) {
        const r = room(s.d + s.v * k), [l, h] = this.keep > 0 ? [r.lo, r.hi] : [-r.hi, -r.lo];
        lo = Math.max(lo, l); hi = Math.min(hi, h); mid = this.keep * (r.mid || 0);
      }
      if (lo > hi) lo = hi = (lo + hi) / 2;
      Object.assign(s, { lo, hi, mid, wide: [lo, hi] });
    }
    // Who rides beside one at the edge makes room for it as the road narrows, and the next for that one.
    const across = list.filter(s => s.y !== null).sort((a, b) => b.y - a.y), beside = (p, q) => Math.abs(p.d + p.a - q.d - q.a) < BIKE_LEN + 0.3;
    for (const [i, p] of across.entries()) for (const q of across.slice(i + 1)) if (beside(p, q)) q.hi = Math.max(q.lo, Math.min(q.hi, p.hi - MIN));
    for (const [i, q] of across.reverse().entries()) for (const p of across.slice(i + 1)) if (beside(p, q)) p.lo = Math.min(p.hi, Math.max(p.lo, q.lo + MIN));
    // Each finds its place, those in front first: who is behind goes round.
    list.forEach((s, i) => {
      const y = s.across ?? lee?.place(s.id) ?? null, own = this.#pick(s, i, list);
      s.to = y === null ? own : clamp(s.mid + this.keep * y, ...(s.across === undefined ? [s.lo, s.hi] : s.wide));
      s.busy ||= y !== null;
      if (s.y === null) s.y = s.to;
    });
    this.#aside(dt, list);
    this.#along(dt, list);
    return this;
  }

  // Where a rider is drawn, `since` s after the last step, at the ride's d:
  // {side: m right of the riders' path, d, vy: m/s to the right, ay: m/s²}.
  of(id, d, since = 0) {
    const s = this.all.get(id), { keep } = this;
    return s ? { side: keep * (s.y + s.vy * since), d: d + s.a + s.va * since, vy: keep * s.vy, ay: keep * s.ay } : { side: keep * MINE, d, vy: 0, ay: 0 };
  }

  // Where a rider goes across, m right of the middle of the road: what my phone
  // tells the others of me. No further on than SAID, as it may never get there.
  goes(id) { const s = this.all.get(id); return s ? this.keep * (s.y + clamp(s.to - s.y, -SAID, SAID) - s.mid) : 0; }

  // Everyone from the front to the back. Who was in front stays so until
  // another leads by LEAD, and is clear of it, not still drawn behind its
  // wheel: riders side by side do not change about.
  #ordered(on) {
    const { all } = this;
    return inOrder([...on.values()], this.order, (a, b, first) => { // a before b
      const x = a.d - b.d, p = all.get(a.id), q = all.get(b.id), free = !p || !q || clear(p.y - q.y) || Math.abs(x) > 2 * ALONG || Math.abs(x + p.a - q.a) > BIKE_LEN;
      return free ? x > LEAD : first;
    });
  }

  // The best place across for s: near its own line, clear of who is beside
  // it and who it comes up to, and reached without riding through one
  // beside. In a file behind a wheel costs more the more it is faster.
  #pick(s, i, list) {
    // On a trail, where two just fit, all keep to the verge: who comes past has the other side.
    const trail = s.hi - s.lo < 2 * MIN, near = [], fresh = s.y === null;
    const home = trail ? s.hi : clamp(s.line + (s.me && !s.group ? 0 : DRIFT * Math.sin(this.t / 3.3 + s.phase)), s.lo, s.hi);
    let from = s.lo, till = s.hi;
    list.forEach((o, k) => {
      if (o === s || o.y === null) return;
      const front = k < i, x = o.d - s.d, drawn = x + o.a - s.a, beside = Math.abs(drawn) < BIKE_LEN + 0.1;
      const c = s.v - o.v, gap = x - BIKE_LEN;
      if (front ? !(beside || (x > -BIKE_LEN && (gap < 0.3 || (c > 0.1 && gap / c < SOON)))) : !(beside || (drawn < 0 && -drawn < BIKE_LEN + CLEAR))) return;
      // What it takes across: with who is in front where it goes too. How far
      // back I would have to be drawn to stay behind it, 3 s on.
      const [a, b] = front ? [Math.min(o.y, o.to), Math.max(o.y, o.to)] : [o.y, o.y];
      near.push({ a, b, front, beside, tight: o.tight, file: 0.3 + 0.7 * clamp(TAIL - gap + 3 * Math.max(0, c), 0, 4) });
      // Not through one beside; past one whose wheel I almost clear, behind it (#along).
      if (fresh || Math.abs(drawn) > BIKE_LEN - (front ? 0.5 : 0) || Math.abs(o.y - s.y) < MIN - 0.15) return;
      if (o.y < s.y) from = Math.max(from, o.y + MIN);
      else till = Math.min(till, o.y - MIN);
    });
    s.busy = near.length > 0;
    s.tight = from > till;
    if (!near.length) return home;
    if (s.tight) return clamp((from + till) / 2, s.lo, s.hi); // no room between two: in the middle, and they make some
    const mine = !s.group && list.find(o => o.me && o !== s && o.y !== null && Math.abs(o.d - s.d) < 10);
    const at = fresh ? home : s.y, last = fresh ? home : s.to;
    let best = clamp(at, from, till), least = Infinity;
    for (const y0 of [home, last, at, from, till, ...near.flatMap(n => [n.a - SEP, n.a - MIN - 0.05, n.b + SEP, n.b + MIN + 0.05])]) {
      const y = clamp(y0, from, till);
      let cost = 0.5 * Math.abs(y - home) + 0.2 * Math.abs(y - at) + 0.3 * Math.min(0.5, Math.abs(y - last)) + 0.3 * Math.max(0, s.mid - 0.3 - y);
      if (mine) cost += 0.8 * Math.max(0, MIN - Math.abs(y - mine.y)); // I stay in sight, and what I see
      for (const n of near) {
        const off = away(y, n);
        if (n.tight) cost += 2 * Math.max(0, SEP - off); // make room for who has none
        if (n.front && off < SEP) cost += (off < MIN ? n.file + 0.5 * (MIN - off) : 0) + 0.8 * (SEP - off);
        // One behind goes round me: I do not make way for it, only come no closer.
        if (!n.front) cost += Math.max(0, Math.min(SEP, Math.abs(at - n.a)) - off);
      }
      if (cost < least - 1e-6) [best, least] = [y, cost];
    }
    s.tight = near.some(n => n.beside && Math.min(away(best, n), away(at, n)) < MIN - 0.05);
    return best;
  }

  // Across: at a bounded speed and no sudden one, braking in time for where
  // it goes and for who is beside.
  #aside(dt, list) {
    const next = list.map(s => {
      const e = s.to - s.y, most = Math.min(s.busy ? VY : BACK, STEER * s.v);
      let v = Math.sign(e) * Math.min(most, 0.85 * Math.sqrt(2 * AY * Math.abs(e)), Math.abs(e) / 0.5), hard = 1;
      for (const o of list) {
        const x = o.d + o.a - s.d - s.a;
        // Another's own phone looked out for who is beside: held up here it would stay on the wrong side.
        if (o === s || s.across !== undefined || Math.abs(x) > BIKE_LEN + 0.1) continue;
        const dy = o.y - s.y, dir = Math.sign(dy) || 1, free = Math.abs(dy) - MIN;
        // Toward it no faster than it can still brake; nearer than MIN (a road that narrows), apart.
        if (Math.abs(dy) < MIN - 0.25) continue; // through it already: on
        const may = free > 0 ? 0.7 * Math.sqrt(AY * free) : Math.max(-0.2, 4 * free);
        if (dir * v > may) { v = dir * Math.max(may, -most); hard = 2; }
      }
      return s.vy + clamp(v - s.vy, -hard * AY * dt, hard * AY * dt);
    });
    list.forEach((s, i) => {
      s.ay += ((next[i] - s.vy) / dt - s.ay) * Math.min(1, dt / 0.25);
      s.vy = next[i];
      s.y += s.vy * dt;
    });
  }

  // Along: who is right behind another, with no room beside, is drawn behind
  // its wheel. The least that keeps all apart, half by the one ahead; then
  // there at a bounded speed, and back when there is room.
  #along(dt, list) {
    const pairs = [], to = list.map(() => 0);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j], x = p.d - q.d, cross = clear(p.y - q.y) && (p.y - q.y) * (p.y - q.to) < 0;
      const n = cross ? BIKE_LEN + TAIL : need(p.y - q.y);
      if (n > 0 && x < n + 2 * ALONG && x > -2 * ALONG) pairs.push([i, j, n]);
    }
    for (let k = 0; pairs.length && k < 12; k++) for (const [i, j, n] of pairs) {
      const over = n - (list[i].d + to[i] - list[j].d - to[j]);
      if (over <= 0) continue;
      const up = list[i].me ? 0 : ALONG - to[i], back = list[j].me ? 0 : to[j] + ALONG;
      const a = Math.min(up, Math.max(over / 2, over - back)), b = Math.min(back, over - a);
      to[i] += a;
      to[j] -= b;
    }
    const want = list.map((s, i) => clamp(1.5 * (to[i] - s.a), -SLIP, SLIP));
    for (const [i, j, n] of pairs) {
      // No faster up to the wheel than it can still brake.
      const [p, q] = [list[i], list[j]], free = p.d + p.a - q.d - q.a - n, may = free > 0 ? Math.sqrt(1.5 * free) : 2 * free;
      const over = q.v + want[j] - p.v - want[i] - may;
      if (over > 0) { if (q.me) want[i] += over; else want[j] -= over; }
    }
    list.forEach((s, i) => {
      if (s.me) return;
      const v = clamp(want[i], -Math.min(MOST, 0.8 * s.v), MOST); // on, never back
      s.va += clamp(v - s.va, -2 * SLOW * dt, SLOW * dt);
      s.a += s.va * dt;
      if (Math.abs(s.a) > ALONG) { s.a = clamp(s.a, -ALONG, ALONG); s.va = 0; }
    });
  }
}
