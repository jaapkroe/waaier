// What the coach's screen has beside the numbers of now (coach.js): each
// rider's graphs, all their numbers side by side and the intervals of each,
// from what this device kept of the ride (engine/team.js). The same after the
// ride, in the group's overview. Facts, for the coach to judge: no advice.
import { zoneOf } from '../engine/workout.js';
import { T, ZONES, choice, fill, fmt, h, headed, icon, info } from '../ui.js';
import { svg } from './graphs.js';

// ---------- the graphs ----------

const TOP = 1.3; // of the FTP, the least height of a graph of the power
const BEATS = 20; // bpm a graph of the heart spans at least

// The power of slices (Team's), a bar each in its zone's colour, with the target as a line over them and a dashed one at the FTP. top: of the FTP.
function powerPlot(parts, ftp, top, cls = '') {
  const n = parts.length, y = w => (100 - Math.min(100, (w / ftp / top) * 100)).toFixed(1);
  const aim = parts.map((p, i) => (p.aim > 0 ? `${parts[i - 1]?.aim > 0 ? 'L' : 'M'}${i} ${y(p.aim)}H${i + 1}` : '')).join('');
  return svg('svg', { class: 'graph power ' + cls, viewBox: `0 0 ${n} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    ...parts.flatMap((p, i) => (p.w === null ? [] : [svg('rect', { x: i, y: y(p.w), width: 1.02, height: (100 - y(p.w)).toFixed(1), style: `fill: ${ZONES[zoneOf(p.w, ftp)]}` })])),
    svg('line', { x1: 0, x2: n, y1: y(ftp), y2: y(ftp), class: 'ftp' }), svg('path', { class: 'aim-line', d: aim }));
}
const linePlot = (parts, k, [lo, hi], cls) => svg('svg', { class: `graph trace ${cls}`, viewBox: `0 0 ${parts.length} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
  svg('path', { d: parts.map((p, i) => (p[k] === null ? '' : `${parts[i - 1]?.[k] == null
    ? 'M' : 'L'}${i + 0.5} ${(96 - ((p[k] - lo) / (hi - lo)) * 92).toFixed(1)}l0 0`)).join('') }));

// The last five minutes of a rider's power, small, for their row.
export const trace = (team, x) => powerPlot(team.slices(x.id, 300, 60), x.ftp || 200, TOP + 0.2, 'mini');

const SPANS = () => [[300, '5 min'], [1200, '20 min'], [0, T('Hele rit', 'Whole ride', 'Ganze Fahrt', 'Toute la sortie')]];

// Everyone's graphs, the same seconds and the same heights for all, so that one can be held beside another. A tap or the pointer
// on one shows that moment of all of them. span: the seconds shown, or picked here. → {el, update(riders)}
export function graphs(team, { span = 0, pick = true, hue }) {
  let at = null, drawn = '', cards = new Map();
  const list = h('div', { class: 'tm-graphs' }), spans = h('div', { class: 'thirds' });
  const pickSpan = () => pick && fill(spans, choice(T('Hoeveel van de rit', 'How much of the ride', 'Wie viel der Fahrt', 'Quelle part de la sortie'), SPANS(), span,
    x => { span = x; at = null; pickSpan(); again(); }));
  let riders = [];
  const moment = (e, box) => {
    const r = box.getBoundingClientRect(), f = (e.clientX - r.left) / r.width;
    at = f >= 0 && f < 1 ? f : null;
    read();
  };
  const say = (x, p) => (!p || p.w === null ? '–' : [`${Math.round(p.w)} W`, fmt.pct(p.w / (x.ftp || 200)), p.aim > 0 && T(`doel ${Math.round(p.aim)}`,
    `target ${Math.round(p.aim)}`,
    `Ziel ${Math.round(p.aim)}`, `cible ${Math.round(p.aim)}`), p.hr && `♡ ${Math.round(p.hr)}`, p.rpm && `${Math.round(p.rpm)} rpm`].filter(Boolean).join(' · '));
  const read = () => {
    for (const [id, c] of cards) {
      const i = at === null ? -1 : Math.floor(at * c.parts.length), p = c.parts[i], x = riders.find(y => y.id === id);
      for (const e of c.box.querySelectorAll('.cursor')) { e.hidden = i < 0; e.style.left = `${((i + 0.5) / c.parts.length) * 100}%`; }
      const n = i < 0 && x && team.numbers(id, x);
      c.read.textContent = i >= 0 ? `${fmt.time(p.t)}: ${say(x, p)}` : n ? [T(`gem. ${n.power} W`, `avg ${n.power} W`, `Ø ${n.power} W`, `moy. ${n.power} W`),
        `NP ${n.np} W`, n.hr > 0 && `♡ ${n.hr}`, n.cadence > 0 && `${n.cadence} rpm`].filter(Boolean).join(' · ') : '–';
    }
  };
  function build() {
    cards = new Map();
    fill(list, riders.map(x => {
      const c = { parts: [] };
      const area = kind => h('div', { class: 'area ' + kind }, c[kind] = h('div'), h('i', { class: 'cursor', hidden: true }));
      c.box = h('div', { class: 'tm-plots', onpointerdown: e => moment(e, c.box), onpointermove: e => { if (e.pointerType === 'mouse' || e.buttons) moment(e, c.box); },
        onpointerleave: e => { if (e.pointerType === 'mouse') { at = null; read(); } } }, area('power'), area('heart'));
      c.read = h('span', { class: 'readout' });
      cards.set(x.id, c);
      return h('section', { class: 'tm-graph', style: { '--c': hue.get(x.id) } }, h('div', { class: 'tm-top' }, h('b', {}, x.name), c.read), c.box,
        h('div', { class: 'tm-time', 'aria-hidden': 'true' }, c.from = h('span'), c.beats = h('span'), c.to = h('span')));
    }));
  }
  function again() {
    const key = riders.map(x => x.id + x.name).join();
    if (key !== drawn) { drawn = key; build(); }
    const all = riders.map(x => [x, team.slices(x.id, span)]), top = Math.max(TOP, ...all.flatMap(([x, ps]) => ps.map(p => Math.max(p.w, p.aim) / (x.ftp || 200))));
    const hearts = all.flatMap(([, ps]) => ps.map(p => p.hr)).filter(Boolean), mid = hearts.length ? (Math.min(...hearts) + Math.max(...hearts)) / 2 : 0;
    const beats = [Math.min(mid - BEATS / 2, ...hearts), Math.max(mid + BEATS / 2, ...hearts)];
    for (const [x, ps] of all) {
      const c = cards.get(x.id), has = ps.some(p => p.hr);
      c.parts = ps;
      fill(c.power, powerPlot(ps, x.ftp || 200, top));
      fill(c.heart, has && linePlot(ps, 'hr', beats, 'heart'));
      c.heart.parentNode.hidden = !has;
      const own = ps.map(p => p.hr).filter(Boolean), first = span ? Math.max(0, team.secs - span) : 0;
      c.from.textContent = fmt.time(first);
      c.to.textContent = fmt.time(first + (span || team.secs));
      c.beats.textContent = has ? `♡ ${Math.round(Math.min(...own))}–${Math.round(Math.max(...own))}` : '';
    }
    read();
  }
  pickSpan();
  return { el: h('div', { class: 'tm' }, pick && spans, list, h('p', { class: 'hint' }, T(
    'De balken zijn het vermogen in de kleur van zijn zone, de lijn erover het doel, de streepjes de FTP; eronder de hartslag. Bij iedereen even hoog voor hetzelfde % van de FTP. '
      + 'Tik op een moment om het van iedereen te lezen.',
    'The bars are the power in its zone’s colour, the line over them the target, the dashes the FTP; under it the heart rate. As high for everyone at the same % of FTP. '
      + 'Tap a moment to read it of everyone.',
    'Die Balken sind die Leistung in der Farbe ihrer Zone, die Linie darüber das Ziel, die Striche die FTP; darunter der Puls. Bei gleichem Anteil der FTP sind sie bei allen '
      + 'gleich hoch. Tippe auf einen Moment, um ihn von allen zu lesen.',
    'Les barres sont la puissance, dans la couleur de sa zone, la ligne au-dessus la cible, les tirets la FTP ; dessous, la fréquence cardiaque. Même hauteur pour tous au même '
      + '% de FTP. Touche un moment pour le lire chez chacun.'))),
  update(now) { riders = now; again(); } };
}

// ---------- the numbers ----------

const plain = (x, unit = '') => (x > 0 ? `${x}${unit}` : '–');
const signed = (x, unit) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x)}${unit}`;
// Each column: its head, what it is, its value to sort by, and as it reads. Of Team's numbers, n, and the rider, x.
const COLUMNS = () => [
  [T('tijd', 'time', 'Zeit', 'temps'), T('Hoe lang iemand rijdt, zolang dit scherm het hoorde.', 'How long someone rides, as far as this screen heard it.',
    'Wie lange jemand fährt, soweit dieser Bildschirm es hörte.', 'Le temps roulé, pour autant que cet écran l’ait entendu.'), n => n.secs, n => fmt.time(n.secs)],
  [T('gem. W', 'avg W', 'Ø W', 'W moy.'), T('Het gemiddelde vermogen.', 'The average power.', 'Die mittlere Leistung.',
    'La puissance moyenne.'), n => n.power, n => plain(n.power)],
  ['NP', T('Genormaliseerd vermogen: pieken tellen zwaarder, zoals de benen het voelen.', 'Normalised power: peaks count for more, as the legs feel it.',
    'Normalisierte Leistung: Spitzen zählen stärker, so wie die Beine es spüren.', 'Puissance normalisée : les pics comptent davantage, comme les jambes le sentent.'),
  n => n.np, n => plain(n.np)],
  ['IF', T('De NP als deel van de eigen FTP: 0,70 is rustig, 1,00 is een uur voluit.', 'The NP as a share of their own FTP: 0.70 is easy, 1.00 is an hour all out.',
    'Die NP als Anteil der eigenen FTP: 0,70 ist locker, 1,00 ist eine Stunde voll.', 'La NP en part de sa propre FTP : 0,70 est facile, 1,00 une heure à fond.'),
  n => n.if, n => (n.if > 0 ? fmt.num(n.if, 2) : '–')],
  ['TSS', T('De belasting tot nu toe: een uur op FTP is 100.', 'The load so far: an hour at FTP is 100.', 'Die Belastung bisher: Eine Stunde auf FTP ist 100.',
    'La charge jusqu’ici : une heure à la FTP vaut 100.'), n => n.tss, n => plain(n.tss)],
  [T('op doel', 'on target', 'auf Ziel', 'dans la cible'), T('Van de tijd met een doel het deel binnen 5% ervan (minstens 8 W), over 3 seconden.',
    'Of the time with a target, the share within 5% of it (at least 8 W), over 3 seconds.',
      'Von der Zeit mit Ziel der Anteil innerhalb von 5% davon (mindestens 8 W), über 3 Sekunden.',
    'Du temps avec une cible, la part à 5% près (au moins 8 W), sur 3 secondes.'), n => (n.aimed ? n.on / n.aimed : -1), n => (n.aimed ? fmt.pct(n.on / n.aimed) : '–')],
  [T('♡ gem.', '♡ avg', '♡ Ø', '♡ moy.'), T('De gemiddelde hartslag.', 'The average heart rate.', 'Der mittlere Puls.',
    'La fréquence cardiaque moyenne.'), n => n.hr, n => plain(n.hr)],
  [T('♡ hoogste', '♡ highest', '♡ höchster', '♡ max.'), T('De hoogste hartslag in deze rit, en welk deel van het opgegeven maximum dat is.',
    'The highest heart rate in this ride, and what share of the maximum they gave that is.', 'Der höchste Puls dieser Fahrt und sein Anteil am angegebenen Maximum.',
    'La fréquence la plus haute de cette sortie, et sa part du maximum indiqué.'), n => n.top, (n, x) => (n.top > 0 ? n.top + (x.maxhr > 0
      ? ` · ${fmt.pct(n.top / x.maxhr)}` : '') : '–')],
  [T('drift', 'drift', 'Drift', 'dérive'),
    T('Hoeveel meer hartslag dezelfde watts kosten in de tweede helft dan in de eerste, vanaf 20 minuten. Boven 5% raakt iemand vermoeid, of drinkt te weinig.',
    'How much more heart rate the same watts cost in the second half than in the first, from 20 minutes on. Over 5%, someone tires or drinks too little.',
    'Wie viel mehr Puls dieselben Watt in der zweiten Hälfte kosten als in der ersten, ab 20 Minuten. Über 5% ermüdet jemand oder trinkt zu wenig.',
    'Combien de pulsations en plus coûtent les mêmes watts dans la seconde moitié, à partir de 20 minutes. Au-delà de 5%, on fatigue ou on boit trop peu.'),
  n => n.drift ?? -1, n => (n.drift == null ? '–' : signed(Math.round(n.drift * 100), '%'))],
  ['rpm', T('De gemiddelde trapfrequentie, zolang iemand trapt.', 'The average cadence, while pedalling.', 'Die mittlere Trittfrequenz, solange jemand tritt.',
    'La cadence moyenne, en pédalant.'), n => n.cadence, n => plain(n.cadence)],
  ['1 min', T('Het beste gemiddelde over een minuut in deze rit, in watt.', 'The best average over a minute in this ride, in watts.',
    'Der beste Durchschnitt über eine Minute in dieser Fahrt, in Watt.', 'La meilleure moyenne sur une minute de cette sortie, en watts.'), n => n.best60, n => plain(n.best60)],
  ['5 min', T('Het beste gemiddelde over vijf minuten.', 'The best average over five minutes.', 'Der beste Durchschnitt über fünf Minuten.',
    'La meilleure moyenne sur cinq minutes.'),
    n => n.best300, n => plain(n.best300)],
  ['20 min', T('Het beste gemiddelde over twintig minuten.', 'The best average over twenty minutes.', 'Der beste Durchschnitt über zwanzig Minuten.',
    'La meilleure moyenne sur vingt minutes.'), n => n.best1200, n => plain(n.best1200)],
  ['kJ', T('De arbeid: ongeveer zoveel kilocalorieën kost het ook.', 'The work: it costs about as many kilocalories.', 'Die Arbeit: Etwa so viele Kilokalorien kostet sie auch.',
    'Le travail : il coûte à peu près autant de kilocalories.'), n => n.kj, n => plain(n.kj)],
];

// Of one rider, each number with its name under it. → {el, update(rider)}
export function facts(numbers) {
  const all = COLUMNS(), cells = all.map(() => h('strong'));
  return { el: h('div', { class: 'stats tm-facts' }, all.map(([name], i) => h('div', { class: 'stat' }, cells[i], h('span', {}, name)))),
    update(x) { const n = numbers(x); all.forEach(([, , , text], i) => { cells[i].textContent = n ? text(n, x) : '–'; }); } };
}

// The same as columns for a spreadsheet (group.js, csv), with each interval's watts, target and heart rate after them. team: Team, w: the
// workout's intervals. Only what the group's own overview has not.
export function columns(team, reps) {
  const of = f => x => { const n = team.numbers(x.id, x); return n ? f(n) : null; }, rep = (i, k) => x => team.reps(x.id, reps)[i]?.[k] || null;
  const best = T('Beste', 'Best', 'Beste', 'Meilleure');
  return [['IF', of(n => n.if && n.if.toFixed(2))], ['TSS', of(n => n.tss)], ['kJ', of(n => n.kj)], ['rpm', of(n => n.cadence)],
    [`${best} 1 min (W)`, of(n => n.best60)], [`${best} 5 min (W)`, of(n => n.best300)], [`${best} 20 min (W)`, of(n => n.best1200)],
    [T('Hoogste hartslag', 'Highest heart rate', 'Höchster Puls', 'FC la plus haute'), of(n => n.top)],
    [T('Drift hartslag (%)', 'Heart rate drift (%)', 'Pulsdrift (%)', 'Dérive FC (%)'), of(n => n.drift && Math.round(n.drift * 100))],
    ...reps.flatMap((_, i) => { const name = T(`Interval ${i + 1}`, `Interval ${i + 1}`, `Intervall ${i + 1}`, `Intervalle ${i + 1}`);
      return [[`${name} (W)`, rep(i, 'watts')], [`${name} ${T('doel', 'target', 'Ziel', 'cible')} (W)`, rep(i, 'aim')],
        [`${name} ${T('hartslag', 'heart rate', 'Puls', 'FC')}`, rep(i, 'hr')]]; })];
}

// All of it in a table, a rider a row, sorted by a tap on a column's head, and under them the mean of the group. open: for who taps a name.
// numbers: of a rider, Team's or those of after the ride. → {el, update(riders)}
function numbersTable(numbers, { hue, open, done }) {
  const all = COLUMNS(), body = h('tbody'), heads = [];
  let by = -1, down = true, drawn = '', rows = new Map(), order = '', since = 0, riders = [];
  const head = h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, T('Renner', 'Rider', 'Fahrer', 'Cycliste')), all.map(([name], i) => {
    const b = h('button', { type: 'button', onclick: () => { [by, down] = by === i ? (down ? [i, false] : [-1, true]) : [i, true]; since = 0; update(riders); } },
      name, h('i', { 'aria-hidden': 'true' }));
    return heads[i] = h('th', { scope: 'col' }, b);
  })));
  const update = now => {
    riders = now;
    const key = riders.map(x => x.id + x.name).join();
    if (key !== drawn) {
      drawn = key;
      order = '';
      rows = new Map(riders.map(x => {
        const cells = all.map(() => h('td')), name = open ? h('button', { type: 'button', onclick: () => open(x) }, x.name) : x.name;
        return [x.id, { cells, el: h('tr', { style: { '--c': hue.get(x.id) } }, h('th', { scope: 'row' }, name), cells) }];
      }));
      const cells = all.map(() => h('td'));
      rows.set('', { cells, el: h('tr', { class: 'mean' }, h('th', { scope: 'row' }, T('Gemiddeld', 'Average', 'Schnitt', 'Moyenne')), cells) });
      fill(body, [...rows.values()].map(r => r.el));
    }
    const got = riders.map(x => [x, numbers(x)]), put = (e, text) => { if (e.textContent !== text) e.textContent = text; };
    for (const [x, n] of got) all.forEach(([, , , text], i) => put(rows.get(x.id).cells[i], n ? text(n, x) : '–'));
    // The mean of who has the number: of the FTP's share, the load and the like too.
    const have = got.map(([, n]) => n).filter(Boolean), keys = new Set(have.flatMap(n => Object.keys(n)));
    const mean = Object.fromEntries([...keys].map(k => { const v = have.map(n => n[k]).filter(y => typeof y === 'number' && (y > 0 || k === 'drift' || k === 'on'));
      const m = v.length ? v.reduce((a, b) => a + b, 0) / v.length : k === 'drift' ? null : 0; return [k, m === null || ['if', 'drift',
        'share'].includes(k) ? m : Math.round(m)]; }));
    all.forEach(([, , , text], i) => put(rows.get('').cells[i], have.length ? text(mean, {}) : '–'));
    heads.forEach((e, i) => e.setAttribute('aria-sort', i !== by ? 'none' : down ? 'descending' : 'ascending'));
    // In a new order every few seconds at most: under a finger nothing may jump all the time.
    if (performance.now() - since < 5000) return;
    since = performance.now();
    const value = ([, n]) => (n && by >= 0 ? all[by][2](n) : -Infinity);
    const ids = (by < 0 ? got : [...got].sort((a, b) => (value(b) - value(a)) * (down ? 1 : -1))).map(([x]) => x.id);
    if (ids.join() !== order) { order = ids.join(); body.append(...[...ids, ''].map(id => rows.get(id).el)); }
  };
  const el = h('div', { class: 'tm' },
    headed('h3', done ? T('De hele rit', 'The whole ride', 'Die ganze Fahrt', 'Toute la sortie') : T('De hele rit tot nu toe', 'The whole ride so far',
      'Die ganze Fahrt bisher', 'Toute la sortie jusqu’ici'),
      info(T('De getallen', 'The numbers', 'Die Werte', 'Les chiffres'), ...all.map(([name, what]) => `${name}: ${what}`))),
    h('div', { class: 'tm-scroll', tabindex: 0, role: 'region', 'aria-label': T('De getallen van iedereen', 'Everyone’s numbers', 'Die Werte aller', 'Les chiffres de tous') },
      h('table', { class: 'tm-table' }, head, body)));
  return { el, update };
}

// ---------- the intervals ----------

// Every interval of the workout, a rider a row: the watts, and how far off the target; in its colour, and with a sign. w, reps: the
// workout and its intervals (workout.js). now(): which one runs, from 0, or -1. → {el, update(riders)}
function repsTable(team, w, reps, { hue, open, now = () => -1 }) {
  const body = h('tbody'), heads = reps.map(([a, b], i) => h('th', { scope: 'col' }, h('b', {}, i + 1),
    h('small', {}, fmt.time(w.steps.slice(a, b).reduce((s, x) => s + x.s, 0)))));
  let drawn = '';
  const rows = new Map();
  const update = riders => {
    const key = riders.map(x => x.id + x.name).join();
    if (key !== drawn) {
      drawn = key;
      rows.clear();
      for (const x of riders) {
        const cells = reps.map(() => h('td')), hit = h('td');
        rows.set(x.id, { cells, hit, el: h('tr', { style: { '--c': hue.get(x.id) } }, h('th', { scope: 'row' }, open ? h('button', { type: 'button',
          onclick: () => open(x) }, x.name) : x.name),
          hit, cells) });
      }
      fill(body, [...rows.values()].map(r => r.el));
    }
    const on = now();
    heads.forEach((e, i) => e.classList.toggle('now', i === on));
    for (const x of riders) {
      const list = team.reps(x.id, reps), r = rows.get(x.id), judged = list.filter((y, i) => y?.aim && i !== on);
      r.hit.textContent = judged.length ? `${judged.filter(y => y.state === 'good').length}/${judged.length}` : '–';
      list.forEach((y, i) => {
        const k = y ? [y.watts, y.aim, y.hr, y.state].join() : '', e = r.cells[i];
        if (e.dataset.k === k) return;
        e.dataset.k = k;
        e.className = y?.state ? 't-' + y.state : '';
        fill(e, !y ? '–' : [h('b', {}, `${y.watts} W`), h('small', {}, [y.aim > 0 ? signed(Math.round((100 * (y.watts - y.aim)) / y.aim), '%') : T('vrij', 'free', 'frei', 'libre'),
          y.hr > 0 && `♡ ${y.hr}`].filter(Boolean).join(' · '))]);
      });
    }
  };
  return { update, el: h('div', { class: 'tm' },
    h('div', { class: 'tm-scroll', tabindex: 0, role: 'region', 'aria-label': T('De intervallen van iedereen', 'Everyone’s intervals', 'Die Intervalle aller',
      'Les intervalles de tous') },
      h('table', { class: 'tm-table reps' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, T('Renner', 'Rider', 'Fahrer', 'Cycliste')),
        h('th', { scope: 'col' }, T('op doel', 'on target', 'auf Ziel', 'dans la cible')), heads)), body)),
    h('p', { class: 'hint' }, T('Het gemiddelde in elk interval, hoeveel dat onder of boven het eigen doel was, en de hartslag. '
      + 'Groen is binnen 5% (minstens 8 W), geel tot twee keer zoveel, rood verder.',
    'The average in each interval, how far under or over their own target that was, and the heart rate. '
      + 'Green is within 5% (at least 8 W), yellow up to twice that, red further.',
    'Der Durchschnitt in jedem Intervall, wie weit er unter oder über dem eigenen Ziel lag, und der Puls. '
      + 'Grün ist innerhalb von 5% (mindestens 8 W), Gelb bis zum Doppelten, Rot weiter.',
    'La moyenne de chaque intervalle, son écart à sa propre cible, et la fréquence cardiaque. '
      + 'Vert : à 5% près (au moins 8 W) ; jaune : jusqu’au double ; rouge : au-delà.'))) };
}

// ---------- the three to choose from ----------

// Beside the first view, [key, name], the three above: of a ride as this device kept it, {team, w, reps}. made: a view, as it is first
// opened: what is chosen in one stays. o: as for each of them, with span, the seconds of the graphs at first, and done after the ride.
export function views({ team, w, reps }, first, o) {
  const kept = {};
  return { all: [first, ['graphs', T('Grafieken', 'Graphs', 'Grafiken', 'Graphiques')], ['numbers', T('Cijfers', 'Numbers', 'Werte', 'Chiffres')],
    reps.length && ['reps', T('Intervallen', 'Intervals', 'Intervalle', 'Intervalles')]].filter(Boolean),
  made: k => (kept[k] ||= k === 'graphs' ? graphs(team, o) : k === 'numbers' ? numbersTable(x => team.numbers(x.id, x), o) : repsTable(team, w, reps, o)) };
}

// ---------- in a rider's row ----------

// What changed of late, in a few words and arrows: off target for how long, the watts and the heart against half a minute ago.
export function changed(team, id) {
  const { secs, way } = team.off(id), c = team.change(id), out = [];
  const under = Math.floor(secs / 5) * 5;
  if (secs >= 10) out.push(way > 0 ? T(`${fmt.time(under)} onder doel`, `${fmt.time(under)} under target`, `${fmt.time(under)} unter Ziel`, `${fmt.time(under)} sous la cible`)
    : T(`${fmt.time(under)} boven doel`, `${fmt.time(under)} over target`, `${fmt.time(under)} über Ziel`, `${fmt.time(under)} au-dessus`));
  if (c?.power != null && Math.abs(c.power) >= 8) out.push(h('span', {}, icon(c.power > 0 ? 'up' : 'down'), `${Math.abs(c.power)} W`));
  if (c?.hr != null && Math.abs(c.hr) >= 3) out.push(h('span', {}, icon(c.hr > 0 ? 'up' : 'down'), `♡ ${Math.abs(c.hr)}`));
  return out;
}
