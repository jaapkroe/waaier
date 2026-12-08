// Make a workout: a list of steps.
import { length } from '../engine/workout.js';
import { T, btn, fmt, h, sheet, stepper } from '../ui.js';
import { bars } from './graphs.js';

const START = [{ s: 600, p: 0.6 }, { s: 300, p: 0.9 }, { s: 180, p: 0.55 }];

// done(workout), or done(null) to delete it.
export function editor(workout, done, old = false) {
  const w = structuredClone(workout ? { name: Array.isArray(workout.name) ? workout.name[0] : workout.name, steps: workout.steps } : { name: T('Mijn training', 'My workout'), steps: START });
  sheet(T('Training maken', 'Make a workout'), (draw, close) => {
    const name = h('input', { class: 'text', value: w.name, maxlength: 40, 'aria-label': T('Naam', 'Name'), oninput: () => { w.name = name.value; } });
    const last = w.steps.slice(-2);
    return [
      h('label', { class: 'field' }, h('b', {}, T('Naam', 'Name')), name),
      bars(w), h('p', { class: 'hint' }, T(`Samen ${fmt.time(length(w))}. De percentages zijn van ieders eigen FTP.`, `${fmt.time(length(w))} in all. The percentages are of each rider’s own FTP.`)),
      h('ol', { class: 'steps' }, w.steps.map((s, i) => h('li', {},
        stepper(T('Duur', 'Duration'), fmt.time(s.s), x => { const by = s.s + x * 15 < 120 ? 15 : s.s < 600 ? 30 : 60; s.s = Math.min(7200, Math.max(15, s.s + x * by)); draw(); }, { small: true }),
        Array.isArray(s.p) ? h('span', { class: 'ramp' }, `${fmt.pct(s.p[0])} ${T('naar', 'to')} ${fmt.pct(s.p[1])}`) : stepper(T('Vermogen', 'Power'), fmt.pct(s.p), x => { s.p = Math.min(2, Math.max(0.3, Math.round(s.p * 20 + x) / 20)); draw(); }, { small: true }),
        stepper(T('Trapfrequentie', 'Cadence'), s.rpm ? s.rpm + ' rpm' : T('rpm vrij', 'any rpm'), x => { const v = (s.rpm || 85) + x * 5; if (v < 50 || v > 130) delete s.rpm; else s.rpm = v; draw(); }, { small: true }),
        btn(T('Stap weghalen', 'Remove step'), () => { if (w.steps.length > 1) w.steps.splice(i, 1); draw(); }, { ic: 'close', bare: true, cls: 'quiet' })))),
      h('div', { class: 'row' }, btn(T('Stap erbij', 'Add a step'), () => { w.steps.push({ s: 300, p: 0.7 }); draw(); }, { ic: 'plus' }),
        w.steps.length > 1 && btn(T('Herhaal de laatste twee', 'Repeat the last two'), () => { w.steps.push(...structuredClone(last)); draw(); })),
      btn(T('Bewaar training', 'Save workout'), () => { w.name = w.name.trim() || T('Mijn training', 'My workout'); close(); done(w); }, { cls: 'go wide' }),
      old && btn(T('Verwijder training', 'Delete workout'), () => { close(); done(null); }, { cls: 'wide danger' }),
    ];
  });
}
