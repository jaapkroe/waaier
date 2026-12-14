// The road as a height profile, with who rides there: the 200 m around me,
// the next two kilometres, or the whole route, a tap from one to the next.
// Above it the slope, the VAM, and what comes: the top, the next climb, or
// how far round. A scale bar says how far is how wide.
import { ahead, outlook, place } from '../engine/route.js';
import { JERSEYS, T, fmt, h, inkOn } from '../ui.js';

// The two that follow the road: metres behind me, ahead, and a height every
// so many metres.
export const ZOOMS = { close: { back: 60, len: 140, step: 2 }, near: { back: 150, len: 1850, step: 10 } };
const NEXT = { close: 'near', near: 'all', all: 'close' };
// Slope colours, as on the signs of a climb: steeper is warmer.
export const SLOPE = [[0.08, '#d64532'], [0.05, '#f0883e'], [0.02, '#f2c94c'], [-0.02, '#b7d8a4'], [-1, '#b9d8ea']];
const colour = g => SLOPE.find(([from]) => g >= from)[1];
const LEAD = '#ffd23f';
const INK = '#14303d';

const far = m => (m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : fmt.km(m, 1) + ' km');
// A round length for the scale bar, at most a quarter of the width: 10 m, 20, 50,
// 100, … 50 km.
export function scale(metres) {
  const want = metres / 4;
  const round = [1, 2, 5].flatMap(k => [10, 100, 1000, 10000].map(p => k * p)).sort((a, b) => a - b);
  return round.filter(m => m <= want).pop() || round[0];
}
const length = m => (m < 1000 ? `${m} m` : `${m / 1000} km`);

export class Course {
  // route: with heights. zoom: 'close', 'near' or 'all'; changed(zoom) after a tap.
  // finish: where the ride ends, in metres from the start; 0 for no end.
  constructor(route, { zoom = 'near', changed, finish = 0 } = {}) {
    this.route = route;
    this.finish = finish;
    this.zoom = NEXT[zoom] ? zoom : 'near';
    this.canvas = h('canvas', { 'aria-hidden': 'true' });
    this.left = h('span', { class: 'c-left' });
    this.right = h('span', { class: 'c-right' });
    this.el = h('button', { type: 'button', class: 'course', 'aria-label': '',
      onclick: () => { this.zoom = NEXT[this.zoom]; changed?.(this.zoom); this.drawn = ''; this.last && this.update(this.last); } },
      h('span', { class: 'c-top' }, this.left, this.right), this.canvas);
    this.outlook = null;
    this.drawn = '';
  }

  // The words, a few times a second. d: where I am; vam: m an hour, or 0.
  update(now) {
    this.last = now;
    const { d, vam = 0 } = now;
    const r = this.route;
    const o = (this.outlook = outlook(r, d));
    const grade = (ahead(r, d, { back: 10, len: 10, step: 10 }).reduce((a, e, i, all) => (i ? a + e - all[i - 1] : a), 0)) / 20;
    this.el.classList.toggle('all', this.zoom === 'all');
    fill2(this.left, h('b', {}, fmt.num(grade * 100, 1) + '%'), vam >= 100 && grade > 0.015 && h('span', {}, ` VAM ${Math.round(vam / 10) * 10}`));
    let what;
    if (this.zoom === 'all') {
      const done = r.loop || !o.back ? r.total - o.toGo : r.total - o.x;
      what = (r.loop ? T(`ronde ${o.lap} · `, `lap ${o.lap} · `) : '') + `${fmt.km(done, 1)} / ${fmt.km(r.total, 1)} km` + (o.back ? T(' terug', ' back') : '');
    } else if (o.top) what = T(`top over ${far(o.top.in)} · ${Math.round(o.top.gain)} m`, `top in ${far(o.top.in)} · ${Math.round(o.top.gain)} m`);
    else if (o.climb && o.climb.in < 3000) what = T(`klim over ${far(o.climb.in)} · ${fmt.num(o.climb.grade * 100, 1)}%`,
      `climb in ${far(o.climb.in)} · ${fmt.num(o.climb.grade * 100, 1)}%`);
    else if (r.loop) what = T(`ronde ${o.lap} · nog ${far(o.toGo)}`, `lap ${o.lap} · ${far(o.toGo)} to go`);
    else what = o.back ? T(`terug · nog ${far(o.toGo)}`, `back · ${far(o.toGo)} to go`) : T(`nog ${far(o.toGo)} tot het eind`, `${far(o.toGo)} to the end`);
    fill2(this.right, what);
    const tap = { close: T('Tik voor de komende 2 km.', 'Tap for the next 2 km.'), near: T('Tik voor de hele route.', 'Tap for the whole route.'),
      all: T('Tik voor de 200 m om je heen.', 'Tap for the 200 m around you.') };
    this.el.setAttribute('aria-label', `${this.left.textContent}, ${what}. ${tap[this.zoom]}`);
    this.el.dataset.zoom = this.zoom;
  }

  // The picture, every frame, only when something in it moved.
  // riders: [{d, color, name, me}], me among them.
  draw(d, riders = []) {
    const c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth;
    const hgt = c.clientHeight;
    if (!w || !hgt) return;
    const r = this.route;
    const z = ZOOMS[this.zoom];
    const wide = z ? z.back + z.len : r.total;
    // Where on the canvas: on the road around me, or on the route as a whole.
    const xOf = z ? dd => ((dd - d + z.back) / wide) * w : dd => (place(r, Math.max(0, dd)).x / r.total) * w;
    const key = [this.zoom, w, hgt, dpr, Math.round(xOf(d) * 2), Math.round((d * w * 2) / wide), ...riders.map(o => Math.round(xOf(o.d) * 2))].join();
    if (key === this.drawn) return;
    this.drawn = key;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hgt * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hgt * dpr); }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hgt);
    let e;
    if (z) e = ahead(r, d, z);
    else {
      const n = Math.max(2, Math.min(r.n, Math.round(w / 2)));
      e = Array.from({ length: n }, (_, i) => r.ele[Math.round((i / (n - 1)) * (r.n - 1))]);
    }
    const lo = Math.min(...e);
    const span = Math.max(this.zoom === 'close' ? 12 : 30, Math.max(...e) - lo);
    const yOf = v => hgt - 3 - ((v - lo) / span) * (hgt - 8);
    const px = i => (i / (e.length - 1)) * w;
    const run = z ? z.step : r.total / (e.length - 1);
    // The slope over some 40 m, so that the colours do not flicker.
    const k = Math.max(1, Math.round(20 / run));
    for (let i = 0; i + 1 < e.length; i++) {
      const a = Math.max(0, i - k);
      const b = Math.min(e.length - 1, i + k + 1);
      g.fillStyle = colour((e[b] - e[a]) / ((b - a) * run));
      g.beginPath();
      g.moveTo(px(i), hgt);
      g.lineTo(px(i), yOf(e[i]));
      g.lineTo(px(i + 1) + 0.5, yOf(e[i + 1]));
      g.lineTo(px(i + 1) + 0.5, hgt);
      g.fill();
    }
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.beginPath();
    e.forEach((v, i) => (i ? g.lineTo(px(i), yOf(v)) : g.moveTo(px(i), yOf(v))));
    g.stroke();
    const height = x => { const f = (x / w) * (e.length - 1); const i = Math.max(0, Math.min(e.length - 2, Math.floor(f))); return yOf(e[i] + (e[i + 1] - e[i]) * (f - i)); };
    this.#scale(g, w, hgt, wide);
    // The finish: a chequered post across the road, where it is in view.
    const fx = this.finish > 0 && (z ? xOf(this.finish) : (place(r, this.finish).x / r.total) * w);
    if (fx !== false && fx >= 0 && fx <= w) flag(g, Math.min(w - 4, Math.max(4, fx)), hgt);
    // The riders, a dot each with the first letter of the name, on the road,
    // the first ringed yellow and me ringed dark. Too close together to tell
    // apart, they lie side by side as beads, front on the right, about where
    // they ride. A thin line down from me.
    const R = Math.max(6, Math.min(9, hgt / 3.6));
    const front = Math.max(...riders.map(o => o.d));
    const dots = beads(riders.map(o => ({ ...o, x: xOf(o.d), lead: riders.length > 1 && o.d === front })).filter(o => o.x >= -R && o.x <= w + R), R * 1.8, R, w - R);
    const mine = dots.find(o => o.me);
    if (mine) {
      g.strokeStyle = INK;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(mine.x, 0);
      g.lineTo(mine.x, hgt);
      g.stroke();
    }
    for (const o of [...dots.filter(o => !o.me), ...dots.filter(o => o.me)]) {
      dot(g, o.x, Math.max(R + 1, height(o.x) - R - 1), R, JERSEYS[o.color] || '#888888', o.me ? INK : o.lead ? LEAD : '#fff',
        ([...(o.name || '').trim()][0] || '').toUpperCase(), o.me);
    }
  }

  // How far is how wide: a bar of a round length, bottom right.
  #scale(g, w, hgt, metres) {
    const m = scale(metres);
    const len = (m / metres) * w;
    const text = length(m);
    g.font = '700 11px Overpass, system-ui, sans-serif';
    const tw = g.measureText(text).width;
    const x1 = w - 6;
    const x0 = x1 - len;
    const y = hgt - 5;
    g.fillStyle = 'rgba(255, 255, 255, .85)';
    g.beginPath();
    g.roundRect(x0 - tw - 10, y - 13, len + tw + 14, 16, 4);
    g.fill();
    g.fillStyle = INK;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'right';
    g.fillText(text, x0 - 4, y);
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0, y - 7);
    g.lineTo(x0, y - 2);
    g.lineTo(x1, y - 2);
    g.lineTo(x1, y - 7);
    g.stroke();
  }
}

// Dots at x, moved apart as little as may be so that no two are closer than
// gap, in their order, and kept between lo and hi.
export function beads(dots, gap, lo = -Infinity, hi = Infinity) {
  const sorted = [...dots].sort((a, b) => a.x - b.x);
  const runs = [];
  for (const o of sorted) {
    runs.push({ all: [o], at: o.x });
    // A run sits where its dots want to be on average.
    while (runs.length > 1) {
      const [p, q] = runs.slice(-2);
      if (p.at + p.all.length * gap <= q.at) break;
      const all = [...p.all, ...q.all];
      runs.splice(-2, 2, { all, at: all.reduce((s, d, i) => s + d.x - i * gap, 0) / all.length });
    }
  }
  const out = runs.flatMap(r => {
    const at = Math.max(lo, Math.min(hi - (r.all.length - 1) * gap, r.at));
    return r.all.map((d, i) => ({ ...d, x: at + i * gap }));
  });
  // Held in at the edges, a run may push into the next: apart once more.
  for (let i = 1; i < out.length; i++) out[i].x = Math.max(out[i].x, out[i - 1].x + gap);
  for (let i = out.length - 2; i >= 0; i--) out[i].x = Math.min(out[i].x, out[i + 1].x - gap);
  return out;
}

// A finish post: black and white squares from the road to the top.
function flag(g, x, hgt) {
  const sq = 4;
  for (let y = 0, i = 0; y < hgt; y += sq, i++) {
    g.fillStyle = i % 2 ? '#fff' : INK;
    g.fillRect(x - sq, y, sq, sq);
    g.fillStyle = i % 2 ? INK : '#fff';
    g.fillRect(x, y, sq, sq);
  }
}

function dot(g, x, y, r, fill, ring, letter, me) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = me ? 3 : 2;
  g.strokeStyle = ring;
  g.stroke();
  if (!letter) return;
  g.fillStyle = inkOn(fill);
  g.font = `800 ${Math.round(r * 1.25)}px Overpass, system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(letter, x, y + 1);
}
// Only when the text changes, so that a screen reader is not kept busy.
function fill2(el, ...kids) {
  const probe = h('span', {}, ...kids);
  if (probe.innerHTML === el.innerHTML) return;
  el.replaceChildren(...probe.childNodes);
}
