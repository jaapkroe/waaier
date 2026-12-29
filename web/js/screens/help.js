// Help, behind the ? on the home screen: how to start, a trainer, the ride
// screen, riding together, a look of your own, the apps for a phone or tablet,
// the rides, who sees what, and the words (words.js).
import { me } from '../store.js';
import * as icu from '../intervals.js';
import { T, btn, h, sheet } from '../ui.js';
import { APP } from '../where.js';
import { glossary } from '../words.js';
import { linkSheet } from './links.js';
import { picture } from './picture.js';
import { safety } from '../main.js';

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const apple = () => /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const device = () => (/iPhone/.test(navigator.userAgent) ? 'iPhone' : 'iPad');

// A sheet of short tips: [what, how], the first bold.
const tips = list => h('ul', { class: 'how' }, list.filter(Boolean).map(([what, how]) => h('li', {}, h('b', {}, what), ' ', how)));

// The topics: [key, name, what it is about, open]. The iPhone and the
// Android app only where this server offers them, and not in an app itself.
const TOPICS = app => [
  ['start', T('Zo begin je', 'Getting started'), T('In vier stappen op de fiets', 'On the bike in four steps'), () => startSheet(app)],
  ['trainer', T('Je trainer verbinden', 'Connecting your trainer'), T('Bluetooth, welke browser, en als het niet lukt', 'Bluetooth, which browser, and when it does not work'),
    () => trainerSheet(app)],
  !APP && app.config.ios && ['iphone', T('Op een iPhone of iPad', 'On an iPhone or iPad'), T('De Waaier-app, stap voor stap', 'The Waaier app, step by step'),
    () => appSheet(app.config.ios, apple() ? device() : 'iPhone')],
  !APP && app.config.android && ['android', T('Op een Android-telefoon of -tablet', 'On an Android phone or tablet'),
    T('De Waaier-app, stap voor stap', 'The Waaier app, step by step'), () => androidSheet(app.config.android)],
  ['ride', T('Op de fiets', 'On the bike'), T('Waar je op kunt tikken', 'What you can tap'), rideSheet],
  ['together', T('Samen rijden', 'Riding together'), T('De link, bellen, de coach, een club', 'The link, the call, the coach, a club'), () => togetherSheet(app)],
  ['rules', T('Huisregels', 'House rules'), T('Blokkeren en melden', 'Block and report'), () => safety(m => m.rulesSheet())],
  ['look', T('Beeld, geluid en je tenue', 'Picture, sound and your kit'),
    T('Het weer, de wereld, scherpte en je renner', 'The weather, the world, sharpness and your rider'), lookSheet],
  ['words', T('Wat betekent wat?', 'What does what mean?'), T('FTP, zones, ERG, uit de wind en meer', 'FTP, zones, ERG, out of the wind and more'), () => glossary()],
  ['rides', T('Je ritten', 'Your rides'), T('Bewaren, versturen, verhuizen', 'Keeping, sending and moving them'), () => ridesSheet(app)],
  ['where', T('Wie ziet wat', 'Who sees what'), T('Waar je getallen en je ritten heen gaan', 'Where your numbers and your rides go'),
    () => sheet(T('Wie ziet wat', 'Who sees what'), () => where(app))],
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

// From nothing to pedalling.
function startSheet(app) {
  sheet(T('Zo begin je', 'Getting started'), (_, close) => [
    h('ol', { class: 'how' },
      h('li', {}, T('Verbind je trainer.', 'Connect your trainer.')),
      h('li', {}, T('Kies Alleen rijden. Of Samen rijden, en stuur je maten de link.', 'Pick Ride alone. Or Ride together, and send your friends the link.')),
      h('li', {}, T('Kies een route, en een training als je zin hebt om te werken.', 'Pick a route, and a workout if you feel like working.')),
      h('li', {}, T('Tik op Start en trap. Je rit wordt vanzelf bewaard.', 'Tap Start and pedal. Your ride is kept by itself.'))),
    h('p', {}, T('Eerst even rondkijken? Zet bij Trainer verbinden de proeftrainer aan. Dan trapt de app, en hoef jij niet te zweten.',
      'Just looking around? Turn on the demo trainer under Connect your trainer. The app pedals, and you don’t have to sweat.')),
    btn(T('Trainer verbinden', 'Connect your trainer'), () => { close(); app.sensors(); }, { cls: 'go wide' }),
  ]);
}

// How a trainer connects, and what to do when it does not.
function trainerSheet(app) {
  sheet(T('Je trainer verbinden', 'Connecting your trainer'), (_, close) => [
    h('ol', { class: 'how' },
      h('li', {}, T('Zet je trainer aan en trap even, dan wordt hij wakker.', 'Switch your trainer on and pedal a little, to wake it up.')),
      h('li', {}, T('Tik op Trainer verbinden, en bij Trainer op Verbinden.', 'Tap Connect your trainer, and then Connect next to Trainer.')),
      h('li', {}, T('Kies hem in de lijst. Een hartslagband of een andere sensor gaat net zo.', 'Pick it in the list. A heart rate strap or another sensor goes the same way.'))),
    btn(T('Trainer verbinden', 'Connect your trainer'), () => { close(); app.sensors(); }, { cls: 'go wide' }),
    h('h3', {}, T('Lukt het niet?', 'No luck?')),
    tips([
      [T('Is hij bezet?', 'Is it taken?'), T('Een trainer praat met één app tegelijk. Sluit Zwift en andere trainer-apps, ook op je telefoon.',
        'A trainer talks to one app at a time. Close Zwift and other trainer apps, on your phone too.')],
      [T('De goede browser?', 'The right browser?'), APP ? T('Het kan met deze app, en met Chrome of Edge op een computer.',
        'It works with this app, and with Chrome or Edge on a computer.')
        : T('Het kan met Chrome of Edge, op een computer of een Android-telefoon. Op een iPhone of iPad heb je de Waaier-app nodig.',
          'It works with Chrome or Edge, on a computer or an Android phone. On an iPhone or iPad you need the Waaier app.')],
      [T('Niet in de lijst?', 'Not in the list?'), T('Tik op ‘Trainer niet in de lijst? Toon alles’.', 'Tap ‘Trainer not listed? Show all’.')],
      [T('Nog steeds niet?', 'Still nothing?'), T('Kopieer in hetzelfde scherm het logboek en stuur het mee met je vraag.',
        'Copy the log in the same screen and send it along with your question.')],
    ]),
    // What of a trainer works here: the road's surface, and shifting.
    h('h3', {}, T('Goed om te weten', 'Good to know')),
    h('p', {}, T('Kasseien en grind rollen zwaarder, en dat merk je aan je trainer. Een Tacx NEO laat ze je ook voelen: hij trilt erop.',
      'Cobbles and gravel roll heavier, and your trainer shows it. A Tacx NEO lets you feel them too: it shakes.')),
    h('p', {}, T('Schakelen kan met knoppen die OpenBikeControl spreken. Die van een Zwift Ride, Click of Play, of van SRAM of Shimano, geeft de app '
      + 'BikeControl door, op een ander apparaat dan waarop je rijdt. Zonder knoppen schakel je op het scherm: '
      + 'zet Virtuele versnellingen aan bij Instellingen, onder Rijden. Een stuurplaat werkt niet.',
    'You can shift with buttons that speak OpenBikeControl. Those of a Zwift Ride, Click or Play, or of SRAM or Shimano, are passed on by the app '
      + 'BikeControl, on another device than the one you ride on. Without buttons you shift on the screen: '
      + 'turn on Virtual gears in Settings, under Riding. A steering plate does not work.')),
  ]);
}

// The ride screen: what a tap does there.
function rideSheet() {
  sheet(T('Op de fiets', 'On the bike'), () => [
    tips([
      [T('Tik op een getal', 'Tap a number'), T('en het volgende van zijn soort komt: van watt naar W/kg, van snelheid naar VAM.',
        'for the next of its kind: from watts to W/kg, from speed to VAM.')],
      [T('Tik op het beeld', 'Tap the picture'), T('en je ziet het van verder weg, ook wie er achter je rijdt.', 'to see it from further back, with who is behind you.')],
      [T('Sleep het beeld', 'Drag the picture'), T('om in de 3D-wereld rond te kijken; een tik zet het weer recht.',
        'to look around in the 3D world; a tap sets it straight again.')],
      [T('Tik op het hoogteprofiel', 'Tap the height profile'), T('voor de hele route, of weer alleen de weg om je heen.',
        'for the whole route, or just the road around you again.')],
      [T('Links, rechtdoor, rechts', 'Left, straight on, right'), T('kies je als je op verkenning bent: Alleen rijden, dan Verkennen. De pijltjestoetsen doen hetzelfde. '
        + 'Zijn er aan een kant meer wegen, druk dan nog eens. Bij een kruising ligt jouw weg in kleur op de grond, met een witte pijl voor elke andere.',
        'is for when you explore: Ride alone, then Explore. The arrow keys do the same. Where there are more roads on one side, press again. '
        + 'At a junction your way lies on the ground in colour, with a white arrow for each other one.')],
      [T('Een pijl met een getal', 'An arrow with a number'), T('is de wind, als je die koos: omlaag is tegen, omhoog is mee.',
        'is the wind, if you picked one: down is against you, up is with you.')],
      [T('Sleep je bolletje', 'Drag your dot'), T('over het hoogteprofiel als je alleen rijdt, en je gaat daar verder.',
        'along the height profile when you ride alone, and you go on from there.')],
      [T('Tik op je eigen naam', 'Tap your own name'), T('en bij iedereen staat iets anders: seconden, meters, watt of % van hun FTP.',
        'and everyone shows something else: seconds, metres, watts or % of their FTP.')],
      [T('Tik op een renner', 'Tap a rider'), T('voor een duim omhoog.', 'to give a thumbs-up.')],
      [T('Tik op de roos', 'Tap the target'), T('voor een doel, ook zonder training: watt, trapfrequentie of hartslag, en nog een tweede. '
        + 'Met ERG aan houdt de trainer je watts vast.',
        'for a goal, without a workout too: watts, cadence or heart rate, and a second one. With ERG on the trainer holds your watts.')],
      [T('Tik op het poppetje in kleermakerszit', 'Tap the figure sitting cross-legged'), T('en je hebt alleen de weg en de renners nog. Nog een keer, en alles is terug.',
        'and only the road and the riders are left. Tap again and all of it is back.')],
    ]),
    h('p', {}, T('Bij een klim, een sprint en elke ronde komt er een vlag met je tijd, en of het een record is. Je records staan bij Mijn ritten.',
      'At a climb, a sprint and every lap a flag shows your time, and whether it is a record. Your records are in My rides.')),
    h('p', {}, T('Te vol, of juist te klein? Bij Instellingen, onder Scherm, kies je wat er staat en hoe groot.',
      'Too full, or too small? In Settings, under Screen, you choose what is there and how large.')),
  ]);
}

// A group: getting in, the call, who leads, and coming back every week.
function togetherSheet(app) {
  sheet(T('Samen rijden', 'Riding together'), () => tips([
    [T('Beginnen.', 'Start.'), T(`Tik op Samen rijden en stuur de link. Er is plek voor ${app.config.riders || 16} renners. Wie alleen de code heeft, typt hem bij Meedoen.`,
      `Tap Ride together and send the link. There is room for ${app.config.riders || 16} riders. With just the code, type it under Join in.`)],
    [T('Bellen.', 'Talk.'), T('In de groep staat een knop om mee te bellen, met beeld en geluid. Het gesprek loopt door tijdens en na de rit.',
      'The group has a button for the video call. It goes on during the ride, and after.')],
    [T('Niet even sterk?', 'Not equally strong?'), T('Voor de start kies je hoe jullie samen rijden: op FTP %-niveau, bij elkaar blijven, of ieder voor zich.',
      'Before the start you choose how to ride together: on the FTP % level, keep together, or each on their own.')],
    [T('De start.', 'The start.'), T('Jullie vertrekken samen: pas als iedereen de weg op het scherm heeft, na hooguit een minuut.',
      'You leave together: once everyone has the road on their screen, after a minute at most.')],
    [T('De coach.', 'The coach.'), T('Die maakt het zwaarder of lichter, voor iedereen of voor één. Wie de groep begon, leidt de rit tot er een coach is. '
      + 'Tik op een naam om iemand coach te maken.',
    'Makes it harder or easier, for everyone or for one. Whoever started the group leads the ride until there is a coach. '
      + 'Tap a name to make someone coach.')],
    [T('Weggevallen?', 'Dropped out?'), T('Open de link opnieuw en je krijgt je plek terug.', 'Open the link again and you get your place back.')],
    [T('Elke week?', 'Every week?'), T('Maak er in de groep een club van. Dan is het elke week dezelfde link, met de dag en de tijd erbij.',
      'Make it a club, in the group. Then it is the same link every week, with the day and time in it.')],
  ]));
}

// What a rider can choose of how it looks and sounds.
function lookSheet() {
  sheet(T('Beeld, geluid en je tenue', 'Picture, sound and your kit'), () => [
    h('p', {}, T('Het weer kies je bij de route, de rest bij Instellingen: de stip met je kleur, rechtsboven.',
      'You pick the weather with the route, and the rest in Settings: the dot in your colour, top right.')),
    tips([
      [T('Weer.', 'Weather.'), T('Seizoen, tijd van de dag, van helder tot regen, en wind als je die wilt. In een groep kiest de host.',
        'Season, time of day, anything from clear to rain, and wind if you want it. In a group the host picks.')],
      [T('Tenue.', 'Kit.'), T('Onder Renner: trui, broek, helm, sokken, fiets en haar. De anderen zien je zo rijden.',
        'Under Rider: jersey, shorts, helmet, socks, bike and hair. The others see you ride like that.')],
      [T('Wereld.', 'World.'), T('Onder Beeld: 3D, 2D of straatfoto’s. 2D is licht, voor een ouder apparaat.',
        'Under View: 3D, 2D or street photos. 2D is light, for an older device.')],
      [T('Hapert het?', 'Does it stutter?'), T('Zet onder Beeld het detail lager, of de scherpte. Is alles vlot maar korrelig, zet ze dan hoger.',
        'Under View, lower the detail or the sharpness. Smooth but grainy? Then raise them.')],
      [T('Geluid.', 'Sound.'), T('Onder Beeld: hoe hard de signalen klinken, hoe hard de wind waait, en of een stem de volgende stap zegt.',
        'Under View: how loud the signals are, how hard the wind blows, and whether a voice says the next step.')],
    ]),
  ]);
}

// The rides: where they are, and where they may go.
function ridesSheet(app) {
  sheet(T('Je ritten', 'Your rides'), (_, close) => [
    h('p', {}, T('Je ritten staan op dit apparaat, bij Mijn ritten, met je records en je vorm.', 'Your rides are on this device, in My rides, with your records and your form.')),
    tips([
      [T('Versturen.', 'Send.'), T('Koppel Strava, intervals.icu of je eigen Endurain. Dan gaat een rit erheen met een tik, of vanzelf.',
        'Link Strava, intervals.icu or your own Endurain. A ride then goes there with a tap, or by itself.')],
      [T('Bestand.', 'File.'), T('Bewaar een rit als FIT-bestand, voor elke andere app.', 'Save a ride as a FIT file, for any other app.')],
      [T('Nieuwe telefoon?', 'New phone?'), T('Maak een back-up bij Mijn ritten en open die op je andere apparaat. Doe het ook af en toe voor de zekerheid.',
        'Make a backup in My rides and open it on your other device. Do it now and then to be safe, too.')],
    ]),
    h('div', { class: 'row two' }, btn(T('Mijn ritten', 'My rides'), () => { close(); app.go('rides'); }, { ic: 'list' }),
      btn(T('Apps koppelen', 'Link accounts'), () => { close(); linkSheet(app); }, { ic: 'link' })),
  ]);
}

// Honestly, who sees what. The STUN servers are the server's (GET /api/config).
function where(app) {
  const stun = [...new Set((app.config.stun || []).map(u => u.replace(/^stuns?:/, '').replace(/:\d+$/, '')))].join(', ');
  const street = picture() === 'street', on = yes => (yes ? T(' Dat staat nu aan.', ' That is on now.') : '');
  return [
    [T('Je apparaat', 'Your device'), T('Je ritten, je instellingen en wat je koppelt, staan alleen hier.', 'Your rides, your settings and the accounts you link are only here.')],
    [T('Je groep', 'Your group'),
      T('Je groep ziet je naam, je renner, je FTP, maximale hartslag en drempelhartslag. '
        + 'Onderweg ook je vermogen, trapfrequentie, hartslag en waar je rijdt.',
      'Your group sees your name, your rider, your FTP, maximum and threshold heart rate. On the way also your power, cadence, heart rate and where you ride.'),
      T('Na de rit krijgt de groep hem in een paar getallen: tijd, afstand, vermogen, hartslag, de tijd op doel en in elke zone. Niet je spoor, '
        + 'en alleen tot de volgende rit begint. Verwijder je de rit bij het stoppen, dan krijgt de groep niets.',
      'After the ride the group gets it in a few numbers: time, distance, power, heart rate, the time on target and in each zone. Not your track, '
        + 'and only until the next ride starts. Delete the ride when you stop, and the group gets nothing.'),
      T('Je gewicht en leeftijd krijgt de groep niet. Een geschatte FTP is afgerond op 25 W, en een geschatte maximale hartslag blijft hier. '
        + 'Maar rij je op echte watts, zoals in een wedstrijd, dan valt je gewicht uit te rekenen uit je vermogen en je snelheid.',
      'The group does not get your weight and age. An estimated FTP is rounded to 25 W, and an estimated maximum heart rate stays here. '
        + 'But in a ride on real watts, such as a race, your weight can be worked out from your power and your speed.')],
    // The game log (server -games): what the server keeps, or that it keeps nothing.
    [T('Deze server', 'This server'), app.config.games
      ? T('Hij houdt twaalf maanden bij wie reed, wanneer, welke route en training, en hoe ver: je naam, je IP-adres en je browser. '
        + 'Dat geldt voor elke groepsrit, en voor elke rit alleen die je bewaart. Van een eigen route of training niet de naam. Wie alleen kijkt of coacht, staat er niet in.',
      'For twelve months it keeps who rode, when, which route and workout, and how far: your name, your IP address and your browser. That is for each group ride, '
        + 'and each ride alone that you keep. Not the name of a route or workout of your own. Who only watches or coaches is not in it.')
      : T('Deze server bewaart niets van je ritten. Een groep staat alleen in zijn geheugen, zolang hij bestaat.',
        'This server keeps nothing of your rides. A group is only in its memory, for as long as it lasts.'),
    app.config.games && T('Meldingen: zie Huisregels.', 'Reports: see House rules.'),
    // The groups over a restart (ROOMS_FILE).
    app.config.rooms && T('Alleen terwijl hij opnieuw start, staat je groep even in een bestand, met jullie namen, zodat de rit daarna verdergaat.',
      'Only while it restarts, your group is in a file for a moment, with your names, so that the ride goes on after.'),
    // Clubs that outlive a restart (CLUBS_FILE).
    app.config.clubs && T('Van een club bewaart hij de naam, de vaste tijd, het plan en de route, zodat de link blijft werken. Niet wie erin reden.',
      'Of a club it keeps the name, the weekly time, the plan and the route, so that the link keeps working. Not who rode in it.')],
    [T('Bellen', 'The call'), T('Het gesprek gaat versleuteld van toestel naar toestel. Wie meebelt, ziet je IP-adres',
      'The call goes encrypted from device to device. Whoever is in it sees your IP address')
      + (stun ? T(`, en de STUN-server (${stun}) ook.`, `, and so does the STUN server (${stun}).`) : '.')],
    // Each street view the server offers, chosen or not.
    (app.config.photos || app.config.google) && [T('Straatbeeld', 'Street view'),
      T('Alleen als je Straatbeeld kiest, onder Beeld bij Instellingen.', 'Only if you choose Street view, under View in Settings.'),
      app.config.photos && T('Mapillary en Panoramax krijgen dan je IP-adres en de stukken route die je rijdt. '
        + 'Met een eigen Mapillary-token weet Mapillary ook dat jij het bent.',
      'Mapillary and Panoramax then get your IP address and the stretches of road you ride. With a Mapillary token of your own, Mapillary also knows it is you.')
        + on(street && me.street !== 'google'),
      app.config.google && T('Kies je Google, dan ziet Google je route en je IP-adres.', 'If you choose Google, it sees your route and your IP address.')
        + on(street && me.street === 'google')],
    // The map under a ride or a route: its tiles through the server (GET /api/tiles).
    app.config.tiles && [T('De kaart', 'The map'), T(
      `De server haalt hem bij ${app.config.tiles.host}, alleen rond waar je reed of de route gaat, en zonder te zeggen wie je bent. `
      + 'Hij bewaart de stukjes vier weken, niet wie ze vroeg.',
    `The server gets it from ${app.config.tiles.host}, only around where you rode or the route goes, and without saying who you are. `
      + 'It keeps the pieces four weeks, not who asked for them.')],
    // A world for a route of one's own (GET /api/worlds).
    app.config.worlds && [T('Je eigen route', 'Your own route'), T('De server maakt er een 3D-wereld bij. Die blijft een paar weken staan, zonder naam en zonder wie hem vroeg.',
      'The server makes a 3D world for it. That stays for some weeks, without a name and without who asked for it.')],
    [T('Strava, intervals.icu en Endurain', 'Strava, intervals.icu and Endurain'),
      T('Een rit gaat er alleen heen als jij hem stuurt, of vanzelf als je dat aanzet. De server geeft hem door en bewaart niets.',
        'A ride only goes there when you send it, or by itself if you turn that on. The server passes it on and keeps nothing.'),
      icu.linked() && T('Je intervals.icu is gekoppeld: Trainingen haalt daar je training van vandaag op.',
        'Your intervals.icu is linked: Workouts gets your workout of today from there.')],
  ].filter(Boolean).map(([what, ...lines]) => [h('h3', {}, what), lines.filter(Boolean).map(x => h('p', {}, x))]);
}

// The app on an iPhone or iPad, step by step: from TestFlight (Apple's
// app for apps on trial), or from the App Store once it is there. ios: the
// server's link to it (IOS_APP_URL).
const FLIGHT = 'https://apps.apple.com/app/testflight/id899247664';
export const testflight = ios => /^https:\/\/testflight\.apple\.com\//.test(ios || '');
export function appSheet(ios, device) {
  const flight = testflight(ios);
  sheet(T(`De Waaier-app op je ${device}`, `The Waaier app on your ${device}`), () => [
    h('p', {}, T('Dezelfde Waaier, met Bluetooth erbij. Alleen rijden kan ook zonder internet. ',
      'The same Waaier, with Bluetooth added. Riding alone works without internet too. '),
      flight ? T('Hij staat nog niet in de App Store. Je krijgt hem via TestFlight, de app van Apple om nieuwe apps vast te proberen. Gratis, en zonder account bij Waaier.',
      'It is not in the App Store yet. You get it through TestFlight, Apple’s app to try new apps early. Free, and without an account with Waaier.') : ''),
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
    h('p', { class: 'hint' }, T('De app begint met een schone lei. Je ritten en instellingen uit de browser zet je over met een back-up, bij Mijn ritten.',
      'The app starts with a clean slate. Move your rides and settings from the browser with a backup, in My rides.')),
  ]);
}

// The app on Android, step by step: an apk, installed by hand. at: the
// server's link to it (ANDROID_APP_URL). Chrome there connects a trainer as
// well, so nobody needs the app.
function androidSheet(at) {
  sheet(T('De Waaier-app voor Android', 'The Waaier app for Android'), () => [
    h('p', {}, T('Dezelfde Waaier, over het hele scherm. Alleen rijden kan ook zonder internet. Het hoeft niet: in Chrome werkt je trainer net zo goed.',
      'The same Waaier, over the whole screen. Riding alone works without internet too. You don’t need it: your trainer works just as well in Chrome.')),
    h('ol', { class: 'how' },
      h('li', {}, T('Download de app met de knop hieronder. Hij komt niet uit de Play Store, dus je telefoon vraagt of je dat zeker weet.',
        'Download the app with the button below. It does not come from the Play Store, so your phone asks whether you are sure.')),
      h('li', {}, T('Open het bestand. Vraagt Android of je browser apps mag installeren, sta dat dan toe, en tik op Installeren.',
        'Open the file. When Android asks whether your browser may install apps, allow it, and tap Install.')),
      h('li', {}, T('Open Waaier en tik op Trainer verbinden. Vraagt hij naar apparaten in de buurt, zeg dan ja: dat is Bluetooth.',
        'Open Waaier and tap Connect your trainer. When it asks for nearby devices, say yes: that is Bluetooth.'))),
    h('a', { class: 'btn go wide', href: at, target: '_blank', rel: 'noopener' }, T('Download de app', 'Download the app')),
    h('p', { class: 'hint' }, T('Een nieuwe versie zet je er net zo overheen, je ritten blijven staan. Je ritten uit de browser zet je over met een back-up, bij Mijn ritten.',
      'A new version goes over it the same way, and your rides stay. Move your rides from the browser with a backup, in My rides.')),
  ]);
}
