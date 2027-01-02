// The picture on the bike, and the sky in it. The picture is each rider's
// own, kept on this device: 2D (the drawn road), 3D (the world of the
// route), or street view (photos of the road, the 3D world where there are
// none). The sky (season, time of day, weather) and the wind go with the
// route: the host's, for the whole group (the plan's `sky`, `changing` where
// the weather changes on the way, and `wind`).
import { FORCES, SEASONS, TIMES, WAYS, WEATHERS, anyWay, course, keep, skyOf } from '../engine/sky.js';
import { me, saveMe, store } from '../store.js';
import { T, btn, choice, h, info, named, note, sheet, toggle } from '../ui.js';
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

const SEASON = () => ({ spring: T('Lente', 'Spring', 'Frühling', 'Printemps'),
  summer: T('Zomer', 'Summer', 'Sommer', 'Été'), autumn: T('Herfst', 'Autumn', 'Herbst', 'Automne'), winter: T('Winter', 'Winter', 'Winter', 'Hiver') });
const TIME = () => ({ morning: T('Ochtend', 'Morning', 'Morgens', 'Matin'), day: T('Overdag', 'Day', 'Tagsüber', 'Journée'), evening: T('Avond', 'Evening',
  'Abends', 'Soir') });
const WEATHER = () => ({ clear: T('Helder', 'Clear', 'Klar', 'Clair'), clouds: T('Bewolkt', 'Cloudy', 'Bewölkt', 'Nuageux'),
  fog: T('Mist', 'Fog', 'Neblig', 'Brouillard'), rain: T('Regen', 'Rain', 'Regnerisch', 'Pluie'),
  changing: T('Wisselend', 'Changing', 'Wechselhaft', 'Variable') });

// The eight of WAYS.
const FROM = () => [T('Noord', 'North', 'Nord', 'Nord'), T('Noordoost', 'Northeast', 'Nordost', 'Nord-est'), T('Oost', 'East', 'Ost', 'Est'),
  T('Zuidoost', 'Southeast', 'Südost', 'Sud-est'),
  T('Zuid', 'South', 'Süd', 'Sud'), T('Zuidwest', 'Southwest', 'Südwest', 'Sud-ouest'), T('West', 'West', 'West', 'Ouest'),
    T('Noordwest', 'Northwest', 'Nordwest', 'Nord-ouest')];
// "windkracht 5 uit het zuidwesten"; from any side, as it is another each ride: "windkracht 5".
const windText = ({ bft, from, any }) => {
  const way = !any && FROM()[WAYS.indexOf(from)]?.toLowerCase();
  return T(`windkracht ${bft}`, `wind force ${bft}`, `Windstärke ${bft}`, `vent de force ${bft}`) + (way ? T(` uit het ${way}en`, ` from the ${way}`,
    ` aus ${way[0].toUpperCase()}${way.slice(1)}`, `, secteur ${way}`) : '');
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
// who chooses it. o: {plan, own, lat, can, solo, set(plan), redraw} as planBoard
// has them; own: what the route proposes (skyWith in roads.js). Each rider's own picture is in the settings.
export function skyRow({ plan, own, lat, can, solo, set, redraw }) {
  return h(can ? 'button' : 'div', { type: can ? 'button' : null, class: 'pick', onclick: can ? () => skySheet({ plan, own, lat, solo, set, redraw }) : null },
    h('span', { class: 'grow' }, h('b', {}, skyText(plan, lat)),
      h('small', {}, can ? NAME() : NAME() + T(', van de host', ', the host’s', ', vom Host', ', choix de l’hôte'))),
    swatch(plan.sky, lat), can && h('em', {}, T('Wijzig', 'Change', 'Ändern', 'Modifier')));
}

// The season, the time of day, the weather and the wind.
const NAME = () => T('Seizoen, tijd, weer en wind', 'Season, time, weather and wind', 'Jahreszeit, Tageszeit, Wetter und Wind', 'Saison, heure, météo et vent');
function skySheet({ plan, own, lat, solo, set, redraw }) {
  sheet(NAME(), draw => {
    const s = skyOf(plan.sky, lat);
    const take = more => { plan = { ...plan, ...more }; set(plan); draw(); redraw?.(); };
    const put = (sky, more) => take({ sky: keep({ ...s, ...sky }), ...more });
    const best = 'sky' in own && skyText(own, lat), other = best !== skyText({ ...plan, wind: undefined }, lat);
    const row = (label, k, all, names) => h('div', { class: 'field tall' }, h('b', {}, label),
      choice(label, all.map(v => [v, names[v]]), s[k], v => put({ [k]: v })));
    return [
      // What the route proposes: in its place also while it is the one chosen, so that nothing moves under a finger.
      best && h(other ? 'button' : 'div', { type: other ? 'button' : null, class: 'pick', onclick: other ? () => take(own) : null },
        h('span', { class: 'grow' }, h('b', {}, best), h('small', {}, T('Voorstel voor deze route', 'Proposed for this route', 'Vorschlag für diese Strecke',
          'Proposé pour ce parcours'))), swatch(own.sky, lat), other && h('em', {}, T('Kies', 'Use', 'Nehmen', 'Choisir'))),
      row(T('Seizoen', 'Season', 'Jahreszeit', 'Saison'), 'season', SEASONS, SEASON()),
      row(T('Tijd van de dag', 'Time of day', 'Tageszeit', 'Heure du jour'), 'time', TIMES, TIME()),
      h('div', { class: 'field tall' }, named(T('Weer', 'Weather', 'Wetter', 'Météo'), info(T('Het weer van de rit', 'The weather of the ride',
        'Das Wetter der Fahrt', 'La météo de la sortie'),
        T('Elke route van ons komt met het seizoen, het uur en het weer waar hij om bekendstaat of waarin hij het mooist is. Wat je zelf kiest, blijft tot je '
          + 'een andere route kiest.',
          'Each of our routes comes with the season, the hour and the weather it is known for or looks best in. What you choose yourself stays until you choose '
            + 'another route.',
          'Jede unserer Strecken kommt mit der Jahreszeit, der Stunde und dem Wetter, für die sie bekannt ist oder in denen sie am schönsten aussieht. Was du '
            + 'selbst wählst, bleibt, bis du eine andere Strecke wählst.',
          'Chacun de nos parcours vient avec la saison, l’heure et la météo pour lesquelles il est connu ou qui le montrent le mieux. Ce que tu choisis '
            + 'toi-même reste jusqu’à ce que tu choisisses un autre parcours.'),
        T('Er is geen wind tot je hem kiest; die blijft dan, rit na rit.', 'There is no wind until you choose one; it then stays, ride after ride.',
          'Es gibt keinen Wind, bis du einen wählst; der bleibt dann, Fahrt um Fahrt.', 'Il n’y a pas de vent jusqu’à ce que tu en choisisses un ; il reste alors, '
            + 'sortie après sortie.'),
        T('Wisselend gaat van helder naar bewolkt, een bui en weer droog: elke rit anders.', 'Changing goes from clear to cloudy, a shower and dry again: different each ride.',
          'Wechselhaft geht von klar zu bewölkt, einem Schauer und wieder trocken: jede Fahrt anders.',
          'Variable passe du ciel clair aux nuages, une averse, puis de nouveau sec : différent à chaque sortie.'),
        !solo && T('Iedereen in de groep rijdt in hetzelfde weer.', 'Everyone in the group rides in the same weather.',
          'Alle in der Gruppe fahren im selben Wetter.', 'Tout le groupe roule sous la même météo.'),
        T('Je ziet het in de 2D- en de 3D-wereld; straatbeeld toont de foto’s zoals ze zijn. Welke je ziet, kies je bij Instellingen, onder Beeld.',
          'You see it in the 2D and the 3D world; street view shows the photos as they are. Which you see, you choose in Settings, under View.',
          'Du siehst es in der 2D- und der 3D-Welt; Straßenbilder zeigen die Fotos, wie sie sind. Welche du siehst, wählst du in den Einstellungen unter Ansicht.',
          'Tu la vois dans les mondes 2D et 3D ; la vue de rue montre les photos telles quelles. Tu choisis ce que tu vois dans les Réglages, sous Image.'))),
        choice(T('Weer', 'Weather', 'Wetter', 'Météo'), [...WEATHERS, 'changing'].map(v => [v, WEATHER()[v]]), plan.changing ? 'changing' : s.weather,
          // Cloudy is the nearest to it, for an app that knows no changing weather (sky.js).
          v => (v === 'changing' ? put({ weather: 'clouds' }, { changing: course() }) : put({ weather: v }, { changing: undefined })))),
      windField(plan.wind, wind => put({}, { wind })),
    ];
  });
}

// The wind: how hard, and with one where from, as on a compass: another side
// each ride in its middle, as at first.
const ROSE = [315, 0, 45, 270, null, 90, 225, 180, 135];
function windField(wind, put) {
  const force = T('Windkracht', 'Wind force', 'Windstärke', 'Force du vent'), from = T('Waar de wind vandaan komt', 'Where the wind comes from',
    'Woher der Wind kommt', 'D’où vient le vent'), names = FROM();
  return [
    h('div', { class: 'field tall fifths' }, named(force,
      T('Tegenwind remt, rugwind duwt, en bij zijwind rijdt een groep vanaf windkracht 4 in waaiers.',
        'A headwind slows you, a tailwind pushes, and in a side wind of force 4 or more a group rides in echelons.',
        'Gegenwind bremst, Rückenwind schiebt, und bei Seitenwind fährt eine Gruppe ab Windstärke 4 in Windstaffeln.',
        'Le vent de face freine, le vent de dos pousse, et par vent de côté, dès la force 4, un groupe roule en éventails.')),
      choice(force, [[0, T('Geen', 'None', 'Ohne', 'Nul')], ...FORCES.map(x => [x, String(x)])], wind?.bft || 0,
        bft => put(bft ? { ...(wind || { from: anyWay(), any: true }), bft } : undefined)),
      wind && h('p', { class: 'hint' }, T('Een rit met wind geeft geen records.', 'A ride with wind sets no records.',
        'Eine Fahrt mit Wind gibt keine Rekorde.', 'Une sortie avec du vent ne donne pas de records.'))),
    wind && h('div', { class: 'field tall rose' }, h('b', {}, from),
      choice(from, ROSE.map(x => [x, x === null ? T('Elke rit anders', 'Different each ride', 'Jede Fahrt anders', 'Différent à chaque sortie')
        : names[WAYS.indexOf(x)]]), wind.any ? null : wind.from,
        x => put(x === null ? { bft: wind.bft, from: anyWay(), any: true } : { bft: wind.bft, from: x }))),
  ];
}

const times = x => sharp(x) + '×';

// What street view shows.
const photos = () => T('Foto’s van de weg waar je rijdt, steeds de volgende; waar er geen is, de 3D-wereld.',
  'Photos of the road where you ride, each next one as you go; where there is none, the 3D world.',
  'Fotos der Straße, auf der du fährst, immer das nächste; wo es keins gibt, die 3D-Welt.',
  'Des photos de la route où tu roules, l’une après l’autre ; là où il n’y en a pas, le monde 3D.');

// The picture: 2D, 3D or street view; with 3D its detail, how sharp it is drawn and its textures,
// with street view where the photos come from and what goes where. world:
// the route has a 3D world (else 3D is the drawn road too); street: photos
// may be shown on it.
export function viewField(app, draw, { world = true, street = true } = {}) {
  const v = picture();
  const all = sources(app.config);
  const views = [['2d', '2D'], ['3d', '3D'], all.length && ['street', T('Straatbeeld', 'Street view', 'Straßenbilder', 'Vue de rue')]].filter(Boolean);
  const set = x => {
    if (x === 'street' && !store.get('told.street')) { streetSheet(app, () => set(x)); return; }
    setPicture(x); draw(); app.refresh();
  };
  const without = (!world && v !== '2d' && T('Deze route heeft geen 3D-wereld: je ziet de getekende weg.', 'This route has no 3D world: you see the drawn road.',
    'Diese Strecke hat keine 3D-Welt: Du siehst die gezeichnete Straße.', 'Ce parcours n’a pas de monde 3D : tu vois la route dessinée.'))
    || (!street && v === 'street' && T('Een eigen GPX-route krijgt geen foto’s: hij kan bij je huis beginnen.',
      'A GPX route of your own gets no photos: it may start at your home.',
      'Eine eigene GPX-Strecke bekommt keine Fotos: Sie kann bei dir zu Hause beginnen.',
      'Un parcours GPX à toi n’a pas de photos : il peut partir de chez toi.'));
  return [
    h('div', { class: 'field tall' }, named(T('Wereld', 'World', 'Welt', 'Monde'), info(T('Wereld', 'World', 'Welt', 'Monde'),
      T('2D: de getekende weg, licht voor elk toestel.', '2D: the drawn road, light for every device.',
        '2D: die gezeichnete Straße, leicht für jedes Gerät.', '2D : la route dessinée, légère pour tout appareil.'),
      T('3D: de wereld van de route, met zijn huizen, bomen en bergen.', '3D: the world of the route, with its houses, trees and mountains.',
        '3D: die Welt der Strecke, mit ihren Häusern, Bäumen und Bergen.',
        '3D : le monde du parcours, avec ses maisons, ses arbres et ses montagnes.'),
      all.length ? T('Straatbeeld: ', 'Street view: ', 'Straßenbilder: ', 'Vue de rue : ')
        + photos() : T('Straatbeeld biedt deze server niet aan.', 'This server does not offer street view.',
          'Straßenbilder bietet dieser Server nicht an.', 'Ce serveur ne propose pas la vue de rue.'))),
      choice(T('Wereld', 'World', 'Welt', 'Monde'), views, views.some(o => o[0] === v) ? v : '3d', set),
      without && h('p', { class: 'hint' }, without)),
    v !== '2d' && h('div', { class: 'field' }, h('b', {}, T('Detail', 'Detail', 'Details', 'Détails')),
      choice(T('Detail van de 3D-wereld', 'Detail of the 3D world', 'Details der 3D-Welt', 'Détail du monde 3D'),
        [[0, T('Laag', 'Low', 'Niedrig', 'Bas')], [1, T('Normaal', 'Normal', 'Normal', 'Normal')], [2, T('Hoog', 'High', 'Hoch', 'Haut')]], detail3d(),
        x => { store.set('detail3d', x); draw(); app.refresh(); })),
    v !== '2d' && h('div', { class: 'field tall' }, named(T('Scherpte', 'Sharpness', 'Schärfe', 'Netteté'),
      T(`Hoeveel beeldpunten je toestel tekent. Automatisch kiest wat bij je scherm past, hier ${times(screenScale())}, en maakt het beeld zo scherp als je scherm. `
        + 'Meer geeft meer detail en gladdere randen, maar ook meer rekenwerk. Is het te zwaar, dan tekent hij vanzelf grover.',
      `How many pixels your device draws. Automatic picks what suits your screen, here ${times(screenScale())}, and makes the picture as sharp as your screen. `
        + 'More gives more detail and smoother edges, but also more work. When it is too heavy, it draws coarser by itself.',
      `Wie viele Bildpunkte dein Gerät zeichnet. Automatisch wählt, was zu deinem Bildschirm passt, hier ${times(screenScale())}, und macht das Bild so scharf wie `
        + 'deinen Bildschirm. Mehr bringt mehr Details und glattere Kanten, aber auch mehr Rechenarbeit. Ist es zu schwer, wird von selbst gröber gezeichnet.',
      `Le nombre de pixels que ton appareil dessine. Automatique choisit ce qui convient à ton écran, ici ${times(screenScale())}, et rend l’image aussi nette que `
        + 'ton écran. Plus de pixels, c’est plus de détails et des bords plus lisses, mais aussi plus de calcul. Si c’est trop lourd, le dessin devient plus '
        + 'grossier de lui-même.')),
      h('div', { class: 'thirds' }, choice(T('Scherpte', 'Sharpness', 'Schärfe', 'Netteté'),
        [[0, T('Automatisch', 'Automatic', 'Automatisch', 'Automatique')], ...SCALES.map(x => [x, times(x)])], scale3d(),
        x => { store.set('scale3d', x || undefined); draw(); app.refresh(); }))),
    v !== '2d' && toggle(T('Texturen', 'Textures', 'Texturen', 'Textures'),
      T('Gras, asfalt, baksteen, huid: beelden op de grond, de wegen, de huizen, de borden en de renners. Uit: effen kleuren.',
        'Grass, asphalt, brick, skin: pictures on the ground, the roads, the houses, the signs and the riders. Off: plain colours.',
        'Gras, Asphalt, Backstein, Haut: Bilder auf dem Boden, den Straßen, den Häusern, den Schildern und den Fahrern. Aus: einfarbig.',
        'Herbe, asphalte, brique, peau : des images sur le sol, les routes, les maisons, les panneaux et les cyclistes. Désactivé : couleurs unies.'),
      textures3d(), x => { store.set('textures3d', x); draw(); app.refresh(); }),
    v === 'street' && all.length > 0 && streetField(app, draw),
  ];
}

// Where street view's photos come from, and what they get of you.
const SAID = () => ({
  open: T('Foto’s van vrijwilligers, van Mapillary en Panoramax. Ze krijgen je IP-adres en de stukken route die je rijdt.',
    'Photos by volunteers, from Mapillary and Panoramax. They get your IP address and the stretches of road you ride.',
    'Fotos von Freiwilligen, von Mapillary und Panoramax. Sie bekommen deine IP-Adresse und die Streckenabschnitte, die du fährst.',
    'Des photos de bénévoles, de Mapillary et Panoramax. Ils reçoivent ton adresse IP et les portions de route que tu parcours.'),
  google: T('Google heeft bijna elke weg. Google ziet dan je route en je IP-adres.', 'Google has nearly every road. Google then sees your route and your IP address.',
    'Google hat fast jede Straße. Google sieht dann deine Strecke und deine IP-Adresse.',
    'Google a presque toutes les routes. Google voit alors ton parcours et ton adresse IP.'),
});
const never = () => T(' Nooit bij een eigen GPX-route.', ' Never on a GPX route of your own.',
  ' Nie bei einer eigenen GPX-Strecke.', ' Jamais sur un parcours GPX à toi.');

// The first time street view is chosen: what it shows, and what it sends
// where. Switched on here, it is the picture (on); closed, the picture
// stays, and the next choice of it asks again.
function streetSheet(app, on) {
  sheet(T('Straatbeeld', 'Street view', 'Straßenbilder', 'Vue de rue'), (_, close) => [
    h('p', {}, photos()),
    h('p', { class: 'hint' }, SAID()[source(app.config)] + never()),
    h('div', { class: 'row' }, btn(T('Laat het uit', 'Keep it off', 'Auslassen', 'Laisser désactivé'), close),
      btn(T('Zet het aan', 'Switch it on', 'Einschalten', 'Activer'), () => { store.set('told.street', true); close(); on(); }, { cls: 'go' })),
  ]);
}

// Street view: from where, what goes where, and the Mapillary token where
// the server has none.
function streetField(app, draw) {
  const all = sources(app.config), now = source(app.config);
  return [
    all.length > 1 && h('div', { class: 'field tall' }, h('b', {}, T('Foto’s van', 'Photos from', 'Fotos von', 'Photos de')),
      choice(T('Foto’s van', 'Photos from', 'Fotos von', 'Photos de'), [['open', T('Open foto’s', 'Open photos', 'Offene Fotos', 'Photos libres')],
        ['google', 'Google']], now,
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
    'aria-label': T('Je Mapillary-token', 'Your Mapillary token', 'Dein Mapillary-Token', 'Ton jeton Mapillary') });
  const save = () => {
    const t = input.value.trim();
    if (t && !validToken(t)) {
      note(T('Dit lijkt geen Mapillary-token: hij begint met MLY|.', 'This does not look like a Mapillary token: it starts with MLY|.',
        'Das sieht nicht nach einem Mapillary-Token aus: Es beginnt mit MLY|.',
        'Cela ne ressemble pas à un jeton Mapillary : il commence par MLY|.'), { kind: 'bad' });
      return;
    }
    store.set('mapillary', t || undefined);
    note(t ? T('Je token staat erin.', 'Your token is in.', 'Dein Token ist eingetragen.', 'Ton jeton est enregistré.') : T('Je token is weg.', 'Your token is gone.',
      'Dein Token ist weg.', 'Ton jeton est retiré.'));
    draw();
    app.refresh();
  };
  return h('div', { class: 'board alert token' },
    h('p', {}, mine ? T('Je eigen Mapillary-token staat erin. Mapillary weet daarmee ook dat jij het bent.',
      'Your own Mapillary token is in. With it, Mapillary also knows it is you.',
      'Dein eigenes Mapillary-Token ist eingetragen. Damit weiß Mapillary auch, dass du es bist.',
      'Ton propre jeton Mapillary est enregistré. Mapillary sait ainsi aussi que c’est toi.')
      : T('Deze server heeft geen Mapillary-token: je krijgt nu alleen de foto’s van Panoramax, en dat zijn er weinig. Met een eigen token krijg je die van Mapillary ook.',
        'This server has no Mapillary token: you now only get Panoramax’s photos, and they are few. With a token of your own you get Mapillary’s too.',
        'Dieser Server hat kein Mapillary-Token: Du bekommst jetzt nur die Fotos von Panoramax, und das sind wenige. Mit einem eigenen Token bekommst du die von '
          + 'Mapillary auch.',
        'Ce serveur n’a pas de jeton Mapillary : tu n’as pour l’instant que les photos de Panoramax, et il y en a peu. Avec ton propre jeton, tu as aussi celles '
          + 'de Mapillary.')),
    !mine && h('ol', { class: 'steps' },
      h('li', {}, T('Maak gratis een account op mapillary.com.', 'Make a free account at mapillary.com.',
        'Leg kostenlos ein Konto auf mapillary.com an.', 'Crée un compte gratuit sur mapillary.com.')),
      h('li', {}, T('Ga naar mapillary.com/dashboard/developers en registreer een app: een naam, een korte beschrijving, en als website deze server.',
        'Go to mapillary.com/dashboard/developers and register an app: a name, a short description, and this server as its website.',
        'Geh zu mapillary.com/dashboard/developers und registriere eine App: ein Name, eine kurze Beschreibung und als Website dieser Server.',
        'Va sur mapillary.com/dashboard/developers et enregistre une application : un nom, une courte description, et ce serveur comme site web.')),
      h('li', {}, T('Kopieer de Client Token (hij begint met MLY|) en plak hem hier.', 'Copy its Client Token (it starts with MLY|) and paste it here.',
        'Kopiere das Client Token (es beginnt mit MLY|) und füge es hier ein.', 'Copie le Client Token (il commence par MLY|) et colle-le ici.'))),
    input,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn go', onclick: save }, T('Bewaar', 'Save', 'Speichern', 'Enregistrer')),
      mine && h('button', { type: 'button', class: 'btn', onclick: () => { input.value = ''; save(); } }, T('Wis', 'Remove', 'Entfernen', 'Effacer'))),
    h('p', { class: 'hint' }, T('Hij blijft op dit toestel, ook buiten een back-up, en gaat alleen naar Mapillary, met elke vraag om foto’s.',
      'It stays on this device, also out of a backup, and goes only to Mapillary, with each question for photos.',
      'Es bleibt auf diesem Gerät, auch außerhalb eines Backups, und geht nur an Mapillary, mit jeder Anfrage nach Fotos.',
      'Il reste sur cet appareil, hors des sauvegardes aussi, et ne va qu’à Mapillary, avec chaque demande de photos.')));
}
