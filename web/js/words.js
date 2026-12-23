// The words of cycling and training a beginner may not know, each in a few
// plain lines. A ? beside the word, or a tap on it, opens them in a sheet.
import { T, btn, h, sheet } from './ui.js';

// Each word: its name, then what it means; in the language of the moment.
const WORDS = {
  ftp: () => [T('FTP', 'FTP'),
    T('Het vermogen dat je een uur lang volhoudt, in watt: je drempelvermogen (Functional Threshold Power).',
      'The power you can hold for an hour, in watts: your threshold power (Functional Threshold Power).'),
    T('Trainingen rekenen ermee. Op 90% rij je net onder je FTP, op 120% ruim erboven. Zo past een training bij jou, of je nu sterk bent of net begint.',
      'Workouts are made of it. At 90% you ride just under your FTP, at 120% well above it. So a workout suits you, strong or just starting.'),
    T('Weet je hem niet? Dan schatten we hem uit je niveau, gewicht en leeftijd. Preciezer: doe de FTP-test bij Trainingen, of neem hem over uit een andere app.',
      'Do not know it? Then we estimate it from your level, weight and age. To know better: do the FTP test in Workouts, or take it from another app.')],
  pct: () => [T('% van je FTP', '% of your FTP'),
    T('Hoe hard iemand nu rijdt, als deel van de eigen FTP. 100% hou je een uur vol; 60% is rustig, 120% hou je maar een paar minuten vol.',
      'How hard someone rides now, as a share of their own FTP. 100% you can hold for an hour; 60% is easy, 120% you hold for only a few minutes.'),
    T('Zo zie je hoe zwaar het voor ieder is, ook als de een veel sterker is dan de ander.',
      'So you see how hard it is for each, even when one is much stronger than another.')],
  wkg: () => [T('Watt per kilo (W/kg)', 'Watts per kilo (W/kg)'),
    T('Je vermogen gedeeld door je gewicht. Bergop telt dat: wie lichter is, heeft minder watt nodig om even hard te klimmen.',
      'Your power divided by your weight. Uphill it counts: who is lighter needs fewer watts to climb as fast.'),
    T('Op je FTP is zo’n 2 W/kg een rustige fietser, 3 een getrainde, 4 of meer een sterke wedstrijdrenner.',
      'At your FTP, about 2 W/kg is an easy-going rider, 3 a trained one, 4 or more a strong racer.'),
    T('Op het rijscherm wissel je met een tik op je vermogen tussen watt en W/kg.', 'On the ride screen a tap on your power switches between watts and W/kg.')],
  zones: () => [T('Zones', 'Zones'),
    T('Je vermogen in zeven stukken, van je FTP: 1 herstel (tot 55%), 2 duur (tot 75%), 3 tempo (tot 90%), 4 drempel (tot 105%), '
      + '5 VO2max (tot 120%), 6 anaeroob (tot 150%), 7 sprint. Met de beste minuut van een FTP-test leunen ze boven je FTP daarop, zoals je doelen.',
    'Your power in seven parts, of your FTP: 1 recovery (up to 55%), 2 endurance (up to 75%), 3 tempo (up to 90%), 4 threshold (up to 105%), '
      + '5 VO2max (up to 120%), 6 anaerobic (up to 150%), 7 sprint. With the best minute of an FTP test, above your FTP they lean on that, as your targets do.'),
    T('Elke zone traint iets anders: in 2 bouw je uithoudingsvermogen, in 4 schuift je FTP op, in 5 en hoger je topvermogen.',
      'Each zone trains something else: in 2 you build endurance, in 4 your FTP moves up, in 5 and above your top power.'),
    T('De kleur op het rijscherm is de zone waarin je nu rijdt. Je hartslag heeft er vijf, van je maximale hartslag of je drempelhartslag.',
      'The colour on the ride screen is the zone you ride in now. Your heart rate has five, of your maximum or your threshold heart rate.')],
  heart: () => [T('Maximale hartslag', 'Maximum heart rate'),
    T('Het hoogste dat je hart haalt, als je alles geeft. Weet je hem niet, dan schatten we hem uit je leeftijd: 208 min 0,7 keer je leeftijd.',
      'The highest your heart reaches, giving all you have. If you do not know it, we estimate it from your age: 208 minus 0.7 times your age.'),
    T('Hij is er voor je hartslagzones, en voor een plafond in een training: kom je erboven, dan zakken je watts vanzelf mee.',
      'It is there for your heart rate zones, and for a ceiling in a workout: go above it, and your watts ease off by themselves.')],
  lthr: () => [T('Drempelhartslag', 'Threshold heart rate'),
    T('Je hartslag als je een uur lang zo hard rijdt als je kunt: de hartslag die bij je FTP hoort. Meestal ligt hij rond 90% van je maximum, maar dat verschilt per persoon.',
      'Your heart rate when you ride as hard as you can for an hour: the heart rate that goes with your FTP. '
      + 'It is usually around 90% of your maximum, but that differs from one person to the next.'),
    T('Zo vind je hem: rij goed in, en daarna 30 minuten zo hard als je kunt volhouden. De gemiddelde hartslag van de laatste 20 minuten is je drempel.',
      'To find it: warm up well, then ride for 30 minutes as hard as you can keep up. Your average heart rate over the last 20 minutes is your threshold.'),
    T('Vul je hem in, dan gaan je hartslagzones ervan uit in plaats van je maximum: dat past beter bij jou. Een plafond in een training kan er ook een deel van zijn.',
      'Fill it in, and your heart rate zones are of it instead of your maximum: that suits you better. A ceiling in a workout can be a share of it too.'),
    T('Weet je hem niet, laat hem dan leeg: we rekenen met 90% van je maximum waar hij nodig is.',
      'If you do not know it, leave it empty: where it is needed we use 90% of your maximum.')],
  cadence: () => [T('Trapfrequentie (rpm)', 'Cadence (rpm)'),
    T('Hoe vaak je pedalen per minuut rondgaan: rpm, rondjes per minuut.', 'How often your pedals go round a minute: rpm, revolutions per minute.'),
    T('Voor de meesten is 80 tot 95 prettig. Langzaam en zwaar kost je benen kracht; snel en licht kost meer adem.',
      'For most, 80 to 95 feels good. Slow and heavy costs your legs strength; fast and light costs more breath.'),
    T('Sneller trappen bij hetzelfde vermogen? Schakel lichter. Met ERG trap je gewoon sneller: de trainer past zich aan.',
      'Pedal faster at the same power? Shift easier. With ERG just pedal faster: the trainer adjusts.')],
  erg: () => [T('ERG', 'ERG'),
    T('Met ERG zet de trainer zelf je vermogen. Trap je langzamer, dan maakt hij het zwaarder; trap je sneller, dan lichter. Zo rij je precies je doel, zonder te schakelen.',
      'With ERG the trainer sets your power itself. Pedal slower and it gets heavier; pedal faster and it gets lighter. So you ride your target exactly, without shifting.'),
    T('Zonder ERG volgt de trainer de helling van de route, en trap je je doel zelf, met je versnellingen.',
      'Without ERG the trainer follows the slope of the route, and you ride your target yourself, with your gears.'),
    T('Het kan alleen met een trainer die zelf weerstand regelt. Je kiest het bij Instellingen, onder ‘In een training volgt de trainer’, of onderweg met de knop ERG.',
      'It only works with a trainer that controls its resistance. Choose it in Settings, under ‘In a workout the trainer follows’, or on the way with the ERG button.')],
  level: () => [T('De training in procenten', 'The workout in per cent'),
    T('Hoe zwaar je de hele training rijdt. Op 100% rij je hem zoals hij is; op 105% is elk doel 5% meer watt, op 95% 5% minder.',
      'How hard you ride the whole workout. At 100% you ride it as it is; at 105% every target is 5% more watts, at 95% 5% fewer.'),
    T('Het is niet de weerstand van je trainer en niet de helling: het zijn de watts van je doelen. Met ERG zet de trainer die voor je.',
      'It is not your trainer’s resistance and not the slope: it is the watts of your targets. With ERG the trainer sets them for you.'),
    T('Te zwaar vandaag? Zet hem met − wat lager. In een groep zet de coach hem voor iedereen. Een FTP-test rij je op 100%.',
      'Too hard today? Set it a little lower with −. In a group the coach sets it for everyone. An FTP test is ridden at 100%.')],
  vam: () => [T('VAM', 'VAM'),
    T('Hoeveel meter je per uur stijgt, over de laatste minuut: hoe snel je klimt, hoe steil het ook is.',
      'How many metres an hour you climb, over the last minute: how fast you go up, however steep it is.'),
    T('Zo’n 600 m/u is rustig klimmen, 1000 m/u is sterk, en de besten van de Tour halen er rond de 1700.',
      'About 600 m/h is climbing easily, 1000 m/h is strong, and the best of the Tour reach about 1700.'),
    T('Op het rijscherm zie je hem met een tik op je snelheid. Op een vlakke weg is hij 0.', 'On the ride screen a tap on your speed shows it. On a flat road it is 0.')],
  even: () => [T('FTP %-niveau', 'FTP % level'),
    T('Je snelheid hangt af van hoe hard je rijdt voor jouw kunnen, niet van je watts en je gewicht. '
      + 'Wie op 80% van zijn FTP rijdt, gaat even hard als een ander op 80% van de zijne.',
    'Your speed depends on how hard you ride for what you can, not on your watts and your weight. '
      + 'Who rides at 80% of their FTP goes as fast as another at 80% of theirs.'),
    T('Zo fietsen sterk en minder sterk samen, en houd je elkaars wiel.', 'So strong and less strong ride together, and keep each other’s wheel.'),
    T('Eerlijk is het alleen als ieders FTP klopt: met een te lage FTP rijd je te snel. Bij elkaar blijven en ieder voor zich: je gewicht telt, '
      + 'zoals buiten, en dan klimt wie licht is beter.',
    'It is only fair when everyone’s FTP is right: an FTP set too low rides too fast. Keep together and each on their own: your weight counts, '
      + 'as outside, and then the light climb better.')],
  together: () => [T('Bij elkaar blijven', 'Keep together'),
    T('Een spelregel die je voor de start kiest: niemand raakt verder dan een paar meter van de rest. '
      + 'Wie harder rijdt, trekt de rest mee; wie achterop raakt, wordt meegetrokken.',
    'A rule of the game, chosen before the start: nobody gets more than a few metres from the rest. '
      + 'Who rides harder pulls the rest along; who falls behind is pulled along.'),
    T('Je gewicht telt, zoals buiten, en binnen die paar meter gaat alles zoals zonder: uit de wind in het wiel, vooraan in de wind. '
      + 'Je trainer voelt er niets van. Wie stopt met trappen, wordt losgelaten tot hij weer trapt.',
    'Your weight counts, as outside, and within those few metres all goes as without it: out of the wind on a wheel, in the wind at the front. '
      + 'Your trainer feels none of it. Who stops pedalling is let go until pedalling again.'),
    T('Een van de drie manieren om samen te rijden, naast FTP %-niveau en ieder voor zich. In een groepstraining staat het eerst aan; de coach kan een andere kiezen.',
      'One of three ways to ride together, beside FTP % level and each on their own. In a group workout it is on at first; the coach can pick another.')],
  draft: () => [T('Uit de wind', 'Out of the wind'),
    T('Rij je vlak achter een ander, in het wiel, dan vang je minder wind: 37% minder op een halve meter, '
      + '22% op 2 meter, niets meer op 6 meter. Achter een hele rij bijna de helft.',
    'Ride right behind another, on their wheel, and you catch less wind: 37% less at half a metre, '
      + '22% at 2 metres, none at 6 metres. Behind a whole line nearly half.'),
    T('Op het rijscherm staat hoeveel je uit de wind zit. Sturen hoeft niet: rij even hard als wie voor je rijdt, '
      + 'dan blijf je in het wiel. Trap je minder, dan valt er een gat.',
    'The ride screen says how much you are out of the wind. No steering: ride as fast as the one ahead, '
      + 'and you stay on the wheel. Pedal less, and a gap opens.'),
    T('Rij je harder, dan kom je dichterbij en half naast het wiel, in de wind, en duidelijk harder erlangs. '
      + 'Niemand remt je af: je snelheid komt alleen uit je watts.',
    'Ride harder and you come closer and half beside the wheel, into the wind, and clearly harder past it. '
      + 'Nobody slows you down: your speed comes from your watts alone.'),
    T('Wie vooraan rijdt, krijgt de volle wind, op 2 tot 5% na als er iemand vlak achter zit. '
      + 'Rij je vooraan 10% rustiger, dan komt de volgende voorbij.',
    'Who rides at the front has the full wind, less 2 to 5% with someone close behind. '
      + 'Ride 10% easier at the front, and the next one comes past.')],
  company: () => [T('Rijmaatjes', 'Company'),
    T('Rijders van de computer die meefietsen als je alleen rijdt, geen echte mensen: zo ben je niet alleen, en heb je een wiel om achter te zitten.',
      'Computer riders who come along when you ride alone, not real people: so you are not alone, and have a wheel to sit behind.'),
    T('Ze rijden zoals jij in de wind rijdt, of in een eigen tempo dat je kiest, in W/kg of watt. Dan wachten ze niet: blijf in het wiel, of laat ze gaan.',
      'They ride as you do in the wind, or at a pace of their own you pick, in W/kg or watts. Then they do not wait: stay on the wheel, or let them go.'),
    T('Rij je vooraan 10% rustiger, dan komt er een voorbij. Zit je in hun wiel, dan rijden ze daardoor niet rustiger of harder.',
      'Ride 10% easier at the front and one comes past. Sitting on their wheel makes them ride neither easier nor harder.'),
    T('In een wedstrijd gaan ze mee als je aanvalt, zolang hun benen het houden, en sprinten ze om de finish.',
      'In a race they go with you when you attack, as long as their legs hold, and sprint for the line.'),
    T('Niemand ziet je: ze bestaan alleen op dit scherm.', 'Nobody sees you: they only exist on this screen.')],
  aim: () => [T('Op doel', 'On target'),
    T('Je trapt op doel als je vermogen, gemiddeld over 3 seconden, binnen 5% van je eigen doel ligt, en minstens binnen 8 watt.',
      'You pedal on target when your power, averaged over 3 seconds, is within 5% of your own target, and within 8 watts at least.'),
    T('Tijd op doel telt de seconden met een doel: niet in een pauze, niet na het eind van de training.',
      'Time on target counts the seconds with a target: not in a pause, not after the end of the workout.'),
    T('Op het coachscherm ziet de coach van ieder of die op doel trapt, te laag of te hoog: in een kleur, een pijl en een woord.',
      'On the coach screen the coach sees of everyone whether they are on target, too low or too high: in a colour, an arrow and a word.')],
  own: () => [T('Eigen niveau', 'Own level'),
    T('In een groepstraining zet je de training voor jezelf iets zwaarder of lichter, bovenop wat de coach voor iedereen zet.',
      'In a group workout you make the workout a little harder or easier for yourself, on top of what the coach sets for everyone.'),
    T('Hoe ver dat mag, kiest de coach: in een nieuwe groep 5% erbij of eraf, hooguit 10%, of helemaal niet. De coach ziet wat je kiest.',
      'How far you may, the coach chooses: in a new group 5% either way, 10% at most, or not at all. The coach sees what you choose.')],
  watch: () => [T('Meekijken zonder fiets', 'Watching without a bike'),
    T('Wie meekijkt of coacht zonder fiets, heeft geen plek op de weg, wel in het gesprek. De weg volgt de groep.',
      'Who watches or coaches without a bike has no place on the road, but is in the call. The road follows the group.'),
    T('Je rijdt in geen wedstrijd mee, en er wordt geen rit van je bewaard of verstuurd: je hebt niet gefietst.',
      'You ride in no race, and no ride of yours is kept or sent: you did not ride.'),
    T('Leid je de training zonder trainer, dan coach je bij de start vanaf de kant, met ieders getallen op het coachscherm.',
      'Lead the workout without a trainer, and at the start you coach from the side, with everyone’s numbers on the coach screen.')],
  np: () => [T('Genormaliseerd vermogen (NP)', 'Normalized power (NP)'),
    T('Wat de rit van je vroeg, alsof je hem op één vast vermogen had gereden.', 'What the ride asked of you, as if you had ridden it at one steady power.'),
    T('Wisselend rijden kost meer dan gelijkmatig op hetzelfde gemiddelde. Versnel je en rust je, dan ligt het boven je gemiddelde.',
      'Riding up and down costs more than riding steady at the same average. Speed up and ease off, and it is above your average.')],
  if: () => [T('Intensiteit (IF)', 'Intensity (IF)'),
    T('Hoe hard een rit voor jou was: je genormaliseerd vermogen (NP) gedeeld door je FTP.',
      'How hard a ride was for you: your normalized power (NP) divided by your FTP.'),
    T('1,00 is zo hard als je een uur volhoudt. Een rustige rit is rond 0,6, een stevige training rond 0,85, een tijdrit van een uur rond 1,0.',
      '1.00 is as hard as you can hold for an hour. An easy ride is about 0.6, a firm workout about 0.85, a time trial of an hour about 1.0.')],
  tss: () => [T('Trainingsbelasting (TSS)', 'Training load (TSS)'),
    T('Hoe zwaar een rit of training telt: hoe lang, en hoe hard voor jou. Een uur op je FTP is 100.',
      'How much a ride or workout counts: how long, and how hard for you. An hour at your FTP is 100.'),
    T('Onder de 150 ben je de dag erna meestal weer fris; ver daarboven kan het een paar dagen duren.',
      'Under 150 you are usually fresh again the next day; far above it, it can take a few days.'),
    T('Bij Mijn ritten tellen ze op tot je fitheid en vermoeidheid.', 'In My rides they add up to your fitness and fatigue.')],
  form: () => [T('Fitheid, vermoeidheid en vorm', 'Fitness, fatigue and form'),
    T('Elke rit telt met zijn trainingsbelasting (TSS): een uur op je FTP is 100.', 'Each ride counts with its training load (TSS): an hour at your FTP is 100.'),
    T('Fitheid (CTL) is je belasting per dag, gemiddeld over zo’n zes weken. Die groeit langzaam als je vaak rijdt, en zakt langzaam als je stopt.',
      'Fitness (CTL) is your load per day, averaged over about six weeks. It grows slowly as you ride often, and drops slowly when you stop.'),
    T('Vermoeidheid (ATL) is hetzelfde over een week. Die stijgt snel na zware dagen en zakt snel als je rust.',
      'Fatigue (ATL) is the same over a week. It rises fast after hard days and drops fast when you rest.'),
    T('Vorm (TSB) is fitheid min vermoeidheid. Onder nul ben je moe van het trainen: dat hoort erbij als je sterker wilt worden. '
      + 'Rond nul of iets erboven ben je fris: zo begin je het liefst aan een tocht of een wedstrijd.',
    'Form (TSB) is fitness minus fatigue. Below zero you are tired from training: that is part of getting stronger. '
      + 'Around zero or a little above you are fresh: how you would like to start a big ride or a race.'),
    T('Alleen de ritten op dit apparaat tellen. Rijd je ook buiten of met een andere app, dan weet Waaier dat niet.',
      'Only the rides on this device count. Ride outside or with another app as well, and Waaier does not know it.')],
};

// The words of the ride screen, for its settings.
export const RIDE = ['wkg', 'pct', 'zones', 'cadence', 'vam', 'heart', 'lthr', 'erg', 'level', 'even', 'together', 'draft', 'company', 'aim', 'own', 'watch', 'ftp'];
export const KEYS = Object.keys(WORDS);
export const word = key => WORDS[key]();

// One word in a sheet; more: lines of this moment, as the FTP a ride had.
// From the list of all, no way to the list again.
function show(key, more = [], all = true) {
  const [name, ...lines] = word(key);
  sheet(name, () => [[...lines, ...more].filter(Boolean).map(l => h('p', {}, l)),
    all && btn(T('Meer woorden', 'More words'), () => glossary(), { ic: 'list', cls: 'wide quiet' })]);
}

// For an onclick: what the word means, in a sheet.
export const meaning = (key, ...more) => () => show(key, more);

// A small ? beside a word: 44 px to tap.
export const ask = (key, ...more) => btn(T(`Uitleg: ${word(key)[0]}`, `Explained: ${word(key)[0]}`), meaning(key, ...more), { ic: 'ask', bare: true, cls: 'ask' });

// The words, all or those of one screen, each with its first line to tap.
export function glossary(keys = KEYS) {
  sheet(T('Wat betekent wat?', 'What does what mean?'), () => [
    h('p', { class: 'hint' }, T('Tik op een woord voor wat het betekent.', 'Tap a word for what it means.')),
    keys.map(k => {
      const [name, first] = word(k);
      return h('div', { class: 'list-row' }, h('button', { type: 'button', class: 'pick', onclick: () => show(k, [], false) },
        h('span', { class: 'grow' }, h('b', {}, name), h('small', {}, first))));
    }),
  ]);
}
