// A ride under way, alone or in a room: my rider, the workout's clock, the
// trainer's orders and the recording.
import { sensors } from './ble/sensors.js';
import { Company, companyEffort, pickRiders } from './engine/company.js';
import { OnTarget, sumOf } from './engine/group.js';
import { Recorder, stats } from './engine/recorder.js';
import { DRIVE } from './engine/physics.js';
import { Ride } from './engine/ride.js';
import { spot } from './engine/route.js';
import * as W from './engine/workout.js';
import { forgetSpots, net, others } from './net.js';
import { me, rides, store } from './store.js';
import { JERSEYS, T, beep, note } from './ui.js';

const NEUTRAL = 45; // s: everyone gets away together
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// Virtual gears for a trainer with one cog: the road's pull, 12% a gear.
export const GEARS = 5; // either way of the road as it is
export const gearOf = g => 1.12 ** g;

// Until it is set, the FTP is a guess from the level and the weight; the
// maximum heart rate one from the age (or 185); the threshold heart rate 90%
// of the maximum.
export const myFtp = () => me.ftp || W.ftpFor(me.level, me.kg);
export const myMaxHr = () => me.maxhr || (me.age ? W.tanaka(me.age) : 185);
export const myLthr = () => me.lthr || Math.round(0.9 * myMaxHr());
// est: the FTP is a guess, for the coach and the others to know; the
// threshold heart rate for a ceiling of it; watch: no place on the road.
export const profile = () => ({ name: me.name || '?', ftp: myFtp(), est: !me.ftp, maxhr: myMaxHr(), lthr: myLthr(), color: me.color, ready: sensors.ready, ...(net.watch ? { watch: true } : {}), ...(myOwn() !== 1 ? { own: myOwn() } : {}) });
// My own level in a group's workout, a little above or below the coach's,
// as far as the coach allows: in this room only. The tab keeps it, as it
// keeps its place, so a reload in the ride keeps it too.
let own = (() => { try { return JSON.parse(sessionStorage.getItem('waaier.own')) || { code: '', x: 1 }; } catch { return { code: '', x: 1 }; } })();
export const myOwn = () => (own.code && own.code === net.code ? own.x : 1);
export const setOwn = x => {
  own = { code: net.code, x };
  try { sessionStorage.setItem('waaier.own', JSON.stringify(own)); } catch { /* not kept */ }
  net.profile(profile());
};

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
    this.match = new W.PowerMatch();
    this.gear = 0;
    // A ramp test, or an own version of one whose stairs were changed.
    this.test = W.isTest(this.workout);
    this.why = !this.test && this.workout?.test ? 'changed' : '';
    this.secs = 0;
    this.idle = 0;
    this.leadSecs = 0;
    this.others = [];
    this.company = null;
    this.avg = null; // my effort over the last minute or so, of FTP
    // Where this place was before a reload: not another tab's, in the same
    // ride (an older app's says no place).
    const live = store.get('live');
    const again = live && !solo && live.code === net.code && live.ride === this.rideNo && (live.you || net.you) === net.you;
    this.rec = again ? Recorder.from(live.rec) : new Recorder({ ftp: myFtp(), est: !me.ftp, kg: me.kg, name: this.title(), road: route?.name || '', code: solo ? '' : net.code });
    this.ride = new Ride({ ftp: myFtp(), kg: me.kg, even: !!plan.even, together: true, d: null });
    this.from = again ? live.d : solo ? 0 : net.from; // where the app was before it was reloaded, or the place taken over
    net.from = 0;
    if (again) this.leadSecs = live.lead || 0;
    this.hit = new OnTarget(again ? live.on : 0, again ? live.aimed : 0); // time on target, for the group's overview
    // A test is watched from the start, the countdown too: who comes in
    // past its first stairs missed them.
    if (this.test) this.watch = new W.RampWatch(this.workout, this.clock, this.now(), { joined: !again });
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
  // A group that rides along with another is led by that one's coach.
  get leads() { const r = this.room; return !r.follows && (r.coach ? r.coach === this.you : r.host === this.you); }
  // Watching, without a bike: a coach who does not ride, say. No rider of my own.
  get watching() { return !this.solo && !!this.room?.riders.find(r => r.id === this.you)?.watch; }
  get erg() { return !!this.workout && me.erg && sensors.controls; }
  // Virtual gears: where the trainer follows the road, and one does.
  get shifts() { return !this.erg && sensors.controls; }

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

  // Ends a ramp test: on to the cool-down.
  done() { this.op('seek', W.afterStairs(this.workout)); }

  // What I should do now: watts (in a workout), cadence, a heart rate
  // ceiling: the coach's, else the step's, of my maximum or my threshold.
  target() {
    const c = this.clock;
    const a = this.workout && W.at(this.workout, this.elapsed);
    const own = c.hr || c.lt ? c : a?.step || {};
    const hr = own.hr ? own.hr * myMaxHr() : own.lt ? own.lt * myLthr() : 0;
    return {
      at: a, rpm: c.rpm || (a && !a.done ? a.step.rpm : 0) || 0, hr: Math.round(hr),
      watts: a ? W.watts(myFtp(), a.p, { level: c.level, adj: (c.adj?.[this.you] || 1) * this.own, guard: this.hr.x, map: this.test ? 0 : me.map }) : 0,
    };
  }

  // My own level on top of the coach's, as the server allows it; not in a test.
  get own() { return this.test || this.solo ? 1 : this.room.riders.find(r => r.id === this.you)?.own || 1; }

  // ---------- riding ----------

  #addBots(n) {
    if (!n) return;
    const names = pickRiders(n, { mine: me.name || '' });
    this.company = new Company(names, { ftp: myFtp(), kg: me.kg, even: this.ride.even });
    const colors = JERSEYS.map((_, k) => k).filter(k => k !== me.color);
    names.forEach((name, i) => this.local.riders.push({ id: 'bot' + i, name, color: colors[i], ftp: myFtp(), maxhr: 185, on: true, bot: true }));
  }

  // The others as my rider sees them.
  #seen(dt) {
    if (!this.solo) return others(dt).map(o => ({ ...o, ftp: this.room.riders.find(r => r.id === o.id)?.ftp }));
    return this.company?.seen() || [];
  }

  // Where I start: in line with the others, or, when they already ride, at
  // the back of the group. False until we know where they are.
  #place() {
    if (this.ride.d != null) return true;
    if (!this.solo && this.room.riders.filter(r => !r.watch).length > 1 && !this.others.length && this.wait === 0 && this.now() - this.begins > 1500) {
      this.looked = (this.looked || 0) + 1;
      if (this.looked < 30) return false;
    }
    const riding = this.others.filter(o => o.d > 60);
    const line = this.room.riders.filter(r => !r.bot && !r.watch);
    const i = Math.max(0, line.findIndex(r => r.id === this.you));
    this.ride.d = this.company ? 7.7 : riding.length ? Math.max(this.from, Math.min(...riding.map(o => o.d)) - 3) : this.from || 8 + (line.length - 1 - i) * 2.3;
    return true;
  }

  tick() {
    const t = performance.now();
    let dt = Math.min(5, (t - this.last) / 1000);
    this.last = t;
    if (!this.room) return;
    if (this.wait > 0) return;
    this.others = this.#seen(dt);
    if (this.watching) return;
    if (!this.#place()) return;
    const s = sensors.now();
    const riding = this.rec.samples.length;
    this.ride.together = !!this.plan.together || !!this.workout || riding < NEUTRAL;
    const effort = this.company && companyEffort({ at: this.workout && W.at(this.workout, this.elapsed), avg: this.avg, secs: riding });
    while (dt > 0) {
      const step = Math.min(0.1, dt);
      const r = this.ride;
      this.company?.step(step, { effort, grade: this.grade, together: r.together, me: { id: 'me', d: r.d, v: r.v, off: r.off, pass: r.passing, power: r.power, ftp: r.ftp } });
      this.ride.step(step, { power: s.power || 0, grade: this.grade, others: this.others });
      dt -= step;
    }
    this.secs += (t - (this.lastSec || t)) / 1000;
    this.lastSec = t;
    while (this.secs >= 1) { this.secs -= 1; this.#second(s); }
    // Where I am and what I do, my target too, for the coach; not who watches.
    if (!this.solo && t - (this.told || 0) > 240 && !this.room.riders.find(r => r.id === this.you)?.watch) {
      this.told = t;
      const r = this.ride;
      net.send({ t: 'pos', p: [round(r.d, 2), round(r.v, 2), round(r.speed, 2), Math.round(s.power || 0), Math.round(s.cadence || 0), Math.round(s.hr || 0), (r.off ? 1 : 0) | (r.passing ? 2 : 0), this.aim || 0] });
    }
  }

  get grade() { return spot(this.route, this.ride.d || 0).grade; }

  #second(s) {
    const goal = this.target();
    this.aim = Math.round(goal.watts);
    this.hr.tick(s.hr, goal.hr);
    this.hit.tick(s.power, this.clock.run && goal.at && !goal.at.done ? goal.watts : 0);
    const effort = (s.power || 0) / myFtp();
    this.avg = this.avg === null ? (effort || null) : this.avg + (effort - this.avg) / 60;
    const ease = this.ease.tick(s.cadence);
    const r = this.ride;
    // Settings changed on the way count from now.
    r.ftp = myFtp();
    r.kg = me.kg;
    r.eta = sensors.atCrank ? DRIVE : 1;
    // A ramp test: ridden as one? Alone, legs that stall from the fourth
    // stair on end it: the cool-down.
    const c = this.clock;
    if (this.watch?.tick(c, this.now(), { level: (c.level || 1) * (c.adj?.[this.you] || 1), guard: this.hr.x }) && this.solo && this.ease.x < 1 && c.run) {
      this.done();
      note(T('Je kon het niet meer vasthouden: de test is klaar. Rij rustig uit.', 'You could no longer hold it: the test is over. Spin easy.'), { ms: 8000 });
    }
    // The trainer follows the workout (ERG), or else the route. A power
    // meter of one's own is what counts: the trainer is told what makes it right.
    const meter = sensors.atCrank && this.match.tick(s.power, sensors.own('trainer', 'power'));
    const aim = Math.round(goal.watts * ease);
    if (this.erg) sensors.drive({ watts: meter === false ? aim : this.match.target(aim), kg: me.kg });
    else sensors.drive({ grade: clamp(this.grade * me.steep, -0.1, 0.2), kg: me.kg, cf: r.cf, gear: gearOf(this.gear) });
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
    if (this.rec.samples.length % 10 === 9) store.set('live', { rec: this.rec, d: r.d, code: this.solo ? '' : net.code, ride: this.rideNo, lead: this.leadSecs, you: this.you, on: this.hit.on, aimed: this.hit.aimed });
  }

  // Why a test gives no FTP: '' when it does.
  get testOff() {
    return this.why || this.watch?.off || '';
  }

  // Stops the ride; the saved ride, or null when it was nothing.
  async end() {
    clearInterval(this.timer);
    sensors.drive({ grade: 0, kg: me.kg, cf: 1 });
    const test = this.test || !!this.why ? { test: true, ...(this.testOff ? { off: this.testOff } : {}), ...(this.watch?.top ? { top: true } : {}) } : {};
    // My ride in a few numbers for the group's overview (main.js sends it).
    if (!this.solo && this.rec.samples.length) this.sum = sumOf(this.rec.samples, stats(this.rec.samples, this.rec.meta.ftp), { ftp: this.rec.meta.ftp, maxhr: myMaxHr(), lthr: me.lthr || 0, on: this.hit.on, aimed: this.hit.aimed });
    return keep(this.rec, { lead: this.leadSecs, ...test, partners: this.room?.riders.filter(r => r.id !== this.you && !r.bot && !r.watch).map(r => r.name) || [] });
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
