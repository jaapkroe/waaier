// The globe of the route choice (screens/routes.js) on a canvas: a finger or
// the mouse turns it, two fingers or the wheel bring it closer. A dot for
// each route, in the colour of how hard it is; those close together are one,
// with how many and a ring of their colours. Whoever does not see it has the
// list beside it, which has the routes whose dots are in sight.
import { HARD } from '../engine/choose.js';
import { CLOSEST, NEAR, eye, groups, outlines, over } from '../engine/globe.js';

// FINGER: how far from a dot a tap may be, in px; EUROPE: from where on its
// finer outlines are drawn, NAMES: and the names of the dots; SIDE: the radius
// of the whole globe, of the shorter side; REST_MS: this long still, it rests.
const FINGER = 24, EUROPE = 2.2, NAMES = 9, SIDE = 0.46, TURN_MS = 700, REST_MS = 150;
const DEG = 180 / Math.PI, clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
let land = null; // countries.json as outlines, once fetched
const fetchLand = () => land || fetch('countries.json').then(r => r.json()).then(o => (land = { all: outlines(o.all), europe: outlines(o.europe) })).catch(() => null);

export class Globe {
  // pick(ids): called with the routes of the dot tapped; rest(): once it rests
  // after it was drawn anew. seen: the ids of the routes whose dots are in sight.
  constructor(pick, rest) {
    this.c = document.createElement('canvas');
    this.c.setAttribute('aria-hidden', 'true');
    Object.assign(this, { pick, rest, seen: [], at: [30, 14], zoom: 1, list: [], lit: null, on: '', rode: new Set(), hits: [], held: new Map() });
    const on = (type, fn, o) => this.c.addEventListener(type, fn, o);
    on('pointerdown', e => this.down(e));
    on('pointermove', e => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) on(t, e => this.up(e, t));
    on('wheel', e => { e.preventDefault(); this.nearer(e.deltaY > 0 ? 0.88 : 1.14, e.clientX, e.clientY); }, { passive: false });
    this.size = new ResizeObserver(() => this.draw());
    this.size.observe(this.c);
    Promise.all([fetchLand(), document.fonts?.ready]).then(() => this.draw());
  }

  close() { this.size.disconnect(); cancelAnimationFrame(this.frame); clearTimeout(this.still); }

  // What it shows: list, the routes (choose.js's known); lit, the ids that
  // fit what is asked for; on, the chosen one's; rode, the countries ridden in.
  show(what) { Object.assign(this, what); this.draw(); }

  look([lat, lon], zoom) {
    cancelAnimationFrame(this.frame);
    this.at = [clamp(lat, -80, 80), ((lon + 540) % 360) - 180];
    this.zoom = clamp(zoom, 1, this.most());
    this.draw();
  }

  // k times as close, where the place under [x, y] of the window stays there.
  nearer(k, x, y, [lat, lon] = this.at) {
    const box = this.c.getBoundingClientRect(), r = this.radius(), zoom = clamp(this.zoom * k, 1, this.most()), by = (DEG / r) * (1 - this.zoom / zoom);
    this.look([lat - (y - box.top - box.height / 2) * by, lon + ((x - box.left - box.width / 2) * by) / Math.max(0.3, Math.cos(lat / DEG))], zoom);
  }

  // Turned to a place, in TURN_MS; at once for who wants less motion.
  turn([lat, lon], zoom = this.zoom) {
    const [a, b] = this.at, z = this.zoom, far = ((lon - b + 540) % 360) - 180, t0 = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { this.look([lat, lon], zoom); return; }
    const step = t => {
      const k = clamp((t - t0) / TURN_MS, 0, 1), s = k * k * (3 - 2 * k);
      this.look([a + (lat - a) * s, b + far * s], z * (zoom / z) ** s);
      if (k < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  // ... to where all of these are in sight, and no closer than `most`. Whether that is another view than this one.
  turnTo(list, most = this.most()) {
    if (!list.length) return false;
    const { at, zoom } = over(list.map(x => x.r.at), most), there = zoom < this.zoom * 1.05 && Math.hypot(at[0] - this.at[0], at[1] - this.at[1]) * zoom < 5;
    this.turn(at, zoom);
    return !there;
  }

  // ---------- by finger ----------

  down(e) {
    this.c.setPointerCapture(e.pointerId);
    cancelAnimationFrame(this.frame);
    this.held.set(e.pointerId, [e.clientX, e.clientY]);
    this.from = { x: e.clientX, y: e.clientY, tap: this.held.size === 1 };
  }

  move(e) {
    const was = this.held.get(e.pointerId);
    if (!was) return;
    const two = () => { const [a, b = a] = [...this.held.values()]; return { wide: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
    const { wide } = two(), n = this.held.size;
    this.held.set(e.pointerId, [e.clientX, e.clientY]);
    if (Math.hypot(e.clientX - this.from.x, e.clientY - this.from.y) > 6) this.from.tap = false;
    if (this.from.tap) return;
    const k = DEG / this.radius() / n, [lat, lon] = this.at, now = two();
    this.nearer(wide ? now.wide / wide : 1, now.x, now.y, [lat + (e.clientY - was[1]) * k, lon - ((e.clientX - was[0]) * k) / Math.max(0.3, Math.cos(lat / DEG))]);
  }

  up(e, type) {
    this.held.delete(e.pointerId);
    if (type !== 'pointerup' || !this.from?.tap || this.held.size) return;
    const box = this.c.getBoundingClientRect(), [x, y] = [e.clientX - box.left, e.clientY - box.top], off = g => Math.hypot(g.x - x, g.y - y);
    const g = this.hits.filter(o => off(o) < FINGER).sort((a, b) => off(a) - off(b))[0];
    if (g) this.pick(g.all.map(d => d.id));
  }

  radius() { return Math.min(this.c.clientWidth, this.c.clientHeight) * SIDE * this.zoom; }
  // The zoom where it is as close as it goes.
  most() { return Math.max(1, (CLOSEST * this.zoom) / this.radius()); }

  // ---------- drawing ----------

  draw() {
    const { c, at, zoom } = this, w = c.clientWidth, h = c.clientHeight, sharp = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    if (c.width !== Math.round(w * sharp) || c.height !== Math.round(h * sharp)) { c.width = Math.round(w * sharp); c.height = Math.round(h * sharp); }
    const css = getComputedStyle(c), of = this.colours ||= new Proxy({}, { get: (o, k) => (o[k] ||= css.getPropertyValue(`--${k}`).trim()) }); // the look's, once each
    const g = c.getContext('2d'), see = eye(at), r = this.radius(), [mx, my] = [w / 2, h / 2], ring = (x, y, s) => { g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); };
    g.setTransform(sharp, 0, 0, sharp, 0, 0);
    g.clearRect(0, 0, w, h);
    // The air round it, the sea, the lines of every 30°, the land.
    const air = g.createRadialGradient(mx, my, r, mx, my, r * 1.09);
    air.addColorStop(0, of['globe-air']);
    air.addColorStop(1, 'transparent');
    g.fillStyle = air;
    ring(mx, my, r * 1.09);
    g.fill();
    const sea = g.createRadialGradient(mx - r * 0.35, my - r * 0.4, r * 0.1, mx, my, r);
    sea.addColorStop(0, of['globe-sea']);
    sea.addColorStop(1, of['globe-deep']);
    g.fillStyle = sea;
    ring(mx, my, r);
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = of['globe-line'];
    g.lineWidth = 1;
    g.beginPath();
    const line = (n, place) => {
      for (let i = 0, on = false; i <= n; i++) {
        const [x, y, near] = see(...place(i));
        if (near > 0) g[on ? 'lineTo' : 'moveTo'](mx + x * r, my - y * r);
        on = near > 0;
      }
    };
    for (let a = -180; a < 180; a += 30) line(32, i => [i * 5 - 80, a]);
    for (let a = -60; a <= 60; a += 30) line(72, i => [a, i * 5 - 180]);
    g.stroke();
    const close = zoom > EUROPE && at[0] > 33 && at[1] > -25 && at[1] < 40, home = new Set(this.list.map(x => x.r.land));
    g.strokeStyle = of['globe-edge'];
    g.lineWidth = 0.8;
    for (const [code, p] of land?.[close ? 'europe' : 'all'] || []) {
      let seen = false;
      g.beginPath();
      for (let i = 0; i < p.length; i += 2) {
        const [x, y, near] = see(p[i + 1], p[i]), k = near > 0 ? r : r / (Math.hypot(x, y) || 1); // round the back: along the rim
        seen ||= near > 0;
        g.lineTo(mx + x * k, my - y * k);
      }
      if (!seen) continue;
      g.closePath();
      g.fillStyle = of[this.rode.has(code) ? 'globe-rode' : home.has(code) ? 'globe-home' : 'globe-land'];
      g.fill();
      g.stroke();
    }
    g.restore();
    // The routes: those that do not fit faint and small; the others in groups,
    // the chosen one last, over all.
    const dots = [], mine = o => o.id === this.on;
    for (const { id, hard, like, r: { at: place, name } } of this.list) {
      const [a, b, near] = see(...place), [x, y] = [mx + a * r, my - b * r];
      if (near < 0.1) continue;
      if (!this.lit || this.lit.has(id)) { dots.push({ x, y, id, hard, like, name }); continue; }
      g.fillStyle = of['globe-faint'];
      ring(x, y, 3.5);
      g.fill();
    }
    this.hits = groups(dots, NEAR, mine).sort((a, b) => mine(a.all[0]) - mine(b.all[0]) || a.y - b.y);
    this.seen = this.hits.filter(o => o.x >= 0 && o.x <= w && o.y >= 0 && o.y <= h).flatMap(o => o.all.map(d => d.id));
    clearTimeout(this.still);
    this.still = setTimeout(this.rest, REST_MS);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const { x, y, all } of this.hits) {
      const n = all.length, on = mine(all[0]), size = n > 1 ? 13 + Math.min(9, n * 0.7) : on ? 13 : 9;
      g.fillStyle = n > 1 ? of.ink : of[`hard-${all[0].hard}`];
      ring(x, y, size);
      g.fill();
      if (n > 1) {
        let from = -Math.PI / 2;
        g.lineWidth = 4;
        for (const k of HARD) {
          const to = from + (all.filter(d => d.hard === k).length / n) * Math.PI * 2;
          g.strokeStyle = of[`hard-${k}`];
          g.beginPath();
          g.arc(x, y, size, from, to);
          if (to > from) g.stroke();
          from = to;
        }
      } else {
        g.strokeStyle = on ? of.ink : of.field;
        g.lineWidth = on ? 4 : 2.5;
        g.stroke();
      }
      if (n === 1 && !all[0].like) continue;
      g.fillStyle = of.field;
      g.font = n > 1 ? '800 14px Overpass, sans-serif' : `800 ${on ? 13 : 10}px sans-serif`;
      g.fillText(n > 1 ? n : '♥', x, y + 1);
    }
    this.names(g, of, w);
  }

  // The names: the chosen one's always, the others' from close by, each where
  // it lies over no other name or dot, or not at all.
  names(g, of, w) {
    const boxes = this.hits.map(o => ({ o, l: o.x - 13, r: o.x + 13, t: o.y - 13, b: o.y + 13 }));
    const free = (b, o) => !boxes.some(q => q.o !== o && b.l < q.r && b.r > q.l && b.t < q.b && b.b > q.t);
    g.textAlign = 'left';
    for (const o of [...this.hits].reverse()) {
      const on = o.all[0].id === this.on;
      if (o.all.length > 1 || (!on && this.zoom < NAMES)) continue;
      g.font = on ? '800 17px Overpass, sans-serif' : '600 14px Overpass, sans-serif';
      const wide = g.measureText(o.all[0].name).width + 16;
      const spots = [[19, -14], [-19 - wide, -14], [-wide / 2, -46], [-wide / 2, 18]].map(([x, y]) => ({ l: o.x + x, r: o.x + x + wide, t: o.y + y, b: o.y + y + 28 }))
        .filter(b => b.l > 4 && b.r < w - 4), b = spots.find(q => free(q, o)) || (on && spots[0]);
      if (!b) continue;
      boxes.push(b);
      g.fillStyle = of.paper;
      g.beginPath();
      g.roundRect(b.l, b.t, wide, 28, 7);
      g.fill();
      g.fillStyle = of.ink;
      g.fillText(o.all[0].name, b.l + 8, b.t + 16);
    }
  }
}
