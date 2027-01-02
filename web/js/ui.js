// Small helpers for the screens: elements, icons, notes, sheets, numbers.
import { store } from './store.js';

// The languages of the app, each by its own name: the one chosen (home.js), or else the first
// of the browser's list (the device's, in the apps) that is one of these, or else English.
export const LANGS = { nl: 'Nederlands', en: 'English', de: 'Deutsch', fr: 'Français' };
const spoken = () => (navigator.languages || []).map(l => l.split('-')[0].toLowerCase()).find(l => Object.hasOwn(LANGS, l)) || 'en';
export const lang = () => store.get('lang') || spoken();
// Every text stands where it is used, in the order of LANGS; one that is not
// there in German or French is in English. French has a space before ! ? : ;
// and inside « », written as any other, which here becomes one no line breaks at.
export const T = (nl, en, de = en, fr = en) => {
  const l = lang();
  return l === 'nl' ? nl : l === 'de' ? de : l !== 'fr' ? en : typeof fr === 'string' ? fr.replace(/ (?=[!?:;»])|(?<=«) /g, '\u00a0') : fr;
};

// The names of the countries, by their code (ISO 3166-1 alpha-2).
export function landNames() {
  let names = null;
  try { names = new Intl.DisplayNames([lang()], { type: 'region' }); } catch { /* the codes, then */ }
  return code => { try { return names?.of(code) || code; } catch { return code; } };
}

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) { for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k); }
// Puts these in an element, in place of what was there. Who goes by keyboard
// stays where they were: on the button with the same words, the nearest to
// its place of more than one, or else on one of the same kind in its place.
export const fill = (el, ...kids) => {
  const had = document.activeElement, keyed = had && had !== el && el.contains(had) && had.matches('button:focus-visible');
  const buttons = () => [...el.querySelectorAll('button')], words = b => b.getAttribute('aria-label') || b.textContent;
  const place = keyed && buttons().indexOf(had);
  el.replaceChildren();
  add(el, kids);
  if (keyed) {
    const all = buttons(), far = b => Math.abs(all.indexOf(b) - place), same = all.filter(b => words(b) === words(had));
    const now = same.sort((a, b) => far(a) - far(b))[0] || all[place];
    if (same.length || now?.className === had.className) now.focus();
  }
  return el;
};

const PATHS = {
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
  micOff: 'M9 9v2a3 3 0 0 0 5 2M15 10V6a3 3 0 0 0-5.8-1M6 11a6 6 0 0 0 9 5.2M18 11a6 6 0 0 1-.6 2.6M12 17v4M4 4l16 16',
  cam: 'M4 7h10v10H4zM14 11l6-3v8l-6-3',
  camOff: 'M9 7h5v5m0 5H4V7h1M14 11l6-3v8l-3-1.5M4 4l16 16',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7',
  pause: 'M8 5v14M16 5v14', play: 'M8 5l11 7-11 7z', stop: 'M6 6h12v12H6z', next: 'M6 5l9 7-9 7zM18 5v14', skip: 'M3 6l8 6-8 6zM13 6l8 6-8 6z',
    prev: 'M21 6l-8 6 8 6zM11 6l-8 6 8 6z', undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4',
  up: 'M12 19V5M6 11l6-6 6 6', swap: 'M4 8h15l-4-4M20 16H5l4 4', tune: 'M4 7h9M17 7h3M15 4.5v5M4 17h3M11 17h9M9 14.5v5', down: 'M12 5v14M6 13l6 6 6-6',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', heart: 'M12 20S4 14.5 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 5.500-8 11-8 11z',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', flag: 'M6 21V4h11l-2 4 2 4H6',
  link: 'M9 15l6-6M8 11l-2 2a3.500 3.500 0 0 0 5 5l2-2M16 13l2-2a3.500 3.500 0 0 0-5-5l-2 2', check: 'M5 13l4 4L19 7', list: 'M5 6h14M5 12h14M5 18h14',
  edit: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3', bars: 'M5 19v-6M10 19V6M15 19v-9M20 19v-4',
  target: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', download: 'M12 4v11M8 11l4 4 4-4M5 20h14',
  ask: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.6 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.9-1.1 1.6v.4M12 17v.1',
  chat: 'M4 5h16v11H10l-5 4v-4H4z', thumb: 'M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 3 2l-1 4h6a2 2 0 0 1 2 2l-2 6a2 2 0 0 1-2 2H7',
  peak: 'M2 20L9 8l4 6 3-4 6 10z', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', lap: 'M19 12a7 7 0 1 1-2-5M19 3v5h-5', stones: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h4v6H4zM10 13h10v6H10z',
  rain: 'M7 14a4 4 0 0 1 .4-8 5 5 0 0 1 9.3 1.2A3.500 3.500 0 0 1 17 14zM8 17l-1 3M13 17l-1 3M18 17l-1 3',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  sort: 'M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4', open: 'M6 9l6 6 6-6',
  dice: 'M5 5h14v14H5zM9 9v.1M15 9v.1M12 12v.1M9 15v.1M15 15v.1',
  lotus: 'M12 2.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5.5 15.5L9 10h6l3.5 5.5M12 10v5M3 18.5c4-3.2 14-3.2 18 0-4 2.2-14 2.2-18 0z',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'icon');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path');
  p.setAttribute('d', PATHS[name]);
  s.append(p);
  return s;
}

// A button: text, an icon, or both. Without text the label is for screen readers.
export function btn(label, onclick, { ic, cls = '', bare = false, ...props } = {}) {
  return h('button', { type: 'button', class: 'btn ' + cls, onclick, ...(bare ? { 'aria-label': label, title: label } : {}), ...props },
    ic && icon(ic), !bare && h('span', {}, label));
}

// A file to keep: on an iPhone or iPad shared, to Files or an app; elsewhere
// downloaded. Refused at once is refused by the browser, not closed by you:
// then it is downloaded after all.
export async function saveFile(file) {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (apple && navigator.canShare?.({ files: [file] })) {
    const t0 = performance.now();
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError' && performance.now() - t0 >= 800) return; }
  }
  const a = h('a', { href: URL.createObjectURL(file), download: file.name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// A short message at the top; the newest replaces the last one.
let noteTimer = 0;
export function note(text, { ms = 3500, kind = '' } = {}) {
  const el = document.getElementById('note');
  clearTimeout(noteTimer);
  placeNote();
  el.className = 'note show ' + kind;
  el.textContent = text;
  noteTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// The message lies under the head of the screen or of the sheet on top,
// never over it: the title, and on the bike the others' tiles, the race and
// each button top right (their second row may hang below the tiles); again
// when either changes under it. A head that reaches past the middle of the
// screen it lies over, at the top. In the ride it is over the picture, not
// over the numbers beside it. In an open sheet it goes in the sheet: else the
// sheet hides it, and it is not read out.
export function placeNote() {
  const el = document.getElementById('note');
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  if (el.parentNode !== host) host.prepend(el);
  const head = host === document.body ? [...document.querySelectorAll('#app h1, #app .faces, #app .race, #app .tools > *')] : [host.querySelector('.sheet-head')];
  const end = Math.max(0, ...head.map(e => e?.getBoundingClientRect()).filter(r => r?.height && r.bottom > 0).map(r => r.bottom));
  el.style.top = end && end < innerHeight / 2 ? `${Math.round(end + 4)}px` : '';
  const view = host === document.body && document.querySelector('#app .ride:not(.boarded) > .view')?.getBoundingClientRect();
  Object.assign(el.style, view ? { left: `${Math.round(view.left + view.width / 2)}px`, maxWidth: `${Math.min(440, Math.round(view.width - 24))}px` } : { left: '', maxWidth: '' });
}

// A sheet over the screen; closes with its button, Escape or a tap beside it.
// ask: says whether it may close that way, when there is something to lose.
// live: a key of what it shows of the room; relive() draws it again when that
// changed, so that the next tap starts from the answer to the last, however
// slow the link.
export function sheet(title, build, { ask = () => true, live } = {}) {
  let down = null; // a drag that ends beside the sheet is not a tap there
  const leave = () => { if (ask()) d.close(); };
  const d = h('dialog', { class: 'sheet', 'aria-label': title, onpointerdown: e => { down = e.target; },
    onclick: e => { if (e.target === d && down === d) leave(); }, oncancel: e => { if (e.target === d && !ask()) e.preventDefault(); },
    onclose: () => { placeNote(); d.remove(); } });
  const body = h('div', { class: 'sheet-body' });
  const draw = () => fill(body, h('header', { class: 'sheet-head' }, h('h2', {}, title),
    btn(T('Sluiten', 'Close', 'Schließen', 'Fermer'), leave, { ic: 'close', bare: true, cls: 'quiet' })), build(draw, () => d.close()));
  draw();
  let was = live?.();
  d.relive = () => { const now = live?.(); if (now !== was) { was = now; draw(); } };
  d.append(body);
  document.body.append(d);
  d.showModal();
  return d;
}

export const relive = () => { for (const d of document.querySelectorAll('dialog[open]')) d.relive?.(); };

// − value +, for tired fingers. about: a tap on the value says what it is.
export function stepper(label, text, change, { small = false, name = '', about } = {}) {
  const out = h('output', {}, name && h('small', {}, name), text);
  return h('div', { class: 'stepper' + (small ? ' small' : ''), role: 'group', 'aria-label': label },
    btn(`${label}: ${T('minder', 'less', 'weniger', 'moins')}`, () => change(-1), { ic: 'minus', bare: true }),
    about ? h('button', { type: 'button', class: 'about', onclick: about, 'aria-label': `${label} ${text}: ${T('wat is dat?', 'what is that?',
      'Was ist das?', 'qu’est-ce que c’est ?')}` }, out) : out,
    btn(`${label}: ${T('meer', 'more', 'mehr', 'plus')}`, () => change(1), { ic: 'plus', bare: true }));
}

// One choice out of a few: [value, text], or [value, text, what it means],
// which puts them one under the other.
export function choice(label, options, value, pick) {
  return h('div', { class: 'choice' + (options.some(o => o[2]) ? ' rows' : ''), role: 'radiogroup', 'aria-label': label }, options.map(([v, text, sub]) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), onclick: () => pick(v) }, sub ? [h('b', {}, text), h('small', {}, sub)] : text)));
}

// The ? beside a name: what it is or does, in a sheet; 44 px to tap. What explains goes behind it, what says how things are now, or
// warns, stays in view. lines: texts, or one function that opens a sheet of its own (words.js).
export const info = (name, ...lines) => btn(T(`Uitleg: ${name}`, `Explained: ${name}`, `Erklärung: ${name}`, `Explication : ${name}`),
  typeof lines[0] === 'function' ? lines[0] : () => sheet(name, () => lines.filter(Boolean).map(l => h('p', {}, l))), { ic: 'ask', bare: true, cls: 'ask' });

// The name of a setting, with what it does behind a ?: a text, or a ? made elsewhere, on the line of the last word.
export const named = (label, what) => {
  const last = label.lastIndexOf(' ') + 1;
  return what ? h('b', {}, label.slice(0, last), h('span', { class: 'stay' }, label.slice(last), typeof what === 'string' ? info(label, what) : what)) : h('b', {}, label);
};

// A heading (h2 or h3) with the ? of what is under it beside it.
export const headed = (tag, name, about) => h('div', { class: 'headed' }, h(tag, {}, name), about);

// A switch, with its name (named) before it. The whole row is its target.
export const toggle = (label, what, on, set) => h('div', { class: 'toggle' }, named(label, what),
  h('button', { type: 'button', role: 'switch', 'aria-label': label, 'aria-checked': String(!!on), onclick: () => set(!on) }, h('i', {})));

// White or black, whichever reads on a colour: white when it reaches 4.5:1.
export function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5 ? '#fff' : '#000';
}
// The power zones' colours: variables of the look (app.css), for a style.
export const ZONES = ['', ...[1, 2, 3, 4, 5, 6, 7].map(z => `var(--z${z})`)];

// The colour of a slope, as on the signs of a climb: steeper is warmer, and darker, for who sees red and green alike.
const SLOPE = [[0.12, '#8a1f3c'], [0.08, '#d64532'], [0.05, '#f0883e'], [0.02, '#f2c94c'], [-0.02, '#b7d8a4'], [-Infinity, '#b9d8ea']];
export const slopeColour = g => SLOPE.find(([from]) => g >= from)[1];

const written = {}; // how a number is written, by the language and its decimals: made once, as that takes longer than writing one

// With its full stop, once: a short date may end in one of its own (1 janv.).
export const ended = text => text.replace(/\.?$/, '.');

export const fmt = {
  time(s) {
    s = Math.max(0, Math.round(s));
    const hh = Math.floor(s / 3600);
    const mm = Math.floor(s / 60) % 60;
    return (hh ? hh + ':' + String(mm).padStart(2, '0') : mm) + ':' + String(s % 60).padStart(2, '0');
  },
  // What rounds to nothing is 0, from below too: a flat road is no -0.0%.
  num(x, n = 0) {
    const k = lang() + n, as = (written[k] ||= new Intl.NumberFormat(lang(), { minimumFractionDigits: n, maximumFractionDigits: n }));
    return as.format(Math.abs(x) < 0.5 / 10 ** n ? 0 : x);
  },
  km: (m, n = 1) => fmt.num(m / 1000, n),
  pct: x => Math.round(x * 100) + '%',
  date: t => new Date(t).toLocaleDateString(lang(), { weekday: 'short', day: 'numeric', month: 'short' }),
  // The time of day on a 24-hour clock, in every language: 07:05, 19:45.
  clock: t => [t.getHours(), t.getMinutes()].map(n => String(n).padStart(2, '0')).join(':'),
};
