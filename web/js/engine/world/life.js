// Who lives and drives along the 3D world (scenery.js), by engine/actors.js.
import { actors } from '../actors.js';
import { lookOf } from './classes.js';
import { NAMED } from './land.js';
import { REACH, ROAD_STEP } from './levels.js';
import { hairpins } from './line.js';

// Who lives, stands and drives along it (actors.js).
export function fillLife(W) {
  const {
    world, route, parts, lines, DET, ours, mine, S, riding, near, cls, road, place, around, nearRoad, wet, deck, G, far2, onRoad, mouth, boxOf,
    toStreet, built, inHouse, offRoad, file, offWays, inTown, stood, stands, signs, rails, surface, tracks,
  } = W;
  // What they keep off besides the roads and the houses, filed as the ways:
  // streams, railways, fences and hedges, gardens and steps (stands), and what
  // stands (stood, the map's points, the signs).
  const off = new Map();
  const keepOff = (pts, hw) => { for (let i = 1; i < pts.length; i++) if (far2(...pts[i]) < 400) file(boxOf(pts.slice(i - 1, i + 1), hw), [pts[i - 1], pts[i], hw], off); };
  for (const [kind, pts] of world.streams || []) keepOff(pts, { canal: 3.2, stream: 1.8 }[kind] || 1.5);
  for (const { pts } of tracks) keepOff(pts, 7); // so no herd between the tracks of a yard
  for (const [kind, pts] of world.lines || []) if (!/line|lift|gondola|cable|platter|t-bar|rope/.test(kind)) keepOff(pts, 0.4);
  for (const [x, y, r = 0.3] of [...stood, ...(world.points || []).map(([k, x, y]) => [x, y, REACH[k] || 0.5]), ...signs.map(g => [g.x, g.y, 0.6])]) keepOff([[x, y], [x, y]], r);
  for (const [a, b, hw] of stands) keepOff([a, b], hw);
  // Where a stream is near enough to hear: its nearest point for every 40 m of our road.
  const murmur = pts => {
    const best = new Map();
    for (let i = 1; i < pts.length; i++) for (let [[x0, y0], [x1, y1]] = [pts[i - 1], pts[i]], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 10), k = 0; k < n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n, h = far2(x, y) < 70 ? nearRoad(x, y, 50) : { n: -1 };
      if (h.n < 0 || !ours(road[h.n].d) || h.d >= (best.get(h.n >> 4)?.m ?? 50)) continue;
      const p = road[h.n];
      best.set(h.n >> 4, { d: p.d, side: (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir), m: h.d });
    }
    return [...best.values()];
  };
  const [lat, lon] = route.n ? [route.lat[0], route.lon[0]] : [world.lat0, world.lon0], seed = Math.round(lat * 1e5) ^ Math.round(lon * 1e5);
  const lifeAt = d => Math.min(road.length - 1, Math.max(0, Math.round(d / ROAD_STEP)));
  const life = actors(route, {
    id: world.id, code: world.land, seed, region: S, keep: riding, total: route.total, loop: route.loop,
    step: ROAD_STEP, parts: route.n ? null : parts.map(({ n, to }) => ({ d: road[n].d, m: road[n].m, long: road[to].d - road[n].d })),
    road: road.map(p => ({ d: p.d, m: p.m, no: p.no, x: p.x, y: p.y, z: p.z, dir: p.dir, w: p.q.w, k: p.k })), place, ours,
    half: d => road[lifeAt(d)].q.w / 2, again: d => onRoad[lifeAt(d)], town: n => inTown[n],
    bare: (n, e) => !!road[n] && !mouth[e > 0 ? 1 : 0][n] && !deck[n] && !onRoad[n],
    railed: (n, e) => rails[e > 0 ? 1 : 0][n] > 0, rise: (n, off) => surface(road[n], off) - road[n].z,
    // Ridden the other way too, there or within 10 m (around gives all within its squares).
    both: (n, q = road[n]) => {
      let hit = false;
      around(q.x, q.y, 10, p => { hit ||= Math.abs(p.d - q.d) > 60 && Math.cos(p.dir - q.dir) < 0.2 && Math.hypot(p.x - q.x, p.y - q.y) < 10; });
      return hit;
    },
    // Our road as its surface lies, another a little over the land.
    top: (x, y) => {
      const h = far2(x, y) < 20 ? nearRoad(x, y, 12) : { n: -1 }, p = road[h.n];
      return p && h.d < p.q.w / 2 ? surface(p, (x - p.x) * p.ca - (y - p.y) * p.sa) : G.at(x, y) + 0.04;
    },
    wheels: n => !/gravel|dirt/.test(road[n].q.mat) && !road[n].has.one,
    at: (x, y) => NAMED[cls.nearest(x, y)], z: (x, y) => G.at(x, y), inside: (x, y) => near.inside(x, y), mine, far: far2,
    near: (x, y) => { const f = far2(x, y), h = f < 200 ? nearRoad(x, y, f + 12) : { n: -1 }; return h.n < 0 ? { d: f, at: -1e9 } : { d: h.d, at: road[h.n].d }; },
    free: (x, y, r) => near.inside(x, y) && !wet(cls.nearest(x, y)) && !inHouse(x, y, r) && offRoad(r + 0.1)(x, y) && offWays(r + 0.1)(x, y) && offWays(r, off)(x, y),
    street: (x, y) => toStreet(x, y, 45), width: ([k, surf]) => lookOf([k, surf], S).w,
    roads: world.roads, homes: world.houses || [], houses: [...built.values()].flat().map(([x, y, ca, sa, l, w]) => ({ x, y, ca, sa, l, w })),
    yards: (world.houses || []).filter(h => /^(farm|barn|farm_auxiliary|cowshed|stable)$/.test(h[7])).map(([x, y, l, w]) => ({ x, y, r: Math.max(l, w) / 2 })),
    streams: (world.streams || []).filter(([kind]) => kind === 'river' || kind === 'stream').flatMap(([, pts]) => murmur(pts)),
    views: (world.points || []).filter(([k]) => k === 'viewpoint').map(([, x, y]) => ({ x, y })),
  }, lines, route.n ? hairpins(route) : [], DET.life);
  Object.assign(W, { life });
}
