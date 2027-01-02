// Workouts: steps in shares of FTP, so one plan fits everyone at the ride.
// A step: {s: seconds, p: share of FTP or [from, to], rpm?, hr?, lt?, free?,
// max?, say?} where hr is a ceiling as a share of the rider's own maximum
// heart rate, lt one of their threshold heart rate. free: no target, ride as
// you like; max: all you have; p is then a guess, for the picture and the
// load. say: [[second in the step, words]], shown on the bike then. A
// workout: {name, steps, about?}, about what it is for, in a sentence or two:
// a text, or one in each language of T (in Dutch and English, of who kept it before).
import { normalized } from './recorder.js';

const warm = (s = 480) => ({ s, p: [0.45, 0.72] });
const cool = (s = 300) => ({ s, p: [0.6, 0.4] });
const rep = (n, ...steps) => Array.from({ length: n }, () => steps).flat();
const last = (n, work, rest) => [...rep(n - 1, work, rest), work];

// The ramp test: a minute at 50% of FTP, and 6% more every minute until you
// cannot go on. Up to 296%, so a guess far too low still finds the end.
const STAIR = 60;
const FIRST = 0.5;
const UP = 0.06;
const STAIRS = 42;
const stairs = n => Array.from({ length: n }, (_, i) => ({ s: STAIR, p: round2(FIRST + i * UP) }));

// Each with what it is for and how it feels, in one plain sentence.
export const WORKOUTS = [
  { id: 'recover', name: ['Herstelrit', 'Recovery ride',
    'Erholungsfahrt', 'Récupération'], steps: [{ s: 300, p: [0.4, 0.5] }, { s: 1200, p: 0.5, rpm: 90 }, { s: 300, p: [0.5, 0.4] }],
    about: ['Een half uur heel licht rondtrappen, de dag na een zware rit: je benen komen los, en moe word je er niet van.',
      'Half an hour of very light spinning, the day after a hard ride: it loosens your legs and does not tire them.',
      'Eine halbe Stunde ganz leicht kurbeln, am Tag nach einer harten Fahrt: Das lockert die Beine und macht nicht müde.',
      'Une demi-heure à tourner les jambes tout en douceur, le lendemain d’une sortie dure : ça les délie sans les fatiguer.'] },
  { id: 'easy', name: ['Rustig rijden', 'Easy ride', 'Lockere Fahrt', 'Sortie facile'], steps: [warm(300), { s: 1800, p: 0.65, rpm: 88 }, cool()],
    about: ['Veertig minuten rustig doortrappen: goed voor je basis, en je kunt er makkelijk bij praten.',
      'Forty minutes of easy pedalling: good for your base, and easy enough to talk.',
      'Vierzig Minuten locker treten: gut für deine Grundlage, und Reden geht dabei leicht.',
      'Quarante minutes à pédaler tranquillement : bon pour ta base, et assez facile pour discuter.'] },
  { id: 'long90', name: ['Duurrit 90 min', 'Endurance 90 min',
    'Ausdauer 90 min', 'Endurance 90 min'], steps: [warm(600), ...rep(3, { s: 1320, p: 0.68 }, { s: 180, p: 0.68, rpm: 100 }), cool()],
    about: ['Anderhalf uur rustig, af en toe met snelle benen: zo bouw je uithoudingsvermogen, en praten kan nog.',
      'An hour and a half easy, now and then with quick legs: this builds endurance, and you can still talk.',
      'Anderthalb Stunden locker, ab und zu mit schnellen Beinen: So baust du Ausdauer auf, und Reden geht noch.',
      'Une heure et demie facile, avec de temps en temps les jambes qui tournent vite : ça construit l’endurance, et tu peux encore parler.'] },
  { id: 'long120', name: ['Duurrit 2 uur', 'Endurance 2 h',
    'Ausdauer 2 Std.', 'Endurance 2 h'], steps: [warm(600), ...rep(5, { s: 1080, p: 0.68 }, { s: 180, p: 0.68, rpm: 100 }), cool()],
    about: ['Twee uur rustig, voor een lange tocht of je basis in de winter: het gaat om de tijd, niet om de watts.',
      'Two hours easy, for a long ride or your winter base: it is about the time, not the watts.',
      'Zwei Stunden locker, für eine lange Tour oder deine Grundlage im Winter: Es geht um die Zeit, nicht um die Watt.',
      'Deux heures faciles, pour préparer une longue sortie ou ta base hivernale : c’est la durée qui compte, pas les watts.'] },
  { id: 'tempo', name: ['Tempo 2×20', 'Tempo 2×20', 'Tempo 2×20', 'Tempo 2×20'], steps: [warm(600), ...last(2, { s: 1200, p: 0.82 }, { s: 300, p: 0.55 }), cool()],
    about: ['Twee keer twintig minuten stevig doorrijden, het tempo van een vlotte groepsrit: praten gaat nog in korte zinnen.',
      'Twice twenty minutes at a firm pace, that of a brisk group ride: you can still talk in short sentences.',
      'Zweimal zwanzig Minuten zügig, im Tempo einer flotten Gruppenfahrt: Reden geht noch in kurzen Sätzen.',
      'Deux fois vingt minutes à allure soutenue, celle d’une sortie de groupe rapide : tu peux encore parler par phrases courtes.'] },
  { id: 'sweet', name: ['Sweetspot 3×10', 'Sweet spot 3×10',
    'Sweetspot 3×10', 'Sweet spot 3×10'], steps: [warm(), ...last(3, { s: 600, p: 0.9 }, { s: 240, p: 0.55 }), cool()],
    about: ['Drie keer tien minuten net onder je grens: stevig maar vol te houden, en je wordt sterker op lange klimmen.',
      'Three times ten minutes just under your limit: firm but doable, and you get stronger on long climbs.',
      'Dreimal zehn Minuten knapp unter deiner Grenze: fordernd, aber machbar, und du wirst stärker an langen Anstiegen.',
      'Trois fois dix minutes juste sous ta limite : soutenu mais tenable, et tu progresses dans les longues montées.'] },
  { id: 'threshold', name: ['Drempel 4×8', 'Threshold 4×8', 'Schwelle 4×8', 'Seuil 4×8'], steps: [warm(600), ...last(4, { s: 480, p: 1.02 }, { s: 180, p: 0.5 }), cool()],
    about: ['Vier keer acht minuten op je FTP: zwaar, praten gaat nog in losse woorden, en je FTP gaat omhoog.',
      'Four times eight minutes at your FTP: hard, you speak in single words, and your FTP goes up.',
      'Viermal acht Minuten an deiner FTP: hart, Reden geht nur noch in einzelnen Wörtern, und deine FTP steigt.',
      'Quatre fois huit minutes à ta FTP : dur, tu ne parles plus que par mots isolés, et ta FTP monte.'] },
  { id: 'overunder', name: ['Over en onder', 'Over-unders', 'Over-Unders', 'Over-under'],
    steps: [warm(), ...last(3, rep(3, { s: 120, p: 0.92 }, { s: 60, p: 1.08 }), [{ s: 240, p: 0.5 }]).flat(), cool()],
    about: ['Steeds twee minuten net onder en één net boven je FTP: je leert doorrijden als het zuur wordt.',
      'Two minutes just under and one just over your FTP, again and again: you learn to keep going when it burns.',
      'Immer wieder zwei Minuten knapp unter und eine knapp über deiner FTP: Du lernst weiterzufahren, wenn es brennt.',
      'Deux minutes juste sous ta FTP et une juste au-dessus, encore et encore : tu apprends à continuer quand ça brûle.'] },
  { id: 'vo2', name: ['VO2max 5×3', 'VO2max 5×3', 'VO2max 5×3', 'VO2max 5×3'], steps: [warm(600), ...last(5, { s: 180, p: 1.15, rpm: 95 }, { s: 180, p: 0.45 }), cool()],
    about: ['Vijf keer drie minuten heel hard, met evenveel rust: je hijgt, en je motor wordt groter.',
      'Five times three minutes very hard, with as much rest: you gasp, and your engine grows.',
      'Fünfmal drei Minuten sehr hart, mit gleich viel Pause: Du keuchst, und dein Motor wird größer.',
      'Cinq fois trois minutes très dures, avec autant de repos : tu es à bout de souffle, et ton moteur grossit.'] },
  { id: 'short', name: ['30/15’s', '30/15s',
    '30/15er', '30/15'], steps: [warm(600), ...last(2, rep(10, { s: 30, p: 1.25 }, { s: 15, p: 0.5 }), [{ s: 240, p: 0.45 }]).flat(), cool()],
    about: ['Steeds 30 tellen hard en 15 rustig: kort en fel, en je wordt beter in aanzetten.',
      'Thirty seconds hard and fifteen easy, again and again: short and fierce, and you get better at attacks.',
      'Immer wieder 30 Sekunden hart und 15 locker: kurz und heftig, und deine Antritte werden besser.',
      'Trente secondes à fond et quinze faciles, encore et encore : court et intense, pour mieux attaquer.'] },
  { id: 'cadence', name: ['Souplesse', 'High cadence',
    'Hohe Trittfrequenz', 'Vélocité'], steps: [warm(300), ...last(5, { s: 180, p: 0.7, rpm: 105 }, { s: 120, p: 0.6, rpm: 85 }), cool()],
    about: ['Licht trappen met snelle benen: niet zwaar, wel goed voor een soepele, ronde trap.',
      'Light gears and quick legs: not hard, but good for a smooth, round pedal stroke.',
      'Leichter Gang und schnelle Beine: nicht hart, aber gut für einen flüssigen, runden Tritt.',
      'Petit braquet et jambes rapides : pas dur, mais bon pour un coup de pédale souple et rond.'] },
  { id: 'force', name: ['Klimkracht 5×5', 'Climbing strength 5×5',
    'Kraft am Berg 5×5', 'Force en montée 5×5'], steps: [warm(600), ...last(5, { s: 300, p: 0.86, rpm: 60 }, { s: 180, p: 0.55, rpm: 90 }), cool()],
    about: ['Vijf keer vijf minuten zwaar trappen met trage benen, als op een steile klim: goed voor je kracht. Doen je knieën pijn, trap dan lichter.',
      'Five times five minutes of heavy pedalling with slow legs, as on a steep climb: good for your strength. If your knees hurt, use a lighter gear.',
      'Fünfmal fünf Minuten schwer treten mit langsamen Beinen, wie an einem steilen Anstieg: gut für deine Kraft. Tun die Knie weh, nimm einen leichteren Gang.',
      'Cinq fois cinq minutes en force, jambes lentes, comme dans une montée raide : bon pour ta force. Si tes genoux font mal, mets plus petit.'] },
  { id: 'sprint', name: ['Sprints 8×12 s', 'Sprints 8×12 s',
    'Sprints 8×12 s', 'Sprints 8×12 s'], steps: [warm(900), ...last(8, { s: 12, p: 1.5, max: true }, { s: 228, p: 0.55 }), cool(480)],
    about: ['Acht keer twaalf tellen alles wat je hebt, met bijna vier minuten rust: zo word je sneller in de laatste meters.',
      'Eight times twelve seconds of all you have, with almost four minutes of rest: this makes you faster in the final metres.',
      'Achtmal zwölf Sekunden alles, was du hast, mit fast vier Minuten Pause: So wirst du auf den letzten Metern schneller.',
      'Huit fois douze secondes à fond, avec presque quatre minutes de repos : ça te rend plus rapide dans les derniers mètres.'] },
  { id: 'openers', name: ['Openers', 'Openers', 'Vorbelastung', 'Déblocage'],
    steps: [warm(600), ...rep(3, { s: 60, p: 1.1, rpm: 100 }, { s: 120, p: 0.5 }), ...rep(3, { s: 15, p: 1.5 }, { s: 105, p: 0.5 }), cool()],
    about: ['De dag voor een wedstrijd of tocht: kort, met een paar felle stukjes, zodat je benen wakker zijn maar niet moe.',
      'The day before a race or a big ride: short, with a few sharp efforts, so your legs are awake but not tired.',
      'Am Tag vor einem Rennen oder einer großen Tour: kurz, mit ein paar scharfen Antritten, damit die Beine wach sind, aber nicht müde.',
      'La veille d’une course ou d’une grande sortie : court, avec quelques efforts vifs, pour des jambes réveillées mais pas fatiguées.'] },
  { id: 'ramp', name: ['FTP-test (ramp)', 'FTP test (ramp)', 'FTP-Test (Rampe)', 'Test FTP (rampe)'], test: true, steps: [{ s: 300, p: 0.45 }, ...stairs(STAIRS), cool()],
    about: ['Zo meet je je FTP: daarna passen de trainingen en het FTP %-niveau echt bij jou.',
      'This measures your FTP: after it, the workouts and the FTP % level truly fit you.',
      'So misst du deine FTP: Danach passen die Trainings und das FTP-%-Niveau wirklich zu dir.',
      'Il mesure ta FTP : ensuite, les entraînements et le niveau en % de FTP te correspondent vraiment.'] },
];

function round2(x) { return Math.round(x * 100) / 100; }

export const length = w => w.steps.reduce((a, b) => a + b.s, 0);

// The start of step i, in seconds.
export const startOf = (w, i) => w.steps.slice(0, i).reduce((a, b) => a + b.s, 0);

// A step without a target: ride free, or all you have. The trainer lets go.
export const loose = step => !!(step?.free || step?.max);

// Where second t of the workout is: the step, what is left of it, its share.
export function at(w, t) {
  let from = 0;
  for (let i = 0; i < w.steps.length; i++) {
    const step = w.steps[i];
    if (t < from + step.s) {
      const x = Math.max(0, t - from) / step.s;
      const p = Array.isArray(step.p) ? step.p[0] + (step.p[1] - step.p[0]) * x : step.p;
      return { i, step, left: from + step.s - Math.max(0, t), p, done: false };
    }
    from += step.s;
  }
  const step = w.steps[w.steps.length - 1];
  return { i: w.steps.length, step, left: 0, p: 0.45, done: true };
}

// What comes after second t: the next step, and in how many seconds it
// starts; null in the last step and after it.
export function nextStep(w, t) {
  const a = at(w, t);
  const step = w.steps[a.i + 1];
  return a.done || !step ? null : { i: a.i + 1, step, in: a.left };
}

// How long the workout still runs after second t. A ramp test lasts until
// you cannot go on: for the FTP it is ridden by, until the minute before is
// the best minute of that FTP (rampFtp), in the 15th stair, and then the
// cool-down. Past that only you know: null.
export function remaining(w, t) {
  t = Math.max(0, t);
  const st = isTest(w) && stairsOf(w);
  if (!st || t >= afterStairs(w)) return Math.max(0, length(w) - t);
  const end = Math.min(afterStairs(w), startOf(w, st.from) + ((1 / OF_BEST - FIRST) / UP + 1) * STAIR);
  return t < end ? end - t + length(w) - afterStairs(w) : null;
}

// The words of the workout from just after second t0 up to t1, to show then.
export function words(w, t0, t1) {
  const out = [];
  let from = 0;
  for (const step of w.steps) {
    for (const [t, text] of step.say || []) if (from + t > t0 && from + t <= t1) out.push(text);
    from += step.s;
  }
  return out;
}

// The intervals as a rider counts them: the runs of hard steps, a step hard
// when its share is over the middle of the lowest and the highest steady
// step. Over and under in a row is one interval. [[first, end]], the end not
// in it; none when there are fewer than two, nothing to count then.
export function intervals(w) {
  const steady = w.steps.filter(s => !Array.isArray(s.p) && !loose(s)).map(s => s.p);
  const [lo, hi] = [Math.min(...steady), Math.max(...steady)];
  if (!(hi - lo >= 0.05)) return [];
  const out = [];
  w.steps.forEach((s, i) => {
    if (s.free || (Array.isArray(s.p) ? (s.p[0] + s.p[1]) / 2 : s.p) <= (lo + hi) / 2) return;
    if (out.at(-1)?.[1] === i) out.at(-1)[1] = i + 1;
    else out.push([i, i + 1]);
  });
  return out.length > 1 ? out : [];
}

// Step i among the intervals: the one under way or the last one done (0
// before the first), of how many, whether step i is in one, and the step
// its average counts from: the interval's first (over and under are one),
// else i itself.
export function intervalOf(w, i, all = intervals(w)) {
  const n = all.filter(([a]) => a <= i).length;
  const on = n > 0 && i < all[n - 1][1];
  return { n, of: all.length, on, first: on ? all[n - 1][0] : i };
}

// What was ridden against the workout's clock, for a line over its bars:
// the average of each slice of `every` seconds, in watts or a share of FTP. Back to an earlier
// slice, what lay ahead of it goes, to be ridden again; one slice back is
// the clock put right, not a step back.
export class Trace {
  constructor(every = 5) { this.every = every; this.slices = []; this.last = -1; }

  add(t, x) {
    let i = Math.max(0, Math.floor(t / this.every));
    if (i === this.last - 1) i = this.last;
    if (i !== this.last) {
      if (i < this.last) this.slices.length = i;
      this.slices[i] = { sum: 0, n: 0 };
      this.last = i;
    }
    this.slices[i].sum += x || 0;
    this.slices[i].n++;
  }

  // The runs of slices ridden one after the other, broken where steps were
  // skipped: [[[t, x]]], t the middle of a slice.
  runs() {
    const out = [];
    let prev = -2;
    this.slices.forEach((s, i) => {
      if (i !== prev + 1) out.push([]);
      out.at(-1).push([(i + 0.5) * this.every, s.sum / s.n]);
      prev = i;
    });
    return out;
  }
}

// One rider's watts: the plan, the coach's level for all and for this
// rider, and the guard of the heart rate. map: the best minute of a ramp
// test, for the steps above FTP.
export function watts(ftp, share, { level = 1, adj = 1, guard = 1, map = 0 } = {}) {
  const b = base(ftp, share, map);
  return Math.round(Math.min(b * 3, Math.max(30, b * share * level * adj * guard)));
}

// What a share is of. Up to FTP: the FTP. VO2max and anaerobic work leans on
// what the ramp showed above it, as 4DP aims such work at MAP: from 100% to
// 120% the FTP gives way to 75% of the best minute, the FTP that minute
// stands for. Without a ramp, the FTP all the way; and so with a best minute
// that does not fit the FTP.
export function base(ftp, share, map = 0) {
  if (!fits(ftp, map)) return ftp;
  const w = Math.min(1, Math.max(0, (share - 1) / 0.2));
  return ftp + w * (rampFtp(map) - ftp);
}
// A best minute fits an FTP when the FTP it stands for is 90% to 120% of it.
// Else it is of another time, and lower it would make a step above FTP
// lighter than FTP itself.
export const fits = (ftp, map) => rampFtp(map) >= 0.9 * ftp && rampFtp(map) <= 1.2 * ftp;

// The time of a step, in minutes and seconds also past the hour.
export const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const fromMmss = text => { const [s, m = 0] = text.split(':').reverse().map(Number); return m * 60 + s; };

// Digits fill it from the right, as on a microwave: 330 is 3:30.
export function typedTime(text) {
  const d = text.replace(/\D/g, '').replace(/^0+/, '').slice(0, 5);
  return d && `${d.slice(0, -2) || 0}:${d.slice(-2).padStart(2, '0')}`;
}

// The next time up or down: by 5, 15 or 30 s, 1 or 5 minutes as it grows.
export function nextTime(s, dir) {
  const at = dir > 0 ? s : s - 1;
  const by = at < 60 ? 5 : at < 180 ? 15 : at < 600 ? 30 : at < 1800 ? 60 : 300;
  return Math.min(14400, Math.max(5, dir > 0 ? Math.floor(s / by) * by + by : Math.ceil(s / by) * by - by));
}

// How close to a target: 'good', 'near' (within twice the margin) or 'far',
// and which way to go: 1 up, -1 down, 0 stay. A ceiling, such as a heart
// rate, is good anywhere under it.
export function judge(v, aim, margin, { ceiling = false } = {}) {
  const off = v - aim;
  const a = ceiling ? Math.max(0, off) : Math.abs(off);
  const good = ceiling ? off <= 0 : a <= margin;
  return { state: good ? 'good' : a <= (ceiling ? margin : 2 * margin) ? 'near' : 'far', way: good ? 0 : off < 0 ? 1 : -1, off };
}
export const powerMargin = watts => Math.max(8, watts * 0.05);

// How a workout is made: blocks of steps, each ridden n times over. Words
// past the end of a step made shorter stay out, kept in the block for when
// it is made longer again; and those past what a workout may hold.
export const expand = blocks => talk(blocks.flatMap(b => Array.from({ length: b.n }, () => structuredClone(b.steps)).flat()));

// The words a run of steps keeps, the first ones: each in its step, at most
// TALKS of them and TALK letters together. Changes the steps.
export function talk(steps) {
  let n = 0;
  let letters = 0;
  for (const st of steps) {
    if (!st.say) continue;
    st.say = st.say.filter(([t, x]) => t <= st.s && ++n <= TALKS && (letters += x.length) <= TALK);
    if (!st.say.length) delete st.say;
  }
  return steps;
}

// The blocks of a workout that has only steps: what comes back right after
// itself, up to four steps long, is one block ridden more than once.
export function blocksOf(steps) {
  const key = steps.map(s => JSON.stringify([s.s, s.p, s.rpm, s.hr, s.lt, s.free, s.max, s.say]));
  const out = [];
  for (let i = 0; i < steps.length;) {
    let best = { len: 1, n: 1 };
    for (let len = 1; len <= 4; len++) {
      let n = 1;
      while (i + (n + 1) * len <= steps.length && key.slice(i, i + len).every((k, j) => k === key[i + n * len + j])) n++;
      if (n > 1 && n * len > best.n * best.len) best = { len, n };
    }
    out.push({ n: best.n, steps: structuredClone(steps.slice(i, i + best.len)) });
    i += best.n * best.len;
  }
  return out;
}

// The training load (TSS) of a workout ridden as planned, counted as after a
// ride. In thousandths of FTP, as normalized() rounds.
export function load(w) {
  const p = w.steps.flatMap(({ s, p: x }) => Array.from({ length: s }, (_, i) => 1000 * (Array.isArray(x) ? x[0] + ((x[1] - x[0]) * i) / s : x)));
  return Math.round((p.length * (normalized(p) / 1000) ** 2) / 36);
}

// The seven training zones (Coggan), 1 to 7, for a share of FTP: a step's.
const BOUNDS = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5];
// own: bounds of a rider's own, in % of the FTP (me.pzones), as below; those know no MAP.
export const zone = (share, own) => powerBounds(own).filter(z => share > z).length + 1;
export const powerBounds = own => own?.map(z => z / 100) || BOUNDS;
// The zone of watts ridden: its bounds are the watts of those shares as a
// target gets them (base), so above FTP they lean on MAP as targets do, and
// a step ridden on target is in the zone of its colour.
export const zoneOf = (w, ftp, map = 0, own = null) => powerBounds(own).filter(z => w > (own ? ftp : base(ftp, z, map)) * z).length + 1;

// Someone who does not know their FTP picks a level: W/kg at 75 kg. Power
// grows less than weight does, as kg^(2/3) (allometric): a heavy beginner is
// not asked for the watts of a light racer. To 25 W: the guess is no finer
// than that, and finer it would give the weight back to whoever sees the
// watts it is ridden by (a group, in a workout on ERG).
export const LEVELS = [['new', 1.7], ['some', 2.4], ['fit', 3.1], ['race', 3.9]];
export const ftpFor = (level, kg) => Math.round(((LEVELS.find(l => l[0] === level) || LEVELS[1])[1] * 75 * (kg / 75) ** (2 / 3)) / 25) * 25;

// The ramp test: 75% of the best minute.
const OF_BEST = 0.75;
export const rampFtp = best60 => Math.round(best60 * OF_BEST);

// The stairs of a ramp test in a workout: the first and how many follow
// unchanged, or null. An own version keeps its result while they stay.
export function stairsOf(w) {
  const i = w?.steps.findIndex(s => s.s === STAIR && s.p === FIRST && !s.hr && !s.lt) ?? -1;
  if (i < 0) return null;
  let n = 0;
  for (let st = w.steps[i]; st && st.s === STAIR && st.p === round2(FIRST + n * UP) && !st.hr && !st.lt; st = w.steps[i + ++n]);
  return { from: i, n };
}
// Fewer stairs in a row, and the 75% no longer holds.
export const isTest = w => (stairsOf(w)?.n || 0) >= 10;

// The clock jumped forward from second `from` to `to` in a test: 'end' from
// the stairs to past them (you could not go on), 'skip' when stairs or the
// warm-up were passed over; then the test gives no FTP.
export function testJump(w, from, to) {
  const st = stairsOf(w);
  if (!st || to <= from) return null;
  const a = startOf(w, st.from);
  return to >= startOf(w, st.from + st.n) && from >= a ? 'end' : 'skip';
}

// Where the stairs end: the cool-down, for who can no longer go on.
export const afterStairs = w => { const st = stairsOf(w); return st ? startOf(w, st.from + st.n) : length(w); };

// Ended before the fourth stair, a test says nothing yet: the best minute is
// still the warm-up's. From there, legs that stall end it.
export const SHORT = 4;

// Watches a ramp test, a second at a time, for whether it was ridden as one:
// up from the warm-up, SHORT stairs at least, nothing skipped, at 100%, and
// no heart rate ceiling holding the watts back. A skip is the clock set
// anew by hand: a phone that stalled and catches up skipped nothing. Back to
// where a skip began, or before it (the undo), and it is ridden after all.
export class RampWatch {
  // c: the workout's clock, {pos, at, run}; now: in its time. joined: the
  // rider comes in now, not back after a reload: past the first stairs, they
  // missed them.
  constructor(w, c, now, { joined = true } = {}) {
    this.w = w;
    this.st = stairsOf(w);
    this.c = { pos: c.pos, at: c.at, run: c.run };
    const t = elapsed(c, now);
    this.skips = joined && t > startOf(w, this.st.from) + 30 ? [-Infinity] : []; // where each skip began
    this.i = at(w, t).i;
    this.high = this.#nth(this.i); // the highest stair reached, from 1
    this.leveled = this.held = this.top = false;
  }

  // The stair of step i, from 1; 0 before the stairs.
  #nth(i) { return Math.max(0, Math.min(this.st.n, i - this.st.from + 1)); }

  // Once a second. level: the share of the plan this rider gets (everyone's
  // level times their own); guard: the heart rate guard's. True from the
  // SHORT-th stair on: there, who cannot go on is done.
  tick(c, now, { level = 1, guard = 1 } = {}) {
    const { w, st } = this;
    let jump = null;
    if (c.pos !== this.c.pos || c.at !== this.c.at) {
      const from = elapsed(this.c, c.at); // where the clock was when it was set
      if (c.pos > from + 2.5) jump = testJump(w, from, c.pos);
      if (jump === 'skip') this.skips.push(from);
      if (c.pos < from - 2.5) this.skips = this.skips.filter(s => c.pos > s + 10);
    }
    this.c = { pos: c.pos, at: c.at, run: c.run };
    const { i } = at(w, elapsed(c, now));
    const on = i >= st.from && i < st.from + st.n;
    if (on && level !== 1) this.leveled = true;
    if (on && guard < 1) this.held = true;
    // Up as the clock ran. Past the last stair: the whole ramp, so the FTP is at least that.
    if (!jump && i > this.i) {
      this.high = Math.max(this.high, this.#nth(i));
      if (i === st.from + st.n && this.i === i - 1) this.top = true;
    }
    this.i = i;
    return on && this.#nth(i) >= SHORT;
  }

  // Why it gives no FTP: '' when it does.
  get off() { return this.skips.length ? 'skip' : this.leveled ? 'level' : this.held ? 'hr' : this.high < SHORT ? 'short' : ''; }
}

// The heart: a maximum from the age (Tanaka, 2001), and the zones, 1 to 5: the rider's own (me.hzones, the beats at which
// 2 to 5 start), or of the threshold heart rate (Friel) when it is known, else of the maximum.
export const tanaka = age => Math.round(208 - 0.7 * age);
export const hrBounds = ({ max, lthr = 0, own }) => own || (lthr ? [0.81, 0.9, 0.94, 1].map(z => z * lthr) : [0.6, 0.7, 0.8, 0.9].map(z => z * max));
export const hrZone = (bpm, heart) => hrBounds(heart).filter(z => bpm >= z).length + 1;

// Keeps a rider under a heart rate: 10 s above the ceiling takes 3% off the
// watts, again every 10 s; 20 s at 4 beats below gives 2% back. Heart rate
// answers slowly, so faster steps would swing. Call once a second.
export class HrGuard {
  constructor() { this.x = 1; this.over = 0; this.under = 0; }

  tick(hr, ceiling) {
    if (!ceiling) { this.x = 1; this.over = this.under = 0; return this.x; }
    if (!hr) return this.x;
    this.over = hr > ceiling ? this.over + 1 : 0;
    this.under = hr <= ceiling - 4 ? this.under + 1 : 0;
    if (this.over >= 10) { this.x = Math.max(0.55, this.x - 0.03); this.over = 0; }
    if (this.under >= 20) { this.x = Math.min(1, this.x + 0.02); this.under = 0; }
    return this.x;
  }
}

// Legs that stall under a fixed target cannot get going again: under 50 rpm
// for 3 s halves the target, above 60 rpm it comes back by a tenth a second.
// Call once a second.
export class ErgEase {
  constructor() { this.x = 1; this.slow = 0; }

  tick(cadence) {
    if (cadence === undefined) return (this.x = 1);
    this.slow = cadence < 50 ? this.slow + 1 : 0;
    if (this.slow >= 3) this.x = 0.5;
    else if (cadence > 60) this.x = Math.min(1, this.x + 0.1);
    return this.x;
  }
}

// A power meter of one's own counts, and the trainer is told what makes it
// right (PowerMatch): the target less the meter's lead over the trainer,
// averaged while pedalling, over 20 s once there are that many, and at
// most a quarter of the target. Call once a second.
export class PowerMatch {
  constructor() { this.off = 0; this.n = 0; }

  tick(meter, trainer) {
    if (meter > 30 && trainer > 30) { this.n = Math.min(20, this.n + 1); this.off += (meter - trainer - this.off) / this.n; }
    return this.off;
  }

  target(w) { return Math.round(w - Math.min(w / 4, Math.max(-w / 4, this.off))); }
}

// The workout's clock as the server keeps it: {pos, at, run}; `now` in the
// server's time, ms.
export const elapsed = (c, now) => (c ? c.pos + (c.run ? Math.max(0, now - c.at) / 1000 : 0) : 0);

// A workout from a friend's phone or a file is checked before it is used:
// its words too, few and short, as they go to everyone in the group in one
// message, of 64 KiB at most: SAYS in a step, of WORDS letters, TALKS and
// TALK letters in all.
export const SAYS = 10;
export const WORDS = 200;
export const TALKS = 200;
export const TALK = 8000;
export const ABOUT = 400;
export function valid(w) {
  const num = (x, lo, hi) => typeof x === 'number' && x >= lo && x <= hi;
  const text = (x, most) => typeof x === 'string' && x.length <= most;
  const ok = !!w && Array.isArray(w.steps) && w.steps.length > 0 && w.steps.length <= 300 &&
    (w.about === undefined || text(w.about, ABOUT) || (Array.isArray(w.about) && [2, 4].includes(w.about.length) && w.about.every(a => text(a, ABOUT)))) &&
    w.steps.every(s => num(s.s, 1, 14400) && (Array.isArray(s.p) ? s.p.length === 2 && s.p.every(p => num(p, 0, 3)) : num(s.p, 0, 3)) &&
      (s.rpm === undefined || num(s.rpm, 30, 200)) && (s.hr === undefined || num(s.hr, 0.4, 1)) && (s.lt === undefined || num(s.lt, 0.5, 1.2)) &&
      (s.free === undefined || s.free === true) && (s.max === undefined || s.max === true) &&
      (s.say === undefined || (Array.isArray(s.say) && s.say.length <= SAYS && s.say.every(x => Array.isArray(x) && num(x[0], 0, s.s) && text(x[1], WORDS)))));
  const said = ok ? w.steps.flatMap(s => s.say || []) : [];
  return ok && said.length <= TALKS && said.reduce((a, x) => a + x[1].length, 0) <= TALK;
}
