// The road as a height profile: the next two kilometres with who rides
// there, or, after a tap, the whole route. Above it the slope, the VAM, and
// what comes: the top, the next climb, or how far round.
import { ahead, outlook, place } from '../engine/route.js';
import { JERSEYS, T, fmt, h } from '../ui.js';

const BACK = 150; // m behind me in the near view
const LEN = 1850; // ... and ahead
const STEP = 10;
// Slope colours, as on the signs of a climb: steeper is warmer.
export const SLOPE = [[0.08, '#d64532'], [0.05, '#f0883e'], [0.02, '#f2c94c'], [-0.02, '#b7d8a4'], [-1, '#b9d8ea']];
const colour = g => SLOPE.find(([from]) => g >= from)[1];

const far = m => (m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : fmt.km(m, 1) + ' km');

export class Course {
  // route: with heights. zoom: 'near' or 'all'; changed(zoom) after a tap.
  constructor(route, { zoom = 'near', changed } = {}) {
    this.route = route;
    this.zoom = zoom;
    this.canvas = h('canvas', { 'aria-hidden': 'true' });
    this.left = h('span', { class: 'c-left' });
    this.right = h('span', { class: 'c-right' });
    this.el = h('button', { type: 'button', class: 'course', 'aria-label': '', onclick: () => { this.zoom = this.zoom === 'near' ? 'all' : 'near'; changed?.(this.zoom); this.last && this.update(this.last); } },
      h('span', { class: 'c-top' }, this.left, this.right), this.canvas);
    this.outlook = null;
  }

  // d: where I am; others: [{d, color}]; vam: m an hour, or 0.
  update(now) {
    this.last = now;
    const { d, others = [], vam = 0 } = now;
    const r = this.route;
    const o = (this.outlook = outlook(r, d));
    const grade = (ahead(r, d, { back: 10, len: 10, step: 10 }).reduce((a, e, i, all) => (i ? a + e - all[i - 1] : a), 0)) / 20;
    this.el.classList.toggle('all', this.zoom === 'all');
    fill2(this.left, h('b', {}, fmt.num(grade * 100, 1) + '%'), vam >= 100 && grade > 0.015 && h('span', {}, ` VAM ${Math.round(vam / 10) * 10}`));
    let what;
    if (this.zoom === 'all') {
      what = (r.loop ? T(`ronde ${o.lap} · `, `lap ${o.lap} · `) : '') + `${fmt.km(r.loop || !o.back ? r.total - o.toGo : r.total - o.x, 1)} / ${fmt.km(r.total, 1)} km` + (o.back ? T(' terug', ' back') : '');
    } else if (o.top) what = T(`top over ${far(o.top.in)} · ${Math.round(o.top.gain)} m`, `top in ${far(o.top.in)} · ${Math.round(o.top.gain)} m`);
    else if (o.climb && o.climb.in < 3000) what = T(`klim over ${far(o.climb.in)} · ${fmt.num(o.climb.grade * 100, 1)}%`, `climb in ${far(o.climb.in)} · ${fmt.num(o.climb.grade * 100, 1)}%`);
    else if (r.loop) what = T(`ronde ${o.lap} · nog ${far(o.toGo)}`, `lap ${o.lap} · ${far(o.toGo)} to go`);
    else what = o.back ? T(`terug · nog ${far(o.toGo)}`, `back · ${far(o.toGo)} to go`) : T(`nog ${far(o.toGo)} tot het eind`, `${far(o.toGo)} to the end`);
    fill2(this.right, what);
    this.el.setAttribute('aria-label', `${this.left.textContent}, ${what}. ` + (this.zoom === 'near' ? T('Tik voor de hele route.', 'Tap for the whole route.') : T('Tik voor de komende 2 km.', 'Tap for the next 2 km.')));
    this.#draw(d, others);
  }

  #draw(d, others) {
    const c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth;
    const hgt = c.clientHeight;
    if (!w || !hgt) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hgt * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hgt * dpr); }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hgt);
    const r = this.route;
    let e;
    let xOf;
    if (this.zoom === 'near') {
      e = ahead(r, d, { back: BACK, len: LEN, step: STEP });
      xOf = dd => ((dd - d + BACK) / (BACK + LEN)) * w;
    } else {
      const n = Math.max(2, Math.min(r.n, Math.round(w / 2)));
      e = Array.from({ length: n }, (_, i) => r.ele[Math.round((i / (n - 1)) * (r.n - 1))]);
      xOf = dd => (place(r, Math.max(0, dd)).x / r.total) * w;
    }
    const lo = Math.min(...e);
    const span = Math.max(30, Math.max(...e) - lo);
    const yOf = v => hgt - 3 - ((v - lo) / span) * (hgt - 8);
    const px = i => (i / (e.length - 1)) * w;
    const run = this.zoom === 'near' ? STEP : r.total / (e.length - 1);
    for (let i = 0; i + 1 < e.length; i++) {
      // The slope over some 40 m, so that the colours do not flicker.
      const a = Math.max(0, i - 2);
      const b = Math.min(e.length - 1, i + 3);
      g.fillStyle = colour((e[b] - e[a]) / ((b - a) * run));
      g.beginPath();
      g.moveTo(px(i), hgt);
      g.lineTo(px(i), yOf(e[i]));
      g.lineTo(px(i + 1) + 0.5, yOf(e[i + 1]));
      g.lineTo(px(i + 1) + 0.5, hgt);
      g.fill();
    }
    g.strokeStyle = '#14303d';
    g.lineWidth = 2;
    g.beginPath();
    e.forEach((v, i) => (i ? g.lineTo(px(i), yOf(v)) : g.moveTo(px(i), yOf(v))));
    g.stroke();
    const height = x => { const f = (x / w) * (e.length - 1); const i = Math.max(0, Math.min(e.length - 2, Math.floor(f))); return yOf(e[i] + (e[i + 1] - e[i]) * (f - i)); };
    for (const o of others) {
      const x = xOf(o.d);
      if (x < 0 || x > w) continue;
      dot(g, x, height(x) - 6, 5, JERSEYS[o.color] || '#888', '#fff');
    }
    const x = xOf(d);
    g.strokeStyle = '#14303d';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, hgt);
    g.stroke();
    dot(g, x, height(x) - 7, 7, now(this.last), '#14303d');
  }
}

const now = l => l?.color || '#14303d';
function dot(g, x, y, r, fill, ring) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = ring;
  g.stroke();
}
// Only when the text changes, so that a screen reader is not kept busy.
function fill2(el, ...kids) {
  const probe = h('span', {}, ...kids);
  if (probe.innerHTML === el.innerHTML) return;
  el.replaceChildren(...probe.childNodes);
}
