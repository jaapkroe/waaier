// Before the ride: who is there, what we ride, who coaches.
import { sensors } from '../ble/sensors.js';
import { call } from '../call.js';
import { PACES } from '../engine/company.js';
import { finishLine, finishes, roadKey } from '../engine/race.js';
import { build, pack, parseGpx, unpack } from '../engine/route.js';
import { SCHEDULES, next } from '../engine/schedule.js';
import { fromFile, needsFtp } from '../engine/workfile.js';
import { WORKOUTS, length, load, watts } from '../engine/workout.js';
import * as icu from '../intervals.js';
import { changeMe, leaveRoom } from '../main.js';
import { net } from '../net.js';
import { myFtp } from '../session.js';
import { me, store } from '../store.js';
import { JERSEYS, T, btn, choice, fill, fmt, h, icon, lang, note, sheet, stepper, toggle } from '../ui.js';
import { ask, meaning } from '../words.js';
import { editor } from './editor.js';
import { bars, profileLine } from './graphs.js';
import { profileSheet } from './me.js';

// Words of our own come in both languages, those of a file in its own.
const inLang = x => (Array.isArray(x) ? x[lang() === 'nl' ? 0 : 1] : x);
const nameOf = w => inLang(w.name);
const aboutOf = w => inLang(w.about) || '';
const DEFAULT = { mode: 'ride', route: 'zevenheuvelen', even: true, together: false };

// The plan of a ride, as three questions. ctx: {plan, road, set(plan), setRoad(packed), can, solo, redraw}
function planBoard(app, ctx) {
  const { plan, road, set, can, solo } = ctx;
  const train = plan.mode === 'workout';
  const w = plan.workout;
  const most = w && watts(myFtp(), top(w), { map: me.map });
  const guess = me.ftp ? '' : T(' (je FTP is geschat)', ' (your FTP is estimated)');
  const pace = PACES.includes(plan.pace) ? plan.pace : 0;
  const line = train ? 0 : finishLine(plan.finish, road);
  // My best time on this road, shown before the start: a lap, or up to its end.
  const rec = road && (store.get('records') || {})[roadKey(plan.route, road)];
  const best = rec ? T(`. Jouw beste ${road.loop ? 'ronde' : 'tijd'}: ${fmt.time(rec.secs)}`, `. Your best ${road.loop ? 'lap' : 'time'}: ${fmt.time(rec.secs)}`) : '';
  const pick = (text, sub, art, fn, about) => h(can ? 'button' : 'div', { type: can ? 'button' : null, class: 'pick', onclick: can ? fn : null },
    h('span', { class: 'grow' }, h('b', {}, text), h('small', {}, sub)), art, can && h('em', {}, T('Wijzig', 'Change')),
    about && h('small', { class: 'about' }, about));
  return [
    can ? choice(T('Wat gaan we doen?', 'What shall we do?'),
      [['ride', T('Route rijden', 'Ride a route')], ['workout', T('Training', 'Workout')]], plan.mode,
      mode => set({ ...plan, mode, workout: mode === 'workout' ? plan.workout || plain(suggested()) : undefined }))
      : h('h2', {}, train ? T('Training', 'Workout') : T('Route rijden', 'Ride a route')),
    train && w && pick(w.name, w.test ? untilDone() : T(`${fmt.time(length(w))}, voor jou tot ${most} W`,
      `${fmt.time(length(w))}, up to ${most} W for you`) + guess, bars(w, { small: true }),
      () => workoutSheet(app, x => set({ ...plan, workout: x })), aboutOf(w)),
    train && w?.test && testInfo(solo),
    pick(road ? road.name : T('Open weg', 'Open road'), road
      ? T(`${fmt.km(road.total)} km, ${road.gain} hoogtemeters`, `${fmt.km(road.total)} km, ${road.gain} m of climbing`) + best
      : T('Vlak door de polder, zonder einde', 'Flat through the polder, no end'), road && !road.flat && profileLine(road, { small: true }),
      () => routeSheet(app, ctx.setRoad)),
    // How steep a climb feels is each rider's own, chosen with the road;
    // a workout on ERG feels none.
    road && !road.flat && !(train && me.erg) && h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Helling', 'Slope')),
      h('small', {}, T('100% is de echte helling, 50% half zo steil: 8% voelt dan als 4%. Je snelheid volgt altijd de echte weg.',
        '100% is the real slope, 50% half as steep: 8% then feels like 4%. Your speed always follows the real road.'))),
      stepper(T('Helling', 'Slope'), fmt.pct(me.steep), x => { changeMe({ steep: steeper(me.steep, x) }); ctx.redraw?.(); }, { small: true })),
    // A race: to a line, after laps or kilometres. It rides on real watts
    // and kilos, unless equal effort is put on again.
    can && !train && h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Finish', 'Finish')),
      h('small', {}, !line ? T('Geen: je rijdt tot je stopt', 'None: you ride until you stop')
        : solo && !plan.bots ? T(`${kmOf(line)} km tegen de klok: je tijd telt.`, `${kmOf(line)} km against the clock: your time counts.`)
          : T(`Een wedstrijd van ${kmOf(line)} km: wie is het eerst binnen?`, `A race of ${kmOf(line)} km: who is in first?`))),
      stepper(T('Finish', 'Finish'), finishText(plan.finish, road), x => {
        const all = finishes(road);
        const f = all[Math.min(all.length - 1, Math.max(0, all.findIndex(o => same(o, plan.finish)) + x))];
        set({ ...plan, finish: f || undefined, ...(f && !line ? { even: false } : {}) });
      }, { small: true })),
    !can && !train && line > 0 && h('p', { class: 'hint' }, T(`Een wedstrijd: de finish is na ${finishText(plan.finish, road)}`,
      `A race: the finish is after ${finishText(plan.finish, road)}`) + (plan.finish.km ? '.' : `, ${kmOf(line)} km.`)),
    !train && line > 0 && plan.even && h('p', { class: 'hint' }, T('Met gelijke inzet telt ieders eigen FTP: eerlijk als die klopt. De uitslag zegt wiens FTP geschat is.',
      'With equal effort everyone’s own FTP counts: fair when it is right. The result says whose FTP is estimated.')),
    can && (solo || !train) && toggle(T('Gelijke inzet', 'Equal effort'),
      solo ? T('Aan: je snelheid hangt af van hoe hard je rijdt voor jouw kunnen. Uit: echte watts en kilo’s, zoals buiten, dus je gewicht telt.',
        'On: your speed depends on how hard you ride for what you can. Off: real watts and kilos, as outside, so your weight counts.')
      : T('Wie op 80% van zijn kunnen rijdt, gaat even hard, sterk of niet. Uit: echte watts en kilo’s, zoals buiten.',
        'Riding at 80% of what you can goes equally fast, strong or not. Off: real watts and kilos, as outside.'), plan.even, v => set({ ...plan, even: v }), ask('even')),
    can && !train && !solo && toggle(T('Bij elkaar blijven', 'Keep together'),
      T('Niemand raakt achter. Van plek wisselen en vooraan rijden kan wel.', 'Nobody falls behind. You can still change places and ride at the front.'), plan.together,
      v => set({ ...plan, together: v }), ask('together')),
    // Who joins sees what the host chose, each with its ? as the host's
    // switches have; a line each, so the two ? lie apart.
    !can && !train && h('div', {},
      h('p', { class: 'hint beside' }, h('span', {}, plan.even ? T('We rijden met gelijke inzet.', 'We ride with equal effort.')
        : T('We rijden op echte watts en kilo’s.', 'We ride on real watts and kilos.')), ask('even')),
      h('p', { class: 'hint beside' }, plan.together ? [h('span', {}, T('We blijven bij elkaar.', 'We keep together.')), ask('together')]
        : [h('span', {}, T('Blijf in het wiel, anders raak je achter.', 'Stay on the wheel, or you fall behind.')), ask('draft')])),
    solo && h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Rijmaatjes', 'Company'), ask('company')),
      h('small', {}, pace ? T('Een groep in een vast tempo, om bij te blijven', 'A group at a fixed pace, to keep up with')
        : T('Computerrijders op jouw niveau: een wiel om achter te zitten', 'Computer riders at your level: a wheel to sit behind'))),
      stepper(T('Rijmaatjes', 'Company'), String(plan.bots || 0), x => set({ ...plan, bots: Math.min(4, Math.max(0, (plan.bots || 0) + x)) }),
      { small: true })),
    // Their own pace, or mine: in a workout they ride its steps.
    solo && !train && plan.bots > 0 && h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Hun tempo', 'Their pace')),
      h('small', {}, pace ? T(`${Math.round(pace * me.kg)} W bij jouw gewicht. Ze wachten niet op je.`, `${Math.round(pace * me.kg)} W at your weight. They do not wait.`)
        : T('Zoals jij: ze volgen je, en wachten als je wegrijdt', 'Like you: they follow you, and wait when you ride away'))),
      stepper(T('Tempo van de rijmaatjes', 'Pace of the company'), pace ? fmt.num(pace, 1) : T('zoals jij', 'like you'),
        x => set({ ...plan, pace: PACES[Math.min(PACES.length - 1, Math.max(0, PACES.indexOf(pace) + x))] }),
        { small: true, name: pace ? 'W/kg' : '', about: pace ? meaning('wkg') : null })),
  ];
}

// The slope by 10%, from 0 to 100%.
const steeper = (x, by) => { const t = Math.round(x * 100); return Math.min(100, Math.max(0, by > 0 ? Math.floor(t / 10) * 10 + 10 : Math.ceil(t / 10) * 10 - 10)) / 100; };

// An end of a ride in a few words.
const kmOf = m => fmt.km(m, m % 1000 ? 1 : 0);
const same = (a, b) => (a?.laps || 0) === (b?.laps || 0) && (a?.km || 0) === (b?.km || 0);
function finishText(f, road) {
  if (!finishLine(f, road)) return T('geen', 'none');
  if (f.km) return `${f.km} km`;
  if (road.loop) return f.laps === 1 ? T('1 ronde', '1 lap') : T(`${f.laps} ronden`, `${f.laps} laps`);
  return f.laps === 1 ? T('het eind', 'the end') : f.laps === 2 ? T('heen en terug', 'there and back') : `${f.laps}×`;
}

// What a ride takes of a workout: one of ours keeps its id, for a plan to see it was ridden.
const plain = w => ({ name: nameOf(w), steps: w.steps, ...(w.id ? { id: w.id } : {}), ...(w.about ? { about: w.about } : {}), ...(w.test ? { test: true } : {}) });
// The workout to start from: the next one of a plan, or sweet spot.
const ours = id => WORKOUTS.find(w => w.id === id);
const suggested = () => ours(next(store.get('schedule'))?.id) || ours('sweet');
const top = w => Math.max(...w.steps.map(s => (Array.isArray(s.p) ? Math.max(...s.p) : s.p)));
// A ramp test has no end of its own: you ride until you cannot go on.
const untilDone = () => T('Zo’n 25 minuten: elke minuut zwaarder, tot je niet meer kunt', 'About 25 minutes: harder every minute, until you cannot go on');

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
      T('Je FTP is 75% van je beste minuut.', 'Your FTP is 75% of your best minute.')),
    h('p', {}, h('b', {}, T('Niet als je ziek bent. ', 'Not when you are ill. ')),
      T('Heb je hartklachten, vraag dan eerst je arts. Stop meteen bij duizeligheid, pijn op de borst of als je je niet goed voelt.',
      'With heart trouble, ask your doctor first. Stop at once if you feel dizzy, have chest pain or feel unwell.')));
}

// A ride alone as it was last set up. Equal effort was on there unseen
// before it could be chosen: off once, as it now starts.
export function soloPlan() {
  const last = store.get('solo') || { plan: { ...DEFAULT, even: false, bots: 2 }, road: null, v: 2 };
  return last.v ? last : { ...last, plan: { ...last.plan, even: false }, v: 2 };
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
  if (!road && plan.route !== 'open') road = app.roads.find(r => r.id === plan.route) || null;
  let redraw;
  const d = sheet(T('Alleen rijden', 'Ride alone'), (draw, close) => {
    redraw = draw;
    const save = () => { store.set('solo', { plan, road: plan.route === 'gpx' ? road : null, v: 2 }); draw(); };
    const route = unpack(road);
    return [
      planBoard(app, { plan, road: route, can: true, solo: true, redraw: draw, set: p => { plan = p; save(); },
        setRoad: (id, r) => { plan = { ...plan, route: id }; road = r; save(); } }),
      sensors.ready ? btn(T('Start', 'Start'), () => { close(); app.start(true, plan, route); }, { cls: 'go wide big' })
        : [btn(T('Trainer verbinden', 'Connect your trainer'), app.sensors, { cls: 'go wide big' }),
          h('p', { class: 'hint' }, T('Nog geen fiets bij de hand? Zet daar de proeftrainer aan.',
          'No bike at hand? Switch on the demo trainer there.'))],
    ];
  });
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
  let today = app.config.intervals && icu.linked() ? null : 'off';
  sheet(T('Trainingen', 'Workouts'), (draw, close) => {
    if (today === null) { today = 'wait'; icu.today().then(l => { today = l; }, e => { today = e.message; }).then(draw); }
    const mine = store.get('workouts') || [];
    const pick = w => { close(); done(plain(w)); };
    const keep = w => store.set('workouts', [w, ...mine]);
    // Its name, how long and hard, the picture; under it what it is for.
    const row = (w, label, edit) => h('div', { class: 'list-row' },
      h('button', { type: 'button', class: 'pick', onclick: () => pick(w) },
        h('span', { class: 'grow' }, h('b', {}, nameOf(w)), h('small', {}, w.test ? untilDone() : `${fmt.time(length(w))}, ${load(w)} TSS`)),
        bars(w, { small: true }), w.about && h('small', { class: 'about' }, aboutOf(w))),
      btn(label, edit, { ic: 'edit', bare: true, cls: 'quiet' }));
    const made = w => { keep(w); pick(w); };
    // A file from elsewhere: watts in one that names no FTP are shares of mine.
    const file = h('input', { type: 'file', accept: '.zwo,.erg,.mrc', hidden: true, onchange: async () => {
      const f = file.files[0];
      file.value = '';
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

function routeSheet(app, done) {
  sheet(T('Kies een route', 'Pick a route'), (draw, close) => {
    const mine = store.get('routes') || [];
    const row = (p, hint, extra) => {
      const r = unpack(p);
      return r && h('div', { class: 'list-row' }, h('button',
        { type: 'button', class: 'pick', onclick: () => { close(); done(p.id || 'gpx', p); } },
        h('span', { class: 'grow' }, h('b', {}, r.name), h('small', {}, `${fmt.km(r.total)} km, ${r.gain} m. ${hint}`)),
        !r.flat && profileLine(r, { small: true })), extra);
    };
    const file = h('input', { type: 'file', accept: '.gpx,application/gpx+xml', hidden: true, onchange: async () => {
      const f = file.files[0];
      const g = parseGpx(await f.text());
      const r = build(g.name || f.name.replace(/\.gpx$/i, ''), g.points);
      if (!r) { note(T('In dit bestand staat geen route.', 'There is no route in this file.'), { kind: 'bad' }); return; }
      if (r.flat) note(T('Dit bestand heeft geen hoogtes: je rijdt hem vlak.', 'This file has no heights: you ride it flat.'), { ms: 6000 });
      const p = pack(r);
      if (!store.set('routes', [p, ...mine].slice(0, 12))) store.set('routes', [p]);
      close();
      done('gpx', p);
    } });
    return [
      btn(T('Open een GPX-bestand', 'Open a GPX file'), () => file.click(), { ic: 'plus', cls: 'go wide' }), file,
      h('p', { class: 'hint' }, T('In een groep zien de anderen ook waar je route begint. Laat hem niet bij je voordeur starten.',
        'In a group the others see where your route starts. Do not start it at your front door.')),
      mine.map((p, i) => row(p, '', btn(T('Verwijderen', 'Delete'), () => { store.set('routes', mine.filter((_, k) => k !== i)); draw(); },
        { ic: 'trash', bare: true, cls: 'quiet' }))),
      h('div', { class: 'list-row' }, h('button', { type: 'button', class: 'pick', onclick: () => { close(); done('open', null); } },
        h('span', { class: 'grow' }, h('b', {}, T('Open weg', 'Open road')),
        h('small', {}, T('Vlak door de polder, zonder einde', 'Flat through the polder, no end'))))),
      app.roads.map(p => row(p, p.hint[lang() === 'nl' ? 0 : 1])),
      h('p', { class: 'hint' }, 'Routes: © OpenStreetMap'),
    ];
  });
}

// ---------- the group ----------

export function lobby(app) {
  const el = h('section', { class: 'lobby' });
  let asked = false;
  const refresh = () => {
    const r = net.room;
    if (!r) return;
    const boss = r.host === net.you || r.coach === net.you;
    if (boss && !r.plan.mode && !asked) {
      asked = true;
      const was = store.get('plan') || DEFAULT;
      const road = app.roads.find(x => x.id === was.route);
      net.send({ t: 'plan', plan: { ...was, route: road ? was.route : 'open' } });
      if (road) net.send({ t: 'route', route: road });
    }
    const plan = r.plan.mode ? r.plan : DEFAULT;
    const road = plan.route === 'open' ? null : unpack(net.route);
    const coach = r.riders.find(x => x.id === r.coach);
    const riding = r.phase === 'ride';
    const set = p => { store.set('plan', { ...p, route: p.route === 'gpx' ? 'open' : p.route }); net.send({ t: 'plan', plan: p }); };
    fill(el,
      h('header', { class: 'bar' }, btn(T('Verlaten', 'Leave'), leaveRoom,
        { ic: 'back', cls: 'quiet tool', 'aria-label': T('Groep verlaten', 'Leave the group') }), h('h1', {}, T('Jullie groep', 'Your group')),
        h('button', { type: 'button', class: 'me-btn', onclick: app.me }, h('i', { class: 'jersey', style: { '--c': JERSEYS[me.color] } }),
        h('span', {}, me.name))),
      h('div', { class: 'lobby-cols' },
        h('div', { class: 'col' },
          h('div', { class: 'board invite' }, h('span', {}, h('small', {}, T('Code om mee te doen', 'Code to join')),
            h('strong', { class: 'code', 'aria-label': r.code.split('').join(' ') }, r.code)),
            btn(T('Deel link', 'Share link'), () => share(r.code), { ic: 'share', cls: 'go' })),
          h('div', { class: 'echelon' }, r.riders.map((p, i) => riderRow(p, i, r, boss))),
          r.riders.length < 2 && h('p', { class: 'hint' },
            T('Je bent de eerste. Deel de link, dan sluiten de anderen achter je aan.',
            'You are the first. Share the link and the others line up behind you.')),
          callRow()),
        h('div', { class: 'col' },
          h('div', { class: 'board' }, planBoard(app, { plan, road, can: boss && !riding, set,
            setRoad: (id, p) => { set({ ...plan, route: id }); if (p) net.send({ t: 'route', route: p }); } })),
          h('button', { type: 'button', class: 'board line', disabled: !boss, onclick: () => coachSheet(r) }, icon('target'),
            h('span', { class: 'grow' },
              h('b', {}, coach ? T(`${coach.name} is de coach`, `${coach.name} is the coach`) : T('Geen coach', 'No coach')),
              h('small', {}, coach ? T('Bepaalt het tempo en de doelen voor iedereen', 'Sets the pace and the targets for everyone')
                : boss ? T('Jij bedient de training. Tik om iemand coach te maken.', 'You run the workout. Tap to make someone the coach.')
                  : T('De starter van de groep bedient de training', 'Whoever started the group runs the workout')))),
          !sensors.ready && h('button', { type: 'button', class: 'board line', onclick: app.sensors }, h('i', { class: 'lamp' }),
            h('span', { class: 'grow' }, h('b', {}, T('Trainer verbinden', 'Connect your trainer')),
            h('small', {}, T('Alleen coachen of kijken kan ook zonder', 'Not needed to coach or watch')))))),
      h('footer', { class: 'lobby-go' }, riding ? btn(T('Aansluiten bij de rit', 'Join the ride'), () => app.start(false, r.plan, road), { cls: 'go wide big' })
        : boss ? btn(T('Start de rit', 'Start the ride'), () => net.send({ t: 'start' }), { cls: 'go wide big' })
          : h('p', { class: 'wait' }, T(`Wachten tot ${(coach || r.riders.find(x => x.id === r.host))?.name} start`,
            `Waiting for ${(coach || r.riders.find(x => x.id === r.host))?.name} to start`))));
    const v = el.querySelectorAll('[data-face]');
    for (const f of v) { const video = call.video(f.dataset.face); if (video) { f.replaceChildren(video); video.play().catch(() => {}); } }
  };
  refresh();
  return { el, refresh };
}

function riderRow(p, i, r, boss) {
  const what = p.id === r.coach ? T('Coach', 'Coach') : '';
  return h('button', { type: 'button', class: 'rider' + (p.on ? '' : ' away'), style: { '--i': i, '--c': JERSEYS[p.color] }, disabled: !boss, onclick: () => coachSheet(r) },
    h('span', { class: 'face', 'data-face': p.id }, h('i', { class: 'jersey' })),
      h('span', { class: 'grow' }, h('b', {}, p.name + (p.id === net.you ? T(' (jij)', ' (you)') : '')),
      h('small', {}, !p.on ? T('Even weg', 'Away') : p.ready ? T('Trainer klaar', 'Trainer ready') : T('Zonder trainer', 'No trainer'))),
      what && h('em', {}, what));
}

function callRow() {
  if (!call.supported()) return null;
  if (!call.in) return btn(T('Bel mee met beeld en geluid', 'Join the video call'), () => call.join(), { ic: 'cam', cls: 'wide' });
  return [h('div', { class: 'row three' },
    btn(T('Microfoon', 'Microphone'), () => call.toggle('mic'), { ic: call.mic ? 'mic' : 'micOff', 'aria-pressed': String(call.mic), disabled: call.busy }),
    btn(T('Camera', 'Camera'), () => call.toggle('cam'), { ic: call.cam ? 'cam' : 'camOff', 'aria-pressed': String(call.cam), disabled: call.busy }),
    btn(T('Ophangen', 'Hang up'), () => call.hangup())),
  call.up > 0 && btn(T('Vergelijk de veiligheidscode', 'Compare the safety code'), codesSheet, { ic: 'check', cls: 'wide quiet' })];
}

// The call is end-to-end only if nobody passed on other keys: the server
// does pass the descriptions. A code per rider, to compare aloud.
async function codesSheet() {
  const codes = await call.codes();
  const name = id => net.room?.riders.find(r => r.id === id)?.name || '?';
  sheet(T('Veiligheidscode', 'Safety code'), () => [
    h('p', {}, T('Vergelijk de code met die op het scherm van de ander, hardop of naast elkaar, alle zestien cijfers. '
      + 'Is hij gelijk, dan hoort en ziet niemand anders mee, ook de server niet. Is hij anders, hang dan op.',
    'Compare the code with the one on the other’s screen, aloud or side by side, all sixteen digits. '
      + 'If it is the same, nobody else hears or sees you, not even the server. If it differs, hang up.')),
    // Sixteen digits on two lines of two groups, read as one.
    codes.map(c => h('div', { class: 'field' }, h('b', {}, name(c.rider)),
      h('strong', { class: 'safety' }, h('span', {}, c.code.slice(0, 9)), ' ', h('span', {}, c.code.slice(10))))),
    !codes.length && h('p', { class: 'hint' }, T('Nog met niemand verbonden.', 'Not connected to anyone yet.')),
    h('p', { class: 'hint' }, T('Met elke ander een eigen code. Na een nieuwe verbinding is hij anders.',
      'Each other rider has a code of their own. After a new connection it differs.')),
  ]);
}

export function coachSheet(r) {
  sheet(T('Wie is de coach?', 'Who is the coach?'), (_, close) => [
    h('p', {},
      T('De coach bepaalt het plan: zwaarder of lichter, de volgende stap, en extra doelen voor trapfrequentie en hartslag. Meefietsen hoeft niet.',
      'The coach runs the plan: harder or easier, the next step, and extra targets for cadence and heart rate. The coach need not ride.')),
    r.riders.map(p => btn(p.name, () => { net.send({ t: 'coach', id: p.id }); close(); }, { cls: 'wide' + (p.id === r.coach ? ' go' : '') })),
    btn(T('Geen coach', 'No coach'), () => { net.send({ t: 'coach', id: '' }); close(); }, { cls: 'wide' + (r.coach ? '' : ' go') }),
  ]);
}

async function share(code) {
  const url = `${location.origin}/${code}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Waaier', text: T('Fiets je mee?', 'Coming for a ride?'), url });
      return;
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); note(T('Link gekopieerd.', 'Link copied.')); } catch { note(url, { ms: 8000 }); }
}
