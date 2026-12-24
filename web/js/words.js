// The words of cycling and training a beginner may not know, each in two or
// three plain lines: what it is, and what to do with it. A ? beside the word, or a tap on it, opens them in a sheet.
import { T, btn, h, sheet } from './ui.js';

// Each word: its name, then what it means; in the language of the moment.
const WORDS = {
  ftp: () => [T('FTP', 'FTP'),
    T('Het vermogen dat je een uur lang volhoudt, in watt. Voluit: Functional Threshold Power.',
      'The power you can hold for an hour, in watts. In full: Functional Threshold Power.'),
    T('Trainingen rekenen ermee: op 90% rij je er net onder, op 120% een flink eind erboven. Zo past dezelfde training bij jou en bij je sterkste maat.',
      'Workouts are scaled to it: 90% is just under it, 120% a good deal over. So one workout suits both you and your strongest friend.'),
    T('Weet je hem niet? Dan schatten we hem uit je niveau, gewicht en leeftijd. Wil je het echt weten, doe dan de FTP-test bij Trainingen.',
      'Don’t know yours? We guess it from your level, weight and age. To find out for real, do the FTP test in Workouts.')],
  pct: () => [T('% van je FTP', '% of your FTP'),
    T('Hoe hard iemand nu trapt, vergeleken met de eigen FTP. 60% is rustig, 100% hou je een uur vol, 120% maar een paar minuten.',
      'How hard someone is pedalling, next to their own FTP. 60% is easy, 100% you can hold for an hour, 120% only for a few minutes.'),
    T('Zo zie je wie er echt zit af te zien, ook als de een veel sterker is dan de ander.',
      'So you see who is really suffering, even when one is much stronger than another.')],
  wkg: () => [T('Watt per kilo (W/kg)', 'Watts per kilo (W/kg)'),
    T('Je vermogen gedeeld door je gewicht. Bergop telt dat: wie licht is, klimt met minder watt even hard.',
      'Your power divided by your weight. It matters uphill, where a light rider climbs as fast on fewer watts.'),
    T('Hou je een uur lang 2 W/kg vol, dan fiets je lekker mee. Met 3 ben je getraind, en met 4 of meer rij je wedstrijden voorin.',
      'Hold 2 W/kg for an hour and you ride along nicely. At 3 you are fit, and at 4 or more you race up front.')],
  zones: () => [T('Zones', 'Zones'),
    T('Je vermogen in zeven stukken, van je FTP: 1 herstel (tot 55%), 2 duur (tot 75%), 3 tempo (tot 90%), 4 drempel (tot 105%), '
      + '5 VO2max (tot 120%), 6 anaeroob (tot 150%) en 7 sprint.',
    'Your power in seven parts, of your FTP: 1 recovery (up to 55%), 2 endurance (up to 75%), 3 tempo (up to 90%), 4 threshold (up to 105%), '
      + '5 VO2max (up to 120%), 6 anaerobic (up to 150%) and 7 sprint.'),
    T('In 2 bouw je uithoudingsvermogen op, in 4 schuift je FTP omhoog, en vanaf 5 werk je aan je topvermogen.',
      'Zone 2 builds endurance, zone 4 moves your FTP up, and from 5 on you work on your top power.'),
    T('De kleur op het rijscherm is de zone waarin je nu rijdt. Je hartslag heeft vijf zones, van je drempelhartslag of anders van je maximum.',
      'The colour on the ride screen is the zone you are in now. Your heart rate has five zones, of your threshold or else of your maximum.')],
  heart: () => [T('Maximale hartslag', 'Maximum heart rate'),
    T('Het hoogste dat je hart haalt als je alles geeft. Je hartslagzones rekenen ermee.',
      'The highest your heart goes when you give it everything. Your heart rate zones are based on it.'),
    T('Sommige trainingen hebben een plafond voor je hartslag. Kom je erboven, dan zakken je watts vanzelf.',
      'Some workouts have a ceiling for your heart rate. Go over it, and your watts come down by themselves.'),
    T('Weet je hem niet? Dan schatten we hem uit je leeftijd: 208 min 0,7 keer je leeftijd.',
      'Don’t know yours? We guess it from your age: 208 minus 0.7 times your age.')],
  lthr: () => [T('Drempelhartslag', 'Threshold heart rate'),
    T('Je hartslag als je een uur zo hard rijdt als je kunt. Vaak rond 90% van je maximum, maar dat verschilt per persoon.',
      'Your heart rate when you ride an hour as hard as you can. Often about 90% of your maximum, but everyone differs.'),
    T('Zo vind je hem: rij goed in, en dan 30 minuten zo hard als je kunt volhouden. De gemiddelde hartslag van de laatste 20 minuten is je drempel.',
      'To find it, warm up well and then ride 30 minutes as hard as you can keep up. Your average heart rate over the last 20 minutes is your threshold.'),
    T('Vul je hem in, dan passen je hartslagzones beter bij jou. Leeg laten mag ook: dan gaan we uit van je maximum.',
      'Fill it in and your heart rate zones suit you better. Leaving it empty is fine too: then we go by your maximum.')],
  cadence: () => [T('Trapfrequentie (rpm)', 'Cadence (rpm)'),
    T('Hoe vaak je pedalen per minuut rondgaan.', 'How often your pedals go round in a minute.'),
    T('De meesten vinden 80 tot 95 prettig. Langzaam en zwaar vraagt kracht van je benen, snel en licht vraagt adem.',
      'Most people like 80 to 95. Slow and heavy asks for strong legs, fast and light asks for breath.'),
    T('Sneller trappen met dezelfde watts? Schakel lichter. Met ERG trap je gewoon sneller en past de trainer zich aan.',
      'Want to pedal faster at the same watts? Shift to an easier gear. With ERG you just pedal faster, and the trainer adjusts.')],
  erg: () => [T('ERG', 'ERG'),
    T('De trainer houdt je op je doel. Trap je langzamer, dan maakt hij het zwaarder; trap je sneller, dan lichter. Schakelen hoeft niet.',
      'The trainer keeps you on your target. Pedal slower and it gets heavier, pedal faster and it gets lighter. No need to shift.'),
    T('Zonder ERG voel je de helling van de route, en zoek je je doel zelf op met je versnellingen.',
      'Without ERG you feel the slope of the route, and find your target yourself with your gears.'),
    T('Je zet het aan en uit met de knop ERG in de rit, of bij Instellingen, onder Rijden. Je trainer moet wel zelf weerstand kunnen regelen.',
      'Turn it on and off with the ERG button in the ride, or in Settings, under Riding. Your trainer does need to control its own resistance.')],
  level: () => [T('De training in procenten', 'The workout in per cent'),
    T('Hoe zwaar je de hele training rijdt. 100% is zoals hij bedoeld is; op 105% is elk doel 5% meer watt.',
      'How hard you ride the whole workout. 100% is as it was meant; at 105% every target is 5% more watts.'),
    T('Zware benen vandaag? Tik op − en alles wordt een beetje lichter. In een groep doet de coach dat voor iedereen.',
      'Heavy legs today? Tap − and all of it gets a little easier. In a group the coach does that for everyone.'),
    T('Een FTP-test rij je op 100%, anders klopt de uitslag niet.', 'Ride an FTP test at 100%, or the result is off.')],
  vam: () => [T('VAM', 'VAM'),
    T('Hoe snel je klimt: zoveel hoogtemeters zou je in een uur maken, als je doorgaat zoals de laatste minuut.',
      'How fast you climb: the metres you would gain in an hour if you went on like the last minute.'),
    T('Rond 600 m/u is rustig, 1000 is sterk, en de besten van de Tour halen zo’n 1700.',
      'Around 600 m/h is easy, 1000 is strong, and the best of the Tour reach some 1700.')],
  even: () => [T('FTP %-niveau', 'FTP % level'),
    T('Je snelheid hangt af van hoe hard je rijdt voor jouw doen. Op 80% van je FTP ga je even hard als een ander op 80% van de zijne.',
      'Your speed depends on how hard you ride for you. At 80% of your FTP you go as fast as anyone else at 80% of theirs.'),
    T('Zo rijden sterke en minder sterke benen gewoon samen, en krijgen ze het even zwaar.',
      'So strong and not so strong legs ride side by side, and work equally hard.'),
    T('Het is alleen eerlijk als ieders FTP klopt: staat de jouwe te laag, dan vlieg je. Wil je dat gewicht telt, zoals buiten? '
      + 'Kies dan Bij elkaar blijven of Ieder voor zich.',
    'It is only fair when everyone’s FTP is right: set yours too low and you fly. Want weight to count, as outside? '
      + 'Pick Keep together or Each on their own.')],
  together: () => [T('Bij elkaar blijven', 'Keep together'),
    T('Niemand raakt verder dan een paar meter van de rest. Wie harder rijdt, trekt de anderen mee; wie achterop raakt, wordt meegetrokken.',
      'Nobody gets more than a few metres from the rest. Who rides harder pulls the others along, and who falls behind gets pulled.'),
    T('Verder gaat het zoals buiten: je gewicht telt, en in het wiel zit je uit de wind. Je trainer merkt niets van het trekken.',
      'The rest is as outside: your weight counts, and a wheel keeps you out of the wind. Your trainer feels none of the pulling.'),
    T('Stop je met trappen, dan laat de groep je los tot je weer trapt.', 'Stop pedalling and the group lets go of you, until you pedal again.')],
  draft: () => [T('Uit de wind', 'Out of the wind'),
    T('Rij je vlak achter een ander, in het wiel, dan heb je tot 37% minder wind. Achter een hele rij is het bijna de helft. Vanaf 6 meter merk je er niets meer van.',
      'Right behind another rider, on their wheel, you have up to 37% less wind. Behind a whole line it is nearly half. From 6 metres on it is gone.'),
    T('Sturen hoeft niet. Rij even hard als wie voor je zit en je blijft in het wiel. Trap je minder, dan valt er een gat; trap je harder, dan ga je erlangs.',
      'No steering needed. Ride as hard as the one ahead and you stay on the wheel. Ease off and a gap opens; push on and you go past.'),
    T('Kop afgeven? Rij vooraan een poosje 10% rustiger, dan komt de volgende voorbij.',
      'Want to hand over the lead? Ride 10% easier at the front for a while, and the next one comes past.')],
  wind: () => [T('Wind', 'Wind'),
    T('Kies je wind bij een rit, dan waait hij overal even hard en uit dezelfde hoek. Op een rondje krijg je hem dus van alle kanten.',
      'Pick wind for a ride, and it blows as hard everywhere, from the same side. So on a loop you get it from every side.'),
    T('De pijl op het rijscherm wijst waar de lucht heen gaat: omlaag is tegen, omhoog is mee. Het getal ernaast is de windkracht.',
      'The arrow on the ride screen points where the air goes: down is against you, up is with you. The number beside it is the wind force, in Beaufort.'),
    T('Op 200 watt rij je op het vlakke zo’n 34 km/u, en met windkracht 5 recht tegen nog 22. Een rit met wind geeft geen records.',
      'On 200 watts you ride some 34 km/h on the flat, and 22 straight into a wind of force 5. A ride with wind sets no records.')],
  echelon: () => [T('Waaier', 'Echelon'),
    T('Komt de wind van opzij, dan zit je niet recht achter een ander uit de wind, maar schuin ernaast. Zo rijdt een groep schuin over de weg: een waaier.',
      'With the wind from the side, the shelter is not right behind another rider but beside them, a little back. So a group rides slantwise across the road: an echelon.'),
    T('Er passen er zoveel in als de weg breed is: zo’n vijf op een fietspad, acht op een weg van 5 meter. Wie er niet meer bij past, rijdt op de kant: vol in de wind.',
      'It holds as many as the road is wide: some five on a cycle path, eight on a road of 5 metres. Who no longer fits rides in the gutter, with all of the wind.'),
    T('Sturen hoeft niet: wie voorin rijdt, heeft het eerst een plek. Op de kant? Trap even door tot je ertussen zit, of begin met wie achter je komt een tweede waaier.',
      'No steering needed: who rides in front has a place first. In the gutter? Push on until you are in, or start a second echelon with who comes behind you.')],
  company: () => [T('Computerrijders', 'Computer riders'),
    T('Voor als je alleen rijdt. Geen echte mensen, wel een echt wiel om achter te zitten.',
      'For when you ride alone. Not real people, but a real wheel to sit on.'),
    T('Ze rijden zoals jij, of in een tempo dat je zelf kiest, in W/kg of watt. Dan wachten ze niet op je.',
      'They ride like you, or at a pace you pick, in W/kg or watts. In that case they don’t wait for you.'),
    T('In een wedstrijd springen ze mee als je aanvalt, zolang hun benen het houden, en sprinten ze om de finish.',
      'In a race they jump along when you attack, as long as their legs last, and sprint for the line.')],
  aim: () => [T('Op doel', 'On target'),
    T('Je trapt op doel als je vermogen, gemiddeld over 3 seconden, binnen 5% van je doel ligt. Tot 8 watt ernaast is altijd goed.',
      'You are on target when your power, averaged over 3 seconds, is within 5% of it. Up to 8 watts off is always fine.'),
    T('Tijd op doel telt alleen de seconden waarin je een doel had. Een pauze telt dus niet mee.',
      'Time on target only counts the seconds that had a target. So a pause does not count.'),
    T('De coach ziet van iedereen of die op doel zit, te laag of te hoog.', 'The coach sees for everyone whether they are on target, too low or too high.')],
  own: () => [T('Eigen niveau', 'Own level'),
    T('Zo zet je een groepstraining voor jezelf iets zwaarder of lichter, bovenop wat de coach voor iedereen zet.',
      'Makes a group workout a little harder or easier for you alone, on top of what the coach sets for everyone.'),
    T('De coach kiest hoe ver dat mag, tot hooguit 10% erbij of eraf, en ziet wat je doet. Spieken heeft dus geen zin.',
      'The coach chooses how far you may go, 10% either way at most, and sees what you pick. So no cheating.')],
  watch: () => [T('Meekijken zonder fiets', 'Watching without a bike'),
    T('Je zit in het gesprek, maar niet op de weg. Het beeld volgt de groep.', 'You are in the call, but not on the road. The picture follows the group.'),
    T('Leid je de training, dan coach je vanaf de kant en zie je ieders getallen op het coachscherm.',
      'If you lead the workout, you coach from the side, with everyone’s numbers on the coach’s screen.'),
    T('Er wordt geen rit van je bewaard: je hebt ook niet gefietst.', 'No ride of yours is kept: you did not ride one.')],
  np: () => [T('Genormaliseerd vermogen (NP)', 'Normalized power (NP)'),
    T('Je gemiddelde vermogen, maar dan tellen de zware stukken zwaarder.', 'Your average power, with the hard parts counting for more.'),
    T('Een rit vol sprintjes sloopt je meer dan het gemiddelde zegt. NP zegt hoe hard je had moeten rijden om er in één vast tempo net zo moe van te worden.',
      'A ride full of sprints tires you more than its average says. NP is the steady power that would have tired you just as much.')],
  if: () => [T('Intensiteit (IF)', 'Intensity (IF)'),
    T('Hoe hard een rit voor jou was: je genormaliseerd vermogen (NP) gedeeld door je FTP.',
      'How hard a ride was for you: your normalized power (NP) divided by your FTP.'),
    T('Rond 0,6 is een rustige rit, rond 0,85 een stevige training. Met 1,0 reed je zo hard als je een uur volhoudt.',
      'About 0.6 is an easy ride, about 0.85 a firm workout. At 1.0 you rode as hard as you can hold for an hour.')],
  tss: () => [T('Trainingsbelasting (TSS)', 'Training load (TSS)'),
    T('Hoe zwaar een rit telt: hoe lang en hoe hard, in één getal. Een uur op je FTP is 100.',
      'How much a ride counts: how long and how hard, in one number. An hour at your FTP is 100.'),
    T('Onder de 150 ben je de volgende dag meestal weer fris. Ga je er ver overheen, dan mag je best een paar dagen op de bank.',
      'Under 150 you are usually fresh again the next day. Go far over it, and you have earned a few days on the sofa.')],
  form: () => [T('Fitheid, vermoeidheid en vorm', 'Fitness, fatigue and form'),
    T('Fitheid (CTL) is je trainingsbelasting (TSS) per dag, gemiddeld over zo’n zes weken. Die groeit langzaam en zakt ook langzaam.',
      'Fitness (CTL) is your training load (TSS) per day, averaged over some six weeks. It grows slowly, and drops slowly too.'),
    T('Vermoeidheid (ATL) is hetzelfde over een week. Een paar zware dagen en hij schiet omhoog, een paar rustige en hij is weer weg.',
      'Fatigue (ATL) is the same over a week. A few hard days and it shoots up, a few easy ones and it is gone.'),
    T('Vorm (TSB) is fitheid min vermoeidheid. Onder nul ben je moe van het trainen: zo word je sterker. Rond nul of erboven ben je fris, en klaar voor een wedstrijd.',
      'Form (TSB) is fitness minus fatigue. Below zero you are tired from training, which is how you get stronger. Around zero or above you are fresh, and ready to race.'),
    T('Alleen de ritten op dit apparaat tellen. Rij je ook buiten, dan weet Waaier dat niet.',
      'Only the rides on this device count. If you ride outside too, Waaier does not know.')],
};

// The words of the ride screen, for its settings.
export const RIDE = ['wkg', 'pct', 'zones', 'cadence', 'vam', 'heart', 'lthr', 'erg', 'level', 'even', 'together', 'draft', 'wind', 'echelon', 'company',
  'aim', 'own', 'watch', 'ftp'];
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
