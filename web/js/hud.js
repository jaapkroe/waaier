// What lies over the picture in the ride: its parts, each on or off, their
// size and look, and what the numbers of the cycle computer show. Chosen in
// the settings (screenTab), kept under one key, `hud`. The ride
// (screens/ride.js) and the drawing of it in the settings are dressed alike:
// the same elements and classes (computer, wear), the same css.
import { hexOf } from './engine/kit.js';
import { WORKOUTS } from './engine/workout.js';
import { asked } from './engine/goals.js';
import { GoalGraph } from './screens/graphs.js';
import { store } from './store.js';
import { T, choice, fill, fmt, h, headed, icon, info, inkOn, lang, named, sheet, toggle } from './ui.js';

// The parts, in the order of the settings: key, name, what it is, and
// whether it is on until chosen otherwise.
export const PARTS = () => [
  ['riders', T('Renners', 'Riders', 'Fahrer', 'Cyclistes'), T('Ieders beeld, met hoe ver ze voor of achter je rijden, of hoe hard ze trappen',
    'Each one’s picture, with how far ahead or behind they ride, or how hard they pedal',
    'Von jedem das Bild, mit dem Abstand vor oder hinter dir oder wie hart sie treten',
    'L’image de chacun, avec son avance ou son retard sur toi, ou la force de son effort'), true],
  ['positions', T('Plaats en finish', 'Place and finish', 'Platz und Ziel', 'Place et arrivée'),
    T('De hoeveelste je bent, hoe ver de finish nog is, en je tijd op een klim of sprint',
    'Your place, how far the finish is, and your time on a climb or sprint',
    'Dein Platz, wie weit es bis ins Ziel ist, und deine Zeit an einem Anstieg oder Sprint',
    'Ta place, la distance jusqu’à l’arrivée, et ton temps dans une montée ou un sprint'), true],
  ['numbers', T('Fietscomputer', 'Cycle computer', 'Fahrradcomputer', 'Compteur'),
    T('Je vermogen, hartslag en wat je hieronder kiest', 'Your power, heart rate and what you choose below',
      'Deine Leistung, dein Puls und was du unten auswählst', 'Ta puissance, ta fréquence cardiaque et ce que tu choisis ci-dessous'), true],
  ['workout', T('Training en doelen', 'Workout and goals', 'Training und Ziele', 'Entraînement et objectifs'),
    T('Hoe lang deze stap nog duurt, wat er komt, en je doelen met wat je rijdt',
    'How long this step still takes, what comes, and your goals with what you ride',
    'Wie lange dieser Schritt noch dauert, was kommt, und deine Ziele neben dem, was du fährst',
    'Le temps restant de cette étape, ce qui suit, et tes objectifs face à ce que tu fais'), true],
  ['profile', T('Hoogteprofiel', 'Height profile', 'Höhenprofil', 'Profil d’altitude'),
    T('De helling, de volgende klim, en wie waar rijdt', 'The slope, the next climb, and who rides where',
      'Die Steigung, der nächste Anstieg und wer wo fährt', 'La pente, la prochaine montée, et qui roule où'), true],
  ['places', T('Waar je bent', 'Where you are', 'Wo du bist', 'Où tu es'), T('Even een regel als je een dorp in rijdt, of een genummerde bocht om: Huez, bocht 7',
    'A line for a moment as you ride into a village, or round a numbered bend: Huez, bend 7',
    'Kurz eine Zeile, wenn du in ein Dorf fährst oder um eine nummerierte Kehre: Huez, Kehre 7',
    'Une ligne un instant quand tu entres dans un village ou passes un virage numéroté : Huez, virage 7'), true],
  ['map', T('Kaart in de hoek', 'Map in the corner', 'Karte in der Ecke', 'Carte dans le coin'),
    T('Waar je rijdt, met de route en de anderen; sleep of zoom om rond te kijken', 'Where you ride, with the route and the others; drag or zoom to look around',
      'Wo du fährst, mit der Strecke und den anderen; zieh oder zoome, um dich umzusehen',
      'Où tu roules, avec le parcours et les autres ; glisse ou zoome pour regarder autour'), false],
  ['meter', T('Resourcemeter', 'Resource meter', 'Ressourcenanzeige', 'Compteur de ressources'),
    T('Beelden per seconde en rekentijd', 'Frames a second and computing time', 'Bilder pro Sekunde und Rechenzeit', 'Images par seconde et temps de calcul'), false],
];

// What a number can show: its name, its unit, one to draw it with, and its
// kind. A tap on it in the ride gives the next of its kind.
const fieldsOf = () => ({
  w: [T('Vermogen', 'Power', 'Leistung', 'Puissance'), 'W', '215', 'power'],
  wkg: [T('Watt per kilo', 'Watts per kilo', 'Watt pro Kilo', 'Watts par kilo'), 'W/kg', fmt.num(2.9, 1), 'power'],
  w3: [T('Vermogen over 3 s', 'Power over 3 s', 'Leistung über 3 s', 'Puissance sur 3 s'), 'W · 3 s', '218', 'power'],
  wavg: [T('Gemiddeld vermogen', 'Average power', 'Leistung im Schnitt', 'Puissance moyenne'), T('W gem.', 'W avg', 'W Ø', 'W moy.'), '196', 'power'],
  np: [T('Genormaliseerd vermogen', 'Normalised power', 'Normalisierte Leistung', 'Puissance normalisée'), 'W NP', '204', 'power'],
  kj: [T('Arbeid', 'Work', 'Arbeit', 'Travail'), 'kJ', '412', 'power'],
  rpm: [T('Trapfrequentie', 'Cadence', 'Trittfrequenz', 'Cadence'), 'rpm', '88', 'cadence'],
  hr: [T('Hartslag', 'Heart rate', 'Puls', 'Fréquence cardiaque'), 'bpm', '142', 'heart'],
  kmh: [T('Snelheid', 'Speed', 'Geschwindigkeit', 'Vitesse'), 'km/h', fmt.num(32.4, 1), 'speed'],
  vam: [T('VAM, meters klimmen per uur', 'VAM, metres climbed an hour', 'VAM, Höhenmeter pro Stunde', 'VAM, mètres gravis par heure'),
    T('VAM m/u', 'VAM m/h', 'VAM m/h', 'VAM m/h'), '640', 'speed'],
  vavg: [T('Gemiddelde snelheid', 'Average speed', 'Tempo im Schnitt', 'Vitesse moyenne'), T('km/h gem.', 'km/h avg', 'km/h Ø', 'km/h moy.'),
    fmt.num(30.8, 1), 'speed'],
  slope: [T('Helling', 'Slope', 'Steigung', 'Pente'), T('% helling', '% slope', '% Steigung', '% pente'), fmt.num(4.2, 1), 'speed'],
  km: [T('Afstand', 'Distance', 'Strecke', 'Distance'), 'km', fmt.num(12.6, 2), 'way'],
  time: [T('Tijd', 'Time', 'Zeit', 'Temps'), T('tijd', 'time', 'Zeit', 'temps'), '34:12', 'way'],
  clock: [T('Klok', 'Clock', 'Uhrzeit', 'Heure'), T('klok', 'clock', 'Uhrzeit', 'heure'), '19:42', 'way'],
  togo: [T('Afstand te gaan', 'Distance to go', 'Verbleibende Strecke', 'Distance restante'), T('km te gaan', 'km to go', 'km übrig', 'km restants'),
    fmt.num(8.4, 1), 'way'],
  up: [T('Hoogtemeters', 'Ascent', 'Höhenmeter', 'Dénivelé'), T('m omhoog', 'm up', 'Höhenmeter', 'm de D+'), '184', 'way'],
});
// Made once in each language: the ride asks for them all the time.
const made = {};
export const FIELDS = () => (made[lang()] ||= fieldsOf());
// What each rider's tile says of them; a tap on my own tile gives the next.
export const STATS = () => [
  ['secs', T('Seconden', 'Seconds', 'Sekunden', 'Secondes'), T('Hoeveel tijd ze voor of achter je rijden; binnen een seconde de meters',
    'How much time they ride ahead or behind; within a second the metres',
    'Wie viel Zeit sie vor oder hinter dir fahren; innerhalb einer Sekunde die Meter',
    'Leur avance ou leur retard en temps ; à moins d’une seconde, en mètres')],
  ['m', T('Meters', 'Metres', 'Meter', 'Mètres'), T('Hoeveel meter ze voor of achter je rijden', 'How many metres they ride ahead or behind',
    'Wie viele Meter sie vor oder hinter dir fahren', 'Leur avance ou leur retard en mètres')],
  ['w', T('Vermogen', 'Power', 'Leistung', 'Puissance'), T('Hoeveel watt ze nu trappen', 'How many watts they push now',
    'Wie viel Watt sie gerade treten', 'Combien de watts ils poussent en ce moment')],
  ['pct', T('% van FTP', '% of FTP', '% der FTP', '% de FTP'), T('Hoe hard dat voor henzelf is', 'How hard that is for them',
    'Wie hart das für sie selbst ist', 'À quel point c’est dur pour eux')],
];
// Whose name stands over them on the road. The computer's riders go without until chosen otherwise.
export const NAMES = ['all', 'people', 'none'];
export const nameShows = (names, r) => names === 'all' || (names === 'people' && !r?.bot);
const FIRST = ['w', 'rpm', 'hr', 'kmh', 'km']; // the large one, then the four small
// The large one takes a number that stays short.
const LARGE = ['w', 'wkg', 'w3', 'wavg', 'np', 'hr', 'rpm', 'kmh'];
const fits = (i, f) => i > 0 || LARGE.includes(f);
// Five numbers out of a list, each shown once: one that is none of ours, does
// not fit or is there already gives way to the first that is free.
function five(list) {
  const known = FIELDS();
  const out = FIRST.map((_, i) => (Object.hasOwn(known, list[i] ?? '') && fits(i, list[i]) && list.indexOf(list[i]) === i ? list[i] : null));
  for (const [i, f] of out.entries()) out[i] = f || [FIRST[i], ...FIRST, ...Object.keys(known)].find(k => fits(i, k) && !out.includes(k));
  return out;
}

// As chosen. Some of it had a key of its own before `hud` (corner,
// resources, big, fields): read where hud does not say.
export function hud() {
  const own = store.get('hud') || {}, old = store.get('fields') || {};
  const was = { map: store.get('corner'), meter: store.get('resources') };
  return {
    ...Object.fromEntries(PARTS().map(([k, , , on]) => [k, [own[k], was[k], on].find(x => typeof x === 'boolean')])),
    size: own.size === 'big' || (!own.size && store.get('big') === true) ? 'big' : 'normal',
    look: ['dark', 'light'].includes(own.look) ? own.look : 'clear',
    names: NAMES.includes(own.names) ? own.names : 'people',
    stat: STATS().some(([k]) => k === own.stat) ? own.stat : '',
    fields: five(Array.isArray(own.fields) ? own.fields : [old.power, 'rpm', 'hr', old.speed, old.dist]),
  };
}
export const setHud = patch => store.set('hud', { ...store.get('hud'), ...patch });

// Number i shows f from now on; where f stood already comes what i showed,
// where that fits.
export function setField(i, f) {
  const { fields } = hud(), at = fields.indexOf(f);
  if (at >= 0) fields[at] = fits(at, fields[i]) ? fields[i] : null;
  fields[i] = f;
  setHud({ fields: five(fields) });
}
// What a tap on number i gives: the next of its kind that shows nowhere yet.
export function nextField(i) {
  const { fields } = hud(), all = FIELDS(), kind = Object.keys(all).filter(k => all[k][3] === all[fields[i]][3] && fits(i, k));
  const at = kind.indexOf(fields[i]);
  return [...kind.slice(at + 1), ...kind.slice(0, at)].find(k => !fields.includes(k));
}

// What the riders' tiles say: as chosen, or until then how far off each is, and
// in a workout how hard it is for them.
export const statOf = workout => hud().stat || (workout ? 'pct' : 'secs');
// The next of it, chosen.
export function nextStat(workout) {
  const all = STATS(), now = statOf(workout), next = all[(all.findIndex(([k]) => k === now) + 1) % all.length];
  setHud({ stat: next[0] });
  return next;
}

// The cycle computer's pane, filled: the large number with aim (the target)
// under it, and the small ones. tap(i): a number is a button where a tap has
// something to give; behind: what is drawn behind a number, by its key.
// → [{num, unit, el}], for the ride to keep up.
export function computer(pane, fields, aim, { tap, behind = {} } = {}) {
  const all = FIELDS();
  const cells = fields.map((f, i) => {
    const num = h(i ? 'b' : 'strong', { class: i ? '' : 'power' }, tap ? '–' : all[f][2]), unit = h('span', {}, all[f][1]);
    const turns = tap && nextField(i);
    return { num, unit, el: h(turns ? 'button' : 'div', { type: turns ? 'button' : null, class: i ? `metric m-${f}` : 'watts', onclick: turns ? () => tap(i) : null },
      behind[f], num, unit, turns && h('span', { class: 'sr' }, T(', tik om te wisselen', ', tap to switch', ', zum Wechseln tippen', ', touche pour changer'))) };
  });
  fill(pane, h('div', { class: 'main' }, cells[0].el, aim), h('div', { class: 'metrics' }, cells.slice(1).map(c => c.el)));
  return cells;
}

// A ride's element dressed as chosen; group: there are riders to show. What
// is off is gone by the css, and kept up meanwhile.
export function wear(el, group) {
  const o = hud();
  for (const [k] of PARTS()) el.classList.toggle('no-' + k, !o[k]);
  el.classList.toggle('big', o.size === 'big');
  el.classList.toggle('alone', !group || !o.riders);
  el.dataset.look = o.look;
  return o;
}
const PLACE = 110; // px: the room my place takes, with a climb and the finish under it
const LOW = 400; // px: a picture lower than this, a phone on its side, is low
const SHORT = 600; // px: a screen lower than this, a small phone, has no height to spare
const [CORNER, BESIDE] = [130, 540]; // px: a map smaller than 90 reads no more; from so wide on (css) it stands beside the foot
const ROWS = 5;  // tiles, more than which take too much of a phone's picture; not where a camera is on
// Its size: a low picture; the riders' tiles in one line each on a phone
// (css, slim); and, sideways, the numbers beside the riders where they are
// too tall for under them (css, tight). anew: try that again. And for the css
// how high what stands at the foot of the picture is, without the line over
// the road (--foot), and how far the buttons top right reach into it (--tools).
export function settle(el, anew = true) {
  const [view, dash, foot, tools] = ['.view', '.dash', '.foot', '.tools'].map(x => el.querySelector(x));
  el.classList.toggle('slim', innerHeight < SHORT || (el.querySelectorAll('.tile').length > ROWS && !el.querySelector('.tile video')));
  if (anew) el.classList.remove('tight');
  if (dash.offsetHeight + 8 > view.offsetHeight) el.classList.add('tight');
  el.classList.toggle('low', view.offsetHeight < LOW);
  // Sideways my place stands at the left edge, over the numbers, where both fit.
  el.classList.toggle('over', !el.classList.contains('tight') && dash.offsetHeight + PLACE < view.offsetHeight);
  const down = (x, y = 0) => { for (let e = x; e && e !== el; e = e.offsetParent) y += e.offsetTop; return y; };
  const high = [...foot.children].find(x => x.offsetHeight && !x.classList.contains('shelter'));
  const low = high ? view.offsetHeight - (down(high) - down(view)) : 0, top = Math.max(0, ...[...tools.children].map(x => down(x, x.offsetHeight) - down(view)));
  view.style.setProperty('--foot', `${low}px`);
  // The map beside it stands on the line of the profile, not on that of whose map it is.
  const last = [...foot.children].findLast(x => x.offsetHeight && !x.matches('.shelter, .by'));
  view.style.setProperty('--base', `${last ? view.offsetHeight - down(last, last.offsetHeight) + down(view) : 8}px`);
  view.style.setProperty('--tools', `${top}px`);
  // No room for the map in the corner, over the foot and under the buttons.
  el.classList.toggle('no-corner', view.offsetWidth < BESIDE && view.offsetHeight - low - top < CORNER);
}

// ---------- the settings ----------

const svg = (box, ...paths) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', box);
  el.setAttribute('preserveAspectRatio', 'none');
  for (const [cls, d] of paths) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('class', cls); p.setAttribute('d', d); el.append(p); }
  return el;
};

const TOOLS = ['target', 'tune', '', 'lotus', 'prev', 'skip', 'pause', 'stop']; // the buttons top right, two by two (ride.js)
// The ride's screen in small, as chosen: the elements of the ride with made
// up numbers, as large as this screen and then drawn smaller, so that the
// ride's own css lays them out, upright or sideways.
function drawing() {
  const o = hud();
  const stat = statOf(false), said = { secs: ['4 s', '12 s'], m: ['38 m', '110 m'], w: ['231 W', '204 W'], pct: ['92%', '78%'] }[stat], far = ['secs', 'm'].includes(stat);
  const tile = (name, color, live, mine) => h('span', { class: 'tile' + (mine ? ' mine' : ''), style: { '--c': hexOf(color), '--on': inkOn(hexOf(color)) } },
    h('span', { class: 'shot' }, h('i', { class: 'jersey' }, name[0])), h('span', { class: 'cap' }, h('b', {}, h('span', {}, name)), h('span', { class: 'live' }, live)));
  const gap = (up, text) => h('span', { class: 'gap' }, icon(up ? 'up' : 'down'), text);
  const dash = h('div', { class: 'dash', style: { '--zone': 'var(--z3)' } });
  const goal = () => h('span', { class: 'goal t-good' }, icon('check'), h('span', {}, T('doel ', 'target ', 'Ziel ', 'cible '), h('b', {}, '220 W')));
  computer(dash, o.fields, h('div', { class: 'aim' }, goal()));
  const w = WORKOUTS.find(x => x.id === 'cadence'), graph = new GoalGraph();
  graph.draw(0, w.steps.reduce((a, x) => a + x.s, 0), [{ k: 'w', ask: asked(w, x => x.p), runs: [[[20, 0.5], [300, 0.72], [480, 0.69], [600, 0.61], [780, 0.7]]] },
    { k: 'rpm', ask: asked(w, x => x.rpm), runs: [[[20, 84], [310, 90], [330, 104], [480, 106], [500, 86], [600, 85], [630, 103], [780, 105]]] }]);
  const step = h('div', { class: 'step' }, h('strong', {}, '1:20'), h('b', { class: 'rep' }, '2/5'), h('div', { class: 'aim' }, goal()));
  const plan = h('div', { class: 'plan' }, h('div', { class: 'p-top' }, step,
    h('div', { class: 'mode' }, T(...w.name)), h('div', { class: 'then' }, h('span', {},
      T('daarna 2:00 op 140 W', 'then 2:00 at 140 W', 'danach 2:00 bei 140 W', 'puis 2:00 à 140 W')))),
  h('div', { class: 'graph-box' }, graph.el));
  const el = h('div', { class: 'ride training', inert: true, 'aria-hidden': 'true' },
    h('div', { class: 'scene' }, svg('0 0 100 100', ['land', 'M0 45Q30 38 55 44T100 42V100H0Z'], ['road', 'M49 46L30 100H75L52 46Z'])),
    h('div', { class: 'view' },
      h('div', { class: 'foot' }, plan, h('div', { class: 'course' }, h('div', { class: 'c-top' }, h('span', { class: 'c-left' }, h('b', {}, fmt.num(4.2, 1) + '%')),
        h('span', { class: 'c-right' }, T('klim over 250 m', 'climb in 250 m', 'Anstieg in 250 m', 'côte dans 250 m'))),
        svg('0 0 100 30', ['hill', 'M0 27Q20 26 38 16T70 8T100 20V30H0Z']))),
      o.map && h('div', { class: 'map corner' }, svg('0 0 100 100', ['way', 'M18 80C5 40 40 60 45 35S85 10 82 45S60 95 40 84'])),
      o.meter && h('div', { class: 'meter' }, h('span', {}, '60 fps · 3D'))),
    h('div', { class: 'race' }, h('strong', {}, T('2e van 3', '2nd of 3', '2. von 3', '2e sur 3')),
      h('div', { class: 'list' }, h('span', {}, T('finish over 8,4 km', 'finish in 8.4 km', 'Ziel in 8,4 km', 'arrivée dans 8,4 km')))),
    h('div', { class: 'top' }, h('div', { class: 'faces' }, tile('Fem', 1, far ? gap(true, said[0]) : said[0]), tile('Wout', 4, far ? gap(false, said[1]) : said[1]),
      tile(T('Jij', 'You', 'Du', 'Toi'), 2, far ? T('2e van 3', '2nd of 3', '2. von 3', '2e sur 3') : stat === 'w' ? '215 W' : '86%', true)),
      h('div', { class: 'tools' }, TOOLS.map((x, i) => x && h('span', { class: 'btn' + (i % 2 ? '' : ' l') + (x === 'stop' ? ' stop-btn' : '') }, icon(x))))),
    dash);
  const names = PARTS().filter(([k]) => o[k]).map(x => x[1]).join(', ');
  const box = h('div', { class: 'hud-pic', role: 'img',
    'aria-label': T(`Je scherm onderweg: ${names || 'alleen het beeld'}`, `Your screen on the way: ${names || 'the picture alone'}`,
      `Dein Bildschirm unterwegs: ${names || 'nur das Bild'}`, `Ton écran en route : ${names || 'l’image seule'}`) }, el);
  wear(el, true);
  new ResizeObserver(() => {
    if (!box.clientWidth) return;
    const k = Math.min(box.clientWidth / innerWidth, innerWidth > innerHeight ? 0.42 : 0.36);
    Object.assign(el.style, { width: `${innerWidth}px`, height: `${innerHeight}px`, transform: `scale(${k})`, marginLeft: `${(box.clientWidth - innerWidth * k) / 2}px` });
    box.style.height = `${innerHeight * k}px`;
    settle(el);
  }).observe(box);
  return box;
}

// The settings' tab Screen. s: the ride under way, or none; what its route
// lacks is not offered.
export function screenTab(app, draw) {
  const o = hud(), all = FIELDS(), s = app.session;
  const has = { map: !s || !!s.route?.lat, profile: !s || !!(s.route && !s.route.flat) };
  const drawn = () => { draw(); app.refresh(); };
  const set = patch => { setHud(patch); drawn(); };
  const pick = i => sheet(i ? T(`Getal ${i + 1}`, `Number ${i + 1}`, `Wert ${i + 1}`, `Valeur ${i + 1}`) : T('Het grote getal', 'The large number',
    'Der große Wert', 'La grande valeur'), (_, close) =>
    h('div', { class: 'shown' }, choice(T('Wat het toont', 'What it shows', 'Was er zeigt', 'Ce qu’elle affiche'),
      Object.entries(all).filter(([f]) => fits(i, f)).map(([f, [name, unit]]) => [f, name, unit]),
      o.fields[i], f => { setField(i, f); close(); drawn(); })));
  const row = (label, options, value, k) => h('div', { class: 'field tall' }, h('b', {}, label), choice(label, options, value, v => set({ [k]: v })));
  return [
    drawing(),
    PARTS().filter(([k]) => has[k] !== false).map(([k, name, what]) => [toggle(name, what, o[k], v => set({ [k]: v })),
      k === 'riders' && o.riders && h('div', { class: 'field tall' }, named(T('Bij elke renner', 'With each rider', 'Bei jedem Fahrer', 'Pour chaque cycliste'),
        T('Onderweg geeft een tik op je eigen naam de volgende.', 'On the way a tap on your own name gives the next.',
          'Unterwegs bringt ein Tipp auf deinen eigenen Namen das Nächste.', 'En route, touche ton propre nom pour passer au suivant.')),
        choice(T('Bij elke renner', 'With each rider', 'Bei jedem Fahrer', 'Pour chaque cycliste'),
          STATS().map(([k, name]) => [k, name]), statOf(!!s?.workout), v => set({ stat: v })))]),
    row(T('Namen boven de renners op de weg', 'Names over the riders on the road', 'Namen über den Fahrern auf der Straße', 'Noms au-dessus des cyclistes sur la route'),
      [['all', T('Iedereen', 'Everyone', 'Alle', 'Tous')], ['people', T('Geen computerrijders', 'Not the computer’s', 'Ohne Computerfahrer', 'Sauf les virtuels')],
        ['none', T('Niemand', 'Nobody', 'Niemand', 'Personne')]], o.names, 'names'),
    row(T('Grootte', 'Size', 'Größe', 'Taille'), [['normal', T('Normaal', 'Normal', 'Normal', 'Normal')], ['big', T('Groot', 'Large', 'Groß', 'Grand')]], o.size, 'size'),
    row(T('Uiterlijk', 'Look', 'Aussehen', 'Apparence'),
      [['light', T('Licht', 'Light', 'Hell', 'Clair')], ['dark', T('Donker', 'Dark', 'Dunkel', 'Sombre')], ['clear',
        T('Doorzichtig', 'See-through', 'Durchsichtig', 'Transparent')]], o.look, 'look'),
    headed('h3', T('De getallen van de fietscomputer', 'The numbers of the cycle computer', 'Die Werte des Fahrradcomputers', 'Les valeurs du compteur'),
      info(T('De getallen', 'The numbers', 'Die Werte', 'Les valeurs'),
      T('Tik op een getal om te kiezen wat het toont. Onderweg geeft een tik op een getal het volgende van zijn soort.',
        'Tap a number to choose what it shows. On the way a tap on a number gives the next of its kind.',
        'Tippe auf einen Wert, um zu wählen, was er zeigt. Unterwegs bringt ein Tipp auf einen Wert den nächsten seiner Art.',
        'Touche une valeur pour choisir ce qu’elle affiche. En route, toucher une valeur donne la suivante du même genre.'))),
    h('div', { class: 'hud-nums' }, o.fields.map((f, i) => h('button', { type: 'button', onclick: () => pick(i) },
      h('span', { class: 'sr' }, i ? T(`Getal ${i + 1}: `, `Number ${i + 1}: `, `Wert ${i + 1}: `, `Valeur ${i + 1} : `) : T('Het grote getal: ', 'The large number: ',
        'Der große Wert: ', 'La grande valeur : ')),
      h('b', {}, all[f][0]), h('small', {}, all[f][1])))),
  ];
}
