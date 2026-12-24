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
