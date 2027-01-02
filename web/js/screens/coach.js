// The coach and the group: the coach's screen, the coach's word big on every
// screen, the riders' own small words and thumbs-up, a picture large, the
// group after the ride, and who leads now and why.
import { sensors } from '../ble/sensors.js';
import { call } from '../call.js';
import { Mean, csv, leadChange, leaderOf } from '../engine/group.js';
import { hexOf, hues } from '../engine/kit.js';
import { raceLength, segments } from '../engine/race.js';
import { intervalOf, judge, loose, powerMargin } from '../engine/workout.js';
import { got, net } from '../net.js';
import { cue, say } from '../sound.js';
import { T, ZONES, btn, choice, fill, fmt, h, icon, inkOn, note, sheet } from '../ui.js';
import { nth, secsOf } from './moments.js';
import { raceBoard, stretchBoard } from './rides.js';
import { app, safety } from '../main.js';
import { ask } from '../words.js';

// The graphs and the tables of the team (team.js), fetched with the coach's screen or the group's overview: the home page goes without.
let team = null;
const withTeam = then => (team ? then() : import('./team.js').then(m => { team = m; then(); }, e => console.warn('team:', e)));

// What the coach and the riders say with one tap, in each one's own
// language; the server knows them by name (phrases in room.go).
const PHRASES = {
  sprint: ['Sprint!', 'Sprint!', 'Sprint!', 'Sprint !'],
  push: ['Nog even doorzetten!', 'Hang in there!', 'Noch kurz durchhalten!', 'Encore un petit effort !'],
  easy: ['Rustig aan, herstel.', 'Easy now, recover.', 'Locker jetzt, erholen.', 'Doucement, on récupère.'],
  last: ['De laatste!', 'The last one!', 'Der Letzte!', 'Le dernier !'],
  drink: ['Even drinken.', 'Have a drink.', 'Zeit, etwas zu trinken.', 'Pense à boire.'],
  well: ['Goed gedaan, allemaal!', 'Well done, everyone!', 'Gut gemacht, alle zusammen!', 'Bravo à tous !'],
  nice: ['Lekker bezig!', 'Nice going!', 'Läuft super!', 'Super, ça roule !'],
  wait: ['Wacht even op me.', 'Wait for me a moment.', 'Wartet kurz auf mich.', 'Attendez-moi un instant.'],
  slow: ['Iets rustiger graag.', 'A little easier, please.', 'Etwas ruhiger, bitte.', 'Un peu plus doucement, s’il vous plaît.'],
  stop: ['Ik stop even.', 'I stop for a moment.', 'Ich halte kurz an.', 'Je m’arrête un instant.'],
  back: ['Ik ben er weer.', 'I am back.', 'Ich bin wieder da.', 'Je suis de retour.'],
};
const COACH = ['sprint', 'push', 'easy', 'last', 'drink', 'well'];
const RIDER = ['nice', 'wait', 'slow', 'stop', 'back'];
const words = m => (PHRASES[m.k] ? T(...PHRASES[m.k]) : m.text || '');
// A rider's own level on top of the coach's: +2%, −1%.
export const ownText = x => (Math.abs(x - 1) < 0.005 ? '±0%' : (x > 1 ? '+' : '−') + Math.round(Math.abs(x - 1) * 100) + '%');

// ---------- words ----------

// The coach's word: big over everything, long enough to read on the bike.
// A countdown counts down from the same moment on every screen.
let shoutEl = null;
let shoutTimer = 0;
let counting = []; // the sounds of a countdown, on the audio clock
// In an open sheet it goes in the sheet, as the note does; again when that closes.
const place = () => {
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  if (shoutEl.parentNode !== host) host.append(shoutEl);
};
export function shout(m) {
  shoutEl ||= h('div', { class: 'shout', role: 'status', 'aria-live': 'assertive' });
  place();
  quiet();
  const who = m.to ? T(`${m.name}, alleen aan jou`, `${m.name}, to you alone`, `${m.name}, nur an dich`, `${m.name}, à toi seul`) : m.name;
  const hide = () => { clearInterval(shoutTimer); shoutEl.classList.remove('show'); };
  shoutEl.classList.add('show');
  if (m.k !== 'count') {
    log(m);
    fill(shoutEl, h('small', {}, who), h('strong', {}, words(m)));
    if (m.from !== net.you) { cue('word'); say(words(m)); }
    const end = Date.now() + 8000;
    shoutTimer = setInterval(() => { place(); if (Date.now() > end) hide(); }, 250);
    return;
  }
  const end = m.at + m.n * 1000;
  counting = [3, 2, 1, 0].map(n => [n, (end - net.now()) / 1000 - n]).filter(x => x[1] > -0.3).map(([n, after]) => cue(n ? 'tick' : 'go', Math.max(0, after))).filter(Boolean);
  let was = null;
  const tick = () => {
    const left = Math.ceil((end - net.now()) / 1000);
    place();
    if (left === was) return;
    was = left;
    fill(shoutEl, h('small', {}, who), h('strong', { class: 'count-down' }, left > 0 ? String(left) : T('Nu!', 'Go!', 'Los!', 'Go !')));
    if (left < -2) hide();
  };
  tick();
  shoutTimer = setInterval(tick, 100);
}

// One countdown over another: the sounds of the first go.
function quiet() {
  clearInterval(shoutTimer);
  for (const c of counting) c.stop();
  counting = [];
}
// The ride over, its words go too.
export const hush = () => { quiet(); shoutEl?.classList.remove('show'); };

// What was said, the last few, for the messages sheet: the riders' own words
// and the coach's, to all or to one; those of this group only, not of one
// left before.
let chats = [];
let chatList = null;
const here = () => (chats = chats.filter(c => c.code === net.code));
function log(m) {
  here().push({ ...m, code: net.code });
  if (chats.length > 50) chats.shift();
  if (chatList) drawChats();
}
// How many of the riders' words came in since the list was last open: on its button.
export const unread = () => here().filter(c => c.fresh).length;
export function chatBtn(o) {
  const n = unread(), name = T('Berichten', 'Messages', 'Nachrichten', 'Messages');
  const b = btn(n ? T(`${name}, ${n} nieuw`, `${name}, ${n} new`, `${name}, ${n} neu`, `${name}, ${n} non lus`) : name, chatSheet, { ic: 'chat', ...o });
  if (n && o.bare) b.append(h('i', { class: 'fresh', 'aria-hidden': 'true' }, n > 9 ? '9+' : n));
  return b;
}
// unsay: of one I blocked.
export const unsay = id => { chats = chats.filter(c => c.from !== id); if (chatList) drawChats(); };
// The riders' own words: a note as well.
export function heard(m) {
  const mine = m.from === net.you, text = `${m.name}: ${words(m)}`;
  log({ ...m, fresh: !mine && !chatList });
  if (!mine && !chatList) note(text, { ms: 5000 + 60 * text.length }); // long enough to read on the bike
  app.refresh();
}
// Who said it, and to whom: of the coach's words; whom: the name of the one I wrote to.
const whose = c => (c.from === net.you ? T('Jij', 'You', 'Du', 'Toi') + (c.whom ? T(`, alleen aan ${c.whom}`, `, to ${c.whom} alone`,
  `, nur an ${c.whom}`, `, à ${c.whom} seulement`) : '')
  : c.name + (c.to ? T(', alleen aan jou', ', to you alone', ', nur an dich', ', à toi seul') : c.t === 'say' ? ' (coach)' : ''));
export const safetyBtn = (p, close) => btn(T('Blokkeren of melden', 'Block or report', 'Blockieren oder melden', 'Bloquer ou signaler'),
  () => { close(); safety(m => m.personSheet(p)); }, { cls: 'wide' });
const writer = c => (c.from === net.you ? h('b', {}, whose(c))
  : h('button', { type: 'button', class: 'who', onclick: () => safety(m => m.personSheet({ ...c, id: c.from })) }, whose(c)));
function drawChats() {
  fill(chatList, here().length ? chats.map(c => h('li', { class: c.from === net.you ? 'mine' : '' }, writer(c), ' ', words(c)))
    : h('li', { class: 'hint' }, T('Nog niemand zei iets.', 'Nobody said anything yet.', 'Noch hat niemand etwas gesagt.', 'Personne n’a encore rien dit.')));
  chatList.scrollTop = chatList.scrollHeight; // the newest is at the foot
}

export const cheered = m => {
  cue('thumb');
  note(T(`${m.name} steekt een duim naar je op!`, `${m.name} gives you a thumbs-up!`, `${m.name} zeigt dir einen Daumen hoch!`, `${m.name} te lève un pouce !`),
    { ms: 5000 });
};
export function cheer(x) {
  net.send({ t: 'cheer', id: x.id });
  note(T(`Duim omhoog voor ${x.name}.`, `Thumbs-up for ${x.name}.`, `Daumen hoch für ${x.name}.`, `Un pouce levé pour ${x.name}.`));
}

// A text of one's own: at most as long as the server keeps (maxText and maxChat in room.go).
function typed(label, send, most = 60) {
  const input = h('input', { class: 'text', maxlength: most, autocomplete: 'off', enterkeyhint: 'send', placeholder: T('Typ zelf iets', 'Type something',
    'Schreib selbst etwas', 'Écris quelque chose'), 'aria-label': label });
  return h('form', { class: 'say-form', onsubmit: e => { e.preventDefault(); const t = input.value.trim(); if (t) { send(t); input.value = ''; } } },
    input, h('button', { type: 'submit', class: 'btn go' }, T('Stuur', 'Send', 'Senden', 'Envoyer')));
}

// The coach's word, to everyone or to one rider (to): big on their screen.
export function saySheet(to = null) {
  sheet(to ? T(`Bericht aan ${to.name}`, `Message to ${to.name}`, `Nachricht an ${to.name}`, `Message à ${to.name}`) : T('Aan iedereen', 'To everyone',
    'An alle', 'À tous'), (_, close) => {
    const send = m => {
      net.send({ t: 'say', ...m, ...(to ? { to: to.id } : {}) });
      if (to) log({ ...m, from: net.you, whom: to.name }); // to one alone goes to that one's screen, not to mine
      close();
    };
    return [
      h('p', { class: 'hint' }, to ? T(`Groot op het scherm van ${to.name}, en alleen daar.`, `Big on ${to.name}’s screen, and only there.`,
        `Groß auf dem Bildschirm von ${to.name}, und nur dort.`, `En grand sur l’écran de ${to.name}, et seulement là.`)
        : T('Groot op ieders scherm, in ieders eigen taal.', 'Big on everyone’s screen, in their own language.',
          'Groß auf jedem Bildschirm, in der eigenen Sprache.', 'En grand sur tous les écrans, dans la langue de chacun.')),
      !to && [h('h3', {}, T('Aftellen', 'Count down', 'Countdown', 'Compte à rebours')), h('div', { class: 'row three' },
        [5, 10, 30].map(n => btn(`${n} s`, () => send({ k: 'count', n }), { 'aria-label': T(`Tel af van ${n} seconden`, `Count down ${n} seconds`,
          `Countdown von ${n} Sekunden`, `Compte à rebours de ${n} secondes`) })))],
      h('h3', {}, T('Met één tik', 'With one tap', 'Mit einem Tipp', 'D’une touche')),
      h('div', { class: 'phrases' }, COACH.map(k => btn(T(...PHRASES[k]), () => send({ k })))),
      typed(T('Je eigen bericht', 'Your own message', 'Deine eigene Nachricht', 'Ton propre message'), text => send({ text })),
    ];
  });
}

// The riders' own words to the room, before, during and after a ride; and what was said.
function chatSheet() {
  const d = sheet(T('Berichten', 'Messages', 'Nachrichten', 'Messages'), () => {
    chatList = h('ol', { class: 'chats', 'aria-live': 'polite', tabindex: 0 });
    for (const c of here()) c.fresh = false;
    const send = m => net.send({ t: 'chat', ...m });
    return [
      chatList,
      typed(T('Je eigen bericht', 'Your own message', 'Deine eigene Nachricht', 'Ton propre message'), text => send({ text }), 200),
      h('div', { class: 'phrases' }, RIDER.map(k => btn(T(...PHRASES[k]), () => send({ k })))),
      h('p', { class: 'hint' }, T('Voor iedereen die nu in de groep is. Het komt even bovenin beeld, en blijft hier staan zolang jullie samen zijn.',
        'For everyone who is in the group now. It shows at the top for a moment, and stays here while you are together.',
        'Für alle, die jetzt in der Gruppe sind. Es erscheint kurz oben und bleibt hier stehen, solange ihr zusammen seid.',
        'Pour tous ceux qui sont dans le groupe en ce moment. Il s’affiche un instant en haut, et reste ici tant que vous êtes ensemble.')),
    ];
  });
  drawChats();
  app.refresh(); // its button: all read
  d.addEventListener('close', () => { chatList = null; });
}

// A rider's picture large, in a sheet; a tap on it, or closing, and back.
// The sound stays where it is: this one is muted.
const large = (id, close) => {
  const src = call.video(id)?.srcObject;
  if (!src) return null;
  const v = h('video', { class: 'big-video' + (id === net.you ? ' self' : ''), autoplay: true, muted: true, playsinline: true, onclick: close });
  v.srcObject = src;
  v.play().catch(() => {});
  return v;
};
export function bigVideo(id, name) {
  if (call.video(id)) sheet(name, (_, close) => large(id, close));
}

// ---------- in the ride: one rider ----------

// What the share on a rider's tile means.
export const pctText = () => T('Het percentage is hoe hard iemand nu trapt, als deel van de eigen FTP: het vermogen dat je ongeveer een uur volhoudt. '
  + 'Gemiddeld over 3 seconden. 100% is zwaar, 60 tot 75% is rustig duurtempo. Zo zie je hoe hard iedereen werkt.',
'The percentage is how hard someone pedals now, as a share of their own FTP: the power you can hold for about an hour. '
  + 'Averaged over 3 seconds. 100% is hard, 60 to 75% an easy endurance pace. So you see how hard everyone works.',
'Der Prozentsatz zeigt, wie hart jemand gerade tritt, als Anteil der eigenen FTP: der Leistung, die man etwa eine Stunde lang hält. Gemittelt über 3 Sekunden. 100% '
  + 'ist hart, 60 bis 75% ist ruhiges Ausdauertempo. So siehst du, wie hart alle arbeiten.',
'Le pourcentage indique l’effort de chacun, par rapport à sa propre FTP : la puissance qu’on peut tenir environ une heure. Moyenne sur 3 secondes. 100% c’est dur, '
  + '60 à 75% une allure d’endurance tranquille. Tu vois ainsi l’effort de chacun.');

// What anyone can do about another rider in the ride: the picture large (a
// tap on it and back), a thumbs-up, what the share on the tile means, who
// leads; who leads, a word to them alone.
export function riderBits(s, x, close) {
  const r = s.room;
  return [
    large(x.id, close),
    x.bot ? h('p', {}, T('Een computerrijder, geen echt mens.', 'A computer rider, not a real person.',
      'Ein Computerfahrer, kein echter Mensch.', 'Un cycliste virtuel, pas une vraie personne.')) : x.id !== s.you && h('div', { class: 'row' },
      !x.watch && !x.blocked && btn(T('Duim omhoog', 'Thumbs-up', 'Daumen hoch', 'Pouce levé'), () => { cheer(x); close(); }, { ic: 'thumb', cls: 'go grow' }),
      s.leads && btn(T(`Bericht aan ${x.name}`, `Message to ${x.name}`, `Nachricht an ${x.name}`, `Message à ${x.name}`),
        () => { close(); saySheet(x); }, { ic: 'chat', cls: 'grow' })),
    // What is on this tile: on a route the gap; else the word in the list of words.
    !x.watch && h('p', { class: 'hint' }, s.workout ? [pctText(), ask('pct', T(`Op de tegel van ${x.name}: de watts, het % van de eigen FTP en de hartslag.`,
      `On ${x.name}’s tile: the watts, the % of their own FTP and the heart rate.`,
      `Auf der Kachel von ${x.name}: die Watt, der Anteil der eigenen FTP in % und der Puls.`,
      `Sur la vignette de ${x.name} : les watts, le % de sa propre FTP et la fréquence cardiaque.`))]
      : s.watching ? T(`Op de tegel: de plaats van ${x.name}, en hoe ver achter wie voorop rijdt; wie binnen is, de tijd.`,
        `On the tile: ${x.name}’s place, and how far behind who is in front; of who is in, the time.`,
        `Auf der Kachel: der Platz von ${x.name} und der Rückstand auf die Spitze; bei wem im Ziel ist, die Zeit.`,
        `Sur la vignette : la place de ${x.name}, et son retard sur la tête ; le temps de ceux qui sont arrivés.`)
      : T(`Op de tegel: hoe ver ${x.name} voor je rijdt (pijl omhoog) of achter je (pijl omlaag), in seconden; binnen een seconde in meters. Op je eigen tegel staat je plaats.`,
        `On the tile: how far ${x.name} rides ahead of you (arrow up) or behind you (arrow down), in seconds; within a second in metres. Your own tile has your place.`,
        `Auf der Kachel: wie weit ${x.name} vor dir fährt (Pfeil nach oben) oder hinter dir (Pfeil nach unten), in Sekunden; innerhalb einer Sekunde in Metern. Auf `
          + 'deiner eigenen Kachel steht dein Platz.',
        `Sur la vignette : l’avance de ${x.name} sur toi (flèche vers le haut) ou son retard (flèche vers le bas), en secondes ; à moins d’une seconde, en mètres. `
          + 'Ta propre vignette donne ta place.')),
    r && leaderOf(r) === x.id && btn(T(`${x.name} leidt de training: wat kan de coach?`, `${x.name} leads the workout: what can the coach do?`,
      `${x.name} leitet das Training: Was kann der Coach?`, `${x.name} dirige l’entraînement : que peut faire le coach ?`),
      () => { close(); leadSheet(r); }, { cls: 'wide' }),
  ];
}
// Of one who rides with me, all of their ride so far, for who leads: the graph and the numbers; kept up while the sheet is open (live).
export function riderPast(s, x, live) {
  if (!team || !s.leads || !s.team?.ridden(x.id).length) return null;
  const past = team.study(s.team), graph = team.graphs(past, { hue: s.hues }), numbers = team.facts(y => past.numbers(y.id, y));
  const draw = () => { const y = s.room?.riders.find(r => r.id === x.id) || x; graph.update([y]); numbers.update(y); };
  draw();
  live(draw);
  return h('div', { class: 'tm-one' }, graph.el, numbers.el);
}

// ---------- the coach's screen ----------

// How far the finish is, from m metres before it.
export const toGo = m => { const x = m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : fmt.km(m, 1) + ' km'; return T(`finish over ${x}`, `finish in ${x}`,
  `Ziel in ${x}`, `arrivée dans ${x}`); };

// Each rider in a row, with numbers big enough to read from the bike: the
// watts and the share of the FTP over 3 s, their own target and whether
// they are on it, in colour and in a word (without a workout their place, the
// gap to who is in front, and their time at the finish), the cadence, the
// heart rate and its share of their maximum (of who gave none, in beats
// only), and their level. A face: the picture large; a row: the rider's level and a word to
// them (open). In a workout − and + for that level are in the row, where there is room. Under the numbers the last five minutes,
// what is left and what changed. Beside this view three more of the whole ride (team.js): the graphs, the numbers and the intervals.
// road: back to the road. tools: the goals, ERG, the settings and stop, top right as on the road, filled by the ride screen.
let view = 'now';
let last = null; // the ride as this device kept it, for after it: {code, ride, team, w, reps}
export function coachBoard(s, { open, road, harder }) {
  last = { code: net.code, ride: s.rideNo, team: s.team, w: s.workout, reps: s.reps };
  const mean = new Mean();
  const head = h('div', { class: 'cb-head' });
  const tools = h('span', { class: 'cb-tools' });
  // How many on target, too low, too high; with a ? for what on target is.
  const tallyText = new Text();
  const tally = h('p', { class: 'cb-tally beside', 'aria-live': 'off' }, h('span', {}, tallyText), ask('aim'));
  const list = h('div', { class: 'cb-rows', role: 'list' }), views = h('div', { class: 'cb-views' }), more = h('div', { class: 'cb-more' });
  const el = h('section', { class: 'cboard', 'aria-label': T('Coachscherm', 'Coach screen', 'Coach-Bildschirm', 'Écran du coach') }, head, tally, views, list, more);
  // The views; now(): the interval that runs, from 0, or -1.
  let three = null;
  const now = () => { const a = s.target().at, i = a && !a.done && intervalOf(s.workout, a.i, s.reps); return i?.on ? i.n - 1 : -1; };
  let second = -1; // of the ride, for which what the team's graphs and numbers are was last drawn
  const show = k => {
    const { all, made } = three;
    view = all.some(([v]) => v === k) ? k : 'now';
    fill(views, choice(T('Wat je ziet', 'What you see', 'Was du siehst', 'Ce que tu vois'), all, view, show));
    list.hidden = view !== 'now';
    fill(more, view !== 'now' && made(view).el);
    second = -1;
    update();
  };
  let shape = '';
  let cells = new Map();
  const way = j => icon(j.state === 'good' ? 'check' : j.way > 0 ? 'up' : 'down');

  function build(riders) {
    fill(head, h('h2', {}, T('De groep', 'The group', 'Die Gruppe', 'Le groupe')),
      h('div', { class: 'cb-acts' },
        btn(T('Aan iedereen', 'To everyone', 'An alle', 'À tous'), () => saySheet(), { ic: 'chat', cls: 'go' }),
        chatBtn({ ic: '' }),
        call.supported() && (call.in
          ? [btn(call.mic ? T('Microfoon uit', 'Microphone off', 'Mikrofon aus', 'Couper le micro') : T('Microfoon aan', 'Microphone on',
            'Mikrofon an', 'Activer le micro'), () => call.toggle('mic'),
            { ic: call.mic ? 'mic' : 'micOff', bare: true, disabled: call.busy, cls: call.mic ? '' : 'off' }),
          btn(call.cam ? T('Camera uit', 'Camera off', 'Kamera aus', 'Couper la caméra') : T('Camera aan', 'Camera on', 'Kamera an', 'Activer la caméra'),
            () => call.toggle('cam'),
            { ic: call.cam ? 'cam' : 'camOff', bare: true, disabled: call.busy, cls: call.cam ? '' : 'off' }),
          call.up > 0 && btn(T('Vergelijk de veiligheidscode', 'Compare the safety code', 'Sicherheitscode vergleichen', 'Comparer le code de sécurité'),
            codesSheet, { ic: 'check', bare: true })]
          : btn(T('Bel mee', 'Join call', 'Mitreden', 'Rejoindre l’appel'), () => call.join(), { ic: 'cam' })),
        tools, btn(s.watching ? T('De weg', 'The road', 'Die Straße', 'La route') : T('Rijscherm', 'Ride screen', 'Fahrbildschirm', 'Écran de sortie'),
          road, { ic: 'back' })));
    cells = new Map();
    fill(list, riders.length ? riders.map(x => {
      const v = call.video(x.id);
      const c = {};
      const num = (k, unit) => h('span', { class: 'cb-num cb-' + k }, (c[k] = h('b', {}, '–')), (c[k + 'u'] = h('small', {}, unit)));
      const shot = h('span', { class: 'shot' }, v || h('i', { class: 'jersey', 'aria-hidden': 'true' }, ([...(x.name || '').trim()][0] || '?').toUpperCase()));
      v?.play().catch(() => {});
      cells.set(x.id, c);
      return h('div', { class: 'cb-row', role: 'listitem', 'data-id': x.id, style: { '--c': s.hues.get(x.id), '--on': inkOn(s.hues.get(x.id)) } },
        v ? h('button', { type: 'button', class: 'cb-face', 'aria-label': T(`Beeld van ${x.name} groot`, `${x.name}’s picture large`,
          `Bild von ${x.name} groß`, `Image de ${x.name} en grand`),
          onclick: () => bigVideo(x.id, x.name) }, shot) : h('span', { class: 'cb-face' }, shot),
        h('button', { type: 'button', class: 'cb-main', onclick: () => open(x) },
          h('span', { class: 'cb-name' }, h('b', {}, x.id === s.you ? T('Jij', 'You', 'Du', 'Toi') : x.name), (c.level = h('small', {}))),
          (c.state = h('span', { class: 'cb-state' })),
          num('w', 'W'), num('pct', '% FTP'), num('rpm', 'rpm'), num('hr', T('hartslag', 'heart rate', 'Puls', 'FC')),
          h('span', { class: 'cb-past' }, c.trace = h('span', { class: 'cb-trace' }), c.past = h('small'))),
        s.workout && !s.test && h('div', { class: 'cb-level' }, [['plus', 1, T('zwaarder', 'harder', 'schwerer', 'plus dur')], ['minus', -1, T('lichter', 'easier',
          'leichter', 'plus facile')]]
          .map(([ic, by, word]) => btn(`${x.name}: ${word}`, () => harder(x.id, by), { ic, bare: true }))));
    }) : h('p', { class: 'hint' }, T('Nog niemand op de fiets.', 'Nobody on the bike yet.', 'Noch niemand auf dem Rad.', 'Personne encore sur le vélo.')));
  }

  function update() {
    const r = s.room;
    if (!r) return;
    const riders = r.riders.filter(x => !x.watch && !x.bot);
    const key = JSON.stringify([riders.map(x => [x.id, x.name, x.color, !!call.video(x.id)]), s.you, s.watching,
      call.supported() && [call.in, call.mic, call.cam, call.busy, call.up > 0]]);
    if (key !== shape) { shape = key; build(riders); }
    const c = s.clock;
    const t = s.target(); // the cadence is everyone's; a heart rate ceiling each one's own
    const on = !!s.workout && c.run && !!t.at && !t.at.done;
    // A step to ride free, or all out (an imported workout's): no target, so none on it.
    const free = on && loose(t.at.step) && (t.at.step.max ? T('alles wat je hebt', 'all you have', 'alles, was du hast', 'à fond') : T('vrij rijden', 'riding free',
      'frei fahren', 'allure libre'));
    const running = on && !free;
    const now = performance.now(), rode = s.team;
    // Each second; the graphs and tables of the whole ride every five, and as they are opened: of a long one they take work.
    const fresh = !!team && (second < 0 || rode.secs >= second + (view === 'now' ? 1 : 5));
    if (fresh) second = rode.secs;
    const n = { good: 0, low: 0, high: 0, away: 0, in: 0, on: 0 }, pcts = [], hearts = [];
    const road = s.wait > 0 ? null : s.field(true);
    for (const x of riders) {
      const e = cells.get(x.id);
      if (!e) continue;
      const v = x.id === s.you ? sensors.now() : null;
      const p = v ? { power: v.power || 0, cadence: v.cadence, hr: v.hr, aim: Math.round(t.watts), held: s.held } : s.others.find(o => o.id === x.id);
      const put = (k, text, j, unit) => {
        if (e[k].textContent !== text) e[k].textContent = text;
        if (unit && e[k + 'u'].textContent !== unit) e[k + 'u'].textContent = unit;
        const cls = 'cb-num cb-' + k + (j ? ' t-' + j.state : '');
        if (e[k].parentNode.className !== cls) e[k].parentNode.className = cls;
      };
      const adj = c.adj?.[x.id] || 1;
      const level = T('niveau ', 'level ', 'Niveau ', 'niveau ') + fmt.pct(adj) + (x.own ? T(', eigen ', ', own ', ', eigenes ', ', perso ') + ownText(x.own) : '');
      if (e.level.textContent !== level) e.level.textContent = level;
      // The word on the row, drawn anew only when what it says changes (k).
      const say = (k, j, ...kids) => {
        if (e.state.dataset.k === k) return;
        e.state.dataset.k = k;
        e.state.className = 'cb-state' + (j ? ' t-' + j.state : '');
        fill(e.state, ...kids);
      };
      const two = (word, ...small) => h('span', {}, h('b', {}, word), small.map(k => k && h('small', {}, k)));
      // On the road: the place, and the time of who is in, whom that says all of.
      const at = road?.by.get(x.id);
      if (at?.fin) { n.in++; say(`${at.place} ${at.fin}`, null, icon('flag'), two(nth(at.place), fmt.time(at.fin))); }
      if (fresh && view === 'now') {
        fill(e.trace, team.trace(team.study(rode), x));
        fill(e.past, team.changed(team.study(rode), x));
      }
      // Who rode and is not heard any more has not stopped pedalling: the connection is away, for how long.
      const silent = x.on && !at?.fin && rode.silent(x.id);
      if (!x.on || !p || silent) {
        if ((!x.on || silent) && !at?.fin) n.away++;
        for (const k of ['w', 'pct', 'rpm']) put(k, '–');
        put('hr', '–', null, T('hartslag', 'heart rate', 'Puls', 'FC'));
        const idle = silent ? T(`geen verbinding ${fmt.time(silent)}`, `no connection ${fmt.time(silent)}`, `keine Verbindung ${fmt.time(silent)}`,
          `pas de connexion ${fmt.time(silent)}`)
          : !x.on ? T('even weg', 'away', 'kurz weg', 'absent') : at ? T('rijdt niet', 'not riding', 'fährt nicht', 'ne roule pas')
          : T('nog niets', 'nothing yet', 'noch nichts', 'rien encore');
        if (!at?.fin) say(idle, null, h('span', { class: 'idle' }, idle));
        continue;
      }
      const w = mean.add(x.id, now, p.power);
      n.on++;
      if (w > 0) pcts.push(w / (x.ftp || 200));
      if (p.hr > 0 && x.maxhr > 0) hearts.push(p.hr / x.maxhr);
      put('w', String(Math.round(w)));
      put('pct', String(Math.round((100 * w) / (x.ftp || 200))));
      put('rpm', p.cadence > 0 ? String(Math.round(p.cadence)) : '–', t.rpm && p.cadence > 0 ? judge(p.cadence, t.rpm, 5) : null);
      const top = ceiling(c, t.at, x);
      put('hr', p.hr > 0 ? String(p.hr) : '–', top && p.hr > 0 ? judge(p.hr, top, 5, { ceiling: true }) : null,
        !(p.hr > 0) ? T('hartslag', 'heart rate', 'Puls', 'FC') : x.maxhr > 0 ? fmt.pct(p.hr / x.maxhr) + ' max' : 'bpm');
      if (road) {
        if (at?.fin) continue;
        const alone = road.by.size < 2, word = !at ? T('rijdt niet', 'not riding', 'fährt nicht', 'ne roule pas') : alone ? T('onderweg', 'on the way',
          'unterwegs', 'en route') : nth(at.place);
        const gap = !at ? '' : at.id !== road.from.id ? (at.secs < 1 ? `+${Math.round(at.m)} m` : `+${secsOf(at.secs)}`)
          : s.finish > 0 ? toGo(s.finish - at.d) : alone ? '' : T('voorop', 'in front', 'vorn', 'en tête');
        say(`${word} ${gap}`, null, two(word, gap));
        continue;
      }
      // On target, under or over it: a colour, an arrow and a word; and
      // whether the heart rate holds that target back, by a maximum the app
      // guessed where they gave none.
      const j = running && p.aim > 0 ? judge(w, p.aim, powerMargin(p.aim)) : null;
      const word = !j ? T('geen doel', 'no target', 'keine Vorgabe', 'pas de cible')
        : j.state === 'good' ? T('op doel', 'on target', 'auf Zielwert', 'dans la cible') : j.way > 0 ? T('te laag', 'too low', 'zu niedrig', 'trop bas')
        : T('te hoog', 'too high', 'zu hoch', 'trop haut');
      const held = running && p.held && T('lager door hartslag', 'lowered by heart rate', 'wegen Puls gesenkt', 'baissé par la fréquence cardiaque')
        + (top ? '' : T(', max geschat', ', max estimated', ', max. geschätzt', ', max. estimé'));
      say(JSON.stringify([word, j?.state, p.aim, held]), j, j && way(j), two(word, p.aim > 0 && T(`doel ${p.aim} W`, `target ${p.aim} W`,
        `Ziel ${p.aim} W`, `cible ${p.aim} W`), held));
      if (j) n[j.state === 'good' ? 'good' : j.way > 0 ? 'low' : 'high']++;
    }
    const line = [s.wait > 0 && !s.holds && T(`Start over ${Math.ceil(s.wait)} s`, `Starts in ${Math.ceil(s.wait)} s`,
      `Start in ${Math.ceil(s.wait)} s`, `Départ dans ${Math.ceil(s.wait)} s`),
      riders.length && T(`${n.on} op de fiets`, `${n.on} on the bike`, `${n.on} auf dem Rad`, `${n.on} sur le vélo`),
        free, running && T(`${n.good} op doel`, `${n.good} on target`, `${n.good} auf Zielwert`, `${n.good} dans la cible`),
      n.low && T(`${n.low} te laag`, `${n.low} too low`, `${n.low} zu niedrig`, `${n.low} trop bas`), n.high && T(`${n.high} te hoog`, `${n.high} too high`,
        `${n.high} zu hoch`, `${n.high} trop haut`),
      n.in && T(`${n.in} binnen`, `${n.in} in`, `${n.in} angekommen`, `${n.in} à l’arrivée`),
        n.away && T(`${n.away} even weg`, `${n.away} away`, `${n.away} kurz weg`, `${n.away} hors ligne`),
      // The group as one: how hard it works, and how high its hearts are.
      pcts.length > 1 && T(`gemiddeld ${fmt.pct(avg(pcts))} FTP`, `average ${fmt.pct(avg(pcts))} FTP`, `im Schnitt ${fmt.pct(avg(pcts))} FTP`,
        `en moyenne ${fmt.pct(avg(pcts))} FTP`),
      hearts.length > 1 && T(`hartslag ${fmt.pct(avg(hearts))} van max`, `heart rate ${fmt.pct(avg(hearts))} of max`, `Puls ${fmt.pct(avg(hearts))} vom Maximum`,
        `fréquence cardiaque ${fmt.pct(avg(hearts))} du max.`)].filter(Boolean).join(' · ');
    if (tallyText.data !== line) tallyText.data = line;
    if (fresh && view !== 'now') three.made(view).update(riders);
  }
  withTeam(() => {
    three = team.views({ ...last, team: team.study(last.team) }, ['now', T('Nu', 'Now', 'Jetzt', 'En direct')], { span: 300, hue: s.hues, open, now });
    show(view);
  });
  return { el, tools, update, reset: () => { shape = ''; } };
}

const avg = a => a.reduce((x, y) => x + y, 0) / a.length;

// A rider's heart rate ceiling: the coach's, else the step's, of their
// maximum or their threshold; 0, none to judge by, of one they did not give.
export function ceiling(c, at, x) {
  const own = c.hr || c.lt ? c : at && !at.done ? at.step : {};
  return own.hr ? Math.round(own.hr * x.maxhr) : own.lt ? Math.round(own.lt * (x.lthr || 0.9 * x.maxhr)) : 0;
}

// ---------- before and after the ride ----------

// How a ride goes together, one of three ways, chosen before the start
// (docs/physics.md, "Together"): on the FTP % level, everyone's speed from
// their share of their own FTP (the plan's even); kept together by a band,
// on real watts and kilos (together); or each on their own, as outside.
export const WAYS = ['even', 'together', 'off'];
export const wayOf = plan => (plan.together ? 'together' : plan.even ? 'even' : 'off');
export const withWay = (plan, way) => ({ ...plan, even: way === 'even', together: way === 'together' });
// A way's name, what it does, and the word that explains it (words.js).
// alone: with nobody along, not of the computer either, where the others go unsaid.
export const wayText = (way, alone = false) => (alone && way !== 'even' ? [T('Zoals buiten', 'As outside', 'Wie draußen', 'Comme dehors'),
  T('Je watt en je gewicht bepalen hoe hard je gaat.', 'Your watts and your weight set how fast you go.',
    'Deine Watt und dein Gewicht bestimmen, wie schnell du fährst.', 'Tes watts et ton poids déterminent ta vitesse.'), 'draft'] : {
  even: [T('FTP %-niveau', 'FTP % level', 'FTP-%-Niveau', 'Niveau en % de FTP'),
    T('Je snelheid volgt hoe hard je rijdt voor je eigen FTP: op 80% gaat iedereen even hard, sterk of niet.',
    'Your speed follows how hard you ride for your own FTP: at 80% everyone goes as fast, strong or not.',
    'Deine Geschwindigkeit folgt daraus, wie hart du für deine eigene FTP fährst: Bei 80% sind alle gleich schnell, stark oder nicht.',
    'Ta vitesse suit ton effort par rapport à ta propre FTP : à 80%, tout le monde va aussi vite, fort ou pas.'), 'even'],
  together: [T('Bij elkaar blijven', 'Keep together', 'Zusammenbleiben', 'Rester groupés'),
    T('Je gewicht telt, maar niemand raakt verder dan een paar meter van de rest: '
    + 'wie harder rijdt trekt de rest mee, wie achterop raakt wordt meegetrokken.',
  'Your weight counts, but nobody gets more than a few metres from the rest: who rides harder pulls the rest along, who falls behind is pulled along.',
  'Dein Gewicht zählt, aber niemand gerät weiter als ein paar Meter vom Rest weg: Wer härter fährt, zieht die anderen mit, wer zurückfällt, wird mitgezogen.',
  'Ton poids compte, mais personne ne s’éloigne de plus de quelques mètres des autres : qui roule plus fort tire les autres, qui décroche est tiré.'),
  'together'],
  off: [T('Ieder voor zich', 'Each on their own', 'Jeder für sich', 'Chacun pour soi'), T('Je gewicht telt, zoals buiten: blijf in het wiel, anders raak je achter.',
    'Your weight counts, as outside: stay on the wheel, or you fall behind.',
    'Dein Gewicht zählt, wie draußen: Bleib im Windschatten, sonst fällst du zurück.',
    'Ton poids compte, comme dehors : reste dans la roue, sinon tu décroches.'), 'draft'],
}[way]);
// A race on the FTP % level: its result marks a guessed FTP.
export const raceText = () => T('De uitslag zegt wiens FTP geschat is.', 'The result says whose FTP is estimated.',
  'Das Ergebnis sagt, wessen FTP geschätzt ist.', 'Le résultat indique qui a une FTP estimée.');

// The ride's way in a few words, for everyone at the start.
export function modeText(plan) {
  const [name, what] = wayText(wayOf(plan));
  return `${name}. ${what}` + (plan.even && plan.finish ? ' ' + raceText() : '');
}

// For everyone: who leads, and what the coach can do.
export function leadSheet(r) {
  sheet(T('Wie leidt de training?', 'Who leads the workout?', 'Wer leitet das Training?', 'Qui dirige l’entraînement ?'), () => {
    const name = id => r.riders.find(x => x.id === id)?.name || '?';
    const own = r.clock?.own || 0;
    return [
      h('p', {}, h('b', {}, r.follows ? T(`De coach van groep ${r.follows} leidt jullie groep en die van hen.`, `The coach of group ${r.follows} leads your group and theirs.`,
        `Der Coach von Gruppe ${r.follows} leitet eure Gruppe und die eigene.`, `Le coach du groupe ${r.follows} dirige votre groupe et le sien.`)
        : r.coach ? T(`${name(r.coach)} is de coach en leidt de training.`, `${name(r.coach)} is the coach and leads the workout.`,
          `${name(r.coach)} ist der Coach und leitet das Training.`, `${name(r.coach)} est le coach et dirige l’entraînement.`)
          : T(`${name(r.host)} leidt de training: er is geen coach, dus doet de host het.`, `${name(r.host)} leads the workout: there is no coach, so the host does.`,
            `${name(r.host)} leitet das Training: Es gibt keinen Coach, also macht es der Host.`,
            `${name(r.host)} dirige l’entraînement : il n’y a pas de coach, c’est donc l’hôte.`))),
      h('h3', {}, T('Wat de coach kan', 'What the coach can do', 'Was der Coach kann', 'Ce que le coach peut faire')),
      h('ul', { class: 'how' }, [
        T('De training pauzeren, en weer verder laten gaan.', 'Pause the workout, and let it go on.',
          'Das Training anhalten und weiterlaufen lassen.', 'Mettre l’entraînement en pause, et le reprendre.'),
        T('Alles zwaarder of lichter zetten, voor iedereen of voor één rijder.', 'Make it all harder or easier, for everyone or for one rider.',
          'Alles schwerer oder leichter machen, für alle oder für einen Fahrer.',
          'Tout rendre plus dur ou plus facile, pour tous ou pour un seul cycliste.'),
        T('Naar de volgende stap, of terug.', 'Go to the next step, or back.', 'Zum nächsten Schritt oder zurück.', 'Passer à l’étape suivante, ou revenir.'),
        T('Een trapfrequentie of een grens voor de hartslag zetten.', 'Set a cadence, or a limit for the heart rate.',
          'Eine Trittfrequenz oder eine Grenze für den Puls setzen.', 'Fixer une cadence, ou une limite de fréquence cardiaque.'),
        T('Een bericht of een aftelling groot op ieders scherm zetten.', 'Put a message or a countdown big on everyone’s screen.',
          'Eine Nachricht oder einen Countdown groß auf alle Bildschirme bringen.',
          'Afficher un message ou un compte à rebours en grand sur tous les écrans.'),
        T('De rit voor iedereen stoppen.', 'Stop the ride for everyone.', 'Die Fahrt für alle beenden.', 'Arrêter la sortie pour tous.'),
      ].map(x => h('li', {}, x))),
      h('p', {}, T('De coach ziet van iedereen het vermogen, de trapfrequentie, de hartslag en een schatting van wat er nog in de benen zit. '
        + 'De telefoons van de anderen krijgen die getallen ook binnen, '
        + 'maar laten van jou alleen zien hoeveel procent van je FTP je trapt, en je hartslag.',
      'The coach sees everyone’s power, cadence and heart rate, and an estimate of what is left in the legs. '
        + 'The others’ phones receive those numbers too, but show of you only what share of your FTP you pedal, '
        + 'and your heart rate.',
      'Der Coach sieht von allen Leistung, Trittfrequenz, Puls und eine Schätzung, was noch in den Beinen steckt. '
        + 'Die Handys der anderen bekommen die Werte auch, zeigen von dir aber nur, wie viel Prozent deiner FTP du '
        + 'trittst, und deinen Puls.',
      'Le coach voit la puissance, la cadence et la fréquence cardiaque de tous, et une estimation de ce qu’il reste dans les jambes. '
        + 'Les téléphones des autres reçoivent aussi ces valeurs, mais ne montrent de toi que ton % '
        + 'de FTP et ta fréquence cardiaque.')),
      own > 0 && h('p', {}, T(`In een training zet je je eigen niveau zelf iets hoger of lager, tot ${fmt.pct(own)} erbij of eraf. De coach ziet het.`,
        `In a workout you set your own level a little higher or lower yourself, up to ${fmt.pct(own)} either way. The coach sees it.`,
        `In einem Training stellst du dein eigenes Niveau selbst etwas höher oder niedriger, bis zu ${fmt.pct(own)} nach oben oder unten. Der Coach sieht es.`,
        `Dans un entraînement, tu règles toi-même ton niveau un peu plus haut ou plus bas, jusqu’à ${fmt.pct(own)} dans chaque sens. Le coach le voit.`)),
      h('p', { class: 'hint' }, T('Valt de coach weg, dan leidt de host tot de coach terug is. De host en de coach kunnen de rol ook doorgeven.',
        'If the coach drops out, the host leads until the coach is back. The host and the coach can also hand the role on.',
        'Fällt der Coach aus, leitet der Host, bis der Coach zurück ist. Host und Coach können die Rolle auch weitergeben.',
        'Si le coach disparaît, l’hôte dirige jusqu’à son retour. L’hôte et le coach peuvent aussi passer le relais.')),
    ];
  });
}

// Who leads now, and why, said to everyone when it changes; to the one
// who leads now, that the coach's tools are theirs.
let before = null;
export function leadNote(r) {
  const prev = before?.code === r.code ? before : null;
  before = r;
  const ch = leadChange(prev, r);
  if (!ch) return;
  const name = id => (r.riders.find(x => x.id === id) || prev.riders.find(x => x.id === id))?.name || '?';
  const [who, was] = [name(ch.who), name(ch.was)];
  const mine = ch.who === net.you;
  // Back myself, I see my tools again; what happened to my place says more.
  if (mine && ch.why === 'back') return;
  const tools = T(' Je hebt de knoppen van de coach.', ' You have the coach’s tools.', ' Du hast die Knöpfe des Coachs.', ' Tu as les commandes du coach.');
  note({
    back: T(`${who} is terug en leidt de training weer.`, `${who} is back and leads the workout again.`,
      `${who} ist zurück und leitet das Training wieder.`, `${who} est de retour et dirige de nouveau l’entraînement.`),
    away: (mine ? T(`${was} is even weg: jij leidt de training tot die terug is.`, `${was} is away: you lead the workout until they are back.`,
      `${was} ist kurz weg: Bis zur Rückkehr leitest du das Training.`,
      `${was} n’est plus là pour l’instant : tu diriges l’entraînement jusqu’à son retour.`) + tools
      : T(`${was} is even weg: ${who} leidt de training tot die terug is.`, `${was} is away: ${who} leads the workout until they are back.`,
        `${was} ist kurz weg: Bis zur Rückkehr leitet ${who} das Training.`,
        `${was} n’est plus là pour l’instant : ${who} dirige l’entraînement jusqu’à son retour.`)),
    left: (mine ? T(`${was} is weg: jij leidt nu de training.`, `${was} has gone: you lead the workout now.`,
      `${was} ist weg: Jetzt leitest du das Training.`, `${was} n’est plus là : c’est toi qui diriges maintenant l’entraînement.`) + tools
      : T(`${was} is weg: ${who} leidt nu de training.`, `${was} has gone: ${who} leads the workout now.`,
        `${was} ist weg: Jetzt leitet ${who} das Training.`, `${was} n’est plus là : ${who} dirige maintenant l’entraînement.`)),
    given: (mine ? T(`Jij leidt nu de training, in plaats van ${was}.`, `You lead the workout now, instead of ${was}.`,
      `Du leitest jetzt das Training, anstelle von ${was}.`, `Tu diriges maintenant l’entraînement, à la place de ${was}.`) + tools
      : T(`${who} leidt nu de training, in plaats van ${was}.`, `${who} leads the workout now, instead of ${was}.`,
        `${who} leitet jetzt das Training, anstelle von ${was}.`, `${who} dirige maintenant l’entraînement, à la place de ${was}.`)),
  }[ch.why], { ms: 8000 });
}

// The call is end-to-end only if nobody passed on other keys: the server
// does pass the descriptions. A code per rider, to compare aloud: in the
// lobby, on the bike and on the coach's screen, as pairs in a large group
// are made on the road too.
export async function codesSheet() {
  const codes = await call.codes();
  const name = id => net.room?.riders.find(r => r.id === id)?.name || '?';
  sheet(T('Veiligheidscode', 'Safety code', 'Sicherheitscode', 'Code de sécurité'), () => [
    h('p', {}, T('Vergelijk de code met die op het scherm van de ander, hardop of naast elkaar, alle zestien cijfers. '
      + 'Is hij gelijk, dan hoort en ziet niemand anders mee, ook de server niet. Is hij anders, hang dan op.',
    'Compare the code with the one on the other’s screen, aloud or side by side, all sixteen digits. '
      + 'If it is the same, nobody else hears or sees you, not even the server. If it differs, hang up.',
    'Vergleiche den Code mit dem auf dem Bildschirm der anderen Person, laut oder nebeneinander, alle sechzehn Ziffern. Ist er gleich, hört und sieht niemand sonst '
      + 'mit, auch der Server nicht. Ist er anders, leg auf.',
    'Compare le code avec celui sur l’écran de l’autre, à voix haute ou côte à côte, les seize chiffres. S’il est identique, personne d’autre ne vous entend ni ne '
      + 'vous voit, pas même le serveur. S’il diffère, raccroche.')),
    // Sixteen digits on two lines of two groups, read as one.
    codes.map(c => h('div', { class: 'field' }, h('b', {}, name(c.rider)),
      h('strong', { class: 'safety' }, h('span', {}, c.code.slice(0, 9)), ' ', h('span', {}, c.code.slice(10))))),
    !codes.length && h('p', { class: 'hint' }, T('Nog met niemand verbonden.', 'Not connected to anyone yet.',
      'Noch mit niemandem verbunden.', 'Connecté à personne pour l’instant.')),
    h('p', { class: 'hint' }, T('Met elke ander een eigen code. Na een nieuwe verbinding is hij anders.',
      'Each other rider has a code of their own. After a new connection it differs.',
      'Mit jedem anderen ein eigener Code. Nach einer neuen Verbindung ist er anders.',
      'Un code propre à chaque autre cycliste. Après une nouvelle connexion, il change.')),
  ]);
}

// The race as the room keeps it, everyone's times, for who watched it:
// they have no ride of their own to show the result with. Who is not in
// yet, by how far they got: also who stopped, whom the packs left out.
function roomRace(r) {
  const road = net.road(r.plan);
  const train = r.plan.mode === 'workout';
  const riders = [...r.riders, ...(r.done || [])].filter(x => !x.watch && !x.bot)
    .map(x => ({ id: x.id, name: x.name, color: x.color, est: !!x.est, times: x.times || {}, d: got(x.id) }));
  return { line: train ? 0 : raceLength(r.plan.finish, road), even: !!r.plan.even, segs: train || !road ? [] : segments(road), riders };
}

const withHeart = x => {
  const r = net.room?.riders.find(y => y.id === x.id);
  return { ...x, lthr: r?.lthr || Math.round(0.9 * (x.maxhr || 0)), beat: r?.beat || 0, pzones: r?.pzones, hzones: r?.hzones };
};

// After the ride: everyone's ride side by side, as each phone sent it (sum);
// the watts only for who leads. Shown as the numbers come in. watched: for
// who watched without a bike, the race's result too.
export function groupSheet(watched = false) {
  let seen = '', look = 'sum', mine = null; // mine: the views of the ride as this device kept it, for who led it
  let timer = 0;
  const now = () => JSON.stringify([net.room?.sums || [], watched && [...(net.room?.riders || []), ...(net.room?.done || [])].map(x => x.times)]);
  const d = sheet(T('De groep na de rit', 'The group after the ride', 'Die Gruppe nach der Fahrt', 'Le groupe après la sortie'), draw => {
    const r = net.room;
    const sums = r?.sums || [], hue = hues(r?.riders || []);
    const race = watched && r && roomRace(r);
    seen = now();
    clearInterval(timer);
    timer = setInterval(() => { if (!d.open) clearInterval(timer); else if (now() !== seen) draw(); }, 1000);
    const lead = !!r && leaderOf(r) === net.you;
    const kept = lead && team && last?.code === net.code && last.ride === r.ride && sums.some(x => last.team?.ridden(x.id).length) ? last : null;
    if (kept) mine ||= team.views({ ...kept, team: team.study(kept.team) }, ['sum', T('Samen', 'Overview', 'Überblick', 'Aperçu')], { hue, done: true });
    const shown = kept && mine.all.some(([k]) => k === look) ? look : 'sum';
    const save = () => csvFile(sums.map(withHeart), kept ? team.columns(team.study(kept.team), kept.reps) : []);
    // What of the heart a rider's numbers after the ride are without, of who is still here.
    if (shown !== 'sum') mine.made(shown).update(sums.map(withHeart));
    return [
      kept && h('div', { class: 'cb-views' }, choice(T('Wat je ziet', 'What you see', 'Was du siehst', 'Ce que tu vois'), mine.all, shown, k => { look = k; draw(); })),
      shown !== 'sum' && mine.made(shown).el,
      shown === 'sum' && race && [raceBoard(race), stretchBoard(race)],
      !sums.length && h('p', {}, T('Nog geen getallen: die komen zodra de rijders stoppen.', 'No numbers yet: they come as the riders stop.',
        'Noch keine Werte: Sie kommen, sobald die Fahrer aufhören.', 'Pas encore de chiffres : ils arrivent quand les cyclistes s’arrêtent.')),
      shown === 'sum' && sums.map(x => h('div', { class: 'gsum', style: { '--c': hue.get(x.id) || hexOf(x.color) } },
        h('b', {}, x.name + (x.id === net.you ? T(' (jij)', ' (you)', ' (du)', ' (toi)') : '')),
        h('div', { class: 'stats' },
          stat(fmt.time(x.secs), T('gereden', 'ridden', 'gefahren', 'de route')), stat(fmt.km(x.dist), T('km', 'km', 'km', 'km')),
          lead && stat(x.power + ' W', T('gemiddeld', 'average', 'Durchschnitt', 'en moyenne')), lead && stat(x.np + ' W',
            T('genormaliseerd', 'normalized', 'normalisiert', 'normalisée')),
          x.ftp > 0 && stat(fmt.pct(x.np / x.ftp), T('van de FTP', 'of the FTP', 'der FTP', 'de la FTP') + (x.est ? T(', geschat', ', estimated',
            ', geschätzt', ', estimée') : '')),
          x.hr > 0 && stat(x.hr, x.maxhr > 0 ? T(`hartslag, ${fmt.pct(x.hr / x.maxhr)} van max`, `heart rate, ${fmt.pct(x.hr / x.maxhr)} of max`,
            `Puls, ${fmt.pct(x.hr / x.maxhr)} vom Maximum`, `fréquence cardiaque, ${fmt.pct(x.hr / x.maxhr)} du max.`)
            : T('hartslag', 'heart rate', 'Puls', 'FC')),
          x.aimed > 0 && stat(fmt.pct(x.on / x.aimed), T(`op doel, ${fmt.time(x.on)}`, `on target, ${fmt.time(x.on)}`,
            `auf Zielwert, ${fmt.time(x.on)}`, `dans la cible, ${fmt.time(x.on)}`))),
        zoneBar(x.zones, ZONES.slice(1), T('Vermogenszones', 'Power zones', 'Leistungszonen', 'Zones de puissance')),
        x.hrzones.some(Boolean) && zoneBar(x.hrzones, ZONES.slice(1), T('Hartslagzones', 'Heart rate zones', 'Pulszonen', 'Zones de fréquence cardiaque')))),
      shown === 'sum' && sums.length > 0 && h('p', { class: 'hint' }, lead ? T('Alleen wie de training leidt, ziet de watts.', 'Only who leads the workout sees the watts.',
        'Nur wer das Training leitet, sieht die Watt.', 'Seul celui qui dirige l’entraînement voit les watts.')
        : T('De watts ziet alleen wie de training leidt.', 'Only who leads the workout sees the watts.',
          'Die Watt sieht nur, wer das Training leitet.', 'Seul celui qui dirige l’entraînement voit les watts.'), ask('aim',
        T('Per zone de tijd erin, van zone 1 (heel rustig) tot de hoogste. Op doel: binnen 5% (minstens 8 W) van het eigen doel, over 3 seconden.',
          'The time in each zone, from zone 1 (very easy) to the highest. On target: within 5% (at least 8 W) of one’s own target, over 3 seconds.',
          'Die Zeit in jeder Zone, von Zone 1 (sehr locker) bis zur höchsten. Auf Zielwert: innerhalb von 5% (mindestens 8 W) des eigenen Ziels, über 3 Sekunden.',
          'Le temps dans chaque zone, de la zone 1 (très facile) à la plus haute. Dans la cible : à 5% près (au moins 8 W) de sa propre cible, sur 3 secondes.'))),
      lead && sums.length > 0 && btn(T('Bewaar als bestand voor een spreadsheet', 'Save as a file for a spreadsheet',
        'Als Datei für eine Tabelle speichern', 'Enregistrer en fichier pour un tableur'), save, { ic: 'download', cls: 'wide' }),
    ];
  });
  d.addEventListener('close', () => clearInterval(timer));
}

const stat = (v, label) => h('div', { class: 'stat' }, h('strong', {}, String(v)), h('span', {}, label));

// The time in each zone: a bar to see, and the same in words.
function zoneBar(secs, colors, label) {
  const all = secs.reduce((a, b) => a + b, 0) || 1;
  const said = secs.map((x, i) => x > 0 && `Z${i + 1} ${fmt.time(x)}`).filter(Boolean).join(' · ');
  return h('div', { class: 'zones' },
    h('div', { class: 'zbar', 'aria-hidden': 'true' }, secs.map((x, i) => x > 0 && h('i', { style: { width: (100 * x) / all + '%', background: colors[i] } }))),
    h('small', {}, `${label}: ${said}`));
}

// The overview into a file for a spreadsheet, made here: nothing is sent.
function csvFile(sums, more) {
  const text = csv(sums, { name: T('Naam', 'Name', 'Name', 'Nom'), secs: T('Tijd (s)', 'Time (s)', 'Zeit (s)', 'Temps (s)'),
    km: 'km', power: T('Gemiddeld (W)', 'Average (W)', 'Durchschnitt (W)', 'Moyenne (W)'),
    np: T('Genormaliseerd (W)', 'Normalized (W)', 'Normalisiert (W)', 'Normalisée (W)'),
      ftp: 'FTP (W)', pct: '% FTP', hr: T('Hartslag', 'Heart rate', 'Puls', 'Fréquence cardiaque'), maxhr: T('Max. hartslag', 'Max. heart rate', 'Max. Puls', 'FC max.'),
    on: T('Op doel (s)', 'On target (s)', 'Auf Zielwert (s)', 'Dans la cible (s)'), aimed: T('Met doel (s)', 'With a target (s)',
      'Mit Ziel (s)', 'Avec une cible (s)'), zone: T('Zone (s)', 'Zone (s)', 'Zone (s)', 'Zone (s)'),
    hrzone: T('Hartslagzone (s)', 'Heart rate zone (s)', 'Pulszone (s)', 'Zone FC (s)') }, more);
  const day = new Date().toISOString().slice(0, 10);
  const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })), download: `indoor-tourist-${net.room?.club || net.code || 'groep'}-${day}.csv`,
    hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
