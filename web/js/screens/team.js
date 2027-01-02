// What the coach's screen has beside the numbers of now (coach.js): each
// rider's graphs, all their numbers side by side and the intervals of each,
// from what this device kept of the ride (engine/team.js). The same after the
// ride, in the group's overview. Facts, for the coach to judge: no advice.
import { holds } from '../engine/stamina.js';
import { SOME, Study, given } from '../engine/study.js';
import { hrBounds, hrZone, zoneOf } from '../engine/workout.js';
import { T, ZONES, choice, fill, fmt, h, headed, icon, info } from '../ui.js';
import { svg } from './graphs.js';
import { HEART_ZONES, POWER_ZONES } from './rides.js';

// What is made of a ride as this device kept it, one for each ride: the parts below ask it, by its record (engine/team.js).
const made = new WeakMap();
export const study = team => { if (!made.has(team)) made.set(team, new Study(team)); return made.get(team); };

// ---------- the graphs ----------

const TOP = 1.3; // of the FTP, the least height of a graph of the power
const HEART = [0.5, 1.02]; // of the maximum heart rate, from the foot of a graph of the heart to its top
const LOOSE = 185; // bpm, for the height alone, of who gave no maximum
const APART = 0.15; // of a graph's height, the least between two values beside it

const plotOf = (n, cls, ...kids) => svg('svg', { class: 'graph ' + cls, viewBox: `0 0 ${n} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, ...kids);
const barsOf = (parts, k, y, fillOf) => parts.flatMap((p, i) => (p[k] == null ? [] : [svg('rect', { x: i, y: y(p[k]).toFixed(1), width: 1.02,
  height: (100 - y(p[k])).toFixed(1), style: `fill: ${fillOf(p[k])}` })]));
// A line over the bars, a slice level at a time; open where there is no value.
const stepsOf = (parts, k, y) => svg('path', { class: 'aim-line',
  d: parts.map((p, i) => (p[k] > 0 ? `${parts[i - 1]?.[k] > 0 ? 'L' : 'M'}${i} ${y(p[k]).toFixed(1)}H${i + 1}` : '')).join('') });
const across = (n, y, cls) => svg('line', { x1: 0, x2: n, y1: y, y2: y, class: cls });

// The power of slices (Team's), a bar each in its zone's colour, with the target as a line over them and a dashed one at the FTP. top: of the FTP.
function powerPlot(parts, { ftp, pzones: own }, top, cls = '') {
  ftp ||= SOME;
  const n = parts.length, y = w => 100 - Math.min(100, (w / ftp / top) * 100);
  return plotOf(n, 'power ' + cls, ...barsOf(parts, 'w', y, w => ZONES[zoneOf(w, ftp, 0, own)]), across(n, y(ftp), 'ftp'), stepsOf(parts, 'aim', y));
}

// What a rider's heart rate zones count with, as on their own screen: the threshold where they gave one, else the maximum, or zones of their
// own; null of who gave none of these.
const heartOf = x => (x.maxhr > 0 || x.lthr > 0 ? { max: x.maxhr, lthr: given(x), own: x.hzones } : null);
const beatsAt = x => { const top = x.maxhr || x.lthr / 0.9 || LOOSE; return v => 100 - Math.min(1, Math.max(0, (v / top - HEART[0]) / (HEART[1] - HEART[0]))) * 100; };
// The heart rate as bars in the colours of its zones, grey of who gave no maximum, a faint line at each zone's edge, and as a line over them
// the heart rate one expects of the watts; low: small, with the bars alone.
function heartPlot(parts, x, low = false) {
  const n = parts.length, heart = heartOf(x), y = beatsAt(x);
  return plotOf(n, low ? 'low' : '', ...barsOf(parts, 'hr', y, v => ZONES[heart ? hrZone(v, heart) : 1]),
    ...(low ? [] : [...(heart ? hrBounds(heart).map(v => across(n, y(v), 'grid')) : []), stepsOf(parts, 'usual', y)]));
}
// What is left, as bars, and as a line over them what it comes back to after easy riding.
const staminaPlot = parts => plotOf(parts.length, '', ...barsOf(parts, 'left', v => 100 - v * 100, () => 'var(--main)'), across(parts.length, 50, 'grid'),
  stepsOf(parts, 'legs', v => 100 - v * 100));
// The power curve, and dashed what the FTP says one can hold. Both ways each step is so many times the one before: a minute is as far from
// five as five from twenty-five. lo, hi: of the FTP.
const curveAt = ([lo, hi]) => share => 100 - Math.min(1, Math.max(0, Math.log(share / lo) / Math.log(hi / lo))) * 100;
function curvePlot(parts, ftp, range) {
  const at = curveAt(range), line = (share, cls) => {
    const vs = parts.map(share);
    return svg('path', { class: cls, d: vs.map((v, i) => (v ? `${vs[i - 1] ? 'L' : 'M'}${i + 0.5} ${at(v).toFixed(1)}` : '')).join('') });
  };
  return plotOf(parts.length, 'curve', ...CURVE_LINES.map(v => across(parts.length, at(v), 'grid')), line(p => holds(p.t), 'ftp'), line(p => p.w / ftp, 'best'));
}
const CURVE_LINES = [0.5, 1, 2, 4];

// The last five minutes of a rider's power, small, for their row.
export const trace = (team, x) => powerPlot(team.slices(x.id, 300, 60, x), x, TOP + 0.2, 'mini');

const SPANS = () => [[300, '5 min'], [1200, '20 min'], [0, T('Hele rit', 'Whole ride', 'Ganze Fahrt', 'Toute la sortie')]];
// What the large graph is of; the small one under it is the heart rate, or under another the power.
const KINDS = () => [['power', T('Vermogen', 'Power', 'Leistung', 'Puissance')], ['heart', T('Hartslag', 'Heart rate', 'Puls', 'FC')],
  ['stamina', T('Stamina', 'Stamina', 'Stamina', 'Réserve')], ['curve', T('Curve', 'Curve', 'Kurve', 'Courbe')]];
let kind = 'power'; // as last picked, for every rider and after the ride too
const HINTS = {
  power: () => T('De balken zijn het vermogen in de kleur van zijn zone, de lijn erover het doel, de streepjes de FTP; eronder de hartslag. Bij iedereen even hoog voor '
    + 'hetzelfde % van de FTP.',
  'The bars are the power in its zone’s colour, the line over them the target, the dashes the FTP; under it the heart rate. As high for everyone at the same % of FTP.',
  'Die Balken sind die Leistung in der Farbe ihrer Zone, die Linie darüber das Ziel, die Striche die FTP; darunter der Puls. Bei gleichem Anteil der FTP sind sie bei allen '
    + 'gleich hoch.',
  'Les barres sont la puissance, dans la couleur de sa zone, la ligne au-dessus la cible, les tirets la FTP ; dessous, la fréquence cardiaque. Même hauteur pour tous au '
    + 'même % de FTP.'),
  heart: () => T('De balken zijn de hartslag in de kleur van zijn zone. De lijn erover is de hartslag die bij deze watts te verwachten is: '
    + 'van eigen eerdere ritten als de renner die deelt, anders van de drempelhartslag, en zonder die van de eerste minuten van deze rit. Grijs: geen maximale hartslag opgegeven.',
  'The bars are the heart rate in its zone’s colour. The line over them is the heart rate to expect at these watts: '
    + 'from their own earlier rides if the rider shares that, else from the threshold heart rate, and without that from the first minutes of this ride. '
    + 'Grey: no maximum heart rate given.',
  'Die Balken sind der Puls in der Farbe seiner Zone. Die Linie darüber ist der Puls, der bei diesen Watt zu erwarten ist: '
    + 'nach eigenen früheren Fahrten, wenn der Fahrer das teilt, sonst nach dem Schwellenpuls, und ohne den nach den ersten Minuten dieser Fahrt. '
    + 'Grau: kein Maximalpuls angegeben.',
  'Les barres sont la fréquence cardiaque, dans la couleur de sa zone. La ligne au-dessus est celle qu’on attend à ces watts : '
    + 'selon ses propres sorties si le cycliste les partage, sinon selon la fréquence au seuil, et sans elle selon les premières minutes de cette sortie. '
    + 'Gris : pas de maximum indiqué.'),
  stamina: () => T('De balken zijn wat iemand nu nog over heeft. De lijn erboven is waar dat na rustig rijden weer op uitkomt: die zakt de hele rit. Een schatting '
    + 'uit de watts en uit wat die het hart vandaag kosten.',
  'The bars are what someone has left now. The line above is what that comes back to after easy riding: it sinks all ride long. An estimate from the watts '
    + 'and from what they cost the heart today.',
  'Die Balken sind, was jemand jetzt noch übrig hat. Die Linie darüber ist, worauf das nach lockerem Fahren zurückkommt: Sie sinkt die ganze Fahrt. Eine Schätzung '
    + 'aus den Watt und daraus, was sie das Herz heute kosten.',
  'Les barres sont ce qu’il reste maintenant. La ligne au-dessus est le niveau retrouvé après avoir roulé doucement : elle baisse toute la sortie. Une estimation '
    + 'selon les watts et ce qu’ils coûtent au cœur aujourd’hui.'),
  curve: () => T('Het beste gemiddelde vermogen van deze rit over elke tijd, van 5 seconden af. De streepjes zijn wat iemand met deze FTP kan volhouden, van 2 '
    + 'minuten tot een uur: '
    + 'komt de lijn erboven, dan is de FTP hoger dan opgegeven.',
  'The best average power of this ride over each length of time, from 5 seconds on. The dashes are what someone can hold at this FTP, from 2 minutes to an hour: '
    + 'a line above them means the FTP is higher than given.',
  'Die beste mittlere Leistung dieser Fahrt über jede Dauer, ab 5 Sekunden. Die Striche sind, was jemand mit dieser FTP halten kann, von 2 Minuten bis zu einer Stunde: '
    + 'Liegt die Linie darüber, ist die FTP höher als angegeben.',
  'La meilleure puissance moyenne de cette sortie sur chaque durée, à partir de 5 secondes. Les tirets sont ce qu’on peut tenir avec cette FTP, de 2 minutes à une heure : '
    + 'si la ligne passe au-dessus, la FTP est plus haute qu’indiqué.'),
};
// Behind the ?: how to read the two that are estimates.
const ABOUT = {
  heart: () => [T('Blijven de balken onder of op de lijn, dan kost dit vermogen iemand niet meer dan gewoon. Komen ze erboven, dan kost het meer: door vermoeidheid, '
    + 'een mindere dag, '
    + 'warmte, te weinig drinken of koffie.',
  'Bars on or under the line: this power costs someone no more than usual. Above it, it costs more: tired, a lesser day, heat, too little to drink, or coffee.',
  'Liegen die Balken auf oder unter der Linie, kostet diese Leistung nicht mehr als üblich. Liegen sie darüber, kostet sie mehr: durch Müdigkeit, einen schwächeren Tag, '
    + 'Wärme, zu wenig Trinken oder Kaffee.',
  'Barres sur la ligne ou dessous : cette puissance ne coûte pas plus que d’habitude. Au-dessus, elle coûte plus : fatigue, jour sans, chaleur, trop peu à boire, ou café.'),
  T('Het telt alleen de minuten waarin iemand gelijkmatig rijdt, na de eerste vijf. Deelt iemand de gewone hartslag (Instellingen, Vorm), dan zie je ook of het een '
    + 'mindere dag is. Zonder die en zonder drempelhartslag zie je alleen of het in deze rit meer gaat kosten.',
  'It counts only the minutes someone rides evenly, after the first five. If they share their usual heart rate (Settings, Fitness), you also see whether it is a '
    + 'lesser day. Without that and without a threshold heart rate, you only see whether it comes to cost more during this ride.',
  'Es zählen nur die Minuten, in denen jemand gleichmäßig fährt, nach den ersten fünf. Teilt jemand den üblichen Puls (Einstellungen, Fitness), siehst du auch, ob es ein '
    + 'schwächerer Tag ist. Ohne ihn und ohne Schwellenpuls siehst du nur, ob es während dieser Fahrt mehr kostet.',
  'Seules comptent les minutes roulées régulièrement, après les cinq premières. Si quelqu’un partage sa FC habituelle (Réglages, Forme), tu vois aussi si c’est un '
    + 'jour sans. Sans elle et sans fréquence au seuil, tu vois seulement si l’effort coûte de plus en plus pendant cette sortie.')],
  stamina: () => [T('Twee voorraden samen. De ene gaat op boven de FTP, in een minuut of zes op 120%, en vult zich weer als iemand rustig rijdt. De andere zit in de '
    + 'benen en komt deze rit '
    + 'niet terug: een uur op FTP maakt hem leeg, op 75% ruim drie uur.',
  'Two stores in one. The first runs out above the FTP, in some six minutes at 120%, and fills again when someone rides easy. The second is in the legs and does not '
    + 'come back this ride: '
    + 'an hour at FTP empties it, at 75% a good three hours.',
  'Zwei Vorräte in einem. Der erste leert sich über der FTP, bei 120% in etwa sechs Minuten, und füllt sich bei lockerem Fahren wieder. Der zweite steckt in den '
    + 'Beinen und kommt auf dieser '
    + 'Fahrt nicht zurück: Eine Stunde auf FTP leert ihn, bei 75% gut drei Stunden.',
  'Deux réserves en une. La première se vide au-dessus de la FTP, en six minutes environ à 120%, et se remplit quand on roule doucement. La seconde est dans les '
    + 'jambes et ne revient pas '
    + 'pendant la sortie : une heure à la FTP la vide, un peu plus de trois heures à 75%.'),
  T('Vandaag 90% betekent: dezelfde watts kosten het hart nu wat anders 11% meer watts kosten. Beide voorraden gaan dan sneller op, en een doel van 90% voelt als 100%. '
    + 'Een paar procent erboven of eronder is gewoon: de hartslag verschilt van dag tot dag. Boven 100% telt niet mee, want een lage hartslag kan ook vermoeidheid zijn.',
  'Today 90% means: the same watts now cost the heart what 11% more watts cost at other times. Both stores then run out faster, and a target of 90% feels like 100%. '
    + 'A few per cent either way is normal: the heart rate differs from day to day. Over 100% does not count, as a low heart rate can be tiredness too.',
  'Heute 90% heißt: Dieselben Watt kosten das Herz jetzt, was sonst 11% mehr Watt kosten. Beide Vorräte leeren sich dann schneller, und ein Ziel von 90% fühlt sich wie '
    + '100% an. Ein paar Prozent darüber oder darunter sind normal: Der Puls schwankt von Tag zu Tag. Über 100% zählt nicht, denn ein niedriger Puls kann auch Müdigkeit sein.',
  'Aujourd’hui 90% veut dire : les mêmes watts coûtent au cœur ce que coûtent d’habitude 11% de watts en plus. Les deux réserves se vident alors plus vite, et une cible de '
    + '90% paraît être à 100%. Quelques pour cent d’écart sont normaux : la FC varie d’un jour à l’autre. Au-delà de 100%, rien ne change : une FC basse peut aussi '
    + 'être de la fatigue.'),
  T('Het is zo goed als de FTP klopt. Rijdt iemand op 0% gewoon door, dan staat die te laag. Zonder hartslagmeter telt alleen het vermogen.',
    'It is as good as the FTP is right. If someone rides on at 0%, theirs is set too low. Without a heart rate sensor only the power counts.',
    'Sie ist so gut, wie die FTP stimmt. Fährt jemand bei 0% einfach weiter, steht sie zu niedrig. Ohne Pulssensor zählt nur die Leistung.',
    'Elle vaut ce que vaut la FTP. Si quelqu’un continue à 0%, la sienne est trop basse. Sans capteur de FC, seule la puissance compte.')],
};
const LESS = 0.95; // of the FTP: under it a rider's row says what it is today; nearer, it is a day like another
const todayOf = v => T(`vandaag ${fmt.pct(v)} van FTP`, `today ${fmt.pct(v)} of FTP`, `heute ${fmt.pct(v)} der FTP`, `${fmt.pct(v)} de la FTP aujourd’hui`);
const estimated = x => x.est && T('FTP geschat', 'FTP estimated', 'FTP geschätzt', 'FTP estimée');

// Everyone's graphs, the same seconds and the same heights for all, so that one can be held beside another. A tap or the pointer
// on one shows that moment of all of them. span: the seconds shown, or picked here. → {el, update(riders)}
export function graphs(team, { span = 0, pick = true, hue }) {
  let at = null, drawn = '', shown = '', cards = new Map(), riders = []; // shown: the kind picked as these were last drawn: another place may pick one too
  const list = h('div', { class: 'tm-graphs' }), kinds = h('div', { class: 'tm-pick' }), spans = h('div', { class: 'tm-pick' }), foot = h('div', { class: 'tm-foot' });
  const picks = () => {
    shown = kind;
    fill(kinds, choice(T('Wat de grafiek toont', 'What the graph shows', 'Was die Grafik zeigt', 'Ce que montre le graphique'), KINDS(), kind,
      x => { kind = x; at = null; picks(); again(); }));
    fill(spans, pick && kind !== 'curve' && choice(T('Hoeveel van de rit', 'How much of the ride', 'Wie viel der Fahrt', 'Quelle part de la sortie'), SPANS(), span,
      x => { span = x; at = null; picks(); again(); }));
    const zones = kind === 'power' ? POWER_ZONES() : kind === 'heart' ? HEART_ZONES() : null, name = KINDS().find(([k]) => k === kind)[1];
    fill(foot, zones && h('p', { class: 'tm-zones' }, zones.map((z, i) => h('span', {}, h('i', { style: { background: ZONES[i + 1] } }), z))),
      h('div', { class: 'tm-hint' }, h('p', { class: 'hint' }, HINTS[kind](), ' ', T('Tik op een punt om het van iedereen te lezen.', 'Tap a point to read it of everyone.',
        'Tippe auf einen Punkt, um ihn von allen zu lesen.', 'Touche un point pour le lire chez chacun.')), ABOUT[kind] && info(name, ...ABOUT[kind]())));
  };
  const moment = (e, c) => {
    const r = c.large.getBoundingClientRect(), f = (e.clientX - r.left) / r.width;
    at = f >= 0 && f < 1 ? f : null;
    read();
  };
  const share = v => fmt.pct(v), after = v => T(`na herstel ${share(v)}`, `after recovery ${share(v)}`, `nach Erholung ${share(v)}`, `après récup. ${share(v)}`);
  // Of one moment of a rider, and of all of the ride: the chosen first.
  const say = (x, p) => {
    if (!p || p.w === null) return '–';
    const heart = heartOf(x), watts = [`${Math.round(p.w)} W`, share(p.w / (x.ftp || SOME))];
    const beats = p.hr && `♡ ${Math.round(p.hr)}${heart ? ` (Z${hrZone(p.hr, heart)})` : ''}`;
    if (kind === 'curve') return watts.join(' · ');
    if (kind === 'heart') return [beats || '♡ –', p.usual && T(`verwacht ${Math.round(p.usual)}`, `expected ${Math.round(p.usual)}`, `erwartet ${Math.round(p.usual)}`,
      `attendue ${Math.round(p.usual)}`), ...watts].filter(Boolean).join(' · ');
    if (kind === 'stamina') return [p.left !== null && share(p.left), p.legs !== null && after(p.legs), p.today && todayOf(p.today), ...watts].filter(Boolean).join(' · ');
    return [...watts, p.aim > 0 && T(`doel ${Math.round(p.aim)}`, `target ${Math.round(p.aim)}`, `Ziel ${Math.round(p.aim)}`, `cible ${Math.round(p.aim)}`), beats,
      p.rpm && `${Math.round(p.rpm)} rpm`].filter(Boolean).join(' · ');
  };
  const whole = (x, n) => ({
    power: () => [T(`gem. ${n.power} W`, `avg ${n.power} W`, `Ø ${n.power} W`, `moy. ${n.power} W`), `NP ${n.np} W`, n.hr > 0 && `♡ ${n.hr}`, n.cadence > 0 && `${n.cadence} rpm`],
    heart: () => (n.hr ? [T(`♡ gem. ${n.hr}`, `♡ avg ${n.hr}`, `♡ Ø ${n.hr}`, `♡ moy. ${n.hr}`), T(`hoogste ${n.top}`, `highest ${n.top}`, `höchster ${n.top}`, `max. ${n.top}`),
      n.beats != null && signed(n.beats, '') + (x.beat ? T(' t.o.v. eigen ritten', ' vs own rides', ' ggü. eigenen Fahrten', ' vs ses sorties')
        : given(x) ? T(' t.o.v. verwacht', ' vs expected', ' ggü. erwartet', ' vs attendue')
          : T(' t.o.v. het begin', ' vs the start', ' ggü. dem Beginn', ' vs le début')),
      !heartOf(x) && T('geen max. opgegeven', 'no max given', 'kein Max. angegeben', 'pas de max. indiqué')] : []),
    stamina: () => [T(`nu ${share(n.left)}`, `now ${share(n.left)}`, `jetzt ${share(n.left)}`, `${share(n.left)} maintenant`), T(`laagste ${share(n.lowest)}`,
      `lowest ${share(n.lowest)}`, `niedrigste ${share(n.lowest)}`, `plus bas ${share(n.lowest)}`), n.today && todayOf(n.today), estimated(x)],
    curve: () => [[60, n.best60], [300, n.best300], [1200, n.best1200]].map(([s, w]) => w > 0 && `${s / 60} min ${w} W`).concat(estimated(x)),
  })[kind]().filter(Boolean).join(' · ') || '–';
  const read = () => {
    for (const [id, c] of cards) {
      const i = at === null ? -1 : Math.floor(at * c.parts.length), p = c.parts[i], x = riders.find(y => y.id === id);
      for (const e of c.box.querySelectorAll('.cursor')) { e.hidden = i < 0; e.style.left = `${((i + 0.5) / c.parts.length) * 100}%`; }
      const n = i < 0 && x && team.numbers(id, x);
      c.read.textContent = i >= 0 ? `${fmt.time(p.t)}: ${say(x, p)}` : n ? whole(x, n) : '–';
    }
  };
  function build() {
    cards = new Map();
    fill(list, riders.map(x => {
      const c = { parts: [] };
      const area = k => h('div', { class: 'area ' + k }, c[k] = h('div'), h('i', { class: 'cursor', hidden: true }));
      c.box = h('div', { class: 'tm-plots', onpointerdown: e => moment(e, c), onpointermove: e => { if (e.pointerType === 'mouse' || e.buttons) moment(e, c); },
        onpointerleave: e => { if (e.pointerType === 'mouse') { at = null; read(); } } }, c.axis = h('div', { class: 'tm-axis', 'aria-hidden': 'true' }),
        area('large'), area('small'));
      c.read = h('span', { class: 'readout' });
      cards.set(x.id, c);
      return h('section', { class: 'tm-graph', style: { '--c': hue.get(x.id) } }, h('div', { class: 'tm-top' }, h('b', {}, x.name), c.read), c.box,
        c.time = h('div', { class: 'tm-time', 'aria-hidden': 'true' }));
    }));
  }
  // The values beside a graph, [text, y], from its foot up; one too close to the last goes unsaid.
  const axis = (c, marks) => {
    let last = Infinity;
    fill(c.axis, marks.filter(([, y]) => y >= 4 && y <= 96 && last - y >= APART * 100 && ((last = y), true)).map(([text, y]) => h('span', { style: { top: `${y}%` } }, text)));
  };
  function again() {
    const key = riders.map(x => x.id + x.name).join();
    if (key !== drawn) { drawn = key; build(); }
    if (kind === 'curve') curves(); else times();
    read();
  }
  function curves() {
    const to = Math.max(60, ...riders.map(x => team.team.ridden(x.id).length)), all = riders.map(x => [x, team.curve(x.id, to)]);
    const shares = all.flatMap(([x, ps]) => ps.map(p => p.w / (x.ftp || SOME))).filter(v => v > 0);
    const range = [Math.max(0.3, Math.min(0.9, ...shares)) * 0.9, Math.max(1.6, ...shares) * 1.1];
    for (const [x, ps] of all) {
      const c = cards.get(x.id), ftp = x.ftp || SOME, at = curveAt(range);
      c.parts = ps;
      fill(c.large, curvePlot(ps, ftp, range));
      c.small.parentNode.hidden = true;
      axis(c, CURVE_LINES.map(v => [`${Math.round(v * ftp)} W`, at(v)]));
      const along = t => (100 * (0.5 + (ps.length - 1) * (Math.log(t / 5) / Math.log(to / 5)))) / ps.length; // as curve() lays its times
      fill(c.time, [5, 60, 300, 1200, 3600].filter(t => t <= to).map(t => h('span', { style: { left: `${along(t)}%` } },
        t < 60 ? `${t} s` : `${t / 60} min`)));
      c.time.classList.add('at');
    }
  }
  function times() {
    const all = riders.map(x => [x, team.slices(x.id, span, 120, x)]), top = Math.max(TOP, ...all.flatMap(([x, ps]) => ps.map(p => Math.max(p.w, p.aim) / (x.ftp || SOME))));
    const first = span ? Math.max(0, team.secs - span) : 0;
    for (const [x, ps] of all) {
      const c = cards.get(x.id), ftp = x.ftp || SOME, own = ps.map(p => p.hr).filter(Boolean), y = beatsAt(x), heart = heartOf(x);
      c.parts = ps;
      fill(c.large, kind === 'power' ? powerPlot(ps, x, top) : kind === 'heart' ? heartPlot(ps, x) : staminaPlot(ps));
      fill(c.small, kind === 'power' ? own.length > 0 && heartPlot(ps, x, true) : powerPlot(ps, x, top, 'low'));
      c.small.parentNode.hidden = kind === 'power' && !own.length;
      axis(c, kind === 'power' ? [[`${ftp} W`, 100 - 100 / top]] : kind === 'stamina' ? [['50%', 50]] : (heart ? hrBounds(heart) : [120, 150]).map(v => [Math.round(v), y(v)]));
      c.time.classList.remove('at');
      fill(c.time, h('span', {}, fmt.time(first)), h('span', {}, own.length ? `♡ ${Math.round(Math.min(...own))}–${Math.round(Math.max(...own))}` : ''),
        h('span', {}, fmt.time(first + (span || team.secs))));
    }
  }
  return { el: h('div', { class: 'tm' }, h('div', { class: 'tm-picks' }, kinds, spans), list, foot), update(now) { riders = now; if (shown !== kind) picks(); again(); } };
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
  [T('♡ ± verwacht', '♡ ± expected', '♡ ± erwartet', '♡ ± attendue'),
    T('Hoeveel slagen per minuut de hartslag boven (+) of onder (−) die ligt die bij de watts te verwachten is, gemiddeld: van eigen eerdere ritten, anders van de '
      + 'drempelhartslag, anders van het begin van deze rit.',
    'How many beats a minute the heart rate is above (+) or below (−) the one to expect at these watts, on average: from their own earlier rides, else from the '
      + 'threshold heart rate, else from the start of this ride.',
    'Wie viele Schläge pro Minute der Puls über (+) oder unter (−) dem liegt, der bei den Watt zu erwarten ist, im Schnitt: nach eigenen früheren Fahrten, sonst nach '
      + 'dem Schwellenpuls, sonst nach dem Beginn dieser Fahrt.',
    'De combien de battements par minute la fréquence dépasse (+) celle qu’on attend à ces watts, ou reste dessous (−), en moyenne : selon ses propres sorties, sinon '
      + 'la fréquence au seuil, sinon le début de cette sortie.'),
  n => n.beats ?? -Infinity, n => (n.beats == null ? '–' : signed(n.beats, ''))],
  [T('FTP vandaag', 'FTP today', 'FTP heute', 'FTP du jour'), T('Hoeveel van de FTP er vandaag is, zoals het hart het zegt: 90% is dat dezelfde watts meer kosten dan '
    + 'anders. Een paar procent verschil is gewoon.',
  'How much of the FTP there is today, as the heart has it: at 90% the same watts cost more than usual. A few per cent off is normal.',
  'Wie viel von der FTP heute da ist, wie das Herz es zeigt: Bei 90% kosten dieselben Watt mehr als sonst. Ein paar Prozent Abweichung sind normal.',
  'La part de la FTP disponible aujourd’hui, selon le cœur : à 90%, les mêmes watts coûtent plus que d’habitude. Quelques pour cent d’écart sont normaux.'),
  n => n.today ?? -1, n => (n.today ? fmt.pct(n.today) : '–')],
  [T('stamina', 'stamina', 'Stamina', 'réserve'), T('Wat iemand nu nog over heeft, en het laagste in deze rit: een schatting uit de watts en de hartslag.',
    'What someone has left now, and the lowest in this ride: an estimate from the watts and the heart rate.', 'Was jemand jetzt noch übrig hat, und das Niedrigste '
      + 'dieser Fahrt: eine Schätzung aus Watt und Puls.', 'Ce qu’il reste maintenant, et le plus bas de cette sortie : une estimation selon les watts et la FC.'),
  n => n.left, n => `${fmt.pct(n.left)} · ${fmt.pct(n.lowest)}`],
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

const ANY = ['drift', 'beats', 'on', 'left', 'lowest']; // 0 and less are values too, not a number that is missing
const SHARES = ['if', 'today', 'drift', 'share', 'left', 'lowest']; // not in whole numbers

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
    [T('Hartslag boven verwacht', 'Heart rate over expected', 'Puls über erwartet', 'FC au-dessus de l’attendue'), of(n => n.beats)],
    [T('FTP vandaag (%)', 'FTP today (%)', 'FTP heute (%)', 'FTP du jour (%)'), of(n => n.today && Math.round(n.today * 100))],
    [T('Stamina aan het eind (%)', 'Stamina at the end (%)', 'Stamina am Ende (%)', 'Réserve à la fin (%)'), of(n => Math.round(n.left * 100))],
    [T('Laagste stamina (%)', 'Lowest stamina (%)', 'Niedrigste Stamina (%)', 'Réserve la plus basse (%)'), of(n => Math.round(n.lowest * 100))],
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
    const mean = Object.fromEntries([...keys].map(k => { const v = have.map(n => n[k]).filter(y => typeof y === 'number' && (y > 0 || ANY.includes(k)));
      const m = v.length ? v.reduce((a, b) => a + b, 0) / v.length : ['drift', 'beats'].includes(k) ? null : 0;
      return [k, m === null || SHARES.includes(k) ? m : Math.round(m)]; }));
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

// What is left, and what changed of late, in a few words and arrows: off target for how long, the watts and the heart against half a minute ago.
export function changed(team, x) {
  const { id } = x, { secs, way } = team.off(id), c = team.change(id), [left, , , today] = team.stamina(id, x).out.at(-1) || [], out = [];
  if (left != null) out.push(`${T('stamina', 'stamina', 'Stamina', 'réserve')} ${fmt.pct(left)}`);
  if (today < LESS) out.push(todayOf(today));
  const under = Math.floor(secs / 5) * 5;
  if (secs >= 10) out.push(way > 0 ? T(`${fmt.time(under)} onder doel`, `${fmt.time(under)} under target`, `${fmt.time(under)} unter Ziel`, `${fmt.time(under)} sous la cible`)
    : T(`${fmt.time(under)} boven doel`, `${fmt.time(under)} over target`, `${fmt.time(under)} über Ziel`, `${fmt.time(under)} au-dessus`));
  if (c?.power != null && Math.abs(c.power) >= 8) out.push(h('span', {}, icon(c.power > 0 ? 'up' : 'down'), `${Math.abs(c.power)} W`));
  if (c?.hr != null && Math.abs(c.hr) >= 3) out.push(h('span', {}, icon(c.hr > 0 ? 'up' : 'down'), `♡ ${Math.abs(c.hr)}`));
  return out;
}
