// The coach and the group: the coach's screen, the coach's word big on every
// screen, the riders' own small words and thumbs-up, a picture large, the
// group after the ride, and who leads now and why.
import { sensors } from '../ble/sensors.js';
import { call } from '../call.js';
import { Mean, csv, leadChange, leaderOf } from '../engine/group.js';
import { hexOf, hues } from '../engine/kit.js';
import { raceLength, segments } from '../engine/race.js';
import { judge, loose, powerMargin } from '../engine/workout.js';
import { got, net } from '../net.js';
import { cue, say } from '../sound.js';
import { T, ZONES, btn, fill, fmt, h, icon, inkOn, note, sheet } from '../ui.js';
import { nth, secsOf } from './moments.js';
import { raceBoard, stretchBoard } from './rides.js';
import { safety } from '../main.js';
import { ask } from '../words.js';

// What the coach and the riders say with one tap, in each one's own
// language; the server knows them by name (phrases in room.go).
const PHRASES = {
  sprint: ['Sprint!', 'Sprint!'],
  push: ['Nog even doorzetten!', 'Hang in there!'],
  easy: ['Rustig aan, herstel.', 'Easy now, recover.'],
  last: ['De laatste!', 'The last one!'],
  drink: ['Even drinken.', 'Have a drink.'],
  well: ['Goed gedaan, allemaal!', 'Well done, everyone!'],
  nice: ['Lekker bezig!', 'Nice going!'],
  wait: ['Wacht even op me.', 'Wait for me a moment.'],
  slow: ['Iets rustiger graag.', 'A little easier, please.'],
  stop: ['Ik stop even.', 'I stop for a moment.'],
  back: ['Ik ben er weer.', 'I am back.'],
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
  const who = m.to ? T(`${m.name}, alleen aan jou`, `${m.name}, to you alone`) : m.name;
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
    fill(shoutEl, h('small', {}, who), h('strong', { class: 'count-down' }, left > 0 ? String(left) : T('Nu!', 'Go!')));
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
  if (chats.length > 20) chats.shift();
  if (chatList) drawChats();
}
// unsay: of one I blocked.
export const unsay = id => { chats = chats.filter(c => c.from !== id); if (chatList) drawChats(); };
// The riders' own words: a note as well.
export function heard(m) {
  log(m);
  if (m.from !== net.you) note(`${m.name}: ${words(m)}`, { ms: 6000 });
}
// Who said it, and to whom: of the coach's words; whom: the name of the one I wrote to.
const whose = c => (c.from === net.you ? T('Jij', 'You') + (c.whom ? T(`, alleen aan ${c.whom}`, `, to ${c.whom} alone`) : '')
  : c.name + (c.to ? T(', alleen aan jou', ', to you alone') : c.t === 'say' ? ' (coach)' : ''));
export const safetyBtn = (p, close) => btn(T('Blokkeren of melden', 'Block or report'), () => { close(); safety(m => m.personSheet(p)); }, { cls: 'wide' });
const writer = c => (c.from === net.you ? h('b', {}, whose(c))
  : h('button', { type: 'button', class: 'who', onclick: () => safety(m => m.personSheet({ ...c, id: c.from })) }, whose(c)));
const drawChats = () => fill(chatList, here().length ? chats.slice(-8).map(c => h('li', {}, writer(c), ' ', words(c)))
  : h('li', { class: 'hint' }, T('Nog niemand zei iets.', 'Nobody said anything yet.')));

export const cheered = m => {
  cue('thumb');
  note(T(`${m.name} steekt een duim naar je op!`, `${m.name} gives you a thumbs-up!`), { ms: 5000 });
};
export function cheer(x) {
  net.send({ t: 'cheer', id: x.id });
  note(T(`Duim omhoog voor ${x.name}.`, `Thumbs-up for ${x.name}.`));
}

// A short text of one's own: at most 60 characters, as the server keeps.
function typed(label, send) {
  const input = h('input', { class: 'text', maxlength: 60, autocomplete: 'off', enterkeyhint: 'send', placeholder: T('Typ zelf iets', 'Type something'), 'aria-label': label });
  return h('form', { class: 'say-form', onsubmit: e => { e.preventDefault(); const t = input.value.trim(); if (t) { send(t); input.value = ''; } } },
    input, h('button', { type: 'submit', class: 'btn go' }, T('Stuur', 'Send')));
}

// The coach's word, to everyone or to one rider (to): big on their screen.
export function saySheet(to = null) {
  sheet(to ? T(`Bericht aan ${to.name}`, `Message to ${to.name}`) : T('Aan iedereen', 'To everyone'), (_, close) => {
    const send = m => {
      net.send({ t: 'say', ...m, ...(to ? { to: to.id } : {}) });
      if (to) log({ ...m, from: net.you, whom: to.name }); // to one alone goes to that one's screen, not to mine
      close();
    };
    return [
      h('p', { class: 'hint' }, to ? T(`Groot op het scherm van ${to.name}, en alleen daar.`, `Big on ${to.name}’s screen, and only there.`)
        : T('Groot op ieders scherm, in ieders eigen taal.', 'Big on everyone’s screen, in their own language.')),
      !to && [h('h3', {}, T('Aftellen', 'Count down')), h('div', { class: 'row three' },
        [5, 10, 30].map(n => btn(`${n} s`, () => send({ k: 'count', n }), { 'aria-label': T(`Tel af van ${n} seconden`, `Count down ${n} seconds`) })))],
      h('h3', {}, T('Met één tik', 'With one tap')),
      h('div', { class: 'phrases' }, COACH.map(k => btn(T(...PHRASES[k]), () => send({ k })))),
      typed(T('Je eigen bericht', 'Your own message'), text => send({ text })),
    ];
  });
}

// The riders' own words to the room, small; and what was said.
export function chatSheet() {
  const d = sheet(T('Berichten', 'Messages'), () => {
    chatList = h('ol', { class: 'chats', 'aria-live': 'polite' });
    drawChats();
    const send = m => net.send({ t: 'chat', ...m });
    return [
      chatList,
      h('div', { class: 'phrases' }, RIDER.map(k => btn(T(...PHRASES[k]), () => send({ k })))),
      typed(T('Je eigen bericht', 'Your own message'), text => send({ text })),
      h('p', { class: 'hint' }, T('Iedereen in de groep ziet het, even bovenin.', 'Everyone in the group sees it, a moment, at the top.')),
    ];
  });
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
  + 'Gemiddeld over 3 seconden. 100% is zwaar, 60 tot 75% is rustig duurtempo. Zo zie je hoe hard iedereen werkt, zonder de watts.',
'The percentage is how hard someone pedals now, as a share of their own FTP: the power you can hold for about an hour. '
  + 'Averaged over 3 seconds. 100% is hard, 60 to 75% an easy endurance pace. So you see how hard everyone works, without the watts.');

// What anyone can do about another rider in the ride: the picture large (a
// tap on it and back), a thumbs-up, what the share on the tile means, who
// leads; who leads, a word to them alone.
export function riderBits(s, x, close) {
  const r = s.room;
  return [
    large(x.id, close),
    x.bot ? h('p', {}, T('Een computerrijder, geen echt mens.', 'A computer rider, not a real person.')) : x.id !== s.you && h('div', { class: 'row' },
      !x.watch && !x.blocked && btn(T('Duim omhoog', 'Thumbs-up'), () => { cheer(x); close(); }, { ic: 'thumb', cls: 'go grow' }),
      s.leads && btn(T(`Bericht aan ${x.name}`, `Message to ${x.name}`), () => { close(); saySheet(x); }, { ic: 'chat', cls: 'grow' })),
    // What is on this tile: on a route the gap; else the word in the list of words.
    !x.watch && h('p', { class: 'hint' }, s.workout ? [pctText(), ask('pct', T(`Op de tegel van ${x.name}: de watts, het % van de eigen FTP en de hartslag.`,
      `On ${x.name}’s tile: the watts, the % of their own FTP and the heart rate.`))]
      : s.watching ? T(`Op de tegel: de plaats van ${x.name}, en hoe ver achter wie voorop rijdt; wie binnen is, de tijd.`,
        `On the tile: ${x.name}’s place, and how far behind who is in front; of who is in, the time.`)
      : T(`Op de tegel: hoe ver ${x.name} voor je rijdt (pijl omhoog) of achter je (pijl omlaag), in seconden; binnen een seconde in meters. Op je eigen tegel staat je plaats.`,
        `On the tile: how far ${x.name} rides ahead of you (arrow up) or behind you (arrow down), in seconds; within a second in metres. Your own tile has your place.`)),
    r && leaderOf(r) === x.id && btn(T(`${x.name} leidt de training: wat kan de coach?`, `${x.name} leads the workout: what can the coach do?`),
      () => { close(); leadSheet(r); }, { cls: 'wide' }),
    !s.solo && !x.bot && x.id !== s.you && safetyBtn(x, close),
  ];
}

// ---------- the coach's screen ----------

// How far the finish is, from m metres before it.
export const toGo = m => { const x = m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : fmt.km(m, 1) + ' km'; return T(`finish over ${x}`, `finish in ${x}`); };

// Each rider in a row, with numbers big enough to read from the bike: the
// watts and the share of the FTP over 3 s, their own target and whether
// they are on it, in colour and in a word (without a workout their place, the
// gap to who is in front, and their time at the finish), the cadence, the
// heart rate and its share of their maximum (of who gave none, in beats
// only), and their level. A face: the picture large; a row: the rider's level and a word to
// them (open). road: back to the road. tools: the goals, ERG, the settings and stop,
// top right as on the road, filled by the ride screen.
export function coachBoard(s, { open, road }) {
  const mean = new Mean();
  const head = h('div', { class: 'cb-head' });
  const tools = h('span', { class: 'cb-tools' });
  // How many on target, too low, too high; with a ? for what on target is.
  const tallyText = new Text();
  const tally = h('p', { class: 'cb-tally beside', 'aria-live': 'off' }, h('span', {}, tallyText), ask('aim'));
  const list = h('div', { class: 'cb-rows', role: 'list' });
  const el = h('section', { class: 'cboard', 'aria-label': T('Coachscherm', 'Coach screen') }, head, tally, list);
  let shape = '';
  let cells = new Map();
  const way = j => icon(j.state === 'good' ? 'check' : j.way > 0 ? 'up' : 'down');

  function build(riders) {
    fill(head, h('h2', {}, T('De groep', 'The group')),
      h('div', { class: 'cb-acts' },
        btn(T('Aan iedereen', 'To everyone'), () => saySheet(), { ic: 'chat', cls: 'go' }),
        btn(T('Berichten', 'Messages'), chatSheet),
        call.supported() && (call.in
          ? [btn(call.mic ? T('Microfoon uit', 'Microphone off') : T('Microfoon aan', 'Microphone on'), () => call.toggle('mic'),
            { ic: call.mic ? 'mic' : 'micOff', bare: true, disabled: call.busy, cls: call.mic ? '' : 'off' }),
          btn(call.cam ? T('Camera uit', 'Camera off') : T('Camera aan', 'Camera on'), () => call.toggle('cam'),
            { ic: call.cam ? 'cam' : 'camOff', bare: true, disabled: call.busy, cls: call.cam ? '' : 'off' }),
          call.up > 0 && btn(T('Vergelijk de veiligheidscode', 'Compare the safety code'), codesSheet, { ic: 'check', bare: true })]
          : btn(T('Bel mee', 'Join call'), () => call.join(), { ic: 'cam' })),
        tools, btn(s.watching ? T('De weg', 'The road') : T('Rijscherm', 'Ride screen'), road, { ic: 'back' })));
    cells = new Map();
    fill(list, riders.length ? riders.map(x => {
      const v = call.video(x.id);
      const c = {};
      const num = (k, unit) => h('span', { class: 'cb-num cb-' + k }, (c[k] = h('b', {}, '–')), (c[k + 'u'] = h('small', {}, unit)));
      const shot = h('span', { class: 'shot' }, v || h('i', { class: 'jersey', 'aria-hidden': 'true' }, ([...(x.name || '').trim()][0] || '?').toUpperCase()));
      v?.play().catch(() => {});
      cells.set(x.id, c);
      return h('div', { class: 'cb-row', role: 'listitem', 'data-id': x.id, style: { '--c': s.hues.get(x.id), '--on': inkOn(s.hues.get(x.id)) } },
        v ? h('button', { type: 'button', class: 'cb-face', 'aria-label': T(`Beeld van ${x.name} groot`, `${x.name}’s picture large`),
          onclick: () => bigVideo(x.id, x.name) }, shot) : h('span', { class: 'cb-face' }, shot),
        h('button', { type: 'button', class: 'cb-main', onclick: () => open(x) },
          h('span', { class: 'cb-name' }, h('b', {}, x.id === s.you ? T('Jij', 'You') : x.name), (c.level = h('small', {}))),
          (c.state = h('span', { class: 'cb-state' })),
          num('w', 'W'), num('pct', '% FTP'), num('rpm', 'rpm'), num('hr', T('hartslag', 'heart rate'))));
    }) : h('p', { class: 'hint' }, T('Nog niemand op de fiets.', 'Nobody on the bike yet.')));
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
    const free = on && loose(t.at.step) && (t.at.step.max ? T('alles wat je hebt', 'all you have') : T('vrij rijden', 'riding free'));
    const running = on && !free;
    const now = performance.now();
    const n = { good: 0, low: 0, high: 0, away: 0, in: 0 };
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
      const level = T('niveau ', 'level ') + fmt.pct(adj) + (x.own ? T(', eigen ', ', own ') + ownText(x.own) : '');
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
      if (!x.on || !p) {
        if (!x.on && !at?.fin) n.away++;
        for (const k of ['w', 'pct', 'rpm']) put(k, '–');
        put('hr', '–', null, T('hartslag', 'heart rate'));
        const idle = !x.on ? T('even weg', 'away') : at ? T('rijdt niet', 'not riding') : T('nog niets', 'nothing yet');
        if (!at?.fin) say(idle, null, h('span', { class: 'idle' }, idle));
        continue;
      }
      const w = mean.add(x.id, now, p.power);
      put('w', String(Math.round(w)));
      put('pct', String(Math.round((100 * w) / (x.ftp || 200))));
      put('rpm', p.cadence > 0 ? String(Math.round(p.cadence)) : '–', t.rpm && p.cadence > 0 ? judge(p.cadence, t.rpm, 5) : null);
      const top = ceiling(c, t.at, x);
      put('hr', p.hr > 0 ? String(p.hr) : '–', top && p.hr > 0 ? judge(p.hr, top, 5, { ceiling: true }) : null,
        !(p.hr > 0) ? T('hartslag', 'heart rate') : x.maxhr > 0 ? fmt.pct(p.hr / x.maxhr) + ' max' : 'bpm');
      if (road) {
        if (at?.fin) continue;
        const alone = road.by.size < 2, word = !at ? T('rijdt niet', 'not riding') : alone ? T('onderweg', 'on the way') : nth(at.place);
        const gap = !at ? '' : at.id !== road.from.id ? (at.secs < 1 ? `+${Math.round(at.m)} m` : `+${secsOf(at.secs)}`)
          : s.finish > 0 ? toGo(s.finish - at.d) : alone ? '' : T('voorop', 'in front');
        say(`${word} ${gap}`, null, two(word, gap));
        continue;
      }
      // On target, under or over it: a colour, an arrow and a word; and
      // whether the heart rate holds that target back, by a maximum the app
      // guessed where they gave none.
      const j = running && p.aim > 0 ? judge(w, p.aim, powerMargin(p.aim)) : null;
      const word = !j ? T('geen doel', 'no target') : j.state === 'good' ? T('op doel', 'on target') : j.way > 0 ? T('te laag', 'too low') : T('te hoog', 'too high');
      const held = running && p.held && T('lager door hartslag', 'lowered by heart rate') + (top ? '' : T(', max geschat', ', max estimated'));
      say(JSON.stringify([word, j?.state, p.aim, held]), j, j && way(j), two(word, p.aim > 0 && T(`doel ${p.aim} W`, `target ${p.aim} W`), held));
      if (j) n[j.state === 'good' ? 'good' : j.way > 0 ? 'low' : 'high']++;
    }
    const line = [s.wait > 0 && !s.holds && T(`Start over ${Math.ceil(s.wait)} s`, `Starts in ${Math.ceil(s.wait)} s`),
      riders.length && T(`${riders.length} op de fiets`, `${riders.length} on the bike`), free, running && T(`${n.good} op doel`, `${n.good} on target`),
      n.low && T(`${n.low} te laag`, `${n.low} too low`), n.high && T(`${n.high} te hoog`, `${n.high} too high`),
      n.in && T(`${n.in} binnen`, `${n.in} in`), n.away && T(`${n.away} even weg`, `${n.away} away`)].filter(Boolean).join(' · ');
    if (tallyText.data !== line) tallyText.data = line;
  }
  return { el, tools, update, reset: () => { shape = ''; } };
}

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
export const wayText = (way, alone = false) => (alone && way !== 'even' ? [T('Zoals buiten', 'As outside'),
  T('Je watt en je gewicht bepalen hoe hard je gaat.', 'Your watts and your weight set how fast you go.'), 'draft'] : {
  even: [T('FTP %-niveau', 'FTP % level'), T('Je snelheid volgt hoe hard je rijdt voor je eigen FTP: op 80% gaat iedereen even hard, sterk of niet.',
    'Your speed follows how hard you ride for your own FTP: at 80% everyone goes as fast, strong or not.'), 'even'],
  together: [T('Bij elkaar blijven', 'Keep together'), T('Je gewicht telt, maar niemand raakt verder dan een paar meter van de rest: '
    + 'wie harder rijdt trekt de rest mee, wie achterop raakt wordt meegetrokken.',
  'Your weight counts, but nobody gets more than a few metres from the rest: who rides harder pulls the rest along, who falls behind is pulled along.'),
  'together'],
  off: [T('Ieder voor zich', 'Each on their own'), T('Je gewicht telt, zoals buiten: blijf in het wiel, anders raak je achter.',
    'Your weight counts, as outside: stay on the wheel, or you fall behind.'), 'draft'],
}[way]);
// A race on the FTP % level: its result marks a guessed FTP.
export const raceText = () => T('De uitslag zegt wiens FTP geschat is.', 'The result says whose FTP is estimated.');

// The ride's way in a few words, for everyone at the start.
export function modeText(plan) {
  const [name, what] = wayText(wayOf(plan));
  return `${name}. ${what}` + (plan.even && plan.finish ? ' ' + raceText() : '');
}

// For everyone: who leads, and what the coach can do.
export function leadSheet(r) {
  sheet(T('Wie leidt de training?', 'Who leads the workout?'), () => {
    const name = id => r.riders.find(x => x.id === id)?.name || '?';
    const own = r.clock?.own || 0;
    return [
      h('p', {}, h('b', {}, r.follows ? T(`De coach van groep ${r.follows} leidt jullie groep en die van hen.`, `The coach of group ${r.follows} leads your group and theirs.`)
        : r.coach ? T(`${name(r.coach)} is de coach en leidt de training.`, `${name(r.coach)} is the coach and leads the workout.`)
          : T(`${name(r.host)} leidt de training: er is geen coach, dus doet de host het.`, `${name(r.host)} leads the workout: there is no coach, so the host does.`))),
      h('h3', {}, T('Wat de coach kan', 'What the coach can do')),
      h('ul', { class: 'how' }, [
        T('De training pauzeren, en weer verder laten gaan.', 'Pause the workout, and let it go on.'),
        T('Alles zwaarder of lichter zetten, voor iedereen of voor één rijder.', 'Make it all harder or easier, for everyone or for one rider.'),
        T('Naar de volgende stap, of terug.', 'Go to the next step, or back.'),
        T('Een trapfrequentie of een grens voor de hartslag zetten.', 'Set a cadence, or a limit for the heart rate.'),
        T('Een bericht of een aftelling groot op ieders scherm zetten.', 'Put a message or a countdown big on everyone’s screen.'),
        T('De rit voor iedereen stoppen.', 'Stop the ride for everyone.'),
      ].map(x => h('li', {}, x))),
      h('p', {}, T('De coach ziet van iedereen het vermogen, de trapfrequentie en de hartslag. De telefoons van de anderen krijgen die ook binnen, '
        + 'maar laten van jou alleen zien hoeveel procent van je FTP je trapt, en je hartslag.',
      'The coach sees everyone’s power, cadence and heart rate. The others’ phones receive them too, but show of you only what share of your FTP you pedal, '
        + 'and your heart rate.')),
      own > 0 && h('p', {}, T(`In een training zet je je eigen niveau zelf iets hoger of lager, tot ${fmt.pct(own)} erbij of eraf. De coach ziet het.`,
        `In a workout you set your own level a little higher or lower yourself, up to ${fmt.pct(own)} either way. The coach sees it.`)),
      h('p', { class: 'hint' }, T('Valt de coach weg, dan leidt de host tot de coach terug is. De host en de coach kunnen de rol ook doorgeven.',
        'If the coach drops out, the host leads until the coach is back. The host and the coach can also hand the role on.')),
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
  const tools = T(' Je hebt de knoppen van de coach.', ' You have the coach’s tools.');
  note({
    back: T(`${who} is terug en leidt de training weer.`, `${who} is back and leads the workout again.`),
    away: (mine ? T(`${was} is even weg: jij leidt de training tot die terug is.`, `${was} is away: you lead the workout until they are back.`) + tools
      : T(`${was} is even weg: ${who} leidt de training tot die terug is.`, `${was} is away: ${who} leads the workout until they are back.`)),
    left: (mine ? T(`${was} is weg: jij leidt nu de training.`, `${was} has gone: you lead the workout now.`) + tools
      : T(`${was} is weg: ${who} leidt nu de training.`, `${was} has gone: ${who} leads the workout now.`)),
    given: (mine ? T(`Jij leidt nu de training, in plaats van ${was}.`, `You lead the workout now, instead of ${was}.`) + tools
      : T(`${who} leidt nu de training, in plaats van ${was}.`, `${who} leads the workout now, instead of ${was}.`)),
  }[ch.why], { ms: 8000 });
}

// The call is end-to-end only if nobody passed on other keys: the server
// does pass the descriptions. A code per rider, to compare aloud: in the
// lobby, on the bike and on the coach's screen, as pairs in a large group
// are made on the road too.
export async function codesSheet() {
  const codes = await call.codes();
  const name = id => net.room?.riders.find(r => r.id === id)?.name || '?';
  sheet(T('Veiligheidscode', 'Safety code'), () => [
    h('p', {}, T('Vergelijk de code met die op het scherm van de ander, hardop of naast elkaar, alle zestien cijfers. '
      + 'Is hij gelijk, dan hoort en ziet niemand anders mee, ook de server niet. Is hij anders, hang dan op.',
    'Compare the code with the one on the other’s screen, aloud or side by side, all sixteen digits. '
      + 'If it is the same, nobody else hears or sees you, not even the server. If it differs, hang up.')),
    // Sixteen digits on two lines of two groups, read as one.
    codes.map(c => h('div', { class: 'field' }, h('b', {}, name(c.rider)),
      h('strong', { class: 'safety' }, h('span', {}, c.code.slice(0, 9)), ' ', h('span', {}, c.code.slice(10))))),
    !codes.length && h('p', { class: 'hint' }, T('Nog met niemand verbonden.', 'Not connected to anyone yet.')),
    h('p', { class: 'hint' }, T('Met elke ander een eigen code. Na een nieuwe verbinding is hij anders.',
      'Each other rider has a code of their own. After a new connection it differs.')),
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

// After the ride: everyone's ride side by side, as each phone sent it (sum);
// the watts only for who leads. Shown as the numbers come in. watched: for
// who watched without a bike, the race's result too.
export function groupSheet(watched = false) {
  let seen = '';
  let timer = 0;
  const now = () => JSON.stringify([net.room?.sums || [], watched && [...(net.room?.riders || []), ...(net.room?.done || [])].map(x => x.times)]);
  const d = sheet(T('De groep na de rit', 'The group after the ride'), draw => {
    const r = net.room;
    const sums = r?.sums || [], hue = hues(r?.riders || []);
    const race = watched && r && roomRace(r);
    seen = now();
    clearInterval(timer);
    timer = setInterval(() => { if (!d.open) clearInterval(timer); else if (now() !== seen) draw(); }, 1000);
    const lead = !!r && leaderOf(r) === net.you;
    return [
      race && [raceBoard(race), stretchBoard(race)],
      !sums.length && h('p', {}, T('Nog geen getallen: die komen zodra de rijders stoppen.', 'No numbers yet: they come as the riders stop.')),
      sums.map(x => h('div', { class: 'gsum', style: { '--c': hue.get(x.id) || hexOf(x.color) } },
        h('b', {}, x.name + (x.id === net.you ? T(' (jij)', ' (you)') : '')),
        h('div', { class: 'stats' },
          stat(fmt.time(x.secs), T('gereden', 'ridden')), stat(fmt.km(x.dist), T('km', 'km')),
          lead && stat(x.power + ' W', T('gemiddeld', 'average')), lead && stat(x.np + ' W', T('genormaliseerd', 'normalized')),
          x.ftp > 0 && stat(fmt.pct(x.np / x.ftp), T('van de FTP', 'of the FTP') + (x.est ? T(', geschat', ', estimated') : '')),
          x.hr > 0 && stat(x.hr, x.maxhr > 0 ? T(`hartslag, ${fmt.pct(x.hr / x.maxhr)} van max`, `heart rate, ${fmt.pct(x.hr / x.maxhr)} of max`)
            : T('hartslag', 'heart rate')),
          x.aimed > 0 && stat(fmt.pct(x.on / x.aimed), T(`op doel, ${fmt.time(x.on)}`, `on target, ${fmt.time(x.on)}`))),
        zoneBar(x.zones, ZONES.slice(1), T('Vermogenszones', 'Power zones')),
        x.hrzones.some(Boolean) && zoneBar(x.hrzones, ZONES.slice(1), T('Hartslagzones', 'Heart rate zones')))),
      sums.length > 0 && h('p', { class: 'hint' }, lead ? T('Alleen wie de training leidt, ziet de watts.', 'Only who leads the workout sees the watts.')
        : T('De watts ziet alleen wie de training leidt.', 'Only who leads the workout sees the watts.'), ask('aim',
        T('Per zone de tijd erin, van zone 1 (heel rustig) tot de hoogste. Op doel: binnen 5% (minstens 8 W) van het eigen doel, over 3 seconden.',
          'The time in each zone, from zone 1 (very easy) to the highest. On target: within 5% (at least 8 W) of one’s own target, over 3 seconds.'))),
      lead && sums.length > 0 && btn(T('Bewaar als bestand voor een spreadsheet', 'Save as a file for a spreadsheet'), () => save(sums), { ic: 'download', cls: 'wide' }),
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
function save(sums) {
  const text = csv(sums, { name: T('Naam', 'Name'), secs: T('Tijd (s)', 'Time (s)'), km: 'km', power: T('Gemiddeld (W)', 'Average (W)'),
    np: T('Genormaliseerd (W)', 'Normalized (W)'), ftp: 'FTP (W)', pct: '% FTP', hr: T('Hartslag', 'Heart rate'), maxhr: T('Max. hartslag', 'Max. heart rate'),
    on: T('Op doel (s)', 'On target (s)'), aimed: T('Met doel (s)', 'With a target (s)'), zone: T('Zone (s)', 'Zone (s)'),
    hrzone: T('Hartslagzone (s)', 'Heart rate zone (s)') });
  const day = new Date().toISOString().slice(0, 10);
  const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })), download: `waaier-${net.room?.club || net.code || 'groep'}-${day}.csv`,
    hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
