// A ride under way, alone or in a room: my rider, the workout's clock, the
// trainer's orders and the recording.
import { sensors } from './ble/sensors.js';
import { Bunch } from './engine/bunch.js';
import { Company, MOST, RIDERS, companyEffort, likeYou, pickRiders } from './engine/company.js';
import { OnTarget, sumOf } from './engine/group.js';
import { Team } from './engine/team.js';
import { COLOURS, hues, looksOf, outfit, seeded } from './engine/kit.js';
import { Recorder, stats } from './engine/recorder.js';
import { DRIVE, crrOf, slopeOf } from './engine/physics.js';
import { ghostOf } from './engine/ghost.js';
import { Splits, Trail, endOf, field, finishLine, grid, raceLength, record, result, roadKey, rounds, segments, stretchKey } from './engine/race.js';
import { Ride } from './engine/ride.js';
import { heading, roomAt, spot, startOf, surfaceAt } from './engine/route.js';
import { Lee, airAt, windOf } from './engine/wind.js';
import { next, ridden } from './engine/schedule.js';
import { Countdown, coming, crossed, stepCue } from './engine/sounds.js';
import * as W from './engine/workout.js';
import { forgetSpots, got, net, others } from './net.js';
import { cue } from './sound.js';
import { me, rides, store } from './store.js';
import { T, note } from './ui.js';
import { api } from './where.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// s at most that are ridden at once, when the page was held up: a tab out of
// sight is called once a minute by some browsers; a computer that slept did not ride.
const HELD = 90;
// s before the ride that count down, once everyone's picture can be ridden:
// in a group as the server has it (room.go's countdown), alone; and how long
// a ride alone waits for its picture at most, as the server waits (waitMost).
const COUNT = 5, ALONE = 3, WAIT = 60;
const LATE = 300; // m past the end of the route at most that the road beyond may still come (goOn)
// Virtual gears for a trainer with one cog: the road's pull, 12% a gear.
export const GEARS = 5; // either way of the road as it is
export const gearOf = g => 1.12 ** g;
// Only for who turned them on in Settings, or has buttons to shift with: else the road as it is.
export const gearsOn = () => store.get('gears') === true || sensors.has('buttons');

// Until it is set, the FTP is a guess from the level and the weight, to 25 W
// (ftpFor); the maximum heart rate is 185, or one from the age of who gave that
// while it was still asked; the threshold heart rate is where zone 5 of my own
// zones starts, else 90% of the maximum.
export const myFtp = () => me.ftp || W.ftpFor(me.level, me.kg);
export const myMaxHr = () => me.maxhr || (me.age ? W.tanaka(me.age) : 185);
export const myLthr = () => me.lthr || me.hzones?.[3] || Math.round(0.9 * myMaxHr());
// est: the FTP is a guess, for the coach and the others to know; the
// threshold heart rate for a ceiling of it; watch: no place on the road.
// meter: ready with a power meter only, no trainer, for the lobby to say so.
// A guess goes to the group coarse, or not at all: a guessed FTP comes from
// the weight and a guessed maximum heart rate from the age, and the exact
// guess gives them back. A guessed FTP is itself no finer than 25 W, and I
// ride by the same one the group hears: my targets, the trainer's watts on
// ERG, my target on the coach's board (pos) and my zones after the ride
// (sum) agree, and tell no more. A maximum heart rate the group hears only of
// my own, else 0, and a threshold only of my own or of that maximum: the
// coach sees my heart rate then in beats only, and my ride without heart
// rate zones (sum); my own heart targets keep the guess. Zones of my own go too:
// the coach sees me in their colours.
const told = () => ({ ftp: myFtp(), maxhr: me.maxhr || 0, lthr: me.lthr || me.hzones?.[3] || Math.round(0.9 * (me.maxhr || 0)),
  ...(me.pzones ? { pzones: me.pzones } : {}), ...(me.hzones ? { hzones: me.hzones } : {}) });
// How my heart usually beats, for the coach to hold today's against, of who turned that on (me.tells): the threshold heart rate my last
// rides speak for (ownLine in engine/stamina.js), 0 without. Only that number leaves the device.
const [BACK, LAST] = [56 * 864e5, 10]; // ms and rides it looks back
let beat = 0;
export const myBeat = () => (me.tells ? beat : 0);
export async function learnBeat() {
  beat = 0;
  if (me.tells) try {
    const ids = (await rides.ids()).filter(id => id > Date.now() - BACK).sort((a, b) => b - a).slice(0, LAST);
    const [{ ownLine }, all] = await Promise.all([import('./engine/stamina.js'), Promise.all(ids.map(rides.get))]);
    beat = ownLine(all.filter(r => r && !r.meta?.demo).map(r => r.samples.map(x => [x[1], x[3]])), myFtp());
  } catch (e) { console.warn('my usual heart rate:', e); }
  net.profile(profile());
}
// My name as the others see it, also without one.
export const myName = () => me.name || '?';
export const profile = () => ({ name: myName(), ...told(), est: !me.ftp, color: me.color, ...looksOf(me), ready: sensors.ready,
  ...(myBeat() ? { beat: myBeat() } : {}),
  ...(sensors.ready && !sensors.demo && sensors.slots.trainer?.state !== 'on' ? { meter: true } : {}),
  ...(net.watch ? { watch: true } : {}), ...(myOwn() !== 1 ? { own: myOwn() } : {}) });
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

// What a ride wrote beside itself, as it was before: its times in the record book (Session's booked), and the step on in my plan.
export function unbook(booked = {}, planned) {
  const book = store.get('records') || {};
  for (const [k, v] of Object.entries(booked)) if (v) book[k] = v; else delete book[k];
  store.set('records', book);
  if (planned) store.set('schedule', planned);
}

export class Session {
  // plan: {workout, route, even, together, bots}; route: unpacked, or null for the open road.
  // explorer: of who explores (engine/explore.js): the route is its road, which grows as one rides it. Who rides a route gets
  // one on the way, for past its end (goOn). home: the route as chosen; roams: whether one explores from the start.
  constructor({ solo, plan, route, explorer = null }) {
    Object.assign(this, { solo, plan, route, explorer, home: route, roams: !!explorer });
    this.workout = W.valid(plan.workout) ? plan.workout : null;
    this.reps = this.workout ? W.intervals(this.workout) : [];
    this.rideNo = solo ? 0 : net.room.ride;
    if (solo) {
      this.local = { riders: [{ id: 'me', on: true, times: {} }], host: 'me', coach: '', clock: { pos: 0, at: Date.now() + (WAIT + ALONE) * 1000, run: true, level: 1 } };
      this.renew();
    }
    this.you = solo ? 'me' : net.you;
    this.began = null; // when the ride began, on now()'s clock: null before
    this.hr = new W.HrGuard();
    this.ease = new W.ErgEase();
    this.match = new W.PowerMatch();
    this.gear = 0;
    this.mine = []; // outside a workout: my goals (goals)
    this.hold = false; // ... and ERG: the trainer holds the watts of one
    // A ramp test, or an own version of one whose stairs were changed.
    this.test = W.isTest(this.workout);
    this.why = !this.test && this.workout?.test ? 'changed' : '';
    this.secs = 0;
    this.idle = 0;
    this.leadSecs = 0;
    this.others = [];
    this.wind = windOf(plan.wind);
    this.lee = this.wind && new Lee(); // who rides in whose lee in it
    this.bunch = new Bunch(); // where each of us rides across the road
    this.away = 0; // m the ride was put along the road, not ridden (jump)
    this.across = undefined;  // ... in what room: the picture's (ride.js)
    this.company = null;
    this.like = { avg: null, secs: 0 }; // "like you" (company.js): my effort over the last minute in the wind
    // A race: a line to cross, and times over the stretches of the road, mine
    // and the company's; not in a workout, nor on a road that grows. And the record book on this device.
    this.start = startOf(route); // the line one starts behind; ridden past it, one is in the ride
    this.finish = this.workout || explorer ? 0 : finishLine(plan.finish, route);
    this.segs = this.workout || explorer ? [] : segments(route);
    this.road = roadKey(plan.route, route);
    this.times = {};   // mine in this ride: at the finish, the best over each stretch
    this.records = []; // each time of mine, and what it was in the book: {id, secs, was, pr, end: a lap to the end of a road}
    this.booked = {};  // each key of the book this ride wrote, as it was before: back, if the ride is deleted (0: none)
    this.news = [];    // ... for the screen to say, with the lines passed and the rounds begun (moments.js)
    this.marks = [];   // the stretches that have lines across the road, from the screen, which paints them
    this.countdown = new Countdown(cue);
    this.trails = new Map(); // id: where each one was when, for the gaps
    this.team = solo ? null : new Team(); // each rider's ride a second at a time, for who leads (coach.js)
    // A GPX of another's, the host's, not on this device: where it starts
    // may be their home. It is ridden, but kept without its places and its
    // name, so that it goes to no Strava or the like of mine.
    this.foreign = !solo && plan.route === 'gpx' && !(store.get('routes') || []).some(p => JSON.stringify(p) === JSON.stringify(net.route));
    // Where this place was before a reload: not another tab's, in the same
    // ride (an older app's says no place).
    const live = store.get('live');
    const again = live && !solo && live.code === net.code && live.ride === this.rideNo && (live.you || net.you) === net.you;
    // For after the ride: the zones of what was known now, and the
    // intervals as counted on the bike.
    this.rec = again ? Recorder.from(live.rec) : new Recorder({ ftp: myFtp(), est: !me.ftp, kg: me.kg, name: this.title(), road: (!this.foreign && route?.name) || '',
      code: solo ? '' : net.code, maxhr: myMaxHr(), lthr: me.lthr || 0, ...(me.maxhr || me.lthr ? {} : { hrEst: true }), ...(this.map ? { map: this.map } : {}),
      ...(this.reps.length ? { reps: this.reps } : {}), ...(this.wind ? { wind: this.wind } : {}) });
    this.ride = new Ride({ ftp: myFtp(), kg: me.kg, even: !!plan.even, together: !!plan.together, d: null });
    this.from = again ? live.d : solo ? 0 : net.from; // where the app was before it was reloaded, or the place taken over
    this.fromV = again ? live.v || 0 : 0; // ... and how fast it went there
    net.from = 0;
    if (again) Object.assign(this, { leadSecs: live.lead || 0, mine: live.mine || [], hold: !!live.hold,
      times: live.times || {}, records: live.records || [], booked: live.booked || {} });
    this.hit = new OnTarget(again ? live.on : 0, again ? live.aimed : 0); // time on target, for the group's overview
    // A test is watched from the start, the countdown too: who comes in
    // past its first stairs missed them.
    if (this.test) this.watch = new W.RampWatch(this.workout, this.clock, this.now(), { joined: !again });
    this.ghost = null; // my best ride of this road (engine/ghost.js)
    if (solo && this.route?.lat && !this.workout && !explorer && !this.wind && store.get('ghost') !== false) this.#haunt().catch(() => {});
    if (solo) this.#addBots(Math.min(MOST, plan.bots || 0));
    else if (!again) forgetSpots();
    this.last = performance.now();
    this.timer = setInterval(() => this.tick(), 50);
  }

  // My rider alone, as I am now: again when a name, a jersey or an FTP
  // changes on the way (changeMe in main.js). In a group the room says it.
  renew() { if (this.solo) Object.assign(this.local.riders[0], profile(), { ftp: myFtp(), maxhr: myMaxHr(), lthr: myLthr() }); }

  // The group is gone while we rode, as after a restart of the server: on alone
  // from where I am, the workout and the race's clock as they ran. The others
  // stay in the race where they were last seen, and ride along no more.
  alone() {
    const { riders, done, clock } = this.seenRoom, off = net.now() - Date.now(), mine = riders.find(r => r.id === this.you);
    this.local = { riders: [mine, ...riders.filter(r => r !== mine).map(r => ({ ...r, on: false }))], done, host: this.you, coach: '',
      clock: { ...clock, at: clock.at - off, adj: { [this.you]: (clock.adj?.[this.you] || 1) * (this.test ? 1 : mine.own || 1) } } };
    if (this.began !== null) this.began -= off;
    this.left = new Map(this.others.map(o => [o.id, o.d]));
    this.solo = true;
    if (this.explorer) this.explorer.shared = false; // from here on I choose
  }

  title() {
    if (this.roams) return T(`Op verkenning: ${this.route.name}`, `Exploring: ${this.route.name}`,
      `Auf Erkundung: ${this.route.name}`, `Exploration : ${this.route.name}`);
    return this.workout ? this.workout.name : this.foreign ? T('Groepsrit', 'Group ride', 'Gruppenfahrt', 'Sortie de groupe')
      : this.route?.name || T('Vrije rit', 'Free ride', 'Freie Fahrt', 'Sortie libre');
  }
  get room() { return this.solo ? this.local : net.room; }
  // How long the race is, from the line to its finish; 0 without one.
  get long() { return this.finish && raceLength(this.plan.finish, this.home); }
  // Each rider's colour on the dots, the tiles and the lists, by their id.
  get hues() { return hues((this.room || this.seenRoom).riders); }
  get clock() { return (this.solo ? this.local : net.room).clock; }
  now() { return this.solo ? Date.now() : net.now(); }
  // When the ride begins, as things stand: the clock says, until it has begun
  // (docs/server.md, "The start").
  get begins() { return this.began ?? (this.room || this.seenRoom).clock.at; }
  get wait() { return Math.max(0, (this.begins - this.now()) / 1000); }
  // The last seconds of that count down, and before them it waits for who
  // cannot ride yet (holds).
  get counts() { return this.solo ? ALONE : COUNT; }
  get holds() { return this.wait > this.counts + 0.3; } // our clock may be a little off
  get since() { return (this.now() - this.begins) / 1000; }
  get elapsed() { return W.elapsed(this.clock, this.now()); }
  // A group that rides along with another is led by that one's coach.
  get leads() { const r = this.room; return !r.follows && (r.coach ? r.coach === this.you : r.host === this.you); }
  // Watching, without a bike: a coach who does not ride, say. No rider of my own.
  get watching() { return !this.solo && !!(this.room || this.seenRoom)?.riders.find(r => r.id === this.you)?.watch; }
  // ERG: the trainer sets the watts. In a workout as chosen in the settings, not in a step
  // without a target, where it lets go, as on the road; outside one while it holds a goal of watts.
  get erg() {
    return sensors.controls && (this.workout ? me.erg && !W.loose(W.at(this.workout, this.elapsed).step) : this.hold && this.mine.some(g => g.k === 'w'));
  }
  // Virtual gears: where the trainer follows the road, one does, and they are on.
  get shifts() { return !this.erg && sensors.controls && gearsOn(); }

  // ---------- the start ----------

  // My picture can be ridden: said until the server has it.
  there() {
    if (this.solo) { this.go(); return; }
    const mine = this.room?.riders.find(r => r.id === this.you), t = performance.now();
    if (!mine || mine.watch || mine.there || t - (this.saidThere ?? -Infinity) < 1000) return;
    this.saidThere = t;
    net.send({ t: 'there', ride: this.rideNo });
  }

  // Whether I may say that nobody is waited for any longer: alone, or the host's or the coach's; and to do so.
  get starts() { const r = this.room; return this.solo || (!r.follows && (r.host === this.you || r.coach === this.you)); }
  go() {
    if (this.solo) this.local.clock.at = Math.min(this.local.clock.at, Date.now() + ALONE * 1000);
    else net.send({ t: 'start', ride: this.rideNo });
  }

  // ---------- the coach ----------

  op(op, x, id) {
    if (!this.solo) { net.send({ t: 'clock', op, x, id }); return; }
    const c = this.clock, at = Math.max(c.at, Date.now()); // before the ride: it begins no sooner by this
    if (op === 'run' || op === 'pause') Object.assign(c, { pos: this.elapsed, at, run: op === 'run' });
    else if (op === 'seek') Object.assign(c, { pos: x, at });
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

  // What one aims at, two at most, the main one first: [{k, x}], k the watts
  // (w), the cadence (rpm) or a ceiling of the heart rate, as a share of
  // one's maximum (hr) or threshold (lt). In a workout the main one is its
  // watts, and the second, of whoever leads it, for everyone; there is none
  // while each step has its own. Outside one they are mine alone.
  get goals() { return this.workout ? [{ k: 'w' }, ...['rpm', 'hr', 'lt'].filter(k => this.clock[k]).map(k => ({ k, x: this.clock[k] }))].slice(0, 2) : this.mine; }

  // Goal i (0 the main one) is x of k from now on; without k there is none.
  setGoal(i, k, x) {
    if (this.workout) {
      for (const o of ['rpm', 'hr', 'lt']) if (o !== k && this.clock[o]) this.op(o, 0);
      if (k) this.op(k, x);
      return;
    }
    const same = (a, b) => a === b || (a !== 'w' && a !== 'rpm' && b !== 'w' && b !== 'rpm');
    this.mine = !k ? this.mine.filter((_, j) => j !== i) : [0, 1].map(j => (j === i ? { k, x } : this.mine[j])).filter((g, j) => g && (j === i || !same(g.k, k)));
  }

  // What I should do now: watts, cadence, a ceiling of the heart rate; each 0 without.
  target() {
    const a = this.workout && W.at(this.workout, this.elapsed), c = this.clock;
    const own = !this.workout ? Object.fromEntries(this.mine.map(g => [g.k, g.x])) : c.rpm || c.hr || c.lt ? c : a.done ? {} : a.step;
    return {
      at: a, rpm: own.rpm || 0, hr: this.beats(own),
      watts: a ? (W.loose(a.step) ? 0 : this.wattsAt(a.p)) : Math.round((own.w || 0) * this.hr.x),
    };
  }

  // A ceiling of the heart rate in beats, mine: {hr} or {lt}; 0 without one.
  beats({ hr, lt }) { return Math.round(hr ? hr * myMaxHr() : lt ? lt * myLthr() : 0); }

  // The workout's level for everyone, harder or easier by so many
  // hundredths. Taps quicker than the room answers add up: the level asked
  // for counts for a moment.
  harder(by) {
    const now = performance.now(), was = now - (this.asked?.at ?? -Infinity) < 1500 ? this.asked.x : this.clock.level;
    this.asked = { x: Math.min(1.5, Math.max(0.5, Math.round((was + by * 0.01) * 100) / 100)), at: now };
    this.op('level', this.asked.x);
  }

  // The best minute work above FTP leans on (W.base), and so its zones; not in a test.
  get map() { return this.test ? 0 : me.map; }

  // My own level on top of the coach's, as the server allows it; not in a test.
  get own() { return this.test || this.solo ? 1 : this.room.riders.find(r => r.id === this.you)?.own || 1; }

  // My watts for a share of FTP as things are now: the levels, mine too, the
  // guard of the heart rate.
  wattsAt(p) {
    const c = this.clock;
    return W.watts(myFtp(), p, { level: c.level, adj: (c.adj?.[this.you] || 1) * this.own, guard: this.hr.x, map: this.map });
  }

  // ---------- riding ----------

  #addBots(n) {
    if (!n) return;
    const names = pickRiders(n, { mine: me.name || '' });
    this.company = new Company(names, { ftp: myFtp(), kg: me.kg, even: this.ride.even, wkg: this.workout ? 0 : this.plan.pace || 0, line: this.finish, start: this.start });
    // Each a jersey of its own colour, none mine, and a kit that goes with it, by its name.
    const colors = COLOURS.map((_, k) => k).filter(k => k !== me.color);
    names.forEach((name, i) => this.local.riders.push({ id: 'bot' + i, name, ...RIDERS[name], color: colors[i], kit: outfit(colors[i], seeded(name)), ftp: myFtp(),
      maxhr: 185, on: true, bot: true }));
  }

  // The ride so far of each who rides, for who leads the group, on the ride's clock: of the seconds before they led, or in
  // which this page was held up, it knows nothing.
  #team() {
    const { team } = this, secs = Math.floor(this.since), fresh = performance.now() - 3000;
    while (team.secs < secs - 1) team.tick([]);
    if (team.secs >= secs) return;
    const at = this.workout && W.at(this.workout, this.elapsed), v = sensors.now();
    team.tick(!this.leads ? [] : [...this.others.filter(o => o.at > fresh), ...(this.watching ? []
      : [{ id: this.you, power: v.power, cadence: v.cadence, hr: v.hr, aim: this.target().watts }])], at && !at.done && this.clock.run ? at.i : -1);
  }

  // The others as my rider sees them; before the start, and until a phone
  // has said where its rider is, each stands where they start.
  #seen(dt) {
    if (this.solo) return this.company?.seen() || [];
    const at = this.wait > 0 ? [] : others(dt).map(o => ({ ...o, ftp: this.room.riders.find(r => r.id === o.id)?.ftp }));
    return this.since > 3 ? at : [...at, ...this.#rows().filter(o => o.on && o.id !== this.you && !at.some(x => x.id === o.id))];
  }

  // Who rides, each where they start (race.js's grid): in the order of the
  // room, the same on every phone; the company before me.
  #rows() {
    return this.room.riders.filter(r => !r.bot && !r.watch)
      .map(({ id, on, ftp }, i) => ({ id, on, ftp, d: grid(this.start, i + (this.company?.bots.length || 0)), v: 0, speed: 0, power: 0, cadence: 0, hr: 0 }));
  }

  // Where I start: behind the line with the others, or, when they already
  // ride, at the back of the group. False until we know where they are.
  #place() {
    if (this.splits !== undefined) return true;
    if (!this.solo && this.room.riders.filter(r => !r.watch).length > 1 && !this.others.length && this.wait === 0 && this.now() - this.begins > 1500) {
      this.looked = (this.looked || 0) + 1;
      if (this.looked < 30) return false;
    }
    const riding = this.company ? [] : this.others.filter(o => o.d > this.start + 50);
    this.ride.d = riding.length ? Math.max(this.from, Math.min(...riding.map(o => o.d)) - 3) : this.#stand();
    this.ride.v = this.fromV; // back after a reload: on as fast as before it, not from a standstill
    this.#clocks();
    return true;
  }

  // Where I stand before that: where I was before a reload, or in my row.
  #stand() { return this.from || (this.#rows().find(o => o.id === this.you)?.d ?? grid(this.start, 0)); }

  // The times over the road, mine and the company's, from where each is now;
  // to the finish only when none of the way there was jumped.
  #clocks() {
    const timer = from => (this.workout || this.roams ? null : new Splits(this.home, { finish: this.jumped ? 0 : this.finish, segs: this.segs, from }));
    this.splits = timer(this.ride.d);
    this.botSplits = this.company?.bots.map(b => timer(b.ride.d));
  }

  // Alone: put d m along the road, as ridden, the company along by as much.
  // What lies between is not ridden: the ride's own metres leave it out
  // (away). The times start anew there, as the gaps do: none over a stretch
  // jumped, so none at the finish either: a race not yet ridden to its line is over.
  jump(d) {
    const r = this.ride;
    if (!this.solo || this.beyond() || r.d == null || !this.route?.total) return;
    const by = Math.max(0, d) - r.d;
    r.d += by;
    this.away += by;
    for (const b of this.company?.bots || []) b.ride.d += by;
    this.trails.clear();
    this.jumped = true;
    if (!this.times.fin) this.finish = 0;
    if (this.company) this.company.line = 0;
    if (this.explorer?.since !== this.ends) Object.assign(this, { explorer: null, route: this.home }); // no finish any more: the ride leaves the route elsewhere
    this.#clocks();
  }

  // Where the ride leaves the route, m as ridden: Infinity where it goes on round.
  get ends() { return this.roams ? 0 : endOf(this.finish, this.home); }
  // Whether d m along, where I am, is past that: one explores there.
  beyond(d = this.ride.d ?? 0) { return !!this.explorer && d >= this.explorer.since; }
  // Where the first of us is, m along.
  get front() { return Math.max(...this.others.map(o => o.d), this.ride.d ?? 0); }
  // Past that the road goes on by explorer's (explore.js's onward), which begins with the route as ridden up to there. Alone not when I
  // rode back meanwhile, as it came too late.
  goOn(explorer) {
    if (explorer.since !== this.ends || (this.solo && this.ride.d > explorer.since + LATE)) return;
    Object.assign(this, { explorer, route: explorer.route });
  }

  // The ride my best time over this road is of: the last begun before that was set, where it is still kept.
  async #haunt() {
    const best = this.book[this.road], id = best && (await rides.ids()).filter(x => x <= best.at).at(-1), ride = id && await rides.get(id);
    if (ride?.meta?.records?.some(r => r.id === 'lap' && r.secs === best.secs)) this.ghost = ghostOf(ride.samples, this.home, best.secs);
  }

  // My best ride of this road beside this one, `more` s from now, from the line on: where on the road it is, how fast it goes, and how many
  // s I am before it (behind: under 0). Null before the line, and once it is over it.
  haunted(more = 0) {
    const lap = this.ghost && this.splits?.open.get('lap'), t = lap && this.since + more - lap.t, m = lap ? this.ghost.at(t) : null;
    if (m === null) return null;
    const line = lap.base + this.start;
    return { d: line + m, v: t > 0 ? (m - this.ghost.at(Math.max(0, t - 1))) / Math.min(1, t) : 0, gap: this.ghost.when(this.ride.d - line) - t };
  }

  // My records here, to ride against: none in a wind, which sets none.
  get book() { return (!this.wind && store.get('records')) || {}; }

  // A time of mine: to the room, as the best of this ride; and to the record
  // book, the screen told what it was before. What the demo trainer pedalled,
  // or was ridden in a wind, is no record of mine, nor held against one.
  #timed({ id, secs }) {
    secs = round(secs, 1);
    if (id !== 'lap' && !(this.times[id] <= secs)) {
      this.times[id] = secs;
      if (this.solo) this.local.riders[0].times = { ...this.times };
      else net.send({ t: 'time', id, x: secs });
    }
    const end = id === 'lap' && !this.home.loop ? { end: true } : {};
    if (this.rec.meta.demo || this.wind) {
      this.records.push({ id, secs, was: 0, pr: false, ...end });
      this.news.push({ id, secs, was: 0, pr: false });
      return;
    }
    const book = store.get('records') || {};
    const key = id === 'lap' ? this.road : id === 'fin' ? `${this.road}:fin:${this.long}` : stretchKey(this.road, this.segs.find(x => x.id === id));
    this.booked[key] ??= book[key] || 0;
    const was = record(book, key, secs);
    store.set('records', book);
    this.records.push({ id, secs, ...was, ...end });
    this.news.push({ id, secs, ...was });
  }

  // Back after a lost connection: my times again, as what was sent meanwhile
  // never came. The room keeps one of each, so twice does no harm; not to a
  // ride that is no longer mine.
  resend() {
    if (this.solo || net.room?.phase !== 'ride' || net.room.ride !== this.rideNo) return;
    for (const [id, x] of Object.entries(this.times)) net.send({ t: 'time', id, x });
  }

  // The company's times, as the room keeps everyone's.
  #botTimed(id, { id: k, secs }) {
    const r = this.local.riders.find(x => x.id === id);
    if (k !== 'lap' && r && !(r.times?.[k] <= secs)) r.times = { ...r.times, [k]: round(secs, 1) };
  }

  // Everyone in the race as the screen shows it: me and who rides on the
  // road, who has finished and rides no more, and who stopped before the
  // line, where they stopped (gone): [{id, d, speed, gone, name, color, est,
  // times, fin, trail, me}]. So everyone counts in the place of how many, on every
  // phone and the coach's.
  // Who watches rides in no race; a place that went in it, freed or off the
  // road, is still in it with its times (the room's done), also as a watcher
  // under the same id. Put out, or on another screen, the room is gone: the
  // ride ends with the one last seen.
  get racers() {
    const r = this.ride;
    const room = this.room || this.seenRoom;
    const all = [...room.riders.filter(x => !x.watch), ...(room.done || [])];
    const on = [...(this.watching ? [] : [{ id: this.you, d: r.d ?? 0, speed: r.speed, me: true }]), ...this.others.filter(o => o.v > 0.5 || o.d > this.start)];
    const far = id => got(id) || this.left?.get(id);
    const gone = all.filter(x => !on.some(o => o.id === x.id) && (x.times?.fin > 0 || far(x.id) > this.start))
      .map(x => ({ id: x.id, d: x.times?.fin > 0 ? this.finish : far(x.id), speed: 0, gone: true }));
    return [...on, ...gone].map(o => {
      const x = all.find(y => y.id === o.id);
      const times = o.me ? { ...x?.times, ...this.times } : x?.times || {};
      return { ...o, name: x?.name || '?', color: x?.color, est: !!x?.est, times, fin: times.fin || 0, trail: this.trails.get(o.id) };
    });
  }

  // The race for the results: where the line was, on the FTP % level or not, the
  // stretches, and each one's times; place and of: mine, and how many rode.
  // The riders in the room's order, so that each has the colour it had on the way (engine/kit.js's apart).
  race() {
    if (!this.finish && !this.segs.length) return null;
    const room = this.room || this.seenRoom, order = [...room.riders, ...(room.done || [])].map(x => x.id), at = x => order.indexOf(x.id);
    // How far each got, for the order of who is not in yet.
    const riders = this.racers.map(({ id, name, color, est, times, d, me: mine }) => ({ id, name, color, est, times, d: Math.round(d || 0), ...(mine ? { me: true } : {}) }))
      .sort((a, b) => at(a) - at(b));
    const res = result(riders);
    return { line: this.long, even: !!this.plan.even, ride: this.rideNo, segs: this.segs, riders, place: res.find(x => x.me)?.place || 0, of: riders.length };
  }

  tick() {
    const t = performance.now();
    const gone = Math.min(HELD, (t - this.last) / 1000);
    this.last = t;
    if (!this.room) return;
    this.seenRoom = this.room;
    if (this.solo && this.wait > 0 && document.hidden) this.go(); // out of sight no road is built: alone one does not wait for it
    const rode = Math.min(gone, Math.max(0, this.since)); // of a page held up over the start nothing before it
    let dt = rode;
    if (this.wait === 0 && this.began === null) {
      this.began = this.clock.at;
      if (!this.rec.samples.length) this.rec.meta.start = Math.round(Date.now() - rode * 1000); // the wait is no part of the ride recorded
    }
    // The countdown to the start and to each step, on the audio clock.
    const [w, c, at] = [this.workout, this.clock, this.elapsed];
    this.countdown.look(t / 1000, coming({ wait: this.wait, race: this.finish > 0, workout: w, t: at, run: c.run, reps: this.reps }),
      w && this.wait === 0 ? W.at(w, at).i : undefined, i => stepCue(w, i, this.reps));
    this.others = this.#seen(dt);
    if (this.wait > 0) { if (!this.watching) this.ride.d = this.#stand(); this.#beside(gone); return; }
    if (this.team) this.#team();
    // In a group the road is laid for who is furthest on, on every phone the same.
    if (!this.solo) this.explorer?.go(this.front);
    if (this.watching) { this.#beside(gone); this.#trail(this.others); return; }
    if (!this.#place()) return;
    const s = sensors.now();
    const effort = this.company && companyEffort({ at: this.workout && W.at(this.workout, this.elapsed), ...this.like });
    const d0 = this.ride.d;
    const bots = this.company?.bots.map(b => b.ride.d);
    while (dt > 0) {
      const step = Math.min(0.1, dt);
      const r = this.ride;
      // The others where they were when I was here, dt s ago.
      const others = this.company?.seen() || this.others.map(o => ({ ...o, d: o.d - (o.speed || 0) * dt }));
      this.lee?.step(step, [{ id: this.you, d: r.d, v: r.v }, ...others], d => this.roadAt(d));
      // The company sees my watts as a group hears them: 0 once I stop.
      this.company?.step(step, { effort, road: d => this.roadAt(d), together: r.together, lee: this.lee,
        me: { id: 'me', d: r.d, v: r.v, power: s.power || 0, wind: r.wind, ftp: r.ftp } });
      this.ride.step(step, { power: s.power || 0, ...this.roadAt(r.d), others, lee: this.lee?.of(this.you) });
      this.explorer?.go(r.d);
      dt -= step;
      // Each second as it was ridden: also those the page was held up.
      this.secs += step;
      if (this.secs >= 1) { this.secs -= 1; this.#second(s, dt); }
    }
    if (this.company) this.others = this.company.seen(); // where they are now, as I am
    this.#beside(gone);
    // The times of what was ridden meanwhile: from the last tick to now.
    const t1 = this.since;
    const t0 = this.at ?? t1 - rode;
    this.at = t1;
    this.#trail([{ id: this.you, d: this.ride.d }, ...this.others]);
    // Over the route alone: past its end the same metres are another road.
    const on = d => !this.beyond(d);
    for (const e of (on(d0) && this.splits?.step(d0, this.ride.d, t0, t1)) || []) this.#timed(e);
    if (on(d0)) {
      for (const m of crossed(this.home, this.marks, d0, this.ride.d)) this.news.push({ id: m.id, mark: m });
      const n = rounds(this.home, this.ride.d);
      if (n > rounds(this.home, d0)) this.news.push({ id: 'round', n });
    }
    this.company?.bots.forEach((b, i) => { for (const e of (on(bots[i]) && this.botSplits[i]?.step(bots[i], b.ride.d, t0, t1)) || []) this.#botTimed(b.id, e); });
    // Where I am and what I do, my target too, for the coach; not who watches.
    if (!this.solo && t - (this.told || 0) > 240 && !this.room.riders.find(r => r.id === this.you)?.watch) {
      this.told = t;
      const r = this.ride;
      net.send({ t: 'pos', p: [round(r.d, 2), round(r.v, 2), round(r.speed, 2), Math.round(s.power || 0), Math.round(s.cadence || 0),
        Math.round(s.hr || 0), (r.passing ? 2 : 0) + (this.held ? 4 : 0), this.aim || 0,
        round(this.bunch.goes(this.you), 2), ...(this.lee ? [round(this.lee.of(this.you).y, 2)] : [])], at: Math.round(net.now()) });
    }
  }

  // Each of us across the road (engine/bunch.js), dt s on; after a tab was
  // hidden, a second or two brings everyone to their place.
  #beside(dt) {
    const on = [...(this.watching ? [] : [{ id: this.you, d: this.ride.d, v: this.ride.v, me: true }]), ...this.others];
    // In a group by the room's order, so that every phone gives them the same lines.
    const row = this.solo ? [] : this.#rows().map(o => o.id), all = this.solo ? on : on.map(o => ({ ...o, n: row.indexOf(o.id) })).sort((a, b) => a.n - b.n);
    for (let left = Math.min(2, dt); left > 1e-6; left -= 0.1) {
      if (this.watching || this.wait > 0) this.lee?.step(Math.min(0.1, left), all, d => this.roadAt(d));
      this.bunch.step(Math.min(0.1, left), all, this.across, this.lee);
    }
  }

  // Where each was when, for the gaps.
  #trail(list) {
    for (const o of list) {
      if (!this.trails.has(o.id)) this.trails.set(o.id, new Trail());
      this.trails.get(o.id).add(o.d, this.since);
    }
  }

  // Everyone's place and gap on the road (race.js, field); null in a workout, which
  // is no race, and before I am on it.
  field(front) { return this.workout ? null : this.gaps(front); }
  // The same in a workout, for how far each one is from me.
  gaps(front) { return !this.watching && this.ride.d == null ? null : field(this.racers, this.since, this.bunch.order, front); }

  get grade() { return spot(this.route, this.ride.d || 0).grade; }
  // The road's surface where I am: '' for asphalt (route.js).
  get surface() { return surfaceAt(this.route, this.ride.d || 0); }
  // The slope, the rolling resistance and how wide the road is at d: mine, and
  // each bot's own; with a wind the air there too.
  roadAt(d) {
    return { grade: spot(this.route, d).grade, crr: crrOf(surfaceAt(this.route, d)), width: roomAt(this.route, d),
      ...(this.wind ? { air: airAt(this.wind, heading(this.route, d)) } : {}) };
  }

  // A second ridden, that ended `ago` s back.
  #second(s, ago) {
    const goal = this.target();
    // My target for the coach's board (pos): the one on my own screen, and
    // whether my heart rate holds it back.
    this.aim = goal.watts;
    this.held = goal.watts > 0 && this.hr.x < 1;
    this.hr.tick(s.hr, goal.hr);
    this.hit.tick(s.power, this.clock.run && goal.at && !goal.at.done ? goal.watts : 0);
    const effort = (s.power || 0) / myFtp();
    this.like = likeYou(this.like, effort, this.ride.saved);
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
      note(T('Je kon het niet meer vasthouden: de test is klaar. Rij rustig uit.', 'You could no longer hold it: the test is over. Spin easy.',
        'Du konntest es nicht mehr halten: Der Test ist vorbei. Fahr locker aus.',
        'Tu ne tenais plus la cible : le test est terminé. Finis en douceur.'), { ms: 8000 });
    }
    // The trainer follows the workout (ERG), or else the route. A power
    // meter of one's own is what counts: the trainer is told what makes it right.
    const meter = sensors.atCrank && this.match.tick(s.power, sensors.own('trainer', 'power'));
    const aim = Math.round(goal.watts * ease);
    if (!gearsOn()) this.gear = 0;
    if (this.erg) sensors.drive({ watts: meter === false ? aim : this.match.target(aim), kg: me.kg });
    else {
      const surface = this.surface, grade = this.grade * me.steep + slopeOf(r.v, me.kg, r.cf, r.air);
      sensors.drive({ grade: clamp(grade, -0.1, 0.2), crr: crrOf(surface), surface, kg: me.kg, cf: r.cf, gear: gearOf(this.gear) });
    }
    if (this.others.length && this.others.every(o => o.d < r.d)) this.leadSecs++;

    // Alone, the workout waits while you do not pedal.
    const pedals = (s.power || 0) > 0 || (s.cadence || 0) > 0;
    this.idle = pedals ? 0 : this.idle + 1;
    if (this.solo && this.workout) {
      if (this.idle === 4 && this.clock.run) { this.op('pause'); this.auto = true; }
      if (pedals && this.auto) { this.op('run'); this.auto = false; }
    }

    if (goal.at) {
      if (this.step !== undefined && goal.at.i !== this.step) this.rec.lap();
      this.step = goal.at.i;
      // What my average on the screen is of: this step, or the whole
      // interval of over and under; {first: its first step, at: its first sample}.
      // did: the average of the last interval ridden, for the rest after it.
      const { first, on } = W.intervalOf(this.workout, goal.at.i, this.reps);
      if (first !== this.part?.first) {
        if (this.part?.on) this.did = this.rec.current(this.part.at);
        this.part = { first, on, at: this.rec.laps.at(-1) };
      }
    }
    // In a workout: the target and the step, to hold the intervals against
    // afterwards; not while its clock stands, as those seconds are no part of it.
    const plan = goal.at && !goal.at.done && this.clock.run ? { aim: goal.watts, step: goal.at.i } : {};
    // The demo trainer pedalled (some of) it: a ride that goes nowhere by itself.
    if (sensors.demo) this.rec.meta.demo = true;
    if (pedals || r.speed > 0.5) this.rec.add({ ...s, ago, v: r.speed, d: r.d - this.away, ...onMap(spot(this.route, r.d), this.foreign), ...plan });
    if (this.rec.samples.length % 10 === 9) {
      store.set('live', { rec: this.rec, d: r.d, v: r.v, code: this.solo ? '' : net.code, ride: this.rideNo, lead: this.leadSecs, you: this.you,
        on: this.hit.on, aimed: this.hit.aimed, mine: this.mine, hold: this.hold, times: this.times, records: this.records, booked: this.booked });
    }
  }

  // Why a test gives no FTP: '' when it does.
  get testOff() {
    return this.why || this.watch?.off || '';
  }

  unbook() { unbook(this.booked, this.planned); }

  // Stops the ride; the saved ride, or null when it was nothing. Deleted
  // (drop): nothing of it kept, its times out of the record book again, no
  // numbers to the group and no step on in the plan.
  async end(drop = false) {
    clearInterval(this.timer);
    this.countdown.stop();
    if (this.wait > 0 && !this.solo) this.there(); // off before the start: not waited for
    sensors.drive({ grade: 0, kg: me.kg, cf: 1 });
    if (drop) {
      this.unbook();
      store.set('live', undefined);
      return null;
    }
    const test = this.test || !!this.why ? { test: true, ...(this.testOff ? { off: this.testOff } : {}), ...(this.watch?.top ? { top: true } : {}) } : {};
    // My ride in a few numbers for the group's overview (main.js sends it).
    if (!this.solo && this.rec.samples.length) {
      // Its zones of the numbers the group heard (told): of a guessed FTP
      // rounded; of the heart rate only of a maximum or threshold of my own.
      const g = told();
      this.sum = sumOf(this.rec.samples, stats(this.rec.samples, this.rec.meta.ftp),
        { ftp: me.ftp ? this.rec.meta.ftp : Math.round(this.rec.meta.ftp / 25) * 25, map: this.rec.meta.map, maxhr: g.maxhr, lthr: me.lthr || 0,
          pzones: me.pzones, hzones: me.hzones, on: this.hit.on, aimed: this.hit.aimed });
    }
    const race = this.race();
    const partners = (this.room || this.seenRoom)?.riders.filter(r => r.id !== this.you && !r.bot && !r.watch).map(r => r.name) || [];
    const ride = await keep(this.rec, { lead: this.leadSecs, ...test, partners, ...(race ? { race } : {}), ...(this.records.length ? { records: this.records } : {}) });
    // The next workout of my plan, ridden for the most part, or a test that
    // gave an FTP: on to the one after.
    const at = store.get('schedule');
    const then = ride && this.workout && ridden(at, this.workout, this.rec.samples.length, this.testOff);
    if (then && then !== at) {
      this.planned = at;
      store.set('schedule', then);
      const x = next(then);
      const name = !x.done && T(...W.WORKOUTS.find(w => w.id === x.id).name);
      note(x.done ? T('Je schema is klaar. Goed gedaan!', 'Your plan is done. Well done!', 'Dein Plan ist fertig. Gut gemacht!', 'Ton plan est terminé. Bravo !')
        : T(`Gedaan voor je schema. Volgende keer: ${name}.`, `Done for your plan. Next time: ${name}.`,
          `Erledigt für deinen Plan. Nächstes Mal: ${name}.`, `Fait pour ton plan. La prochaine fois : ${name}.`), { ms: 6000 });
    }
    return ride;
  }

  // A ride alone that was kept, to the game log of a server that keeps one
  // (docs/server.md, "Game log"): the name I go by, the plan in short, how
  // long ago it started and how far it went; nothing of power, heart or
  // body. Sent once: offline, it is not in the log; nor is one that went
  // nowhere.
  logSolo(ride) {
    const m = Math.round(ride.stats.dist);
    if (!(m >= 1)) return;
    const { mode, route, even, together } = this.plan;
    const plan = { mode, route, even, together, ...(this.workout ? { workout: { name: this.workout.name } } : {}) };
    const body = { name: me.name, plan, secs: Math.round(this.since), m };
    fetch(api('/api/solo'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
  }
}

const round = (x, n) => Math.round(x * 10 ** n) / 10 ** n;
const onMap = (p, away) => (away ? { ele: p.ele } : { lat: p.lat, lon: p.lon, ele: p.ele });

// Saves a recording on this device.
export async function keep(rec, extra = {}) {
  const { meta, samples, laps } = rec;
  if (samples.length < 30) { store.set('live', undefined); return null; }
  const ride = { id: meta.start, meta: { ...meta, ...extra }, samples, laps, stats: stats(samples, meta.ftp) };
  await rides.put(ride);
  store.set('live', undefined);
  return ride;
}
