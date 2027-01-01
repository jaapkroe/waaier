// The houses of the 3D world (scenery.js): where they stand (house.js
// draws them), how high, beside what, and the streets they face.
import { DRIVES } from '../actors.js';
import { inPolygon } from '../geom.js';
import { BLIND, CHURCHES, FARM, PITCHED, STEEP, homes, house, isChurch, isOld, part } from '../house.js';
import { DRAW, landmarks, pier, piersOf } from '../landmarks.js';
import { made } from '../things.js';
import { lookOf } from './classes.js';
import { MAT, PAVED, SAND, SLABS, SNOWY, TOWN } from './land.js';
import { EX, M } from './levels.js';
import { blend, cellKey, hash, hex } from './maths.js';
import { PAVEMENT } from './sides.js';

const BEACH_BAR = 4000; // m²: more than any house on a beach is large

// The part of a ring where at([x, y]) is over 0, cut off straight.
const halved = (ring, at) => ring.flatMap((b, i) => {
  const a = ring.at(i - 1), u = at(a), v = at(b), t = u / (u - v);
  return [...(u > 0 !== v > 0 ? [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]] : []), ...(v > 0 ? [b] : [])];
});

// A ring with the box round it, its middle and how far it reaches from there.
function ringed(ring) {
  const xs = ring.map(q => q[0]), ys = ring.map(q => q[1]), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return { ring, box, x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, r: Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 };
}
// The buildings the map has in parts.
export function joinParts(W) {
  const { world, near } = W;
  // The parts of buildings, as the map has them (docs/world3d.md,
  // "Houses"): a building's parts (those whose boxes touch) together, off
  // the road as a house is, but only the road and 0.3 m kept clear: a path
  // can squeeze past one (the Golden Gate's round the legs of its towers).
  const buildings = [], touch = (a, b) => a[0] <= b[2] + 0.5 && b[0] <= a[2] + 0.5 && a[1] <= b[3] + 0.5 && b[1] <= a[3] + 0.5;
  for (const [ring, top, bottom = 0, roof = '', rh = 0, fc = '', rc = ''] of world.parts || []) {
    if (!(ring?.length > 2) || !near.inside(ring[0][0], ring[0][1])) continue;
    const q = { ...ringed(ring), top, bottom, map: { roof, rh, fc, rc } }, { box } = q;
    const joins = buildings.filter(g => g.some(o => touch(o.box, box)));
    for (const g of joins) buildings.splice(buildings.indexOf(g), 1);
    buildings.push([...joins.flat(), q]);
  }
  Object.assign(W, { buildings });
}

// Where the streets run, and where houses stand.
export function planStreets(W) {
  const { world, detail, season, DET, S, C, near, road, BUCKET, nearRoad, penAt, fitAt, plantAt, far2, G, snowAt, behind, tracks, offWays } = W;
  // The other roads, every 4 m in buckets of 25 m, to find the street a
  // house or a bench faces; and where cars or trains drive.
  const streets = new Map(), driven = new Map();
  const file = (at, pts, hw) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      for (let t = 0; t < l; t += 4) {
        const x = x0 + ((x1 - x0) * t) / l, y = y0 + ((y1 - y0) * t) / l;
        if (!near.inside(x, y) || far2(x, y) > 520) continue;
        const key = cellKey(Math.floor(x / BUCKET), Math.floor(y / BUCKET));
        (at.get(key) || at.set(key, []).get(key)).push([x, y, hw]);
      }
    }
  };
  for (const [k, surf, pts, bridge] of world.roads || []) {
    const hw = lookOf([k, surf], S).w / 2;
    file(streets, pts, hw);
    if (!bridge && k in DRIVES) file(driven, pts, hw);
  }
  for (const { pts, bridge, gone } of tracks) if (!bridge && !gone) file(driven, pts, 0);
  // The nearest edge of a road within R m of (x, y): how far, and the way to it.
  const toStreet = (x, y, R) => {
    const own = nearRoad(x, y, R);
    let best = own.n >= 0 ? own.d - road[own.n].q.w / 2 : Infinity, to = own.n >= 0 ? [road[own.n].x - x, road[own.n].y - y] : null;
    const r = Math.ceil(R / BUCKET), bx = Math.floor(x / BUCKET), by = Math.floor(y / BUCKET);
    for (let i = bx - r; i <= bx + r; i++) for (let j = by - r; j <= by + r; j++) for (const s of streets.get(cellKey(i, j)) || []) {
      const u = s[0] - x, v = s[1] - y, d = Math.sqrt(u * u + v * v) - s[2];
      if (d < best) { best = d; to = [u, v]; }
    }
    if (!to || best > R) return null;
    const l = Math.hypot(...to) || 1;
    return { d: best, u: [to[0] / l, to[1] / l] };
  };
  // Facing the nearest road: its right side towards it (things.js's dir).
  const facing = (x, y, R = 40) => { const s = toStreet(x, y, R); return s ? Math.atan2(s.u[1], s.u[0]) + Math.PI / 2 : hash(x + y) * Math.PI; };
  // Where the houses stand, in buckets of 25 m: [x, y, cos, sin, half length, half width].
  const built = new Map();
  const inHouse = (x, y, pad = 0, but = null) => { // but: one that does not count
    const bx = Math.floor(x / BUCKET), by = Math.floor(y / BUCKET);
    for (let i = bx - 1; i <= bx + 1; i++) for (let j = by - 1; j <= by + 1; j++) {
      const all = built.get(cellKey(i, j));
      if (all) for (const one of all) {
        const dx = x - one[0], dy = y - one[1], ca = one[2], sa = one[3];
        if (one === but || Math.abs(dx * ca + dy * sa) >= one[4] + pad || Math.abs(-dx * sa + dy * ca) >= one[5] + pad) continue;
        // In its rectangle; of one with an outline of its own, right by its wall, in that.
        const { more, dx: mx = 0, dy: my = 0 } = one.of || {};
        if (pad || !more?.poly || inPolygon([[...more.poly, more.poly[0]].flat()], x - mx, y - my)) return true;
      }
    }
    return false;
  };
  // Whether the middle of a road for cars, or of a railway in use, runs through a rectangle len × wid round (x, y), turned ca, sa; of
  // one with an outline of its own (ring), through that.
  const drivenThrough = (x, y, len, wid, ca, sa, ring = null) => {
    const r = Math.hypot(len, wid) / 2, [i0, i1, j0, j1] = [x - r, x + r, y - r, y + r].map(v => Math.floor(v / BUCKET));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const [px, py] of driven.get(cellKey(i, j)) || []) {
      const dx = px - x, dy = py - y;
      if (Math.abs(dx * ca + dy * sa) < len / 2 && Math.abs(-dx * sa + dy * ca) < wid / 2 && (!ring || inPolygon([[...ring, ring[0]].flat()], px, py))) return true;
    }
    return false;
  };
  // Free ground for a table on a terrace: off the roads, out of the houses and beside a bus stop.
  const stops = (world.points || []).filter(([kind]) => kind === 'bus_stop');
  const free = (x, y) => { const s = toStreet(x, y, 8); return (!s || s.d > 0.6) && !inHouse(x, y, 0.3) && !stops.some(([, a, b]) => Math.hypot(a - x, b - y) < 3); };
  // The ground before a front w m wide paved, from its wall to the pavement or the street where that is `most` m off or nearer (else a
  // lawn): in pieces of a good metre on the ground as it lies; whether it is. at(s, o): the place s m along it, o m out.
  const yards = new Set(), cell = (x, y) => cellKey(Math.round(x), Math.round(y)), onYard = (x, y) => yards.has(cell(x, y));
  // Off every way, and our pavement.
  const clearOfWays = offWays(0), lawn = (x, y) => { const own = nearRoad(x, y, 12); return (own.n < 0 || own.d > road[own.n].q.w / 2 + PAVEMENT) && clearOfWays(x, y); };
  const yard = (at, w, most) => {
    const n = Math.max(1, Math.round(w / 1.25)), P = penAt(...at(w / 2, 1), 'road'), slabs = hex(SLABS), STEP = 0.4;
    // Right up to where the pavement or the street begins.
    const far = Array.from({ length: n + 1 }, (_, i) => {
      for (let o = 0.1; o <= most; o += STEP) if (!lawn(...at((i * w) / n, o))) {
        let [a, b] = [Math.max(0, o - STEP), o];
        for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (lawn(...at((i * w) / n, m))) a = m; else b = m; }
        return a;
      }
      return 0;
    });
    // Nobody lays slabs on a bank, nor up to the brink of one.
    const lies = (i, o) => G.at(...at((i * w) / n, o));
    if (far.some((o, i) => { for (let t = 0; o && t <= o; t += STEP) if (Math.abs(lies(i, t + STEP) - lies(i, t)) * EX > STEEP * STEP) return true; return false; })) return false;
    for (let i = 0; i < n; i++) {
      const rows = far[i] && far[i + 1] ? Math.ceil(Math.max(far[i], far[i + 1]) / 1.25) : 0;
      const on = (a, j) => { const [x, y] = at((a * w) / n, (far[a] * j) / rows); return [x, y, G.at(x, y) + 0.05]; };
      for (let j = 0; j < rows; j++) {
        const q = [on(i, j), on(i, j + 1), on(i + 1, j + 1), on(i + 1, j)];
        P.flat(q, blend(slabs, SNOWY, snowAt(q[0][2]) * 0.85), MAT.slabs);
        for (const [x, y] of q) yards.add(cell(x, y));
      }
    }
    return far.some((o, i) => o && far[i + 1]);
  };
  const stands = []; // [a, b, hw] of the gardens' hedges, walls and fences and the steps before the doors: no car or person stands in one
  const stand = (...a) => { stands.push(a); };
  const ctx = { yard, lawn, stand, pen: penAt, fit: fitAt, plant: plantAt, detail, region: S, land: C, glass: DET.glass, fine: DET.fine, whole: DET.whole,
    furniture: DET.furniture, terrace: free,
    apart: (x, y) => Math.min(toStreet(x, y, 8)?.d ?? 8, behind(x, y)),
    blooms: season !== 'winter' };
  Object.assign(W, { toStreet, facing, drivenThrough, built, inHouse, onYard, stands, ctx });
}

const SQUARE = 2, EYE = 6, EVERY = 8; // m; m over a finished road that one looks from; samples of it between two such places
// The houses and the parts of buildings, where they stand.
export function drawHouses(W) {
  const { world, detail, DET, mine, phase, S, inner, snowAt, near, cls, BUCKET, around, wet, deck, G, penAt, fitAt, road, nearRoad, far2, buildings, toStreet, drivenThrough, built,
    inHouse, offWays, ctx } = W;
  phase('houses');
  // What one knows the road by (landmarks.js): the map's buildings that make room for it, and those it dresses, in a region of their own.
  const marks = landmarks(world, W.kx, M, (x, y) => near.inside(x, y)).map(l => ({ ...l, R: l.dress ? { ...S, ...l.dress.look } : S }));
  const cleared = (x, y) => marks.some(l => l.clear && Math.hypot(x - l.x, y - l.y) < l.clear),
    dressAt = (x, y) => marks.find(l => l.dress && Math.hypot(x - l.x, y - l.y) < l.dress.r), noTree = (x, y) => marks.some(l => Math.hypot(x - l.x, y - l.y) < l.bare);
  // Never on the road: the map's houses and the route's line can lie a few
  // metres apart. How far a footprint stands into the road and pad m beside
  // it, and the bit of road it stands in most; off(x, y): how far a point is
  // from it (0 in it), r: its reach from (x, y). Not where the road passes
  // over it on a bridge, nor where it passes 4 m or more over the road (a
  // bridge's beam across it): top, bottom.
  const into = (x, y, r, off, top = Infinity, bottom = -Infinity, pad = 1.5) => {
    let most = 0, at2 = null;
    around(x, y, r + 12, (p, n) => {
      if ((deck[n] && p.z > top + 2) || p.z + 4 <= bottom) return;
      const by = p.q.w / 2 + pad - off(p.x, p.y);
      if (by > most) { most = by; at2 = p; }
    });
    return { most, at: at2 };
  };
  // A little in: moved off, straight away from the road, and again where
  // that brings it into another bit of it (round a bend), 4 m in all at
  // most; else (far in, in a hairpin) left out: null. hit(dx, dy): into()
  // for it moved by dx, dy; the way to move it, [dx, dy].
  const moveOff = (x, y, hit) => {
    let h = hit(0, 0), dx = 0, dy = 0, moved = 0;
    while (h.most > 0 && moved + h.most <= 4) {
      const p = h.at, rx = Math.cos(p.dir), ry = -Math.sin(p.dir), e = (x + dx - p.x) * rx + (y + dy - p.y) * ry >= 0 ? 1 : -1;
      dx += e * rx * (h.most + 0.2);
      dy += e * ry * (h.most + 0.2);
      moved += h.most + 0.2;
      h = hit(dx, dy);
    }
    return h.most > 0 ? null : [dx, dy];
  };
  // The place's walls and roofs, picked at (x, y), and what each is made of
  // (looks.js's front and roofing); snow on a roof up high.
  const coloursAt = (x, y, z, kin = null, S = W.S) => { // kin: the seed of its row, where a region's are alike
    const own = S.alike ? kin : null, i = Math.floor(hash(own ?? x * 0.37 + y * 1.3) * S.walls.length), j = Math.floor(hash(own === null ? x + y : own * 1.9) * S.roofs.length),
      of = (v, k) => (Array.isArray(v) ? v[k] : v);
    return { wall: hex(S.walls[i]), front: of(S.front, i), roofC: blend(hex(S.roofs[j]), SNOWY, snowAt(z) * 0.85), roofing: of(S.roofing, j) };
  };

  // How far (x, y) is from a ring: 0 in it.
  const offRing = ring => (x, y) => {
    let inside = false, best = Infinity;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j], [bx, by] = ring[i], dx = bx - ax, dy = by - ay;
      if ((by > y) !== (ay > y) && x < ax + ((y - ay) * dx) / dy) inside = !inside;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return inside ? 0 : best;
  };
  // What the road goes through, as the map has it a block: a tower on a bridge (Tower Bridge's), from the deck up, and a building with a
  // passage (landmarks.js's through: [half its width, its height]). Over the road it begins ARCH m, or the passage's height, over that, and
  // below it stands on what is left of it on both sides.
  const ARCH = 7.5;
  function arched(q, z) {
    const off = offRing(q.ring), through = [], way = dressAt(q.x, q.y)?.dress.through;
    around(q.x, q.y, q.r, (p, n) => { if ((way || deck[n]) && off(p.x, p.y) === 0) through.push(p); });
    const p = through[through.length >> 1], [half, high] = way || [p && p.q.w / 2 + 0.8, ARCH], up = p && p.z + high - z;
    if (!p || z + q.bottom > p.z + high || q.top < up + 3) return [q];
    const ca = Math.cos(p.dir), sa = Math.sin(p.dir), side = e => halved(q.ring, ([x, y]) => e * ((x - p.x) * ca - (y - p.y) * sa) - half);
    const legs = [1, -1].map(side).filter(ring => ring.length > 2).map(ring => ({ ...q, ...ringed(ring), bottom: 0, top: up, leg: true, map: { ...q.map, roof: '', rh: 0 } }));
    return [{ ...q, bottom: up }, ...legs];
  }
  // One that is all roof, with nothing of the map's under it (the gate of Tower Bridge on the north bank, the dome of a cinema), has its
  // walls too.
  const walled = (q, _, all) => {
    const under = o => o !== q && (o.bottom < q.bottom || (o.bottom === q.bottom && o.r > q.r)) && offRing(o.ring)(q.x, q.y) === 0;
    return q.bottom > 0 && q.map.rh > q.top - q.bottom - 0.1 && !all.some(under) ? { ...q, bottom: 0 } : q;
  };
  const OFFICE = 55, METAL = hex('#8b969d'), partsOf = { drawn: 0, moved: 0, left: 0, deck: 0 };
  for (const all of buildings) {
    if (all.some(q => cleared(q.x, q.y))) continue;
    const ground = (g, to) => Math.min(...g.flatMap(q => q.ring.map(([x, y]) => G.at(x + to[0], y + to[1]))));
    const box = g => [Math.min(...g.map(q => q.box[0])), Math.min(...g.map(q => q.box[1])), Math.max(...g.map(q => q.box[2])), Math.max(...g.map(q => q.box[3]))];
    // Where our road crosses a bridge through a building's parts, a slab 3 m
    // thick or less, from level with the road to 15 m over it, is that
    // bridge's deck as the map has it (the Golden Gate's between and round
    // the legs of its towers, at the map's 73 m, 11 m over our path): the
    // road and the bridge's other roads draw it, so it is left out.
    const z = ground(all, [0, 0]), [bx0, by0, bx1, by1] = box(all), zs = [];
    around((bx0 + bx1) / 2, (by0 + by1) / 2, Math.hypot(bx1 - bx0, by1 - by0) / 2, (p, n) => {
      if (deck[n] && p.x >= bx0 && p.x <= bx1 && p.y >= by0 && p.y <= by1) zs.push(p.z);
    });
    const g = all.filter(q => !(q.bottom > 0 && q.top - q.bottom <= 3 && zs.some(zr => z + q.bottom >= zr - 2 && z + q.bottom <= zr + 15)))
      .map(walled).flatMap(q => arched(q, z));
    partsOf.deck += all.length - g.length;
    if (!g.length) continue;
    const [x0, y0, x1, y1] = box(g);
    const to = moveOff((x0 + x1) / 2, (y0 + y1) / 2, (dx, dy) => {
      let worst = { most: 0 };
      for (const q of g) {
        const off = offRing(q.ring), h = into(q.x + dx, q.y + dy, q.r, (x, y) => off(x - dx, y - dy), z + q.top, q.bottom > 0 ? z + q.bottom : -Infinity, 0.3);
        if (h.most > worst.most) worst = h;
      }
      return worst;
    });
    if (!to) { partsOf.left += g.length; continue; }
    if (to[0] || to[1]) partsOf.moved += g.length;
    partsOf.drawn += g.length;
    const z0 = ground(all, to), cx = (x0 + x1) / 2 + to[0], cy = (y0 + y1) / 2 + to[1], whole = dressAt(cx, cy), own = coloursAt(cx, cy, z0, null, whole?.R),
      // An office of today, as high and as wide as that and flat on top, is of metal and glass, not of what the place builds of.
      { wall, front, roofC } = g.some(q => q.top > OFFICE && q.r > 15 && /^(flat)?$/.test(q.map.roof)) ? { ...own, wall: METAL, front: null } : own;
    // By a bridge it keeps to the bridge's height, not its own.
    const dress = whole?.dress, foot = zs.length ? null : z0, P = mine(cx, cy) && penAt(cx, cy, 'near', foot);
    const F = P && !dress?.solid && foot !== null && far2(cx, cy) < DET.glass ? fitAt(cx, cy, foot) : null;
    const rise = (x, y) => (foot === null ? G.at(x, y) : z0 + (G.at(x, y) - z0) * EX),
      covered = (x, y, z) => g.some(q => z > z0 + q.bottom && z < z0 + q.top && offRing(q.ring)(x - to[0], y - to[1]) === 0);
    for (const q of g) {
      const ring = q.ring.map(([x, y]) => [x + to[0], y + to[1]]), [qx, qy] = [q.x + to[0], q.y + to[1]];
      // High walls of stone are of dressed stone, smooth.
      // A part with a mark of its own looks as that says, over the whole's; its crown is what lies from so high up on.
      const mark = dressAt(qx, qy) || whole, its = mark === whole ? { wall, front, roofC } : coloursAt(qx, qy, z0, null, mark.R), crown = mark?.dress.crown;
      const of = made(its.front === 'stone' && q.top - q.bottom > 11 ? 'plaster' : its.front), region = mark?.dress.look ? mark.R : S;
      const R = isOld(region, { ht: q.top, more: q.map }) ? region : null;
      const more = { ...q.map, ...mark?.dress.more, ...(crown && q.bottom >= crown.from ? crown.more : null) };
      if (P) part(P, ring, q.bottom > 0 ? z0 + q.bottom : z0 - 0.3, z0 + q.top, more, its.wall, its.roofC, q.bottom > 0,
        { of, F: mark?.dress.solid || q.leg ? null : F, rise, covered, R });
      const key = cellKey(Math.floor(qx / BUCKET), Math.floor(qy / BUCKET));
      (built.get(key) || built.set(key, []).get(key)).push([qx, qy, 1, 0, (q.box[2] - q.box[0]) / 2, (q.box[3] - q.box[1]) / 2]);
    }
  }

  // A rectangle len × wid round (x, y), turned ca, sa: how far a point is from it.
  const offBox = (x, y, len, wid, ca, sa) => (px, py) => {
    const dx = px - x, dy = py - y, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
    return Math.hypot(Math.max(0, Math.abs(u) - len / 2), Math.max(0, Math.abs(v) - wid / 2));
  };
  // Nor on another road near ours: a house is a rectangle here, which it often is not in life, and the map does not have the
  // road's width. The side of it that stands in one is set back to its edge, up to SET of it. Gives [x, y, len, wid]; as it was
  // where that is not enough: a path goes in at its wall, as through a gate; where cars or trains drive through it is no house (drivenThrough).
  const SET = 0.45, setBack = (x, y, len, wid, ca, sa) => {
    let [u0, u1, v0, v1] = [-len / 2, len / 2, -wid / 2, wid / 2];
    // Mostly no road comes near it.
    if (offWays(0.21 + Math.hypot(len, wid) / 2)(x, y)) return [x, y, len, wid];
    const clear = offWays(0.2), row = (a, b, at) => {
      for (let k = 0, n = Math.max(2, Math.ceil(b - a)); k <= n; k++) if (!at(a + ((b - a) * k) / n)) return false;
      return true;
    };
    const on = (u, v) => clear(x + u * ca - v * sa, y + u * sa + v * ca);
    for (let turn = 0; turn < 3; turn++) {
      const sides = [m => row(v0, v1, v => on(u0 + m, v)), m => row(v0, v1, v => on(u1 - m, v)), m => row(u0, u1, u => on(u, v0 + m)), m => row(u0, u1, u => on(u, v1 - m))];
      if (sides.every(free => free(0))) break;
      const deep = sides.map((free, i) => { for (let m = 0; m <= SET * (i < 2 ? len : wid); m += 0.25) if (free(m)) return m; return Infinity; });
      const best = deep.reduce((a, m, i) => (m > 0 && m < deep[a] ? i : a), deep.findIndex(m => m > 0));
      if (deep[best] === Infinity) return [x, y, len, wid];
      if (best === 0) u0 += deep[0]; else if (best === 1) u1 -= deep[1]; else if (best === 2) v0 += deep[2]; else v1 -= deep[3];
    }
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    return [x + u * ca - v * sa, y + u * sa + v * ca, u1 - u0, v1 - v0];
  };
  // Whether an outline is clear of the other roads all round.
  const offStreets = ring => {
    const clear = offWays(0.2);
    return ring.every((b, i) => {
      const a = ring.at(i - 1), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let k = 0; k < n; k++) if (!clear(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)) return false;
      return true;
    });
  };
  const houses = { kept: 0, moved: 0, left: 0 }, stand = [];
  // The houses nearest the route, as many as the detail builds: out to
  // where the last of them stands.
  const houseOffs = (world.houses || []).map(h => (near.inside(h[0], h[1]) ? far2(h[0], h[1]) : 1e9)).sort((a, b) => a - b);
  const housesTo = houseOffs.length > DET.houses ? houseOffs[DET.houses - 1] : Infinity;
  let taken = 0;
  // A place of worship close by a church of the map is its parish's office.
  const churches = (world.houses || []).filter(h => CHURCHES.has(h[7])), office = (x, y) => churches.some(h => Math.hypot(h[0] - x, h[1] - y) < 60);
  // What the map draws on a beach as wide as a street block, of no height, is the ground a beach bar rents, and no house (Rio's: 244 by 54 m).
  const onBeach = ([x, y, l, w, , , , , more = {}]) => l * w > BEACH_BAR && !more.h && !more.f && cls.nearest(x, y) === SAND;
  for (const its of world.houses || []) {
    const [mx, my] = its;
    if (!near.inside(mx, my) || far2(mx, my) > housesTo || taken >= DET.houses || cleared(mx, my) || onBeach(its)) continue;
    taken++;
    const mark = dressAt(mx, my), { len: long = its[2], wid: across = its[3], ht = its[5], roof = its[6], kind = its[7] } = mark?.dress || {}, ang = its[4],
      more = { ...its[8], ...mark?.dress.more };
    if (more.use === 'church' && !CHURCHES.has(kind) && office(mx, my)) more.use = '';
    // As its region builds, in the heart of a town as that does.
    const ca = Math.cos(ang), sa = Math.sin(ang), R = mark?.R || (S.inner && inner(mx, my) ? S.inner : S);
    // One drawn by its own outline, as house.js does it where it is no church, no row of homes and has no pitched roof, is set back only
    // where that stands in a road, and is then cut off there with it.
    const outlined = (roof ? !PITCHED.has(roof) : long * across >= 300) && !isChurch(kind, more, long * across)
      && homes(R, { len: long, wid: across, kind, more }) < 2, ring = outlined && more.poly || null;
    const gives = (far2(mx, my) < 80 || drivenThrough(mx, my, long, across, ca, sa, ring)) && !(ring && offStreets(ring));
    const [hx0, hy0, len, wid] = gives ? setBack(mx, my, long, across, ca, sa) : [mx, my, long, across];
    if (more.poly && (len < long || wid < across)) {
      for (const [a, b, r] of [[ca, sa, len], [-sa, ca, wid], [-ca, -sa, len], [sa, -ca, wid]]) more.poly = halved(more.poly, ([x, y]) => r / 2 + (x - hx0) * a + (y - hy0) * b);
      if (more.poly.length < 3) more.poly = undefined;
    }
    // A church's tower stands out beyond its west end, and its choir beyond the other.
    const churchy = kind !== 'chapel' && isChurch(kind, more, len * wid);
    const tower = churchy ? Math.max(1.6 * Math.max(4.5, Math.min(8, wid * 0.5)), 0.65 * wid) : kind === 'chapel' ? 1 : 0;
    // With its eaves (its region's) at normal and high.
    const eaves = detail > 0 ? 2 * S.eaves : 0, top = G.at(hx0, hy0) + ht, L = len + tower + eaves, W = wid + eaves;
    const own = ring && more.poly && offRing(more.poly), off = own ? (dx, dy) => (x, y) => own(x - dx, y - dy) : (dx, dy) => offBox(hx0 + dx, hy0 + dy, L, W, ca, sa);
    const to = moveOff(hx0, hy0, (dx, dy) => into(hx0 + dx, hy0 + dy, Math.hypot(L, W) / 2, off(dx, dy), top));
    const there = to && own && more.poly.map(([x, y]) => [x + to[0], y + to[1]]);
    if (!to || (!mark && drivenThrough(hx0 + to[0], hy0 + to[1], len, wid, ca, sa, there))) { houses.left++; continue; }
    if (to[0] || to[1]) houses.moved++;
    houses.kept++;
    const x = hx0 + to[0], y = hy0 + to[1], key = cellKey(Math.floor(x / BUCKET), Math.floor(y / BUCKET)), is = [x, y, ca, sa, len / 2, wid / 2];
    (built.get(key) || built.set(key, []).get(key)).push(is);
    is.of = { x, y, len, wid, ang, ht, roof: own ? roof || 'flat' : roof, guess: own && !roof, outlined: !!own, kind, more, dx: to[0], dy: to[1], seed: x * 0.37 + y * 1.3,
      near: far2(x, y), kin: null, R };
    is.home = !BLIND.has(kind) && !FARM.has(kind) && !churchy && len * wid < 600;
    stand.push(is);
  }
  // In the water, or out in it with water both sides but no hall on an island, or a works building by it (a lock's): of concrete,
  // with a flat top.
  const inWater = ({ x, y, len, wid, kind }) => {
    const r = Math.max(len, wid) / 2 + 6, wa = (a, c) => wet(cls.nearest(x + a, y + c));
    return wet(cls.nearest(x, y)) || (r < 20 && ((wa(r, 0) && wa(-r, 0)) || (wa(0, r) && wa(0, -r)))) || (kind === 'service' && (wa(r, 0) || wa(-r, 0) || wa(0, r) || wa(0, -r)));
  };
  const piers = piersOf(stand.filter(one => Math.max(one[4], one[5]) < 6 && one.of.near < 60 && inWater(one.of)));
  // Whether nobody who rides sees a wall, a side of house.js's up to `top`, as the back of a block: from nowhere on the finished roads in reach,
  // EYE m over them, is there a line to the top of its middle or its ends over which no house stands. roofs: how high they come, by squares.
  const roofs = new Map(), square = (x, y) => cellKey(Math.floor(x / SQUARE), Math.floor(y / SQUARE));
  if (detail) for (const [x, y, ca, sa, hl, hw, { more, ht, dx, dy }] of stand.map(one => [...one, one.of])) {
    const ring = more.poly && [[...more.poly, more.poly[0]].flat()], top = G.at(x, y) + ht, n = Math.ceil((2 * hl) / SQUARE), m = Math.ceil((2 * hw) / SQUARE);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const u = ((i + 0.5) / n) * 2 * hl - hl, v = ((j + 0.5) / m) * 2 * hw - hw, px = x + u * ca - v * sa, py = y + u * sa + v * ca, k = square(px, py);
      if (!ring || inPolygon(ring, px - dx, py - dy)) roofs.set(k, Math.max(roofs.get(k) ?? -Infinity, top));
    }
  }
  const hidden = (side, top) => {
    const spots = (side.w > 12 ? [0.1, 0.5, 0.9] : [0.5]).map(t => side.at(side.w * t, 1.5, top)), [x0, y0] = spots[0];
    let seen = false;
    around(x0, y0, DET.glass, (p, n) => {
      if (seen || n % EVERY || (p.x - x0) * side.n[0] + (p.y - y0) * side.n[1] < 0) return;
      seen = spots.some(([x, y, z]) => {
        const dx = p.x - x, dy = p.y - y, by = SQUARE / Math.hypot(dx, dy);
        for (let t = 0; t < 1; t += by) if (roofs.get(square(x + dx * t, y + dy * t)) > z + (p.z + EYE - z) * t) return false;
        return true;
      });
    });
    return !seen;
  };
  // Those that stand against each other are a row: of one height and shape,
  // by the seed of the first of them (the southernmost), and turned with
  // their eaves to the street. against(one, k): the home at its side k (house.js's party).
  const OUT = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const against = (one, k) => {
    const [hx, hy, ca, sa, l, w] = one, [u, v] = [OUT[k][0] * (l + 0.7), OUT[k][1] * (w + 0.7)], x = hx + u * ca - v * sa, y = hy + u * sa + v * ca,
      bx = Math.floor(x / BUCKET), by = Math.floor(y / BUCKET);
    for (let i = bx - 1; i <= bx + 1; i++) for (let j = by - 1; j <= by + 1; j++) for (const o of built.get(cellKey(i, j)) || []) {
      if (o === one || !o.home) continue;
      const dx = x - o[0], dy = y - o[1], turn = Math.abs(Math.sin(2 * (one.of.ang - o.of.ang)));
      if (turn < 0.35 && Math.abs(dx * o[2] + dy * o[3]) < o[4] && Math.abs(-dx * o[3] + dy * o[2]) < o[5]) return o;
    }
    return null;
  };
  const first = one => { while (one.up) one = one.up; return one; };
  for (const one of stand) if (one.home && one.of.near < 2 * Math.max(DET.glass, 60)) {
    one.party = OUT.map((_, k) => against(one, k));
    for (const o of one.party) if (o) { const [a, b] = [first(one), first(o)]; if (a !== b) { if (a[1] < b[1] || (a[1] === b[1] && a[0] < b[0])) b.up = a; else a.up = b; } }
  }
  for (const one of stand) {
    const h = one.of;
    if (!mine(h.x, h.y)) continue;
    if (piers.has(one)) { barrier(one, piers.get(one)); continue; }
    h.kin = first(one).of.seed;
    h.party = (one.party || []).map(Boolean);
    const pitched = h.roof ? h.roof !== 'flat' : !h.more.poly || h.len * h.wid < 300;
    // One of a row, deeper than it is wide: its ridge along the street, but where they stand with their gables to it.
    if (!h.R.gables && pitched && (h.party[0] || h.party[2]) && !(h.party[1] || h.party[3]) && h.wid < 12) {
      const [a, b, c, d] = h.party;
      Object.assign(h, { len: h.wid, wid: h.len, ang: h.ang + Math.PI / 2, party: [b, c, d, a] });
    }
    // A long one is a row itself, as far off as one sees that.
    const n = !h.outlined && h.near < (detail ? 1.5 * DET.glass : DET.whole) ? homes(h.R, h) : 1, ca = Math.cos(h.ang), sa = Math.sin(h.ang);
    for (let k = 0; k < n; k++) {
      const u = (k - (n - 1) / 2) * (h.len / n), x = h.x + u * ca, y = h.y + u * sa;
      draw({ ...h, x, y, len: h.len / n, ang: h.ang, seed: h.seed + k * 13.7, party: n > 1 ? [h.party[0], k < n - 1 || h.party[1], h.party[2], k > 0 || h.party[3]] : h.party,
        more: n > 1 ? { ...h.more, poly: undefined } : h.more, one });
    }
  }
  // Of one in a row the street it faces is that before its front or its back, the nearest, and not one round the corner, which can lie
  // nearer to the middle of a deep one. As toStreet's, from its middle.
  function frontOf({ x, y, len, wid, party }, at) {
    let best = null;
    if (party?.some(Boolean)) for (const [k, [u, v]] of OUT.entries()) {
      if (party[k] || party[(k + 2) % 4]) continue;
      const r = k % 2 ? len / 2 : wid / 2, p = at(u * r, v * r), n = [(p[0] - x) / r, (p[1] - y) / r], s = toStreet(...p, 45);
      if (s && s.u[0] * n[0] + s.u[1] * n[1] > 0.5 && s.d + r < (best?.d ?? Infinity) + (best ? r - best.r : 0)) best = { d: s.d + r, u: n, r };
    }
    return best;
  }
  // Draws one, on the ground as it lies there: all its heights are from the lowest it has round it (z0), as drawn, EX as high.
  function draw(h) {
    const { x, y, len, wid, ang, kind, one } = h, ca = Math.cos(ang), sa = Math.sin(ang), L = len / 2, half = wid / 2, at = (u, v) => [x + u * ca - v * sa, y + u * sa + v * ca];
    const spots = [[-L, -half], [0, -half], [L, -half], [L, 0], [L, half], [0, half], [-L, half], [-L, 0]], lies = spots.map(([u, v]) => G.at(...at(u, v))),
      low = Math.min(...lies), z0 = low - 0.3;
    const rise = (px, py) => z0 + (G.at(px, py) - z0) * EX, high = z0 + (Math.max(...lies) - z0) * EX;
    const to = detail > 0 || h.near < DET.glass ? frontOf(h, at) || toStreet(x, y, 45) : null, street = to?.u || null;
    // Its ground floor a step over the ground on its street's side; never so low that a hill behind it reaches its eaves.
    const reach = street ? Math.abs(street[0] * ca + street[1] * sa) * L + Math.abs(-street[0] * sa + street[1] * ca) * half : 0;
    const before = street ? Math.max(...[-0.7, 0, 0.7].map(k => rise(x + street[0] * reach - street[1] * k * L, y + street[1] * reach + street[0] * k * L))) : high;
    const floor = Math.max(z0 + 0.45, Math.min(before + 0.16, high + 0.16), high + 1.9 - Math.max(2.8, h.ht || 5));
    const k = cls.nearest(x, y);
    house(h.R === S ? ctx : { ...ctx, region: h.R }, Object.assign(h, { z0, rise, floor, wet: inWater(h), ...coloursAt(x, y, z0, h.kin, h.R), street, gap: to ? to.d - reach : 40,
      town: k === TOWN || k === PAVED,
      covered: (px, py) => inHouse(px, py, 0, one), hidden: side => hidden(side, low + (h.ht || 6)) }));
  }
  // A pier of a storm barrier, square to our road and as high over it as it is, and the gate from it to the next.
  function barrier(one, next) {
    const { x, y, ang, len, wid, near: off } = one.of, { n } = nearRoad(x, y, off + 12), p = road[n];
    const a = Math.atan2(Math.cos(p.dir), Math.sin(p.dir)), z0 = G.at(x, y) - 0.4, along = Math.abs(Math.cos(ang - a)) > 0.7;
    pier({ P: penAt(x, y, 'near', z0), F: off < DET.glass ? fitAt(x, y, z0) : null }, { x, y, l: along ? len : wid, w: along ? wid : len, ang: a, z0,
      zr: z0 + (p.z - z0) * EX, side: (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir) > 0 ? 1 : -1, next });
  }
  for (const { x, y, ang = 0, draw: how, clear, text } of marks) {
    if (!how || !mine(x, y)) continue;
    const spots = [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].map(([a, b]) => G.at(x + a, y + b)), z0 = Math.min(...spots) - 0.3, turn = (ang * Math.PI) / 180;
    if (clear < 20) { const key = cellKey(Math.floor(x / BUCKET), Math.floor(y / BUCKET));
      (built.get(key) || built.set(key, []).get(key)).push([x, y, 1, 0, clear * 0.7, clear * 0.7]); }
    DRAW[how]({ P: penAt(x, y, 'near', z0), F: far2(x, y) < 2 * DET.glass ? fitAt(x, y, z0) : null },
      { x, y, ang: turn, z0, text, rise: (px, py) => z0 + (G.at(px, py) - z0) * EX });
  }
  Object.assign(W, { partsOf, houses, cleared, noTree });
}
