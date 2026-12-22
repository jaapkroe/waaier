// What grows in the 3D world (scenery.js): trees, bushes, vines and plants.
import { LUMA } from '../sky.js';
import { along } from '../things.js';
import { CEMETERY, FARM, FOREST, GRASS, HEATH, MEADOW, ORCHARD, paint, PARK, PITCH, SCRUB, SHEETS, summer, TOWN, VINEYARD, WATERS, WET } from './land.js';
import { GROVE, ROAD_STEP, TILE } from './levels.js';
import { blend, hash, hash2 } from './maths.js';
import { Many } from './mesh.js';

// The trees, the bushes and the vines.
export function plantTrees(W) {
  const {
    world, detail, mine, phase, S, now, snowAt, near, cls, road, nearRoad, deck, edgeOf, G, blockAt, grow, far2, tw, th, tileFar, inHouse, ctx, onGround,
    offRoad, decks, offWays, stood,
  } = W;
  phase('trees');
  // Close to the road as dense as the land is; further off fewer but as
  // many as it takes to look like a wood; none beyond 900 m (1300 m at
  // high). Of the kinds that grow there: spruce and fir in the mountains,
  // Scots pine and birch on the heath, willows by the ditches, poplars in
  // the polder, fruit trees in an orchard, bushes under the trees.
  const DENSE = { [FOREST]: 0.55, [PARK]: 0.07, [TOWN]: 0.05, [MEADOW]: 0.008, [GRASS]: 0.02, [FARM]: 0.003, [HEATH]: 0.035, [SCRUB]: 0.06,
    [ORCHARD]: 0.35, [WET]: 0.04, [CEMETERY]: 0.06 };
  // The leaves of the season (in winter the twigs of a bare tree); a fir in the snow a little white.
  const GROWN = { broad: 11, pine: 15, fir: 21, poplar: 21, birch: 12, willow: 6.5, fruit: 5, bush: 1.8 };
  let treeCount = 0;
  const plant = (x, y, kind, size, seed) => {
    // Not on the road, nor so near it that the camera rides into one: a
    // fir's lowest boughs, a third of its height out, not over it either.
    // Nor its crown through a bridge's deck, ours to its edge or the map's.
    if (!mine(x, y)) return;
    const reach = kind === 'bush' ? 2.5 : kind === 'fir' ? Math.max(5, size * 0.36 + 1) : 5, crown = Math.max(reach, size * 0.4);
    const hit = far2(x, y) < 25 ? nearRoad(x, y, 24) : null;
    const dRoad = hit ? hit.d : far2(x, y);
    if (hit && hit.n >= 0 && dRoad < (deck[hit.n] ? Math.max(edgeOf(hit.n, -1), edgeOf(hit.n, 1)) + crown : road[hit.n].q.w / 2 + reach)) return;
    if (!offWays(crown, decks)(x, y)) return;
    // Not on the steep cut beside the road, nor in a house.
    if (dRoad < 30 && Math.abs(G.at(x + 3, y) - G.at(x - 3, y)) + Math.abs(G.at(x, y + 3) - G.at(x, y - 3)) > 5) return;
    if (dRoad < 500 && inHouse(x, y, kind === 'bush' ? 0.5 : 1.5)) return;
    // Nor on another road: its trunk, or a bush's leaves (world3d.js's trees).
    if (!offWays(kind === 'bush' ? size * 0.65 : 0.5)(x, y)) return;
    if (dRoad < 160) stood.push([x, y, kind === 'bush' ? size * 0.4 : 0.35]);
    const leaves = now.leaf[kind] || now.leaf.broad;
    const z = G.at(x, y) - 0.3;
    const c = blend(leaves[Math.floor(hash(seed * 3.1) * leaves.length)], [236, 240, 243], now.bare.has(kind) ? 0 : snowAt(z) * 0.3);
    const b = blockAt(x, y, GROVE, 2);
    (b.trees[kind] ||= new Many()).add(x, y, z, size, c[0], c[1], c[2], hash(seed * 7.3) * Math.PI * 2);
    grow(b, x - size * 0.4, y - size * 0.4, z);
    grow(b, x + size * 0.4, y + size * 0.4, z + size);
    treeCount++;
  };
  // What grows on ground of class k at height z, as its region has it
  // (looks.js's trees); r: 0..1 at random.
  const ON = { [FOREST]: 'forest', [HEATH]: 'heath', [SCRUB]: 'scrub', [WET]: 'wet', [ORCHARD]: 'orchard', [FARM]: 'open', [MEADOW]: 'open', [GRASS]: 'open' };
  const pickOf = (mix, r) => { const k = Object.keys(mix); for (const kind of k) if ((r -= mix[kind]) < 0) return kind; return k.at(-1); };
  const T = S.trees, species = (k, z, r) => pickOf(T.high && z > T.high[0] ? T.high[1] : T[ON[k]] || T.rest, r);
  const size = (kind, r) => GROWN[kind] * (0.7 + r * 0.6);
  for (const [x, y] of world.trees || []) {
    if (!near.inside(x, y)) continue;
    const kind = pickOf(T.map, hash(x * 0.7 + y));
    plant(x, y, kind, kind === 'broad' ? 9 + hash(x) * 7 : size(kind, hash(y)), x + y);
  }
  const bands = [[0, 70, 6], [70, 300, 9], [300, 900, 14]];
  if (detail > 1) bands.push([900, 1300, 20]);
  for (const [lo, hi, S2] of bands) {
    for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
      const f = tileFar[tj * tw + ti];
      if (f >= hi || f + TILE * near.cell * 1.5 < lo) continue;
      const xa = near.x(ti * TILE) - near.cell / 2, ya = near.y(Math.min(near.h - 1, (tj + 1) * TILE)) - near.cell / 2;
      const side = TILE * near.cell;
      for (let gx = Math.floor(xa / S2); gx * S2 < xa + side; gx++) for (let gy = Math.floor(ya / S2); gy * S2 < ya + side; gy++) {
        const x = (gx + hash2(gy, gx)) * S2, y = (gy + hash2(gx + 7, gy - 3)) * S2;
        if (x < xa || x >= xa + side || y < ya || y >= ya + side) continue;
        const dd = far2(x, y);
        if (dd < lo || dd >= hi) continue;
        const k = cls.nearest(x, y);
        if (hash2(gx, gy) > (DENSE[k] || 0)) continue;
        const kind = species(k, G.at(x, y), hash2(gx + 1, gy * 9));
        plant(x, y, kind, size(kind, hash2(gy * 13, gx)) * (S2 > 6 ? 1.1 : 1), gx * 31 + gy);
      }
    }
  }
  // Bushes under the trees and along the woods' edges, near the road; at
  // high in the gardens too.
  if (detail > 0) {
    const UNDER = { [FOREST]: 0.16, [SCRUB]: 0.22, [PARK]: 0.08, [HEATH]: 0.05, [WET]: 0.1, [TOWN]: detail > 1 ? 0.04 : 0 };
    const reach2 = detail > 1 ? 220 : 120;
    for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
      if (tileFar[tj * tw + ti] >= reach2) continue;
      const xa = near.x(ti * TILE) - near.cell / 2, ya = near.y(Math.min(near.h - 1, (tj + 1) * TILE)) - near.cell / 2, side = TILE * near.cell;
      for (let gx = Math.floor(xa / 5); gx * 5 < xa + side; gx++) for (let gy = Math.floor(ya / 5); gy * 5 < ya + side; gy++) {
        const x = (gx + hash2(gy * 3, gx + 1)) * 5, y = (gy + hash2(gx - 5, gy * 7)) * 5;
        if (x < xa || x >= xa + side || y < ya || y >= ya + side || far2(x, y) >= reach2) continue;
        const k = cls.nearest(x, y);
        if (hash2(gx * 7, gy * 11) > (UNDER[k] || 0)) continue;
        plant(x, y, 'bush', size('bush', hash2(gx, gy * 5)) * (k === FOREST ? 1.2 : 1), gx * 17 + gy * 3);
      }
    }
    // Pollard willows along the ditches of the Netherlands.
    if (S.pollards) for (const [kind, pts] of world.streams || []) {
      if (kind !== 'ditch' && kind !== 'stream' && kind !== 'drain') continue;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
        for (let t = 4; t < l; t += 8) {
          const x = x0 + ((x1 - x0) * t) / l + ((y1 - y0) / l) * 2.2, y = y0 + ((y1 - y0) * t) / l - ((x1 - x0) / l) * 2.2;
          if (!near.inside(x, y) || far2(x, y) > 700 || hash(x * 1.7 + y) > 0.22) continue;
          plant(x, y, 'willow', size('willow', hash(x - y)), x * 3 + y);
        }
      }
    }
    // Vines near the road, in rows 2.5 m apart down the slope: in squares of
    // 40 m, each its own way (to 15°), the rows of two squares the same way in line.
    const VINES = detail > 1 ? 150 : 80, SQ = 40, GAP = 2.5;
    for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
      if (tileFar[tj * tw + ti] >= VINES) continue;
      const xa = near.x(ti * TILE) - near.cell / 2, ya = near.y(Math.min(near.h - 1, (tj + 1) * TILE)) - near.cell / 2, side = TILE * near.cell;
      for (let px = xa; px < xa + side; px += SQ) for (let py = ya; py < ya + side; py += SQ) {
        const cx = px + SQ / 2, cy = py + SQ / 2;
        if (![-1, 0, 1].some(a => [-1, 0, 1].some(b => cls.nearest(cx + a * 15, cy + b * 15) === VINEYARD))) continue;
        const gx = G.at(cx + 10, cy) - G.at(cx - 10, cy), gy = G.at(cx, cy + 10) - G.at(cx, cy - 10);
        const a = Math.round((Math.hypot(gx, gy) > 0.5 ? Math.atan2(gy, gx) : 0) / (Math.PI / 12)) * (Math.PI / 12);
        const ux = Math.cos(a), uy = Math.sin(a), at = cx * -uy + cy * ux, R = SQ * 0.72;
        const keep = (x, y) => x >= px && x < px + SQ && y >= py && y < py + SQ && cls.nearest(x, y) === VINEYARD && far2(x, y) < VINES && mine(x, y)
          && offRoad(1.2)(x, y) && offWays(1.2)(x, y);
        for (let o = Math.ceil((at - R) / GAP) * GAP - at; o <= R; o += GAP) {
          const x = cx - uy * o, y = cy + ux * o;
          for (const run of onGround([[x - ux * R, y - uy * R], [x + ux * R, y + uy * R]], 6, keep)) along(ctx, 'vines', run, far2(x, y));
        }
      }
    }
  }
  Object.assign(W, { treeCount });
}

// The plants along our road.
export function growPlants(W) {
  const {
    detail, ours, mine, S, now, own, snowAt, cls, road, deck, G, blockAt, grow, colour, twice, onRoad, mouth, across, bankOf, inHouse, offRoad, offWays,
  } = W;
  let plantCount = 0;
  if (detail > 0) {
    // Grass, flowers, ferns and reeds along our road, as its land grows them
    // (GROWS: of each kind so many a metre of road on each side; grass for
    // ferns where the summers are dry, looks.js's dry), the more the nearer
    // the verge, out to PLANT_OUT m from it. Not in a junction's
    // mouth, on a bridge, a bank or a stretch ridden again, on another road,
    // in a house, on water, on a steep cut, nor where snow lies; flowers
    // only where they are out (seasonColours).
    const GROWS = {
      [GRASS]: { grass: 2 }, [MEADOW]: { grass: 1.4, flowers: 0.8 }, [FARM]: { grass: 1, flowers: 0.4 }, [ORCHARD]: { grass: 1.4 },
      [FOREST]: S.dry ? { grass: 0.6 } : { fern: 0.8, grass: 0.3 }, [SCRUB]: S.dry ? { grass: 1 } : { fern: 0.5, grass: 0.8 },
      [HEATH]: { grass: 0.8 }, [WET]: { reed: 1.6, grass: 0.5 },
      [PARK]: { grass: 0.4 }, [TOWN]: { grass: 0.4 }, [CEMETERY]: { grass: 0.4 }, [PITCH]: { grass: 0.2 }, [VINEYARD]: { grass: 0.8 },
    };
    const TALL = { grass: 0.55, flowers: 0.6, fern: 0.75, reed: 1.6 }, PLANT_OUT = 3.2, SHADE = 0.85;
    // Grass and flowers in the colour of the ground they stand in, a little
    // darker in their own shade (SHADE). Ferns and reeds in their plain one,
    // as much lighter or darker as their land (LAND_OF) is now than in
    // summer, and the rest of that change added.
    const LAND_OF = { fern: FOREST, reed: WET };
    const lum = c => LUMA[0] * c[0] + LUMA[1] * c[1] + LUMA[2] * c[2];
    const tint = Object.fromEntries(SHEETS.filter(x => LAND_OF[x.name]).map(({ name, plain }) => {
      const was = summer(LAND_OF[name]), is = [0, 0, 0];
      for (const n of [0.1, 0.3, 0.5, 0.7, 0.9]) paint(is, LAND_OF[name], n, 0.2, own, now.fields);
      const k = lum(is) / lum(was);
      return [name, plain.map((v, i) => Math.max(0, k * v + is[i] - k * was[i]))];
    }));
    const clear = offWays(0.3), clearOfRoad = offRoad(0.5);
    for (let n = 0; n + 1 < road.length; n++) {
      const p = road[n];
      if (!ours(p.d) || twice[n] || deck[n] || onRoad[n]) continue;
      const ax = Math.sin(p.dir), ay = Math.cos(p.dir), rx = Math.cos(p.dir), ry = -Math.sin(p.dir);
      for (const e of [-1, 1]) {
        if (mouth[e > 0 ? 1 : 0][n]) continue;
        const bank = bankOf(n, e), from = p.q.w / 2 + 0.3;
        const at = across(p, e * (from + 1)), grows = GROWS[cls.nearest(at[0], at[1])];
        if (!grows) continue;
        let i = 0;
        for (const kind in grows) {
          const many = grows[kind] * ROAD_STEP * (kind === 'flowers' && !now.flowers ? 0 : 1);
          for (let j = 0; j < many; j++, i++) {
            const seed = n * 97 + (e > 0 ? 53 : 0) + i * 7.1;
            if (j + 1 > many && hash(seed) > many - j) break;
            const t = hash(seed + 1) * ROAD_STEP, o = from + PLANT_OUT * hash(seed + 2) ** 1.5;
            if (bank.drop >= 0.7 && o < bank.o1) continue;
            const x = p.x + ax * t + rx * e * o, y = p.y + ay * t + ry * e * o;
            if (!mine(x, y) || !clear(x, y) || !clearOfRoad(x, y) || inHouse(x, y, 0.3) || WATERS.includes(cls.nearest(x, y))) continue;
            const z = G.at(x, y);
            if (Math.abs(G.at(x + 1, y) - G.at(x - 1, y)) + Math.abs(G.at(x, y + 1) - G.at(x, y - 1)) > 1.6 || snowAt(z) > 0.3) continue;
            const c = tint[kind] || colour(x, y, z, 1, 1, 0).slice(0, 3).map(u => u * SHADE);
            const v = 0.9 + 0.2 * hash(seed + 3), size = TALL[kind] * (0.75 + 0.5 * hash(seed + 4));
            const b = blockAt(x, y, GROVE, 2);
            (b.trees[kind] ||= new Many()).add(x, y, z - 0.03, size, c[0] * v, c[1] * v, c[2] * v, hash(seed + 5) * Math.PI * 2);
            grow(b, x - size / 2, y - size / 2, z);
            grow(b, x + size / 2, y + size / 2, z + size);
            plantCount++;
          }
        }
      }
    }
  }
  Object.assign(W, { plantCount });
}
