// About the rider, and the devices.
import { sensors, supported } from '../ble/sensors.js';
import { dial } from '../dial.js';
import { LEVELS, fits } from '../engine/workout.js';
import { changeMe } from '../main.js';
import { myFtp, myMaxHr } from '../session.js';
import { me, store } from '../store.js';
import * as endurain from '../endurain.js';
import * as icu from '../intervals.js';
import { connect, linked, unlink } from '../strava.js';
import { JERSEYS, T, btn, choice, fmt, h, lang, note, sheet, toggle } from '../ui.js';
import { detail3d } from '../view/world3d.js';
import { RIDE, ask, glossary } from '../words.js';
import { soloPlan } from './lobby.js';

// How a rider who does not know their FTP rides now: in plain words, and
// what that means.
const LEVEL = () => ({
  new: [T('Net begonnen', 'Just started'), T('Ik fiets weinig, of pas sinds kort', 'I ride little, or only since lately')],
  some: [T('Af en toe', 'Now and then'), T('Een rondje van een uur gaat prima', 'An hour’s ride is fine')],
  fit: [T('Getraind', 'Trained'), T('Ik train een paar keer per week', 'I train a few times a week')],
  race: [T('Wedstrijd', 'Racing'), T('Ik rijd wedstrijden of train met een plan', 'I race, or train with a plan')],
});

// first: the questions before the first ride, once; `then` goes on.
// riding: on the bike, only what matters there;
// world: the route has a 3D world.
export function profileSheet(app, { first = false, then, riding = false, world = false } = {}) {
  return sheet(first ? T('Eerst even over jou', 'First, about you') : T('Instellingen', 'Settings'), (draw, close) => {
    const set = patch => { changeMe(patch); draw(); };
    const name = h('input', { class: 'text', maxlength: 16, value: me.name, autocomplete: 'given-name', placeholder: T('Je naam', 'Your name'),
      'aria-label': T('Je naam', 'Your name'), oninput: () => changeMe({ name: name.value.trim() }) });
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
    const beeps = toggle(T('Piepjes', 'Beeps'), T('Voor de laatste seconden van een stap', 'For the last seconds of a step'),
      store.get('sound') !== false, v => { store.set('sound', v); draw(); });
    // Virtual gears, off unless chosen: off, the gear is neutral at once.
    const gears = toggle(T('Virtuele versnellingen', 'Virtual gears'),
      T('Voor een trainer met één tandwiel (zoals een Zwift Cog), of om op het scherm te schakelen. De versnellingen van je fiets werken altijd.',
        'For a trainer with one cog (such as a Zwift Cog), or to shift on the screen. Your bike’s own gears always work.'), store.get('gears') === true,
      v => { store.set('gears', v); if (!v && app.session) app.session.gear = 0; draw(); app.refresh(); });
    // Big numbers on the bike, for eyes that want them; on the way with Aa too.
    const bigs = toggle(T('Grote cijfers', 'Big numbers'), T('Vermogen, hartslag, snelheid en tijd groter, met minder beeld. Onderweg ook met Aa, rechtsboven.',
      'Power, heart rate, speed and time larger, with less picture. On the way also with Aa, top right.'), store.get('big') === true,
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
    // The weight, and the age below it, stay here: a group hears a guess of
    // the FTP only rounded, and none of the heart rate (profile).
    const weight = field(T('Gewicht', 'Weight'), T('Blijft op je toestel. Een groep ziet je FTP; een geschatte alleen afgerond op 25 W.',
      'Stays on your device. A group sees your FTP; an estimated one only rounded to 25 W.'),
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
    const lthr = field(T('Drempelhartslag', 'Threshold heart rate'),
      T('Je hartslag op je FTP. Dan kan een plafond ook in % daarvan.', 'Your heart rate at your FTP. Then a ceiling can be a % of it.'),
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
    // The picture: 3D or 2D, how much detail, and the resource meter of what
    // drawing costs. On the way where the route has a world (the meter always), and
    // before a ride for every route. 3D at the normal detail unless chosen.
    const three = store.get('world3d') !== false;
    const view = all => [
      (all || world) && h('div', { class: 'field' }, h('b', {}, T('Wereld', 'World')),
        choice(T('Wereld', 'World'), [[true, '3D'], [false, '2D']], three, v => { store.set('world3d', v); draw(); app.refresh(); })),
      (all || world) && three && h('div', { class: 'field' }, h('b', {}, 'Detail'),
        choice(T('Detail van de 3D-wereld', 'Detail of the 3D world'),
          [[0, T('Laag', 'Low')], [1, T('Normaal', 'Normal')], [2, T('Hoog', 'High')]], detail3d(),
          v => { store.set('detail3d', v); draw(); app.refresh(); })),
      streetField(app, set),
      toggle(T('Resourcemeter', 'Resource meter'), T('Beelden per seconde en rekentijd', 'Frames a second and computing time'),
        store.get('resources') === true, v => { store.set('resources', v); draw(); app.refresh(); }),
    ];
    // What the words mean: on the bike those of the ride screen.
    const words = all => btn(T('Wat betekent wat?', 'What does what mean?'), () => glossary(all ? undefined : RIDE), { ic: 'ask', cls: 'wide' });
    // On the bike: it all counts from the next second.
    if (riding) return [
      words(false), ftp, weight, maxhr,
      h('h3', {}, T('De trainer', 'The trainer')), follows, steep, gears, beeps,
      h('h3', {}, T('Beeld', 'View')), bigs, view(false),
    ];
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
            T('Uit een test of een andere app', 'From a test or another app')]], me.ftp ? 'own' : me.level,
            v => set(v === 'own' ? { ftp: myFtp() } : { level: v, ftp: 0 })),
          me.ftp ? ftp : guess),
        age, maxhr,
        h('h3', {}, T('Op de fiets', 'On the bike')),
        steep,
        toggle(T('Gelijke inzet als je alleen rijdt', 'Equal effort when you ride alone'),
          T('Aan: je snelheid hangt af van hoe hard je rijdt voor jouw kunnen. Uit: echte watts en kilo’s, zoals buiten, dus je gewicht telt.',
            'On: your speed depends on how hard you ride for what you can. Off: real watts and kilos, as outside, so your weight counts.'),
          alone.plan.even, v => { store.set('solo', { ...alone, plan: { ...alone.plan, even: v } }); draw(); }, ask('even')),
        app.config.photos && toggle(T('Straatfoto’s', 'Street photos'),
          T('Echte foto’s van de weg, in 2D. Mapillary en Panoramax krijgen dan je IP-adres en de stukken route die je rijdt.',
            'Real photos of the road, in 2D. Mapillary and Panoramax then get your IP address and the stretches of road you ride.'),
          me.street === 'open', v => set({ street: v ? 'open' : 'off' })),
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
    return [
      named,
      h('div', { class: 'field tall' }, h('b', {}, T('Je trui', 'Your jersey')),
        h('div', { class: 'jerseys', role: 'radiogroup', 'aria-label': T('Je trui', 'Your jersey') }, JERSEYS.map((c, i) =>
        h('button', { type: 'button', role: 'radio', 'aria-checked': String(me.color === i),
          'aria-label': T(`Kleur ${i + 1}`, `Colour ${i + 1}`), style: { '--c': c }, onclick: () => set({ color: i }) })))),
      weight, ftp, level, map,
      h('h3', {}, T('Hartslag', 'Heart rate')), maxhr, age, lthr,
      [
        h('h3', {}, T('Tijdens het rijden', 'While riding')),
        follows, steep, gears, beeps,
        h('h3', {}, T('Beeld', 'View')), bigs, view(true),
        h('p', { class: 'hint' }, T('Dit alles ook onderweg: met de knop rechtsboven, of tik op je eigen naam.',
          'All this on the way too: with the button top right, or tap your own name.')),
        h('h3', {}, T('Uitleg', 'Explained')), words(true),
        h('h3', {}, T('Je ritten', 'Your rides')), ways(app, draw),
        // Another language: the screen and this sheet anew, not the page, so
        // a trainer, the demo one too, a group and a call stay as they are.
        h('div', { class: 'field lang' }, h('b', {}, T('Taal', 'Language')), choice(T('Taal', 'Language'), [['nl', 'Nederlands'], ['en', 'English']], lang(), v => {
          if (v === lang()) return;
          store.set('lang', v);
          document.documentElement.lang = v;
          app.go(app.screen, app.arg, { push: false });
          profileSheet(app).querySelector('.lang').scrollIntoView({ block: 'center' });
        })),
        h('h3', {}, T('Wat gaat waarheen', 'What goes where')), where(app),
      ],
    ];
  });
}

// The picture of the road in 2D, and what each choice sends where. Open
// photos where the server offers them, Google where it has a key.
function streetField(app, set) {
  const options = [['off', T('Uit', 'Off')], app.config.photos && ['open', T('Open foto’s', 'Open photos')], app.config.google && ['google', 'Google']].filter(Boolean);
  const now = options.some(o => o[0] === me.street) ? me.street : 'off';
  const said = {
    off: T('De getekende weg. Hiervoor gaat er niets naar een ander.', 'The drawn road. Nothing goes to anyone else for it.'),
    open: T('Foto’s van vrijwilligers, in 2D en nooit bij een eigen GPX-route. Mapillary en Panoramax krijgen dan je IP-adres en de stukken route die je rijdt.',
      'Photos by volunteers, in 2D and never on a GPX route of your own. Mapillary and Panoramax then get your IP address and the stretches of road you ride.'),
    google: T('Google heeft bijna elke weg, in 2D en nooit bij een eigen GPX-route. Google ziet dan je route en je IP-adres.',
      'Google has nearly every road, in 2D and never on a GPX route of your own. Google then sees your route and your IP address.'),
  };
  return h('div', { class: 'field tall' }, h('b', {}, T('Straatbeeld', 'Street view')),
    options.length > 1 && choice(T('Straatbeeld', 'Street view'), options, now, v => set({ street: v })),
    h('p', { class: 'hint' }, options.length > 1 ? said[now]
      : T('Deze server biedt geen straatfoto’s: je rijdt over de getekende weg.', 'This server offers no street photos: you ride the drawn road.')));
}

// Each ride to it by itself, once linked: chosen for each way out.
export const auto = x => store.get('auto')?.[x] === true;
const setAuto = (x, v) => store.set('auto', { ...store.get('auto'), [x]: v });
const byItself = (name, on, set) => toggle(T(`Elke rit vanzelf naar ${name}`, `Each ride to ${name} by itself`),
  T('Zodra je stopt, maar niet van de proeftrainer. Uit: alleen als je hem zelf verstuurt.',
    'As soon as you stop, but not from the demo trainer. Off: only when you send it yourself.'), on, set);

// Where rides may go from here: each linked or not, and whether each ride goes
// by itself; and where they are kept.
function ways(app, draw) {
  const way = (name, x, on, link, off) => [h('div', { class: 'field' }, h('b', {}, name),
    on ? btn(T('Ontkoppelen', 'Disconnect'), () => { off(); draw(); }, { 'aria-label': T(`${name} ontkoppelen`, `Disconnect ${name}`) })
      : btn(T('Koppelen', 'Connect'), link, { 'aria-label': T(`${name} koppelen`, `Connect ${name}`) })),
  on && byItself(name, auto(x), v => { setAuto(x, v); draw(); })];
  return [
    app.config.strava && way('Strava', 'strava', linked(), stravaSheet, unlink),
    app.config.intervals && way('intervals.icu', 'intervals', icu.linked(), () => intervalsSheet(draw), icu.unlink),
    (app.config.endurain || app.config.ownEndurain) && way('Endurain', 'endurain', endurain.linked(), () => endurainSheet(app, draw), endurain.unlink),
    h('p', { class: 'hint' }, T('Een back-up van al je ritten en instellingen, of ze naar een ander apparaat zetten: bij Mijn ritten.',
      'A backup of all your rides and settings, or moving them to another device: in My rides.')),
  ];
}

// Honestly, who sees what. The STUN servers are the server's (GET /api/config).
function where(app) {
  const stun = [...new Set((app.config.stun || []).map(u => u.replace(/^stuns?:/, '').replace(/:\d+$/, '')))].join(', ');
  const send = [app.config.strava && 'Strava', app.config.intervals && 'intervals.icu', (app.config.endurain || app.config.ownEndurain) && 'Endurain']
    .filter(Boolean).join(', ').replace(/, ([^,]*)$/, T(' of $1', ' or $1'));
  return h('ul', { class: 'how hint' }, [
    T('Je ritten en instellingen staan alleen op dit apparaat. Een groep bestaat alleen in het geheugen van de server.',
      'Your rides and settings are only on this device. A group lives only in the server’s memory.'),
    // The game log (server -games): what the server keeps, or that it keeps nothing.
    app.config.games
      ? T('Van elke groepsrit houdt deze server twaalf maanden bij wie meereed en hoe ver: je naam, je IP-adres en je browser. '
        + 'Niet wie alleen kijkt of coacht, en geen rit alleen.',
      'Of each group ride this server keeps for twelve months who rode and how far: your name, your IP address and your browser. '
        + 'Not who only watches or coaches, and no ride alone.')
      : T('Deze server bewaart niets van je ritten, ook niet van een groepsrit.', 'This server keeps nothing of your rides, not of a group ride either.'),
    T('Je groep ziet je naam, FTP, maximale hartslag en drempelhartslag, en onderweg je vermogen, trapfrequentie, hartslag en waar je rijdt. '
      + 'Je gewicht en leeftijd niet. Een geschatte FTP alleen afgerond op 25 W, en een geschatte maximale hartslag niet: ze komen uit je gewicht en je leeftijd. '
      + 'Maar in een rit op echte watts (een wedstrijd, of gelijke inzet uit) is je gewicht terug te rekenen uit je vermogen en je snelheid.',
    'Your group sees your name, FTP, maximum and threshold heart rate, and on the way your power, cadence, heart rate and where you ride. '
      + 'Not your weight and age. An estimated FTP only rounded to 25 W, and an estimated maximum heart rate not: they come from your weight and your age. '
      + 'But in a ride on real watts (a race, or equal effort off) your weight can be worked out from your power and your speed.'),
    T('Na een rit in een groep krijgt de groep je rit in een paar getallen: tijd, afstand, gemiddeld en genormaliseerd vermogen, hartslag, '
      + 'de tijd op je doel en in elke zone. Tot de volgende rit begint, en zonder je spoor.',
    'After a ride in a group, the group gets your ride in a few numbers: time, distance, average and normalized power, heart rate, '
      + 'the time on your target and in each zone. Until the next ride starts, and without your track.'),
    // Each street view the server offers, chosen or not.
    app.config.photos && T('Straatfoto’s, als je ze kiest bij Straatbeeld: Mapillary en Panoramax krijgen je IP-adres en de stukken route die je rijdt.',
      'Street photos, if you choose them under Street view: Mapillary and Panoramax get your IP address and the stretches of road you ride.')
      + (me.street === 'open' ? T(' Ze staan aan.', ' They are on.') : ''),
    app.config.google && T('Google, als je het kiest bij Straatbeeld: Google ziet je route en je IP-adres.',
      'Google, if you choose it under Street view: Google sees your route and your IP address.')
      + (me.street === 'google' ? T(' Het staat aan.', ' It is on.') : ''),
    // The map under a ride: its tiles through the server (GET /api/tiles).
    app.config.tiles && T(`De kaart onder een rit haalt deze server bij ${app.config.tiles.host}: alleen de stukjes van waar je reed, zonder je IP-adres. `
      + 'Hij bewaart ze vier weken, zonder wie ze vroeg.',
    `This server fetches the map under a ride from ${app.config.tiles.host}: only the pieces of where you rode, without your IP address. `
      + 'It keeps them four weeks, without who asked for them.'),
    T('Bellen gaat versleuteld van toestel naar toestel. Wie meebelt, ziet daarbij je IP-adres',
      'A call goes encrypted from device to device. Whoever is in it sees your IP address')
      + (stun ? T(`, en de STUN-server (${stun}) ook.`, `, and so does the STUN server (${stun}).`) : '.'),
    send && T(`Naar ${send} gaat een rit alleen als jij hem stuurt, of vanzelf als je dat kiest.`,
      `A ride goes to ${send} only when you send it, or by itself if you choose so.`),
    icu.linked() && T('Is intervals.icu gekoppeld, dan haalt Trainingen daar je training van vandaag op.',
      'With intervals.icu connected, Workouts fetches your workout of today from there.'),
  ].filter(Boolean).map(x => h('li', {}, x)));
}

// Once, for who rode before street photos were a choice: they are off now,
// and stay off whatever happens to the sheet.
export function photosSheet() {
  store.set('ask', undefined);
  sheet(T('Straatfoto’s', 'Street photos'), (_, close) => [
    h('p', {}, T('Op een route in 2D kun je echte foto’s van de weg zien, van vrijwilligers. Ze staan nu uit, tot je ze zelf aanzet.',
      'On a route in 2D you can see real photos of the road, by volunteers. They are off now, until you switch them on yourself.')),
    h('p', { class: 'hint' }, T('Staan ze aan, dan krijgen Mapillary en Panoramax je IP-adres en de stukken route die je rijdt. Nooit bij een eigen GPX-route, en niet in 3D.',
      'With them on, Mapillary and Panoramax get your IP address and the stretches of road you ride. Never on a GPX route of your own, and not in 3D.')),
    h('div', { class: 'row' }, btn(T('Laat ze uit', 'Keep them off'), close, { cls: 'go' }),
      btn(T('Zet ze aan', 'Switch them on'), () => { changeMe({ street: 'open' }); close(); })),
    h('p', { class: 'hint' }, T('Je kunt het altijd veranderen bij Instellingen, onder Straatbeeld.', 'You can always change it in Settings, under Street view.')),
  ]);
}

// Strava: first whether each ride goes by itself, then to Strava to allow it.
export function stravaSheet() {
  let want = false; // a ride goes only where its rider chose
  sheet(T('Strava koppelen', 'Connect Strava'), draw => [
    h('p', {}, T('Je gaat naar Strava om Waaier toe te laten. Daarna kom je hier terug.', 'You go to Strava to let Waaier in. Then you come back here.')),
    byItself('Strava', want, v => { want = v; draw(); }),
    btn(T('Naar Strava', 'To Strava'), () => { setAuto('strava', want); connect(); }, { cls: 'go wide' }),
    h('p', { class: 'hint' }, T('Waaier mag dan ritten op Strava zetten. De sleutels blijven op dit apparaat; Waaier geeft ze alleen mee als je een rit verstuurt.',
      'Waaier may then put rides on Strava. The keys stay on this device; Waaier only passes them along when you send a ride.')),
  ]);
}

// intervals.icu: the rider copies their athlete id and API key from its
// settings. done() after it worked.
export function intervalsSheet(done) {
  let [id, key, want] = ['', '', false];
  sheet(T('intervals.icu koppelen', 'Connect intervals.icu'), (draw, close) => {
    const field = (label, o) => h('input', { class: 'text wide', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, 'aria-label': label, ...o });
    const who = field(T('Atleet-ID', 'Athlete ID'), { value: id, placeholder: 'i12345', oninput: () => { id = who.value; } });
    const secret = field(T('API-sleutel', 'API key'), { type: 'password', value: key, oninput: () => { key = secret.value; } });
    const why = h('p', { class: 'hint', role: 'status' });
    const go = async () => {
      const [i, k] = [icu.tidyId(id), icu.tidyKey(key)];
      if (!icu.looksRight(i, k)) {
        why.textContent = T('Dit lijken geen atleet-ID en sleutel van intervals.icu. Het ID is een i met cijfers, zoals i12345.',
          'These do not look like an athlete ID and key of intervals.icu. The ID is an i with digits, such as i12345.');
        (/^i\d+$/.test(i) ? secret : who).focus();
        return;
      }
      why.textContent = T('Even kijken bij intervals.icu…', 'Checking with intervals.icu…');
      const r = await icu.link(i, k);
      if (r === 'ok') { setAuto('intervals', want); close(); note(T('intervals.icu is gekoppeld.', 'intervals.icu is connected.')); done?.(); return; }
      why.textContent = r === 'key' ? T('intervals.icu kent deze twee niet samen. Kijk of je het ID en de hele sleutel hebt.',
        'intervals.icu does not know these two together. Check that you have the ID and the whole key.')
        : T('intervals.icu is nu niet bereikbaar. Probeer het straks nog eens.', 'intervals.icu cannot be reached now. Try again later.');
    };
    secret.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return [
      h('ol', { class: 'how' },
        h('li', {}, T('Open je ', 'Open your '), h('a', { href: 'https://intervals.icu/settings', target: '_blank', rel: 'noopener' },
          T('instellingen bij intervals.icu', 'settings at intervals.icu')), '.'),
        h('li', {}, T('Onder Developer Settings staan je Athlete ID en je API Key. Tik bij de sleutel op View.',
          'Under Developer Settings are your Athlete ID and your API Key. Tap View by the key.')),
        h('li', {}, T('Neem ze hier over.', 'Copy them here.'))),
      h('label', { class: 'field tall' }, h('b', {}, T('Atleet-ID', 'Athlete ID')), who),
      h('label', { class: 'field tall' }, h('b', {}, T('API-sleutel', 'API key')), secret),
      byItself('intervals.icu', want, v => { want = v; draw(); }),
      why,
      btn(T('Koppel intervals.icu', 'Connect intervals.icu'), go, { cls: 'go wide' }),
      h('p', { class: 'hint' }, T('ID en sleutel blijven op dit apparaat. Waaier geeft ze alleen mee als je een rit verstuurt of je trainingen van vandaag ophaalt. '
        + 'De sleutel opent je hele intervals.icu: geef je dit apparaat weg, ontkoppel dan en maak er daar een nieuwe.',
      'The ID and key stay on this device. Waaier only passes them along when you send a ride or fetch your workouts of today. '
        + 'The key opens all of your intervals.icu: if you give this device away, disconnect and make a new one there.')),
    ];
  });
}

// The rider pastes an API key made in their own Endurain; where the server
// allows it, at an address of their own. done() after it worked.
export function endurainSheet(app, done) {
  const open = !!app.config.ownEndurain;
  let [at, typed, want] = [endurain.own(), '', false];
  sheet(T('Endurain koppelen', 'Connect Endurain'), (draw, close) => {
    // The link to its settings follows the address as it is typed.
    const security = h('a', { target: '_blank', rel: 'noopener' }, T('Beveiliging in je Endurain', 'Security in your Endurain'));
    const aim = () => {
      const b = (open && endurain.where(at)) || app.config.endurain;
      if (b) security.href = b + '/settings/security';
      else security.removeAttribute('href');
    };
    aim();
    const address = open && h('input', { class: 'text wide', type: 'url', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
      value: at, placeholder: app.config.endurain || 'https://endurain.example.org', 'aria-label': T('Adres van je Endurain', 'Address of your Endurain'),
      oninput: () => { at = address.value; aim(); } });
    const key = h('input', { class: 'text wide', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
      value: typed, placeholder: 'endurain_…', 'aria-label': T('API-sleutel', 'API key'), oninput: () => { typed = key.value; } });
    const why = h('p', { class: 'hint', role: 'status' });
    const go = async () => {
      const k = endurain.tidy(key.value);
      const mine = open && at.trim() ? endurain.where(at) : '';
      if ((open && at.trim() && !mine) || (!mine && !app.config.endurain)) {
        why.textContent = at.trim() ? T('Dit adres kan Waaier niet gebruiken. Het begint met https:// en heeft geen poort of pad, zoals https://endurain.example.org.',
          'Waaier cannot use this address. It starts with https:// and has no port or path, such as https://endurain.example.org.')
          : T('Vul het adres van je Endurain in.', 'Fill in the address of your Endurain.');
        address?.focus?.();
        return;
      }
      if (!endurain.looksRight(k)) {
        why.textContent = T('Dit lijkt geen Endurain-sleutel. Die begint met endurain_ en is 52 tekens lang.',
          'This does not look like an Endurain key. It starts with endurain_ and is 52 characters long.');
        key.focus();
        return;
      }
      why.textContent = T('Even kijken bij Endurain…', 'Checking with Endurain…');
      const r = await endurain.link(k, mine === app.config.endurain ? '' : mine);
      if (r === 'ok') { setAuto('endurain', want); close(); note(T('Endurain is gekoppeld.', 'Endurain is connected.')); done?.(); return; }
      why.textContent = r === 'key' ? T('Endurain kent deze sleutel niet. Is hij verlopen of ingetrokken? Maak dan een nieuwe.',
        'Endurain does not know this key. Has it expired or been revoked? Then make a new one.')
        : r === 'address' ? T('Dit adres kan Waaier niet bereiken. Je Endurain moet op internet staan, met https op poort 443.',
          'Waaier cannot reach this address. Your Endurain must be on the internet, with https on port 443.')
          : T('Endurain is nu niet bereikbaar. Probeer het straks nog eens.', 'Endurain cannot be reached now. Try again later.');
    };
    key.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return [
      open && h('label', { class: 'field tall' }, h('b', {}, T('Adres van je Endurain', 'Address of your Endurain')), address,
        app.config.endurain && h('small', {}, T(`Leeg: die van deze server, ${app.config.endurain}.`, `Empty: this server’s, ${app.config.endurain}.`))),
      h('ol', { class: 'how' },
        h('li', {}, T('Open ', 'Open '), security, '.'),
        h('li', {}, T('Kies Sessies en toegang, en dan ‘API-sleutel aanmaken’.', 'Choose Sessions & access, then ‘Create API key’.')),
        h('li', {}, T('Zet bij Machtigingen alleen ', 'Under Permissions, turn on only '),
          h('b', {}, T('Activiteitsbestanden uploaden', 'Upload activity files')),
          T(' aan. Dan kan Waaier ritten toevoegen, en verder niets.', '. Then Waaier can add rides, and nothing else.')),
        h('li', {}, T('Kopieer de sleutel en plak hem hier.', 'Copy the key and paste it here.'))),
      h('label', { class: 'field tall' }, h('b', {}, T('API-sleutel', 'API key')), key),
      byItself('Endurain', want, v => { want = v; draw(); }),
      why,
      btn(T('Koppel Endurain', 'Connect Endurain'), go, { cls: 'go wide' }),
      h('p', { class: 'hint' }, T('De sleutel blijft op dit apparaat. Waaier geeft hem alleen mee als je een rit verstuurt.',
        'The key stays on this device. Waaier only passes it along when you send a ride.')),
    ];
  });
}

const KINDS = () => [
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

// The app on an iPhone or iPad, step by step: from TestFlight (Apple's
// app for apps on trial), or from the App Store once it is there. ios: the
// server's link to it (IOS_APP_URL).
const FLIGHT = 'https://apps.apple.com/app/testflight/id899247664';
const testflight = ios => /^https:\/\/testflight\.apple\.com\//.test(ios || '');
function appSheet(ios, device) {
  const flight = testflight(ios);
  sheet(T(`De Waaier-app op je ${device}`, `The Waaier app on your ${device}`), () => [
    h('p', {}, T('De app is deze zelfde Waaier, met Bluetooth erbij. ', 'The app is this same Waaier, with Bluetooth added. '),
      flight ? T('Hij staat nog niet in de App Store: je krijgt hem via TestFlight, de app van Apple zelf om apps uit te proberen voor ze in de winkel staan. '
        + 'Het is gratis, en een account bij Waaier is er niet voor nodig.',
      'It is not in the App Store yet: you get it through TestFlight, Apple’s own app to try apps before they are in the store. '
        + 'It is free, and needs no account with Waaier.') : ''),
    h('ol', { class: 'how' },
      flight && h('li', {}, T('Installeer TestFlight uit de App Store: ', 'Install TestFlight from the App Store: '),
        h('a', { href: FLIGHT, target: '_blank', rel: 'noopener' }, T('TestFlight in de App Store', 'TestFlight in the App Store')), '.'),
      h('li', {}, flight ? T(`Open de uitnodiging hieronder, op deze ${device}. TestFlight gaat open: accepteer de uitnodiging en installeer Waaier.`,
        `Open the invitation below, on this ${device}. TestFlight opens: accept the invitation and install Waaier.`)
        : T('Installeer Waaier met de knop hieronder.', 'Install Waaier with the button below.')),
      h('li', {}, T('Open Waaier, met het pictogram op je beginscherm', 'Open Waaier, with the icon on your home screen')
        + (flight ? T(' of vanuit TestFlight', ' or from TestFlight') : '') + T('. Je ziet hetzelfde als hier.', '. You see the same as here.')),
      h('li', {}, T('Tik op Trainer verbinden. Vraagt Waaier of hij Bluetooth mag gebruiken, zeg dan ja. Om te bellen vraagt hij ook naar je camera en microfoon.',
        'Tap Connect your trainer. When Waaier asks to use Bluetooth, say yes. For a call it also asks for your camera and microphone.'))),
    h('a', { class: 'btn go wide', href: ios, target: '_blank', rel: 'noopener' },
      flight ? T('Open de uitnodiging', 'Open the invitation') : T('Waaier in de App Store', 'Waaier in the App Store')),
    flight && h('p', { class: 'hint' }, T('Een versie uit TestFlight werkt 90 dagen; TestFlight zegt het als er een nieuwe is. '
      + 'Werkt hij niet meer, vraag dan wie je Waaier liet zien om een nieuwe.',
    'A version from TestFlight works for 90 days; TestFlight says when there is a new one. If it no longer works, ask whoever showed you Waaier for a new one.')),
    h('p', { class: 'hint' }, T('Je instellingen en ritten in de browser en in de app staan los van elkaar. Zet ze over met een back-up, bij Mijn ritten.',
      'Your settings and rides in the browser and in the app are kept apart. Move them with a backup, in My rides.')),
  ]);
}

// Why there is no Bluetooth here, and where there is. Every browser on an
// iPhone is Safari inside; the app (docs/ios.md) brings Bluetooth, and its
// user agent ends in Waaier/<version>. A web app on the home screen has the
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
  if (/ Waaier\//.test(ua)) {
    // Its Bluetooth is there, so iOS holds it back: every iPhone has Bluetooth LE.
    if (why !== 'api') {
      return box(T('Waaier mag Bluetooth niet gebruiken. Open Instellingen, kies Waaier en zet Bluetooth aan.',
        'Waaier may not use Bluetooth. Open Settings, choose Waaier and turn on Bluetooth.') + rest);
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
  if (why === 'radio') {
    return box(T('Dit apparaat heeft geen Bluetooth LE, dus geen trainer.', 'This device has no Bluetooth LE, so no trainer.') + rest,
      h('p', {}, dongle));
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
      false, h('p', { class: 'flag' }, FLAG), btn(T('Kopieer het adres', 'Copy the address'), copy),
      h('p', { class: 'hint' }, T('Werkt de knop Verbinden daarna nog niet, dan heeft je computer misschien geen Bluetooth LE: een dongle van 4.0 of nieuwer helpt.',
        'If Connect still does nothing after that, your computer may have no Bluetooth LE: a dongle of 4.0 or newer helps.') + rest));
  }
  if (why === 'flag') {
    return box(T('Bluetooth voor websites staat uit in deze browser. Gebruik Chrome of Edge.',
      'Bluetooth for websites is off in this browser. Use Chrome or Edge.') + rest);
  }
  return box(T('Deze browser kan geen trainer verbinden. Gebruik Chrome of Edge.', 'This browser cannot connect a trainer. Use Chrome or Edge.') + rest);
}

export function sensorSheet(app) {
  let redraw;
  const d = sheet(T('Trainer en sensoren', 'Trainer and sensors'), draw => {
    redraw = draw;
    const pair = async (kind, all) => {
      try { await sensors.pair(kind, { all }); } catch (e) {
        note(T('Bluetooth werkt niet. Staat het aan, en mag de browser het gebruiken?',
          'Bluetooth does not work. Is it on, and may the browser use it?') + ` (${e.name})`, { ms: 6000, kind: 'bad' });
      }
    };
    return [
      (!supported() || sensors.none) && noBluetooth(app, supported() ? sensors.none : 'api'),
      supported() && KINDS().map(([kind, name, hint]) => {
        const s = sensors.slots[kind];
        const on = kind === 'trainer' && !s?.control ? T('Verbonden. Hij regelt geen weerstand: je schakelt zelf', 'Connected. It controls no resistance: you shift yourself')
          : kind === 'meter' ? (sensors.controls ? T('Verbonden: zijn watts tellen, de trainer volgt ze',
            'Connected: its watts count, the trainer follows them') : T('Verbonden: zijn watts tellen', 'Connected: its watts count'))
            : T('Verbonden', 'Connected');
        const state = s && { connecting: T('Verbinden…', 'Connecting…'), on,
          lost: T('Geen verbinding, we proberen het steeds opnieuw. Trap even, dan wordt hij wakker.',
          'No connection, we keep trying. Pedal to wake it up.') }[s.state];
        return h('div', { class: 'field' }, h('i', { class: 'lamp ' + (s?.state || '') }),
          h('span', { class: 'grow' }, h('b', {}, s ? s.name : name), h('small', {}, state || hint)),
          s ? btn(T('Loskoppelen', 'Disconnect'), () => sensors.forget(kind)) : btn(T('Verbinden', 'Connect'), () => pair(kind), { cls: kind === 'trainer' ? 'go' : '' }));
      }),
      supported()
        && h('p', { class: 'hint' },
        T('Dit gaat via Bluetooth, niet via ANT+. Een trainer praat met één app tegelijk: sluit Zwift en Tacx Training ook op je andere apparaten.',
        'This uses Bluetooth, not ANT+. A trainer talks to one app at a time: close Zwift and Tacx Training on your other devices too.')),
      // The road's surface: what every trainer that follows the route does, and the NEO's own.
      supported()
        && h('p', { class: 'hint' },
        T('Klinkers, grind en onverhard rollen zwaarder: een trainer die de route volgt, wordt daar zwaarder. Alleen een Tacx NEO laat je het wegdek ook voelen: '
          + 'hij trilt erop. Andere trainers kunnen dat niet.',
        'Cobbles, gravel and dirt roll heavier: a trainer that follows the route gets heavier there. Only a Tacx NEO also lets you feel the road: '
          + 'it shakes on them. Other trainers cannot.')),
      // What cannot work, and what does instead.
      supported()
        && h('p', { class: 'hint' },
        T('Sturen (Zwift Ride, Elite Sterzo) en de knoppen van een Zwift Ride, Click of Play werken in Waaier niet: hun makers houden geheim hoe ze praten. '
          + 'Schakelen kan op het scherm: zet Virtuele versnellingen aan bij Instellingen, onder De trainer.',
        'Steering (Zwift Ride, Elite Sterzo) and the buttons of a Zwift Ride, Click or Play do not work in Waaier: their makers keep how they talk closed. '
          + 'You can shift on the screen: turn on Virtual gears in Settings, under The trainer.')),
      supported() && !sensors.slots.trainer && btn(T('Trainer niet in de lijst? Toon alles', 'Trainer not listed? Show all'), () => pair('trainer', true), { cls: 'wide' }),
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
