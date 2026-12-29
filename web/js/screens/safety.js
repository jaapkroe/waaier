// The house rules, and what a rider can do about another: block them, or
// report them to who runs the server (docs/server.md, "Blocking and
// reporting"). As in jannie. Fetched at the first tap that needs it.
import { app } from '../main.js';
import { net } from '../net.js';
import { store } from '../store.js';
import { T, btn, choice, h, note, sheet } from '../ui.js';
import { unsay } from './coach.js';

const TEXT = 300; // characters in a report, as the server cuts it

// Why someone is reported, by the codes the server knows (reasons in safety.go).
const REASONS = () => [
  ['grof', T('Grof of beledigend', 'Rude or insulting', 'Grob oder beleidigend', 'Grossier ou insultant')],
  ['seksueel', T('Seksueel of naakt', 'Sexual or naked', 'Sexuell oder nackt', 'Sexuel ou nu')],
  ['bedreigend', T('Bedreigend of pesten', 'Threatening or bullying', 'Drohend oder mobbend', 'Menace ou harcèlement')],
  ['anders', T('Iets anders', 'Something else', 'Etwas anderes', 'Autre chose')],
];

// To the server, or the word that it cannot be now.
const say = m => {
  if (net.online) net.send(m);
  else note(T('Er is nu geen verbinding. Probeer het zo nog eens.', 'There is no connection now. Try again in a moment.',
    'Gerade gibt es keine Verbindung. Versuch es gleich noch einmal.', 'Pas de connexion pour l’instant. Réessaie dans un moment.'), { kind: 'bad' });
  return net.online;
};

// Block and report, for another rider: from the group, the ride, or a line of
// theirs in the messages, which stays after they left; then they can only be
// reported. A report goes to the game log: without one there is none.
export function personSheet({ id, name }) {
  const p = net.room?.riders.find(x => x.id === id);
  name = p?.real || name;
  const block = ok => {
    if (!say({ t: 'block', id, ok })) return;
    if (ok) unsay(id);
    note(ok ? T(`${name} is geblokkeerd. Opheffen kan op dezelfde plek.`, `${name} is blocked. Unblock them in the same place.`,
      `${name} ist blockiert. Aufheben kannst du es an derselben Stelle.`, `${name} : bloqué. Tu peux débloquer au même endroit.`)
      : T(`${name} is niet meer geblokkeerd.`, `${name} is no longer blocked.`, `${name} ist nicht mehr blockiert.`, `${name} : plus bloqué.`), { ms: 5000 });
  };
  sheet(name, (_, close) => [
    p && h('p', {}, p.blocked ? T(`Je krijgt de berichten van ${name} niet, en jullie zien en horen elkaar niet in het gesprek.`,
      `You do not get ${name}’s messages, and you do not see or hear each other in the call.`,
      `Du bekommst die Nachrichten von ${name} nicht, und ihr seht und hört einander im Gespräch nicht.`,
      `Tu ne reçois pas les messages de ${name}, et vous ne vous voyez ni ne vous entendez dans l’appel.`)
      : T(`Blokkeren: je krijgt de berichten van ${name} niet meer, en jullie zien en horen elkaar niet meer in het gesprek. ${name} krijgt daar geen bericht van.`,
        `Block: you no longer get ${name}’s messages, and you no longer see or hear each other in the call. ${name} is not told.`,
        `Blockieren: Du bekommst keine Nachrichten von ${name} mehr, und ihr seht und hört einander im Gespräch nicht mehr. ${name} erfährt davon nichts.`,
        `Bloquer : tu ne reçois plus les messages de ${name}, et vous ne vous voyez ni ne vous entendez plus dans l’appel. ${name} n’en est pas averti.`)),
    p && btn(p.blocked ? T('Opheffen', 'Unblock', 'Aufheben', 'Débloquer') : T('Blokkeren', 'Block', 'Blockieren', 'Bloquer'),
      () => { close(); block(!p.blocked); }, { cls: 'wide' }),
    app.config.games && btn(T('Melden…', 'Report…', 'Melden…', 'Signaler…'), () => { close(); reportSheet(id, name); }, { cls: 'wide danger' }),
  ]);
}

function reportSheet(id, name) {
  let reason = '';
  const what = T('Wat gebeurde er? Niet verplicht.', 'What happened? Not required.', 'Was ist passiert? Freiwillig.', 'Que s’est-il passé ? Facultatif.');
  const text = h('textarea', { class: 'text wide', maxlength: TEXT, rows: 3, 'aria-label': what, placeholder: what });
  sheet(T(`${name} melden`, `Report ${name}`, `${name} melden`, `Signaler ${name}`), (draw, close) => [
    choice(T('Waarom?', 'Why?', 'Warum?', 'Pourquoi ?'), REASONS(), reason, v => { reason = v; draw(); }),
    text,
    h('p', { class: 'hint' }, T('Dit gaat naar de beheerder van deze server, met jullie namen, IP-adressen en browsers '
      + `en wat ${name} het laatst typte. ${name} wordt ook geblokkeerd.`,
    `This goes to who runs this server, with both your names, IP addresses and browsers and what ${name} typed last. ${name} is blocked too.`,
    `Das geht an den Betreiber dieses Servers, mit euren Namen, IP-Adressen und Browsern und dem, was ${name} zuletzt getippt hat. ${name} wird auch blockiert.`,
    `Cela va au gérant de ce serveur, avec vos noms, adresses IP et navigateurs, et ce que ${name} a écrit en dernier. ${name} sera aussi bloqué.`)),
    btn(T('Melden', 'Report', 'Melden', 'Signaler'), () => { close(); say({ t: 'report', id, reason, text: text.value.trim() }); }, { cls: 'wide danger', disabled: !reason }),
  ]);
}

// The server has the report, or not: why (no).
net.on('reported', ({ id, no }) => {
  if (no) {
    note(no === 'slow' ? T('Je hebt net al een paar keer gemeld. Probeer het over een minuut weer.', 'You just reported a few times already. Try again in a minute.',
      'Du hast gerade schon ein paarmal gemeldet. Versuch es in einer Minute noch einmal.', 'Tu viens déjà de signaler plusieurs fois. Réessaie dans une minute.')
      : T('Die renner is niet meer in deze groep.', 'That rider is no longer in this group.',
        'Dieser Fahrer ist nicht mehr in dieser Gruppe.', 'Ce cycliste n’est plus dans ce groupe.'), { ms: 5000, kind: 'bad' });
    return;
  }
  unsay(id);
  note(T('De melding is ontvangen. Je hebt ook geen last meer van deze renner.', 'The report has arrived. This rider no longer bothers you either.',
    'Die Meldung ist angekommen. Dieser Fahrer stört dich auch nicht mehr.', 'Le signalement est arrivé. Ce cycliste ne te dérangera plus non plus.'), { ms: 5000 });
});

// ---------- the house rules ----------

const LINES = () => [
  app.config.open ? T('Een groep vind je met de code, of bij de open ritten.', 'You find a group by its code, or among the open rides.',
    'Eine Gruppe findest du mit dem Code oder bei den offenen Fahrten.', 'Tu trouves un groupe par son code, ou parmi les sorties ouvertes.')
    : T('Een groep vind je alleen met de code: rijd met mensen die je kent.', 'You find a group only by its code: ride with people you know.',
      'Eine Gruppe findest du nur mit dem Code: Fahr mit Leuten, die du kennst.', 'Tu ne trouves un groupe que par son code : roule avec des gens que tu connais.'),
  T('Grof, kwetsend of seksueel gedrag, in woord of beeld, hoort hier niet', 'Rude, hurtful or sexual behaviour, in words or on camera, has no place here',
    'Grobes, verletzendes oder sexuelles Verhalten, in Wort oder Bild, gehört nicht hierher',
    'Un comportement grossier, blessant ou sexuel, en paroles ou à l’image, n’a pas sa place ici')
    + (app.config.games ? T(': wie dat doet, wordt geweerd.', ': who does that is banned.', ': Wer das tut, wird ausgeschlossen.', ' : qui le fait est exclu.') : '.'),
  app.config.games ? T('Last van iemand? Tik op de naam: Blokkeren of Melden.', 'Someone bothers you? Tap the name: Block or Report.',
    'Stört dich jemand? Tippe auf den Namen: Blockieren oder Melden.', 'Quelqu’un te dérange ? Touche son nom : Bloquer ou Signaler.')
    : T('Last van iemand? Tik op de naam: Blokkeren.', 'Someone bothers you? Tap the name: Block.',
      'Stört dich jemand? Tippe auf den Namen: Blockieren.', 'Quelqu’un te dérange ? Touche son nom : Bloquer.'),
];

// Before my name first reaches others, once: they are agreed to, or it goes no further.
export function agreeSheet(then) {
  sheet(T('Met anderen rijden', 'Riding with others', 'Mit anderen fahren', 'Rouler avec d’autres'), (_, close) => [
    h('ul', { class: 'how' }, LINES().map(t => h('li', {}, t))),
    btn(T('Lees de huisregels', 'Read the house rules', 'Hausregeln lesen', 'Lire les règles'), rulesSheet, { cls: 'wide quiet' }),
    h('div', { class: 'row two' }, btn(T('Terug', 'Back', 'Zurück', 'Retour'), close),
      btn(T('Akkoord', 'Agree', 'Einverstanden', 'D’accord'), () => { store.set('rules', 1); close(); then(); }, { cls: 'go' })),
  ]);
}

export function rulesSheet() {
  const part = (title, ...kids) => [h('h3', {}, title), kids];
  sheet(T('Huisregels', 'House rules', 'Hausregeln', 'Règles de la maison'), () => [
    h('p', {}, T('Voor iedereen die op deze server met anderen rijdt.', 'For everyone who rides with others on this server.',
      'Für alle, die auf diesem Server mit anderen fahren.', 'Pour tous ceux qui roulent avec d’autres sur ce serveur.')),
    part(T('Wat hier niet hoort', 'What has no place here', 'Was nicht hierher gehört', 'Ce qui n’a pas sa place ici'), h('ul', { class: 'how' }, [
      T('schelden en beledigen', 'swearing and insults', 'Schimpfen und Beleidigen', 'les injures et les insultes'),
      T('discriminatie', 'discrimination', 'Diskriminierung', 'la discrimination'),
      T('seksuele taal of beelden', 'sexual language or pictures', 'sexuelle Sprache oder Bilder', 'les propos ou images à caractère sexuel'),
      T('bedreigen en pesten', 'threats and bullying', 'Drohen und Mobben', 'les menaces et le harcèlement'),
      T('je voordoen als een ander', 'passing yourself off as someone else',
        'sich als jemand anderes ausgeben', 'se faire passer pour quelqu’un d’autre'),
    ].map(t => h('li', {}, t))), h('p', {}, T('Dat geldt voor je naam, je berichten en het gesprek. Misbruik van kinderen gaat naar de politie.',
      'That goes for your name, your messages and the call. Abuse of children goes to the police.',
      'Das gilt für deinen Namen, deine Nachrichten und das Gespräch. Missbrauch von Kindern geht an die Polizei.',
      'Cela vaut pour ton nom, tes messages et l’appel. Les abus sur des enfants sont transmis à la police.'))),
    part(T('Blokkeren en melden', 'Block and report', 'Blockieren und melden', 'Bloquer et signaler'),
      h('p', {}, T('Tik op een renner, in de groep of onderweg, of op een naam bij Berichten.',
      'Tap a rider, in the group or on the way, or a name under Messages.',
      'Tippe auf einen Fahrer, in der Gruppe oder unterwegs, oder auf einen Namen bei den Nachrichten.',
      'Touche un cycliste, dans le groupe ou en route, ou un nom dans les Messages.')),
    h('p', {}, h('b', {}, T('Blokkeren.', 'Block.', 'Blockieren.', 'Bloquer.')), ' ',
      T('Jullie krijgen elkaars berichten niet meer, en zien en horen elkaar niet meer in het gesprek. '
      + 'De ander krijgt daar geen bericht van. Het geldt zolang de groep er is, en je heft het op dezelfde plek op.',
    'You no longer get each other’s messages, and no longer see or hear each other in the call. The other is not told. '
      + 'It holds for as long as the group is there, and you unblock in the same place.',
    'Ihr bekommt keine Nachrichten mehr voneinander und seht und hört einander im Gespräch nicht mehr. Der andere erfährt davon nichts. '
      + 'Es gilt, solange es die Gruppe gibt, und du hebst es an derselben Stelle wieder auf.',
    'Vous ne recevez plus les messages l’un de l’autre, et vous ne vous voyez ni ne vous entendez plus dans l’appel. L’autre n’en est pas averti. '
      + 'Cela dure tant que le groupe existe, et tu débloques au même endroit.')),
    app.config.games && h('p', {}, h('b', {}, T('Melden.', 'Report.', 'Melden.', 'Signaler.')), ' ',
      T('De beheerder van deze server krijgt van jullie allebei de naam, het IP-adres, de browser '
      + 'en het nummer waaraan een groep hem herkent, met waarom je meldt en de laatste regels die de ander typte. '
      + 'Dat blijft hooguit twaalf maanden staan. Wie je meldt, is ook geblokkeerd.',
    'Who runs this server gets of both of you the name, the IP address, the browser and the number a group knows it by, '
      + 'with why you report and the last lines the other typed. That is kept for twelve months at most. Whom you report is blocked too.',
    'Der Betreiber dieses Servers bekommt von euch beiden den Namen, die IP-Adresse, den Browser und die Nummer, an der eine Gruppe ihn erkennt, '
      + 'dazu warum du meldest und die letzten Zeilen, die der andere getippt hat. Das bleibt höchstens zwölf Monate gespeichert. Wen du meldest, der ist auch blockiert.',
    'Le gérant de ce serveur reçoit de vous deux le nom, l’adresse IP, le navigateur et le numéro auquel un groupe le reconnaît, '
      + 'avec la raison du signalement et les dernières lignes que l’autre a écrites. C’est gardé douze mois au plus. Qui tu signales est aussi bloqué.'))),
    app.config.games && part(T('Wat er dan gebeurt', 'What happens then', 'Was dann passiert', 'Ce qui se passe ensuite'), h('p', {},
      T('Wie zich niet aan deze regels houdt, wordt geweerd: die begint geen groep meer en doet nergens meer mee.',
        'Who does not keep to these rules is banned: they start no group any more, and join none.',
        'Wer sich nicht an diese Regeln hält, wird ausgeschlossen: Er startet keine Gruppe mehr und macht nirgends mehr mit.',
        'Qui ne respecte pas ces règles est exclu : plus de groupe à créer, plus de groupe à rejoindre.'))),
  ]);
}
