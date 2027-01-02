// Before the ride: who is there, what we ride, who coaches.
import { sensors } from '../ble/sensors.js';
import { call } from '../call.js';
import { ics, linkOf, nextRide, validClub } from '../engine/club.js';
import { MOST, PACE } from '../engine/company.js';
import { hexOf, hues } from '../engine/kit.js';
import { raceLength, finishes, lapsOf, roadKey } from '../engine/race.js';
import { landOf } from '../engine/lands.js';
import { unpack } from '../engine/route.js';
import { SCHEDULES, next } from '../engine/schedule.js';
import { anew } from '../engine/sky.js';
import { fromFile, needsFtp } from '../engine/workfile.js';
import { WORKOUTS, length, load, remaining, watts } from '../engine/workout.js';
import * as icu from '../intervals.js';
import { leaveRoom, safety } from '../main.js';
import { net } from '../net.js';
import { FIRST, WENT, fetchRoad, nowOf, roadOf, skyWith } from '../roads.js';
import { myFtp, profile } from '../session.js';
import { me, store } from '../store.js';
import { dial } from '../dial.js';
import { T, btn, choice, fill, fmt, h, headed, icon, info, landNames, lang, named, note, sheet, stepper, toggle } from '../ui.js';
import { ask } from '../words.js';
import { editor } from './editor.js';
import { bars, profileLine, shapeOf } from './graphs.js';
import { WAYS, chatBtn, codesSheet, groupSheet, leadSheet, ownText, safetyBtn, raceText, wayOf, wayText, withWay } from './coach.js';
import { demoOn, profileSheet } from './me.js';
import { passSheet } from './pass.js';
import { picture, skyRow } from './picture.js';
import { World3D, load3d, worldOf } from '../view/choice3d.js';
import { bakeBar } from '../view/loading.js';
import { HOME } from '../where.js';
import { keyNow, make, stateNow } from '../worlds.js';

// Words of our own come in every language, those of a file in its own.
const inLang = x => (Array.isArray(x) ? T(...x) : x);
const nameOf = w => inLang(w.name);
const aboutOf = w => inLang(w.about) || '';
const DEFAULT = { mode: 'ride', route: FIRST, even: true, together: false };
// Of a route that went: that a plan of before now has another.
const sayWent = id => note(T(`De route ${WENT[id].name} is vervangen. De nieuwe staat voor je klaar.`,
  `The route ${WENT[id].name} was replaced. The new one is ready for you.`,
  `Die Strecke ${WENT[id].name} wurde ersetzt. Die neue steht für dich bereit.`,
  `Le parcours ${WENT[id].name} a été remplacé. Le nouveau est prêt pour toi.`), { ms: 6000 });

// The plan of a ride, as three questions. ctx: {plan, road, wait, set(plan), setRoad(packed), can, solo, redraw};
// wait: one of ours as the light list has it, while its road comes; from, land: start.js's, of who explores.
function planBoard(app, ctx) {
  const { plan, road, wait, set, can, solo } = ctx;
  const train = plan.mode === 'workout', roams = exploring(ctx);
  const w = plan.workout;
  // The code of the 3D world, beforehand: so it is there as the ride begins.
  if (!World3D && picture() !== '2d' && (roams || worldOf(plan.route, road))) load3d();
  const most = w && watts(myFtp(), top(w), { map: me.map });
  const guess = me.ftp ? '' : T(' (je FTP is geschat)', ' (your FTP is estimated)', ' (deine FTP ist geschätzt)', ' (ta FTP est estimée)');
  const line = train || roams ? 0 : raceLength(plan.finish, road);
  // Where one of ours lies: its country, before its length.
  const ours = app.roads.find(r => r.id === plan.route);
  const where = ours ? landNames()(landOf(ours)) + ', ' : '';
  // My best time on this road, shown before the start: a lap, or up to its end.
  // Not in a wind: that sets no record.
  const rec = road && !roams && !plan.wind && (store.get('records') || {})[roadKey(plan.route, road)];
  const best = rec ? T(`. Jouw beste ${road.loop ? 'ronde' : 'tijd'}: ${fmt.time(rec.secs)}`, `. Your best ${road.loop ? 'lap' : 'time'}: ${fmt.time(rec.secs)}`,
    `. Deine beste ${road.loop ? 'Runde' : 'Zeit'}: ${fmt.time(rec.secs)}`,
    `. Ton meilleur ${road.loop ? 'tour' : 'temps'} : ${fmt.time(rec.secs)}`) : '';
  const pick = (text, sub, art, fn, about) => h(can ? 'button' : 'div', { type: can ? 'button' : null, class: 'pick', onclick: can ? fn : null },
    h('span', { class: 'grow' }, h('b', {}, text), h('small', {}, sub)), art, can && h('em', {}, T('Wijzig', 'Change', 'Ändern', 'Modifier')),
    about && h('small', { class: 'about' }, about));
  return [
    can ? choice(T('Wat gaan we doen?', 'What shall we do?', 'Was machen wir?', 'Qu’est-ce qu’on fait ?'),
      [['ride', T('Route rijden', 'Ride a route', 'Strecke fahren', 'Rouler un parcours')],
        ['workout', T('Training', 'Workout', 'Training', 'Entraînement')], ...(mayExplore(ctx) ? [['explore', T('Verkennen', 'Explore', 'Erkunden', 'Explorer')]] : [])],
      train ? 'workout' : roams ? 'explore' : 'ride',
      // A group keeps together at first in a workout and exploring, and rides on the FTP % level on a route.
      mode => set(withWay({ ...plan, mode, workout: mode === 'workout' ? plan.workout || plain(suggested()) : undefined },
        solo ? wayOf(plan) : mode === 'ride' ? 'even' : 'together')))
      : h('h2', {}, train ? T('Training', 'Workout', 'Training', 'Entraînement')
        : roams ? T('Verkennen', 'Explore', 'Erkunden', 'Explorer') : T('Route rijden', 'Ride a route', 'Strecke fahren', 'Rouler un parcours')),
    train && w && pick(w.name, w.test ? untilDone(w) : T(`${fmt.time(length(w))}, voor jou tot ${most} W`,
      `${fmt.time(length(w))}, up to ${most} W for you`,
      `${fmt.time(length(w))}, für dich bis ${most} W`, `${fmt.time(length(w))}, jusqu’à ${most} W pour toi`) + guess, bars(w, { small: true }),
      () => workoutSheet(app, x => set({ ...plan, workout: x })), aboutOf(w)),
    train && w?.test && testInfo(solo),
    roams ? (start && ctx.from ? start.startPick(app, ctx, pick) : pick('…', T('Even laden…', 'Loading…', 'Laden…', 'Chargement…')))
      : wait ? pick(wait.name || '…', waitText(wait), wait.shape && profileLine(shapeOf(wait), { small: true }), () => routeSheet(app, ctx.setRoad, plan.route))
      : pick(road ? road.name : T('Open weg', 'Open road', 'Offene Straße', 'Route ouverte'), road
        ? where + T(`${fmt.km(road.total)} km, ${road.gain} hoogtemeters`, `${fmt.km(road.total)} km, ${road.gain} m of climbing`,
          `${fmt.km(road.total)} km, ${road.gain} Höhenmeter`, `${fmt.km(road.total)} km, ${road.gain} m de dénivelé`) + best
        : T('Vlak door de polder, zonder einde', 'Flat through the polder, no end', 'Flach durch den Polder, ohne Ende', 'À plat dans le polder, sans fin'),
          road && !road.flat && profileLine(road, { small: true }),
      () => routeSheet(app, ctx.setRoad, plan.route)),
    roams && h('p', { class: 'hint', role: 'status' }, start?.landText(ctx.land, !solo)),
    !roams && plan.route === 'gpx' && road?.lat && app.config.worlds && ownWorld(road, can, ctx.redraw),
    // The season, the time of day, the weather and the wind of the ride, with it.
    skyRow({ plan, own: skyWith(app.roads, roams ? ctx.from : plan.route), lat: ctx.from?.lat ?? road?.lat?.[0] ?? 52, can, solo, set, redraw: ctx.redraw }),
    // A race: to a line, after laps or kilometres. It rides on real watts
    // and kilos, unless the FTP % level is chosen again.
    can && !train && !roams && h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Finish', 'Finish', 'Ziel', 'Arrivée')),
      h('small', {}, !line ? T('Geen: je rijdt tot je stopt', 'None: you ride until you stop',
        'Keins: Du fährst, bis du aufhörst', 'Aucune : tu roules jusqu’à ce que tu t’arrêtes')
        : solo && !plan.bots ? T(`${kmOf(line)} km tegen de klok: je tijd telt.`, `${kmOf(line)} km against the clock: your time counts.`,
          `${kmOf(line)} km gegen die Uhr: Deine Zeit zählt.`, `${kmOf(line)} km contre la montre : ton temps compte.`)
          : T(`Een wedstrijd van ${kmOf(line)} km: wie is het eerst binnen?`, `A race of ${kmOf(line)} km: who is in first?`,
            `Ein Rennen über ${kmOf(line)} km: Wer ist zuerst im Ziel?`, `Une course de ${kmOf(line)} km : qui arrive en premier ?`))),
      stepper(T('Finish', 'Finish', 'Ziel', 'Arrivée'), finishText(plan.finish, road), x => {
        const all = finishes(road);
        const f = all[Math.min(all.length - 1, Math.max(0, all.findIndex(o => same(o, plan.finish, road)) + x))];
        set({ ...plan, finish: f || undefined, ...(f && !line ? { even: false } : {}) });
      }, { small: true })),
    !can && !train && line > 0 && h('p', { class: 'hint' }, T(`Een wedstrijd: de finish is na ${finishText(plan.finish, road)}`,
      `A race: the finish is after ${finishText(plan.finish, road)}`,
      `Ein Rennen: Das Ziel ist nach ${finishText(plan.finish, road)}`,
      `Une course : l’arrivée est après ${finishText(plan.finish, road)}`) + (plan.finish.km ? '.' : `, ${kmOf(line)} km.`)),
    // How we ride together, and alone who comes along: a row, its choices in a sheet.
    !(roams && solo) && groupRow(ctx, train, line),
  ];
}

// Exploring (engine/explore.js): in 3D, in whose worlds the roads are. In a group that does, who has 2D rides along.
const mayExplore = ({ plan, solo }) => picture() !== '2d' || (!solo && plan.mode === 'explore');
const exploring = ctx => ctx.plan.mode === 'explore' && mayExplore(ctx);
// Where it starts, by its plan (start.js's beginOf), or null; start.js itself is fetched for it (changed(): it came).
function beginning(app, ctx, changed) {
  if (!exploring(ctx)) return null;
  if (!start) import('./start.js').then(m => { start = m; changed(); }, e => console.warn('start:', e));
  return start && start.beginOf(app, ctx.plan);
}

// How we ride together (one of WAYS) and, alone, the computer's riders: what was
// chosen, in a row; for who may choose, a tap opens the choices.
function groupRow(ctx, train, line) {
  const { plan, can, solo } = ctx;
  const n = plan.bots || 0;
  const [name, what, word] = wayText(wayOf(plan), solo && !n);
  const company = solo && (!n ? T('niemand mee', 'nobody along', 'niemand dabei', 'personne avec toi')
    : T(n === 1 ? '1 computerrijder' : `${n} computerrijders`, n === 1 ? '1 computer rider' : `${n} computer riders`,
      n === 1 ? '1 Computerfahrer' : `${n} Computerfahrer`, n === 1 ? '1 cycliste virtuel' : `${n} cyclistes virtuels`)
      + (train ? '' : ', ' + (plan.pace ? `${fmt.num(plan.pace, 1)} W/kg` : T('zoals jij', 'like you', 'wie du', 'comme toi'))));
  const text = h('span', { class: 'grow' }, h('b', {}, [name, company].filter(Boolean).join(' · ')),
    h('small', {}, !can ? what : solo ? T('Wie er meerijdt: hoeveel en hoe hard', 'Who rides along: how many, how hard',
      'Wer mitfährt: wie viele und wie hart', 'Qui roule avec toi : combien, et à quelle allure')
      : T('Hoe we samen rijden', 'How we ride together', 'Wie wir zusammen fahren', 'Comment on roule ensemble')));
  return can ? h('button', { type: 'button', class: 'pick', onclick: () => waySheet(ctx, train, line) }, text, h('em', {}, T('Wijzig', 'Change', 'Ändern', 'Modifier')))
    : h('div', { class: 'pick' }, text, ask(word));
}

// The choices of groupRow. Alone the company too: how many, up to MOST, and
// their pace: mine, or one of their own on a slider, with − and +, or
// typed in W/kg or in watts (more than 10 is watts). Moving it changes no
// more than its numbers here, so a finger on it stays on it.
function waySheet(ctx, train, line) {
  const { solo } = ctx;
  let { plan } = ctx;
  sheet(solo ? T('Computerrijders', 'Computer riders', 'Computerfahrer', 'Cyclistes virtuels') : T('De groep', 'The group', 'Die Gruppe', 'Le groupe'), draw => {
    const set = (p, again = true) => { plan = p; ctx.set(p); if (again) draw(); };
    const way = wayOf(plan), n = plan.bots || 0, pace = plan.pace || 0;
    const alone = solo && !n;
    const label = !solo ? T('Zo rijden we samen', 'How we ride together', 'So fahren wir zusammen', 'Comment on roule ensemble')
      : alone ? T('Je snelheid', 'Your speed', 'Deine Geschwindigkeit', 'Ta vitesse') : T('Zo rijden jullie', 'How you ride', 'So fahrt ihr', 'Comment vous roulez');
    const paceLabel = T('Tempo van de computerrijders', 'Pace of the computer riders', 'Tempo der Computerfahrer', 'Allure des cyclistes virtuels');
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
      solo && h('div', { class: 'field' }, named(T('Computerrijders', 'Computer riders', 'Computerfahrer', 'Cyclistes virtuels'), ask('company')),
      stepper(T('Computerrijders', 'Computer riders', 'Computerfahrer', 'Cyclistes virtuels'),
        String(n), x => set({ ...plan, bots: Math.min(MOST, Math.max(0, n + x)) }), { small: true })),
      solo && !train && toggle(T('Je beste rit rijdt mee', 'Your best ride rides along', 'Deine beste Fahrt fährt mit', 'Ta meilleure sortie roule avec toi'),
        T('Doorzichtig, op een route die je al eens reed. Niet bij wind: dan telt je tijd niet.',
        'See-through, on a route you have ridden before. Not in a wind: then your time does not count.',
        'Durchsichtig, auf einer Strecke, die du schon gefahren bist. Nicht bei Wind: Dann zählt deine Zeit nicht.',
        'En transparence, sur un parcours que tu as déjà roulé. Pas avec du vent : ton temps ne compte '
          + 'alors pas.'), store.get('ghost') !== false, v => { store.set('ghost', v); draw(); }),
      // With nobody along there is nobody to keep together with.
      h('div', { class: 'field tall' }, named(label, ask(wayText(way)[2])),
        choice(label, WAYS.filter(x => !alone || x !== 'together').map(x => [x, ...wayText(x, alone).slice(0, 2)]),
          alone && way === 'together' ? 'off' : way, x => set(withWay(plan, x))),
        plan.even && line > 0 && !alone && h('p', { class: 'hint' }, raceText())),
      // Their own pace, or mine; in a workout they ride its steps.
      solo && !train && n > 0 && h('div', { class: 'field tall' }, named(T('Hun tempo', 'Their pace', 'Ihr Tempo', 'Leur allure'), pace > 0
        && T('Schuif, of tik op het getal om te typen: W/kg, of watt.', 'Slide, or tap the number to type: W/kg, or watts.',
          'Schieb, oder tippe auf den Wert, um ihn einzugeben: W/kg oder Watt.',
          'Fais glisser, ou touche la valeur pour la saisir : W/kg, ou watts.')),
        choice(T('Hun tempo', 'Their pace', 'Ihr Tempo', 'Leur allure'),
          [['like', T('Zoals jij', 'Like you', 'Wie du', 'Comme toi'), T('Rij je weg, dan jagen ze je na; val je terug, dan wachten ze',
          'Ride away and they chase you; drop back and they wait',
          'Fährst du davon, jagen sie dir nach; fällst du zurück, warten sie',
          'Si tu pars, ils te chassent ; si tu décroches, ils attendent')], ['own',
            T('Een eigen tempo', 'A pace of their own', 'Ein eigenes Tempo', 'Leur propre allure'),
          T('Ze wachten niet op je: blijf in het wiel, of laat ze gaan', 'They do not wait: stay on the wheel, or let them go',
            'Sie warten nicht auf dich: Bleib im Windschatten, oder lass sie fahren',
            'Ils ne t’attendent pas : reste dans la roue, ou laisse-les partir')]],
        pace ? 'own' : 'like', x => set({ ...plan, pace: x === 'own' ? start() : 0 })),
        typed, slide,
        pace > 0 && h('p', { class: 'hint' }, T('Tik op het getal om te typen: W/kg, of watt.', 'Tap the number to type: W/kg, or watts.',
          'Tippe auf den Wert, um ihn einzugeben: W/kg oder Watt.', 'Touche la valeur pour la saisir : W/kg, ou watts.'))),
    ];
  });
}

// An end of a ride in a few words.
const kmOf = m => fmt.km(m, m % 1000 ? 1 : 0);
const same = (a, b, road) => lapsOf(a, road) === lapsOf(b, road) && (a?.km || 0) === (b?.km || 0);
function finishText(f, road) {
  if (!raceLength(f, road)) return T('geen', 'none', 'keins', 'aucune');
  if (f.km) return `${f.km} km`;
  const n = lapsOf(f, road);
  if (road.loop) return n === 1 ? T('1 ronde', '1 lap', '1 Runde', '1 tour') : T(`${n} ronden`, `${n} laps`, `${n} Runden`, `${n} tours`);
  return n === 1 ? T('het eind', 'the end', 'das Ende', 'la fin') : T('heen en terug', 'there and back', 'hin und zurück', 'aller-retour');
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
  return T(`Zo’n ${min} minuten: elke minuut zwaarder, tot je niet meer kunt`, `About ${min} minutes: harder every minute, until you cannot go on`,
    `Etwa ${min} Minuten: jede Minute schwerer, bis du nicht mehr kannst`,
    `Environ ${min} minutes : plus dur chaque minute, jusqu’à ce que tu n’en puisses plus`);
};

// Before the FTP test: what happens, and when not to. In a group the clock
// is the coach's: who is done stops their own ride.
function testInfo(solo) {
  return h('div', { class: 'board alert' },
    h('p', {}, T('Eerst 5 minuten inrijden. Dan rij je elke minuut 6% zwaarder, tot je niet meer kunt: het eind is alles wat je hebt. ',
      'First 5 minutes of warming up. Then every minute is 6% harder, until you cannot go on: the end is all you have. ',
      'Erst 5 Minuten einfahren. Dann wird es jede Minute 6% schwerer, bis du nicht mehr kannst: Am Ende gibst du alles, was du hast. ',
      'D’abord 5 minutes d’échauffement. Puis chaque minute est 6% plus dure, jusqu’à ce que tu n’en puisses plus : à la fin, tu donnes tout. '),
      solo ? T('Lukt het niet meer om je pedalen vlot rond te krijgen, tik dan op ‘Ik kan niet meer’ en rij rustig uit. ',
        'When you can no longer keep your pedals turning briskly, tap ‘I cannot go on’ and spin easy. ',
        'Bekommst du die Pedale nicht mehr flott herum, tippe auf „Ich kann nicht mehr“ und fahr locker aus. ',
        'Quand tu n’arrives plus à garder un bon rythme, touche « Je n’en peux plus » et termine en douceur. ')
        : T('Lukt het niet meer om je pedalen vlot rond te krijgen, tik dan op Stop en bewaar je rit. ',
          'When you can no longer keep your pedals turning briskly, tap Stop and save your ride. ',
          'Bekommst du die Pedale nicht mehr flott herum, tippe auf Stopp und speichere deine Fahrt. ',
          'Quand tu n’arrives plus à garder un bon rythme, touche Stop et enregistre ta sortie. '),
      T('Je FTP is 75% van je beste minuut op de trappen: harder dan ze vragen telt niet mee.',
        'Your FTP is 75% of your best minute on the stairs: harder than they ask does not count.',
        'Deine FTP ist 75% deiner besten Minute auf den Stufen: Härter als verlangt zählt nicht.',
        'Ta FTP est 75% de ta meilleure minute sur les paliers : pousser plus que demandé ne compte pas.')),
    h('p', {}, h('b', {}, T('Niet als je ziek bent. ', 'Not when you are ill. ', 'Nicht, wenn du krank bist. ', 'Pas quand tu es malade. ')),
      T('Heb je hartklachten, vraag dan eerst je arts. Stop meteen bij duizeligheid, pijn op de borst of als je je niet goed voelt.',
      'With heart trouble, ask your doctor first. Stop at once if you feel dizzy, have chest pain or feel unwell.',
      'Hast du Herzbeschwerden, frag erst deinen Arzt. Hör sofort auf bei Schwindel, Schmerzen in der Brust oder wenn du dich nicht gut fühlst.',
      'En cas de problème cardiaque, demande d’abord à ton médecin. Arrête tout de suite en cas de vertige, de douleur à la poitrine ou si tu ne te sens pas bien.')));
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
    return h('div', { class: 'bake' }, h('b', {}, T('Route klaar', 'Route ready', 'Strecke fertig', 'Parcours prêt')),
      h('small', {}, T(`Gemaakt in ${t} min: ${mb} MB opgehaald, ${cpu} s gerekend, geheugen ten hoogste ${b.peakMB || '?'} MB; `
        + `${n} ${n === 1 ? 'deel' : 'delen'}, ${kb} kB.`, `Made in ${t} min: ${mb} MB fetched, ${cpu} s computing, memory at most `
        + `${b.peakMB || '?'} MB; ${n} ${n === 1 ? 'part' : 'parts'}, ${kb} kB.`,
          `In ${t} min erstellt: ${mb} MB geholt, ${cpu} s gerechnet, höchstens ${b.peakMB || '?'} MB Speicher; ${n} ${n === 1 ? 'Teil' : 'Teile'}, ${kb} kB.`,
          `Fait en ${t} min : ${mb} Mo récupérés, ${cpu} s de calcul, ${b.peakMB || '?'} Mo de mémoire au plus ; ${n} ${n === 1 ? 'partie' : 'parties'}, ${kb} ko.`)));
  }
  if (s?.state === 'refused') {
    return h('p', { class: 'hint' }, s.why === 429
      ? T('De route bouwen kan nu niet: van hier zijn net al routes gebouwd. Later probeert hij het opnieuw.',
        'The route cannot be built now: routes were built from here just now. Later it tries again.',
        'Die Strecke lässt sich gerade nicht bauen: Von hier wurden eben schon Strecken gebaut. Später wird es noch einmal versucht.',
        'Le parcours ne peut pas être construit maintenant : d’ici, on vient d’en construire. Nouvel essai plus tard.')
      : T('De route bouwen kan nu niet: de server bouwt al veel routes. Zo probeert hij het opnieuw.',
        'The route cannot be built now: the server is building many routes. It tries again shortly.',
        'Die Strecke lässt sich gerade nicht bauen: Der Server baut schon viele Strecken. Gleich wird es noch einmal versucht.',
        'Le parcours ne peut pas être construit maintenant : le serveur en construit déjà beaucoup. Nouvel essai sous peu.'));
  }
  if (s?.state === 'failed') {
    return h('p', { class: 'hint' }, T('De route bouwen lukte niet: je rijdt over de getekende weg.', 'Building the route did not work out: you ride the drawn road.',
      'Das Bauen der Strecke hat nicht geklappt: Du fährst auf der gezeichneten Straße.',
      'La construction du parcours a échoué : tu roules sur la route dessinée.'));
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
  const changed = () => { if (d.open) redraw(); };
  const d = sheet(T('Alleen rijden', 'Ride alone', 'Allein fahren', 'Rouler seul'), (draw, close) => {
    redraw = draw;
    // road: an own GPX route, kept with the plan; one of ours comes from roads/.
    const roams = exploring({ plan, solo: true }), from = beginning(app, { plan, solo: true }, changed), id = from || plan.route;
    const land = from?.lat !== undefined ? start.landRound(from, changed) : null;
    const w = land || id === 'gpx' || id === 'open' ? {} : ourRoad(id);
    const route = unpack(id === 'gpx' ? road : w.road), asked = plan;
    const go = () => {
      if (roams) { start.explore(app, { plan, id, route, land, close, changed, still: () => d.open && plan === asked }); return; }
      close();
      app.start(true, anew({ ...plan, mode: plan.mode === 'workout' ? 'workout' : 'ride' }), route);
    };
    return [
      planBoard(app, { plan, road: route, wait: w.wait, from, land, can: true, solo: true, redraw: draw,
        set: p => { plan = p; save(); }, setRoad: (id, r) => { plan = { ...plan, route: id, ...skyWith(app.roads, id) }; road = id === 'gpx' ? r : null; save(); } }),
      // In sight whatever there is to choose, as in a group's lobby.
      h('footer', { class: 'sheet-go' }, w.wait ? h('p', { class: 'wait' }, waitText(w.wait))
      : sensors.ready ? btn((roams && start?.goText(land)) || T('Start', 'Start', 'Start', 'Départ'), go,
        { cls: 'go wide big', disabled: roams && !start?.mayGo(land, worldOf(id, route)) })
        : [btn(T('Trainer verbinden', 'Connect your trainer', 'Trainer verbinden', 'Connecter le home-trainer'), app.sensors, { cls: 'go wide big' }),
          btn(T('Zonder fiets: proeftrainer', 'Without a bike: demo trainer', 'Ohne Rad: Demo-Trainer', 'Sans vélo : home-trainer démo'), demoOn, { cls: 'wide' })]),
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
  sheet(T('Trainingen', 'Workouts', 'Trainings', 'Entraînements'), (draw, close) => {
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
      if (f.size > 1 << 20) { note(T('Dit bestand is te groot voor een training: meer dan 1 MB.', 'This file is too large for a workout: over 1 MB.',
        'Diese Datei ist zu groß für ein Training: mehr als 1 MB.',
        'Ce fichier est trop gros pour un entraînement : plus de 1 Mo.'), { kind: 'bad' }); return; }
      const text = await f.text();
      const w = fromFile(text, { name: f.name, ftp: myFtp() });
      if (!w) {
        note(/<sportType>\s*run/i.test(text) ? T('Dit is een looptraining. Indoor Tourist rijdt alleen op de fiets.',
          'This is a running workout. Indoor Tourist only rides the bike.',
          'Das ist ein Lauftraining. Indoor Tourist fährt nur Rad.', 'C’est un entraînement de course à pied. Indoor Tourist ne fait que du vélo.')
          : T('Hier staat geen training in die we kunnen lezen.', 'There is no workout in this file that we can read.',
            'Darin steht kein Training, das wir lesen können.', 'Il n’y a pas d’entraînement lisible dans ce fichier.'), { kind: 'bad' });
        return;
      }
      keep(w);
      draw();
      note(needsFtp(text, f.name) ? T(`${w.name} staat erbij. Het bestand noemt geen FTP: de watts tellen als delen van jouw ${myFtp()} W.`,
        `${w.name} is added. The file names no FTP: its watts count as shares of your ${myFtp()} W.`,
        `${w.name} ist hinzugefügt. Die Datei nennt keine FTP: Die Watt zählen als Anteile deiner ${myFtp()} W.`,
        `${w.name} est ajouté. Le fichier n’indique pas de FTP : ses watts comptent comme parts de tes `
          + `${myFtp()} W.`) : T(`${w.name} staat erbij.`, `${w.name} is added.`, `${w.name} ist hinzugefügt.`, `${w.name} est ajouté.`), { ms: 6000 });
    } });
    const yours = w => T(`Eigen versie van ${nameOf(w)} maken`, `Make your own version of ${nameOf(w)}`,
      `Eigene Version von ${nameOf(w)} erstellen`, `Faire ta propre version de ${nameOf(w)}`);
    const copy = w => () => editor({ name: T(`${nameOf(w)}, mijn versie`, `${nameOf(w)}, my version`, `${nameOf(w)}, meine Version`, `${nameOf(w)}, ma version`),
      steps: w.steps, about: w.about, ...(w.test ? { test: true } : {}) }, made);
    return [
      planRow(draw, pick),
      calendar(today, w => row(w, yours(w), copy(w))),
      btn(T('Maak je eigen training', 'Make your own workout', 'Eigenes Training erstellen', 'Crée ton propre entraînement'),
        () => editor(null, made), { ic: 'plus', cls: 'go wide' }),
      mine.length > 0 && h('h3', {}, T('Van jou', 'Yours', 'Von dir', 'À toi')),
      mine.map((w, i) => row(w, T(`${nameOf(w)} aanpassen`, `Edit ${nameOf(w)}`, `${nameOf(w)} anpassen`, `Modifier ${nameOf(w)}`),
        () => editor(w, x => { store.set('workouts', x ? mine.map((o, k) => (k === i ? x : o)) : mine.filter((_, k) => k !== i)); draw(); }, true))),
      headed('h3', T('Klaar om te rijden', 'Ready to ride', 'Fahrbereit', 'Prêts à rouler'), ask('tss')),
      WORKOUTS.map(w => row(w, yours(w), copy(w))),
      h('div', { class: 'beside' }, btn(T('Open een bestand: .zwo, .erg of .mrc', 'Open a file: .zwo, .erg or .mrc',
        'Datei öffnen: .zwo, .erg oder .mrc', 'Ouvrir un fichier : .zwo, .erg ou .mrc'), () => file.click(), { cls: 'wide' }),
        info(T('Trainingen uit een bestand', 'Workouts from a file', 'Trainings aus einer Datei', 'Entraînements depuis un fichier'),
          T('Van Zwift, intervals.icu, TrainerRoad en andere. Een training van jou gaat er ook weer uit, als .zwo of voor je Garmin: tik op het potlood.',
            'From Zwift, intervals.icu, TrainerRoad and others. A workout of yours goes out again too, as .zwo or for your Garmin: tap the pencil.',
            'Von Zwift, intervals.icu, TrainerRoad und anderen. Ein Training von dir geht auch wieder hinaus, als .zwo oder für deinen Garmin: Tippe auf den Stift.',
            'De Zwift, intervals.icu, TrainerRoad et d’autres. Un entraînement à toi peut aussi ressortir, en .zwo ou pour ton Garmin : touche le crayon.'))), file,
    ];
  });
}

// The workouts on today's intervals.icu calendar, each ready to ride; or why
// there are none. today: the list, 'wait', 'link', 'away', or 'off'.
function calendar(today, row) {
  if (today === 'off') return null;
  const say = text => h('p', { class: 'hint' }, text);
  const list = Array.isArray(today) ? today.map(e => ({ e, w: fromFile(e.text, { name: e.name }) })) : [];
  return [h('h3', {}, T('Vandaag bij intervals.icu', 'Today at intervals.icu', 'Heute bei intervals.icu', 'Aujourd’hui sur intervals.icu')),
    today === 'wait' ? say(T('Even kijken in je kalender…', 'Looking at your calendar…', 'Schaue in deinen Kalender…', 'Consultation de ton calendrier…'))
      : today === 'link' ? say(T('intervals.icu kent je sleutel niet meer. Koppel het opnieuw bij Instellingen.',
        'intervals.icu no longer knows your key. Connect it again in Settings.',
        'intervals.icu kennt deinen Schlüssel nicht mehr. Verknüpfe es neu in den Einstellungen.',
        'intervals.icu ne connaît plus ta clé. Reconnecte-le dans les Réglages.'))
        : !Array.isArray(today) ? say(T('intervals.icu is nu niet bereikbaar.', 'intervals.icu cannot be reached now.',
          'intervals.icu ist gerade nicht erreichbar.', 'intervals.icu est injoignable pour le moment.'))
          : !list.length ? say(T('Vandaag staat er geen training in je kalender.', 'There is no workout on your calendar today.',
            'Heute steht kein Training in deinem Kalender.', 'Pas d’entraînement dans ton calendrier aujourd’hui.'))
            : list.map(({ e, w }) => (w ? row(w) : say(T(`${e.name || 'Een training'}: zonder stappen om te rijden.`, `${e.name || 'A workout'}: no steps to ride.`,
              `${e.name || 'Ein Training'}: keine Schritte zum Fahren.`, `${e.name || 'Un entraînement'} : aucune étape à rouler.`))))];
}

// A plan of a few weeks: the next workout in it, ready to ride; or one to follow.
function planRow(draw, pick) {
  const at = store.get('schedule');
  const x = next(at);
  const plans = () => scheduleSheet(draw);
  if (!x) {
    return h('button', { type: 'button', class: 'board line', onclick: plans }, icon('list'), h('span', { class: 'grow' },
      h('b', {}, T('Volg een schema', 'Follow a plan', 'Einem Plan folgen', 'Suivre un plan')),
      h('small', {}, T('Een paar weken, elke week drie trainingen. Hier staat steeds de volgende klaar.',
        'A few weeks, three workouts a week. The next one is always ready here.',
        'Ein paar Wochen, jede Woche drei Trainings. Hier steht immer das nächste bereit.',
        'Quelques semaines, trois entraînements par semaine. Le prochain est toujours prêt ici.'))));
  }
  const w = ours(x.id);
  return h('div', { class: 'board plan-next' },
    x.done ? h('p', {}, T(`Je schema ${inLang(x.plan.name)} is klaar. Goed gedaan! Kies een nieuw schema, of rij vrij.`,
      `Your plan ${inLang(x.plan.name)} is done. Well done! Pick a new plan, or ride as you like.`,
      `Dein Plan ${inLang(x.plan.name)} ist fertig. Gut gemacht! Wähle einen neuen Plan, oder fahr frei.`,
      `Ton plan ${inLang(x.plan.name)} est terminé. Bravo ! Choisis un nouveau plan, ou roule librement.`))
      : h('div', { class: 'list-row' }, h('button', { type: 'button', class: 'pick', onclick: () => pick(w) },
        h('span', { class: 'grow' }, h('small', {}, T(`${inLang(x.plan.name)}, week ${x.week} van ${x.of}: training ${x.nth} van ${x.per}`,
          `${inLang(x.plan.name)}, week ${x.week} of ${x.of}: workout ${x.nth} of ${x.per}`,
          `${inLang(x.plan.name)}, Woche ${x.week} von ${x.of}: Training ${x.nth} von ${x.per}`,
          `${inLang(x.plan.name)}, semaine ${x.week} sur ${x.of} : entraînement ${x.nth} sur ${x.per}`)), h('b', {}, nameOf(w))),
        bars(w, { small: true }), h('small', { class: 'about' }, aboutOf(w)))),
    h('div', { class: 'row' },
      !x.done && btn(T('Sla deze over', 'Skip this one', 'Dieses überspringen', 'Passer celui-ci'),
        () => { store.set('schedule', { ...at, n: (at.n || 0) + 1 }); draw(); }, { cls: 'quiet' }),
      btn(T('Schema’s', 'Plans', 'Pläne', 'Plans'), plans, { ic: 'list', cls: 'quiet' })));
}

// The plans, each week of one, and starting or stopping it.
function scheduleSheet(done) {
  let shown = store.get('schedule')?.id || SCHEDULES[0].id;
  sheet(T('Trainingsschema', 'Training plan', 'Trainingsplan', 'Plan d’entraînement'), (draw, close) => {
    const at = store.get('schedule');
    const p = SCHEDULES.find(x => x.id === shown);
    const mine = at?.id === p.id;
    let k = 0;
    return [
      h('p', {}, T('Elke week drie trainingen, in een vaste volgorde. Rij ze wanneer het je past: bij Trainingen staat steeds de volgende klaar. '
        + 'Rij je hem voor het grootste deel, dan komt de volgende. De FTP-test telt zodra hij je een FTP geeft.',
      'Three workouts a week, in a fixed order. Ride them when it suits you: in Workouts the next one is always ready. '
        + 'Ride most of it, and the next one comes up. The FTP test counts once it gives you an FTP.',
      'Jede Woche drei Trainings, in fester Reihenfolge. Fahr sie, wann es dir passt: Bei Trainings steht immer das nächste bereit. Fährst du den größten Teil, kommt '
        + 'das nächste. Der FTP-Test zählt, sobald er dir eine FTP gibt.',
      'Trois entraînements par semaine, dans un ordre fixe. Roule-les quand ça t’arrange : dans Entraînements, le prochain est toujours prêt. Fais-en la plus '
        + 'grande partie, et le suivant arrive. Le test FTP compte dès qu’il te donne une FTP.')),
      h('div', { class: 'field tall' }, h('b', {}, T('Schema', 'Plan', 'Plan', 'Plan')),
        choice(T('Schema', 'Plan', 'Plan', 'Plan'),
          SCHEDULES.map(x => [x.id, inLang(x.name), T(`${x.weeks.length} weken. `, `${x.weeks.length} weeks. `,
            `${x.weeks.length} Wochen. `, `${x.weeks.length} semaines. `) + inLang(x.about)]),
          shown, v => { shown = v; draw(); })),
      h('ol', { class: 'weeks' }, p.weeks.map((wk, i) => h('li', {}, h('b', {}, T(`Week ${i + 1}`, `Week ${i + 1}`, `Woche ${i + 1}`, `Semaine ${i + 1}`)),
        h('span', {}, wk.map(id => (mine && k++ < at.n ? '✓ ' : '') + nameOf(ours(id))).join(', '))))),
      mine ? btn(T('Stop met dit schema', 'Stop this plan', 'Diesen Plan beenden', 'Arrêter ce plan'),
        () => { store.set('schedule', undefined); close(); done(); }, { cls: 'wide danger' })
        : btn(T('Begin met dit schema', 'Start this plan', 'Diesen Plan beginnen', 'Commencer ce plan'),
        () => { store.set('schedule', { id: p.id, n: 0 }); close(); done(); }, { cls: 'go wide' }),
    ];
  });
}

// The route choice, with its globe, and what choosing a start takes are fetched when they are first asked for: the home page does without.
const routeSheet = (...of) => import('./routes.js').then(m => m.routeSheet(...of));
let start = null; // start.js, once it is here
const waitText = w => (w.failed ? T('Laden lukt nu niet. Zonder netwerk rijd je de routes die je hier al eens koos.',
  'This does not load now. Without a network you ride the routes you chose here before.',
  'Laden klappt gerade nicht. Ohne Netz fährst du die Strecken, die du hier schon einmal gewählt hast.',
  'Le chargement échoue pour l’instant. Sans réseau, tu roules les parcours déjà choisis ici.') : T('Even laden…', 'Loading…', 'Laden…', 'Chargement…'));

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
    if (!road) { note(T('Deze route laadt nu niet. Probeer het zo nog eens.', 'This route does not load now. Try again in a moment.',
      'Diese Strecke lädt gerade nicht. Versuch es gleich noch einmal.',
      'Ce parcours ne se charge pas pour l’instant. Réessaie dans un moment.'), { kind: 'bad' }); return; }
    set({ ...(net.room.plan.mode ? net.room.plan : kept()), route: id, ...skyWith(app.roads, id) });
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
    // Who may start has the land round a place of their own made now: then it is there for all.
    const shown = () => { if (app.screen === 'lobby') refresh(); }, roams = exploring({ plan }), from = beginning(app, { plan }, shown);
    const land = boss && !riding && !r.follows && from?.lat !== undefined ? start.landRound(from, shown) : null;
    fill(el,
      h('header', { class: 'bar' }, btn(T('Verlaten', 'Leave', 'Verlassen', 'Quitter'), leaveRoom,
        { ic: 'back', cls: 'quiet tool', 'aria-label': T('Groep verlaten', 'Leave the group',
          'Gruppe verlassen', 'Quitter le groupe') }), h('h1', {}, T('Jullie groep', 'Your group', 'Eure Gruppe', 'Votre groupe')),
        h('button', { type: 'button', class: 'me-btn', onclick: app.me }, h('i', { class: 'jersey', style: { '--c': hues(r.riders).get(net.you) || hexOf(me.color) } }),
        h('span', {}, me.name))),
      h('div', { class: 'lobby-cols' },
        h('div', { class: 'col' },
          h('div', { class: 'board invite' }, h('span', { class: 'grow' },
            h('small', {}, r.club ? T('Vaste link van de club', 'The club’s fixed link', 'Fester Link des Clubs', 'Lien fixe du club')
              : T('Code om mee te doen', 'Code to join', 'Code zum Mitmachen', 'Code pour rejoindre')),
            r.club ? h('strong', { class: 'code club' }, r.club) : h('strong', { class: 'code', 'aria-label': r.code.split('').join(' ') }, r.code)),
            btn(T('Deel link', 'Share link', 'Link teilen', 'Partager le lien'), () => share(HOME + net.path()), { ic: 'share', cls: 'go' })),
          // Who leads hears it now, not at Start.
          boss && r.unpaid && !r.follows && !riding && h('button', { type: 'button', class: 'board line', onclick: () => passSheet(app) }, icon('ask'),
            h('span', { class: 'grow' }, h('b', {}, T('Voor de start is één groepspas nodig', 'One group pass is needed to start',
              'Zum Start braucht ihr einen Gruppenpass', 'Il faut un pass de groupe pour partir')),
            h('small', {}, T('Van jou of van iemand anders hier. De hele groep rijdt ermee.', 'Yours or anyone else’s here. The whole group rides on it.',
              'Deinen oder den von jemand anderem hier. Die ganze Gruppe fährt damit.', 'Le tien ou celui d’un autre ici. Tout le groupe roule avec.')))),
          r.club && clubBoard(r, keeps),
          boss && !keeps && h('p', { class: 'hint' },
            T('Je neemt het over tot de host van de club er is. De vaste tijd, de open rit, meerijden en wie eruit moet, laat je aan de club zelf.',
              'You stand in until the club’s host is here. The fixed time, the open ride, riding along and who must leave are for the club itself.',
              'Du übernimmst, bis der Host des Clubs da ist. Die feste Zeit, die offene Fahrt, das Mitfahren und wer gehen muss, überlässt du dem Club selbst.',
              'Tu remplaces l’hôte du club jusqu’à son arrivée. L’heure fixe, la sortie ouverte, rouler avec un autre groupe et qui doit partir restent l’affaire '
                + 'du club.')),
          // Two groups, one coach: this one rides along with another, or others with this one.
          r.follows && followBoard(r, keeps),
          // ... which it may let go, if they are its own.
          (r.trail || []).map(t => h('div', { class: 'field' }, h('p', { class: 'hint' }, trailText(t)),
            keeps && btn(T('Laat los', 'Let go', 'Loslassen', 'Lâcher'),
              () => net.send({ t: 'drop', id: t.id }), { cls: 'quiet', style: { flex: 'none' }, 'aria-label': trailLet(t) }))),
          asks(r) && h('div', { class: 'board' },
            h('p', {}, h('b', {}, T('Bel mee?', 'Join the call?', 'Mitreden?', 'Rejoindre l’appel ?')), ' ',
              T(`Jullie zijn met ${here(r)}: zie en hoor elkaar, ook onderweg.`, `There are ${here(r)} of you: see and hear each other, on the road too.`,
                `Ihr seid zu ${here(r)}: Seht und hört einander, auch unterwegs.`,
                `Vous êtes ${here(r)} : voyez-vous et entendez-vous, en route aussi.`)),
            h('div', { class: 'row' }, btn(T('Bel mee met beeld en geluid', 'Join the video call', 'Mitreden mit Bild und Ton', 'Rejoindre'),
              () => call.join(), { ic: 'cam', cls: 'go grow' }),
              btn(T('Nu niet', 'Not now', 'Jetzt nicht', 'Plus tard'), () => { notNow = ride(r); refresh(); }))),
          h('div', { class: 'echelon' }, r.riders.map((p, i) => riderRow(p, i, r, boss))),
          // Who has no trainer yet, right under where one rides.
          !sensors.ready && !mine?.watch && h('button', { type: 'button', class: 'board line', onclick: app.sensors }, h('i', { class: 'lamp' }),
            h('span', { class: 'grow' }, h('b', {}, T('Trainer verbinden', 'Connect your trainer', 'Trainer verbinden', 'Connecter le home-trainer')),
            h('small', {}, leads(r) && !r.follows && !sensors.paired ? T('Zonder trainer coach je vanaf de kant: bij de start fiets je niet mee, je ziet ieders getallen.',
              'Without a trainer you coach from the side: at the start you do not ride, you see everyone’s numbers.',
              'Ohne Trainer coachst du vom Rand aus: Beim Start fährst du nicht mit, du siehst die Werte aller.',
              'Sans home-trainer, tu coaches du bord de la route : au départ tu ne roules pas, tu vois les chiffres de tous.')
              : T('Alleen coachen of kijken kan ook zonder', 'Not needed to coach or watch',
                'Nur coachen oder zusehen geht auch ohne', 'Pas nécessaire pour coacher ou regarder')))),
          r.riders.filter(p => p.ask).map(p => h('p', { class: 'hint' },
            T(`${p.ask} vraagt om de plek van ${p.name}, op een ander scherm.`, `${p.ask} asks for ${p.name}’s place, on another screen.`,
              `${p.ask} bittet um den Platz von ${p.name}, auf einem anderen Bildschirm.`,
              `${p.ask} demande la place de ${p.name}, sur un autre écran.`))),
          // Who was put out, this time: the host or coach may let them back.
          keeps && r.out?.length > 0 && h('div', { class: 'board' }, h('b', {},
            T('Uit de groep gezet', 'Removed from the group', 'Aus der Gruppe entfernt', 'Retirés du groupe')),
            r.out.map(k => h('div', { class: 'field' }, h('span', {}, k.name),
              btn(T('Mag terug', 'May come back', 'Darf zurück', 'Peut revenir'), () => net.send({ t: 'unkick', id: k.id }),
                { cls: 'quiet', 'aria-label': T(`${k.name} mag terug`, `${k.name} may come back`, `${k.name} darf zurück`, `${k.name} peut revenir`) })))),
          r.riders.length < 2 && h('p', { class: 'hint' },
            T('Je bent de eerste. Deel de link, dan sluiten de anderen achter je aan.',
            'You are the first. Share the link and the others line up behind you.',
            'Du bist als Erstes da. Teile den Link, dann reihen sich die anderen hinter dir ein.',
            'Tu es là en premier. Partage le lien et les autres se mettent derrière toi.')),
          // Once the others are there: nobody new.
          boss ? (r.riders.length > 1 || r.locked) && h('div', { class: 'board' }, lockToggle(r))
            : r.locked && h('p', { class: 'hint' }, T('De groep is op slot: er komt niemand nieuw bij.', 'The group is locked: nobody new joins.',
              'Die Gruppe ist gesperrt: Niemand Neues kommt dazu.', 'Le groupe est verrouillé : personne de nouveau n’entre.')),
          // Open: for everyone, under Meedoen on the home screen, to join without a code.
          app.config.open && (keeps ? h('div', { class: 'board' }, openToggle(r))
            : r.open && h('p', { class: 'hint' },
              T('Open rit: iedereen op deze server ziet de groep, en kan meedoen.', 'Open ride: everyone on this server sees the group, and can join.',
                'Offene Fahrt: Alle auf diesem Server sehen die Gruppe und können mitmachen.',
                'Sortie ouverte : tout le monde sur ce serveur voit le groupe et peut le rejoindre.'))),
          callRow(r),
          r.riders.length > 1 && chatBtn({ cls: 'wide' })),
        h('div', { class: 'col' },
          // The last ride, side by side, as each one's phone sent it.
          !riding && r.sums?.length > 0 && btn(T('De groep na de vorige rit', 'The group after the last ride',
            'Die Gruppe nach der letzten Fahrt', 'Le groupe après la dernière sortie'), () => groupSheet(!!mine?.watch),
            { ic: 'bars', cls: 'wide' }),
          h('div', { class: 'board' }, planBoard(app, { plan, road, from, land, can: boss && !riding && !r.follows, set, redraw: refresh,
            wait: pending && { ...app.roads.find(x => x.id === pending), failed: false },
            setRoad: (id, p) => {
              if (!p || p.lat) { pending = null; set({ ...plan, route: id }); if (p) net.give(p); return; }
              take(id);
              refresh();
            } })),
          // Who leads, by name; for the others, a tap says what the coach can do.
          h('button', { type: 'button', class: 'board line', onclick: () => (boss ? coachSheet(r) : leadSheet(r)) }, icon('target'),
            h('span', { class: 'grow' },
              h('b', {}, coach ? T(`${coach.name} is de coach`, `${coach.name} is the coach`, `${coach.name} ist der Coach`, `${coach.name} est le coach`)
                : T('Geen coach', 'No coach', 'Kein Coach', 'Pas de coach')),
              h('small', {}, leadText(r, coach, boss)))),
          // Watching or coaching from the side takes no place on the road.
          h('div', { class: 'board' }, toggle(T('Ik fiets niet mee', 'I am not riding', 'Ich fahre nicht mit', 'Je ne roule pas'), ask('watch'), !!mine?.watch,
            v => watchMe(app, r, v)))),
        // What one does once, or seldom: below who rides and what.
        h('div', { class: 'col more' },
          boss && !r.club && btn(T('Maak er een vaste clublink van', 'Make it a fixed club link',
            'Einen festen Clublink daraus machen', 'En faire un lien de club fixe'), () => clubSheet(app), { ic: 'link', cls: 'wide quiet' }),
          !r.follows && keeps && !r.trail?.length && btn(T('Rij mee met een andere groep', 'Ride along with another group',
            'Mit einer anderen Gruppe mitfahren', 'Rouler avec un autre groupe'), followSheet, { ic: 'link', cls: 'wide quiet' }),
          // A phone beside the laptop: big numbers, and the call from there.
          !mine?.watch && btn(T('Telefoon als tweede scherm', 'Phone as a second screen', 'Handy als zweiter Bildschirm', 'Le téléphone comme second écran'),
            mateSheet, { ic: 'link', cls: 'wide quiet' }))),
      h('footer', { class: 'lobby-go' }, riding ? app.loads
        ? h('p', { class: 'wait' }, T('De wegen laden…', 'Loading the roads…', 'Straßen laden…', 'Chargement des routes…'))
        : btn(T('Aansluiten bij de rit', 'Join the ride', 'In die Fahrt einsteigen', 'Rejoindre la sortie'), () => { app.ride(true); refresh(); }, { cls: 'go wide big' })
        : r.follows ? h('p', { class: 'wait' }, T(`Wachten tot groep ${r.follows} start`, `Waiting for group ${r.follows} to start`,
          `Warten, bis Gruppe ${r.follows} startet`, `En attente du départ du groupe ${r.follows}`))
        : boss ? (pending ? h('p', { class: 'wait' }, T('Route laden…', 'Loading the route…', 'Strecke laden…', 'Chargement du parcours…'))
          : btn((roams && start?.goText(land)) || T('Start de rit', 'Start the ride', 'Fahrt starten', 'Lancer la sortie'),
          () => { if (start?.again(land)) { start.landRound(from, shown, true); refresh(); return; } if (plan.wind?.any) set(anew(plan)); net.send({ t: 'start' }); },
          { cls: 'go wide big', disabled: roams && !start?.mayGo(land, worldOf(from)) }))
          : h('p', { class: 'wait' }, T(`Wachten tot ${(coach || r.riders.find(x => x.id === r.host))?.name} start`,
            `Waiting for ${(coach || r.riders.find(x => x.id === r.host))?.name} to start`,
            `Warten, bis ${(coach || r.riders.find(x => x.id === r.host))?.name} startet`,
            `En attente du départ de ${(coach || r.riders.find(x => x.id === r.host))?.name}`))));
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
    return T(`De coach van groep ${r.follows} leidt de training. Tik voor wat die kan.`, `The coach of group ${r.follows} leads the workout. Tap for what they can do.`,
      `Der Coach von Gruppe ${r.follows} leitet das Training. Tippe, um zu sehen, was der kann.`,
      `Le coach du groupe ${r.follows} dirige l’entraînement. Touche pour voir ce qu’il peut faire.`);
  }
  if (coach) {
    return T('Bepaalt het tempo en de doelen voor iedereen', 'Sets the pace and the targets for everyone',
      'Bestimmt das Tempo und die Ziele für alle', 'Fixe l’allure et les cibles pour tous')
      + (boss ? '' : T('. Tik voor wat de coach kan.', '. Tap for what the coach can do.',
        '. Tippe, um zu sehen, was der Coach kann.', '. Touche pour voir ce que le coach peut faire.'));
  }
  return boss ? T('Jij bedient de training. Tik om iemand coach te maken.', 'You run the workout. Tap to make someone the coach.',
    'Du bedienst das Training. Tippe, um jemanden zum Coach zu machen.', 'Tu pilotes l’entraînement. Touche pour nommer un coach.')
    : T(`${host} leidt de training, als host. Tik voor wat die kan.`, `${host} leads the workout, as the host. Tap for what they can do.`,
      `${host} leitet das Training, als Host. Tippe, um zu sehen, was das heißt.`,
      `${host} dirige l’entraînement, comme hôte. Touche pour voir ce que ça permet.`);
}

// A rider in the echelon; a second one behind the first eight. Who leads
// sees each one's FTP (a guess, said so), maximum heart rate and own level.
function riderRow(p, i, r, boss) {
  const what = p.id === r.coach ? T('Coach', 'Coach', 'Coach', 'Coach') : '';
  const adj = r.clock.adj?.[p.id] || 1;
  const own = p.own ? T(` · eigen ${ownText(p.own)}`, ` · own ${ownText(p.own)}`, ` · eigenes ${ownText(p.own)}`, ` · perso ${ownText(p.own)}`) : '';
  return h('button', { type: 'button', class: 'rider' + (p.on ? '' : ' away'), style: { '--i': i % 8, '--c': hues(r.riders).get(p.id) }, disabled: !boss && p.id === net.you,
    onclick: () => (boss ? seatSheet(r, p) : safety(m => m.personSheet(p))) },
    h('span', { class: 'face', 'data-face': p.id }, h('i', { class: 'jersey' })),
      h('span', { class: 'grow' }, h('b', {}, p.name + (p.id === net.you ? T(' (jij)', ' (you)', ' (du)', ' (toi)') : '')),
      h('small', {}, !p.on ? T('Even weg', 'Away', 'Kurz weg', 'Absent') : p.watch ? T('Kijkt mee, fietst niet', 'Watching, not riding',
        'Sieht zu, fährt nicht', 'Regarde, ne roule pas')
        : p.meter ? T('Vermogensmeter klaar', 'Power meter ready', 'Leistungsmesser bereit', 'Capteur de puissance prêt')
        : p.ready ? T('Trainer klaar', 'Trainer ready', 'Trainer bereit', 'Home-trainer prêt') : T('Zonder trainer', 'No trainer', 'Ohne Trainer', 'Sans home-trainer')),
      leads(r) && !p.watch && h('small', { class: 'ftp' },
        T(`FTP ${p.ftp} W${p.est ? ', geschat' : ''} · ${p.maxhr ? 'hartslag max ' + p.maxhr : 'hartslag max niet gegeven'}`,
          `FTP ${p.ftp} W${p.est ? ', estimated' : ''} · ${p.maxhr ? 'heart rate max ' + p.maxhr : 'heart rate max not given'}`,
          `FTP ${p.ftp} W${p.est ? ', geschätzt' : ''} · ${p.maxhr ? 'Puls max. ' + p.maxhr : 'Puls max. nicht angegeben'}`,
          `FTP ${p.ftp} W${p.est ? ', estimée' : ''} · ${p.maxhr ? 'FC max. ' + p.maxhr : 'FC max. non indiquée'}`)
        + (adj !== 1 ? T(` · niveau ${fmt.pct(adj)}`, ` · level ${fmt.pct(adj)}`, ` · Niveau ${fmt.pct(adj)}`, ` · niveau ${fmt.pct(adj)}`) : '') + own)),
      what && h('em', {}, what));
}

// Watch or coach without riding, or ride again: when there is room for it;
// in the lobby, and on the bike. Chosen, not made so at the start.
export function watchMe(app, r, v) {
  const most = v ? app.config.watchers || 4 : app.config.riders || 16;
  if (r.riders.filter(x => !!x.watch === v).length >= most) {
    note(v ? T(`Er kijken er al ${most} mee: meer kan niet.`, `${most} are watching already: no more can.`,
      `Es sehen schon ${most} zu: Mehr geht nicht.`, `Il y a déjà ${most} spectateurs : pas un de plus.`)
      : T('Op de weg is geen plek meer.', 'There is no place left on the road.', 'Auf der Straße ist kein Platz mehr.', 'Il n’y a plus de place sur la route.'),
        { kind: 'bad' });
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
  return [h('div', { class: 'field' }, named(T(`Niveau van ${p.name}`, `Level of ${p.name}`, `Niveau von ${p.name}`, `Niveau de ${p.name}`),
    T('Zwaarder of lichter dan de training voor de anderen. Blijft voor de volgende ritten.', 'Harder or easier than the workout is for the others. Stays for the rides to come.',
      'Schwerer oder leichter, als das Training für die anderen ist. Bleibt für die nächsten Fahrten.',
      'Plus dur ou plus facile que l’entraînement des autres. Reste valable pour les prochaines sorties.')),
    stepper(p.name, fmt.pct(adj), x => { net.send({ t: 'clock', op: 'adj', id: p.id, x: Math.round((adj + x * 0.05) * 100) / 100 }); })),
  p.est && h('p', { class: 'hint' }, T(`De FTP van ${p.name} is geschat: ${p.ftp} W. Te zwaar of te licht? Dan helpt dit.`,
    `${p.name}’s FTP is estimated: ${p.ftp} W. Too hard or too easy? This helps.`,
    `Die FTP von ${p.name} ist geschätzt: ${p.ftp} W. Zu schwer oder zu leicht? Dann hilft das hier.`,
    `La FTP de ${p.name} est estimée : ${p.ftp} W. Trop dur ou trop facile ? Ceci aide.`))];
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
  if (!call.in) return btn(T('Bel mee met beeld en geluid', 'Join the video call', 'Mitreden mit Bild und Ton', 'Rejoindre l’appel'),
    () => call.join(), { ic: 'cam', cls: 'wide' });
  return [h('div', { class: 'row three' },
    btn(T('Microfoon', 'Microphone', 'Mikrofon', 'Micro'),
      () => call.toggle('mic'), { ic: call.mic ? 'mic' : 'micOff', 'aria-pressed': String(call.mic), disabled: call.busy }),
    btn(T('Camera', 'Camera', 'Kamera', 'Caméra'), () => call.toggle('cam'), { ic: call.cam ? 'cam' : 'camOff', 'aria-pressed': String(call.cam), disabled: call.busy }),
    btn(T('Ophangen', 'Hang up', 'Auflegen', 'Raccrocher'), () => { notNow = ride(r); call.hangup(); })),
  call.up > 0 && btn(T('Vergelijk de veiligheidscode', 'Compare the safety code', 'Sicherheitscode vergleichen', 'Comparer le code de sécurité'),
    codesSheet, { ic: 'check', cls: 'wide quiet' }),
  // Past eight a phone cannot keep up: why some are not seen or heard.
  call.far > 0 && h('p', { class: 'hint' }, T(`${call.far} in het gesprek zie en hoor je niet. Het gaat van toestel naar toestel, en met meer dan 8 `
    + 'tegelijk bellen is te veel voor een telefoon: je hebt de coach, en op de weg wie het dichtst bij je rijdt.',
  `${call.far} in the call you do not see or hear. It goes from device to device, and calling more than 8 at once is too much for a phone: `
    + 'you have the coach, and on the road whoever rides nearest to you.',
  `${call.far} im Gespräch siehst und hörst du nicht. Es geht von Gerät zu Gerät, und mit mehr als 8 gleichzeitig zu telefonieren ist zu viel für ein Handy: Du hast `
    + 'den Coach und auf der Straße, wer dir am nächsten fährt.',
  `Dans l’appel, il y en a ${call.far} que tu ne vois et n’entends pas. Il passe d’appareil à appareil, et plus de 8 à la fois, c’est trop pour un téléphone : tu `
    + 'as le coach, et sur la route ceux qui roulent le plus près de toi.'))];
}

export function coachSheet(r) {
  sheet(T('Wie is de coach?', 'Who is the coach?', 'Wer ist der Coach?', 'Qui est le coach ?'), (_, close) => [
    h('p', {},
      T('De coach bepaalt het plan: zwaarder of lichter, de volgende stap, en een tweede doel voor trapfrequentie of hartslag. Meefietsen hoeft niet.',
      'The coach runs the plan: harder or easier, the next step, and a second goal for cadence or heart rate. The coach need not ride.',
      'Der Coach bestimmt den Plan: schwerer oder leichter, der nächste Schritt und ein zweites Ziel für Trittfrequenz oder Puls. Mitfahren muss er nicht.',
      'Le coach mène le plan : plus dur ou plus facile, l’étape suivante, et un second objectif de cadence ou de fréquence cardiaque. Il n’a pas besoin de rouler.')),
    r.riders.map(p => btn(p.name, () => { net.send({ t: 'coach', id: p.id }); close(); }, { cls: 'wide' + (p.id === r.coach ? ' go' : '') })),
    btn(T('Geen coach', 'No coach', 'Kein Coach', 'Pas de coach'), () => { net.send({ t: 'coach', id: '' }); close(); }, { cls: 'wide' + (r.coach ? '' : ' go') }),
  ]);
}

// ---------- the roles and the places: the host's and the coach's ----------

// As the room is now; in a workout, who leads sets the rider's own level here.
const seatSheet = (r, p) => sheet(p.name, (_, close) => {
  const now = net.room || r;
  const q = now.riders.find(x => x.id === p.id) || p;
  return [leads(now) && now.plan.mode === 'workout' && !q.watch && levelRow(now, q), seatActs(now, q, close),
    q.id !== net.you && safetyBtn(q, close)];
}, { live: () => JSON.stringify([net.room?.clock.adj, net.room?.riders.find(x => x.id === p.id)]) });

// What the host or coach can do about one rider (p): make them coach, or
// host; free the place of one who is away, put out one who is here; and say
// yes or no to who asks for the place, on another screen.
export function seatActs(r, p, close) {
  const mine = p.id === net.you;
  const say = m => { net.send(m); close(); };
  // Out, once asked again: they cannot come back by themselves.
  const out = () => sheet(T(`${p.name} uit de groep zetten?`, `Remove ${p.name}?`, `${p.name} aus der Gruppe entfernen?`, `Retirer ${p.name} du groupe ?`), (_, back) => [
    h('p', {}, T(`${p.name} kan dan niet meer terug in deze groep, tot je het weer toestaat. Zet de groep ook op slot, dan komt er niemand nieuw bij.`,
      `${p.name} then cannot come back into this group, until you allow it again. Lock the group too, and nobody new joins.`,
      `${p.name} kann dann nicht mehr in diese Gruppe zurück, bis du es wieder erlaubst. Sperr auch die Gruppe, dann kommt niemand Neues dazu.`,
      `${p.name} ne pourra plus revenir dans ce groupe, jusqu’à ce que tu l’autorises de nouveau. Verrouille aussi le groupe, et personne de nouveau n’entre.`)),
    btn(T('Nee, laat maar', 'No, leave it', 'Nein, lass gut sein', 'Non, laisse'), back, { cls: 'wide big' }),
    btn(T(`Ja, zet ${p.name} eruit`, `Yes, remove ${p.name}`, `Ja, ${p.name} entfernen`, `Oui, retirer ${p.name}`),
      () => { back(); say({ t: 'kick', id: p.id }); }, { cls: 'wide danger' }),
  ]);
  return [
    p.ask && h('div', { class: 'board alert' },
      h('p', {}, T(`${p.ask} vraagt om de plek van ${p.name}, om verder te rijden op een ander scherm.`,
        `${p.ask} asks for ${p.name}’s place, to ride on on another screen.`,
        `${p.ask} bittet um den Platz von ${p.name}, um auf einem anderen Bildschirm weiterzufahren.`,
        `${p.ask} demande la place de ${p.name}, pour continuer sur un autre écran.`)),
      btn(T(`Ja, dat is ${p.name}`, `Yes, that is ${p.name}`, `Ja, das ist ${p.name}`, `Oui, c’est ${p.name}`),
        () => say({ t: 'let', id: p.id, ok: true }), { cls: 'go wide' }),
      btn(T('Nee', 'No', 'Nein', 'Non'), () => say({ t: 'let', id: p.id, ok: false }), { cls: 'wide' })),
    p.id === r.coach ? btn(T('Geen coach meer', 'No coach any more', 'Kein Coach mehr', 'Plus de coach'), () => say({ t: 'coach', id: '' }), { cls: 'wide' })
      : btn(T(`Maak ${p.name} coach`, `Make ${p.name} the coach`, `${p.name} zum Coach machen`, `Nommer ${p.name} coach`),
      () => say({ t: 'coach', id: p.id }), { ic: 'target', cls: 'wide' }),
    r.host === net.you && !mine && p.on && btn(T(`Maak ${p.name} host`, `Make ${p.name} the host`, `${p.name} zum Host machen`, `Nommer ${p.name} hôte`),
      () => say({ t: 'host', id: p.id }), { cls: 'wide' }),
    !p.on ? [btn(T('Plek vrijgeven', 'Free the place', 'Platz freigeben', 'Libérer la place'), () => say({ t: 'free', id: p.id }), { ic: 'trash', cls: 'wide' }),
      h('p', { class: 'hint' }, T(`Komt ${p.name} terug, dan als nieuwe rijder.`, `If ${p.name} comes back, it is as a new rider.`,
        `Kommt ${p.name} zurück, dann als neuer Fahrer.`, `Si ${p.name} revient, ce sera comme nouveau cycliste.`))]
      : !mine && p.id !== r.host && !r.stands?.includes(net.you) && btn(T('Uit de groep zetten', 'Remove from the group',
        'Aus der Gruppe entfernen', 'Retirer du groupe'), out, { cls: 'wide danger' }),
  ];
}

// The room on lock: nobody new comes in; who was there comes back.
const openToggle = r => toggle(T('Open rit', 'Open ride', 'Offene Fahrt', 'Sortie ouverte'),
  T('Iedereen op deze server ziet de groep bij Meedoen, met de naam van de host en de route, en kan zonder code meedoen.',
    'Everyone on this server sees the group under Join in, with the host’s name and the route, and can join without a code.',
    'Alle auf diesem Server sehen die Gruppe bei Mitmachen, mit dem Namen des Hosts und der Strecke, und können ohne Code mitmachen.',
    'Tout le monde sur ce serveur voit le groupe sous Rejoindre, avec le nom de l’hôte et le parcours, et peut entrer sans code.'),
  !!r.open, v => net.send({ t: 'open', ok: v }));

export const lockToggle = r => toggle(T('Groep op slot', 'Lock the group', 'Gruppe sperren', 'Verrouiller le groupe'),
  T('Niemand nieuw komt erbij. Wie al meereed, kan terug.', 'Nobody new joins. Who rode along can come back.',
    'Niemand Neues kommt dazu. Wer schon mitgefahren ist, kann zurück.', 'Personne de nouveau n’entre. Ceux qui roulaient déjà peuvent revenir.'),
  r.locked, v => net.send({ t: v ? 'lock' : 'unlock' }));

// A phone died, and its rider goes on here: which of the riders who are
// away is it? why: 'full' or 'locked', or '' when my name is among them,
// before I am in: then closed, I come in as someone new. watch: the road is
// full, but there is room to watch or coach.
export function awaySheet(code, away, why, watch = false) {
  let picked = false;
  const pick = id => { picked = true; if (why) net.join(code, profile(), id); else net.ask(id); };
  const d = sheet(away.length ? T('Reed je al mee?', 'Were you riding already?', 'Bist du schon mitgefahren?', 'Tu roulais déjà avec nous ?')
    : T('De groep is vol', 'The group is full', 'Die Gruppe ist voll', 'Le groupe est complet'), (_, close) => [
    away.length > 0 && h('p', {}, why === 'full' ? T('De groep is vol. ', 'The group is full. ', 'Die Gruppe ist voll. ', 'Le groupe est complet. ')
      : why === 'locked' ? T('De groep is op slot. ', 'The group is locked. ', 'Die Gruppe ist gesperrt. ', 'Le groupe est verrouillé. ') : '',
      T('Reed je mee op een ander scherm, dat weg is? Kies je naam: dan rij je verder op je plek, als de host of coach ja zegt.',
        'Were you riding on another screen, which is gone? Pick your name: you ride on in your place, once the host or coach says yes.',
        'Bist du auf einem anderen Bildschirm mitgefahren, der jetzt weg ist? Wähle deinen Namen: Du fährst an deinem Platz weiter, wenn der Host oder Coach Ja sagt.',
        'Tu roulais sur un autre écran, qui a disparu ? Choisis ton nom : tu reprends ta place dès que l’hôte ou le coach dit oui.')),
    away.map(p => btn(p.name, () => { close(); pick(p.id); }, { cls: 'wide' })),
    watch && [h('p', {}, T('Op de weg is geen plek meer. Kijken of coachen kan nog: je zit in het gesprek, maar rijdt niet mee.',
      'There is no place left on the road. You can still watch or coach: you are in the call, but do not ride.',
      'Auf der Straße ist kein Platz mehr. Zusehen oder coachen geht noch: Du bist im Gespräch, fährst aber nicht mit.',
      'Il n’y a plus de place sur la route. Tu peux encore regarder ou coacher : tu es dans l’appel, mais tu ne roules pas.')),
      btn(T('Kijk mee, zonder fiets', 'Watch, without a bike', 'Zusehen, ohne Rad', 'Regarder, sans vélo'),
        () => { picked = true; close(); net.join(code, profile(), '', true); }, { ic: 'cam', cls: 'go wide' })],
    btn(why ? T('Nee', 'No', 'Nein', 'Non') : T('Nee, ik ben nieuw', 'No, I am new', 'Nein, ich bin neu', 'Non, je suis nouveau'), close, { cls: 'wide quiet' }),
  ]);
  d.addEventListener('close', () => { if (!picked && !why) net.ask(''); });
}

// Asked: until the host or coach says yes or no. Closed, I ask no more.
export function waitSheet(name) {
  const d = sheet(T('Even wachten', 'One moment', 'Einen Moment', 'Un instant'), (_, close) => [
    h('p', {}, T(`Je vraagt om de plek van ${name}. De host of coach ziet het en zegt ja of nee.`, `You ask for ${name}’s place. The host or coach sees it and says yes or no.`,
      `Du bittest um den Platz von ${name}. Der Host oder Coach sieht es und sagt Ja oder Nein.`,
      `Tu demandes la place de ${name}. L’hôte ou le coach le voit et dit oui ou non.`)),
    btn(T('Niet meer vragen', 'Stop asking', 'Nicht mehr fragen', 'Ne plus demander'), close, { cls: 'wide' }),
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
      note(T(`${p.ask} vraagt om de plek van ${p.name}. Tik op ${p.name} voor ja of nee.`, `${p.ask} asks for ${p.name}’s place. Tap ${p.name} for yes or no.`,
        `${p.ask} bittet um den Platz von ${p.name}. Tippe auf ${p.name} für Ja oder Nein.`,
        `${p.ask} demande la place de ${p.name}. Touche ${p.name} pour dire oui ou non.`),
        { ms: 8000 });
    }
    asked.set(p.id + p.ask, riding ? null : sheet(T('Verder op een ander scherm?', 'On another screen?',
      'Weiter auf einem anderen Bildschirm?', 'Sur un autre écran ?'), (_, close) => seatActs(r, p, close).slice(0, 1)));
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
  return T(`Volgende rit: ${fmt.date(t)}, ${fmt.clock(t)}`, `Next ride: ${fmt.date(t)}, ${fmt.clock(t)}`,
    `Nächste Fahrt: ${fmt.date(t)}, ${fmt.clock(t)}`, `Prochaine sortie : ${fmt.date(t)}, ${fmt.clock(t)}`);
};

// When the club rides, into one's own calendar, and for the host or coach to set.
function clubBoard(r, boss) {
  const w = r.when;
  return h('div', { class: 'board' },
    h('p', {}, h('b', {}, w ? nextText(w) : T('Nog geen vaste tijd', 'No fixed time yet', 'Noch keine feste Zeit', 'Pas encore d’heure fixe')), h('br'),
      h('small', {}, (w ? T(`Elke ${weekday(w.day)}, om ${clockOf(w.min)}. `, `Every ${weekday(w.day)}, at ${clockOf(w.min)}. `,
        `Jeden ${weekday(w.day)} um ${clockOf(w.min)}. `, `Chaque ${weekday(w.day)}, à ${clockOf(w.min)}. `) : '')
        + T('De groep blijft open, ook als iedereen weg is: met het plan, de route en de coach.',
          'The group stays open, also when everyone has gone: with its plan, route and coach.',
          'Die Gruppe bleibt offen, auch wenn alle weg sind: mit dem Plan, der Strecke und dem Coach.',
          'Le groupe reste ouvert, même quand tout le monde est parti : avec le plan, le parcours et le coach.'))),
    (w || boss) && h('div', { class: 'row' }, w && btn(T('In je agenda', 'To your calendar', 'In deinen Kalender', 'Dans ton agenda'),
      () => toCalendar(r), { ic: 'download' }),
      boss && btn(w ? T('Andere tijd', 'Other time', 'Andere Zeit', 'Autre heure') : T('Kies een vaste tijd', 'Pick a fixed time',
        'Feste Zeit wählen', 'Choisir une heure fixe'), () => whenSheet(r), { ic: 'edit' })));
}

const clockOf = min => fmt.clock(new Date(2026, 0, 4, 0, min));

// ---------- two groups, one coach ----------

// Riding along: the other group's coach sets the workout, route and start.
const followBoard = (r, boss) => h('div', { class: 'board' },
  h('p', {}, h('b', {}, T(`Jullie rijden mee met groep ${r.follows}`, `You ride along with group ${r.follows}`,
    `Ihr fahrt mit Gruppe ${r.follows} mit`, `Vous roulez avec le groupe ${r.follows}`)), h('br'),
    h('small', {}, T('Hun coach bepaalt de training, de route en de start, voor beide groepen. '
      + 'Jullie rijden op je eigen weg en in je eigen gesprek; ieders eigen niveau stel je hier in.',
    'Their coach sets the workout, the route and the start, for both groups. '
      + 'You ride on your own road and in your own call; each rider’s own level is set here.',
    'Ihr Coach bestimmt das Training, die Strecke und den Start, für beide Gruppen. Ihr fahrt auf eurer eigenen Straße und in eurem eigenen Gespräch; das eigene '
      + 'Niveau jedes Fahrers stellst du hier ein.',
    'Leur coach fixe l’entraînement, le parcours et le départ, pour les deux groupes. Vous roulez sur votre propre route et dans votre propre appel ; le niveau '
      + 'de chacun se règle ici.'))),
  boss && btn(T('Niet meer meerijden', 'Stop riding along', 'Nicht mehr mitfahren', 'Ne plus rouler avec eux'),
    () => net.send({ t: 'follow', code: '' }), { cls: 'wide' }));

// The button's name starts with what it shows, for who speaks to it.
const trailLet = t => (t.club ? T(`Laat los: ${t.club}`, `Let go: ${t.club}`, `Loslassen: ${t.club}`, `Lâcher : ${t.club}`)
  : T(`Laat los: de groep van ${t.host || '?'}`, `Let go: ${t.host || '?'}’s group`,
    `Loslassen: die Gruppe von ${t.host || '?'}`, `Lâcher : le groupe de ${t.host || '?'}`));
const trailText = t => (t.club
  ? T(`${t.club} rijdt mee op jullie training en klok, met ${t.riders} op de fiets.`,
    `${t.club} rides along on your workout and clock, with ${t.riders} on the bike.`,
    `${t.club} fährt nach eurem Training und eurer Uhr mit, mit ${t.riders} auf dem Rad.`,
    `${t.club} suit votre entraînement et votre horloge, avec ${t.riders} sur le vélo.`)
  : T(`De groep van ${t.host || '?'} rijdt mee op jullie training en klok, met ${t.riders} op de fiets.`,
    `${t.host || '?'}’s group rides along on your workout and clock, with ${t.riders} on the bike.`,
    `Die Gruppe von ${t.host || '?'} fährt nach eurem Training und eurer Uhr mit, mit ${t.riders} auf dem Rad.`,
    `Le groupe de ${t.host || '?'} suit votre entraînement et votre horloge, avec ${t.riders} sur le vélo.`));

// The code of the group whose coach leads both.
function followSheet() {
  sheet(T('Rij mee met een andere groep', 'Ride along with another group', 'Mit einer anderen Gruppe mitfahren', 'Rouler avec un autre groupe'), (_, close) => {
    const input = h('input', { class: 'code-in', maxlength: 24, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'ABCD',
      'aria-label': T('Code van de andere groep', 'Code of the other group', 'Code der anderen Gruppe', 'Code de l’autre groupe'),
      oninput: () => {
        const v = input.value.replace(/[^A-Za-z0-9-]/g, '');
        input.value = /^[A-Za-z]{0,4}$/.test(v) ? v.toUpperCase() : v.toLowerCase();
        input.classList.toggle('club', input.value.length > 4);
        go.disabled = !/^[A-Z]{4}$/.test(input.value) && !validClub(input.value);
      } });
    const go = h('button', { type: 'submit', class: 'btn go wide', disabled: true }, T('Rij mee', 'Ride along', 'Mitfahren', 'Rouler avec eux'));
    setTimeout(() => input.focus(), 50);
    return h('form', { class: 'col', onsubmit: e => { e.preventDefault(); net.send({ t: 'follow', code: input.value }); close(); } },
      h('p', {}, T('Typ de code van de groep die jullie meeneemt, of de naam van hun club. Hun coach bepaalt dan de training, de route en de start, '
        + 'voor beide groepen; jullie blijven op je eigen weg en in je eigen gesprek.',
      'Type the code of the group that takes you along, or their club’s name. Their coach then sets the workout, the route and the start, '
        + 'for both groups; you stay on your own road and in your own call.',
      'Gib den Code der Gruppe ein, die euch mitnimmt, oder den Namen ihres Clubs. Ihr Coach bestimmt dann das Training, die Strecke und den Start, für beide '
        + 'Gruppen; ihr bleibt auf eurer eigenen Straße und in eurem eigenen Gespräch.',
      'Saisis le code du groupe qui vous emmène, ou le nom de son club. Son coach fixe alors l’entraînement, le parcours et le départ, pour les deux groupes ; '
        + 'vous restez sur votre propre route et dans votre propre appel.')),
      input, go);
  });
}

// The room becomes the club's: a name that stays, and a link that always works.
function clubSheet(app) {
  sheet(T('Vaste clublink', 'Fixed club link', 'Fester Clublink', 'Lien de club fixe'), (_, close) => {
    const input = h('input', { class: 'text wide', maxlength: 24, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'wtc-de-waaier',
      'aria-label': T('Naam van de club', 'Name of the club', 'Name des Clubs', 'Nom du club'),
      oninput: () => { input.value = input.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); go.disabled = !validClub(input.value); } });
    const go = h('button', { type: 'submit', class: 'btn go wide', disabled: true }, T('Maak de link', 'Make the link', 'Link erstellen', 'Créer le lien'));
    setTimeout(() => input.focus(), 50);
    return h('form', { class: 'col', onsubmit: e => { e.preventDefault(); net.send({ t: 'club', code: input.value }); close(); } },
      h('p', {}, T('Geef jullie groep een naam van 6 tot 24 letters, cijfers of streepjes. De link blijft werken, elke week: '
        + 'de groep blijft open als iedereen weg is, met het plan, de route en de coach.',
      'Give your group a name of 6 to 24 letters, digits or dashes. The link keeps working, every week: '
        + 'the group stays open when everyone has gone, with its plan, route and coach.',
      'Gebt eurer Gruppe einen Namen aus 6 bis 24 Buchstaben, Ziffern oder Strichen. Der Link funktioniert jede Woche weiter: Die Gruppe bleibt offen, wenn alle weg '
        + 'sind, mit dem Plan, der Strecke und dem Coach.',
      'Donnez à votre groupe un nom de 6 à 24 lettres, chiffres ou tirets. Le lien continue de marcher, chaque semaine : le groupe reste ouvert quand tout le '
        + 'monde est parti, avec le plan, le parcours et le coach.')),
      named(T('Naam van de groep', 'Name of the group', 'Name der Gruppe', 'Nom du groupe'), info(T('De vaste link', 'The fixed link', 'Der feste Link', 'Le lien fixe'),
      // Does this server keep its clubs over a restart (CLUBS_FILE)?
      T(`De link werkt tot ${app.config.clubs ? '' : 'de server opnieuw opstart, of tot '}er acht weken niemand komt `
        + '(een week en een dag, zolang er nog niet gereden is). Moet hij altijd blijven? Vraag de beheerder van deze server hem vast te zetten.',
      `The link works until ${app.config.clubs ? '' : 'the server restarts, or until '}nobody comes for eight weeks (a week and a day, as long as nobody rode yet). `
        + 'Should it stay for good? Ask the admin of this server to make it fixed.',
      `Der Link funktioniert, bis ${app.config.clubs ? '' : 'der Server neu startet oder bis '}acht Wochen lang niemand kommt (eine Woche und einen Tag, solange noch `
        + 'niemand gefahren ist). Soll er für immer bleiben? Bitte den Betreiber dieses Servers, ihn festzusetzen.',
      `Le lien marche jusqu’à ce que ${app.config.clubs ? '' : 'le serveur redémarre, ou que '}personne ne vienne pendant huit semaines (une semaine et un jour, `
        + 'tant que personne n’a encore roulé). Il doit rester pour de bon ? Demande à l’administrateur de ce serveur de le fixer.'),
      T('Wie de link heeft, kan meedoen. Kies een naam die niet zomaar te raden is, of zet de groep op slot als iedereen er is.',
        'Whoever has the link can join. Pick a name that is not easy to guess, or lock the group once everyone is in.',
        'Wer den Link hat, kann mitmachen. Wähle einen Namen, der nicht leicht zu erraten ist, oder sperr die Gruppe, wenn alle da sind.',
        'Quiconque a le lien peut entrer. Choisis un nom difficile à deviner, ou verrouille le groupe une fois tout le monde là.'))),
      input, go);
  });
}

// The ride each week: a day and a time, in everyone's own time.
function whenSheet(r) {
  let w = r.when || { day: new Date().getDay(), min: 19 * 60 + 30 };
  sheet(T('Wanneer rijden jullie?', 'When do you ride?', 'Wann fahrt ihr?', 'Quand roulez-vous ?'), (draw, close) => [
    h('div', { class: 'field' }, h('b', {}, T('Dag', 'Day', 'Tag', 'Jour')),
      stepper(T('Dag', 'Day', 'Tag', 'Jour'), weekday(w.day), x => { w = { ...w, day: (w.day + x + 7) % 7 }; draw(); })),
    h('div', { class: 'field' }, h('b', {}, T('Tijd', 'Time', 'Uhrzeit', 'Heure')),
      stepper(T('Tijd', 'Time', 'Uhrzeit', 'Heure'), clockOf(w.min), x => { w = { ...w, min: (w.min + x * 15 + 1440) % 1440 }; draw(); })),
    h('p', { class: 'hint' }, T('Elke week. Iedereen ziet de volgende rit, en kan hem in zijn agenda zetten.',
      'Every week. Everyone sees the next ride, and can put it in their calendar.',
      'Jede Woche. Alle sehen die nächste Fahrt und können sie in ihren Kalender eintragen.',
      'Chaque semaine. Tout le monde voit la prochaine sortie, et peut la mettre dans son agenda.')),
    btn(T('Bewaar', 'Save', 'Speichern', 'Enregistrer'), () => { net.send({ t: 'when', when: w }); close(); }, { cls: 'go wide' }),
    r.when && btn(T('Geen vaste tijd', 'No fixed time', 'Keine feste Zeit', 'Pas d’heure fixe'),
      () => { net.send({ t: 'when', when: null }); close(); }, { cls: 'wide' }),
  ]);
}

// The ride each week into one's own calendar: a file made here; nothing is sent.
function toCalendar(r) {
  const url = HOME + linkOf(r.club);
  const text = ics({ name: r.club, url, when: r.when, title: T(`Fietsen met ${r.club}`, `Riding with ${r.club}`, `Radfahren mit ${r.club}`, `Rouler avec ${r.club}`),
    text: T('Samen op de hometrainer, met Indoor Tourist:', 'Together on the home trainer, with Indoor Tourist:',
      'Zusammen auf dem Rollentrainer, mit Indoor Tourist:', 'Ensemble sur home-trainer, avec Indoor Tourist :') });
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
  sheet(T('Telefoon als tweede scherm', 'Phone as a second screen', 'Handy als zweiter Bildschirm', 'Le téléphone comme second écran'), draw => {
    redraw = draw;
    const url = key && HOME + net.path() + '?mate=' + key;
    return [
      h('p', {}, T('Open deze link op je telefoon. Die toont je vermogen, doel, cadans en hartslag groot, en zet het gesprek op deze laptop aan en uit. '
        + 'Hij neemt geen plek in de groep in.',
      'Open this link on your phone. It shows your power, target, cadence and heart rate large, and switches the call on this laptop on and off. '
        + 'It takes no place in the group.',
      'Öffne diesen Link auf deinem Handy. Es zeigt deine Leistung, dein Ziel, Trittfrequenz und Puls groß und schaltet das Gespräch auf diesem Laptop an und aus. Es '
        + 'nimmt keinen Platz in der Gruppe ein.',
      'Ouvre ce lien sur ton téléphone. Il affiche en grand ta puissance, ta cible, ta cadence et ta fréquence cardiaque, et commande l’appel de cet ordinateur. '
        + 'Il ne prend pas de place dans le groupe.')),
      key ? h('p', { class: 'link-text' }, url) : h('p', { class: 'hint' }, T('Even wachten…', 'One moment…', 'Einen Moment…', 'Un instant…')),
      key && btn(T('Deel link', 'Share link', 'Link teilen', 'Partager le lien'),
        () => share(url, T('Mijn tweede scherm', 'My second screen', 'Mein zweiter Bildschirm', 'Mon second écran')), { ic: 'share', cls: 'go wide' }),
      h('p', { class: 'hint' }, T('Wie de link heeft, ziet je getallen en zet je microfoon en camera aan en uit: deel hem alleen met jezelf.',
        'Whoever has the link sees your numbers and switches your microphone and camera: share it only with yourself.',
        'Wer den Link hat, sieht deine Werte und schaltet dein Mikrofon und deine Kamera: Teile ihn nur mit dir selbst.',
        'Quiconque a le lien voit tes chiffres et commande ton micro et ta caméra : ne le partage qu’avec toi-même.')),
      key && h('div', { class: 'beside' }, btn(T('Nieuwe link', 'New link', 'Neuer Link', 'Nouveau lien'),
        () => { key = ''; draw(); net.send({ t: 'mate', new: true }); }, { cls: 'wide quiet' }),
        info(T('Hoe lang hij werkt', 'How long it works', 'Wie lange er funktioniert', 'Combien de temps il marche'),
          T('Een link werkt één keer: de telefoon die hem opent, blijft verbonden, en hier staat dan een nieuwe. Nieuwe link stopt die telefoon.',
        'A link works once: the phone that opens it stays connected, and a new one shows here. New link stops that phone.',
        'Ein Link funktioniert einmal: Das Handy, das ihn öffnet, bleibt verbunden, und hier steht dann ein neuer. Neuer Link trennt dieses Handy.',
        'Un lien marche une seule fois : le téléphone qui l’ouvre reste connecté, et un nouveau s’affiche ici. Nouveau lien déconnecte ce téléphone.'))),
    ];
  });
}

async function share(url, text = T('Fiets je mee?', 'Coming for a ride?', 'Fährst du mit?', 'Tu viens rouler ?')) {
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Indoor Tourist', text, url });
      return;
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); note(T('Link gekopieerd.', 'Link copied.', 'Link kopiert.', 'Lien copié.')); } catch { note(url, { ms: 8000 }); }
}
