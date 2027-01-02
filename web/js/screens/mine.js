// What my last rides say of me (engine/numbers.js): the FTP by what the watts cost the heart, the best powers, and how my heart usually
// beats, for the coach. Fetched as the sheet opens: the home page goes without.
import { FEWEST, LAST } from '../engine/numbers.js';
import { shareOf } from '../engine/stamina.js';
import { changeMe, relearn } from '../main.js';
import { myBeat, myFtp, myMaxHr, myNumbers } from '../session.js';
import { me } from '../store.js';
import { T, btn, fmt, h, headed, info, sheet, toggle } from '../ui.js';
import { svg } from './graphs.js';

// Each ride's best 20 minutes, its watts by its heart rate, and the line they speak for: where that meets the threshold heart rate is the FTP.
function dots({ dots: all, ftp, lthr }) {
  const w = all.map(d => d[1]), b = all.map(d => d[0]);
  const [x0, x1] = [Math.min(...b, lthr) - 5, Math.max(...b, lthr) + 5], [y0, y1] = [Math.min(...w, ftp) * 0.9, Math.max(...w, ftp) * 1.05];
  const x = v => ((v - x0) / (x1 - x0)) * 300, y = v => 100 - ((v - y0) / (y1 - y0)) * 100;
  const at = v => `${x(v).toFixed(1)} ${y((ftp * shareOf(v, lthr)) / shareOf(lthr, lthr)).toFixed(1)}`;
  // A dot is a line of no length with round ends, so that it stays round in a picture that is stretched.
  return [h('div', { class: 'plot' }, svg('svg', { class: 'graph tall mine', viewBox: '0 0 300 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('path', { class: 'grid', d: `M${x(lthr).toFixed(1)} 0V100M0 ${y(ftp).toFixed(1)}H300` }), svg('path', { class: 'fit', d: `M${at(x0)}L${at(x1)}` }),
    svg('path', { class: 'dots', d: all.map(d => `M${x(d[0]).toFixed(1)} ${y(d[1]).toFixed(1)}h0`).join('') }))),
  h('p', { class: 'hint' }, T(`Elke stip is een rit: naar rechts klopt je hart sneller, omhoog rijd je meer watt. Bij je drempel van ${lthr} slagen is dat ${ftp} W.`,
    `Each dot is a ride: to the right your heart beats faster, upward you ride more watts. At your threshold of ${lthr} beats that is ${ftp} W.`,
    `Jeder Punkt ist eine Fahrt: Nach rechts schlägt dein Herz schneller, nach oben fährst du mehr Watt. Bei deiner Schwelle von ${lthr} Schlägen sind das ${ftp} W.`,
    `Chaque point est une sortie : vers la droite ton cœur bat plus vite, vers le haut tu fais plus de watts. À ton seuil de ${lthr} battements, cela donne ${ftp} W.`))];
}

const ABOUT = () => [
  T(`Van elk van je laatste ${LAST} ritten nemen we de beste 20 minuten: hoeveel watt, en hoe snel je hart toen klopte. Je hoeft dus niet voluit te gaan. Uit die twee `
    + 'volgt hoeveel watt je rijdt bij je drempelhartslag, en dat is je FTP. Zware ritten tellen zwaarder mee. De lijn ligt iets boven de meeste stippen: op '
    + 'een goede dag kun je meer dan op een gewone.',
  `Of each of your last ${LAST} rides we take the best 20 minutes: how many watts, and how fast your heart beat then. So you need not go all out. The two together `
    + 'give the watts you ride at your threshold heart rate, and that is your FTP. Harder rides count for more. The line lies a little above most dots: on a '
    + 'good day you can do more than on a usual one.',
  `Von jeder deiner letzten ${LAST} Fahrten nehmen wir die besten 20 Minuten: wie viel Watt, und wie schnell dein Herz dabei schlug. Du musst also nicht alles geben. `
    + 'Aus beidem folgt, wie viel Watt du bei deinem Schwellenpuls fährst, und das ist deine FTP. Harte Fahrten zählen mehr. Die Linie liegt etwas über den '
    + 'meisten Punkten: An einem guten Tag kannst du mehr als an einem gewöhnlichen.',
  `De chacune de tes ${LAST} dernières sorties, nous prenons les 20 meilleures minutes : les watts, et ta fréquence cardiaque à ce moment-là. Pas besoin de tout donner. `
    + 'Les deux donnent les watts que tu tiens à ta fréquence au seuil, et c’est ta FTP. Les sorties dures comptent davantage. La ligne '
    + 'passe un peu au-dessus de la plupart des points : un bon jour, on peut plus qu’un jour ordinaire.'),
  T('Nagerekend op de ritten van 147 andere renners: bij negen van de tien zat de FTP er hooguit zo’n 10% naast, en zo’n 15% bij wie alleen rustig reed.',
    'Checked on the rides of 147 other riders: for nine in ten the FTP was off by some 10% at most, and by some 15% for who only rode easy.',
    'Nachgerechnet an den Fahrten von 147 anderen Fahrern: Bei neun von zehn lag die FTP höchstens etwa 10% daneben, und etwa 15%, wenn nur locker gefahren wurde.',
    'Vérifié sur les sorties de 147 autres cyclistes : pour neuf sur dix, la FTP était juste à environ 10% près, et à environ 15% près quand on ne roulait que doucement.'),
  T('Het rust op je maximale hartslag: staat die 5 slagen te hoog, dan komt je FTP zo’n 3% te hoog uit.',
    'It rests on your maximum heart rate: set 5 beats too high, and your FTP comes out some 3% too high.',
    'Es beruht auf deinem Maximalpuls: Steht er 5 Schläge zu hoch, kommt deine FTP etwa 3% zu hoch heraus.',
    'Tout repose sur ta fréquence maximale : réglée 5 battements trop haut, elle donne une FTP environ 3% trop haute.'),
];

// done(): after it closes.
export function mineSheet(app, done) {
  const name = T('Uit je laatste ritten', 'From your last rides', 'Aus deinen letzten Fahrten', 'D’après tes dernières sorties');
  const d = sheet(name, draw => {
    const x = myNumbers(), set = patch => { changeMe(patch); draw(); };
    const row = (label, value, small, act) => h('div', { class: 'field' }, h('span', {}, h('b', {}, label), small && h('small', {}, small)),
      h('span', { class: 'nums' }, value), act);
    const given = me.maxhr || me.lthr || me.hzones;
    const bests = () => [
      h('h3', {}, T('Je beste', 'Your best', 'Deine Bestwerte', 'Tes meilleurs')),
      h('p', { class: 'hint' }, T('Zoals je ze in deze ritten reed. Ging je niet voluit, dan kun je meer.',
        'As you rode them in these rides. If you did not go all out, you can do more.',
        'So wie du sie bei diesen Fahrten gefahren bist. Warst du nicht am Limit, geht mehr.',
        'Tels que tu les as faits lors de ces sorties. Si tu n’étais pas à fond, tu peux plus.')),
      row(T('Sprint, 5 seconden', 'Sprint, 5 seconds', 'Sprint, 5 Sekunden', 'Sprint, 5 secondes'), `${x.sprint} W`),
      x.five > 0 && row(T('5 minuten', '5 minutes', '5 Minuten', '5 minutes'), `${x.five} W`),
      h('h3', {}, T('Hartslag', 'Heart rate', 'Puls', 'Fréquence cardiaque')),
      x.top > 0 && row(T('Hoogste', 'Highest', 'Höchster', 'La plus haute'),
        fmt.num(x.top), T('20 seconden lang, in deze ritten', 'For 20 seconds, in these rides', '20 Sekunden lang, bei diesen Fahrten',
        'Pendant 20 secondes, dans ces sorties'),
        x.top > myMaxHr() && btn(T('Neem als maximum', 'Use as maximum', 'Als Maximum nehmen', 'Prendre comme maximum'),
          () => { set({ maxhr: Math.min(230, x.top) }); relearn().then(draw); })),
    ];
    const tells = toggle(T('Mijn gewone hartslag delen', 'Share my usual heart rate', 'Meinen üblichen Puls teilen', 'Partager ma FC habituelle'),
      T('Zo ziet de coach of hetzelfde vermogen je vandaag meer kost dan anders. Je toestel rekent uit je laatste ritten één getal uit: hoe snel je hart klopt rond je FTP. '
        + 'Je groep krijgt dat getal, je ritten niet.',
      'So the coach sees whether the same power costs you more today than usual. Your device works out one number from your last rides: '
        + 'how fast your heart beats around your FTP. Your group gets that number, not your rides.',
      'So sieht der Coach, ob dich dieselbe Leistung heute mehr kostet als sonst. Dein Gerät berechnet aus deinen letzten Fahrten eine Zahl: '
        + 'wie schnell dein Herz rund um deine FTP schlägt. Deine Gruppe bekommt diese Zahl, deine Fahrten nicht.',
      'Le coach voit ainsi si la même puissance te coûte plus que d’habitude. Ton appareil tire un seul nombre de tes dernières sorties : '
        + 'à quelle vitesse ton cœur bat autour de ta FTP. Ton groupe reçoit ce nombre, pas tes sorties.'),
      me.tells, v => { set({ tells: v }); relearn().then(draw); });
    const told = h('p', { class: 'hint', 'aria-live': 'polite' }, !me.tells ? '' : myBeat()
      ? T(`De groep krijgt: ${myBeat()} slagen rond je FTP.`, `The group gets: ${myBeat()} beats around your FTP.`, `Die Gruppe bekommt: ${myBeat()} Schläge rund um deine FTP.`,
        `Le groupe reçoit : ${myBeat()} battements autour de ta FTP.`)
      : T('Nog niet genoeg ritten met hartslag: het begint bij drie.', 'Not enough rides with heart rate yet: it starts at three.',
        'Noch nicht genug Fahrten mit Puls: Es beginnt bei drei.', 'Pas encore assez de sorties avec fréquence cardiaque : il en faut trois.'));
    if (!x?.ftp) {
      return [h('p', {}, !given && x ? T('Je FTP volgt uit je watts en je hartslag. Vul daarvoor je maximale hartslag in.',
        'Your FTP follows from your watts and your heart rate. Fill in your maximum heart rate for it.',
        'Deine FTP ergibt sich aus deinen Watt und deinem Puls. Trag dafür deinen Maximalpuls ein.',
        'Ta FTP se déduit de tes watts et de ta fréquence cardiaque. Indique pour cela ta fréquence maximale.')
        : T(`Nog te weinig ritten om er je FTP uit te halen: het begint bij ${FEWEST} ritten van 20 minuten of meer, met hartslag.`,
          `Too few rides yet to take your FTP from: it starts at ${FEWEST} rides of 20 minutes or more, with heart rate.`,
          `Noch zu wenige Fahrten, um deine FTP daraus zu lesen: Es beginnt bei ${FEWEST} Fahrten von mindestens 20 Minuten, mit Puls.`,
          `Pas encore assez de sorties pour en tirer ta FTP : il en faut ${FEWEST} de 20 minutes ou plus, avec fréquence cardiaque.`)), x && bests(), tells, told];
    }
    const now = myFtp(), close = Math.abs(now - x.ftp) <= x.give, later = app.session;
    const follow = T(`Volg mijn ritten: ${5 * Math.round(x.ftp / 5)} W`, `Follow my rides: ${5 * Math.round(x.ftp / 5)} W`,
      `Meinen Fahrten folgen: ${5 * Math.round(x.ftp / 5)} W`, `Suivre mes sorties : ${5 * Math.round(x.ftp / 5)} W`);
    return [
      headed('h3', 'FTP', info(name, ...ABOUT())),
      h('p', { class: 'big-number' }, h('b', {}, `${x.ftp} W`), ' ', h('small', {}, T(`± ${x.give} W, uit ${x.n} ritten`, `± ${x.give} W, from ${x.n} rides`,
        `± ${x.give} W, aus ${x.n} Fahrten`, `± ${x.give} W, sur ${x.n} sorties`))),
      dots(x),
      h('p', { class: 'hint' }, x.hard ? T('Er zit een rit bij die bijna voluit was, dus dit klopt redelijk.', 'One of these rides was nearly all out, so this is fairly sure.',
        'Eine dieser Fahrten war fast am Limit, also ist das ziemlich sicher.', 'Une de ces sorties était presque à fond : c’est assez sûr.')
        : T('Geen van deze ritten was voluit. Rijd eens 20 minuten flink door, dan klopt het beter.',
          'None of these rides was all out. Ride hard for 20 minutes once, and this gets closer.',
          'Keine dieser Fahrten war am Limit. Fahr einmal 20 Minuten kräftig, dann stimmt es besser.',
          'Aucune de ces sorties n’était à fond. Roule une fois 20 minutes à fond, et ce sera plus juste.')),
      !me.ftp ? h('p', {}, T(`Je rijdt nu met ${now} W. Dat gaat met je ritten mee, tot je zelf een FTP invult.`,
        `You now ride with ${now} W. That follows your rides, until you fill in an FTP yourself.`,
        `Du fährst jetzt mit ${now} W. Das folgt deinen Fahrten, bis du selbst eine FTP einträgst.`,
        `Tu roules maintenant avec ${now} W. Cela suit tes sorties, jusqu’à ce que tu indiques une FTP.`))
        : [h('p', {}, close ? T(`Je eigen ${now} W past daarbij.`, `Your own ${now} W fits that.`, `Deine eigenen ${now} W passen dazu.`, `Tes ${now} W vont avec.`)
          : T(`Je hebt zelf ${now} W ingevuld. Dat blijft zo, tot je het hier verandert.`, `You filled in ${now} W yourself. That stays, until you change it here.`,
            `Du hast selbst ${now} W eingetragen. Das bleibt so, bis du es hier änderst.`,
            `Tu as indiqué ${now} W toi-même. Cela reste ainsi, jusqu’à ce que tu le changes ici.`)),
        !later && btn(follow, () => set({ ftp: 0, map: 0 }), { cls: close ? 'wide' : 'go wide' })],
      bests(), tells, told,
    ];
  });
  d.addEventListener('close', done);
  return d;
}
