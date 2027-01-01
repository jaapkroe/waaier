// What grows in the 3D world (scenery.js): trees, bushes, vines and plants.
import { LUMA } from '../sky.js';
import { kinOf } from './kin.js';
import { CROP, CROPS, KIND, LOW, beltAt, pickOf } from './kinds.js';
import { growStreams } from './streams.js';
import {
  CEMETERY, FARM, FOREST, GRASS, HEATH, MAT, MEADOW, ORCHARD, PARK, PAVED, PITCH, ROCK, SAND, SCRUB, SEA, SHEETS, TOWN, VINEYARD, WATERS, WET, fieldAt, paint, summer,
} from './land.js';
import { DECO, EX, ROAD_STEP, TILE } from './levels.js';
import { LEVEL } from './mesh.js';
import { LAST, PAVEMENT, TOP } from './sides.js';
import { blend, cellKey, hash, hash2, noise, smooth } from './maths.js';

// How many trees stand on a hectare of each land, near our road; further off
// fewer and larger ones, as many as it takes to look like a wood. Bushes and
// dwarf pine, where a region has those for trees, so many times as many.
const DENSE = { [FOREST]: 480, [PARK]: 26, [TOWN]: 14, [MEADOW]: 3, [GRASS]: 5, [FARM]: 0.6, [HEATH]: 10, [SCRUB]: 22, [ORCHARD]: 260, [WET]: 11, [CEMETERY]: 17, [PAVED]: 6 };
const SHRUBS = { [SCRUB]: 22, [HEATH]: 12, [FOREST]: 0.8, [ROCK]: 4 };
const DUNE = 0.15; // of a scrub's in dunes, which are grass with a bush here and there
// By how far off our road, [from, to] m: a tree a square of so many m at most, and how much larger it is.
const BANDS = [[0, 16, 3, 1], [16, 60, 4.6, 1], [60, 160, 7, 1.08], [160, 450, 11, 1.25], [450, 1000, 16, 1.5], [1000, 1600, 23, 1.8]];
// On open land the trees stand in groups.
const OPEN = [MEADOW, GRASS, FARM];
// Bushes: under a wood's trees, thick along its edge, which is then closed down to the ground, and on other land, a share of squares of 2.6 m by our road.
const UNDER = { [FOREST]: 0.13, [SCRUB]: 0.1, [PARK]: 0.03, [HEATH]: 0.02, [WET]: 0.06, [TOWN]: 0.006 }, EDGE = 0.5;
const CLEAR = 4.6;  // m: a crown over our road hangs no lower
const TRUNK = 1.5;  // m between our road's edge and a trunk, at the least
const KERB = 0.7;   // m, of one the map has there, as along a street
const SET = 2.2;    // m that such a one is moved at most
const ELMS = 9;     // m between two
const SHORE = [[3, 0], [-3, 0], [0, 3], [0, -3]];
const BY_SEA = 200; // m
const THICKET = 6, WALL = 17; // m from the middle of our road, from where to where
const ROW = 260;    // m: so long is a stretch of a road with a row of trees

// The trees, the bushes and the vines.
export function plantTrees(W) {
  const {
    world, DET, mine, ours, phase, S, now, snowAt, near, cls, road, nearRoad, deck, twice, mouth, edgeOf, G, plantAt, far2, tw, th, tileFar, tileOwn, inHouse, onYard, noTree,
    decks, offWays, stood, beside, onStream, topAt, levelBy, inner, bankAt,
  } = W;
  phase('trees');
  // Where a stretch of our road lies open (stretches.js), so far to each side.
  const opens = road.some(p => p.has?.open !== undefined), diked = road.some(p => p.has?.dike), OPEN_FOR = 90;
  // How high what stands at (x, y) stands: on the ground, or on a quay's paving; and whether that is out of the water.
  const stands = (x, y) => topAt(x, y) ?? G.at(x, y), dry = (x, y) => !WATERS.includes(cls.nearest(x, y)) || stands(x, y) > (levelBy(x, y) ?? -Infinity) + 0.4;
  // A tree at (x, y), its size in m, larger or smaller where the road is near: its crown over the road where that hangs
  // high enough, else beside it. Not on a road, a railway or a cut beside ours, in a house, nor its crown through a bridge's deck.
  // known: the map has it there, so in a pavement, at the kerb and on the edge of a quay too.
  const plant = (x, y, kind, size, seed, turn = hash(seed * 7.3) * Math.PI * 2, known = false) => {
    if (!mine(x, y) || (diked && far2(x, y) < 70 && bankAt(x, y) > 0.2)) return false; // on a dike grows grass
    if (opens && !LOW.includes(kind) && far2(x, y) < OPEN_FOR) {
      const p = road[nearRoad(x, y, OPEN_FOR).n], side = p?.has?.open;
      if (side === 0 || (side && ((x - p.x) * p.ca - (y - p.y) * p.sa) * side > 0)) return false;
    }
    const K = KIND[kind], low = LOW.includes(kind), wide = K.wide, hit = far2(x, y) < 40 ? nearRoad(x, y, 32) : null, dRoad = hit && hit.n >= 0 ? hit.d : far2(x, y);
    if (hit?.n >= 0) {
      if (deck[hit.n]) { if (dRoad < Math.max(edgeOf(hit.n, -1), edgeOf(hit.n, 1)) + size * wide + 1) return false; } else {
        const gap = dRoad - road[hit.n].q.w / 2;
        if (gap < (CROPS.includes(kind) ? 0.9 + size * wide * 0.7 : low ? 0.7 : known ? KERB : TRUNK)) return false;
        // Not in a wall, on the face of a rock or a bank or in the ditch beside it, but behind that.
        const { ca, sa, x: px, y: py } = road[hit.n], o = beside[hit.n][(x - px) * ca - (y - py) * sa > 0 ? 1 : 0];
        if (o && !o.deck && (o.ditch > 0 ? gap < o.E[LAST - 2] : Math.abs(o.h) >= 1 && gap < o.E[TOP] + (o.of === 'earth' ? 0.2 : 0.5))) return false;
        // Beyond a pavement, not on it.
        const paved = o?.town && !o.open && !o.deck ? PAVEMENT : 0;
        if (paved && !known && gap < paved + 0.6) return false;
        // Over setts through a wood the sky is open (Arenberg).
        if (low) size = CROPS.includes(kind) ? size : Math.min(size, (gap - paved - 0.25) / wide);
        else if (road[hit.n].q.mat === 'setts') size = gap < 2.6 ? 0 : Math.min(size, (gap + 1.2) / wide);
        else {
          // From the road up to its crown, which on a slope begins at the tree's own foot.
          const up = CLEAR - (G.at(x, y) - 0.2 - road[hit.n].z) * EX;
          if (gap < size * wide + 0.4 && size * K.low < up) {
            const tall = (up + 0.3 * hash(seed)) / Math.max(K.low, 0.01);
            size = tall < K.tall * 1.5 ? Math.max(size, tall) : known ? K.tall * 1.5 : Math.min(size, (gap - 0.4) / wide);
          }
        }
        if (size < K.tall * (low ? 0.22 : 0.42)) return false;
      }
    }
    if (!offWays(size * wide, decks)(x, y)) return false;
    if (dRoad < 30 && Math.hypot(G.at(x + 3, y) - G.at(x - 3, y), G.at(x, y + 3) - G.at(x, y - 3)) > 6.5) return false;
    if (dRoad < 500 && (inHouse(x, y, low ? 0.5 : 1.5) || onYard(x, y) || noTree(x, y))) return false;
    if (onStream(x, y, low ? 0.6 : 1.4)) return false;
    // Nor on the very edge of water, but willows and bushes.
    if (known && !dry(x, y)) return false;
    if (!low && !known && kind !== 'willow' && dRoad < 160 && SHORE.some(([a, b]) => WATERS.includes(cls.nearest(x + a, y + b)))) return false;
    if (!offWays(low ? size * wide : 0.6)(x, y)) return false;
    if (dRoad < 160) stood.push([x, y, low ? size * 0.4 : 0.35]);
    const leaves = now.leaf[kind], z = stands(x, y) - (low ? 0.1 : 0.2);
    const c = blend(leaves[Math.floor(hash(seed * 3.1) * leaves.length)], [236, 240, 243], now.bare.has(kind) ? 0 : snowAt(z) * 0.3), v = 0.88 + 0.22 * hash(seed * 5.7);
    // No two of quite the same light, nor as warm.
    const warm = 0.12 * (hash(seed * 8.9) - 0.5);
    plantAt(kind, x, y, z, size, [c[0] * v * (1 + warm), c[1] * v, c[2] * v * (1 - warm)], turn, 0.4);
    return true;
  };
  // What grows on ground of class k at height z, as its region has it, and how much of the usual: [kinds, share].
  const ON = { [FOREST]: 'forest', [HEATH]: 'heath', [SCRUB]: 'scrub', [WET]: 'wet', [ORCHARD]: 'orchard', [FARM]: 'open', [MEADOW]: 'open', [GRASS]: 'open' };
  // One of a region's mix, or of its kin (kin.js), by r, 0..1.
  const kin = new Map(), pick = (mix, r) => { if (!kin.has(mix)) kin.set(mix, kinOf(mix, S.leaf)); return pickOf(kin.get(mix), r); }, BUSH = { bush: 1 };
  const T = S.trees, grows = (k, z) => { const belt = beltAt(T, z); return belt ? [belt[1], belt[2] ?? 1] : [T[ON[k]] || T.rest, 1]; };
  const sizeOf = (kind, r) => KIND[kind].tall * (0.72 + r * 0.56);
  // By the sea (within BY_SEA m), what a region has there (looks.js's shore).
  const RIM = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(a => [0.4, 0.7, 1].map(r => [Math.cos(a * 0.785) * r * BY_SEA, Math.sin(a * 0.785) * r * BY_SEA]));
  const bySea = (x, y) => RIM.some(([a, b]) => cls.nearest(x + a, y + b) === SEA);
  for (const [x, y] of world.trees || []) {
    if (!near.inside(x, y)) continue;
    const kind = pick(T.shore && bySea(x, y) ? T.shore : T.map, hash(x * 0.7 + y)), { n, d } = nearRoad(x, y, 12), p = road[n], short = p && !deck[n] ? p.q.w / 2 + KERB - d : 0;
    // One at the kerb of a street that is narrower in life than ours: set back to our kerb.
    const by = short > 0 && short < SET && d > 0.5 ? (short + 0.01) / d : 0, [dx, dy] = by ? [(x - p.x) * by, (y - p.y) * by] : [0, 0];
    plant(x + dx, y + dy, kind, sizeOf(kind, hash(y)) * 0.9, x + y, undefined, true);
  }
  // Each square of `cell` m of the tiles that lie from lo to hi m off our road: fn(x, y, i, j), a place in it at random.
  const squares = (lo, hi, cell, fn) => {
    const side = TILE * near.cell;
    for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
      const f = tileFar[tj * tw + ti];
      if (f >= hi || f + side * 1.5 < lo || !tileOwn(ti, tj)) continue;
      const xa = near.x(ti * TILE) - near.cell / 2, ya = near.y(Math.min(near.h - 1, (tj + 1) * TILE)) - near.cell / 2;
      for (let i = Math.floor(xa / cell); i * cell < xa + side; i++) for (let j = Math.floor(ya / cell); j * cell < ya + side; j++) {
        const x = (i + hash2(j, i)) * cell, y = (j + hash2(i + 7, j - 3)) * cell;
        if (x < xa || x >= xa + side || y < ya || y >= ya + side) continue;
        const d = far2(x, y);
        if (d >= lo && d < hi) fn(x, y, i, j);
      }
    }
  };
  for (const [lo, hi, cell, more] of BANDS) {
    if (lo >= DET.woods) break;
    squares(lo, Math.min(hi, DET.woods), cell, (x, y, i, j) => {
      const k = cls.nearest(x, y), many = DENSE[k] || (SHRUBS[k] ? 1 : 0), r = hash2(i, j) * 1e4 / (cell * cell);
      if (!many || r > many * (SHRUBS[k] || 1) * 2.4) return;
      const [mix, share] = grows(k, G.at(x, y));
      if (!mix || (k === ROCK && !beltAt(T, G.at(x, y)))) return;
      const kind = pick(mix, hash2(i + 1, j * 9)), low = LOW.includes(kind), thin = S.dry && k === FOREST && !low ? 0.6 : S.dunes && k === SCRUB ? DUNE : 1; // a dry wood is open
      // Low ones are not seen from afar.
      if (low && lo >= 160 && kind !== 'dwarf') return;
      // On open land the trees stand in groups, and what is low on a mountain in patches.
      const grouped = OPEN.includes(k) && !low ? (noise(x, y, 40) > 0.7 ? 2.4 : 0.35) : low && lo && k !== FOREST ? (noise(x, y, 55) > 0.6 ? 2.4 : 0.25) : 1;
      if (r > many * (low ? SHRUBS[k] || 1 : 1) * share * grouped * thin) return;
      // An orchard's trees in rows.
      if (k === ORCHARD) { x = (Math.floor(x / 5) + 0.5) * 5; y = (Math.floor(y / 5) + 0.5) * 5; }
      plant(x, y, kind, sizeOf(kind, hash2(j * 13, i)) * more, i * 31 + j);
    });
  }
  // Bushes, thickest along a wood's edge: by our road, and where other land begins.
  if (DET.bushes) squares(0, DET.bushes, 2.6, (x, y, i, j) => {
    // Where the scrub of a region is as close as a wood (looks.js's thicket), a wall of it along our road, taller than elsewhere.
    const k = cls.nearest(x, y), wall = S.thicket && (k === SCRUB || k === HEATH) && far2(x, y) < WALL;
    const r = hash2(i * 7, j * 11), many = k === FOREST || wall ? EDGE : (UNDER[k] || 0) * (S.dunes && k === SCRUB ? DUNE : 1);
    if (r > many || (wall && nearRoad(x, y, WALL).d < THICKET)) return;
    const belt = beltAt(T, G.at(x, y));
    if (belt && (!belt[1] || r > many * (belt[2] ?? 1))) return;
    if (k === FOREST && r > UNDER[k]) {
      // By a road through it, the wood is closed here and open there, where one looks in between its trunks.
      const hit = nearRoad(x, y, 24), byRoad = hit.n >= 0 && hit.d < road[hit.n].q.w / 2 + 7 && noise(x, y, 110) > 0.5;
      if (!byRoad && [[6, 0], [-6, 0], [0, 6], [0, -6]].every(([a, b]) => cls.nearest(x + a, y + b) === FOREST)) return;
    }
    const kind = pick(BUSH, hash2(i + 5, j * 3));
    plant(x, y, kind, sizeOf(kind, hash2(i, j * 5)) * (k === FOREST ? 0.7 + 1.1 * hash2(i + 3, j) ** 2 : wall ? 1 + 0.9 * hash2(i + 3, j) : 0.85), i * 17 + j * 3);
  });
  // Trees in a row along our road through open land, on one side or on both; where a stretch says so (stretches.js), on both and in a town too.
  if (S.rows || road.some(p => p.has?.rows)) {
    const near0 = Math.round(world.lat0 * 1e4) % 997;
    for (let n = 1; n + 1 < road.length; n++) {
      const p = road[n], own = p.has?.rows, [share, kinds, gap] = own ? [1, ...own] : S.rows || [];
      if (!kinds) continue;
      const at = Math.floor(p.m / ROW), kind = pick(kinds, hash2(at, near0 + 5));
      if (hash2(at, near0) > share || Math.floor(p.m / gap) === Math.floor(road[n - 1].m / gap) || !ours(p.d) || twice[n] || deck[n]) continue;
      for (const e of [-1, 1]) {
        if (!own && hash2(at, near0 + 9) > 0.55 && (e > 0) !== hash2(at, near0 + 11) > 0.5) continue;
        if (mouth[e > 0 ? 1 : 0][n]) continue;
        const by = beside[n][e > 0 ? 1 : 0], o = e * (p.q.w / 2 + (by?.ditch > 0 ? by.E[LAST - 2] + 0.7 : 1.9 + 0.8 * hash2(at, near0 + 13) + (by?.town ? PAVEMENT - 1.2 : 0)));
        const x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
        const land = cls.nearest(p.x + Math.cos(p.dir) * e * 14, p.y - Math.sin(p.dir) * e * 14);
        if (own ? WATERS.includes(land) : !OPEN.includes(land) && land !== HEATH) continue;
        plant(x, y, kind, sizeOf(kind, 0.35 + 0.4 * hash2(p.no, e + 3)), p.no * 7 + e);
      }
    }
  }
  // Elms along the canals of an old Dutch town, between the street and the water, where the map has no tree.
  if (S.inner) {
    const key = (x, y) => cellKey(Math.floor(x / 20), Math.floor(y / 20)), has = new Set((world.trees || []).map(([x, y]) => key(x, y)));
    for (let n = 1; n + 1 < road.length; n++) {
      const p = road[n];
      if (Math.floor(p.m / ELMS) === Math.floor(road[n - 1].m / ELMS) || !ours(p.d) || twice[n] || deck[n] || !inner(p.x, p.y)) continue;
      for (const e of [-1, 1]) {
        const at = o => [p.x + p.ca * e * (p.q.w / 2 + o), p.y - p.sa * e * (p.q.w / 2 + o)], [x, y] = at(KERB + 0.4);
        if (mouth[e > 0 ? 1 : 0][n] || ![3, 5, 7, 9].some(o => WATERS.includes(cls.nearest(...at(o))))) continue;
        if ([-20, 0, 20].some(a => [-20, 0, 20].some(b => has.has(key(x + a, y + b))))) continue;
        plant(x, y, 'broad', sizeOf('broad', 0.6 + 0.4 * hash2(p.no, e + 5)), p.no * 7 + e, undefined, true);
      }
    }
  }
  // Pollard willows along the ditches of the Netherlands.
  if (S.pollards) for (const [kind, pts] of world.streams || []) {
    if (kind !== 'ditch' && kind !== 'stream' && kind !== 'drain') continue;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      for (let t = 4; t < l; t += 8) {
        const x = x0 + ((x1 - x0) * t) / l + ((y1 - y0) / l) * 3.2, y = y0 + ((y1 - y0) * t) / l - ((x1 - x0) / l) * 3.2;
        if (!near.inside(x, y) || far2(x, y) > 700 || hash(x * 1.7 + y) > 0.22) continue;
        plant(x, y, 'willow', sizeOf('willow', hash(x - y)), x * 3 + y);
      }
    }
  }
  // Vines near the road, one by one, in rows 2.5 m apart down the slope: in squares of
  // 40 m, each its own way (to 15°), the rows of two squares the same way in line.
  const VINES = DET.vines, SQ = 40, GAP = 2.5, NEXT = 1.25;
  for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
    if (tileFar[tj * tw + ti] >= VINES || !tileOwn(ti, tj)) continue;
    const xa = near.x(ti * TILE) - near.cell / 2, ya = near.y(Math.min(near.h - 1, (tj + 1) * TILE)) - near.cell / 2, side = TILE * near.cell;
    for (let px = xa; px < xa + side; px += SQ) for (let py = ya; py < ya + side; py += SQ) {
      const cx = px + SQ / 2, cy = py + SQ / 2;
      if (![-1, 0, 1].some(a => [-1, 0, 1].some(b => cls.nearest(cx + a * 15, cy + b * 15) === VINEYARD))) continue;
      const gx = G.at(cx + 10, cy) - G.at(cx - 10, cy), gy = G.at(cx, cy + 10) - G.at(cx, cy - 10);
      const a = Math.round((Math.hypot(gx, gy) > 0.5 ? Math.atan2(gy, gx) : 0) / (Math.PI / 12)) * (Math.PI / 12);
      const ux = Math.cos(a), uy = Math.sin(a), at = cx * -uy + cy * ux, along = cx * ux + cy * uy, R = SQ * 0.72;
      for (let o = Math.ceil((at - R) / GAP) * GAP - at; o <= R; o += GAP) for (let t = Math.ceil((along - R) / NEXT) * NEXT - along; t <= R; t += NEXT) {
        const x = cx - uy * o + ux * t, y = cy + ux * o + uy * t, i = Math.round((along + t) / NEXT), j = Math.round((at + o) / GAP);
        if (x < px || x >= px + SQ || y < py || y >= py + SQ || cls.nearest(x, y) !== VINEYARD) continue;
        const d = far2(x, y);
        // Further off every other one, a little larger.
        if (d >= VINES || (d > 45 && (i + j) & 1)) continue;
        plant(x, y, 'vine', KIND.vine.tall * (0.9 + 0.2 * hash2(i, j)) * (d > 45 ? 1.12 : 1), i * 7 + j, a + (i & 1 ? Math.PI : 0));
      }
    }
  }
  // What stands on each of the fields by our road (land.js's FIELDS), whole fields of it: grain, green in spring and ripe in summer, maize,
  // rape in flower, beets; none of what needs rain where the summers are dry.
  const crops = ({ spring: ['blades', null, 'rape'], summer: ['wheat', 'maize', 'beet', null, 'wheat'], autumn: [null, 'maize', 'beet'] }[now.season] || [])
    .map(k => (S.dry && (k === 'maize' || k === 'beet') ? null : k));
  if (crops.length) for (const [lo, hi, cell] of [[0, 45, CROP], [45, DET.crops, CROP * 1.7]]) squares(lo, hi, cell, (x0, y0, i, j) => {
    const x = (i + 0.5 + 0.14 * (hash2(j, i) - 0.5)) * cell, y = (j + 0.5 + 0.14 * (hash2(i + 7, j - 3) - 0.5)) * cell;
    if (cls.nearest(x, y) !== FARM) return;
    const kind = crops[fieldAt(x, y)];
    if (kind) plant(x, y, kind, KIND[kind].tall * (0.92 + 0.16 * hash2(i, j)), i * 13 + j, Math.floor(hash2(i,
      j) * 4) * Math.PI / 2 + 0.2 * hash2(j, i));
  });
}

// A number of a kind's own, so that no two kinds drift alike.
const seedOf = kind => kind.length * 61 + kind.charCodeAt(0) * 17 + kind.charCodeAt(1) * 5;
// The plants along our road.
export function growPlants(W) {
  const {
    detail, ours, mine, S, now, own, snowAt, cls, road, deck, G, plantAt, colour, twice, onRoad, mouth, across, bankOf, beside, inHouse, onYard, offRoad, offWays, decks,
    inTown, quayAt, blockAt, meshOf, grow,
  } = W, onQuay = (x, y) => { const q = quayAt?.(x, y); return !!q && q[0] > 0 && q[0] < q[3]; };
  if (detail > 0) {
    // What grows along our road, as its land has it: the sward, long grass from
    // the edge of the asphalt on, how high (of SWARD), but on what is mown in town; and of
    // each other kind so many a metre of road on each side, the more the nearer, in drifts with
    // little between them (DRIFT). Not in a
    // junction's mouth, on a bridge, a bank or a stretch ridden again, on another road,
    // in a house, on water, on a steep cut, nor where snow lies; flowers
    // only where they are out.
    const wet = { fern: 1.3, grass: 0.5, brush: 0.9, weeds: 0.2 }, spring = now.season === 'spring', summer3 = now.season === 'summer', F = now.flowers ? 1 : 0;
    // Tussocks, pale and fine, where it is dry or high; and in summer thistles where nobody mows, and in a cool land spires of willowherb at a wood's edge.
    const pale = S.dry ? 0.7 : S.hill ? 0.35 : 0, umbels = (spring ? 0.7 : 0.2) * F;
    const spires = summer3 && now.cool === 1 ? 0.1 * F : 0, thistle = summer3 ? 0.15 * F * now.cool : 0;
    const heath = S.hill ? { sward: 0.8, grass: 0.6, tussock: 0.6, flowers: 0.8 * F, brush: 0.8 } : { sward: 0.6, grass: 1.2, tussock: 0.4, heather: 5, brush: 0.4 };
    const GROWS = {
      [GRASS]: { sward: 1, grass: 1.4 - pale, tussock: pale, flowers: 0.5 * F, daisies: 0.35 * F, umbels, thistle, weeds: 0.3 },
      [MEADOW]: { sward: 1, grass: 1 - pale / 2, tussock: pale / 2, flowers: 0.55 * F, daisies: 0.5 * F, umbels, weeds: 0.2 },
      [FARM]: { sward: 0.95, grass: 0.8, flowers: 0.2 * F, daisies: 0.15 * F, poppies: summer3 ? 0.4 : 0, umbels: 0.2 * F, thistle, weeds: 0.3 },
      [ORCHARD]: { sward: 0.7, grass: 1, flowers: 0.25 * F, daisies: 0.25 * F },
      [FOREST]: S.dry ? { sward: 0.5, grass: 0.4, tussock: 0.3, brush: 0.5 } : { sward: 0.55, spires, ...wet },
      [SCRUB]: S.dry || S.dunes ? { sward: 0.8, grass: 0.8, tussock: 0.6, thistle, brush: 0.5 } : { sward: 0.9, fern: 0.6, grass: 0.8, brush: 0.7, weeds: 0.2 },
      [HEATH]: heath, [WET]: { sward: 1.1, reed: 1.8, grass: 0.6 }, [VINEYARD]: { sward: 0.6, grass: 0.8, flowers: 0.2 * F },
      [ROCK]: { grass: 0.2, tussock: 0.4 }, [SAND]: { grass: 0.4, tussock: 0.5 },
      [PARK]: { sward: 0.45, grass: 0.4 }, [TOWN]: { sward: 0.4, grass: 0.4 }, [CEMETERY]: { sward: 0.35, grass: 0.4 }, [PITCH]: { grass: 0.2 },
    };
    const TALL = { grass: 0.45, tussock: 0.5, flowers: 0.55, daisies: 0.5, spires: 1.15, thistle: 0.85, umbels: 0.95, poppies: 0.6,
      heather: 0.42, fern: 0.75, reed: 1.7, weeds: 1.05, brush: 0.42 }, SWARD = 0.46;
    // How far from the verge they grow, m, and how much nearer than evenly spread.
    // So far from our road a shore has its reeds, m, and so many a m.
    const SHORES = 16, REEDS = 1.6;
    const OUT = { heather: [11, 1.1], fern: [6, 1.1], brush: [5.5, 1], weeds: [2.6, 1.4], flowers: [6, 1.3], daisies: [5.5, 1.3], spires: [5, 1], grass: [5, 1.5],
      tussock: [5.5, 1.3] }, PLANT_OUT = [3.4, 1.5], SHADE = 0.97;
    // Grass and flowers half in the colour of the ground they stand in, half in
    // that of grass there, so that none is as brown as a wood's floor, a little
    // darker in their own shade (SHADE). Ferns and reeds in their plain one,
    // as much lighter or darker as their land (LAND_OF) is now than in
    // summer, and the rest of that change added; heather purple while it is in bloom.
    const LAND_OF = { fern: FOREST, reed: WET };
    const lum = c => LUMA[0] * c[0] + LUMA[1] * c[1] + LUMA[2] * c[2];
    const tint = Object.fromEntries(SHEETS.filter(x => LAND_OF[x.name]).map(({ name, plain }) => {
      const was = summer(LAND_OF[name]), is = [0, 0, 0];
      for (const n of [0.1, 0.3, 0.5, 0.7, 0.9]) paint(is, LAND_OF[name], n, 0.2, own, now.fields);
      const k = lum(is) / lum(was);
      return [name, plain.map((v, i) => Math.max(0, k * v + is[i] - k * was[i]))];
    }));
    tint.heather = summer3 ? [126, 100, 104] : [104, 88, 70];
    const clear = offWays(0.3), offRails = offWays(0.5, decks), clearOfRoad = offRoad(0.08);
    // How far across a drift of a kind is, m, and what part of the ground is in one: there it stands so much closer, elsewhere hardly
    // any. Reeds, which stand along a shore, and the sward, which only grows higher and lower, have none.
    const DRIFT = { grass: [7, 0.55], flowers: [9, 0.4], umbels: [13, 0.35], poppies: [15, 0.35], heather: [10, 0.6], fern: [12, 0.45], weeds: [16, 0.25], brush: [8, 0.45],
      tussock: [8, 0.5], daisies: [11, 0.3], spires: [14, 0.25], thistle: [18, 0.2] };
    const STRAY = 0.12; // of those outside a drift, so many stand there all the same
    // How thick a kind stands at (x, y), for its many a metre.
    const thick = (kind, x, y) => {
      const [wide, part] = DRIFT[kind] || [];
      if (!wide) return 1;
      const of = seedOf(kind), n = 0.65 * noise(x + of, y - of, wide) + 0.35 * noise(x - of, y + 2 * of, wide * 3.1);
      return Math.max(STRAY, smooth(0.62 - 0.35 * part, 0.68 - 0.35 * part, n)) / part;
    };
    // One of a kind at (x, y), size m high. seed: its own.
    const put = (kind, x, y, size, turn, seed) => {
      if (!mine(x, y) || !clear(x, y) || !offRails(x, y) || !clearOfRoad(x, y) || inHouse(x, y, 0.3) || onYard(x, y) || WATERS.includes(cls.nearest(x, y)) || onQuay(x, y)) return;
      const z = G.at(x, y);
      if (Math.abs(G.at(x + 1, y) - G.at(x - 1, y)) + Math.abs(G.at(x, y + 1) - G.at(x, y - 1)) > 2.2 || snowAt(z) > 0.3) return;
      const green = [0, 0, 0];
      paint(green, GRASS, noise(x, y, 25), 1, own, now.fields);
      const c = tint[kind] || blend(colour(x, y, z, 1, 1, 0).slice(0, 3), green, 0.55).map(u => u * SHADE), v = 0.88 + 0.24 * hash(seed + 3);
      plantAt(kind, x, y, z - 0.03, size, [c[0] * v, c[1] * v, c[2] * v * (0.94 + 0.1 * hash(seed + 7))], turn);
    };
    // Loose stones, in drifts too: so many a metre of road on each side, most in the hills, and in the south.
    const STONES = S.hill ? { [ROCK]: 1.1, [SCRUB]: 0.45, [FOREST]: 0.4, [HEATH]: 0.4, [MEADOW]: 0.28, [GRASS]: 0.22 } : S.dry ? { [ROCK]: 0.8, [SCRUB]: 0.3, [GRASS]: 0.15 } : {};
    // One of r m, half in the ground: six sides and a top, none like another, with moss on some.
    const stone = (x, y, r, seed) => {
      if (!mine(x, y) || inHouse(x, y, r + 0.3) || onYard(x, y) || WATERS.includes(cls.nearest(x, y)) || onQuay(x, y)) return;
      // Nor where it would roll down, or at a brink.
      for (const o of [1, 3]) if (Math.abs(G.at(x + o, y) - G.at(x - o, y)) + Math.abs(G.at(x, y + o) - G.at(x, y - o)) > 1.2 * o) return;
      // All of it clear of every road, not just its middle.
      for (let i = 0; i < 8; i++) {
        const u = x + Math.cos(i * 0.785) * r * 1.3, v = y + Math.sin(i * 0.785) * r * 1.3;
        if (!clear(u, v) || !offRails(u, v) || !clearOfRoad(u, v)) return;
      }
      const z = G.at(x, y), b = blockAt(x, y, DECO, 3), m = meshOf(b, 'deco'), tall = r * (0.5 + 0.5 * hash(seed + 1)), turn = hash(seed + 2) * 6, ids = [];
      const [ra, rb] = own[ROCK], tone = 0.8 + 0.35 * hash(seed + 3), moss = 0.45 * smooth(0.5, 0.9, hash(seed + 4));
      const c = blend(blend(ra, rb, hash(seed + 5)).map(v => v * tone), [92, 104, 60], moss);
      for (const [out, up, open] of [[1, -0.25, 0.55], [0.86, 0.5, 0.9]]) for (let i = 0; i < 6; i++) {
        const a = turn + ((i + 0.5 * hash(seed + i * 3.1 + up)) / 6) * Math.PI * 2, o = r * out * (0.72 + 0.5 * hash(seed + i * 7.7 + out));
        const h = tall * (up + 0.25 * hash(seed + i * 5.3));
        ids.push(m.v(x + Math.cos(a) * o, y + Math.sin(a) * o, z + h, [Math.cos(a), Math.sin(a), 0.25 + up], c, MAT.rock, open));
      }
      ids.push(m.v(x, y, z + tall * (0.85 + 0.3 * hash(seed + 6)), LEVEL, c, MAT.rock, 1));
      for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; m.quad(ids[i], ids[j], ids[6 + j], ids[6 + i]); m.tri(ids[6 + i], ids[6 + j], ids[12]); }
      grow(b, x - r * 1.3, y - r * 1.3, z - tall);
      grow(b, x + r * 1.3, y + r * 1.3, z + tall * 1.3);
    };
    const low = now.season === 'winter' ? 0.6 : now.season === 'spring' ? 0.8 : 1;
    for (let n = 0; n + 1 < road.length; n++) {
      const p = road[n];
      if (!ours(p.d) || twice[n] || deck[n] || onRoad[n] || p.has.track) continue;
      const ax = Math.sin(p.dir), ay = Math.cos(p.dir), rx = Math.cos(p.dir), ry = -Math.sin(p.dir), way = Math.PI / 2 - p.dir;
      for (const e of [-1, 1]) {
        if (mouth[e > 0 ? 1 : 0][n]) continue;
        // In a town from beyond the pavement on.
        const side = beside[n][e > 0 ? 1 : 0], bank = bankOf(n, e), from = p.q.w / 2 + (side?.town && !side.open ? PAVEMENT + 0.2 : 0);
        const place = (t, o) => [p.x + ax * t + rx * e * o, p.y + ay * t + ry * e * o];
        // Along the bank of a water the Low Countries have reeds, with gaps between them; on a quay there are none (put), nor on paving.
        let shore = S.pollards && !inTown[n] ? 1 : SHORES;
        while (shore < SHORES && !WATERS.includes(cls.nearest(...place(0, p.q.w / 2 + shore)))) shore++;
        if (shore < SHORES) for (let j = 0; j < REEDS * ROAD_STEP; j++) {
          const seed = p.no * 97 + (e > 0 ? 53 : 0) + j * 5.3 + 0.4, [x, y] = place(hash(seed + 1) * ROAD_STEP, p.q.w / 2 + shore - 0.4 - 1.5 * hash(seed + 2));
          if (noise(x, y, 34) > 0.42 && cls.nearest(x, y) !== PAVED) put('reed', x, y, TALL.reed * (0.8 + 0.5 * hash(seed + 4)), hash(seed + 5) * Math.PI * 2, seed);
        }
        const at = across(p, e * (from + 1.3)), land = cls.nearest(at[0], at[1]), grows = GROWS[land];
        if (!grows) continue;
        // Not on a bank that begins at the road.
        const falls = o => bank.drop >= 0.7 && o < bank.o1, foot = side?.h > 0;
        // Mown now and then, or not at all: some tens of metres of it alike.
        if (grows.sward && !inTown[n]) for (let j = 0; j < 7; j++) {
          const seed = p.no * 97 + (e > 0 ? 53 : 0) + j * 11.3 + 0.7, row = j < 4 ? 0 : 1;
          const t = ((row ? j - 4 : j) + 0.2 + 0.6 * hash(seed)) * (row ? ROAD_STEP / 3 : ROAD_STEP / 4);
          const o = from + (row ? 0.75 + 0.45 * hash(seed + 2) : 0.34 + 0.26 * hash(seed + 2)), [x, y] = place(t, o);
          if (falls(o) && (row || !foot)) continue; // but at the foot of what rises
          // Here and there it is worn away, or a tuft stands out of it.
          const lush = noise(x + 31, y, 6);
          if (lush < 0.2 + 0.12 * row) continue;
          put('sward', x, y, 0.06 + SWARD * grows.sward * low * (0.4 + 0.75 * noise(x, y, 24) + 0.5 * lush) * (row ? 1.2 : 0.68) * (0.75 + 0.5 * hash(seed + 4)),
            way + (hash(seed + 5) - 0.5) * 0.3 + (e > 0 ? Math.PI : 0), seed);
        }
        const stones = (STONES[land] || 0) * ROAD_STEP * 2.2 * smooth(0.45, 0.62, noise(at[0] - 71, at[1], 19));
        for (let j = 0; j < stones && !inTown[n]; j++) {
          const seed = p.no * 97 + (e > 0 ? 53 : 0) + j * 13.7 + 0.2, far = hash(seed + 8), o = from + 0.5 + 9 * far ** 1.4;
          // The larger the further from the road, and few large ones.
          if (hash(seed) < stones - j && !falls(o)) stone(...place(hash(seed + 9) * ROAD_STEP, o), 0.07 + (0.16 + 0.7 * far) * hash(seed + 10) ** 3, seed);
        }
        let i = 0;
        for (const kind in grows) {
          if (kind === 'sward') continue;
          const [out, near1] = OUT[kind] || PLANT_OUT, many = grows[kind] * ROAD_STEP * thick(kind, ...place(ROAD_STEP / 2, from + 1.5));
          if (!many) continue;
          for (let j = 0; j < many; j++, i++) {
            const seed = p.no * 97 + (e > 0 ? 53 : 0) + i * 7.1;
            if (j + 1 > many && hash(seed) > many - j) break;
            const o = from + 0.5 + out * hash(seed + 2) ** near1, [x, y] = place(hash(seed + 1) * ROAD_STEP, o);
            // Further out than the verge only on the same land, and not in a field.
            if (o > from + 3.9 && (land === FARM || cls.nearest(x, y) !== land)) continue;
            if (!falls(o)) put(kind, x, y, TALL[kind] * (kind === 'reed' ? 1 : low) * (0.7 + 0.6 * hash(seed + 4)), hash(seed + 5) * Math.PI * 2, seed);
          }
        }
      }
    }
    growStreams(W, (kind, x, y, share, turn, seed) => put(kind, x, y, TALL[kind] * share, turn, seed));
  }
}
