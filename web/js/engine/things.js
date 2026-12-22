// What stands in the world besides the ground and the road (scenery.js
// places it): houses with their windows, doors and roofs; churches and
// their towers, shops and cafés with their fronts and terraces, mills,
// towers, wind turbines and pylons; lamps, benches and bus stops; hedges,
// walls, fences, ditches, railways and power lines. As triangles in
// scenery.js's meshes, the light in their colours. No DOM.
//
// Three levels of detail (0 low, 1 normal, 2 high): low is the plain
// shapes; normal adds the windows, doors and shop fronts of what is near,
// the street furniture, hedges and ditches; high more of it, further off,
// and chimneys, dormers, solar panels and the like.

export const DETAIL = ['low', 'normal', 'high'];

// What the walls and roofs of houses are made of, by the map's word for it:
// a picture of each (generate/textures.py; scenery.js's materialPicture
// names it), size m to a side, that world3d.js's front() lays on a face.
export const FRONTS = [{ name: 'brick', size: 1.4 }, { name: 'plaster', size: 3 }, { name: 'stone', size: 2 }, { name: 'wood', size: 1.6 },
  { name: 'roof_tiles', size: 4, roof: true }, { name: 'slate', size: 2, roof: true }];
// A face of one has as its material (scenery.js's Mesh.v) a byte from
// FRONT_AT up, above MATERIALS': its `at`, plus which way the face faces in
// `turns` steps of half a turn (Pen.face). A wall's few, as a wrong one only
// narrows its picture a little; a roof's many, so its courses lie along its
// eaves.
export const FRONT_AT = 32;
for (let i = 0, at = FRONT_AT; i < FRONTS.length; at += FRONTS[i++].turns) Object.assign(FRONTS[i], { at, turns: FRONTS[i].roof ? 96 : 8 });
const made = name => FRONTS.find(f => f.name === name)?.at || 0;

export const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const pick = (list, n) => list[Math.floor(hash(n) * list.length) % list.length];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

// ---------- drawing ----------

// Into one mesh (scenery.js's Mesh), growing its block's box. light(nx, ny,
// nz): how bright a face is that faces that way. foot: from where what is
// drawn keeps its true height, where the ground is drawn `tall` times
// higher (scenery.js's EX); null: it goes with the ground.
export class Pen {
  constructor(m, grow, light, tall = 1) { this.m = m; this.grow = grow; this.light = light; this.tall = tall; this.foot = null; }
  // A flat face: its corners in order (a fan from the first), its colour or
  // one per corner, lit as its normal n faces; of material `of` (Mesh.v's),
  // of FRONTS with the way it faces.
  face(pts, c, n, of = 0) {
    const l = this.light(n[0], n[1], n[2]), m = this.m, one = typeof c[0] === 'number';
    if (of >= FRONT_AT) { const t = FRONTS.findLast(f => f.at <= of).turns; of += (Math.round((Math.atan2(n[1], n[0]) / Math.PI) * t) % t + t) % t; }
    const { foot, tall } = this;
    const ids = pts.map(([x, y, high], i) => {
      const z = foot === null ? high : foot + (high - foot) / tall, k = one ? c : c[i];
      this.grow(x, y, z);
      return m.v(x, y, z, k[0] * l, k[1] * l, k[2] * l, of);
    });
    for (let i = 1; i + 1 < ids.length; i++) m.tri(ids[0], ids[i], ids[i + 1]);
  }
  // A wall from a to b ([x, y]), outward to the right of a → b (a ring
  // anticlockwise has them all outward).
  wall(a, b, z0, z1, c, of = 0) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    this.face([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], c, [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0.15], of);
  }
  // A box l × w × h, its foot's middle at (x, y, z0), turned ang.
  box(x, y, z0, l, w, h, ang, side, top = side) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const cs = [[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]].map(([u, v]) => [x + u * ca - v * sa, y + u * sa + v * ca]);
    for (let i = 0; i < 4; i++) this.wall(cs[i], cs[(i + 1) % 4], z0, z0 + h, side);
    if (top) this.face(cs.map(([a, b]) => [a, b, z0 + h]), top, [0, 0, 1]);
  }
  // Walls round a ring of [x, y], z0 to z1, of material `of`, and a flat top.
  prism(ring, z0, z1, side, top, of = 0) {
    const r = area(ring) < 0 ? [...ring].reverse() : ring;
    for (let i = 0; i < r.length; i++) this.wall(r[i], r[(i + 1) % r.length], z0, z1, side, of);
    if (top) for (const [a, b, c] of earcut(r)) this.face([[...r[a], z1], [...r[b], z1], [...r[c], z1]], top, [0, 0, 1]);
  }
  // Round, n sides, radius r0 at z0 to r1 at z1 (0: a point).
  cyl(x, y, z0, z1, r0, r1, n, c, top) {
    const k = (r0 - r1) / Math.max(0.01, z1 - z0);
    const at = (i, r, z) => { const a = (i / n) * 2 * Math.PI; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; };
    for (let i = 0; i < n; i++) {
      const m = ((i + 0.5) / n) * 2 * Math.PI, nn = unit([Math.cos(m), Math.sin(m), k + 0.15]);
      if (r1 > 0) this.face([at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)], c, nn);
      else this.face([at(i, r0, z0), at(i + 1, r0, z0), [x, y, z1]], c, nn);
    }
    if (top && r1 > 0) this.face(Array.from({ length: n }, (_, i) => at(i, r1, z1)), top, [0, 0, 1]);
  }
  // A square beam from a to b ([x, y, z]), r each way from its axis.
  beam(a, b, r, c) {
    const d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const u = unit(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(d, u);
    const off = (s, t) => [(s * u[0] + t * v[0]) * r, (s * u[1] + t * v[1]) * r, (s * u[2] + t * v[2]) * r];
    const sq = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < 4; i++) {
      const o0 = off(...sq[i]), o1 = off(...sq[(i + 1) % 4]);
      const n = unit([o0[0] + o1[0], o0[1] + o1[1], o0[2] + o1[2] + 0.1 * r]);
      this.face([[a[0] + o0[0], a[1] + o0[1], a[2] + o0[2]], [a[0] + o1[0], a[1] + o1[1], a[2] + o1[2]],
        [b[0] + o1[0], b[1] + o1[1], b[2] + o1[2]], [b[0] + o0[0], b[1] + o0[1], b[2] + o0[2]]], c, n);
    }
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
  // A flat band w wide along [x, y, z] points, mitred at the corners.
  strip(pts, w, c) {
    const side = sides(pts, w / 2);
    for (let i = 0; i + 1 < pts.length; i++) this.face([side[i][0], side[i + 1][0], side[i + 1][1], side[i][1]], c, [0, 0, 1]);
  }
  // A wall w thick and h high along [x, y, z] points (its foot), with a top.
  band(pts, w, h, c, top = c) {
    const side = sides(pts, w / 2);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [l0, r0] = side[i], [l1, r1] = side[i + 1];
      const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], L = Math.hypot(dx, dy) || 1;
      const up = p => [p[0], p[1], p[2] + h];
      this.face([r0, r1, up(r1), up(r0)], c, [dy / L, -dx / L, 0.15]);
      this.face([l1, l0, up(l0), up(l1)], c, [-dy / L, dx / L, 0.15]);
      this.face([up(l0), up(r0), up(r1), up(l1)], top, [0, 0, 1]);
    }
    const end = (i, s) => {
      const [l, r] = side[i];
      const n = unit([pts[i][0] - pts[i - s][0], pts[i][1] - pts[i - s][1], 0.15]);
      this.face([l, r, [r[0], r[1], r[2] + h], [l[0], l[1], l[2] + h]], c, n);
    };
    if (pts.length > 1) { end(0, -1); end(pts.length - 1, 1); }
  }
  // A ribbon standing h high along [x, y, z] points: a rail, a wire.
  ribbon(pts, h, c) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      this.face([a, b, [b[0], b[1], b[2] + h], [a[0], a[1], a[2] + h]], c, [(b[1] - a[1]) / L, -(b[0] - a[0]) / L, 0.4]);
    }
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

// ---------- how a place builds ----------

// A region's colours (looks.js) as [r, g, b], once each: window frames,
// doors, shutters, a balcony's wood, half-timbering, upper floors, walls,
// fences, the church.
const LOOKED = new Map();
function lookOf(R) {
  if (!LOOKED.has(R)) {
    const c = v => (!v ? null : Array.isArray(v) ? v.map(hex) : hex(v)), own = v => (v === 'brick' ? null : hex(v));
    LOOKED.set(R, { frame: c(R.frame), doors: c(R.doors), shutters: c(R.shutters), wood: c(R.balcony), timber: c(R.timber), upper: c(R.upper),
      wall: own(R.wall), fence: hex(R.fence), church: R.church && { ...R.church, wall: own(R.church.wall), roof: hex(R.church.roof) } });
  }
  return LOOKED.get(R);
}
const GLASS = [hex('#2e3c47'), hex('#6f8a9b')]; // low, and high where it shows the sky
const OFFICE = [hex('#40586a'), hex('#8fa9ba')];
const LEADED = [hex('#2f3540'), hex('#55606e')];
const SHOPS = ['#b23a3a', '#2d5d8a', '#2f6b4f', '#d0a23a', '#5a3f6b', '#c9572f', '#3b3b3b'].map(hex);
const AWNINGS = ['#8e2f2f', '#2f5a3e', '#2a4a6e', '#7a2f4f', '#c9a227', '#555c63'].map(hex);
const PARASOLS = ['#f2efe6', '#e8e1cf', '#a83232', '#2f6b4f', '#e7d9b0', '#30455e'].map(hex);
const BRICK = ['#9c5a48', '#a95b45', '#8a4c3c', '#b8674c'].map(hex);
const SLATE = hex('#4a4f57'), COPPER = hex('#6f9c8a'), THATCH = hex('#8b7a55'), METAL = hex('#7d8790');
const SOLAR = [hex('#1f2a3c'), hex('#3b4b66')];
const WHITE = hex('#eef0ee'), STEEL = hex('#8d959b'), DARK = hex('#3b3f44'), WOOD = hex('#7a5a3c'), STONE = hex('#b9b3a7'), VINE = hex('#6a8a3c');
const WALLS = { brick: BRICK, plaster: ['#efe8da', '#e6dcc6', '#f2eee4'].map(hex), wood: ['#8a6a4a', '#7a5a3c'].map(hex),
  stone: ['#b9b3a7', '#a8a196'].map(hex), concrete: ['#c9c6be'].map(hex), glass: ['#7f98a8'].map(hex), metal: ['#9aa3a8', '#b8bfc2'].map(hex) };
const NAMED = { white: '#f2f0ea', black: '#333333', grey: '#9a9a9a', gray: '#9a9a9a', red: '#a34a3c', brown: '#7a5a3c', yellow: '#e3cf8f',
  beige: '#e3d6b8', green: '#5f7f5a', blue: '#5c6f8a', orange: '#d08a4a' };
// A colour as the map gives it, a hex code or one of NAMED's words; else null.
export const colourOf = s => {
  if (!s) return null;
  const t = String(s).toLowerCase().trim();
  if (/^#[0-9a-f]{6}$/.test(t)) return hex(t);
  return NAMED[t] ? hex(NAMED[t]) : null;
};

// What has no windows, or but a door.
const BLIND = new Set(['garage', 'garages', 'shed', 'roof', 'carport', 'parking', 'service', 'bunker', 'storage_tank', 'silo', 'transformer_tower',
  'toilets', 'greenhouse', 'hut']);
const BIG = new Set(['industrial', 'warehouse', 'commercial', 'retail', 'office', 'school', 'hospital', 'civic', 'government', 'public',
  'sports_hall', 'sports_centre', 'transportation', 'train_station', 'university', 'college', 'supermarket']);
const FARM = new Set(['barn', 'farm_auxiliary', 'stable', 'cowshed', 'farm']);
const TALL = 10; // m: walls higher are of a house of more than three floors
const PITCHED = new Set(['gabled', 'hipped', 'pyramidal', 'gambrel', 'mansard', 'half_hipped', 'saltbox']);
const CHURCHES = new Set(['church', 'chapel', 'cathedral']);
// What has a flat roof where the map gives none.
const FLAT = new Set(['garage', 'garages', 'carport', 'roof']);

// How a house stands where the map says little of it, as its region R
// builds (looks.js): a roof the map does not give ('') one of the region's
// shapes, flat on 300 m² or more, and on a garage, a row of garages, a
// carport or a roof on posts; without a height or floors from the map,
// the region's floors (one more on 400 m² or more), each 2.9 m, unless it is
// a shed, a farm, a hall, a block of flats or a church, which keep the
// bake's. h: as house's. Returns {roof, ht}.
export function form(R, { len, wid, ht, roof, kind, more = {}, seed }) {
  const area = len * wid;
  if (!roof) roof = area < 300 && !FLAT.has(kind) ? pick(R.shapes, seed * 1.7) : 'flat';
  if (more.h || more.f || BLIND.has(kind) || BIG.has(kind) || FARM.has(kind) || CHURCHES.has(kind) || kind === 'apartments') return { roof, ht };
  return { roof, ht: (pick(R.floors, seed * 2.9) + (area >= 400 ? 1 : 0)) * 2.9 + 0.7 };
}

// ---------- houses ----------

// h: {x, y, len, wid, ang, ht, roof, kind, more, z0, wet, wall, roofC, front, roofing (the place's colours of its walls and
// roof, and what they are made of: looks.js's), dx, dy, near (m from the route), street ([x, y] toward the nearest street, or
// null), seed}. ctx: {pen(x, y, kind, foot), detail, region (looks.js), land (its country's rules), glass (m: windows up
// to), fine (m: chimneys and the like up to)}
export function house(ctx, h) {
  const { x, y, len, wid, ang, kind, more = {}, z0, wet } = h;
  const R = ctx.region, { roof, ht } = form(R, h);
  const P = ctx.pen(x, y, 'near', z0), D = ctx.detail > 0 && h.near < ctx.glass ? ctx.pen(x, y, 'deco', z0) : null;
  const look = lookOf(R), seed = h.seed;
  const use = more.use || (CHURCHES.has(kind) ? 'church' : kind === 'hotel' ? 'hotel' : kind === 'retail' ? 'shop' : '');
  // A shrine or a temple where there are no churches (Japan) is a house of its own.
  if (use === 'church' && !wet && look.church && (CHURCHES.has(kind) || len * wid > 150)) {
    return church(ctx, h, P, D, look, kind === 'chapel' || len * wid < 150);
  }
  if (kind === 'windmill' && !wet) return mill(ctx, h, P);
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const at = (u, v, z) => [x + u * ca - v * sa, y + u * sa + v * ca, z];
  // Its walls and roof: of the map's colour and material where it gives
  // them, else the place's; a farm of brick where the region's are, a big
  // shed of metal or concrete or else the place's walls. Of a material that
  // is none of FRONTS, plain.
  const ours = (name, roof = false) => (FRONTS.some(f => f.name === name && !f.roof === !roof) ? name : null);
  let wall = h.wall, roofC = h.roofC, walling = more.fm ? ours(more.fm) : h.front, roofing = more.rm ? ours(more.rm, true) : h.roofing;
  const fc = colourOf(more.fc), rc = colourOf(more.rc);
  if (fc || more.fm) wall = fc || (WALLS[more.fm] ? pick(WALLS[more.fm], seed) : wall);
  else if (FARM.has(kind) && R.brickFarms) [wall, walling] = [pick(BRICK, seed), 'brick'];
  else if (BIG.has(kind) && len * wid > 500) {
    const shed = pick([...WALLS.metal, ...WALLS.concrete, null], seed);
    if (shed) [wall, walling, roofing] = [shed, null, null];
  }
  if (kind === 'greenhouse') [wall, roofC, walling, roofing] = [hex('#cfdfe2'), hex('#cfdfe2'), null, null];
  if (rc) roofC = rc; else if (more.rm === 'thatch') roofC = THATCH; else if (more.rm === 'slate') roofC = SLATE; else if (more.rm === 'metal') roofC = METAL;
  if (wet) [wall, roofC, walling, roofing] = [hex(kind === 'houseboat' ? '#6d5a46' : '#e2dfd7'), hex('#8e8c86'), null, null];
  // Its roof: pitched or flat, and how high: at its region's pitch; a
  // thatched one steep, a barn's big.
  const shape = more.poly && !PITCHED.has(roof) ? 'poly' : wet ? 'flat' : roof === 'hipped' || roof === 'half_hipped' ? 'hipped'
    : roof === 'pyramidal' ? 'pyramid' : PITCHED.has(roof) ? 'gabled' : roof === 'skillion' ? 'skillion' : 'flat';
  const pitched = shape === 'gabled' || shape === 'hipped' || shape === 'pyramid';
  const rise = Math.tan((R.pitch * Math.PI) / 180) / 2;
  let rh = pitched ? Math.min(more.rh || 9, wid * (more.rm === 'thatch' ? 0.62 : FARM.has(kind) ? 0.5 : rise), FARM.has(kind) ? 9 : 6) : 0;
  if (shape === 'skillion') rh = Math.min(3, wid * 0.2);
  let wh = ht || 6;
  if (more.h && pitched) wh = Math.max(2.5, wh - rh); // a measured height is to the ridge
  if (FARM.has(kind) && !more.h) wh = Math.min(wh, 4);
  const zb = z0 + 0.3, zt = zb + wh;
  // The place's stone and wood are of houses of up to three floors; a taller
  // one is rendered.
  if (!more.fm && wh > TALL && (walling === 'stone' || walling === 'wood')) walling = 'plaster';
  let of = made(walling);
  const roofOf = made(roofing);
  // The walls.
  let ring;
  if (shape === 'poly') {
    ring = more.poly.map(([px, py]) => [px + (h.dx || 0), py + (h.dy || 0)]);
    if (area(ring) < 0) ring.reverse();
    P.prism(ring, z0, zt, wall, roofC.map(c => c * 0.6 + 80), of);
  } else {
    ring = [[-len / 2, -wid / 2], [len / 2, -wid / 2], [len / 2, wid / 2], [-len / 2, wid / 2]].map(([u, v]) => at(u, v).slice(0, 2));
    // Where the region has them, the upper floors of half its houses of up
    // to three of wood over the render below; the gables too.
    const zu = look.upper && !wet && !BLIND.has(kind) && wh > 5 && wh <= TALL && hash(seed * 9.1) < 0.5 ? zb + 2.9 : zt;
    for (let i = 0; i < 4; i++) P.wall(ring[i], ring[(i + 1) % 4], z0, zu, wall, of);
    if (zu < zt) {
      [wall, of] = [pick(look.upper, seed * 3.7), made('wood')];
      for (let i = 0; i < 4; i++) P.wall(ring[i], ring[(i + 1) % 4], zu, zt, wall, of);
    }
  }
  // The roof, with its region's eaves at normal and high.
  const e = ctx.detail > 0 && pitched && !wet ? R.eaves : 0, half = wid / 2, L = len / 2;
  const slope = side => { const sl = Math.hypot(half, rh); return [(-sa * rh * side) / sl, (ca * rh * side) / sl, half / sl]; };
  const ze = zt - (e * rh) / Math.max(0.1, half);
  if (shape === 'gabled') {
    for (const s of [-1, 1]) {
      P.face([at(-L - e, s * (half + e), ze), at(L + e, s * (half + e), ze), at(L + e, 0, zt + rh), at(-L - e, 0, zt + rh)], roofC, slope(s), roofOf);
      // The gable.
      P.face([at(s * L, -half, zt), at(s * L, half, zt), at(s * L, 0, zt + rh)], wall, [ca * s, sa * s, 0.15], of);
    }
  } else if (shape === 'hipped' || shape === 'pyramid') {
    const r = shape === 'pyramid' ? 0 : Math.max(0, L - half);
    for (const s of [-1, 1]) {
      P.face([at(-L - e, s * (half + e), ze), at(L + e, s * (half + e), ze), at(r, 0, zt + rh), at(-r, 0, zt + rh)], roofC, slope(s), roofOf);
      const sl = Math.hypot(L - r, rh) || 1;
      P.face([at(s * (L + e), half + e, ze), at(s * (L + e), -half - e, ze), at(s * r, 0, zt + rh)], roofC, [(ca * s * rh) / sl, (sa * s * rh) / sl, (L - r) / sl],
        roofOf);
    }
  } else if (shape === 'skillion') {
    P.face([at(-L, -half, zt), at(L, -half, zt), at(L, half, zt + rh), at(-L, half, zt + rh)], roofC, slope(-1), roofOf);
    for (const s of [-1, 1]) P.face([at(s * L, -half, zt), at(s * L, half, zt), at(s * L, half, zt + rh)], wall, [ca * s, sa * s, 0.15], of);
  } else if (shape === 'flat') {
    P.face(ring.map(([a, b]) => [a, b, zt]), roofC.map(c => c * 0.6 + 80), [0, 0, 1]);
    // A low edge round a big flat roof.
    if (ctx.detail > 0 && len * wid > 150 && !wet) for (let i = 0; i < 4; i++) P.band([[...ring[i], zt], [...ring[(i + 1) % 4], zt]], 0.3, 0.5, wall.map(c => c * 0.92));
  }
  if (kind === 'greenhouse' && ctx.detail > 0) ridges(P, at, len, wid, zt, roofC);
  // Windows and doors, where near enough to see them.
  if (!D || wet && kind !== 'houseboat') return;
  const floors = Math.max(1, Math.min(more.f || 99, Math.round((wh - 0.3) / 2.9)));
  const blind = BLIND.has(kind), big = BIG.has(kind) || (len * wid > 600 && shape !== 'gabled');
  const facing = h.street ? ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return ((b[1] - a[1]) * h.street[0] - (b[0] - a[0]) * h.street[1]) / l;
  }) : ring.map(() => 0);
  const front = facing.indexOf(Math.max(...facing));
  const garage = kind === 'garage' || kind === 'garages' || kind === 'carport';
  // Half-timbering on the upper floors of most houses, under the windows.
  if (look.timber && !blind && !big && !FARM.has(kind) && floors > 1 && hash(seed * 8.3) < 0.65) timber(D, ring, zb, zt, floors, look.timber);
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], w = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (w < 1.6) return;
    const isFront = i === front && facing[i] > 0.3;
    const o = { floors, zb, zt, look, seed: seed + i * 7.7, detail: ctx.detail, high: h.near < ctx.fine };
    if (garage) return isFront && door(D, a, b, w / 2, zb - 0.3, Math.min(w - 0.6, 2.6 * Math.floor(w / 2.9) || 2.4), 2.2, hex('#d9d6cf'));
    if (blind) return;
    if (FARM.has(kind)) return (i % 2 === 1 || isFront) && door(D, a, b, w / 2, zb - 0.3, Math.min(w * 0.4, 4), Math.min(wh - 0.3, 3.6),
      pick([hex('#5a4535'), hex('#3f5a46'), hex('#7a2f2a')], seed + i));
    if (use === 'shop' || use === 'cafe' || (use === 'hotel' && isFront) || (kind === 'retail' && isFront)) {
      if (isFront) return shopFront(D, a, b, w, { ...o, use, terrace: use === 'cafe' && ctx.detail > 0 ? ctx.terrace : null, street: h.street });
    }
    windows(D, a, b, w, { ...o, door: isFront && !big, glass: big ? OFFICE : GLASS, pitch: big ? 1.9 : use === 'hotel' ? 2.3 : 2.6,
      ribbon: big && floors <= 3 && kind !== 'apartments', ground: (use === 'shop' || use === 'cafe') ? 1 : 0 });
  });
  // Up the gables, a window in the loft.
  if (shape === 'gabled' && rh > 2.6 && !blind && !FARM.has(kind)) for (const s of [-1, 1]) {
    const a = at(s * L, -s * half, 0), b = at(s * L, s * half, 0);
    pane(D, a, b, wid / 2, zt + rh * 0.2, Math.min(1.0, wid * 0.14), Math.min(1.2, rh * 0.35), look, GLASS, 0);
  }
  // On the roof, near enough: dormers, a chimney, solar panels.
  if (h.near < ctx.fine && pitched && !FARM.has(kind) && !blind) roofThings(P, D, at,
    { len, wid, half, L, rh, zt, roofC, wall, look, seed, shape, ang, ca, sa, street: h.street, ctx });
}

// A part of a building as the map has it (a bridge's tower, a church's
// tower): its ring from z0 to z1, the top rh of that its roof, in the map's
// colours (fc, rc) else the place's (wall, roofC). Gabled or hipped on four
// corners, the ridge along the long sides; a pyramid on any other ring, and
// for a dome or an onion a low one; else flat. One that stands off the
// ground (under) is closed below.
const DOMES = new Set(['dome', 'onion', 'round', 'spherical']);
export function part(P, ring, z0, z1, { roof, rh, fc, rc }, wall, roofC, under) {
  const r = area(ring) < 0 ? [...ring].reverse() : ring, n = r.length;
  const box = n === 4 && PITCHED.has(roof) && roof !== 'pyramidal', pyramid = !box && (PITCHED.has(roof) || DOMES.has(roof));
  const side = (a, b) => Math.hypot(r[b][0] - r[a][0], r[b][1] - r[a][1]);
  const across = n === 4 ? Math.min(side(0, 1), side(1, 2)) : 2 * Math.sqrt(Math.abs(area(r)) / Math.PI);
  const h = box || pyramid ? Math.min(rh || across * (DOMES.has(roof) ? 0.25 : 0.42), z1 - z0) : 0, zt = z1 - h;
  wall = colourOf(fc) || wall;
  const top = colourOf(rc) || (h ? roofC : roofC.map(c => c * 0.6 + 80));
  P.prism(r, z0, zt, wall, h ? null : top);
  if (under) for (const [a, b, c] of earcut(r)) P.face([[...r[c], z0], [...r[b], z0], [...r[a], z0]], wall, [0, 0, -1]);
  const up = (pts, c) => P.face(pts, c, unit(cross(pts[1].map((v, i) => v - pts[0][i]), pts.at(-1).map((v, i) => v - pts[0][i]))));
  const at = ([x, y], z) => [x, y, z];
  if (pyramid) {
    const tip = [r.reduce((s, p) => s + p[0], 0) / n, r.reduce((s, p) => s + p[1], 0) / n, z1];
    for (let i = 0; i < n; i++) up([at(r[i], zt), at(r[(i + 1) % n], zt), tip], top);
  } else if (box) {
    // The long sides first: a b c d, the ridge from A (by d a) to B (by b c),
    // short of the ends by half the width where hipped.
    const [a, b, c, d] = side(0, 1) >= side(1, 2) ? r : [r[1], r[2], r[3], r[0]];
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const m0 = mid(d, a), m1 = mid(b, c), l = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) || 1;
    const k = roof === 'hipped' || roof === 'half_hipped' ? Math.min(0.5, across / 2 / l) : 0;
    const A = at([m0[0] + (m1[0] - m0[0]) * k, m0[1] + (m1[1] - m0[1]) * k], z1), B = at([m1[0] + (m0[0] - m1[0]) * k, m1[1] + (m0[1] - m1[1]) * k], z1);
    up([at(a, zt), at(b, zt), B, A], top);
    up([at(c, zt), at(d, zt), A, B], top);
    up([at(b, zt), at(c, zt), B], k ? top : wall);
    up([at(d, zt), at(a, zt), A], k ? top : wall);
  }
}

// The ridges of a greenhouse, every 3.2 m across it.
function ridges(P, at, len, wid, zt, c) {
  const n = Math.max(1, Math.round(wid / 3.2)), w = wid / n;
  for (let k = 0; k < n; k++) {
    const v0 = -wid / 2 + k * w, v1 = v0 + w, m = (v0 + v1) / 2;
    P.face([at(-len / 2, v0, zt), at(len / 2, v0, zt), at(len / 2, m, zt + 0.7), at(-len / 2, m, zt + 0.7)], c, [0, -0.6, 0.8]);
    P.face([at(-len / 2, v1, zt), at(len / 2, v1, zt), at(len / 2, m, zt + 0.7), at(-len / 2, m, zt + 0.7)], c, [0, 0.6, 0.8]);
  }
}

// The beams of a half-timbered house from its first floor up: one along
// each floor, a post every metre and a half, a brace at each end of a wall.
function timber(D, ring, zb, zt, floors, c) {
  const fh = Math.min(3.4, Math.max(2.5, (zt - zb) / floors)), z0 = zb + fh;
  if (zt - z0 < 1) return;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], w = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (w < 2) return;
    const n = outOf(a, b, w), at = (u, z) => onWall(a, b, w, u, 0.02, z);
    const q = (s0, s1, z1, z2) => D.face([at(s0, z1), at(s1, z1), at(s1, z2), at(s0, z2)], c, n);
    for (let f = 1; f <= floors; f++) { const z = Math.min(zt - 0.09, zb + f * fh); q(0, w, z - 0.09, z + 0.09); }
    const k = Math.max(1, Math.round(w / 1.5)), z1 = Math.min(zt, z0 + fh);
    for (let j = 0; j <= k; j++) { const u = Math.min(w - 0.1, Math.max(0.1, (j * w) / k)); q(u - 0.09, u + 0.09, z0, zt); }
    if (k < 2) return;
    for (const [u0, u1] of [[w / k, 0.1], [w - w / k, w - 0.1]]) D.face([at(u0 - 0.08, z0), at(u0 + 0.08, z0), at(u1 + 0.08, z1), at(u1 - 0.08, z1)], c, n);
  });
}

// A point s m along the wall a → b, o m out of it, at height z.
const onWall = (a, b, w, s, o, z) => { const ux = (b[0] - a[0]) / w, uy = (b[1] - a[1]) / w; return [a[0] + ux * s + uy * o, a[1] + uy * s - ux * o, z]; };
const outOf = (a, b, w) => [(b[1] - a[1]) / w, -(b[0] - a[0]) / w, 0.15];

// One window: its frame, then its glass, s m along the wall, from z up.
function pane(D, a, b, s, z, ww, wh, look, glass, shutters) {
  const w = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = outOf(a, b, w);
  const q = (s0, s1, z0, z1, o, c) => D.face([onWall(a, b, w, s0, o, z0), onWall(a, b, w, s1, o, z0), onWall(a, b, w, s1, o, z1), onWall(a, b, w, s0, o, z1)], c, n);
  q(s - ww / 2 - 0.09, s + ww / 2 + 0.09, z - 0.09, z + wh + 0.09, 0.03, look.frame);
  q(s - ww / 2, s + ww / 2, z, z + wh, 0.05, [glass[0], glass[0], glass[1], glass[1]]);
  if (shutters) for (const e of [-1, 1]) q(s + e * (ww / 2 + 0.1), s + e * (ww + 0.1), z - 0.05, z + wh + 0.05, 0.05, shutters);
}

// A door (or a garage's, a barn's), its middle s m along the wall.
function door(D, a, b, s, z, dw, dh, c) {
  const w = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  D.face([onWall(a, b, w, s - dw / 2, 0.05, z), onWall(a, b, w, s + dw / 2, 0.05, z), onWall(a, b, w, s + dw / 2, 0.05, z + dh),
    onWall(a, b, w, s - dw / 2, 0.05, z + dh)], c, outOf(a, b, w));
}

// The windows of a wall, floor by floor; on the street side a door.
function windows(D, a, b, w, o) {
  const fh = Math.min(3.4, Math.max(2.5, (o.zt - o.zb) / o.floors));
  const n = Math.max(w > 2.2 ? 1 : 0, Math.floor((w - 0.6) / o.pitch));
  if (!n) return;
  const step = w / n, ww = Math.min(o.ribbon ? step - 0.25 : 1.4, step - 0.7);
  const doorAt = o.door ? Math.floor(hash(o.seed) * n) : -1;
  const shut = o.look.shutters && hash(o.seed * 1.3) < 0.75 ? pick(o.look.shutters, o.seed) : null;
  for (let f = 0; f < o.floors; f++) {
    const z = o.zb + f * fh + (f ? 0.9 : 0.8), wh = Math.min(o.ribbon ? 1.6 : 1.5, fh - 1.15);
    if (z + wh > o.zt - 0.2) break;
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * step;
      if (f === 0 && k === doorAt) { door(D, a, b, s, o.zb, Math.min(1.05, step - 0.4), 2.2, pick(o.look.doors, o.seed * 3)); continue; }
      if (f === 0 && o.ground) continue;
      pane(D, a, b, s, z, ww, wh, o.look, o.glass, shut && step > ww * 2 + 0.4 ? shut : null);
    }
    // A wooden balcony along the upper floor of a chalet.
    if (o.look.wood && f === 1 && o.detail > 1 && w > 5) D.band([onWall(a, b, w, 0.3, 0.6, z - 0.4), onWall(a, b, w, w - 0.3, 0.6, z - 0.4)], 1.2, 1.0, o.look.wood);
  }
}

// A shop's or café's front: glass the width of the wall, a band with its
// colour over it, an awning; a café's terrace before it.
function shopFront(D, a, b, w, o) {
  const n = outOf(a, b, w), c = pick(o.use === 'cafe' ? AWNINGS : SHOPS, o.seed);
  const q = (s0, s1, z0, z1, off, col) => D.face([onWall(a, b, w, s0, off, z0), onWall(a, b, w, s1, off, z0), onWall(a, b, w, s1, off, z1), onWall(a, b, w, s0, off, z1)], col, n);
  const s0 = Math.min(0.5, w * 0.1), s1 = w - s0, z = o.zb;
  q(s0 - 0.1, s1 + 0.1, z, z + 2.85, 0.03, DARK);
  q(s0, s1, z + 0.35, z + 2.7, 0.05, [GLASS[0], GLASS[0], GLASS[1], GLASS[1]]);
  // The frames between the panes, and a door in the middle.
  const panes = Math.max(1, Math.round((s1 - s0) / 2.2));
  for (let k = 1; k < panes; k++) { const s = s0 + ((s1 - s0) * k) / panes; q(s - 0.05, s + 0.05, z + 0.35, z + 2.7, 0.06, DARK); }
  door(D, a, b, w / 2, z, 1.1, 2.3, hex('#3a3f45'));
  q(s0 - 0.1, s1 + 0.1, z + 2.9, z + 3.5, 0.08, c);
  // The upper floors' windows.
  if (o.floors > 1) windows(D, a, b, w, { ...o, door: false, glass: GLASS, pitch: 2.6, ground: 1 });
  // The awning: out 1.3 m, down 0.6 m.
  if (o.use === 'cafe' || hash(o.seed * 5) < 0.4) {
    const zA = z + 2.85, A = [onWall(a, b, w, s0, 0.1, zA), onWall(a, b, w, s1, 0.1, zA), onWall(a, b, w, s1, 1.4, zA - 0.6), onWall(a, b, w, s0, 1.4, zA - 0.6)];
    D.face(A, o.use === 'cafe' ? c : pick(AWNINGS, o.seed * 7), [n[0] * 0.4, n[1] * 0.4, 0.9]);
    D.face([A[3], A[2], onWall(a, b, w, s1, 1.4, zA - 0.9), onWall(a, b, w, s0, 1.4, zA - 0.9)], o.use === 'cafe' ? c : pick(AWNINGS, o.seed * 7), n);
  }
  // The terrace: a table under a parasol every 3 m, 2 to 3 m out, not on the road.
  if (o.terrace) {
    const k = Math.max(1, Math.min(5, Math.floor((w - 1) / 3)));
    for (let i = 0; i < k; i++) {
      const s = ((i + 0.5) * w) / k, p = onWall(a, b, w, s, 2.6, z - 0.3);
      if (!o.terrace(p[0], p[1])) continue;
      parasol(D, p[0], p[1], p[2], pick(PARASOLS, o.seed + i), o.detail);
    }
  }
}

// A table under a parasol, with chairs at high.
export function parasol(D, x, y, z, c, detail) {
  D.box(x, y, z, 0.12, 0.12, 2.3, 0, DARK);
  D.cyl(x, y, z + 2.0, z + 2.55, 1.35, 0, 6, c);
  D.box(x, y, z + 0.72, 0.8, 0.8, 0.05, 0.4, WOOD);
  if (detail > 1) for (const [dx, dy] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) D.box(x + dx, y + dy, z, 0.42, 0.42, 0.46, 0, hex('#5b5f64'));
}

// Dormers on the street side, a chimney, solar panels facing south.
function roofThings(P, D, at, o) {
  const { len, wid, half, L, rh, zt, roofC, wall, look, seed, shape, ca, sa, ctx } = o;
  const roofZ = v => zt + rh * (1 - Math.abs(v) / half);
  // The street side of the roof: +1 or -1 across.
  const side = o.street ? (-sa * o.street[0] + ca * o.street[1] >= 0 ? 1 : -1) : hash(seed) < 0.5 ? 1 : -1;
  if (ctx.detail > 1 && shape === 'gabled' && wid > 6.5 && len > 5.5 && rh > 2.4 && hash(seed * 2.3) < 0.55) {
    const n = Math.min(3, Math.floor(len / 5)), vf = side * (half - 1.0), zf = roofZ(vf), zh = zf + 1.35;
    const vb = side * Math.max(0.3, half * (1 - (zh + 0.1 - zt) / rh));
    for (let k = 0; k < n; k++) {
      const u = -L + ((k + 0.5) * len) / n, w2 = 0.85;
      const f0 = at(u - w2, vf, zf), f1 = at(u + w2, vf, zf), t0 = at(u - w2, vf, zh), t1 = at(u + w2, vf, zh);
      P.face([f0, f1, t1, t0], wall, [-sa * side, ca * side, 0.15]);
      for (const e of [-1, 1]) P.face([at(u + e * w2, vf, zf), at(u + e * w2, vf, zh), at(u + e * w2, vb, zh)], wall, [ca * e, sa * e, 0.15]);
      P.face([at(u - w2 - 0.1, vf + side * 0.15, zh), at(u + w2 + 0.1, vf + side * 0.15, zh), at(u + w2 + 0.1, vb, zh + 0.05), at(u - w2 - 0.1, vb, zh + 0.05)], roofC, [0, 0, 1]);
      if (D) {
        const a = at(u - w2, vf, 0), b = at(u + w2, vf, 0);
        const [A, B] = side > 0 ? [b, a] : [a, b];
        pane(D, A, B, w2, zf + 0.25, 1.1, 0.85, look, GLASS, null);
      }
    }
  }
  if (ctx.detail > 1 && hash(seed * 4.1) < 0.6) {
    const u = (hash(seed * 5.3) - 0.5) * len * 0.6, v = -side * Math.min(half * 0.5, 1.2);
    const [cx, cy] = at(u, v, 0), z = roofZ(v) - 0.3;
    P.box(cx, cy, z, 0.55, 0.75, zt + rh + 0.9 - z, o.ang, pick(BRICK, seed * 9));
  }
  // Solar panels on the slope that faces south, at high.
  if (ctx.detail > 1 && hash(seed * 6.7) < ctx.region.solar) {
    const s = ca >= 0 ? -1 : 1; // the slope whose normal points south (−y): -v side when the across axis points north
    const sl = Math.hypot(half, rh), nn = [(-sa * rh * s) / sl, (ca * rh * s) / sl, half / sl];
    if (nn[1] < 0.1) {
      const v0 = s * half * 0.2, v1 = s * half * 0.85, u0 = -L * 0.7, u1 = L * 0.7, lift = 0.08;
      const pt = (u, v) => at(u, v, roofZ(v) + lift);
      P.face([pt(u0, v1), pt(u1, v1), pt(u1, v0), pt(u0, v0)], [SOLAR[0], SOLAR[0], SOLAR[1], SOLAR[1]], nn);
    }
  }
}

// A church: the nave under a steep roof, tall windows, a tower at its west
// end with a spire (or a saddle roof), louvres and clocks; a chapel has a
// turret on its ridge.
function church(ctx, h, P, D, look, small) {
  const { x, y, len, wid, ang, z0, more = {}, seed } = h;
  const ca = Math.cos(ang), sa = Math.sin(ang), L = len / 2, half = wid / 2;
  const at = (u, v, z) => [x + u * ca - v * sa, y + u * sa + v * ca, z];
  // Of its region's stone or brick, under its roof (looks.js).
  const C = look.church, wall = more.fc && colourOf(more.fc) || C.wall || pick(BRICK, seed), roofC = C.roof;
  const measured = more.h && h.ht > 16 ? h.ht : 0;
  const wh = small ? 4.5 : Math.max(7, Math.min(14, wid * 0.65)), rh = Math.min(12, wid * (small ? 0.7 : 0.6));
  const zb = z0 + 0.3, zt = zb + wh;
  const ring = [[-L, -half], [L, -half], [L, half], [-L, half]].map(([u, v]) => at(u, v).slice(0, 2));
  for (let i = 0; i < 4; i++) P.wall(ring[i], ring[(i + 1) % 4], z0, zt, wall);
  for (const s of [-1, 1]) {
    const sl = Math.hypot(half, rh);
    P.face([at(-L - 0.3, s * (half + 0.3), zt - (0.3 * rh) / half), at(L + 0.3, s * (half + 0.3), zt - (0.3 * rh) / half),
      at(L + 0.3, 0, zt + rh), at(-L - 0.3, 0, zt + rh)], roofC, [(-sa * rh * s) / sl, (ca * rh * s) / sl, half / sl]);
    P.face([at(s * L, -half, zt), at(s * L, half, zt), at(s * L, 0, zt + rh)], wall, [ca * s, sa * s, 0.15]);
  }
  // Its west end: the end of the long axis that lies more to the west.
  const w = ca > 0 ? -1 : 1;
  if (small) {
    const [tx, ty] = at(w * (L - 1.2), 0, 0), zr = zt + rh;
    P.box(tx, ty, zr - 1, 1.2, 1.2, 2.2, ang, wall);
    P.cyl(tx, ty, zr + 1.2, zr + 4.5, 0.85, 0, 4, roofC);
  } else {
    const t = Math.max(4.5, Math.min(8, wid * 0.5));
    const body = measured ? measured * 0.6 : Math.max(22, (wh + rh) * 1.7);
    const [tx, ty] = at(w * (L + t * 0.3), 0, 0), top = zb + body;
    P.box(tx, ty, z0, t, t, body + 0.3, ang, wall, null);
    // A ledge under the top.
    P.box(tx, ty, top - 0.4, t + 0.4, t + 0.4, 0.4, ang, wall.map(c => c * 0.9));
    const spire = measured ? measured * 0.4 : body * (hash(seed * 3) < C.spire ? 0.85 : 0.35);
    const sc = hash(seed * 7) < C.copper ? COPPER : SLATE;
    if (spire > body * 0.5) {
      // An eight-sided spire from the square top.
      P.cyl(tx, ty, top, top + 1.2, t * 0.71, t * 0.45, 8, sc);
      P.cyl(tx, ty, top + 1.2, top + spire, t * 0.45, 0, 8, sc);
    } else {
      // A saddle roof: two gables, as many in Limburg.
      const tt = t / 2;
      const tat = (u, v, z) => [tx + u * ca - v * sa, ty + u * sa + v * ca, z];
      for (const s of [-1, 1]) {
        const sl = Math.hypot(tt, spire);
        P.face([tat(-tt, s * tt, top), tat(tt, s * tt, top), tat(tt, 0, top + spire), tat(-tt, 0, top + spire)], sc, [(-sa * spire * s) / sl, (ca * spire * s) / sl, tt / sl]);
        P.face([tat(s * tt, -tt, top), tat(s * tt, tt, top), tat(s * tt, 0, top + spire)], wall, [ca * s, sa * s, 0.15]);
      }
    }
    // A cross or a weathercock.
    P.box(tx, ty, top + spire, 0.15, 0.15, 2.2, ang, DARK);
    if (D || ctx.detail > 0) {
      const Q = D || P;
      const tr = [[-t / 2, -t / 2], [t / 2, -t / 2], [t / 2, t / 2], [-t / 2, t / 2]].map(([u, v]) => [tx + u * ca - v * sa, ty + u * sa + v * ca]);
      for (let i = 0; i < 4; i++) {
        const a = tr[i], b = tr[(i + 1) % 4];
        // Louvres for the bells, a clock under them, the door at the foot.
        for (const e of [-0.22, 0.22]) pane(Q, a, b, t / 2 + e * t, top - 5, t * 0.16, 3.2, { frame: wall.map(c => c * 0.85) }, LEADED, null);
        clock(Q, a, b, t, top - 8.2, Math.min(1.1, t * 0.17));
        if (i === (w > 0 ? 1 : 3)) door(Q, a, b, t / 2, z0 + 0.3, 1.6, 3.2, hex('#5a3d2a'));
      }
    }
  }
  // Tall windows along the nave.
  if (D) for (let i = 0; i < 4; i += 2) {
    const a = ring[i], b = ring[i + 1], n = Math.max(1, Math.floor((len - 3) / 3.6));
    for (let k = 0; k < n; k++) pane(D, a, b, 1.5 + ((k + 0.5) * (len - 3)) / n, zb + 1.8, 1.1, Math.max(1.5, wh - 3.2), { frame: wall.map(c => c * 0.85) }, LEADED, null);
  }
}

// A clock face: white, eight-sided, with a dark rim.
function clock(D, a, b, w, z, r) {
  const n = outOf(a, b, w), c = onWall(a, b, w, w / 2, 0.07, z);
  const ux = (b[0] - a[0]) / w, uy = (b[1] - a[1]) / w;
  const ring = (rr, o) => Array.from({ length: 8 }, (_, i) => {
    const t = (i / 8) * 2 * Math.PI + Math.PI / 8;
    return [c[0] + ux * Math.cos(t) * rr + n[0] * o, c[1] + uy * Math.cos(t) * rr + n[1] * o, c[2] + Math.sin(t) * rr];
  });
  D.face(ring(r * 1.15, 0), DARK, n);
  D.face(ring(r, 0.02), WHITE, n);
}

// A mill: an eight-sided body, its cap, four sails.
function mill(ctx, h, P) {
  const { x, y, z0, seed } = h, r = Math.max(3, Math.min(6, Math.min(h.len, h.wid) / 2)), H = Math.max(14, h.ht || 18);
  P.cyl(x, y, z0, z0 + H, r, r * 0.62, 8, hex('#5b4a3c'));
  P.cyl(x, y, z0 + H, z0 + H + 2.4, r * 0.7, r * 0.2, 8, hex('#4a4a4a'));
  const face = hash(seed) * 2 * Math.PI, fx = Math.cos(face), fy = Math.sin(face), hub = [x + fx * r * 0.8, y + fy * r * 0.8, z0 + H + 0.8];
  const turn = hash(seed * 3) * Math.PI / 2;
  for (let k = 0; k < 4; k++) {
    const t = turn + (k * Math.PI) / 2, ex = -fy * Math.cos(t), ey = fx * Math.cos(t), ez = Math.sin(t), l = Math.min(12, H * 0.8);
    const tip = [hub[0] + ex * l, hub[1] + ey * l, hub[2] + ez * l];
    P.beam(hub, tip, 0.18, hex('#3a3a3a'));
    const s = [-fy * -Math.sin(t), fx * -Math.sin(t), Math.cos(t)];
    P.face([[hub[0] + ex * 2, hub[1] + ey * 2, hub[2] + ez * 2], tip, [tip[0] + s[0] * 1.8, tip[1] + s[1] * 1.8, tip[2] + s[2] * 1.8],
      [hub[0] + ex * 2 + s[0] * 1.8, hub[1] + ey * 2 + s[1] * 1.8, hub[2] + ez * 2 + s[2] * 1.8]], hex('#e8e2d2'), [fx, fy, 0.2]);
  }
}

// ---------- what stands on its own ----------

// [kind, x, y, height?, more?] at z, near m from the route. dir: which way it faces (the road's).
export function thing(ctx, kind, x, y, z, ht, more, near, dir) {
  const d = ctx.detail;
  const P = ctx.pen(x, y, 'near', z), D = d > 0 ? ctx.pen(x, y, 'deco', z) : null;
  const ca = Math.cos(dir), sa = Math.sin(dir), seed = x * 0.13 + y * 0.71;
  switch (kind) {
    case 'wind_turbine': {
      const H = ht > 30 ? ht : 120, hub = more > 20 ? more : H * 0.62, blade = Math.max(15, H - hub);
      P.cyl(x, y, z, z + hub - 1, Math.max(1.6, hub / 40), Math.max(1, hub / 70), 8, WHITE);
      // Facing south-west, the wind's way here.
      const fx = -0.7, fy = -0.7, a = Math.PI * 0.25;
      P.box(x - fx * 1.5, y - fy * 1.5, z + hub - 1.5, blade * 0.16, 3.2, 3.2, a, WHITE);
      const c = [x + fx * 2, y + fy * 2, z + hub];
      const turn = hash(seed) * 2 * Math.PI;
      for (let k = 0; k < 3; k++) {
        const t = turn + (k * 2 * Math.PI) / 3, e = [-fy * Math.cos(t), fx * Math.cos(t), Math.sin(t)], s = [fy * Math.sin(t), -fx * Math.sin(t), Math.cos(t)];
        const p = l => [c[0] + e[0] * l, c[1] + e[1] * l, c[2] + e[2] * l];
        const w0 = blade * 0.045, w1 = blade * 0.012, A = p(1.5), B = p(blade);
        P.face([[A[0] - s[0] * w0, A[1] - s[1] * w0, A[2] - s[2] * w0], [B[0] - s[0] * w1, B[1] - s[1] * w1, B[2] - s[2] * w1],
          [B[0] + s[0] * w1, B[1] + s[1] * w1, B[2] + s[2] * w1], [A[0] + s[0] * w0, A[1] + s[1] * w0, A[2] + s[2] * w0]], WHITE, [fx, fy, 0.3]);
      }
      P.cyl(c[0], c[1], c[2] - 1.2, c[2] + 1.2, 1.3, 0.3, 6, WHITE);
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
    case 'aerialway_station': P.box(x, y, z, 12, 8, 6, dir, hex('#8a8f96'), hex('#5e636a')); return;
  }
  if (!D) return;
  // Street furniture: near only.
  if (near > ctx.furniture) return;
  switch (kind) {
    case 'street_lamp': case 'lighting': lamp(D, x, y, z, dir, ctx.land.lamp); return;
    case 'bench': {
      D.box(x, y, z + 0.42, 1.8, 0.45, 0.06, dir, WOOD);
      D.box(x - sa * 0.22, y + ca * 0.22, z + 0.48, 1.8, 0.06, 0.45, dir, WOOD);
      for (const e of [-0.75, 0.75]) D.box(x + ca * e, y + sa * e, z, 0.08, 0.45, 0.42, dir, DARK);
      return;
    }
    case 'bus_stop': {
      // A shelter of glass, its back to the road, and the stop's sign.
      const g = hex('#a9c0cc');
      D.box(x - sa * 0.5, y + ca * 0.5, z, 3.2, 0.06, 2.3, dir, g, null);
      for (const e of [-1.6, 1.6]) D.box(x + ca * e - sa * 0.1, y + sa * e + ca * 0.1, z, 0.06, 1.3, 2.3, dir, g, null);
      D.box(x - sa * 0.1, y + ca * 0.1, z + 2.3, 3.4, 1.5, 0.12, dir, DARK);
      D.box(x + ca * 2.2 + sa * 0.5, y + sa * 2.2 - ca * 0.5, z, 0.08, 0.08, 2.6, dir, STEEL);
      D.box(x + ca * 2.2 + sa * 0.5, y + sa * 2.2 - ca * 0.5, z + 2.1, 0.5, 0.05, 0.5, dir, hex(ctx.land.stop));
      return;
    }
    case 'traffic_signals': {
      D.box(x, y, z, 0.12, 0.12, 3.2, dir, DARK);
      D.box(x, y, z + 2.2, 0.32, 0.25, 0.95, dir, hex('#2a2a2a'));
      for (const [k, c] of [[0, '#cc3333'], [1, '#d9a326'], [2, '#33aa33']]) D.box(x + sa * 0.13, y - ca * 0.13, z + 2.85 - k * 0.3, 0.16, 0.02, 0.16, dir, hex(c));
      return;
    }
    case 'artwork': case 'statue': case 'monument': memorial(D, P, kind, x, y, z, dir, seed); return;
    case 'fountain': D.cyl(x, y, z, z + 0.5, 2.5, 2.5, 10, STONE, hex('#6fa5c4')); D.cyl(x, y, z + 0.5, z + 1.6, 0.35, 0.25, 6, STONE); return;
    case 'information': D.box(x, y, z, 0.1, 0.1, 1.9, dir, WOOD); D.box(x, y, z + 1.0, 1.2, 0.06, 0.9, dir, hex('#3f5a46')); return;
    case 'flagpole': D.cyl(x, y, z, z + 8, 0.07, 0.05, 4, WHITE); return;
    case 'wayside_cross': case 'cross': D.box(x, y, z, 0.18, 0.18, 3.2, dir, WOOD); D.box(x, y, z + 2.3, 1.3, 0.16, 0.16, dir, WOOD); return;
    case 'wayside_shrine': D.box(x, y, z, 1, 0.8, 2.2, dir, WHITE); D.cyl(x, y, z + 2.2, z + 2.9, 0.8, 0, 4, SLATE); return;
  }
  if (d < 2 || near > ctx.furniture * 0.6) return;
  switch (kind) {
    case 'waste_basket': D.cyl(x, y, z, z + 0.85, 0.25, 0.25, 6, hex('#4a5d4f'), DARK); return;
    case 'bollard': D.cyl(x, y, z, z + 0.9, 0.1, 0.1, 4, hex('#b33a3a'), WHITE); return;
    case 'bicycle_parking': for (let k = -2; k <= 2; k++) D.box(x + ca * k * 0.7, y + sa * k * 0.7, z, 0.05, 0.9, 0.75, dir, STEEL, null); return;
    case 'lift_gate': D.box(x, y, z, 0.3, 0.3, 1, dir, WHITE); D.box(x + ca * 2, y + sa * 2, z + 0.9, 4, 0.1, 0.1, dir, hex('#c33a3a')); return;
    case 'cycle_barrier': case 'gate': D.box(x, y, z, 2.2, 0.06, 1.1, dir, kind === 'gate' ? WOOD : WHITE, null); return;
  }
}

// A lamp post: grey, 6 m, its head out over the road; or a lantern, as
// its country has them (looks.js).
export function lamp(D, x, y, z, dir, kind) {
  const ca = Math.cos(dir), sa = Math.sin(dir);
  if (kind === 'lantern') {
    D.cyl(x, y, z, z + 4, 0.09, 0.06, 6, hex('#2f3a35'));
    D.cyl(x, y, z + 4, z + 4.7, 0.3, 0.18, 4, hex('#d8d2b8'), DARK);
    return;
  }
  D.cyl(x, y, z, z + 6, 0.08, 0.06, 6, hex('#8e969c'));
  D.beam([x, y, z + 5.9], [x + sa * 1.1, y - ca * 1.1, z + 6.1], 0.04, hex('#8e969c'));
  D.box(x + sa * 1.25, y - ca * 1.25, z + 5.95, 0.55, 0.25, 0.15, dir, hex('#5c6166'));
}

// A statue on a plinth, a sculpture, or an obelisk.
function memorial(D, P, kind, x, y, z, dir, seed) {
  if (kind === 'monument' && hash(seed) < 0.6) {
    P.box(x, y, z, 3.2, 3.2, 0.5, dir, STONE);
    P.box(x, y, z + 0.5, 2.2, 2.2, 0.6, dir, STONE);
    P.cyl(x, y, z + 1.1, z + 7.5, 0.75, 0.45, 4, hex('#c9c3b5'));
    P.cyl(x, y, z + 7.5, z + 8.3, 0.45, 0, 4, hex('#c9c3b5'));
    return;
  }
  D.box(x, y, z, 1.4, 1.4, 1.5, dir, STONE);
  const bronze = hex('#4f5a4c');
  if (kind === 'statue' || kind === 'monument' || hash(seed * 3) < 0.5) {
    // A figure: legs, body, head.
    D.box(x, y, z + 1.5, 0.45, 0.3, 0.85, dir, bronze);
    D.box(x, y, z + 2.35, 0.55, 0.32, 0.75, dir, bronze);
    D.blob(x, y, z + 3.28, 0.15, 0.15, 0.18, bronze, 5);
  } else {
    // Something abstract, in weathering steel.
    const c = hex('#8a4a2c');
    D.beam([x - 0.3, y, z + 1.5], [x + 0.4, y + 0.2, z + 4.2], 0.25, c);
    D.beam([x + 0.4, y - 0.2, z + 1.5], [x - 0.5, y + 0.1, z + 3.6], 0.2, c);
  }
}

// ---------- along a line ----------

// [kind, [[x, y]…]]: the points with their z (zOf), and what draws them.
export function along(ctx, kind, pts, near) {
  const d = ctx.detail;
  const P = (x, y) => ctx.pen(x, y, 'near'), D = (x, y) => ctx.pen(x, y, 'deco');
  const [x0, y0] = pts[0];
  switch (kind) {
    case 'hedge': if (d > 0) D(x0, y0).band(pts, 0.9, 1.3 + hash(x0) * 0.5, hex('#4c7a43'), hex('#5f8f50')); return;
    case 'vines': D(x0, y0).ribbon(pts, 1.1, ctx.vine || VINE); return; // of the season (scenery.js)
    case 'wall': case 'retaining_wall': {
      if (d > 0) {
        const c = lookOf(ctx.region).wall || pick(BRICK, x0);
        D(x0, y0).band(pts, 0.4, kind === 'wall' ? 1.5 : 1.1, c);
      }
      return;
    }
    case 'city_wall': P(x0, y0).band(pts, 1.6, 6, lookOf(ctx.region).wall || pick(BRICK, x0), hex('#8f8a80')); return;
    case 'fence': {
      if (d > 0) {
        const Q = D(x0, y0), c = lookOf(ctx.region).fence;
        Q.ribbon(pts.map(([x, y, z]) => [x, y, z + 0.45]), 0.08, c);
        Q.ribbon(pts.map(([x, y, z]) => [x, y, z + 1.0]), 0.08, c);
        posts(Q, pts, 2.5, 1.1, 0.05, c);
      }
      return;
    }
    case 'guard_rail': if (d > 0) { const Q = D(x0, y0); Q.ribbon(pts.map(([x, y, z]) => [x, y, z + 0.45]), 0.3, STEEL); posts(Q, pts, 4, 0.75, 0.06, STEEL); } return;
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
    for (let s = left; s < l; s += every) { const t = s / l; Q.box(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, r * 2, r * 2, h, 0, c, null); }
    left = (left - l) % every; if (left < 0) left += every;
  }
}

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
      P.cyl(x, y, z, z + H, 0.14, 0.1, 5, pole);
      P.beam([x - across[0] * 0.8, y - across[1] * 0.8, z + H - 0.4], [x + across[0] * 0.8, y + across[1] * 0.8, z + H - 0.4], 0.05, pole);
      tops.push([-0.75, 0.75].map(e => [x + across[0] * e, y + across[1] * e, z + H - 0.3]));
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
  // The wires, hanging 3 % of the span in the middle: near only.
  for (let i = 0; i + 1 < tops.length; i++) for (let k = 0; k < Math.min(tops[i].length, tops[i + 1].length); k++) {
    const a = tops[i][k], b = tops[i + 1][k], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 600) continue;
    const n = Math.max(2, Math.ceil(l / 25)), line = [];
    for (let j = 0; j <= n; j++) { const t = j / n; line.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 4 * 0.03 * l * t * (1 - t)]); }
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
    for (let j = 0; j <= n; j++) { const t = j / n; line.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 0.08 * l * t * (1 - t)]); }
    if (ctx.detail > 0) ctx.pen(a[0], a[1], 'deco').ribbon(line, 0.08, DARK);
    if (ctx.detail > 1 && near < 600) {
      for (let s = 15; s < l; s += 30) {
        const t = s / l, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 0.08 * l * t * (1 - t)];
        ctx.pen(p[0], p[1], 'deco').box(p[0], p[1], p[2] - 2.4, 1.6, 0.7, 0.9, Math.atan2(b[1] - a[1], b[0] - a[0]), hex('#3d5a80'));
      }
    }
  }
}
