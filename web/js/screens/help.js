// Help, behind the ? on the home screen: how to start, a trainer, the ride
// screen, riding together, a look of your own, the apps for a phone or tablet,
// the rides, who sees what, and the words (words.js).
import { me } from '../store.js';
import * as icu from '../intervals.js';
import { T, btn, h, sheet } from '../ui.js';
import { APP } from '../where.js';
import { passSheet } from './pass.js';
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
  ['start', T('Zo begin je', 'Getting started', 'So fängst du an', 'Pour commencer'),
    T('In vier stappen op de fiets', 'On the bike in four steps', 'In vier Schritten aufs Rad', 'Sur le vélo en quatre étapes'), () => startSheet(app)],
  ['trainer', T('Je trainer verbinden', 'Connecting your trainer', 'Deinen Trainer verbinden', 'Connecter ton home-trainer'),
    T('Bluetooth, welke browser, en als het niet lukt', 'Bluetooth, which browser, and when it does not work',
      'Bluetooth, welcher Browser, und wenn es nicht klappt', 'Bluetooth, quel navigateur, et quand ça ne marche pas'),
    () => trainerSheet(app)],
  !APP && app.config.ios && ['iphone', T('Op een iPhone of iPad', 'On an iPhone or iPad', 'Auf einem iPhone oder iPad', 'Sur un iPhone ou un iPad'),
    T('De Indoor Tourist-app, stap voor stap', 'The Indoor Tourist app, step by step',
      'Die App Indoor Tourist, Schritt für Schritt', 'L’application Indoor Tourist, pas à pas'),
    () => appSheet(app.config.ios, apple() ? device() : 'iPhone')],
  !APP && app.config.android && ['android', T('Op een Android-telefoon of -tablet', 'On an Android phone or tablet',
    'Auf einem Android-Handy oder -Tablet', 'Sur un téléphone ou une tablette Android'),
    T('De Indoor Tourist-app, stap voor stap', 'The Indoor Tourist app, step by step',
      'Die App Indoor Tourist, Schritt für Schritt', 'L’application Indoor Tourist, pas à pas'),
      () => androidSheet(app.config.android)],
  ['ride', T('Op de fiets', 'On the bike', 'Auf dem Rad', 'Sur le vélo'),
    T('Waar je op kunt tikken', 'What you can tap', 'Worauf du tippen kannst', 'Ce que tu peux toucher'), rideSheet],
  ['together', T('Samen rijden', 'Riding together', 'Zusammen fahren', 'Rouler ensemble'),
    T('De link, bellen, de coach, een club', 'The link, the call, the coach, a club',
      'Der Link, das Gespräch, der Coach, ein Club', 'Le lien, l’appel, le coach, un club'), () => togetherSheet(app)],
  app.config.pass && ['pass', T('Wat het kost', 'What it costs', 'Was es kostet', 'Ce que ça coûte'),
    T('Alleen rijden en meedoen zijn gratis', 'Riding alone and joining are free', 'Allein fahren und mitmachen sind kostenlos', 'Rouler seul et rejoindre sont gratuits'),
    () => passSheet(app)],
  ['rules', T('Huisregels', 'House rules', 'Hausregeln', 'Règles de la maison'),
    T('Blokkeren en melden', 'Block and report', 'Blockieren und melden', 'Bloquer et signaler'), () => safety(m => m.rulesSheet())],
  ['look', T('Beeld, geluid en je tenue', 'Picture, sound and your kit', 'Bild, Ton und dein Outfit', 'Image, son et ta tenue'),
    T('Het weer, de wereld, scherpte en je renner', 'The weather, the world, sharpness and your rider',
      'Das Wetter, die Welt, die Schärfe und dein Fahrer', 'La météo, le monde, la netteté et ton cycliste'), lookSheet],
  ['words', T('Wat betekent wat?', 'What does what mean?', 'Was bedeutet was?', 'Que veut dire quoi ?'),
    T('FTP, zones, ERG, uit de wind en meer', 'FTP, zones, ERG, out of the wind and more',
      'FTP, Zonen, ERG, Windschatten und mehr', 'FTP, zones, ERG, à l’abri du vent et plus'), () => glossary()],
  ['rides', T('Je ritten', 'Your rides', 'Deine Fahrten', 'Tes sorties'), T('Bewaren, versturen, verhuizen', 'Keeping, sending and moving them',
    'Speichern, senden, umziehen', 'Les garder, les envoyer, les déplacer'), () => ridesSheet(app)],
  ['where', T('Wie ziet wat', 'Who sees what', 'Wer sieht was', 'Qui voit quoi'),
    T('Waar je getallen en je ritten heen gaan', 'Where your numbers and your rides go', 'Wohin deine Werte und Fahrten gehen', 'Où vont tes chiffres et tes sorties'),
    () => sheet(T('Wie ziet wat', 'Who sees what', 'Wer sieht was', 'Qui voit quoi'), () => where(app))],
].filter(Boolean);

// The list of topics; or one of them at once (topic: its key).
export function helpSheet(app, topic) {
  const t = topic && TOPICS(app).find(x => x[0] === topic);
  if (t) { t[3](); return; }
  sheet(T('Hulp', 'Help', 'Hilfe', 'Aide'), () => [
    TOPICS(app).map(([key, name, sub, open]) => h('div', { class: 'list-row' }, h('button', { type: 'button', class: 'pick', 'data-topic': key, onclick: open },
      h('span', { class: 'grow' }, h('b', {}, name), h('small', {}, sub))))),
    h('p', { class: 'hint' }, `Indoor Tourist ${(APP || app.config).version || ''}. `,
      !app.config.pass && T('Gratis voor iedereen die er geen geld mee verdient. ', 'Free for everyone who makes no money with it. ',
        'Kostenlos für alle, die kein Geld damit verdienen. ', 'Gratuit pour tous ceux qui n’en tirent pas d’argent. '),
      T('De broncode staat op ', 'The source is on ', 'Der Quellcode steht auf ', 'Le code source est sur '),
      link('https://github.com/jaapkroe/waaier', 'GitHub'), T('. Wat van anderen is, staat bij de ', '. What others made is listed with the ',
        '. Was von anderen stammt, steht bei den ', '. Ce qui vient d’autres personnes figure dans les '),
      h('a', { href: '/notices.txt', onclick: e => { e.preventDefault(); notices(); } }, T('licenties', 'licences', 'Lizenzen', 'licences')), '.'),
    pages(app),
  ]);
}

// Who runs this server and what it keeps, on pages of its own (PRIVACY_URL, SUPPORT_URL).
export function pages(app) {
  const { privacy, support } = app.config;
  return (privacy || support) && h('p', { class: 'hint' },
    privacy && link(privacy, T('Privacyverklaring', 'Privacy statement', 'Datenschutzerklärung', 'Politique de confidentialité')),
    privacy && support && ' · ', support && link(support, T('Hulp en contact', 'Help and contact', 'Hilfe und Kontakt', 'Aide et contact')));
}

// A long line of a text file goes on in the next one, unless it ends in an address: whole again, for a narrow screen.
const unwrap = t => t.replace(/([^\n]{60,})\n(?=\S)/g, (line, words) => (/https?:\S+$/.test(words) ? line : words + ' '));

// What others made and under which licence: web/notices.txt, read here, as an
// app has no window beside its own to open it in.
function notices() {
  let text = '';
  sheet(T('Licenties', 'Licences', 'Lizenzen', 'Licences'), draw => {
    if (!text) fetch('/notices.txt').then(r => (r.ok ? r.text() : '')).then(t => { if (t) { text = unwrap(t); draw(); } }).catch(() => {});
    return h('p', { class: 'notices' }, text);
  });
}

// From nothing to pedalling.
function startSheet(app) {
  sheet(T('Zo begin je', 'Getting started', 'So fängst du an', 'Pour commencer'), (_, close) => [
    h('ol', { class: 'how' },
      h('li', {}, T('Verbind je trainer.', 'Connect your trainer.', 'Verbinde deinen Trainer.', 'Connecte ton home-trainer.')),
      h('li', {}, T('Kies Alleen rijden. Of Samen rijden, en stuur je maten de link.', 'Pick Ride alone. Or Ride together, and send your friends the link.',
        'Wähle Allein fahren. Oder Zusammen fahren, und schick deinen Freunden den Link.',
        'Choisis Rouler seul. Ou Rouler ensemble, et envoie le lien à tes amis.')),
      h('li', {}, T('Kies een route, en een training als je zin hebt om te werken.', 'Pick a route, and a workout if you feel like working.',
        'Wähle eine Strecke, und ein Training, wenn du Lust auf Arbeit hast.',
        'Choisis un parcours, et un entraînement si tu as envie de travailler.')),
      h('li', {}, T('Tik op Start en trap. Je rit wordt vanzelf bewaard.', 'Tap Start and pedal. Your ride is kept by itself.',
        'Tippe auf Start und tritt. Deine Fahrt wird von selbst gespeichert.', 'Touche Départ et pédale. Ta sortie est enregistrée toute seule.'))),
    h('p', {}, T('Eerst even rondkijken? Zet bij Trainer verbinden de proeftrainer aan. Dan trapt de app, en hoef jij niet te zweten.',
      'Just looking around? Turn on the demo trainer under Connect your trainer. The app pedals, and you don’t have to sweat.',
      'Erst mal umsehen? Schalte unter Trainer verbinden den Demo-Trainer ein. Dann tritt die App, und du musst nicht schwitzen.',
      'Juste envie de regarder ? Active le home-trainer démo sous Connecter le home-trainer. L’application pédale, et tu n’as pas à transpirer.')),
    btn(T('Trainer verbinden', 'Connect your trainer', 'Trainer verbinden', 'Connecter le home-trainer'), () => { close(); app.sensors(); }, { cls: 'go wide' }),
  ]);
}

// How a trainer connects, and what to do when it does not.
function trainerSheet(app) {
  sheet(T('Je trainer verbinden', 'Connecting your trainer', 'Deinen Trainer verbinden', 'Connecter ton home-trainer'), (_, close) => [
    h('ol', { class: 'how' },
      h('li', {}, T('Zet je trainer aan en trap even, dan wordt hij wakker.', 'Switch your trainer on and pedal a little, to wake it up.',
        'Schalte deinen Trainer ein und tritt kurz, dann wacht er auf.', 'Allume ton home-trainer et pédale un peu pour le réveiller.')),
      h('li', {}, T('Tik op Trainer verbinden, en bij Trainer op Verbinden.', 'Tap Connect your trainer, and then Connect next to Trainer.',
        'Tippe auf Trainer verbinden und dann bei Trainer auf Verbinden.',
        'Touche Connecter le home-trainer, puis Connecter à côté de Home-trainer.')),
      h('li', {}, T('Kies hem in de lijst. Een hartslagband of een andere sensor gaat net zo.', 'Pick it in the list. A heart rate strap or another sensor goes the same way.',
        'Wähle ihn in der Liste. Mit einem Pulsgurt oder einem anderen Sensor geht es genauso.',
        'Choisis-le dans la liste. Pour une ceinture cardio ou un autre capteur, c’est pareil.'))),
    btn(T('Trainer verbinden', 'Connect your trainer', 'Trainer verbinden', 'Connecter le home-trainer'), () => { close(); app.sensors(); }, { cls: 'go wide' }),
    h('h3', {}, T('Lukt het niet?', 'No luck?', 'Klappt es nicht?', 'Ça ne marche pas ?')),
    tips([
      [T('Is hij bezet?', 'Is it taken?', 'Ist er belegt?', 'Est-il occupé ?'),
        T('Een trainer praat met één app tegelijk. Sluit Zwift en andere trainer-apps, ook op je telefoon.',
        'A trainer talks to one app at a time. Close Zwift and other trainer apps, on your phone too.',
        'Ein Trainer spricht nur mit einer App gleichzeitig. Schließ Zwift und andere Trainer-Apps, auch auf deinem Handy.',
        'Un home-trainer parle à une seule application à la fois. Ferme Zwift et les autres, sur ton téléphone aussi.')],
      [T('De goede browser?', 'The right browser?', 'Der richtige Browser?', 'Le bon navigateur ?'),
        APP ? T('Het kan met deze app, en met Chrome of Edge op een computer.',
        'It works with this app, and with Chrome or Edge on a computer.',
        'Es geht mit dieser App und mit Chrome oder Edge auf einem Computer.',
        'Ça marche avec cette application, et avec Chrome ou Edge sur un ordinateur.')
        : T('Het kan met Chrome of Edge, op een computer of een Android-telefoon. Op een iPhone of iPad heb je de Indoor Tourist-app nodig.',
          'It works with Chrome or Edge, on a computer or an Android phone. On an iPhone or iPad you need the Indoor Tourist app.',
          'Es geht mit Chrome oder Edge, auf einem Computer oder Android-Handy. Auf einem iPhone oder iPad brauchst du die App Indoor Tourist.',
          'Ça marche avec Chrome ou Edge, sur un ordinateur ou un téléphone Android. Sur un iPhone ou un iPad, il te faut l’application Indoor Tourist.')],
      [T('Niet in de lijst?', 'Not in the list?', 'Nicht in der Liste?', 'Pas dans la liste ?'),
        T('Tik op ‘Trainer niet in de lijst? Toon alles’.', 'Tap ‘Trainer not listed? Show all’.',
          'Tippe auf „Trainer nicht in der Liste? Alle zeigen“.', 'Touche « Home-trainer absent de la liste ? Tout afficher ».')],
      [T('Nog steeds niet?', 'Still nothing?', 'Immer noch nicht?', 'Toujours rien ?'), T('Kopieer in hetzelfde scherm het logboek en stuur het mee met je vraag.',
        'Copy the log in the same screen and send it along with your question.',
        'Kopiere auf demselben Bildschirm das Protokoll und schick es mit deiner Frage mit.',
        'Copie le journal sur le même écran et joins-le à ta question.')],
    ]),
    // What of a trainer works here: the road's surface, and shifting.
    h('h3', {}, T('Goed om te weten', 'Good to know', 'Gut zu wissen', 'Bon à savoir')),
    h('p', {}, T('Kasseien en grind rollen zwaarder, en dat merk je aan je trainer. Een Tacx NEO laat ze je ook voelen: hij trilt erop.',
      'Cobbles and gravel roll heavier, and your trainer shows it. A Tacx NEO lets you feel them too: it shakes.',
      'Kopfsteinpflaster und Schotter rollen schwerer, und das merkst du an deinem Trainer. Ein Tacx NEO lässt sie dich auch spüren: Er vibriert.',
      'Les pavés et le gravier roulent moins bien, et ton home-trainer le fait sentir. Un Tacx NEO va plus loin : il vibre.')),
    h('p', {}, T('Schakelen kan met knoppen die OpenBikeControl spreken. Die van een Zwift Ride, Click of Play, of van SRAM of Shimano, geeft de app '
      + 'BikeControl door, op een ander apparaat dan waarop je rijdt. Zonder knoppen schakel je op het scherm: '
      + 'zet Virtuele versnellingen aan bij Instellingen, onder Rijden. Een stuurplaat werkt niet.',
    'You can shift with buttons that speak OpenBikeControl. Those of a Zwift Ride, Click or Play, or of SRAM or Shimano, are passed on by the app '
      + 'BikeControl, on another device than the one you ride on. Without buttons you shift on the screen: '
      + 'turn on Virtual gears in Settings, under Riding. A steering plate does not work.',
    'Schalten geht mit Knöpfen, die OpenBikeControl sprechen. Die eines Zwift Ride, Click oder Play, oder von SRAM oder Shimano, gibt die App BikeControl weiter, auf '
      + 'einem anderen Gerät als dem, auf dem du fährst. Ohne Knöpfe schaltest du auf dem Bildschirm: Schalte Virtuelle Gänge in den Einstellungen unter Fahren ein. Eine '
      + 'Lenkplatte funktioniert nicht.',
    'Tu peux changer de vitesse avec des boutons qui parlent OpenBikeControl. Ceux d’un Zwift Ride, Click ou Play, ou de SRAM ou Shimano, passent par '
      + 'l’application BikeControl, sur un autre appareil que celui où tu roules. Sans boutons, tu changes à l’écran : active Vitesses virtuelles dans les Réglages, '
      + 'sous Rouler. Un plateau de direction ne marche pas.')),
  ]);
}

// The ride screen: what a tap does there.
function rideSheet() {
  sheet(T('Op de fiets', 'On the bike', 'Auf dem Rad', 'Sur le vélo'), () => [
    tips([
      [T('Tik op een getal', 'Tap a number', 'Tippe auf einen Wert', 'Touche une valeur'),
        T('en het volgende van zijn soort komt: van watt naar W/kg, van snelheid naar VAM.',
        'for the next of its kind: from watts to W/kg, from speed to VAM.',
        'und der nächste seiner Art kommt: von Watt zu W/kg, von Geschwindigkeit zu VAM.',
        'pour passer à la suivante du même genre : des watts aux W/kg, de la vitesse à la VAM.')],
      [T('Tik op het beeld', 'Tap the picture', 'Tippe auf das Bild', 'Touche l’image'),
        T('links, en je ziet het van verder weg, ook wie er achter je rijdt; rechts, en je komt dichterbij, in de 3D-wereld tot over je eigen stuur.',
          'on the left to see it from further back, with who is behind you; on the right to come nearer, in the 3D world up to over your own bars.',
          'links, und du siehst es von weiter hinten, auch wer hinter dir fährt; rechts, und du kommst näher, in der 3D-Welt bis über deinen eigenen Lenker.',
          'à gauche pour la voir de plus loin, avec ceux qui roulent derrière toi ; à droite pour te rapprocher, dans le monde 3D jusqu’au-dessus de ton guidon.')],
      [T('Sleep het beeld', 'Drag the picture', 'Zieh das Bild,', 'Fais glisser l’image'), T('om in de 3D-wereld rond te kijken; een tik zet het weer recht.',
        'to look around in the 3D world; a tap sets it straight again.',
        'um dich in der 3D-Welt umzusehen; ein Tipp stellt es wieder gerade.',
        'pour regarder autour de toi dans le monde 3D ; une touche la remet droite.')],
      [T('Tik op het hoogteprofiel', 'Tap the height profile', 'Tippe auf das Höhenprofil', 'Touche le profil d’altitude'),
        T('voor de hele route, of weer alleen de weg om je heen.',
        'for the whole route, or just the road around you again.',
        'für die ganze Strecke, oder wieder nur die Straße um dich herum.', 'pour tout le parcours, ou de nouveau la route autour de toi.')],
      [T('Links, rechtdoor, rechts', 'Left, straight on, right', 'Links, geradeaus, rechts', 'À gauche, tout droit, à droite'),
        T('kies je als je op verkenning bent: bij de start koos je Verkennen. In een groep kiest wie leidt, voor iedereen. '
        + 'De pijltjestoetsen doen hetzelfde. Zijn er aan een kant meer wegen, druk dan nog eens. '
        + 'Bij een kruising ligt jouw weg in kleur op de grond, met een witte pijl voor elke andere.',
        'is for when you explore: you chose Explore at the start. In a group who leads chooses, for everyone. '
        + 'The arrow keys do the same. Where there are more roads on one side, press again. '
        + 'At a junction your way lies on the ground in colour, with a white arrow for each other one.',
        'wählst du beim Erkunden: Am Start hast du Erkunden gewählt. In einer Gruppe wählt, wer leitet, für alle. '
          + 'Die Pfeiltasten tun dasselbe. Gibt es auf einer Seite mehrere Straßen, drück noch einmal. '
          + 'An einer Kreuzung liegt dein Weg farbig auf dem Boden, mit einem weißen Pfeil für jeden anderen.',
        'c’est pour l’exploration : au départ, tu as choisi Explorer. En groupe, celui qui dirige choisit pour tous. '
          + 'Les flèches du clavier font pareil. S’il y a plusieurs routes d’un côté, appuie encore. '
          + 'À un croisement, ta route est tracée au sol en couleur, avec une flèche blanche pour chaque autre.')],
      [T('Een pijl met een getal', 'An arrow with a number', 'Ein Pfeil mit einer Zahl', 'Une flèche avec un chiffre'),
        T('is de wind, als je die koos: omlaag is tegen, omhoog is mee.',
        'is the wind, if you picked one: down is against you, up is with you.',
        'ist der Wind, falls du welchen gewählt hast: nach unten ist Gegenwind, nach oben Rückenwind.',
        'c’est le vent, si tu en as choisi : vers le bas il est de face, vers le haut il te pousse.')],
      [T('Sleep je bolletje', 'Drag your dot', 'Zieh deinen Punkt', 'Fais glisser ton point'), T('over het hoogteprofiel als je alleen rijdt, en je gaat daar verder.',
        'along the height profile when you ride alone, and you go on from there.',
        'über das Höhenprofil, wenn du allein fährst, und du fährst dort weiter.', 'le long du profil quand tu roules seul, et tu repars de là.')],
      [T('Tik op je eigen naam', 'Tap your own name', 'Tippe auf deinen eigenen Namen', 'Touche ton propre nom'),
        T('en bij iedereen staat iets anders: seconden, meters, watt of % van hun FTP.',
        'and everyone shows something else: seconds, metres, watts or % of their FTP.',
        'und bei allen steht etwas anderes: Sekunden, Meter, Watt oder % ihrer FTP.',
        'et chacun affiche autre chose : secondes, mètres, watts ou % de sa FTP.')],
      [T('Tik op een renner', 'Tap a rider', 'Tippe auf einen Fahrer', 'Touche un cycliste'),
        T('voor een duim omhoog.', 'to give a thumbs-up.', 'für einen Daumen hoch.', 'pour lui lever un pouce.')],
      [T('Tik op de roos', 'Tap the target', 'Tippe auf die Zielscheibe', 'Touche la cible'),
        T('voor een doel, ook zonder training: watt, trapfrequentie of hartslag, en nog een tweede. '
        + 'Met ERG aan houdt de trainer je watts vast.',
        'for a goal, without a workout too: watts, cadence or heart rate, and a second one. With ERG on the trainer holds your watts.',
        'für ein Ziel, auch ohne Training: Watt, Trittfrequenz oder Puls, und noch ein zweites. Mit ERG hält der Trainer deine Watt.',
        'pour un objectif, même sans entraînement : watts, cadence ou fréquence cardiaque, et un second. Avec ERG, le home-trainer maintient tes watts.')],
      [T('Tik op het poppetje in kleermakerszit', 'Tap the figure sitting cross-legged',
        'Tippe auf die Figur im Schneidersitz',
        'Touche le personnage assis en tailleur'), T('en je hebt alleen de weg en de renners nog. Nog een keer, en alles is terug.',
        'and only the road and the riders are left. Tap again and all of it is back.',
        'und es bleiben nur die Straße und die Fahrer. Noch einmal, und alles ist zurück.',
        'et il ne reste que la route et les cyclistes. Touche encore et tout revient.')],
    ]),
    h('p', {}, T('Bij een klim, een sprint en elke ronde komt er een vlag met je tijd, en of het een record is. Je records staan bij Mijn ritten.',
      'At a climb, a sprint and every lap a flag shows your time, and whether it is a record. Your records are in My rides.',
      'Bei einem Anstieg, einem Sprint und jeder Runde zeigt eine Fahne deine Zeit und ob es ein Rekord ist. Deine Rekorde stehen in Meine Fahrten.',
      'Pour une montée, un sprint et chaque tour, un drapeau montre ton temps, et si c’est un record. Tes records sont dans Mes sorties.')),
    h('p', {}, T('Te vol, of juist te klein? Bij Instellingen, onder Scherm, kies je wat er staat en hoe groot.',
      'Too full, or too small? In Settings, under Screen, you choose what is there and how large.',
      'Zu voll oder zu klein? In den Einstellungen unter Display wählst du, was zu sehen ist und wie groß.',
      'Trop chargé, ou trop petit ? Dans les Réglages, sous Écran, tu choisis ce qui s’affiche et en quelle taille.')),
  ]);
}

// A group: getting in, the call, who leads, and coming back every week.
function togetherSheet(app) {
  sheet(T('Samen rijden', 'Riding together', 'Zusammen fahren', 'Rouler ensemble'), () => tips([
    [T('Beginnen.', 'Start.', 'Anfangen.', 'Commencer.'),
      T(`Tik op Samen rijden en stuur de link. Er is plek voor ${app.config.riders || 16} renners. Wie alleen de code heeft, typt hem bij Meedoen.`,
      `Tap Ride together and send the link. There is room for ${app.config.riders || 16} riders. With just the code, type it under Join in.`,
      `Tippe auf Zusammen fahren und schick den Link. Es ist Platz für ${app.config.riders || 16} Fahrer. Wer nur den Code hat, gibt ihn bei Mitmachen ein.`,
      `Touche Rouler ensemble et envoie le lien. Il y a de la place pour ${app.config.riders || 16} cyclistes. Avec le code seul, saisis-le sous Rejoindre.`)],
    [T('Bellen.', 'Talk.', 'Reden.', 'Parler.'), T('In de groep staat een knop om mee te bellen, met beeld en geluid. Het gesprek loopt door tijdens en na de rit. '
        + 'Tik op een gezicht om het groter te zien.',
      'The group has a button for the video call. It goes on during the ride, and after. Tap a face to see it larger.',
      'In der Gruppe gibt es einen Knopf fürs Gespräch, mit Bild und Ton. Es läuft während der Fahrt und danach weiter. '
        + 'Tippe auf ein Gesicht, um es größer zu sehen.',
      'Le groupe a un bouton pour l’appel, avec image et son. L’appel continue pendant la sortie, et après. '
        + 'Touche un visage pour le voir en plus grand.')],
    [T('Berichten.', 'Messages.', 'Nachrichten.', 'Messages.'),
      T('Typ iets, of stuur een vaste zin met één tik: in de groep, en onderweg met de knop rechtsboven. Een cijfer op de knop zegt hoeveel er nieuw zijn.',
        'Type something, or send a set phrase with one tap: in the group, and on the road with the button at the top right. A number on it says how many are new.',
        'Schreib etwas, oder schick einen festen Satz mit einem Tipp: in der Gruppe, und unterwegs mit dem Knopf oben rechts. Eine Zahl darauf sagt, wie viele neu sind.',
        'Écris quelque chose, ou envoie une phrase toute faite d’une touche : dans le groupe, et en route avec le bouton en haut à droite. Un chiffre indique les '
          + 'nouveaux.')],
    [T('Niet even sterk?', 'Not equally strong?', 'Nicht gleich stark?', 'Pas la même force ?'),
      T('Voor de start kies je hoe jullie samen rijden: op FTP %-niveau, bij elkaar blijven, of ieder voor zich.',
      'Before the start you choose how to ride together: on the FTP % level, keep together, or each on their own.',
      'Vor dem Start wählst du, wie ihr zusammen fahrt: auf FTP-%-Niveau, Zusammenbleiben oder Jeder für sich.',
      'Avant le départ, tu choisis comment rouler ensemble : au niveau en % de FTP, rester groupés, ou chacun pour soi.')],
    [T('De start.', 'The start.', 'Der Start.', 'Le départ.'), T('Jullie vertrekken samen: pas als iedereen de weg op het scherm heeft, na hooguit een minuut.',
      'You leave together: once everyone has the road on their screen, after a minute at most.',
      'Ihr fahrt zusammen los: sobald alle die Straße auf dem Bildschirm haben, nach höchstens einer Minute.',
      'Vous partez ensemble : quand tout le monde a la route à l’écran, au bout d’une minute au plus.')],
    [T('De coach.', 'The coach.', 'Der Coach.', 'Le coach.'),
      T('Die maakt het zwaarder of lichter, voor iedereen of voor één. Wie de groep begon, leidt de rit tot er een coach is. '
      + 'Tik op een naam om iemand coach te maken.',
    'Makes it harder or easier, for everyone or for one. Whoever started the group leads the ride until there is a coach. '
      + 'Tap a name to make someone coach.',
    'Macht es schwerer oder leichter, für alle oder für einen. Wer die Gruppe gestartet hat, leitet die Fahrt, bis es einen Coach gibt. Tippe auf einen Namen, um '
      + 'jemanden zum Coach zu machen.',
    'Il rend l’effort plus dur ou plus facile, pour tous ou pour un seul. Qui a créé le groupe dirige la sortie jusqu’à ce qu’il y ait un coach. Touche un nom '
      + 'pour nommer un coach.')],
    [T('Weggevallen?', 'Dropped out?', 'Rausgeflogen?', 'Déconnecté ?'),
      T('Open de link opnieuw en je krijgt je plek terug.', 'Open the link again and you get your place back.',
        'Öffne den Link noch einmal, und du bekommst deinen Platz zurück.', 'Rouvre le lien et tu retrouves ta place.')],
    [T('Elke week?', 'Every week?', 'Jede Woche?', 'Chaque semaine ?'),
      T('Maak er in de groep een club van. Dan is het elke week dezelfde link, met de dag en de tijd erbij.',
      'Make it a club, in the group. Then it is the same link every week, with the day and time in it.',
      'Mach in der Gruppe einen Club daraus. Dann ist es jede Woche derselbe Link, mit Tag und Uhrzeit dazu.',
      'Fais-en un club, depuis le groupe. C’est alors le même lien chaque semaine, avec le jour et l’heure.')],
  ]));
}

// What a rider can choose of how it looks and sounds.
function lookSheet() {
  sheet(T('Beeld, geluid en je tenue', 'Picture, sound and your kit', 'Bild, Ton und dein Outfit', 'Image, son et ta tenue'), () => [
    h('p', {}, T('Het weer kies je bij de route, de rest bij Instellingen: de stip met je kleur, rechtsboven.',
      'You pick the weather with the route, and the rest in Settings: the dot in your colour, top right.',
      'Das Wetter wählst du bei der Strecke, den Rest in den Einstellungen: der Punkt in deiner Farbe, oben rechts.',
      'La météo se choisit avec le parcours, le reste dans les Réglages : le point à ta couleur, en haut à droite.')),
    tips([
      [T('Weer.', 'Weather.', 'Wetter.', 'Météo.'), T('Seizoen, tijd van de dag, van helder tot regen, en wind als je die wilt. In een groep kiest de host.',
        'Season, time of day, anything from clear to rain, and wind if you want it. In a group the host picks.',
        'Jahreszeit, Tageszeit, von klar bis Regen, und Wind, wenn du welchen willst. In einer Gruppe wählt der Host.',
        'Saison, heure du jour, du ciel clair à la pluie, et du vent si tu en veux. Dans un groupe, l’hôte choisit.')],
      [T('Tenue.', 'Kit.', 'Outfit.', 'Tenue.'), T('Onder Renner: trui, broek, helm, sokken, fiets en haar. De anderen zien je zo rijden.',
        'Under Rider: jersey, shorts, helmet, socks, bike and hair. The others see you ride like that.',
        'Unter Fahrer: Trikot, Hose, Helm, Socken, Rad und Haare. So sehen dich die anderen fahren.',
        'Sous Cycliste : maillot, cuissard, casque, chaussettes, vélo et cheveux. Les autres te voient rouler ainsi.')],
      [T('Wereld.', 'World.', 'Welt.', 'Monde.'), T('Onder Beeld: 3D, 2D of straatfoto’s. 2D is licht, voor een ouder apparaat.',
        'Under View: 3D, 2D or street photos. 2D is light, for an older device.',
        'Unter Ansicht: 3D, 2D oder Straßenfotos. 2D ist leicht, für ein älteres Gerät.',
        'Sous Image : 3D, 2D ou photos de rue. La 2D est légère, pour un appareil plus ancien.')],
      [T('Hapert het?', 'Does it stutter?', 'Ruckelt es?', 'Ça saccade ?'),
        T('Zet onder Beeld het detail lager, of de scherpte. Is alles vlot maar korrelig, zet ze dan hoger.',
        'Under View, lower the detail or the sharpness. Smooth but grainy? Then raise them.',
        'Stell unter Ansicht die Details oder die Schärfe niedriger. Läuft alles flüssig, aber körnig, stell sie höher.',
        'Sous Image, baisse le détail ou la netteté. Fluide mais granuleux ? Alors augmente-les.')],
      [T('Geluid.', 'Sound.', 'Ton.', 'Son.'), T('Onder Beeld: hoe hard de signalen klinken, hoe hard de wind waait, en of een stem de volgende stap zegt.',
        'Under View: how loud the signals are, how hard the wind blows, and whether a voice says the next step.',
        'Unter Ansicht: wie laut die Signale sind, wie laut der Wind weht und ob eine Stimme den nächsten Schritt ansagt.',
        'Sous Image : le volume des signaux, celui du vent, et si une voix annonce l’étape suivante.')],
    ]),
  ]);
}

// The rides: where they are, and where they may go.
function ridesSheet(app) {
  sheet(T('Je ritten', 'Your rides', 'Deine Fahrten', 'Tes sorties'), (_, close) => [
    h('p', {}, T('Je ritten staan op dit apparaat, bij Mijn ritten, met je records en je vorm.', 'Your rides are on this device, in My rides, with your records and your form.',
      'Deine Fahrten liegen auf diesem Gerät, in Meine Fahrten, mit deinen Rekorden und deiner Form.',
      'Tes sorties sont sur cet appareil, dans Mes sorties, avec tes records et ta forme.')),
    tips([
      [T('Versturen.', 'Send.', 'Senden.', 'Envoyer.'), T('Koppel Strava, intervals.icu of je eigen Endurain. Dan gaat een rit erheen met een tik, of vanzelf.',
        'Link Strava, intervals.icu or your own Endurain. A ride then goes there with a tap, or by itself.',
        'Verknüpfe Strava, intervals.icu oder dein eigenes Endurain. Dann geht eine Fahrt mit einem Tipp dorthin, oder von selbst.',
        'Lie Strava, intervals.icu ou ton propre Endurain. Une sortie y part alors d’une touche, ou toute seule.')],
      [T('Bestand.', 'File.', 'Datei.', 'Fichier.'), T('Bewaar een rit als FIT-bestand, voor elke andere app.', 'Save a ride as a FIT file, for any other app.',
        'Speichere eine Fahrt als FIT-Datei, für jede andere App.', 'Enregistre une sortie en fichier FIT, pour toute autre application.')],
      [T('Nieuwe telefoon?', 'New phone?', 'Neues Handy?', 'Nouveau téléphone ?'),
        T('Maak een back-up bij Mijn ritten en open die op je andere apparaat. Doe het ook af en toe voor de zekerheid.',
        'Make a backup in My rides and open it on your other device. Do it now and then to be safe, too.',
        'Mach in Meine Fahrten ein Backup und öffne es auf deinem anderen Gerät. Mach das auch ab und zu zur Sicherheit.',
        'Fais une sauvegarde dans Mes sorties et ouvre-la sur ton autre appareil. Fais-le aussi de temps en temps, par sécurité.')],
    ]),
    h('div', { class: 'row two' }, btn(T('Mijn ritten', 'My rides', 'Meine Fahrten', 'Mes sorties'), () => { close(); app.go('rides'); }, { ic: 'list' }),
      btn(T('Apps koppelen', 'Link accounts', 'Konten verknüpfen', 'Lier des comptes'), () => { close(); linkSheet(app); }, { ic: 'link' })),
  ]);
}

// Honestly, who sees what. The STUN servers are the server's (GET /api/config).
function where(app) {
  const stun = [...new Set((app.config.stun || []).map(u => u.replace(/^stuns?:/, '').replace(/:\d+$/, '')))].join(', ');
  const street = picture() === 'street', on = yes => (yes ? T(' Dat staat nu aan.', ' That is on now.', ' Das ist jetzt an.', ' C’est activé en ce moment.') : '');
  return [
    [T('Je apparaat', 'Your device', 'Dein Gerät', 'Ton appareil'),
      T('Je ritten, je instellingen en wat je koppelt, staan alleen hier.', 'Your rides, your settings and the accounts you link are only here.',
        'Deine Fahrten, deine Einstellungen und was du verknüpfst, liegen nur hier.',
        'Tes sorties, tes réglages et les comptes que tu lies ne sont qu’ici.')],
    [T('Je groep', 'Your group', 'Deine Gruppe', 'Ton groupe'),
      T('Je groep ziet je naam, je renner, je FTP, maximale hartslag en drempelhartslag. '
        + 'Onderweg ook je vermogen, trapfrequentie, hartslag en waar je rijdt.',
      'Your group sees your name, your rider, your FTP, maximum and threshold heart rate. On the way also your power, cadence, heart rate and where you ride.',
      'Deine Gruppe sieht deinen Namen, deinen Fahrer, deine FTP, deinen Maximalpuls und Schwellenpuls. Unterwegs auch deine Leistung, Trittfrequenz, deinen Puls und '
        + 'wo du fährst.',
      'Ton groupe voit ton nom, ton cycliste, ta FTP, ta fréquence cardiaque maximale et celle au seuil. En route aussi ta puissance, ta cadence, ta fréquence '
        + 'cardiaque et où tu roules.'),
      T('Na de rit krijgt de groep hem in een paar getallen: tijd, afstand, vermogen, hartslag, de tijd op doel en in elke zone. Niet je spoor, '
        + 'en alleen tot de volgende rit begint. Verwijder je de rit bij het stoppen, dan krijgt de groep niets.',
      'After the ride the group gets it in a few numbers: time, distance, power, heart rate, the time on target and in each zone. Not your track, '
        + 'and only until the next ride starts. Delete the ride when you stop, and the group gets nothing.',
      'Nach der Fahrt bekommt die Gruppe sie in ein paar Werten: Zeit, Strecke, Leistung, Puls, die Zeit auf Zielwert und in jeder Zone. Nicht deine Spur, und nur '
        + 'bis die nächste Fahrt beginnt. Löschst du die Fahrt beim Aufhören, bekommt die Gruppe nichts.',
      'Après la sortie, le groupe la reçoit en quelques chiffres : temps, distance, puissance, fréquence cardiaque, temps dans la cible et dans chaque zone. Pas ta '
        + 'trace, et seulement jusqu’au début de la sortie suivante. Si tu supprimes la sortie en t’arrêtant, le groupe ne reçoit rien.'),
      T('Je gewicht en leeftijd krijgt de groep niet. Een geschatte FTP is afgerond op 25 W, en een geschatte maximale hartslag blijft hier. '
        + 'Maar rij je op echte watts, zoals in een wedstrijd, dan valt je gewicht uit te rekenen uit je vermogen en je snelheid.',
      'The group does not get your weight and age. An estimated FTP is rounded to 25 W, and an estimated maximum heart rate stays here. '
        + 'But in a ride on real watts, such as a race, your weight can be worked out from your power and your speed.',
      'Dein Gewicht und Alter bekommt die Gruppe nicht. Eine geschätzte FTP ist auf 25 W gerundet, und ein geschätzter Maximalpuls bleibt hier. Aber fährst du nach '
        + 'echten Watt, wie in einem Rennen, lässt sich dein Gewicht aus Leistung und Geschwindigkeit berechnen.',
      'Le groupe ne reçoit ni ton poids ni ton âge. Une FTP estimée est arrondie à 25 W, et une fréquence cardiaque maximale estimée reste ici. Mais dans une '
        + 'sortie aux watts réels, comme une course, ton poids peut se déduire de ta puissance et de ta vitesse.')],
    // The game log (server -games): what the server keeps, or that it keeps nothing.
    [T('Deze server', 'This server', 'Dieser Server', 'Ce serveur'), app.config.games
      ? T('Hij houdt twaalf maanden bij wie reed, wanneer, welke route en training, en hoe ver: je naam, je IP-adres en je browser. '
        + 'Dat geldt voor elke groepsrit, en voor elke rit alleen die je bewaart. Van een eigen route of training niet de naam. Wie alleen kijkt of coacht, staat er niet in.',
      'For twelve months it keeps who rode, when, which route and workout, and how far: your name, your IP address and your browser. That is for each group ride, '
        + 'and each ride alone that you keep. Not the name of a route or workout of your own. Who only watches or coaches is not in it.',
      'Er hält zwölf Monate lang fest, wer gefahren ist, wann, welche Strecke und welches Training, und wie weit: deinen Namen, deine IP-Adresse und deinen Browser. '
        + 'Das gilt für jede Gruppenfahrt und für jede Fahrt allein, die du speicherst. Von einer eigenen Strecke oder einem eigenen Training nicht den Namen. Wer nur '
        + 'zusieht oder coacht, steht nicht darin.',
      'Pendant douze mois, il garde qui a roulé, quand, quel parcours et quel entraînement, et sur quelle distance : ton nom, ton adresse IP et ton navigateur. Cela '
        + 'vaut pour chaque sortie de groupe, et chaque sortie seul que tu enregistres. Pas le nom d’un parcours ou d’un entraînement à toi. Qui ne fait que regarder ou '
        + 'coacher n’y figure pas.')
      : T('Deze server bewaart niets van je ritten. Een groep staat alleen in zijn geheugen, zolang hij bestaat.',
        'This server keeps nothing of your rides. A group is only in its memory, for as long as it lasts.',
        'Dieser Server speichert nichts von deinen Fahrten. Eine Gruppe liegt nur in seinem Speicher, solange es sie gibt.',
        'Ce serveur ne garde rien de tes sorties. Un groupe n’existe que dans sa mémoire, tant qu’il dure.'),
    app.config.games && T('Meldingen: zie Huisregels.', 'Reports: see House rules.', 'Meldungen: siehe Hausregeln.', 'Signalements : voir Règles de la maison.'),
    // The groups over a restart (ROOMS_FILE).
    app.config.rooms && T('Alleen terwijl hij opnieuw start, staat je groep even in een bestand, met jullie namen, zodat de rit daarna verdergaat.',
      'Only while it restarts, your group is in a file for a moment, with your names, so that the ride goes on after.',
      'Nur während er neu startet, liegt deine Gruppe kurz in einer Datei, mit euren Namen, damit die Fahrt danach weitergeht.',
      'Seulement pendant qu’il redémarre, ton groupe est un instant dans un fichier, avec vos noms, pour que la sortie continue ensuite.'),
    // Clubs that outlive a restart (CLUBS_FILE).
    app.config.clubs && T('Van een club bewaart hij de naam, de vaste tijd, het plan en de route, zodat de link blijft werken. Niet wie erin reden.',
      'Of a club it keeps the name, the weekly time, the plan and the route, so that the link keeps working. Not who rode in it.',
      'Von einem Club speichert er den Namen, die feste Zeit, den Plan und die Strecke, damit der Link weiter funktioniert. Nicht, wer darin gefahren ist.',
      'D’un club, il garde le nom, l’heure fixe, le plan et le parcours, pour que le lien continue de marcher. Pas qui y a roulé.')],
    [T('Bellen', 'The call', 'Das Gespräch', 'L’appel'), T('Het gesprek gaat versleuteld van toestel naar toestel. Wie meebelt, ziet je IP-adres',
      'The call goes encrypted from device to device. Whoever is in it sees your IP address',
      'Das Gespräch geht verschlüsselt von Gerät zu Gerät. Wer dabei ist, sieht deine IP-Adresse',
      'L’appel passe chiffré d’appareil à appareil. Ceux qui y participent voient ton adresse IP')
      + (stun ? T(`, en de STUN-server (${stun}) ook.`, `, and so does the STUN server (${stun}).`,
        `, und der STUN-Server (${stun}) auch.`, `, et le serveur STUN (${stun}) aussi.`) : '.')],
    // Each street view the server offers, chosen or not.
    (app.config.photos || app.config.google) && [T('Straatbeeld', 'Street view', 'Straßenbilder', 'Vue de rue'),
      T('Alleen als je Straatbeeld kiest, onder Beeld bij Instellingen.', 'Only if you choose Street view, under View in Settings.',
        'Nur wenn du Straßenbilder wählst, unter Ansicht in den Einstellungen.', 'Seulement si tu choisis Vue de rue, sous Image dans les Réglages.'),
      app.config.photos && T('Mapillary en Panoramax krijgen dan je IP-adres en de stukken route die je rijdt. '
        + 'Met een eigen Mapillary-token weet Mapillary ook dat jij het bent.',
      'Mapillary and Panoramax then get your IP address and the stretches of road you ride. With a Mapillary token of your own, Mapillary also knows it is you.',
      'Mapillary und Panoramax bekommen dann deine IP-Adresse und die Streckenabschnitte, die du fährst. Mit einem eigenen Mapillary-Token weiß Mapillary auch, dass '
        + 'du es bist.',
      'Mapillary et Panoramax reçoivent alors ton adresse IP et les portions de route que tu parcours. Avec ton propre jeton Mapillary, Mapillary sait aussi que '
        + 'c’est toi.')
        + on(street && me.street !== 'google'),
      app.config.google && T('Kies je Google, dan ziet Google je route en je IP-adres.', 'If you choose Google, it sees your route and your IP address.',
        'Wählst du Google, sieht Google deine Strecke und deine IP-Adresse.', 'Si tu choisis Google, Google voit ton parcours et ton adresse IP.')
        + on(street && me.street === 'google')],
    // The map under a ride or a route: its tiles through the server (GET /api/tiles).
    app.config.tiles && [T('De kaart', 'The map', 'Die Karte', 'La carte'), T(
      `De server haalt hem bij ${app.config.tiles.host}, alleen rond waar je reed of de route gaat, en zonder te zeggen wie je bent. `
      + 'Hij bewaart de stukjes vier weken, niet wie ze vroeg.',
    `The server gets it from ${app.config.tiles.host}, only around where you rode or the route goes, and without saying who you are. `
      + 'It keeps the pieces four weeks, not who asked for them.',
    `Der Server holt sie bei ${app.config.tiles.host}, nur rund um den Ort, wo du gefahren bist oder die Strecke verläuft, und ohne zu sagen, wer du bist. Er behält `
      + 'die Kacheln vier Wochen, nicht wer sie wollte.',
    `Le serveur la prend chez ${app.config.tiles.host}, seulement autour de là où tu as roulé ou de là où passe le parcours, et sans dire qui tu es. Il garde les `
      + 'morceaux quatre semaines, pas qui les a demandés.')],
    // A world for a route of one's own (GET /api/worlds).
    app.config.worlds && [T('Je eigen route', 'Your own route', 'Deine eigene Strecke', 'Ton propre parcours'),
      T('De server maakt er een 3D-wereld bij. Die blijft een paar weken staan, zonder naam en zonder wie hem vroeg.',
      'The server makes a 3D world for it. That stays for some weeks, without a name and without who asked for it.',
      'Der Server macht eine 3D-Welt dazu. Sie bleibt ein paar Wochen, ohne Namen und ohne Angabe, wer sie wollte.',
      'Le serveur en fait un monde 3D. Il reste quelques semaines, sans nom et sans indiquer qui l’a demandé.')],
    [T('Strava, intervals.icu en Endurain', 'Strava, intervals.icu and Endurain', 'Strava, intervals.icu und Endurain', 'Strava, intervals.icu et Endurain'),
      T('Een rit gaat er alleen heen als jij hem stuurt, of vanzelf als je dat aanzet. De server geeft hem door en bewaart niets.',
        'A ride only goes there when you send it, or by itself if you turn that on. The server passes it on and keeps nothing.',
        'Eine Fahrt geht nur dorthin, wenn du sie sendest, oder von selbst, wenn du das einschaltest. Der Server reicht sie weiter und speichert nichts.',
        'Une sortie n’y va que si tu l’envoies, ou toute seule si tu l’actives. Le serveur la transmet et ne garde rien.'),
      icu.linked() && T('Je intervals.icu is gekoppeld: Trainingen haalt daar je training van vandaag op.',
        'Your intervals.icu is linked: Workouts gets your workout of today from there.',
        'Dein intervals.icu ist verknüpft: Trainings holt sich von dort dein Training von heute.',
        'Ton intervals.icu est lié : Entraînements y prend ton entraînement du jour.')],
  ].filter(Boolean).map(([what, ...lines]) => [h('h3', {}, what), lines.filter(Boolean).map(x => h('p', {}, x))]);
}

// The app on an iPhone or iPad, step by step: from TestFlight (Apple's
// app for apps on trial), or from the App Store once it is there. ios: the
// server's link to it (IOS_APP_URL).
const FLIGHT = 'https://apps.apple.com/app/testflight/id899247664';
export const testflight = ios => /^https:\/\/testflight\.apple\.com\//.test(ios || '');
export function appSheet(ios, device) {
  const flight = testflight(ios);
  sheet(T(`De Indoor Tourist-app op je ${device}`, `The Indoor Tourist app on your ${device}`,
    `Die App Indoor Tourist auf deinem ${device}`, `L’application Indoor Tourist sur ton ${device}`), () => [
    h('p', {}, T('Dezelfde Indoor Tourist, met Bluetooth erbij. Alleen rijden kan ook zonder internet. ',
      'The same Indoor Tourist, with Bluetooth added. Riding alone works without internet too. ',
      'Dasselbe Indoor Tourist, mit Bluetooth dazu. Allein fahren geht auch ohne Internet. ',
      'Le même Indoor Tourist, avec le Bluetooth en plus. Rouler seul marche aussi sans internet. '),
      flight ? T('Hij staat nog niet in de App Store. Je krijgt hem via TestFlight, de app van Apple om nieuwe apps vast te proberen. '
      + 'Gratis, en zonder account bij Indoor Tourist.',
      'It is not in the App Store yet. You get it through TestFlight, Apple’s app to try new apps early. Free, and without an account with Indoor Tourist.',
      'Sie ist noch nicht im App Store. Du bekommst sie über TestFlight, Apples App, um neue Apps vorab zu testen. Kostenlos und ohne Konto bei Indoor Tourist.',
      'Elle n’est pas encore dans l’App Store. Tu l’obtiens par TestFlight, l’application d’Apple pour essayer les nouveautés. Gratuit, et sans compte chez '
        + 'Indoor Tourist.') : ''),
    h('ol', { class: 'how' },
      flight && h('li', {}, T('Installeer TestFlight uit de App Store: ', 'Install TestFlight from the App Store: ',
        'Installiere TestFlight aus dem App Store: ', 'Installe TestFlight depuis l’App Store : '),
        link(FLIGHT, T('TestFlight in de App Store', 'TestFlight in the App Store', 'TestFlight im App Store', 'TestFlight dans l’App Store')), '.'),
      h('li', {}, flight ? T(`Open de uitnodiging hieronder, op deze ${device}. TestFlight gaat open: accepteer de uitnodiging en installeer Indoor Tourist.`,
        `Open the invitation below, on this ${device}. TestFlight opens: accept the invitation and install Indoor Tourist.`,
        `Öffne die Einladung unten, auf diesem ${device}. TestFlight öffnet sich: Nimm die Einladung an und installiere Indoor Tourist.`,
        `Ouvre l’invitation ci-dessous, sur cet ${device}. TestFlight s’ouvre : accepte l’invitation et installe Indoor Tourist.`)
        : T('Installeer Indoor Tourist met de knop hieronder.', 'Install Indoor Tourist with the button below.',
          'Installiere Indoor Tourist mit dem Knopf unten.', 'Installe Indoor Tourist avec le bouton ci-dessous.')),
      h('li', {}, T('Open Indoor Tourist, met het pictogram op je beginscherm', 'Open Indoor Tourist, with the icon on your home screen',
        'Öffne Indoor Tourist mit dem Symbol auf deinem Home-Bildschirm', 'Ouvre Indoor Tourist, avec l’icône sur ton écran d’accueil')
        + (flight ? T(' of vanuit TestFlight', ' or from TestFlight', ' oder aus TestFlight', ' ou depuis TestFlight')
        : '') + T('. Je ziet hetzelfde als hier.', '. You see the same as here.', '. Du siehst dasselbe wie hier.', '. Tu vois la même chose qu’ici.')),
      h('li', {}, T('Tik op Trainer verbinden. Vraagt Indoor Tourist of hij Bluetooth mag gebruiken, zeg dan ja. Om te bellen vraagt hij ook naar je camera en microfoon.',
        'Tap Connect your trainer. When Indoor Tourist asks to use Bluetooth, say yes. For a call it also asks for your camera and microphone.',
        'Tippe auf Trainer verbinden. Fragt Indoor Tourist, ob es Bluetooth benutzen darf, sag Ja. Fürs Gespräch fragt es auch nach Kamera und Mikrofon.',
        'Touche Connecter le home-trainer. Quand Indoor Tourist demande à utiliser le Bluetooth, dis oui. Pour un appel, il demande aussi la caméra et le micro.'))),
    h('a', { class: 'btn go wide', href: ios, target: '_blank', rel: 'noopener' },
      flight ? T('Open de uitnodiging', 'Open the invitation', 'Einladung öffnen', 'Ouvrir l’invitation') : T('Indoor Tourist in de App Store',
        'Indoor Tourist in the App Store',
        'Indoor Tourist im App Store', 'Indoor Tourist dans l’App Store')),
    flight && h('p', { class: 'hint' }, T('Een versie uit TestFlight werkt 90 dagen; TestFlight zegt het als er een nieuwe is. '
      + 'Werkt hij niet meer, vraag dan wie je Indoor Tourist liet zien om een nieuwe.',
    'A version from TestFlight works for 90 days; TestFlight says when there is a new one. If it no longer works, ask whoever showed you Indoor Tourist for a new one.',
    'Eine Version aus TestFlight läuft 90 Tage; TestFlight sagt Bescheid, wenn es eine neue gibt. Läuft sie nicht mehr, frag die Person, die dir Indoor Tourist gezeigt hat, '
      + 'nach einer neuen.',
    'Une version de TestFlight marche 90 jours ; TestFlight prévient quand il y en a une nouvelle. Si elle ne marche plus, demandes-en une à qui t’a montré Indoor Tourist.')),
    h('p', { class: 'hint' }, T('De app begint met een schone lei. Je ritten en instellingen uit de browser zet je over met een back-up, bij Mijn ritten.',
      'The app starts with a clean slate. Move your rides and settings from the browser with a backup, in My rides.',
      'Die App fängt bei null an. Deine Fahrten und Einstellungen aus dem Browser bringst du mit einem Backup herüber, in Meine Fahrten.',
      'L’application démarre à zéro. Transfère tes sorties et tes réglages du navigateur avec une sauvegarde, dans Mes sorties.')),
  ]);
}

// The app on Android, step by step: an apk, installed by hand. at: the
// server's link to it (ANDROID_APP_URL). Chrome there connects a trainer as
// well, so nobody needs the app.
function androidSheet(at) {
  sheet(T('De Indoor Tourist-app voor Android', 'The Indoor Tourist app for Android', 'Die App Indoor Tourist für Android', 'L’application Indoor Tourist pour Android'), () => [
    h('p', {}, T('Dezelfde Indoor Tourist, over het hele scherm. Alleen rijden kan ook zonder internet. Het hoeft niet: in Chrome werkt je trainer net zo goed.',
      'The same Indoor Tourist, over the whole screen. Riding alone works without internet too. You don’t need it: your trainer works just as well in Chrome.',
      'Dasselbe Indoor Tourist, über den ganzen Bildschirm. Allein fahren geht auch ohne Internet. Du brauchst sie nicht unbedingt: In Chrome läuft dein Trainer genauso gut.',
      'Le même Indoor Tourist, en plein écran. Rouler seul marche aussi sans internet. Elle n’est pas indispensable : ton home-trainer marche aussi bien dans Chrome.')),
    h('ol', { class: 'how' },
      h('li', {}, T('Download de app met de knop hieronder. Hij komt niet uit de Play Store, dus je telefoon vraagt of je dat zeker weet.',
        'Download the app with the button below. It does not come from the Play Store, so your phone asks whether you are sure.',
        'Lade die App mit dem Knopf unten herunter. Sie kommt nicht aus dem Play Store, also fragt dein Handy, ob du sicher bist.',
        'Télécharge l’application avec le bouton ci-dessous. Elle ne vient pas du Play Store, ton téléphone demande donc si tu es sûr.')),
      h('li', {}, T('Open het bestand. Vraagt Android of je browser apps mag installeren, sta dat dan toe, en tik op Installeren.',
        'Open the file. When Android asks whether your browser may install apps, allow it, and tap Install.',
        'Öffne die Datei. Fragt Android, ob dein Browser Apps installieren darf, erlaube es und tippe auf Installieren.',
        'Ouvre le fichier. Si Android demande si ton navigateur peut installer des applications, autorise-le, et touche Installer.')),
      h('li', {}, T('Open Indoor Tourist en tik op Trainer verbinden. Vraagt hij naar apparaten in de buurt, zeg dan ja: dat is Bluetooth.',
        'Open Indoor Tourist and tap Connect your trainer. When it asks for nearby devices, say yes: that is Bluetooth.',
        'Öffne Indoor Tourist und tippe auf Trainer verbinden. Fragt es nach Geräten in der Nähe, sag Ja: Das ist Bluetooth.',
        'Ouvre Indoor Tourist et touche Connecter le home-trainer. S’il demande les appareils à proximité, dis oui : c’est le Bluetooth.'))),
    h('a', { class: 'btn go wide', href: at, target: '_blank', rel: 'noopener' },
      T('Download de app', 'Download the app', 'App herunterladen', 'Télécharger l’application')),
    h('p', { class: 'hint' }, T('Een nieuwe versie zet je er net zo overheen, je ritten blijven staan. Je ritten uit de browser zet je over met een back-up, bij Mijn ritten.',
      'A new version goes over it the same way, and your rides stay. Move your rides from the browser with a backup, in My rides.',
      'Eine neue Version installierst du genauso darüber, deine Fahrten bleiben. Deine Fahrten aus dem Browser bringst du mit einem Backup herüber, in Meine Fahrten.',
      'Une nouvelle version s’installe par-dessus de la même façon, et tes sorties restent. Transfère tes sorties du navigateur avec une sauvegarde, dans Mes '
        + 'sorties.')),
  ]);
}
