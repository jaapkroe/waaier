// About the rider, and the devices.
import { sensors, supported } from '../ble/sensors.js';
import { dial } from '../dial.js';
import { LEVELS } from '../engine/workout.js';
import { changeMe } from '../main.js';
import { myFtp } from '../session.js';
import { me, store } from '../store.js';
import * as endurain from '../endurain.js';
import { connect, linked, unlink } from '../strava.js';
import { JERSEYS, T, btn, choice, fmt, h, lang, note, sheet, toggle } from '../ui.js';
import { detail3d } from '../view/world3d.js';

const LEVEL = () => ({ new: T('Net begonnen', 'Just started'), some: T('Af en toe', 'Now and then'), fit: T('Getraind', 'Trained'), race: T('Wedstrijd', 'Racing') });

// first: the three questions before the first ride; `then` goes on.
// riding: on the bike, only what matters there; workout: one is under way;
// world: the route has a 3D world.
export function profileSheet(app, { first = false, then, riding = false, workout = false, world = false } = {}) {
  sheet(first ? T('Eerst even over jou', 'First, about you') : T('Instellingen', 'Settings'), (draw, close) => {
    const set = patch => { changeMe(patch); draw(); };
    const name = h('input', { class: 'text', maxlength: 16, value: me.name, autocomplete: 'given-name', placeholder: T('Je naam', 'Your name'), 'aria-label': T('Je naam', 'Your name'), oninput: () => changeMe({ name: name.value.trim() }) });
    const number = (key, label, lo, hi, unit, o) => dial({ label, named: false, get: () => me[key], set: v => changeMe({ [key]: Math.round(v) }), lo, hi, show: v => [v + unit], ...o });
    const known = me.ftp > 0;
    const follows = h('div', { class: 'field tall' }, h('b', {}, T('In een training volgt de trainer', 'In a workout the trainer follows')),
      choice(T('In een training volgt de trainer', 'In a workout the trainer follows'), [[true, T('de training', 'the workout')], [false, T('de route', 'the route')]], me.erg, v => set({ erg: v })),
      h('p', { class: 'hint' }, me.erg ? T('Hij zet zelf je vermogen: je hoeft niet te schakelen. De helling bepaalt alleen je snelheid.', 'It sets your power itself: no shifting. The slope only sets your speed.')
        : T('Je voelt de helling, en trapt je doel zelf. Buiten een training volgt hij altijd de route.', 'You feel the slope, and ride your target yourself. Outside a workout it always follows the route.')));
    const steep = h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Hoe steil voelt een klim?', 'How steep does a climb feel?')), h('small', {}, T('Je snelheid blijft die van de echte helling', 'Your speed stays that of the real slope'))), number('steep', T('Helling', 'Slope'), 0, 100, '%', { step: 10, px: 14, get: () => Math.round(me.steep * 100), set: v => changeMe({ steep: Math.round(v) / 100 }) }));
    const beeps = toggle(T('Piepjes', 'Beeps'), T('Voor de laatste seconden van een stap', 'For the last seconds of a step'), store.get('sound') !== false, v => { store.set('sound', v); draw(); });
    const strength = h('div', { class: 'field tall' }, h('b', {}, T('Hoe sterk fiets je?', 'How strong a rider are you?')),
      choice(T('Niveau', 'Level'), [...LEVELS.map(([id]) => [id, LEVEL()[id]]), ['ftp', T('Ik weet mijn FTP', 'I know my FTP')]], known ? 'ftp' : me.level, v => set(v === 'ftp' ? { ftp: myFtp() } : { level: v, ftp: 0 })),
      known ? number('ftp', 'FTP', 50, 600, ' W', { step: 5 })
        : h('p', { class: 'hint' }, T(`Trainingen rekenen voor jou met ${myFtp()} W. Preciezer weten? Doe de FTP-test bij de trainingen.`, `Workouts use ${myFtp()} W for you. To know better, do the FTP test in the workouts.`)));
    const weight = h('div', { class: 'field' }, h('b', {}, T('Gewicht', 'Weight')), number('kg', T('Gewicht', 'Weight'), 35, 160, ' kg'));
    const maxhr = h('div', { class: 'field' }, h('b', {}, T('Maximale hartslag', 'Maximum heart rate')), number('maxhr', T('Maximale hartslag', 'Maximum heart rate'), 120, 230, ''));
    // The 3D world, its detail, and the meter of what drawing costs: on the
    // way where the route has a world (the meter always), and before a ride
    // for every route.
    const view = all => [
      (all || world) && toggle(T('3D-wereld (proef)', '3D world (trial)'), !all ? T('Getekend uit de echte omgeving. Vraagt meer van je telefoon.', 'Drawn from the real surroundings. Asks more of your phone.') : T('Op routes met een eigen wereld, getekend uit de echte omgeving. Vraagt meer van je telefoon.', 'On routes with a world of their own, drawn from the real surroundings. Asks more of your phone.'), store.get('world3d') === true, v => { store.set('world3d', v); draw(); app.refresh(); }),
      (all || world) && store.get('world3d') === true && h('div', { class: 'field tall' }, h('b', {}, T('Detail van de 3D-wereld', 'Detail of the 3D world')),
        choice(T('Detail van de 3D-wereld', 'Detail of the 3D world'), [[0, T('Laag', 'Low')], [1, T('Normaal', 'Normal')], [2, T('Hoog', 'High')]], detail3d(), v => { store.set('detail3d', v); draw(); app.refresh(); }),
        h('p', { class: 'hint' }, T('Hoger: ramen, deuren, terrasjes, lantaarns en meer bomen, verder weg. Kost meer rekenwerk.', 'Higher: windows, doors, terraces, lamps and more trees, further off. Costs more computing.'))),
      toggle(T('Meter', 'Meter'), T('Meet wat het tekenen kost: beelden per seconde, rekentijd, driehoeken, hoe lang het bouwen duurde. Tik erop voor scherper of grover.', 'Measures what drawing costs: frames a second, computing time, triangles, how long building took. Tap it for sharper or coarser.'), store.get('meter') === true, v => { store.set('meter', v); draw(); app.refresh(); }),
    ];
    // On the bike: it all counts from the next second.
    if (riding) return [
      strength, weight, maxhr,
      workout && h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Mijn niveau vandaag', 'My level today')), h('small', {}, T('Alleen voor jou; de anderen merken er niets van', 'Only for you; the others are not affected'))), number('effort', T('Mijn niveau vandaag', 'My level today'), 50, 130, '%', { step: 5, px: 14, get: () => Math.round(me.effort * 100), set: v => changeMe({ effort: Math.round(v / 5) * 0.05 }) })),
      h('h3', {}, T('De trainer', 'The trainer')), follows, steep, beeps,
      h('h3', {}, T('Beeld', 'View')), view(false),
    ];
    return [
      h('label', { class: 'field' }, h('b', {}, T('Naam', 'Name')), name),
      weight, strength,
      first ? btn(T('Verder', 'Continue'), () => { if (!me.name) { name.focus(); note(T('Vul je naam in, dan herkennen de anderen je.', 'Fill in your name so the others know you.')); return; } close(); then(); }, { cls: 'go wide' }) : [
        maxhr,
        h('div', { class: 'field tall' }, h('b', {}, T('Je trui', 'Your jersey')), h('div', { class: 'jerseys', role: 'radiogroup', 'aria-label': T('Je trui', 'Your jersey') }, JERSEYS.map((c, i) =>
          h('button', { type: 'button', role: 'radio', 'aria-checked': String(me.color === i), 'aria-label': T(`Kleur ${i + 1}`, `Colour ${i + 1}`), style: { '--c': c }, onclick: () => set({ color: i }) })))),
        h('h3', {}, T('Tijdens het rijden', 'While riding')),
        follows, steep, beeps,
        h('h3', {}, T('Beeld', 'View')), view(true),
        h('p', { class: 'hint' }, T('Dit alles ook onderweg: tik op je eigen naam, of, als je alleen rijdt, op de knop rechtsboven.', 'All this on the way too: tap your own name, or, riding alone, the button top right.')),
        app.config.google && h('div', { class: 'field tall' }, h('b', {}, T('Straatbeeld', 'Street view')), choice(T('Straatbeeld', 'Street view'), [['free', T('Open foto’s', 'Open photos')], ['google', 'Google']], me.street, v => set({ street: v })),
          h('p', { class: 'hint' }, T('Google heeft bijna elke weg. Het ziet dan wel waar je rijdt.', 'Google has nearly every road, and then sees where you ride.'))),
        app.config.strava && h('div', { class: 'field' }, h('b', {}, 'Strava'), linked() ? btn(T('Ontkoppelen', 'Disconnect'), () => { unlink(); draw(); }) : btn(T('Koppelen', 'Connect'), connect)),
        app.config.endurain && h('div', { class: 'field' }, h('b', {}, 'Endurain'), endurain.linked() ? btn(T('Ontkoppelen', 'Disconnect'), () => { endurain.unlink(); draw(); }, { 'aria-label': T('Endurain ontkoppelen', 'Disconnect Endurain') }) : btn(T('Koppelen', 'Connect'), () => endurainSheet(app, draw), { 'aria-label': T('Endurain koppelen', 'Connect Endurain') })),
        h('div', { class: 'field' }, h('b', {}, T('Taal', 'Language')), choice(T('Taal', 'Language'), [['nl', 'Nederlands'], ['en', 'English']], lang(), v => { store.set('lang', v); location.reload(); })),
        h('p', { class: 'hint' }, T('Je gegevens en ritten staan alleen op dit apparaat. Je groep ziet je naam, vermogen, FTP en hartslag.', 'Your details and rides are only on this device. Your group sees your name, power, FTP and heart rate.')),
      ],
    ];
  });
}

// The rider pastes an API key made in their own Endurain. done() after it worked.
export function endurainSheet(app, done) {
  const base = app.config.endurain;
  sheet(T('Endurain koppelen', 'Connect Endurain'), (draw, close) => {
    const key = h('input', { class: 'text wide', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: 'endurain_…', 'aria-label': T('API-sleutel', 'API key') });
    const why = h('p', { class: 'hint', role: 'status' });
    const go = async () => {
      const k = endurain.tidy(key.value);
      if (!endurain.looksRight(k)) { why.textContent = T('Dit lijkt geen Endurain-sleutel. Die begint met endurain_ en is 52 tekens lang.', 'This does not look like an Endurain key. It starts with endurain_ and is 52 characters long.'); key.focus(); return; }
      why.textContent = T('Even kijken bij Endurain…', 'Checking with Endurain…');
      const r = await endurain.link(k);
      if (r === 'ok') { close(); note(T('Endurain is gekoppeld.', 'Endurain is connected.')); done?.(); return; }
      why.textContent = r === 'key' ? T('Endurain kent deze sleutel niet. Is hij verlopen of ingetrokken? Maak dan een nieuwe.', 'Endurain does not know this key. Has it expired or been revoked? Then make a new one.')
        : T('Endurain is nu niet bereikbaar. Probeer het straks nog eens.', 'Endurain cannot be reached now. Try again later.');
    };
    key.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return [
      h('ol', { class: 'how' },
        h('li', {}, T('Open ', 'Open '), h('a', { href: base + '/settings/security', target: '_blank', rel: 'noopener' }, T('Beveiliging in je Endurain', 'Security in your Endurain')), '.'),
        h('li', {}, T('Kies Sessies en toegang, en dan ‘API-sleutel aanmaken’.', 'Choose Sessions & access, then ‘Create API key’.')),
        h('li', {}, T('Zet bij Machtigingen alleen ', 'Under Permissions, turn on only '), h('b', {}, T('Activiteitsbestanden uploaden', 'Upload activity files')), T(' aan. Dan kan Waaier ritten toevoegen, en verder niets.', '. Then Waaier can add rides, and nothing else.')),
        h('li', {}, T('Kopieer de sleutel en plak hem hier.', 'Copy the key and paste it here.'))),
      h('label', { class: 'field tall' }, h('b', {}, T('API-sleutel', 'API key')), key),
      why,
      btn(T('Koppel Endurain', 'Connect Endurain'), go, { cls: 'go wide' }),
      h('p', { class: 'hint' }, T('De sleutel blijft op dit apparaat. Waaier geeft hem alleen mee als je een rit verstuurt.', 'The key stays on this device. Waaier only passes it along when you send a ride.')),
    ];
  });
}

const KINDS = () => [
  ['trainer', T('Trainer', 'Trainer'), T('Tacx, Wahoo, Elite en andere met Bluetooth', 'Tacx, Wahoo, Elite and others with Bluetooth')],
  ['hr', T('Hartslag', 'Heart rate'), T('Borstband, of een horloge dat zijn hartslag uitzendt', 'Chest strap, or a watch that broadcasts')],
  ['cadence', T('Trapfrequentie', 'Cadence'), T('Alleen nodig als je trainer die niet meet', 'Only if your trainer does not measure it')],
];

// What the devices did, to send along when something does not work.
async function copyLog() {
  const text = [navigator.userAgent, ...sensors.log].join('\n');
  try { await navigator.clipboard.writeText(text); note(T('Gekopieerd.', 'Copied.')); } catch { sheet(T('Logboek', 'Log'), () => h('pre', { class: 'log' }, text)); }
}

// Why there is no Bluetooth here, and where there is. Every browser on an
// iPhone is Safari inside; the app (docs/ios.md) brings Bluetooth, and its
// user agent ends in Waaier/<version>. A web app on the home screen has the
// same icon as the app, and no Bluetooth either.
function noBluetooth(app) {
  const ua = navigator.userAgent;
  const box = (text, link) => h('div', { class: 'board alert' }, h('p', {}, text),
    link && app.config?.ios && h('a', { class: 'btn go', href: app.config.ios, target: '_blank', rel: 'noopener' }, T('Waaier-app via TestFlight', 'Waaier app via TestFlight')));
  if (/ Waaier\//.test(ua)) return box(T('De Waaier-app kon Bluetooth niet klaarzetten. Sluit de app helemaal af (omhoog vegen) en open hem opnieuw. Helpt dat niet, laat het weten.', 'The Waaier app could not set up Bluetooth. Close the app fully (swipe it up) and open it again. If that does not help, let us know.'));
  if (!(/iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1))) return box(T('Deze browser kan geen trainer verbinden. Gebruik Chrome of Edge.', 'This browser cannot connect a trainer. Use Chrome or Edge.'));
  if (navigator.standalone) return box(T('Dit is Waaier als webapp op je beginscherm, en die kan geen trainer verbinden. De Waaier-app uit TestFlight kan dat wel: open die vanuit TestFlight. Ze hebben hetzelfde pictogram, dus verwijder deze webapp gerust.', 'This is Waaier as a web app on your home screen, which cannot connect a trainer. The Waaier app from TestFlight can: open it from TestFlight. They share the icon, so feel free to remove this web app.'), true);
  return box(T('Safari kan geen trainer verbinden. Meekijken, bellen en coachen kan wel. Zelf fietsen kan met de Waaier-app voor iPhone en iPad, of met Chrome op Android of een computer.', 'Safari cannot connect a trainer. Watching, calling and coaching do work. To ride, use the Waaier app for iPhone and iPad, or Chrome on Android or a computer.'), true);
}

export function sensorSheet(app) {
  let redraw;
  const d = sheet(T('Trainer en sensoren', 'Trainer and sensors'), draw => {
    redraw = draw;
    const pair = async (kind, all) => {
      try { await sensors.pair(kind, { all }); } catch (e) {
        note(T('Bluetooth werkt niet. Staat het aan, en mag de browser het gebruiken?', 'Bluetooth does not work. Is it on, and may the browser use it?') + ` (${e.name})`, { ms: 6000, kind: 'bad' });
      }
    };
    return [
      !supported() && noBluetooth(app),
      supported() && KINDS().map(([kind, name, hint]) => {
        const s = sensors.slots[kind];
        const state = s && { connecting: T('Verbinden…', 'Connecting…'), on: kind === 'trainer' && !s.control ? T('Verbonden, zonder weerstand te regelen', 'Connected, resistance not controlled') : T('Verbonden', 'Connected'), lost: T('Geen verbinding, we proberen het steeds opnieuw. Trap even, dan wordt hij wakker.', 'No connection, we keep trying. Pedal to wake it up.') }[s.state];
        return h('div', { class: 'field' }, h('i', { class: 'lamp ' + (s?.state || '') }), h('span', { class: 'grow' }, h('b', {}, s ? s.name : name), h('small', {}, state || hint)),
          s ? btn(T('Loskoppelen', 'Disconnect'), () => sensors.forget(kind)) : btn(T('Verbinden', 'Connect'), () => pair(kind), { cls: kind === 'trainer' ? 'go' : '' }));
      }),
      supported() && h('p', { class: 'hint' }, T('Dit gaat via Bluetooth, niet via ANT+. Een trainer praat met één app tegelijk: sluit Zwift en Tacx Training ook op je andere apparaten.', 'This uses Bluetooth, not ANT+. A trainer talks to one app at a time: close Zwift and Tacx Training on your other devices too.')),
      supported() && !sensors.slots.trainer && btn(T('Trainer niet in de lijst? Toon alles', 'Trainer not listed? Show all'), () => pair('trainer', true), { cls: 'wide' }),
      toggle(T('Proeftrainer', 'Demo trainer'), T('Rondkijken zonder fiets: de app trapt voor je', 'Look around without a bike: the app pedals for you'), !!sensors.demo, v => (v ? sensors.startDemo({ ftp: myFtp(), maxhr: me.maxhr }) : sensors.stopDemo())),
      sensors.log.length > 0 && btn(T('Kopieer logboek', 'Copy log'), copyLog, { cls: 'wide' }),
    ];
  });
  const off = sensors.watch(() => redraw());
  d.addEventListener('close', off);
}
