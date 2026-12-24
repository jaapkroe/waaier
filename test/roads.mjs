// The routes for the tests: each of routes.json with its road from roads/<id>.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { at, meters } from '../web/js/engine/route.js';

export const LIGHT = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
export const ROADS = LIGHT.map(p => ({ ...p, ...JSON.parse(readFileSync(new URL(`../web/roads/${p.id}.json`, import.meta.url), 'utf8')) }));

// How far along the route it comes by this place, [lat, lon], the first time: a test names a spot by its place on earth, so that a longer
// run-in or another start does not move it. Its road has to pass there, within 20 m.
export function metreAt(route, [lat, lon]) {
  let best = 20, on = -1;
  for (let d = 0; d < route.total; d++) {
    const p = at(route, d), off = meters(p.lat, p.lon, lat, lon);
    if (off < best - 0.5) { best = off; on = d; }
  }
  assert.ok(on >= 0, `${route.name} does not come by ${lat}, ${lon}`);
  return on;
}

// The climb to the Alpe d'Huez on the lap there, from its foot to just past its top.
export const ALPE = [[45.06304, 6.0373], [45.08946, 6.07441]];
// The way from Nukerke over the Oude Kwaremont and the Paterberg on the lap in Flanders.
export const KWAREMONT = [[50.79929, 3.58178], [50.78902, 3.54368]];
// A stretch of a route, from the place a to the place b, as a road of its own, one way: a test of one climb does not pay for all of a long
// lap. With its world, that has it so too (own).
export function leg({ world, route }, a, b) {
  const i = Math.round(metreAt(route, a) / route.step), j = Math.round(metreAt(route, b) / route.step), cut = l => l?.slice(i, j + 1);
  const { water, surface, width, around, ...rest } = route;
  return { world: world && { ...world, own: cut(world.own) },
    route: { ...rest, n: j - i + 1, total: (j - i) * route.step, loop: false, lat: cut(route.lat), lon: cut(route.lon), ele: cut(route.ele), grade: cut(route.grade) } };
}
