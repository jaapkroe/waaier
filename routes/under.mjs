// Where one of our routes goes under a main road of the map's on level land.
// The height map has the road that lies on top: the cutting ours goes down
// through is narrower than it sees, while a dike under the other it would
// have shown. So there ours dips; else the main road would have to climb a
// hill over it that is not there (over.js). routes.mjs writes the heights.
import { country, region } from '../web/js/engine/looks.js';
import { findDecks } from '../web/js/engine/world/bridges.js';
import { layWater } from '../web/js/engine/world/heights.js';
import { DECK, M, OVER_GRADE } from '../web/js/engine/world/levels.js';
import { clearOf, crossingOf } from '../web/js/engine/world/over.js';
import { sampleRoad } from '../web/js/engine/world/road.js';

const MAIN = /^(motorway|trunk|primary|secondary)$/;
const LEVEL = 0.03, AROUND = 100; // our road is level where it goes up or down less than this over so many m each side
const BESIDE = 25; // m: so near a bridge is the one ours rides over
const DRY = 1; // m: how far it stays over the water it comes by down there

// How much lower route r (as the app unpacks it) lies there than its heights have it, in its world (decoded): m, of each of its points; or
// null, where it goes under none.
export function goUnder(world, r) {
  const W = { world, route: r, rides: [{ route: r, own: world.own }], near: world.near, cls: world.cls, S: region(world.style, world.land), C: country(world.land), phase() {},
    kx: M * Math.cos((world.lat0 * Math.PI) / 180) };
  sampleRoad(W);
  layWater(W);
  findDecks(W);
  const { road, F, wet, cls } = W, tops = [], by = (d, m) => road.filter(p => Math.abs(p.d - d) <= m);
  const level = p => { const all = by(p.d, AROUND), [a, b] = [all[0], all.at(-1)]; return Math.abs(b.z - a.z) < LEVEL * (b.d - a.d); };
  for (const [k, , pts, bridge] of world.roads || []) {
    const p = bridge === 1 && MAIN.test(k) && road[crossingOf(W, pts)];
    if (!p || !level(p)) continue;
    // Not where ours rides over the same bridge, beside it: that lies as high as our own deck there.
    if (road.some(q => Math.abs(q.d - p.d) > AROUND && Math.hypot(q.x - p.x, q.y - p.y) < BESIDE && q.z - p.z > DECK + clearOf(p))) continue;
    // As high as the land its bridge begins and ends on.
    const [a, b] = [pts[0], pts.at(-1)], [u, v] = [a, b].map(([x, y]) => Math.hypot(x - p.x, y - p.y)), top = (F.at(...a) * v + F.at(...b) * u) / (u + v);
    if (Math.abs(top - p.z) < clearOf(p)) tops.push([p.d, top - DECK - clearOf(p)]);
  }
  if (!tops.length) return null;
  // Down to it and up again no steeper than such roads go, and not into the water by it.
  const lake = [...new Set(tops.flatMap(([d]) => by(d, 2 * AROUND)))].filter(p => wet(cls.nearest(p.x, p.y))), dry = Math.min(...lake.map(p => F.at(p.x, p.y))) + DRY;
  return r.ele.map((z, i) => {
    const d = i * r.step, off = m => { const by = Math.abs(d - m); return Math.min(by, r.loop ? r.total - by : by) / OVER_GRADE; };
    return Math.max(0, z - Math.max(Math.min(...tops.map(([m, top]) => top + off(m))), ...lake.map(p => dry - off(p.d))));
  });
}
