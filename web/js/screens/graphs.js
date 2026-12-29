// A workout as bars in the colours of the zones, a route as its heights;
// after a ride its power, heart and legs over the time. The road from
// above is map.js.
import { reach } from '../engine/goals.js';
import { COLOUR } from '../engine/lines.js';
import { length, zone, zoneOf } from '../engine/workout.js';
import { T, ZONES, fill, fmt, h } from '../ui.js';

export const svg = (tag, props, ...kids) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

// hot: which steps stand out, for the editor. Riding free is grey: no target.
export function bars(w, { small = false, hot = null } = {}) {
  const total = length(w);
  const H = 100;
  const top = Math.max(1.1, ...w.steps.map(s => Math.max(...[s.p].flat()))); // the share of FTP at the top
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

// The goals of a ride on one time (engine/goals.js): the main one over the
// whole height, watts as bars in the colours of their zones, another on a pale
// field; the second, where there is one, lower down, on a height of its own,
// without a colour; and over each what I rode. The lines' colours: app.css.
const HIGH = [96, 62]; // % of the height each takes
const GAP = 4;         // of the 1000 across, between two bars
export class GoalGraph {
  constructor() {
    this.el = svg('svg', { class: 'graph goals', viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    const line = cls => svg('path', { class: cls });
    this.field = line('main field');
    this.bars = ZONES.map(fill => svg('path', { class: 'bar', style: `fill: ${fill || 'none'}` }));
    this.lines = ['main', 'second'].map(k => ({ ask: line(`${k} ask`), rode: [line(`${k} rode rim`), line(`${k} rode`)] }));
    this.el.append(this.field, ...this.bars, ...this.lines.map(l => l.ask), ...this.lines.flatMap(l => l.rode));
  }

  // From and to, in seconds; plots: [{k, ask, runs, zones}], the main one first; zones: of watts, the zone of each of ask.
  draw(from, to, plots) {
    const x = t => (((Math.min(to, Math.max(from, t)) - from) / (to - from)) * 1000).toFixed(1);
    this.lines.forEach((l, i) => {
      const { k, ask = [], runs = [], zones } = plots[i] || {}, [lo, hi] = k ? reach(k, ask, runs) : [0, 1];
      const y = v => (100 - Math.min(HIGH[i], Math.max(2, ((v - lo) / (hi - lo)) * HIGH[i]))).toFixed(1);
      if (!i) {
        const bar = ([a, b, p, q], gap = 0) => {
          const from = x(a), end = (x(b) - Math.min(gap, (x(b) - from) * 0.12)).toFixed(1);
          return `M${from} 100V${y(p)}L${end} ${y(q)}V100Z`;
        };
        this.field.setAttribute('d', zones ? '' : ask.map(o => bar(o)).join(''));
        this.bars.forEach((e, z) => e.setAttribute('d', ask.filter((_, j) => zones?.[j] === z).map(o => bar(o, GAP)).join('')));
      }
      // One line as long as each step begins where the one before ended; the bars say it themselves.
      l.ask.setAttribute('d', zones ? '' : ask.map(([a, b, p, q], j) => `${a === ask[j - 1]?.[1] ? 'L' : 'M'}${x(a)} ${y(p)}L${x(b)} ${y(q)}`).join(''));
      const d = runs.map(r => r.map(([t, v], j) => `${j ? 'L' : 'M'}${x(t)} ${y(v)}`).join('') + (r.length === 1 ? 'l0 0' : '')).join('');
      for (const e of l.rode) e.setAttribute('d', d);
    });
  }
}

// One of our routes as the light list has it: its heights at a few points, for profileLine and slopeLine.
export const shapeOf = p => ({ ele: p.shape, n: p.shape.length, segs: p.segs });

export function profileLine(r, { small = false } = {}) {
  const n = small ? 60 : 240;
  const e = Array.from({ length: n + 1 }, (_, i) => r.ele[Math.round((i / n) * (r.n - 1))]);
  const lo = Math.min(...e);
  const span = Math.max(40, Math.max(...e) - lo);
  const pts = e.map((y, i) => `${(i / n) * 1000},${94 - ((y - lo) / span) * 84}`).join(' ');
  return svg('svg', { class: 'graph hills' + (small ? ' small' : ''), viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('polygon', { points: `0,100 ${pts} 1000,100` }));
}

// The heights of a whole route of total m, each piece in the colour of how
// steep it is: SLOPES, from a grade on. Its climbs, sprint and cobbles stand out as on the ride's profile (course.js): the air over each in
// the colour of its lines on the road, and a bar on top.
const SLOPES = [[0.08, 6], [0.05, 5], [0.02, 4], [-0.02, 3], [-Infinity, 1]];
export function slopeLine(r, total) {
  const n = r.n - 1, lo = Math.min(...r.ele), span = Math.max(60, Math.max(...r.ele) - lo), y = i => (94 - ((r.ele[i] - lo) / span) * 84).toFixed(1);
  const zone = i => SLOPES.find(([g]) => (r.ele[i + 1] - r.ele[i]) / (total / n) >= g)[1];
  const out = svg('svg', { class: 'graph slopes', viewBox: `0 0 ${n} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) out.append(svg('polygon', { points: `${i},100 ${i},${y(i)} ${i + 1.03},${y(i + 1)} ${i + 1.03},100`, style: `fill: ${ZONES[zone(i)]}` }));
  // That of a loop may run on past its end: over its beginning.
  for (const [kind, from, to] of r.segs || []) for (const m of to > total ? [0, total] : [0]) {
    const [a, b] = [Math.max(0, from - m), Math.min(total, to - m)].map(d => (d / total) * n), k = Math.ceil(a), over = [];
    if (b <= a) continue;
    const at = x => { const i = Math.min(n - 1, Math.floor(x)); return +y(i) + (y(i + 1) - y(i)) * (x - i); };
    for (const x of [a, ...Array.from({ length: Math.max(0, Math.ceil(b) - k) }, (_, i) => k + i), b]) over.push(`${x.toFixed(2)},${at(x).toFixed(1)}`);
    out.append(svg('polygon', { points: `${a.toFixed(2)},0 ${over.join(' ')} ${b.toFixed(2)},0`, style: `fill: ${COLOUR[kind]}; opacity: .2` }),
      svg('rect', { x: a.toFixed(2), y: 0, width: Math.max(0.4, b - a).toFixed(2), height: 6, style: `fill: ${COLOUR[kind]}` }));
  }
  out.append(svg('polyline', { points: r.ele.map((_, i) => `${i},${y(i)}`).join(' ') }));
  return out;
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

// Nice values on the axis of a graph from lo to hi: steps of 1, 2, 2.5 or
// 5 times a power of ten, at most `most`, none within EDGE of its bottom or top.
const EDGE = 0.12;
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
function ticks(lo, hi, most) {
  const [a, b] = [lo + (hi - lo) * EDGE, hi - (hi - lo) * EDGE];
  const at = s => Array.from({ length: Math.max(0, Math.floor(b / s) - Math.ceil(a / s) + 1) }, (_, i) => (Math.ceil(a / s) + i) * s);
  return at(STEPS.find(s => at(s).length <= most) || 1000);
}

// A graph on its value axis, from lo to hi, the ticks in unit, a faint line
// across at each; and the line of the moment shown, hidden till then.
function plot(graph, lo, hi, unit, most) {
  const vs = ticks(lo, hi, most);
  const y = v => 100 - ((v - lo) / (hi - lo)) * 100;
  const w = graph.viewBox.baseVal.width;
  graph.prepend(...vs.map(v => svg('line', { x1: 0, x2: w, y1: y(v), y2: y(v), class: 'grid' })));
  return h('div', { class: 'plot' },
    h('div', { class: 'vaxis', 'aria-hidden': 'true' }, vs.map(v => h('span', { style: { top: `${y(v)}%` } }, `${v} ${unit}`))),
    h('div', { class: 'area' }, graph, h('i', { class: 'cursor', hidden: true })));
}

// The power of a ride: the average of each slice, in the colour of its zone.
function powerBars(parts, ftp, top, map) {
  const n = parts.length;
  const s = svg('svg', { class: 'graph tall', viewBox: `0 0 ${n} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  parts.forEach((p, i) => {
    const y = ((p || 0) / top) * 100;
    s.append(svg('rect', { x: i, y: 100 - y, width: 1.02, height: y, style: `fill: ${ZONES[zoneOf(p || 0, ftp, map)]}` }));
  });
  s.append(svg('line', { x1: 0, x2: n, y1: 100 - (ftp / top) * 100, y2: 100 - (ftp / top) * 100, class: 'ftp' }));
  return s;
}

// The heart rate or the cadence of a ride, as a line on the same time, from
// lo to hi; a gap where nothing was measured.
function lineGraph(parts, cls, lo, hi) {
  const d = parts.map((x, i) => (x == null ? '' : `${parts[i - 1] == null ? 'M' : 'L'}${i + 0.5} ${(100 - ((x - lo) / (hi - lo)) * 100).toFixed(1)}`
    + (parts[i - 1] == null && parts[i + 1] == null ? 'l0 0' : ''))).join('');
  return svg('svg', { class: 'graph trace ' + cls, viewBox: `0 0 ${parts.length} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('path', { d }));
}

// Power, the heart and the legs of a ride on one time, each on an axis of
// its own; the heart and the legs from a little under their lowest to a
// little over their highest. A tap or the pointer on them shows a line
// across all three, and over them, out of the finger's way, the time and
// the values of each there. heads: the line over each graph, as
// { power, hr, cadence }; hr and cadence null when not measured. ftp and
// map: of the ride, for the zones' colours.
export function rideGraphs(samples, { ftp, map = 0 }, heads) {
  const secs = samples.length;
  const power = sliced(samples.map(x => x[1]));
  // Up to 120% of FTP, or above the highest slice by as much as the axis
  // keeps clear: no bar is cut off, and the axis can name its height.
  const top = Math.max(ftp * 1.2, Math.max(...power) / (1 - EDGE));
  const line = (k, cls, unit) => {
    const parts = sliced(samples.map(x => x[k]), false);
    const got = parts.filter(x => x != null);
    const [lo, hi] = [Math.min(...got) - 5, Math.max(...got) + 5];
    return { parts, unit, el: plot(lineGraph(parts, cls, lo, hi), lo, hi, unit, 2) };
  };
  const shown = [{ parts: power, unit: 'W', el: plot(powerBars(power, ftp, top, map), 0, top, 'W', 3) },
    heads.hr && { ...line(3, 'heart', 'bpm'), cls: 'heart' }, heads.cadence && { ...line(2, 'spin', 'rpm'), cls: 'spin' }].filter(Boolean);
  const idle = T('Tik of wijs een moment aan voor de waarden', 'Tap or point at a moment for its values',
    'Tippe oder zeige auf einen Moment, um die Werte zu sehen', 'Touche ou pointe un moment pour voir ses valeurs');
  const read = h('p', { class: 'readout', 'aria-live': 'polite' }, idle);
  const n = power.length;
  const show = e => {
    const r = shown[0].el.querySelector('.area').getBoundingClientRect();
    const f = (e.clientX - r.left) / r.width;
    if (f < 0 || f > 1) return;
    const i = Math.min(n - 1, Math.floor(f * n));
    for (const g of shown) Object.assign(g.el.querySelector('.cursor'), { hidden: false, style: `left: ${((i + 0.5) / n) * 100}%` });
    const t = Math.round(((i + 0.5) * secs) / n);
    fill(read, h('b', {}, fmt.time(t)), shown.map(g => h('span', { class: g.cls }, g.parts[i] == null ? '–' : `${Math.round(g.parts[i])} ${g.unit}`)));
  };
  const hide = e => {
    if (e.pointerType !== 'mouse') return; // a finger's moment stays, to read
    for (const g of shown) g.el.querySelector('.cursor').hidden = true;
    fill(read, idle);
  };
  return h('div', { class: 'plots', onpointerdown: show, onpointermove: show, onpointerleave: hide }, read,
    heads.power, shown[0].el, heads.hr && [heads.hr, shown[1].el], heads.cadence && [heads.cadence, shown.at(-1).el], timeAxis(secs));
}

// Under the graphs of a ride: its time, every 1, 2, 5, 10 … minutes, four at most.
function timeAxis(secs) {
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
