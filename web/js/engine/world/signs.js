// The signs along our road in the 3D world (scenery.js).
import { hex } from '../things.js';
import { camera, hidden } from './camera.js';
import { PAVED, TOWN } from './land.js';
import { ROAD_STEP } from './levels.js';
import { boardsOf, climbOf, numbered } from './line.js';
import { cellKey, wrap } from './maths.js';

// How big a sign is, m: its board, wide and high, and how far up it hangs (a stone: 0); a town's as long as its name.
export const SIZE = { alpe: [1.5, 0.8, 2.15], stelvio: [0.74, 1.05, 1.5], vrsic: [0.66, 0.6, 1.6], glockner: [1.2, 0.62, 1.55], kitzhorn: [1.05, 0.5, 1.5], km: [0.44, 1, 0] };
export const sized = g => ({ ...g, size: SIZE[g.look || g.kind] || [Math.min(2.4, 0.5 + g.name.length * 0.13), 0.75, 1.85] });
const ZINC = hex('#9aa0a6'), OAK = hex('#6b5138'), STONE = hex('#e6e3d8');

// The place of the map whose name stands on a sign at x, y: the nearest, a hamlet as if twice as far (the built-up land by one is
// mostly of the town it lies at); or undefined, with none within 3 km. towns: the localities of world.towns.
export function townAt(towns, x, y) {
  let best, least = Infinity;
  for (const t of towns) {
    const m = Math.hypot(t[0] - x, t[1] - y), as = t[4] === 'hamlet' ? 2 * m : m;
    if (m < 3000 && as < least) [best, least] = [t, as];
  }
  return best;
}

// One sign, at g.x, g.y, g.z, into signs. The picture on it is signs3d.js's; what it is painted on stands here: a board as thick as it is,
// on its posts, or a stone.
export function putSign({ fitAt }, signs, g) {
  const s = sized(g), [w, h, foot] = s.size, F = fitAt(g.x, g.y, g.z), a = -g.dir, back = o => [g.x + Math.sin(g.dir) * o, g.y + Math.cos(g.dir) * o];
  signs.push(s);
  if (!foot) { F.box(...back(0.12), g.z - 0.3, w, 0.22, h + 0.3, a, STONE, STONE, { of: 'stone', small: false }); return; }
  const wood = g.look === 'kitzhorn', c = wood ? OAK : ZINC;
  F.box(...back(0.03), g.z + foot, w, 0.04, h, a, c, c, { of: wood ? 'boards' : 'metal', small: false });
  for (const e of w > 0.7 ? [-0.3, 0.3] : [0]) {
    const [x, y] = back(0.085), px = x + Math.cos(g.dir) * e * w, py = y - Math.sin(g.dir) * e * w;
    if (wood) F.box(px, py, g.z - 0.3, 0.1, 0.1, foot + h + 0.35, a, c, c, { small: false }); else F.cyl(px, py, g.z - 0.3, g.z + foot + h - 0.04, 0.035, 0.035, 8, c, c,
      { of: 'metal', small: false });
  }
}

// The signs on a climb and at a town.
export function putSigns(W) {
  const { world, route, ours, phase, hill, signsOf, riding, cls, road, place, BUCKET, deck, G, L, onRoad, built } = W;
  phase('signs');
  // On the verge, in front of a wall (it is drawn over the picture, so
  // behind one it would seem to stand on it): the board of a hairpin on the
  // side where it is seen on the way up to it, turned to where it is seen
  // from; a post on the side the riders keep to, or on the other where the
  // land falls away on theirs (a wall stands there) and not on the other.
  // Each with dir: the way its face looks away from, as place's.
  const signs = [];
  const add = g => putSign(W, signs, g);
  const half = d => road[Math.min(road.length - 1, Math.round(d / ROAD_STEP))].q.w / 2;
  const board = route.n && boardsOf(route) || (signsOf.has('bends') ? { look: 'alpe' } : null);
  if (board) {
    numbered(route, board.up).forEach(bd => {
      if (!ours(bd.d)) return;
      const { x, y, z, dir } = place(bd.d), w = half(bd.d) + 0.6;
      // On the way up to it, how often its board is seen on the inside and
      // on the outside, and how far off the middle of the picture: where it
      // is seen most and nearest the middle.
      const at2 = e => ({ x: x + Math.cos(dir) * e * w, y: y - Math.sin(dir) * e * w });
      const seen = e => [60, 45, 30, 20].reduce((n, b) => {
        if (bd.d <= b) return n;
        const c = camera(place, bd.d - b), p = at2(e);
        return hidden(G, c, p.x, p.y, z + 2) ? n : n + 1 - Math.abs(wrap(Math.atan2(p.x - c.x, p.y - c.y) - c.yaw)) / 2;
      }, 0);
      const inside = bd.turn > 0 ? 1 : -1, e = seen(-inside) > seen(inside) ? -inside : inside;
      const at = at2(e), from = camera(place, bd.d - 40);
      add({ kind: 'bend', look: board.look, n: bd.n, ele: Math.round(z), turn: bd.turn, ...at, z, dir: Math.atan2(at.x - from.x, at.y - from.y) });
    });
  }
  if (signsOf.has('km')) {
    const [foot, top] = climbOf(route);
    for (let left = 1; top - left * 1000 > foot; left++) {
      const d0 = top - left * 1000;
      if (!ours(d0)) continue;
      const { x, y, z, dir } = place(d0), q = place(Math.min(route.total - 1e-6, d0 + 1000)), wa = half(d0);
      const falls = e => L.at(x + Math.cos(dir) * e * (wa + 4), y - Math.sin(dir) * e * (wa + 4)) < z - 1.2;
      const e = hill && falls(riding) && !falls(-riding) ? -riding : riding, w = wa + 0.25;
      add({ kind: 'km', left, grade: (q.z - z) / 10, x: x + Math.cos(dir) * e * w, y: y - Math.sin(dir) * e * w, z, dir });
    }
  }

  // Where the road comes into a town or village: its name on a sign at the
  // verge on the riders' side. In: the land on both sides built-up and
  // houses round it for 60 m, after 400 m or more outside. The name:
  // townAt's, not the one just passed.
  const towns = (world.towns || []).filter(t => t[3] === 'locality');
  if (towns.length) {
    const builtUp = p => {
      let n = 0, h = 0;
      for (const [a, b] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]]) { const k = cls.nearest(p.x + a, p.y + b); if (k === TOWN || k === PAVED) n++; }
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) h += (built.get(cellKey(Math.floor(p.x / BUCKET) + i, Math.floor(p.y / BUCKET) + j)) || []).length;
      return n >= 3 && h >= 8;
    };
    // Where the first of its houses stand by the road, 60 m or less from one to the next, at most 400 m back from n; the sign just before.
    const housed = p => {
      const i0 = Math.floor(p.x / BUCKET), j0 = Math.floor(p.y / BUCKET);
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++)
        if ((built.get(cellKey(i, j)) || []).some(([x, y]) => Math.hypot(x - p.x, y - p.y) < 32)) return true;
      return false;
    };
    const before = n => {
      let k = Math.max(0, n);
      for (let i = k; i >= Math.max(0, n - 160) && i >= k - 24; i -= 4) if (housed(road[i])) k = i;
      return Math.max(0, k - 12);
    };
    let out = 400, inRun = 0, last = '', lastD = -1e9;
    for (let n = 0; n < road.length; n += 8) {
      const p = road[n];
      if (deck[n] || onRoad[n]) continue;
      if (!builtUp(p)) { out += 20; inRun = 0; continue; }
      inRun += 20;
      if (out >= 400 && inRun >= 60 && p.d > 150) {
        const at0 = road[before(n - 24)], here = road[Math.max(0, n - 24)];
        const best = townAt(towns, here.x, here.y);
        if (best?.[2] && !(best[2] === last && p.d - lastD < 2500)) {
          // Its inner edge half a metre from the asphalt.
          const w = riding * (at0.q.w / 2 + 0.5 + sized({ kind: 'town', name: best[2] }).size[0] / 2);
          if (ours(p.d)) add({ kind: 'town', name: best[2], x: at0.x + Math.cos(at0.dir) * w, y: at0.y - Math.sin(at0.dir) * w, z: at0.z, dir: at0.dir });
          last = best[2]; lastD = p.d;
        }
        out = 0;
      }
      if (inRun >= 60) out = 0;
    }
  }
  Object.assign(W, { signs });
}
