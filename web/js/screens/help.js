// Help, behind the ? on the home screen: what the words mean, how a trainer
// connects, the apps for a phone or tablet, the rides, and what goes where.
import { me } from '../store.js';
import * as icu from '../intervals.js';
import { T, btn, h, sheet } from '../ui.js';
import { APP } from '../where.js';
import { glossary } from '../words.js';
import { linkSheet } from './links.js';
import { picture } from './picture.js';

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const apple = () => /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const device = () => (/iPhone/.test(navigator.userAgent) ? 'iPhone' : 'iPad');

// The topics: [key, name, what it is about, open]. The iPhone and the
// Android app only where this server offers them, and not in an app itself.
const TOPICS = app => [
  ['words', T('Wat betekent wat?', 'What does what mean?'), T('FTP, zones, ERG, uit de wind en meer', 'FTP, zones, ERG, out of the wind and more'), () => glossary()],
  ['trainer', T('Je trainer verbinden', 'Connecting your trainer'), T('Bluetooth, welke browser, en als het niet lukt', 'Bluetooth, which browser, and when it does not work'),
    () => trainerSheet(app)],
  !APP && app.config.ios && ['iphone', T('Op een iPhone of iPad', 'On an iPhone or iPad'), T('De Waaier-app, stap voor stap', 'The Waaier app, step by step'),
    () => appSheet(app.config.ios, apple() ? device() : 'iPhone')],
  !APP && app.config.android && ['android', T('Op een Android-telefoon of -tablet', 'On an Android phone or tablet'),
    T('De Waaier-app, stap voor stap', 'The Waaier app, step by step'), () => androidSheet(app.config.android)],
  ['rides', T('Je ritten', 'Your rides'), T('Bewaard, verstuurd, naar een ander apparaat', 'Kept, sent, moved to another device'), () => ridesSheet(app)],
  ['where', T('Wat gaat waarheen', 'What goes where'), T('Wie wat ziet van jou en je ritten', 'Who sees what of you and your rides'),
    () => sheet(T('Wat gaat waarheen', 'What goes where'), () => where(app))],
].filter(Boolean);

// The list of topics; or one of them at once (topic: its key).
export function helpSheet(app, topic) {
  const t = topic && TOPICS(app).find(x => x[0] === topic);
  if (t) { t[3](); return; }
  sheet(T('Hulp', 'Help'), () => [
    TOPICS(app).map(([key, name, sub, open]) => h('div', { class: 'list-row' }, h('button', { type: 'button', class: 'pick', 'data-topic': key, onclick: open },
      h('span', { class: 'grow' }, h('b', {}, name), h('small', {}, sub))))),
    h('p', { class: 'hint' }, `Waaier ${(APP || app.config).version || ''}. `,
      T('Gratis voor iedereen die er geen geld mee verdient. De broncode staat op ', 'Free for everyone who makes no money with it. The source is on '),
      link('https://github.com/jaapkroe/waaier', 'GitHub'), T('. Wat van anderen is, staat bij de ', '. What others made is listed with the '),
      h('a', { href: '/notices.txt', onclick: e => { e.preventDefault(); notices(); } }, T('licenties', 'licences')), '.'),
  ]);
}

// A long line of a text file goes on in the next one, unless it ends in an address: whole again, for a narrow screen.
const unwrap = t => t.replace(/([^\n]{60,})\n(?=\S)/g, (line, words) => (/https?:\S+$/.test(words) ? line : words + ' '));

// What others made and under which licence: web/notices.txt, read here, as an
// app has no window beside its own to open it in.
function notices() {
  let text = '';
  sheet(T('Licenties', 'Licences'), draw => {
    if (!text) fetch('/notices.txt').then(r => (r.ok ? r.text() : '')).then(t => { if (t) { text = unwrap(t); draw(); } }).catch(() => {});
    return h('p', { class: 'notices' }, text);
  });
}

// How a trainer connects, and what does not work.
function trainerSheet(app) {
  sheet(T('Je trainer verbinden', 'Connecting your trainer'), (_, close) => [
    h('ol', { class: 'how' },
      h('li', {}, T('Zet je trainer aan en trap even, dan is hij wakker.', 'Switch your trainer on and pedal a little, so that it is awake.')),
      h('li', {}, T('Tik op het beginscherm op Trainer verbinden, en dan bij Trainer op Verbinden.',
        'On the home screen tap Connect your trainer, and then Connect by Trainer.')),
      h('li', {}, T('Kies je trainer in de lijst die verschijnt. Een hartslagband, trapfrequentiemeter of vermogensmeter verbind je net zo.',
        'Pick your trainer in the list that appears. A heart rate strap, cadence sensor or power meter connects the same way.'))),
    h('p', {}, T('Dit gaat via Bluetooth, niet via ANT+. Een trainer praat met één app tegelijk: sluit Zwift en Tacx Training ook op je andere apparaten.',
      'This uses Bluetooth, not ANT+. A trainer talks to one app at a time: close Zwift and Tacx Training on your other devices too.')),
    h('p', {}, APP ? T('Het kan met deze app, en met Chrome of Edge op een computer.', 'It works with this app, and with Chrome or Edge on a computer.')
      : T('Het kan met Chrome of Edge, op een computer of een Android-telefoon, en met de Waaier-app op een iPhone of iPad.',
        'It works with Chrome or Edge, on a computer or an Android phone, and with the Waaier app on an iPhone or iPad.')),
    // The road's surface: what every trainer that follows the route does, and the NEO's own.
    h('p', {}, T('Klinkers, grind en onverhard rollen zwaarder: een trainer die de route volgt, wordt daar zwaarder. Alleen een Tacx NEO laat je het wegdek ook voelen: '
      + 'hij trilt erop. Andere trainers kunnen dat niet.',
    'Cobbles, gravel and dirt roll heavier: a trainer that follows the route gets heavier there. Only a Tacx NEO also lets you feel the road: '
      + 'it shakes on them. Other trainers cannot.')),
    h('p', {}, T('Sturen (Zwift Ride, Elite Sterzo) en de knoppen van een Zwift Ride, Click of Play werken in Waaier niet: hun makers houden geheim hoe ze praten. '
      + 'Schakelen kan op het scherm: zet Virtuele versnellingen aan bij Instellingen, onder De trainer.',
    'Steering (Zwift Ride, Elite Sterzo) and the buttons of a Zwift Ride, Click or Play do not work in Waaier: their makers keep how they talk closed. '
      + 'You can shift on the screen: turn on Virtual gears in Settings, under The trainer.')),
    h('p', { class: 'hint' }, T('Staat je trainer niet in de lijst, tik dan op ‘Trainer niet in de lijst? Toon alles’. Werkt het nog niet, '
      + 'kopieer dan daar het logboek en stuur het mee met je vraag.',
    'Is your trainer not in the list, tap ‘Trainer not listed? Show all’. If it still does not work, copy the log there and send it along with your question.')),
    btn(T('Trainer verbinden', 'Connect your trainer'), () => { close(); app.sensors(); }, { cls: 'go wide' }),
  ]);
}

// The rides: where they are, and where they may go.
function ridesSheet(app) {
  sheet(T('Je ritten', 'Your rides'), (_, close) => [
    h('p', {}, T('Je ritten en instellingen staan op dit apparaat. Na een rit zie je je getallen, en zet je hem met een tik op Strava, '
      + 'intervals.icu of je eigen Endurain, als je die hebt gekoppeld. Of je bewaart het FIT-bestand, voor elke app die het leest.',
    'Your rides and settings are on this device. After a ride you see your numbers, and a tap puts it on Strava, intervals.icu '
      + 'or your own Endurain, once you linked them. Or you save the FIT file, for any app that reads it.')
      + (app.config.games ? T(' Wat deze server van je ritten bijhoudt, staat bij Wat gaat waarheen.', ' What this server keeps of your rides is under What goes where.')
        : '')),
    h('p', {}, T('Een back-up van al je ritten en instellingen, of ze naar een ander apparaat zetten: bij Mijn ritten.',
      'A backup of all your rides and settings, or moving them to another device: in My rides.')),
    h('div', { class: 'row two' }, btn(T('Mijn ritten', 'My rides'), () => { close(); app.go('rides'); }, { ic: 'list' }),
      btn(T('Koppelen', 'Link accounts'), () => { close(); linkSheet(app); }, { ic: 'link' })),
  ]);
}

// Honestly, who sees what. The STUN servers are the server's (GET /api/config).
function where(app) {
  const stun = [...new Set((app.config.stun || []).map(u => u.replace(/^stuns?:/, '').replace(/:\d+$/, '')))].join(', ');
  return h('ul', { class: 'how hint' }, [
    T('Je ritten en instellingen staan op dit apparaat. Een groep bestaat alleen in het geheugen van de server.',
      'Your rides and settings are on this device. A group lives only in the server’s memory.'),
    // The game log (server -games): what the server keeps, or that it keeps nothing.
    app.config.games
      ? T('Van elke groepsrit, en van elke rit alleen die je bewaart, houdt deze server twaalf maanden bij wie reed, wanneer, welke route en '
        + 'training en hoe ver: je naam, je IP-adres en je browser. Van een eigen route of training niet de naam. Niet wie alleen kijkt of coacht.',
      'Of each group ride, and of each ride alone that you keep, this server keeps for twelve months who rode, when, which route and '
        + 'workout and how far: your name, your IP address and your browser. Of your own route or workout not its name. '
        + 'Not who only watches or coaches.')
      : T('Deze server bewaart niets van je ritten, ook niet van een groepsrit.', 'This server keeps nothing of your rides, not of a group ride either.'),
    T('Je groep ziet je naam, FTP, maximale hartslag en drempelhartslag, hoe je renner eruitziet, en onderweg je vermogen, trapfrequentie, hartslag '
      + 'en waar je rijdt. '
      + 'Je gewicht en leeftijd niet. Een geschatte FTP is afgerond op 25 W, en een geschatte maximale hartslag krijgt de groep niet: ze komen uit je gewicht en je leeftijd. '
      + 'Maar in een rit op echte watts (een wedstrijd, of niet op FTP %-niveau) is je gewicht terug te rekenen uit je vermogen en je snelheid.',
    'Your group sees your name, FTP, maximum and threshold heart rate, how your rider looks, and on the way your power, cadence, heart rate and where you ride. '
      + 'Not your weight and age. An estimated FTP is rounded to 25 W, and the group does not get an estimated maximum heart rate: they come from your weight and your age. '
      + 'But in a ride on real watts (a race, or not on the FTP % level) your weight can be worked out from your power and your speed.'),
    T('Na een rit in een groep krijgt de groep je rit in een paar getallen: tijd, afstand, gemiddeld en genormaliseerd vermogen, hartslag, '
      + 'de tijd op je doel en in elke zone. Tot de volgende rit begint, en zonder je spoor. Verwijder je de rit bij het stoppen, dan niet.',
    'After a ride in a group, the group gets your ride in a few numbers: time, distance, average and normalized power, heart rate, '
      + 'the time on your target and in each zone. Until the next ride starts, and without your track. Not if you delete the ride when you stop.'),
    // Each street view the server offers, chosen or not.
    app.config.photos && T('Straatfoto’s, als je bij Wereld Straatbeeld kiest: Mapillary en Panoramax krijgen je IP-adres en de stukken route die je rijdt. '
      + 'Met een eigen Mapillary-token weet Mapillary ook dat jij het bent.',
    'Street photos, if you choose Street view under World: Mapillary and Panoramax get your IP address and the stretches of road you ride. '
      + 'With a Mapillary token of your own, Mapillary also knows it is you.')
      + (picture() === 'street' && me.street !== 'google' ? T(' Ze staan aan.', ' They are on.') : ''),
    app.config.google && T('Google, als je het kiest bij Straatbeeld: Google ziet je route en je IP-adres.',
      'Google, if you choose it under Street view: Google sees your route and your IP address.')
      + (picture() === 'street' && me.street === 'google' ? T(' Het staat aan.', ' It is on.') : ''),
    // The map under a ride or a route: its tiles through the server (GET /api/tiles).
    app.config.tiles && T(`De kaart onder een rit of een route haalt deze server bij ${app.config.tiles.host}: alleen de stukjes van waar je reed `
      + 'of de route gaat, zonder je IP-adres. Hij bewaart ze vier weken, zonder wie ze vroeg.',
    `This server fetches the map under a ride or a route from ${app.config.tiles.host}: only the pieces of where you rode or the route goes, `
      + 'without your IP address. It keeps them four weeks, without who asked for them.'),
    T('Bellen gaat versleuteld van toestel naar toestel. Wie meebelt, ziet daarbij je IP-adres',
      'A call goes encrypted from device to device. Whoever is in it sees your IP address')
      + (stun ? T(`, en de STUN-server (${stun}) ook.`, `, and so does the STUN server (${stun}).`) : '.'),
    T('Naar Strava, intervals.icu of je Endurain gaat een rit alleen als jij hem stuurt, of vanzelf als je dat kiest. '
      + 'Wat je daarvoor koppelt, je sleutels en je eigen Strava-app, blijft op dit apparaat: de server geeft het alleen door.',
    'A ride goes to Strava, intervals.icu or your Endurain only when you send it, or by itself if you choose so. '
      + 'What you link for it, your keys and your own Strava app, stays on this device: the server only passes it on.'),
    icu.linked() && T('Is intervals.icu gekoppeld, dan haalt Trainingen daar je training van vandaag op.',
      'With intervals.icu connected, Workouts fetches your workout of today from there.'),
  ].filter(Boolean).map(x => h('li', {}, x)));
}

// The app on an iPhone or iPad, step by step: from TestFlight (Apple's
// app for apps on trial), or from the App Store once it is there. ios: the
// server's link to it (IOS_APP_URL).
const FLIGHT = 'https://apps.apple.com/app/testflight/id899247664';
export const testflight = ios => /^https:\/\/testflight\.apple\.com\//.test(ios || '');
export function appSheet(ios, device) {
  const flight = testflight(ios);
  sheet(T(`De Waaier-app op je ${device}`, `The Waaier app on your ${device}`), () => [
    h('p', {}, T('De app is deze zelfde Waaier, met Bluetooth erbij; alleen rijden kan er ook zonder internet mee. ',
      'The app is this same Waaier, with Bluetooth added; riding alone works in it without internet too. '),
      flight ? T('Hij staat nog niet in de App Store: je krijgt hem via TestFlight, de app van Apple zelf om apps uit te proberen voor ze in de winkel staan. '
        + 'Het is gratis, en een account bij Waaier is er niet voor nodig.',
      'It is not in the App Store yet: you get it through TestFlight, Apple’s own app to try apps before they are in the store. '
        + 'It is free, and needs no account with Waaier.') : ''),
    h('ol', { class: 'how' },
      flight && h('li', {}, T('Installeer TestFlight uit de App Store: ', 'Install TestFlight from the App Store: '),
        link(FLIGHT, T('TestFlight in de App Store', 'TestFlight in the App Store')), '.'),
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

// The app on Android, step by step: an apk, installed by hand. at: the
// server's link to it (ANDROID_APP_URL). Chrome there connects a trainer as
// well, so nobody needs the app.
function androidSheet(at) {
  sheet(T('De Waaier-app voor Android', 'The Waaier app for Android'), () => [
    h('p', {}, T('De app is deze zelfde Waaier, over het hele scherm en ook zonder internet: dan kun je alleen rijden. Het hoeft niet: in Chrome werkt je trainer ook.',
      'The app is this same Waaier, over the whole screen and without internet too: you can ride alone then. You do not need it: your trainer works in Chrome as well.')),
    h('ol', { class: 'how' },
      h('li', {}, T('Download de app met de knop hieronder. Hij komt niet uit de Play Store, dus je telefoon vraagt of je dat zeker weet.',
        'Download the app with the button below. It does not come from the Play Store, so your phone asks whether you are sure.')),
      h('li', {}, T('Open het bestand. Vraagt Android of je browser apps mag installeren, sta dat dan toe, en tik op Installeren.',
        'Open the file. When Android asks whether your browser may install apps, allow it, and tap Install.')),
      h('li', {}, T('Open Waaier en tik op Trainer verbinden. Vraagt hij naar apparaten in de buurt, zeg dan ja: dat is Bluetooth.',
        'Open Waaier and tap Connect your trainer. When it asks for nearby devices, say yes: that is Bluetooth.'))),
    h('a', { class: 'btn go wide', href: at, target: '_blank', rel: 'noopener' }, T('Download de app', 'Download the app')),
    h('p', { class: 'hint' }, T('Een nieuwe versie zet je er net zo overheen: je ritten blijven staan. Wat je in de browser hebt, zet je over met een back-up, bij Mijn ritten.',
      'A new version goes over it the same way: your rides stay. What you have in the browser you move with a backup, in My rides.')),
  ]);
}
