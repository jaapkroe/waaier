// The drawn road, in flat colours and few shapes: the route's own road, as
// it bends and climbs, through the land the map has beside it (or, without
// one, land made up by rule: engine/around.js), with who lives there
// (engine/herds.js) and the riders on it; docs/world3d.md, "The drawn road".
// Its line, camera and lens are the 3D world's (engine/scenery.js). In the
// season, the light and the weather of the ride (sky). Also draws only the
// riders, over street photos.
import { CELL, ROUND, beside, beyond, clip, open } from '../engine/around.js';
import { PATH, bending, leaning } from '../engine/bunch.js';
import { FIELD, GONE, bird as flight, drives, flocks, startles, train } from '../engine/herds.js';
import { passes, pattern } from '../engine/lines.js';
import { Pace } from '../engine/pace.js';
import { place } from '../engine/route.js';
import { blow, lightOf, seasonal, shade, tone } from '../engine/sky.js';
import { BACK, acrossAt, camera, half, lens, pathAt, room } from '../engine/world/camera.js';
import { EX } from '../engine/world/levels.js';
import { animal, bird, coach, house, mill, post, shape, sign, tower, tractor, tree } from './blocks.js';
import { CROPS, colours } from './flat.js';
import { cyclist } from './rider2d.js';
import { lookFor } from './rider3d.js';

const SIGHT = 340; // m: so far the squares of the land are drawn; beyond it only the skyline
const NEAR = 1;    // m: nothing nearer is drawn
const R = Math.ceil(SIGHT / CELL);
// How far off what stands on the land is still drawn, m.
const TO = { tree: 270, house: SIGHT, animal: 230, tractor: 230, coach: SIGHT, vines: 170, post: 110, sign: 170, bird: 150 };

const FADE = 30; // m: over so much of that it comes in
const LONG = 13; // m: half as long as a house that is painted a square at a time

const clock = () => globalThis.performance?.now() || 0;
const frac = v => v - Math.floor(v);
const hash = n => frac(Math.sin(n * 127.1) * 43758.5453);
const rgbOf = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const css = c => `rgb(${c.map(v => Math.round(v)).join()})`;
const toward = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// What a season makes of summer's colours: of the land's, and of the
// leaves'. In winter the broad trees are bare (blocks.js).
const SEASON = {
  spring: { land: ['#98dd78', 0.28], leaf: ['#b4dc62', 0.35] },
  autumn: { land: ['#c9b26c', 0.22], leaf: ['#dd9438', 0.72] },
  winter: { land: ['#b3ab98', 0.6], leaf: ['#9a927c', 0.45] },
};
const SNOW = [238, 242, 245];

// The colours of a sky: each of a clear summer's day as the season, the
// light, a wet road, snow and haze make it, worked out once each. of: 'land'
// or 'leaf', what the season changes; dark: 1, or how light its shade is;
// snow, haze: 0..1, how white, and how far gone into the haze.
export function palette(sky) {
  const L = lightOf(sky), swap = (seasonal(sky.lat) > 0.5 && SEASON[sky.season]) || {}, made = { '': new Map(), land: new Map(), leaf: new Map() };
  const [top, low, haze] = L.drawn.map(c => c.map(v => v * 255));
  const C = (hex, of = '', dark = 1, snow = 0, far = 0) => {
    let all = made[of].get(hex);
    if (!all) made[of].set(hex, all = new Map());
    const key = (Math.round(dark * 40) * 16 + Math.round(snow * 8)) * 64 + Math.round(far * 40);
    let c = all.get(key);
    if (!c) {
      let v = rgbOf(hex);
      if (swap[of]) v = toward(v, rgbOf(swap[of][0]), swap[of][1]);
      v = tone(L, toward(v, SNOW, Math.round(snow * 8) / 8).map(x => (x * Math.round(dark * 40)) / 40));
      all.set(key, c = css(toward(v, haze, Math.round(far * 40) / 40)));
    }
    return c;
  };
  const light = n => shade(L, n).reduce((sum, v) => sum + v, 0);
  return { C, L, top: css(top), low: css(low), season: seasonal(sky.lat) > 0.5 ? sky.season : 'summer', wet: 1 - 0.3 * L.wet, light };
}
const SUMMER = palette({ season: 'summer', time: 'day', weather: 'clear', lat: 52 });

// What the rain makes darker, and which land the seasons change.
const SURFACE = new Set(['path', 'road', 'cobble', 'joint', 'cobble dark', 'cobble light', 'gravel', 'track', 'gravel dark']);
const DAMP = new Set(['deck', 'pavement', 'kerb']); // half as much
const WHITE = new Set(['verge', 'pavement', 't']); // where the snow stays lying
const GROWN = new Set(['grass', 'meadow', 'farm', 'forest', 'town', 'wet', 'orchard', 'park', 'scrub', 'vineyard', 'heath']);

export class World {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.pedal = new Map(); // rider id → angle of the cranks
    this.p = SUMMER; // the colours of the ride's sky
    this.time = 0;   // s, for the rain
    this.life = 0;   // s, for the animals and all else that moves; none for who asked for less motion
    this.still = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.levels = Array.from({ length: 2 * R + 4 }, () => ({ squares: [], low: [], over: [], stands: [] }));
    this.flown = new Map(); // a flock → when it flew up
    this.cam = null;
    this.patience = 14; // ms of a frame for making what comes into sight; the rest, farther off, in the next ones
  }

  // The season, the light and the weather (engine/sky.js's skyOf or skyNow).
  // All colours are worked out anew, so while the weather changes every few
  // seconds.
  setSky(sky) {
    if (this.p !== SUMMER && (sky === this.sky || (sky?.to && clock() < this.turned))) return;
    this.p = sky ? palette(sky) : SUMMER;
    this.sky = sky;
    this.turned = clock() + 4000;
    if (this.land) this.#colours();
  }

  // Whose map the land is made from, '' for land made up by rule.
  get by() { return this.land?.by || ''; }

  // What makes a sound beside the road where the ride is at d (Land.near), looked up again every 20 m.
  beside(d) {
    if (!this.land || !this.route?.lat) return [];
    const at = Math.round(place(this.route, d).x / 20) * 20;
    if (at !== this.heard?.at || this.heard.land !== this.land) this.heard = { at, land: this.land, near: this.land.near(at, this.graze) };
    return this.heard.near;
  }

  // The room across the road at d, for engine/bunch.js; and how far right of the
  // middle of the road who rides `side` m right of the riders' path is. The open road has no path but its middle.
  across(d) { return this.land && this.route?.lat ? acrossAt(this.land.path, this.route, d) : PATH(); }
  #off(d, side = 0) { return this.route?.lat ? pathAt(this.land.path, this.route, d, side) : side; }

  // Nothing drawn: what lies under it shows.
  clear() {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.c.width, this.c.height);
  }

  #open(route) {
    // A road that grows (explore.js) goes on in the same picture.
    if (this.route !== route) this.cam = null;
    this.route = route;
    this.grown = route?.grows;
    this.around = route?.around; // it may come after the road (ride.js)
    this.land = open(route);
    this.flown.clear();
    this.flocks = new Map();
    this.#colours();
  }

  // The region's colours (flat.js) in the light of the sky, and what the
  // blocks are drawn with (blocks.js's pen).
  #colours() {
    const { region: S, rules, style } = this.land, { season, C, L } = this.p, look = this.look = colours(style, rules, S.hill);
    const pen = this.pen = { ctx: this.ctx, region: S, look, eye: null, far: 0, snow: 0, narrow: S.dry, season };
    pen.C = (hex, dark = 1) => C(hex, '', dark, 0, pen.far);
    // Pines, firs and the south's own trees keep their leaves all year.
    pen.green = kind => !!S.leaf[kind] || kind === 'pine' || kind === 'fir';
    pen.leaf = (hex, kind) => C(hex, pen.green(kind) ? '' : 'leaf', 1, pen.snow * 0.25, pen.far);
    // What snow lies on; given: its colour is there as pen.leaf gave it, but for the snow.
    pen.top = (hex, given = false, dark = 1) => (given ? (pen.snow > 0.3 ? C('#eef2f5', '', 1, 0, pen.far) : hex) : C(hex, '', dark, pen.snow, pen.far));
    pen.bare = kind => season === 'winter' && !pen.green(kind);
    pen.poly = this.poly = (p, colour) => this.#poly(p, colour);
    this.foot = (x, y) => this.land.ele(x, y);
    this.snowAt = z => Math.min(1, Math.max(0, (z - L.snow) / 250));
    this.graze = L.snow + 75; // where snow lies nothing grazes
  }

  // How far gone into the haze what is f m off is: in fog soon, on a clear day hardly.
  #haze(f) { return this.p.L.fog ? 1 - Math.exp(-f / 55) : Math.min(0.3, Math.max(0, f - 110) / 800); }

  // s: {route, d, riders: [{id, who, kg, d, color, name, hue, cadence, racing, sprinting, side, lead, me, woman, skin, hair, kit}],
  // eye, bare, dt, past, wider, lines, frame, horizon, center}
  // dt: s since the picture before, at most 0.2; past: all of them, also after a pause.
  // lines: those across the road (engine/lines.js).
  // side and eye: metres right of the riders' path, of a rider and of the camera.
  // wider: m further back, for the wide view. frame: the part of the picture
  // the numbers leave free; or, on the home page, horizon and center: where
  // the horizon and the road are in it, 0..1 of its height and width.
  draw(s) {
    const { c, ctx } = this, w = c.clientWidth, h = c.clientHeight, dt = s.dt || 0, now = clock();
    if (!w || !h) return;
    // As sharp as the screen, or less where this device does not keep up (Pace).
    const most = Math.min(2, devicePixelRatio || 1);
    if (this.pace?.steps.at(-1) !== most) this.pace = new Pace([0.75, 1, 1.5, 2].filter(x => x < most).concat(most));
    this.pace.frame((s.past ?? dt) * 1000, now);
    const ratio = this.pace.step;
    if (c.width !== Math.round(w * ratio)) c.width = Math.round(w * ratio);
    if (c.height !== Math.round(h * ratio)) c.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!this.land || this.route !== s.route || this.around !== s.route?.around || this.grown !== s.route?.grows) this.#open(s.route);
    // Made for the part the numbers leave free (over photos: all of it).
    const level = s.bare || s.horizon, more = Math.max(0, s.wider || 0);
    const fr = s.horizon ? { x: ((s.center || 0.5) - 0.5) * w, y: (s.horizon - 0.5) * h, w, h }
      : !s.bare && s.frame && s.frame.w > 40 && s.frame.h > 40 ? s.frame : { x: 0, y: 0, w, h };
    const cam = this.cam = camera(this.land.place, s.d, this.#off(s.d, s.eye), this.cam, dt || 0.001, room(fr.w, fr.h), BACK + more, half(fr));
    const view = lens(level ? { ...cam, pitch: 0 } : cam, w, h, fr), pitch = level ? 0 : cam.pitch;
    this.v = { x: cam.x, y: cam.y, z: cam.z, ground: cam.ground, sy: Math.sin(cam.yaw), cy: Math.cos(cam.yaw), sp: Math.sin(pitch), cp: Math.cos(pitch), F: view.F,
      mx: fr.x + fr.w / 2, my: fr.y + fr.h / 2, w, h, horizon: view.horizon };
    this.pen.eye = { x: cam.x, y: cam.y, z: cam.ground + (cam.z - cam.ground) / EX };
    this.time += dt;
    if (!this.still) this.life += dt;
    const riders = [];
    for (const r of s.riders) {
      // Where it rides, also round the turn at the end of a road; the open road has no end.
      const { place } = this.land, off = this.#off(r.d, r.side), by = more => (place.ride ? place.ride(r.d + more, off) : { ...place(r.d), x: place(r.d).x + off });
      const p = by(0), { x, y } = p, q = view.project(x, y, p.z);
      const turned = (this.pedal.get(r.id) || 0) + ((r.cadence || 0) / 60) * Math.PI * 2 * dt;
      this.pedal.set(r.id, turned);
      // Leaning into the bend, and as it moves aside; who comes toward me the other way.
      const lean = leaning(r.v || 0, bending(m => by(m).dir), r.ay) * Math.cos(p.dir - cam.yaw);
      if (q && q[2] < 125) riders.push({ what: 'rider', rider: r, x, y, z: p.z, r: 0.45, q, turned, lean });
    }
    if (s.bare) {
      ctx.clearRect(0, 0, w, h);
      for (const o of riders.sort((a, b) => b.q[2] - a.q[2])) this.#rider(o, o.q[0], o.q[1], o.q[3]);
    } else {
      this.#sky(s);
      this.#land(s, riders);
    }
    // Who was drawn where, for the checks.
    c.riders = riders.map(({ rider, q }) => ({ id: rider.id, x: q[0], y: q[1], k: q[3] }));
    names(ctx, riders.map(({ rider, q }) => ({ r: rider, q })), w, more > 5);
    if (!s.bare) rain(ctx, w, h, this.p.L, this.time, aslant(this.sky?.wind, cam.yaw));
  }

  // A flat shape on the land, [x, y, z, ...], cut where it comes too near. colour:
  // or, in fog, of how far gone into the haze it is, so that it goes on into
  // it evenly from its near end to its far one.
  #poly(p, colour) {
    const { x, y, z, ground, sy, cy, sp, cp, F, mx, my, w, h } = this.v, { ctx } = this, n = p.length / 3;
    let behind = 0;
    for (let i = 0; i < n; i++) {
      const dx = p[3 * i] - x, dy = p[3 * i + 1] - y, dz = ground + (p[3 * i + 2] - ground) * EX - z, f = dx * sy + dy * cy;
      A[i] = dx * cy - dy * sy; B[i] = dz * cp - f * sp; D[i] = f * cp + dz * sp;
      if (D[i] < NEAR) behind++;
    }
    if (behind === n) return;
    // Its corners in the picture, and where its edges come before the eye: X, Y and how far, E.
    let m = 0;
    for (let i = 0; i < n; i++) {
      const j = i ? i - 1 : n - 1;
      if (behind && D[i] < NEAR !== D[j] < NEAR) {
        const t = (NEAR - D[j]) / (D[i] - D[j]);
        X[m] = mx + (F * (A[j] + (A[i] - A[j]) * t)) / NEAR; Y[m] = my - (F * (B[j] + (B[i] - B[j]) * t)) / NEAR; E[m++] = NEAR;
      }
      if (D[i] >= NEAR) { X[m] = mx + (F * A[i]) / D[i]; Y[m] = my - (F * B[i]) / D[i]; E[m++] = D[i]; }
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, far = 0, by = 0;
    for (let i = 0; i < m; i++) {
      const u = X[i], v = Y[i];
      if (u < x0) x0 = u;
      if (u > x1) x1 = u;
      if (v < y0) { y0 = v; far = E[i]; }
      if (v > y1) { y1 = v; by = E[i]; }
    }
    if (m < 3 || x1 < 0 || x0 > w || y1 < 0 || y0 > h) return;
    if (typeof colour === 'function') {
      const up = colour(this.#haze(far)), down = colour(this.#haze(by));
      if (up !== down) {
        // Down the picture 1/depth goes evenly, on a flat shape.
        const grad = ctx.createLinearGradient(0, y0, 0, y1);
        for (const t of [0, 0.12, 0.35, 1]) grad.addColorStop(t, colour(this.#haze(1 / ((1 - t) / far + t / by))));
        colour = grad;
      } else colour = up;
    }
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(X[0], Y[0]);
    for (let i = 1; i < m; i++) ctx.lineTo(X[i], Y[i]);
    ctx.fill();
  }

  // Where a way over the horizon is on the screen: a rad from the north, as steep up as `up`.
  #way(a, up) {
    const { sy, cy, sp, cp, F, mx, my } = this.v, s = Math.sin(a), c = Math.cos(a), ahead = c * cy + s * sy, f = ahead * cp + up * sp;
    return f < 0.12 ? null : [mx + (F * (s * cy - c * sy)) / f, my - (F * (up * cp - ahead * sp)) / f];
  }

  // The sky, its clouds and birds, and the land all round to the horizon.
  #sky(s) {
    const { ctx, p: { L, C, top, low }, v: { w, h, horizon, F, ground }, land, look, cam } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(10, horizon));
    sky.addColorStop(0, top);
    sky.addColorStop(1, low);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    // Clouds of blocks: more under a grey sky, and greyer; warmer in the evening.
    const { n, grey, warm } = L.clouds, c = toward(toward([255, 255, 255], [196, 204, 211], grey), [255, 226, 196], warm * (1 - grey));
    ctx.fillStyle = `rgba(${c.map(Math.round).join()},${0.88 - 0.43 * Math.min(1, Math.max(0, grey - 0.8) * 10)})`;
    for (let i = 0; i < n * 2; i++) {
      // As their number grows the last ones do.
      const q = this.#way(hash(i) * 6.283 + this.life * 0.0012, 0.12 + 0.36 * hash(i + 40)), r = F * (0.02 + 0.045 * hash(i + 9)) * Math.min(1, (n * 2 - i) / 6);
      if (!q || q[0] < -4 * r || q[0] > w + 4 * r) continue;
      const lead = hash(i + 70) < 0.5 ? 1 : -1;
      const blocks = [[-2, 0, 4, 0.75], [-1.2 * lead - (lead < 0 ? 2.2 : 0), -0.6, 2.2, 0.62], [0.1 * lead - (lead < 0 ? 1.2 : 0), -1, 1.2, 0.42]];
      for (const [a, b, l, t] of blocks) ctx.fillRect(q[0] + a * r, q[1] + b * r, l * r, t * r);
    }
    // In fog nothing far off is seen.
    if (L.fog) { ctx.fillStyle = C('#ffffff', '', 1, 0, 1); ctx.fillRect(0, horizon - 2, w, h - horizon + 2); return; }
    const round = land.skyline(land.endless ? 0 : this.#along(s.d), ground + (this.v.z - ground) / EX, L.snow), from = Math.floor(((cam.yaw * 180) / Math.PI - 80) / 5),
      step = (2 * Math.PI) / ROUND;
    const ridge = (list, colour, blocks) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      let open = false, last = 0, was = null;
      for (let i = 0; i <= 32; i++) {
        const q = (((from + i) % ROUND) + ROUND) % ROUND, e = list[q];
        const at = e === null ? null : this.#way((from + i) * step, e);
        if (!at) { if (open) { ctx.lineTo(last, h); open = false; } was = null; continue; }
        if (!open) { ctx.moveTo(at[0], h); open = true; }
        // The trees on it, where it is not steep: blocks, five to a step.
        if (blocks && was && Math.abs(at[1] - was[1]) < blocks * 2) for (let b = 0; b < 5; b++) {
          const x0 = was[0] + ((at[0] - was[0]) * b) / 5, x1 = was[0] + ((at[0] - was[0]) * (b + 1)) / 5,
            y = was[1] + ((at[1] - was[1]) * (b + 0.5)) / 5 - blocks * (0.3 + hash(q * 5 + b));
          ctx.lineTo(x0, y); ctx.lineTo(x1, y);
        } else ctx.lineTo(at[0], at[1]);
        last = at[0]; was = at;
      }
      if (open) ctx.lineTo(last, h);
      ctx.fill();
    };
    // One side of each top in the shade, down to foot(the top, where it ends).
    const shades = (list, colour, foot) => {
      for (let i = 0; i <= 32; i++) {
        const at = k => (((from + i + k) % ROUND) + ROUND) % ROUND;
        if (list[at(0)] <= list[at(-1)] || list[at(0)] < 0.02) continue;
        let k = 0;
        while (k < 4 && list[at(k + 1)] < list[at(k)]) k++;
        const down = foot(at(0), at(k), list);
        if (!k || down === null) continue;
        const p = [...Array.from({ length: k + 1 }, (_, n) => this.#way((from + i + n) * step, list[at(n)])), this.#way((from + i + k * 0.45) * step, down)];
        if (p.every(Boolean)) shape(ctx, colour, ...p.flat());
      }
    };
    if (round.far) {
      const { far, snow } = round, low = snow && far.map((v, q) => v - snow[q]);
      ridge(far, C(snow ? '#f4f8fb' : look.off));
      if (snow) ridge(low, C(look.off));
      if (snow) shades(far, C('#d3e0ea'), q => (snow[q] ? low[q] : null));
      shades(low || far, C(look.off, '', 0.95), (q, r, list) => Math.min(list[r], list[q] * 0.4));
    }
    // The hills round us have the snow that lies where we are.
    const grad = ctx.createLinearGradient(0, horizon, 0, horizon + F * 0.35), white = this.snowAt(ground), near = C(look.near, 'land', 1, white * 0.9);
    grad.addColorStop(0, near);
    grad.addColorStop(1, C(look.down, 'land', 1, white * 0.9));
    ridge(round.near, grad, land.region.hill ? 0 : F * 0.013);
    if (land.region.hill) shades(round.near, C(look.near, 'land', 0.95, white * 0.8), (q, r, list) => Math.min(list[r], list[q] * 0.35));
    // The sea, a lake or a wide river: from shore to shore, a point where it ends.
    for (let i = 0, run = []; round.sea && i <= 33; i++) {
      const at = k => (((from + k) % ROUND) + ROUND) % ROUND, mid = k => (round.sea[at(k)] + round.coast[at(k)]) / 2;
      const p = i < 33 && round.sea[at(i)] !== null && this.#way((from + i) * step, round.sea[at(i)]);
      if (p) {
        if (!run.length && i) run.push([this.#way((from + i - 0.5) * step, mid(i))]);
        run.push([p, this.#way((from + i) * step, round.coast[at(i)])]);
      } else if (run.length) {
        if (i < 33) run.push([this.#way((from + i - 0.5) * step, mid(i - 1))]);
        const all = [...run.map(q => q[0]), ...run.map(q => q[1]).filter(Boolean).reverse()].filter(Boolean);
        if (all.length > 2) shape(ctx, C('#93c2da'), ...all.flat());
        run = [];
      }
    }
    if (!land.region.hill) this.#landmarks(near, F, round.near);
    // Wind turbines and the like, far over the land.
    for (const o of land.towers.map(t => ({ t, f: (t.x - cam.x) * this.v.sy + (t.y - cam.y) * this.v.cy })).filter(o => o.f > 40 && o.f < 1700).sort((a, b) => b.f - a.f)) {
      const { x, y, kind, high } = o.t, k = F / o.f, q = this.#way(Math.atan2(x - cam.x, y - cam.y), 0);
      if (!q || q[0] < -100 * k || q[0] > w + 100 * k) continue;
      this.pen.far = Math.min(0.45, o.f / 2600);
      tower(this.pen, kind, q[0], Math.max(q[1], horizon) + 1, k * EX, high, this.life + x);
    }
    // Birds on their way, in a V.
    for (let i = 0; i < 3; i++) {
      const q = this.#way(hash(i + 3 + Math.floor(s.d / 900)) * 6.283 + this.life * 0.012 * (i % 2 ? 1 : -1), 0.13 + 0.12 * hash(i + 23)), k = F / 75,
        m = 3 + Math.floor(hash(i + 5) * 5);
      this.pen.far = 0.1;
      if (q) for (let b = 0; b < m; b++) bird(this.pen, q[0] + (b - m / 2) * 1.5 * k, q[1] + Math.abs(b - (m - 1) / 2) * 0.8 * k, k, Math.sin(this.life * 8 + b * 1.7) || 0.4);
    }
  }

  // d on the route itself, as ridden there and back or round and round; the
  // open road just goes on.
  #along(d) {
    return this.land.endless ? d : place(this.route, d).x;
  }

  // Far off in flat land a church here and there, and in the Low Countries a mill.
  #landmarks(colour, F, ridge) {
    const mills = ['NL', 'BE'].includes(this.land.country), { ctx } = this;
    for (let i = 0; i < 26; i++) {
      const a = (i + 0.15 + 0.7 * hash(i + 31)) * 0.2417, n = Math.round((a * ROUND) / 2 / Math.PI) % ROUND, q = this.#way(a, ridge[n]), r = hash(i + 57);
      if (!q || r > 0.62) continue;
      const [x, y] = q, u = F * (0.04 + 0.025 * hash(i + 91));
      ctx.fillStyle = colour;
      if (mills && r < 0.24) { mill(ctx, x, y, u * 0.85, colour, colour, this.life); continue; }
      ctx.fillRect(x, y - u * 0.42, u * 0.75, u * 0.42);
      ctx.fillRect(x - u * 0.2, y - u * 0.72, u * 0.24, u * 0.72);
      ctx.beginPath(); ctx.moveTo(x - u * 0.24, y - u * 0.72); ctx.lineTo(x - u * 0.08, y - u * 1.35); ctx.lineTo(x + u * 0.08, y - u * 0.72); ctx.fill();
    }
  }

  // The land. Nothing on one square of it can hide anything on another that
  // lies farther both ways from the camera's, or as far one way: so from the
  // farthest in, by how many squares off they are, across and along together,
  // first the ground, then all that lies on it, and then what stands there.
  // That is right whatever the heights, for the leg of a hairpin above or
  // below too.
  #land(s, riders) {
    const { land, levels, look, pen, p: { L }, v: { x: ex, y: ey, sy, cy, mx, w, F } } = this;
    const ez = pen.eye.z, I = Math.floor(ex / CELL), J = Math.floor(ey / CELL), wide = Math.max(mx, w - mx) / F, slant = Math.hypot(1, wide);
    const sight = L.fog ? 180 : SIGHT;
    for (const l of levels) { l.squares.length = 0; l.low.length = 0; l.over.length = 0; l.stands.length = 0; }
    // As near as what stands there comes: after the nearest square it is on.
    const off = (a, b, i) => Math.max(0, Math.floor(a / CELL) - i, i - Math.floor(b / CELL)), near = (x, y, r) => off(x - r, x + r, I) + off(y - r, y + r, J);
    // Whether [x, y, z] is behind our road's edge from here: that comes before that road is painted.
    const below = (edge, [x, y, z]) => {
      const a = beyond(edge, ex, ey), t = a / (a - beyond(edge, x, y));
      return a < 0 && ez + (z - ez) * t < beside(edge, ex + (x - ex) * t, ey + (y - ey) * t);
    };
    const put = (n, o, low) => levels[Math.min(levels.length - 1, n)][low ? 'low' : 'stands'].push(o), to = p => Math.abs(p.i - I) + Math.abs(p.j - J);
    const stand = o => {
      const dx = o.x - ex, dy = o.y - ey, f = o.f = dx * sy + dy * cy, side = Math.abs(dx * cy - dy * sy), r = o.r || 1;
      if (f + r < NEAR || f > Math.min(sight, TO[o.what] || SIGHT) || side - wide * f > (r + 3) * slant || (o.s < 1 && f > 45)) return;
      // A house near by, or a long one, comes with each square it stands on, what of it is there.
      if (o.parts?.length > 1 && (r > LONG || f < 60)) {
        for (const part of o.parts) put(to(part), { what: 'house', whole: o, part, f: (part.x - ex) * sy + (part.y - ey) * cy }, !!part.road && below(part.road, part.foot));
        return;
      }
      // A square's paint goes on up to 0.9 m past it.
      const low = !!o.road && below(o.road, o.foot || [o.x, o.y, o.z]);
      put(o.parts ? Math.min(...o.parts.map(to)) : near(o.x, o.y, low ? 0 : o.near ?? Math.max(1, r)), o, low);
    };
    // From near to far, so that where there is much to make at once (the first
    // frame, a jump) the near land is there first. A picture that stands still has it all.
    const until = s.dt ? clock() + this.patience : Infinity, late = n => n > 4 && clock() > until;
    for (let n = 0, busy = false; n <= 2 * R; n++) {
      busy ||= late(n);
      for (let a = -Math.min(n, R); a <= Math.min(n, R); a++) for (let up = 1; up > -2; up -= 2) {
        const b = up * (n - Math.abs(a));
        if (b > R || b < -R || (!b && up < 0)) continue;
        const i = I + a, j = J + b, dx = (i + 0.5) * CELL - ex, dy = (j + 0.5) * CELL - ey, f = dx * sy + dy * cy;
        // Just beside the picture, or behind it: only what is long enough to reach into it.
        const past = Math.abs(dx * cy - dy * sy) - wide * Math.max(f, 0), out = past > 26 || f < -15;
        if (f > sight || past > 60 || f < -60) continue;
        const o = land.square(i, j, busy);
        if (!o) continue;
        if (out) { for (const t of o.stands) if (t.r > LONG) stand(t); continue; }
        o.f = f;
        levels[n].squares.push(o);
        for (const t of o.stands) stand(t);
      }
    }
    const N = Math.ceil(TO.animal / FIELD), a0 = Math.floor(ex / FIELD), b0 = Math.floor(ey / FIELD);
    for (let n = 0; n <= N; n++) for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== n) continue;
      for (const o of land.field(a0 + a, b0 + b, late(n + 4)) || []) {
        if (o.z > this.graze) continue;
        if (o.what === 'tractor') { const at = drives(o, this.life); stand({ ...o, ...at, z: land.ele(at.x, at.y) }); } else stand(o);
      }
    }
    this.#birds(s, stand);
    for (const [k, points] of land.tracks.entries()) {
      if (Math.hypot(points[0][0] - ex, points[0][1] - ey) > 1500) continue;
      train(points, this.life, hash(k)).forEach(([x, y, dir], q, all) => stand({ what: 'coach', x, y, dir, z: land.ele(x, y) + 0.2, r: 8, front: !q || q === all.length - 1 }));
    }
    for (const o of riders) stand(o);
    this.#across(s, near);
    // Whether one looks up at a leg of our road, over us, from below its edge.
    const above = ([, , , edge]) => edge && beyond(edge, ex, ey) > 0 && ez < beside(edge, ex, ey);
    // From far to near.
    for (let n = levels.length - 1; n >= 0; n--) {
      const { squares, low, over, stands } = levels[n];
      for (const o of squares) {
        const { i, j, z, k } = o;
        let two = look.ground[k];
        // Corn on a field, or grass where it has animals.
        if (k === 'farm') {
          const a = Math.floor(i / 4), b = Math.floor(j / 4);
          two = land.field(a, b, true)?.some(t => t.what === 'animal') ? look.ground.meadow : CROPS[Math.floor(hash(a * 31 + b * 17) * CROPS.length)];
        }
        // Its corners, and the way it faces, once.
        if (!o.quad) {
          const x = i * CELL, y = j * CELL, m = 0.2, e = (z[1] + z[2] - z[0] - z[3]) / 40, u = (z[2] + z[3] - z[0] - z[1]) / 40, l = Math.hypot(e, u, 1);
          o.quad = [x - m, y - m, z[0], x + CELL + m, y - m, z[1], x + CELL + m, y + CELL + m, z[2], x - m, y + CELL + m, z[3]];
          o.faces = [-e / l, -u / l, 1 / l];
        }
        // Its colours stay as they are while the sky does, and how far into the haze it is (in palette's steps); but near by in fog.
        const step = L.fog && o.f < 120 ? -1 : Math.round(this.#haze(o.f) * 40);
        if (step < 0 || o.step !== step || o.sky !== this.p || o.two !== two) Object.assign(o, { step, sky: this.p, two, inks: this.#inks(o, two, step) });
        this.#poly(o.quad, o.inks[0]);
      }
      // A tree behind a house that comes that early comes before it.
      const by = low.reduce((f, o) => (o.what === 'house' ? Math.min(f, o.f) : f), Infinity);
      if (by < Infinity) low.push(...stands.filter(o => o.what === 'tree' && o.f > by));
      if (low.length > 1) low.sort((a, b) => b.f - a.f);
      for (const o of low) this.#stand(o, sight);
      for (const o of squares) if (o.flats.length) {
        // One looks up at a leg of our road over us: its bank comes after its surface, and both before the rest of our road.
        const { flats, inks } = o, legs = flats.some(above) && new Set(flats.filter(above).map(f => f[4]));
        const rank = n => { const f = flats[n]; return f[4] === undefined ? 0 : !legs.has(f[4]) ? 3 : above(f) ? 2 : 1; };
        const order = legs && flats.map((_, n) => n).sort((a, b) => rank(a) - rank(b));
        for (let q = 0; q < flats.length; q++) {
          const n = order ? order[q] : q, f = flats[n];
          if (o.f > f[2] + 10 || (f[0] === 'fence' && s.horizon)) continue; // no fence behind the home page's buttons
          this.#poly(f[1], inks[n + 1]);
        }
      }
      for (const [colour, p] of over) this.#poly(p, colour);
      if (stands.length > 1) stands.sort((a, b) => b.f - a.f);
      for (const o of stands) if (!(o.what === 'tree' && o.f > by)) this.#stand(o, sight);
    }
    pen.far = 0;
  }

  // The colours (#poly's) of a square and of each of its flats, step 40ths into the haze; below 0: evenly further into it.
  #inks({ i, j, k, z, faces, flats }, two, step) {
    const { land, look, p: { C, wet, light } } = this, water = k === 'water', of = GROWN.has(k) ? 'land' : '', snow = water ? 0 : this.snowAt((z[0] + z[2]) / 2);
    const ink = (hex, of, dark, snow) => (step < 0 ? h => C(hex, of, dark, snow, h) : C(hex, of, dark, snow, step / 40));
    // Lighter and darker by the way it slopes, against the sun of the ride.
    const lit = water ? 1 : Math.min(1.12, Math.max(0.76, 1 + 0.55 * (light(faces) / light([0, 0, 1]) - 1)));
    return [ink(two[(land.endless ? j : i + j) & 1], of, lit, snow), ...flats.map(([what]) => (what === 'bank'
      ? ink(water ? look.ground.grass[1] : two[1], water ? 'land' : of, 0.93, snow)
      : ink(look.paint[what], what === 'verge' ? 'land' : '', SURFACE.has(what) ? wet : DAMP.has(what) ? (1 + wet) / 2 : 1, WHITE.has(what) ? snow : 0)))];
  }

  // One of what stands on the land; where one first sees it, it comes in bit by bit.
  #stand(part, sight) {
    const o = part.whole || part;
    this.pen.poly = part.whole ? this.#within(part.part) : this.poly;
    const { ctx } = this, there = Math.min(1, (Math.min(sight, TO[o.what] || SIGHT) - o.f) / FADE);
    if (there < 1) ctx.globalAlpha = Math.max(0.02, there);
    this.#paint(o);
    if (there < 1) ctx.globalAlpha = 1;
  }

  // What draws of the shapes of a house only what is on the square of one of its parts, each cut to that once.
  #within(part) {
    const { i, j } = part, cuts = (part.cuts ||= new Map());
    return (p, colour) => {
      let q = cuts.get(p);
      if (q === undefined) cuts.set(p, q = onSquare(p, i, j));
      return q ? this.#poly(q, colour) : false;
    };
  }

  // It, where it stands.
  #paint(o) {
    const { pen, ctx, land, v: { x, y, z, ground, sy, cy, sp, cp, F, mx, my, w } } = this;
    pen.far = this.#haze(o.f);
    pen.snow = this.snowAt(o.z);
    if (o.what === 'house') { house(pen, o, o.f, this.foot); return; }
    if (o.what === 'coach') { coach(pen, o.x, o.y, o.dir, o.z, o.front, land.country); return; }
    if (o.what === 'vines') {
      const c = pen.leaf('#7f9f56'), t = pen.leaf('#95b268');
      this.#poly([o.x0, o.y0, o.z0, o.x1, o.y1, o.z1, o.x1, o.y1, o.z1 + 1.2, o.x0, o.y0, o.z0 + 1.2], c);
      if (o.f < 60) this.#poly([o.x0, o.y0, o.z0 + 0.9, o.x1, o.y1, o.z1 + 0.9, o.x1, o.y1, o.z1 + 1.2, o.x0, o.y0, o.z0 + 1.2], t);
      return;
    }
    const dx = o.x - x, dy = o.y - y, dz = ground + (o.z - ground) * EX - z, f0 = dx * sy + dy * cy, f = f0 * cp + dz * sp;
    if (f < NEAR) return;
    const k = F / f, px = mx + (dx * cy - dy * sy) * k, py = my - (dz * cp - f0 * sp) * k;
    if (o.what === 'rider') { this.#rider(o, px, py, k); return; }
    const reach = (o.s || 3) * k;
    if (px < -reach || px > w + reach) return;
    // Which way it goes, as seen from here.
    const side = o.dir === undefined ? 0 : Math.sin(o.dir - Math.atan2(dx, dy));
    if (o.what === 'tree') tree(pen, o.kind, px, py, k * o.s, o.seed);
    else if (o.what === 'animal') animal(pen, o.kind, px, py, k * 1.25, side, o.seed, this.life);
    else if (o.what === 'tractor') tractor(pen, px, py, k, side, o.colour, this.life);
    else if (o.what === 'bird') bird(pen, px, py - o.up * k, k, o.flap, o.colour);
    else if (o.what === 'post') post(pen, px, py, k, o.n);
    else if (o.what === 'sign') sign(pen, px, py, k, o.name, land.rules.sign);
  }

  #rider({ rider, turned, lean }, x, y, k) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(lean);
    if (rider.ghost) ctx.globalAlpha = 0.42;
    cyclist(ctx, 0, 0, k, lookFor(rider), turned, rider.sprinting);
    ctx.restore();
  }

  // The flocks beside the road, and up and away as one of us comes by.
  #birds(s, stand) {
    const { land, flown, life } = this, len = land.endless ? 2600 : land.total, part = Math.floor(s.d / len);
    for (const n of land.endless ? [part, part + 1] : [0]) {
      if (!this.flocks.has(n)) { if (this.flocks.size > 4) this.flocks.clear(); this.flocks.set(n, flocks(land, d => land.place(d + n * len), len)); }
      for (const f of this.flocks.get(n)) {
        const far = Math.hypot(f.x - this.cam.x, f.y - this.cam.y);
        if (far > TO.bird) { if (far > 400) flown.delete(f); continue; }
        if (!flown.has(f) && !this.still && s.riders.some(r => { if (r.ghost) return false; const p = land.place(r.d); return startles(f, p.x, p.y); })) flown.set(f, life);
        const t = flown.has(f) ? life - flown.get(f) : 0;
        if (t > GONE) continue;
        const z = land.ele(f.x, f.y), colour = f.seed < 0.5 ? '#46525a' : f.seed < 0.8 ? '#6b5a48' : '#ffffff';
        for (let q = 0; q < f.n; q++) { const [x, y, up, flap] = flight(f, q, t); stand({ what: 'bird', x, y, z, up, flap, colour, r: 0.5 }); }
      }
    }
  }

  // The lines across the road.
  #across(s, near) {
    const { land, levels, p: { C, wet } } = this;
    for (const l of s.lines || []) for (const m of passes(s.route, l.at, s.d - 12, s.d + 190)) {
      const { half: hw } = land.own(this.#along(m));
      for (const [o0, o1, f0, f1, colour] of pattern(l, hw)) {
        const [a, b] = [f0, f1].map(f => land.place(m + f)), at = (p, o) => [p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o, p.z + 0.08];
        levels[Math.min(levels.length - 1, near((a.x + b.x) / 2, (a.y + b.y) / 2, hw))].over.push([C(colour, '', wet),
          [...at(a, o0), ...at(b, o0), ...at(b, o1), ...at(a, o1)]]);
      }
    }
  }
}
// A flat shape as far as it lies on square (i, j), a little past its sides; null: not at all.
function onSquare(p, i, j) {
  const m = 0.2, x0 = i * CELL - m, x1 = x0 + CELL + 2 * m, y0 = j * CELL - m, y1 = y0 + CELL + 2 * m;
  let west = 1, east = 1, south = 1, north = 1, all = 1;
  for (let q = 0; q < p.length; q += 3) {
    const a = p[q] < x0, b = p[q] > x1, c = p[q + 1] < y0, d = p[q + 1] > y1;
    west &= a; east &= b; south &= c; north &= d; all &= !(a || b || c || d);
  }
  return all ? p : west || east || south || north ? null : clip(p, i, j, m);
}

// For #poly, over and over: a shape's points from the camera, right, up and ahead, and on the screen.
const [A, B, D, E, X, Y] = Array.from({ length: 6 }, () => new Float64Array(512));

// How far rain goes to the right in the picture for each it falls, in a ride's
// wind for who looks `yaw` rad from the north; without one the same all round.
const SLANT = 0.4; // where the wind is 1 long (sky.js's blow): 2.8 m/s at a rider, and drops fall at some 7
export function aslant(wind, yaw) {
  if (!wind) return -0.18;
  const [x, y] = blow(wind);
  return SLANT * (x * Math.cos(yaw) - y * Math.sin(yaw));
}

// Rain: streaks that fall over all of it, the more and the clearer the harder
// it rains (L.rain). t: s; slant: to the right (aslant).
export function rain(ctx, w, h, L, t, slant) {
  if (!L.rain) return;
  ctx.strokeStyle = `rgba(225,232,240,${0.3 + 0.2 * L.rain})`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  const n = Math.round(Math.min(160, (w * h) / 6000) * L.rain), wide = w + 60;
  for (let i = 0; i < n; i++) {
    const len = 14 + hash(i + 300) * 18, fall = 700 + hash(i + 400) * 500;
    const y = ((hash(i + 200) * (h + len) + t * fall) % (h + len)) - len, x = ((((hash(i + 100) * wide + slant * y) % wide) + wide) % wide) - 30;
    ctx.moveTo(x, y);
    ctx.lineTo(x + len * slant, y + len);
  }
  ctx.stroke();
}

// Spray off the sea in a storm: a mist of fine drops that comes over the road with the wind, in gusts. much: 0..1; slant: as rain's, how far
// it goes to the right for each it falls.
export function spray(ctx, w, h, much, t, slant) {
  const gust = much * Math.max(0, 0.45 + 0.55 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1));
  if (gust < 0.02) return;
  const way = slant < 0 ? -1 : 1, n = Math.round(Math.min(260, (w * h) / 3600) * gust), wide = w + 120;
  ctx.strokeStyle = `rgba(240,246,250,${0.28 + 0.3 * gust})`;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const fast = (900 + hash(i + 700) * 900) * Math.min(1.4, 0.4 + Math.abs(slant)), len = 6 + hash(i + 600) * 16, drop = 0.12 + 0.2 * hash(i + 900);
    const x = (hash(i + 500) * wide + t * fast) % wide, y = (hash(i + 800) * h + x * drop + Math.floor((hash(i + 500) * wide + t * fast) / wide) * 97) % h;
    ctx.moveTo(way > 0 ? x - 60 : w + 60 - x, y);
    ctx.lineTo(way > 0 ? x - 60 + len : w + 60 - x - len, y + len * drop);
  }
  ctx.stroke();
  // And the haze of it.
  ctx.fillStyle = `rgba(226,234,240,${0.1 * gust})`;
  ctx.fillRect(0, 0, w, h);
}

// Where the names go, over [{x, y, k, w, h}], the ones that come first first:
// where a rider's wheels are in the picture, k px to the metre, and how large
// the name is (w none: no name, a head only). Right over its own head, HEAD m
// up; where another's head or name is, over that. [the top of each, or null
// where that is off the picture or further than LIFT m from its own head].
const HEAD = 1.6, BROAD = 0.17, LIFT = 1.6;
export function namesAt(list) {
  const heads = list.map(({ x, y, k }) => ({ a: x - BROAD * k, b: x + BROAD * k, top: y - HEAD * k, low: y - (HEAD - 0.3) * k })), taken = [];
  return list.map(({ x, y, k, w, h, at = x }, i) => {
    if (!w) return null;
    const a = at - w / 2 - 1, b = at + w / 2 + 1, first = y - HEAD * k - h;
    let top = first;
    for (let hit; (hit = [...taken, ...heads.filter((_, j) => j !== i)].find(t => t.a < b && t.b > a && t.top < top + h && t.low > top)); ) top = hit.top - h - 1;
    if (top < 0 || first - top > LIFT * k) return null;
    taken.push({ a, b, top, low: top + h });
    return top;
  });
}

// The riders' names, each over its own head (namesAt), after a dot of the colour
// the rider has on the tiles and the profile (hue), and on a line down to that
// head where it had to go higher. riders: [{r, q: the place in the picture}];
// mine first (only the wide view gives me one), the front rider's, then from
// near to far; in the wide view (small) also of who is small.
export function names(ctx, riders, room, small) {
  const least = small ? 4 : 9, list = riders.filter(({ q }) => q[0] >= 0 && q[0] <= room)
    .sort((a, b) => !!b.r.me - !!a.r.me || !!b.r.lead - !!a.r.lead || a.q[2] - b.q[2]).map(({ r, q: [x, y, , k] }) => {
      if (!r.name || (!r.me && k < least)) return { r, x, y, k };
      const size = Math.max(12, Math.min(17, 0.2 * k));
      ctx.font = `600 ${size}px Overpass, sans-serif`;
      const w = ctx.measureText(r.name).width + size * (r.hue ? 1.85 : 1);
      return { r, x, y, k, size, w, h: size * 1.45, at: Math.max(w / 2 + 4, Math.min(room - w / 2 - 4, x)) };
    });
  ctx.textAlign = 'center';
  const tops = namesAt(list), colour = r => (r.lead ? '#ffd23f' : '#fff');
  tops.forEach((top, i) => { // the lines under all the names
    const { r, x, y, k, h } = list[i], line = y - HEAD * k - top - h;
    ctx.fillStyle = colour(r);
    if (top !== null && line > 1) ctx.fillRect(x - 1, top + h, 2, line);
  });
  tops.forEach((top, i) => {
    if (top === null) return;
    const { r, size, w, h, at } = list[i];
    ctx.fillStyle = colour(r);
    ctx.beginPath();
    ctx.roundRect(at - w / 2, top, w, h, 4);
    ctx.fill();
    ctx.fillStyle = '#14303d';
    ctx.font = `600 ${size}px Overpass, sans-serif`;
    ctx.fillText(r.name, at + (r.hue ? size * 0.42 : 0), top + size * 1.06);
    if (!r.hue) return;
    ctx.fillStyle = r.hue;
    ctx.strokeStyle = 'rgba(20,48,61,.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(at - w / 2 + size * 0.75, top + size * 0.72, size * 0.34, 0, 7);
    ctx.fill();
    ctx.stroke();
  });
}
