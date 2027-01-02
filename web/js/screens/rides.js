// After the ride: the numbers, and where they go. And the rides before it.
import { KEPT, backup, merge, read, settle, zip } from '../engine/backup.js';
import { encode } from '../engine/fit.js';
import { EFFORTS, against, countWith, describe, efforts, ftpFrom, ftpTrend, hrTimes, load, powerRecords, topHeart, totals, zoneTimes } from '../engine/history.js';
import { apart } from '../engine/kit.js';
import { BADGES, earned, ranking, result, roadRecords, streak, update } from '../engine/race.js';
import { fits } from '../engine/workout.js';
import { changeMe, relearn } from '../main.js';
import { got, net } from '../net.js';
import { myFtp, myMaxHr, myNumbers } from '../session.js';
import { me, rides, store } from '../store.js';
import { sensors } from '../ble/sensors.js';
import * as endurain from '../endurain.js';
import * as icu from '../intervals.js';
import * as strava from '../strava.js';
import { WENT } from '../roads.js';
import { auto, endurainSheet, intervalsSheet, linkSheet, stravaSheet } from './links.js';
import { T, ZONES, btn, choice, ended, fill, fmt, h, headed, info, lang, note, saveFile, sheet, toggle } from '../ui.js';
import { ftpSteps, heights, loadLines, rideGraphs, zoneBars } from './graphs.js';
import { track } from './map.js';
import { ask, meaning } from '../words.js';
import { groupSheet } from './coach.js';

const GARMIN = 'https://connect.garmin.com/app/import-data';
const STRAVA = 'https://www.strava.com/upload/select';
// The rides that went by themselves, this time the app is open: once each.
const sent = new Set();
// Why a ride did not go, in a few words.
const whyNot = (code, name) => ({
  link: T(`Koppel ${name} opnieuw en verstuur dan nog eens.`, `Connect ${name} again, then send once more.`,
    `Verknüpfe ${name} neu und sende dann noch einmal.`, `Reconnecte ${name}, puis renvoie.`),
  busy: T(`${name} is nog bezig. Kijk daar over een minuut.`, `${name} is still working. Look there in a minute.`,
    `${name} ist noch dabei. Schau dort in einer Minute nach.`, `${name} n’a pas fini. Regarde là-bas dans une minute.`),
  scope: T('Deze sleutel mag geen ritten toevoegen. Maak er een met ‘Activiteitsbestanden uploaden’.',
    'This key may not add rides. Make one with ‘Upload activity files’.',
    'Dieser Schlüssel darf keine Fahrten hinzufügen. Erstelle einen mit „Upload activity files“.',
    'Cette clé n’a pas le droit d’ajouter des sorties. Crée-en une avec « Upload activity files ».'),
  invalid_file: T('Endurain kon dit bestand niet lezen.', 'Endurain could not read this file.',
    'Endurain konnte diese Datei nicht lesen.', 'Endurain n’a pas pu lire ce fichier.'),
  address: T('Je Endurain is op dit adres niet te bereiken. Kijk het na bij Apps koppelen.', 'Your Endurain cannot be reached at this address. Check it in Link accounts.',
    'Dein Endurain ist unter dieser Adresse nicht erreichbar. Prüfe sie bei Konten verknüpfen.',
    'Ton Endurain est injoignable à cette adresse. Vérifie-la dans Lier des comptes.'),
})[code] || T('Versturen lukt niet. De rit blijft hier bewaard.', 'Sending failed. The ride stays saved here.',
  'Senden klappt nicht. Die Fahrt bleibt hier gespeichert.', 'L’envoi a échoué. La sortie reste enregistrée ici.') + ` (${code})`;
// a, b or c.
const or = list => list.flatMap((x, i) => (i ? [i === list.length - 1 ? T(' of ', ' or ', ' oder ', ' ou ') : ', ', x] : [x]));
// A file's name with the local time, so it is easy to find among the downloads.
const two = n => String(n).padStart(2, '0');
const stamp = (t, clock = true) => {
  const d = new Date(t);
  return `indoor-tourist-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` + (clock ? `-${two(d.getHours())}${two(d.getMinutes())}` : '');
};

// ---------- the race ----------

// A climb or the sprint, by its id: k1, k2, …, s; with its length and height.
function stretchName(id, segs = []) {
  const x = segs.find(o => o.id === id);
  const name = id === 's' ? T('Sprint', 'Sprint', 'Sprint', 'Sprint') : id === 'fin' ? T('Finish', 'Finish', 'Ziel', 'Arrivée')
    : T(`Klim ${id.slice(1)}`, `Climb ${id.slice(1)}`, `Anstieg ${id.slice(1)}`, `Montée ${id.slice(1)}`);
  if (!x) return name;
  return name + ' · ' + (x.kind === 'sprint' ? T('de laatste 500 m', 'the last 500 m', 'die letzten 500 m', 'les 500 derniers mètres')
    : `${fmt.km(x.to - x.from)} km, ${x.gain} m`);
}
// How far behind: tenths under 10 s, minutes from one.
const behindOf = x => '+' + (x < 60 ? `${fmt.num(x, x < 10 ? 1 : 0)} s` : fmt.time(x));
const nth = n => T(`${n}e`, n + (Math.floor(n / 10) % 10 === 1 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'), `${n}.`, n === 1 ? '1er' : `${n}e`);

// The riders of a race, each with a colour they are told apart by.
const told = riders => { const c = apart(riders.map(r => r.color)); return riders.map((r, i) => ({ ...r, hue: c[i] })); };
// A rider in a list of places: the place, the jersey, the name.
const placed = (r, n, end) => h('li', { class: r.me ? 'me' : '' }, h('span', { class: 'n' }, n || '–'),
  h('i', { class: 'jersey', style: { '--c': r.hue } }),
  h('span', { class: 'grow' }, h('b', {}, r.name, r.me && T(' (jij)', ' (you)', ' (du)', ' (toi)')), r.tag && h('small', {}, r.tag)), h('span', { class: 'nums' }, end));

// Who was in first, the gaps, who is not in; and whether it was on real watts.
export function raceBoard(x) {
  if (!x?.line || x.riders.length < 2) return null;
  const est = x.even && x.riders.some(r => r.est);
  return h('div', { class: 'board' }, h('h2', {}, T('Uitslag', 'Result', 'Ergebnis', 'Résultat')),
    h('ol', { class: 'places' }, result(told(x.riders)).map((r, i) => placed({ ...r, tag: x.even && r.est && T('FTP geschat', 'FTP estimated',
      'FTP geschätzt', 'FTP estimée') }, r.place,
      !r.place ? T('niet binnen', 'not in', 'nicht im Ziel', 'pas arrivé') : i ? behindOf(r.behind) : fmt.time(r.secs)))),
    h('p', { class: 'hint' }, x.even
      ? [T('Op FTP %-niveau: ieders snelheid volgde de eigen FTP.', 'On the FTP % level: everyone’s speed followed their own FTP.',
        'Auf FTP-%-Niveau: Die Geschwindigkeit folgte der eigenen FTP.', 'Au niveau en % de FTP : la vitesse de chacun suivait sa propre FTP.'),
        info(T('Op FTP %-niveau', 'On the FTP % level', 'Auf FTP-%-Niveau', 'Au niveau en % de FTP'),
          T('Het gewicht telde niet. Een te lage FTP rijdt dan sneller.', 'The weight did not count. An FTP set too low then rides faster.',
            'Das Gewicht zählte nicht. Mit einer zu niedrigen FTP fährt man dann schneller.',
            'Le poids ne comptait pas. Une FTP trop basse fait alors rouler plus vite.'),
          est && T('Bij wie ‘FTP geschat’ staat, kan het verschil daarin zitten.', 'Where it says ‘FTP estimated’, the difference may lie there.',
            'Wo „FTP geschätzt“ steht, kann der Unterschied daran liegen.', 'Là où il est écrit « FTP estimée », la différence peut venir de là.'))]
      : T('Ieders gewicht telde, zoals buiten.', 'Everyone’s weight counted, as outside.',
        'Das Gewicht aller zählte, wie draußen.', 'Le poids de chacun comptait, comme dehors.')));
}

// The climbs and the sprint: who was quickest of the group.
export function stretchBoard(x) {
  const segs = (x?.segs || []).map(o => ({ ...o, rank: ranking(told(x.riders), o.id) })).filter(o => o.rank.length > 1);
  if (!segs.length) return null;
  return h('div', { class: 'board' }, h('h2', {}, T('Klimmen en sprint', 'Climbs and sprint', 'Anstiege und Sprint', 'Montées et sprint')), segs.map(o => {
    const mine = o.rank.findIndex(r => r.me);
    const top = o.rank.slice(0, 3);
    return h('div', { class: 'stretch' }, h('b', {}, stretchName(o.id, x.segs)),
      h('ol', { class: 'places' }, top.map((r, i) => placed(r, i + 1, i ? behindOf(r.secs - top[0].secs) : fmt.time(r.secs))),
        mine >= 3 && placed(o.rank[mine], mine + 1, behindOf(o.rank[mine].secs - top[0].secs))));
  }));
}

// My times: each lap, climb, sprint and the finish, against my record.
function timesBoard(m) {
  if (!m.records?.length) return null;
  let lap = 0;
  // Counted once, outside T: it takes both words as they are made.
  const next = () => { const n = ++lap; return T(`Ronde ${n}`, `Lap ${n}`, `Runde ${n}`, `Tour ${n}`); };
  return h('div', { class: 'board' }, headed('h2', T('Jouw tijden', 'Your times', 'Deine Zeiten', 'Tes temps'), !m.demo && !m.wind && info(T('Jouw tijden', 'Your times',
    'Deine Zeiten', 'Tes temps'),
    T('Je records staan op dit apparaat. PR: sneller dan ooit hier.', 'Your records stay on this device. PR: faster than ever here.',
      'Deine Rekorde bleiben auf diesem Gerät. PR: schneller als je zuvor hier.',
      'Tes records restent sur cet appareil. PR : plus vite que jamais ici.'))),
    h('ul', { class: 'times' }, m.records.map(p => h('li', {},
      h('span', { class: 'grow' }, p.id === 'lap' ? (p.end ? T('De hele route', 'The whole route', 'Die ganze Strecke', 'Tout le parcours') : next())
        : p.id === 'fin' && m.race?.line ? T(`Finish · ${fmt.km(m.race.line)} km`, `Finish · ${fmt.km(m.race.line)} km`,
          `Ziel · ${fmt.km(m.race.line)} km`, `Arrivée · ${fmt.km(m.race.line)} km`) : stretchName(p.id, m.race?.segs)),
      h('span', { class: 'nums' }, fmt.time(p.secs)),
      m.demo || m.wind ? null : p.pr ? h('em', {}, T('PR!', 'PR!', 'PR!', 'PR !'))
        : h('small', {}, p.was ? T(`record ${fmt.time(p.was)}`, `record ${fmt.time(p.was)}`, `Rekord ${fmt.time(p.was)}`, `record ${fmt.time(p.was)}`)
        : T('eerste keer', 'first time', 'erstes Mal', 'première fois'))))),
    (m.demo || m.wind) && h('p', { class: 'hint' }, m.demo ? T('Van de proeftrainer: geen records van jou.', 'Ridden by the demo trainer: no records of yours.',
      'Vom Demo-Trainer: keine Rekorde von dir.', 'Avec le home-trainer démo : pas de records à toi.')
      : T('Met wind gereden: zo’n rit geeft geen records.', 'Ridden in a wind: such a ride sets no records.',
        'Mit Wind gefahren: So eine Fahrt gibt keine Rekorde.', 'Roulée avec du vent : une telle sortie ne donne pas de records.')));
}

// What riding earns, in a few words.
const badgeName = b => ({
  first: T('Eerste rit', 'First ride', 'Erste Fahrt', 'Première sortie'), group: T('Eerste groepsrit', 'First group ride',
    'Erste Gruppenfahrt', 'Première sortie de groupe'), finish: T('Over de streep', 'Over the line', 'Über die Linie', 'Ligne franchie'),
  win: T('Gewonnen', 'A win', 'Gewonnen', 'Victoire'), pr: T('Een record', 'A record', 'Ein Rekord', 'Un record'), km100: '100 km', km1000: '1000 km',
  weeks4: T('4 weken op rij', '4 weeks in a row', '4 Wochen in Folge', '4 semaines d’affilée'), weeks12: T('12 weken op rij', '12 weeks in a row',
    '12 Wochen in Folge', '12 semaines d’affilée'),
})[b];
const badges = list => h('ul', { class: 'badges' }, list.map(b => h('li', {}, badgeName(b))));

// ---------- the numbers ----------

// A number and what it is; one with `about` is tapped for what it means.
const stat = (v, unit, label, about) => h(about ? 'button' : 'div', { type: about && 'button', class: 'stat' + (about ? ' term' : ''), onclick: about },
  h('strong', {}, v, unit && h('small', {}, unit)), h('span', {}, label));

export const POWER_ZONES = () => [T('Herstel', 'Recovery', 'Erholung', 'Récupération'),
  T('Duur', 'Endurance', 'Ausdauer', 'Endurance'), 'Tempo', T('Drempel', 'Threshold', 'Schwelle', 'Seuil'), 'VO2max', T('Anaeroob', 'Anaerobic', 'Anaerob', 'Anaérobie'),
  'Sprint'].map((x, i) => `${i + 1} ${x}`);
export const HEART_ZONES = () => [T('Herstel', 'Recovery', 'Erholung', 'Récupération'), T('Duur', 'Endurance', 'Ausdauer', 'Endurance'),
  'Tempo', T('Drempel', 'Threshold', 'Schwelle', 'Seuil'), T('Maximaal', 'Maximum', 'Maximal', 'Maximum')]
  .map((x, i) => `${i + 1} ${x}`);
const effortName = d => (d < 60 ? `${d} s` : `${d / 60} min`);
// How hard it felt, 1 to 10 (Borg's CR10, as a session RPE).
const FELT = () => [T('heel licht', 'very easy', 'sehr leicht', 'très facile'),
  T('licht', 'easy', 'leicht', 'facile'), T('matig', 'moderate', 'mäßig', 'modéré'), T('wat zwaar', 'somewhat hard', 'etwas schwer', 'un peu dur'),
    T('zwaar', 'hard', 'schwer', 'dur'),
  T('echt zwaar', 'really hard', 'richtig schwer', 'vraiment dur'),
    T('erg zwaar', 'very hard', 'sehr schwer', 'très dur'), T('heel erg zwaar', 'very, very hard', 'sehr, sehr schwer', 'très, très dur'),
      T('bijna alles', 'nearly all you had', 'fast alles', 'presque à fond'),
  T('alles wat je had', 'all you had', 'alles, was du hattest', 'à fond, tout donné')];

// What NP, IF and TSS mean (words.js), and what they were in this ride.
const guessed = m => m.est && T('Je FTP is geschat, dus dit getal ook.', 'Your FTP is estimated, so this number is too.',
  'Deine FTP ist geschätzt, also dieser Wert auch.', 'Ta FTP est estimée, donc cette valeur aussi.');
const IF = (ride, est) => meaning('if', T(`In deze rit: ${ride.stats.np} W gedeeld door je ${est}FTP van ${ride.meta.ftp} W.`,
  `In this ride: ${ride.stats.np} W divided by your ${est}FTP of ${ride.meta.ftp} W.`,
  `Bei dieser Fahrt: ${ride.stats.np} W geteilt durch deine ${est}FTP von ${ride.meta.ftp} W.`,
  `Dans cette sortie : ${ride.stats.np} W divisés par ta FTP ${est}de ${ride.meta.ftp} W.`), guessed(ride.meta));
const TSS = m => meaning('tss', guessed(m));

// Power, the heart and the legs, on one time.
function graphBoard(ride, est, more) {
  const { samples, stats: s, meta: m } = ride;
  const head = (name, text, about) => h('p', { class: 'hint' }, h('b', {}, name), ' · ', text, about);
  return h('div', { class: 'board' },
    rideGraphs(samples, { ftp: m.ftp || 200, map: m.map }, {
      power: head(T('Vermogen', 'Power', 'Leistung', 'Puissance'), T(`gemiddeld ${s.power} W, hoogste ${s.maxPower} W`, `average ${s.power} W, highest ${s.maxPower} W`,
        `Durchschnitt ${s.power} W, höchste ${s.maxPower} W`, `moyenne ${s.power} W, max. ${s.maxPower} W`),
        info(T('De lijnen', 'The lines', 'Die Linien', 'Les courbes'), T(`Over de gereden tijd. De streepjes zijn je ${est}FTP, ${m.ftp} W; de kleur is de zone.`,
          `Over the time ridden. The dashes are your ${est}FTP, ${m.ftp} W; the colour is the zone.`,
          `Über die gefahrene Zeit. Die Striche sind deine ${est}FTP, ${m.ftp} W; die Farbe ist die Zone.`,
          `Sur le temps roulé. Les pointillés sont ta FTP ${est}(${m.ftp} W) ; la couleur est la zone.`))),
      hr: s.hr > 0 && head(T('Hartslag', 'Heart rate', 'Puls', 'Fréquence cardiaque'), T(`gemiddeld ${s.hr}, hoogste ${s.maxHr}`, `average ${s.hr}, highest ${s.maxHr}`,
        `Durchschnitt ${s.hr}, höchster ${s.maxHr}`, `moyenne ${s.hr}, max. ${s.maxHr}`)),
      cadence: s.cadence > 0 && head(T('Trapfrequentie', 'Cadence', 'Trittfrequenz', 'Cadence'),
        T(`gemiddeld ${s.cadence} rpm`, `average ${s.cadence} rpm`, `Durchschnitt ${s.cadence} rpm`, `moyenne ${s.cadence} rpm`)),
    }),
    more && h('p', { class: 'hint' }, T('Je FTP is geschat. Doe de FTP-test bij Trainingen, of zet je eigen FTP bij Instellingen.',
      'Your FTP is estimated. Do the FTP test in Workouts, or set your own FTP in Settings.',
      'Deine FTP ist geschätzt. Mach den FTP-Test bei Trainings, oder trag deine eigene FTP in den Einstellungen ein.',
      'Ta FTP est estimée. Fais le test FTP dans Entraînements, ou indique ta propre FTP dans les Réglages.')));
}

// The FTP a ride speaks for, against the FTP it was ridden with. Taken only
// from the newest ride, while the FTP is still that one: an older ride, or
// one after which the FTP was set, speaks of then.
function ftpNews(ride, last) {
  const m = ride.meta;
  const x = ftpFrom(ride, m.ftp || myFtp());
  return x && { ...x, taken: me.ftp === x.ftp, offer: me.ftp !== x.ftp && last && m.ftp === myFtp() && (!!me.ftp || !myNumbers()?.ftp) };
}

// The FTP this ride speaks for, to take; or why a test gives none. A test
// taken counts with its FTP from then on (countWith), and is kept so.
function ftpBoard(ride, x) {
  const m = ride.meta;
  const now = myFtp();
  const take = x?.offer ? btn(T(`Reken voortaan met ${x.ftp} W`, `Use ${x.ftp} W from now on`,
    `Ab jetzt mit ${x.ftp} W rechnen`, `Utiliser ${x.ftp} W désormais`), () => {
    if (x.by === 'ramp') {
      countWith(ride, x.ftp);
      rides.put(ride).catch(() => note(T('Bewaren lukt niet.', 'Saving failed.', 'Speichern klappt nicht.', 'L’enregistrement a échoué.'), { kind: 'bad' }));
    }
    changeMe(x.by === 'ramp' ? { ftp: x.ftp, map: x.best } : { ftp: x.ftp });
    note(T('Aangepast.', 'Changed.', 'Geändert.', 'Modifié.'));
  }, { cls: 'go' }) : x && h('p', {}, me.ftp ? T(`Je FTP staat nu op ${now} W.`, `Your FTP is now ${now} W.`,
    `Deine FTP steht jetzt auf ${now} W.`, `Ta FTP est maintenant de ${now} W.`)
    : T(`Je FTP is nu geschat op ${now} W.`, `Your FTP is now estimated at ${now} W.`,
      `Deine FTP ist jetzt auf ${now} W geschätzt.`, `Ta FTP est maintenant estimée à ${now} W.`));
  const cls = 'board' + (x?.offer || x?.taken ? ' alert' : '');
  // The FTP, and the best minute it comes from: work above FTP leans on it.
  if (x?.by === 'ramp') {
    return h('div', { class: cls }, h('p', {},
      h('b', {}, T(`Je FTP volgens deze test: ${x.ftp} W. `, `Your FTP by this test: ${x.ftp} W. `,
        `Deine FTP nach diesem Test: ${x.ftp} W. `, `Ta FTP d’après ce test : ${x.ftp} W. `)),
      T(`Dat is 75% van je beste minuut op de trappen, ${x.best} W.`, `That is 75% of your best minute on the stairs, ${x.best} W.`,
        `Das sind 75% deiner besten Minute auf den Stufen, ${x.best} W.`, `C’est 75% de ta meilleure minute sur les paliers, ${x.best} W.`),
      m.top && T(' Je hebt de hele test uitgereden, dus hij is minstens zo hoog. Doe hem nog eens met deze FTP.',
        ' You rode the whole test, so it is at least this high. Do it again with this FTP.',
        ' Du bist den ganzen Test zu Ende gefahren, also ist sie mindestens so hoch. Mach ihn mit dieser FTP noch einmal.',
        ' Tu as fini le test entier, elle est donc au moins aussi haute. Refais-le avec cette FTP.')), take);
  }
  if (x) {
    return h('div', { class: cls }, h('p', {},
      h('b', {}, x.offer ? T(`Je FTP is waarschijnlijk hoger: ${x.ftp} W. `, `Your FTP is probably higher: ${x.ftp} W. `,
        `Deine FTP ist wahrscheinlich höher: ${x.ftp} W. `, `Ta FTP est sans doute plus haute : ${x.ftp} W. `)
        : x.taken ? T(`Je FTP volgens deze rit: ${x.ftp} W. `, `Your FTP by this ride: ${x.ftp} W. `,
          `Deine FTP nach dieser Fahrt: ${x.ftp} W. `, `Ta FTP d’après cette sortie : ${x.ftp} W. `)
          : T(`Volgens deze rit was je FTP toen ${x.ftp} W. `, `By this ride your FTP was ${x.ftp} W back then. `,
            `Nach dieser Fahrt war deine FTP damals ${x.ftp} W. `, `D’après cette sortie, ta FTP était alors de ${x.ftp} W. `)),
      T(`Dat is 95% van je beste 20 minuten in deze rit, ${x.best} W.`, `That is 95% of your best 20 minutes in this ride, ${x.best} W.`,
        `Das sind 95% deiner besten 20 Minuten bei dieser Fahrt, ${x.best} W.`,
        `C’est 95% de tes 20 meilleures minutes de cette sortie, ${x.best} W.`),
      x.offer && (me.ftp ? T(` Je FTP staat op ${now} W.`, ` Your FTP is set at ${now} W.`, ` Deine FTP steht auf ${now} W.`, ` Ta FTP est réglée à ${now} W.`)
        : T(` Je FTP is geschat op ${now} W.`, ` Your FTP is estimated at ${now} W.`, ` Deine FTP ist auf ${now} W geschätzt.`, ` Ta FTP est estimée à ${now} W.`))),
    take);
  }
  // A ramp test: no FTP, unless it was ridden as one, and then why.
  const off = m.test && {
    skip: T('Er zijn stappen overgeslagen. De rekenregel klopt alleen als je de warming-up en elke trap rijdt.',
      'Steps were skipped. The rule only holds when you ride the warm-up and every stair.',
      'Es wurden Schritte übersprungen. Die Rechnung stimmt nur, wenn du das Aufwärmen und jede Stufe fährst.',
      'Des étapes ont été sautées. Le calcul n’est juste que si tu fais l’échauffement et chaque palier.'),
    level: T('De training stond niet op 100%, dus de trappen waren niet die van de test.', 'The workout was not at 100%, so the stairs were not those of the test.',
      'Das Training stand nicht auf 100%, also waren die Stufen nicht die des Tests.',
      'L’entraînement n’était pas à 100%, les paliers n’étaient donc pas ceux du test.'),
    hr: T('Een hartslagplafond hield je watts tegen.', 'A heart rate ceiling held your watts back.',
      'Eine Pulsgrenze hat deine Watt gebremst.', 'Un plafond de fréquence cardiaque a retenu tes watts.'),
    changed: T('In deze versie van de test zijn de trappen veranderd. Alleen de warming-up en het uitrijden mogen anders.',
      'In this version of the test the stairs were changed. Only the warm-up and the cool-down may differ.',
      'In dieser Version des Tests sind die Stufen geändert. Nur das Aufwärmen und das Ausfahren dürfen anders sein.',
      'Dans cette version du test, les paliers ont été changés. Seuls l’échauffement et le retour au calme peuvent différer.'),
    short: T('Je stopte voordat de trappen echt begonnen. De rekenregel heeft er minstens vier nodig.',
      'You stopped before the stairs really began. The rule needs at least four of them.',
      'Du hast aufgehört, bevor die Stufen richtig begannen. Die Rechnung braucht mindestens vier davon.',
      'Tu t’es arrêté avant que les paliers commencent vraiment. Le calcul en demande au moins quatre.'),
  }[m.off];
  return off ? h('div', { class: 'board alert' }, h('p', {}, h('b', {},
    T('Geen FTP uit deze test. ', 'No FTP from this test. ', 'Keine FTP aus diesem Test. ', 'Pas de FTP avec ce test. ')), off)) : null;
}

// After a ramp test, ridden until one can do no more: a heart rate over the
// maximum the app counts with is a better one, to take; the ride's own zones
// count with it then too.
function heartBoard(ride, last) {
  const top = Math.min(230, topHeart(ride.samples)), now = myMaxHr();
  if (!last || !ride.meta.test || top <= now) return null;
  return h('div', { class: 'board alert' }, h('p', {}, h('b', {},
    T(`Je hartslag kwam tot ${top}. `, `Your heart rate went up to ${top}. `, `Dein Puls ging bis ${top}. `, `Ta fréquence cardiaque est montée à ${top}. `)),
    me.maxhr ? T(`Je maximum staat op ${now}.`, `Your maximum is set at ${now}.`, `Dein Maximum steht auf ${now}.`, `Ton maximum est réglé à ${now}.`)
      : T(`Je maximum was geschat op ${now}.`, `Your maximum was estimated at ${now}.`, `Dein Maximum war auf ${now} geschätzt.`, `Ton maximum était estimé à ${now}.`)),
  btn(T(`Reken voortaan met ${top} als maximum`, `Use ${top} as your maximum from now on`,
    `Ab jetzt mit ${top} als Maximum rechnen`, `Utiliser ${top} comme maximum désormais`), () => {
    Object.assign(ride.meta, { maxhr: top, hrEst: false });
    rides.put(ride).catch(() => note(T('Bewaren lukt niet.', 'Saving failed.', 'Speichern klappt nicht.', 'L’enregistrement a échoué.'), { kind: 'bad' }));
    changeMe({ maxhr: top });
    note(T('Aangepast.', 'Changed.', 'Geändert.', 'Modifié.'));
  }, { cls: 'go' }));
}

// The best of each effort; PR: more than in any ride before it.
function effortBoard(ride, before) {
  const e = efforts(ride);
  const kg = ride.meta.kg;
  const list = EFFORTS.filter(d => e[d] > 0);
  if (!list.length) return null;
  return h('div', { class: 'board' }, headed('h2', T('Je beste vermogens', 'Your best powers', 'Deine besten Leistungen', 'Tes meilleures puissances'),
    info(T('Je beste vermogens', 'Your best powers', 'Deine besten Leistungen', 'Tes meilleures puissances'),
    T('Het hoogste gemiddelde over zo lang in deze rit. PR: meer dan ooit op dit apparaat.',
      'The highest average over that long in this ride. PR: more than ever on this device.',
      'Der höchste Durchschnitt über diese Dauer bei dieser Fahrt. PR: mehr als je zuvor auf diesem Gerät.',
      'La plus haute moyenne sur cette durée dans cette sortie. PR : plus que jamais sur cet appareil.'))),
    h('ul', { class: 'times' }, list.map(d => h('li', {}, h('span', { class: 'grow' }, effortName(d)),
      h('span', { class: 'nums' }, `${e[d]} W`), kg > 0 && h('small', {}, `${fmt.num(e[d] / kg, 1)} W/kg`),
      before?.[d] && (e[d] > before[d].watts ? h('em', {}, 'PR!') : h('small', {}, `record ${before[d].watts} W`))))));
}

// The intervals against their target, as they were counted on the bike.
function repBoard(ride) {
  const reps = ride.meta.reps || [];
  const list = against(ride.samples, reps);
  if (!list.length) return null;
  const how = x => (!x.aim ? T('alles', 'all out', 'alles', 'à fond') : x.state === 'good' ? T('op doel', 'on target', 'auf Zielwert', 'dans la cible')
    : `${x.watts > x.aim ? '+' : '−'}${Math.abs(x.watts - x.aim)} W`);
  return h('div', { class: 'board' }, headed('h2', T('Intervallen', 'Intervals', 'Intervalle', 'Intervalles'), info(T('Intervallen', 'Intervals',
    'Intervalle', 'Intervalles'),
    T('Je gemiddelde in elk interval, tegen het doel dat je toen had. Op doel: hooguit 5% ernaast, of 8 W als dat meer is.',
      'Your average in each interval, against the target you had then. On target: at most 5% off, or 8 W if that is more.',
      'Dein Durchschnitt in jedem Intervall, gegen das Ziel, das du da hattest. Auf Zielwert: höchstens 5% daneben, oder 8 W, wenn das mehr ist.',
      'Ta moyenne dans chaque intervalle, face à la cible du moment. Dans la cible : à 5% près au plus, ou 8 W si c’est davantage.'))),
    h('ol', { class: 'places reps' }, list.map(x => h('li', {}, h('span', { class: 'n' }, x.n),
      h('span', { class: 'grow' }, h('b', {}, `${x.watts} W`), h('small', {}, [fmt.time(x.secs), x.aim && T(`doel ${x.aim} W`, `target ${x.aim} W`,
        `Ziel ${x.aim} W`, `cible ${x.aim} W`),
        x.hr && `♡ ${x.hr}`, x.cadence && `${x.cadence} rpm`].filter(Boolean).join(' · '))),
      h('span', { class: 'nums ' + x.state }, how(x))))),
    list.length < reps.length && h('p', { class: 'hint' }, T(`${list.length} van de ${reps.length} gereden.`, `${list.length} of the ${reps.length} ridden.`,
      `${list.length} von ${reps.length} gefahren.`, `${list.length} roulés sur ${reps.length}.`)));
}

// The time in each zone, of power and of the heart.
function zoneBoard(ride, est) {
  const { samples, meta: m, stats: s } = ride;
  // A ride kept before it had them: the heart as it is known now.
  const heart = m.maxhr ? { max: m.maxhr, lthr: m.lthr || 0 } : { max: myMaxHr(), lthr: me.lthr || 0 };
  const guessed = m.maxhr ? m.hrEst : !me.maxhr;
  return h('div', { class: 'board' }, h('h2', {}, T('Tijd per zone', 'Time in each zone', 'Zeit pro Zone', 'Temps par zone')),
    zoneBars(zoneTimes(samples, m.ftp, m.map, me.pzones), POWER_ZONES(), ZONES.slice(1)),
    h('p', { class: 'hint' }, me.pzones ? T(`Je eigen zones, van je ${est}FTP, ${m.ftp} W.`, `Your own zones, of your ${est}FTP, ${m.ftp} W.`,
      `Deine eigenen Zonen, nach deiner ${est}FTP, ${m.ftp} W.`, `Tes propres zones, selon ta FTP ${est}(${m.ftp} W).`)
      : fits(m.ftp, m.map) ? T(`Zones van je ${est}FTP, ${m.ftp} W; erboven leunen ze op je beste minuut, ${m.map} W, zoals je doelen.`,
      `Zones of your ${est}FTP, ${m.ftp} W; above it they lean on your best minute, ${m.map} W, as your targets do.`,
      `Zonen deiner ${est}FTP, ${m.ftp} W; darüber richten sie sich nach deiner besten Minute, ${m.map} W, wie deine Ziele.`,
      `Zones de ta FTP ${est}(${m.ftp} W) ; au-dessus, elles s’appuient sur ta meilleure minute, ${m.map} W, comme tes cibles.`)
      : T(`Zones van je ${est}FTP, ${m.ftp} W.`, `Zones of your ${est}FTP, ${m.ftp} W.`,
        `Zonen deiner ${est}FTP, ${m.ftp} W.`, `Zones de ta FTP ${est}(${m.ftp} W).`), ask('zones')),
    s.hr > 0 && [h('h3', {}, T('Hartslag', 'Heart rate', 'Puls', 'Fréquence cardiaque')), zoneBars(hrTimes(samples, { ...heart, own: me.hzones }), HEART_ZONES(), ZONES.slice(1)),
      h('p', { class: 'hint' }, me.hzones ? T('Je eigen zones.', 'Your own zones.', 'Deine eigenen Zonen.', 'Tes propres zones.')
        : heart.lthr ? T(`Zones van je drempelhartslag, ${heart.lthr}.`, `Zones of your threshold heart rate, ${heart.lthr}.`,
        `Zonen deines Schwellenpulses, ${heart.lthr}.`, `Zones de ta fréquence cardiaque au seuil, ${heart.lthr}.`)
        : guessed ? T(`Zones van je geschatte maximale hartslag, ${heart.max}. Vul hem in bij Instellingen.`,
          `Zones of your estimated maximum heart rate, ${heart.max}. Fill it in in Settings.`,
          `Zonen deines geschätzten Maximalpulses, ${heart.max}. Trag ihn in den Einstellungen ein.`,
          `Zones de ta fréquence cardiaque maximale estimée, ${heart.max}. Indique-la dans les Réglages.`)
          : T(`Zones van je maximale hartslag, ${heart.max}.`, `Zones of your maximum heart rate, ${heart.max}.`,
            `Zonen deines Maximalpulses, ${heart.max}.`, `Zones de ta fréquence cardiaque maximale, ${heart.max}.`))]);
}

// Where the road went, from above, and its heights. The map is made once
// for each ride: a redraw of the page keeps its tiles.
const maps = new WeakMap();
function roadBoard(ride, tiles) {
  if (!maps.has(ride.samples)) maps.set(ride.samples, track(ride.samples, tiles));
  const map = maps.get(ride.samples);
  if (!map) return null;
  const e = ride.samples.filter(x => x[6] != null).map(x => x[8]);
  const [lo, hi] = [Math.round(Math.min(...e)), Math.round(Math.max(...e))];
  return h('div', { class: 'board' }, h('h2', {}, T('Waar je reed', 'Where you rode', 'Wo du gefahren bist', 'Où tu as roulé')), map, heights(ride.samples),
    h('p', { class: 'hint' }, T(`Groen is de start. Van ${fmt.num(lo)} tot ${fmt.num(hi)} m hoog, ${fmt.num(ride.stats.up)} m geklommen.`,
      `Green is the start. From ${fmt.num(lo)} to ${fmt.num(hi)} m high, ${fmt.num(ride.stats.up)} m climbed.`,
      `Grün ist der Start. Von ${fmt.num(lo)} bis ${fmt.num(hi)} m Höhe, ${fmt.num(ride.stats.up)} m geklettert.`,
      `Le vert est le départ. De ${fmt.num(lo)} à ${fmt.num(hi)} m d’altitude, ${fmt.num(ride.stats.up)} m gravis.`)));
}

// How hard it felt, kept with the ride.
function feltBoard(ride, redraw) {
  const v = ride.meta.rpe;
  return h('div', { class: 'board' }, h('h2', {}, T('Hoe zwaar voelde het?', 'How hard did it feel?', 'Wie schwer fühlte es sich an?', 'C’était dur à quel point ?')),
    h('div', { class: 'rpe' }, choice(T('Hoe zwaar het voelde, van 1 tot 10', 'How hard it felt, from 1 to 10',
      'Wie schwer es sich anfühlte, von 1 bis 10', 'La dureté ressentie, de 1 à 10'),
      Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)]), v, async x => {
        ride.meta.rpe = x;
        redraw();
        await rides.put(ride).catch(() => note(T('Bewaren lukt niet.', 'Saving failed.', 'Speichern klappt nicht.', 'L’enregistrement a échoué.'), { kind: 'bad' }));
      })),
    h('p', { class: 'hint' }, v ? `${v}: ${FELT()[v - 1]}. ` : T('1 is heel licht, 10 is alles wat je had. ', '1 is very easy, 10 is all you had. ',
      '1 ist sehr leicht, 10 ist alles, was du hattest. ', '1 est très facile, 10 c’est tout donner. '),
      T('Voor jezelf, bewaard bij deze rit.', 'For yourself, kept with this ride.',
        'Für dich selbst, bei dieser Fahrt gespeichert.', 'Pour toi, gardé avec cette sortie.')));
}

// fresh: just ridden; why: what ended it, said under the title; undo(): what it wrote beside itself out again, for when it is deleted.
export function summary(app, { ride, fresh, why = '', undo = () => {} }) {
  const el = h('section', { class: 'page' });
  const s = ride.stats;
  // A ride is kept as it ends, whatever becomes of this page. Above and below what there is to see of a new one: that is good, or away with it.
  let gone = false;
  const away = () => app.go(fresh ? (net.room ? 'lobby' : 'home') : 'rides');
  const ends = () => fresh && h('div', { class: 'row ends' }, btn(T('Verwijderen', 'Delete', 'Löschen', 'Supprimer'), async () => {
    const there = Object.keys(WAYS).filter(x => ride[x]).map(x => WAYS[x].name);
    if (!confirm(T('Deze rit voorgoed verwijderen?', 'Delete this ride for good?', 'Diese Fahrt endgültig löschen?', 'Supprimer cette sortie pour de bon ?')
      + (there.length ? T(` Op ${there.join(' en ')} blijft hij staan.`,
      ` It stays on ${there.join(' and ')}.`,
      ` Auf ${there.join(' und ')} bleibt sie stehen.`, ` Elle reste sur ${there.join(' et ')}.`) : ''))) return;
    gone = true;
    await rides.drop(ride.id);
    relearn();
    undo();
    note(T('De rit is verwijderd.', 'The ride is deleted.', 'Die Fahrt ist gelöscht.', 'La sortie est supprimée.'));
    away();
  }, { ic: 'trash' }), btn(T('Klaar', 'Done', 'Fertig', 'Terminé'), away, { ic: 'check', cls: 'go grow' }));
  const m = ride.meta;
  // Who comes in after me: the room still has their times, until the next
  // start; who turned to watching, in done. Who is not in yet, as far as
  // they got, also who stopped.
  const later = () => {
    const r = net.room;
    const x = m.race && r && m.code && m.code === net.code && r.ride === m.race.ride
      && update(m.race, [...r.riders.filter(x => !x.watch), ...(r.done || [])].map(x => ({ ...x, d: got(x.id) })));
    if (x && !gone) { m.race = x; rides.put(ride).catch(() => {}); }
  };
  // What this ride earned, the weeks in a row, and the best powers before it.
  let won = [];
  let weeks = 0;
  let before = null;
  let last = !!fresh; // the newest ride
  rides.all().then(all => {
    last = all.every(r => r.id <= ride.id);
    const got = earned(all);
    won = BADGES.filter(b => got[b] === ride.id);
    weeks = streak(all.map(r => r.id));
    before = ride.meta.demo ? null : powerRecords(all, ride.id);
    refresh();
  }).catch(() => {});

  // Where the ride may go: each that is linked, with a tap or by itself.
  // About it, a few lines; Endurain takes none from a key that may only upload.
  // Made when sent, as a test taken counts anew; so is the FIT file.
  const about = () => T(...describe(ride));
  const WAYS = {
    strava: { name: 'Strava', on: strava.linked, linked: strava.linked, up: () => strava.upload(ride, about()), link: stravaSheet,
      at: id => `https://www.strava.com/activities/${id}` },
    intervals: { name: 'intervals.icu', on: icu.linked, linked: icu.linked, up: () => icu.upload(ride, about()),
      link: () => intervalsSheet(() => send('intervals')), at: id => `https://intervals.icu/activities/${id}` },
    endurain: { name: 'Endurain', on: endurain.linked, linked: endurain.linked, up: () => endurain.upload(ride),
      link: () => endurainSheet(() => send('endurain')), at: id => `${endurain.base()}/activity/${id}` },
  };
  const busy = {};
  async function send(x) {
    const w = WAYS[x];
    if (!w.linked()) { w.link(); return; }
    if (busy[x]) return; // tapped while it went by itself, or the other way round
    busy[x] = true;
    refresh();
    try {
      ride[x] = String(await w.up());
    } catch (e) {
      if (e.message === 'duplicate') ride[x] = 'duplicate';
      else note(whyNot(e.message, w.name), { ms: 6000, kind: 'bad' });
    }
    if (ride[x]) {
      note(ride[x] === 'duplicate' ? T(`Deze rit stond al op ${w.name}.`, `This ride was on ${w.name} already.`,
        `Diese Fahrt war schon auf ${w.name}.`, `Cette sortie était déjà sur ${w.name}.`) : T(`Staat op ${w.name}.`, `It is on ${w.name}.`,
          `Sie ist auf ${w.name}.`, `Elle est sur ${w.name}.`));
      if (gone) return;
      await rides.put(ride).catch(() => {});
    }
    busy[x] = false;
    refresh();
  }
  // All linked, and more to link or to send by itself.
  const all = () => Object.keys(WAYS).every(x => WAYS[x].on());
  const more = () => !all() || Object.keys(WAYS).some(x => !auto(x));
  // The first way out is the big one: one linked, else Strava by hand.
  const first = () => Object.keys(WAYS).find(x => WAYS[x].on() && !ride[x]) || (strava.linked() ? '' : 'strava');

  const name = stamp(ride.id) + '.fit';
  const file = () => new File([encode(ride)], name, { type: 'application/octet-stream' });
  // An iPhone shares any file, and saves to Files that way. Elsewhere a
  // download is the sure way: some browsers on Android say they can share a
  // FIT file and then refuse.
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const shares = !!navigator.canShare?.({ files: [file()] });
  let saved = false;
  const download = () => {
    const a = h('a', { href: URL.createObjectURL(file()), download: name, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    if (!saved) { saved = true; refresh(); }
  };
  // Refused at once is refused by the browser, not closed by you: then save it.
  const share = async () => {
    const t0 = performance.now();
    try { await navigator.share({ files: [file()] }); } catch (e) {
      sensors.say(`share: ${e.name} ${e.message}`);
      if (e.name !== 'AbortError' || performance.now() - t0 < 800) download();
    }
  };
  // By hand: the file saved, and the page opened where it is put on.
  const hand = () => (strava.linked() ? ['garmin'] : ['strava', 'garmin']);
  let site = ''; // the last of these
  const page = x => ({ strava: [STRAVA, T('uploaden bij Strava', 'upload at Strava', 'den Upload bei Strava', 'l’envoi chez Strava')],
    garmin: [GARMIN, T('importeren bij Garmin', 'import at Garmin', 'den Import bei Garmin', 'l’import chez Garmin')] })[x];
  const to = x => h('a', { href: page(x)[0], target: '_blank', rel: 'noopener' }, page(x)[1]);
  const byHand = x => () => {
    site = x;
    if (apple && shares) share();
    else {
      download();
      window.open(page(x)[0], '_blank', 'noopener');
    }
    refresh();
  };

  function refresh() {
    later();
    const fx = ftpNews(ride, last);
    const est = m.est ? T('geschatte ', 'estimated ', 'geschätzte ', 'estimée ') : '';
    fill(el,
      h('header', { class: 'bar' }, btn(T('Terug', 'Back', 'Zurück', 'Retour'), away,
        { ic: 'back', bare: true, cls: 'quiet' }), h('h1', {}, m.name)),
      h('p', { class: 'when' }, ended(fmt.date(ride.id) + (m.partners?.length ? T(', met ', ', with ', ', mit ', ', avec ') + m.partners.join(', ') : '')), ' ',
        why && why + ' ', fresh && T('De rit is bewaard op dit apparaat.', 'The ride is saved on this device.',
          'Die Fahrt ist auf diesem Gerät gespeichert.', 'La sortie est enregistrée sur cet appareil.')),
      ends(),
      // Ridden in a group: everyone's ride beside it, as their numbers come in.
      fresh && !!m.code && m.code === net.code && btn(T('De groep na de rit', 'The group after the ride', 'Die Gruppe nach der Fahrt', 'Le groupe après la sortie'),
        () => groupSheet(),
        { ic: 'bars', cls: 'wide' }),
      // What a test was ridden for comes first.
      m.test && [ftpBoard(ride, fx), heartBoard(ride, last)],
      h('div', { class: 'stats main' }, stat(fmt.time(s.secs), '', T('gereden', 'ridden', 'gefahren', 'de route')),
        stat(fmt.km(s.dist), 'km', T('afstand', 'distance', 'Strecke', 'distance')), stat(s.power, 'W', T('gemiddeld', 'average', 'Durchschnitt', 'en moyenne'))),
      roadBoard(ride, app.config.tiles),
      raceBoard(m.race), stretchBoard(m.race), timesBoard(m),
      (won.length > 0 || (fresh && weeks > 1)) && h('div', { class: 'board' }, h('h2', {}, T('Verdiend', 'Earned', 'Verdient', 'Gagné')), won.length > 0 && badges(won),
        fresh && weeks > 1 && h('p', {}, T(`Je rijdt nu ${weeks} weken op rij.`, `You have ridden ${weeks} weeks in a row.`,
          `Du fährst jetzt ${weeks} Wochen in Folge.`, `Tu roules depuis ${weeks} semaines d’affilée.`))),
      feltBoard(ride, refresh),
      graphBoard(ride, est, m.est && !me.ftp && !fx?.offer),
      !m.test && ftpBoard(ride, fx),
      h('div', { class: 'stats' },
        stat(s.np, 'W', T('genormaliseerd (NP)', 'normalized (NP)', 'normalisiert (NP)', 'normalisée (NP)'),
          meaning('np')), stat(fmt.num(s.if, 2), '', T('intensiteit (IF)', 'intensity (IF)', 'Intensität (IF)', 'intensité (IF)'), IF(ride, est)),
        stat(s.tss, '', T('belasting (TSS)', 'load (TSS)', 'Belastung (TSS)', 'charge (TSS)'), TSS(m)), stat(s.kj, 'kJ', T('arbeid', 'work', 'Arbeit', 'travail')),
        s.hr > 0 && stat(s.hr, 'bpm', T(`hartslag, hoogste ${s.maxHr}`, `heart rate, highest ${s.maxHr}`,
          `Puls, höchster ${s.maxHr}`, `fréquence cardiaque, max. ${s.maxHr}`)),
        s.cadence > 0 && stat(s.cadence, 'rpm', T('trapfrequentie', 'cadence', 'Trittfrequenz', 'cadence'), meaning('cadence')),
        s.up > 5 && stat(s.up, 'm', T('geklommen', 'climbed', 'geklettert', 'gravis')), m.lead > 0 && stat(fmt.time(m.lead), '',
          T('op kop', 'in the lead', 'vorn im Wind', 'en tête'))),
      h('p', { class: 'hint' }, T('Tik op een woord met puntjes eronder voor wat het betekent.', 'Tap a word with dots under it for what it means.',
        'Tippe auf ein Wort mit Punkten darunter, um zu sehen, was es bedeutet.',
        'Touche un mot souligné de points pour savoir ce qu’il veut dire.')),
      effortBoard(ride, before), repBoard(ride), zoneBoard(ride, est),
      sendBoard(), ends());
  }
  // Each way out: sent, or a button; a link to the ride where there is one.
  const way = x => {
    const w = WAYS[x];
    if (!w.on()) return null;
    if (ride[x]) {
      return h('p', { class: 'done' }, T(`Op ${w.name} gezet`, `On ${w.name}`, `Auf ${w.name}`, `Sur ${w.name}`),
        /^[\w-]+$/.test(ride[x]) && !['duplicate', 'yes'].includes(ride[x])
        && [' · ', h('a', { href: w.at(ride[x]), target: '_blank', rel: 'noopener' }, T('bekijk', 'view', 'ansehen', 'voir'))]);
    }
    return btn(busy[x] ? T('Bezig met versturen…', 'Sending…', 'Wird gesendet…', 'Envoi en cours…')
      : w.linked() ? T(`Zet op ${w.name}`, `Send to ${w.name}`, `An ${w.name} senden`, `Envoyer à ${w.name}`) : T(`Koppel ${w.name}`, `Connect ${w.name}`,
        `${w.name} verknüpfen`, `Connecter ${w.name}`),
      () => send(x), { cls: 'wide' + (first() === x ? ' go' : ''), disabled: !!busy[x] });
  };
  const sendBoard = () => {
    const sites = site ? [to(site)] : hand().map(to);
    const yourself = [!strava.linked() && h('a', { href: STRAVA, target: '_blank', rel: 'noopener' }, 'strava.com/upload'),
      !WAYS.intervals.on() && h('a', { href: 'https://intervals.icu', target: '_blank', rel: 'noopener' }, 'intervals.icu'),
      h('a', { href: GARMIN, target: '_blank', rel: 'noopener' }, 'Garmin Connect')].filter(Boolean);
    return h('div', { class: 'send' },
      strava.linked() ? way('strava') : btn(T('Zet op Strava', 'Send to Strava', 'An Strava senden', 'Envoyer à Strava'),
        byHand('strava'), { cls: 'wide' + (first() === 'strava' ? ' go' : '') }),
      way('intervals'), way('endurain'),
      btn(T('Zet op Garmin', 'Send to Garmin', 'An Garmin senden', 'Envoyer à Garmin'), byHand('garmin'), { cls: 'wide' }),
      h('p', { class: 'hint' }, apple && shares && !saved
        ? [T('Kies ‘Bewaar in Bestanden’. Open daarna ', 'Choose ‘Save to Files’. Then open ',
          'Wähle „In Dateien sichern“. Öffne danach ',
          'Choisis « Enregistrer dans Fichiers ». Ouvre ensuite '), or(sites), T(' en kies ', ' and pick ', ' und wähle ', ' et choisis '), h('b', {}, name), '.']
        : saved ? [T('Bewaard als ', 'Saved as ', 'Gespeichert als ', 'Enregistré sous '),
        h('b', {}, name), T(', bij je downloads. Kies dat bestand bij ', ', in your downloads. Pick that file at ',
          ', bei deinen Downloads. Wähle diese Datei für ', ', dans tes téléchargements. Choisis ce fichier dans '), or(sites), '.']
          : hand().length > 1 ? [T('Voor Strava en Garmin bewaart Indoor Tourist de rit en opent de pagina om hem op te zetten. Kies daar ',
            'For Strava and Garmin, Indoor Tourist saves the ride and opens the page to put it on. There, pick ',
            'Für Strava und Garmin speichert Indoor Tourist die Fahrt und öffnet die Seite zum Hochladen. Wähle dort ',
            'Pour Strava et Garmin, Indoor Tourist enregistre la sortie et ouvre la page pour l’y mettre. Choisis-y '), h('b', {}, name), '.']
            : [T('Bewaart de rit en opent importeren bij Garmin. Kies daar ', 'Saves the ride and opens import at Garmin. There, pick ',
              'Speichert die Fahrt und öffnet den Import bei Garmin. Wähle dort ',
              'Enregistre la sortie et ouvre l’import chez Garmin. Choisis-y '), h('b', {}, name), '.']),
      h('div', { class: 'row' },
        btn(T('Bewaar het FIT-bestand', 'Save the FIT file', 'FIT-Datei speichern', 'Enregistrer le fichier FIT'), download, { ic: 'download', cls: 'grow' }),
        shares && btn(T('Deel', 'Share', 'Teilen', 'Partager'), share, { ic: 'share', 'aria-label': T('Deel het FIT-bestand', 'Share the FIT file',
          'FIT-Datei teilen', 'Partager le fichier FIT') })),
      h('p', { class: 'hint' }, T('Zelf kan ook: zet het bestand op ', 'Or yourself: put the file on ',
        'Selbst geht auch: Lade die Datei hoch über ', 'Ou toi-même : mets le fichier via '), or(yourself), '.'),
      more() && h('p', { class: 'hint' }, all()
        ? T('Elke rit vanzelf versturen? Dat kies je bij Apps koppelen.', 'Each ride sent by itself? Choose it in Link accounts.',
          'Jede Fahrt von selbst senden? Das wählst du bei Konten verknüpfen.',
          'Envoyer chaque sortie automatiquement ? Choisis-le dans Lier des comptes.')
        : T('Met een tik, of vanzelf, naar Strava, intervals.icu of je Endurain? Dat doe je bij Apps koppelen.',
          'With a tap, or by itself, to Strava, intervals.icu or your Endurain? Link them in Link accounts.',
          'Mit einem Tipp oder von selbst an Strava, intervals.icu oder dein Endurain? Das machst du bei Konten verknüpfen.',
          'D’une touche, ou automatiquement, vers Strava, intervals.icu ou ton Endurain ? Ça se passe dans Lier des comptes.')),
      more() && btn(T('Apps koppelen', 'Link accounts', 'Konten verknüpfen', 'Lier des comptes'), () => linkSheet(app, refresh), { ic: 'link', cls: 'wide' }),
      m.demo && Object.keys(WAYS).some(x => WAYS[x].on() && WAYS[x].linked() && auto(x) && !ride[x])
        && h('p', { class: 'hint' }, T('Gereden op de proeftrainer: deze rit gaat niet vanzelf. Met een tik gaat hij wel.',
          'Ridden on the demo trainer: this ride does not go by itself. A tap sends it.',
          'Auf dem Demo-Trainer gefahren: Diese Fahrt geht nicht von selbst. Mit einem Tipp schon.',
          'Roulée sur le home-trainer démo : cette sortie ne part pas toute seule. Une touche l’envoie.')));
  };
  refresh();
  // What was chosen to go by itself goes once, when the ride is new. Not a
  // ride the demo trainer pedalled: a test, or one to show, is no training.
  if (fresh && !m.demo && !sent.has(ride.id)) {
    sent.add(ride.id);
    (async () => { for (const x of Object.keys(WAYS)) if (WAYS[x].on() && WAYS[x].linked() && auto(x) && !ride[x]) await send(x); })();
  }
  return { el, refresh };
}

// ---------- the rides before ----------

const day = t => new Date(t).toLocaleDateString(lang(), { day: 'numeric', month: 'short' });
const monthOf = t => new Date(t).toLocaleDateString(lang(), { month: 'long', ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
const signed = x => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x);

// Time, distance and work by week or by month, the empty ones too.
function sumsBoard(all, by, pick) {
  const rows = totals(all, { by, count: by === 'week' ? 8 : 6 });
  return h('div', { class: 'board' }, h('h2', {}, by === 'week' ? T('Per week', 'By week', 'Pro Woche', 'Par semaine') : T('Per maand', 'By month',
    'Pro Monat', 'Par mois')),
    choice(T('Per week of per maand', 'By week or by month', 'Pro Woche oder pro Monat', 'Par semaine ou par mois'),
      [['week', T('Week', 'Week', 'Woche', 'Semaine')], ['month', T('Maand', 'Month', 'Monat', 'Mois')]], by, pick),
    h('table', { class: 'sums' }, h('thead', {}, h('tr', {}, h('th', {}, by === 'week' ? T('Vanaf', 'From', 'Ab', 'Depuis') : T('Maand', 'Month', 'Monat', 'Mois')),
      h('th', {}, T('Tijd', 'Time', 'Zeit', 'Temps')), h('th', {}, 'km'), h('th', {}, 'kJ'))),
    h('tbody', {}, rows.map(x => h('tr', { class: x.n ? '' : 'none' }, h('td', {}, by === 'week' ? day(x.from) : monthOf(x.from)),
      h('td', {}, fmt.time(x.secs)), h('td', {}, fmt.km(x.dist)), h('td', {}, fmt.num(x.kj)))))));
}

// Fitness, fatigue and form over the last weeks, and what they mean.
function loadBoard(all) {
  const days = load(all, { days: 84 });
  const now = days.at(-1);
  if (!days.some(d => d.tss > 0)) return null;
  const [ctl, atl, tsb] = [now.ctl, now.atl, now.tsb].map(Math.round);
  const est = all.some(r => r.meta.est && r.id >= days[0].t);
  // Under two weeks: from the first ride, not over 0 or 1 weeks.
  const since = new Date(days[0].t).toLocaleDateString(lang(), { day: 'numeric', month: 'long' });
  const about = meaning('form', est && T('Bij een geschatte FTP zijn deze cijfers ook een schatting.', 'With an estimated FTP these numbers are an estimate too.',
    'Mit einer geschätzten FTP sind auch diese Werte eine Schätzung.', 'Avec une FTP estimée, ces chiffres sont aussi une estimation.'));
  const say = tsb < -25 ? T('Je hebt veel gereden. Een paar rustige dagen, en je vorm komt.', 'You have ridden a lot. A few easy days, and your form comes.',
    'Du bist viel gefahren. Ein paar ruhige Tage, und deine Form kommt.', 'Tu as beaucoup roulé. Quelques jours tranquilles, et la forme vient.')
    : tsb < -10 ? T('Je traint flink door. Wat moe zijn hoort erbij.', 'You are training hard. A little tired is part of it.',
      'Du trainierst kräftig. Etwas müde zu sein gehört dazu.', 'Tu t’entraînes dur. Un peu de fatigue, c’est normal.')
      : tsb <= 5 ? T('In balans: je traint, en je bent niet te moe.', 'In balance: you train, and you are not too tired.',
        'In Balance: Du trainierst und bist nicht zu müde.', 'En équilibre : tu t’entraînes, sans trop de fatigue.')
        : T('Je bent fris en uitgerust.', 'You are fresh and rested.', 'Du bist frisch und ausgeruht.', 'Tu es frais et reposé.');
  return h('div', { class: 'board' }, headed('h2', T('Fitheid en vorm', 'Fitness and form', 'Fitness und Form', 'Condition et forme'),
    info(T('Fitheid en vorm', 'Fitness and form', 'Fitness und Form', 'Condition et forme'), about)),
    h('div', { class: 'stats' }, stat(ctl, '', T('fitheid', 'fitness', 'Fitness', 'condition'), about), stat(atl, '',
      T('vermoeidheid', 'fatigue', 'Ermüdung', 'fatigue'), about),
      stat(signed(tsb), '', T('vorm', 'form', 'Form', 'forme'), about)),
    loadLines(days),
    h('p', { class: 'hint' }, h('i', { class: 'key ctl' }), T('fitheid', 'fitness', 'Fitness', 'condition'),
      ' ', h('i', { class: 'key atl' }), T('vermoeidheid', 'fatigue', 'Ermüdung', 'fatigue'),
      days.length < 14 ? T(`, sinds ${since}.`, `, since ${since}.`, `, seit dem ${since}.`, `, depuis le ${since}.`)
        : T(`, de laatste ${Math.round(days.length / 7)} weken.`, `, the last ${Math.round(days.length / 7)} weeks.`,
          `, die letzten ${Math.round(days.length / 7)} Wochen.`, `, les ${Math.round(days.length / 7)} dernières semaines.`)),
    h('p', {}, say));
}

// The FTP ridden with, and where it changed.
function trendBoard(all) {
  const now = Date.now();
  const pts = ftpTrend(all, { t: now, ftp: myFtp(), est: !me.ftp });
  if (!pts.length) return null;
  return h('div', { class: 'board' }, headed('h2', T('Je FTP', 'Your FTP', 'Deine FTP', 'Ta FTP'),
    ask('ftp', T('Hier staat de FTP waarmee je reed, en wanneer die veranderde.', 'This is the FTP you rode with, and when it changed.',
      'Hier steht die FTP, mit der du gefahren bist, und wann sie sich geändert hat.',
      'Voici la FTP avec laquelle tu as roulé, et quand elle a changé.'))), pts.length > 1 && ftpSteps(pts, now),
    h('ul', { class: 'times' }, [...pts].reverse().slice(0, 6).map(p => h('li', {}, h('span', { class: 'grow' },
      T(`vanaf ${day(p.t)}`, `from ${day(p.t)}`, `ab ${day(p.t)}`, `depuis le ${day(p.t)}`)),
      h('span', { class: 'nums' }, `${p.ftp} W`), p.est && h('small', {}, T('geschat', 'estimated', 'geschätzt', 'estimée'))))),
    !me.ftp && h('p', { class: 'hint' }, T('Doe de FTP-test bij Trainingen voor een echte.', 'Do the FTP test in Workouts for a real one.',
      'Mach den FTP-Test bei Trainings für eine echte.', 'Fais le test FTP dans Entraînements pour en avoir une vraie.')));
}

// The best powers over all rides, each to its ride; the best times of each road.
function recordBoards(app, all) {
  const best = powerRecords(all);
  const ours = id => app.roads.find(r => r.id === id);
  // One that went says so: the one in its place may have the same name.
  const went = id => WENT[id] && T(`${WENT[id].name}, oude route`, `${WENT[id].name}, old route`, `${WENT[id].name}, alte Strecke`, `${WENT[id].name}, ancien parcours`);
  const roadName = x => x.gpx ?? (x.road === 'open' ? T('Open weg', 'Open road', 'Offene Straße', 'Route ouverte') : ours(x.road)?.name || went(x.road) || x.road);
  // Of one's own route or one that went it is not known here whether it was a lap.
  const lap = x => (x.gpx != null || WENT[x.road] ? T('De route', 'The route', 'Die Strecke', 'Le parcours')
    : ours(x.road)?.loop === false ? T('Hele route', 'Whole route', 'Ganze Strecke', 'Tout le parcours') : T('Ronde', 'Lap', 'Runde', 'Tour'));
  const roads = roadRecords(store.get('records'));
  return [h('div', { class: 'board' }, headed('h2', T('Vermogen', 'Power', 'Leistung', 'Puissance'), info(T('Je beste vermogens', 'Your best powers',
    'Deine besten Leistungen', 'Tes meilleures puissances'),
    T('Je hoogste gemiddelde over 5 seconden, 1, 5 en 20 minuten. Tik voor de rit.', 'Your highest average over 5 seconds, 1, 5 and 20 minutes. Tap for the ride.',
      'Dein höchster Durchschnitt über 5 Sekunden, 1, 5 und 20 Minuten. Tippe für die Fahrt.',
      'Ta plus haute moyenne sur 5 secondes, 1, 5 et 20 minutes. Touche pour voir la sortie.'))),
    EFFORTS.some(d => best[d]) ? EFFORTS.filter(d => best[d]).map(d => {
      const r = all.find(x => x.id === best[d].id);
      return h('button', { type: 'button', class: 'pick', onclick: () => app.go('summary', { ride: r }) },
        h('span', { class: 'grow' }, h('b', {}, effortName(d)), h('small', {}, `${r.meta.name}, ${fmt.date(r.id)}`)), h('span', { class: 'nums' }, `${best[d].watts} W`));
    }) : h('p', {}, T('Nog geen.', 'None yet.', 'Noch keine.', 'Rien encore.'))),
  h('div', { class: 'board' }, headed('h2', T('Tijden per route', 'Times per route', 'Zeiten pro Strecke', 'Temps par parcours'),
    info(T('Tijden per route', 'Times per route', 'Zeiten pro Strecke', 'Temps par parcours'),
    T('Je records staan op dit apparaat.', 'Your records stay on this device.', 'Deine Rekorde bleiben auf diesem Gerät.', 'Tes records restent sur cet appareil.'))),
    roads.length ? roads.map(x => h('div', { class: 'stretch' }, h('b', {}, roadName(x)), h('ul', { class: 'times' }, x.times.map(t => h('li', {},
      h('span', { class: 'grow' }, t.id === 'lap' ? lap(x) : t.id === 'fin' ? T(`Finish · ${fmt.km(t.line)} km`, `Finish · ${fmt.km(t.line)} km`,
        `Ziel · ${fmt.km(t.line)} km`, `Arrivée · ${fmt.km(t.line)} km`) : stretchName(t.id)),
      h('span', { class: 'nums' }, fmt.time(t.secs)), t.at > 0 && h('small', {}, day(t.at)))))))
      : h('p', {}, T('Nog geen. Rij een route: elke ronde, klim en sprint krijgt een tijd.', 'None yet. Ride a route: each lap, climb and sprint gets a time.',
        'Noch keine. Fahr eine Strecke: Jede Runde, jeder Anstieg und jeder Sprint bekommt eine Zeit.',
        'Rien encore. Roule un parcours : chaque tour, montée et sprint reçoit un temps.')))];
}

// ---------- kept and moved ----------

const rideCount = n => T(`${n} ${n === 1 ? 'rit' : 'ritten'}`, `${n} ${n === 1 ? 'ride' : 'rides'}`,
  `${n} ${n === 1 ? 'Fahrt' : 'Fahrten'}`, `${n} ${n === 1 ? 'sortie' : 'sorties'}`);
const settings = () => Object.fromEntries(KEPT.map(k => [k, store.get(k)]));

// All rides in one file, and back: to keep them, or to have them on another
// device too. And all as FIT files, for another app.
function keepBoard(app, all, done) {
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    const f = file.files[0];
    file.value = '';
    if (f) restore(app, await f.text().catch(() => ''), all, done);
  } });
  const fits = () => {
    const seen = new Set();
    const files = all.map(r => {
      let n = stamp(r.id);
      for (let k = 2; seen.has(n); k++) n = `${stamp(r.id)}-${k}`;
      seen.add(n);
      return { name: n + '.fit', bytes: encode(r), at: r.id };
    });
    saveFile(new File([zip(files)], stamp(Date.now(), false) + '-fit.zip', { type: 'application/zip' }));
  };
  return h('div', { class: 'board' }, headed('h2', T('Bewaren en verhuizen', 'Keep and move', 'Sichern und umziehen', 'Garder et déplacer'),
    info(T('Bewaren en verhuizen', 'Keep and move', 'Sichern und umziehen', 'Garder et déplacer'),
    T('Bewaar al je ritten in één bestand. Op een ander apparaat zet je dat bestand terug: de ritten komen bij die er al staan, geen twee keer dezelfde.',
      'Keep all your rides in one file. On another device you put that file back: the rides join those already there, never the same one twice.',
      'Sichere alle deine Fahrten in einer Datei. Auf einem anderen Gerät spielst du die Datei zurück: Die Fahrten kommen zu denen, die schon da sind, keine doppelt.',
      'Garde toutes tes sorties dans un fichier. Sur un autre appareil, tu le restaures : les sorties rejoignent celles qui y sont déjà, jamais deux fois la même.'),
    T('In het bestand staan ook je instellingen en eigen trainingen. Je koppelingen met Strava, intervals.icu en Endurain niet: '
      + 'die maak je op het andere apparaat opnieuw.',
    'The file also holds your settings and own workouts. Not your links with Strava, intervals.icu and Endurain: you make those again on the other device.',
    'In der Datei stehen auch deine Einstellungen und eigenen Trainings. Deine Verknüpfungen mit Strava, intervals.icu und Endurain nicht: Die richtest du auf dem '
      + 'anderen Gerät neu ein.',
    'Le fichier contient aussi tes réglages et tes propres entraînements. Pas tes liens avec Strava, intervals.icu et Endurain : tu les refais sur l’autre '
      + 'appareil.'))),
    h('p', { class: 'hint' }, T('Je ritten staan alleen op dit apparaat.', 'Your rides are only on this device.',
      'Deine Fahrten liegen nur auf diesem Gerät.', 'Tes sorties ne sont que sur cet appareil.')),
    all.length > 0 && btn(T('Bewaar alles in één bestand', 'Keep all in one file', 'Alles in einer Datei sichern', 'Tout garder dans un fichier'),
      () => saveFile(new File([JSON.stringify(backup(all, settings()))], stamp(Date.now(), false) + '.json', { type: 'application/json' })),
      { ic: 'download', cls: 'wide go' }),
    btn(T('Zet een back-up terug', 'Put a backup back', 'Backup zurückspielen', 'Restaurer une sauvegarde'), () => file.click(), { ic: 'up', cls: 'wide' }), file,
    all.length > 0 && btn(T('Alle ritten als FIT (zip)', 'All rides as FIT (zip)', 'Alle Fahrten als FIT (zip)', 'Toutes les sorties en FIT (zip)'),
      fits, { ic: 'download', cls: 'wide' }));
}

// A backup read: what is new here, and whether the settings come too (they
// do on a device without rides).
function restore(app, text, here, done) {
  const b = read(text);
  if (!b) { note(T('Dit is geen back-up van Indoor Tourist.', 'This is not an Indoor Tourist backup.',
    'Das ist kein Backup von Indoor Tourist.', 'Ce n’est pas une sauvegarde d’Indoor Tourist.'),
    { kind: 'bad', ms: 5000 }); return; }
  const { add, marked } = merge(here, b.rides);
  let all = !here.length;
  sheet(T('Back-up terugzetten', 'Put a backup back', 'Backup zurückspielen', 'Restaurer une sauvegarde'), (draw, close) => [
    h('p', {}, T(`In dit bestand: ${rideCount(b.rides.length)}`, `In this file: ${rideCount(b.rides.length)}`,
      `In dieser Datei: ${rideCount(b.rides.length)}`, `Dans ce fichier : ${rideCount(b.rides.length)}`),
      b.at > 0 ? ended(T(`, bewaard op ${fmt.date(b.at)}`, `, kept on ${fmt.date(b.at)}`, `, gesichert am ${fmt.date(b.at)}`, `, sauvegardé le ${fmt.date(b.at)}`)) : '.', ' ',
      h('b', {}, add.length ? T(`Nieuw hier: ${rideCount(add.length)}.`, `New here: ${rideCount(add.length)}.`,
        `Neu hier: ${rideCount(add.length)}.`,
        `Nouveau ici : ${rideCount(add.length)}.`) : T('Ze staan hier allemaal al.', 'They are all here already.',
          'Sie sind alle schon hier.', 'Elles sont déjà toutes ici.'))),
    toggle(T('Ook je instellingen', 'Your settings too', 'Auch deine Einstellungen', 'Tes réglages aussi'),
      T('Naam, gewicht, FTP, hartslag en hoe je rijdt. Uit: alleen wat hier nog niet is ingesteld. '
      + 'Eigen trainingen, routes, records en clubs komen er altijd bij. Straatfoto’s en elke rit vanzelf versturen kies je op elk apparaat zelf.',
    'Name, weight, FTP, heart rate and how you ride. Off: only what is not set here yet. Own workouts, routes, records and clubs always join. '
      + 'Street photos and sending each ride by itself you choose on each device.',
    'Name, Gewicht, FTP, Puls und wie du fährst. Aus: nur, was hier noch nicht eingestellt ist. Eigene Trainings, Strecken, Rekorde und Clubs kommen immer dazu. '
      + 'Straßenfotos und jede Fahrt von selbst senden wählst du auf jedem Gerät selbst.',
    'Nom, poids, FTP, fréquence cardiaque et ta façon de rouler. Désactivé : seulement ce qui n’est pas encore réglé ici. Tes '
      + 'entraînements, parcours, records et clubs s’ajoutent toujours. Les photos de rue et l’envoi automatique se choisissent sur '
      + 'chaque appareil.'), all, v => { all = v; draw(); }),
    btn(T('Zet ze erbij', 'Add them', 'Hinzufügen', 'Les ajouter'), async () => {
      try { await rides.putAll([...add, ...marked]); } catch {
        note(T('Bewaren lukt niet. Is het apparaat vol?', 'Saving failed. Is the device full?',
          'Speichern klappt nicht. Ist das Gerät voll?', 'L’enregistrement a échoué. L’appareil est-il plein ?'), { kind: 'bad', ms: 5000 });
        return;
      }
      const patch = settle(settings(), b.settings, all);
      const { me: mine, ...rest } = patch;
      for (const [k, v] of Object.entries(rest)) store.set(k, v);
      if (mine) changeMe(mine);
      relearn();
      close();
      note(add.length ? T(`${rideCount(add.length)} erbij.`, `${rideCount(add.length)} added.`,
        `${rideCount(add.length)} hinzugefügt.`, `Ajouté : ${rideCount(add.length)}.`) : T('Er was niets nieuws.', 'There was nothing new.',
          'Es gab nichts Neues.', 'Il n’y avait rien de nouveau.'));
      if (rest.lang) { document.documentElement.lang = lang(); app.go('rides', null, { push: false }); } else done();
    }, { cls: 'go wide' }),
  ]);
}

// Which part of Mijn ritten shows, kept while the app is open.
let part = 'rides';
let by = 'week';

export function list(app) {
  const el = h('section', { class: 'page' });
  let all = [];
  const draw = () => {
    const got = earned(all);
    const weeks = streak(all.map(r => r.id));
    const km = all.reduce((a, r) => a + (r.stats.dist || 0), 0);
    const week = totals(all, { count: 1 })[0];
    // Of a race: the place; a record beaten; how it felt.
    const mark = m => [m.race?.place > 0 && m.race.of > 1 && T(` · ${nth(m.race.place)} van ${m.race.of}`, ` · ${nth(m.race.place)} of ${m.race.of}`,
      ` · ${nth(m.race.place)} von ${m.race.of}`, ` · ${nth(m.race.place)} sur ${m.race.of}`),
      !m.demo && m.records?.some(p => p.pr) && ' · PR!', m.rpe && T(` · gevoel ${m.rpe}/10`, ` · felt ${m.rpe}/10`, ` · Gefühl ${m.rpe}/10`, ` · ressenti ${m.rpe}/10`)];
    fill(el, h('header', { class: 'bar' }, btn(T('Terug', 'Back', 'Zurück', 'Retour'),
      () => app.go('home'), { ic: 'back', bare: true, cls: 'quiet' }), h('h1', {}, T('Mijn ritten', 'My rides', 'Meine Fahrten', 'Mes sorties'))),
      !all.length && [h('p', { class: 'empty' }, T('Nog geen ritten. Na je eerste rit staat hij hier.', 'No rides yet. Your first one will be here.',
        'Noch keine Fahrten. Nach deiner ersten Fahrt steht sie hier.', 'Pas encore de sorties. Ta première s’affichera ici.')),
        keepBoard(app, all, refresh)],
      all.length > 0 && [h('div', { class: 'board' },
        h('p', {}, h('b', {}, `${fmt.km(km)} km ${T('in', 'in', 'in', 'en')} ${rideCount(all.length)}`),
          weeks > 1 ? T(`, ${weeks} weken op rij.`, `, ${weeks} weeks in a row.`, `, ${weeks} Wochen in Folge.`, `, ${weeks} semaines d’affilée.`) : '.',
          week.n > 0 && T(` Deze week ${fmt.time(week.secs)}, ${fmt.km(week.dist)} km.`, ` This week ${fmt.time(week.secs)}, ${fmt.km(week.dist)} km.`,
            ` Diese Woche ${fmt.time(week.secs)}, ${fmt.km(week.dist)} km.`, ` Cette semaine ${fmt.time(week.secs)}, ${fmt.km(week.dist)} km.`)),
        badges(BADGES.filter(b => got[b]))),
      choice(T('Wat wil je zien?', 'What would you like to see?', 'Was willst du sehen?', 'Que veux-tu voir ?'),
        [['rides', T('Ritten', 'Rides', 'Fahrten', 'Sorties')], ['how', T('Verloop', 'Progress', 'Verlauf', 'Évolution')],
        ['best', T('Records', 'Records', 'Rekorde', 'Records')]], part, x => { part = x; draw(); }),
      part === 'how' && [sumsBoard(all, by, x => { by = x; draw(); }), loadBoard(all), trendBoard(all)],
      part === 'best' && recordBoards(app, all),
      part === 'rides' && all.map(r => h('div', { class: 'list-row board' },
        h('button', { type: 'button', class: 'pick', onclick: () => app.go('summary', { ride: r }) },
        h('span', { class: 'grow' }, h('b', {}, r.meta.name), h('small', {}, fmt.date(r.id), mark(r.meta))), h('span', { class: 'nums' }, fmt.time(r.stats.secs)),
        h('span', { class: 'nums' }, r.stats.power + ' W')),
        btn(T('Verwijder rit', 'Delete ride', 'Fahrt löschen', 'Supprimer la sortie'), async () => {
          if (confirm(T('Deze rit voorgoed verwijderen?', 'Delete this ride for good?',
            'Diese Fahrt endgültig löschen?', 'Supprimer cette sortie pour de bon ?'))) { await rides.drop(r.id); relearn(); refresh(); }
        }, { ic: 'trash', bare: true, cls: 'quiet' }))),
      part === 'rides' && keepBoard(app, all, refresh)]);
  };
  const refresh = async () => {
    all = await rides.all().catch(() => []);
    draw();
  };
  refresh();
  return { el };
}
