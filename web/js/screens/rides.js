// After the ride: the numbers, and where they go. And the rides before it.
import { encode } from '../engine/fit.js';
import { BADGES, earned, ranking, result, streak, update } from '../engine/race.js';
import { rampFtp } from '../engine/workout.js';
import { changeMe } from '../main.js';
import { net } from '../net.js';
import { rides } from '../store.js';
import { sensors } from '../ble/sensors.js';
import * as endurain from '../endurain.js';
import { connect, linked, upload } from '../strava.js';
import { endurainSheet } from './me.js';
import { JERSEYS, T, btn, fill, fmt, h, note } from '../ui.js';
import { powerBars } from './graphs.js';
import { groupSheet } from './coach.js';

const GARMIN = 'https://connect.garmin.com/app/import-data';

// ---------- the race ----------

// A climb or the sprint, by its id: k1, k2, …, s; with its length and height.
function stretchName(id, segs = []) {
  const x = segs.find(o => o.id === id);
  const name = id === 's' ? T('Sprint', 'Sprint') : id === 'fin' ? T('Finish', 'Finish') : T(`Klim ${id.slice(1)}`, `Climb ${id.slice(1)}`);
  if (!x) return name;
  return name + ' · ' + (x.kind === 'sprint' ? T('de laatste 500 m', 'the last 500 m') : `${fmt.km(x.to - x.from)} km, ${x.gain} m`);
}
// How far behind: tenths under 10 s, minutes from one.
const behindOf = x => '+' + (x < 60 ? `${fmt.num(x, x < 10 ? 1 : 0)} s` : fmt.time(x));
const nth = n => T(`${n}e`, n + (Math.floor(n / 10) % 10 === 1 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'));

// A rider in a list of places: the place, the jersey, the name.
const placed = (r, n, end) => h('li', { class: r.me ? 'me' : '' }, h('span', { class: 'n' }, n || '–'),
  h('i', { class: 'jersey', style: { '--c': JERSEYS[r.color] || JERSEYS[0] } }),
  h('span', { class: 'grow' }, h('b', {}, r.name, r.me && T(' (jij)', ' (you)')), r.tag && h('small', {}, r.tag)), h('span', { class: 'nums' }, end));

// Who was in first, the gaps, who is not in; and whether it was on real watts.
export function raceBoard(x) {
  if (!x?.line || x.riders.length < 2) return null;
  const est = x.even && x.riders.some(r => r.est);
  return h('div', { class: 'board' }, h('h2', {}, T('Uitslag', 'Result')),
    h('ol', { class: 'places' }, result(x.riders).map((r, i) => placed({ ...r, tag: x.even && r.est && T('FTP geschat', 'FTP estimated') }, r.place,
      !r.place ? T('niet binnen', 'not in') : i ? behindOf(r.behind) : fmt.time(r.secs)))),
    h('p', { class: 'hint' }, x.even
      ? T('Met gelijke inzet: ieders snelheid volgde de eigen FTP, niet het gewicht. Een te lage FTP rijdt dan sneller.',
        'With equal effort: everyone’s speed followed their own FTP, not their weight. An FTP set too low then rides faster.')
        + (est ? T(' Bij wie ‘FTP geschat’ staat, kan het verschil daarin zitten.', ' Where it says ‘FTP estimated’, the difference may lie there.') : '')
      : T('Gereden op echte watts en kilo’s: eerlijk, zoals buiten.', 'Ridden on real watts and kilos: fair, as outside.')));
}

// The climbs and the sprint: who was quickest of the group.
export function stretchBoard(x) {
  const segs = (x?.segs || []).map(o => ({ ...o, rank: ranking(x.riders, o.id) })).filter(o => o.rank.length > 1);
  if (!segs.length) return null;
  return h('div', { class: 'board' }, h('h2', {}, T('Klimmen en sprint', 'Climbs and sprint')), segs.map(o => {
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
  const next = () => { const n = ++lap; return T(`Ronde ${n}`, `Lap ${n}`); };
  return h('div', { class: 'board' }, h('h2', {}, T('Jouw tijden', 'Your times')),
    h('ul', { class: 'times' }, m.records.map(p => h('li', {},
      h('span', { class: 'grow' }, p.id === 'lap' ? (p.end ? T('De hele route', 'The whole route') : next())
        : p.id === 'fin' && m.race?.line ? T(`Finish · ${fmt.km(m.race.line)} km`, `Finish · ${fmt.km(m.race.line)} km`) : stretchName(p.id, m.race?.segs)),
      h('span', { class: 'nums' }, fmt.time(p.secs)),
      p.pr ? h('em', {}, T('PR!', 'PR!')) : h('small', {}, p.was ? T(`record ${fmt.time(p.was)}`, `record ${fmt.time(p.was)}`) : T('eerste keer', 'first time'))))),
    h('p', { class: 'hint' }, T('Je records staan op dit apparaat. PR: sneller dan ooit hier.', 'Your records stay on this device. PR: faster than ever here.')));
}

// What riding earns, in a few words.
const badgeName = b => ({
  first: T('Eerste rit', 'First ride'), group: T('Eerste groepsrit', 'First group ride'), finish: T('Over de streep', 'Over the line'),
  win: T('Gewonnen', 'A win'), pr: T('Een record', 'A record'), km100: '100 km', km1000: '1000 km',
  weeks4: T('4 weken op rij', '4 weeks in a row'), weeks12: T('12 weken op rij', '12 weeks in a row'),
})[b];
const badges = list => h('ul', { class: 'badges' }, list.map(b => h('li', {}, badgeName(b))));

export function summary(app, { ride, fresh }) {
  const el = h('section', { class: 'page' });
  const s = ride.stats;
  const m = ride.meta;
  let sending = '';
  // Who comes in after me: the room still has their times, until the next
  // start; who turned to watching, in done.
  const later = () => {
    const r = net.room;
    const x = m.race && r && m.code && m.code === net.code && r.ride === m.race.ride && update(m.race, [...r.riders.filter(x => !x.watch), ...(r.done || [])]);
    if (x) { m.race = x; rides.put(ride).catch(() => {}); }
  };
  // What this ride earned, and the weeks in a row.
  let won = [];
  let weeks = 0;
  rides.all().then(all => {
    const got = earned(all);
    won = BADGES.filter(b => got[b] === ride.id);
    weeks = streak(all.map(r => r.id));
    if (won.length || weeks > 1) refresh();
  }).catch(() => {});
  const stat = (v, unit, label) => h('div', { class: 'stat' }, h('strong', {}, v, unit && h('small', {}, unit)), h('span', {}, label));
  // A ramp test: its FTP, unless it was not ridden as one, and then why.
  const ftp = m.test && !m.off && s.best60 ? rampFtp(s.best60) : 0;
  const off = m.test && {
    skip: T('Er zijn stappen overgeslagen. De rekenregel klopt alleen als je de warming-up en elke trap rijdt.',
      'Steps were skipped. The rule only holds when you ride the warm-up and every stair.'),
    level: T('De zwaarte stond niet op 100%, dus de trappen waren niet die van de test.', 'The level was not at 100%, so the stairs were not those of the test.'),
    hr: T('Een hartslagplafond hield je watts tegen.', 'A heart rate ceiling held your watts back.'),
    changed: T('In deze versie van de test zijn de trappen veranderd. Alleen de warming-up en het uitrijden mogen anders.',
      'In this version of the test the stairs were changed. Only the warm-up and the cool-down may differ.'),
    short: T('Je stopte voordat de trappen echt begonnen. De rekenregel heeft er minstens vier nodig.',
      'You stopped before the stairs really began. The rule needs at least four of them.'),
  }[m.off];
  const est = m.est ? T('geschatte ', 'estimated ') : '';

  const strava = async () => {
    if (!linked()) { connect(); return; }
    sending = T('Bezig met versturen…', 'Sending…');
    refresh();
    try {
      ride.strava = String(await upload(ride));
      note(T('Staat op Strava.', 'It is on Strava.'));
    } catch (e) {
      if (e.message === 'duplicate') { ride.strava = 'yes'; note(T('Deze rit stond al op Strava.', 'This ride was on Strava already.')); }
      else note(e.message === 'link' ? T('Koppel Strava opnieuw en verstuur dan nog eens.', 'Connect Strava again, then send once more.')
        : e.message === 'busy' ? T('Strava is nog bezig. Kijk daar over een minuut.', 'Strava is still working. Look there in a minute.')
        : T('Versturen lukt niet. De rit blijft hier bewaard.', 'Sending failed. The ride stays saved here.') + ` (${e.message})`,
        { ms: 6000, kind: 'bad' });
    }
    if (ride.strava) await rides.put(ride);
    sending = '';
    refresh();
  };
  let toEndurain = '';
  const sendEndurain = async () => {
    if (!endurain.linked()) { endurainSheet(app, sendEndurain); return; }
    toEndurain = T('Bezig met versturen…', 'Sending…');
    refresh();
    try {
      ride.endurain = await endurain.upload(ride);
      note(ride.endurain === 'duplicate' ? T('Deze rit stond al op Endurain.', 'This ride was on Endurain already.') : T('Staat op Endurain.', 'It is on Endurain.'));
    } catch (e) {
      const why = { link: T('Koppel Endurain opnieuw en verstuur dan nog eens.', 'Connect Endurain again, then send once more.'),
        scope: T('Deze sleutel mag geen ritten toevoegen. Maak er een met ‘Activiteitsbestanden uploaden’.', 'This key may not add rides. Make one with ‘Upload activity files’.'),
        busy: T('Endurain is nog bezig. Kijk daar over een minuut.', 'Endurain is still working. Look there in a minute.'),
        invalid_file: T('Endurain kon dit bestand niet lezen.', 'Endurain could not read this file.') };
      note(why[e.message] || T('Versturen lukt niet. De rit blijft hier bewaard.', 'Sending failed. The ride stays saved here.') + ` (${e.message})`, { ms: 6000, kind: 'bad' });
    }
    if (ride.endurain) await rides.put(ride);
    toEndurain = '';
    refresh();
  };
  // The first way out is the big one.
  const first = app.config.strava ? 'strava' : app.config.endurain ? 'endurain' : 'garmin';

  // The name has the local time, so it is easy to find among the downloads.
  const two = n => String(n).padStart(2, '0');
  const t = new Date(ride.id);
  const name = `waaier-${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}-${two(t.getHours())}${two(t.getMinutes())}.fit`;
  const file = new File([encode(ride)], name, { type: 'application/octet-stream' });
  // An iPhone shares any file, and saves to Files that way. Elsewhere a
  // download is the sure way: some browsers on Android say they can share a
  // FIT file and then refuse.
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const shares = !!navigator.canShare?.({ files: [file] });
  let saved = false;
  const download = () => {
    const a = h('a', { href: URL.createObjectURL(file), download: name, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    if (!saved) { saved = true; refresh(); }
  };
  // Refused at once is refused by the browser, not closed by you: then save it.
  const share = async () => {
    const t0 = performance.now();
    try { await navigator.share({ files: [file] }); } catch (e) {
      sensors.say(`share: ${e.name} ${e.message}`);
      if (e.name !== 'AbortError' || performance.now() - t0 < 800) download();
    }
  };
  const garmin = () => {
    if (apple && shares) { share(); return; }
    download();
    window.open(GARMIN, '_blank', 'noopener');
  };

  function refresh() {
    later();
    fill(el,
      h('header', { class: 'bar' }, btn(T('Terug', 'Back'), () => app.go(fresh ? (net.room ? 'lobby' : 'home') : 'rides'),
        { ic: 'back', bare: true, cls: 'quiet' }), h('h1', {}, m.name)),
      h('p', { class: 'when' }, fmt.date(ride.id), m.partners?.length ? T(', met ', ', with ') + m.partners.join(', ') : '', '. ',
        fresh && T('Bewaard op dit apparaat.', 'Saved on this device.')),
      // Ridden in a group: everyone's ride beside it, as their numbers come in.
      fresh && !!m.code && m.code === net.code && btn(T('De groep na de rit', 'The group after the ride'), () => groupSheet(),
        { ic: 'bars', cls: 'wide' }),
      h('div', { class: 'stats main' }, stat(fmt.time(s.secs), '', T('gereden', 'ridden')),
        stat(fmt.km(s.dist), 'km', T('afstand', 'distance')), stat(s.power, 'W', T('gemiddeld', 'average'))),
      raceBoard(m.race), stretchBoard(m.race), timesBoard(m),
      (won.length > 0 || (fresh && weeks > 1)) && h('div', { class: 'board' }, h('h2', {}, T('Verdiend', 'Earned')), won.length > 0 && badges(won),
        fresh && weeks > 1 && h('p', {}, T(`Je rijdt nu ${weeks} weken op rij.`, `You have ridden ${weeks} weeks in a row.`))),
      h('div', { class: 'board' }, powerBars(ride.samples.map(x => x[1]), m.ftp || 200),
        h('p', { class: 'hint' }, T(`Vermogen. De lijn is je ${est}FTP, ${m.ftp} W.`, `Power. The line is your ${est}FTP, ${m.ftp} W.`),
        m.est && !ftp && T(' Doe de FTP-test bij Trainingen, of zet je eigen FTP bij Instellingen.', ' Do the FTP test in Workouts, or set your own FTP in Settings.'))),
      // The FTP, and the best minute it comes from: work above FTP leans on it.
      ftp > 0 && h('div', { class: 'board alert' }, h('p', {},
        h('b', {}, T(`Je FTP volgens deze test: ${ftp} W. `, `Your FTP by this test: ${ftp} W. `)),
        T('Dat is 75% van je beste minuut.', 'That is 75% of your best minute.'),
        m.top && T(' Je hebt de hele test uitgereden, dus hij is minstens zo hoog. Doe hem nog eens met deze FTP.',
          ' You rode the whole test, so it is at least this high. Do it again with this FTP.')),
        btn(T(`Reken voortaan met ${ftp} W`, `Use ${ftp} W from now on`), () => { changeMe({ ftp, map: s.best60 }); note(T('Aangepast.', 'Changed.')); }, { cls: 'go' })),
      off && h('div', { class: 'board alert' }, h('p', {}, h('b', {}, T('Geen FTP uit deze test. ', 'No FTP from this test. ')), off)),
      h('div', { class: 'stats' },
        stat(s.np, 'W', T('genormaliseerd', 'normalized')), stat(fmt.pct(s.if), '', T(`van je ${est}FTP`, `of your ${est}FTP`)),
          stat(s.tss, '', T('trainingsbelasting (TSS)', 'training load (TSS)')), stat(s.kj, 'kJ', T('arbeid', 'work')),
        s.hr > 0 && stat(s.hr, 'bpm', T('hartslag', 'heart rate')), s.cadence > 0 && stat(s.cadence, 'rpm', T('trapfrequentie', 'cadence')),
          s.up > 5 && stat(s.up, 'm', T('geklommen', 'climbed')), m.lead > 0 && stat(fmt.time(m.lead), '', T('op kop', 'in the lead'))),
      h('div', { class: 'send' },
        app.config.strava && (ride.strava ? h('p', { class: 'done' }, T('Op Strava gezet', 'On Strava'))
          : btn(sending || (linked() ? T('Zet op Strava', 'Send to Strava') : T('Koppel Strava', 'Connect Strava')), strava,
          { cls: 'go wide', disabled: !!sending })),
        app.config.endurain && (ride.endurain ? h('p', { class: 'done' }, T('Op Endurain gezet', 'On Endurain'),
          ride.endurain !== 'duplicate' && [' · ', h('a', { href: `${app.config.endurain}/activity/${ride.endurain}`, target: '_blank',
          rel: 'noopener' }, T('bekijk', 'view'))])
          : btn(toEndurain || (endurain.linked() ? T('Zet op Endurain', 'Send to Endurain') : T('Koppel Endurain', 'Connect Endurain')),
            sendEndurain, { cls: 'wide' + (first === 'endurain' ? ' go' : ''), disabled: !!toEndurain })),
        btn(T('Zet op Garmin', 'Send to Garmin'), garmin, { cls: 'wide' + (first === 'garmin' ? ' go' : '') }),
        h('p', { class: 'hint' }, apple && shares && !saved
          ? [T('Kies ‘Bewaar in Bestanden’. Open daarna ', 'Choose ‘Save to Files’. Then open '),
          h('a', { href: GARMIN, target: '_blank', rel: 'noopener' }, T('importeren bij Garmin', 'import at Garmin')), T(' en kies ', ' and pick '),
          h('b', {}, name), '.']
          : saved ? [T('Bewaard als ', 'Saved as '), h('b', {}, name),
            T(', bij je downloads. Kies dat bestand bij ', ', in your downloads. Pick that file at '),
            h('a', { href: GARMIN, target: '_blank', rel: 'noopener' }, T('importeren bij Garmin', 'import at Garmin')), '.']
            : [T('Bewaart de rit en opent importeren bij Garmin. Kies daar ', 'Saves the ride and opens import at Garmin. There, pick '), h('b', {}, name), '.']),
        h('p', { class: 'hint' },
          T('Een geïmporteerde rit telt bij Garmin niet mee voor je trainingsbelasting. Moet dat wel, neem hem dan ook op met je horloge.',
          'At Garmin an imported ride does not count for your training load. If it should, record it on your watch as well.')),
        h('div', { class: 'row' },
          btn(T('Bewaar het FIT-bestand', 'Save the FIT file'), download, { ic: 'download', cls: 'grow' }),
          shares && btn(T('Deel', 'Share'), share, { ic: 'share', 'aria-label': T('Deel het FIT-bestand', 'Share the FIT file') }))));
  }
  refresh();
  return { el, refresh };
}

export function list(app) {
  const el = h('section', { class: 'page' });
  const refresh = async () => {
    const all = await rides.all().catch(() => []);
    const got = earned(all);
    const weeks = streak(all.map(r => r.id));
    const km = all.reduce((a, r) => a + (r.stats.dist || 0), 0);
    // Of a race: the place; a record beaten.
    const mark = m => [m.race?.place > 0 && m.race.of > 1 && T(` · ${nth(m.race.place)} van ${m.race.of}`, ` · ${nth(m.race.place)} of ${m.race.of}`),
      m.records?.some(p => p.pr) && ' · PR!'];
    fill(el, h('header', { class: 'bar' }, btn(T('Terug', 'Back'), () => app.go('home'), { ic: 'back', bare: true, cls: 'quiet' }), h('h1', {}, T('Mijn ritten', 'My rides'))),
      !all.length && h('p', { class: 'empty' }, T('Nog geen ritten. Na je eerste rit staat hij hier.', 'No rides yet. Your first one will be here.')),
      all.length > 0 && h('div', { class: 'board' },
        h('p', {}, h('b', {}, T(`${fmt.km(km, 0)} km in ${all.length} ${all.length === 1 ? 'rit' : 'ritten'}`,
          `${fmt.km(km, 0)} km in ${all.length} ${all.length === 1 ? 'ride' : 'rides'}`)),
          weeks > 1 ? T(`, ${weeks} weken op rij.`, `, ${weeks} weeks in a row.`) : '.'),
        badges(BADGES.filter(b => got[b]))),
      all.map(r => h('div', { class: 'list-row board' },
        h('button', { type: 'button', class: 'pick', onclick: () => app.go('summary', { ride: r }) },
        h('span', { class: 'grow' }, h('b', {}, r.meta.name), h('small', {}, fmt.date(r.id), mark(r.meta))), h('span', { class: 'nums' }, fmt.time(r.stats.secs)),
        h('span', { class: 'nums' }, r.stats.power + ' W')),
        btn(T('Verwijder rit', 'Delete ride'), async () => {
          if (confirm(T('Deze rit voorgoed verwijderen?', 'Delete this ride for good?'))) { await rides.drop(r.id); refresh(); }
        }, { ic: 'trash', bare: true, cls: 'quiet' }))));
  };
  refresh();
  return { el };
}
