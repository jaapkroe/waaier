// What the coach's own screen keeps of each rider during a ride, a second at
// a time, of the packs the room sends anyway; nothing of it leaves the
// device. What it makes of it is in study.js, fetched with that screen. No DOM.

// A rider's second: [watts, cadence, heart rate, target in watts (0: none), the workout's step (-1: none)]; null: nothing heard.
export const [W, RPM, HR, AIM, STEP] = [0, 1, 2, 3, 4];
const GONE = 5; // s without a word from who rode: the connection is away

export class Team {
  constructor() { this.secs = 0; this.riders = new Map(); }

  // One second of the ride: who is heard, [{id, power, cadence, hr, aim}], and the step of the workout that runs (-1: none).
  tick(list, step = -1) {
    for (const o of list) {
      const a = this.riders.get(o.id) || Array(this.secs).fill(null);
      this.riders.set(o.id, a);
      a[this.secs] = [Math.round(o.power || 0), Math.round(o.cadence || 0), Math.round(o.hr || 0), step < 0 ? 0 : Math.round(o.aim || 0), step];
    }
    this.secs++;
    for (const a of this.riders.values()) while (a.length < this.secs) a.push(null);
  }

  // From where a rider has ridden: what stood still before the first turn of the pedals is no part of it.
  ridden(id) {
    const a = this.riders.get(id) || [], from = a.findIndex(x => x && x[W] > 0);
    return from < 0 ? [] : a.slice(from);
  }

  // How long a rider who rode is silent, s; 0: still heard.
  silent(id) {
    const a = this.riders.get(id) || [];
    let n = 0;
    while (n < a.length && !a[a.length - 1 - n]) n++;
    return n < a.length && n >= GONE ? n : 0;
  }
}
