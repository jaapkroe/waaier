// A ride under way, alone or in a room: my rider, the workout's clock, the
// trainer's orders and the recording.
import { sensors } from './ble/sensors.js';
import { Recorder, stats } from './engine/recorder.js';
import { Ride } from './engine/ride.js';
import { spot } from './engine/route.js';
import * as W from './engine/workout.js';
import { forgetSpots, net, others } from './net.js';
import { me, rides, store } from './store.js';
import { JERSEYS, T, beep } from './ui.js';

const NEUTRAL = 45; // s: everyone gets away together
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export const myFtp = () => me.ftp || W.ftpFor(me.level, me.kg);
export const profile = () => ({ name: me.name || '?', ftp: myFtp(), maxhr: me.maxhr, effort: me.effort, color: me.color, ready: sensors.ready });

export class Session {
  // plan: {workout, route, even, together, bots}; route: unpacked, or null for the open road.
  constructor({ solo, plan, route }) {
    Object.assign(this, { solo, plan, route });
    this.workout = W.valid(plan.workout) ? plan.workout : null;
    this.rideNo = solo ? 0 : net.room.ride;
    if (solo) {
      this.local = { riders: [{ id: 'me', ...profile(), on: true }], host: 'me', coach: '', clock: { pos: 0, at: Date.now() + 3000, run: true, level: 1 } };
    }
    this.you = solo ? 'me' : net.you;
    this.begins = this.clock.at;
    this.hr = new W.HrGuard();
    this.ease = new W.ErgEase();
    this.secs = 0;
    this.idle = 0;
    this.leadSecs = 0;
    this.others = [];
    this.bots = [];
    this.pace = 0;
    const live = store.get('live');
    const again = live && !solo && live.code === net.code && live.ride === this.rideNo;
    this.rec = again ? Recorder.from(live.rec) : new Recorder({ ftp: myFtp(), kg: me.kg, name: this.title(), road: route?.name || '', code: solo ? '' : net.code });
    this.ride = new Ride({ ftp: myFtp(), kg: me.kg, even: !!plan.even, together: true, d: null });
    this.from = again ? live.d : 0; // where the app was before it was reloaded
    if (again) this.leadSecs = live.lead || 0;
    if (solo) this.#addBots(plan.bots || 0);
    else if (!again) forgetSpots();
    this.last = performance.now();
    this.timer = setInterval(() => this.tick(), 50);
  }

  title() { return this.workout ? this.workout.name : this.route?.name || T('Vrije rit', 'Free ride'); }
  get room() { return this.solo ? this.local : net.room; }
  get clock() { return (this.solo ? this.local : net.room).clock; }
  now() { return this.solo ? Date.now() : net.now(); }
  get wait() { return Math.max(0, (this.begins - this.now()) / 1000); }
  get elapsed() { return W.elapsed(this.clock, this.now()); }
  get leads() { const r = this.room; return r.coach ? r.coach === this.you : r.host === this.you; }
  get erg() { return !!this.workout && me.erg && sensors.controls; }

  // ---------- the coach ----------

  op(op, x, id) {
    if (!this.solo) { net.send({ t: 'clock', op, x, id }); return; }
    const c = this.clock;
    if (op === 'run' || op === 'pause') Object.assign(c, { pos: this.elapsed, at: Date.now(), run: op === 'run' });
    else if (op === 'seek') Object.assign(c, { pos: x, at: Date.now() });
    else c[op] = x;
  }

  // To the next step, or back to the start of this one, or the one before.
  skip(by) {
    const a = W.at(this.workout, this.elapsed);
    const into = this.elapsed - W.startOf(this.workout, a.i);
    this.op('seek', W.startOf(this.workout, Math.max(0, by > 0 ? a.i + 1 : into > 5 ? a.i : a.i - 1)));
  }

  // What I should do now: watts (in a workout), cadence, a heart rate ceiling.
  target() {
    const c = this.clock;
    const a = this.workout && W.at(this.workout, this.elapsed);
    const hr = c.hr || a?.step.hr;
    return {
      at: a, rpm: c.rpm || (a && !a.done ? a.step.rpm : 0) || 0, hr: hr ? Math.round(hr * me.maxhr) : 0,
      watts: a ? W.watts(myFtp(), a.p, { level: c.level, adj: c.adj?.[this.you] || 1, effort: me.effort, guard: this.hr.x }) : 0,
    };
  }

  // ---------- riding ----------

  #addBots(n) {
    const names = ['Marianne', 'Mathieu', 'Demi', 'Tadej']; // Vos, Van der Poel, Vollering, Pogačar
    for (let i = 0; i < n; i++) {
      const color = JERSEYS.map((_, k) => k).filter(k => k !== me.color)[i];
      this.local.riders.push({ id: 'bot' + i, name: names[i], color, ftp: 240, maxhr: 185, on: true, bot: true });
      this.bots.push({ id: 'bot' + i, ride: new Ride({ ftp: 240, kg: 75, even: true, together: true, d: 10 + i * 2.3 }), mood: 0, turnAt: 60 + i * 45 });
    }
    if (n) this.ride.even = true;
  }

  // The others as my rider sees them.
  #seen(dt) {
    if (!this.solo) return others(dt).map(o => ({ ...o, ftp: this.room.riders.find(r => r.id === o.id)?.ftp }));
    return this.bots.map(b => ({ id: b.id, d: b.ride.d, v: b.ride.v, speed: b.ride.speed, off: b.ride.off, pass: b.ride.passing, power: b.ride.power, ftp: b.ride.ftp, cadence: b.ride.v > 1 ? 88 : 0, hr: 0 }));
  }

  // Where I start: in line with the others, or, when they already ride, at
  // the back of the group. False until we know where they are.
  #place() {
    if (this.ride.d != null) return true;
    if (!this.solo && this.room.riders.length > 1 && !this.others.length && this.wait === 0 && this.now() - this.begins > 1500) {
      this.looked = (this.looked || 0) + 1;
      if (this.looked < 30) return false;
    }
    const riding = this.others.filter(o => o.d > 60);
    const line = this.room.riders.filter(r => !r.bot);
    const i = Math.max(0, line.findIndex(r => r.id === this.you));
    this.ride.d = this.bots.length ? 7.7 : riding.length ? Math.max(this.from, Math.min(...riding.map(o => o.d)) - 3) : this.from || 8 + (line.length - 1 - i) * 2.3;
    return true;
  }

  tick() {
    const t = performance.now();
    let dt = Math.min(5, (t - this.last) / 1000);
    this.last = t;
    if (!this.room) return;
    if (this.wait > 0) return;
    this.others = this.#seen(dt);
    if (!this.#place()) return;
    const s = sensors.now();
    const riding = this.rec.samples.length;
    this.ride.together = !!this.plan.together || !!this.workout || riding < NEUTRAL;
    while (dt > 0) {
      const step = Math.min(0.1, dt);
      this.#bots(step);
      this.ride.step(step, { power: s.power || 0, grade: this.grade, others: this.others });
      dt -= step;
    }
    this.secs += (t - (this.lastSec || t)) / 1000;
    this.lastSec = t;
    while (this.secs >= 1) { this.secs -= 1; this.#second(s); }
    if (!this.solo && t - (this.told || 0) > 240) {
      this.told = t;
      const r = this.ride;
      net.send({ t: 'pos', p: [round(r.d, 2), round(r.v, 2), round(r.speed, 2), Math.round(s.power || 0), Math.round(s.cadence || 0), Math.round(s.hr || 0), (r.off ? 1 : 0) | (r.passing ? 2 : 0)] });
    }
  }

  get grade() { return spot(this.route, this.ride.d || 0).grade; }

  // Company for a ride alone: at my own effort, more or less, each with a
  // turn at the front.
  #bots(dt) {
    for (const b of this.bots) {
      b.turnAt -= dt;
      const all = [{ id: 'me', d: this.ride.d, v: this.ride.v, off: this.ride.off, pass: this.ride.passing, power: this.ride.power, ftp: this.ride.ftp }, ...this.bots.filter(o => o !== b).map(o => ({ id: o.id, d: o.ride.d, v: o.ride.v, off: o.ride.off, pass: o.ride.passing, power: o.ride.power, ftp: o.ride.ftp }))];
      const first = all.every(o => o.d < b.ride.d);
      if (b.turnAt < 0) {
        b.turnAt = 70 + Math.random() * 60;
        b.mood = Math.random() * 0.06 - 0.03;
        if (first) b.ride.dropBack(); else if (Math.random() < 0.6) b.ride.takeLead();
      }
      const mine = this.rec.samples.length > 20 ? this.pace : 0.6;
      const back = Math.max(0, b.ride.d - this.ride.d - 15) * 0.02; // wait for me
      const extra = b.ride.passing ? 0.14 : 0;
      b.ride.together = this.ride.together;
      b.ride.step(dt, { power: 240 * clamp((first || extra ? mine : mine * 0.8) + b.mood + extra - back, 0.2, 1.3), grade: this.grade, others: all });
    }
  }

  #second(s) {
    const goal = this.target();
    this.hr.tick(s.hr, goal.hr);
    this.pace += ((s.power || 0) / myFtp() - this.pace) * 0.04;
    const ease = this.ease.tick(s.cadence);
    const r = this.ride;
    // Settings changed on the way count from now.
    r.ftp = myFtp();
    r.kg = me.kg;
    // The trainer follows the workout (ERG), or else the route.
    if (this.erg) sensors.drive({ watts: Math.round(goal.watts * ease) });
    else sensors.drive({ grade: clamp(this.grade * me.steep, -0.1, 0.2), kg: me.kg, cf: r.cf });
    if (this.others.length && this.others.every(o => o.d < r.d)) this.leadSecs++;

    // Alone, the workout waits while you do not pedal.
    const pedals = (s.power || 0) > 0 || (s.cadence || 0) > 0;
    this.idle = pedals ? 0 : this.idle + 1;
    if (this.solo && this.workout) {
      if (this.idle === 4 && this.clock.run) { this.op('pause'); this.auto = true; }
      if (pedals && this.auto) { this.op('run'); this.auto = false; }
    }

    if (goal.at) {
      const left = Math.ceil(goal.at.left);
      if (this.clock.run && !goal.at.done && left <= 3 && left > 0) beep();
      if (this.step !== undefined && goal.at.i !== this.step) { this.rec.lap(); beep(true); }
      this.step = goal.at.i;
    }
    if (pedals || r.speed > 0.5) this.rec.add({ ...s, v: r.speed, d: r.d, ...onMap(spot(this.route, r.d)) });
    if (this.rec.samples.length % 10 === 9) store.set('live', { rec: this.rec, d: r.d, code: this.solo ? '' : net.code, ride: this.rideNo, lead: this.leadSecs });
  }

  // Stops the ride; the saved ride, or null when it was nothing.
  async end() {
    clearInterval(this.timer);
    sensors.drive({ grade: 0, kg: me.kg, cf: 1 });
    return keep(this.rec, { lead: this.leadSecs, test: !!this.workout?.test, partners: this.room?.riders.filter(r => r.id !== this.you && !r.bot).map(r => r.name) || [] });
  }
}

const round = (x, n) => Math.round(x * 10 ** n) / 10 ** n;
const onMap = p => ({ lat: p.lat, lon: p.lon, ele: p.ele });

// Saves a recording on this device.
export async function keep(rec, extra = {}) {
  const { meta, samples, laps } = rec;
  if (samples.length < 30) { store.set('live', undefined); return null; }
  const ride = { id: meta.start, meta: { ...meta, ...extra }, samples, laps, stats: stats(samples, meta.ftp) };
  await rides.put(ride);
  store.set('live', undefined);
  return ride;
}
