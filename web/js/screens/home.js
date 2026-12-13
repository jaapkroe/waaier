// Home: a signpost on the cycle path.
import { sensors } from '../ble/sensors.js';
import { saveUnfinished, unfinished } from '../main.js';
import { me, store } from '../store.js';
import { JERSEYS, T, THEMES, btn, fill, fmt, h, icon, sheet, theme } from '../ui.js';
import { World } from '../view/world.js';
import { soloSheet, workoutSheet } from './lobby.js';

export function home(app) {
  const canvas = h('canvas', { class: 'scene', 'aria-hidden': 'true' });
  const foot = h('div', { class: 'home-foot' });
  const sign = (text, sub, fn, cls = '') => h('button', { type: 'button', class: 'sign ' + cls, onclick: fn }, h('b', {}, text), h('small', {}, sub));
  const el = h('section', { class: 'home' }, canvas,
    h('header', { class: 'home-head' }, h('h1', {}, mark(), 'Waaier'), h('div', { class: 'me-slot' })),
    h('nav', { class: 'post', 'aria-label': 'Menu' },
      sign(T('Samen rijden', 'Ride together'), T('Begin een groep en deel de code', 'Start a group and share the code'), () => app.open(''), 'go'),
      sign(T('Meedoen', 'Join in'), T('Met de code van je groep', 'With your group’s code'), () => joinSheet(app), 'left'),
      sign(T('Alleen rijden', 'Ride alone'), T('Training of route, ook met rijmaatjes', 'Workout or route, with company if you like'), () => soloSheet(app))),
    foot);

  const refresh = () => {
    fill(el.querySelector('.me-slot'), h('button', { type: 'button', class: 'me-btn', onclick: app.me },
      h('i', { class: 'jersey', style: { '--c': JERSEYS[me.color] } }), h('span', {}, me.name || T('Instellingen', 'Settings'))));
    const left = unfinished();
    const t = sensors.slots.trainer;
    fill(foot,
      left && h('div', { class: 'board alert' }, h('p', {}, T(`Er staat nog een rit van ${fmt.time(left.rec.samples.length)} open.`, `There is an unfinished ride of ${fmt.time(left.rec.samples.length)}.`)),
        h('div', { class: 'row' }, btn(T('Bewaren', 'Save'), () => saveUnfinished(left), { cls: 'go' }), btn(T('Weggooien', 'Discard'), () => { store.set('live', undefined); refresh(); }))),
      h('div', { class: 'first' },
        h('button', { type: 'button', class: 'board line', onclick: app.sensors }, h('i', { class: 'lamp ' + (t?.state || (sensors.demo ? 'on' : '')) }),
          h('span', {}, t ? t.name : sensors.demo ? T('Proeftrainer', 'Demo trainer') : T('Trainer verbinden', 'Connect your trainer'))),
        look()),
      h('button', { type: 'button', class: 'board line', onclick: () => workoutSheet(app, w => soloSheet(app, w)) }, icon('bars'), h('span', {}, T('Trainingen', 'Workouts'))),
      h('button', { type: 'button', class: 'board line', onclick: () => app.go('rides') }, icon('list'), h('span', {}, T('Mijn ritten', 'My rides'))));
  };
  // The look: dark, light or colour, the next one at a tap.
  const look = () => {
    const now = theme(), names = Object.keys(THEMES), next = names[(names.indexOf(now) + 1) % names.length];
    const [ic, name] = THEMES[now];
    const say = T(`Kleuren: ${name()}. Tik voor ${THEMES[next][1]().toLowerCase()}.`, `Colours: ${name()}. Tap for ${THEMES[next][1]().toLowerCase()}.`);
    return h('button', { type: 'button', class: 'look', 'aria-label': say, title: say, onclick: e => { const had = document.activeElement === e.currentTarget; theme(next); refresh(); if (had) el.querySelector('.look').focus(); } }, icon(ic), h('span', {}, name()));
  };
  refresh();

  // A small group rides by, unless the person asked for less motion.
  const world = new World(canvas);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let d = 240;
  let last = 0;
  let raf = 0;
  const frame = t => {
    raf = requestAnimationFrame(frame);
    if (t - last < 33) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    if (!still) d += dt * 6;
    const tall = canvas.clientHeight > canvas.clientWidth;
    // The echelon: each a little behind and beside the next.
    world.draw({ route: null, d, dt: still ? 0 : dt, horizon: tall ? 0.3 : 0.36, center: tall ? 0.5 : 0.72, riders: [0, 1, 2, 3].map(i => ({ id: i, d: d + 13 - i * 2.1, side: -0.85 + i * 0.62, color: JERSEYS[(me.color + [1, 6, 4, 0][i]) % 8], cadence: 84 + i })) });
    if (still) cancelAnimationFrame(raf);
  };
  raf = requestAnimationFrame(frame);
  return { el, refresh, close: () => cancelAnimationFrame(raf) };
}

// The mark: four riders in an echelon.
export function mark() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 40 32');
  s.setAttribute('class', 'mark');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<path d="M5 27l5-9M13 24l5-9M21 21l5-9M29 18l5-9" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>';
  return s;
}

function joinSheet(app) {
  sheet(T('Meedoen', 'Join in'), (_, close) => {
    const input = h('input', { class: 'code-in', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': T('Code van 4 letters', '4-letter code'), placeholder: 'ABCD',
      oninput: () => { input.value = input.value.toUpperCase().replace(/[^A-Z]/g, ''); go.disabled = input.value.length < 4; } });
    const go = h('button', { type: 'submit', class: 'btn go wide', disabled: true }, T('Naar de groep', 'To the group'));
    const form = h('form', { onsubmit: e => { e.preventDefault(); close(); app.open(input.value); } }, h('p', {}, T('Typ de code die je van je groep kreeg.', 'Type the code your group gave you.')), input, go);
    setTimeout(() => input.focus(), 50);
    return form;
  });
}
