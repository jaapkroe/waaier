// The houses of the 3D world (world/houses.js says where each stands, and
// beside what): their walls on a foot, roofs as thick as they are, gutters
// and chimneys; how their fronts are divided into windows and doors; shops,
// flats, farms and sheds. What a region's look like is looks.js's. As
// triangles (things.js's Pen) and, of what there is much of, fittings
// (fittings.js). No DOM. docs/world3d.md, "Houses".
import { BLOOMS, FRONTS, area, colourOf, earcut, hash, hex, lookOf, made, parasol, pick } from './things.js';
import { SIGNS } from './looks.js';
import { blend } from './world/maths.js';

const BRICK = ['#8f5a49', '#9a5b48', '#7f4b3d', '#a3654f'].map(hex);
const SLATE = hex('#4a4f57'), THATCH = hex('#8b7a55'), METAL = hex('#7d8790'), ZINC = hex('#8f969a'), DARK = hex('#3b3f44'), WOOD = hex('#7a5a3c'), WHITE = hex('#eae7de');
const COPPER = hex('#6f9c8a'), SOLAR = [hex('#8d959b'), hex('#1f2a3c')], CONCRETE = hex('#a9a69e'), SLAB = hex('#a49d90'), MASONRY = hex('#8f897c');
const SHOPS = ['#8e3a34', '#2f5570', '#35604c', '#b08a3c', '#54425e', '#a5573a', '#3b3b3b'].map(hex);
const AWNINGS = ['#8e2f2f', '#2f5a3e', '#2a4a6e', '#7a2f4f', '#b8923a', '#555c63'].map(hex), CREAM = hex('#e9e2cf');
const PARASOLS = ['#e8e1cf', '#a83232', '#2f6b4f', '#e0d2aa', '#30455e'].map(hex);
const WALLS = { brick: BRICK, plaster: ['#dcd4c2', '#d6ccb4', '#e0dacb'].map(hex), wood: ['#8a6a4a', '#7a5a3c'].map(hex),
  stone: ['#b9b3a7', '#a8a196'].map(hex), concrete: ['#c9c6be'].map(hex), glass: ['#7f98a8'].map(hex), metal: ['#9aa3a8', '#b8bfc2'].map(hex) };

// What has no windows, or but a door.
export const BLIND = new Set(['garage', 'garages', 'shed', 'roof', 'carport', 'parking', 'service', 'bunker', 'storage_tank', 'silo', 'transformer_tower',
  'toilets', 'greenhouse', 'hut']);
export const BIG = new Set(['industrial', 'warehouse', 'commercial', 'retail', 'office', 'school', 'hospital', 'civic', 'government', 'public',
  'sports_hall', 'sports_centre', 'transportation', 'train_station', 'university', 'college', 'supermarket']);
export const FARM = new Set(['barn', 'farm_auxiliary', 'stable', 'cowshed', 'farm']);
const TALL = 10; // m: walls higher are of a house of more than three floors
const STOREY = 2.9; // m to a floor
export const PITCHED = new Set(['gabled', 'hipped', 'pyramidal', 'gambrel', 'mansard', 'half_hipped', 'saltbox']);
export const CHURCHES = new Set(['church', 'chapel', 'cathedral']);
// Whether a building of so many m² is a church: the map says so, or has a place of that kind in it and does not call it something else (a hotel named after one).
export const isChurch = (kind, more, area) => CHURCHES.has(kind) || (more.use === 'church' && (!kind || more.s === 'religious') && area > 150);
// What has a flat roof where the map gives none.
const FLAT = new Set(['garage', 'garages', 'carport', 'roof']);

// How a house stands where the map says little of it, as its region R
// builds (looks.js): a roof the map does not give ('') one of the region's
// shapes, flat on 300 m² or more, and on a row of garages, a carport, a roof
// on posts or, but in the hills, a garage; without a height or floors from the map,
// the region's floors (one more on 400 m² or more), each STOREY high, unless
// it is a shed, a farm, a hall, a church or, but in old streets (looks.js's old), a block of flats, which keep the
// bake's. h: as house's; kin: the seed of the row it stands in, whose houses
// are of one height and shape. Returns {roof, ht}.
export function form(R, { len, wid, ht, roof, kind, more = {}, seed, kin = seed }) {
  const area = len * wid;
  if (!roof) roof = area < 300 && (!FLAT.has(kind) || (kind === 'garage' && R.hill)) ? pick(R.shapes, kin * 1.7) : 'flat';
  if (more.h || more.f || BLIND.has(kind) || BIG.has(kind) || FARM.has(kind) || CHURCHES.has(kind) || (kind === 'apartments' && !R.old)) return { roof, ht };
  return { roof, ht: (pick(R.floors, kin * 2.9) + (area >= 400 ? 1 : 0)) * STOREY + 0.7 };
}
// Whether it is a block of flats: what the map calls so, or has more than three floors of. But not a front of a few metres in a street, an
// old house that was divided up.
const isBlock = ({ len, wid, kind, more = {} }) => (kind === 'apartments' || (more.f || 0) > 3) && !(Math.min(len, wid) < 9.5 && len * wid < 230);
// Whether a large building is of rooms with windows, as flats: what the map says one lives or sleeps in, and in a town what it says nothing
// of, of three floors and more, no deeper than daylight comes from both its sides; else it is a hall.
const isRooms = ({ len, wid, ht, kind, more = {}, town }) => kind === 'hotel' || more.use === 'hotel' || more.s === 'residential'
  || (town && ht > 8 && Math.min(len, wid) <= 22);
// Whether it is a house of an old street, however large and whatever the map says is in it now: up to as high as those are in its region
// (looks.js's old), but what was never one, or is of today by what it is made of; the map gives a front of glass often only its blue.
const NEW = new Set(['industrial', 'warehouse', 'supermarket', 'sports_hall', 'sports_centre', 'transportation', 'train_station']),
  GLASSY = new Set(['glass', 'metal', 'concrete']);
export function isOld(R, { ht, kind, more = {} }) {
  const c = colourOf(more.fc);
  return ht <= R.old && !NEW.has(kind) && !BLIND.has(kind) && !FARM.has(kind) && !GLASSY.has(more.fm) && !(c && c[2] > c[0] + 12);
}
// Whether it is one of a row of homes, where it is longer than its region's
// homes are wide (looks.js's row): how many, else 1.
export function homes(R, { len, wid, kind, more = {} }) {
  if (!R.row || BLIND.has(kind) || BIG.has(kind) || FARM.has(kind) || CHURCHES.has(kind) || more.use || kind === 'apartments' || kind === 'hotel' || kind === 'windmill') return 1;
  if (len < 2 * R.row[0] || len < 13 || wid > 14.5 || more.f > 3 || len / wid < 1.25) return 1;
  return Math.max(1, Math.round((2 * len) / (R.row[0] + R.row[1])));
}

// One side of a house, from a to b ([x, y]), outward to its right: the point
// s m along it, o m out of it, at height z.
class Side {
  constructor(a, b, party = false) {
    this.w = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
    Object.assign(this, { a, b, party, u: [(b[0] - a[0]) / this.w, (b[1] - a[1]) / this.w] });
    this.n = [this.u[1], -this.u[0], 0];
  }
  at(s, o, z) { return [this.a[0] + this.u[0] * s + this.n[0] * o, this.a[1] + this.u[1] * s + this.n[1] * o, z]; }
  get turn() { return Math.atan2(this.u[1], this.u[0]); }
}

// ---------- a house ----------

// h: {x, y, len, wid, ang (its middle, size and the way its length runs), ht, roof, kind, more, z0 (m: the lowest ground at it; all its
// heights are from there as drawn), rise(x, y): the ground's height so, floor: its ground floor's, wet, wall, roofC, front, roofing (the
// place's colours of its walls and roof, and what they are made of: looks.js's), dx, dy, near (m from the route), street ([x, y] toward
// the nearest street, or null), gap (m to its edge), town (whether it stands in one), party ([4]: which of its sides another house stands
// against: its front, right, back and left, of the length along x), hidden(side): whether nobody sees that, seed, kin}. ctx: {pen(x, y, kind, foot),
// fit(x, y, foot), detail,
// region (looks.js), land (its country's rules), glass, fine, whole (LEVELS'), blooms (false: no flowers now), terrace(x, y): room for a table,
// apart(x, y): m to the nearest road's edge, or to what holds the land beside ours (8: as far or further), lawn(x, y): whether that lies off
// every road and our pavement, stand(a, b, hw): told what stands before it on the ground, from place a to b and hw m to each side}.
export function house(ctx, h) {
  const { x, y, len, wid, ang, kind, more = {}, z0, wet } = h;
  const R = ctx.region, { roof, ht } = form(R, h), look = lookOf(R), seed = h.seed, kin = h.kin ?? seed;
  const P = ctx.pen(x, y, 'near', z0), glazed = h.near < ctx.glass, F = glazed ? ctx.fit(x, y, z0) : null, whole = h.near < ctx.whole;
  const use = more.use || (CHURCHES.has(kind) ? 'church' : kind === 'hotel' ? 'hotel' : kind === 'retail' ? 'shop' : '');
  // A shrine or a temple where there are no churches (Japan) is a house of its own.
  if (use === 'church' && !wet && look.church && isChurch(kind, more, len * wid)) return church(ctx, h, P, F, look, kind === 'chapel' || len * wid < 150);
  if (kind === 'windmill' && !wet) return mill(h, P);
  if (kind === 'houseboat' && wet) return boat(h, P, F, { look, R, kin, seed });
  const ca = Math.cos(ang), sa = Math.sin(ang), at = (u, v, z) => [x + u * ca - v * sa, y + u * sa + v * ca, z], at2 = (u, v) => at(u, v, 0).slice(0, 2);
  const blind = BLIND.has(kind), farm = FARM.has(kind), old = isOld(R, { ...h, ht }),
    large = len * wid > 600 && !PITCHED.has(roof), rooms = isRooms({ ...h, ht }), big = !old && (BIG.has(kind) || (large && !rooms)),
    flats = !old && !big && !blind && !farm && (isBlock(h) || large);
  const rise = h.rise || (() => z0), zf = h.floor ?? z0 + 0.3;
  // Its walls and roof: of the map's colour and material where it gives
  // them, else the place's; a farm of brick where the region's are, a big
  // shed of metal or concrete or else the place's walls. Of a material that
  // is none of FRONTS, plain.
  const ours = (name, isRoof = false) => (FRONTS.some(f => f.name === name && !f.roof === !isRoof) ? name : null);
  let wall = h.wall, roofC = h.roofC, walling = more.fm ? ours(more.fm) : h.front, roofing = more.rm ? ours(more.rm === 'metal' ? 'iron' : more.rm, true) : h.roofing;
  const fc = colourOf(more.fc), rc = colourOf(more.rc);
  if (fc || more.fm) wall = fc || (WALLS[more.fm] ? pick(WALLS[more.fm], seed) : wall);
  else if (farm && R.brickFarms) [wall, walling] = [pick(BRICK, seed), 'brick'];
  else if (big && BIG.has(kind) && len * wid > 500) {
    const shed = pick([...WALLS.metal, ...WALLS.concrete, null], seed);
    if (shed) [wall, walling, roofing] = [shed, null, null];
  }
  if (kind === 'greenhouse') [wall, roofC, walling, roofing] = [hex('#cfdfe2'), hex('#cfdfe2'), null, null];
  if (rc) roofC = rc; else if (more.rm === 'thatch') roofC = THATCH; else if (more.rm === 'slate') roofC = SLATE; else if (more.rm === 'metal') roofC = METAL;
  if (wet) [wall, roofC, walling, roofing] = [hex('#c9c6bd'), hex('#8e8c86'), null, null];
  // No two next to each other of quite the same paint or clay.
  const tone = 0.94 + 0.12 * hash(seed * 11.3), warm = 1 + 0.03 * (hash(seed * 17.9) - 0.5);
  wall = [wall[0] * tone * warm, wall[1] * tone, wall[2] * tone / warm];
  // Shops, where the region's streets are full of them, each front in its own paint.
  const shop = use === 'shop' || use === 'cafe' || (!use && !blind && !big && !farm && !wet && h.town && h.street && h.gap < 9 && hash(seed * 23.1) < R.shops);
  if (shop && look.shops && !more.fc && hash(seed * 29.3) < 0.75) [wall, walling] = [pick(look.shops, seed * 31.7), 'plaster'];
  // Its roof: pitched or flat, and how high: at its region's pitch; a
  // thatched one steep, a barn's big.
  let shape = more.poly && !PITCHED.has(roof) ? 'poly' : wet ? 'flat' : roof === 'pyramidal' ? 'pyramid' : roof === 'mansard' || roof === 'half_hipped' || roof === 'hipped'
    ? roof
    : PITCHED.has(roof) ? 'gabled' : roof === 'skillion' ? 'skillion' : 'flat';
  // An old one drawn by its outline, or in a hill land flats, of whose roof the map says nothing: as its region has them, all round.
  const crown = shape === 'poly' && (old || (flats && R.hill)) && h.guess ? pick(R.shapes, kin * 1.7) : 'flat';
  if (crown !== 'flat') shape = 'round';
  const pitched = !['flat', 'poly', 'skillion', 'round'].includes(shape), tan = Math.tan((R.pitch * Math.PI) / 180);
  let rh = pitched ? Math.min(more.rh || 9, wid * (more.rm === 'thatch' ? 0.62 : farm ? Math.min(0.5, tan / 2 + 0.08) : tan / 2), farm ? 9 : 6.5) : 0;
  if (shape === 'mansard') rh = 3.4;
  if (shape === 'skillion') rh = Math.min(2.2, wid * 0.16);
  if (shape === 'round') rh = crown === 'mansard' ? 2.6 : 5 * tan;
  let wh = ht || 6;
  if (more.h && (pitched || crown === 'mansard')) wh = Math.max(2.6, wh - rh); // a measured height is to the ridge
  if (farm && !more.h) wh = Math.min(wh, 4);
  // In a row all as high; else each a little of its own.
  if (!more.h && !farm && !blind) wh += (hash((R.alike ? kin : seed) * 37.7) - 0.4) * 0.5;
  const zt = zf + wh, half = wid / 2, L = len / 2;
  // Rough stone and boards are of houses of up to three floors; a taller one is rendered, or of dressed stone, as smooth.
  if (wh > TALL + 0.6 && (walling === 'stone' || (walling === 'wood' && !more.fm))) walling = 'plaster';
  let of = made(walling);
  const roofOf = made(roofing), floors = Math.max(1, Math.min(more.f || 99, Math.round((wh - 0.3) / STOREY)));
  // Its outline, anticlockwise, and which of its sides stand against another house.
  let ring = [[-L, -half], [L, -half], [L, half], [-L, half]].map(([u, v]) => at2(u, v)), party = h.party || [];
  if (shape === 'poly' || shape === 'round') {
    ring = more.poly.map(([px, py]) => [px + (h.dx || 0), py + (h.dy || 0)]);
    if (area(ring) < 0) ring.reverse();
    party = [];
  }
  const sides = ring.map((a, i) => new Side(a, ring[(i + 1) % ring.length], !!party[i]));
  const facing = sides.map(s => (h.street ? s.n[0] * h.street[0] + s.n[1] * h.street[1] : 0)), front = facing.indexOf(Math.max(...facing));
  // In a row with its ridge square to the street: the front its region has before the end of its roof, which behind a cornice is cut back.
  const gable = R.gables && glazed && !big && !blind && shape === 'gabled' && front % 2 && facing[front] > 0.7 && (party[0] || party[2]) ? pick(R.gables, seed * 5.9) : null;
  if (gable === 'cornice') shape = 'half_hipped';
  // The walls: from the ground up, at a whole house in the shade of its eaves. Where the region has them, the
  // upper floors of half its houses of up to three of wood over the render below; the gables too.
  const upper = look.upper && h.near < (ctx.detail ? 2.5 : 1) * ctx.glass && !wet && !blind && shape !== 'poly' && wh > 5 && wh <= TALL + 0.6 && hash(kin * 9.1) < R.uppers,
    zu = upper ? zf + STOREY : zt;
  const below = wall, belowOf = of, eaves = pitched && !wet && (ctx.detail > 0 || whole) ? (farm ? Math.min(R.eaves, 0.5) : R.eaves) : 0, shade = whole && eaves > 0.15 ? 0.72 : 1;
  // Far from the route, and at the low detail, each wall in one.
  for (const s of sides) if (whole || (glazed && ctx.detail)) P.rise(s.a, s.b, z0, zu, below, belowOf, upper ? 1 : shade); else P.wall(s.a, s.b, z0, zu, below, belowOf);
  if (upper) {
    [wall, of] = [pick(look.upper, seed * 3.7), made('wood')];
    for (const s of sides) P.rise(s.a, s.b, zu, zt, wall, of, shade, 0.92);
  }
  const trim = look.trim ? pick(look.trim, kin * 7.7) : roofC.map(c => c * 0.8), th = !pitched ? 0.12 : more.rm === 'thatch' ? 0.36 : roofing === 'iron' || roofing === null
    ? 0.08 : R.thick;
  const O = { P, F, at, sides, L, half, zt, rh, e: eaves, g: [3, 1].map(i => (party[i] || (gable && front === i) ? 0 : Math.min(eaves, R.barge))), th, roofC, roofOf, wall, of,
    trim, ang, whole, seed, kin, look, R, h, party, old, crown, fine: h.near < ctx.fine };
  const lies = ROOFS[shape](O, ring);
  if (gable) before(O, sides[front], GABLES[gable], gable);
  if (kind === 'greenhouse') { ridges(P, at, len, wid, zt, roofC); return; }
  if (!F) return;
  // The foot under its walls, a hand out of them, darker, of stone or render; on a slope as high as the ground falls.
  if (whole && look.plinth && !blind && !wet) {
    const c = pick(look.plinth, kin * 5.1), up = (R.foot - 0.3) * (0.7 + 0.6 * hash(kin * 6.1)), o = 0.045;
    sides.forEach((s, i) => {
      if (s.party) return;
      // Where the ground lies a floor lower all along a side, that has a floor more, and its foot down there.
      const lies = Math.max(...[0, 0.5, 1].map(t => rise(...s.at(s.w * t, 0.3, 0)))), zp = Math.min(zf + up, zf - lies > 2 ? lies + 0.3 + up : Infinity);
      const l = s.w + o, [a, b] = [s.at(-o, o, 0), s.at(l, o, 0)];
      // A tall one, down a slope, is masonry, not its paint.
      const tall = zp - z0 > 1.8, stone = tall ? blend(c, MASONRY, 0.65) : c;
      P.rise(a, b, z0, zp, stone, made(R.footOf || (tall ? 'stone' : '')), 1, 0.6);
      P.face([[a[0], a[1], zp], [b[0], b[1], zp], s.at(s.w, 0, zp + o), s.at(0, 0, zp + o)], stone, [s.n[0], s.n[1], 1], 0);
    });
  }
  const garage = kind === 'garage' || kind === 'garages' || kind === 'carport';
  const D = { ...O, ctx, zf, floors, storey: Math.min(3.5, (zt - zf) / floors), rise, below, belowOf, seed, street: h.street, gap: h.gap ?? 5, kind, holes: new Map() };
  // What a wall is of at height z, for the depth of its windows.
  D.wallAt = z => (z >= zu - 0.2 ? wall : below);
  if (wet) { works(D, facing[front] > 0.3 ? front : 0); return; }
  // Half-timbering on the upper floors of most houses, under the windows.
  if (look.timber && !blind && !big && !farm && floors > 1 && hash(seed * 8.3) < 0.65) for (const s of sides) if (!s.party) timber(F, s, zf + STOREY, zt, floors - 1,
    pick(look.timber, seed));
  sides.forEach((s, i) => {
    if (s.w < 1.5 || s.party || h.hidden?.(s)) return;
    const isFront = i === front && facing[i] > 0.3, turn = hash(seed + i * 7.7);
    if (garage) { if (isFront) for (let k = 0, n = Math.max(1, Math.floor(s.w / 2.9)); k < n; k++) put(D, s, ((k + 0.5) * s.w) / n, zf - 0.2, Math.min(s.w - 0.5, 2.4), 2.15,
      { what: 'garage', leaf: hex('#c9c6bd'), deep: 0.12, frame: hex('#d9d6cf') }); return; }
    if (blind) { if (isFront && s.w > 2 && !['roof', 'silo', 'storage_tank'].includes(kind)) put(D, s, s.w * (0.3 + 0.4 * turn), zf - 0.2, 0.95, 2,
      { what: 'boarded', leaf: pick(look.doors, seed), deep: 0.08 }); return; }
    if (farm) return barn(D, s, isFront, turn);
    if (whole || zf - z0 > 2 * STOREY) cellar(D, s);
    if (big) return hall(D, s, isFront, turn);
    if (flats) return block(D, s, isFront, turn);
    // An old block has its shops all along the street, and round its corner.
    const along = old && more.poly && facing[i] > 0.6;
    if (shop && (isFront || (along && s.w > 3))) return shopFront(D, s, use || (hash(seed * 41) < 0.25 ? 'cafe' : 'shop'), i);
    home(D, s, isFront ? 'front' : along ? 'along' : facing[i] < -0.7 || (shape !== 'gabled' && facing[i] < 0.3) ? 'back' : 'side', i);
  });
  if (whole && !blind && !farm && !big) dressed(D, { facing, eaves: pitched && !gable,
    courses: !flats && !upper && !look.timber && made(walling) === made('brick') && hash(kin * 31.3) < R.courses });
  // Before a shop or a café a bigger square.
  if ((!blind || garage) && !farm && facing[front] > 0.9 && !D.garden) yard(D, sides[front], shop ? 11 : 6);
  // An old block's ledge over its ground floor, along the street.
  const zl = zf + D.storey - 0.1;
  if (old && whole && floors > 3) sides.forEach((s, i) => {
    if (facing[i] > 0.6 && !s.party && s.w > 3) F.plank(s.at(0, 0.05, zl), s.at(s.w, 0.05, zl), 0.16, 0.2, trim, undefined, { of: 'stone', small: false });
  });
  // On the roof: chimneys, dormers, windows in it, solar panels; up the gables a window.
  if (lies && !blind && !farm && !wet) onRoof(D, lies, big, flats);
}

// A little one: an opening put in side s, its middle s m along, from z up:
// where the ground leaves it free and no other house stands before it.
function put(D, side, s, z, w, h, o) {
  const [x, y] = side.at(s, 0.3, 0), floor = o.what && ['door', 'boarded', 'garage', 'barn', 'shop', 'glazed', 'roller'].includes(o.what);
  if (D.rise(x, y) > z + (floor ? 0.45 : -0.12) || D.h.covered?.(...side.at(s, 0.7, 0))) return false;
  const [px, py] = side.at(s, 0, 0), { look, R } = D, round_ = (o.band ?? R.band) + 0.03;
  if (D.holes) (D.holes.get(side) || D.holes.set(side, []).get(side)).push([s - w / 2 - round_, s + w / 2 + round_, z - 0.1, z + h + round_]);
  D.F.open(px, py, z, side.u, w, h, { frame: pick(look.frame, D.seed * 2.3), wall: D.wallAt(z + h / 2), round: pick(R.round, (R.alike ? D.kin : D.seed) * 4.7), band: R.band,
    deep: R.deep, seed: hash(s * 3.1 + z * 7.7 + D.seed), ...o });
  return true;
}

// What lies on its walls round what is put in them: courses of pale stone in the brick between its windows, and under the eaves along the street a
// board with a moulding, as its region has them (looks.js's courses and frieze). On a shop's floor its front takes their place.
const COURSE = 0.12;
function dressed(D, { facing, eaves, courses }) {
  const { F, R, look, sides, zf, zt, floors, storey, kin, trim } = D;
  sides.forEach((s, i) => {
    if (s.party || s.w < 2 || facing[i] < -0.3 || D.h.hidden?.(s)) return;
    if (eaves && i % 2 === 0 && facing[i] > 0.6 && hash(kin * 33.7) < R.frieze) F.plank(s.at(0, 0.05, zt - 0.2), s.at(s.w, 0.05, zt - 0.2), 0.16, 0.36, trim, undefined,
      { of: 'cornice', small: false });
    const holes = D.holes.get(s) || [];
    if (courses) for (let f = holes.some(([, , , top]) => top < zf + storey) && !D.shops?.has(s) ? 0 : 1; f < floors; f++) for (const up of [0.62, 1.3, 2.1]) {
      const z = zf + f * storey + up;
      if (z + COURSE > zt - 0.4) break;
      let from = 0;
      for (const [a, b] of [...holes.filter(([, , low, top]) => low < z + COURSE && top > z).sort((p, q) => p[0] - q[0]), [s.w, s.w]]) {
        if (a - from > 0.12) F.plank(s.at(from, 0, z + COURSE / 2), s.at(a, 0, z + COURSE / 2), 0.05, COURSE, look.courses, undefined, { of: 'stone', small: true });
        from = Math.max(from, b);
      }
    }
  });
}

// ---------- roofs ----------

// Each draws a roof on a house's walls, and gives how it lies, for what stands
// on it: {z(v): how high at v m across, side: its slopes, v0, v1: from where to where across, u: how far to each end}; null: flat.
const ROOFS = {
  gabled(o) {
    const { P, at, L, half, zt, rh, wall, of } = o;
    slopes(o, 0);
    for (const s of [-1, 1]) P.flat([at(s * L, -half * s, zt), at(s * L, half * s, zt), at(s * L, 0, zt + rh)], wall, of);
    return lying(o);
  },
  // Gables with their tops cut off by a small slope.
  half_hipped(o) {
    const { P, at, L, half, zt, rh, wall, of } = o, k = 0.52;
    slopes(o, k);
    for (const s of [-1, 1]) {
      const w = half * (1 - k), z = zt + rh * k;
      P.flat([at(s * L, -half * s, zt), at(s * L, half * s, zt), at(s * L, w * s, z), at(s * L, -w * s, z)], wall, of);
    }
    return lying(o);
  },
  hipped(o) { return hip(o, Math.max(0, o.L - o.half)); },
  pyramid(o) { return hip(o, 0); },
  // Steep below and flat above, as the French have them.
  mansard(o) {
    const { P, at, L, half, zt, roofC, roofOf, trim, whole } = o, m = 2.3, i = 0.75, z1 = zt + m, e = whole ? 0.28 : 0;
    const low = [[-L - e, -half - e], [L + e, -half - e], [L + e, half + e], [-L - e, half + e]], high = [[-L + i, -half + i], [L - i, -half + i], [L - i, half - i],
      [-L + i, half - i]];
    for (let k = 0; k < 4; k++) {
      const q = (k + 1) % 4, [a, b, c, d] = [at(...low[k], zt + 0.1), at(...low[q], zt + 0.1), at(...high[q], z1), at(...high[k], z1)];
      P.flat([a, b, c, d], roofC, roofOf);
      if (whole) P.flat([at(...low[k], zt - 0.16), at(...low[q], zt - 0.16), b, a], trim, 0);
    }
    if (whole) P.face(low.map(p => at(...p, zt - 0.16)).reverse(), trim, [0, 0, -1], 0, 0.6);
    hip({ ...o, L: L - i, half: half - i, zt: z1, rh: o.rh - m, e: 0.12, g: [0.12, 0.12], F: null }, Math.max(0, L - half));
    return { z: () => z1, side: [-1, 1], v: half - 0.35, u: L - 1.2, steep: true, zw: zt + 0.55 };
  },
  skillion(o) {
    const { P, at, L, half, zt, rh, roofC, roofOf, wall, of, th, trim, whole } = o, e = whole ? 0.35 : 0, z = v => zt + rh * (v + half) / (2 * half);
    const c = [[-L - e, -half - e], [L + e, -half - e], [L + e, half + e], [-L - e, half + e]];
    P.flat(c.map(([u, v]) => at(u, v, z(v) + th)), roofC, roofOf);
    if (whole) for (let k = 0; k < 4; k++) { const [a, b] = [c[k], c[(k + 1) % 4]];
      P.flat([at(...a, z(a[1])), at(...b, z(b[1])), at(...b, z(b[1]) + th), at(...a, z(a[1]) + th)], trim, 0); }
    if (whole) P.face(c.map(([u, v]) => at(u, v, z(v))).reverse(), trim, [0, 0, -1], 0, 0.6);
    for (const s of [-1, 1]) P.flat(s > 0 ? [at(L, -half, zt), at(L, half, zt), at(L, half, zt + rh)] : [at(-L, half, zt), at(-L, -half, zt), at(-L, half, zt + rh)], wall, of);
    P.flat([at(L, half, zt), at(-L, half, zt), at(-L, half, zt + rh), at(L, half, zt + rh)], wall, of);
    return null;
  },
  // All round an outline: up from its edge at its region's pitch, or steep and flat above; flat where the outline is too narrow for that.
  round(o, ring) {
    const { P, F, zt, rh, roofC, roofOf, whole, fine, crown, h, R, kin } = o, steep = crown === 'mansard', most = steep ? 1.1 : 5, edge = plainer(ring);
    let m = most, top = null;
    while (!top && m > 0.5) if (!(top = inset(edge, m))) m *= 0.6;
    if (!top) return level(o, ring);
    const z1 = zt + (steep ? rh : (rh * m) / most), lid = (r, z, c) => { for (const t of earcut(r)) P.face(t.map(i => [...r[i], z]), c, [0, 0, 1]); };
    lid(ring, zt, roofC);
    lid(top, z1, roofC.map(v => v * 0.8 + 30));
    edge.forEach((a, i) => { const j = (i + 1) % edge.length; P.flat([[...a, zt], [...edge[j], zt], [...top[j], z1], [...top[i], z1]], roofC, roofOf); });
    if (!F) return null;
    edge.forEach((a, i) => {
      const s = new Side(a, edge[(i + 1) % edge.length]);
      if (s.w < 1.5 || !h.street || s.n[0] * h.street[0] + s.n[1] * h.street[1] < 0.3) return;
      if (whole) F.plank(s.at(-0.1, 0.12, zt - 0.14), s.at(s.w + 0.1, 0.12, zt - 0.14), 0.34, 0.44, pick(o.look.trim || [o.wall], kin * 3.3),
        undefined, { of: 'cornice', small: false });
      // A window in it over every other one below.
      const n = steep && fine && hash(kin * 2.3) < R.dormers ? Math.floor((s.w - 1) / (1.3 * R.bay)) : 0;
      for (let k = 0; k < n; k++) dormer(o, s, ((k + 0.5) * s.w) / n, -0.12, zt + 0.3, 1.2);
    });
    stacks(o, z1);
    return null;
  },
  flat: level, poly: level,
};
// An outline without its small steps: a corner less than STEP m off the line between those beside it is left out.
const STEP = 0.7;
export function plainer(ring) {
  const r = [...ring], off = i => {
    const [a, b, c] = [r.at(i - 1), r[i], r[(i + 1) % r.length]], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    return l < 0.1 ? 0 : Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l;
  };
  while (r.length > 4) {
    let least = 0;
    for (let i = 1; i < r.length; i++) if (off(i) < off(least)) least = i;
    if (off(least) >= STEP) break;
    r.splice(least, 1);
  }
  return r;
}
// An outline (anticlockwise) m m further in, corner by corner; null where it is too narrow for that.
export function inset(ring, m) {
  const n = ring.length, along = ring.map((a, i) => { const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
  const out = ring.map(([x, y], i) => {
    const [ax, ay] = along.at(i - 1), [bx, by] = along[i], k = m / Math.max(0.25, 1 + ax * bx + ay * by);
    return [x - (ay + by) * k, y + (ax + bx) * k];
  });
  const goesOn = out.every((a, i) => { const b = out[(i + 1) % n]; return (b[0] - a[0]) * along[i][0] + (b[1] - a[1]) * along[i][1] > 0.1; });
  // No nearer to any side than that, or two arms of it lie over each other.
  const clear = goesOn && out.every(([x, y]) => ring.every((a, i) => {
    const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.max(0, Math.min(l, (x - a[0]) * along[i][0] + (y - a[1]) * along[i][1]));
    return Math.hypot(x - a[0] - along[i][0] * t, y - a[1] - along[i][1] * t) > m * 0.9;
  }));
  return clear ? out : null;
}
// A dormer: its front and cheeks, a lid of lead; its middle s m along a side, o m out of it, from height z.
function dormer({ F, R, trim, look, seed, wall }, side, s, o, z, deep) {
  const w = 1.35, hi = 1.45, [x, y] = side.at(s, o - deep / 2, 0), [lx, ly] = side.at(s, o - deep / 2 + 0.12, 0), [wx, wy] = side.at(s, o, 0);
  F.box(x, y, z, w, deep, hi, side.turn, R.dormer ? hex(R.dormer) : trim, undefined, { small: false, seed: seed + s });
  F.box(lx, ly, z + hi, w + 0.3, deep + 0.25, 0.12, side.turn, ZINC, ZINC, { small: false, of: 'metal' });
  F.open(wx, wy, z + 0.3, side.u, w - 0.36, hi - 0.45, { what: pick(R.panes, seed * 1.9), frame: pick(look.frame, seed * 2.3), wall: trim || wall, deep: 0.06,
    seed: hash(seed + z + s) });
}
// The chimneys of an old block, over the walls it shares with the next: a long stack with a row of pots at two of its sides that are on no street.
function stacks({ F, R, h, sides, kin, fine }, z) {
  if (!F || !fine || hash(kin * 4.1) >= R.chimneys) return;
  const away = s => (h.street ? s.n[0] * h.street[0] + s.n[1] * h.street[1] : 0), c = R.chimney === 'brick' ? pick(BRICK, kin * 9) : hex(R.chimney);
  for (const s of sides.filter(s => s.w > 6 && away(s) < 0.3).sort((a, b) => b.w - a.w).slice(0, 2)) {
    const [x, y] = s.at(s.w * (0.35 + 0.3 * hash(s.w)), -0.9, 0), n = 3 + Math.floor(2.9 * hash(s.w * 3)), l = 0.55 * n + 0.3;
    F.box(x, y, z - 1.5, l, 0.7, 2.7, s.turn, c, DARK, { of: R.chimney === 'brick' ? 'brick' : 'stone', small: false });
    for (let k = 0; k < n; k++) F.cyl(x + s.u[0] * 0.55 * (k - (n - 1) / 2), y + s.u[1] * 0.55 * (k - (n - 1) / 2), z + 1.2, z + 1.65, 0.13, 0.1, 8, hex('#a5654a'));
  }
}
// A front that stands up before the end of a roof, by its half: from its edge to its middle how far from that (1: all of it) and how high
// over the eaves (1: the ridge), nowhere lower than the roof behind it.
export const GABLES = {
  cornice: [[1, 0.6], [0, 0.6]], spout: [[1, 0.12], [0.16, 1.02], [0.16, 1.18], [0, 1.18]],
  neck: [[1, 0.16], [0.72, 0.38], [0.5, 0.68], [0.5, 1.08], [0, 1.24]], bell: [[1, 0.16], [0.8, 0.32], [0.62, 0.58], [0.46, 0.92], [0.22, 1.1], [0, 1.14]],
  step: [[1, 0.32], [0.75, 0.32], [0.75, 0.6], [0.5, 0.6], [0.5, 0.88], [0.25, 0.88], [0.25, 1.16], [0, 1.16]],
};
function before({ P, F, zt, rh, wall, of, trim, whole }, s, half, name) {
  const up = [...half, ...half.slice(0, -1).map(([v, z]) => [-v, z]).reverse()].map(([v, z]) => [((1 - v) * s.w) / 2, zt + z * rh]), D = 0.3;
  for (let i = 1; i < up.length; i++) {
    const [[s0, z0], [s1, z1]] = [up[i - 1], up[i]];
    P.flat([s.at(s0, 0, z0), s.at(s1, 0, z1), s.at(s1, -D, z1), s.at(s0, -D, z0)], trim);
    if (s1 === s0) continue;
    P.flat([s.at(s0, 0, zt), s.at(s1, 0, zt), s.at(s1, 0, z1), s.at(s0, 0, z0)], wall, of);
    if (whole) P.flat([s.at(s1, -D, zt), s.at(s0, -D, zt), s.at(s0, -D, z0), s.at(s1, -D, z1)], wall, of);
  }
  if (!F) return;
  const top = Math.max(...up.map(p => p[1]));
  if (name === 'cornice') F.plank(s.at(0, 0.12, top - 0.25), s.at(s.w, 0.12, top - 0.25), 0.3, 0.5, trim, undefined, { of: 'cornice', small: false });
  // The beam by which its goods, and now its furniture, go up.
  if (whole) F.beam(s.at(s.w / 2, -0.1, top - 0.75), s.at(s.w / 2, 0.85, top - 0.75), 0.075, trim);
}
// A flat roof behind a low wall with a stone on it; over the street a cornice where the region has them.
function level(o, ring) {
  const { P, F, zt, roofC, wall, of, sides, R, h, whole } = o, c = roofC.map(v => v * 0.6 + 66), up = h.wet ? 0 : R.parapet;
  const lid = z => { for (const t of earcut(ring)) P.face(t.map(i => [...ring[i], z]), c, [0, 0, 1]); };
  if (o.old && ring.length > 4) stacks(o, zt + 0.4);
  if (!whole || !up) { lid(zt); return null; }
  lid(zt - 0.02);
  for (const s of sides) {
    P.rise(s.a, s.b, zt, zt + up, wall, of, 1, 1);
    const [a, b] = [s.at(0, -0.22, zt), s.at(s.w, -0.22, zt)];
    P.wall(b, a, zt, zt + up, wall.map(v => v * 0.9), of);
    if (F) F.plank(s.at(-0.05, -0.1, zt + up + 0.03), s.at(s.w + 0.05, -0.1, zt + up + 0.03), 0.34, 0.07, pick(o.look.plinth || [CONCRETE], o.kin), undefined, { small: false });
    if (F && R.cornice && h.street && s.n[0] * h.street[0] + s.n[1] * h.street[1] > 0.3) {
      F.plank(s.at(-0.1, 0.12, zt + up - 0.28), s.at(s.w + 0.1, 0.12, zt + up - 0.28), 0.3, 0.5, pick(o.look.trim || [wall], o.seed * 3.3), undefined,
        { of: 'cornice', small: false });
    }
  }
  return null;
}
// How a roof with its ridge along the length lies.
const lying = o => ({ z: v => o.zt + o.rh * (1 - Math.abs(v) / o.half) + o.lift, side: [-1, 1], v: o.half, u: o.L, slope: Math.atan2(o.rh, o.half) });

// The two slopes of a roof from its eaves to its ridge, as thick as they are,
// with the boards along their ends; cut: how far up its ends are cut off by a slope of their own.
function slopes(o, cut) {
  const { P, F, at, L, half, zt, rh, e, g: [g0, g1], th, roofC, roofOf, trim, whole, R } = o;
  const k = rh / Math.max(0.1, half), t = whole ? th * Math.hypot(1, k) : 0, z = v => zt + rh - Math.abs(v) * k, U = [-L - g0, L + g1], c = cut ? half * (1 - cut) : 0,
    back = cut ? Math.min(L * 0.8, c * 0.75) : 0;
  o.lift = t;
  for (const s of [-1, 1]) {
    const V = s * (half + e), ends = s > 0 ? [U[1], U[0]] : U, inn = ends.map(u => u - Math.sign(u) * back);
    const pts = cut ? [at(ends[0], V, z(V) + t), at(ends[1], V, z(V) + t), at(ends[1], s * c, z(c) + t), at(inn[1], 0, z(0) + t), at(inn[0], 0, z(0) + t),
      at(ends[0], s * c, z(c) + t)]
      : [at(ends[0], V, z(V) + t), at(ends[1], V, z(V) + t), at(ends[1], 0, z(0) + t), at(ends[0], 0, z(0) + t)];
    P.flat(pts, roofC, roofOf);
    if (!whole) continue;
    // Its edge along the eaves, and what one sees of it from below.
    P.flat([at(ends[0], V, z(V)), at(ends[1], V, z(V)), at(ends[1], V, z(V) + t), at(ends[0], V, z(V) + t)], trim, 0);
    if (e > 0.05) P.flat([at(ends[1], V, z(V)), at(ends[0], V, z(V)), at(ends[0], s * half, z(half)), at(ends[1], s * half, z(half))], R.under ? hex(R.under) : trim, 0, 0.62);
    // Its ends, up the gables.
    for (const [q, u, over] of [[1, U[1], g1], [-1, U[0], g0]]) {
      const d = 0.12, m = cut ? s * c : 0, a = at(u, V, z(V) - d), b = at(u, m, z(m) - d), a1 = at(u, V, z(V) + t), b1 = at(u, m, z(m) + t);
      if (over <= 0) continue;
      P.flat(q * s > 0 ? [a, b, b1, a1] : [b, a, a1, b1], trim, 0);
      const w = u - q * over, under = [at(u, V, z(V) - 0.01), at(u, m, z(m) - 0.01), at(w, m, z(m) - 0.01), at(w, V, z(V) - 0.01)];
      P.flat(q * s > 0 ? under.reverse() : under, R.under ? hex(R.under) : trim, 0, 0.6);
    }
    if (F) gutter(o, at(ends[0], V + s * 0.05, z(V) + 0.02), at(ends[1], V + s * 0.05, z(V) + 0.02), s);
  }
  if (cut) for (const s of [-1, 1]) {
    const u = s > 0 ? U[1] : U[0];
    P.flat([at(u, -s * c, z(c) + t), at(u, s * c, z(c) + t), at(u - s * back, 0, z(0) + t)], roofC, roofOf);
    if (whole) P.flat([at(u, -s * c, z(c) - 0.1), at(u, s * c, z(c) - 0.1), at(u, s * c, z(c) + t), at(u, -s * c, z(c) + t)], trim, 0);
  }
  if (whole && F) F.pipe(at(U[0] + back, 0, z(0) + t - 0.03), at(U[1] - back, 0, z(0) + t - 0.03), 0.09, roofC.map(v => v * 0.92), { small: false });
}

// A roof of four slopes to a ridge r m to each side of its middle.
function hip(o, r) {
  const { P, F, at, L, half, zt, rh, e, th, roofC, roofOf, trim, whole, R } = o, k = rh / Math.max(0.1, half), t = whole ? th * Math.hypot(1, k) : 0, ze = zt - e * k;
  const c = [[-L - e, -half - e], [L + e, -half - e], [L + e, half + e], [-L - e, half + e]], ridge = [at(r, 0, zt + rh + t), at(-r, 0, zt + rh + t)],
    out = c.map(p => at(...p, ze + t));
  o.lift = t;
  P.flat(r ? [out[0], out[1], ridge[0], ridge[1]] : [out[0], out[1], ridge[0]], roofC, roofOf);
  P.flat([out[1], out[2], ridge[0]], roofC, roofOf);
  P.flat(r ? [out[2], out[3], ridge[1], ridge[0]] : [out[2], out[3], ridge[0]], roofC, roofOf);
  P.flat([out[3], out[0], ridge[1]], roofC, roofOf);
  if (whole) {
    for (let i = 0; i < 4; i++) P.flat([at(...c[i], ze), at(...c[(i + 1) % 4], ze), out[(i + 1) % 4], out[i]], trim, 0);
    if (e > 0.05) P.face(c.map(p => at(...p, ze)).reverse(), R.under ? hex(R.under) : trim, [0, 0, -1], 0, 0.62);
    if (F) {
      const cap = roofC.map(v => v * 0.92);
      if (r > 0.3) F.pipe(ridge[1], ridge[0], 0.09, cap, { small: false });
      for (const [i, q] of [[0, 1], [1, 0], [2, 0], [3, 1]]) F.pipe(out[i], ridge[q], 0.07, cap, { small: false });
      for (const s of [-1, 1]) gutter(o, at(-L - e, s * (half + e + 0.05), ze + 0.02), at(L + e, s * (half + e + 0.05), ze + 0.02), s);
    }
  }
  return { ...lying(o), u: Math.max(0.5, r) };
}

// A gutter along the eaves from a to b, and a pipe down the wall at one end of it.
function gutter({ F, at, L, half, look, h, kin, e, zt }, a, b, s) {
  if (!look.gutter) return;
  const c = pick(look.gutter, kin * 3.9), u = (hash(kin * 7.9) < 0.5 ? -1 : 1) * (L - 0.18), top = at(u, s * (half + 0.07), zt - 0.12);
  const lay = (a, b, r) => F.beam(a, b, r, c, { of: 'metal', small: true }); // square: so thin nobody sees it
  lay(a, b, 0.06);
  lay([top[0], top[1], h.z0], top, 0.037);
  if (e > 0.15) lay(top, at(u, s * (half + e), a[2]), 0.033);
}

// What stands on a roof (roofs' `lies`), or up its gables.
function onRoof(D, lies, big, flats) {
  const { F, at, L, half, zt, rh, wall, of, look, R, seed, kin, h, ctx, party, roofC, trim, ang, whole, P } = D, ca = Math.cos(ang), sa = Math.sin(ang);
  const side = h.street ? (-sa * h.street[0] + ca * h.street[1] >= 0 ? 1 : -1) : hash(seed) < 0.5 ? 1 : -1, fine = h.near < ctx.fine;
  const frame = pick(look.frame, seed * 2.3), window = (s, z, w, hi, o) => { const [x, y] = s.at(s.w / 2, 0, 0);
    F.open(x, y, z, s.u, w, hi, { what: pick(R.panes, seed * 1.9), frame, wall, deep: 0.08, seed: hash(seed + z), ...o }); };
  // A window or two in the loft, up the gables.
  if (!lies.steep && rh > 2.5 && !big && lies.u >= L - 0.01) for (const i of [1, 3]) {
    const s = D.sides[i], [x, y] = s.at(s.w / 2, 0.6, 0);
    if (party[i] || h.covered?.(x, y) || h.hidden?.(s)) continue;
    const w = Math.min(1, half * 0.24), z = zt + rh * 0.16;
    if (rh > 3.6 && half > 4) for (const q of [-1, 1]) { const [px, py] = s.at(s.w / 2 + q * w * 0.85, 0, 0);
      F.open(px, py, z, s.u, w, Math.min(1.3, rh * 0.32), { what: pick(R.panes, seed * 1.9), frame, wall, deep: 0.08, seed: hash(seed + q), round: pick(R.round, kin * 4.7),
        band: R.band }); }
    else window(s, z, w, Math.min(1.2, rh * 0.34));
  }
  if (!fine) return;
  const dorm = (u, z, d) => {
    const v = side * (lies.v - d), [a, b] = [at(u - side, v, 0), at(u + side, v, 0)];
    dormer(D, new Side(b, a), 1, 0, z, Math.min(half - 0.4, 2.6));
  };
  if (lies.steep) { const n = Math.max(1, Math.floor((2 * lies.u) / 2.7)); for (let k = 0; k < n; k++) dorm(-lies.u + ((k + 0.5) * 2 * lies.u) / n, lies.zw, 0.02); return; }
  const many = !big && !flats && rh > 2.3 && hash((R.alike ? kin : seed) * 2.3) < R.dormers ? Math.max(1, Math.min(3, Math.floor((2 * lies.u) / 4.2))) : 0;
  for (let k = 0; k < many; k++) { const v = lies.v - 1.1; dorm(-lies.u + ((k + 0.5) * 2 * lies.u) / many, lies.z(v) - 0.1, 1.1); }
  // Chimneys: in a row at its ends, over the wall it shares.
  const slope = lies.slope, on = (u, v, up = 0.05) => at(u, v, lies.z(v) + up);
  if (hash(seed * 4.1) < R.chimneys) {
    const ends = party[1] || party[3], u = (ends ? (party[1] ? 1 : -1) * 0.86 : (hash(seed * 5.3) - 0.5) * 1.2) * lies.u, v = -side * Math.min(half * 0.35, 0.7),
      [cx, cy] = at(u, v, 0), z = lies.z(v) - 0.5, up = zt + rh + 0.75 - z;
    const c = R.chimney === 'brick' ? pick(BRICK, kin * 9) : hex(R.chimney), l = ends ? 0.5 : 0.62;
    F.box(cx, cy, z, l, 0.8, up, ang, c, DARK, { of: R.chimney === 'brick' ? 'brick' : 'stone', small: false });
    F.box(cx, cy, z + up, l + 0.12, 0.92, 0.09, ang, CONCRETE, CONCRETE, { small: false });
    for (const q of hash(seed * 6.3) < 0.6 ? [-0.2, 0.2] : [0]) { const [px, py] = at(u, v + q, 0); F.cyl(px, py, z + up + 0.09, z + up + 0.42, 0.12, 0.09, 8, hex('#a5654a')); }
  }
  if (!whole) return;
  // A window in the roof, and solar panels on the slope that faces south.
  const lie = (u, v, l, w, colours, t = 0.09) => {
    const s = Math.sign(v), run = l * Math.cos(slope) / 2;
    F.plank(on(u, v + s * run), on(u, v - s * run), w, t, colours[0], colours[1], { of: 'glass', small: false });
  };
  if (!many && rh > 2 && hash(seed * 12.7) < R.skylights) lie((hash(seed * 13.1) - 0.5) * lies.u, side * half * 0.52, 1.15, 0.85, [DARK, hex('#4b5a66')]);
  const s = ca >= 0 ? -1 : 1, south = Math.abs(ca);
  if (south > 0.35 && hash(seed * 6.7) < R.solar) {
    const n = Math.max(1, Math.floor((2 * lies.u - 1) / 1.08)), m = Math.min(n, 3 + Math.floor(hash(seed * 14.3) * 5)), rows = half > 4 ? 2 : 1;
    if (!(many && s === side)) for (let q = 0; q < rows; q++) for (let k = 0; k < m; k++) lie((k - (m - 1) / 2) * 1.05, s * (half * 0.36 + q * 1.72 * Math.cos(slope)), 1.68,
      1.02, SOLAR, 0.1);
  }
}

// ---------- fronts ----------

// How far from another street or its own fence a thing may stand out of side s: whether o m out at s m along is free.
const roomy = (D, side, o, s = side.w / 2) => clear(D, side, o, s) && (side.n[0] * (D.street?.[0] || 0) + side.n[1] * (D.street?.[1] || 0) < 0.3 || D.gap > o + 0.5);
// And whether that is off every road, whichever side it is on.
const clear = (D, side, o, s) => !D.ctx.apart || D.ctx.apart(...side.at(s, o, 0).slice(0, 2)) > 0.2;

// Steps up to a door whose sill lies up m over the ground before it: straight out, or, where that is high or the street near, along the
// wall down from a landing. Laid in courses, each as long as all the steps over it, the lowest down into the ground under all of it.
function steps(D, side, s, w, z) {
  const { F, look, kin, rise } = D, ground = (m, o) => rise(...side.at(m, o, 0).slice(0, 2)), up = z - ground(s, 0.5), n = Math.max(1, Math.round(up / 0.17));
  if (up < 0.1 || !clear(D, side, 0.72, s)) return;
  const under = (a, b, o) => Math.min(...[a, (a + b) / 2, b].flatMap(m => [ground(m, 0.1), ground(m, o)]));
  const c = blend(pick(look.plinth || [CONCRETE], kin * 5.1), CONCRETE, 0.5), turn = side.turn, o1 = 0.72, TREAD = 0.29;
  const course = (m, o, l, d, z0, z1) => { const [x, y] = side.at(m, o, 0); F.box(x, y, z0, l, d, z1 - z0, turn, c, c, { of: 'stone', small: l * d * (z1 - z0) < 0.4 });
    D.ctx.stand?.(side.at(m - l / 2, o, 0), side.at(m + l / 2, o, 0), d / 2); };
  const rail = (a, b, za, zb) => {
    F.beam([...side.at(...a, 0).slice(0, 2), za + 0.95], [...side.at(...b, 0).slice(0, 2), zb + 0.95], 0.025, DARK);
    for (const [q, h] of [[a, za], [b, zb]]) { const [x, y] = side.at(...q, 0); F.cyl(x, y, h - 0.1, h + 0.95, 0.025, 0.025, 6, DARK); }
  };
  if (w > 2 || (up < 1.3 && roomy(D, side, o1 + TREAD * n, s))) {
    // Not out into the street.
    const free = roomy(D, side, o1 + TREAD * n, s), deep = free ? TREAD : 0.18, many = free ? n : Math.max(1, Math.min(n, Math.floor((D.gap - o1) / deep))),
      out = o1 + deep * (many - 1), foot = under(s - w / 2 - 0.25, s + w / 2 + 0.25, out) - 0.1;
    for (let k = 0; k < many; k++) course(s, (o1 + deep * k) / 2, w + 0.5, o1 + deep * k, k < many - 1 ? z - 0.17 * (k + 1) : Math.min(foot, z - 0.17 * many), z - 0.17 * k);
    if (up > 0.8 && free && w < 2) for (const e of [-1, 1]) rail([s + e * (w / 2 + 0.2), 0.15], [s + e * (w / 2 + 0.2), out - 0.1], z, z - 0.17 * (many - 1));
    return;
  }
  // Toward the longer end of the wall, till the ground is there or a road.
  const e = s > side.w / 2 ? -1 : 1, half = w / 2 + 0.3, d = clear(D, side, 1.05, s) ? 1.05 : 0.72, at = k => s + e * (half + TREAD * k);
  let last = 0;
  while (last < 26 && z - 0.17 * (last + 1) - ground(at(last + 0.5), d / 2) > 0.09 && clear(D, side, d, at(last + 1))) last++;
  for (let k = 0; k <= last; k++) {
    const far = half + TREAD * k, m = s + (e * (far - half)) / 2, foot = under(s - e * half, at(k), d) - 0.2;
    course(m, d / 2, far + half, d, k < last ? z - 0.17 * (k + 1) : Math.min(foot, z - 0.17 * (k + 1)), z - 0.17 * k);
  }
  if (last) rail([s + e * half, d - 0.05], [at(last), d - 0.05], z, z - 0.17 * last);
  rail([s - e * (half - 0.05), d - 0.05], [s + e * half, d - 0.05], z, z);
}

// Down to the ground, a door with what stands round it.
function entrance(D, side, s, room) {
  const { R, look, seed, F, ctx } = D, what = R.boarded && hash(seed * 15.1) < R.boarded ? 'boarded' : 'door',
    high = Math.min(D.storey - 0.35, hash((R.alike ? D.kin : seed) * 16.1) < R.toplight ? 2.65 : 2.15), w = Math.min(1.02, room - 0.4);
  if (!put(D, side, s, D.zf, w, high, { what, leaf: pick(look.doors, seed * 3), deep: Math.max(0.12, R.deep), frame: pick(look.frame, seed * 2.3) })) return;
  if (!D.whole) return;
  steps(D, side, s, w, D.zf);
  const out = 0.85;
  if (hash((R.alike ? D.kin : seed) * 18.1) < R.porch && roomy(D, side, out)) {
    // A lid over it, on two struts.
    const z = D.zf + high + 0.22, c = pick(look.trim || [WHITE], D.kin * 7.7);
    if (R.porchOf === 'roof') F.plank(side.at(s, -0.02, z + 0.42), side.at(s, out + 0.1, z), w + 0.9, 0.09, D.roofC, D.roofC, { small: false, of: D.roofOf ? 'stone' : 'iron' });
    else F.plank(side.at(s, 0, z), side.at(s, out, z), w + 0.7, 0.13, c, ZINC, { small: false });
    for (const e of [-1, 1]) F.beam(side.at(s + e * (w / 2 + 0.2), 0.03, z - 0.55), side.at(s + e * (w / 2 + 0.2), out - 0.2, z - 0.02), 0.03, c);
  }
  // A lamp beside it, a letter box.
  const [lx, ly] = side.at(s + w / 2 + 0.3, 0.09, 0);
  F.box(lx, ly, D.zf + 1.85, 0.12, 0.13, 0.22, side.turn, DARK, DARK, { of: 'lamp' });
}

// The home's windows and door on one side, floor by floor from floor `from`, each in its bay: role 'front', 'along' (an old block's other
// sides on the street), 'back' or 'side'. No door more than MOUNT m over
// the ground, whose steps would be a tower of their own: its door is on another side then.
const MOUNT = 3.6;
function home(D, side, role, i, from = 0) {
  const { R, look, seed, kin, zf, floors, storey, F, h, whole } = D, own = R.alike ? kin : seed, gable = role === 'side';
  const n = Math.max(1, Math.floor((side.w - 0.5) / R.bay)), step = side.w / n, [ww, wh] = R.window, w = Math.min(ww * (0.92 + 0.16 * hash(own * 19.1)), step - 0.55);
  const what = pick(R.panes, own * 1.9), shut = look.shutters && hash(seed * 1.3) < R.shuts ? pick(look.shutters, seed) : null, first = { what };
  // One narrow front holds its door and a window.
  const narrow = role === 'front' && n === 1 && side.w > 3.1, bays = narrow ? 2 : n, wide = side.w / bays;
  let doorAt = role === 'front' ? (joined(D) || narrow ? (hash(kin * 3.3 + Math.round(seed * 7) % 2) < 0.5 ? 0 : bays - 1) : bays % 2 && hash(seed) < 0.6 ? (bays - 1) / 2
    : Math.floor(hash(seed * 1.1) * bays)) : -1;
  if (from || (doorAt >= 0 && zf - D.rise(...side.at((doorAt + 0.5) * wide, 0.5, 0)) > MOUNT)) doorAt = -1;
  const few = gable ? 0.42 : 1, hangs = f => f > 0 && look.wood && !gable && hash(own * 24.1) < R.balconies && (!R.balconyOn || R.balconyOn.includes(f));
  for (let f = from; f < floors; f++) {
    const z0 = zf + f * storey, top = z0 + storey, tall = Math.min(wh * (f && f === floors - 1 && floors > 2 ? 0.85 : 1), storey - 1.05),
      z = z0 + Math.min(0.92, storey - tall - 0.5);
    if (top > D.zt + 0.3) break;
    for (let k = 0; k < bays; k++) {
      const s = (k + 0.5) * wide;
      if (f === 0 && k === doorAt) { entrance(D, side, s, wide); continue; }
      if (hash(seed * 21.7 + i * 5 + k * 3.3 + f * 1.7) > few) continue;
      // Downstairs one wide window for two bays, where the region has them.
      if (f === 0 && !gable && R.wide && k + 1 < bays && k + 1 !== doorAt && hash(own * 22.3) < 0.8) { put(D, side, s + wide / 2, z - 0.25, Math.min(R.wide, 2 * wide - 0.8),
        tall + 0.25, first); k++; continue; }
      if (f === 0 && !gable && R.wide && bays === 2) { put(D, side, s, z - 0.25, Math.min(R.wide, wide - 0.55), tall + 0.25, first); continue; }
      const lets = shut && wide > w * 2 + 0.35;
      // A door onto a balcony, where there is one.
      if (hangs(f) && (R.balconyOn || k % 2 === 0)) {
        put(D, side, s, z0 + 0.12, Math.min(1.5, w + 0.35), Math.min(2.15, storey - 0.4), { what: 'glazed', shut: lets ? shut : null });
        continue;
      }
      const is = put(D, side, s, z, w, tall, { what, shut: lets ? shut : null });
      if (is && whole && f > 0 && role === 'front' && D.ctx.blooms !== false && hash(seed * 25.3) < R.flowers) { const [x, y] = side.at(s, 0.17, 0);
        F.box(x, y, z - 0.12, w, 0.2, 0.34, side.turn, pick(BLOOMS, seed * 26.7), undefined, { of: 'flowers', small: true, seed: s }); }
    }
    if (hangs(f) && side.w > 4) balcony(D, side, z0, role !== 'back');
  }
  if (from) return;
  // Oriels: a bay window on the ground floor, in a garden deep enough.
  if (whole && role === 'front' && R.oriels && !narrow && bays > 2 && D.gap > 3.5 && hash(own * 27.1) < R.oriels) oriel(D, side, (doorAt < bays / 2 ? bays - 1 : 1) * wide,
    wide * 1.35);
  if (role === 'front') garden(D, side, doorAt < 0 ? -1 : (doorAt + 0.5) * wide);
}
// Where the land falls away under a side, the windows of the floors below, as many as it falls.
function cellar(D, side) {
  const { R, zf, storey } = D, n = Math.max(1, Math.floor((side.w - 0.5) / R.bay));
  for (let k = 0; k < n; k++) {
    const s = ((k + 0.5) * side.w) / n, drop = zf - D.rise(...side.at(s, 0.4, 0).slice(0, 2));
    if (drop > 2.4 && D.h.covered?.(...side.at(s, 0.7, 0))) continue;
    for (let down = 0; drop - down > 2.4; down += storey) if (drop - down > 3 || k % 2 === 0) {
      const z = zf - down - Math.min(drop - down - 0.6, 1.95), high = Math.min(1.3, drop - down - 1.3);
      put(D, side, s, z, Math.min(1.05, side.w / n - 0.5), high, { what: pick(R.panes, D.seed * 1.9), band: 0 });
    }
  }
}
const joined = D => D.party[0] || D.party[1] || D.party[2] || D.party[3];

// In a town the ground before a front without a garden is paved, where the street is no further than `most` m; whether it is.
const yard = ({ h, ctx, R }, side, most) => h.near < ctx.fine && h.town && R.yards && !side.party && !!ctx.yard?.((s, o) => side.at(s, o, 0).slice(0, 2), side.w, most);

// Before a house that stands back from the street, its garden: along the footway and back to its corners a hedge, a wall or a fence
// as its region has them (looks.js's garden), open at the door (s = doorAt), from which a path of slabs leads out.
export const STEEP = 0.45; // m a m: a slope steeper than that is a bank, on which no garden lies
const HEDGES = ['#4d5f2e', '#56682f', '#46572c'].map(hex);
function garden(D, side, doorAt) {
  const { F, R, look, h, seed, kin, ctx } = D, own = R.alike ? kin : seed, way = side.n[0] * (h.street?.[0] || 0) + side.n[1] * (h.street?.[1] || 0);
  if (h.near > ctx.fine || !R.garden.length || way < 0.93 || D.gap < 2.4 || D.gap > 13 || !ctx.apart) return;
  const [a, b] = [D.party[3] || side.party ? 0 : -1.1, side.w + (D.party[1] ? 0 : 1.1)], n = Math.max(2, Math.round((b - a) / 2.2)), step = (b - a) / n;
  // How far out: as near to the street as leaves room for who walks, and in town for a parked car, all along.
  let out = D.gap;
  for (let k = 0; k <= n; k++) { const [x, y] = side.at(a + k * step, 0.4, 0); out = Math.min(out, 0.4 + ctx.apart(x, y) - (h.town ? 2.7 : 0.9)); }
  if (out < 0.9) return;
  const [what, high] = R.garden[Math.floor(hash(own * 33.1) * R.garden.length)] || [];
  D.garden = true;
  if (!what && yard(D, side, 6)) return;
  const free = (s, o) => { const [x, y] = side.at(s, o, 0); return ctx.apart(x, y) > 0.5 && !h.covered?.(x, y); };
  // What lies or stands from (s0, o0) to (s1, o1), `up` m over the ground there (its middle), goes up and down with it: nothing where that is a bank.
  const over = (s, o, up) => { const [x, y] = side.at(s, o, 0); return [x, y, D.rise(x, y) + up]; };
  const lay = (s0, o0, s1, o1, up, wide, thick, col, top, opt) => F.plank(over(s0, o0, up), over(s1, o1, up), wide, thick, col, top, opt);
  const bank = (s0, o0, s1, o1) => Math.abs(over(s0, o0, 0)[2] - over(s1, o1, 0)[2]) > STEEP * Math.hypot(s1 - s0, o1 - o0);
  // The path, from the door right up to the way before it; none where a bank or a wall lies between: no slab lies by itself in a lawn.
  let end = 0.4;
  if (doorAt >= 0) while (end < D.gap + 1 && ctx.lawn?.(...side.at(doorAt, end, 0))) end += 0.2;
  const many = Math.round((end - 0.4) / 1.15), l = (end - 0.4) / many;
  const slabs = Array.from({ length: end < D.gap + 1 ? many : 0 }, (_, k) => [doorAt, 0.4 + l * k + 0.015, doorAt, 0.4 + l * (k + 1) - 0.015]);
  const whole = !slabs.some(ends => h.covered?.(...side.at(doorAt, ends[1], 0).slice(0, 2)) || bank(...ends));
  if (whole) for (const ends of slabs) lay(...ends, -0.04, 1.05, 0.2, SLAB, SLAB, { of: 'stone', small: true });
  if (!what) return;
  const c = what === 'hedge' ? pick(HEDGES, kin * 3) : what === 'wall' ? look.wall || (made(h.front) === made('brick') ? h.wall : pick(look.plinth || [CONCRETE], kin * 5.1))
    : what === 'pickets' ? WHITE
    : look.fence, brick = what === 'wall' && !look.wall && made(h.front) === made('brick');
  const piece = (...ends) => {
    const [s0, o0, s1, o1] = ends, mid = [(s0 + s1) / 2, (o0 + o1) / 2], l = Math.hypot(s1 - s0, o1 - o0);
    if (l < 0.3 || !free(...mid) || !free(s0, o0) || !free(s1, o1) || bank(...ends)) return;
    ctx.stand?.(side.at(s0, o0, 0), side.at(s1, o1, 0), what === 'hedge' ? 0.25 : 0.12);
    // A little longer than it is, so that none gapes at a bend up or down.
    const e = 0.05 / l, longer = [s0 - (s1 - s0) * e, o0 - (o1 - o0) * e, s1 + (s1 - s0) * e, o1 + (o1 - o0) * e];
    if (what === 'hedge') return lay(...longer, high / 2 - 0.1, 0.5, high + 0.2, c, undefined, { of: 'leaves', small: false, seed: s0 });
    if (what === 'wall') {
      lay(...longer, high / 2 - 0.2, 0.24, high + 0.4, c, undefined, { of: brick ? 'brick' : 'stone', small: false });
      return lay(...longer, high + 0.035, 0.34, 0.07, SLAB, SLAB, { of: 'stone' });
    }
    lay(...ends, high / 2 + 0.04, 0.045, high - 0.08, c, undefined, { of: what === 'pickets' ? 'slats' : what, small: false });
    const [px, py, pz] = over(s0, o0, -0.3);
    F.box(px, py, pz, 0.09, 0.09, high + 0.36, side.turn, c, undefined, { small: high < 1.1 });
  };
  for (let k = 0; k < n; k++) {
    const [s0, s1] = [a + k * step, a + (k + 1) * step];
    // Not before the door.
    if (doorAt < 0 || s1 < doorAt - 0.75 || s0 > doorAt + 0.75) piece(s0, out, s1, out);
    else { piece(s0, out, doorAt - 0.75, out); piece(doorAt + 0.75, out, s1, out); }
  }
  const m = Math.max(1, Math.round(out / 2.4));
  for (const s of [...(D.party[3] ? [] : [a]), b]) for (let k = 0; k < m; k++) piece(s, (out * k) / m, s, (out * (k + 1)) / m);
}

// A bay window: a box of glass on a foot, under a lid.
function oriel(D, side, s, w) {
  const { F, zf, look, seed, storey, R } = D, o = 0.75, [x, y] = side.at(s, o / 2 - 0.02, 0), g = D.rise(...side.at(s, o + 0.1, 0).slice(0, 2)),
    c = pick(look.trim || [WHITE], D.kin * 7.7), hi = Math.min(2.75, storey - 0.1);
  if (g > zf + 0.4) return;
  F.box(x, y, D.h.z0, w, o, zf + 0.62 - D.h.z0, side.turn, D.below, undefined, { of: ['brick', 'stone'].find(k => made(k) === D.belowOf) || 'paint', small: false });
  F.box(x, y, zf + 0.62, w - 0.06, o - 0.03, hi - 0.62, side.turn, c, undefined, { small: false });
  F.box(...side.at(s, o / 2 + 0.03, 0).slice(0, 2), zf + hi, w + 0.22, o + 0.18, 0.16, side.turn, c, ZINC, { small: false });
  const [px, py] = side.at(s, o - 0.035, 0);
  F.open(px, py, zf + 0.68, side.u, w - 0.25, hi - 0.85, { what: 'ribbon', frame: c, wall: c, deep: 0.05, seed: hash(seed) });
}

// A balcony along a side at height z: its floor on beams, a railing of boards or bars, flowers on it.
function balcony(D, side, z, front) {
  const { F, look, R, seed, whole } = D, out = R.railing === 'rails' ? 0.75 : 1.05, c = pick(look.wood, D.kin * 28.3), a = 0.25, b = side.w - 0.25;
  if (front && !roomy(D, side, out)) return;
  // Of iron, on a slab of stone that needs no beams; else of wood.
  const iron = R.railing === 'rails', slab = iron ? pick(look.trim || [CONCRETE], D.kin * 7.7) : c.map(v => v * 0.9);
  F.plank(side.at(a, out / 2, z + 0.02), side.at(b, out / 2, z + 0.02), out, 0.13, slab, undefined, { small: false, of: iron ? 'stone' : 'boards' });
  const rail = (p, q) => F.plank([p[0], p[1], z + 0.56], [q[0], q[1], z + 0.56], 0.06, 0.95, c, undefined, { small: false, of: R.railing });
  rail(side.at(a, out, 0), side.at(b, out, 0));
  for (const s of [a, b]) rail(side.at(s, 0, 0), side.at(s, out, 0));
  if (!whole) return;
  if (!iron) for (let s = a; s <= b + 0.01; s += Math.max(1.6, (b - a) / Math.max(1, Math.round((b - a) / 3)))) F.beam(
    side.at(s, 0, z - 0.55), side.at(s, out - 0.1, z - 0.06), 0.05, c.map(v => v * 0.85));
  if (D.ctx.blooms !== false && hash(seed * 25.3) < R.flowers + 0.2) for (let s = a + 0.8; s < b - 0.5; s += 1.7) { const [x, y] = side.at(s, out + 0.1, 0);
    F.box(x, y, z + 0.72, 1.2, 0.24, 0.42, side.turn, pick(BLOOMS, seed * 26.7), undefined, { of: 'flowers', small: true, seed: s }); }
}

// Flats: a window and a balcony by turns, on every floor.
function block(D, side, isFront, turn) {
  const { zf, floors, storey, F, R, look, seed } = D, n = Math.max(1, Math.floor((side.w - 0.4) / 3)), step = side.w / n, doorAt = isFront ? Math.floor(n / 2) : -1,
    rail = pick(look.trim || [WHITE], D.kin * 7.7);
  // Half of them have their windows in frames of pale concrete, the others the edge of each floor (Mapillary, by the station of Arnhem and in Huy).
  const framed = hash(D.kin * 35.1) < 0.5, round = framed ? { round: 'white', band: 0.09 } : { band: 0 };
  if (D.whole && !framed) for (let f = 1; f < floors; f++) F.plank(side.at(0, 0, zf + f * storey - 0.1), side.at(side.w, 0, zf + f * storey - 0.1), 0.08, 0.2, CONCRETE, undefined,
    { of: 'stone', small: true });
  for (let f = 0; f < floors; f++) for (let k = 0; k < n; k++) {
    const s = (k + 0.5) * step, z = zf + f * storey;
    if (f === 0 && k === doorAt) { put(D, side, s, zf, 1.8, 2.4, { what: 'glazed', deep: 0.3, band: 0 });
      if (D.whole) steps(D, side, s, 1.8, zf);
      if (D.whole && clear(D, side, 1.3, s)) F.plank(side.at(s, 0, zf + 2.75), side.at(s, 1.3, zf + 2.75), 2.8, 0.16, rail, ZINC, { small: false });
      continue;
    }
    const out = f > 0 && side.w > 8 && (k + (turn < 0.5 ? 0 : 1)) % 2 === 0 && roomy(D, side, 1.3);
    if (!put(D, side, s, z + (out ? 0.1 : 0.85), Math.min(out ? 2 : 1.7, step - 0.6), Math.min(out ? 2.2 : 1.45, storey - 0.65),
      { what: out ? 'glazed' : pick(R.panes, D.kin * 1.9), ...round }) || !out) continue;
    F.plank(side.at(s - step * 0.44, 0.6, z), side.at(s + step * 0.44, 0.6, z), 1.2, 0.16, CONCRETE, undefined, { small: false });
    F.plank(side.at(s - step * 0.44, 1.17, z + 0.58), side.at(s + step * 0.44, 1.17, z + 0.58), 0.05, 0.98, rail, undefined,
      { small: false, of: D.kin * 13 % 1 < 0.5 ? 'rails' : 'paint' });
  }
}

// A school, an office, a hall: bands of windows, a glass door under a lid; a big shed a few high ones and a gate.
function hall(D, side, isFront, turn) {
  const { zf, floors, storey, F, h, kind, look, seed } = D, shed = /industrial|warehouse|sports_hall/.test(kind) || (h.len * h.wid > 900 && floors < 2),
    shoppy = isFront && /retail|supermarket/.test(kind), step = shed ? 6 : 4.2, n = Math.max(1, Math.floor((side.w - 0.6) / step)), w = side.w / n;
  const doorAt = isFront ? Math.floor(n * (0.25 + 0.5 * turn)) : -1;
  for (let f = 0; f < floors; f++) for (let k = 0; k < n; k++) {
    const s = (k + 0.5) * w, z = zf + f * storey;
    if (f === 0 && k === doorAt) {
      if (shed) put(D, side, s, zf - 0.15, Math.min(4.2, w - 0.6), Math.min(4, storey * floors - 0.6), { what: 'roller', leaf: hex('#b9bcbc'), frame: DARK, deep: 0.2, band: 0 });
      else { put(D, side, s, zf, Math.min(2.6, w - 0.4), 2.5, { what: 'glazed', frame: DARK, deep: 0.35, band: 0 });
        F.plank(side.at(s, 0, zf + 2.95), side.at(s, 1.8, zf + 2.95), Math.min(4, w), 0.2, pick(look.trim || [WHITE], seed), ZINC, { small: false }); }
      continue;
    }
    if (shed) { if (f === floors - 1 && hash(seed + k + side.w) < 0.6) put(D, side, s, D.zt - 1.6, w * 0.62, 0.9, { what: 'ribbon', frame: DARK, band: 0, deep: 0.08 }); continue; }
    if (shoppy && f === 0) { put(D, side, s, zf + 0.05, w - 0.35, 2.65, { what: 'shop', frame: DARK, leaf: DARK, band: 0, deep: 0.16, seed: 0.51 + 0.48 * hash(k) }); continue; }
    put(D, side, s, z + 0.85, w - 0.75, Math.min(1.7, storey - 1.15), { what: 'ribbon', band: 0, frame: hash(D.kin) < 0.5 ? DARK : pick(look.frame, seed) });
  }
  if (isFront && D.whole && /retail|supermarket|commercial/.test(kind)) sign(D, side, side.w / 2, Math.min(side.w - 1, 7), D.zf + 3.05, pick(SHOPS, seed));
}
// Its board; which of its country's words is on it (looks.js's SIGNS) is its number.
const sign = (D, side, s, w, z, c, eats = false) => {
  const light = c[0] + c[1] + c[2] > 380, [x, y] = side.at(s, 0.09, 0), h = hash(D.seed + s),
    word = Math.floor(eats ? h * SIGNS.eat : SIGNS.eat + h * (SIGNS.all - SIGNS.eat));
  D.F.box(x, y, z, w, 0.12, 0.55, side.turn, c, light ? DARK : CREAM, { of: 'letters', small: false, seed: word / 255 });
};

// A shop's or café's front: panes the width of the wall over a low wall, its sign over them, an awning; a café's terrace before it.
function shopFront(D, side, use, i) {
  // Its number says what stands behind the glass (view/shaders/fittings.js): below a half tables, else shelves.
  const eats = use === 'cafe', inside = n => (0.98 * hash(n) + (eats ? 0 : 1.02)) / 2;
  (D.shops ||= new Set()).add(side);
  const { F, zf, storey, seed, look, R, ctx } = D, c = pick(eats ? AWNINGS : SHOPS, seed * 1.3), z = zf, w = side.w,
    hi = Math.min(2.6, storey - 0.75);
  if (R.stalls && w > 2.6) {
    // Doors of iron under a roof out over the path, wide open by day or closed.
    const n = Math.max(1, Math.round(w / 3.4)), step = w / n;
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * step, shut = hash(seed * 44.1 + k) < 0.3;
      put(D, side, s, z, Math.min(2.1, step - 0.6), 2.35,
        { what: shut ? 'roller' : 'shop', leaf: shut ? pick([hex('#5f7f9a'), hex('#7a8a74'), hex('#8a8f92'), hex('#8a4a3a')], seed + k) : c,
          frame: shut ? DARK : pick(look.doors, seed), band: 0, deep: 0.18, seed: inside(seed + k) });
    }
    if (hash(seed * 45.7) < 0.7) sign(D, side, w / 2, w * 0.86, zf + 2.62, pick(look.shops || SHOPS, seed * 1.7), eats);
    if (hash(seed * 46.1) < 0.5 && roomy(D, side, 1.5) && [0.2, w - 0.2].every(s => clear(D, side, 1.7, s))) {
      const top = zf + 3.3, col = pick([hex('#8b8d8c'), hex('#8c5a45'), hex('#6f7a80')], seed);
      F.plank(side.at(w / 2, 0, top + 0.12), side.at(w / 2, 1.7, top - 0.24), w + 0.2, 0.05, col, col, { of: 'iron', small: false });
      for (const s of [0.2, w - 0.2]) { const [x, y] = side.at(s, 1.55, 0); F.cyl(x, y, D.rise(x, y) - 0.1, top - 0.22, 0.05, 0.05, 6, hex('#9a8f80')); }
    }
    steps(D, side, w / 2, w - 0.8, zf);
  } else {
    // A long one is a few shops side by side.
    const n = Math.max(1, Math.round(w / 6.5)), one = w / n;
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * one, own = seed + k * 5.3, paint = k ? pick(eats ? AWNINGS : SHOPS, own * 1.3) : c;
      if (!put(D, side, s, z, one - 0.5, hi, { what: 'shop', frame: hash(own) < 0.6 ? DARK : pick(look.frame, own), leaf: paint, band: 0, deep: 0.22,
        seed: inside(own) })) continue;
      sign(D, side, s, one - 0.3, z + hi + 0.04, paint, eats);
      if ((eats || hash(own * 43.3) < 0.45) && roomy(D, side, 1.4)) {
        const a = side.at(s, 0.05, z + hi + 0.02), b = side.at(s, 1.35, z + hi - 0.5), of = eats ? paint : pick(AWNINGS, own * 7);
        F.plank(a, b, one - 0.5, 0.05, of, hash(own * 47.3) < 0.5 ? of : CREAM, { of: 'stripes', small: false });
        F.plank(side.at(s - one / 2 + 0.25, 1.36, z + hi - 0.6), side.at(s + one / 2 - 0.25, 1.36, z + hi - 0.6), 0.02, 0.2, of, undefined, { small: false });
      }
      if (D.whole) steps(D, side, s, 1.2, zf);
    }
  }
  // Its upper floors are a home's.
  home(D, side, 'front', i, 1);
  // The terrace: a table under a parasol every 3 m, 2 to 3 m out, not on the road.
  if (eats && ctx.terrace && ctx.detail > 0) for (let i = 0, k = Math.max(1, Math.min(5, Math.floor((w - 1) / 3))); i < k; i++) {
    const [x, y] = side.at(((i + 0.5) * w) / k, 2.4, 0), g = D.rise(x, y);
    if (!ctx.terrace(x, y) || Math.abs(g - zf) >= 1) continue;
    parasol(F, x, y, g, pick(PARASOLS, seed + i), ctx.detail);
    ctx.stand?.([x, y], [x, y], 1.2);
  }
}

// A boat to live or eat on: a hull with a bow, a white band along it, and on its deck a cabin with windows all round under a flat roof.
function boat(h, P, F, { look, R, kin, seed }) {
  const { x, y, len, wid, ang, z0 } = h, ca = Math.cos(ang), sa = Math.sin(ang), L = len / 2, B = wid / 2, bow = Math.min(5, len * 0.2), up = z0 + 1.5;
  const at = ([u, v], z) => [x + u * ca - v * sa, y + u * sa + v * ca, z], hull = pick(HULLS, kin * 5.3), deck = hex('#8a7a62'), white = hex('#e4e0d4');
  const ring = [[-L, -B], [L - bow, -B], [L, 0], [L - bow, B], [-L, B]], band = (r, a, b, c) => r.forEach((p, i) => P.wall(at(p), at(r[(i + 1) % r.length]), a, b, c));
  band(ring, z0, up - 0.25, hull);
  band(ring, up - 0.25, up, white);
  P.face(ring.map(p => at(p, up - 0.02)), deck, [0, 0, 1]);
  const [u0, u1, v] = [-L + len * 0.08, L - bow - len * 0.06, B - 0.6], zt = up + 2.4, cabin = [[u0, -v], [u1, -v], [u1, v], [u0, v]];
  band(cabin, up - 0.02, zt, white);
  P.face(cabin.map(([a, b]) => at([a + Math.sign(a - u0 - 1) * 0.25, b * 1.08], zt + 0.02)), hex('#6f7478'), [0, 0, 1]);
  if (!F) return;
  const D = { F, h, look, R, kin, seed, rise: () => z0, wallAt: () => white };
  cabin.forEach((p, i) => {
    const s = new Side(at(p), at(cabin[(i + 1) % 4])), n = Math.max(1, Math.round(s.w / 2.4)), w = s.w / n;
    for (let k = 0; k < n; k++) put(D, s, (k + 0.5) * w, up + 0.85, w - 0.6, 1, { what: 'ribbon', frame: hull, band: 0, deep: 0.06 });
    F.plank(s.at(-0.25, 0, zt), s.at(s.w + 0.25, 0, zt), 0.5, 0.14, white, undefined, { small: false });
  });
}
const HULLS = ['#2c3e46', '#34402f', '#5a2f2a', '#2f3238'].map(hex);

// A building in the water or by it, a lock's or a pumping station's: a foot of stone at the waterline, a slab for a roof out over its walls,
// louvres up under that, and in front a door of steel.
function works(D, front) {
  const { F, sides, zf, zt, h, party } = D, STONE = hex('#8f8c84'), LID = hex('#a3a097');
  sides.forEach((s, i) => {
    if (party[i]) return;
    F.plank(s.at(-0.1, 0.03, h.z0 + 0.45), s.at(s.w + 0.1, 0.03, h.z0 + 0.45), 0.3, 0.9, STONE, undefined, { of: 'stone', small: false });
    F.plank(s.at(-0.35, 0.1, zt + 0.12), s.at(s.w + 0.35, 0.1, zt + 0.12), 0.5, 0.3, LID, undefined, { small: false });
    const n = Math.max(1, Math.round(s.w / 3.2)), w = s.w / n;
    if (zt - zf > 3.4 && s.w > 1.8) for (let k = 0; k < n; k++) put(D, s, (k + 0.5) * w, zt - 1.35, Math.min(1.7, w - 0.6), 0.85,
      { what: 'louvre', frame: LID, deep: 0.08, band: 0 });
    if (i === front && s.w > 2) put(D, s, s.w * 0.5, zf - 0.1, 1.15, 2.2, { what: 'boarded', leaf: hex('#5d6b70'), frame: LID, deep: 0.1, band: 0 });
  });
}

// A farm's or stable's side: its big doors, small high windows.
function barn(D, side, isFront, turn) {
  const { zf, zt, seed } = D, doors = [hex('#5a4535'), hex('#3f5a46'), hex('#7a2f2a'), hex('#4a4a46')], long = side.w > 9;
  const at = long ? side.w * (0.3 + 0.4 * turn) : side.w / 2, w = Math.min(side.w * 0.45, 3.6);
  if (isFront || (!long && turn < 0.6)) put(D, side, at, zf - 0.2, w, Math.min(zt - zf - 0.4, 3.3), { what: 'barn', leaf: pick(doors, seed), deep: 0.14, band: 0 });
  if (long) for (let s = 2; s < side.w - 1; s += 3.2) if (Math.abs(s - at) > w / 2 + 0.8 || !isFront) put(D, side, s, zf + 1.5, 0.9, 0.7, { what: 'pair', band: 0, deep: 0.12 });
}

// The ridges of a greenhouse, every 3.2 m across it.
function ridges(P, at, len, wid, zt, c) {
  const n = Math.max(1, Math.round(wid / 3.2)), w = wid / n;
  for (let k = 0; k < n; k++) {
    const v0 = -wid / 2 + k * w, v1 = v0 + w, m = (v0 + v1) / 2;
    P.flat([at(-len / 2, v0, zt), at(len / 2, v0, zt), at(len / 2, m, zt + 0.7), at(-len / 2, m, zt + 0.7)], c);
    P.flat([at(len / 2, v1, zt), at(-len / 2, v1, zt), at(-len / 2, m, zt + 0.7), at(len / 2, m, zt + 0.7)], c);
  }
}

// The beams of a half-timbered wall from z0 up: one along each floor, a post
// every metre and a half, a brace at each end.
function timber(F, side, z0, zt, floors, c) {
  const { w } = side;
  if (zt - z0 < 1 || w < 2) return;
  const lay = (s0, s1, za, zb, t = 0.17) => F.plank(side.at(s0, 0.015, za), side.at(s1, 0.015, zb), 0.05, t, c, undefined, { small: false, of: 'paint' });
  for (let f = 0; f <= floors; f++) lay(0, w, Math.min(zt - 0.1, z0 + (f * (zt - z0)) / floors), Math.min(zt - 0.1, z0 + (f * (zt - z0)) / floors), 0.2);
  const k = Math.max(1, Math.round(w / 1.5)), z1 = Math.min(zt, z0 + (zt - z0) / floors);
  for (let j = 0; j <= k; j++) { const s = Math.min(w - 0.09, Math.max(0.09, (j * w) / k)); lay(s, s + 1e-3, z0, zt); }
  if (k > 1) for (const [a, b] of [[w / k, 0.1], [w - w / k, w - 0.1]]) lay(a, b, z0, z1, 0.14);
}

// ---------- what the map has in parts ----------

// A part of a building as the map has it (a bridge's tower, a church's
// tower): its ring from z0 to z1, the top rh of that its roof, in the map's
// colours (fc, rc) else the place's (wall, roofC). Gabled or hipped on four
// corners, the ridge along the long sides; a pyramid on any other ring, and
// for a dome or an onion a low one; else flat. One that stands off the
// ground (under) is closed below, and where it is a roof over an open floor (a
// forecourt's) it has posts. of: what its walls are made of, where the map does
// not say; F: for the windows in one that is flat on top, near only, no tower's: in bands, or
// as an old house of region R has them (isOld), and where R's storey says how high each is, under a pitched roof too and with a band of stone
// at each; rise(x, y): the ground's height; covered(x, y, z): whether another part is there.
const DOMES = new Set(['dome', 'onion', 'round', 'spherical']);
export function part(P, ring, z0, z1, { roof, rh, fc, rc }, wall, roofC, under, { of = 0, F = null, R = null, rise = () => z0, covered = () => false } = {}) {
  const r = area(ring) < 0 ? [...ring].reverse() : ring, n = r.length;
  const box = n === 4 && PITCHED.has(roof) && roof !== 'pyramidal', pyramid = !box && (PITCHED.has(roof) || DOMES.has(roof));
  const side = (a, b) => Math.hypot(r[b][0] - r[a][0], r[b][1] - r[a][1]);
  const across = n === 4 ? Math.min(side(0, 1), side(1, 2)) : 2 * Math.sqrt(Math.abs(area(r)) / Math.PI);
  const h = box || pyramid ? Math.min(rh || across * (DOMES.has(roof) ? 0.25 : 0.42), z1 - z0) : 0, zt = z1 - h;
  if (fc) of = 0;
  wall = colourOf(fc) || wall;
  const top = colourOf(rc) || (h ? roofC : roofC.map(c => c * 0.6 + 66));
  P.prism(r, z0, zt, wall, h ? null : top, of);
  if (under) for (const [a, b, c] of earcut(r)) P.face([[...r[c], z0], [...r[b], z0], [...r[a], z0]], wall, [0, 0, -1]);
  const at = ([x, y], z) => [x, y, z], [mx, my] = [0, 1].map(i => r.reduce((s, p) => s + p[i], 0) / n);
  if (under && z1 - z0 <= 1.5 && n <= 12) for (const [x, y] of r) {
    const l = Math.hypot(mx - x, my - y) || 1, px = x + ((mx - x) / l) * 0.8, py = y + ((my - y) / l) * 0.8, g = rise(px, py);
    if (z0 - g > 2 && z0 - g < 9 && !covered(px, py, z0 - 0.5)) P.cyl(px, py, g - 0.2, z0, 0.14, 0.14, 8, wall);
  }
  if (F && (R?.storey || (!under && !h)) && zt - z0 > 3 && Math.abs(area(r)) > (R ? 60 : 150)) {
    const floors = Math.max(1, Math.round((zt - z0) / (R?.storey || 3.3))), storey = (zt - z0) / floors, bay = R ? R.bay : 4.2;
    for (let i = 0; i < n; i++) {
      const s = new Side(r[i], r[(i + 1) % n]), bays = Math.max(1, Math.floor((s.w - 0.6) / bay)), w = s.w / bays;
      for (let f = 1; R?.storey && f <= floors; f++) {
        const [a, b] = [0, s.w].map(m => s.at(m, 0.02, z0 + f * storey - 0.3));
        F.plank(a, b, 0.14, 0.45, hex(R.courseOf), undefined, { of: 'stone', small: false });
      }
      if (s.w > 1.1) for (let f = 0; f < floors; f++) for (let k = 0; k < bays; k++) {
        const m = (k + 0.5) * w, z = z0 + f * storey + 1.2, [ox, oy] = s.at(m, 0.6, 0), [x, y] = s.at(m, 0, 0);
        if (rise(ox, oy) >= z - 0.1 || covered(ox, oy, z)) continue;
        if (R) F.open(x, y, z - 0.25, s.u, Math.min(R.window[0], w * 0.6), Math.min(R.window[1], storey - 1.1), { what: R.panes[0], frame: hex([R.frame].flat()[0]), wall,
          deep: R.deep, round: R.round[0], band: R.band, seed: hash(m + z) });
        else F.open(x, y, z, s.u, w - Math.min(0.75, w * 0.28), storey - 1.7, { what: 'ribbon', frame: DARK, wall, deep: 0.12, seed: hash(m + z) });
      }
    }
  }
  if (pyramid) {
    const tip = [mx, my, z1];
    for (let i = 0; i < n; i++) P.flat([at(r[i], zt), at(r[(i + 1) % n], zt), tip], top);
  } else if (box) {
    // The long sides first: a b c d, the ridge from A (by d a) to B (by b c),
    // short of the ends by half the width where hipped.
    const [a, b, c, d] = side(0, 1) >= side(1, 2) ? r : [r[1], r[2], r[3], r[0]];
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const m0 = mid(d, a), m1 = mid(b, c), l = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) || 1;
    const k = roof === 'hipped' || roof === 'half_hipped' ? Math.min(0.5, across / 2 / l) : 0;
    const A = at([m0[0] + (m1[0] - m0[0]) * k, m0[1] + (m1[1] - m0[1]) * k], z1), B = at([m1[0] + (m0[0] - m1[0]) * k, m1[1] + (m0[1] - m1[1]) * k], z1);
    P.flat([at(a, zt), at(b, zt), B, A], top);
    P.flat([at(c, zt), at(d, zt), A, B], top);
    P.flat([at(b, zt), at(c, zt), B], k ? top : wall);
    P.flat([at(d, zt), at(a, zt), A], k ? top : wall);
  }
}

// ---------- churches and mills ----------

// A church: the nave under a steep roof between buttresses, a round end,
// tall windows, a tower at its west end with a spire (or a saddle roof),
// louvres and clocks; a chapel has a turret on its ridge.
function church(ctx, h, P, F, look, small) {
  const { x, y, len, wid, ang, z0, more = {}, seed } = h, R = ctx.region;
  const ca = Math.cos(ang), sa = Math.sin(ang), L = len / 2, half = wid / 2, whole = h.near < ctx.whole * 1.6;
  const at = (u, v, z) => [x + u * ca - v * sa, y + u * sa + v * ca, z];
  // Of its region's stone or brick, under its roof (looks.js).
  const C = look.church, wall = (more.fc && colourOf(more.fc)) || C.wall || pick(BRICK, seed), roofC = C.roof, of = made(C.wall ? (R.church.of ?? 'plaster') : 'brick'),
    roofOf = made(R.church.roofOf ?? 'slate');
  const measured = more.h && h.ht > 16 ? h.ht : 0;
  const wh = small ? 4 : Math.max(7, Math.min(14, wid * 0.65)), rh = Math.min(12, wid * (small ? 0.6 : 0.62)), zf = h.floor ?? z0 + 0.3, zt = zf + wh;
  const ring = [[-L, -half], [L, -half], [L, half], [-L, half]].map(([u, v]) => at(u, v, 0).slice(0, 2)), sides = ring.map((a, i) => new Side(a, ring[(i + 1) % 4]));
  const trim = wall.map(c => c * 0.88), stone = look.plinth ? pick(look.plinth, seed) : CONCRETE;
  for (const s of sides) P.rise(s.a, s.b, z0, zt, wall, of, 0.85);
  ROOFS.gabled({ P, F, at, L, half, zt, rh, e: 0.35, g: [0.15, 0.15], th: 0.2, roofC, roofOf, wall, of, trim, whole, R, party: [], h, look, kin: seed, seed });
  // Its west end: the end of the long axis that lies more to the west.
  const w = ca > 0 ? -1 : 1, spaces = Math.max(1, Math.floor((len - 2) / 3.8)), step = (len - 2) / spaces;
  const open = (s, m, z, l, hi, o) => { const [px, py] = s.at(m, 0, 0); if (F && (h.rise?.(px, py) ?? z0) < z) F.open(px, py, z, s.u, l, hi,
    { what: 'leaded', frame: trim, wall, deep: 0.28, round: R.church.round || 'plain', band: R.church.round ? 0.14 : 0, seed: hash(m), ...o }); };
  if (small) {
    const [tx, ty] = at(w * (L - 1.1), 0, 0), zr = zt + rh;
    P.box(tx, ty, zr - 0.9, 1.1, 1.1, 2.2, ang, wall, null, of);
    P.cone(tx, ty, zr + 1.3, zr + 4.2, 0.95, 4, roofC, ang + Math.PI / 4, roofOf);
    if (F) {
      const s = sides[w < 0 ? 3 : 1];
      open(s, s.w / 2, zf, 1.25, 2.4, { what: 'boarded', frame: stone, leaf: pick(look.doors, seed), round: 'white', band: 0.16 });
      open(s, s.w / 2, zf + 3.2, 0.7, 0.7, { what: 'clock' });
      for (const i of [0, 2]) for (let k = 0; k < spaces; k++) open(sides[i], 1 + (k + 0.5) * step, zf + 1.4, 0.7, 1.7, { what: 'arch' });
      const [bx, by] = at(w * (L - 1.1), 0, 0);
      F.box(bx, by, zr + 0.3, 0.5, 1.16, 0.75, ang, DARK, DARK, { small: false });
      F.box(tx, ty, zr + 4.1, 0.07, 0.07, 0.9, ang, DARK);
      F.box(tx, ty, zr + 4.6, 0.5, 0.07, 0.07, ang, DARK);
    }
    return;
  }
  // Its east end: five sides under a roof of their own.
  const apse = Array.from({ length: 6 }, (_, k) => { const a = (k / 5 - 0.5) * Math.PI, r = half * 0.72; return [-w * (L + Math.cos(a) * r * 0.9), Math.sin(a) * r * -w]; }),
    za = zt - wh * 0.18, tip = at(-w * L, 0, za + rh * 0.72);
  for (let k = 0; k < 5; k++) {
    const [a, b] = [at(...apse[k], 0), at(...apse[k + 1], 0)];
    P.rise(a, b, z0, za, wall, of, 0.85);
    P.flat([[a[0], a[1], za], [b[0], b[1], za], tip], roofC, roofOf);
    const s = new Side(a, b);
    if (k > 0 && k < 4) open(s, s.w / 2, zf + 2, Math.min(1.1, s.w * 0.45), Math.max(1.6, wh - 4.4));
  }
  const t = Math.max(4.5, Math.min(8, wid * 0.5));
  const body = measured ? measured * 0.6 : Math.max(20, (wh + rh) * 1.55);
  const [tx, ty] = at(w * (L + t * 0.3), 0, 0), top = zf + body,
    tring = [[-t / 2, -t / 2], [t / 2, -t / 2], [t / 2, t / 2], [-t / 2, t / 2]].map(([u, v]) => [tx + u * ca - v * sa, ty + u * sa + v * ca]);
  const walls = tring.map((a, i) => new Side(a, tring[(i + 1) % 4]));
  for (const s of walls) P.rise(s.a, s.b, z0, top, wall, of, 0.9);
  // Ledges round it, out a hand, the upper under the roof.
  for (const [z, o, d] of [[top - 0.5, 0.28, 0.5], [zf + body * 0.62, 0.12, 0.3], [zf + wh * 0.9, 0.12, 0.3]]) P.box(tx, ty, z, t + 2 * o, t + 2 * o, d, ang, trim, trim, 0, true);
  const spire = measured ? measured * 0.4 : body * (hash(seed * 3) < C.spire ? 0.85 : 0.35), sc = hash(seed * 7) < C.copper ? COPPER : SLATE, scOf = made('slate');
  if (spire > body * 0.5) {
    // An eight-sided spire from the square top.
    P.cone(tx, ty, top, top + spire * 0.14, t * 0.76, 4, sc, ang + Math.PI / 4, scOf, t * 0.5);
    P.cone(tx, ty, top + spire * 0.1, top + spire, t * 0.47, 8, sc, ang + Math.PI / 8, scOf);
  } else {
    // A saddle roof: two gables, as many in Limburg.
    const tt = t / 2 + 0.25, tat = (u, v, z) => [tx + u * ca - v * sa, ty + u * sa + v * ca, z];
    for (const s of [-1, 1]) {
      P.flat(s > 0 ? [tat(tt, tt, top), tat(-tt, tt, top), tat(-tt, 0, top + spire), tat(tt, 0, top + spire)] : [tat(-tt, -tt, top), tat(tt, -tt, top), tat(tt, 0, top + spire),
        tat(-tt, 0, top + spire)], sc, scOf);
      P.flat([tat(s * t / 2, -s * t / 2, top), tat(s * t / 2, s * t / 2, top), tat(s * t / 2, 0, top + spire * 0.93)], wall, of);
    }
  }
  if (!F) return;
  // A cross, or a cock in the wind.
  F.box(tx, ty, top + spire - 0.2, 0.1, 0.1, 2.3, ang, DARK, DARK, { small: false });
  F.box(tx, ty, top + spire + 1.3, 0.9, 0.09, 0.09, ang, DARK, DARK, { small: false });
  walls.forEach((s, i) => {
    // Louvres for the bells, a clock under them, the door at the foot.
    for (const e of [-0.22, 0.22]) open(s, t / 2 + e * t, top - 5.2, t * 0.2, 3.7, { what: 'louvre', frame: hex('#6d6a64') });
    if (hash(seed * 7.7) < 0.75) open(s, t / 2, top - 8.4, Math.min(2.2, t * 0.36), Math.min(2.2, t * 0.36), { what: 'clock', deep: 0.04, frame: WHITE });
    if (i !== (w > 0 ? 1 : 3)) return;
    open(s, t / 2, zf, 1.7, 3.1, { what: 'boarded', leaf: hex('#5a3d2a'), frame: trim, deep: 0.4, round: 'granite', band: 0.3 });
    open(s, t / 2, zf + 4.6, 1.5, 3.4);
  });
  // Between its windows buttresses, each with a sloping head.
  for (const i of [0, 2]) for (let k = 0; k <= spaces; k++) {
    const s = sides[i], m = 1 + k * step;
    if (k < spaces) open(s, m + step / 2, zf + 1.9, Math.min(1.5, step * 0.4), Math.max(1.8, wh - 3.3));
    const [bx, by] = s.at(m, 0.35, 0);
    F.box(bx, by, z0, 0.55, 0.9, wh * 0.62 + zf - z0, s.turn, wall, stone, { of: C.wall ? 'stone' : 'brick', small: false });
    F.box(bx, by, wh * 0.62 + zf, 0.6, 0.95, 0.9, s.turn, stone, stone, { of: 'stone', small: false, taper: 0.45 });
  }
}

// A mill: an eight-sided body, its cap, four sails.
function mill(h, P) {
  const { x, y, z0, seed } = h, r = Math.max(3, Math.min(6, Math.min(h.len, h.wid) / 2)), H = Math.max(14, h.ht || 18);
  P.cyl(x, y, z0, z0 + H * 0.3, r * 1.05, r, 8, hex('#8a5a48'), null);
  P.cyl(x, y, z0 + H * 0.3, z0 + H * 0.3 + 0.35, r * 1.32, r * 1.32, 8, hex('#6d5a46'), hex('#7d6a56'));
  P.cyl(x, y, z0 + H * 0.3, z0 + H, r * 0.96, r * 0.62, 8, hex('#5b4a3c'), null);
  P.cyl(x, y, z0 + H, z0 + H + 2.4, r * 0.74, r * 0.2, 8, hex('#4a4a4a'), hex('#4a4a4a'));
  const face = hash(seed) * 2 * Math.PI, fx = Math.cos(face), fy = Math.sin(face), hub = [x + fx * r * 0.95, y + fy * r * 0.95, z0 + H + 0.8];
  P.beam([x, y, hub[2]], [hub[0] + fx * 0.3, hub[1] + fy * 0.3, hub[2]], 0.3, hex('#5a4a3a'));
  const turn = hash(seed * 3) * Math.PI / 2;
  for (let k = 0; k < 4; k++) {
    const t = turn + (k * Math.PI) / 2, ex = -fy * Math.cos(t), ey = fx * Math.cos(t), ez = Math.sin(t), l = Math.min(12, H * 0.8);
    const tip = [hub[0] + ex * l, hub[1] + ey * l, hub[2] + ez * l];
    P.beam(hub, tip, 0.16, hex('#3a3a3a'));
    const s = [-fy * -Math.sin(t), fx * -Math.sin(t), Math.cos(t)];
    P.face([[hub[0] + ex * 2, hub[1] + ey * 2, hub[2] + ez * 2], tip, [tip[0] + s[0] * 1.8, tip[1] + s[1] * 1.8, tip[2] + s[2] * 1.8],
      [hub[0] + ex * 2 + s[0] * 1.8, hub[1] + ey * 2 + s[1] * 1.8, hub[2] + ez * 2 + s[2] * 1.8]], hex('#ded8c8'), [fx, fy, 0, 1]);
  }
}
