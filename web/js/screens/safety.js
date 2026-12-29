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
  ['grof', T('Grof of beledigend', 'Rude or insulting')],
  ['seksueel', T('Seksueel of naakt', 'Sexual or naked')],
  ['bedreigend', T('Bedreigend of pesten', 'Threatening or bullying')],
  ['anders', T('Iets anders', 'Something else')],
];

// To the server, or the word that it cannot be now.
const say = m => {
  if (net.online) net.send(m);
  else note(T('Er is nu geen verbinding. Probeer het zo nog eens.', 'There is no connection now. Try again in a moment.'), { kind: 'bad' });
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
    note(ok ? T(`${name} is geblokkeerd. Opheffen kan op dezelfde plek.`, `${name} is blocked. Unblock them in the same place.`)
      : T(`${name} is niet meer geblokkeerd.`, `${name} is no longer blocked.`), { ms: 5000 });
  };
  sheet(name, (_, close) => [
    p && h('p', {}, p.blocked ? T(`Je krijgt de berichten van ${name} niet, en jullie zien en horen elkaar niet in het gesprek.`,
      `You do not get ${name}’s messages, and you do not see or hear each other in the call.`)
      : T(`Blokkeren: je krijgt de berichten van ${name} niet meer, en jullie zien en horen elkaar niet meer in het gesprek. ${name} krijgt daar geen bericht van.`,
        `Block: you no longer get ${name}’s messages, and you no longer see or hear each other in the call. ${name} is not told.`)),
    p && btn(p.blocked ? T('Opheffen', 'Unblock') : T('Blokkeren', 'Block'), () => { close(); block(!p.blocked); }, { cls: 'wide' }),
    app.config.games && btn(T('Melden…', 'Report…'), () => { close(); reportSheet(id, name); }, { cls: 'wide danger' }),
  ]);
}

function reportSheet(id, name) {
  let reason = '';
  const text = h('textarea', { class: 'text wide', maxlength: TEXT, rows: 3, 'aria-label': T('Wat gebeurde er? Niet verplicht.', 'What happened? Not required.'),
    placeholder: T('Wat gebeurde er? Niet verplicht.', 'What happened? Not required.') });
  sheet(T(`${name} melden`, `Report ${name}`), (draw, close) => [
    choice(T('Waarom?', 'Why?'), REASONS(), reason, v => { reason = v; draw(); }),
    text,
    h('p', { class: 'hint' }, T('Dit gaat naar de beheerder van deze server, met jullie namen, IP-adressen en browsers '
      + `en wat ${name} het laatst typte. ${name} wordt ook geblokkeerd.`,
    `This goes to who runs this server, with both your names, IP addresses and browsers and what ${name} typed last. ${name} is blocked too.`)),
    btn(T('Melden', 'Report'), () => { close(); say({ t: 'report', id, reason, text: text.value.trim() }); }, { cls: 'wide danger', disabled: !reason }),
  ]);
}

// The server has the report, or not: why (no).
net.on('reported', ({ id, no }) => {
  if (no) {
    note(no === 'slow' ? T('Je hebt net al een paar keer gemeld. Probeer het over een minuut weer.', 'You just reported a few times already. Try again in a minute.')
      : T('Die renner is niet meer in deze groep.', 'That rider is no longer in this group.'), { ms: 5000, kind: 'bad' });
    return;
  }
  unsay(id);
  note(T('De melding is ontvangen. Je hebt ook geen last meer van deze renner.', 'The report has arrived. This rider no longer bothers you either.'), { ms: 5000 });
});

// ---------- the house rules ----------

const LINES = () => [
  app.config.open ? T('Een groep vind je met de code, of bij de open ritten.', 'You find a group by its code, or among the open rides.')
    : T('Een groep vind je alleen met de code: rijd met mensen die je kent.', 'You find a group only by its code: ride with people you know.'),
  T('Grof, kwetsend of seksueel gedrag, in woord of beeld, hoort hier niet', 'Rude, hurtful or sexual behaviour, in words or on camera, has no place here')
    + (app.config.games ? T(': wie dat doet, wordt geweerd.', ': who does that is banned.') : '.'),
  app.config.games ? T('Last van iemand? Tik op de naam: Blokkeren of Melden.', 'Someone bothers you? Tap the name: Block or Report.')
    : T('Last van iemand? Tik op de naam: Blokkeren.', 'Someone bothers you? Tap the name: Block.'),
];

// Before my name first reaches others, once: they are agreed to, or it goes no further.
export function agreeSheet(then) {
  sheet(T('Met anderen rijden', 'Riding with others'), (_, close) => [
    h('ul', { class: 'how' }, LINES().map(t => h('li', {}, t))),
    btn(T('Lees de huisregels', 'Read the house rules'), rulesSheet, { cls: 'wide quiet' }),
    h('div', { class: 'row two' }, btn(T('Terug', 'Back'), close),
      btn(T('Akkoord', 'Agree'), () => { store.set('rules', 1); close(); then(); }, { cls: 'go' })),
  ]);
}

export function rulesSheet() {
  const part = (title, ...kids) => [h('h3', {}, title), kids];
  sheet(T('Huisregels', 'House rules'), () => [
    h('p', {}, T('Voor iedereen die op deze server met anderen rijdt.', 'For everyone who rides with others on this server.')),
    part(T('Wat hier niet hoort', 'What has no place here'), h('ul', { class: 'how' }, [
      T('schelden en beledigen', 'swearing and insults'), T('discriminatie', 'discrimination'), T('seksuele taal of beelden', 'sexual language or pictures'),
      T('bedreigen en pesten', 'threats and bullying'), T('je voordoen als een ander', 'passing yourself off as someone else'),
    ].map(t => h('li', {}, t))), h('p', {}, T('Dat geldt voor je naam, je berichten en het gesprek. Misbruik van kinderen gaat naar de politie.',
      'That goes for your name, your messages and the call. Abuse of children goes to the police.'))),
    part(T('Blokkeren en melden', 'Block and report'), h('p', {}, T('Tik op een renner, in de groep of onderweg, of op een naam bij Berichten.',
      'Tap a rider, in the group or on the way, or a name under Messages.')),
    h('p', {}, h('b', {}, T('Blokkeren.', 'Block.')), ' ', T('Jullie krijgen elkaars berichten niet meer, en zien en horen elkaar niet meer in het gesprek. '
      + 'De ander krijgt daar geen bericht van. Het geldt zolang de groep er is, en je heft het op dezelfde plek op.',
    'You no longer get each other’s messages, and no longer see or hear each other in the call. The other is not told. '
      + 'It holds for as long as the group is there, and you unblock in the same place.')),
    app.config.games && h('p', {}, h('b', {}, T('Melden.', 'Report.')), ' ',
      T('De beheerder van deze server krijgt van jullie allebei de naam, het IP-adres, de browser '
      + 'en het nummer waaraan een groep hem herkent, met waarom je meldt en de laatste regels die de ander typte. '
      + 'Dat blijft hooguit twaalf maanden staan. Wie je meldt, is ook geblokkeerd.',
    'Who runs this server gets of both of you the name, the IP address, the browser and the number a group knows it by, '
      + 'with why you report and the last lines the other typed. That is kept for twelve months at most. Whom you report is blocked too.'))),
    app.config.games && part(T('Wat er dan gebeurt', 'What happens then'), h('p', {},
      T('Wie zich niet aan deze regels houdt, wordt geweerd: die begint geen groep meer en doet nergens meer mee.',
        'Who does not keep to these rules is banned: they start no group any more, and join none.'))),
  ]);
}
