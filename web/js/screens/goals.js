// The goals on the ride (session.js, goals): the sheet to choose them, and
// their graph in the box over the profile.
import { asked, held, rode } from '../engine/goals.js';
import { Trace, length, loose, zone } from '../engine/workout.js';
import { myFtp } from '../session.js';
import { T, choice, fmt, h, sheet, stepper } from '../ui.js';
import { ask } from '../words.js';
import { me } from '../store.js';
import { GoalGraph } from './graphs.js';

const NAME = { w: () => T('Vermogen', 'Power', 'Leistung', 'Puissance'), rpm: () => T('Trapfrequentie', 'Cadence', 'Trittfrequenz', 'Cadence'),
  hr: () => T('Hartslag', 'Heart rate', 'Puls', 'Fréquence cardiaque') };
const kindOf = g => (g?.k === 'lt' ? 'hr' : g?.k || '');
const beats = (s, g) => s.beats({ [g.k]: g.x });

// What I ride now, over 10 s, to 5 W: a goal of watts begins there.
export function wattsNow(s) {
  const last = s.rec.samples.slice(-10).map(x => x[1]).filter(x => x > 20);
  return Math.round((last.reduce((a, x) => a + x, 0) / last.length || myFtp() * 0.65) / 5) * 5;
}
// The goals in a few words: 200 W · 90 rpm.
export const goalsText = s => s.goals.map(g => (g.k === 'w' ? `${g.x} W` : g.k === 'rpm' ? `${g.x} rpm` : T(`tot ${beats(s, g)} bpm`, `up to ${beats(s, g)} bpm`,
  `bis ${beats(s, g)} bpm`, `jusqu’à ${beats(s, g)} bpm`))).join(' · ');

// A main goal, in a workout its watts, and one more. A ceiling of the heart
// rate is a share of one's maximum (hr), or of one's threshold heart rate
// (lt), which may go a little over it. then: after a change.
const START = { w: wattsNow, rpm: () => 90, hr: () => 0.85 };
const ends = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const goalSheet = (s, then) => sheet(T('Doelen', 'Goals', 'Ziele', 'Objectifs'), draw => {
  // Alone it is so at once, in a group's workout when the room says it.
  const put = (i, k, x) => { s.setGoal(i, k, x); draw(); then(); };
  const all = s.workout && !s.solo, own = s.workout?.steps.some(x => x.rpm || x.hr || x.lt);
  const goal = i => {
    const name = i ? T('Tweede doel', 'Second goal', 'Zweites Ziel', 'Deuxième objectif') : T('Hoofddoel', 'Main goal', 'Hauptziel', 'Objectif principal'),
      g = s.goals[i], k = kindOf(g);
    if (s.workout && !i) return h('div', { class: 'field' }, h('span', {}, h('b', {}, name), h('small', {},
      T('Het vermogen van de training', 'The workout’s power', 'Die Leistung des Trainings', 'La puissance de l’entraînement'))));
    const offered = Object.keys(NAME).filter(x => x !== kindOf(s.goals[1 - i]));
    const none = i && own ? T('Van de stap', 'The step’s', 'Vom Schritt', 'De l’étape') : T('Geen', 'None', 'Ohne', 'Aucun');
    const pick = h('div', { class: 'field tall' }, h('b', {}, name),
      choice(name, [['', none], ...offered.map(x => [x, NAME[x]()])], k, x => (x ? put(i, x, START[x](s)) : put(i))));
    if (!g) return pick;
    const says = [k === 'rpm' && all && T('Voor iedereen gelijk.', 'The same for everyone.', 'Für alle gleich.', 'Le même pour tous.'),
      k === 'hr' && all && (g.k === 'lt' ? T('Van ieders eigen drempelhartslag.', 'Of each rider’s own threshold heart rate.',
        'Vom eigenen Schwellenpuls jedes Fahrers.', 'De la fréquence cardiaque au seuil de chacun.')
        : T('Van ieders eigen maximum.', 'Of each rider’s own maximum.', 'Vom eigenen Maximum jedes Fahrers.', 'Du maximum de chacun.')),
      k === 'hr' && !all && (g.k === 'lt' ? T('Van je drempelhartslag.', 'Of your threshold heart rate.',
        'Von deinem Schwellenpuls.', 'De ta fréquence cardiaque au seuil.') : T('Van je maximum.', 'Of your maximum.', 'Von deinem Maximum.', 'De ton maximum.')),
      k === 'hr' && s.goals[0].k === 'w' && T('Wie erboven komt, krijgt vanzelf minder watt.', 'Above it, the watts ease off by themselves.',
        'Wer darüber kommt, bekommt von selbst weniger Watt.', 'Au-dessus, les watts baissent d’eux-mêmes.')].filter(Boolean).join(' ');
    const [text, by] = k === 'hr' ? [all ? fmt.pct(g.x) : `${fmt.pct(g.x)} · ${beats(s, g)}`, x => ends(Math.round((g.x + x * 0.05) * 100) / 100, 0.6, g.k === 'lt' ? 1.1 : 1)]
      : k === 'rpm' ? [`${g.x} rpm`, x => ends(g.x + x * 5, 60, 120)] : [`${g.x} W`, x => ends(g.x + x * 5, 50, 1000)];
    return [pick, h('div', { class: 'field' }, h('span', {}, h('b', {}, k === 'hr' ? T('Hartslag hooguit', 'Heart rate at most',
      'Puls höchstens', 'Fréquence cardiaque maximale') : NAME[k](),
      k !== 'w' && ask(k === 'rpm' ? 'cadence' : g.k === 'lt' ? 'lthr' : 'heart')), says && h('small', {}, says)), stepper(NAME[k](), text, x => put(i, g.k, by(x)))),
    k === 'hr' && h('div', { class: 'field' }, h('b', {}, T('Hartslag in % van', 'Heart rate as % of', 'Puls in % von', 'Fréquence cardiaque en % de')),
      choice(T('Hartslag in % van', 'Heart rate as % of', 'Puls in % von', 'Fréquence cardiaque en % de'),
        [['hr', T('maximum', 'maximum', 'Maximum', 'maximum')], ['lt', T('drempel', 'threshold', 'Schwelle', 'seuil')]], g.k,
        v => put(i, v, Math.min(v === 'lt' ? 1.1 : 1, g.x))))];
  };
  return [goal(0), s.goals.length > 0 && goal(1)];
}, { live: () => JSON.stringify(s.goals) });

// The graph: in a workout from its beginning to its end, its watts and the
// second goal, or its steps' own; outside one the last LATELY s and what
// comes, with my goals from when they were set. tick: once a second.
const LATELY = 480, SPAN = 600; // s
const mean = p => (Array.isArray(p) ? (p[0] + p[1]) / 2 : p);
const COLUMN = { w: 1, rpm: 2, hr: 3 }; // of a sample (recorder.js)
export class GoalPlot {
  constructor(s) {
    this.s = s;
    this.graph = new GoalGraph();
    this.head = h('i', { class: 'playhead' });
    this.el = h('div', { class: 'graph-box' }, this.graph.el, this.head);
    // By the workout's clock: my power as a share of the plan, my cadence, my heart rate.
    this.traces = { w: new Trace(), rpm: new Trace(), hr: new Trace() };
    this.sets = [{ k: '', list: [] }, { k: '', list: [] }]; // what each goal of mine asked from which second on
    this.drawn = '';
  }

  // A second ridden: watts, cadence and heart rate as sampled, against the target t of now (session.js).
  // On target is on the plan, whatever the level; without a target, of FTP.
  add([, w, rpm, hr], t) {
    if (!t.at || t.at.done || !this.s.clock.run) return;
    if (t.watts || loose(t.at.step)) this.traces.w.add(this.s.elapsed, t.watts ? (w / t.watts) * t.at.p : w / this.s.ride.ftp);
    for (const [k, x] of [['rpm', rpm], ['hr', hr]]) if (x > 0) this.traces[k].add(this.s.elapsed, x);
  }

  // sec: the seconds ridden.
  update(sec, t) {
    const { s, sets } = this;
    if (s.workout) this.head.style.left = `${Math.min(100, (s.elapsed / length(s.workout)) * 100)}%`;
    else sets.forEach((o, i) => { // each goal as it is set: another kind from now on, or another number of the same
      const g = s.goals[i], k = kindOf(g), x = !g ? 0 : k === 'hr' ? beats(s, g) : g.x;
      if (k !== o.k) Object.assign(o, { k, list: k ? [[sec, x]] : [] });
      else if (k && o.list.at(-1)[1] !== x) o.list.push([sec, x]);
    });
    const key = JSON.stringify([sec, s.goals, t.hr]);
    if (key === this.drawn || !this.el.offsetHeight) return;
    this.drawn = key;
    if (s.workout) {
      const w = s.workout, own = kindOf(s.goals[1]), k = own || (w.steps.some(x => x.rpm) ? 'rpm' : w.steps.some(x => x.hr || x.lt) ? 'hr' : '');
      const of = own ? () => t[k] : x => (k === 'rpm' ? x.rpm : s.beats(x));
      // Riding free is grey, as in the lists: no target.
      this.graph.draw(0, length(w), [{ k: 'w', ask: asked(w, x => x.p), runs: this.traces.w.runs(),
        zones: w.steps.filter(x => x.p).map(x => (x.free ? 1 : zone(mean(x.p), me.pzones))) },
        k && { k, ask: asked(w, of), runs: this.traces[k].runs() }]);
      return;
    }
    const from = Math.max(0, sec - LATELY), to = from + SPAN;
    this.graph.draw(from, to, sets.filter(o => o.k).map(({ k, list }) => {
      const ask = held(list, to).filter(x => x[1] > from);
      return { k, ask, runs: rode(s.rec.samples, COLUMN[k], from, { zero: k === 'w' }), zones: k === 'w' && ask.map(([, , x]) => zone(x / s.ride.ftp, me.pzones)) };
    }));
    this.head.style.left = `${((sec - from) / SPAN) * 100}%`;
  }
}
