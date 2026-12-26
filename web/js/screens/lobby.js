// Before the ride: who is there, what we ride, who coaches.
import { sensors } from '../ble/sensors.js';
import { call } from '../call.js';
import { ics, linkOf, nextRide, validClub } from '../engine/club.js';
import { MOST, PACE } from '../engine/company.js';
import { hexOf, hues } from '../engine/kit.js';
import { raceLength, finishes, lapsOf, roadKey } from '../engine/race.js';
import { KINDS, grouped, landOf, partOf } from '../engine/lands.js';
import { build, pack, parseGpx, unpack, withMapHeights } from '../engine/route.js';
import { SCHEDULES, next } from '../engine/schedule.js';
import { anew } from '../engine/sky.js';
import { fromFile, needsFtp } from '../engine/workfile.js';
import { WORKOUTS, length, load, remaining, watts } from '../engine/workout.js';
import * as icu from '../intervals.js';
import { leaveRoom } from '../main.js';
import { net } from '../net.js';
import { FIRST, WENT, fetchRoad, nowOf, roadOf } from '../roads.js';
import { myFtp, profile } from '../session.js';
import { me, store } from '../store.js';
import { dial } from '../dial.js';
import { T, btn, choice, fill, fmt, h, icon, lang, note, sheet, stepper, toggle } from '../ui.js';
import { ask } from '../words.js';
import { editor } from './editor.js';
import { explorerOf } from './explore.js';
import { routeMap, sketchOf, traceOf } from './map.js';
import { bars, profileLine } from './graphs.js';
import { WAYS, codesSheet, groupSheet, leadSheet, ownText, raceText, wayOf, wayText, withWay } from './coach.js';
import { profileSheet } from './me.js';
import { picture, skyRow } from './picture.js';
import { World3D, load3d, worldOf } from '../view/choice3d.js';
import { bakeBar } from '../view/loading.js';
import { HOME } from '../where.js';
import { keyNow, make, stateNow } from '../worlds.js';

// Words of our own come in both languages, those of a file in its own.
const inLang = x => (Array.isArray(x) ? x[lang() === 'nl' ? 0 : 1] : x);
const nameOf = w => inLang(w.name);
const aboutOf = w => inLang(w.about) || '';
const DEFAULT = { mode: 'ride', route: FIRST, even: true, together: false };
// Of a route that went: that a plan of before now has another.
const sayWent = id => note(T(`De route ${WENT[id].name} is vervangen. De nieuwe staat voor je klaar.`,
  `The route ${WENT[id].name} was replaced. The new one is ready for you.`), { ms: 6000 });

// The plan of a ride, as three questions. ctx: {plan, road, wait, set(plan), setRoad(packed), can, solo, redraw};
// wait: one of ours as the light list has it, while its road comes.
function planBoard(app, ctx) {
  const { plan, road, wait, set, can, solo } = ctx;
  const train = plan.mode === 'workout', roams = exploring(ctx);
  const w = plan.workout;
  // The code of the 3D world, beforehand: so it is there as the ride begins.
  if (!World3D && picture() !== '2d' && worldOf(plan.route, road)) load3d();
  const most = w && watts(myFtp(), top(w), { map: me.map });
  const guess = me.ftp ? '' : T(' (je FTP is geschat)', ' (your FTP is estimated)');
  const line = train || roams ? 0 : raceLength(plan.finish, road);
  // Where one of ours lies: its country, before its length.
  const ours = app.roads.find(r => r.id === plan.route);
  const where = ours ? landNames()(landOf(ours)) + ', ' : '';
  // My best time on this road, shown before the start: a lap, or up to its end.
  // Not in a wind: that sets no record.
  const rec = road && !roams && !plan.wind && (store.get('records') || {})[roadKey(plan.route, road)];
  const best = rec ? T(`. Jouw beste ${road.loop ? 'ronde' : 'tijd'}: ${fmt.time(rec.secs)}`, `. Your best ${road.loop ? 'lap' : 'time'}: ${fmt.time(rec.secs)}`) : '';
  const pick = (text, sub, art, fn, about) => h(can ? 'button' : 'div', { type: can ? 'button' : null, class: 'pick', onclick: can ? fn : null },
    h('span', { class: 'grow' }, h('b', {}, text), h('small', {}, sub)), art, can && h('em', {}, T('Wijzig', 'Change')),
    about && h('small', { class: 'about' }, about));
  return [
    can ? choice(T('Wat gaan we doen?', 'What shall we do?'),
      [['ride', T('Route rijden', 'Ride a route')], ['workout', T('Training', 'Workout')], ...(mayExplore(ctx) ? [['explore', T('Verkennen', 'Explore')]] : [])],
      train ? 'workout' : roams ? 'explore' : 'ride',
      // A group keeps together at first in a workout, and rides on the FTP % level on a route.
      mode => set(withWay({ ...plan, mode, workout: mode === 'workout' ? plan.workout || plain(suggested()) : undefined },
        solo ? wayOf(plan) : mode === 'workout' ? 'together' : 'even')))
      : h('h2', {}, train ? T('Training', 'Workout') : T('Route rijden', 'Ride a route')),
    train && w && pick(w.name, w.test ? untilDone(w) : T(`${fmt.time(length(w))}, voor jou tot ${most} W`,
      `${fmt.time(length(w))}, up to ${most} W for you`) + guess, bars(w, { small: true }),
      () => workoutSheet(app, x => set({ ...plan, workout: x })), aboutOf(w)),
    train && w?.test && testInfo(solo),
    wait ? pick(wait.name || '…', waitText(wait), wait.shape && profileLine(shapeOf(wait), { small: true }), () => routeSheet(app, ctx.setRoad, plan.route))
      : pick(road ? road.name : T('Open weg', 'Open road'), road
        ? where + T(`${fmt.km(road.total)} km, ${road.gain} hoogtemeters`, `${fmt.km(road.total)} km, ${road.gain} m of climbing`) + best
        : T('Vlak door de polder, zonder einde', 'Flat through the polder, no end'), road && !road.flat && profileLine(road, { small: true }),
      () => routeSheet(app, ctx.setRoad, plan.route)),
    roams && h('p', { class: 'hint' }, worldOf(plan.route, road) && plan.route !== 'gpx'
      ? T('Je begint aan de start van deze route en kiest dan zelf je weg: links, rechtdoor of rechts, met de knoppen onderaan of de pijltjestoetsen.',
        'You begin at the start of this route and then choose your own way: left, straight on or right, with the buttons at the bottom or the arrow keys.')
      : T('Verkennen kan op een van onze routes: kies er een bij Wijzig.', 'You can explore one of our routes: pick one at Change.')),
    plan.route === 'gpx' && road?.lat && app.config.worlds && ownWorld(road, can, ctx.redraw),
    // The season, the time of day, the weather and the wind of the ride, with it.
    skyRow({ plan, lat: road?.lat?.[0] ?? 52, can, solo, set, redraw: ctx.redraw }),
    // A race: to a line, after laps or kilometres. It rides on real watts
    // and kilos, unless the FTP % level is chosen again.
    can && !train && !roams && h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Finish', 'Finish')),
      h('small', {}, !line ? T('Geen: je rijdt tot je stopt', 'None: you ride until you stop')
        : solo && !plan.bots ? T(`${kmOf(line)} km tegen de klok: je tijd telt.`, `${kmOf(line)} km against the clock: your time counts.`)
          : T(`Een wedstrijd van ${kmOf(line)} km: wie is het eerst binnen?`, `A race of ${kmOf(line)} km: who is in first?`))),
      stepper(T('Finish', 'Finish'), finishText(plan.finish, road), x => {
        const all = finishes(road);
        const f = all[Math.min(all.length - 1, Math.max(0, all.findIndex(o => same(o, plan.finish, road)) + x))];
        set({ ...plan, finish: f || undefined, ...(f && !line ? { even: false } : {}) });
      }, { small: true })),
    !can && !train && line > 0 && h('p', { class: 'hint' }, T(`Een wedstrijd: de finish is na ${finishText(plan.finish, road)}`,
      `A race: the finish is after ${finishText(plan.finish, road)}`) + (plan.finish.km ? '.' : `, ${kmOf(line)} km.`)),
    // How we ride together, and alone who comes along: a row, its choices in a sheet.
    !roams && groupRow(ctx, train, line),
  ];
}

// Exploring (engine/explore.js): alone, and in 3D, in whose worlds the roads are.
const mayExplore = ({ solo }) => solo && picture() !== '2d';
const exploring = ctx => ctx.plan.mode === 'explore' && mayExplore(ctx);

// How we ride together (one of WAYS) and, alone, the computer's riders: what was
// chosen, in a row; for who may choose, a tap opens the choices.
function groupRow(ctx, train, line) {
  const { plan, can, solo } = ctx;
  const n = plan.bots || 0;
  const [name, what, word] = wayText(wayOf(plan), solo && !n);
  const company = solo && (!n ? T('niemand mee', 'nobody along')
    : T(n === 1 ? '1 computerrijder' : `${n} computerrijders`, n === 1 ? '1 computer rider' : `${n} computer riders`)
      + (train ? '' : ', ' + (plan.pace ? `${fmt.num(plan.pace, 1)} W/kg` : T('zoals jij', 'like you'))));
  const text = h('span', { class: 'grow' }, h('b', {}, [name, company].filter(Boolean).join(' · ')),
    h('small', {}, !can ? what : solo ? T('Wie er meerijdt: hoeveel en hoe hard', 'Who rides along: how many, how hard')
      : T('Hoe we samen rijden', 'How we ride together')));
  return can ? h('button', { type: 'button', class: 'pick', onclick: () => waySheet(ctx, train, line) }, text, h('em', {}, T('Kies', 'Pick')))
    : h('div', { class: 'pick' }, text, ask(word));
}

// The choices of groupRow. Alone the company too: how many, up to MOST, and
// their pace: mine, or one of their own on a slider, with − and +, or
// typed in W/kg or in watts (more than 10 is watts). Moving it changes no
// more than its numbers here, so a finger on it stays on it.
function waySheet(ctx, train, line) {
  const { solo } = ctx;
  let { plan } = ctx;
  sheet(solo ? T('Computerrijders', 'Computer riders') : T('De groep', 'The group'), draw => {
    const set = (p, again = true) => { plan = p; ctx.set(p); if (again) draw(); };
    const way = wayOf(plan), n = plan.bots || 0, pace = plan.pace || 0;
    const alone = solo && !n;
    const label = !solo ? T('Zo rijden we samen', 'How we ride together') : alone ? T('Je snelheid', 'Your speed') : T('Zo rijden jullie', 'How you ride');
    const paceLabel = T('Tempo van de computerrijders', 'Pace of the computer riders');
    const watt = v => `${Math.round(v * me.kg)} W`;
    // From mine to a pace of their own: 75% of my FTP, in W/kg.
    const start = () => Math.min(PACE.hi, Math.max(PACE.lo, Math.round(((0.75 * myFtp()) / me.kg) * 10) / 10));
    const keep = v => {
      v = Math.round(v * 100) / 100;
      set({ ...plan, pace: v }, false);
      slide.value = v;
      slide.setAttribute('aria-valuetext', `${fmt.num(v, 1)} W/kg, ${watt(v)}`);
    };
    const typed = pace > 0 && dial({ label: paceLabel, named: false, lo: PACE.lo, hi: PACE.hi, step: 0.1, px: 6, inputmode: 'decimal',
      get: () => plan.pace, set: keep, show: v => [`${fmt.num(v, 1)} W/kg`, watt(v)], text: v => fmt.num(v, 1),
      next: (v, dir) => (dir > 0 ? Math.floor(v * 10 + 1e-6) + 1 : Math.ceil(v * 10 - 1e-6) - 1) / 10,
      read: t => { const x = parseFloat(t.replace(',', '.')); return x > 10 ? x / me.kg : x; } });
    const slide = pace > 0 && h('input', { type: 'range', class: 'pace', min: PACE.lo, max: PACE.hi, step: 0.1, value: pace, 'aria-label': paceLabel,
      'aria-valuetext': `${fmt.num(pace, 1)} W/kg, ${watt(pace)}`, oninput: e => { keep(+e.target.value); typed.update(); } });
    return [
      solo && h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Computerrijders', 'Computer riders'), ask('company')),
        h('small', {}, T('Een wiel om achter te zitten', 'A wheel to sit behind'))),
      stepper(T('Computerrijders', 'Computer riders'), String(n), x => set({ ...plan, bots: Math.min(MOST, Math.max(0, n + x)) }), { small: true })),
      // With nobody along there is nobody to keep together with.
      h('div', { class: 'field tall' }, h('b', {}, label, ask(wayText(way)[2])),
        choice(label, WAYS.filter(x => !alone || x !== 'together').map(x => [x, ...wayText(x, alone).slice(0, 2)]),
          alone && way === 'together' ? 'off' : way, x => set(withWay(plan, x))),
        plan.even && line > 0 && !alone && h('p', { class: 'hint' }, raceText())),
      // Their own pace, or mine; in a workout they ride its steps.
      solo && !train && n > 0 && h('div', { class: 'field tall' }, h('b', {}, T('Hun tempo', 'Their pace')),
        choice(T('Hun tempo', 'Their pace'), [['like', T('Zoals jij', 'Like you'), T('Rij je weg, dan jagen ze je na; val je terug, dan wachten ze',
          'Ride away and they chase you; drop back and they wait')], ['own', T('Een eigen tempo', 'A pace of their own'),
          T('Ze wachten niet op je: blijf in het wiel, of laat ze gaan', 'They do not wait: stay on the wheel, or let them go')]],
        pace ? 'own' : 'like', x => set({ ...plan, pace: x === 'own' ? start() : 0 })),
        typed, slide,
        pace > 0 && h('p', { class: 'hint' }, T('Tik op het getal om te typen: W/kg, of watt.', 'Tap the number to type: W/kg, or watts.'))),
    ];
  });
}

// An end of a ride in a few words.
const kmOf = m => fmt.km(m, m % 1000 ? 1 : 0);
const same = (a, b, road) => lapsOf(a, road) === lapsOf(b, road) && (a?.km || 0) === (b?.km || 0);
function finishText(f, road) {
  if (!raceLength(f, road)) return T('geen', 'none');
  if (f.km) return `${f.km} km`;
  const n = lapsOf(f, road);
  if (road.loop) return n === 1 ? T('1 ronde', '1 lap') : T(`${n} ronden`, `${n} laps`);
  return n === 1 ? T('het eind', 'the end') : T('heen en terug', 'there and back');
}

// What a ride takes of a workout: one of ours keeps its id, for a plan to see it was ridden.
const plain = w => ({ name: nameOf(w), steps: w.steps, ...(w.id ? { id: w.id } : {}), ...(w.about ? { about: w.about } : {}), ...(w.test ? { test: true } : {}) });
// The workout to start from: the next one of a plan; without one an easy ride,
// or for who trains (their level) or knows their FTP sweet spot.
const ours = id => WORKOUTS.find(w => w.id === id);
const suggested = () => ours(next(store.get('schedule'))?.id) || ours(me.ftp || ['fit', 'race'].includes(me.level) ? 'sweet' : 'easy');
const top = w => Math.max(...w.steps.map(s => (Array.isArray(s.p) ? Math.max(...s.p) : s.p)));
// A ramp test has no end of its own: you ride until you cannot go on. How
// long that is for the FTP it is ridden by, as on the bike.
const untilDone = w => {
  const min = Math.round(remaining(w, 0) / 60);
  return T(`Zo’n ${min} minuten: elke minuut zwaarder, tot je niet meer kunt`, `About ${min} minutes: harder every minute, until you cannot go on`);
};

// Before the FTP test: what happens, and when not to. In a group the clock
// is the coach's: who is done stops their own ride.
function testInfo(solo) {
  return h('div', { class: 'board alert' },
    h('p', {}, T('Eerst 5 minuten inrijden. Dan rij je elke minuut 6% zwaarder, tot je niet meer kunt: het eind is alles wat je hebt. ',
      'First 5 minutes of warming up. Then every minute is 6% harder, until you cannot go on: the end is all you have. '),
      solo ? T('Lukt het niet meer om je pedalen vlot rond te krijgen, tik dan op ‘Ik kan niet meer’ en rij rustig uit. ',
        'When you can no longer keep your pedals turning briskly, tap ‘I cannot go on’ and spin easy. ')
        : T('Lukt het niet meer om je pedalen vlot rond te krijgen, tik dan op Stop en bewaar je rit. ',
          'When you can no longer keep your pedals turning briskly, tap Stop and save your ride. '),
      T('Je FTP is 75% van je beste minuut op de trappen: harder dan ze vragen telt niet mee.',
        'Your FTP is 75% of your best minute on the stairs: harder than they ask does not count.')),
    h('p', {}, h('b', {}, T('Niet als je ziek bent. ', 'Not when you are ill. ')),
      T('Heb je hartklachten, vraag dan eerst je arts. Stop meteen bij duizeligheid, pijn op de borst of als je je niet goed voelt.',
      'With heart trouble, ask your doctor first. Stop at once if you feel dizzy, have chest pain or feel unwell.')));
}

// A ride alone as it was last set up, in one way (a plan of before may
// have had two). The FTP % level was on there unseen before it could be
// chosen: off once, as it now starts.
export function soloPlan() {
  const last = store.get('solo') || { plan: { ...DEFAULT, even: false, bots: 2 }, road: null, v: 2 };
  const plan = last.v ? last.plan : { ...last.plan, even: false };
  return { ...last, plan: withWay(plan, wayOf(plan)), v: 2 };
}

// The 3D world of a route of one's own (a prototype: docs/world3d.md,
// "Worlds from the server"). The server builds it as soon as the route is
// chosen, for who chooses it (can); under the route a bar of how far it
// is, followed while this screen shows it; done, a line, and the numbers
// of the bake small under it.
let following = 0; // the timer of the bar shown
function ownWorld(road, can, redraw) {
  const box = h('div', { class: 'bake-at' });
  let bar = null, was = null;
  const paint = () => {
    const key = keyNow(road), s = key ? stateNow(key) : null, state = s?.state || '';
    if (can && state === 'none') make(road).catch(() => {});
    if (state === 'queued' || state === 'baking') {
      if (!bar) fill(box, (bar = bakeBar('bake')).el);
      bar.set(s);
    } else if (state !== was) {
      bar = null;
      fill(box, bakeEnd(s));
      // Done: the plan's picture says 3D now.
      if (was === 'queued' || was === 'baking') redraw?.();
    }
    was = state;
  };
  paint();
  clearInterval(following);
  const timer = (following = setInterval(() => (box.isConnected ? paint() : clearInterval(timer)), 1000));
  return box;
}
// Where the bake ended: done, with its numbers to read off (in all,
// fetched, computing, memory, pieces, size); refused; failed.
function bakeEnd(s) {
  const n = s?.index?.length || 0, b = s?.stats || {};
  const t = fmt.time(b.secs || 0), mb = fmt.num(b.mb || 0, 1), cpu = fmt.num(b.cpu || 0, 1), kb = fmt.num(b.worldKB || 0);
  if (s?.state === 'done') {
    return h('div', { class: 'bake' }, h('b', {}, T('Route klaar', 'Route ready')),
      h('small', {}, T(`Gemaakt in ${t} min: ${mb} MB opgehaald, ${cpu} s gerekend, geheugen ten hoogste ${b.peakMB || '?'} MB; `
        + `${n} ${n === 1 ? 'deel' : 'delen'}, ${kb} kB.`, `Made in ${t} min: ${mb} MB fetched, ${cpu} s computing, memory at most `
        + `${b.peakMB || '?'} MB; ${n} ${n === 1 ? 'part' : 'parts'}, ${kb} kB.`)));
  }
  if (s?.state === 'refused') {
    return h('p', { class: 'hint' }, s.why === 429
      ? T('De route bouwen kan nu niet: van hier zijn net al routes gebouwd. Later probeert hij het opnieuw.',
        'The route cannot be built now: routes were built from here just now. Later it tries again.')
      : T('De route bouwen kan nu niet: de server bouwt al veel routes. Zo probeert hij het opnieuw.',
        'The route cannot be built now: the server is building many routes. It tries again shortly.'));
  }
  if (s?.state === 'failed') {
    return h('p', { class: 'hint' }, T('De route bouwen lukte niet: je rijdt over de getekende weg.', 'Building the route did not work out: you ride the drawn road.'));
  }
  return null;
}

// ---------- a ride alone ----------

// workout: one picked beforehand.
export function soloSheet(app, workout) {
  if (!me.name) { profileSheet(app, { first: true, then: () => soloSheet(app, workout) }); return; }
  let { plan, road } = soloPlan();
  // A workout picked, or else the next of my plan in place of the last one.
  const x = next(store.get('schedule'));
  if (workout) plan = { ...plan, mode: 'workout', workout };
  else if (plan.mode === 'workout' && x && !x.done && plan.workout?.id !== x.id) plan = { ...plan, workout: plain(ours(x.id)) };
  const was = plan.route;
  plan = { ...plan, route: nowOf(was) };
  let redraw;
  const save = () => { store.set('solo', { plan, road: plan.route === 'gpx' ? road : null, v: 2 }); redraw(); };
  const ourRoad = roadWait(app, () => redraw());
  // Exploring: the roads of the route's world are fetched first.
  let coming = false;
  const explore = async (route, close) => {
    const asked = plan, { route: id, sky, wind, changing } = anew(plan);
    coming = true;
    redraw();
    try {
      const explorer = await explorerOf(id, route);
      if (!d.open || plan !== asked) return; // closed, or something else chosen meanwhile
      close();
      app.start(true, { mode: 'explore', route: id, sky, wind, changing }, explorer.route, explorer);
    } catch (e) {
      console.warn('explore:', e);
      note(T('De wegen van deze wereld laden nu niet.', 'The roads of this world do not load now.'), { kind: 'bad' });
    } finally { coming = false; if (d.open) redraw(); }
  };
  const d = sheet(T('Alleen rijden', 'Ride alone'), (draw, close) => {
    redraw = draw;
    // road: an own GPX route, kept with the plan; one of ours comes from roads/.
    const w = plan.route === 'gpx' || plan.route === 'open' ? {} : ourRoad(plan.route);
    const route = unpack(plan.route === 'gpx' ? road : w.road), roams = exploring({ plan, solo: true });
    const go = () => { if (roams) { explore(route, close); return; } close(); app.start(true, anew({ ...plan, mode: plan.mode === 'workout' ? 'workout' : 'ride' }), route); };
    return [
      planBoard(app, { plan, road: route, wait: w.wait, can: true, solo: true, redraw: draw, set: p => { plan = p; save(); },
        setRoad: (id, r) => { plan = { ...plan, route: id }; road = id === 'gpx' ? r : null; save(); } }),
      w.wait ? h('p', { class: 'wait' }, waitText(w.wait))
      : sensors.ready ? btn(coming ? T('De wegen laden…', 'Loading the roads…') : T('Start', 'Start'), go,
        { cls: 'go wide big', disabled: coming || (roams && (plan.route === 'gpx' || !worldOf(plan.route, route))) })
        : [btn(T('Trainer verbinden', 'Connect your trainer'), app.sensors, { cls: 'go wide big' }),
          h('p', { class: 'hint' }, T('Nog geen fiets bij de hand? Zet daar de proeftrainer aan.',
          'No bike at hand? Switch on the demo trainer there.'))],
    ];
  });
  // Kept so, it is said once.
  if (plan.route !== was) { save(); sayWent(was); }
  // A trainer connected (or the demo one switched on) from here: Start
  // shows at once, not only after closing and opening this again.
  let ready = sensors.ready;
  const off = sensors.watch(() => { if (sensors.ready !== ready) { ready = sensors.ready; redraw(); } });
  d.addEventListener('close', off);
}

// ---------- workouts and routes ----------

// done(workout) with the one picked, or just made.
export function workoutSheet(app, done) {
  // Today's workouts on the intervals.icu calendar, asked as the sheet opens.
  let today = !app.config.offline && icu.linked() ? null : 'off';
  sheet(T('Trainingen', 'Workouts'), (draw, close) => {
    if (today === null) { today = 'wait'; icu.today().then(l => { today = l; }, e => { today = e.message; }).then(draw); }
    const mine = store.get('workouts') || [];
    const pick = w => { close(); done(plain(w)); };
    const keep = w => store.set('workouts', [w, ...mine]);
    // Its name, how long and hard, the picture; under it what it is for.
    const row = (w, label, edit) => h('div', { class: 'list-row' },
      h('button', { type: 'button', class: 'pick', onclick: () => pick(w) },
        h('span', { class: 'grow' }, h('b', {}, nameOf(w)), h('small', {}, w.test ? untilDone(w) : `${fmt.time(length(w))}, ${load(w)} TSS`)),
        bars(w, { small: true }), w.about && h('small', { class: 'about' }, aboutOf(w))),
      btn(label, edit, { ic: 'edit', bare: true, cls: 'quiet' }));
    const made = w => { keep(w); pick(w); };
    // A file from elsewhere: watts in one that names no FTP are shares of mine.
    const file = h('input', { type: 'file', accept: '.zwo,.erg,.mrc', hidden: true, onchange: async () => {
      const f = file.files[0];
      file.value = '';
      // A workout is a few kB; intervals.icu's come in at 1 MB at most too.
      if (f.size > 1 << 20) { note(T('Dit bestand is te groot voor een training: meer dan 1 MB.', 'This file is too large for a workout: over 1 MB.'), { kind: 'bad' }); return; }
      const text = await f.text();
      const w = fromFile(text, { name: f.name, ftp: myFtp() });
      if (!w) {
        note(/<sportType>\s*run/i.test(text) ? T('Dit is een looptraining. Waaier rijdt alleen op de fiets.', 'This is a running workout. Waaier only rides the bike.')
          : T('Hier staat geen training in die we kunnen lezen.', 'There is no workout in this file that we can read.'), { kind: 'bad' });
        return;
      }
      keep(w);
      draw();
      note(needsFtp(text, f.name) ? T(`${w.name} staat erbij. Het bestand noemt geen FTP: de watts tellen als delen van jouw ${myFtp()} W.`,
        `${w.name} is added. The file names no FTP: its watts count as shares of your ${myFtp()} W.`) : T(`${w.name} staat erbij.`, `${w.name} is added.`), { ms: 6000 });
    } });
    const yours = w => T(`Eigen versie van ${nameOf(w)} maken`, `Make your own version of ${nameOf(w)}`);
    const copy = w => () => editor({ name: T(`${nameOf(w)}, mijn versie`, `${nameOf(w)}, my version`), steps: w.steps, about: w.about, ...(w.test ? { test: true } : {}) }, made);
    return [
      planRow(draw, pick),
      calendar(today, w => row(w, yours(w), copy(w))),
      btn(T('Maak je eigen training', 'Make your own workout'), () => editor(null, made), { ic: 'plus', cls: 'go wide' }),
      mine.length > 0 && h('h3', {}, T('Van jou', 'Yours')),
      mine.map((w, i) => row(w, T(`${nameOf(w)} aanpassen`, `Edit ${nameOf(w)}`),
        () => editor(w, x => { store.set('workouts', x ? mine.map((o, k) => (k === i ? x : o)) : mine.filter((_, k) => k !== i)); draw(); }, true))),
      h('h3', {}, T('Klaar om te rijden', 'Ready to ride')),
      h('p', { class: 'hint' }, T('Bij elk: hoe lang, en hoe zwaar hij telt (TSS). Een uur op je FTP is 100.',
        'With each: how long, and how much it counts (TSS). An hour at your FTP is 100.'), ask('tss')),
      WORKOUTS.map(w => row(w, yours(w), copy(w))),
      btn(T('Open een bestand: .zwo, .erg of .mrc', 'Open a file: .zwo, .erg or .mrc'), () => file.click(), { cls: 'wide' }), file,
      h('p', { class: 'hint' }, T('Van Zwift, intervals.icu, TrainerRoad en andere. Een training van jou gaat er ook weer uit, als .zwo of voor je Garmin: tik op het potlood.',
        'From Zwift, intervals.icu, TrainerRoad and others. A workout of yours goes out again too, as .zwo or for your Garmin: tap the pencil.')),
    ];
  });
}

// The workouts on today's intervals.icu calendar, each ready to ride; or why
// there are none. today: the list, 'wait', 'link', 'away', or 'off'.
function calendar(today, row) {
  if (today === 'off') return null;
  const say = text => h('p', { class: 'hint' }, text);
  const list = Array.isArray(today) ? today.map(e => ({ e, w: fromFile(e.text, { name: e.name }) })) : [];
  return [h('h3', {}, T('Vandaag bij intervals.icu', 'Today at intervals.icu')),
    today === 'wait' ? say(T('Even kijken in je kalender…', 'Looking at your calendar…'))
      : today === 'link' ? say(T('intervals.icu kent je sleutel niet meer. Koppel het opnieuw bij Instellingen.',
        'intervals.icu no longer knows your key. Connect it again in Settings.'))
        : !Array.isArray(today) ? say(T('intervals.icu is nu niet bereikbaar.', 'intervals.icu cannot be reached now.'))
          : !list.length ? say(T('Vandaag staat er geen training in je kalender.', 'There is no workout on your calendar today.'))
            : list.map(({ e, w }) => (w ? row(w) : say(T(`${e.name || 'Een training'}: zonder stappen om te rijden.`, `${e.name || 'A workout'}: no steps to ride.`))))];
}

// A plan of a few weeks: the next workout in it, ready to ride; or one to follow.
function planRow(draw, pick) {
  const at = store.get('schedule');
  const x = next(at);
  const plans = () => scheduleSheet(draw);
  if (!x) {
    return h('button', { type: 'button', class: 'board line', onclick: plans }, icon('list'), h('span', { class: 'grow' },
      h('b', {}, T('Volg een schema', 'Follow a plan')),
      h('small', {}, T('Een paar weken, elke week drie trainingen. Hier staat steeds de volgende klaar.',
        'A few weeks, three workouts a week. The next one is always ready here.'))));
  }
  const w = ours(x.id);
  return h('div', { class: 'board plan-next' },
    x.done ? h('p', {}, T(`Je schema ${inLang(x.plan.name)} is klaar. Goed gedaan! Kies een nieuw schema, of rij vrij.`,
      `Your plan ${inLang(x.plan.name)} is done. Well done! Pick a new plan, or ride as you like.`))
      : h('div', { class: 'list-row' }, h('button', { type: 'button', class: 'pick', onclick: () => pick(w) },
        h('span', { class: 'grow' }, h('small', {}, T(`${inLang(x.plan.name)}, week ${x.week} van ${x.of}: training ${x.nth} van ${x.per}`,
          `${inLang(x.plan.name)}, week ${x.week} of ${x.of}: workout ${x.nth} of ${x.per}`)), h('b', {}, nameOf(w))),
        bars(w, { small: true }), h('small', { class: 'about' }, aboutOf(w)))),
    h('div', { class: 'row' },
      !x.done && btn(T('Sla deze over', 'Skip this one'), () => { store.set('schedule', { ...at, n: (at.n || 0) + 1 }); draw(); }, { cls: 'quiet' }),
      btn(T('Schema’s', 'Plans'), plans, { ic: 'list', cls: 'quiet' })));
}

// The plans, each week of one, and starting or stopping it.
function scheduleSheet(done) {
  let shown = store.get('schedule')?.id || SCHEDULES[0].id;
  sheet(T('Trainingsschema', 'Training plan'), (draw, close) => {
    const at = store.get('schedule');
    const p = SCHEDULES.find(x => x.id === shown);
    const mine = at?.id === p.id;
    let k = 0;
    return [
      h('p', {}, T('Elke week drie trainingen, in een vaste volgorde. Rij ze wanneer het je past: bij Trainingen staat steeds de volgende klaar. '
        + 'Rij je hem voor het grootste deel, dan komt de volgende. De FTP-test telt zodra hij je een FTP geeft.',
      'Three workouts a week, in a fixed order. Ride them when it suits you: in Workouts the next one is always ready. '
        + 'Ride most of it, and the next one comes up. The FTP test counts once it gives you an FTP.')),
      h('div', { class: 'field tall' }, h('b', {}, T('Schema', 'Plan')),
        choice(T('Schema', 'Plan'), SCHEDULES.map(x => [x.id, inLang(x.name), T(`${x.weeks.length} weken. `, `${x.weeks.length} weeks. `) + inLang(x.about)]),
          shown, v => { shown = v; draw(); })),
      h('ol', { class: 'weeks' }, p.weeks.map((wk, i) => h('li', {}, h('b', {}, T(`Week ${i + 1}`, `Week ${i + 1}`)),
        h('span', {}, wk.map(id => (mine && k++ < at.n ? '✓ ' : '') + nameOf(ours(id))).join(', '))))),
      mine ? btn(T('Stop met dit schema', 'Stop this plan'), () => { store.set('schedule', undefined); close(); done(); }, { cls: 'wide danger' })
        : btn(T('Begin met dit schema', 'Start this plan'), () => { store.set('schedule', { id: p.id, n: 0 }); close(); done(); }, { cls: 'go wide' }),
    ];
  });
}

// The routes by part of the world and country; one's own GPX routes and the
// open road apart. Opens where the chosen one is (chosen: the plan's route),
// that one marked and in sight. A country with more routes than fit at a
// glance opens on a tap; the chosen one's is open. Above them the kinds
// (lands.js's KINDS) there are in that part: one picked, only its routes, all
// of them open.
const PART_NAMES = () => ({ europe: T('Europa', 'Europe'), africa: T('Afrika', 'Africa'), asia: T('Azië', 'Asia'), america: T('Amerika', 'America'),
  oceania: T('Oceanië', 'Oceania'), own: T('Eigen', 'Own') });
const KIND_NAMES = () => ({ climb: T('Klimmen', 'Climbs'), flat: T('Vlak', 'Flat'), hills: T('Heuvels', 'Hills'), cobbles: T('Kasseien', 'Cobbles'),
  gravel: T('Gravel en mtb', 'Gravel and mtb'), city: T('Stad', 'City'), short: T('Kort', 'Short') });
function landNames() {
  let names = null;
  try { names = new Intl.DisplayNames([lang()], { type: 'region' }); } catch { /* the codes, then */ }
  return code => { try { return names?.of(code) || code; } catch { return code; } };
}
// One of ours as the light list has it: its heights at a few points, for the small profile.
const shapeOf = p => ({ ele: p.shape, n: p.shape.length });
const waitText = w => (w.failed ? T('Laden lukt nu niet. Zonder netwerk rijd je de routes die je hier al eens koos.',
  'This does not load now. Without a network you ride the routes you chose here before.') : T('Even laden…', 'Loading…'));

// One of ours, its road fetched as it is chosen: {road} once it is here,
// else {wait}: what the list has of it, while it comes or when it failed.
// A failure holds while that route stays chosen: chosen again after another,
// it is asked again. A route the list no longer has is the open road, as it was.
function roadWait(app, redraw) {
  let busy = null;
  let failed = null;
  return id => {
    if (failed !== id) failed = null;
    const road = roadOf(id);
    if (road) return { road };
    const known = app.roads.find(r => r.id === id);
    if (failed === id) return !app.roads.length || known ? { wait: { ...known, failed: true } } : {};
    if (busy !== id) {
      busy = id;
      fetchRoad(id, true).then(p => { if (busy !== id) return; busy = null; if (!p) failed = id; redraw(); });
    }
    return { wait: known || { id } };
  };
}

// A route of one's own without heights gets those of the height map, where
// the server builds worlds; it is chosen only once it has them, so nobody
// starts on it flat while they come. Without them within HEIGHTS_MS (or
// from a server that builds no worlds) it is ridden flat, and said so.
const HEIGHTS_MS = 20000;
async function heightsOf(app, p) {
  if (!p.flat) return p;
  const kept = unpack(p);
  let s = null, shown = false;
  if (app.config.worlds) {
    const slow = setTimeout(() => { shown = true; note(T('Hoogteprofiel ophalen…', 'Fetching the height profile…'), { ms: HEIGHTS_MS }); }, 500);
    s = await Promise.race([make(kept).catch(() => null), new Promise(ok => setTimeout(ok, HEIGHTS_MS))]);
    clearTimeout(slow);
  }
  if (s?.ele?.length === kept.n) {
    const r = withMapHeights(kept, s.ele);
    if (shown) note(T(`Hoogteprofiel klaar: ${r.gain} hoogtemeters.`, `Height profile ready: ${r.gain} m of climbing.`), { ms: 2500 });
    return pack(r);
  }
  note(T('Deze route heeft geen hoogtes: je rijdt hem vlak.', 'This route has no heights: you ride it flat.'), { ms: 6000 });
  return p;
}

function routeSheet(app, done, chosen) {
  const name = landNames();
  const groups = grouped(app.roads, name);
  const ours = app.roads.find(r => r.id === chosen);
  let part = ours ? partOf(landOf(ours)) : 'own', kind = 'all';
  const open = new Set(ours ? [landOf(ours)] : []);
  let first = true;
  sheet(T('Kies een route', 'Pick a route'), (draw, close) => {
    const mine = store.get('routes') || [];
    // One of ours as the light list has it, or an own route, packed whole;
    // its road from above small beside it, a tap away from the map.
    const row = (p, hint, extra) => {
      const r = p.lat ? unpack(p) : p;
      const on = !!p.id && p.id === chosen;
      const steep = p.steep ? T(`, tot ${Math.round(p.steep)}%`, `, up to ${Math.round(p.steep)}%`) : '';
      const trace = p.lat ? traceOf(p) : p.trace;
      return r && h('div', { class: 'list-row' + (on ? ' chosen' : '') }, h('button',
        { type: 'button', class: 'pick', 'aria-current': on ? 'true' : null, onclick: async e => {
          const b = e.currentTarget, q = p.id ? p : await heightsOf(app, p);
          if (!b.isConnected) return;
          if (q !== p) store.set('routes', mine.map(x => (x === p ? q : x)));
          close();
          done(p.id || 'gpx', q);
        } },
        h('span', { class: 'grow' }, h('b', { class: p.id ? null : 'own' }, r.name),
          h('small', {}, (on ? T('Gekozen. ', 'Chosen. ') : '') + `${fmt.km(r.total)} km, ${r.gain} m${steep}. ${hint}`)),
        !r.flat && (p.lat ? profileLine(r, { small: true }) : p.shape && profileLine(shapeOf(p), { small: true }))),
      trace?.length >= 4 && h('button', { type: 'button', class: 'sketch-btn', 'aria-label': T(`Kaart van ${r.name}`, `Map of ${r.name}`),
        title: T('Op de kaart', 'On the map'), onclick: () => routeMap(p, app.config.tiles) }, sketchOf(trace)), extra);
    };
    const file = h('input', { type: 'file', accept: '.gpx,application/gpx+xml', hidden: true, onchange: async () => {
      const f = file.files[0];
      // A ride of hours, each second a point, is a few MB.
      if (f.size > 20 << 20) { note(T('Dit bestand is te groot voor een route: meer dan 20 MB.', 'This file is too large for a route: over 20 MB.'), { kind: 'bad' }); return; }
      const g = parseGpx(await f.text());
      const r = build(g.name || f.name.replace(/\.gpx$/i, ''), g.points);
      if (!r) { note(T('In dit bestand staat geen route.', 'There is no route in this file.'), { kind: 'bad' }); return; }
      // Where the server builds worlds it starts at once, on the route as it
      // is kept and sent (its key is everyone's).
      const p = await heightsOf(app, pack(r));
      if (!file.isConnected) return;
      if (!p.flat && app.config.worlds) make(unpack(p)).catch(() => {});
      if (!store.set('routes', [p, ...mine].slice(0, 12))) store.set('routes', [p]);
      close();
      done('gpx', p);
    } });
    const names = PART_NAMES(), kindName = KIND_NAMES();
    const tabs = choice(T('Waar', 'Where'), [...groups.map(g => [g.part, names[g.part]]), ['own', names.own]], part, v => { part = v; first = true; draw(); });
    let here = groups.find(g => g.part === part);
    const there = here?.lands.flatMap(l => l.routes) || [], kinds = KINDS.filter(k => there.some(p => p.kind === k)), only = kinds.includes(kind);
    if (only) here = grouped(there.filter(p => p.kind === kind), name)[0];
    // Few countries, few routes: all open.
    const all = here && (only || here.lands.length <= 2 || here.lands.reduce((t, l) => t + l.routes.length, 0) <= 5);
    const lands = here?.lands.map(({ land, routes }) => {
      const shown = all || open.has(land);
      const list = routes.map(p => p.name).join(', ');
      return h('section', { class: 'land' },
        all ? h('h3', {}, name(land)) : h('button', { type: 'button', class: 'land-head', 'aria-expanded': String(shown),
          onclick: () => { if (shown) open.delete(land); else open.add(land); draw(); } },
        h('span', { class: 'grow' }, h('b', {}, name(land)), h('small', {}, `${routes.length} ${routes.length === 1 ? 'route' : 'routes'}` + (shown ? '' : `: ${list}`))),
        icon(shown ? 'up' : 'down')),
        shown && routes.map(p => row(p, p.hint[lang() === 'nl' ? 0 : 1])));
    });
    // The chosen one in sight, once, as the sheet or the part opens.
    if (first) { first = false; requestAnimationFrame(() => document.querySelector('dialog[open] .list-row.chosen')?.scrollIntoView({ block: 'nearest' })); }
    return [
      tabs, kinds.length > 1 && h('div', { class: 'kinds' }, choice(T('Soort', 'Kind'), [['all', T('Alle', 'All')], ...kinds.map(k => [k, kindName[k]])],
        only ? kind : 'all', v => { kind = v; draw(); })), file,
      part === 'own' ? [
        btn(T('Open een GPX-bestand', 'Open a GPX file'), () => file.click(), { ic: 'plus', cls: 'go wide' }),
        h('p', { class: 'hint' }, T('In een groep zien de anderen ook waar je route begint. Laat hem niet bij je voordeur starten. '
          + 'Hun ritten bewaren hem zonder plaatsen en zonder naam, en sturen hem zo nergens heen.',
        'In a group the others see where your route starts. Do not start it at your front door. '
          + 'Their rides keep it without places and without its name, and so send it nowhere.')),
        mine.map((p, i) => row(p, '', btn(T('Verwijderen', 'Delete'), () => { store.set('routes', mine.filter((_, k) => k !== i)); draw(); },
          { ic: 'trash', bare: true, cls: 'quiet' }))),
        h('div', { class: 'list-row' + (chosen === 'open' ? ' chosen' : '') }, h('button',
          { type: 'button', class: 'pick', 'aria-current': chosen === 'open' ? 'true' : null, onclick: () => { close(); done('open', null); } },
          h('span', { class: 'grow' }, h('b', {}, T('Open weg', 'Open road')),
            h('small', {}, (chosen === 'open' ? T('Gekozen. ', 'Chosen. ') : '') + T('Vlak door de polder, zonder einde', 'Flat through the polder, no end'))))),
      ] : lands,
      h('p', { class: 'hint' }, 'Routes: © OpenStreetMap'),
    ];
  });
}

// ---------- the group ----------

export function lobby(app) {
  const el = h('section', { class: 'lobby' });
  let asked = false;
  // One of ours the host chose, while its road comes: then plan and road go
  // to the group together, as one's own GPX route goes at once.
  let pending = null;
  // The host's plan as kept on the device, until the group has one: shown,
  // changed and sent from there, read anew each time.
  const kept = () => { const p = store.get('plan') || DEFAULT; return withWay({ ...p, route: nowOf(p.route) }, wayOf(p)); };
  let old = ''; // the route that went the group's plan was rid of
  const choose = (id, then) => {
    pending = id;
    fetchRoad(id, true).then(p => {
      if (pending !== id) return;
      pending = null;
      if (net.room) then(p);
      refresh();
    });
  };
  // One of ours for the group: its plan and its road together.
  const take = id => choose(id, road => {
    if (!road) { note(T('Deze route laadt nu niet. Probeer het zo nog eens.', 'This route does not load now. Try again in a moment.'), { kind: 'bad' }); return; }
    set({ ...(net.room.plan.mode ? net.room.plan : kept()), route: id });
    net.give(road);
  });
  const set = p => { store.set('plan', { ...p, route: p.route === 'gpx' ? 'open' : p.route }); net.send({ t: 'plan', plan: p }); };
  const refresh = () => {
    const r = net.room;
    if (!r) return;
    const boss = r.host === net.you || r.coach === net.you;
    // What stays of a club is its own host's and coach's, not one's who stands in.
    const keeps = boss && !r.stands?.includes(net.you);
    if (boss && !r.plan.mode && !asked) {
      asked = true;
      const start = p => { const now = anew(kept()); net.send({ t: 'plan', plan: { ...now, route: p ? now.route : 'open' } }); if (p) net.give(p); };
      const { route } = kept(), was = store.get('plan')?.route || route;
      if (was !== route) { store.set('plan', kept()); sayWent(was); }
      if (route === 'open' || route === 'gpx') start(null);
      else choose(route, start);
    }
    // A club's plan, as the server kept it, may name a route that went: once
    // the one in its place, for all; until that loads they have the old road.
    if (boss && r.phase !== 'ride' && !r.follows && nowOf(r.plan.route) !== r.plan.route && old !== r.plan.route) {
      old = r.plan.route;
      sayWent(old);
      take(nowOf(old));
    }
    const plan = r.plan.mode ? r.plan : boss ? kept() : DEFAULT;
    const road = net.road(plan);
    const coach = r.riders.find(x => x.id === r.coach);
    const mine = r.riders.find(x => x.id === net.you);
    const riding = r.phase === 'ride';
    fill(el,
      h('header', { class: 'bar' }, btn(T('Verlaten', 'Leave'), leaveRoom,
        { ic: 'back', cls: 'quiet tool', 'aria-label': T('Groep verlaten', 'Leave the group') }), h('h1', {}, T('Jullie groep', 'Your group')),
        h('button', { type: 'button', class: 'me-btn', onclick: app.me }, h('i', { class: 'jersey', style: { '--c': hues(r.riders).get(net.you) || hexOf(me.color) } }),
        h('span', {}, me.name))),
      h('div', { class: 'lobby-cols' },
        h('div', { class: 'col' },
          h('div', { class: 'board invite' }, h('span', { class: 'grow' },
            h('small', {}, r.club ? T('Vaste link van de club', 'The club’s fixed link') : T('Code om mee te doen', 'Code to join')),
            r.club ? h('strong', { class: 'code club' }, r.club) : h('strong', { class: 'code', 'aria-label': r.code.split('').join(' ') }, r.code)),
            btn(T('Deel link', 'Share link'), () => share(HOME + net.path()), { ic: 'share', cls: 'go' })),
          r.club ? clubBoard(r, keeps) : boss && btn(T('Maak er een vaste clublink van', 'Make it a fixed club link'), () => clubSheet(app), { ic: 'link', cls: 'wide quiet' }),
          boss && !keeps && h('p', { class: 'hint' },
            T('Je neemt het over tot de host van de club er is. De vaste tijd, de open rit, meerijden en wie eruit moet, laat je aan de club zelf.',
              'You stand in until the club’s host is here. The fixed time, the open ride, riding along and who must leave are for the club itself.')),
          // Two groups, one coach: this one rides along with another, or others with this one.
          r.follows ? followBoard(r, keeps)
            : keeps && !r.trail?.length && btn(T('Rij mee met een andere groep', 'Ride along with another group'), followSheet, { ic: 'link', cls: 'wide quiet' }),
          // ... which it may let go, if they are its own.
          (r.trail || []).map(t => h('div', { class: 'field' }, h('p', { class: 'hint' }, trailText(t)),
            keeps && btn(T('Laat los', 'Let go'), () => net.send({ t: 'drop', id: t.id }), { cls: 'quiet', style: { flex: 'none' }, 'aria-label': trailLet(t) }))),
          asks(r) && h('div', { class: 'board' },
            h('p', {}, h('b', {}, T('Bel mee?', 'Join the call?')), ' ',
              T(`Jullie zijn met ${here(r)}: zie en hoor elkaar, ook onderweg.`, `There are ${here(r)} of you: see and hear each other, on the road too.`)),
            h('div', { class: 'row' }, btn(T('Bel mee met beeld en geluid', 'Join the video call'), () => call.join(), { ic: 'cam', cls: 'go grow' }),
              btn(T('Nu niet', 'Not now'), () => { notNow = ride(r); refresh(); }))),
          h('div', { class: 'echelon' }, r.riders.map((p, i) => riderRow(p, i, r, boss))),
          r.riders.filter(p => p.ask).map(p => h('p', { class: 'hint' },
            T(`${p.ask} vraagt om de plek van ${p.name}, op een ander scherm.`, `${p.ask} asks for ${p.name}’s place, on another screen.`))),
          // Who was put out, this time: the host or coach may let them back.
          keeps && r.out?.length > 0 && h('div', { class: 'board' }, h('b', {}, T('Uit de groep gezet', 'Removed from the group')),
            r.out.map(k => h('div', { class: 'field' }, h('span', {}, k.name),
              btn(T('Mag terug', 'May come back'), () => net.send({ t: 'unkick', id: k.id }),
                { cls: 'quiet', 'aria-label': T(`${k.name} mag terug`, `${k.name} may come back`) })))),
          r.riders.length < 2 && h('p', { class: 'hint' },
            T('Je bent de eerste. Deel de link, dan sluiten de anderen achter je aan.',
            'You are the first. Share the link and the others line up behind you.')),
          // Once the others are there: nobody new.
          boss ? (r.riders.length > 1 || r.locked) && h('div', { class: 'board' }, lockToggle(r))
            : r.locked && h('p', { class: 'hint' }, T('De groep is op slot: er komt niemand nieuw bij.', 'The group is locked: nobody new joins.')),
          // Open: for everyone, under Meedoen on the home screen, to join without a code.
          app.config.open && (keeps ? h('div', { class: 'board' }, openToggle(r))
            : r.open && h('p', { class: 'hint' },
              T('Open rit: iedereen op deze server ziet de groep, en kan meedoen.', 'Open ride: everyone on this server sees the group, and can join.'))),
          callRow(r),
          // A phone beside the laptop: big numbers, and the call from there.
          !mine?.watch && btn(T('Telefoon als tweede scherm', 'Phone as a second screen'), mateSheet, { ic: 'link', cls: 'wide quiet' })),
        h('div', { class: 'col' },
          // The last ride, side by side, as each one's phone sent it.
          !riding && r.sums?.length > 0 && btn(T('De groep na de vorige rit', 'The group after the last ride'), () => groupSheet(!!mine?.watch),
            { ic: 'bars', cls: 'wide' }),
          h('div', { class: 'board' }, planBoard(app, { plan, road, can: boss && !riding && !r.follows, set, redraw: refresh,
            wait: pending && { ...app.roads.find(x => x.id === pending), failed: false },
            setRoad: (id, p) => {
              if (!p || p.lat) { pending = null; set({ ...plan, route: id }); if (p) net.give(p); return; }
              take(id);
              refresh();
            } })),
          // Who leads, by name; for the others, a tap says what the coach can do.
          h('button', { type: 'button', class: 'board line', onclick: () => (boss ? coachSheet(r) : leadSheet(r)) }, icon('target'),
            h('span', { class: 'grow' },
              h('b', {}, coach ? T(`${coach.name} is de coach`, `${coach.name} is the coach`) : T('Geen coach', 'No coach')),
              h('small', {}, leadText(r, coach, boss)))),
          // Watching or coaching from the side takes no place on the road.
          h('div', { class: 'board' }, toggle(T('Ik fiets niet mee', 'I am not riding'),
            T('Kijken of coachen: geen plek op de weg, wel in het gesprek.', 'Watch or coach: no place on the road, but in the call.'), !!mine?.watch,
            v => watchMe(app, r, v), ask('watch'))),
          !sensors.ready && !mine?.watch && h('button', { type: 'button', class: 'board line', onclick: app.sensors }, h('i', { class: 'lamp' }),
            h('span', { class: 'grow' }, h('b', {}, T('Trainer verbinden', 'Connect your trainer')),
            h('small', {}, leads(r) && !r.follows && !sensors.paired ? T('Zonder trainer coach je vanaf de kant: bij de start fiets je niet mee, je ziet ieders getallen.',
              'Without a trainer you coach from the side: at the start you do not ride, you see everyone’s numbers.')
              : T('Alleen coachen of kijken kan ook zonder', 'Not needed to coach or watch')))))),
      h('footer', { class: 'lobby-go' }, riding ? btn(T('Aansluiten bij de rit', 'Join the ride'), () => app.start(false, r.plan, road), { cls: 'go wide big' })
        : r.follows ? h('p', { class: 'wait' }, T(`Wachten tot groep ${r.follows} start`, `Waiting for group ${r.follows} to start`))
        : boss ? (pending ? h('p', { class: 'wait' }, T('Route laden…', 'Loading the route…'))
          : btn(T('Start de rit', 'Start the ride'), () => { if (plan.wind?.any) set(anew(plan)); net.send({ t: 'start' }); }, { cls: 'go wide big' }))
          : h('p', { class: 'wait' }, T(`Wachten tot ${(coach || r.riders.find(x => x.id === r.host))?.name} start`,
            `Waiting for ${(coach || r.riders.find(x => x.id === r.host))?.name} to start`))));
    const v = el.querySelectorAll('[data-face]');
    for (const f of v) { const video = call.video(f.dataset.face); if (video) { f.replaceChildren(video); video.play().catch(() => {}); } }
  };
  refresh();
  return { el, refresh };
}

// Who leads the workout: the coach, and without one the host.
const leads = r => (r.coach ? r.coach === net.you : r.host === net.you);

// Under the coach's name: what the coach does, or who leads without one;
// for the others, that a tap says more.
function leadText(r, coach, boss) {
  const host = r.riders.find(x => x.id === r.host)?.name || '?';
  if (r.follows) {
    return T(`De coach van groep ${r.follows} leidt de training. Tik voor wat die kan.`, `The coach of group ${r.follows} leads the workout. Tap for what they can do.`);
  }
  if (coach) {
    return T('Bepaalt het tempo en de doelen voor iedereen', 'Sets the pace and the targets for everyone')
      + (boss ? '' : T('. Tik voor wat de coach kan.', '. Tap for what the coach can do.'));
  }
  return boss ? T('Jij bedient de training. Tik om iemand coach te maken.', 'You run the workout. Tap to make someone the coach.')
    : T(`${host} leidt de training, als host. Tik voor wat die kan.`, `${host} leads the workout, as the host. Tap for what they can do.`);
}

// A rider in the echelon; a second one behind the first eight. Who leads
// sees each one's FTP (a guess, said so), maximum heart rate and own level.
function riderRow(p, i, r, boss) {
  const what = p.id === r.coach ? T('Coach', 'Coach') : '';
  const adj = r.clock.adj?.[p.id] || 1;
  const own = p.own ? T(` · eigen ${ownText(p.own)}`, ` · own ${ownText(p.own)}`) : '';
  return h('button', { type: 'button', class: 'rider' + (p.on ? '' : ' away'), style: { '--i': i % 8, '--c': hues(r.riders).get(p.id) }, disabled: !boss,
    onclick: () => seatSheet(r, p) },
    h('span', { class: 'face', 'data-face': p.id }, h('i', { class: 'jersey' })),
      h('span', { class: 'grow' }, h('b', {}, p.name + (p.id === net.you ? T(' (jij)', ' (you)') : '')),
      h('small', {}, !p.on ? T('Even weg', 'Away') : p.watch ? T('Kijkt mee, fietst niet', 'Watching, not riding')
        : p.meter ? T('Vermogensmeter klaar', 'Power meter ready') : p.ready ? T('Trainer klaar', 'Trainer ready') : T('Zonder trainer', 'No trainer')),
      leads(r) && !p.watch && h('small', { class: 'ftp' },
        T(`FTP ${p.ftp} W${p.est ? ', geschat' : ''} · ${p.maxhr ? 'hartslag max ' + p.maxhr : 'hartslag max niet gegeven'}`,
          `FTP ${p.ftp} W${p.est ? ', estimated' : ''} · ${p.maxhr ? 'heart rate max ' + p.maxhr : 'heart rate max not given'}`)
        + (adj !== 1 ? T(` · niveau ${fmt.pct(adj)}`, ` · level ${fmt.pct(adj)}`) : '') + own)),
      what && h('em', {}, what));
}

// Watch or coach without riding, or ride again: when there is room for it;
// in the lobby, and on the bike. Chosen, not made so at the start.
export function watchMe(app, r, v) {
  const most = v ? app.config.watchers || 4 : app.config.riders || 16;
  if (r.riders.filter(x => !!x.watch === v).length >= most) {
    note(v ? T(`Er kijken er al ${most} mee: meer kan niet.`, `${most} are watching already: no more can.`)
      : T('Op de weg is geen plek meer.', 'There is no place left on the road.'), { kind: 'bad' });
    return;
  }
  app.sideline = false;
  net.look(v);
  net.profile(profile());
}

// One rider's own level, on top of everyone's: before the start too, and it
// stays with them from ride to ride in this group.
export function levelRow(r, p) {
  const adj = r.clock.adj?.[p.id] || 1;
  return [h('div', { class: 'field' }, h('span', {}, h('b', {}, T(`Niveau van ${p.name}`, `Level of ${p.name}`)),
    h('small', {}, T('Blijft voor de volgende ritten', 'Stays for the rides to come'))),
    stepper(p.name, fmt.pct(adj), x => { net.send({ t: 'clock', op: 'adj', id: p.id, x: Math.round((adj + x * 0.05) * 100) / 100 }); })),
  p.est && h('p', { class: 'hint' }, T(`De FTP van ${p.name} is geschat: ${p.ftp} W. Te zwaar of te licht? Dan helpt dit.`,
    `${p.name}’s FTP is estimated: ${p.ftp} W. Too hard or too easy? This helps.`))];
}

// The call, asked for over the riders while others are in the group and I
// am not in the call: one tap, and the browser asks for the camera and
// microphone. Not now, or hung up: not asked again until the next ride.
let notNow = '';
const ride = r => `${net.code}:${r.ride}`;
const here = r => r.riders.filter(x => x.on).length;
const asks = r => call.supported() && !call.in && here(r) > 1 && notNow !== ride(r);

function callRow(r) {
  if (!call.supported() || asks(r)) return null;
  if (!call.in) return btn(T('Bel mee met beeld en geluid', 'Join the video call'), () => call.join(), { ic: 'cam', cls: 'wide' });
  return [h('div', { class: 'row three' },
    btn(T('Microfoon', 'Microphone'), () => call.toggle('mic'), { ic: call.mic ? 'mic' : 'micOff', 'aria-pressed': String(call.mic), disabled: call.busy }),
    btn(T('Camera', 'Camera'), () => call.toggle('cam'), { ic: call.cam ? 'cam' : 'camOff', 'aria-pressed': String(call.cam), disabled: call.busy }),
    btn(T('Ophangen', 'Hang up'), () => { notNow = ride(r); call.hangup(); })),
  call.up > 0 && btn(T('Vergelijk de veiligheidscode', 'Compare the safety code'), codesSheet, { ic: 'check', cls: 'wide quiet' }),
  // Past eight a phone cannot keep up: why some are not seen or heard.
  call.far > 0 && h('p', { class: 'hint' }, T(`${call.far} in het gesprek zie en hoor je niet. Het gaat van toestel naar toestel, en met meer dan 8 `
    + 'tegelijk bellen is te veel voor een telefoon: je hebt de coach, en op de weg wie het dichtst bij je rijdt.',
  `${call.far} in the call you do not see or hear. It goes from device to device, and calling more than 8 at once is too much for a phone: `
    + 'you have the coach, and on the road whoever rides nearest to you.'))];
}

export function coachSheet(r) {
  sheet(T('Wie is de coach?', 'Who is the coach?'), (_, close) => [
    h('p', {},
      T('De coach bepaalt het plan: zwaarder of lichter, de volgende stap, en een tweede doel voor trapfrequentie of hartslag. Meefietsen hoeft niet.',
      'The coach runs the plan: harder or easier, the next step, and a second goal for cadence or heart rate. The coach need not ride.')),
    r.riders.map(p => btn(p.name, () => { net.send({ t: 'coach', id: p.id }); close(); }, { cls: 'wide' + (p.id === r.coach ? ' go' : '') })),
    btn(T('Geen coach', 'No coach'), () => { net.send({ t: 'coach', id: '' }); close(); }, { cls: 'wide' + (r.coach ? '' : ' go') }),
  ]);
}

// ---------- the roles and the places: the host's and the coach's ----------

// As the room is now; in a workout, who leads sets the rider's own level here.
const seatSheet = (r, p) => sheet(p.name, (_, close) => {
  const now = net.room || r;
  const q = now.riders.find(x => x.id === p.id) || p;
  return [leads(now) && now.plan.mode === 'workout' && !q.watch && levelRow(now, q), seatActs(now, q, close)];
}, { live: () => JSON.stringify([net.room?.clock.adj, net.room?.riders.find(x => x.id === p.id)]) });

// What the host or coach can do about one rider (p): make them coach, or
// host; free the place of one who is away, put out one who is here; and say
// yes or no to who asks for the place, on another screen.
export function seatActs(r, p, close) {
  const mine = p.id === net.you;
  const say = m => { net.send(m); close(); };
  // Out, once asked again: they cannot come back by themselves.
  const out = () => sheet(T(`${p.name} uit de groep zetten?`, `Remove ${p.name}?`), (_, back) => [
    h('p', {}, T(`${p.name} kan dan niet meer terug in deze groep, tot je het weer toestaat. Zet de groep ook op slot, dan komt er niemand nieuw bij.`,
      `${p.name} then cannot come back into this group, until you allow it again. Lock the group too, and nobody new joins.`)),
    btn(T('Nee, laat maar', 'No, leave it'), back, { cls: 'wide big' }),
    btn(T(`Ja, zet ${p.name} eruit`, `Yes, remove ${p.name}`), () => { back(); say({ t: 'kick', id: p.id }); }, { cls: 'wide danger' }),
  ]);
  return [
    p.ask && h('div', { class: 'board alert' },
      h('p', {}, T(`${p.ask} vraagt om de plek van ${p.name}, om verder te rijden op een ander scherm.`,
        `${p.ask} asks for ${p.name}’s place, to ride on on another screen.`)),
      btn(T(`Ja, dat is ${p.name}`, `Yes, that is ${p.name}`), () => say({ t: 'let', id: p.id, ok: true }), { cls: 'go wide' }),
      btn(T('Nee', 'No'), () => say({ t: 'let', id: p.id, ok: false }), { cls: 'wide' })),
    p.id === r.coach ? btn(T('Geen coach meer', 'No coach any more'), () => say({ t: 'coach', id: '' }), { cls: 'wide' })
      : btn(T(`Maak ${p.name} coach`, `Make ${p.name} the coach`), () => say({ t: 'coach', id: p.id }), { ic: 'target', cls: 'wide' }),
    r.host === net.you && !mine && p.on && btn(T(`Maak ${p.name} host`, `Make ${p.name} the host`), () => say({ t: 'host', id: p.id }), { cls: 'wide' }),
    !p.on ? [btn(T('Plek vrijgeven', 'Free the place'), () => say({ t: 'free', id: p.id }), { ic: 'trash', cls: 'wide' }),
      h('p', { class: 'hint' }, T(`Komt ${p.name} terug, dan als nieuwe rijder.`, `If ${p.name} comes back, it is as a new rider.`))]
      : !mine && p.id !== r.host && !r.stands?.includes(net.you) && btn(T('Uit de groep zetten', 'Remove from the group'), out, { cls: 'wide danger' }),
  ];
}

// The room on lock: nobody new comes in; who was there comes back.
const openToggle = r => toggle(T('Open rit', 'Open ride'),
  T('Iedereen op deze server ziet de groep bij Meedoen, met de naam van de host en de route, en kan zonder code meedoen.',
    'Everyone on this server sees the group under Join in, with the host’s name and the route, and can join without a code.'),
  !!r.open, v => net.send({ t: 'open', ok: v }));

export const lockToggle = r => toggle(T('Groep op slot', 'Lock the group'),
  T('Niemand nieuw komt erbij. Wie al meereed, kan terug.', 'Nobody new joins. Who rode along can come back.'),
  r.locked, v => net.send({ t: v ? 'lock' : 'unlock' }));

// A phone died, and its rider goes on here: which of the riders who are
// away is it? why: 'full' or 'locked', or '' when my name is among them,
// before I am in: then closed, I come in as someone new. watch: the road is
// full, but there is room to watch or coach.
export function awaySheet(code, away, why, watch = false) {
  let picked = false;
  const pick = id => { picked = true; if (why) net.join(code, profile(), id); else net.ask(id); };
  const d = sheet(away.length ? T('Reed je al mee?', 'Were you riding already?') : T('De groep is vol', 'The group is full'), (_, close) => [
    away.length > 0 && h('p', {}, why === 'full' ? T('De groep is vol. ', 'The group is full. ') : why === 'locked' ? T('De groep is op slot. ', 'The group is locked. ') : '',
      T('Reed je mee op een ander scherm, dat weg is? Kies je naam: dan rij je verder op je plek, als de host of coach ja zegt.',
        'Were you riding on another screen, which is gone? Pick your name: you ride on in your place, once the host or coach says yes.')),
    away.map(p => btn(p.name, () => { close(); pick(p.id); }, { cls: 'wide' })),
    watch && [h('p', {}, T('Op de weg is geen plek meer. Kijken of coachen kan nog: je zit in het gesprek, maar rijdt niet mee.',
      'There is no place left on the road. You can still watch or coach: you are in the call, but do not ride.')),
      btn(T('Kijk mee, zonder fiets', 'Watch, without a bike'), () => { picked = true; close(); net.join(code, profile(), '', true); }, { ic: 'cam', cls: 'go wide' })],
    btn(why ? T('Nee', 'No') : T('Nee, ik ben nieuw', 'No, I am new'), close, { cls: 'wide quiet' }),
  ]);
  d.addEventListener('close', () => { if (!picked && !why) net.ask(''); });
}

// Asked: until the host or coach says yes or no. Closed, I ask no more.
export function waitSheet(name) {
  const d = sheet(T('Even wachten', 'One moment'), (_, close) => [
    h('p', {}, T(`Je vraagt om de plek van ${name}. De host of coach ziet het en zegt ja of nee.`, `You ask for ${name}’s place. The host or coach sees it and says yes or no.`)),
    btn(T('Niet meer vragen', 'Stop asking'), close, { cls: 'wide' }),
  ]);
  d.addEventListener('close', () => { if (!net.online) net.drop(); });
}

// Someone asks for a place: the host and the coach are asked, once each
// time; answered, by the one or the other, the question goes. On the bike
// (riding) a sheet would be in the way: a note, and the tile says it.
const asked = new Map(); // the place and who asks for it → the sheet, or null
export function askers(r, riding = false) {
  for (const [k, d] of asked) if (!r.riders.some(p => p.id + p.ask === k)) { d?.close(); asked.delete(k); }
  if (r.host !== net.you && r.coach !== net.you) return;
  for (const p of r.riders.filter(x => x.ask && !asked.has(x.id + x.ask))) {
    if (riding) {
      note(T(`${p.ask} vraagt om de plek van ${p.name}. Tik op ${p.name} voor ja of nee.`, `${p.ask} asks for ${p.name}’s place. Tap ${p.name} for yes or no.`),
        { ms: 8000 });
    }
    asked.set(p.id + p.ask, riding ? null : sheet(T('Verder op een ander scherm?', 'On another screen?'), (_, close) => seatActs(r, p, close).slice(0, 1)));
  }
}

// ---------- a club's room ----------

// The clubs this device rode with, newest first, for the home screen: the
// name, and the ride each week.
export const clubs = {
  all: () => store.get('clubs') || [],
  keep(r) {
    const one = { name: r.club, when: r.when || null };
    const was = clubs.all();
    if (JSON.stringify(was[0]) !== JSON.stringify(one)) store.set('clubs', [one, ...was.filter(c => c.name !== r.club)].slice(0, 3));
  },
  // This server no longer has it: it says so the first time, and goes at the next.
  gone: name => store.set('clubs', clubs.all().filter(c => c.name !== name || !c.gone).map(c => (c.name === name ? { ...c, gone: true } : c))),
};

const weekday = day => new Date(2026, 0, 4 + day).toLocaleDateString(lang(), { weekday: 'long' }); // 4 January 2026 is a Sunday
// The next ride, said: "Volgende rit: do 17 dec, 19:30".
export const nextText = when => {
  const t = nextRide(when);
  return T(`Volgende rit: ${fmt.date(t)}, ${fmt.clock(t)}`, `Next ride: ${fmt.date(t)}, ${fmt.clock(t)}`);
};

// When the club rides, into one's own calendar, and for the host or coach to set.
function clubBoard(r, boss) {
  const w = r.when;
  return h('div', { class: 'board' },
    h('p', {}, h('b', {}, w ? nextText(w) : T('Nog geen vaste tijd', 'No fixed time yet')), h('br'),
      h('small', {}, (w ? T(`Elke ${weekday(w.day)}, om ${clockOf(w.min)}. `, `Every ${weekday(w.day)}, at ${clockOf(w.min)}. `) : '')
        + T('De groep blijft open, ook als iedereen weg is: met het plan, de route en de coach.',
          'The group stays open, also when everyone has gone: with its plan, route and coach.'))),
    (w || boss) && h('div', { class: 'row' }, w && btn(T('In je agenda', 'To your calendar'), () => toCalendar(r), { ic: 'download' }),
      boss && btn(w ? T('Andere tijd', 'Other time') : T('Kies een vaste tijd', 'Pick a fixed time'), () => whenSheet(r), { ic: 'edit' })));
}

const clockOf = min => fmt.clock(new Date(2026, 0, 4, 0, min));

// ---------- two groups, one coach ----------

// Riding along: the other group's coach sets the workout, route and start.
const followBoard = (r, boss) => h('div', { class: 'board' },
  h('p', {}, h('b', {}, T(`Jullie rijden mee met groep ${r.follows}`, `You ride along with group ${r.follows}`)), h('br'),
    h('small', {}, T('Hun coach bepaalt de training, de route en de start, voor beide groepen. '
      + 'Jullie rijden op je eigen weg en in je eigen gesprek; ieders eigen niveau stel je hier in.',
    'Their coach sets the workout, the route and the start, for both groups. '
      + 'You ride on your own road and in your own call; each rider’s own level is set here.'))),
  boss && btn(T('Niet meer meerijden', 'Stop riding along'), () => net.send({ t: 'follow', code: '' }), { cls: 'wide' }));

// The button's name starts with what it shows, for who speaks to it.
const trailLet = t => (t.club ? T(`Laat los: ${t.club}`, `Let go: ${t.club}`) : T(`Laat los: de groep van ${t.host || '?'}`, `Let go: ${t.host || '?'}’s group`));
const trailText = t => (t.club
  ? T(`${t.club} rijdt mee op jullie training en klok, met ${t.riders} op de fiets.`,
    `${t.club} rides along on your workout and clock, with ${t.riders} on the bike.`)
  : T(`De groep van ${t.host || '?'} rijdt mee op jullie training en klok, met ${t.riders} op de fiets.`,
    `${t.host || '?'}’s group rides along on your workout and clock, with ${t.riders} on the bike.`));

// The code of the group whose coach leads both.
function followSheet() {
  sheet(T('Rij mee met een andere groep', 'Ride along with another group'), (_, close) => {
    const input = h('input', { class: 'code-in', maxlength: 24, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'ABCD',
      'aria-label': T('Code van de andere groep', 'Code of the other group'),
      oninput: () => {
        const v = input.value.replace(/[^A-Za-z0-9-]/g, '');
        input.value = /^[A-Za-z]{0,4}$/.test(v) ? v.toUpperCase() : v.toLowerCase();
        input.classList.toggle('club', input.value.length > 4);
        go.disabled = !/^[A-Z]{4}$/.test(input.value) && !validClub(input.value);
      } });
    const go = h('button', { type: 'submit', class: 'btn go wide', disabled: true }, T('Rij mee', 'Ride along'));
    setTimeout(() => input.focus(), 50);
    return h('form', { class: 'col', onsubmit: e => { e.preventDefault(); net.send({ t: 'follow', code: input.value }); close(); } },
      h('p', {}, T('Typ de code van de groep die jullie meeneemt, of de naam van hun club. Hun coach bepaalt dan de training, de route en de start, '
        + 'voor beide groepen; jullie blijven op je eigen weg en in je eigen gesprek.',
      'Type the code of the group that takes you along, or their club’s name. Their coach then sets the workout, the route and the start, '
        + 'for both groups; you stay on your own road and in your own call.')),
      input, go);
  });
}

// The room becomes the club's: a name that stays, and a link that always works.
function clubSheet(app) {
  sheet(T('Vaste clublink', 'Fixed club link'), (_, close) => {
    const input = h('input', { class: 'text wide', maxlength: 24, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'wtc-de-waaier',
      'aria-label': T('Naam van de club', 'Name of the club'),
      oninput: () => { input.value = input.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); go.disabled = !validClub(input.value); } });
    const go = h('button', { type: 'submit', class: 'btn go wide', disabled: true }, T('Maak de link', 'Make the link'));
    setTimeout(() => input.focus(), 50);
    return h('form', { class: 'col', onsubmit: e => { e.preventDefault(); net.send({ t: 'club', code: input.value }); close(); } },
      h('p', {}, T('Geef jullie groep een naam van 6 tot 24 letters, cijfers of streepjes. De link blijft werken, elke week: '
        + 'de groep blijft open als iedereen weg is, met het plan, de route en de coach.',
      'Give your group a name of 6 to 24 letters, digits or dashes. The link keeps working, every week: '
        + 'the group stays open when everyone has gone, with its plan, route and coach.')),
      input,
      // Does this server keep its clubs over a restart (CLUBS_FILE)?
      h('p', { class: 'hint' }, T(`De link werkt tot ${app.config.clubs ? '' : 'de server opnieuw opstart, of tot '}er acht weken niemand komt `
        + '(een week en een dag, zolang er nog niet gereden is). Moet hij altijd blijven? Vraag de beheerder van deze server hem vast te zetten.',
      `The link works until ${app.config.clubs ? '' : 'the server restarts, or until '}nobody comes for eight weeks (a week and a day, as long as nobody rode yet). `
        + 'Should it stay for good? Ask the admin of this server to make it fixed.')),
      h('p', { class: 'hint' }, T('Wie de link heeft, kan meedoen. Kies een naam die niet zomaar te raden is, of zet de groep op slot als iedereen er is.',
        'Whoever has the link can join. Pick a name that is not easy to guess, or lock the group once everyone is in.')),
      go);
  });
}

// The ride each week: a day and a time, in everyone's own time.
function whenSheet(r) {
  let w = r.when || { day: new Date().getDay(), min: 19 * 60 + 30 };
  sheet(T('Wanneer rijden jullie?', 'When do you ride?'), (draw, close) => [
    h('div', { class: 'field' }, h('b', {}, T('Dag', 'Day')),
      stepper(T('Dag', 'Day'), weekday(w.day), x => { w = { ...w, day: (w.day + x + 7) % 7 }; draw(); })),
    h('div', { class: 'field' }, h('b', {}, T('Tijd', 'Time')),
      stepper(T('Tijd', 'Time'), clockOf(w.min), x => { w = { ...w, min: (w.min + x * 15 + 1440) % 1440 }; draw(); })),
    h('p', { class: 'hint' }, T('Elke week. Iedereen ziet de volgende rit, en kan hem in zijn agenda zetten.',
      'Every week. Everyone sees the next ride, and can put it in their calendar.')),
    btn(T('Bewaar', 'Save'), () => { net.send({ t: 'when', when: w }); close(); }, { cls: 'go wide' }),
    r.when && btn(T('Geen vaste tijd', 'No fixed time'), () => { net.send({ t: 'when', when: null }); close(); }, { cls: 'wide' }),
  ]);
}

// The ride each week into one's own calendar: a file made here; nothing is sent.
function toCalendar(r) {
  const url = HOME + linkOf(r.club);
  const text = ics({ name: r.club, url, when: r.when, title: T(`Fietsen met ${r.club}`, `Riding with ${r.club}`),
    text: T('Samen op de hometrainer, met Waaier:', 'Together on the home trainer, with Waaier:') });
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/calendar' })), download: r.club + '.ics', hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// A second screen: a link with a key, for this rider alone; the same each
// time the sheet opens, until a phone opens it (then the server sends a new
// one), or a new one is asked, which ends the phone.
function mateSheet() {
  let key = '';
  let redraw = null;
  net.on('mate', m => { key = m.key; redraw?.(); });
  net.send({ t: 'mate' });
  sheet(T('Telefoon als tweede scherm', 'Phone as a second screen'), draw => {
    redraw = draw;
    const url = key && HOME + net.path() + '?mate=' + key;
    return [
      h('p', {}, T('Open deze link op je telefoon. Die toont je vermogen, doel, cadans en hartslag groot, en zet het gesprek op deze laptop aan en uit. '
        + 'Hij neemt geen plek in de groep in.',
      'Open this link on your phone. It shows your power, target, cadence and heart rate large, and switches the call on this laptop on and off. '
        + 'It takes no place in the group.')),
      key ? h('p', { class: 'link-text' }, url) : h('p', { class: 'hint' }, T('Even wachten…', 'One moment…')),
      key && btn(T('Deel link', 'Share link'), () => share(url, T('Mijn tweede scherm', 'My second screen')), { ic: 'share', cls: 'go wide' }),
      h('p', { class: 'hint' }, T('Wie de link heeft, ziet je getallen en zet je microfoon en camera aan en uit: deel hem alleen met jezelf.',
        'Whoever has the link sees your numbers and switches your microphone and camera: share it only with yourself.')),
      key && btn(T('Nieuwe link', 'New link'), () => { key = ''; draw(); net.send({ t: 'mate', new: true }); }, { cls: 'wide quiet' }),
      h('p', { class: 'hint' }, T('Een link werkt één keer: de telefoon die hem opent, blijft verbonden, en hier staat dan een nieuwe. Nieuwe link stopt die telefoon.',
        'A link works once: the phone that opens it stays connected, and a new one shows here. New link stops that phone.')),
    ];
  });
}

async function share(url, text = T('Fiets je mee?', 'Coming for a ride?')) {
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Waaier', text, url });
      return;
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); note(T('Link gekopieerd.', 'Link copied.')); } catch { note(url, { ms: 8000 }); }
}
