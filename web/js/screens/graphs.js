// A workout as bars in the colours of the zones, a route as its heights.
import { length, zone } from '../engine/workout.js';
import { ZONES } from '../ui.js';

const svg = (tag, props, ...kids) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

// hot: which steps stand out, for the editor. Riding free is grey: no target.
export function bars(w, { small = false, hot = null } = {}) {
  const total = length(w);
  const H = 100;
  const top = topOf(w);
  const s = svg('svg', { class: 'graph' + (small ? ' small' : ''), viewBox: `0 0 ${total} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  let x = 0;
  for (const [i, step] of w.steps.entries()) {
    const [a, b] = Array.isArray(step.p) ? step.p : [step.p, step.p];
    const y = p => H - (p / top) * H;
    const gap = Math.min(step.s * 0.12, total * 0.004);
    s.append(svg('polygon', { points: `${x},${H} ${x},${y(a)} ${x + step.s - gap},${y(b)} ${x + step.s - gap},${H}`,
      fill: step.free ? ZONES[1] : ZONES[zone((a + b) / 2)], opacity: !hot || hot(i) ? 1 : 0.4 }));
    x += step.s;
  }
  return s;
}

// The share of FTP at the top of a workout's bars.
const topOf = w => Math.max(1.1, ...w.steps.map(s => Math.max(...[s.p].flat())));

// What was ridden, over a workout's bars: runs of [second, share of the
// plan], as Trace gives them, in a white rim so it shows on every colour.
export function ridden(graph, w, runs) {
  const top = topOf(w);
  const d = runs.map(r => r.map(([t, p], i) => `${i ? 'L' : 'M'}${t} ${(100 - Math.min(1, p / top) * 100).toFixed(1)}`).join('')
    + (r.length === 1 ? 'l0 0' : '')).join('');
  if (!graph.querySelector('.ridden')) graph.append(svg('path', { class: 'ridden rim' }), svg('path', { class: 'ridden' }));
  for (const l of graph.querySelectorAll('.ridden')) l.setAttribute('d', d);
}

export function profileLine(r, { small = false } = {}) {
  const n = small ? 60 : 240;
  const e = Array.from({ length: n + 1 }, (_, i) => r.ele[Math.round((i / n) * (r.n - 1))]);
  const lo = Math.min(...e);
  const span = Math.max(40, Math.max(...e) - lo);
  const pts = e.map((y, i) => `${(i / n) * 1000},${94 - ((y - lo) / span) * 84}`).join(' ');
  return svg('svg', { class: 'graph hills' + (small ? ' small' : ''), viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('polygon', { points: `0,100 ${pts} 1000,100` }));
}

// The power of a ride: the average of each slice, in the colour of its zone.
export function powerBars(power, ftp) {
  const n = Math.min(160, power.length);
  const top = Math.max(ftp * 1.2, power.reduce((a, b) => Math.max(a, b), 0) * 0.8);
  const s = svg('svg', { class: 'graph tall', viewBox: `0 0 ${n} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) {
    const part = power.slice(Math.floor((i * power.length) / n), Math.floor(((i + 1) * power.length) / n));
    const p = part.reduce((a, b) => a + b, 0) / (part.length || 1);
    const y = Math.min(100, (p / top) * 100);
    s.append(svg('rect', { x: i, y: 100 - y, width: 1.02, height: y, fill: ZONES[zone(p / ftp)] }));
  }
  s.append(svg('line', { x1: 0, x2: n, y1: 100 - (ftp / top) * 100, y2: 100 - (ftp / top) * 100, class: 'ftp' }));
  return s;
}
