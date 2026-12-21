// speed.html: how fast this device runs the painter (view/painter.js), and
// whether it keeps that up for a ride (docs/painter.md, "Is a device fast
// enough"). The weights are made up: they take as long as real ones.
import { T, btn, fill, h, lang } from './ui.js';
import { Painter, SIZES, count } from './view/painter.js';

const W = 640, H = 384;
const ENOUGH = 40;       // ms a picture at most, also when warm
const RATE = 20;         // pictures a second on a ride
const SOAK = 20 * 60;    // s
const STEP = 10;         // s to a point of the chart
const LAST = 5 * 60;     // s at the end, that the verdict is about
const NAMES = () => ({ small: T('Klein', 'Small'), middle: T('Middel', 'Middle'), large: T('Groot', 'Large') });
const num = (v, d = 1) => (lang() === 'nl' ? v.toFixed(d).replace('.', ',') : v.toFixed(d));
const mid = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const sleep = ms => new Promise(r => setTimeout(r, ms));

// For a check: ?soak=SECONDS makes the long test shorter.
const soak = Number(new URLSearchParams(location.search).get('soak')) || SOAK;

let gpu = null, size = 'middle', busy = false, wake = null, sleeps = false; // sleeps: the screen may go off
let quick = null;        // [[size, ms, MB]]
let long = null;         // {points: [{t, ms, late}], done}
let error = '';

// A painter that runs, and a picture from it: the time until it is done, as
// the GPU says by handing over a few of its bytes.
async function open(w) {
  const net = await new Painter(gpu, w, W, H, Float32Array.from({ length: count(w) }, () => (Math.random() - 0.5) * 0.1)).ready();
  const { device } = gpu, back = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const some = new Uint16Array(2 * W).map(() => 0x3000 + Math.random() * 0xbff);
  return {
    net,
    async paint() {
      const t = performance.now(), e = device.createCommandEncoder();
      device.queue.writeBuffer(net.input, 0, some);
      net.run(e);
      e.copyBufferToBuffer(net.output, 0, back, 0, 16);
      device.queue.submit([e.finish()]);
      await back.mapAsync(GPUMapMode.READ);
      back.unmap();
      return performance.now() - t;
    },
    close() { net.close(); back.destroy(); },
  };
}

// Each size as fast as it goes, some seconds.
async function runQuick() {
  quick = [];
  for (const [name, w] of Object.entries(SIZES)) {
    const p = await open(w), ms = [], until = performance.now() + 4000;
    for (let i = 0; performance.now() < until || i < 20; i++) { const t = await p.paint(); if (i >= 5) ms.push(t); }
    quick.push([name, mid(ms), p.net.bytes / 1e6]);
    p.close();
    draw();
  }
}

// One size at the rate of a ride, for as long as one gets warm in.
async function runLong() {
  const p = await open(SIZES[size]), start = performance.now();
  long = { size, points: [], done: false };
  let ms = [], late = 0, n = 0;
  for (let i = 0; busy; i++) {
    const at = start + (i * 1000) / RATE, now = performance.now();
    if (now < at) await sleep(at - now);
    // Too late for this one: the next that is to come.
    else if (now > at + 1000 / RATE) {
      const skip = Math.floor((now - at) * RATE / 1000);
      i += skip;
      late += skip;
      n += skip;
    }
    const t = await p.paint();
    ms.push(t);
    n++;
    const s = (performance.now() - start) / 1000, step = Math.min(STEP, soak / 4);
    if (s >= (long.points.length + 1) * step) {
      long.points.push({ t: s, ms: mid(ms), late: late / n });
      ms = []; late = 0; n = 0;
      draw();
    }
    if (s >= soak) { long.done = true; break; }
  }
  // Then as fast as it goes: a GPU with time to spare runs slower to save power, which is not being too warm.
  if (long.done) {
    const t = [], until = performance.now() + Math.min(8, soak / 2) * 1000;
    while (performance.now() < until) t.push(await p.paint());
    long.after = mid(t.slice(t.length >> 1));
  }
  p.close();
}

async function go(what) {
  busy = true;
  error = '';
  draw();
  try { wake = await navigator.wakeLock?.request('screen'); } catch { /* refused */ }
  sleeps = !wake;
  draw();
  try { await what(); } catch (e) { error = String(e?.message || e); }
  wake?.release?.();
  wake = null;
  busy = false;
  draw();
}

// What the long test says: of its last minutes, the time a picture took, and how many came too late; and whether
// that will do, with what it does flat out when warm.
function verdict() {
  const from = long.points.at(-1).t - Math.min(LAST, soak / 2), end = long.points.filter(p => p.t > from);
  const v = { first: long.points[0].ms, last: mid(end.map(p => p.ms)), late: end.reduce((a, p) => a + p.late, 0) / end.length };
  return { ...v, ok: (long.after ?? v.last) <= ENOUGH && v.late < 0.02 };
}

// What to send on: in English, whoever reads it.
function report() {
  const out = [`Waaier speed test, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    `${window.webkit?.messageHandlers?.waaier ? 'in the iPhone and iPad app' : 'in a browser'}: ${navigator.userAgent}`,
    `GPU: ${gpu.name || 'no name'}, ${gpu.half ? '16' : '32'} bits; screen ${screen.width} x ${screen.height} at ${devicePixelRatio}`];
  if (quick?.length) out.push(`${W} x ${H}, as fast as it goes: ${quick.map(([n, ms, mb]) => `${n} ${ms.toFixed(1)} ms (${mb.toFixed(0)} MB)`).join(', ')}`);
  if (long?.points.length) {
    const v = verdict();
    out.push(`${long.size}, ${RATE} a second for ${Math.round(long.points.at(-1).t / 60)} min: ${v.first.toFixed(1)} ms at first, `
      + `${v.last.toFixed(1)} ms at the end, ${(v.late * 100).toFixed(1)}% too late${long.after ? `; flat out right after ${long.after.toFixed(1)} ms` : ''}`,
      `each ${STEP} s: ${long.points.map(p => p.ms.toFixed(0)).join(' ')}`);
  }
  return out.join('\n');
}

// The time a picture took, along the test, and the line it is to stay under.
function chart() {
  const el = (t, a) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', t);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
    return e;
  };
  const most = Math.max(ENOUGH * 1.25, ...long.points.map(p => p.ms * 1.1)), x = t => (t / soak) * 680 + 10, y = v => 170 - (v / most) * 160;
  const svg = el('svg', { class: 'chart', viewBox: '0 0 700 180', preserveAspectRatio: 'none', role: 'img',
    'aria-label': T('Rekentijd per beeld tijdens de test', 'Time a picture took during the test') });
  svg.append(el('line', { x1: 10, x2: 690, y1: y(ENOUGH), y2: y(ENOUGH), stroke: 'var(--bad)', 'stroke-width': 2, 'stroke-dasharray': '8 6' }),
    el('polyline', { points: long.points.map(p => `${x(p.t).toFixed(1)},${y(p.ms).toFixed(1)}`).join(' '),
      fill: 'none', stroke: 'var(--go)', 'stroke-width': 4, 'vector-effect': 'non-scaling-stroke' }));
  return svg;
}

function says(ok, text) { return h('p', { class: `verdict ${ok ? 'yes' : 'no'}` }, text); }

function results() {
  const out = [];
  if (quick?.length) {
    out.push(h('table', {}, h('tr', {}, h('th', {}, T('Netwerk', 'Network')), h('th', {}, T('Per beeld', 'A picture')), h('th', {}, T('Geheugen', 'Memory'))),
      quick.map(([n, ms, mb]) => h('tr', {}, h('td', {}, NAMES()[n]), h('td', {}, `${num(ms)} ms`), h('td', {}, `${Math.round(mb)} MB`)))));
    const best = quick.filter(([, ms]) => ms <= ENOUGH).at(-1);
    if (quick.length === 3) {
      out.push(best ? says(true, T(`Nu nog koel haalt dit apparaat tot en met "${NAMES()[best[0]]}" binnen ${ENOUGH} ms. Doe ook de lange test.`,
        `Still cool, this device does up to "${NAMES()[best[0]]}" within ${ENOUGH} ms. Do the long test too.`))
        : says(false, T(`Geen van de drie haalt ${ENOUGH} ms.`, `None of the three makes ${ENOUGH} ms.`)));
    }
  }
  if (long?.points.length) {
    const v = verdict(), minutes = Math.round(long.points.at(-1).t / 60);
    out.push(h('h2', {}, `${NAMES()[long.size]}, ${T('lange test', 'long test')}`), chart(),
      h('p', {}, T(`${minutes} van ${Math.round(soak / 60)} minuten. Eerst ${num(v.first)} ms per beeld, nu ${num(v.last)} ms; ${num(v.late * 100)}% kwam te laat.`,
        `${minutes} of ${Math.round(soak / 60)} minutes. ${num(v.first)} ms a picture at first, ${num(v.last)} ms now; ${num(v.late * 100)}% came too late.`)));
    if (long.after) {
      out.push(h('p', {}, T(`Meteen daarna, zo snel als het gaat: ${num(long.after)} ms.`, `Right after that, as fast as it goes: ${num(long.after)} ms.`)));
      out.push(says(v.ok, v.ok ? T('Dit apparaat houdt het een rit vol.', 'This device keeps it up for a ride.')
        : T('Dit apparaat houdt het niet vol.', 'This device does not keep it up.')));
    }
  }
  if (quick?.length || long?.points.length) {
    const text = h('pre', {}, report());
    const copied = h('span', { class: 'hint', role: 'status' });
    out.push(h('h2', {}, T('Om door te sturen', 'To send on')), text, h('div', { class: 'row' }, btn(T('Kopieer', 'Copy'), async () => {
      try { await navigator.clipboard.writeText(text.textContent); copied.textContent = T('Gekopieerd', 'Copied'); } catch { getSelection().selectAllChildren(text); }
    }), copied));
  }
  return out;
}

function draw() {
  fill(document.getElementById('app'),
    // Back to the app, where it has one round it: not on a page of its own.
    document.querySelector('meta[name=alone]') ? null : h('a', { href: './' }, T('Terug naar Waaier', 'Back to Waaier')),
    h('h1', {}, T('Is dit apparaat snel genoeg?', 'Is this device fast enough?')),
    h('p', {}, T('Een klein netwerk kan het 3D-beeld van een rit als foto schilderen. Deze test meet hoe snel dit apparaat dat doet, en of het dat volhoudt als het warm wordt.',
      'A small network can paint the 3D picture of a ride as a photo. This test measures how fast this device does that, and whether it keeps it up when it gets warm.')),
    !gpu ? says(false, gpu === null && !navigator.gpu
      ? T('Deze browser heeft geen WebGPU. Een iPhone of iPad heeft iOS 26 nodig, Android versie 12 en een recente Chrome. De pagina moet op https staan.',
      'This browser has no WebGPU. An iPhone or iPad needs iOS 26, Android version 12 and a recent Chrome. The page has to be on https.')
      : T('Hier is geen GPU te vinden.', 'No GPU was found here.'))
      : [h('div', { class: 'row' },
        btn(T('Korte test, 15 seconden', 'Short test, 15 seconds'), () => go(runQuick), { cls: 'go', disabled: busy }),
        busy && long && !long.done ? btn(T('Stop', 'Stop'), () => { busy = false; })
          : btn(T('Lange test, 20 minuten', 'Long test, 20 minutes'), () => { long = null; go(runLong); }, { disabled: busy })),
      h('label', { class: 'row' }, h('span', {}, T('Netwerk van de lange test', 'Network of the long test')),
        h('select', { disabled: busy, onchange: e => { size = e.target.value; } }, Object.entries(NAMES()).map(([k, n]) => h('option', { value: k, selected: k === size }, n)))),
      h('p', { class: 'hint' }, T('Leg het apparaat neer zoals bij een rit, aan de lader of niet, en laat deze pagina voor staan.',
        'Put the device where it is on a ride, charging or not, and keep this page in front.')),
      busy && h('p', { role: 'status' }, T('Bezig…', 'Busy…')),
      busy && sleeps && h('p', {}, T('Deze pagina kan het scherm niet aan houden. Zet de automatische vergrendeling van het apparaat even uit.',
        'This page cannot keep the screen on. Turn the device\'s auto-lock off for now.')),
      error && says(false, error),
      results()]);
}

document.documentElement.lang = lang();
try { gpu = await Painter.gpu(); } catch (e) { error = String(e?.message || e); }
draw();
