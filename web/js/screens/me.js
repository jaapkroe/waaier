// About the rider, and the devices.
import { sensors, supported } from '../ble/sensors.js';
import { dial } from '../dial.js';
import { LEVELS, fits } from '../engine/workout.js';
import { changeMe } from '../main.js';
import { learnBeat, myBeat, myFtp, myMaxHr, setOwn } from '../session.js';
import { screenTab } from '../hud.js';
import { me, store } from '../store.js';
import { T, btn, choice, fill, fmt, h, named, note, relive, sheet, stepper, toggle } from '../ui.js';
import { worldFor } from '../view/choice3d.js';
import { APP } from '../where.js';
import { ask, meaning } from '../words.js';
import { ownText } from './coach.js';
import { appSheet, helpSheet, testflight } from './help.js';
import { mayPhoto, viewField } from './picture.js';
import { soundFields } from './sounds.js';
import { wardrobe } from './wardrobe.js';

// How a rider who does not know their FTP rides now: in plain words, and
// what that means.
const LEVEL = () => ({
  new: [T('Net begonnen', 'Just started', 'Gerade angefangen', 'Débutant'),
    T('Ik fiets weinig, of pas sinds kort', 'I ride little, or only since lately', 'Ich fahre wenig oder erst seit Kurzem', 'Je roule peu, ou depuis peu')],
  some: [T('Af en toe', 'Now and then', 'Ab und zu', 'De temps en temps'),
    T('Een rondje van een uur gaat prima', 'An hour’s ride is fine', 'Eine Stunde Radfahren ist kein Problem', 'Une heure de vélo passe bien')],
  fit: [T('Getraind', 'Trained', 'Trainiert', 'Entraîné'), T('Ik train een paar keer per week', 'I train a few times a week',
    'Ich trainiere ein paarmal pro Woche', 'Je m’entraîne quelques fois par semaine')],
  race: [T('Wedstrijd', 'Racing', 'Rennen', 'Compétition'), T('Ik rijd wedstrijden of train met een plan', 'I race, or train with a plan',
    'Ich fahre Rennen oder trainiere nach Plan', 'Je cours, ou je m’entraîne avec un plan')],
});

// The settings: one sheet, the same before the ride and on the way, where it
// all counts from the next second. Left out on the way is only what cannot
// be chosen then: the level, as it would set the FTP, and so every target,
// back to a guess in the middle of a workout; and a picture or a map this
// route does not have.
// first: the questions before the first ride, once; `then` goes on.
export function profileSheet(app, { first = false, then } = {}) {
  const s = app.session;
  // What this ride's route has: a 3D world, street photos.
  const world = !s || !!worldFor(s), street = !s || mayPhoto(app, s);
  // Only the devices follow the devices: a dial in use stays as it is.
  const kit = h('div', { class: 'kit' });
  // My rider and what it wears: one drawing, that goes on turning from choice to choice.
  const closet = wardrobe({ first });
  // Who knows their FTP, the first time: until it is typed it is the guess
  // still, said so, not their own.
  let own = me.ftp > 0;
  // In tabs: the rider, their body, the riding, the picture, and the screen
  // over it. First the rider; on the way the screen.
  let tab = s ? 'screen' : 'rider';
  const d = sheet(first ? T('Eerst even over jou', 'First, about you', 'Erst kurz zu dir', 'D’abord, parlons de toi') : T('Instellingen', 'Settings',
    'Einstellungen', 'Réglages'), (draw, close) => {
    const set = patch => { changeMe(patch); draw(); };
    const name = h('input', { class: 'text', maxlength: 16, value: me.name, autocomplete: 'given-name', placeholder: T('Je naam', 'Your name', 'Dein Name', 'Ton nom'),
      'aria-label': T('Je naam', 'Your name', 'Dein Name', 'Ton nom'), oninput: () => changeMe({ name: name.value.trim() }),
      // The rider of who has no number of their own (store.js) is drawn by the name: anew once it is typed.
      onchange: closet.show });
    const number = (key, label, lo, hi, unit, o) => dial({ label, named: false, get: () => me[key], set: v => changeMe({ [key]: Math.round(v) }),
      lo, hi, show: v => [v + unit], ...o });
    const field = (label, what, ...kids) => h('div', { class: 'field' }, named(label, what), ...kids);
    const guessed = T('geschat', 'estimated', 'geschätzt', 'estimée');
    const unset = v => (v ? [String(v)] : [T('niet ingevuld', 'not set', 'nicht ausgefüllt', 'non renseigné')]);
    const follows = h('div', { class: 'field tall' }, named(T('In een training volgt de trainer', 'In a workout the trainer follows',
      'In einem Training folgt der Trainer', 'Dans un entraînement, le home-trainer suit'), ask('erg')),
      choice(T('In een training volgt de trainer', 'In a workout the trainer follows',
        'In einem Training folgt der Trainer', 'Dans un entraînement, le home-trainer suit'),
        [[true, T('de training', 'the workout', 'dem Training', 'l’entraînement')], [false, T('de route', 'the route', 'der Strecke', 'le parcours')]],
          me.erg, v => set({ erg: v })),
      sensors.ready && !sensors.controls && h('p', { class: 'hint' },
        T('Je trainer regelt zelf geen weerstand, dus hij volgt geen van beide: je schakelt zelf.',
        'Your trainer controls no resistance itself, so it follows neither: you shift yourself.',
        'Dein Trainer regelt selbst keinen Widerstand, also folgt er keinem von beiden: Du schaltest selbst.',
        'Ton home-trainer ne règle pas lui-même la résistance, il ne suit donc ni l’un ni l’autre : c’est toi qui changes de vitesse.')));
    const steep = field(T('Hoe steil voelt een klim?', 'How steep does a climb feel?',
      'Wie steil fühlt sich ein Anstieg an?', 'À quel point une montée paraît-elle raide ?'),
      T('Op 100% voel je de echte helling, op 50% voelt 8% als 4%. Je snelheid volgt altijd de echte weg.',
        'At 100% you feel the real slope, at 50% 8% feels like 4%. Your speed always follows the real road.',
        'Bei 100% spürst du die echte Steigung, bei 50% fühlen sich 8% wie 4% an. Deine Geschwindigkeit folgt immer der echten Straße.',
        'À 100% tu sens la vraie pente, à 50%, 8% en paraissent 4. Ta vitesse suit toujours la vraie route.'),
      number('steep', T('Helling', 'Slope', 'Steigung', 'Pente'), 0, 100, '%', { step: 10, px: 14, get: () => Math.round(me.steep * 100),
      set: v => changeMe({ steep: Math.round(v) / 100 }) }));
    // Virtual gears, off unless chosen: off, the gear is neutral at once.
    const gears = toggle(T('Virtuele versnellingen', 'Virtual gears', 'Virtuelle Gänge', 'Vitesses virtuelles'),
      T('Voor een trainer met één tandwiel (zoals een Zwift Cog), of om op het scherm te schakelen. De versnellingen van je fiets werken altijd.',
        'For a trainer with one cog (such as a Zwift Cog), or to shift on the screen. Your bike’s own gears always work.',
        'Für einen Trainer mit nur einem Ritzel (wie einem Zwift Cog), oder um auf dem Bildschirm zu schalten. Die Gänge deines Rads funktionieren immer.',
        'Pour un home-trainer à un seul pignon (comme un Zwift Cog), ou pour changer de vitesse à l’écran. Les vitesses de ton vélo '
          + 'marchent toujours.'), store.get('gears') === true,
      v => { store.set('gears', v); if (!v && app.session) app.session.gear = 0; draw(); app.refresh(); });
    // A dial does not draw the sheet anew: the tap that ends its typing may be on the next one.
    // The FTP, one number. Until it is set, a guess from the level and the
    // weight, said so, and it follows the weight.
    const ftpDial = number('ftp', 'FTP', 50, 600, ' W', { step: 5, get: myFtp, show: v => [v + ' W', !me.ftp && guessed],
      set: v => { const was = me.ftp; changeMe({ ftp: Math.round(v) }); if (!was) level.replaceWith(level = levels()); fit(); } });
    const ftp = field('FTP', ask('ftp'), ftpDial);
    // The guess; behind its ?, that it may stay as it is.
    const est = h('span');
    const guess = h('p', { class: 'hint', 'aria-live': 'polite' }, est, ask('ftp',
      T('Laat hem gerust zo: rij je eens 20 minuten flink door, dan zegt Indoor Tourist het als hij hoger is.',
        'Feel free to leave it: ride hard for 20 minutes once, and Indoor Tourist says so when it is higher.',
        'Lass sie ruhig so: Fährst du mal 20 Minuten kräftig durch, sagt Indoor Tourist Bescheid, wenn sie höher ist.',
        'Tu peux la laisser ainsi : roule une fois 20 minutes à fond, et Indoor Tourist te dira si elle est plus haute.')));
    const say = () => { est.textContent = T(`Dan schatten we je FTP op ${myFtp()} W.`, `Then we estimate your FTP at ${myFtp()} W.`,
      `Dann schätzen wir deine FTP auf ${myFtp()} W.`, `Nous estimons alors ta FTP à ${myFtp()} W.`); };
    say();
    // The weight, and the age below it, stay here: a group hears neither
    // (profile), and of what comes from them a guess of the FTP to 25 W and
    // none of the heart rate; what goes where says so.
    const weight = field(T('Gewicht', 'Weight', 'Gewicht', 'Poids'),
      T('Blijft op je toestel: een groep hoort hem niet.', 'Stays on your device: a group does not hear it.',
        'Bleibt auf deinem Gerät: Eine Gruppe erfährt es nicht.', 'Reste sur ton appareil : un groupe ne le reçoit pas.'),
    number('kg', T('Gewicht', 'Weight', 'Gewicht', 'Poids'), 35, 160, ' kg', { set: v => { changeMe({ kg: Math.round(v) }); ftpDial.update(); say(); } }));
    // The heart: a maximum of one's own, or a guess from the age. The
    // threshold heart rate, for who knows it, for ceilings and zones.
    const hrDial = number('maxhr', T('Maximale hartslag', 'Maximum heart rate', 'Maximalpuls', 'Fréquence cardiaque maximale'), 120, 230, '',
      { get: myMaxHr, show: v => [String(v), !me.maxhr && guessed],
      set: v => { changeMe({ maxhr: Math.round(v) }); } });
    // Under their heading, Heart rate: so short names do.
    const maxhr = field(T('Maximum', 'Maximum', 'Maximum', 'Maximum'), ask('heart',
      T('Weet je hem? Typ hem. Anders schatten we hem uit je leeftijd.', 'Know it? Type it. Otherwise we estimate it from your age.',
        'Kennst du ihn? Gib ihn ein. Sonst schätzen wir ihn aus deinem Alter.',
        'Tu la connais ? Saisis-la. Sinon nous l’estimons d’après ton âge.')), hrDial);
    const age = field(T('Leeftijd', 'Age', 'Alter', 'Âge'),
      T('Voor de schatting van je FTP en je maximale hartslag. Je leeftijd blijft op je toestel: een groep hoort hem niet.',
      'To estimate your FTP and your maximum heart rate. Your age stays on your device: a group does not hear it.',
      'Für die Schätzung deiner FTP und deines Maximalpulses. Dein Alter bleibt auf deinem Gerät: Eine Gruppe erfährt es nicht.',
      'Pour estimer ta FTP et ta fréquence cardiaque maximale. Ton âge reste sur ton appareil : un groupe ne le reçoit pas.'),
      number('age', T('Leeftijd', 'Age', 'Alter', 'Âge'),
        12, 99, '', { free: 40, show: unset, set: v => { changeMe({ age: Math.round(v) }); hrDial.update(); ftpDial.update(); say(); } }));
    const lthr = field(T('Drempel', 'Threshold', 'Schwelle', 'Seuil'), ask('lthr'),
      number('lthr', T('Drempelhartslag', 'Threshold heart rate', 'Schwellenpuls', 'Fréquence cardiaque au seuil'),
        100, 220, '', { free: Math.round(0.9 * myMaxHr()), show: unset }));
    // How my heart usually beats, for the coach: off until turned on here, and what it says of me.
    const told = h('p', { class: 'hint', 'aria-live': 'polite' }), tell = () => { told.textContent = !me.tells ? '' : myBeat()
      ? T(`De groep krijgt: ${myBeat()} slagen rond je FTP.`, `The group gets: ${myBeat()} beats around your FTP.`, `Die Gruppe bekommt: ${myBeat()} Schläge rund um deine FTP.`,
        `Le groupe reçoit : ${myBeat()} battements autour de ta FTP.`)
      : T('Nog niet genoeg ritten met hartslag: het begint bij drie in acht weken.', 'Not enough rides with heart rate yet: it starts at three in eight weeks.',
        'Noch nicht genug Fahrten mit Puls: Es beginnt bei drei in acht Wochen.', 'Pas encore assez de sorties avec fréquence cardiaque : il en faut trois en huit semaines.'); };
    const tells = toggle(T('Mijn gewone hartslag delen', 'Share my usual heart rate', 'Meinen üblichen Puls teilen', 'Partager ma FC habituelle'),
      T('Zo ziet de coach of hetzelfde vermogen je vandaag meer kost dan anders. Je toestel rekent uit je laatste ritten één getal uit: hoe snel je hart klopt rond je FTP. '
        + 'Je groep krijgt dat getal, je ritten niet.',
      'So the coach sees whether the same power costs you more today than usual. Your device works out one number from your last rides: '
        + 'how fast your heart beats around your FTP. Your group gets that number, not your rides.',
      'So sieht der Coach, ob dich dieselbe Leistung heute mehr kostet als sonst. Dein Gerät berechnet aus deinen letzten Fahrten eine Zahl: '
        + 'wie schnell dein Herz rund um deine FTP schlägt. Deine Gruppe bekommt diese Zahl, deine Fahrten nicht.',
      'Le coach voit ainsi si la même puissance te coûte plus que d’habitude. Ton appareil tire un seul nombre de tes dernières sorties : '
        + 'à quelle vitesse ton cœur bat autour de ta FTP. Ton groupe reçoit ce nombre, pas tes sorties.'),
      me.tells, v => { set({ tells: v }); learnBeat().then(() => draw()); });
    tell();
    // How strong, as one plain choice: picked, the FTP is guessed from it
    // again, and the best minute of a test goes with the FTP it gave.
    const levels = () => h('div', { class: 'field tall' }, named(T('Niveau', 'Level', 'Niveau', 'Niveau'),
      me.ftp > 0 && T('Kies er een, dan schatten we je FTP weer.', 'Pick one to have your FTP estimated again.',
        'Wähle eins, dann schätzen wir deine FTP wieder.', 'Choisis-en un pour que nous estimions de nouveau ta FTP.')),
      choice(T('Niveau', 'Level', 'Niveau', 'Niveau'), LEVELS.map(([id]) => [id, LEVEL()[id][0]]), me.ftp ? '' : me.level, v => set({ level: v, ftp: 0, map: 0 })));
    let level = levels();
    // The best minute of a ramp test, kept with its FTP: work above FTP leans
    // on it, while the two fit.
    const fitted = h('small', { 'aria-live': 'polite' });
    const fit = () => {
      fitted.textContent = !me.map || fits(myFtp(), me.map) ? ''
        : T('Past niet bij je FTP, dus telt nu niet mee. Doe de test nog eens.', 'It does not fit your FTP, so it does not count now. Do the test again.',
          'Passt nicht zu deiner FTP und zählt deshalb jetzt nicht. Mach den Test noch einmal.',
          'Elle ne va pas avec ta FTP, donc elle ne compte pas pour l’instant. Refais le test.');
    };
    fit();
    const map = me.map > 0 && h('div', { class: 'field' }, h('span', {}, named(T('Beste minuut', 'Best minute', 'Beste Minute', 'Meilleure minute'),
      T('Uit de FTP-test. Stappen boven je FTP rekenen ermee.', 'From the FTP test. Steps above your FTP use it.',
        'Aus dem FTP-Test. Schritte über deiner FTP rechnen damit.', 'Du test FTP. Les étapes au-dessus de ta FTP s’en servent.')), fitted),
      number('map', T('Beste minuut', 'Best minute', 'Beste Minute', 'Meilleure minute'), 100, 1500, ' W',
      { step: 5, free: 1, show: v => (v ? [v + ' W'] : unset(v)), set: v => { changeMe({ map: Math.round(v) }); fit(); } }));
    // The workout under way, in per cent: harder or easier for everyone, by who
    // leads it, and how far the others may go themselves; else my own, as far
    // as the coach allows. A test is ridden as it is.
    const c = s?.clock, trains = !!s?.workout && !s.test, group = trains && !s.solo;
    const step = (label, hint, text, change, about) => field(label, hint, stepper(label, text, x => { change(x); relive(); }, { about: meaning(about) }));
    const percent = trains && [
      s.leads && step(T('Training', 'Workout', 'Training', 'Entraînement'),
        s.solo ? T('Zwaarder of lichter dan gepland: al je doelen gaan mee', 'Harder or easier than planned: all your targets follow',
          'Schwerer oder leichter als geplant: Alle deine Ziele gehen mit', 'Plus dur ou plus facile que prévu : toutes tes cibles suivent')
        : T('Zwaarder of lichter dan gepland, voor iedereen', 'Harder or easier than planned, for everyone',
          'Schwerer oder leichter als geplant, für alle',
          'Plus dur ou plus facile que prévu, pour tous'), fmt.pct(c.level), x => s.harder(x), 'level'),
      group && s.leads && step(T('Eigen niveau', 'Own level', 'Eigenes Niveau', 'Niveau personnel'), T('Zo ver mag ieder het zelf zwaarder of lichter zetten',
        'How far each rider may make it harder or easier themselves',
        'So weit darf es jeder selbst schwerer oder leichter stellen', 'Jusqu’où chacun peut se le rendre plus dur ou plus facile'),
        c.own ? '±' + fmt.pct(c.own) : T('uit', 'off', 'aus', 'off'),
          x => s.op('own', Math.min(0.1, Math.max(0, Math.round(((c.own || 0) + x * 0.01) * 100) / 100))), 'own'),
      group && !s.leads && !s.watching && c.own > 0 && step(T('Mijn eigen niveau', 'My own level', 'Mein eigenes Niveau', 'Mon niveau personnel'),
        T('Bovenop dat van de coach', 'On top of the coach’s', 'Zusätzlich zu dem des Coachs', 'En plus de celui du coach'), ownText(s.own),
        x => setOwn(Math.min(1 + c.own, Math.max(1 - c.own, Math.round((s.own + x * 0.01) * 100) / 100))), 'own'),
    ];
    const who = h('label', { class: 'field' }, h('b', {}, T('Naam', 'Name', 'Name', 'Nom')), name);
    // The first time only what a first ride needs: a name, the rider, the
    // weight, the age (without it the guess of the FTP and of the heart's
    // maximum is far too high for who is 60), and how you ride now, in plain
    // words, or your own FTP. It does not come back; the rest is in the settings.
    if (first) {
      return [
        h('p', {}, T('Een paar vragen, zodat trainingen en je snelheid bij je passen. Alles kun je later veranderen bij Instellingen.',
          'A few questions, so that workouts and your speed suit you. You can change it all later in Settings.',
          'Ein paar Fragen, damit Trainings und Geschwindigkeit zu dir passen. Alles kannst du später in den Einstellungen ändern.',
          'Quelques questions, pour que les entraînements et ta vitesse te correspondent. Tu pourras tout changer plus tard dans les Réglages.')),
        who, closet.view(set), weight, age,
        h('div', { class: 'field tall' }, h('b', {}, T('Hoe fiets je nu?', 'How do you ride now?', 'Wie fährst du jetzt?', 'Comment roules-tu en ce moment ?')),
          choice(T('Hoe fiets je nu?', 'How do you ride now?', 'Wie fährst du jetzt?', 'Comment roules-tu en ce moment ?'),
            [...LEVELS.map(([id]) => [id, ...LEVEL()[id]]), ['own', T('Ik weet mijn FTP', 'I know my FTP', 'Ich kenne meine FTP', 'Je connais ma FTP'),
            T('Uit een test of een andere app', 'From a test or another app', 'Aus einem Test oder einer anderen App', 'D’un test ou d’une autre application')]],
              own ? 'own' : me.level,
            v => { own = v === 'own'; if (own) draw(); else set({ level: v, ftp: 0 }); }),
          own ? ftp : guess),
        btn(T('Verder', 'Continue', 'Weiter', 'Continuer'), () => {
          if (!me.name) {
            name.focus();
            note(T('Vul je naam in, dan herkennen de anderen je.', 'Fill in your name so the others know you.',
              'Gib deinen Namen ein, dann erkennen dich die anderen.', 'Indique ton nom pour que les autres te reconnaissent.'));
            return;
          }
          close();
          then();
        }, { cls: 'go wide' }),
      ];
    }
    return [
      h('div', { class: 'tabs' }, choice(T('Instellingen', 'Settings', 'Einstellungen', 'Réglages'),
        [['rider', T('Renner', 'Rider', 'Fahrer', 'Cycliste')], ['body', T('Vorm', 'Fitness', 'Fitness', 'Forme')], ['ride', T('Rijden', 'Riding', 'Fahren', 'Rouler')],
        ['view', T('Beeld', 'View', 'Ansicht', 'Image')], ['screen', T('Scherm', 'Screen', 'Display', 'Écran')]], tab, v => { tab = v; draw(); })),
      tab === 'rider' && [who, closet.view(set)],
      tab === 'body' && [percent, weight, ftp, !s && level, map, h('h3', {}, T('Hartslag', 'Heart rate', 'Puls', 'Fréquence cardiaque')), maxhr, age, lthr, tells, told],
      // The devices first: one that dropped out is connected again, or swapped, here.
      tab === 'ride' && [h('h3', {}, T('Trainer en sensoren', 'Trainer and sensors', 'Trainer und Sensoren', 'Home-trainer et capteurs')), fill(kit, kitOf(app)),
        h('h3', {}, T('De trainer', 'The trainer', 'Der Trainer', 'Le home-trainer')), follows, steep, gears],
      tab === 'view' && [(world || street) ? viewField(app, draw, { world, street })
        : h('p', {}, T('Deze route heeft geen 3D-wereld en geen foto’s: je ziet de getekende weg.', 'This route has no 3D world and no photos: you see the drawn road.',
          'Diese Strecke hat keine 3D-Welt und keine Fotos: Du siehst die gezeichnete Straße.',
          'Ce parcours n’a ni monde 3D ni photos : tu vois la route dessinée.')),
      soundFields(draw)],
      tab === 'screen' && screenTab(app, draw),
    ];
  }, { live: () => JSON.stringify([s?.clock?.level, s?.clock?.own, s?.workout && s.own, s?.leads]) });
  d.addEventListener('close', closet.stop);
  d.addEventListener('close', sensors.watch(() => { if (kit.isConnected) fill(kit, kitOf(app)); }));
  // In tabs, as tall as the screen allows: the tabs stay where they are from one to the next.
  if (!first) d.classList.add('tabbed');
  return d;
}

// The devices in the settings; without Bluetooth here, the way to the sheet that says why.
const kitOf = app => (supported() ? devices() : btn(T('Trainer verbinden', 'Connect your trainer', 'Trainer verbinden', 'Connecter le home-trainer'),
  app.sensors, { cls: 'wide' }));

export const KINDS = () => [
  ['trainer', T('Trainer', 'Trainer', 'Trainer', 'Home-trainer'), T('Tacx, Wahoo, Elite en andere met Bluetooth', 'Tacx, Wahoo, Elite and others with Bluetooth',
    'Tacx, Wahoo, Elite und andere mit Bluetooth', 'Tacx, Wahoo, Elite et d’autres en Bluetooth')],
  ['hr', T('Hartslag', 'Heart rate', 'Puls', 'Fréquence cardiaque'),
    T('Borstband, of een horloge dat zijn hartslag uitzendt', 'Chest strap, or a watch that broadcasts',
      'Brustgurt, oder eine Uhr, die ihren Puls sendet', 'Ceinture cardio, ou une montre qui diffuse')],
  ['cadence', T('Trapfrequentie', 'Cadence', 'Trittfrequenz', 'Cadence'), T('Alleen nodig als je trainer die niet meet', 'Only if your trainer does not measure it',
    'Nur nötig, wenn dein Trainer sie nicht misst', 'Seulement si ton home-trainer ne la mesure pas')],
  ['meter', T('Vermogensmeter', 'Power meter', 'Leistungsmesser', 'Capteur de puissance'), T('Pedalen of crank. Zijn watts tellen; een slimme trainer volgt ze',
    'Pedals or crank. Its watts count; a smart trainer follows them',
    'Pedale oder Kurbel. Seine Watt zählen; ein smarter Trainer folgt ihnen',
    'Pédales ou manivelle. Ses watts comptent ; un home-trainer connecté les suit')],
  ['buttons', T('Schakelknoppen', 'Shift buttons', 'Schaltknöpfe', 'Boutons de vitesse'),
    T('Met OpenBikeControl; die van Zwift, SRAM en Shimano via de app BikeControl op een ander apparaat',
    'With OpenBikeControl; those of Zwift, SRAM and Shimano through the app BikeControl on another device',
    'Mit OpenBikeControl; die von Zwift, SRAM und Shimano über die App BikeControl auf einem anderen Gerät',
    'Avec OpenBikeControl ; ceux de Zwift, SRAM et Shimano via l’application BikeControl sur un autre appareil')],
];

// What the devices did, to send along when something does not work.
async function copyLog() {
  const text = [navigator.userAgent, ...sensors.log].join('\n');
  try { await navigator.clipboard.writeText(text); note(T('Gekopieerd.', 'Copied.',
    'Kopiert.', 'Copié.')); } catch { sheet(T('Logboek', 'Log', 'Protokoll', 'Journal'), () => h('pre', { class: 'log' }, text)); }
}

// Why there is no Bluetooth here, and where there is. Every browser on an
// iPhone is Safari inside; the app (docs/apps.md) brings Bluetooth, and its
// user agent ends in IndoorTourist/<version>, on Android too; that of an app until 1.1,
// which shows the site, in Waaier/<version>. A web app on the home screen has the
// same icon as the app, and no Bluetooth either. Elsewhere: Firefox has none;
// Chrome on Linux has it behind a switch; a laptop may have no Bluetooth LE,
// or the browser may not use it. why: sensors.none, or 'api' when the
// browser has no Web Bluetooth.
const FLAG = 'chrome://flags/#enable-experimental-web-platform-features';
function noBluetooth(app, why) {
  const ua = navigator.userAgent;
  const box = (text, ...more) => h('div', { class: 'board alert' }, h('p', {}, text), ...more);
  const rest = T(' Meedoen met een groep, bellen en coachen kan hier wel.', ' Joining a group, calling and coaching do work here.',
    ' Bei einer Gruppe mitmachen, reden und coachen geht hier.', ' Rejoindre un groupe, appeler et coacher marchent ici.');
  const allow = T('Sta het toe bij de site-instellingen (het slotje voor het adres), of in de instellingen van je systeem.',
    'Allow it in the site settings (the lock before the address), or in your system’s settings.',
    'Erlaube es in den Website-Einstellungen (das Schloss vor der Adresse) oder in den Einstellungen deines Systems.',
    'Autorise-le dans les réglages du site (le cadenas devant l’adresse), ou dans ceux de ton système.');
  const dongle = T('Op een laptop of pc: Windows 10 of nieuwer, met een Bluetooth-dongle van 4.0 of nieuwer (een tientje), werkt wel. ',
    'On a laptop or PC: Windows 10 or newer, with a Bluetooth dongle of 4.0 or newer (about ten euros), does work. ',
    'Auf einem Laptop oder PC: Windows 10 oder neuer, mit einem Bluetooth-Dongle ab 4.0 (etwa zehn Euro), geht. ',
    'Sur un portable ou un PC : Windows 10 ou plus récent, avec une clé Bluetooth 4.0 ou plus (une dizaine d’euros), ça marche. ')
    + T('Een trainer met alleen ANT+ kan niet: een browser kent geen ANT+.', 'A trainer with only ANT+ cannot: a browser knows no ANT+.',
      'Ein Trainer nur mit ANT+ geht nicht: Ein Browser kennt kein ANT+.',
      'Un home-trainer uniquement ANT+ ne marche pas : un navigateur ne connaît pas l’ANT+.');
  if (why === 'radio') {
    return box(T('Dit apparaat heeft geen Bluetooth LE, dus geen trainer.', 'This device has no Bluetooth LE, so no trainer.',
      'Dieses Gerät hat kein Bluetooth LE, also keinen Trainer.', 'Cet appareil n’a pas de Bluetooth LE, donc pas de home-trainer.') + rest,
      h('p', {}, dongle));
  }
  if (/ (IndoorTourist|Waaier)\//.test(ua)) {
    // Its Bluetooth is there, so the phone holds it back.
    if (why !== 'api') {
      return box((/Android/.test(ua) ? T('Indoor Tourist mag Bluetooth niet gebruiken. Open de instellingen van de app, kies Machtigingen en sta Apparaten in de buurt toe.',
        'Indoor Tourist may not use Bluetooth. Open the app’s settings, choose Permissions and allow Nearby devices.',
        'Indoor Tourist darf Bluetooth nicht benutzen. Öffne die Einstellungen der App, wähle Berechtigungen und erlaube Geräte in der Nähe.',
        'Indoor Tourist n’a pas le droit d’utiliser le Bluetooth. Ouvre les paramètres de l’application, choisis Autorisations et permets Appareils à proximité.')
        : T('Indoor Tourist mag Bluetooth niet gebruiken. Open Instellingen, kies Indoor Tourist en zet Bluetooth aan.',
          'Indoor Tourist may not use Bluetooth. Open Settings, choose Indoor Tourist and turn on Bluetooth.',
          'Indoor Tourist darf Bluetooth nicht benutzen. Öffne die Einstellungen, wähle Indoor Tourist und schalte Bluetooth ein.',
          'Indoor Tourist n’a pas le droit d’utiliser le Bluetooth. Ouvre Réglages, choisis Indoor Tourist et active Bluetooth.')) + rest,
      APP?.settings && btn(T('Open de instellingen', 'Open the settings', 'Einstellungen öffnen', 'Ouvrir les réglages'), () => APP.settings(), { ic: 'tune' }));
    }
    return box(T('De Indoor Tourist-app kon Bluetooth niet klaarzetten. Sluit de app helemaal af (omhoog vegen) en open hem opnieuw. ',
      'The Indoor Tourist app could not set up Bluetooth. Close the app fully (swipe it up) and open it again. ',
      'Die App Indoor Tourist konnte Bluetooth nicht einrichten. Schließ die App ganz (nach oben wischen) und öffne sie neu. ',
      'L’application Indoor Tourist n’a pas pu préparer le Bluetooth. Ferme-la complètement (glisse vers le haut) et rouvre-la. ')
      + T('Helpt dat niet, laat het weten.', 'If that does not help, let us know.', 'Hilft das nicht, sag Bescheid.', 'Si ça n’aide pas, dis-le-nous.'));
  }
  if (/iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) {
    const device = /iPhone/.test(ua) ? 'iPhone' : 'iPad';
    const ios = app.config?.ios;
    const flight = testflight(ios);
    // The way to the app; or, where this server offers none, honestly so,
    // and what to do then.
    const way = ios ? [h('a', { class: 'btn go', href: ios, target: '_blank', rel: 'noopener' },
      flight ? T('Indoor Tourist-app via TestFlight', 'Indoor Tourist app via TestFlight', 'App Indoor Tourist über TestFlight', 'Application Indoor Tourist via TestFlight')
        : T('Indoor Tourist in de App Store', 'Indoor Tourist in the App Store', 'Indoor Tourist im App Store', 'Indoor Tourist dans l’App Store')),
    btn(T('Hoe gaat dat? Stap voor stap', 'How does that go? Step by step', 'Wie geht das? Schritt für Schritt', 'Comment faire ? Pas à pas'),
      () => appSheet(ios, device), { ic: 'list' })]
      : [h('p', {}, T('Deze server biedt de app niet aan: hij heeft er geen link naar. Vraag wie je Indoor Tourist liet zien of er een link naar de app is.',
        'This server does not offer the app: it has no link to it. Ask whoever showed you Indoor Tourist whether there is a link to the app.',
        'Dieser Server bietet die App nicht an: Er hat keinen Link dazu. Frag die Person, die dir Indoor Tourist gezeigt hat, ob es einen Link zur App gibt.',
        'Ce serveur ne propose pas l’application : il n’a pas de lien vers elle. Demande à qui t’a montré Indoor Tourist s’il existe un lien.')),
      h('p', {}, T(`Of verbind je trainer met Chrome op een laptop of een Android-telefoon. Je ${device} kan dan meedoen voor beeld en geluid, `
        + 'of als tweede scherm naast de laptop, met je getallen groot.',
      `Or connect your trainer with Chrome on a laptop or an Android phone. Your ${device} can then join for picture and sound, `
        + 'or as a second screen beside the laptop, with your numbers large.',
      `Oder verbinde deinen Trainer mit Chrome auf einem Laptop oder Android-Handy. Dein ${device} kann dann für Bild und Ton mitmachen, oder als zweiter Bildschirm `
        + 'neben dem Laptop, mit deinen Werten groß.',
      `Ou connecte ton home-trainer avec Chrome sur un ordinateur ou un téléphone Android. Ton ${device} peut alors servir pour l’image et le son, ou de second `
        + 'écran à côté de l’ordinateur, avec tes chiffres en grand.'))];
    if (navigator.standalone) {
      return box(T('Dit is Indoor Tourist als webapp op je beginscherm, en die kan geen trainer verbinden. ',
        'This is Indoor Tourist as a web app on your home screen, which cannot connect a trainer. ',
        'Das ist Indoor Tourist als Web-App auf deinem Home-Bildschirm, und die kann keinen Trainer verbinden. ',
        'Ceci est Indoor Tourist en application web sur ton écran d’accueil, et elle ne peut pas connecter de home-trainer. ')
        + T(`De Indoor Tourist-app voor ${device} kan dat wel. Ze hebben hetzelfde pictogram: heb je de app al, open die dan, en verwijder deze webapp gerust.`,
          `The Indoor Tourist app for ${device} can. They share the icon: if you have the app, open that, and feel free to remove this web app.`,
          `Die App Indoor Tourist für ${device} kann es. Sie haben dasselbe Symbol: Hast du die App schon, öffne sie, und lösche diese Web-App ruhig.`,
          `L’application Indoor Tourist pour ${device} le peut. Elles ont la même icône : si tu as déjà l’application, ouvre-la, et supprime cette application web `
            + 'sans crainte.'), way);
    }
    return box(T('Op een iPhone of iPad kan geen browser een trainer verbinden, ook Chrome niet: Apple laat websites daar geen Bluetooth gebruiken. '
      + 'Meekijken, bellen, coachen en een tweede scherm naast je laptop kan wel: daar is geen Bluetooth voor nodig. ',
    'On an iPhone or iPad no browser can connect a trainer, not even Chrome: Apple lets no website there use Bluetooth. '
      + 'Watching, calling, coaching and a second screen beside your laptop do work: they need no Bluetooth. ',
    'Auf einem iPhone oder iPad kann kein Browser einen Trainer verbinden, auch Chrome nicht: Apple lässt Websites dort kein Bluetooth benutzen. Zusehen, reden, '
      + 'coachen und ein zweiter Bildschirm neben dem Laptop gehen: Dafür braucht es kein Bluetooth. ',
    'Sur un iPhone ou un iPad, aucun navigateur ne peut connecter un home-trainer, pas même Chrome : Apple n’y laisse aucun site utiliser le Bluetooth. Regarder, '
      + 'appeler, coacher et servir de second écran marchent : cela se passe de Bluetooth. ')
      + T('Zelf fietsen kan met de Indoor Tourist-app voor iPhone en iPad, of met Chrome op Android of een computer.',
        'To ride, use the Indoor Tourist app for iPhone and iPad, or Chrome on Android or a computer.',
        'Selbst fahren geht mit der App Indoor Tourist für iPhone und iPad, oder mit Chrome auf Android oder einem Computer.',
        'Pour rouler, utilise l’application Indoor Tourist pour iPhone et iPad, ou Chrome sur Android ou un ordinateur.'), way);
  }
  // Chrome says no when asked in both cases; a tap on Connect tells which.
  if (why === 'unavailable') {
    return box(T('Bluetooth werkt hier niet: de browser mag het niet gebruiken, of dit apparaat heeft geen Bluetooth LE.',
      'Bluetooth does not work here: the browser may not use it, or this device has no Bluetooth LE.',
      'Bluetooth funktioniert hier nicht: Der Browser darf es nicht benutzen, oder dieses Gerät hat kein Bluetooth LE.',
      'Le Bluetooth ne marche pas ici : le navigateur n’y a pas droit, ou cet appareil n’a pas de Bluetooth LE.') + rest, false,
      h('p', {}, T('Mag de browser het niet? ', 'Is the browser not allowed? ', 'Darf der Browser es nicht? ', 'Le navigateur n’y a pas droit ? ') + allow),
      h('p', {}, T('Geen Bluetooth LE? ', 'No Bluetooth LE? ', 'Kein Bluetooth LE? ', 'Pas de Bluetooth LE ? ') + dongle));
  }
  if (why === 'denied') return box(T('Deze browser mag Bluetooth niet gebruiken. ', 'This browser may not use Bluetooth. ',
    'Dieser Browser darf Bluetooth nicht benutzen. ', 'Ce navigateur n’a pas le droit d’utiliser le Bluetooth. ') + allow + rest);
  if (/Firefox\//.test(ua)) {
    return box(T('Firefox kan geen trainer verbinden: het kent geen Bluetooth voor websites. Gebruik Chrome of Edge.',
      'Firefox cannot connect a trainer: it has no Bluetooth for websites. Use Chrome or Edge.',
      'Firefox kann keinen Trainer verbinden: Es kennt kein Bluetooth für Websites. Nimm Chrome oder Edge.',
      'Firefox ne peut pas connecter de home-trainer : il n’a pas de Bluetooth pour les sites. Utilise Chrome ou Edge.') + rest);
  }
  // Chrome on Linux: Web Bluetooth waits behind a switch. A page cannot open
  // chrome:// itself: the address to copy.
  if (/Linux/.test(ua) && !/Android/.test(ua) && /Chrom/.test(ua)) {
    const copy = async () => {
      try { await navigator.clipboard.writeText(FLAG); note(T('Gekopieerd. Plak het in de adresbalk.', 'Copied. Paste it in the address bar.',
        'Kopiert. Füge es in die Adressleiste ein.', 'Copié. Colle-la dans la barre d’adresse.')); }
      catch { note(T('Kopiëren lukt niet: selecteer het adres.', 'Copying does not work: select the address.',
        'Kopieren klappt nicht: Markiere die Adresse.', 'Impossible de copier : sélectionne l’adresse.'), { kind: 'bad' }); }
    };
    return box(T('Chrome op Linux heeft Bluetooth voor websites achter een schakelaar. Open dit adres, zet de schakelaar op Enabled en start Chrome opnieuw:',
      'Chrome on Linux has Bluetooth for websites behind a switch. Open this address, set the switch to Enabled and restart Chrome:',
      'Chrome auf Linux hat Bluetooth für Websites hinter einem Schalter. Öffne diese Adresse, stell den Schalter auf Enabled und starte Chrome neu:',
      'Chrome sous Linux cache le Bluetooth pour les sites derrière une option. Ouvre cette adresse, mets l’option sur Enabled et relance Chrome :'),
      false, h('p', { class: 'literal' }, FLAG), btn(T('Kopieer het adres', 'Copy the address', 'Adresse kopieren', 'Copier l’adresse'), copy),
      h('p', { class: 'hint' }, T('Werkt de knop Verbinden daarna nog niet, dan heeft je computer misschien geen Bluetooth LE: een dongle van 4.0 of nieuwer helpt.',
        'If Connect still does nothing after that, your computer may have no Bluetooth LE: a dongle of 4.0 or newer helps.',
        'Tut der Knopf Verbinden danach noch nichts, hat dein Computer vielleicht kein Bluetooth LE: Ein Dongle ab 4.0 hilft.',
        'Si le bouton Connecter ne marche toujours pas, ton ordinateur n’a peut-être pas de Bluetooth LE : une clé 4.0 ou plus aide.') + rest));
  }
  if (why === 'flag') {
    return box(T('Bluetooth voor websites staat uit in deze browser. Gebruik Chrome of Edge.',
      'Bluetooth for websites is off in this browser. Use Chrome or Edge.',
      'Bluetooth für Websites ist in diesem Browser aus. Nimm Chrome oder Edge.',
      'Le Bluetooth pour les sites est désactivé dans ce navigateur. Utilise Chrome ou Edge.') + rest);
  }
  return box(T('Deze browser kan geen trainer verbinden. Gebruik Chrome of Edge.', 'This browser cannot connect a trainer. Use Chrome or Edge.',
    'Dieser Browser kann keinen Trainer verbinden. Nimm Chrome oder Edge.',
    'Ce navigateur ne peut pas connecter de home-trainer. Utilise Chrome ou Edge.') + rest);
}

const pair = async (kind, all) => {
  try { await sensors.pair(kind, { all }); } catch (e) {
    note(T('Bluetooth werkt niet. Staat het aan, en mag de browser het gebruiken?',
      'Bluetooth does not work. Is it on, and may the browser use it?',
      'Bluetooth funktioniert nicht. Ist es an, und darf der Browser es benutzen?',
      'Le Bluetooth ne marche pas. Est-il activé, et le navigateur peut-il l’utiliser ?') + ` (${e.name})`, { ms: 6000, kind: 'bad' });
  }
};

// Each device with its state and what a tap does: connect, let go, or, for
// one that dropped out and is being tried again by itself, choose it again
// in the browser's list (or another: the ride goes on with the new one).
// And a trainer that is not listed.
function devices() {
  return [KINDS().map(([kind, name, hint]) => {
    const s = sensors.slots[kind];
    const on = kind === 'trainer' && !s?.control ? T('Verbonden. Hij regelt geen weerstand: je schakelt zelf', 'Connected. It controls no resistance: you shift yourself',
      'Verbunden. Er regelt keinen Widerstand: Du schaltest selbst', 'Connecté. Il ne règle pas la résistance : c’est toi qui changes de vitesse')
      : kind === 'meter' ? (sensors.controls ? T('Verbonden: zijn watts tellen, de trainer volgt ze',
        'Connected: its watts count, the trainer follows them',
        'Verbunden: Seine Watt zählen, der Trainer folgt ihnen',
        'Connecté : ses watts comptent, le home-trainer les suit') : T('Verbonden: zijn watts tellen', 'Connected: its watts count',
          'Verbunden: Seine Watt zählen', 'Connecté : ses watts comptent'))
        : kind === 'buttons' ? T('Verbonden: plus en min schakelen. Zet de trainer je vermogen, dan maken ze de training zwaarder of lichter',
          'Connected: plus and minus shift. Where the trainer sets your power they make the workout harder or easier',
          'Verbunden: Plus und Minus schalten. Regelt der Trainer deine Leistung, machen sie das Training schwerer oder leichter',
          'Connecté : plus et moins changent de vitesse. Quand le home-trainer règle ta puissance, ils rendent l’entraînement plus dur ou plus facile')
          : T('Verbonden', 'Connected', 'Verbunden', 'Connecté');
    const state = s && { connecting: T('Verbinden…', 'Connecting…', 'Verbinden…', 'Connexion…'), on,
      away: T('Van de vorige keer. Trap even, dan verbindt hij vanzelf.', 'From last time. Pedal, and it connects by itself.',
        'Vom letzten Mal. Tritt kurz, dann verbindet er sich von selbst.', 'De la dernière fois. Pédale, et il se connecte tout seul.'),
      lost: T('Geen verbinding, we proberen het steeds opnieuw. Trap even, dan wordt hij wakker.',
        'No connection, we keep trying. Pedal to wake it up.',
        'Keine Verbindung, wir versuchen es immer wieder. Tritt kurz, dann wacht er auf.',
        'Pas de connexion, on continue d’essayer. Pédale pour le réveiller.') }[s.state];
    return h('div', { class: 'field' + (s?.state === 'lost' ? ' lost' : '') }, h('i', { class: 'lamp ' + (s?.state || '') }),
      h('span', { class: 'grow' }, h('b', {}, s ? s.name : name), h('small', {}, state || hint)),
      (s?.state === 'lost' || s?.state === 'away') && btn(T('Opnieuw', 'Retry', 'Noch einmal', 'Réessayer'),
        () => pair(kind), { cls: 'go', 'aria-label': T(`${name}: opnieuw`, `${name}: retry`, `${name}: noch einmal`, `${name} : réessayer`) }),
      s ? btn(T('Loskoppelen', 'Disconnect', 'Trennen', 'Déconnecter'),
        () => sensors.forget(kind)) : btn(T('Verbinden', 'Connect', 'Verbinden', 'Connecter'), () => pair(kind), { cls: kind === 'trainer' ? 'go' : '' }));
  }),
  !sensors.has('trainer') && btn(T('Trainer niet in de lijst? Toon alles', 'Trainer not listed? Show all',
    'Trainer nicht in der Liste? Alle zeigen', 'Home-trainer absent de la liste ? Tout afficher'), () => pair('trainer', true), { cls: 'wide' })];
}

// The app pedals: on in one tap, from the sheet or where a ride asks for a trainer.
export const demoOn = () => sensors.startDemo({ ftp: myFtp(), maxhr: myMaxHr() });

export function sensorSheet(app) {
  let redraw;
  const d = sheet(T('Trainer en sensoren', 'Trainer and sensors', 'Trainer und Sensoren', 'Home-trainer et capteurs'), (draw, close) => {
    redraw = draw;
    return [
      (!supported() || sensors.none) && noBluetooth(app, supported() ? sensors.none : 'api'),
      supported() && devices(),
      h('div', { class: 'field' }, h('i', { class: 'lamp ' + (sensors.demo ? 'on' : '') }),
        h('span', { class: 'grow' }, h('b', {}, T('Proeftrainer', 'Demo trainer', 'Demo-Trainer', 'Home-trainer démo')),
          h('small', {}, sensors.demo ? T('Aan: de app trapt voor je', 'On: the app pedals for you',
            'An: Die App tritt für dich', 'Activé : l’application pédale pour toi')
          : T('Rondkijken zonder fiets: de app trapt voor je', 'Look around without a bike: the app pedals for you',
            'Umsehen ohne Rad: Die App tritt für dich', 'Regarder sans vélo : l’application pédale pour toi'))),
        sensors.demo ? btn(T('Zet uit', 'Turn off', 'Ausschalten', 'Désactiver'),
          () => sensors.stopDemo(), { 'aria-label': T('Proeftrainer: zet uit', 'Demo trainer: turn off', 'Demo-Trainer: ausschalten', 'Home-trainer démo : désactiver') })
          : btn(T('Gebruik', 'Use', 'Benutzen', 'Utiliser'), () => { demoOn(); close(); }, { 'aria-label': T('Proeftrainer: gebruik', 'Demo trainer: use',
            'Demo-Trainer: benutzen', 'Home-trainer démo : utiliser') })),
      // How it goes, and what does not work: in the help.
      btn(T('Hulp bij verbinden', 'Help with connecting', 'Hilfe beim Verbinden', 'Aide à la connexion'),
        () => helpSheet(app, 'trainer'), { ic: 'ask', cls: 'wide quiet' }),
      sensors.log.length > 0 && btn(T('Kopieer logboek', 'Copy log', 'Protokoll kopieren', 'Copier le journal'), copyLog, { cls: 'wide' }),
    ];
  });
  const off = sensors.watch(() => redraw());
  d.addEventListener('close', off);
  if (supported()) sensors.check();
}
