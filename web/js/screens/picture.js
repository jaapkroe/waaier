// The picture on the bike, and the sky in it. The picture is each rider's
// own, kept on this device: 2D (the drawn road), 3D (the world of the
// route), or street view (photos of the road, the 3D world where there are
// none). The sky (season, time of day, weather) and the wind go with the
// route: the host's, for the whole group (the plan's `sky`, `changing` where
// the weather changes on the way, and `wind`).
import { FORCES, SEASONS, TIMES, WAYS, WEATHERS, anyWay, course, keep, skyOf } from '../engine/sky.js';
import { me, saveMe, store } from '../store.js';
import { T, btn, choice, h, note, sheet, toggle } from '../ui.js';
import { SCALES, detail3d, scale3d, screenScale, textures3d } from '../view/choice3d.js';
import { sharp } from '../view/meter.js';
import { palette } from '../view/world.js';

export const VIEWS = ['2d', '3d', 'street'];

// The picture chosen. Before it was one choice: 2D or 3D, and photos in 2D.
export function picture() {
  const v = store.get('view');
  if (VIEWS.includes(v)) return v;
  return store.get('world3d') === false ? (me.street === 'open' || me.street === 'google' ? 'street' : '2d') : '3d';
}
export const setPicture = v => store.set('view', v);

// Where street view comes from on this server: open photos (Mapillary and
// Panoramax, unless STREET_PHOTOS is off, which also keeps their hosts out
// of the page's CSP), and Google where it has a key. The one chosen, or the
// first there is; '' for none.
export const sources = config => [config.photos && 'open', config.google && 'google'].filter(Boolean);
export function source(config) {
  const all = sources(config);
  return all.includes(me.street) ? me.street : all[0] || '';
}
// May a ride (session.js's Session) have photos: one of our routes; one's own GPX tells where it starts, often at home.
export const mayPhoto = (app, s) => !!s.route?.lat && app.roads.some(r => r.id === s.plan?.route);
// The Mapillary token: the server's, else the rider's own, kept on this device.
export const mapillary = config => config.mapillary || store.get('mapillary') || '';
export const validToken = t => /^MLY\|\d{5,20}\|[0-9a-f]{20,64}$/i.test(t);

const SEASON = () => ({ spring: T('Lente', 'Spring'), summer: T('Zomer', 'Summer'), autumn: T('Herfst', 'Autumn'), winter: T('Winter', 'Winter') });
const TIME = () => ({ morning: T('Ochtend', 'Morning'), day: T('Overdag', 'Day'), evening: T('Avond', 'Evening') });
const WEATHER = () => ({ clear: T('Helder', 'Clear'), clouds: T('Bewolkt', 'Cloudy'), fog: T('Mist', 'Fog'), rain: T('Regen', 'Rain'),
  changing: T('Wisselend', 'Changing') });

// The eight of WAYS.
const FROM = () => [T('Noord', 'North'), T('Noordoost', 'Northeast'), T('Oost', 'East'), T('Zuidoost', 'Southeast'),
  T('Zuid', 'South'), T('Zuidwest', 'Southwest'), T('West', 'West'), T('Noordwest', 'Northwest')];
// "windkracht 5 uit het zuidwesten"; from any side, as it is another each ride: "windkracht 5".
const windText = ({ bft, from, any }) => {
  const way = !any && FROM()[WAYS.indexOf(from)]?.toLowerCase();
  return T(`windkracht ${bft}`, `wind force ${bft}`) + (way ? T(` uit het ${way}en`, ` from the ${way}`) : '');
};

// "Winter, overdag, helder, windkracht 5".
export function skyText(plan, lat) {
  const s = skyOf(plan.sky, lat);
  return [SEASON()[s.season], TIME()[s.time].toLowerCase(), WEATHER()[plan.changing ? 'changing' : s.weather].toLowerCase(), plan.wind && windText(plan.wind)]
    .filter(Boolean).join(', ');
}

// The sky in small: its colours from the top to the horizon, and the land.
export function swatch(sky, lat) {
  const p = palette(skyOf(sky, lat));
  return h('i', { class: 'swatch', 'aria-hidden': 'true', style: { '--paint': `linear-gradient(${p.top}, ${p.low} 62%, ${p.C('#aed28c', 'land')} 62%)` } });
}

// The row under the route: the sky, the group's. A tap opens skySheet, for
// who chooses it. o: {plan, lat, can, solo, set(plan), redraw} as planBoard
// has them. Each rider's own picture is in the settings.
export function skyRow({ plan, lat, can, solo, set, redraw }) {
  return h(can ? 'button' : 'div', { type: can ? 'button' : null, class: 'pick', onclick: can ? () => skySheet({ plan, lat, solo, set, redraw }) : null },
    h('span', { class: 'grow' }, h('b', {}, skyText(plan, lat)),
      h('small', {}, can ? NAME() : NAME() + T(', van de host', ', the host’s'))),
    swatch(plan.sky, lat), can && h('em', {}, T('Wijzig', 'Change')));
}

// The season, the time of day, the weather and the wind.
const NAME = () => T('Seizoen, tijd, weer en wind', 'Season, time, weather and wind');
function skySheet({ plan, lat, solo, set, redraw }) {
  sheet(NAME(), draw => {
    const s = skyOf(plan.sky, lat);
    const put = (sky, more) => { plan = { ...plan, sky: keep({ ...s, ...sky }), ...more }; set(plan); draw(); redraw?.(); };
    const row = (label, k, all, names) => h('div', { class: 'field tall' }, h('b', {}, label),
      choice(label, all.map(v => [v, names[v]]), s[k], v => put({ [k]: v })));
    return [
      row(T('Seizoen', 'Season'), 'season', SEASONS, SEASON()),
      row(T('Tijd van de dag', 'Time of day'), 'time', TIMES, TIME()),
      h('div', { class: 'field tall' }, h('b', {}, T('Weer', 'Weather')),
        choice(T('Weer', 'Weather'), [...WEATHERS, 'changing'].map(v => [v, WEATHER()[v]]), plan.changing ? 'changing' : s.weather,
          // Cloudy is the nearest to it, for an app that knows no changing weather (sky.js).
          v => (v === 'changing' ? put({ weather: 'clouds' }, { changing: course() }) : put({ weather: v }, { changing: undefined }))),
        plan.changing && h('p', { class: 'hint' }, T('Van helder naar bewolkt, een bui en weer droog: elke rit anders',
          'From clear to cloudy, a shower and dry again: different each ride')
          + (solo ? '.' : T(', voor iedereen in de groep gelijk.', ', the same for everyone in the group.')))),
      windField(plan.wind, wind => put({}, { wind })),
      h('p', { class: 'hint' }, T('Zomer, overdag, helder en geen wind, tot je iets anders kiest: dat blijft dan, rit na rit. ',
        'Summer, by day, clear and no wind, until you pick something else: that then stays, ride after ride. ')
        + (solo ? '' : T('Iedereen in de groep rijdt erin. ', 'Everyone in the group rides in it. '))
        + T('In de 2D- en de 3D-wereld; straatbeeld toont de foto’s zoals ze zijn. Welke je ziet, kies je bij Instellingen, onder Beeld.',
          'In the 2D and the 3D world; street view shows the photos as they are. Which you see, you choose in Settings, under View.')),
    ];
  });
}

// The wind: how hard, and with one where from, as on a compass: another side
// each ride in its middle, as at first.
const ROSE = [315, 0, 45, 270, null, 90, 225, 180, 135];
function windField(wind, put) {
  const force = T('Windkracht', 'Wind force'), from = T('Waar de wind vandaan komt', 'Where the wind comes from'), names = FROM();
  return [
    h('div', { class: 'field tall fifths' }, h('b', {}, force),
      choice(force, [[0, T('Geen', 'None')], ...FORCES.map(x => [x, String(x)])], wind?.bft || 0,
        bft => put(bft ? { ...(wind || { from: anyWay(), any: true }), bft } : undefined)),
      wind && h('p', { class: 'hint' }, T('Tegenwind remt, rugwind duwt, en bij zijwind rijdt een groep vanaf windkracht 4 in waaiers. Een rit met wind geeft geen records.',
        'A headwind slows you, a tailwind pushes, and in a side wind of force 4 or more a group rides in echelons. A ride with wind sets no records.'))),
    wind && h('div', { class: 'field tall rose' }, h('b', {}, from),
      choice(from, ROSE.map(x => [x, x === null ? T('Elke rit anders', 'Different each ride') : names[WAYS.indexOf(x)]]), wind.any ? null : wind.from,
        x => put(x === null ? { bft: wind.bft, from: anyWay(), any: true } : { bft: wind.bft, from: x }))),
  ];
}

const times = x => sharp(x) + '×';

// What street view shows.
const photos = () => T('Foto’s van de weg waar je rijdt, steeds de volgende; waar er geen is, de 3D-wereld.',
  'Photos of the road where you ride, each next one as you go; where there is none, the 3D world.');

// The picture: 2D, 3D or street view; with 3D its detail, how sharp it is drawn and its textures,
// with street view where the photos come from and what goes where. world:
// the route has a 3D world (else 3D is the drawn road too); street: photos
// may be shown on it.
export function viewField(app, draw, { world = true, street = true } = {}) {
  const v = picture();
  const all = sources(app.config);
  const views = [['2d', '2D'], ['3d', '3D'], all.length && ['street', T('Straatbeeld', 'Street view')]].filter(Boolean);
  const set = x => {
    if (x === 'street' && !store.get('told.street')) { streetSheet(app, () => set(x)); return; }
    setPicture(x); draw(); app.refresh();
  };
  return [
    h('div', { class: 'field tall' }, h('b', {}, T('Wereld', 'World')),
      choice(T('Wereld', 'World'), views, views.some(o => o[0] === v) ? v : '3d', set),
      h('p', { class: 'hint' }, v === '2d' ? T('De getekende weg: licht voor elk toestel.', 'The drawn road: light for every device.')
        : v === '3d' ? T('De wereld van de route, met zijn huizen, bomen en bergen.', 'The world of the route, with its houses, trees and mountains.')
          : photos(),
      !world && v !== '2d' && T(' Deze route heeft geen 3D-wereld: je ziet de getekende weg.', ' This route has no 3D world: you see the drawn road.'),
      !street && v === 'street' && T(' Een eigen GPX-route krijgt geen foto’s: hij kan bij je huis beginnen.',
        ' A GPX route of your own gets no photos: it may start at your home.')),
      !all.length && h('p', { class: 'hint' }, T('Straatbeeld biedt deze server niet aan.', 'This server does not offer street view.'))),
    v !== '2d' && h('div', { class: 'field' }, h('b', {}, 'Detail'),
      choice(T('Detail van de 3D-wereld', 'Detail of the 3D world'),
        [[0, T('Laag', 'Low')], [1, T('Normaal', 'Normal')], [2, T('Hoog', 'High')]], detail3d(),
        x => { store.set('detail3d', x); draw(); app.refresh(); })),
    v !== '2d' && h('div', { class: 'field tall' }, h('span', {}, h('b', {}, T('Scherpte', 'Sharpness')),
      h('small', {}, T(`Automatisch tekent zo fijn als je scherm, hier ${times(screenScale())}. Meer is fijner dan het scherm: gladdere randen, maar meer rekenwerk. `
        + 'Is het te zwaar, dan tekent hij vanzelf grover.',
      `Automatic draws as finely as your screen, here ${times(screenScale())}. More is finer than the screen: smoother edges, but more work. `
        + 'When it is too heavy, it draws coarser by itself.'))),
      h('div', { class: 'thirds' }, choice(T('Scherpte', 'Sharpness'), [[0, T('Automatisch', 'Automatic')], ...SCALES.map(x => [x, times(x)])], scale3d(),
        x => { store.set('scale3d', x || undefined); draw(); app.refresh(); }))),
    v !== '2d' && toggle(T('Texturen', 'Textures'),
      T('Gras, asfalt, baksteen, huid: beelden op de grond, de wegen, de huizen, de borden en de renners; uit: effen kleuren',
        'Grass, asphalt, brick, skin: pictures on the ground, the roads, the houses, the signs and the riders; off: plain colours'),
      textures3d(), x => { store.set('textures3d', x); draw(); app.refresh(); }),
    v === 'street' && all.length > 0 && streetField(app, draw),
  ];
}

// Where street view's photos come from, and what they get of you.
const SAID = () => ({
  open: T('Foto’s van vrijwilligers, van Mapillary en Panoramax. Ze krijgen je IP-adres en de stukken route die je rijdt.',
    'Photos by volunteers, from Mapillary and Panoramax. They get your IP address and the stretches of road you ride.'),
  google: T('Google heeft bijna elke weg. Google ziet dan je route en je IP-adres.', 'Google has nearly every road. Google then sees your route and your IP address.'),
});
const never = () => T(' Nooit bij een eigen GPX-route.', ' Never on a GPX route of your own.');

// The first time street view is chosen: what it shows, and what it sends
// where. Switched on here, it is the picture (on); closed, the picture
// stays, and the next choice of it asks again.
function streetSheet(app, on) {
  sheet(T('Straatbeeld', 'Street view'), (_, close) => [
    h('p', {}, photos()),
    h('p', { class: 'hint' }, SAID()[source(app.config)] + never()),
    h('div', { class: 'row' }, btn(T('Laat het uit', 'Keep it off'), close),
      btn(T('Zet het aan', 'Switch it on'), () => { store.set('told.street', true); close(); on(); }, { cls: 'go' })),
  ]);
}

// Street view: from where, what goes where, and the Mapillary token where
// the server has none.
function streetField(app, draw) {
  const all = sources(app.config), now = source(app.config);
  return [
    all.length > 1 && h('div', { class: 'field tall' }, h('b', {}, T('Foto’s van', 'Photos from')),
      choice(T('Foto’s van', 'Photos from'), [['open', T('Open foto’s', 'Open photos')], ['google', 'Google']], now,
        x => { saveMe({ street: x }); draw(); app.refresh(); })),
    h('p', { class: 'hint' }, SAID()[now] + never()),
    now === 'open' && !app.config.mapillary && tokenField(app, draw),
  ];
}

// The rider's own Mapillary token: the server has none, and without one
// only Panoramax answers, which has few photos.
function tokenField(app, draw) {
  const mine = store.get('mapillary') || '';
  const input = h('input', { class: 'text wide', value: mine, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'MLY|…',
    'aria-label': T('Je Mapillary-token', 'Your Mapillary token') });
  const save = () => {
    const t = input.value.trim();
    if (t && !validToken(t)) {
      note(T('Dit lijkt geen Mapillary-token: hij begint met MLY|.', 'This does not look like a Mapillary token: it starts with MLY|.'), { kind: 'bad' });
      return;
    }
    store.set('mapillary', t || undefined);
    note(t ? T('Je token staat erin.', 'Your token is in.') : T('Je token is weg.', 'Your token is gone.'));
    draw();
    app.refresh();
  };
  return h('div', { class: 'board alert token' },
    h('p', {}, mine ? T('Je eigen Mapillary-token staat erin. Mapillary weet daarmee ook dat jij het bent.',
      'Your own Mapillary token is in. With it, Mapillary also knows it is you.')
      : T('Deze server heeft geen Mapillary-token: je krijgt nu alleen de foto’s van Panoramax, en dat zijn er weinig. Met een eigen token krijg je die van Mapillary ook.',
        'This server has no Mapillary token: you now only get Panoramax’s photos, and they are few. With a token of your own you get Mapillary’s too.')),
    !mine && h('ol', { class: 'steps' },
      h('li', {}, T('Maak gratis een account op mapillary.com.', 'Make a free account at mapillary.com.')),
      h('li', {}, T('Ga naar mapillary.com/dashboard/developers en registreer een app: een naam, een korte beschrijving, en als website deze server.',
        'Go to mapillary.com/dashboard/developers and register an app: a name, a short description, and this server as its website.')),
      h('li', {}, T('Kopieer de Client Token (hij begint met MLY|) en plak hem hier.', 'Copy its Client Token (it starts with MLY|) and paste it here.'))),
    input,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn go', onclick: save }, T('Bewaar', 'Save')),
      mine && h('button', { type: 'button', class: 'btn', onclick: () => { input.value = ''; save(); } }, T('Wis', 'Remove'))),
    h('p', { class: 'hint' }, T('Hij blijft op dit toestel, ook buiten een back-up, en gaat alleen naar Mapillary, met elke vraag om foto’s.',
      'It stays on this device, also out of a backup, and goes only to Mapillary, with each question for photos.')));
}
