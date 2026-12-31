// The ground of the 3D world (scenery.js): its colours, its tiles near the
// road, the far ground and the far view.
import { crowns } from './crowns.js';
import { CLASS, FARM, FOREST, GRASS, HEATH, LAND_MAT, MEADOW, paint, ROCK, SCRUB, SEA, SNOW, WATER, WATER_MAT, fieldAt } from './land.js';
import { EX, FAR_BLOCK, TILE, VIEW_BLOCK } from './levels.js';
import { noise, smooth } from './maths.js';
import { WALL } from './quays.js';
import { FINE } from './small.js';

// How steep (1 less the upward part of the way it faces) land can be and still be tilled, some 26°: steeper farmland is meadow.
const TILLED = 0.1;

// How far the land lies from our road, and so how fine it is.
export function sizeTiles(W) {
  const { world, DET, piece, some, near, dist } = W;
  // How far each sample is from the road: exactly near it, beyond that as
  // a chamfer, in two sweeps of the grid (a few % too far at most).
  const reach = dist.slice();
  {
    const w = near.w, c1 = near.cell, c2 = near.cell * Math.SQRT2;
    for (let j = 0; j < near.h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i;
      let v = reach[k];
      if (i > 0) v = Math.min(v, reach[k - 1] + c1);
      if (j > 0) { v = Math.min(v, reach[k - w] + c1); if (i > 0) v = Math.min(v, reach[k - w - 1] + c2); if (i < w - 1) v = Math.min(v, reach[k - w + 1] + c2); }
      reach[k] = v;
    }
    for (let j = near.h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
      const k = j * w + i;
      let v = reach[k];
      if (i < w - 1) v = Math.min(v, reach[k + 1] + c1);
      if (j < near.h - 1) { v = Math.min(v, reach[k + w] + c1); if (i < w - 1) v = Math.min(v, reach[k + w + 1] + c2); if (i > 0) v = Math.min(v, reach[k + w - 1] + c2); }
      reach[k] = v;
    }
  }
  // Of a piece the near ground reaches its margin from the route, and the
  // far ground lies beyond (and under) it.
  const edge = (piece && world.piece?.margin) || Infinity;
  const far2 = (x, y) => {
    const i = Math.floor((x - near.x0) / near.cell), j = Math.floor((near.y1 - y) / near.cell);
    return i < 0 || j < 0 || i >= near.w || j >= near.h ? 1e9 : reach[j * near.w + i];
  };

  // How far each tile is from the road, which sets how fine it is.
  const tw = Math.ceil((near.w - 1) / TILE), th = Math.ceil((near.h - 1) / TILE);
  const tileFar = new Float32Array(tw * th).fill(1e9);
  for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
    let v = 1e9;
    for (let j = tj * TILE; j <= Math.min(near.h - 1, (tj + 1) * TILE); j++) {
      for (let i = ti * TILE; i <= Math.min(near.w - 1, (ti + 1) * TILE); i++) v = Math.min(v, reach[j * near.w + i]);
    }
    tileFar[tj * tw + ti] = v;
  }
  const [c1, c2, c4] = DET.cells, stepOf = far => (far < c1 ? 1 : far < c2 ? 2 : far < c4 ? 4 : 8);
  const tileStep = (ti, tj) => (ti < 0 || tj < 0 || ti >= tw || tj >= th ? 0 : stepOf(tileFar[tj * tw + ti]));
  // Whether anything in a tile may be the piece's own to draw: nothing is made in the others. SPILL: how far what is made in one can lie over its edge.
  const SPILL = near.cell, own = Uint8Array.from(tileFar, (_, n) => {
    const x = near.x(n % tw * TILE), y = near.y(Math.floor(n / tw) * TILE), side = TILE * near.cell + SPILL;
    return some([x - SPILL, y - side, x + side, y + SPILL]);
  }), tileOwn = (ti, tj) => ti >= 0 && tj >= 0 && ti < tw && tj < th && !!own[tj * tw + ti];
  // Whether a box [x0, y0, x1, y1] comes in one of those.
  const inOwn = ([x0, y0, x1, y1]) => {
    const [i0, j0, i1, j1] = [x0 - near.x(0), near.y(0) - y1, x1 - near.x(0), near.y(0) - y0].map(v => Math.floor(v / (TILE * near.cell)));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (tileOwn(i, j)) return true;
    return false;
  };
  Object.assign(W, { reach, edge, far2, tw, th, tileFar, tileStep, tileOwn, inOwn });
}

// How open water inland lies to the wind: the sea all.
const INLAND = 0.94;
// What colour the ground has, of what it is, and how open it lies.
export function mixColours(W) {
  const { world, S, DET, hill, now, own, snowAt, near, far, view, cls, wet, levelBy, waterAt } = W, crown = crowns(S, now);
  const bare = CLASS[W.stretches.find(s => s[2].bare)?.[2].bare || S.bare];
  // The colour of the ground round (x, y), over `foot` m each way: its
  // classes of the material of the one at (x, y) (so the colour is that
  // material's, for its picture: docs/world3d.md, "Materials"), a slope too
  // steep for grass, and snow up high.
  // What stands more than `over` m over the water is its bank.
  // Beyond the classes near by it is of what covers the land far off (cover.js); a wood where no trees stand (DET.woods off our
  // road) has the colour of its crowns (crowns.js).
  const acc = [0, 0, 0], ks = new Int8Array(9);
  // What the land is of that lies nearest to a place in the water: in the hills what stands up out of that is its stony bed.
  const shoreOf = (x, y) => {
    for (let r = 5; r <= 40; r += 5) for (let k = 0; k < 8; k++) {
      const by = cls.nearest(x + r * Math.cos((k * Math.PI) / 4), y + r * Math.sin((k * Math.PI) / 4));
      if (by >= 0 && !wet(by)) return by === ROCK ? bare : by;
    }
    return bare;
  };
  // bare: without its rock and snow, which the shader adds (view/relief.js).
  const colour = (x, y, z, foot, nz, dRoad, over = Infinity, bareOf = false) => {
    acc[0] = acc[1] = acc[2] = 0;
    const wx = (noise(x, y, 14) - 0.5) * 6, wy = (noise(y + 50, x, 14) - 0.5) * 6;
    let wild = 0, water = 0, outside = 0, n = 0;
    const n25 = noise(x, y, 25);
    let field = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const u = x + a * foot + wx, v = y + b * foot + wy;
      let k = cls.nearest(u, v);
      if (k < 0 && world.wide) k = world.wide.nearest(u, v);
      if (k < 0) { outside++; k = far?.cls?.nearest(u, v) ?? -1; if (k < 0) k = view?.cls?.nearest(u, v) ?? -1; if (k < 0) k = MEADOW; }
      // Far out the classes are coarse, and the sea's reach over the foot of a hill on the other shore: what stands over it is land.
      if (k === SEA && z > 4 && !near.inside(x, y)) k = GRASS;
      if (k === ROCK) k = bare;
      if (k === FARM && 1 - nz > TILLED) k = MEADOW;
      if (k === FOREST || k === MEADOW || k === GRASS || k === SCRUB || (k === HEATH && hill)) wild++;
      if (wet(k)) water++;
      ks[n++] = k;
    }
    // In front of a quay's wall, and down behind it, it is water, however the map's cells lie there.
    const quay = water < 9 ? W.quayAt?.(x, y) : null;
    if (quay && quay[0] < WALL && z < quay[2] + 0.3) {
      ks.fill(WATER);
      water = 9;
    }
    // Water lies level: what is higher or lower than it is its bank, of the land round it; out on it by more than a hand.
    if (water && near.inside(x, y)) {
      const up = z - (waterAt(x, y) ?? levelBy(x, y) ?? -Infinity);
      const dry = up < over && (Math.abs(up) < 0.06 * foot || (water === 9 && up > -0.4 && up < 0.12)) ? null : ks.find(k => !wet(k)) ?? (hill ? bare : shoreOf(x, y));
      if (dry !== null) {
        ks.forEach((k, i) => { if (wet(k)) ks[i] = dry; });
        water = 0;
      }
    }
    // In water or by more of it than of land it is water, of only its colours.
    const land = ks[4], sea = wet(land) || water > 4, mat = sea ? 0 : LAND_MAT[land];
    n = 0;
    for (const k of ks) if (LAND_MAT[k] === mat) n++;
    const crowned = land === FOREST && dRoad > DET.woods ? crown(z) : null;
    if (crowned) for (let i = 0; i < 3; i++) acc[i] = crowned[i] * (0.86 + 0.28 * n25);
    else for (const k of ks) if (LAND_MAT[k] === mat) paint(acc, k, k === FARM ? ((field = field < 0 ? fieldAt(x, y) : field) + 0.5) / 5 : n25, 1 / n, own, now.fields);
    const steep = 1 - nz;
    let rock = wild === 9 && dRoad > 45 ? smooth(0.5, 0.85, steep) : 0;
    // Nothing grows on a face: beside a road in the hills too it is rock.
    if (hill && !sea && dRoad <= 45) rock = Math.max(rock, smooth(0.32, 0.5, steep));
    if (bareOf) rock = 0;
    else if (outside) rock = Math.max(rock, Math.min(1, smooth(2250, 2500, z) + smooth(0.35, 0.6, steep)) * (outside / 9));
    // No snow on the water.
    const snow = sea || bareOf ? 0 : snowAt(z, steep);
    // The place's own rock, in its two tones.
    const [ra, rb] = own[ROCK];
    for (let i = 0; i < 3; i++) {
      acc[i] += (ra[i] + (rb[i] - ra[i]) * n25 - acc[i]) * rock;
      acc[i] += (243 - acc[i]) * snow;
    }
    return [acc[0], acc[1], acc[2], sea ? WATER_MAT : LAND_MAT[snow > 0.5 ? SNOW : rock > 0.5 ? ROCK : land], sea && !ks.includes(SEA) ? INLAND : 1];
  };
  Object.assign(W, { colour });
}

// The near ground, tile by tile.
export function drawGround(W) {
  const { DET, piece, mine, phase, near, dist, ground, small, blockAt, meshOf, grow, reach, edge, tw, th, tileStep, tileOwn, colour } = W;
  phase('ground');
  const gi = (i, j) => ground[Math.min(near.h - 1, Math.max(0, j)) * near.w + Math.min(near.w - 1, Math.max(0, i))];
  for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
    if (!tileOwn(ti, tj)) continue;
    const s = tileStep(ti, tj);
    const run = (a, b) => { const out = []; for (let v = a; v < b; v += s) out.push(v); out.push(b); return out; };
    const is = run(ti * TILE, Math.min(near.w - 1, (ti + 1) * TILE)), js = run(tj * TILE, Math.min(near.h - 1, (tj + 1) * TILE));
    // A piece's own: each square with a corner of its own, so its edge
    // overlaps the next piece's a little, with no gap between.
    const own = piece ? js.map(j => is.map(i => mine(near.x(i), near.y(j)) && reach[j * near.w + i] <= edge)) : null;
    if (own && !own.some(r => r.includes(true))) continue;
    const ours4 = (r, q) => !own || own[r][q] || own[r][q + 1] || own[r + 1][q + 1] || own[r + 1][q];
    // Where the next tile is coarser, the corners on their edge lie on the line between that one's: no crack shows.
    const edges = [[is[0], tileStep(ti - 1, tj)], [is.at(-1), tileStep(ti + 1, tj)], [js[0], tileStep(ti, tj - 1)], [js.at(-1), tileStep(ti, tj + 1)]];
    const high = (i, j) => {
      for (const [n, [edge, S]] of edges.entries()) if (S > s && (n < 2 ? i : j) === edge) {
        const [k, all, z] = n < 2 ? [j, js, q => gi(i, q)] : [i, is, q => gi(q, j)], a = all[0] + Math.floor((k - all[0]) / S) * S, b = Math.min(all.at(-1), a + S);
        if (k > a) return (z(a) * (b - k) + z(b) * (k - a)) / (b - a);
      }
      return gi(i, j);
    };
    const b = blockAt(near.x(ti * TILE + TILE / 2), near.y(tj * TILE + TILE / 2));
    const m = meshOf(b, 'near'), close = meshOf(b, 'close'), plain = meshOf(b, 'plain');
    const ids = [];
    const e = s * near.cell;
    for (const j of js) {
      const row = [];
      for (const i of is) {
        // Under the road's sides where those lie over it.
        const x = near.x(i), y = near.y(j), low = small.id(i * FINE, j * FINE), z = low < 0 ? high(i, j) : Math.min(high(i, j), small.drawn[low]);
        let nx = -((gi(i + s, j) - gi(i - s, j)) * EX) / (2 * e), ny = ((gi(i, j + s) - gi(i, j - s)) * EX) / (2 * e), nz = 1;
        const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
        const c = colour(x, y, z, Math.max(2.5, e / 2), nz, dist[j * near.w + i]);
        row.push(m.v(x, y, z, [nx, ny, nz], c, c[3], c[4]));
        grow(b, x, y, z);
      }
      ids.push(row);
    }
    // A point of the small cells, by its number in the lattice of them.
    const made = [new Map(), new Map()], f = near.cell / FINE, point = (I, J, mesh = close) => {
      const key = J * 65536 + I, there = made[mesh === close ? 0 : 1];
      let v = there.get(key);
      if (v !== undefined) return v;
      const own2 = small.id(I, J), x = near.x(0) + I * f, y = near.y(0) - J * f, z = small.drawn[own2], d = small.far[own2];
      // How it slopes from one neighbour to the other, of which one can be missing.
      const slope = (a, b) => {
        const [p, q] = [small.id(...a), small.id(...b)];
        return ((q < 0 ? z : small.drawn[q]) - (p < 0 ? z : small.drawn[p])) / ((p < 0 || q < 0 ? 1 : 2) * f);
      };
      const n = [-slope([I - 1, J], [I + 1, J]) * EX, slope([I, J - 1], [I, J + 1]) * EX, 1], l = Math.hypot(...n);
      const c = colour(x, y, z, 1.6, 1 / l, d);
      v = mesh.v(x, y, z, n, c, c[3], c[4]);
      grow(b, x, y, z);
      there.set(key, v);
      return v;
    };
    const copied = new Map(), isSmall = (i, j) => !DET.rough && s === 1 && i >= 0 && j >= 0 && small.by[j * near.w + i] & 1;
    for (let r = 0; r + 1 < ids.length; r++) for (let q = 0; q + 1 < ids[r].length; q++) {
      if (!ours4(r, q)) continue;
      const i = is[q], j = js[r];
      if (isSmall(i, j)) {
        // Close by of small ones, but where the road and its sides hide them; far off whole.
        for (let b2 = 0; b2 < FINE; b2++) for (let a = 0; a < FINE; a++) {
          const I = i * FINE + a, J = j * FINE + b2, four = [[I, J], [I + 1, J], [I + 1, J + 1], [I, J + 1]];
          if (!four.every(q => small.hid[small.id(...q)])) close.quad(...four.map(q => point(...q)));
        }
        plain.quad(...[ids[r][q], ids[r][q + 1], ids[r + 1][q + 1], ids[r + 1][q]].map(v => { if (!copied.has(v)) copied.set(v, plain.copy(m, v)); return copied.get(v); }));
        continue;
      }
      // Beside a cell of small ones its edge has their points too, so no crack shows.
      const sides = [isSmall(i, j - 1), isSmall(i + 1, j), isSmall(i, j + 1), isSmall(i - 1, j)];
      if (!sides.some(Boolean)) { m.quad(ids[r][q], ids[r][q + 1], ids[r + 1][q + 1], ids[r + 1][q]); continue; }
      const I = i * FINE, J = j * FINE, ring = [], go = [[1, 0], [0, 1], [-1, 0], [0, -1]], at = [[0, 0], [FINE, 0], [FINE, FINE], [0, FINE]];
      const own4 = [ids[r][q], ids[r][q + 1], ids[r + 1][q + 1], ids[r + 1][q]];
      for (let t = 0; t < 4; t++) {
        ring.push(own4[t]);
        if (sides[t]) for (let a = 1; a < FINE; a++) ring.push(point(I + at[t][0] + go[t][0] * a, J + at[t][1] + go[t][1] * a, m));
      }
      const mid = m.v(near.x(i) + near.cell / 2, near.y(j) - near.cell / 2, (m.p[own4[0] * 3 + 2] + m.p[own4[2] * 3 + 2]) / 2, [0, 0, 1], [0, 0, 0]);
      // Of what one of its corners is; not of water, which it lies over, where another is its bank.
      const like = own4.find(v => m.m[v * 4] !== WATER_MAT) ?? own4[0];
      for (const [arr, wide] of [[m.n, 1], [m.c, 4], [m.m, 4]]) arr.copyWithin(mid * wide, like * wide, like * wide + wide);
      for (let t = 0; t < ring.length; t++) m.tri(ring[t], ring[(t + 1) % ring.length], mid);
    }
    // The skirt, down from each edge (of a piece's, its own part).
    const drop = 2 + e * 0.35;
    const skirt = (edge, ok) => {
      const low = edge.map(n => {
        grow(b, m.p[n * 3], m.p[n * 3 + 1], m.p[n * 3 + 2] - drop);
        return m.again(n, -drop);
      });
      for (let q = 0; q + 1 < edge.length; q++) if (!ok || ok[q] || ok[q + 1]) m.quad(edge[q], edge[q + 1], low[q + 1], low[q]);
    };
    // Only where the next tile is of another fineness: else their corners are the same.
    if (tileStep(ti, tj - 1) !== s) skirt(ids[0], own?.[0]);
    if (tileStep(ti, tj + 1) !== s) skirt(ids.at(-1), own?.at(-1));
    if (tileStep(ti - 1, tj) !== s) skirt(ids.map(r => r[0]), own?.map(r => r[0]));
    if (tileStep(ti + 1, tj) !== s) skirt(ids.map(r => r.at(-1)), own?.map(r => r.at(-1)));
  }
}

// The far ground, round it all, and the far view round that.
export function drawFarGround(W) {
  const { world, DET, piece, mine, covered, near, far, view, blockAt, meshOf, grow, edge, colour } = W;
  // A grid round another keeps out of its way: in blocks of `size`, the
  // cells kept (keep, of a cell e cells to a side), `drop` m lower where
  // under it (under: 1; 2: `drop` m under the lowest round it, as on a slope
  // its cells reach over the fine ones by more). From `from` to `to` cells off its middle of two by two cells; the
  // corners between two of those on their edge, where it meets the fine
  // ones, on the line between them, so no crack shows.
  const belt = (g, size, keep, under, drop, from = Infinity, to = Infinity) => {
    const at = (i, j) => g.data[Math.min(g.h - 1, Math.max(0, j)) * g.w + Math.min(g.w - 1, Math.max(0, i))];
    const coarse = (i, j) => { const off = Math.max(Math.abs(i - g.w / 2), Math.abs(j - g.h / 2)); return off >= from && off <= to; };
    const gz = (i, j) => (!coarse(i, j) ? at(i, j) : i & 1 ? (at(i - 1, j) + at(i + 1, j)) / 2 : j & 1 ? (at(i, j - 1) + at(i, j + 1)) / 2 : at(i, j));
    const ids = new Map();
    let tags = 0;
    const vert = (b, m, i, j) => {
      const key = m.tag * 1e6 + j * g.w + i;
      if (ids.has(key)) return ids.get(key);
      const x = g.x(i), y = g.y(j);
      const low = under(x, y), z = (low > 1 ? Math.min(...[-1, 0, 1].flatMap(b => [-1, 0, 1].map(a => gz(i + a, j + b)))) : gz(i, j)) - (low ? drop : 0);
      const e = g.cell;
      let nx = -((gz(i + 1, j) - gz(i - 1, j)) * EX) / (2 * e), ny = ((gz(i, j + 1) - gz(i, j - 1)) * EX) / (2 * e), nz = 1;
      const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
      // Of the land as high as it is, lowered or not.
      const c = colour(x, y, gz(i, j), e / 2, nz, 1e9, Infinity, DET.relief > 0);
      const n = m.v(x, y, z, [nx, ny, nz], c, c[3], c[4]);
      grow(b, x, y, z);
      ids.set(key, n);
      return n;
    };
    for (let j = 0; j + 1 < g.h; j++) for (let i = 0; i + 1 < g.w; i++) {
      // Of a block of two by two, its first cell draws it all.
      const i0 = i & ~1, j0 = j & ~1;
      const big = i0 + 2 < g.w && j0 + 2 < g.h && coarse(i0, j0) && coarse(i0 + 2, j0) && coarse(i0, j0 + 2) && coarse(i0 + 2, j0 + 2);
      const e = big ? 2 : 1;
      if ((big && (i & 1 || j & 1)) || i + e >= g.w || j + e >= g.h || !keep(i, j, e)) continue;
      const b = blockAt(g.x(i), g.y(j), size, 1);
      const m = meshOf(b, 'far');
      m.tag ??= tags++;
      m.quad(vert(b, m, i, j), vert(b, m, i + e, j), vert(b, m, i + e, j + e), vert(b, m, i, j + e));
    }
  };
  // Whether (x, y) lies in a grid's square, `shrink` m in from its edge.
  const inside = (g, shrink) => (x, y) => x > g.x0 + shrink && x < g.x0 + g.w * g.cell - shrink && y < g.y1 - shrink && y > g.y1 - g.h * g.cell + shrink;
  // Whether ok(x, y) of one of the corners of a cell of such a grid, each asked once.
  const corners = (g, ok) => {
    const known = new Uint8Array(g.w * g.h), is = (i, j) => (known[j * g.w + i] ||= ok(g.x(i), g.y(j)) ? 2 : 1) === 2;
    return (i, j, e) => is(i, j) || is(i + e, j) || is(i, j + e) || is(i + e, j + e);
  };
  // The far ground under the near ground, 25 m lower but for the last 100 m
  // of it, and left out where it lies wholly under it. Of a piece: left out
  // under its own near ground, and lower still under that of the pieces drawn
  // with it (covered): the ride draws the far ground of the piece under the
  // rider alone (view/world3d.js), and a neighbour may not be built yet.
  if (far) {
    const inNear = inside(near, 100), inWhole = inside(world.whole || near, far.rim ?? 100), off = (x, y) => (!world.whole || inWhole(x, y) ? covered(x, y, edge - 100) : Infinity);
    // Whether a near one lies r m all round (x, y): it ends at its margin, and where the land is of a piece not there. Past the edge of a
    // world whose far ground is its own nothing is.
    const lies = (x, y) => off(x, y) < Infinity || (far.rim === 0 && !inWhole(x, y)), amid = (x, y, r) => [-1, 0, 1].every(b => [-1, 0, 1].every(a => lies(x + a * r, y + b * r)));
    const under = !piece ? inNear : (x, y) => (!(off(x, y) < Infinity) || !amid(x, y, 100) ? 0 : off(x, y) < edge - 100 - far.cell && amid(x, y, far.cell) ? 2 : 1);
    const own = !piece ? inNear : (x, y) => mine(x, y) && off(x, y) < Infinity;
    belt(far, FAR_BLOCK, corners(far, (x, y) => !own(x, y)), under, 25, DET.rough ? 0 : Infinity, far.w / 2 - 3);
  }
  // The far view beyond the far ground, of its own piece too: under it, where
  // its cells reach in, deep enough to stay under every hill of it, to its
  // last row (half a cell in from its square); from half way out, of two by
  // two cells.
  if (far && view) {
    const inFar = inside(far, far.cell / 2);
    belt(view, VIEW_BLOCK, corners(view, (x, y) => !inFar(x, y)), inFar, 300, view.w / 4);
  }
}
