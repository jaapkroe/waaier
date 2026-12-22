// The drawn road: a red cycle path through the polder, or up a mountain,
// over a dam or a bridge with water on both sides, with the riders on it.
// In the season, the light and the weather of the ride (sky). Also draws
// only the riders, over street photos.
import { leaning } from '../engine/bunch.js';
import { passes, pattern } from '../engine/lines.js';
import { heading, spot, turn, waterAt } from '../engine/route.js';
import { lightOf, seasonal, tone } from '../engine/sky.js';

const CAM_BACK = 6.5; // m behind me
const CAM_UP = 2.5;
const WIDE = 1.9;     // half the path
const FAR = 190;
// Slopes look flatter on a screen than on the road: drawn this much steeper.
const STEEP = 2.5;
// The camera leans with the road by this much of the (drawn) slope, so the
// horizon drops as you climb and rises as you go down.
const LEAN = 0.6;

const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

// Below the road the water lies this far, by waterAt: none, a dam, on piers.
const DROP = [0, 2.5, 6];

// What a season makes of summer's colours: the grass, the far hills, the
// leaves. In winter the broad trees and poplars are bare (bare()).
const SEASON = {
  spring: { '#b4d692': '#a9d98a', '#aed28c': '#a3d684', '#b9d89a': '#b0db92', '#5f9a5c': '#7fb85e', '#74ad68': '#93c46c', '#6fae6b': '#8cc26a',
    '#83bd78': '#9fcd7f' },
  autumn: { '#b4d692': '#b9c98a', '#a2c98a': '#a9bd80', '#aed28c': '#b3c486', '#9cc384': '#a2b67c', '#b9d89a': '#bccb92', '#a6cc8c': '#aabd85',
    '#a8c6a6': '#b5b48a', '#8fb68c': '#a39a6c', '#9dbfae': '#aeb29a', '#5f9a5c': '#c9893c', '#74ad68': '#e0a650', '#6fae6b': '#d4b24c', '#83bd78': '#e0c260',
    '#a9cf88': '#b3c486', '#a2ca82': '#a9bd80' },
  winter: { '#b4d692': '#b3ba98', '#a2c98a': '#a6ae8c', '#aed28c': '#adb492', '#9cc384': '#9fa887', '#b9d89a': '#b8bea0', '#a6cc8c': '#a9b190',
    '#a8c98f': '#aab595', '#a8c6a6': '#a9ad9f', '#8fb68c': '#8f9686', '#9dbfae': '#a3a99f', '#a9cf88': '#aab48e', '#a2ca82': '#a3ad88' },
};
const SNOW = [238, 242, 245];
const rgbOf = s => (s[0] === '#' ? [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) : s.match(/\d+/g).map(Number));
const css = c => `rgb(${c.map(v => Math.round(v)).join()})`;

// The colours of a sky: each of summer's by day, as the season, the light,
// a wet road or snow make it; worked out once each. snow: 0..1, how white.
export function palette(sky) {
  const L = lightOf(sky), swap = seasonal(sky.lat) > 0.5 ? SEASON[sky.season] || {} : {};
  const made = new Map();
  const C = (hex, { snow = 0, wet = 1 } = {}) => {
    const key = `${hex}${snow.toFixed(2)}${wet}`;
    if (!made.has(key)) {
      let c = rgbOf(swap[hex] || hex);
      if (snow) c = c.map((v, i) => v + (SNOW[i] - v) * snow);
      made.set(key, css(tone(L, c.map(v => v * wet))));
    }
    return made.get(key);
  };
  const [top, low, haze] = [L.top, L.low, L.haze].map(c => css(c.map(v => v * 255)));
  return { C, L, top, low, haze, hazeRgb: L.haze.map(v => Math.round(v * 255)), bare: sky.season === 'winter' && seasonal(sky.lat) > 0.5,
    wet: L.wet ? 0.7 : 1 };
}
const SUMMER = palette({ season: 'summer', time: 'day', weather: 'clear', lat: 52 });

export class World {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.pedal = new Map(); // rider id → angle of the cranks
    this.lean = 0;          // the camera's slope, smoothed
    this.look = null;       // which way the camera looks: smoothed, and not wrapped round at 360, so the far view never jumps back
    this.land = { at: -1e9, hills: 0 };
    this.p = SUMMER; // the colours of the ride's sky
    this.time = 0;   // s, for the rain
  }

  // The season, the light and the weather (engine/sky.js's skyOf); on the
  // canvas too, for the checks.
  setSky(sky) { this.p = sky ? palette(sky) : SUMMER; this.c.sky = sky; }

  // How hilly the land around d is: 0 a polder, 1 hills. The heights a
  // kilometre each way (round a loop), worked out again every 50 m; and a
  // hilly route as a whole (more than some 10 m up a kilometre) is hills all
  // the way, also on its flatter bits.
  #hills(route, d) {
    if (!route?.lat || route.flat) return 0;
    if (Math.abs(d - this.land.at) < 50) return this.land.hills;
    let lo = Infinity;
    let hi = -Infinity;
    for (let x = -1000; x <= 1000; x += 100) {
      const at = route.loop ? (((d + x) % route.total) + route.total) % route.total : Math.max(0, d + x);
      const e = spot(route, at).ele;
      lo = Math.min(lo, e);
      hi = Math.max(hi, e);
    }
    const here = (hi - lo - 8) / 20;
    const all = ((route.gain / route.total) * 1000 - 4) / 6;
    this.land = { at: d, hills: Math.min(1, Math.max(0, here, all)) };
    return this.land.hills;
  }

  // Nothing drawn: what lies under it shows.
  clear() {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.c.width, this.c.height);
  }

  // s: {route, d, riders: [{id, who, kg, d, color, name, cadence, racing, sprinting, side, lead, me, woman}], eye, bare, dt, wider, lines}
  // lines: those across the road (engine/lines.js).
  // side and eye: metres right of the middle of the path, of a rider and of the camera.
  // wider: m further back, for the wide view: higher too, with the horizon higher up.
  draw(s) {
    const { c, ctx } = this;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * ratio)) c.width = Math.round(w * ratio);
    if (c.height !== Math.round(h * ratio)) c.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Made for the part the numbers leave free (over photos: all of it).
    const fr = !s.bare && s.frame && s.frame.w > 40 && s.frame.h > 40 ? s.frame : { x: 0, y: 0, w, h };
    const f = Math.max(fr.h * 0.95, fr.w * 0.5);
    const cx = fr.x + fr.w * (s.center || 0.5);
    const eye = s.eye || 0;
    // The camera turns after the road, softly. Further back (the wide
    // view) the road from it to me is drawn straight: in a hairpin it would
    // turn round, and leave those behind me aside.
    const more = Math.max(0, s.wider || 0), back = CAM_BACK + more, wide = Math.min(1, more / 40);
    const want = heading(s.route, s.d);
    if (this.look === null) this.look = want;
    else this.look += turn(((this.look % 360) + 360) % 360, want) * Math.min(1, (s.dt || 0.03) * 2.5);
    const road = this.#road(s, this.look, back, more);
    this.lean += (road.lean - this.lean) * Math.min(1, (s.dt || 0.03) * 1.5);
    const horizon = fr.y + fr.h * ((s.bare ? 0.5 : s.horizon || 0.44) - 0.24 * wide) + f * Math.max(-0.15, Math.min(0.15, this.lean));
    // Higher the further back, but not so high that the last of us, some
    // 15 m ahead of the camera, is drawn under the frame (a phone on its side).
    const up = Math.max(CAM_UP, Math.min(CAM_UP + more * 0.2, ((fr.y + fr.h - 6 - horizon) * Math.min(back, 15)) / f));
    road.hills = this.#hills(s.route, s.d);
    const at = d => { // a place on the road → the screen
      const z = d - road.from;
      if (z < 1.2 || z > FAR) return null;
      const i = Math.min(road.z.length - 2, road.z.findIndex((x, k) => road.z[k + 1] >= z));
      const t = (z - road.z[i]) / (road.z[i + 1] - road.z[i]);
      const x = road.x[i] + (road.x[i + 1] - road.x[i]) * t;
      const y = road.y[i] + (road.y[i + 1] - road.y[i]) * t;
      return { x: cx + (f * (x - eye)) / z, y: horizon + (f * (up - y)) / z, k: f / z };
    };
    road.up = up;
    this.time += s.dt || 0;
    if (s.bare) ctx.clearRect(0, 0, w, h);
    else this.#land(ctx, w, h, horizon, f, cx, road, at, s);
    const riders = s.riders.map(r => ({ r, p: at(r.d) })).filter(o => o.p && o.r.d - s.d < 104).sort((a, b) => b.r.d - a.r.d);
    // Who was drawn where, for the checks.
    c.riders = riders.map(({ r, p }) => ({ id: r.id, x: p.x + (r.side || 0) * p.k, y: p.y, k: p.k }));
    for (const { r, p } of riders) {
      const turned = (this.pedal.get(r.id) || 0) + ((r.cadence || 0) / 60) * Math.PI * 2 * (s.dt || 0);
      this.pedal.set(r.id, turned);
      // Leaning into the bend, and as it moves aside.
      const bend = turn(heading(s.route, r.d - 4), heading(s.route, r.d + 4)) * (Math.PI / 180);
      ctx.save();
      ctx.translate(p.x + (r.side || 0) * p.k, p.y);
      ctx.rotate(leaning(r.v || 0, bend / 8, r.ay));
      cyclist(ctx, 0, 0, p.k, r, turned);
      ctx.restore();
    }
    // Names: mine first (only the wide view gives me one), the front
    // rider's, then from near to far, where there is room; in the wide view
    // also of who is small.
    const taken = [], least = more > 5 ? 4 : 9;
    for (const { r, p } of [...riders].reverse().sort((a, b) => !!b.r.me - !!a.r.me || !!b.r.lead - !!a.r.lead)) {
      if (r.name && (r.me || p.k >= least)) tag(ctx, p.x + (r.side || 0) * p.k, p.y, p.k, r, taken);
    }
    if (!s.bare) rain(ctx, w, h, this.p.L, this.time);
  }

  // The road ahead of the camera: how far it has turned aside and climbed.
  // look: which way the camera looks, in degrees; straight: for so many m
  // from the camera the road does not turn.
  #road({ route, d }, look, back = CAM_BACK, straight = 0) {
    const from = d - back;
    const start = spot(route, Math.max(0, from));
    const ahead = ((look % 360) + 360) % 360;
    const out = { from, z: [], x: [], y: [], ele: start.ele, grade: start.grade, look, lean: start.grade * STEEP * LEAN };
    let x = 0;
    let y = 0;
    let z = 0;
    let a = 0;
    for (let step = 1.2; z < FAR; step *= 1.085) {
      out.z.push(z);
      out.x.push(x);
      out.y.push(y);
      const p = spot(route, Math.max(0, from + z));
      // Follow bends softly: a hairpin would leave the screen at once.
      a += ((z < straight ? 0 : turn(ahead, heading(route, from + z)) * (Math.PI / 180) * 0.75) - a) * Math.min(1, step / 18);
      x += Math.sin(Math.max(-1.2, Math.min(1.2, a))) * step;
      y += p.grade * STEEP * step;
      z += step;
    }
    return out;
  }

  #land(ctx, w, h, horizon, f, cx, road, at, s) {
    const pal = this.p, { C } = pal;
    const high = Math.min(1, Math.max(0, (road.ele - 250) / 500));
    const hills = road.hills * (1 - high);
    const end = road.z.length - 1;
    // Snow from its line up, on the land and not the road.
    const snow = Math.min(1, Math.max(0, (road.ele - pal.L.snow) / 250));
    const G = hex => C(hex, { snow });
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, pal.top);
    sky.addColorStop(1, pal.low);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const pan = (road.look / 360) * 5 * w; // the far view turns with the road
    const edge = Math.min(horizon + 4, horizon + (f * (road.up - road.y[end])) / road.z[end]);
    clouds(ctx, w, horizon, pan, s.d, pal.L.clouds);
    // In fog nothing far off is seen.
    const fog = pal.L.fog;
    if (high > 0 && !fog) peaks(ctx, w, edge, pan, high, C);
    if (hills > 0 && !fog) rolling(ctx, w, edge, pan, hills, G);
    // Out on the water, the far view is water too, under a low coast.
    const wets = road.z.map(z => waterAt(s.route, road.from + z));
    const sea = wets.filter(Boolean).length / wets.length;
    if (high < 1 && hills < 1 && !fog) skyline(ctx, w, edge, pan, (1 - high) * (1 - hills) * (1 - sea * 0.6), C('#9dbfae'));
    ctx.fillStyle = mix(mix(mix(G('#b9d89a'), G('#a6cc8c'), hills), G('#a8c98f'), high), C('#8cc0dc'), sea);
    ctx.fillRect(0, edge - 1, w, h - edge + 1);
    const P = i => ({ x: cx + (f * (road.x[i] - (s.eye || 0))) / road.z[i], y: horizon + (f * (road.up - road.y[i])) / road.z[i], k: f / road.z[i] });
    // From l to r m right of the middle, from a to b; down: m below the
    // road at l and at r (a dam's slope, the water).
    const quad = (a, b, l, r, color, dl = 0, dr = dl) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(a.x + l * a.k, a.y + dl * a.k);
      ctx.lineTo(b.x + l * b.k, b.y + dl * b.k - 1.5);
      ctx.lineTo(b.x + r * b.k, b.y + dr * b.k - 1.5);
      ctx.lineTo(a.x + r * a.k, a.y + dr * a.k);
      ctx.fill();
    };
    const props = [];
    for (let i = Math.floor((road.from + FAR * 0.9) / 9); i * 9 > road.from + 2; i--) props.push(i);
    const things = props.map(i => ({ i, p: at(i * 9) })).filter(o => o.p);
    // What a crest hides is left out; then each layer is painted whole, from
    // far to near, so no layer shows through the seams of another.
    const seen = [];
    const hidden = new Array(end + 1).fill(false);
    let top = Infinity;
    for (let i = 1; i < end; i++) {
      const a = P(i);
      const b = P(i + 1);
      if ((hidden[i] = b.y > top - 0.2)) continue;
      top = b.y;
      seen.unshift({ a, b, strip: Math.floor((road.from + road.z[i]) / 7) % 2 === 0, wet: wets[i] });
    }
    const behind = m => hidden[road.z.findIndex((z, i) => i > 0 && road.from + z >= m) - 1];
    for (const { a, b, strip, wet } of seen) {
      if (wet) quad(a, b, -400, 400, strip ? C('#86bddb') : C('#8fc3de'), DROP[wet]);
      else quad(a, b, -400, 400, strip ? mix(mix(G('#b4d692'), G('#a2c98a'), hills), G('#a3c589'), high) : mix(mix(G('#aed28c'), G('#9cc384'), hills), G('#9dc084'), high));
    }
    if (!high && hills < 0.5) for (const { a, b, wet } of seen) if (!wet) quad(a, b, 4.6, 6.4, C('#9fd0e6')); // the ditch
    // A dam: grass down to the water each side, stones where it meets it.
    // On piers: the deck's edge, and a pier every 24 m under each side.
    const DECK = WIDE + 0.9;
    for (const { a, b, strip, wet } of seen) {
      if (wet === 1) for (const e of [-1, 1]) {
        quad(a, b, e * (WIDE + 0.35), e * (WIDE + 4), strip ? G('#a9cf88') : G('#a2ca82'), 0, DROP[1] - 0.6);
        quad(a, b, e * (WIDE + 4), e * (WIDE + 5), C('#8d8a80'), DROP[1] - 0.6, DROP[1]);
      }
      if (wet === 2) for (const e of [-1, 1]) quad(a, b, e * DECK, e * DECK, C('#a9a7a0'), 0, 1.1);
    }
    // A pier: 2.5 m along the road, out 1.6 m from the deck, from just
    // under it down into the water.
    for (let m = Math.floor((road.from + FAR * 0.9) / 24) * 24; m > road.from + 2; m -= 24) {
      const p = at(m);
      const q = at(m + 2.5);
      if (!p || !q || waterAt(s.route, m) !== 2 || behind(m)) continue;
      for (const e of [-1, 1]) {
        const [o, u] = [e * DECK, e * (DECK + 1.6)];
        quad(q, p, u, u, C('#8a877f'), 0.5, DROP[2]);
        quad(p, q, o, u, C('#b5b2aa'), 0.5);
        ctx.fillStyle = C('#9a978f');
        ctx.fillRect(p.x + Math.min(o, u) * p.k, p.y + 0.5 * p.k, 1.6 * p.k, (DROP[2] - 0.5) * p.k);
      }
    }
    // In the rain the path and its verge are wet: darker.
    const verge = C('#d9dfcf', { wet: (1 + pal.wet) / 2 }), deck = C('#cfccc4', { wet: (1 + pal.wet) / 2 }), path = C('#c65d49', { wet: pal.wet });
    for (const { a, b, wet } of seen) quad(a, b, -(wet === 2 ? DECK : WIDE + 0.35), wet === 2 ? DECK : WIDE + 0.35, wet === 2 ? deck : verge);
    for (const { a, b } of seen) quad(a, b, -WIDE, WIDE, path);
    // White dashes down the middle, 1 m in every 3.
    ctx.fillStyle = C('#ffffff');
    for (let m = Math.ceil((road.from + 70) / 3) * 3; m > road.from + 1.5; m -= 3) {
      const a = at(m);
      const b = at(m + 1);
      if (!a || !b || a.y < b.y || behind(m)) continue;
      ctx.beginPath();
      ctx.moveTo(a.x - 0.05 * a.k, a.y);
      ctx.lineTo(b.x - 0.05 * b.k, b.y);
      ctx.lineTo(b.x + 0.05 * b.k, b.y);
      ctx.lineTo(a.x + 0.05 * a.k, a.y);
      ctx.fill();
    }
    // The lines across it, those far off first.
    const across = (s.lines || []).flatMap(l => passes(s.route, l.at, road.from, road.from + FAR * 0.6).map(m => ({ l, m }))).sort((a, b) => b.m - a.m);
    for (const { l, m } of across) {
      if (behind(m)) continue;
      for (const [o0, o1, f0, f1, c] of pattern(l, WIDE)) {
        const a = at(Math.max(road.from + 1.3, m + f0)), b = at(m + f1);
        if (!a || !b || b.y > a.y) continue;
        ctx.fillStyle = C(c, { wet: pal.wet });
        ctx.beginPath();
        ctx.moveTo(a.x + o0 * a.k, a.y);
        ctx.lineTo(b.x + o0 * b.k, b.y);
        ctx.lineTo(b.x + o1 * b.k, b.y);
        ctx.lineTo(a.x + o1 * a.k, a.y);
        ctx.fill();
      }
    }
    // On piers, a rail each side on a post every 3 m; nothing of the land
    // stands in the water.
    for (const { a, b, wet } of seen) if (wet === 2) for (const e of [-1, 1]) quad(a, b, e * (DECK - 0.1), e * (DECK - 0.1), C('#eef1f2'), -1.05, -0.95);
    ctx.fillStyle = C('#eef1f2');
    for (let m = Math.ceil((road.from + 60) / 3) * 3; m > road.from + 1.5; m -= 3) {
      const p = at(m);
      if (!p || waterAt(s.route, m) !== 2 || behind(m)) continue;
      for (const e of [-1, 1]) ctx.fillRect(p.x + (e * (DECK - 0.1) - 0.03) * p.k, p.y - 1 * p.k, Math.max(1, 0.06 * p.k), p.k);
    }
    // Fog: over the land the further the thicker; what stands in it fades by how far it is.
    if (fog) mist(ctx, w, h, edge, pal.hazeRgb);
    for (const t of things) {
      if (behind(t.i * 9) || waterAt(s.route, t.i * 9)) continue;
      if (fog) ctx.globalAlpha = Math.exp(-(t.i * 9 - road.from) / 55);
      thing(ctx, t, high, hills, pal);
    }
    ctx.globalAlpha = 1;
  }
}

// Fog over the land, from the horizon down: thick far off, thin near.
function mist(ctx, w, h, edge, [r, g, b]) {
  const grad = ctx.createLinearGradient(0, edge - 2, 0, h);
  grad.addColorStop(0, `rgba(${r},${g},${b},.97)`);
  grad.addColorStop(0.15, `rgba(${r},${g},${b},.75)`);
  grad.addColorStop(0.5, `rgba(${r},${g},${b},.3)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},.1)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, edge - 2, w, h - edge + 2);
}

// Rain: streaks that fall, slanting a little, over all of it. t: s.
export function rain(ctx, w, h, L, t) {
  if (!L.rain) return;
  ctx.strokeStyle = 'rgba(225,232,240,.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  const n = Math.round(Math.min(160, (w * h) / 6000));
  for (let i = 0; i < n; i++) {
    const len = 14 + hash(i + 300) * 18, fall = 700 + hash(i + 400) * 500;
    const x = hash(i + 100) * (w + 60) - 30, y = ((hash(i + 200) * (h + len) + t * fall) % (h + len)) - len;
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.18, y + len);
  }
  ctx.stroke();
}

// Of '#rrggbb' or what mix gave: mixed twice, the grass was no colour at all.
function mix(a, b, t) {
  const n = s => (s[0] === '#' ? [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) : s.match(/\d+/g).map(Number));
  const x = n(a);
  const y = n(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join()})`;
}

// Clouds: more under a grey sky, and greyer; warmer in the evening.
function clouds(ctx, w, horizon, pan, d, { n, grey, warm } = { n: 12, grey: 0, warm: 0 }) {
  const c = [255, 255, 255].map((v, i) => v + ([196, 204, 211][i] - v) * grey + ([255, 226, 196][i] - v) * warm * (1 - grey));
  ctx.fillStyle = `rgba(${c.map(Math.round).join()},${grey > 0.85 ? 0.45 : 0.85})`;
  for (let i = 0; i < n; i++) {
    const r = 18 + hash(i) * 46;
    const x = ((hash(i + 40) * 5 * w - pan + d * 0.15) % (5 * w) + 5 * w) % (5 * w) - w * 0.5;
    if (x > w * 1.3) continue;
    const y = horizon * (0.12 + hash(i + 80) * 0.5);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.9, r * 0.36, 0, 0, 7);
    ctx.ellipse(x + r * 0.5, y - r * 0.25, r, r * 0.42, 0, 0, 7);
    ctx.ellipse(x - r * 0.6, y - r * 0.15, r * 0.7, r * 0.3, 0, 0, 7);
    ctx.fill();
  }
}

function peaks(ctx, w, y, pan, high, C) {
  for (const [k, color, tall] of [[0, '#c5d9e4', 0.34], [1, '#a9c4cf', 0.2]]) {
    ctx.fillStyle = C(color);
    ctx.beginPath();
    ctx.moveTo(0, y + 2);
    const step = w / 5;
    const off = (pan * (0.6 + k * 0.4)) % step;
    const base = Math.floor((pan * (0.6 + k * 0.4)) / step);
    for (let i = -1; i <= 7; i++) ctx.lineTo(i * step - off, y - (i & 1 ? 0.45 : 1) * (0.5 + 0.5 * hash(((base + i + 500) % 25) + k * 60)) * tall * y * high * 1.6);
    ctx.lineTo(w, y + 2);
    ctx.fill();
  }
}

// Far trees, a church and a windmill.
function skyline(ctx, w, y, pan, a, color) {
  ctx.globalAlpha = a;
  ctx.fillStyle = color;
  const step = 26;
  for (let i = Math.floor(pan / step) - 1; i * step - pan < w + step; i++) {
    const n = ((i % 400) + 400) % 400;
    const x = i * step - pan;
    const t = 3 + hash(n) * 9;
    ctx.fillRect(x, y - t, step + 1, t + 2);
    if (n % 61 === 7) { // a church
      ctx.fillRect(x, y - 24, 9, 24);
      ctx.beginPath();
      ctx.moveTo(x - 1, y - 24);
      ctx.lineTo(x + 4.5, y - 44);
      ctx.lineTo(x + 10, y - 24);
      ctx.fill();
    }
    if (n % 83 === 30) { // a windmill
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 4, y - 24);
      ctx.lineTo(x + 12, y - 24);
      ctx.lineTo(x + 16, y);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      for (const q of [0.4, 1.97]) {
        ctx.beginPath();
        ctx.moveTo(x + 8 - Math.cos(q) * 19, y - 25 - Math.sin(q) * 19);
        ctx.lineTo(x + 8 + Math.cos(q) * 19, y - 25 + Math.sin(q) * 19);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
}

// What stands along the road, the same every time one comes by: in the
// polder poplars and cows, in the hills a wood on both sides, up high pines.
// In winter the broad trees and poplars are bare, and the cows inside.
function thing(ctx, { i, p }, high, hills, P = SUMMER) {
  const r = hash(i);
  const left = hash(i + 9) < 0.5;
  const side = left ? -1 : 1;
  const k = p.k;
  const { C } = P;
  const broad = P.bare ? bareOak : oak;
  if (i % 11 === 0) return post(ctx, p.x + 2.7 * k, p.y, k, 10 + (Math.abs(i) % 89));
  if (high <= 0.5 && hills > 0.5) {
    if (r < 0.12) return undefined;
    const near = p.x + side * (3.4 + r * 9) * k;
    if (hash(i + 3) < 0.55) broad(ctx, near, p.y, k * (6 + r * 6), C);
    broad(ctx, p.x - side * (4 + hash(i + 5) * 10) * k, p.y, k * (6 + hash(i + 7) * 5), C);
    return undefined;
  }
  if (r < 0.45) return undefined;
  const x = p.x + side * (left ? 4 + r * 14 : 8 + r * 14) * k;
  if (high > 0.5) return pine(ctx, x, p.y, k * (4 + r * 5), C);
  if (r < 0.8) return (P.bare ? barePoplar : poplar)(ctx, x, p.y, k * (5 + r * 5), C);
  return P.bare ? undefined : cow(ctx, p.x + side * (left ? 7 : 10) * (1 + r) * k, p.y, k);
}

// A cycling-node post, with its green ring.
function post(ctx, x, y, k, n) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(x - 0.05 * k, y - 1.5 * k, 0.1 * k, 1.5 * k);
  ctx.beginPath();
  ctx.arc(x, y - 1.6 * k, 0.28 * k, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#0b7a4b';
  ctx.lineWidth = 0.07 * k;
  ctx.stroke();
  if (k < 28) return;
  ctx.fillStyle = '#0b7a4b';
  ctx.font = `800 ${0.28 * k}px Overpass, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(n, x, y - 1.5 * k);
}

// Rolling hills far off, two layers, wooded.
function rolling(ctx, w, y, pan, a, C) {
  ctx.globalAlpha = a;
  for (const [k, color, tall] of [[0, '#a8c6a6', 0.13], [1, '#8fb68c', 0.08]]) {
    const off = pan * (0.5 + k * 0.4);
    ctx.fillStyle = C(color);
    ctx.beginPath();
    ctx.moveTo(0, y + 2);
    for (let x = 0; x <= w + 8; x += 8) {
      const u = (x + off) / w;
      const bump = 0.55 + 0.25 * Math.sin(u * 5.1 + k * 2) + 0.2 * Math.sin(u * 13.7 + k * 5);
      ctx.lineTo(x, y - bump * tall * y);
    }
    ctx.lineTo(w, y + 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// A broad tree: an oak or a beech, as in the woods near Nijmegen.
function oak(ctx, x, y, s, C) {
  ctx.fillStyle = C('#7d6a52');
  ctx.fillRect(x - s * 0.03, y - s * 0.35, s * 0.06, s * 0.35);
  ctx.fillStyle = C('#5f9a5c');
  ctx.beginPath();
  ctx.ellipse(x, y - s * 0.62, s * 0.3, s * 0.3, 0, 0, 7);
  ctx.ellipse(x - s * 0.18, y - s * 0.5, s * 0.2, s * 0.18, 0, 0, 7);
  ctx.ellipse(x + s * 0.2, y - s * 0.52, s * 0.19, s * 0.17, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = C('#74ad68');
  ctx.beginPath();
  ctx.ellipse(x - s * 0.06, y - s * 0.7, s * 0.16, s * 0.14, 0, 0, 7);
  ctx.fill();
}

// A broad tree in winter: the trunk, its boughs, and a haze of twigs. The
// haze is fainter than the tree; in fog the whole fades (the alpha given).
function bareOak(ctx, x, y, s, C) {
  const a = ctx.globalAlpha;
  ctx.fillStyle = C('#8a7a6a');
  ctx.globalAlpha = a * 0.45;
  ctx.beginPath();
  ctx.ellipse(x, y - s * 0.62, s * 0.3, s * 0.3, 0, 0, 7);
  ctx.fill();
  ctx.globalAlpha = a;
  ctx.strokeStyle = C('#6b5a4a');
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - s * 0.42);
  ctx.stroke();
  ctx.lineWidth = Math.max(1, s * 0.022);
  ctx.beginPath();
  for (const [a, b, c, d] of [[0, 0.4, -0.22, 0.78], [0, 0.42, 0.24, 0.8], [0, 0.45, 0.04, 0.9], [0, 0.36, -0.28, 0.58], [0, 0.38, 0.3, 0.6]]) {
    ctx.moveTo(x + a * s, y - b * s);
    ctx.lineTo(x + c * s, y - d * s);
  }
  ctx.stroke();
}

function poplar(ctx, x, y, s, C) {
  ctx.fillStyle = C('#8f7a5f');
  ctx.fillRect(x - s * 0.02, y - s * 0.25, s * 0.04, s * 0.25);
  ctx.fillStyle = C('#6fae6b');
  ctx.beginPath();
  ctx.ellipse(x, y - s * 0.6, s * 0.14, s * 0.42, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = C('#83bd78');
  ctx.beginPath();
  ctx.ellipse(x - s * 0.03, y - s * 0.64, s * 0.08, s * 0.34, 0, 0, 7);
  ctx.fill();
}

// A poplar in winter: a narrow broom of twigs, faint as the oak's.
function barePoplar(ctx, x, y, s, C) {
  const a = ctx.globalAlpha;
  ctx.fillStyle = C('#857565');
  ctx.globalAlpha = a * 0.5;
  ctx.beginPath();
  ctx.ellipse(x, y - s * 0.6, s * 0.12, s * 0.42, 0, 0, 7);
  ctx.fill();
  ctx.globalAlpha = a;
  ctx.fillStyle = C('#6b5a4a');
  ctx.fillRect(x - s * 0.018, y - s * 0.85, s * 0.036, s * 0.85);
}

function pine(ctx, x, y, s, C) {
  for (const [c, a, b, t] of [['#4f8f6b', 0.24, 0.12, 0.7], ['#5f9f78', 0.18, 0.42, 1]]) {
    ctx.fillStyle = C(c);
    ctx.beginPath();
    ctx.moveTo(x - s * a, y - s * b);
    ctx.lineTo(x, y - s * t);
    ctx.lineTo(x + s * a, y - s * b);
    ctx.fill();
  }
}

function cow(ctx, x, y, k) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(x - 0.9 * k, y - 1.35 * k, 1.8 * k, 0.8 * k);
  ctx.fillRect(x + 0.8 * k, y - 1.5 * k, 0.5 * k, 0.45 * k);
  ctx.fillStyle = '#3c4a52';
  ctx.fillRect(x - 0.6 * k, y - 1.35 * k, 0.5 * k, 0.5 * k);
  ctx.fillRect(x + 0.2 * k, y - 1.1 * k, 0.45 * k, 0.5 * k);
  for (const l of [-0.8, -0.55, 0.45, 0.7]) ctx.fillRect(x + l * k, y - 0.6 * k, 0.11 * k, 0.6 * k);
}

// A rider from behind, standing on the road at (x, y), k px to a metre; a:
// the cranks' angle. Sprinting, out of the saddle (r.sprinting, 0 to 1,
// rider3d.js's riding), the rider is higher and the bike rocks from side to
// side under them with each stroke.
export function cyclist(ctx, x, y, k, r, a) {
  const limb = (pts, width, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * k;
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * k, y - py * k) : ctx.moveTo(x + px * k, y - py * k)));
    ctx.stroke();
  };
  const up = r.sprinting || 0;
  const lift = up * 0.2;
  const rock = Math.sin(a) * up * 0.12; // how far the bike leans, per metre of height
  const sway = Math.sin(a) * (0.015 + up * 0.02);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(40,50,50,.18)';
  ctx.beginPath();
  ctx.ellipse(x, y, 0.34 * k, 0.07 * k, 0, 0, 7);
  ctx.fill();
  limb([[0, 0.03], [rock * 0.66, 0.66]], 0.05, '#22333b'); // the wheel
  if (up > 0.3) limb([[rock * 0.92 - 0.06, 0.93], [rock * 0.92 + 0.06, 0.93]], 0.08, '#22333b'); // the saddle, in sight
  for (const s of [-1, 1]) {
    const foot = 0.3 + 0.16 * Math.sin(a + (s > 0 ? Math.PI : 0));
    const knee = [s * 0.14 + rock * 0.5, 0.42 + foot * 0.55 + lift * 0.7];
    const ankle = [s * 0.12 + rock * foot, foot];
    limb([[s * 0.1 + sway, 0.92 + lift], knee], 0.14, '#2b3b44');
    limb([knee, ankle], 0.095, '#e0b394');
    limb([ankle, [ankle[0], foot - 0.04]], 0.1, '#fff');
  }
  for (const s of [-1, 1]) limb([[s * 0.17 + sway, 1.34 + lift], [s * 0.25 + rock * 1.1, 1.1 + lift * 0.4], [s * 0.2 + rock, 0.98]], 0.085, r.color); // arms
  limb([[sway, 0.97 + lift], [0, 1.0 + lift]], 0.3, '#2b3b44');
  const top = (dy, dx = 0) => [x + (sway + dx) * k, y - (dy + lift) * k];
  ctx.fillStyle = r.color;
  ctx.beginPath();
  ctx.moveTo(...top(0.98, -0.14));
  ctx.quadraticCurveTo(...top(1.3, -0.26), ...top(1.43, -0.16));
  ctx.lineTo(...top(1.43, 0.16));
  ctx.quadraticCurveTo(...top(1.3, 0.26), ...top(0.98, 0.14));
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.fillRect(...top(1.27, -0.2), 0.4 * k, 0.07 * k);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.ellipse(...top(1.56), 0.12 * k, 0.14 * k, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = r.color;
  ctx.fillRect(...top(1.7, -0.025), 0.05 * k, 0.24 * k);
}

// A rider's name over their head, where no other is yet (taken).
export function tag(ctx, x, y, k, r, taken) {
  const size = Math.max(12, Math.min(17, 0.2 * k));
  ctx.font = `600 ${size}px Overpass, sans-serif`;
  ctx.textAlign = 'center';
  const w = ctx.measureText(r.name).width + size;
  const top = y - 1.85 * k - size;
  // Wholly in the picture, over a rider who is in it.
  const room = ctx.canvas.clientWidth || Infinity;
  if (x < 0 || x > room) return;
  x = Math.max(w / 2 + 4, Math.min(room - w / 2 - 4, x));
  if (taken.some(t => Math.abs(t.x - x) < (t.w + w) / 2 + 2 && Math.abs(t.top - top) < size * 1.6)) return;
  taken.push({ x, w, top });
  ctx.fillStyle = r.lead ? '#ffd23f' : '#fff';
  ctx.beginPath();
  ctx.roundRect(x - w / 2, top, w, size * 1.45, 4);
  ctx.fill();
  ctx.fillStyle = '#14303d';
  ctx.fillText(r.name, x, top + size * 1.06);
}
