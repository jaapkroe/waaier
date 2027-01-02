// Make a workout out of blocks: one step, or a few, ridden once or more.
// And take it out, as a file for Zwift or a Garmin.
import { dial } from '../dial.js';
import { workoutFit } from '../engine/fit.js';
import { toZwo } from '../engine/workfile.js';
import { blocksOf, expand, fromMmss, length, load, loose, mmss, nextTime, typedTime, valid, zone } from '../engine/workout.js';
import { changeMe } from '../main.js';
import { myFtp, myLthr, myMaxHr } from '../session.js';
import { me, store } from '../store.js';
import { T, ZONES, btn, choice, fill, fmt, h, headed, info, named, note, saveFile, sheet } from '../ui.js';
import { ask } from '../words.js';
import { bars } from './graphs.js';

const KINDS = {
  warm: () => ({ n: 1, steps: [{ s: 600, p: [0.45, 0.75] }] }),
  block: () => ({ n: 1, steps: [{ s: 600, p: 0.75 }] }),
  interval: () => ({ n: 4, steps: [{ s: 180, p: 1.1 }, { s: 180, p: 0.5 }] }),
  cool: () => ({ n: 1, steps: [{ s: 300, p: [0.6, 0.4] }] }),
};
const isCool = b => b && b.n === 1 && b.steps.length === 1 && Array.isArray(b.steps[0].p) && b.steps[0].p[1] < b.steps[0].p[0];

const r4 = x => Math.round(x * 1e4) / 1e4;
const colour = p => ZONES[zone(Array.isArray(p) ? (p[0] + p[1]) / 2 : p, me.pzones)];

// workout: what to start from, or null. done(workout), or done(null) to
// delete it, when `old` says it is one's own already.
export function editor(workout, done, old = false) {
  let ftp = myFtp();
  const guess = !me.ftp; // a guess from level and weight: said so, and here to set
  const w = { name: workout?.name || T('Mijn training', 'My workout', 'Mein Training', 'Mon entraînement'),
    blocks: structuredClone(workout?.blocks || (workout ? blocksOf(workout.steps) : [KINDS.warm(), KINDS.interval(), KINDS.cool()])) };
  let open = workout ? -1 : 1;
  const before = JSON.stringify(w);
  const more = new WeakSet(); // the steps that show all there is to set
  let inWatts = store.get('watts') === true; // how power is shown and typed; kept as a share of FTP either way
  const power = p => (inWatts ? Math.round(p * ftp) + ' W' : fmt.pct(p));
  const share = p => (Array.isArray(p) ? `${power(p[0])} ${T('naar', 'to', 'bis', 'à')} ${power(p[1])}` : power(p));
  const free = st => (st.max ? T('alles wat je hebt', 'all you have', 'alles, was du hast', 'à fond') : T('vrij', 'free', 'frei', 'libre'));
  const top = h('div', { class: 'edit-top' });
  const list = h('ol', { class: 'blocks' });

  // Above: the whole workout, with the open block standing out. A tap on the
  // picture opens the block under it.
  function overview() {
    const steps = expand(w.blocks);
    const owner = w.blocks.flatMap((b, i) => Array(b.n * b.steps.length).fill(i));
    const all = { steps };
    const peak = Math.max(...steps.map(s => Math.max(...[s.p].flat())));
    const graph = bars(all, { hot: open >= 0 ? i => owner[i] === open : null });
    graph.addEventListener('click', e => {
      const r = graph.getBoundingClientRect();
      let t = ((e.clientX - r.left) / r.width) * length(all);
      const i = steps.findIndex(s => (t -= s.s) < 0);
      if (i >= 0) { open = owner[i]; render(); list.children[open]?.scrollIntoView({ block: 'nearest' }); }
    });
    const est = me.ftp ? '' : T(' (geschat)', ' (estimated)', ' (geschätzt)', ' (estimée)');
    fill(top, graph, h('p', { class: 'hint' }, T(`${fmt.time(length(all))}, ${load(all)} TSS, voor jou tot ${Math.round(peak * ftp)} W`,
      `${fmt.time(length(all))}, ${load(all)} TSS, up to ${Math.round(peak * ftp)} W for you`,
      `${fmt.time(length(all))}, ${load(all)} TSS, für dich bis ${Math.round(peak * ftp)} W`,
      `${fmt.time(length(all))}, ${load(all)} TSS, jusqu’à ${Math.round(peak * ftp)} W pour toi`) + est));
  }

  // The numbers of a step. After each change the block's name and the picture follow.
  function stepRow(b, st, j, changed) {
    const ramp = Array.isArray(st.p);
    // From a file: no target, ride free or all out. A tap gives it one.
    if (loose(st)) {
      return h('li', { class: 'edit-step' },
        dial({ label: T('Duur', 'Time', 'Dauer', 'Durée'), get: () => st.s, set: v => { st.s = v; changed(); }, lo: 5, hi: 14400, px: 12, next: nextTime,
          show: v => [mmss(v)], text: mmss, mask: typedTime, read: fromMmss }),
        h('p', { class: 'hint' }, st.max ? T('Alles wat je hebt, zonder doel.', 'All you have, without a target.',
          'Alles, was du hast, ohne Ziel.', 'À fond, sans cible.')
          : T('Vrij rijden, zonder doel. De trainer laat je los.', 'Ride free, without a target. The trainer lets go.',
            'Frei fahren, ohne Ziel. Der Trainer lässt dich los.', 'Rouler librement, sans cible. Le home-trainer te laisse faire.')),
        h('div', { class: 'row' }, btn(T('Geef een doel', 'Give it a target', 'Ziel setzen', 'Donner une cible'),
          () => { delete st.free; delete st.max; render(); }, { cls: 'quiet' }),
          b.steps.length > 1 && btn(T('Stap weg', 'Remove step', 'Schritt entfernen', 'Retirer l’étape'),
            () => { b.steps.splice(j, 1); render(); }, { ic: 'trash', bare: true, cls: 'quiet' })));
    }
    const extra = st.rpm || st.hr || st.lt || more.has(st);
    const watts = (label, get, set) => {
      const unit = inWatts ? ftp : 100;
      return dial({ label, get: () => get() * unit, set: v => { set(r4(v / unit)); changed(); }, lo: 0.2 * unit, hi: 3 * unit, step: inWatts ? 5 : 1,
        show: () => (inWatts ? [power(get()), fmt.pct(get())] : [fmt.pct(get()), Math.round(get() * ftp) + ' W']) });
    };
    const maybe = (key, v) => { if (v) st[key] = v; else delete st[key]; changed(); };
    return h('li', { class: 'edit-step' + (ramp ? ' ramp' : '') },
      dial({ label: T('Duur', 'Time', 'Dauer', 'Durée'), get: () => st.s, set: v => { st.s = v; changed(); }, lo: 5, hi: 14400, px: 12, next: nextTime,
        show: v => [mmss(v)], text: mmss, mask: typedTime, read: fromMmss }),
      ramp ? [0, 1].map(k => watts(k ? T('Tot', 'To', 'Bis', 'À') : T('Van', 'From', 'Von', 'De'), () => st.p[k], v => { st.p[k] = v; }))
        : watts(T('Vermogen', 'Power', 'Leistung', 'Puissance'), () => st.p, v => { st.p = v; }),
      extra && [
        dial({ label: T('Trappen', 'Cadence', 'Treten', 'Cadence'), get: () => st.rpm || 0, set: v => maybe('rpm', Math.round(v)), lo: 40, hi: 150, step: 5,
          px: 14, free: 90, show: v => (v ? [String(v), 'rpm'] : [T('vrij', 'any', 'frei', 'libre')]) }),
        dial({ label: T('Hartslag', 'Heart rate', 'Puls', 'FC'), get: () => Math.round((st.hr || st.lt || 0) * 100),
          set: v => maybe(st.lt ? 'lt' : 'hr', Math.round(v) / 100), lo: 50, hi: st.lt ? 110 : 100, free: 85,
          show: v => (v ? [T('tot ', 'to ', 'bis ', 'jusqu’à ') + v + '%', Math.round((v / 100) * (st.lt ? myLthr() : myMaxHr())) + ' bpm'] : [T('vrij', 'any',
            'frei', 'libre')]) }),
        // Of the maximum, or of the threshold heart rate.
        (st.hr || st.lt) && choice(T('Hartslag in % van', 'Heart rate as % of', 'Puls in % von', 'Fréquence cardiaque en % de'),
          [['hr', T('maximum', 'maximum', 'Maximum', 'maximum')], ['lt', T('drempel', 'threshold', 'Schwelle', 'seuil')]], st.lt ? 'lt' : 'hr', v => {
          const x = st.hr || st.lt;
          delete st.hr;
          delete st.lt;
          st[v] = v === 'hr' ? Math.min(1, x) : x;
          changed();
          render();
        })],
      h('div', { class: 'row' },
        extra ? btn(ramp ? T('Maak gelijkmatig', 'Make it steady', 'Gleichmäßig machen', 'Rendre constant') : T('Laat oplopen', 'Make it a ramp',
          'Ansteigen lassen', 'En faire une rampe'),
          () => { more.add(st); st.p = ramp ? r4((st.p[0] + st.p[1]) / 2) : [st.p, r4(Math.min(3, st.p + 0.2))]; render(); }, { cls: 'quiet' })
          : btn(T('Meer opties', 'More options', 'Mehr Optionen', 'Plus d’options'), () => { more.add(st); render(); }, { ic: 'plus', cls: 'quiet' }),
        b.steps.length > 1 && btn(T('Stap weg', 'Remove step', 'Schritt entfernen', 'Retirer l’étape'),
          () => { b.steps.splice(j, 1); render(); }, { ic: 'trash', bare: true, cls: 'quiet' })));
  }

  function blockRow(b, i) {
    const title = h('span', { class: 'grow' });
    const chip = h('i', { class: 'chip' });
    const name = () => {
      const line = s => (loose(s) ? `${mmss(s.s)} ${free(s)}` : T(`${mmss(s.s)} op ${share(s.p)}`, `${mmss(s.s)} at ${share(s.p)}`,
        `${mmss(s.s)} bei ${share(s.p)}`, `${mmss(s.s)} à ${share(s.p)}`));
      fill(title, h('b', {}, (b.n > 1 ? `${b.n} × ` : '') + line(b.steps[0])), b.steps.length > 1 && h('small', {}, T('en ', 'and ', 'und ', 'et ')
        + b.steps.slice(1).map(line).join(', ')));
      chip.style.background = colour(b.steps[0].p);
    };
    name();
    const changed = () => { name(); overview(); };
    const move = to => { w.blocks.splice(to, 0, ...w.blocks.splice(i, 1)); open = to; render(); };
    return h('li', { class: 'block' + (open === i ? ' open' : '') },
      h('button', { type: 'button', class: 'pick', 'aria-expanded': String(open === i),
        onclick: () => { open = open === i ? -1 : i; render(); } }, chip, title,
        h('em', {}, open === i ? T('Klaar', 'Done', 'Fertig', 'Terminé') : T('Wijzig', 'Change', 'Ändern', 'Modifier'))),
      open === i && h('div', { class: 'block-edit' },
        dial({ label: T('Herhaal', 'Repeat', 'Wiederholen', 'Répéter'),
          get: () => b.n, set: v => { b.n = Math.round(v); changed(); }, lo: 1, hi: 60, px: 14, show: v => [v + '×'] }),
        h('ol', { class: 'edit-steps' }, b.steps.map((s, j) => stepRow(b, s, j, changed))),
        h('div', { class: 'row' },
          b.steps.length < 10 && btn(T('Stap erbij', 'Add a step', 'Schritt hinzufügen', 'Ajouter une étape'),
            () => { b.steps.push({ s: 120, p: 0.55 }); render(); }, { ic: 'plus' }),
          i > 0 && btn(T('Eerder', 'Earlier', 'Früher', 'Plus tôt'), () => move(i - 1)),
          i < w.blocks.length - 1 && btn(T('Later', 'Later', 'Später', 'Plus tard'), () => move(i + 1)),
          btn(T('Kopie', 'Copy', 'Kopie', 'Copier'), () => { w.blocks.splice(i + 1, 0, structuredClone(b)); open = i + 1; render(); }),
          w.blocks.length > 1 && btn(T('Blok weg', 'Remove block', 'Block entfernen', 'Retirer le bloc'),
            () => { w.blocks.splice(i, 1); open = -1; render(); }, { cls: 'danger' }))));
  }

  const unit = h('div', { class: 'field' });
  const yours = h('p', { class: 'hint' });
  function render() {
    overview();
    yours.textContent = me.ftp ? T(`Dit zijn jouw watts, bij een FTP van ${ftp} W.`, `These are your watts, at an FTP of ${ftp} W.`,
      `Das sind deine Watt, bei einer FTP von ${ftp} W.`, `Ce sont tes watts, pour une FTP de ${ftp} W.`)
      : T(`Dit zijn jouw watts bij een geschatte FTP van ${ftp} W.`, `These are your watts at an estimated FTP of ${ftp} W.`,
        `Das sind deine Watt bei einer geschätzten FTP von ${ftp} W.`, `Ce sont tes watts pour une FTP estimée à ${ftp} W.`);
    fill(unit, named(T('Vermogen in', 'Power in', 'Leistung in', 'Puissance en'), info(T('Getallen invullen', 'Filling in numbers',
      'Werte eingeben', 'Saisir les valeurs'),
      T('Tik op een getal om het te typen, of veeg eroverheen. Tijd typ je zonder dubbele punt: 330 is 3:30.',
        'Tap a number to type it, or swipe across it. Type times without the colon: 330 is 3:30.',
        'Tippe auf einen Wert, um ihn einzugeben, oder wische darüber. Zeiten gibst du ohne Doppelpunkt ein: 330 ist 3:30.',
        'Touche une valeur pour la saisir, ou glisse dessus. Les temps se tapent sans deux-points : 330 donne 3:30.'),
      T('Wie meerijdt, krijgt hetzelfde deel van de eigen FTP.', 'Who rides along gets the same share of their own FTP.',
        'Wer mitfährt, bekommt denselben Anteil der eigenen FTP.', 'Ceux qui roulent avec toi ont la même part de leur propre FTP.'))),
      choice(T('Vermogen in', 'Power in', 'Leistung in', 'Puissance en'),
        [[false, '% FTP'], [true, 'watt']], inWatts, v => { inWatts = v; store.set('watts', v); render(); }));
    fill(list, w.blocks.map(blockRow));
  }

  // Before the cool-down, when there is one: that stays last.
  const add = kind => {
    const end = kind === 'warm' ? 0 : kind !== 'cool' && isCool(w.blocks.at(-1)) ? w.blocks.length - 1 : w.blocks.length;
    w.blocks.splice(end, 0, KINDS[kind]());
    open = end;
    render();
    list.children[open].scrollIntoView({ block: 'center' });
  };

  // What the editor holds now, as a file: its name, its words in this language.
  const toFile = kind => {
    const steps = expand(w.blocks);
    const name = w.name.trim() || T('Mijn training', 'My workout', 'Mein Training', 'Mon entraînement');
    const about = Array.isArray(workout?.about) ? T(...workout.about) : workout?.about || '';
    if (!valid({ steps })) { note(T('Te lang: een training heeft hooguit 300 stappen.', 'Too long: a workout has at most 300 steps.',
      'Zu lang: Ein Training hat höchstens 300 Schritte.', 'Trop long : un entraînement a 300 étapes au maximum.'), { kind: 'bad' }); return; }
    const file = name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') || 'indoor-tourist';
    saveFile(kind === 'zwo' ? new File([toZwo({ name, about, steps })], file + '.zwo', { type: 'application/xml' })
      : new File([workoutFit({ name, steps }, { allOut: T('Alles wat je hebt', 'All out',
        'Alles, was du hast', 'À fond') })], file + '.fit', { type: 'application/octet-stream' }));
  };

  sheet(old ? T('Training aanpassen', 'Edit workout', 'Training anpassen', 'Modifier l’entraînement') : T('Training maken', 'Make a workout',
    'Training erstellen', 'Créer un entraînement'), (_, close) => {
    const name = h('input', { class: 'text', value: w.name, maxlength: 40, 'aria-label': T('Naam', 'Name', 'Name', 'Nom'), oninput: () => { w.name = name.value; } });
    const save = () => {
      // A version of the FTP test stays one: its stairs say whether it still counts.
      const out = { name: w.name.trim() || T('Mijn training', 'My workout', 'Mein Training', 'Mon entraînement'), blocks: w.blocks, steps: expand(w.blocks),
        ...(workout?.about ? { about: workout.about } : {}), ...(workout?.test ? { test: true } : {}) };
      if (!valid(out)) { note(T('Te lang: een training heeft hooguit 300 stappen.', 'Too long: a workout has at most 300 steps.',
        'Zu lang: Ein Training hat höchstens 300 Schritte.', 'Trop long : un entraînement a 300 étapes au maximum.'), { kind: 'bad' }); return; }
      close();
      done(out);
    };
    render();
    return [
      h('label', { class: 'field' }, h('b', {}, T('Naam', 'Name', 'Name', 'Nom')), name),
      top, unit,
      list,
      yours,
      guess && h('div', { class: 'field' }, named(T('Je FTP', 'Your FTP', 'Deine FTP', 'Ta FTP'), ask('ftp')),
      dial({ label: T('Je FTP', 'Your FTP', 'Deine FTP', 'Ta FTP'), named: false, get: () => ftp, lo: 50, hi: 600, step: 5,
        show: v => [v + ' W', !me.ftp && T('geschat', 'estimated', 'geschätzt', 'estimée')], set: v => { ftp = Math.round(v); changeMe({ ftp }); render(); } })),
      h('div', { class: 'adds', role: 'group', 'aria-label': T('Toevoegen', 'Add', 'Hinzufügen', 'Ajouter') },
        [['warm', T('Warming-up', 'Warm-up', 'Aufwärmen', 'Échauff.')], ['block', T('Blok', 'Block', 'Block', 'Bloc')], ['interval',
          T('Interval', 'Intervals', 'Intervalle', 'Intervalles')],
        ['cool', T('Uitrijden', 'Cool-down', 'Ausfahren', 'Retour au calme')]].map(([k, text]) => btn(text, () => add(k), { ic: 'plus' }))),
      btn(T('Bewaar training', 'Save workout', 'Training speichern', 'Enregistrer l’entraînement'), save, { cls: 'go wide big' }),
      headed('h3', T('Bewaar als bestand', 'Save as a file', 'Als Datei speichern', 'Enregistrer en fichier'), info(T('Bewaar als bestand', 'Save as a file',
        'Als Datei speichern', 'Enregistrer en fichier'),
        T('Een .zwo lezen Zwift en intervals.icu. Een Garmin leest het FIT-bestand: zet het met een kabel in de map Garmin/NewFiles.',
          'Zwift and intervals.icu read a .zwo. A Garmin reads the FIT file: copy it with a cable into the folder Garmin/NewFiles.',
          'Eine .zwo lesen Zwift und intervals.icu. Ein Garmin liest die FIT-Datei: Kopiere sie per Kabel in den Ordner Garmin/NewFiles.',
          'Zwift et intervals.icu lisent un .zwo. Un Garmin lit le fichier FIT : copie-le par câble dans le dossier Garmin/NewFiles.'))),
      h('div', { class: 'row two' },
        btn('.zwo', () => toFile('zwo'), { ic: 'download', 'aria-label': T('Bewaar als .zwo', 'Save as .zwo', 'Als .zwo speichern', 'Enregistrer en .zwo') }),
        btn('FIT', () => toFile('fit'), { ic: 'download', 'aria-label': T('Bewaar als FIT', 'Save as FIT', 'Als FIT speichern', 'Enregistrer en FIT') })),
      old && btn(T('Verwijder training', 'Delete workout', 'Training löschen', 'Supprimer l’entraînement'),
        () => { if (confirm(T('Deze training verwijderen?', 'Delete this workout?',
          'Dieses Training löschen?', 'Supprimer cet entraînement ?'))) { close(); done(null); } }, { cls: 'wide danger' }),
    ];
  }, { ask: () => JSON.stringify(w) === before || confirm(T('Sluiten zonder te bewaren?', 'Close without saving?',
    'Schließen, ohne zu speichern?', 'Fermer sans enregistrer ?')) });
}
