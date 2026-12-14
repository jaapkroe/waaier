// A workout as bars in the colours of the zones, a route as its heights;
// after a ride its power, heart and legs over the time, the road from above.
import { cover, fit, place } from '../engine/tiles.js';
import { length, zone } from '../engine/workout.js';
import { T, ZONES, fill, fmt, h } from '../ui.js';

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
      style: `fill: ${step.free ? ZONES[1] : ZONES[zone((a + b) / 2)]}`, opacity: !hot || hot(i) ? 1 : 0.4 }));
    x += step.s;
  }
  return s;
}

// The share of FTP at the top of a workout's bars.
const topOf = w => Math.max(1.1, ...w.steps.map(s => Math.max(...[s.p].flat())));

// What was ridden, over a workout's bars: runs of [second, share of the
// plan], as Trace gives them, in a rim of the look's paper so it shows on every colour.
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

// The graphs of a ride share their time: up to 160 slices of the seconds
// ridden, each the average of it. Of the heart and the legs 0 is not
// measured: left out, and null for a slice of nothing.
const SLICES = 160;
const sliced = (xs, zero = true) => {
  const n = Math.min(SLICES, xs.length);
  return Array.from({ length: n }, (_, i) => {
    const part = xs.slice(Math.floor((i * xs.length) / n), Math.floor(((i + 1) * xs.length) / n)).filter(x => zero || x > 0);
    return part.length ? part.reduce((a, b) => a + b, 0) / part.length : null;
  });
};

// The power of a ride: the average of each slice, in the colour of its zone.
export function powerBars(power, ftp) {
  const parts = sliced(power);
  const n = parts.length;
  const top = Math.max(ftp * 1.2, power.reduce((a, b) => Math.max(a, b), 0) * 0.8);
  const s = svg('svg', { class: 'graph tall', viewBox: `0 0 ${n} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  parts.forEach((p, i) => {
    const y = Math.min(100, ((p || 0) / top) * 100);
    s.append(svg('rect', { x: i, y: 100 - y, width: 1.02, height: y, style: `fill: ${ZONES[zone((p || 0) / ftp)]}` }));
  });
  s.append(svg('line', { x1: 0, x2: n, y1: 100 - (ftp / top) * 100, y2: 100 - (ftp / top) * 100, class: 'ftp' }));
  return s;
}

// The heart rate or the cadence of a ride, as a line on the same time, from
// a little under its lowest to a little over its highest; a gap where
// nothing was measured.
export function lineGraph(xs, cls) {
  const parts = sliced(xs, false);
  const got = parts.filter(x => x != null);
  const [lo, hi] = [Math.min(...got) - 5, Math.max(...got) + 5];
  const d = parts.map((x, i) => (x == null ? '' : `${parts[i - 1] == null ? 'M' : 'L'}${i + 0.5} ${(100 - ((x - lo) / (hi - lo)) * 100).toFixed(1)}`
    + (parts[i - 1] == null && parts[i + 1] == null ? 'l0 0' : ''))).join('');
  return svg('svg', { class: 'graph trace ' + cls, viewBox: `0 0 ${parts.length} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('path', { d }));
}

// Under the graphs of a ride: its time, every 1, 2, 5, 10 … minutes, four at most.
export function timeAxis(secs) {
  const every = [60, 120, 300, 600, 900, 1200, 1800, 3600, 5400, 7200, 10800, 14400].find(x => secs / x <= 4) || 21600;
  const ticks = [];
  for (let t = every; t < secs - every * 0.4; t += every) ticks.push(t);
  return h('div', { class: 'axis', 'aria-hidden': 'true' }, h('span', {}, '0:00'),
    ticks.map(t => h('span', { style: { left: `${(t / secs) * 100}%` } }, fmt.time(t))));
}

// Time in each zone as bars: [seconds], their names and colours.
export function zoneBars(times, names, colors) {
  const all = times.reduce((a, b) => a + b, 0) || 1;
  const most = Math.max(...times) || 1;
  return h('ul', { class: 'zones' }, times.map((s, i) => h('li', {}, h('span', { class: 'name' }, names[i]),
    h('span', { class: 'share', 'aria-hidden': 'true' }, h('i', { style: { width: `${(s / most) * 100}%`, background: colors[i] } })),
    h('span', { class: 'nums' }, fmt.time(s)), h('small', {}, `${Math.round((s / all) * 100)}%`))));
}

// The road ridden seen from above, where it was on the map, north up; the
// start green, the end dark. Null off the map. With tiles ({ credit }, from
// GET /api/config) on the map itself, through the server, which names its
// source; else, and when not one tile comes, on an empty ground.
export function track(samples, tiles) {
  const p = samples.filter(s => s[6] != null);
  if (p.length < 2) return null;
  const every = Math.ceil(p.length / 800);
  const ll = p.filter((_, i) => i % every === 0 || i === p.length - 1).map(s => [s[6], s[7]]);
  return tiles ? tiled(ll, tiles.credit) : bare(ll);
}

// The road, in a rim of the look's paper; the end and the start in one too.
const road = (pts, start, end) => {
  const dot = ([x, y], cls) => svg('path', { d: `M${x.toFixed(1)} ${y.toFixed(1)}l0 0`, class: cls });
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return [svg('polyline', { points: line, class: 'rim' }), svg('polyline', { points: line }), dot(end, 'ring'), dot(end, 'end'), dot(start, 'ring'), dot(start, 'start')];
};

// The road alone, as large as it goes in the box.
function bare(ll) {
  const [lat0, lon0] = ll[0];
  const k = Math.cos((lat0 * Math.PI) / 180);
  // From the start, in 100,000ths of a degree east and north, about a metre: road() rounds to tenths.
  const xy = ll.map(([lat, lon]) => [(lon - lon0) * k * 1e5, (lat0 - lat) * 1e5]);
  const [xs, ys] = [xy.map(q => q[0]), xy.map(q => q[1])];
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, ht] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
  const pad = Math.max(w, ht, 20) * 0.08;
  return svg('svg', { class: 'map', viewBox: `${x0 - pad} ${y0 - pad} ${w + 2 * pad} ${ht + 2 * pad}`, 'aria-hidden': 'true' },
    ...road(xy, xy[0], xy.at(-1)));
}

// Room around the road, and under it for the credit, in pixels.
const PAD = 20;
const CREDIT = 22;

// The road on the map's tiles, at the zoom that shows it whole in the box as
// it is now; again when the box changes, as a phone turns.
function tiled(ll, credit) {
  const layer = h('div', { class: 'tiles', 'aria-hidden': 'true' });
  const over = svg('svg', { 'aria-hidden': 'true' });
  const box = h('div', { class: 'map tiled' }, layer, over,
    h('small', { class: 'credit' }, '© ', h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' },
      T('OpenStreetMap-bijdragers', 'OpenStreetMap contributors')), credit ? `, ${credit}` : ''));
  let [size, drawn] = ['', 0];
  const seen = new ResizeObserver(([e]) => {
    const [w, ht] = [Math.round(e.contentRect.width), Math.round(e.contentRect.height)];
    if (w < 60 || ht < 60 || size === `${w}×${ht}`) return; // gone from the screen, or as it was
    size = `${w}×${ht}`;
    const v = fit(ll, w, ht, [PAD, PAD, PAD + CREDIT, PAD]);
    // None of them come (offline, or the server cannot reach its source): the road as without.
    let [left, got] = [0, 0];
    const now = ++drawn;
    const miss = () => {
      if (--left > 0 || got || now !== drawn) return;
      seen.disconnect();
      fill(box, bare(ll));
      box.className = 'map';
    };
    const tiles = cover(v).map(t => h('img', { src: `/api/tiles/${t.z}/${t.x}/${t.y}.png`, alt: '', draggable: 'false',
      style: { left: `${t.left}px`, top: `${t.top}px` }, onload: () => { got++; left--; }, onerror: miss }));
    left = tiles.length;
    fill(layer, tiles);
    over.setAttribute('viewBox', `0 0 ${w} ${ht}`);
    const pts = ll.map(q => place(v, q));
    fill(over, road(pts, pts[0], pts.at(-1)));
  });
  seen.observe(box);
  return box;
}

// The height of the road ridden over its distance, as profileLine draws a
// route. Null off the map.
export function heights(samples) {
  const p = samples.filter(s => s[6] != null);
  const [d0, len] = [p[0]?.[5], p.at(-1)?.[5] - p[0]?.[5]];
  if (p.length < 2 || !(len > 0)) return null;
  const n = Math.min(240, p.length - 1);
  let j = 0;
  const e = Array.from({ length: n + 1 }, (_, i) => {
    while (j < p.length - 1 && p[j + 1][5] <= d0 + (i / n) * len) j++;
    return p[j][8];
  });
  const lo = Math.min(...e);
  const span = Math.max(40, Math.max(...e) - lo);
  const pts = e.map((y, i) => `${(i / n) * 1000},${94 - ((y - lo) / span) * 84}`).join(' ');
  return svg('svg', { class: 'graph hills', viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('polygon', { points: `0,100 ${pts} 1000,100` }));
}

// Fitness and fatigue over the days ([{ctl, atl}]), as two lines.
export function loadLines(days) {
  const top = Math.max(20, ...days.map(d => Math.max(d.ctl, d.atl))) * 1.1;
  const n = Math.max(1, days.length - 1);
  const line = k => days.map((d, i) => `${i ? 'L' : 'M'}${((i / n) * 1000).toFixed(1)} ${(100 - (d[k] / top) * 100).toFixed(1)}`).join('');
  return svg('svg', { class: 'graph load', viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('path', { d: line('atl'), class: 'atl' }), svg('path', { d: line('ctl'), class: 'ctl' }));
}

// The FTP over time, as steps ([{t, ftp}], the oldest first) up to now.
export function ftpSteps(points, now) {
  const t0 = points[0].t;
  const ftps = points.map(p => p.ftp);
  const [lo, hi] = [Math.min(...ftps) - 10, Math.max(...ftps) + 10];
  const x = t => (((t - t0) / Math.max(1, now - t0)) * 1000).toFixed(1);
  const y = f => (90 - ((f - lo) / (hi - lo)) * 80).toFixed(1);
  const d = points.map((p, i) => (i ? `H${x(p.t)}V${y(p.ftp)}` : `M0 ${y(p.ftp)}`)).join('') + 'H1000';
  return svg('svg', { class: 'graph trace ftp-steps', viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { d }));
}
