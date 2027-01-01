// Where the others ride, from what is heard of them (docs/server.md, `pos` and
// `pack`): each phone says where its rider is four times a second, and here
// they ride on between two of those, without a jump, and never backwards.
// Times are in ms on one clock of my own.
const TRUST = 0.2;  // of what a message says otherwise than expected is believed at once: the rest is mostly the network's
const FAR = 3;      // m: more than this is no noise, and all of it is
const JUMP = 25;    // m: shown there at once, not glided to
const GLIDE = 1.5;  // /s: how fast a correction is shown ...
const LEAST = 0.5;  // ... and never so that a rider goes slower than this much of its speed
const QUIET = 8;    // s without a word: not shown any more
const ON = 3;       // s: rides on at its speed this long

export class Heard {
  constructor() {
    this.spots = new Map(); // rider id: what it last said, when that was true (at), and where it is shown
    this.road = new Map();  // rider id: metres, as the last pack said: mine too, the same on every phone
    this.far = new Map();   // ... and as the last pack that had them said, this ride: who stopped is in no pack
  }
  clear() { this.spots.clear(); this.road.clear(); this.far.clear(); }

  // A pack, [[id, age in ms as it left the server, p]]; base: when that was, on my clock. mine: the id to leave out.
  pack(list, base, now, mine) {
    const { spots, road, far } = this;
    road.clear();
    for (const [id, , p] of list) { road.set(id, p[0]); far.set(id, p[0]); }
    for (const [id, age, p] of list) {
      if (id === mine) continue;
      // aim: their own target, W; flags: 2 passing, 4 the heart rate holds that
      // target back; across: where they go across the road (bunch.js); y: the
      // same as the lee has it, in a wind (wind.js).
      const [said, v, speed, power, cadence, hr, flags, aim = 0, across, y] = p;
      const at = base - age, s = spots.get(id) || { id, show: said + (speed * (now - at)) / 1000 };
      // Where the last one put it at that time: a little of the difference counts.
      const guess = s.at === undefined ? said : s.d + ((s.speed + speed) / 2) * ((at - s.at) / 1000);
      const d = Math.abs(said - guess) > FAR ? said : guess + TRUST * (said - guess);
      spots.set(id, Object.assign(s, { d, said, v, speed, power, cadence, hr, aim, across, y, pass: !!(flags & 2), held: !!(flags & 4), at }));
    }
  }

  // The others now, dt s after the last time.
  others(now, dt) {
    const out = [];
    for (const s of this.spots.values()) {
      const age = (now - s.at) / 1000;
      if (age > QUIET) continue;
      const real = s.d + s.speed * Math.min(ON, age), on = s.speed * dt;
      s.show = Math.abs(real - s.show) > JUMP ? real : s.show + Math.max(LEAST * on, on + (real - s.show - on) * Math.min(1, dt * GLIDE));
      out.push({ ...s, d: s.show });
    }
    return out;
  }
}
