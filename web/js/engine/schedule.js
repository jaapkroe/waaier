// Training plans: a few weeks with three workouts each, in a fixed order.
// Not adaptive: the next one is simply the next, whenever you ride it.
// Where one is: {id, n}, n the workouts done; kept on the device.
import { isTest, length } from './workout.js';

export const SCHEDULES = [
  { id: 'start', name: ['Beginnen', 'Getting started', 'Einstieg', 'Pour débuter'],
    about: ['Vier weken om te wennen aan trainen: vooral rustig, wat souplesse, en aan het eind de FTP-test.',
      'Four weeks to get used to training: mostly easy, some quick legs, and the FTP test at the end.',
      'Vier Wochen, um dich ans Training zu gewöhnen: meist locker, etwas schnelle Beine und am Ende der FTP-Test.',
      'Quatre semaines pour s’habituer à l’entraînement : surtout facile, un peu de vélocité, et le test FTP à la fin.'],
    weeks: [['easy', 'cadence', 'easy'], ['easy', 'cadence', 'sweet'], ['easy', 'cadence', 'long90'], ['easy', 'sweet', 'ramp']] },
  { id: 'base', name: ['Basis', 'Base', 'Grundlage', 'Base'],
    about: ['Zes weken uithoudingsvermogen: lange rustige ritten, wat sweetspot, en een rustigere laatste week.',
      'Six weeks of endurance: long easy rides, some sweet spot, and an easier last week.',
      'Sechs Wochen Ausdauer: lange lockere Fahrten, etwas Sweetspot und eine ruhigere letzte Woche.',
      'Six semaines d’endurance : de longues sorties faciles, un peu de sweet spot, et une dernière semaine plus légère.'],
    weeks: [['ramp', 'easy', 'long90'], ['sweet', 'cadence', 'long90'], ['sweet', 'easy', 'long90'], ['sweet', 'cadence', 'long120'],
      ['threshold', 'easy', 'long120'], ['easy', 'cadence', 'ramp']] },
  { id: 'ftp', name: ['FTP omhoog', 'FTP build', 'FTP-Aufbau', 'Développer sa FTP'],
    about: ['Acht weken om je FTP op te tillen: drempel, over en onder, VO2max, een rustweek, en de test aan het begin en het eind.',
      'Eight weeks to lift your FTP: threshold, over-unders, VO2max, an easy week, and the test at the start and the end.',
      'Acht Wochen, um deine FTP zu heben: Schwelle, Over-Unders, VO2max, eine Ruhewoche und der Test am Anfang und am Ende.',
      'Huit semaines pour élever ta FTP : seuil, over-under, VO2max, une semaine légère, et le test au début et à la fin.'],
    weeks: [['ramp', 'sweet', 'long90'], ['sweet', 'overunder', 'long90'], ['threshold', 'cadence', 'long90'], ['easy', 'sweet', 'cadence'],
      ['threshold', 'vo2', 'long90'], ['overunder', 'short', 'long120'], ['threshold', 'vo2', 'long120'], ['easy', 'openers', 'ramp']] },
];

const find = id => SCHEDULES.find(x => x.id === id);

// What comes next: the workout's id, which week of how many, which of the
// week; done when all are ridden; null without a plan.
export function next(at) {
  const plan = find(at?.id);
  if (!plan) return null;
  const all = plan.weeks.flat();
  const n = Math.max(0, at.n || 0);
  if (n >= all.length) return { plan, done: true, week: plan.weeks.length, of: plan.weeks.length };
  const per = plan.weeks[0].length;
  return { plan, id: all[n], week: Math.floor(n / per) + 1, of: plan.weeks.length, nth: (n % per) + 1, per, done: false };
}

// After a ride of workout w for secs seconds: on to the next when it was
// the next one, ridden for the most part; else as it was. No one rides all
// the stairs of a test: it counts once it gave an FTP, off being why not.
export const MOST = 0.8;
export function ridden(at, w, secs, off = '') {
  const x = next(at);
  const most = isTest(w) ? !off : secs / length(w) >= MOST;
  return x && !x.done && w?.id && x.id === w.id && most ? { ...at, n: (at.n || 0) + 1 } : at;
}
