// Company for a ride alone (docs/physics.md): riders who ride steadily at
// the company's aim, each in a mood of its own that wanders, up to MOOD
// either way, and each as a rider does: on a wheel, past one too slow for
// it, closing a gap. Ride easier at the front and the next one comes past;
// ride harder and they sit on your wheel. Or a company of a fixed level, in
// W/kg: a group that rides its own pace, to hang on to or be dropped by.
// In a race they answer an attack and sprint for the line, as long as their
// legs have it.
import { BIKE_KG, BIKE_LEN, CRR, HOLD, STILL, drag, powerAt, shelter } from './physics.js';
import { FELT, grid } from './race.js';
import { Ride } from './ride.js';

export const MOOD = 0.025;

// Who may come along: first names of known riders, each with a letter of
// its own, since the strip shows only that letter; and how each looks, as
// the 3D world draws them: a woman or not, and which of view/rider3d.js's
// SKINS (1 light to 7 dark) and HAIRS (from 1), as they are.
export const RIDERS = {
  Annemiek: { woman: true, skin: 1, hair: 6 }, // van Vleuten
  Demi: { woman: true, skin: 1, hair: 6 }, // Vollering
  Elisa: { woman: true, skin: 2, hair: 3 }, // Longo Borghini
  Fem: { woman: true, skin: 1, hair: 5 }, // van Empel
  Jonas: { woman: false, skin: 1, hair: 4 }, // Vingegaard
  Kasia: { woman: true, skin: 1, hair: 5 }, // Niewiadoma
  Lotte: { woman: true, skin: 1, hair: 3 }, // Kopecky
  Marianne: { woman: true, skin: 1, hair: 5 }, // Vos
  Puck: { woman: true, skin: 1, hair: 6 }, // Pieterse
  Remco: { woman: false, skin: 2, hair: 2 }, // Evenepoel
  Tadej: { woman: false, skin: 1, hair: 3 }, // Pogačar
  Wout: { woman: false, skin: 1, hair: 4 }, // van Aert
};

// n of them, at random, none with the first letter of my name.
export function pickRiders(n, { mine = '', random = Math.random } = {}) {
  const letter = (mine.trim()[0] || '').toUpperCase();
  const pool = Object.keys(RIDERS).filter(r => r[0] !== letter);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
}
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

const REACH = 30;    // m: a bot looks at the nearest rider ahead this far, ...
const LOSE = 2;      // ... or past one that lets this much open to the one ahead of it
const MARGIN = 0.06; // it comes past one that rides, in the wind, this much under its aim: more than two moods differ
const DIG = 1.2;     // it closes a gap to a wheel it can hold on up to this much of its aim
const W0 = 0.4;      // /s: how fast it settles on a wheel
const EASE = 0.8;    // ... easing to no less than this much of what the wheel needs
const CALM = 1.4;    // ... and in a wind it comes up this much more calmly, and stops pedalling for it: too fast is out of the lee, and through those who sit there
const WALK = 1.6;    // m/s: up a climb it goes no slower than this while its aim holds it, and behind me while its strength does: slower, nobody stays upright
const RAMP = 0.4;   // of FTP a second: its legs push no sooner harder or softer than this
const SOFT = 1.2;   // s: and evenly, in about so long
// A race (docs/physics.md, "The company"). What legs have over their own
// strength (W′): LEGS s of it, by the rider's PUNCH more or less; under KEEP
// of that a rider answers no attack, until it has twice as much again. To
// hold a wheel that goes too hard for its aim it gives up to HARD times its
// strength; to the line, from about SPRINT s before it, KICK times it more.
const LEGS = 80, PUNCH = 0.25, KEEP = 1 / 3, HARD = 1.75, SPRINT = 14, KICK = 1.5;
// "Like you" counts the seconds in which a wheel ahead saves me no more than
// this much of my watts in the wind (Ride.saved).
export const LIKE_SAVED = 0.1;

// What the company rides at, of FTP: in a workout its step as written (at),
// not the level, which is mine to change; on the open road my effort over
// the last minute I rode in the wind (avg), once I have ridden 10 s so (secs).
export function companyEffort({ at, avg, secs }) {
  if (at && !at.done) return at.p;
  return secs > 10 && avg ? clamp(avg, 0.35, 1.2) : 0.6;
}

// My effort over the last minute, of FTP, with this second's (effort) the
// n-th: in the first minute the mean of all so far, so that the start from
// a standstill is soon forgotten, not followed for a minute below my pace.
export const lastMinute = (avg, effort, n) => (avg == null || n <= 1 ? effort : avg + (effort - avg) / Math.min(60, n));

// "Like you" one second on (docs/physics.md, "The company"): {avg, secs} as
// companyEffort takes them, with this second's effort, of FTP, and what a
// wheel saves me (saved). Only a second in the wind counts, so that sitting in
// their wheel neither slows nor speeds them, and every one up a climb, where a
// wheel saves next to nothing; and none before I first pedal, so that waiting
// at the start is not one.
export function likeYou({ avg, secs }, effort, saved) {
  if (saved <= LIKE_SAVED && (effort || avg != null)) return { avg: lastMinute(avg, effort, secs + 1), secs: secs + 1 };
  return { avg, secs };
}

// How many may come along at most.
export const MOST = 9;
// A fixed level to choose from, in W/kg of my weight; 0 rides at mine.
export const PACE = { lo: 1.5, hi: 5 };

export class Company {
  // names: one bot each; ftp, kg and even: as my rider, so that at my effort
  // they go as fast as I do. wkg: a fixed level instead, of my weight. line:
  // the finish of a race, in metres; 0: no race. random: for a test that
  // wants the same ride twice. start: where the line is (route.js's startOf).
  constructor(names, { ftp = 240, kg = 75, even = true, wkg = 0, line = 0, start = 0, random = Math.random } = {}) {
    this.random = random;
    this.wkg = wkg;
    this.line = line;
    // Their strength, of my FTP: as mine, or their fixed level. legs: what
    // each has over it now, of all it has (1).
    this.able = wkg > 0 ? (wkg * kg) / ftp : 1;
    this.bots = names.map((name, i) => ({
      id: 'bot' + i, name, ride: new Ride({ ftp, kg, even, d: grid(start, i) }),
      mood: 0, aim: 0, moodAt: i * 7, spin: 0, cadence: 88, going: null, watts: 0,
      punch: line ? 1 + (random() * 2 - 1) * PUNCH : 1, legs: 1, spent: false,
    }));
  }

  // effort: the company's (above); me: my rider as ride.js sees the others,
  // with its watts in the wind (Ride.wind); road(d): the slope and rolling
  // resistance where a bot is, {grade, crr}, and the wind (air); lee: what we
  // save each other in it (wind.js), stepped already; together: keep together.
  step(dt, { effort, me, grade = 0, crr = CRR, road = () => ({ grade, crr }), together = false, lee = null }) {
    // Each sees the others where they were, as my rider does: not one that
    // already moved on.
    const seen = this.seen();
    for (const b of this.bots) {
      b.moodAt -= dt;
      if (b.moodAt <= 0) {
        b.moodAt = 25 + this.random() * 35;
        b.aim = (this.random() * 2 - 1) * MOOD;
        b.spin = (this.random() * 2 - 1) * 5;
      }
      b.mood += (b.aim - b.mood) * Math.min(1, dt / 6);
      // Far ahead of me a bot waits; riding free and dropped, it closes up.
      // At a fixed level it does neither: it rides its own pace.
      const ahead = b.ride.d - me.d;
      const fixed = this.wkg > 0;
      const wait = fixed ? 0 : Math.max(0, ahead - 15) * 0.02;
      const chase = together || fixed ? 0 : clamp((-ahead - 20) * 0.005, 0, 0.15);
      // A fixed level in its watts, whatever my FTP: no cap of mine on it.
      const full = fixed ? ((this.wkg * b.ride.kg) / b.ride.ftp) * (1 + b.mood) : effort * (1 + b.mood);
      const mine = fixed ? full : clamp(full - wait + chase, 0.2, 2.5);
      // Legs a little faster the harder it goes: 85 rpm at 60%, 95 at 140%.
      b.cadence += (clamp(78 + 12 * mine + b.spin, 70, 115) - b.cadence) * Math.min(1, dt / 3);
      b.ride.together = together;
      const others = [me, ...seen.filter(o => o.id !== b.id)];
      const here = road(b.ride.d);
      const r = b.ride;
      const least = Math.min(r.watts(r.ftp * (ahead < 0 ? Math.max(full, this.able) : full)), powerAt(WALK, here.grade, r.body, 1, here.crr, here.air));
      const push = r.real(Math.max(least, this.#watts(b, r.watts(r.ftp * mine), others, here, lee)));
      b.watts = clamp(push, b.watts - RAMP * r.ftp * dt, b.watts + RAMP * r.ftp * dt);
      if (this.line) this.#tire(b, dt);
      b.ride.step(dt, { power: r.power + (b.watts - r.power) * Math.min(1, dt / SOFT), ...here, others, lee: lee?.of(b.id) });
    }
  }

  // What it rides over its strength comes out of its legs; under it they
  // come back, the slower the fuller they are.
  #tire(b, dt) {
    const over = b.watts / b.ride.ftp / this.able - 1;
    b.legs = clamp(b.legs - ((over > 0 ? over : over * (1 - b.legs)) * dt) / (LEGS * b.punch), 0, 1);
    b.spent = b.legs < (b.spent ? 2 * KEEP : KEEP);
  }

  // A bot's watts, as the physics' rider sees them, for its aim. In a race,
  // near the line: its sprint, wheel or no wheel. Its target:
  // the nearest rider ahead within REACH, but not one that lets more than
  // LOSE open to the next (it goes round that one). It comes past when the
  // target rides MARGIN under its aim in the wind, and goes on while it rides
  // under it; else it rides to HOLD behind it: up to DIG times its aim to a
  // wheel it can hold, else up to its aim (in a race up to HARD times its
  // strength while its legs last), and down to EASE of what holding
  // that wheel needs, as a rider eases rather than stop pedalling in a wheel.
  // In a wind (lee) it does stop. There who is ahead of it is who has a place
  // before it, and it goes round nobody to where there is no place left, nor past
  // one who is itself in a lee: that one does not set the pace.
  #watts(b, aim, others, { grade, crr, air = STILL }, lee = null) {
    const r = b.ride;
    const strong = x => r.watts(r.ftp * this.able * x);
    const left = this.line && this.line - r.d; // 0: no race
    if (left > 0 && left < r.v * SPRINT * b.punch && b.legs > 0) return Math.max(aim, strong(1 + KICK * b.punch));
    const room = o => o.d - BIKE_LEN - r.d;
    const ahead = (lee ? lee.before(b.id).map(id => others.find(o => o.id === id)) : others.filter(o => o.d > r.d).sort((x, y) => x.d - y.d)).filter(o => o?.v > 0.3);
    const past = (o, n) => n && room(n) <= REACH && n.d - BIKE_LEN - o.d > LOSE && (!lee || lee.behind(b.id, n.id).S > 0);
    const i = ahead.findIndex((o, k) => room(o) <= REACH && !past(o, ahead[k + 1]));
    const t = i >= 0 && room(ahead[i]) <= REACH ? ahead[i] : null;
    if (!t || (!(lee?.of(t.id).S > FELT) && (t.wind ?? Infinity) <= (b.going === t.id ? 1 : 1 - MARGIN) * aim)) {
      b.going = t?.id ?? null;
      return aim;
    }
    b.going = null;
    const kg = r.body;
    const { hold, S } = lee ? lee.behind(b.id, t.id) : { hold: HOLD, S: shelter(HOLD) };
    const need = powerAt(t.v, grade, kg, 1 - S, crr, air);
    const most = left > 0 && !b.spent && need <= strong(HARD) ? Math.max(DIG * aim, strong(HARD)) : need <= aim ? DIG * aim : aim;
    const a = clamp(W0 * W0 * (room(t) - hold) + 2 * W0 * (lee ? CALM : 1) * (t.v - r.v), -0.5, 0.5);
    return clamp((drag(r.v, grade, kg, r.cf, crr, air) + (kg + BIKE_KG) * a) * Math.max(1, r.v), lee ? 0 : Math.min(EASE * need, aim), most);
  }

  // The bots as my rider and the screen see them.
  seen() {
    return this.bots.map(b => ({
      id: b.id, d: b.ride.d, v: b.ride.v, speed: b.ride.speed, pass: b.ride.passing, power: b.ride.power, wind: b.ride.wind,
      ftp: b.ride.ftp, cadence: b.ride.v > 1 ? b.cadence : 0, hr: 0,
    }));
  }
}
