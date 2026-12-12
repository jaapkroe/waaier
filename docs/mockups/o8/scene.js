// O8 mockup: the drawn world from the real surroundings, with the road's
// real bends and slopes. Not the app's code: a sketch of what world.js could
// become. Canvas 2D, painted from far to near (no depth buffer), from data
// baked by bake.py.
//
// The camera rides 7 m behind on the road itself and looks at a point 20 m
// ahead on it: into a hairpin before you are in it, and up a climb.
import { at, turn, unpack } from '../../../web/js/engine/route.js';

const M = 111195.08;
export const BACK = 7;        // m behind me, along the road
export const UP = 2.4;        // camera above the road
export const LOOK = 20;       // m ahead it looks at
export const DOWN = 0.1;      // rad below that point: the near road in view
const EX = 1.25;       // heights drawn this much bigger (slopes look flat on a screen)

// What covers the ground (bake.py).
const [GRASS, FARM, MEADOW, FOREST, HEATH, SAND, ROCK, TOWN, WATER, SEA, SNOW, WET, ORCHARD, PAVED, PARK] = [...Array(15).keys()];

const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const hash2 = (a, b) => hash(a * 157.31 + b * 31.7);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const css = c => `rgb(${c.map(v => Math.round(Math.max(0, Math.min(255, v)))).join()})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// Smooth noise, 0..1, at a scale of `s` metres.
function noise(x, y, s) {
  const X = x / s, Y = y / s, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j;
  const f = t => t * t * (3 - 2 * t);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * f(u) + (c - a) * f(v) + (a - b - c + d) * f(u) * f(v);
}

// How a place looks: walls, roofs, road. Per route.
const STYLE = {
  nl: { walls: ['#b8674c', '#a95b45', '#c7876a', '#9c5a48', '#d8d2c4'], roofs: ['#5a5c66', '#b5553c', '#6d4a3f', '#4a4d57'], path: '#c65d49', road: '#7d8188' },
  marl: { walls: ['#e6d5a2', '#dccb93', '#efe3bd', '#d9c48a', '#c7876a'], roofs: ['#4f5560', '#5a5c66', '#6b4f44'], path: '#c65d49', road: '#7a7e86' },
  alps: { walls: ['#efe8da', '#e5dccb', '#d9cbb2', '#f4efe4', '#c9b79a'], roofs: ['#5e6066', '#6c6e75', '#80664f'], path: '#8a8d93', road: '#7c7f86' },
};

export const PLACES = {
  alpe: { style: 'alps', fog: 14000 },
  zeeland: { style: 'nl', fog: 4500 },
  posbank: { style: 'nl', fog: 3500 },
  cauberg: { style: 'marl', fog: 3500 },
  zevenheuvelen: { style: 'nl', fog: 3500 },
  nk2026: { style: 'nl', fog: 3500 },
};

// Light and season.
export const LIGHT = {
  day: { sky: ['#8fc4e8', '#dcecf4'], haze: '#dfe9ee', sun: [-0.35, -0.55, 0.75], amb: 0.62, tint: [1, 1, 1] },
  evening: { sky: ['#7d9fcf', '#f7cf9f'], haze: '#efd6bb', sun: [-0.85, -0.25, 0.45], amb: 0.6, tint: [1.06, 0.97, 0.87] },
  fog: { sky: ['#cfd6da', '#e6eaec'], haze: '#e3e7e9', sun: [-0.3, 0.4, 0.8], amb: 0.8, tint: [0.98, 0.99, 1], fog: 260 },
};

function groundColour(c, z, n, season, high) {
  const autumn = season === 'autumn';
  switch (c) {
    case FARM: {
      const k = Math.floor(n * 5);
      const fields = autumn ? ['#c9a77c', '#b9965f', '#a8c27a', '#d7c084', '#bda06e'] : ['#e3d28f', '#a8cf7e', '#c8d98a', '#b6d38c', '#d9c27c'];
      return rgb(fields[k]);
    }
    case MEADOW: case GRASS: return mix(rgb(autumn ? '#a9c27f' : '#a8cf86'), rgb('#bcd99b'), n * 0.6);
    case PARK: return rgb('#b4d896');
    case FOREST: return mix(rgb(autumn ? '#7d7a43' : '#4f8a55'), rgb(autumn ? '#9a6a3a' : '#5f9a5c'), n);
    case HEATH: return mix(rgb(autumn ? '#8f7c5e' : '#94876a'), rgb(autumn ? '#9a8a66' : '#a07f97'), n);
    case SAND: return rgb('#ebdcae');
    case ROCK: return mix(rgb('#a29d95'), rgb('#b9b4aa'), n);
    case TOWN: return mix(rgb('#b5cf98'), rgb('#c9d1b0'), n);
    case PAVED: return rgb('#c9c6be');
    case WATER: return rgb('#79b6d8');
    case SEA: return mix(rgb('#5d9cc6'), rgb('#6eaad0'), n);
    case SNOW: return rgb('#f3f6f9');
    case WET: return rgb('#9cc4a4');
    case ORCHARD: return rgb('#b7d58a');
  }
  return rgb('#a8cf86');
}

export class Land {
  static async load(id, base = '.') {
    const routes = await (await fetch(`${base}/../../../web/routes.json`)).json();
    const route = unpack(routes.find(r => r.id === id));
    const land = await (await fetch(`${base}/data/${id}/land.json`)).json();
    const pixels = async src => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, img.width, img.height).data;
    };
    const height = px => { const n = px.length / 4; const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768; return out; };
    const dem = height(await pixels(`${base}/data/${id}/dem.png`));
    const cp = await pixels(`${base}/data/${id}/class.png`);
    const cls = new Uint8Array(cp.length / 4);
    for (let i = 0; i < cls.length; i++) cls[i] = cp[i * 4];
    const far = land.far ? height(await pixels(`${base}/data/${id}/far.png`)) : null;
    return new Land(id, route, land, dem, cls, far);
  }

  constructor(id, route, land, dem, cls, far) {
    Object.assign(this, { id, route, land, dem, cls, far, place: PLACES[id] });
    this.kx = M * Math.cos((land.lat0 * Math.PI) / 180);
    // The height tiles are coarser than the 5 m grid (some 13 m in the Alps,
    // 6 m here); smoothed, their facets do not show as steps in the light.
    blur(dem, land.w, land.h, this.place.style === 'alps' ? 2 : 1, 2);
    if (far) blur(far, land.far.w, land.far.h, 1, 1);
    this.#road();
  }

  xy(lat, lon) { return [(lon - this.land.lon0) * this.kx, (lat - this.land.lat0) * M]; }

  // The route at d: x, y, height, heading (degrees from north), slope, road.
  P(d) {
    const p = at(this.route, d);
    const [x, y] = this.xy(p.lat, p.lon);
    const i = Math.min(this.land.own.length - 1, Math.round(p.x / this.route.step));
    return { x, y, z: p.ele, dir: p.dir, grade: p.grade, own: this.land.own[i] || [] };
  }

  // The ground under and beside the road follows the road's own height
  // (cut and fill); over water the road is a bridge and the water stays.
  #road() {
    const { w, h, cell, x0, y1 } = this.land;
    const dist = new Float32Array(w * h).fill(1e9);
    const top = new Float32Array(w * h);
    const R = 40;
    for (let d = 0; d <= this.route.total; d += 2.5) {
      const p = this.P(d);
      const ci = (p.x - x0) / cell - 0.5, cj = (y1 - p.y) / cell - 0.5;
      const r = Math.ceil(R / cell);
      for (let j = Math.max(0, Math.floor(cj) - r); j <= Math.min(h - 1, Math.ceil(cj) + r); j++) {
        for (let i = Math.max(0, Math.floor(ci) - r); i <= Math.min(w - 1, Math.ceil(ci) + r); i++) {
          const k = j * w + i;
          const dd = Math.hypot((i - ci) * cell, (j - cj) * cell);
          if (dd < dist[k]) { dist[k] = dd; top[k] = p.z; }
        }
      }
    }
    this.dist = dist;
    this.ground = new Float32Array(w * h);
    for (let k = 0; k < w * h; k++) {
      const wet = this.cls[k] === WATER || this.cls[k] === SEA;
      const t = wet ? 1 : smooth(5, 38, dist[k]);
      this.ground[k] = dist[k] > 1e8 ? this.dem[k] : top[k] + (this.dem[k] - top[k]) * t;
      if (wet) this.ground[k] = Math.min(this.dem[k], 0.5);
    }
  }

  // Height of the ground; outside the near grid the far one (or the edge).
  H(x, y) {
    const { w, h, cell, x0, y1 } = this.land;
    const fi = (x - x0) / cell - 0.5, fj = (y1 - y) / cell - 0.5;
    if (fi >= 0 && fj >= 0 && fi < w - 1 && fj < h - 1) {
      const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * w + i, g = this.ground;
      return g[k] * (1 - u) * (1 - v) + g[k + 1] * u * (1 - v) + g[k + w] * (1 - u) * v + g[k + w + 1] * u * v;
    }
    const f = this.land.far;
    if (f) {
      const a = Math.min(f.w - 1.001, Math.max(0, (x - f.x0) / f.cell)), b = Math.min(f.h - 1.001, Math.max(0, (f.y1 - y) / f.cell));
      const i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * f.w + i, g = this.far;
      return g[k] * (1 - u) * (1 - v) + g[k + 1] * u * (1 - v) + g[k + f.w] * (1 - u) * v + g[k + f.w + 1] * u * v;
    }
    return this.ground[Math.min(h - 1, Math.max(0, Math.round(fj))) * w + Math.min(w - 1, Math.max(0, Math.round(fi)))];
  }

  C(x, y) {
    const { w, h, cell, x0, y1 } = this.land;
    const i = Math.floor((x - x0) / cell), j = Math.floor((y1 - y) / cell);
    if (i < 0 || j < 0 || i >= w || j >= h) return -1;
    return this.cls[j * w + i];
  }

  // The four classes round (x, y), with their bilinear weights.
  C4(x, y) {
    const { w, h, cell, x0, y1 } = this.land;
    const fi = (x - x0) / cell - 0.5, fj = (y1 - y) / cell - 0.5;
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    const at = (a, b) => (a < 0 || b < 0 || a >= w || b >= h ? -1 : this.cls[b * w + a]);
    const out = [[i, j, (1 - u) * (1 - v)], [i + 1, j, u * (1 - v)], [i, j + 1, (1 - u) * v], [i + 1, j + 1, u * v]].map(([a, b, wt]) => [at(a, b), wt, a >= 0 && b >= 0 && a < w && b < h ? this.dist[b * w + a] : 1e9]);
    // What lies under the road itself does not colour its sides.
    const off = out.filter(o => o[2] > 4), sum = off.reduce((t, o) => t + o[1], 0);
    return off.length && sum > 1e-6 && off.length < 4 ? off.map(([k, wt]) => [k, wt / sum]) : out;
  }

  D(x, y) {
    const { w, h, cell, x0, y1 } = this.land;
    const i = Math.floor((x - x0) / cell), j = Math.floor((y1 - y) / cell);
    if (i < 0 || j < 0 || i >= w || j >= h) return 1e9;
    return this.dist[j * w + i];
  }
}

// Box blur of radius r, n times over (n = 2: nearly a Gaussian), in place.
function blur(a, w, h, r, n) {
  const t = new Float32Array(Math.max(w, h));
  for (let pass = 0; pass < n; pass++) {
    for (const [len, count, at] of [[w, h, (j, i) => j * w + i], [h, w, (i, j) => j * w + i]]) {
      for (let j = 0; j < count; j++) {
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += a[at(j, Math.min(len - 1, Math.max(0, i)))];
        for (let i = 0; i < len; i++) {
          t[i] = sum / (2 * r + 1);
          sum += a[at(j, Math.min(len - 1, i + r + 1))] - a[at(j, Math.max(0, i - r))];
        }
        for (let i = 0; i < len; i++) a[at(j, i)] = t[i];
      }
    }
  }
}

// The camera at d, eased in from `run` metres before, as while riding.
export function camera(land, d, { speed = 6, run = 160, eye = 0 } = {}) {
  let yaw = null, pitch = 0;
  const step = speed / 30;
  for (let x = Math.max(BACK + 1, d - run); x <= d + 1e-6; x += step) {
    const c = land.P(x - BACK);
    const t = land.P(x + LOOK);
    const cz = c.z + UP;
    const want = Math.atan2(t.x - c.x, t.y - c.y);
    const up = Math.atan2(t.z * EX - (c.z * EX + UP) + 1, Math.hypot(t.x - c.x, t.y - c.y)) - DOWN;
    if (yaw === null) { yaw = want; pitch = up; continue; }
    yaw += (((want - yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, (1 / 30) * 3);
    pitch += (up - pitch) * Math.min(1, (1 / 30) * 2);
    void cz;
  }
  const c = land.P(d - BACK);
  const rx = Math.cos((c.dir * Math.PI) / 180), ry = -Math.sin((c.dir * Math.PI) / 180);
  return { x: c.x + rx * eye, y: c.y + ry * eye, ground: c.z, z: c.z + UP, yaw, pitch };
}

// Draws the view. riders: [{d, side, color, name, cadence, stand, me}]
export function draw(ctx, w, h, land, cam, { riders = [], light = 'day', season = 'summer', caption = '' } = {}) {
  const L = LIGHT[light];
  const place = land.place;
  const style = STYLE[place.style];
  const F = Math.max(h * 0.95, w * 0.5);
  const cx = w / 2, cy = h * 0.5;
  const sy = Math.sin(cam.yaw), cyw = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  const base = cam.ground;
  const Z = z => base + (z - base) * EX; // ground heights, drawn bigger
  const camZ = Z(cam.ground) + UP;
  // world → screen: [sx, sy, depth, px per m]
  const proj = (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y, dz = z - camZ;
    const f0 = dx * sy + dy * cyw, r = dx * cyw - dy * sy;
    const f = f0 * cp + dz * sp, u = -f0 * sp + dz * cp;
    if (f < 0.3) return null;
    return [cx + (F * r) / f, cy - (F * u) / f, f, F / f];
  };
  const fogK = L.fog || place.fog;
  const haze = rgb(L.haze);
  const sun = (() => { const [a, b, c] = L.sun; const n = Math.hypot(a, b, c); return [a / n, b / n, c / n]; })();
  const tint = c => c.map((v, i) => v * L.tint[i]);
  const fog = (c, dist) => mix(c, haze, 1 - Math.exp(-dist / fogK));
  const shade = (c, nx, ny, nz) => { const l = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]); return c.map(v => v * (L.amb + (1 - L.amb) * 1.25 * l)); };

  // Sky, with the horizon where the camera's pitch puts it.
  const horizon = cy + F * Math.tan(cam.pitch);
  const sky = ctx.createLinearGradient(0, Math.min(0, horizon - h), 0, horizon);
  sky.addColorStop(0, L.sky[0]);
  sky.addColorStop(1, L.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  clouds(ctx, w, horizon, cam.yaw, light);

  const items = [];
  const add = (depth, fn) => items.push({ depth, fn });
  // Things on the ground go before the ground they stand on: the rings are
  // 4% deep, so anything is drawn as if that much nearer.
  const near = (d, extra = 0) => d * 0.955 - 1.5 - extra;

  // The ground: rings round the camera, wider further out.
  const half = Math.atan(w / 2 / F) + 0.2;
  const cols = 150;
  const rmax = land.land.far ? 24000 : 4200;
  const rings = [];
  for (let r = 1.2; r < rmax; r *= 1.04) rings.push(r);
  const vert = rings.map(r => {
    const row = [];
    for (let j = 0; j <= cols; j++) {
      const a = cam.yaw - half + (2 * half * j) / cols;
      const x = cam.x + r * Math.sin(a), y = cam.y + r * Math.cos(a);
      const z = land.H(x, y);
      row.push({ x, y, z, p: proj(x, y, Z(z)) });
    }
    return row;
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    const r0 = rings[i], r1 = rings[i + 1];
    for (let j = 0; j < cols; j++) {
      const a = vert[i][j], b = vert[i][j + 1], c = vert[i + 1][j + 1], d = vert[i + 1][j];
      if (!a.p || !b.p || !c.p || !d.p) continue;
      const minx = Math.min(a.p[0], b.p[0], c.p[0], d.p[0]), maxx = Math.max(a.p[0], b.p[0], c.p[0], d.p[0]);
      const miny = Math.min(a.p[1], b.p[1], c.p[1], d.p[1]), maxy = Math.max(a.p[1], b.p[1], c.p[1], d.p[1]);
      if (maxx < 0 || minx > w || maxy < 0 || miny > h) continue;
      const mx = (a.x + b.x + c.x + d.x) / 4, my = (a.y + b.y + c.y + d.y) / 4, mz = (a.z + b.z + c.z + d.z) / 4;
      // The light from the slope of the height field round the middle.
      const e = Math.max(8, r0 * 0.05);
      let nx = -((land.H(mx + e, my) - land.H(mx - e, my)) * EX) / (2 * e), ny = -((land.H(mx, my + e) - land.H(mx, my - e)) * EX) / (2 * e), nz = 1;
      const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
      const steep = 1 - nz;
      // The colour of the ground, averaged over a few metres so that the edges
      // of fields and woods are soft and not the steps of the baked grid.
      // The edges wander a little, as real ones do.
      const wx = (noise(mx, my, 14) - 0.5) * 6, wy = (noise(my + 50, mx, 14) - 0.5) * 6;
      const o = (r1 - r0) * 0.5;
      const samples = o < 3 ? land.C4(mx + wx, my + wy) : [[-o, -o], [o, -o], [o, o], [-o, o]].map(([ox, oy]) => [land.C(mx + ox + wx, my + oy + wy), 0.25]);
      let col = [0, 0, 0], wild = 0, outside = 0;
      for (let [k, wt] of samples) {
        if (k < 0) { outside += wt; k = mz > 1950 ? MEADOW : FOREST; } // beyond the baked land
        if (k === HEATH && place.style === 'alps') k = MEADOW; // alpine scrub, not heather
        if (k === FOREST || k === MEADOW || k === GRASS) wild += wt;
        let c = groundColour(k, mz, noise(mx, my, Math.max(k === FARM ? 70 : 25, r0 * 0.08)), season, mz);
        if (k === WATER || k === SEA) c = mix(c, rgb('#cfe6f2'), 0.15 * (1 - Math.min(1, r0 / 400)));
        else c = shade(c, nx, ny, nz);
        col = col.map((v, i) => v + c[i] * wt);
      }
      // Rock where it is steep (but not the cut beside the road: that stays
      // green), or high; snow higher still.
      let rock = wild > 0.99 && land.D(mx, my) > 45 ? smooth(0.5, 0.85, steep) : 0;
      if (outside) rock = Math.max(rock, (smooth(2250, 2500, mz) + smooth(0.35, 0.6, steep) * (1 - rock)) * outside);
      if (rock > 0) col = mix(col, shade(groundColour(ROCK, mz, noise(mx, my, 25), season, mz), nx, ny, nz), Math.min(1, rock));
      if (land.id === 'alpe') {
        const snow = Math.max(smooth(2850, 3050, mz), smooth(2650, 2800, mz) * (1 - smooth(0.2, 0.45, steep)));
        if (snow > 0) col = mix(col, shade(rgb('#f3f6f9'), nx, ny, nz), snow);
      }
      col = fog(tint(col), r0);
      const fill = css(col);
      add(r0 + (r1 - r0) * 0.5, () => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(a.p[0], a.p[1]); ctx.lineTo(b.p[0], b.p[1]); ctx.lineTo(c.p[0], c.p[1]); ctx.lineTo(d.p[0], d.p[1]);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = fill; ctx.lineWidth = 0.8; ctx.stroke();
      });
    }
  }

  // The road: the route itself, as wide as what it is, with its markings.
  const roadOf = own => {
    const [k, surf] = own;
    const gravel = surf && /gravel|compacted|dirt|ground|unpaved|grass/.test(surf);
    if (k === 'cycleway' || k === 'footway' || k === 'path' || k === 'bridleway') return { w: 3.2, colour: place.style === 'alps' ? style.road : style.path, mid: true, edge: false };
    if (k === 'track') return { w: 3, colour: gravel ? '#bfa983' : '#8b8e93', mid: false, edge: false };
    if (k === 'primary' || k === 'trunk') return { w: 7, colour: style.road, mid: true, edge: true };
    if (k === 'secondary') return { w: 6.4, colour: style.road, mid: true, edge: true };
    if (k === 'tertiary') return { w: 5.8, colour: style.road, mid: true, edge: true };
    if (k === 'residential' || k === 'living_street' || k === 'unclassified') return { w: 5, colour: style.road, mid: false, edge: false };
    if (k === 'service') return { w: 3.6, colour: style.road, mid: false, edge: false };
    return { w: place.style === 'alps' ? 6.4 : 3.4, colour: place.style === 'alps' ? style.road : style.path, mid: true, edge: place.style === 'alps' };
  };
  // Paths beside it: narrower, and a pavement is not a red cycle path.
  const sideOf = ([k, surf]) => {
    const loose = surf && /gravel|compacted|dirt|ground|unpaved|grass|sand|fine_gravel/.test(surf);
    if (k === 'cycleway') return { w: 2.4, colour: place.style === 'alps' ? style.road : style.path };
    if (k === 'footway' || k === 'pedestrian' || k === 'steps' || k === 'sidewalk') return { w: 1.6, colour: '#cbc5b9' };
    if (k === 'path' || k === 'bridleway') return { w: place.style === 'alps' ? 1 : 1.4, colour: place.style === 'alps' ? '#aaa684' : loose || !surf ? '#c8b48d' : '#cbc5b9' };
    if (k === 'track') return { w: 2.6, colour: place.style === 'alps' ? '#aaa684' : loose || !surf ? '#bba57f' : '#8b8e93' };
    return roadOf([k, surf]);
  };
  const visible = (x, y) => { const dx = x - cam.x, dy = y - cam.y; const f = dx * sy + dy * cyw; return f > -5; };
  const dCam = (x, y) => Math.hypot(x - cam.x, y - cam.y);
  const meD = riders.find(r => r.me)?.d ?? 0;
  const ahead = land.land.far ? 2600 : 900;
  let prev = null;
  for (let s = meD - BACK - 6, step = 1.5; s < meD + ahead && s < land.route.total; s += step) {
    const p = land.P(s);
    const q = roadOf(p.own);
    const rx = Math.cos((p.dir * Math.PI) / 180), ry = -Math.sin((p.dir * Math.PI) / 180);
    const z = Z(p.z) + 0.05;
    const cur = { p, q, s, rx, ry, z };
    if (prev && (visible(p.x, p.y) || visible(prev.p.x, prev.p.y))) {
      const A = prev, B = cur, wa = A.q.w / 2, wb = B.q.w / 2;
      const pt = (o, off, dz = 0) => proj(o.p.x + o.rx * off, o.p.y + o.ry * off, o.z + dz);
      const al = pt(A, -wa), ar = pt(A, wa), bl = pt(B, -wb), br = pt(B, wb);
      const dist = dCam((A.p.x + B.p.x) / 2, (A.p.y + B.p.y) / 2);
      if (al && ar && bl && br) {
        const col = css(fog(tint(shade(rgb(B.q.colour), 0, 0, 1)), dist));
        const verge = css(fog(tint(shade(rgb(place.style === 'alps' ? '#b9b2a2' : '#d9dfcf'), 0, 0, 1)), dist));
        const vl = pt(A, -wa - 0.45), vr = pt(A, wa + 0.45), wl = pt(B, -wb - 0.45), wr = pt(B, wb + 0.45);
        const lines = [];
        if (B.q.edge && dist < 260) for (const e of [-1, 1]) lines.push([pt(A, e * (wa - 0.3)), pt(A, e * (wa - 0.18)), pt(B, e * (wb - 0.18)), pt(B, e * (wb - 0.3))]);
        if (B.q.mid && dist < 200 && Math.floor(B.s / 3) % 3 === 0) lines.push([pt(A, -0.06), pt(A, 0.06), pt(B, 0.06), pt(B, -0.06)]);
        // Over water: the side of the deck, down to the water.
        const wet = [SEA, WATER].includes(land.C(A.p.x + A.rx * (wa + 3), A.p.y + A.ry * (wa + 3))) || [SEA, WATER].includes(land.C(A.p.x - A.rx * (wa + 3), A.p.y - A.ry * (wa + 3)));
        add(near(dist, 1), () => {
          const quad = (a, b, c, d, f) => { if (!a || !b || !c || !d) return; ctx.fillStyle = f; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill(); };
          if (wet) {
            for (const e of [-1, 1]) quad(pt(A, e * (wa + 0.45)), pt(B, e * (wb + 0.45)), pt(B, e * (wb + 0.45), -1.6), pt(A, e * (wa + 0.45), -1.6), css(fog(rgb('#8f9499'), dist)));
          }
          quad(vl, wl, bl, al, verge);
          quad(ar, br, wr, vr, verge);
          ctx.strokeStyle = col; ctx.lineWidth = 0.7;
          quad(al, bl, br, ar, col);
          ctx.stroke();
          for (const l of lines) quad(...l, css(fog(rgb('#ffffff'), dist)));
        });
        // Walls on the side where the ground falls away (a mountain road).
        if (place.style === 'alps' && dist < 700) {
          const bend = turn(land.P(A.s - 8).dir, land.P(A.s + 8).dir); // > 0: to the right
          for (const e of [-1, 1]) {
            if (Math.abs(bend) > 25 && Math.sign(bend) === e) continue; // not inside a hairpin
            const gx = A.p.x + A.rx * e * (wa + 4), gy = A.p.y + A.ry * e * (wa + 4);
            if (land.H(gx, gy) < A.p.z - 1.2) {
              const w0 = pt(A, e * (wa + 0.5)), w1 = pt(B, e * (wb + 0.5)), w2 = pt(B, e * (wb + 0.5), 0.6), w3 = pt(A, e * (wa + 0.5), 0.6);
              const stone = css(fog(tint(rgb(Math.floor(B.s / 4) % 2 ? '#a9a398' : '#b3ad a1'.replace(' ', ''))), dist));
              add(near(dist, 1.2), () => quad4(ctx, w0, w1, w2, w3, stone, true));
            }
          }
        }
      }
    }
    prev = cur;
    const dc = dCam(p.x, p.y);
    step = Math.min(12, Math.max(1.5, dc * 0.025));
  }

  // The other roads near by.
  for (const [k, surf, pts] of land.land.roads) {
    const q = sideOf([k, surf]);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(1, Math.ceil(len / 6));
      const rx = (y1 - y0) / len, ry = -(x1 - x0) / len;
      for (let s = 0; s < n; s++) {
        const ax = x0 + ((x1 - x0) * s) / n, ay = y0 + ((y1 - y0) * s) / n, bx = x0 + ((x1 - x0) * (s + 1)) / n, by = y0 + ((y1 - y0) * (s + 1)) / n;
        const dist = dCam((ax + bx) / 2, (ay + by) / 2);
        if (dist > 1500 || (!visible(ax, ay) && !visible(bx, by))) continue;
        if (land.D((ax + bx) / 2, (ay + by) / 2) < q.w / 2 + 1.6) continue; // under our own road
        const za = Z(land.H(ax, ay)) + 0.04, zb = Z(land.H(bx, by)) + 0.04, hw = q.w / 2;
        const a = proj(ax - rx * hw, ay - ry * hw, za), b = proj(bx - rx * hw, by - ry * hw, zb), c = proj(bx + rx * hw, by + ry * hw, zb), d = proj(ax + rx * hw, ay + ry * hw, za);
        if (!a || !b || !c || !d) continue;
        const col = css(fog(tint(rgb(q.colour)), dist));
        add(near(dist, 0.5), () => quad4(ctx, a, b, c, d, col, true));
      }
    }
  }

  // Hedges, walls, fences.
  for (const [k, pts] of land.land.lines) {
    if (pts.length === 1) {
      const [x, y] = pts[0];
      const dist = dCam(x, y);
      if (k === 'generator' && dist < 6000 && visible(x, y) && ![SEA, WATER].includes(land.C(x, y))) {
        const p = proj(x, y, Z(land.H(x, y)));
        if (p) add(near(dist), () => turbine(ctx, p, fog(rgb('#f4f6f7'), dist), hash(x)));
      }
      continue;
    }
    const tall = { hedge: 1.5, wall: 1.1, retaining_wall: 1.2, fence: 1.1, guard_rail: 0.75, city_wall: 3, jersey_barrier: 0.8 }[k] || 1;
    const colour = { hedge: '#5b8f4e', fence: '#6f6252', guard_rail: '#b9bec4' }[k] || '#c2b8a6';
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 5));
      for (let s = 0; s < n; s++) {
        const ax = x0 + ((x1 - x0) * s) / n, ay = y0 + ((y1 - y0) * s) / n, bx = x0 + ((x1 - x0) * (s + 1)) / n, by = y0 + ((y1 - y0) * (s + 1)) / n;
        const dist = dCam((ax + bx) / 2, (ay + by) / 2);
        if (dist > 500 || (!visible(ax, ay) && !visible(bx, by))) continue;
        const za = Z(land.H(ax, ay)), zb = Z(land.H(bx, by));
        const a = proj(ax, ay, za), b = proj(bx, by, zb), c = proj(bx, by, zb + tall), d = proj(ax, ay, za + tall);
        if (!a || !b || !c || !d) continue;
        const col = css(fog(tint(rgb(colour)), dist));
        if (k === 'fence') {
          // Posts and wire, not a wall.
          if (dist > 220) continue;
          const m = proj(ax, ay, za + 0.55), e = proj(bx, by, zb + 0.55);
          add(near(dist), () => {
            ctx.strokeStyle = col; ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(1, a[3] * 0.09); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(d[0], d[1]); ctx.stroke();
            ctx.lineWidth = Math.max(0.6, a[3] * 0.025); ctx.beginPath();
            ctx.moveTo(d[0], d[1]); ctx.lineTo(c[0], c[1]);
            if (m && e) { ctx.moveTo(m[0], m[1]); ctx.lineTo(e[0], e[1]); }
            ctx.stroke();
          });
          continue;
        }
        add(near(dist), () => quad4(ctx, a, b, c, d, col, true));
      }
    }
  }

  // Buildings where they stand.
  for (const [hx, hy, len, wid, ang, ht, roof, kind] of land.land.houses) {
    const dist = dCam(hx, hy);
    if (dist > 900 || !visible(hx, hy)) continue;
    add(near(dist), () => house(ctx, proj, land, Z, { hx, hy, len, wid, ang, ht, roof, kind, dist }, style, fog, tint, shade, { ...cam, z: camZ }));
  }

  // Trees: the real ones, and what the land grows.
  const trees = [];
  for (const [x, y] of land.land.trees) trees.push([x, y, 'broad', 9 + hash(x) * 7]);
  const R = 520, S = 6;
  const reach = R / Math.cos(half);
  const gx0 = Math.floor((cam.x - reach) / S), gx1 = Math.ceil((cam.x + reach) / S), gy0 = Math.floor((cam.y - reach) / S), gy1 = Math.ceil((cam.y + reach) / S);
  for (let i = gx0; i <= gx1; i++) {
    for (let j = gy0; j <= gy1; j++) {
      const r = hash2(i, j);
      const x = (i + hash2(j, i)) * S, y = (j + hash2(i + 7, j - 3)) * S;
      const dx = x - cam.x, dy = y - cam.y, f = dx * sy + dy * cyw;
      if (f < 2 || Math.hypot(dx, dy) > R || Math.abs(Math.atan2(dx * cyw - dy * sy, f)) > half) continue;
      const k = land.C(x, y);
      const z = land.H(x, y);
      const dense = { [FOREST]: 0.55, [PARK]: 0.07, [TOWN]: 0.05, [MEADOW]: 0.008, [GRASS]: 0.02, [FARM]: 0.003, [HEATH]: 0.035, [ORCHARD]: 0.35, [WET]: 0.04, [ROCK]: 0.02 }[k] || 0;
      if (r > dense) continue;
      const road = land.D(x, y);
      if (road < 6.5) continue;
      // Not on the steep cut beside the road.
      if (road < 30 && Math.abs(land.H(x + 3, y) - land.H(x - 3, y)) + Math.abs(land.H(x, y + 3) - land.H(x, y - 3)) > 5) continue;
      if (k === ROCK) { trees.push([x, y, 'rock', 1 + hash(i * 3 + j) * 1.6]); continue; }
      const kind = land.id === 'alpe' ? (z > 1500 || hash(i + j * 9) < 0.55 ? 'pine' : 'broad') : k === HEATH ? (hash(i * 5 + j) < 0.6 ? 'birch' : 'pine') : k === ORCHARD ? 'small' : k === FOREST && land.id === 'posbank' && hash(i - j) < 0.4 ? 'pine' : 'broad';
      trees.push([x, y, kind, (kind === 'pine' ? 12 : kind === 'small' ? 4 : 11) * (0.7 + hash(j * 13 + i) * 0.6)]);
    }
  }
  // Heather in bloom, near.
  if (season !== 'autumn') {
    for (let i = gx0; i <= gx1; i++) for (let j = gy0; j <= gy1; j++) {
      if (hash2(i * 3, j * 5) > 0.5) continue;
      const x = (i + hash2(j * 2, i)) * S, y = (j + hash2(i, j * 2)) * S;
      if (place.style === 'alps' || land.C(x, y) !== HEATH || land.D(x, y) < 3) continue;
      const dist = dCam(x, y);
      if (dist > 120 || !visible(x, y)) continue;
      const p = proj(x, y, Z(land.H(x, y)));
      if (p) add(near(dist), () => { ctx.fillStyle = css(fog(tint(rgb(hash(i + j) < 0.5 ? '#8c5a86' : '#a2739b')), dist)); ctx.beginPath(); ctx.ellipse(p[0], p[1], p[3] * 0.9, p[3] * 0.35, 0, 0, 7); ctx.fill(); });
    }
  }
  for (const [x, y, kind, tall] of trees) {
    const dist = dCam(x, y);
    if (dist > 900 || !visible(x, y)) continue;
    const p = proj(x, y, Z(land.H(x, y)));
    if (!p || p[0] < -200 || p[0] > w + 200) continue;
    // Near ones a little later still, so that the ground round their foot does not cut them.
    add(near(dist, Math.min(2.5, dist * 0.12)), () => tree(ctx, p, kind, tall, dist, season, fog, tint, hash(x * 3 + y)));
  }

  // Landmarks: the hairpins' signs and the kilometre posts of a climb.
  if (land.id === 'alpe') {
    const bends = hairpins(land);
    bends.forEach((b, i) => {
      const n = bends.length - i;
      const p = land.P(b.d);
      const side = b.turn > 0 ? 1 : -1; // inside of the bend
      const rx = Math.cos((p.dir * Math.PI) / 180), ry = -Math.sin((p.dir * Math.PI) / 180);
      const x = p.x + rx * side * 5.2, y = p.y + ry * side * 5.2;
      const dist = dCam(x, y);
      if (dist > 400 || !visible(x, y)) return;
      const q = proj(x, y, Z(p.z));
      if (q) add(near(dist, 2), () => hairpinSign(ctx, q, n, Math.round(p.z), dist, fog));
    });
    for (let km = 1; km * 1000 < land.route.total; km++) {
      const d0 = km * 1000;
      const p = land.P(d0), q2 = land.P(Math.min(land.route.total, d0 + 1000));
      const x = p.x + Math.cos((p.dir * Math.PI) / 180) * 4.4, y = p.y - Math.sin((p.dir * Math.PI) / 180) * 4.4;
      const dist = dCam(x, y);
      if (dist > 300 || !visible(x, y)) continue;
      const q = proj(x, y, Z(p.z));
      const left = (land.route.total - d0) / 1000, grade = ((q2.z - p.z) / Math.max(1, Math.min(1000, land.route.total - d0))) * 100;
      if (q) add(near(dist, 2), () => kmPost(ctx, q, Math.round(left), grade, dist, fog));
    }
  }
  // Riders.
  for (const r of riders) {
    const p = land.P(r.d);
    const rx = Math.cos((p.dir * Math.PI) / 180), ry = -Math.sin((p.dir * Math.PI) / 180);
    const x = p.x + rx * r.side, y = p.y + ry * r.side;
    const q = proj(x, y, Z(p.z) + 0.05);
    if (!q) continue;
    const rel = turn((cam.yaw * 180) / Math.PI, p.dir);
    const dist = dCam(x, y);
    add(near(dist, 2), () => rider(ctx, q, r, rel));
  }

  items.sort((a, b) => b.depth - a.depth);
  for (const it of items) it.fn();

  // Names: the riders ahead.
  const taken = [];
  for (const r of riders) {
    if (r.me || !r.name) continue;
    const p = land.P(r.d);
    const rx = Math.cos((p.dir * Math.PI) / 180), ry = -Math.sin((p.dir * Math.PI) / 180);
    const q = proj(p.x + rx * r.side, p.y + ry * r.side, Z(p.z));
    if (q && q[3] > 9) tag(ctx, q[0], q[1], q[3], r, taken);
  }
  if (caption) {
    ctx.font = '600 13px Overpass, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(20,48,61,.78)';
    const tw = ctx.measureText(caption).width;
    ctx.beginPath(); ctx.roundRect(8, h - 30, tw + 16, 22, 5); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(caption, 16, h - 14);
  }
}

// The hairpins of a climb: where the road turns back on itself.
export function hairpins(land) {
  const r = land.route, out = [];
  for (let d = 30; d < r.total - 30; d += 10) {
    const t = turn(at(r, d - 30).dir, at(r, d + 30).dir);
    if (Math.abs(t) > 130) {
      const l = out.at(-1);
      if (l && d - l.last <= 30) { l.last = d; if (Math.abs(t) > Math.abs(l.turn)) { l.turn = t; l.d = d; } } else out.push({ d, turn: t, last: d });
    }
  }
  return out.filter(b => b.d < r.total - 200);
}

function quad4(ctx, a, b, c, d, fill, stroke) {
  if (!a || !b || !c || !d) return;
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill();
  if (stroke) { ctx.strokeStyle = fill; ctx.lineWidth = 0.6; ctx.stroke(); }
}

function clouds(ctx, w, horizon, yaw, light) {
  ctx.fillStyle = light === 'evening' ? 'rgba(255,226,196,.8)' : light === 'fog' ? 'rgba(255,255,255,.4)' : 'rgba(255,255,255,.85)';
  const pan = (yaw / (Math.PI * 2)) * 5 * w;
  for (let i = 0; i < 14; i++) {
    const r = 18 + hash(i) * 50;
    const x = ((hash(i + 40) * 5 * w - pan) % (5 * w) + 5 * w) % (5 * w) - w * 0.5;
    if (x > w * 1.3) continue;
    const y = horizon - (horizon + 200) * (0.18 + hash(i + 80) * 0.6);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.9, r * 0.36, 0, 0, 7);
    ctx.ellipse(x + r * 0.5, y - r * 0.25, r, r * 0.42, 0, 0, 7);
    ctx.ellipse(x - r * 0.6, y - r * 0.15, r * 0.7, r * 0.3, 0, 0, 7);
    ctx.fill();
  }
}

function house(ctx, proj, land, Z, b, style, fog, tint, shade, cam) {
  const { hx, hy, len, wid, ang, ht, roof, kind, dist } = b;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const corners = [[-len / 2, -wid / 2], [len / 2, -wid / 2], [len / 2, wid / 2], [-len / 2, wid / 2]].map(([u, v]) => [hx + u * ca - v * sa, hy + u * sa + v * ca]);
  const z0 = Z(Math.min(...corners.map(([x, y]) => land.H(x, y))));
  // In the water (the storm barrier's pier tops): concrete, flat, up from the water past the road.
  const wet = [SEA, WATER].includes(land.C(hx, hy));
  const pitched = !wet && (roof === 'gabled' || roof === 'hipped' || roof === 'pyramidal' || roof === 'gambrel' || roof === 'mansard');
  const rh = pitched ? Math.min(6, wid * 0.42) : 0;
  const hs = hash(hx * 0.37 + hy * 1.3);
  const wall = wet ? rgb('#e2dfd7') : rgb(style.walls[Math.floor(hs * style.walls.length)]);
  const roofC = wet ? rgb('#8e8c86') : rgb(style.roofs[Math.floor(hash(hx + hy) * style.roofs.length)]);
  const top = wet ? Math.max(z0 + 2, Z(cam.ground) + 2.8) : z0 + ht;
  const P = (x, y, z) => proj(x, y, z);
  // Walls facing the camera, far ones first.
  const sides = [0, 1, 2, 3].map(i => {
    const a = corners[i], c = corners[(i + 1) % 4];
    const mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2;
    const nx = (c[1] - a[1]), ny = -(c[0] - a[0]);
    const facing = nx * (cam.x - mx) + ny * (cam.y - my) > 0;
    return { a, c, mx, my, nx, ny, facing, d: Math.hypot(mx - cam.x, my - cam.y), gable: i % 2 === 1 };
  }).filter(s => s.facing).sort((p, q) => q.d - p.d);
  for (const s of sides) {
    const n = Math.hypot(s.nx, s.ny);
    const col = css(fog(tint(shade(wall, s.nx / n, s.ny / n, 0.15)), dist));
    const pts = [P(s.a[0], s.a[1], z0), P(s.c[0], s.c[1], z0), P(s.c[0], s.c[1], top), P(s.a[0], s.a[1], top)];
    if (pts.some(p => !p)) continue;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(...pts[0]); ctx.lineTo(...pts[1]); ctx.lineTo(...pts[2]);
    if (pitched && s.gable) { const g = P(s.mx, s.my, top + rh); if (g) ctx.lineTo(g[0], g[1]); }
    ctx.lineTo(...pts[3]);
    ctx.closePath();
    ctx.fill();
    // Windows, when near enough to see them.
    const k = pts[0][3];
    if (k > 5 && ht > 3 && !wet) {
      const wl = Math.hypot(s.c[0] - s.a[0], s.c[1] - s.a[1]);
      const floors = Math.max(1, Math.floor(ht / 3));
      const nW = Math.max(1, Math.floor(wl / 3.2));
      ctx.fillStyle = css(fog(rgb('#3d4b57'), dist));
      for (let f = 0; f < floors; f++) for (let i = 0; i < nW; i++) {
        if (hash(hx + i * 7 + f * 13) < 0.18) continue;
        const u0 = (i + 0.3) / nW, u1 = (i + 0.7) / nW, v0 = z0 + f * 3 + 1.0, v1 = v0 + 1.3;
        const at2 = (u, v) => P(s.a[0] + (s.c[0] - s.a[0]) * u, s.a[1] + (s.c[1] - s.a[1]) * u, v);
        const q = [at2(u0, v0), at2(u1, v0), at2(u1, v1), at2(u0, v1)];
        if (q.some(p => !p)) continue;
        ctx.beginPath(); ctx.moveTo(...q[0]); ctx.lineTo(...q[1]); ctx.lineTo(...q[2]); ctx.lineTo(...q[3]); ctx.fill();
      }
    }
  }
  // The roof.
  if (pitched) {
    const r0 = [(corners[0][0] + corners[3][0]) / 2, (corners[0][1] + corners[3][1]) / 2];
    const r1 = [(corners[1][0] + corners[2][0]) / 2, (corners[1][1] + corners[2][1]) / 2];
    for (const [i, j] of [[0, 1], [2, 3]]) {
      const a = corners[i], c = corners[j];
      const mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2;
      const ux = mx - hx, uy = my - hy, un = Math.hypot(ux, uy);
      const nz = (wid / 2) / Math.hypot(wid / 2, rh);
      const nh = rh / Math.hypot(wid / 2, rh);
      const n = [(ux / un) * nh, (uy / un) * nh, nz];
      const facing = (cam.x - mx) * n[0] + (cam.y - my) * n[1] + (cam.z - top) * n[2] > -2;
      if (!facing) continue;
      const ridgeA = i === 0 ? r0 : r1, ridgeB = i === 0 ? r1 : r0;
      const pts = [P(a[0], a[1], top), P(c[0], c[1], top), P(ridgeB[0], ridgeB[1], top + rh), P(ridgeA[0], ridgeA[1], top + rh)];
      if (pts.some(p => !p)) continue;
      ctx.fillStyle = css(fog(tint(shade(roofC, ...n)), dist));
      ctx.beginPath(); ctx.moveTo(...pts[0]); ctx.lineTo(...pts[1]); ctx.lineTo(...pts[2]); ctx.lineTo(...pts[3]); ctx.closePath(); ctx.fill();
    }
  } else if (cam.z > top - 1) {
    const pts = corners.map(([x, y]) => P(x, y, top));
    if (!pts.some(p => !p)) { ctx.fillStyle = css(fog(tint(mix(roofC, [200, 200, 200], 0.4)), dist)); ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.fill(); }
  }
  // A church: its tower and spire.
  if (kind === 'church' || kind === 'chapel') {
    const [x, y] = corners[0];
    const b0 = P(x, y, z0), t = P(x, y, z0 + ht + 14), s = P(x, y, z0 + ht + 24);
    if (b0 && t && s) {
      const k = b0[3];
      ctx.fillStyle = css(fog(tint(shade(wall, 0.3, 0.3, 0.2)), dist));
      ctx.fillRect(b0[0] - 2.2 * k, t[1], 4.4 * k, b0[1] - t[1]);
      ctx.fillStyle = css(fog(tint(roofC), dist));
      ctx.beginPath(); ctx.moveTo(b0[0] - 2.6 * k, t[1]); ctx.lineTo(s[0], s[1]); ctx.lineTo(b0[0] + 2.6 * k, t[1]); ctx.fill();
    }
  }
}

function tree(ctx, p, kind, tall, dist, season, fog, tint, r) {
  const [x, y, , k] = p;
  const s = tall * k;
  if (s < 1.2) return;
  const autumn = season === 'autumn';
  const col = c => css(fog(tint(rgb(c)), dist));
  if (k > 3 && kind !== 'rock') {
    ctx.fillStyle = 'rgba(30,50,30,.16)';
    ctx.beginPath(); ctx.ellipse(x, y, s * 0.28, s * 0.06, 0, 0, 7); ctx.fill();
  }
  if (kind === 'rock') {
    ctx.fillStyle = col(r < 0.5 ? '#9d978d' : '#b0aa9f');
    ctx.beginPath(); ctx.ellipse(x, y - s * 0.3, s * 0.6, s * 0.4, 0, Math.PI, 0); ctx.fill();
    return;
  }
  if (kind === 'pine') {
    ctx.fillStyle = col('#6f5a44');
    ctx.fillRect(x - s * 0.02, y - s * 0.2, s * 0.04, s * 0.2);
    for (const [c, a, b, t] of [['#3f7356', 0.22, 0.12, 0.62], ['#4c8462', 0.17, 0.4, 0.86], ['#5b9470', 0.11, 0.66, 1]]) {
      ctx.fillStyle = col(c);
      ctx.beginPath(); ctx.moveTo(x - s * a, y - s * b); ctx.lineTo(x, y - s * t); ctx.lineTo(x + s * a, y - s * b); ctx.fill();
    }
    return;
  }
  if (kind === 'birch') {
    ctx.fillStyle = col('#efede6');
    ctx.fillRect(x - s * 0.018, y - s * 0.55, s * 0.036, s * 0.55);
    ctx.fillStyle = col(autumn ? '#d8b04a' : '#8fbf6a');
    ctx.beginPath(); ctx.ellipse(x, y - s * 0.66, s * 0.17, s * 0.3, 0, 0, 7); ctx.fill();
    return;
  }
  const leaf = autumn ? (r < 0.33 ? '#c9893c' : r < 0.66 ? '#a8783e' : '#7f8a3e') : (r < 0.5 ? '#5f9a5c' : '#6aa562');
  const light = autumn ? '#e0a650' : '#7ab56c';
  ctx.fillStyle = col('#7d6a52');
  ctx.fillRect(x - s * 0.03, y - s * 0.38, s * 0.06, s * 0.38);
  ctx.fillStyle = col(leaf);
  ctx.beginPath();
  ctx.ellipse(x, y - s * 0.64, s * 0.3, s * 0.3, 0, 0, 7);
  ctx.ellipse(x - s * 0.18, y - s * 0.52, s * 0.2, s * 0.18, 0, 0, 7);
  ctx.ellipse(x + s * 0.2, y - s * 0.54, s * 0.19, s * 0.17, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = col(light);
  ctx.beginPath(); ctx.ellipse(x - s * 0.08, y - s * 0.74, s * 0.15, s * 0.12, 0, 0, 7); ctx.fill();
}

function turbine(ctx, p, c, r) {
  const [x, y, , k] = p;
  ctx.strokeStyle = css(c);
  ctx.lineWidth = Math.max(1, 3 * k);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 80 * k); ctx.stroke();
  ctx.lineWidth = Math.max(1, 1.6 * k);
  for (let i = 0; i < 3; i++) {
    const a = r * 6 + (i * 2 * Math.PI) / 3;
    ctx.beginPath(); ctx.moveTo(x, y - 80 * k); ctx.lineTo(x + Math.cos(a) * 40 * k, y - 80 * k + Math.sin(a) * 40 * k); ctx.stroke();
  }
}

function hairpinSign(ctx, q, n, ele, dist, fog) {
  const [x, y, , k] = q;
  if (k < 2) return;
  ctx.fillStyle = css(fog(rgb('#d8d8d8'), dist));
  ctx.fillRect(x - 0.05 * k, y - 2.3 * k, 0.1 * k, 2.3 * k);
  ctx.fillStyle = css(fog(rgb('#1f4e8c'), dist));
  ctx.beginPath(); ctx.roundRect(x - 0.6 * k, y - 2.95 * k, 1.2 * k, 0.8 * k, 0.07 * k); ctx.fill();
  if (k < 14) return;
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.font = `800 ${0.33 * k}px Overpass, sans-serif`;
  ctx.fillText(`Virage ${n}`, x, y - 2.58 * k);
  ctx.font = `600 ${0.19 * k}px Overpass, sans-serif`;
  ctx.fillText(`alt. ${ele} m`, x, y - 2.31 * k);
}

function kmPost(ctx, q, left, grade, dist, fog) {
  const [x, y, , k] = q;
  if (k < 2) return;
  ctx.fillStyle = css(fog(rgb('#f4f2ec'), dist));
  ctx.beginPath(); ctx.roundRect(x - 0.22 * k, y - 1.0 * k, 0.44 * k, 1.0 * k, 0.05 * k); ctx.fill();
  ctx.fillStyle = css(fog(rgb('#f2c94c'), dist));
  ctx.fillRect(x - 0.22 * k, y - 1.0 * k, 0.44 * k, 0.22 * k);
  if (k < 16) return;
  ctx.fillStyle = '#14303d';
  ctx.textAlign = 'center';
  ctx.font = `800 ${0.2 * k}px Overpass, sans-serif`;
  ctx.fillText(`${left} km`, x, y - 0.55 * k);
  ctx.font = `600 ${0.13 * k}px Overpass, sans-serif`;
  ctx.fillText(`${grade.toFixed(1).replace('.', ',')}%`, x, y - 0.32 * k);
}

// A rider: from behind, or from the side in a bend (rel: degrees the road
// turns away from where the camera looks).
function rider(ctx, q, r, rel) {
  const [x, y, , k] = q;
  const a = r.crank ?? 0;
  if (Math.abs(rel) < 42 || Math.abs(rel) > 150) return back(ctx, x, y, k, r, a);
  return side(ctx, x, y, k, r, a, rel > 0 ? 1 : -1, Math.min(1, Math.abs(Math.sin((rel * Math.PI) / 180))));
}

// As world.js draws a rider from behind.
function back(ctx, x, y, k, r, a) {
  const limb = (pts, width, color) => {
    ctx.strokeStyle = color; ctx.lineWidth = width * k; ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * k, y - py * k) : ctx.moveTo(x + px * k, y - py * k)));
    ctx.stroke();
  };
  const up = r.stand || 0, lift = up * 0.2, rock = Math.sin(a) * up * 0.12, sway = Math.sin(a) * (0.015 + up * 0.02);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(40,50,50,.18)';
  ctx.beginPath(); ctx.ellipse(x, y, 0.34 * k, 0.07 * k, 0, 0, 7); ctx.fill();
  limb([[0, 0.03], [rock * 0.66, 0.66]], 0.05, '#22333b');
  for (const s of [-1, 1]) {
    const foot = 0.3 + 0.16 * Math.sin(a + (s > 0 ? Math.PI : 0));
    const knee = [s * 0.14 + rock * 0.5, 0.42 + foot * 0.55 + lift * 0.7];
    const ankle = [s * 0.12 + rock * foot, foot];
    limb([[s * 0.1 + sway, 0.92 + lift], knee], 0.14, '#2b3b44');
    limb([knee, ankle], 0.095, '#e0b394');
    limb([ankle, [ankle[0], foot - 0.04]], 0.1, '#fff');
  }
  for (const s of [-1, 1]) limb([[s * 0.17 + sway, 1.34 + lift], [s * 0.25 + rock * 1.1, 1.1 + lift * 0.4], [s * 0.2 + rock, 0.98]], 0.085, r.color);
  limb([[sway, 0.97 + lift], [0, 1.0 + lift]], 0.3, '#2b3b44');
  const top = (dy, dx = 0) => [x + (sway + dx) * k, y - (dy + lift) * k];
  ctx.fillStyle = r.color;
  ctx.beginPath();
  ctx.moveTo(...top(0.98, -0.14)); ctx.quadraticCurveTo(...top(1.3, -0.26), ...top(1.43, -0.16));
  ctx.lineTo(...top(1.43, 0.16)); ctx.quadraticCurveTo(...top(1.3, 0.26), ...top(0.98, 0.14)); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.fillRect(...top(1.27, -0.2), 0.4 * k, 0.07 * k);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(...top(1.56), 0.12 * k, 0.14 * k, 0, 0, 7); ctx.fill();
  ctx.fillStyle = r.color;
  ctx.fillRect(...top(1.7, -0.025), 0.05 * k, 0.24 * k);
}

// From the side: wheels, frame, and a rider leaning over the bars. dir: 1
// when riding to the right of the screen. sq: how side-on (0..1).
function side(ctx, x, y, k, r, a, dir, sq) {
  const W = 0.34, L = 0.5 * sq;
  const X = u => x + dir * u * k * (L / 0.5);
  const Y = v => y - v * k;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(40,50,50,.18)';
  ctx.beginPath(); ctx.ellipse(x, y, (0.6 * sq + 0.25) * k, 0.07 * k, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#22333b';
  ctx.lineWidth = 0.045 * k;
  for (const u of [-0.5, 0.5]) { ctx.beginPath(); ctx.ellipse(X(u), Y(W), Math.max(0.5, W * k * sq), W * k, 0, 0, 7); ctx.stroke(); }
  const line = (pts, width, color) => { ctx.strokeStyle = color; ctx.lineWidth = width * k; ctx.beginPath(); pts.forEach(([u, v], i) => (i ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v)))); ctx.stroke(); };
  line([[-0.5, W], [-0.05, W], [0.4, 0.8], [-0.1, 0.78], [-0.05, W]], 0.04, r.color);
  line([[0.5, W], [0.4, 0.8], [0.46, 0.9]], 0.04, '#22333b');
  const hip = [-0.12, 0.98 + (r.stand || 0) * 0.15];
  for (const s of [0, Math.PI]) {
    const fx = -0.05 + Math.cos(a + s) * 0.17, fy = W + Math.sin(a + s) * 0.17;
    const knee = [(hip[0] + fx) / 2 + 0.18, (hip[1] + fy) / 2 + 0.12];
    line([hip, knee], 0.12, '#2b3b44');
    line([knee, [fx, fy]], 0.085, '#e0b394');
  }
  line([hip, [0.28, 1.32]], 0.26, r.color);
  line([[0.24, 1.3], [0.4, 1.05], [0.46, 0.92]], 0.075, r.color);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(X(0.36), Y(1.5), 0.13 * k * Math.max(0.6, sq), 0.12 * k, 0, 0, 7); ctx.fill();
}

function tag(ctx, x, y, k, r, taken) {
  const size = Math.max(12, Math.min(17, 0.2 * k));
  ctx.font = `600 ${size}px Overpass, sans-serif`;
  ctx.textAlign = 'center';
  const w = ctx.measureText(r.name).width + size;
  const top = y - 1.85 * k - size;
  if (taken.some(t => Math.abs(t.x - x) < (t.w + w) / 2 + 2 && Math.abs(t.top - top) < size * 1.6)) return;
  taken.push({ x, w, top });
  ctx.fillStyle = r.lead ? '#ffd23f' : '#fff';
  ctx.beginPath(); ctx.roundRect(x - w / 2, top, w, size * 1.45, 4); ctx.fill();
  ctx.fillStyle = '#14303d';
  ctx.fillText(r.name, x, top + size * 1.06);
}
