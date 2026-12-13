// Company for a ride alone (docs/physics.md): riders who ride steadily at
// the company's effort, each in a mood of its own that wanders, up to MOOD
// either way. Kept together, who rides harder than the wheel goes past
// (ride.js): ride easier than they do and they go to the front, ride harder
// and they stay behind you.
import { Ride } from './ride.js';

export const MOOD = 0.06;

// Who may come along: first names of known riders, each with a letter of
// its own, since the strip shows only that letter.
export const RIDERS = [
  'Annemiek', // van Vleuten
  'Demi', // Vollering
  'Elisa', // Longo Borghini
  'Fem', // van Empel
  'Jonas', // Vingegaard
  'Kasia', // Niewiadoma
  'Lotte', // Kopecky
  'Marianne', // Vos
  'Puck', // Pieterse
  'Remco', // Evenepoel
  'Tadej', // Pogačar
  'Wout', // van Aert
];

// n of them, at random, none with the first letter of my name.
export function pickRiders(n, { mine = '', random = Math.random } = {}) {
  const letter = (mine.trim()[0] || '').toUpperCase();
  const pool = RIDERS.filter(r => r[0] !== letter);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
}
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// What the company rides at, of FTP: in a workout its step as written (at),
// not the level, which is mine to change; on the open road my effort over
// the last minute (avg), once I have ridden 20 s.
export function companyEffort({ at, avg, secs }) {
  if (at && !at.done) return at.p;
  return secs > 20 && avg ? clamp(avg, 0.35, 1.2) : 0.6;
}

export class Company {
  // names: one bot each; ftp, kg and even: as my rider, so that at my effort
  // they go as fast as I do. random: for a test that wants the same ride twice.
  constructor(names, { ftp = 240, kg = 75, even = true, random = Math.random } = {}) {
    this.random = random;
    this.bots = names.map((name, i) => ({
      id: 'bot' + i, name, ride: new Ride({ ftp, kg, even, together: true, d: 10 + i * 2.3 }),
      mood: 0, aim: 0, moodAt: i * 7, spin: 0, cadence: 88,
    }));
  }

  // effort: the company's (above); me: my rider as ride.js sees the others.
  step(dt, { effort, me, grade = 0, together = true }) {
    for (const b of this.bots) {
      b.moodAt -= dt;
      if (b.moodAt <= 0) {
        b.moodAt = 25 + this.random() * 35;
        b.aim = (this.random() * 2 - 1) * MOOD;
        b.spin = (this.random() * 2 - 1) * 5;
      }
      b.mood += (b.aim - b.mood) * Math.min(1, dt / 6);
      // Far ahead of me a bot waits; riding free and dropped, it closes up.
      const ahead = b.ride.d - me.d;
      const wait = Math.max(0, ahead - 15) * 0.02;
      const chase = together ? 0 : clamp((-ahead - 20) * 0.005, 0, 0.15);
      const mine = clamp(effort * (1 + b.mood) - wait + chase, 0.2, 2.5);
      // Legs a little faster the harder it goes: 85 rpm at 60%, 95 at 140%.
      b.cadence += (clamp(78 + 12 * mine + b.spin, 70, 115) - b.cadence) * Math.min(1, dt / 3);
      b.ride.together = together;
      b.ride.step(dt, { power: b.ride.ftp * mine, grade, others: [me, ...this.seen().filter(o => o.id !== b.id)] });
    }
  }

  // The bots as my rider and the screen see them.
  seen() {
    return this.bots.map(b => ({
      id: b.id, d: b.ride.d, v: b.ride.v, speed: b.ride.speed, off: b.ride.off, pass: b.ride.passing,
      power: b.ride.power, ftp: b.ride.ftp, cadence: b.ride.v > 1 ? b.cadence : 0, hr: 0,
    }));
  }
}
