// What stands in the world besides the ground, the road and the houses
// (house.js), where scenery.js places it: towers, wind turbines and pylons;
// lamps, benches and bus stops; hedges, walls, fences, railways and power
// lines. As triangles in scenery.js's meshes (Pen), and small things that
// come many times as fittings (fittings.js), which take the same calls. No DOM.
//
// Three levels of detail (0 low, 1 normal, 2 high): low is the plain
// shapes; normal adds the street furniture, hedges and wires of what is
// near; high more of it, further off.

export const DETAIL = ['low', 'normal', 'high'];

// What the walls and roofs of houses are made of, by the map's word for it:
// a picture of each (generate/textures.py; scenery.js's materialPicture
// names it), size m to a side, that world3d.js's front() lays on a face.
export const FRONTS = [{ name: 'brick', size: 1.4 }, { name: 'plaster', size: 3 }, { name: 'stone', size: 2 }, { name: 'wood', size: 1.6 },
  { name: 'roof_tiles', size: 4, roof: true }, { name: 'slate', size: 2, roof: true }, { name: 'iron', size: 1.2, roof: true }];
// The material (scenery.js's Mesh.v) of a face of one: from FRONT_AT up, above MATERIALS'.
export const FRONT_AT = 32;
FRONTS.forEach((f, i) => { f.at = FRONT_AT + i; });
export const made = name => FRONTS.find(f => f.name === name)?.at || 0;

export const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
export const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const pick = (list, n) => list[Math.floor(hash(n) * list.length) % list.length];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

// ---------- drawing ----------

const FOOT = 0.68; // how open a wall's foot lies (Mesh.v's ao)
const THIN = 0.15; // m: a wire, a rail or a bar less wide throws no shadow (Mesh.v's a of what has no material; shaders/ground.js's CAST_VS)

// Into one mesh (scenery.js's Mesh), growing its block's box. foot: from
// where what is drawn keeps its true height, where the ground is drawn
// `tall` times higher (scenery.js's EX); null: it goes with the ground.
export class Pen {
  constructor(m, grow, tall = 1) { this.m = m; this.grow = grow; this.tall = tall; this.foot = null; this.thin = 0; }
  // A flat face: its corners in order (a fan from the first); its colour c,
  // the way it faces n (as Mesh.v has it) and how open it lies ao, each one
  // for all or one per corner; of material `of`.
  face(pts, c, n, of = 0, ao = 1) {
    const { m, foot, tall } = this, oneWay = typeof n[0] === 'number', oneColour = typeof c[0] === 'number', oneAo = typeof ao === 'number';
    let first = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], z = foot === null ? p[2] : foot + (p[2] - foot) / tall;
      this.grow(p[0], p[1], z);
      const id = m.v(p[0], p[1], z, oneWay ? n : n[i], oneColour ? c : c[i], of, oneAo ? ao : ao[i], of ? 0 : this.thin);
      if (!i) first = id;
    }
    for (let i = 1; i + 1 < pts.length; i++) m.tri(first, first + i, first + i + 1);
  }
  // A wall from a to b ([x, y]), outward to the right of a → b (a ring
  // anticlockwise has them all outward); less open at its foot.
  wall(a, b, z0, z1, c, of = 0) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    this.face([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], c, [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0], of, [FOOT, FOOT, 1, 1]);
  }
  // A flat face that faces the way its corners go round anticlockwise.
  flat(pts, c, of = 0, ao = 1) {
    const a = pts[0], b = pts[1], z = pts[pts.length - 1], [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [zx, zy, zz] = [z[0] - a[0], z[1] - a[1], z[2] - a[2]];
    this.face(pts, c, [by * zz - bz * zy, bz * zx - bx * zz, bx * zy - by * zx], of, ao);
  }
  // A house's wall, as `wall`: in the shade of the ground at its foot, and of
  // what hangs over it at its top (from 1.3 m and 1 m off), each so open.
  rise(a, b, z0, z1, c, of = 0, top = 1, foot = FOOT) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0];
    const at = [[z0, foot], ...(z1 - z0 > 3 && foot < 0.9 ? [[z0 + 1.3, 0.98]] : []), ...(top < 1 && z1 - z0 > 3 ? [[z1 - 1, 1]] : []), [z1, top]];
    for (let i = 1; i < at.length; i++) {
      const [[za, p], [zb, q]] = [at[i - 1], at[i]];
      this.face([[a[0], a[1], za], [b[0], b[1], za], [b[0], b[1], zb], [a[0], a[1], zb]], c, n, of, [p, p, q, q]);
    }
  }
  // A spire: n flat sides from r0 at z0 to r1 at z1.
  cone(x, y, z0, z1, r0, n, c, turn = 0, of = 0, r1 = 0) {
    const at = (i, r, z) => { const a = turn + (i / n) * 2 * Math.PI; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; };
    for (let i = 0; i < n; i++) this.flat(r1 ? [at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)] : [at(i, r0, z0), at(i + 1, r0, z0), [x, y, z1]], c, of);
  }
  // A box l × w × h, its foot's middle at (x, y, z0), turned ang; under: seen from below too.
  box(x, y, z0, l, w, h, ang, side, top = side, of = 0, under = false) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const cs = [[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]].map(([u, v]) => [x + u * ca - v * sa, y + u * sa + v * ca]);
    for (let i = 0; i < 4; i++) this.wall(cs[i], cs[(i + 1) % 4], z0, z0 + h, side, of);
    if (top) this.face(cs.map(([a, b]) => [a, b, z0 + h]), top, [0, 0, 1]);
    if (under) this.face(cs.map(([a, b]) => [a, b, z0]).reverse(), side, [0, 0, -1], 0, FOOT);
  }
  // Walls round a ring of [x, y], z0 to z1, of material `of`, and a flat top.
  prism(ring, z0, z1, side, top, of = 0) {
    const r = area(ring) < 0 ? [...ring].reverse() : ring;
    for (let i = 0; i < r.length; i++) this.wall(r[i], r[(i + 1) % r.length], z0, z1, side, of);
    if (top) for (const [a, b, c] of earcut(r)) this.face([[...r[a], z1], [...r[b], z1], [...r[c], z1]], top, [0, 0, 1]);
  }
  // Round, n sides, radius r0 at z0 to r1 at z1 (0: a point); of eight sides or fewer one sees them.
  cyl(x, y, z0, z1, r0, r1, n, c, top) {
    const k = (r0 - r1) / Math.max(0.01, z1 - z0);
    const at = (i, r, z) => { const a = (i / n) * 2 * Math.PI; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; };
    for (let i = 0; i < n; i++) {
      const way = j => { const m = (j / n) * 2 * Math.PI; return [Math.cos(m), Math.sin(m), k]; }, a = way(n > 8 ? i : i + 0.5), b = way(n > 8 ? i + 1 : i + 0.5);
      if (r1 > 0) this.face([at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)], c, [a, b, b, a]);
      else this.face([at(i, r0, z0), at(i + 1, r0, z0), [x, y, z1]], c, [a, b, way(i + 0.5)]);
    }
    if (top && r1 > 0) this.face(Array.from({ length: n }, (_, i) => at(i, r1, z1)), top, [0, 0, 1]);
  }
  // A square beam from a to b ([x, y, z]), r each way from its axis.
  beam(a, b, r, c) {
    const d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const u = unit(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(d, u);
    const off = (s, t) => [(s * u[0] + t * v[0]) * r, (s * u[1] + t * v[1]) * r, (s * u[2] + t * v[2]) * r];
    const sq = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    this.thin = 2 * r < THIN ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      const o0 = off(...sq[i]), o1 = off(...sq[(i + 1) % 4]);
      const n = [o0[0] + o1[0], o0[1] + o1[1], o0[2] + o1[2]];
      this.face([[a[0] + o0[0], a[1] + o0[1], a[2] + o0[2]], [a[0] + o1[0], a[1] + o1[1], a[2] + o1[2]],
        [b[0] + o1[0], b[1] + o1[1], b[2] + o1[2]], [b[0] + o0[0], b[1] + o0[1], b[2] + o0[2]]], c, n);
    }
    this.thin = 0;
  }
  // A lump: an ellipsoid of n sides, its middle at (x, y, z).
  blob(x, y, z, rx, ry, rz, c, n = 6, turn = 0) {
    const lat = [-Math.PI / 2, -0.3, 0.5, Math.PI / 2];
    const at = (i, t) => { const a = ((i + turn) / n) * 2 * Math.PI; return [x + Math.cos(a) * Math.cos(t) * rx, y + Math.sin(a) * Math.cos(t) * ry, z + Math.sin(t) * rz]; };
    for (let j = 0; j + 1 < lat.length; j++) for (let i = 0; i < n; i++) {
      const a = ((i + 0.5 + turn) / n) * 2 * Math.PI, t = (lat[j] + lat[j + 1]) / 2;
      this.face([at(i, lat[j]), at(i + 1, lat[j]), at(i + 1, lat[j + 1]), at(i, lat[j + 1])], c,
        unit([Math.cos(a) * Math.cos(t) / rx, Math.sin(a) * Math.cos(t) / ry, Math.sin(t) / rz]));
    }
  }
  // A flat band w wide along [x, y, z] points, mitred at the corners, of material `of`.
  strip(pts, w, c, of = 0, ao = 1) {
    const side = sides(pts, w / 2);
    for (let i = 0; i + 1 < pts.length; i++) this.face([side[i][0], side[i + 1][0], side[i + 1][1], side[i][1]], c, [0, 0, 1], of, ao);
  }
  // A wall w thick and h high along [x, y, z] points (its foot), with a top; under: seen from below too.
  band(pts, w, h, c, top = c, of = 0, under = false) {
    const side = sides(pts, w / 2);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [l0, r0] = side[i], [l1, r1] = side[i + 1];
      const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], L = Math.hypot(dx, dy) || 1;
      const up = p => [p[0], p[1], p[2] + h];
      this.face([r0, r1, up(r1), up(r0)], c, [dy / L, -dx / L, 0], of, [FOOT, FOOT, 1, 1]);
      this.face([l1, l0, up(l0), up(l1)], c, [-dy / L, dx / L, 0], of, [FOOT, FOOT, 1, 1]);
      this.face([up(l0), up(r0), up(r1), up(l1)], top, [0, 0, 1]);
      if (under) this.face([l0, l1, r1, r0], c, [0, 0, -1], of, FOOT);
    }
    const end = (i, s) => {
      const [l, r] = side[i];
      const n = [pts[i][0] - pts[i - s][0], pts[i][1] - pts[i - s][1], 0];
      this.face([l, r, [r[0], r[1], r[2] + h], [l[0], l[1], l[2] + h]], c, n, of);
    };
    if (pts.length > 1) { end(0, -1); end(pts.length - 1, 1); }
  }
  // A ribbon standing h high along [x, y, z] points: a rail, a wire.
  ribbon(pts, h, c) {
    this.thin = h < THIN ? 1 : 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      this.face([a, b, [b[0], b[1], b[2] + h], [a[0], a[1], a[2] + h]], c, [(b[1] - a[1]) / L, -(b[0] - a[0]) / L, 0, 1]);
    }
    this.thin = 0;
  }
}

// Each point of a line, w to its left and to its right (mitred, at most 2 w).
function sides(pts, w) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const d0 = unit([p[0] - a[0] || b[0] - p[0], p[1] - a[1] || b[1] - p[1], 0]), d1 = unit([b[0] - p[0] || p[0] - a[0], b[1] - p[1] || p[1] - a[1], 0]);
    let nx = -(d0[1] + d1[1]), ny = d0[0] + d1[0];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l; ny /= l;
    const k = Math.min(2, 1 / Math.max(0.5, nx * -d1[1] + ny * d1[0]));
    return [[p[0] + nx * w * k, p[1] + ny * w * k, p[2]], [p[0] - nx * w * k, p[1] - ny * w * k, p[2]]];
  });
}

export function area(r) {
  let s = 0;
  for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}

// A ring (anticlockwise, no holes) in triangles: [i, j, k] each.
export function earcut(r) {
  const idx = r.map((_, i) => i), out = [];
  const conv = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 1e-9;
  // In it or on its edge: a corner inward on the cut from a to c blocks it.
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p, a, b, c) => cr(a, b, p) >= -1e-9 && cr(b, c, p) >= -1e-9 && cr(c, a, p) >= -1e-9;
  let guard = 0;
  while (idx.length > 3 && guard++ < 2000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = r[ia], b = r[ib], c = r[ic];
      if (!conv(a, b, c)) continue;
      const same = p => (p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1]);
      if (idx.some(k => k !== ia && k !== ib && k !== ic && !same(r[k]) && inside(r[k], a, b, c))) continue;
      out.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx);
  return out;
}

// ---------- colours ----------

const BRICK = ['#8f5a49', '#9a5b48', '#7f4b3d', '#a3654f'].map(hex);
const SLATE = hex('#4a4f57');
const WHITE = hex('#e6e6e1'), STEEL = hex('#8d959b'), DARK = hex('#3b3f44'), WOOD = hex('#7a5a3c'), STONE = hex('#b0aa9e'), SOIL = hex('#3e3127');
// The flowers at a window and in a tub.
export const BLOOMS = ['#b5342c', '#c2467a', '#c9402f', '#d9b23c'].map(hex);
const NAMED = { white: '#ebe8e0', black: '#333333', grey: '#9a9a9a', gray: '#9a9a9a', red: '#9a4a3e', brown: '#7a5a3c', yellow: '#d9c385',
  beige: '#d9ccb0', green: '#5f7f5a', blue: '#5c6f8a', orange: '#c08048' };
// Those words as the code of a web page, as Overture gives them where a mapper wrote the word: no house is as red as #ff0000.
const CODED = { '#ffffff': 'white', '#000000': 'black', '#808080': 'grey', '#ff0000': 'red', '#a52a2a': 'brown', '#8b4513': 'brown', '#ffff00': 'yellow', '#f5f5dc': 'beige',
  '#008000': 'green', '#00ff00': 'green', '#0000ff': 'blue', '#ffa500': 'orange' };
// A colour as the map gives it, a hex code or one of NAMED's words; else null.
export const colourOf = s => {
  if (!s) return null;
  const said = String(s).toLowerCase().trim(), t = CODED[said] || said;
  if (/^#[0-9a-f]{6}$/.test(t)) return hex(t);
  return NAMED[t] ? hex(NAMED[t]) : null;
};

// A region's colours (looks.js) as [r, g, b], once each.
const LOOKED = new Map();
export function lookOf(R) {
  if (!LOOKED.has(R)) {
    const c = v => (!v ? null : [v].flat().map(hex)), own = v => (v === 'brick' ? null : hex(v));
    LOOKED.set(R, { frame: c(R.frame), doors: c(R.doors), shutters: c(R.shutters), wood: c(R.balcony), timber: c(R.timber), upper: c(R.upper), plinth: c(R.plinth),
      trim: c(R.trim), courses: hex(R.courseOf), gutter: c(R.gutter), shops: c(R.shopWalls), wall: own(R.wall), fence: hex(R.fence),
      church: R.church && { ...R.church, wall: own(R.church.wall), roof: hex(R.church.roof) } });
  }
  return LOOKED.get(R);
}

// A table under a parasol, with chairs at high.
export function parasol(D, x, y, z, c, detail) {
  D.box(x, y, z, 0.12, 0.12, 2.3, 0, DARK);
  D.cyl(x, y, z + 2.0, z + 2.55, 1.35, 0, 6, c);
  D.box(x, y, z + 0.72, 0.8, 0.8, 0.05, 0.4, WOOD);
  if (detail > 1) for (const [dx, dy] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) D.box(x + dx, y + dy, z, 0.42, 0.42, 0.46, 0, hex('#5b5f64'));
}

// ---------- what stands on its own ----------

// [kind, x, y, height?, more?] at z, near m from the route. dir: which way it faces (the road's).
export function thing(ctx, kind, x, y, z, ht, more, near, dir) {
  const d = ctx.detail;
  const P = ctx.pen(x, y, 'near', z);
  const ca = Math.cos(dir), sa = Math.sin(dir), seed = x * 0.13 + y * 0.71;
  switch (kind) {
    case 'wind_turbine': {
      // One of 60 m and more has a mast and a nacelle of metres wide; a small one, in proportion.
      const H = ht || 120, hub = more > H / 3 && more < H ? more : H * 0.62, blade = Math.max(H / 8, H - hub), u = Math.min(1, H / 60);
      P.cyl(x, y, z, z + hub - u, u * Math.max(1.6, hub / 40), u * Math.max(1, hub / 70), 8, WHITE);
      // Facing south-west, the wind's way here.
      const fx = -0.7, fy = -0.7, a = Math.PI * 0.25;
      P.box(x - fx * 1.5 * u, y - fy * 1.5 * u, z + hub - 1.5 * u, blade * 0.16, 3.2 * u, 3.2 * u, a, WHITE);
      const c = [x + fx * 2 * u, y + fy * 2 * u, z + hub];
      const turn = hash(seed) * 2 * Math.PI;
      for (let k = 0; k < 3; k++) {
        const t = turn + (k * 2 * Math.PI) / 3, e = [-fy * Math.cos(t), fx * Math.cos(t), Math.sin(t)], s = [fy * Math.sin(t), -fx * Math.sin(t), Math.cos(t)];
        const p = l => [c[0] + e[0] * l, c[1] + e[1] * l, c[2] + e[2] * l];
        const w0 = blade * 0.045, w1 = blade * 0.012, A = p(1.5 * u), B = p(blade);
        P.face([[A[0] - s[0] * w0, A[1] - s[1] * w0, A[2] - s[2] * w0], [B[0] - s[0] * w1, B[1] - s[1] * w1, B[2] - s[2] * w1],
          [B[0] + s[0] * w1, B[1] + s[1] * w1, B[2] + s[2] * w1], [A[0] + s[0] * w0, A[1] + s[1] * w0, A[2] + s[2] * w0]], WHITE, [fx, fy, 0, 1]);
      }
      P.cyl(c[0], c[1], c[2] - 1.2 * u, c[2] + 1.2 * u, 1.3 * u, 0.3 * u, 6, WHITE);
      return;
    }
    case 'communication_tower': case 'mobile_phone_tower': case 'tower': case 'observation': case 'bell_tower': case 'water_tower': case 'lighthouse': {
      if (kind === 'water_tower') {
        const H = ht || 30;
        P.cyl(x, y, z, z + H * 0.72, 3.5, 3, 12, hex('#a8644f'));
        P.cyl(x, y, z + H * 0.72, z + H, 6.5, 6.5, 12, hex('#b8b1a5'), hex('#6d6a66'));
        return;
      }
      if (kind === 'bell_tower') { const H = ht || 18; P.box(x, y, z, 4, 4, H, dir, pick(BRICK, seed)); P.cyl(x, y, z + H, z + H + 6, 2.9, 0, 4, SLATE); return; }
      if (kind === 'lighthouse') { const H = ht || 30; P.cyl(x, y, z, z + H, 3, 2.2, 10, hex('#c43c32')); P.cyl(x, y, z + H, z + H + 3, 2.4, 2.4, 10, WHITE, DARK); return; }
      // A mast: a tall one of concrete, else of steel, red and white from 60 m.
      const H = ht || (kind === 'tower' || kind === 'observation' ? 20 : 0);
      if (!H) return; // on a roof, most likely
      if (H >= 120) {
        P.cyl(x, y, z, z + H * 0.8, 6, 3, 12, hex('#c9c6be'));
        P.cyl(x, y, z + H * 0.62, z + H * 0.7, 9, 9, 12, hex('#d8d6d0'), hex('#9a978f'));
        P.cyl(x, y, z + H * 0.8, z + H, 1.2, 0.4, 6, hex('#c43c32'));
        return;
      }
      const bands = H >= 60 ? 7 : 1;
      for (let k = 0; k < bands; k++) {
        const z0 = z + (H * k) / bands, z1 = z + (H * (k + 1)) / bands;
        const r0 = 1.5 * (1 - (0.7 * k) / bands), r1 = 1.5 * (1 - (0.7 * (k + 1)) / bands);
        P.cyl(x, y, z0, z1, r0, r1, 4, bands > 1 && k % 2 ? hex('#c43c32') : hex('#d6d6d2'));
      }
      if (kind === 'observation') P.box(x, y, z + H, 4, 4, 0.4, dir, WOOD);
      return;
    }
    case 'power_tower': return; // drawn with its line
    case 'pylon': if (d > 0) { const H = ht || 12; P.cyl(x, y, z, z + H, 0.45, 0.3, 6, STEEL); P.box(x, y, z + H, 5, 0.4, 0.4, dir + Math.PI / 2, STEEL); } return;
    // Of a lift: a hall of sheet metal on a concrete foot, open at both ends for its cabins, glass along its sides, a roof out over it.
    case 'aerialway_station': {
      const box = (u, v, up, l, w, h, c, top) => P.box(x + u * ca - v * sa, y + u * sa + v * ca, z + up, l, w, h, dir, hex(c), hex(top || c));
      box(0, 0, 0, 12.4, 8.4, 1.1, '#9d9a92');
      box(0, 0, 1.1, 12, 8, 4.4, '#b4b9bc');
      box(0, 0, 5.5, 14, 9.4, 0.45, '#5e636a');
      for (const e of [-1, 1]) { box(e * 5.98, 0, 1.1, 0.12, 5.4, 3.5, '#1b1e20'); box(0, e * 3.98, 2.6, 9.6, 0.12, 1.5, '#3b4a54'); }
      return;
    }
  }
  // Street furniture: near only.
  if (!d || near > ctx.furniture) return;
  const F = ctx.fit(x, y, z), to = (a, b) => [x + ca * a - sa * b, y + sa * a + ca * b]; // a m along it, b m behind it (it faces -b)
  const box = (a, b, up, l, w, h, c, o) => F.box(...to(a, b), z + up, l, w, h, dir, c, c, o), post = (a, b, h, r, c, up = 0) => F.cyl(...to(a, b), z + up, z + up + h, r, r, 8, c);
  switch (kind) {
    case 'street_lamp': case 'lighting': lamp(F, x, y, z, dir, ctx.land.lamp); return;
    case 'bench': {
      for (const b of [-0.16, 0, 0.16]) box(0, b - 0.03, 0.43, 1.8, 0.13, 0.04, WOOD, { of: 'boards' });
      for (const up of [0.58, 0.76]) box(0, 0.24, up, 1.8, 0.035, 0.13, WOOD, { of: 'boards' });
      for (const a of [-0.72, 0.72]) { box(a, -0.02, 0, 0.06, 0.42, 0.43, DARK); box(a, 0.27, 0.36, 0.06, 0.05, 0.52, DARK); }
      return;
    }
    case 'bus_stop': {
      // A shelter of glass on steel posts, its back to the road, a bench in it; the stop's sign beside it, and its times.
      const g = hex('#a5b8c1');
      for (const [a, b] of [[-1.7, 0.62], [1.7, 0.62], [-1.7, -0.62], [1.7, -0.62], [0, 0.62]]) post(a, b, 2.35, 0.035, DARK);
      for (const a of [-0.85, 0.85]) box(a, 0.62, 0.25, 1.62, 0.025, 1.95, g, { of: 'glass', small: false });
      for (const a of [-1.7, 1.7]) box(a, 0.05, 0.25, 0.025, 1.05, 1.95, g, { of: 'glass', small: false });
      box(0, 0, 2.33, 3.7, 1.55, 0.13, DARK, { small: false });
      box(0, 0.38, 0.44, 2.4, 0.32, 0.05, WOOD, { of: 'boards' });
      for (const a of [-0.9, 0.9]) box(a, 0.4, 0, 0.05, 0.25, 0.44, DARK);
      post(2.5, -0.5, 2.7, 0.035, STEEL);
      box(2.5, -0.5, 2.1, 0.5, 0.04, 0.55, hex(ctx.land.stop));
      box(2.5, -0.5, 1.15, 0.34, 0.05, 0.5, WHITE, { of: 'print' });
      return;
    }
    case 'traffic_signals': {
      post(0, 0, 3.2, 0.055, DARK);
      box(0, -0.02, 2.2, 0.32, 0.2, 0.95, hex('#26282a'));
      for (const [k, c] of [[0, '#c03a34'], [1, '#6e5a2a'], [2, '#2c4a33']]) { box(0, -0.125, 2.79 - k * 0.3, 0.17, 0.02, 0.17, hex(c), { of: k ? 'paint' : 'lamp' });
        box(0, -0.17, 2.96 - k * 0.3, 0.2, 0.12, 0.02, DARK); }
      return;
    }
    // A level crossing's barrier, up; its lamps and its cross to who comes, and its beam on the side of the road (more: -1 to his left, 1 to his right).
    case 'level_crossing': {
      const RED = hex('#b5302a'), PALE = hex('#eceae2'), of = k => (k % 2 ? PALE : RED), up = k => [...to(more * (0.25 + k * 0.07), 0.12), z + 1.05 + k * 0.62];
      box(0, 0.12, 0, 0.45, 0.4, 1.15, hex('#b9bcbc'), { small: false });
      for (let k = 0; k < 8; k++) F.plank(up(k), up(k + 1), 0.13, 0.07, of(k), of(k), { small: false });
      post(-more * 0.45, -0.1, 3, 0.05, hex('#d5d5cf'));
      const arm = (a, up2) => [...to(a - more * 0.45, -0.17), z + 2.62 + up2];
      for (const e of [-1, 1]) F.plank(arm(-0.42, -e * 0.32), arm(0.42, e * 0.32), 0.04, 0.17, PALE, PALE, { small: false });
      box(-more * 0.45, -0.15, 1.75, 0.62, 0.08, 0.34, hex('#26282a'), { small: false });
      for (const e of [-1, 1]) box(-more * 0.45 + e * 0.17, -0.2, 1.84, 0.16, 0.04, 0.16, hex('#5a1f1c'), { of: 'lamp' });
      return;
    }
    case 'artwork': case 'statue': case 'monument': memorial(F, kind, x, y, z, dir, seed); return;
    case 'fountain': F.cyl(x, y, z - 0.2, z + 0.5, 2.5, 2.4, 10, STONE, STONE, { of: 'stone' }); F.cyl(x, y, z + 0.4, z + 0.52, 2.15, 2.15, 10, hex('#5f8896'), hex('#5f8896'),
      { of: 'glass' });
      F.cyl(x, y, z + 0.4, z + 1.3, 0.3, 0.2, 8, STONE, STONE, { of: 'stone' }); F.cyl(x, y, z + 1.3, z + 1.5, 0.35, 0.8, 8, STONE); return;
    case 'information':
      for (const a of [-0.55, 0.55]) box(a, 0, 0, 0.09, 0.09, 1.95, WOOD);
      box(0, 0, 0.85, 1.05, 0.05, 0.9, hex('#d5cdb8'), { of: 'print', small: false });
      for (const e of [-1, 1]) F.plank([...to(0, 0), z + 2.2], [...to(0, e * 0.35), z + 1.95], 1.5, 0.04, WOOD, WOOD, { of: 'boards' });
      return;
    case 'flagpole': F.cyl(x, y, z, z + 8, 0.06, 0.035, 8, WHITE); F.cyl(x, y, z, z + 0.25, 0.16, 0.12, 8, STONE); return;
    case 'wayside_cross': case 'cross': box(0, 0, 0, 0.6, 0.6, 0.35, STONE, { of: 'stone' }); box(0, 0, 0.3, 0.17, 0.17, 3, WOOD, { small: false });
      box(0, 0, 2.4, 1.3, 0.14, 0.15, WOOD); return;
    case 'wayside_shrine': shrine(F, x, y, z, dir); return;
  }
  if (d < 2 && near > 40) return;
  switch (kind) {
    case 'waste_basket': F.cyl(x, y, z + 0.12, z + 0.85, 0.23, 0.26, 8, hex('#46584b')); post(0, 0.2, 1, 0.03, DARK); F.cyl(x, y, z + 0.85, z + 0.92, 0.28, 0.2, 8, DARK); return;
    case 'post_box': { // in its country's colour (looks.js), its slot to the footway
      const c = hex(ctx.land.post);
      post(0, 0, 0.75, 0.05, DARK);
      box(0, 0, 0.7, 0.5, 0.36, 0.72, c, { small: false });
      box(0, 0, 1.42, 0.54, 0.4, 0.05, c.map(v => v * 0.85));
      box(0, -0.185, 1.2, 0.34, 0.02, 0.05, DARK);
      box(0, -0.185, 0.86, 0.24, 0.015, 0.2, WHITE, { of: 'print' });
      return;
    }
    case 'planter': // a round tub of earth, and the flowers that grow in it and hang over its rim (view/trees3d.js)
      F.cyl(x, y, z - 0.1, z + 0.55, 0.42, 0.5, 10, STONE, STONE, { of: 'stone', small: false });
      F.cyl(x, y, z + 0.5, z + 0.57, 0.44, 0.44, 10, SOIL, SOIL, { small: false });
      if (ctx.blooms !== false) ctx.plant('blooms', x, y, z + 0.55 / F.tall, 0.92 + 0.2 * hash(x), pick(BLOOMS, x + y), hash(y) * 2 * Math.PI);
      return;
    case 'bale': { // of straw, round, on its side
      const l = 0.62;
      F.pipe([...to(-l, 0), z + 0.68], [...to(l, 0), z + 0.68], 0.72, hex('#c2a45f'), { of: 'slats', small: false });
      return;
    }
    case 'bollard': F.cyl(x, y, z, z + 0.85, 0.075, 0.065, 8, hex('#5b5f63')); F.cyl(x, y, z + 0.66, z + 0.76, 0.078, 0.076, 8, WHITE);
      F.cyl(x, y, z + 0.85, z + 0.92, 0.075, 0.03, 8, hex('#5b5f63')); return;
    case 'bicycle_parking': for (let k = -2; k <= 2; k++) {
      for (const b of [-0.35, 0.35]) post(k * 0.75, b, 0.8, 0.025, STEEL);
      F.pipe([...to(k * 0.75, -0.35), z + 0.8], [...to(k * 0.75, 0.35), z + 0.8], 0.025, STEEL, { of: 'metal' });
    } return;
    case 'lift_gate': box(0, 0, 0, 0.32, 0.3, 1.05, WHITE); F.box(...to(2.2, 0), z + 0.88, 4.2, 0.07, 0.11, dir, hex('#b33a34'), WHITE, { small: false });
      post(4.3, 0, 0.9, 0.04, STEEL); return;
    case 'cycle_barrier': post(-0.6, 0, 1, 0.03, WHITE); post(0.6, 0, 1, 0.03, WHITE); for (const up of [0.5, 0.98]) F.pipe([...to(-0.6, 0), z + up], [...to(0.6, 0), z + up],
      0.03, WHITE); return;
    case 'gate': {
      for (const a of [-1.6, 1.6]) box(a, 0, 0, 0.15, 0.15, 1.3, WOOD);
      for (let k = 0; k < 4; k++) box(0, 0, 0.2 + k * 0.27, 3, 0.045, 0.1, WOOD, { of: 'boards' });
      F.plank([...to(-1.45, 0.03), z + 0.25], [...to(1.45, 0.03), z + 1.05], 0.04, 0.09, WOOD);
      return;
    }
  }
}

// A chapel by the road: white, open in front under an arch, a small steep roof on it.
function shrine(F, x, y, z, dir) {
  const ca = Math.cos(dir), sa = Math.sin(dir), to = (a, b) => [x + ca * a - sa * b, y + sa * a + ca * b], c = hex('#dfdacd');
  F.box(x, y, z - 0.3, 1.5, 1.3, 0.55, dir, STONE, STONE, { of: 'stone', small: false });
  F.box(x, y, z + 0.25, 1.25, 1.05, 1.9, dir, c, c, { small: false });
  const [px, py] = to(0, -0.525);
  F.open(px, py, z + 0.75, [ca, sa], 0.72, 1.15, { what: 'arch', frame: c, wall: c, deep: 0.35, round: 'granite', band: 0.08 });
  F.box(x, y, z + 2.15, 1.6, 1.4, 0.85, dir, SLATE, SLATE, { taper: 0.05, small: false, of: 'stone' });
  F.box(x, y, z + 2.95, 0.05, 0.05, 0.5, dir, DARK); F.box(x, y, z + 3.2, 0.26, 0.05, 0.05, dir, DARK);
}

// A lamp post: grey, 6 m, its head out over the road; or a lantern, as
// its country has them (looks.js). It lights up as it gets dark.
export function lamp(F, x, y, z, dir, kind) {
  const ca = Math.cos(dir), sa = Math.sin(dir), GREEN = hex('#2f3a35'), GREY = hex('#80878c');
  if (kind === 'lantern') {
    F.cyl(x, y, z, z + 0.75, 0.13, 0.085, 8, GREEN);
    F.cyl(x, y, z + 0.75, z + 3.95, 0.055, 0.04, 8, GREEN, GREEN, { small: false });
    F.cyl(x, y, z + 3.85, z + 3.97, 0.05, 0.16, 8, GREEN);
    F.box(x, y, z + 4.42, 0.4, 0.4, 0.2, dir, GREEN, GREEN, { taper: 0.3 });
    F.cyl(x, y, z + 3.97, z + 4.42, 0.13, 0.2, 8, hex('#d5cba8'), GREEN, { of: 'lamp' });
    return;
  }
  F.cyl(x, y, z, z + 1, 0.085, 0.08, 8, GREY);
  F.cyl(x, y, z + 1, z + 5.7, 0.06, 0.045, 8, GREY, GREY, { small: false });
  const at = (o, up) => [x + sa * o, y - ca * o, z + up];
  F.pipe(at(0, 5.7), at(0.35, 6.05), 0.035, GREY, { small: false });
  F.pipe(at(0.35, 6.05), at(1.1, 6.12), 0.035, GREY, { small: false });
  F.plank(at(1.0, 6.12), at(1.65, 6.16), 0.24, 0.1, hex('#565b60'), undefined, { small: false });
  F.plank(at(1.12, 6.06), at(1.55, 6.09), 0.17, 0.03, hex('#d9d4c2'), undefined, { of: 'lamp', small: false });
}

// A statue on a plinth, a sculpture, or an obelisk.
function memorial(F, kind, x, y, z, dir, seed) {
  const stone = { of: 'stone', small: false }, pale = hex('#c0b9aa');
  if (kind === 'monument' && hash(seed) < 0.6) {
    F.box(x, y, z - 0.2, 3.2, 3.2, 0.6, dir, STONE, STONE, stone);
    F.box(x, y, z + 0.4, 2.4, 2.4, 0.3, dir, STONE, STONE, stone);
    F.box(x, y, z + 0.7, 1.5, 1.5, 1.5, dir, pale, pale, stone);
    F.box(x, y, z + 2.2, 1.75, 1.75, 0.2, dir, pale, pale, stone);
    F.box(x, y, z + 2.4, 1.15, 1.15, 5.4, dir, pale, pale, { ...stone, taper: 0.62 });
    F.box(x, y, z + 7.8, 0.72, 0.72, 0.6, dir, pale, pale, { ...stone, taper: 0 });
    return;
  }
  F.box(x, y, z - 0.2, 1.7, 1.7, 0.45, dir, STONE, STONE, stone);
  F.box(x, y, z + 0.25, 1.2, 1.2, 1.15, dir, pale, pale, stone);
  F.box(x, y, z + 1.4, 1.35, 1.35, 0.14, dir, pale, pale, stone);
  const bronze = hex('#4f5a4c'), z1 = z + 1.54;
  if (kind === 'statue' || kind === 'monument' || hash(seed * 3) < 0.5) {
    // A figure in a long coat, an arm out.
    const ca = Math.cos(dir), sa = Math.sin(dir), to = (a, b) => [x + ca * a - sa * b, y + sa * a + ca * b];
    F.cyl(x, y, z1, z1 + 1.25, 0.3, 0.2, 8, bronze);
    F.cyl(x, y, z1 + 1.1, z1 + 1.62, 0.2, 0.25, 8, bronze);
    F.cyl(x, y, z1 + 1.62, z1 + 1.72, 0.25, 0.08, 8, bronze);
    F.cyl(x, y, z1 + 1.7, z1 + 1.86, 0.08, 0.115, 8, bronze); F.cyl(x, y, z1 + 1.86, z1 + 2, 0.115, 0.06, 8, bronze);
    F.pipe([...to(0.24, 0), z1 + 1.55], [...to(0.38, -0.3), z1 + 1.2], 0.055, bronze); F.pipe([...to(-0.24, 0), z1 + 1.55], [...to(-0.3, -0.05), z1 + 0.85], 0.055, bronze);
  } else {
    // Something abstract, in weathering steel.
    const c = hex('#7a452c'), o = { of: 'metal', small: false };
    F.plank([x - 0.4, y, z1], [x + 0.45, y + 0.2, z1 + 2.9], 0.5, 0.09, c, c, o);
    F.plank([x + 0.45, y - 0.2, z1], [x - 0.5, y + 0.1, z1 + 2.2], 0.45, 0.09, c, c, o);
  }
}

// ---------- along a line ----------

// [kind, [[x, y]…]]: the points with their z (zOf), and what draws them.
export function along(ctx, kind, pts, near) {
  const d = ctx.detail;
  const P = (x, y) => ctx.pen(x, y, 'near'), D = (x, y) => ctx.pen(x, y, 'deco');
  const [x0, y0] = pts[0];
  // Its fittings go with the ground; each(fn): from each point to the next, as fn(the first and second `up` m over the ground).
  const F = d > 0 ? ctx.fit(x0, y0) : null, over = ([x, y, z], up) => [x, y, z + up / F.tall];
  const run = (up, w, t, c, top, o) => { for (let i = 0; i + 1 < pts.length; i++) F.plank(over(pts[i], up), over(pts[i + 1], up), w, t, c, top,
    { small: false, seed: x0 + i, ...o }); };
  switch (kind) {
    case 'hedge': { // trimmed square
      if (!F) return;
      const h = 1.15 + hash(x0) * 0.75, of = { of: 'leaves' };
      run(h / 2 - 0.15, 0.75, h + 0.3, hex(hash(y0) < 0.5 ? '#4e6636' : '#58703a'), hex('#66803f'), of);
      return;
    }
    case 'wall': case 'retaining_wall': {
      if (!F) return;
      const own = lookOf(ctx.region).wall, c = own || pick(BRICK, x0), h = kind === 'wall' ? 1.35 : 1;
      D(x0, y0).band(pts, 0.36, h, c, c, made(own ? 'stone' : 'brick'));
      run(h * F.tall + 0.03, 0.5, 0.09, own ? c.map(v => v * 1.06) : STONE, undefined, { of: 'stone' });
      return;
    }
    case 'city_wall': P(x0, y0).band(pts, 1.6, 6, lookOf(ctx.region).wall || pick(BRICK, x0), hex('#8f8a80'), made('stone')); return;
    case 'fence': {
      if (!F) return;
      const c = lookOf(ctx.region).fence;
      for (const up of [0.45, 0.95]) run(up, 0.035, 0.1, c, c, { small: true, of: 'boards' });
      posts(F, pts, 2.5, 1.1, 0.045, c);
      return;
    }
    case 'guard_rail': case 'jersey_barrier': {
      if (!F) return;
      if (kind === 'jersey_barrier') return run(0.4, 0.42, 0.85, hex('#a7a59d'), hex('#b0aea6'), { of: 'stone' });
      run(0.6, 0.05, 0.3, STEEL, STEEL, { of: 'metal' });
      posts(F, pts, 4, 0.72, 0.05, STEEL);
      return;
    }
    case 'power_line': case 'minor_line': return powerLine(ctx, kind, pts);
    case 'gondola': case 'chair_lift': case 'cable_car': case 'mixed_lift': return lift(ctx, pts, near);
    case 'drag_lift': case 'platter': case 't-bar': case 'rope_tow': if (d > 0) lift(ctx, pts, near, 8); return;
  }
}

// Posts every `every` m along a line.
function posts(Q, pts, every, h, r, c) {
  let left = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1], l = Math.hypot(bx - ax, by - ay);
    for (let s = left; s < l; s += every) { const t = s / l; Q.box(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, r * 2, r * 2, h, Math.atan2(by - ay, bx - ax), c); }
    left = (left - l) % every; if (left < 0) left += every;
  }
}

// How high the lowest of a line hangs at its pole, pylon or mast, m: its wire, or of a lift (LIFT) the foot of its cabins (drag: there are none);
// and how much lower in the middle of a span: this part of its length.
const LIFT = 9;
export const HANGS = { minor_line: 8.8, power_line: 27.7, gondola: LIFT, chair_lift: LIFT, cable_car: LIFT, mixed_lift: LIFT,
  drag_lift: 7.7, platter: 7.7, 't-bar': 7.7, rope_tow: 7.7 }, SAG = 0.03;
// A high-voltage line: a lattice pylon at each of its points, wires hung
// between their arms. A minor line: wooden poles.
function powerLine(ctx, kind, pts) {
  // A minor line's poles of wood, or of what its country makes them of (looks.js).
  const minor = kind === 'minor_line', H = minor ? 9 : 42, pole = ctx.land.wires ? hex(ctx.land.wires) : WOOD;
  const tops = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dir = Math.atan2(b[1] - a[1], b[0] - a[0]), across = [-Math.sin(dir), Math.cos(dir)];
    const P = ctx.pen(x, y, 'near');
    if (minor) {
      if (ctx.detail === 0) continue;
      const F = ctx.fit(x, y, z), of = { small: false, of: ctx.land.wires ? 'stone' : 'planks' };
      F.cyl(x, y, z, z + H, 0.15, 0.1, 8, pole, pole, of);
      F.beam([x - across[0] * 0.8, y - across[1] * 0.8, z + H - 0.4], [x + across[0] * 0.8, y + across[1] * 0.8, z + H - 0.4], 0.05, pole, of);
      for (const e of [-0.72, 0, 0.72]) F.cyl(x + across[0] * e, y + across[1] * e, z + H - 0.35 + (e ? 0 : 0.35), z + H - 0.18 + (e ? 0 : 0.35), 0.04, 0.03, 8, hex('#8a6a5a'));
      // On some a transformer.
      if (hash(x * 1.7 + y) < 0.14) F.cyl(x + across[0] * 0.38, y + across[1] * 0.38, z + H - 2.1, z + H - 1.1, 0.27, 0.27, 8, hex('#8b9094'), hex('#7b8084'), { small: false });
      const drawn = H / F.tall; // the wires hang where the poles, as high as in life, end
      tops.push([-0.72, 0, 0.72].map(e => [x + across[0] * e, y + across[1] * e, z + drawn - (e ? 0.14 : -0.14)]));
      continue;
    }
    // Four legs from a square 7 m wide to one of 1.5 m, braced; two arms.
    const leg = (s, t, f) => {
      const w = 3.5 * (1 - f) + 0.75 * f;
      return [x + (Math.cos(dir) * s - Math.sin(dir) * t) * w, y + (Math.sin(dir) * s + Math.cos(dir) * t) * w, z + H * f];
    };
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (const [s, t] of corners) P.beam(leg(s, t, 0), leg(s, t, 1), 0.18, STEEL);
    if (ctx.detail > 0) for (let k = 0; k < 4; k++) for (const [f0, f1] of [[0, 0.3], [0.3, 0.6], [0.6, 0.85]]) {
      const [s0, t0] = corners[k], [s1, t1] = corners[(k + 1) % 4];
      P.beam(leg(s0, t0, f0), leg(s1, t1, f1), 0.07, STEEL);
      P.beam(leg(s1, t1, f0), leg(s0, t0, f1), 0.07, STEEL);
    }
    const arms = [0.72, 0.88];
    const wires = [];
    for (const f of arms) {
      const zz = z + H * f, half = f > 0.8 ? 7 : 10;
      P.beam([x - across[0] * half, y - across[1] * half, zz], [x + across[0] * half, y + across[1] * half, zz], 0.2, STEEL);
      for (const e of [-1, 1]) wires.push([x + across[0] * e * (half - 0.5), y + across[1] * e * (half - 0.5), zz - 2.5]);
    }
    P.cyl(x, y, z + H, z + H + 3, 0.4, 0.1, 4, STEEL);
    tops.push(wires);
  }
  // The wires: near only.
  for (let i = 0; i + 1 < tops.length; i++) for (let k = 0; k < Math.min(tops[i].length, tops[i + 1].length); k++) {
    const a = tops[i][k], b = tops[i + 1][k], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 600) continue;
    const n = Math.max(2, Math.ceil(l / 25)), line = [];
    for (let j = 0; j <= n; j++) { const t = j / n; line.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 4 * SAG * l * t * (1 - t)]); }
    if (ctx.detail > 0) ctx.pen(a[0], a[1], 'deco').ribbon(line, minor ? 0.05 : 0.09, DARK);
  }
}

// A lift: a mast every so far along it, its cable, and chairs at high.
function lift(ctx, pts, near, H = 12) {
  const tops = pts.map(([x, y, z], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const P = ctx.pen(x, y, 'near');
    P.cyl(x, y, z, z + H, 0.5, 0.35, 6, STEEL);
    P.beam([x + Math.sin(dir) * 3, y - Math.cos(dir) * 3, z + H], [x - Math.sin(dir) * 3, y + Math.cos(dir) * 3, z + H], 0.2, STEEL);
    return [[x + Math.sin(dir) * 2.6, y - Math.cos(dir) * 2.6, z + H - 0.3], [x - Math.sin(dir) * 2.6, y + Math.cos(dir) * 2.6, z + H - 0.3]];
  });
  for (let i = 0; i + 1 < tops.length; i++) for (let k = 0; k < 2; k++) {
    const a = tops[i][k], b = tops[i + 1][k], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(l / 20)), line = [];
    for (let j = 0; j <= n; j++) { const t = j / n; line.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 4 * SAG * l * t * (1 - t)]); }
    if (ctx.detail > 0) ctx.pen(a[0], a[1], 'deco').ribbon(line, 0.08, DARK);
    if (ctx.detail > 1 && near < 600) {
      for (let s = 15; s < l; s += 30) {
        const t = s / l, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 4 * SAG * l * t * (1 - t)];
        ctx.pen(p[0], p[1], 'deco').box(p[0], p[1], p[2] - 2.4, 1.6, 0.7, 0.9, Math.atan2(b[1] - a[1], b[0] - a[0]), hex('#3d5a80'));
      }
    }
  }
}
