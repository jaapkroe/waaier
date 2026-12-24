// How a road of the map's class and surface looks and rides.
import { hintsOf, stretchesOn } from '../stretches.js';
import { LOOSE, SEA, SLABS, WATER } from './land.js';
import { placer } from './line.js';

// What the map calls paving stones, in a colour of the region S.
export const paved = (S, colour) => ({ colour, mat: S.paving });

// How wide a road of its class is, how it is marked (mid: the country's
// line down the middle, 'path' a path's), and, where the map says it is of
// setts or gravel, its colour then (roadOf, sideOf). S: the region
// (looks.js); in a hill land grey roads, no red cycle paths.
export function classOf([k, surf], S) {
  const hill = S.hill;
  const loose = surf && /gravel|compacted|dirt|ground|unpaved|grass/.test(surf);
  // Setts and clinkers (paved), and a road of gravel: their own colour, no lines.
  if (k !== 'track' && (surf === 'paving_stones' || (loose && k !== 'path' && k !== 'footway'))) {
    const q = classOf([k, null], S);
    return surf === 'paving_stones' ? { ...q, ...paved(S, S.cobble), mid: false, edge: false } : { ...q, colour: S.gravel, mat: 'gravel', mid: false, edge: false };
  }
  const A = 'asphalt';
  if (k === 'cycleway' || k === 'footway' || k === 'path' || k === 'bridleway') return { w: 3.2, colour: hill ? S.road : S.path, mat: A, mid: 'path', edge: false };
  if (k === 'pedestrian') return { w: 4, colour: S.road, mat: surf === 'paved' ? A : 'slabs', mid: false, edge: false }; // a park's road, or a shopping street
  if (k === 'track') {
    const of = surf === 'paving_stones' ? paved(S, S.cobble) : loose ? { colour: S.gravel, mat: 'gravel' } : { colour: '#8b8e93', mat: A };
    return { w: 3, ...of, mid: false, edge: false };
  }
  if (k === 'primary' || k === 'trunk') return { w: 7, colour: S.road, mat: A, mid: true, edge: true };
  if (k === 'secondary') return { w: 6.4, colour: S.road, mat: A, mid: true, edge: true };
  if (k === 'tertiary') return { w: 5.8, colour: S.road, mat: A, mid: true, edge: true };
  if (k === 'residential' || k === 'living_street' || k === 'unclassified') return { w: 5, colour: S.road, mat: A, mid: false, edge: false };
  if (k === 'service') return { w: 3.6, colour: S.road, mat: A, mid: false, edge: false };
  return { w: hill ? 6.4 : 3.4, colour: hill ? S.road : S.path, mat: A, mid: true, edge: hill };
}

// A path that is no cycle path; how wide it is where it is of earth, m, and a cycle path of earth too: a trail for mountain bikes.
export const isTrail = k => k === 'path' || k === 'bridleway';
const TRAIL = 1.4;

// The route's own road: its class from the map at each point, its surface
// from the stretches roads/<id>.json has (surfaces), so that it looks as it
// rides: setts and clinkers in the place's colour (red-brown in the Low
// Countries, grey stone in the mountains), red ones on a cycle path; gravel
// and dirt (LOOSE), a path of which is a TRAIL wide. Without lines.
export function roadOf([k, surf], S, kind) {
  const q = classOf([k, surf === 'paved' ? surf : null], S);
  if (kind === 'paving_stones') return { ...q, ...paved(S, q.colour === S.path && !S.hill ? S.path : S.cobble), mid: false, edge: false };
  if (kind === 'gravel') return { ...q, colour: S.gravel, mat: 'gravel', mid: false, edge: false };
  return LOOSE[kind] ? { ...q, ...((isTrail(k) || (k === 'cycleway' && kind === 'dirt')) && { w: TRAIL }), colour: LOOSE[kind], mat: 'dirt', mid: false, edge: false } : q;
}

// The class of the route's own road at each of its points, without the
// map's slips, and which point's surface goes with it: [class, point]. Up
// to three points of no class (no road of the map within reach) take the
// class and surface of those before them and after them, each half; one or
// two of another class between two of one (a road the route crosses), that
// class. For how it looks, as the map's road it rides (roadOf).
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

// The roads and paths beside it: a road or cycle path as ours (roadOf), so
// that one looks the same where the route leaves it; but a pavement is no
// red cycle path, and a footpath or track is narrower.
export function sideOf([k, surf], S) {
  const hill = S.hill;
  const loose = surf && /gravel|compacted|dirt|ground|unpaved|grass|sand/.test(surf);
  if (k === 'footway' || k === 'pedestrian' || k === 'steps' || k === 'sidewalk') return { w: 1.6, colour: SLABS, mat: 'slabs' };
  const soft = hill || loose || !surf;
  if (isTrail(k)) return { w: hill ? 1 : TRAIL, colour: hill ? '#aaa684' : soft ? '#c8b48d' : SLABS, mat: soft ? 'dirt' : 'slabs' };
  if (k === 'track') return { w: 2.6, colour: hill ? '#aaa684' : soft ? '#bba57f' : '#8b8e93', mat: soft ? 'dirt' : 'asphalt' };
  return roadOf([k], S, SURFACES.includes(surf) ? surf : '');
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
    const long = (j - i) * route.step > LINK, of = j > i && [kind[i - 1], kind[j]].find(k => LOOSE[k] || (k === 'gravel' && !long));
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

// How wide the road is, for who rides in whose lee (wind.js): [[from, to, m]]
// where the map knows its class, as wide as the 3D world lays it. A stretch
// shorter than 30 m is as wide as the one before it.
export function widths(world, route, S) {
  const own = world.own || [], out = [];
  if (own.length !== route.n) return [];
  const on = surfaces(world, route), kindAt = d => on.find(([a, b]) => d >= a && d < b)?.[2];
  const w = steady(own).map(([k, i]) => (k ? roadOf([k], S, kindAt(i * route.step)).w : 0));
  for (let i = 0, j = 0; i < w.length; i = j) {
    while (j < w.length && w[j] === w[i]) j++;
    const last = out.at(-1);
    if (last && (last[2] === w[i] || (j - i) * route.step < 30)) last[1] = j;
    else out.push([i, j, w[i]]);
  }
  return out.filter(([, , m]) => m).map(([a, b, m]) => [Math.round(a * route.step), Math.min(Math.round(b * route.step), Math.floor(route.total)), m]);
}
