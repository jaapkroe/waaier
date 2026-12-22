// About the rider, and the devices.
import { sensors, supported } from '../ble/sensors.js';
import { dial } from '../dial.js';
import { LEVELS, fits } from '../engine/workout.js';
import { changeMe } from '../main.js';
import { myFtp, myMaxHr, myName } from '../session.js';
import { me, store } from '../store.js';
import { JERSEYS, T, btn, choice, fill, h, note, sheet, toggle } from '../ui.js';
import { HAIRS, SKINS, lookOf } from '../view/rider3d.js';
import { worldOf } from '../view/world3d.js';
import { APP } from '../where.js';
import { ask } from '../words.js';
import { withWay } from './coach.js';
import { appSheet, helpSheet, testflight } from './help.js';
import { soloPlan } from './lobby.js';
import { mayPhoto, viewField } from './picture.js';
import { soundFields } from './sounds.js';

// How a rider who does not know their FTP rides now: in plain words, and
// what that means.
const LEVEL = () => ({
  new: [T('Net begonnen', 'Just started'), T('Ik fiets weinig, of pas sinds kort', 'I ride little, or only since lately')],
  some: [T('Af en toe', 'Now and then'), T('Een rondje van een uur gaat prima', 'An hour’s ride is fine')],
  fit: [T('Getraind', 'Trained'), T('Ik train een paar keer per week', 'I train a few times a week')],
  race: [T('Wedstrijd', 'Racing'), T('Ik rijd wedstrijden of train met een plan', 'I race, or train with a plan')],
});
// The hair, in the order of view/rider3d.js's HAIRS.
const HAIR = () => [T('Zwart', 'Black'), T('Donkerbruin', 'Dark brown'), T('Bruin', 'Brown'), T('Lichtbruin', 'Light brown'),
  T('Donkerblond', 'Dark blond'), T('Blond', 'Blond'), T('Rood', 'Red'), T('Grijs', 'Grey')];

// The settings: one sheet, the same before the ride and on the way, where it
// all counts from the next second. Left out on the way is only what cannot
// be chosen then: the level, as it would set the FTP, and so every target,
// back to a guess in the middle of a workout; and a picture or a map this
// route does not have.
// first: the questions before the first ride, once; `then` goes on.
export function profileSheet(app, { first = false, then } = {}) {
  const s = app.session;
  // What this ride's route has: a 3D world, street photos, a place on the map.
  const world = !s || !!worldOf(s.plan?.route, s.route), street = !s || mayPhoto(app, s);
  const onMap = !s || !!s.route?.lat;
  // Only the devices follow the devices: a dial in use stays as it is.
  const kit = h('div', { class: 'kit' });
  // Who knows their FTP, the first time: until it is typed it is the guess
  // still, said so, not their own.
  let own = me.ftp > 0;
  // In tabs: the rider, their body, the riding, the picture, and the screen
  // over it. First the rider; on the way the screen.
  let tab = s ? 'screen' : 'rider';
  const d = sheet(first ? T('Eerst even over jou', 'First, about you') : T('Instellingen', 'Settings'), (draw, close) => {
    const set = patch => { changeMe(patch); draw(); };
    const name = h('input', { class: 'text', maxlength: 16, value: me.name, autocomplete: 'given-name', placeholder: T('Je naam', 'Your name'),
      'aria-label': T('Je naam', 'Your name'), oninput: () => changeMe({ name: name.value.trim() }),
      // A new name may give the rider another look: shown once it is typed.
      onchange: () => { if (!first) draw(); } });
    const number = (key, label, lo, hi, unit, o) => dial({ label, named: false, get: () => me[key], set: v => changeMe({ [key]: Math.round(v) }),
      lo, hi, show: v => [v + unit], ...o });
    const field = (label, hint, ...kids) => h('div', { class: 'field' }, h('span', {}, h('b', {}, label), hint && h('small', {}, hint)), ...kids);
    const guessed = T('geschat', 'estimated');
    const unset = v => (v ? [String(v)] : [T('niet ingevuld', 'not set')]);
    const follows = h('div', { class: 'field tall' }, h('b', {}, T('In een training volgt de trainer', 'In a workout the trainer follows'), ask('erg')),
      choice(T('In een training volgt de trainer', 'In a workout the trainer follows'),
        [[true, T('de training', 'the workout')], [false, T('de route', 'the route')]], me.erg, v => set({ erg: v })),
      h('p', { class: 'hint' }, sensors.ready && !sensors.controls
        ? T('Je trainer regelt zelf geen weerstand, dus hij volgt geen van beide: je schakelt zelf.',
        'Your trainer controls no resistance itself, so it follows neither: you shift yourself.')
        : me.erg ? T('Hij zet zelf je vermogen: je hoeft niet te schakelen. De helling bepaalt alleen je snelheid.',
          'It sets your power itself: no shifting. The slope only sets your speed.')
        : T('Je voelt de helling, en trapt je doel zelf. Buiten een training volgt hij altijd de route.',
          'You feel the slope, and ride your target yourself. Outside a workout it always follows the route.')));
    const steep = h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Hoe steil voelt een klim?', 'How steep does a climb feel?')),
      h('small', {}, T('Op 100% voel je de echte helling, op 50% voelt 8% als 4%. Je snelheid volgt altijd de echte weg.',
        'At 100% you feel the real slope, at 50% 8% feels like 4%. Your speed always follows the real road.'))),
      number('steep', T('Helling', 'Slope'), 0, 100, '%', { step: 10, px: 14, get: () => Math.round(me.steep * 100),
      set: v => changeMe({ steep: Math.round(v) / 100 }) }));
    // Virtual gears, off unless chosen: off, the gear is neutral at once.
    const gears = toggle(T('Virtuele versnellingen', 'Virtual gears'),
      T('Voor een trainer met één tandwiel (zoals een Zwift Cog), of om op het scherm te schakelen. De versnellingen van je fiets werken altijd.',
        'For a trainer with one cog (such as a Zwift Cog), or to shift on the screen. Your bike’s own gears always work.'), store.get('gears') === true,
      v => { store.set('gears', v); if (!v && app.session) app.session.gear = 0; draw(); app.refresh(); });
    // Big numbers on the bike, for eyes that want them.
    const bigs = toggle(T('Grote cijfers', 'Big numbers'), T('Vermogen, hartslag, snelheid en tijd groter, met minder beeld.',
      'Power, heart rate, speed and time larger, with less picture.'), store.get('big') === true,
      v => { store.set('big', v); draw(); app.refresh(); });
    // The FTP, one number. Until it is set, a guess from the level and the
    // weight, said so, and it follows the weight. Set, the hint says so too.
    const ftpDial = number('ftp', 'FTP', 50, 600, ' W', { step: 5, get: myFtp, show: v => [v + ' W', !me.ftp && guessed],
      set: v => { const was = me.ftp; changeMe({ ftp: Math.round(v) }); if (!was) draw(); else fit(); } });
    const ftp = field(['FTP', ask('ftp')], me.ftp ? T('Wat je een uur lang volhoudt', 'What you can hold for an hour')
      : T('Geschat uit je niveau en gewicht. Weet je hem? Typ hem. Of doe de FTP-test bij Trainingen.',
      'Estimated from your level and weight. Know it? Type it. Or do the FTP test in Workouts.'), ftpDial);
    // The guess, in plain words, and that it may stay as it is.
    const est = h('span');
    const guess = h('p', { class: 'hint', 'aria-live': 'polite' }, est, ask('ftp'));
    const say = () => {
      est.textContent = T(`Dan schatten we je FTP op ${myFtp()} W: het vermogen dat je een uur lang volhoudt. Trainingen rekenen ermee. `,
        `Then we estimate your FTP at ${myFtp()} W: the power you can hold for an hour. Workouts use it. `)
        + T('Laat hem gerust zo: rij je eens 20 minuten flink door, dan zegt Waaier het als hij hoger is.',
          'Feel free to leave it: ride hard for 20 minutes once, and Waaier says so when it is higher.');
    };
    say();
    // The weight, and the age below it, stay here: a group hears neither
    // (profile), and of what comes from them a guess of the FTP to 25 W and
    // none of the heart rate; what goes where says so.
    const weight = field(T('Gewicht', 'Weight'), T('Blijft op je toestel: een groep hoort hem niet.', 'Stays on your device: a group does not hear it.'),
    number('kg', T('Gewicht', 'Weight'), 35, 160, ' kg', { set: v => { changeMe({ kg: Math.round(v) }); ftpDial.update(); say(); } }));
    // The heart: a maximum of one's own, or a guess from the age. The
    // threshold heart rate, for who knows it, for ceilings and zones.
    const hrDial = number('maxhr', T('Maximale hartslag', 'Maximum heart rate'), 120, 230, '',
      { get: myMaxHr, show: v => [String(v), !me.maxhr && guessed],
      set: v => { const was = me.maxhr; changeMe({ maxhr: Math.round(v) }); if (!was) draw(); } });
    const maxhr = field([T('Maximale hartslag', 'Maximum heart rate'), ask('heart')],
      !me.maxhr && T('Weet je hem? Typ hem. Anders schatten we hem uit je leeftijd.', 'Know it? Type it. Otherwise we estimate it from your age.'),
      hrDial);
    const age = field(T('Leeftijd', 'Age'), T('Voor de schatting van je maximale hartslag. Die blijft op je toestel: een groep hoort hem niet.',
      'To estimate your maximum heart rate. That stays on your device: a group does not hear it.'),
      number('age', T('Leeftijd', 'Age'), 12, 99, '', { free: 40, show: unset, set: v => { changeMe({ age: Math.round(v) }); hrDial.update(); } }));
    const lthr = h('div', { class: 'field tall' }, h('span', {}, h('b', {}, T('Drempelhartslag', 'Threshold heart rate'), ask('lthr')), h('small', {},
      T('Je hartslag als je een uur zo hard rijdt als je kunt, meestal rond 90% van je maximum. Hoeft niet: met je eigen getal kloppen je hartslagzones beter.',
        'Your heart rate riding as hard as you can for an hour, usually around 90% of your maximum. Optional: with your own number your heart rate zones fit better.'))),
      number('lthr', T('Drempelhartslag', 'Threshold heart rate'), 100, 220, '', { free: Math.round(0.9 * myMaxHr()), show: unset }));
    // How strong, as one plain choice: picked, the FTP is guessed from it
    // again, and the best minute of a test goes with the FTP it gave.
    const level = h('div', { class: 'field tall' }, h('span', {}, h('b', {}, T('Niveau', 'Level')),
      me.ftp > 0 && h('small', {}, T('Kies er een, dan schatten we je FTP weer', 'Pick one to have your FTP estimated again'))),
      choice(T('Niveau', 'Level'), LEVELS.map(([id]) => [id, LEVEL()[id][0]]), me.ftp ? '' : me.level, v => set({ level: v, ftp: 0, map: 0 })));
    // The best minute of a ramp test, kept with its FTP: work above FTP leans
    // on it, while the two fit.
    const fitted = h('small', { 'aria-live': 'polite' });
    const fit = () => {
      fitted.textContent = !me.map ? '' : fits(myFtp(), me.map)
        ? T('Uit de FTP-test. Stappen boven je FTP rekenen ermee.', 'From the FTP test. Steps above your FTP use it.')
        : T('Past niet bij je FTP, dus telt nu niet mee. Doe de test nog eens.', 'It does not fit your FTP, so it does not count now. Do the test again.');
    };
    fit();
    const map = me.map > 0 && h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Beste minuut', 'Best minute')), fitted),
      number('map', T('Beste minuut', 'Best minute'), 100, 1500, ' W',
      { step: 5, free: 1, show: v => (v ? [v + ' W'] : unset(v)), set: v => { changeMe({ map: Math.round(v) }); fit(); } }));
    const named = h('label', { class: 'field' }, h('b', {}, T('Naam', 'Name')), name);
    // The first time only: how you ride now, in plain words, or your own FTP;
    // the heart; and how the road should feel. It does not come back.
    if (first) {
      const alone = soloPlan();
      return [
        h('p', {}, T('Een paar vragen, zodat trainingen en je snelheid bij je passen. Alles kun je later veranderen bij Instellingen.',
          'A few questions, so that workouts and your speed suit you. You can change it all later in Settings.')),
        named, weight,
        h('div', { class: 'field tall' }, h('b', {}, T('Hoe fiets je nu?', 'How do you ride now?')),
          choice(T('Hoe fiets je nu?', 'How do you ride now?'),
            [...LEVELS.map(([id]) => [id, ...LEVEL()[id]]), ['own', T('Ik weet mijn FTP', 'I know my FTP'),
            T('Uit een test of een andere app', 'From a test or another app')]], own ? 'own' : me.level,
            v => { own = v === 'own'; if (own) draw(); else set({ level: v, ftp: 0 }); }),
          own ? ftp : guess),
        age, maxhr,
        h('h3', {}, T('Op de fiets', 'On the bike')),
        steep,
        toggle(T('FTP %-niveau als je alleen rijdt', 'FTP % level when you ride alone'),
          T('Aan: je snelheid volgt hoe hard je rijdt voor je eigen FTP. Uit: je gewicht telt, zoals buiten.',
            'On: your speed follows how hard you ride for your own FTP. Off: your weight counts, as outside.'),
          alone.plan.even, v => { store.set('solo', { ...alone, plan: withWay(alone.plan, v ? 'even' : 'off') }); draw(); }, ask('even')),
        btn(T('Verder', 'Continue'), () => {
          if (!me.name) {
            name.focus();
            note(T('Vul je naam in, dan herkennen de anderen je.', 'Fill in your name so the others know you.'));
            return;
          }
          close();
          then();
        }, { cls: 'go wide' }),
      ];
    }
    // A colour to pick of several, as a row of rounds: which is i, its name named(i).
    const swatches = (label, hint, colours, named, i, pick, cls = 'jerseys') => h('div', { class: 'field tall' }, h('span', {}, h('b', {}, label),
      hint && h('small', {}, hint)), h('div', { class: cls, role: 'radiogroup', 'aria-label': label }, colours.map((c, k) =>
      h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === k), 'aria-label': named(k), style: { '--c': c }, onclick: () => pick(k) }))));
    // How the 3D world draws me, for me and the others: as I chose, else as my name has it.
    const look = lookOf(myName(), JERSEYS[me.color], me);
    const rider = [
      named,
      swatches(T('Je trui', 'Your jersey'), '', JERSEYS, k => T(`Kleur ${k + 1}`, `Colour ${k + 1}`), me.color, k => set({ color: k })),
      h('div', { class: 'field tall' }, h('span', {}, h('b', {}, T('Je renner', 'Your rider')),
        h('small', {}, T('Zo zien jij en de anderen je in de 3D-wereld.', 'This is how you and the others see you in the 3D world.'))),
        choice(T('Je renner', 'Your rider'), [[false, T('Man', 'Man')], [true, T('Vrouw', 'Woman')]], !!me.woman, v => set({ woman: v }))),
      swatches(T('Huid', 'Skin'), '', SKINS, k => T(`Huid ${k + 1}`, `Skin ${k + 1}`), look.skin - 1,
        k => set({ skin: k + 1 }), 'jerseys tones'),
      swatches(T('Haar', 'Hair'), '', HAIRS, k => HAIR()[k], look.hair - 1, k => set({ hair: k + 1 }), 'jerseys tones'),
    ];
    // What lies over the picture: the size of the numbers, a small map in a
    // corner, and the meter of what drawing costs.
    const over = [
      bigs,
      onMap && toggle(T('Kaart in de hoek', 'Map in the corner'),
        T('Waar je rijdt, met de route en de anderen; het noorden boven', 'Where you ride, with the route and the others; north up'),
        store.get('corner') === true, v => { store.set('corner', v); draw(); app.refresh(); }),
      toggle(T('Resourcemeter', 'Resource meter'), T('Beelden per seconde en rekentijd', 'Frames a second and computing time'),
        store.get('resources') === true, v => { store.set('resources', v); draw(); app.refresh(); }),
    ];
    return [
      h('div', { class: 'tabs' }, choice(T('Instellingen', 'Settings'), [['rider', T('Renner', 'Rider')], ['body', T('Vorm', 'Fitness')], ['ride', T('Rijden', 'Riding')],
        ['view', T('Beeld', 'View')], ['screen', T('Scherm', 'Screen')]], tab, v => { tab = v; draw(); })),
      tab === 'rider' && rider,
      tab === 'body' && [weight, ftp, !s && level, map, h('h3', {}, T('Hartslag', 'Heart rate')), maxhr, age, lthr],
      // The devices first: one that dropped out is connected again, or swapped, here.
      tab === 'ride' && [h('h3', {}, T('Trainer en sensoren', 'Trainer and sensors')), fill(kit, kitOf(app)),
        h('h3', {}, T('De trainer', 'The trainer')), follows, steep, gears, soundFields(draw)],
      tab === 'view' && ((world || street) ? viewField(app, draw, { world, street })
        : h('p', {}, T('Deze route heeft geen 3D-wereld en geen foto’s: je ziet de getekende weg.', 'This route has no 3D world and no photos: you see the drawn road.'))),
      tab === 'screen' && over,
    ];
  });
  d.addEventListener('close', sensors.watch(() => { if (kit.isConnected) fill(kit, kitOf(app)); }));
  // In tabs, as tall as the screen allows: the tabs stay where they are from one to the next.
  if (!first) d.classList.add('tabbed');
  return d;
}

// The devices in the settings; without Bluetooth here, the way to the sheet that says why.
const kitOf = app => (supported() ? devices() : btn(T('Trainer verbinden', 'Connect your trainer'), app.sensors, { cls: 'wide' }));

export const KINDS = () => [
  ['trainer', T('Trainer', 'Trainer'), T('Tacx, Wahoo, Elite en andere met Bluetooth', 'Tacx, Wahoo, Elite and others with Bluetooth')],
  ['hr', T('Hartslag', 'Heart rate'), T('Borstband, of een horloge dat zijn hartslag uitzendt', 'Chest strap, or a watch that broadcasts')],
  ['cadence', T('Trapfrequentie', 'Cadence'), T('Alleen nodig als je trainer die niet meet', 'Only if your trainer does not measure it')],
  ['meter', T('Vermogensmeter', 'Power meter'), T('Pedalen of crank. Zijn watts tellen; een slimme trainer volgt ze',
    'Pedals or crank. Its watts count; a smart trainer follows them')],
];

// What the devices did, to send along when something does not work.
async function copyLog() {
  const text = [navigator.userAgent, ...sensors.log].join('\n');
  try { await navigator.clipboard.writeText(text); note(T('Gekopieerd.', 'Copied.')); } catch { sheet(T('Logboek', 'Log'), () => h('pre', { class: 'log' }, text)); }
}

// Why there is no Bluetooth here, and where there is. Every browser on an
// iPhone is Safari inside; the app (docs/apps.md) brings Bluetooth, and its
// user agent ends in Waaier/<version>, on Android too. A web app on the home screen has the
// same icon as the app, and no Bluetooth either. Elsewhere: Firefox has none;
// Chrome on Linux has it behind a switch; a laptop may have no Bluetooth LE,
// or the browser may not use it. why: sensors.none, or 'api' when the
// browser has no Web Bluetooth.
const FLAG = 'chrome://flags/#enable-experimental-web-platform-features';
function noBluetooth(app, why) {
  const ua = navigator.userAgent;
  const box = (text, ...more) => h('div', { class: 'board alert' }, h('p', {}, text), ...more);
  const rest = T(' Meedoen met een groep, bellen en coachen kan hier wel.', ' Joining a group, calling and coaching do work here.');
  const allow = T('Sta het toe bij de site-instellingen (het slotje voor het adres), of in de instellingen van je systeem.',
    'Allow it in the site settings (the lock before the address), or in your system’s settings.');
  const dongle = T('Op een laptop of pc: Windows 10 of nieuwer, met een Bluetooth-dongle van 4.0 of nieuwer (een tientje), werkt wel. ',
    'On a laptop or PC: Windows 10 or newer, with a Bluetooth dongle of 4.0 or newer (about ten euros), does work. ')
    + T('Een trainer met alleen ANT+ kan niet: een browser kent geen ANT+.', 'A trainer with only ANT+ cannot: a browser knows no ANT+.');
  if (why === 'radio') {
    return box(T('Dit apparaat heeft geen Bluetooth LE, dus geen trainer.', 'This device has no Bluetooth LE, so no trainer.') + rest,
      h('p', {}, dongle));
  }
  if (/ Waaier\//.test(ua)) {
    // Its Bluetooth is there, so the phone holds it back.
    if (why !== 'api') {
      return box((/Android/.test(ua) ? T('Waaier mag Bluetooth niet gebruiken. Open de instellingen van de app, kies Machtigingen en sta Apparaten in de buurt toe.',
        'Waaier may not use Bluetooth. Open the app’s settings, choose Permissions and allow Nearby devices.')
        : T('Waaier mag Bluetooth niet gebruiken. Open Instellingen, kies Waaier en zet Bluetooth aan.',
          'Waaier may not use Bluetooth. Open Settings, choose Waaier and turn on Bluetooth.')) + rest,
      APP?.settings && btn(T('Open de instellingen', 'Open the settings'), () => APP.settings(), { ic: 'tune' }));
    }
    return box(T('De Waaier-app kon Bluetooth niet klaarzetten. Sluit de app helemaal af (omhoog vegen) en open hem opnieuw. ',
      'The Waaier app could not set up Bluetooth. Close the app fully (swipe it up) and open it again. ')
      + T('Helpt dat niet, laat het weten.', 'If that does not help, let us know.'));
  }
  if (/iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) {
    const device = /iPhone/.test(ua) ? 'iPhone' : 'iPad';
    const ios = app.config?.ios;
    const flight = testflight(ios);
    // The way to the app; or, where this server offers none, honestly so,
    // and what to do then.
    const way = ios ? [h('a', { class: 'btn go', href: ios, target: '_blank', rel: 'noopener' },
      flight ? T('Waaier-app via TestFlight', 'Waaier app via TestFlight') : T('Waaier in de App Store', 'Waaier in the App Store')),
    btn(T('Hoe gaat dat? Stap voor stap', 'How does that go? Step by step'), () => appSheet(ios, device), { ic: 'list' })]
      : [h('p', {}, T('Deze server biedt de app niet aan: hij heeft er geen link naar. Vraag wie je Waaier liet zien of er een link naar de app is.',
        'This server does not offer the app: it has no link to it. Ask whoever showed you Waaier whether there is a link to the app.')),
      h('p', {}, T(`Of verbind je trainer met Chrome op een laptop of een Android-telefoon. Je ${device} kan dan meedoen voor beeld en geluid, `
        + 'of als tweede scherm naast de laptop, met je getallen groot.',
      `Or connect your trainer with Chrome on a laptop or an Android phone. Your ${device} can then join for picture and sound, `
        + 'or as a second screen beside the laptop, with your numbers large.'))];
    if (navigator.standalone) {
      return box(T('Dit is Waaier als webapp op je beginscherm, en die kan geen trainer verbinden. ',
        'This is Waaier as a web app on your home screen, which cannot connect a trainer. ')
        + T(`De Waaier-app voor ${device} kan dat wel. Ze hebben hetzelfde pictogram: heb je de app al, open die dan, en verwijder deze webapp gerust.`,
          `The Waaier app for ${device} can. They share the icon: if you have the app, open that, and feel free to remove this web app.`), way);
    }
    return box(T('Op een iPhone of iPad kan geen browser een trainer verbinden, ook Chrome niet: Apple laat websites daar geen Bluetooth gebruiken. '
      + 'Meekijken, bellen, coachen en een tweede scherm naast je laptop kan wel: daar is geen Bluetooth voor nodig. ',
    'On an iPhone or iPad no browser can connect a trainer, not even Chrome: Apple lets no website there use Bluetooth. '
      + 'Watching, calling, coaching and a second screen beside your laptop do work: they need no Bluetooth. ')
      + T('Zelf fietsen kan met de Waaier-app voor iPhone en iPad, of met Chrome op Android of een computer.',
        'To ride, use the Waaier app for iPhone and iPad, or Chrome on Android or a computer.'), way);
  }
  // Chrome says no when asked in both cases; a tap on Connect tells which.
  if (why === 'unavailable') {
    return box(T('Bluetooth werkt hier niet: de browser mag het niet gebruiken, of dit apparaat heeft geen Bluetooth LE.',
      'Bluetooth does not work here: the browser may not use it, or this device has no Bluetooth LE.') + rest, false,
      h('p', {}, T('Mag de browser het niet? ', 'Is the browser not allowed? ') + allow),
      h('p', {}, T('Geen Bluetooth LE? ', 'No Bluetooth LE? ') + dongle));
  }
  if (why === 'denied') return box(T('Deze browser mag Bluetooth niet gebruiken. ', 'This browser may not use Bluetooth. ') + allow + rest);
  if (/Firefox\//.test(ua)) {
    return box(T('Firefox kan geen trainer verbinden: het kent geen Bluetooth voor websites. Gebruik Chrome of Edge.',
      'Firefox cannot connect a trainer: it has no Bluetooth for websites. Use Chrome or Edge.') + rest);
  }
  // Chrome on Linux: Web Bluetooth waits behind a switch. A page cannot open
  // chrome:// itself: the address to copy.
  if (/Linux/.test(ua) && !/Android/.test(ua) && /Chrom/.test(ua)) {
    const copy = async () => {
      try { await navigator.clipboard.writeText(FLAG); note(T('Gekopieerd. Plak het in de adresbalk.', 'Copied. Paste it in the address bar.')); }
      catch { note(T('Kopiëren lukt niet: selecteer het adres.', 'Copying does not work: select the address.'), { kind: 'bad' }); }
    };
    return box(T('Chrome op Linux heeft Bluetooth voor websites achter een schakelaar. Open dit adres, zet de schakelaar op Enabled en start Chrome opnieuw:',
      'Chrome on Linux has Bluetooth for websites behind a switch. Open this address, set the switch to Enabled and restart Chrome:'),
      false, h('p', { class: 'literal' }, FLAG), btn(T('Kopieer het adres', 'Copy the address'), copy),
      h('p', { class: 'hint' }, T('Werkt de knop Verbinden daarna nog niet, dan heeft je computer misschien geen Bluetooth LE: een dongle van 4.0 of nieuwer helpt.',
        'If Connect still does nothing after that, your computer may have no Bluetooth LE: a dongle of 4.0 or newer helps.') + rest));
  }
  if (why === 'flag') {
    return box(T('Bluetooth voor websites staat uit in deze browser. Gebruik Chrome of Edge.',
      'Bluetooth for websites is off in this browser. Use Chrome or Edge.') + rest);
  }
  return box(T('Deze browser kan geen trainer verbinden. Gebruik Chrome of Edge.', 'This browser cannot connect a trainer. Use Chrome or Edge.') + rest);
}

const pair = async (kind, all) => {
  try { await sensors.pair(kind, { all }); } catch (e) {
    note(T('Bluetooth werkt niet. Staat het aan, en mag de browser het gebruiken?',
      'Bluetooth does not work. Is it on, and may the browser use it?') + ` (${e.name})`, { ms: 6000, kind: 'bad' });
  }
};

// Each device with its state and what a tap does: connect, let go, or, for
// one that dropped out and is being tried again by itself, choose it again
// in the browser's list (or another: the ride goes on with the new one).
// And a trainer that is not listed.
function devices() {
  return [KINDS().map(([kind, name, hint]) => {
    const s = sensors.slots[kind];
    const on = kind === 'trainer' && !s?.control ? T('Verbonden. Hij regelt geen weerstand: je schakelt zelf', 'Connected. It controls no resistance: you shift yourself')
      : kind === 'meter' ? (sensors.controls ? T('Verbonden: zijn watts tellen, de trainer volgt ze',
        'Connected: its watts count, the trainer follows them') : T('Verbonden: zijn watts tellen', 'Connected: its watts count'))
        : T('Verbonden', 'Connected');
    const state = s && { connecting: T('Verbinden…', 'Connecting…'), on,
      lost: T('Geen verbinding, we proberen het steeds opnieuw. Trap even, dan wordt hij wakker.',
        'No connection, we keep trying. Pedal to wake it up.') }[s.state];
    return h('div', { class: 'field' + (s?.state === 'lost' ? ' lost' : '') }, h('i', { class: 'lamp ' + (s?.state || '') }),
      h('span', { class: 'grow' }, h('b', {}, s ? s.name : name), h('small', {}, state || hint)),
      s?.state === 'lost' && btn(T('Opnieuw', 'Retry'), () => pair(kind), { cls: 'go', 'aria-label': T(`${name}: opnieuw`, `${name}: retry`) }),
      s ? btn(T('Loskoppelen', 'Disconnect'), () => sensors.forget(kind)) : btn(T('Verbinden', 'Connect'), () => pair(kind), { cls: kind === 'trainer' ? 'go' : '' }));
  }),
  !sensors.slots.trainer && btn(T('Trainer niet in de lijst? Toon alles', 'Trainer not listed? Show all'), () => pair('trainer', true), { cls: 'wide' })];
}

export function sensorSheet(app) {
  let redraw;
  const d = sheet(T('Trainer en sensoren', 'Trainer and sensors'), draw => {
    redraw = draw;
    return [
      (!supported() || sensors.none) && noBluetooth(app, supported() ? sensors.none : 'api'),
      supported() && devices(),
      // How it goes, and what does not work: in the help.
      btn(T('Hulp bij verbinden', 'Help with connecting'), () => helpSheet(app, 'trainer'), { ic: 'ask', cls: 'wide quiet' }),
      toggle(T('Proeftrainer', 'Demo trainer'), T('Rondkijken zonder fiets: de app trapt voor je',
        'Look around without a bike: the app pedals for you'), !!sensors.demo,
        v => (v ? sensors.startDemo({ ftp: myFtp(), maxhr: myMaxHr() }) : sensors.stopDemo())),
      sensors.log.length > 0 && btn(T('Kopieer logboek', 'Copy log'), copyLog, { cls: 'wide' }),
    ];
  });
  const off = sensors.watch(() => redraw());
  d.addEventListener('close', off);
  if (supported()) sensors.check();
}
