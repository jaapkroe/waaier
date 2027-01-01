// How a road of the map's class and surface looks and rides.
import { hintsOf, stretchesOn } from '../stretches.js';
import { SEA, SLABS, WATER } from './land.js';
import { placer } from './line.js';
import { TRACK } from './track.js';

// What the map calls paving stones, in a colour of the region S.
export const paved = (S, colour) => ({ colour, mat: S.paving });

// How wide a road of its class is, m; a path by what it is of.
const WIDE = { motorway: 7, trunk: 7, primary: 7, secondary: 6.4, tertiary: 5.8, unclassified: 5, residential: 5, living_street: 5, pedestrian: 4, service: 3.6, unknown: 3.6,
  cycleway: 3.2, track: 3, steps: 1.6, sidewalk: 1.6 };
const PATH_WIDE = { asphalt: 2.4, gravel: 2.4, slabs: 1.6, dirt: 1.4 };
// What one is of where the map does not say: a path of earth, a pavement of slabs, a road of asphalt.
const UNKNOWN = { path: 'dirt', bridleway: 'dirt', track: 'dirt', footway: 'slabs', sidewalk: 'slabs', steps: 'slabs', pedestrian: 'slabs' };
// A path that is no cycle path.
export const isTrail = k => k === 'path' || k === 'bridleway';

// How a road of the map looks, ours and any other: [its class, its surface]
// (Overture's), in the region S (looks.js); has: what stretches.js says of
// it there. { w: m wide, colour, mat: its material (land.js), mid: whether it
// has the country's line down the middle, or 'path' that of a path, edge:
// and those along its edges }. Setts and clinkers are in the place's colour
// (red-brown in the Low Countries, grey stone in the mountains); a cycle path,
// but in a hill land, is of small red pavers, however large the setts of the
// roads there are. Without lines, as gravel and earth are.
export function lookOf([k, surf], S, has = {}) {
  if (has.track) return TRACK;
  const { hill } = S, on = has.surface ?? surf, cycles = k === 'cycleway', path = isTrail(k) || k === 'footway', lined = LINED.test(k);
  const known = on === '' || on === 'paved' ? 'asphalt' : on === 'paving_stones' ? (PAVEMENTS.test(k) ? 'slabs' : 'setts') : on === 'gravel' ? on
    : /dirt|unpaved|compacted|ground|grass|sand/.test(on) ? 'dirt' : null;
  // The asphalt a stretch gives the paths there: photos know better than the map that it is no earth.
  const laid = has.path && (cycles || isTrail(k)) && !/setts|slabs/.test(known);
  const of = k === 'steps' || k === 'sidewalk' ? 'slabs' : laid ? 'asphalt' : known || UNKNOWN[k] || 'asphalt';
  const w = path || (cycles && of === 'dirt' && on === 'dirt') ? PATH_WIDE[of] : WIDE[k] ?? (hill ? 6.4 : 3.4);
  const red = !hill && (cycles || !WIDE[k]) && !path, bare = { w, mid: false, edge: false };
  if (of === 'setts' && has.paving) return { ...bare, colour: SLABS, mat: has.paving };
  if (of === 'setts') return { ...bare, ...(red ? { colour: S.path, mat: 'clinkers' } : paved(S, S.cobble)) };
  if (of === 'gravel') return { ...bare, colour: S.gravel, mat: of };
  if (of === 'dirt') return { ...bare, colour: S.dirt, mat: of };
  if (of === 'slabs') return { ...bare, colour: SLABS, mat: of };
  const colour = laid ? has.path : red ? S.path : k === 'track' ? '#8b8e93' : S.road;
  return { w, colour, mat: of, mid: cycles ? 'path' : lined || !WIDE[k] && !path, edge: lined || (hill && !WIDE[k] && !path) };
}
// A road one drives through on, with the lines a stretch has (stretches.js).
export const isThrough = k => LINED.test(k) || k === 'unclassified';
const LINED = /motorway|trunk|primary|secondary|tertiary/, PAVEMENTS = /path|footway|bridleway|sidewalk|steps/;

// One side of an avenue: another road of its class goes the same way or back from TWIN[0] to TWIN[1] m beside it. Who rides there meets nobody, and the
// line down its middle parts two lanes that go one way: broken, and white in every country (rio #1379 #4137 #31721, montreal #4806 #11091, bogota #3731).
export const ONE = { one: true, mid: { c: '#dcdcd4', dash: [3, 9] } };
// The map may have both sides as one line: then no further apart than TWIN[2]. As high as each other, to LEVEL m a m: the next leg of a hairpin is not.
const TWIN = [4, 40, 16], BESIDE = 40, LEVEL = 0.07;
// (x, y, dir) => whether a road of the map that goes that way there (or back) is one, of all those of a class that has lines.
export function sidesOf(world) {
  const cells = new Map(), of = v => Math.floor(v / BESIDE), key = (i, j) => i * 65536 + j;
  for (const r of world.roads || []) if (LINED.test(r[0])) for (let i = 1; i < r[2].length; i++) {
    const [[x, y], [u, v]] = [r[2][i - 1], r[2][i]], l = Math.hypot(u - x, v - y), n = Math.ceil(l / 10);
    for (let k = 0; k <= n && l; k++) {
      const p = [x + ((u - x) * k) / n, y + ((v - y) * k) / n, (u - x) / l, (v - y) / l, r], c = key(of(p[0]), of(p[1]));
      (cells.get(c) || cells.set(c, []).get(c)).push(p);
    }
  }
  // Those within BESIDE m of a place that go its way: how far to its right each is.
  const beside = (x, y, dx, dy, fn) => {
    for (let i = of(x) - 1; i <= of(x) + 1; i++) for (let j = of(y) - 1; j <= of(y) + 1; j++) for (const p of cells.get(key(i, j)) || []) {
      const a = p[0] - x, b = p[1] - y;
      if (Math.abs(a * dx + b * dy) < 8 && Math.abs(p[2] * dx + p[3] * dy) > 0.95) fn(p, Math.abs(a * dy - b * dx));
    }
  };
  return (x, y, dir) => {
    const dx = Math.sin(dir), dy = Math.cos(dir);
    let own = null, least = 5, other = false;
    beside(x, y, dx, dy, (p, off) => { if (off < least) { least = off; own = p[4]; } });
    if (own) beside(x, y, dx, dy, (p, off) => {
      other ||= off > TWIN[0] && off < TWIN[p[4] === own ? 2 : 1] && p[4][0] === own[0] && Math.abs(world.near.at(p[0], p[1]) - world.near.at(x, y)) < Math.max(1.5, off * LEVEL);
    });
    return other;
  };
}

// The class of the route's own road at each of its points, without the
// map's slips, and which point's surface goes with it: [class, point]. Up
// to three points of no class (no road of the map within reach) take the
// class and surface of those before them and after them, each half; one or
// two of another class between two of one (a road the route crosses), that
// class. For how it looks, as the map's road it rides (lookOf).
export function steady(own) {
  const k = own.map(o => o?.[0] || ''), out = k.map((v, i) => [v, i]);
  for (let i = 0; i < k.length;) {
    let j = i;
    while (j + 1 < k.length && k[j + 1] === k[i]) j++;
    const before = k[i - 1] || '', after = k[j + 1] || '', n = j - i + 1;
    if (!k[i] && n <= 3 && (before || after)) {
      for (let t = i; t <= j; t++) {
        const src = (t - i <= (n - 1) / 2 && before) || !after ? i - 1 : j + 1;
        out[t] = [k[src], src];
      }
    } else if (k[i] && n <= 2 && before && before === after) for (let t = i; t <= j; t++) out[t] = [before, t];
    i = j + 1;
  }
  return out;
}

// For the drawn road, which has no map: where the road runs with water on
// both sides, [[from, to, piers]] in m. piers 1: over the water itself (a
// bridge, the barrier in the Oosterschelde), else 0 (a dam). A side is wet
// in two of four spots out to 60 m: a ditch is no water. Every 10 m; a
// stretch of 60 m or more, a gap of 20 m in it is closed.
export function waters(world, route) {
  const wet = k => k === WATER || k === SEA;
  const place = placer(route, world.lat0, world.lon0);
  const marks = [];
  for (let d = 0; d < route.total; d += 10) {
    const p = place(d);
    const at = off => wet(world.cls.nearest(p.x + Math.cos(p.dir) * off, p.y - Math.sin(p.dir) * off));
    const side = e => [15, 25, 40, 60].filter(o => at(e * o)).length >= 2;
    marks.push(at(0) ? 2 : side(-1) && side(1) ? 1 : 0);
  }
  for (let i = 1; i < marks.length - 1; i++) {
    if (marks[i] || !marks[i - 1]) continue;
    const j = marks.findIndex((m, k) => k > i && m);
    if (j > 0 && j - i <= 2) marks.fill(1, i, j);
  }
  const out = [];
  for (let i = 0; i < marks.length;) {
    let j = i;
    while (j < marks.length && marks[j] === marks[i]) j++;
    if (marks[i]) out.push([i * 10, Math.min(j * 10, Math.floor(route.total)), marks[i] - 1]);
    i = j;
  }
  // Whole stretches of water (dam and piers together) of 60 m or more.
  return out.filter((w, k) => {
    let a = k, b = k;
    while (a > 0 && out[a - 1][1] === out[a][0]) a--;
    while (b < out.length - 1 && out[b + 1][0] === out[b][1]) b++;
    return out[b][1] - out[a][0] >= 60;
  });
}

// For the feel of the road: where the route's own road is no plain asphalt,
// [[from, to, kind]] in m, from the surface the map gives at each point of
// the route (world.own, made for this route). The kinds as Overture Maps
// names them; paved (asphalt, concrete) and what the map does not know are
// left out. But a path or track of which it knows no surface, and that is no
// cycle path, is of earth, the same as what it joins; one of LINK m at most
// is as the road it joins, of asphalt or gravel too. A gap of two points
// (20 m) or less between two of a kind is closed; a stretch of fewer than
// three (30 m) is left out. What stretches.js says of it goes over the map.
export const SURFACES = ['paving_stones', 'gravel', 'dirt', 'unpaved', 'metal'];
const LINK = 120;
export function surfaces(world, route) {
  const own = world.own || [];
  if (own.length !== route.n) return [];
  const kind = own.map(o => (SURFACES.includes(o?.[1]) ? o[1] : null));
  const bare = o => !!o && (!o[1] || o[1] === 'unknown') && (isTrail(o[0]) || o[0] === 'track');
  for (let i = 0, j; i < kind.length; i = j + 1) {
    for (j = i; bare(own[j]);) j++;
    const long = (j - i) * route.step > LINK, of = j > i && [kind[i - 1], kind[j]].find(k => k === 'dirt' || k === 'unpaved' || (k === 'gravel' && !long));
    if (of || long) kind.fill(of || 'dirt', i, j);
  }
  const has = route.lat ? hintsOf(stretchesOn(route)) : () => ({});
  for (let i = 0; i < kind.length; i++) kind[i] = has(i * route.step).surface ?? kind[i];
  const gap = Math.round(20 / route.step), least = Math.round(30 / route.step);
  for (let i = 1; i < kind.length; i++) {
    if (kind[i] || !kind[i - 1]) continue;
    let j = i;
    while (j < kind.length && !kind[j]) j++;
    if (j < kind.length && kind[j] === kind[i - 1] && j - i <= gap) kind.fill(kind[j], i, j);
    i = j;
  }
  const out = [];
  for (let i = 0; i < kind.length;) {
    let j = i;
    while (j < kind.length && kind[j] === kind[i]) j++;
    if (kind[i] && j - i >= least) out.push([Math.round(i * route.step), Math.min(Math.round(j * route.step), Math.floor(route.total)), kind[i]]);
    i = j;
  }
  return out;
}

// What the route's own road is at d m along it: { k, surf: its class and
// surface, has: what stretches.js says of it (on: stretchesOn's), q: how it
// looks }: the map's road it rides there, of the surface it rides as (surfaces).
export function looksOf(world, route, S, on) {
  const kinds = steady(world.own || []), surface = surfaces(world, route), hints = hintsOf(on);
  return d => {
    const i = Math.min(kinds.length - 1, Math.round(d / route.step)), [k, src] = kinds[i] || ['', i], has = hints(d), at = d + (src - i) * route.step;
    const kind = surface.find(([a, b]) => at >= a && at < b)?.[2] ?? has.surface;
    const surf = world.own?.[src]?.[1];
    // Who rides a track meets no cars, as on a cycle path.
    return { k: has.track ? 'cycleway' : k, surf, has, q: lookOf([k, surf], S, { ...has, surface: kind }) };
  };
}

// How wide the road is, for who rides in whose lee (wind.js): [[from, to, m]]
// where the map knows its class, as wide as the 3D world lays it. A stretch
// shorter than 30 m is as wide as the one before it.
export function widths(world, route, S) {
  const own = world.own || [], out = [];
  if (own.length !== route.n) return [];
  const look = looksOf(world, route, S, route.lat ? stretchesOn(route) : []), w = own.map((_, i) => look(i * route.step)).map(({ k, q }) => (k ? q.w : 0));
  for (let i = 0, j = 0; i < w.length; i = j) {
    while (j < w.length && w[j] === w[i]) j++;
    const last = out.at(-1);
    if (last && (last[2] === w[i] || (j - i) * route.step < 30)) last[1] = j;
    else out.push([i, j, w[i]]);
  }
  return out.filter(([, , m]) => m).map(([a, b, m]) => [Math.round(a * route.step), Math.min(Math.round(b * route.step), Math.floor(route.total)), m]);
}
