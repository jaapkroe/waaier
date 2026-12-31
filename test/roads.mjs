// The routes for the tests: each of routes.json with its road from roads/<id>.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { at, build, meters, pack, unpack } from '../web/js/engine/route.js';

export const LIGHT = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
export const ROADS = LIGHT.map(p => ({ ...p, ...JSON.parse(readFileSync(new URL(`../web/roads/${p.id}.json`, import.meta.url), 'utf8')) }));

// How far along the route it comes by this place, [lat, lon], the first time: a test names a spot by its place on earth, so that a longer
// run-in or another start does not move it. Its road has to pass there, within 20 m.
// from: where to begin, m, on a road ridden both ways.
export function metreAt(route, [lat, lon], from = 0) {
  let best = 20, on = -1;
  for (let d = from; d < route.total; d++) {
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
// The dunes on the lap of the Bollenstreek.
export const DUNES = [52.32995, 4.49903];
// Mr. Visserplein, on the lap of Amsterdam.
export const VISSERPLEIN = [52.36878, 4.90448];
// Nijmegen on the lap there: De Oversteek, Lent, the Waalbrug and up to the Valkhof.
export const NIJMEGEN = [[51.8497, 5.84972], [51.8478, 5.87175]];
// The Zevenheuvelenweg on that lap.
export const HILLS = [[51.81782, 5.92205], [51.77598, 5.93258]];
// Down the Daalhemerweg and up the Cauberg, on the last lap of the Amstel Gold Race.
export const CAUBERG = [[50.85336, 5.82257], [50.85814, 5.82178]];
// Down from the Posbank to Rheden, on the lap of the Veluwezoom.
export const POSBANK = [[52.0275, 6.0215], [52.01102, 6.03045]];
// The woods of the Imbosch, on that lap.
export const WOODS = [[52.03229, 6.05669], [52.06183, 6.01306]];
// The climb of the Schauinsland, from the Bohrer to its top, on the loop from Freiburg.
export const SCHAUINSLAND = [[47.94025, 7.86804], [47.90699, 7.89094]];
// The Großglockner from Ferleiten to the Edelweißspitze, on the road there from Bruck.
export const GLOCKNER = [[47.17190, 12.81594], [47.12358, 12.83078]];
// The Lavaux's road by the lake, with the railway along it, on the loop there.
export const LAKE = [[46.48388, 6.75632], [46.47335, 6.7952]];
// Over the Golden Gate Bridge, on the way to Hawk Hill.
export const GOLDEN = [[37.80799, -122.47663], [37.82916, -122.4798]];
// The Posbank up and down again: a lap that goes out and back, turning round at its end and halfway, as none of ours does.
export function upAndDown() {
  const { route: r } = leg({ route: unpack(ROADS.find(p => p.id === 'veluwezoom')) }, ...POSBANK), down = r.lat.map((lat, i) => ({ lat, lon: r.lon[i], ele: r.ele[i] }));
  return { id: 'up and down', land: 'NL', ...pack(build('Posbank', [...down.toReversed(), ...down.slice(1)], { loop: true })) };
}
// A stretch of a route, from the place a to the place b, as a road of its own, one way: a test of one climb does not pay for all of a long
// lap. With its world, that has it so too (own).
export function leg({ world, route }, a, b) {
  const i = Math.round(metreAt(route, a) / route.step), j = Math.round(metreAt(route, b) / route.step), cut = l => l?.slice(i, j + 1);
  const { water, surface, width, around, ...rest } = route;
  return { world: world && { ...world, own: cut(world.own) },
    route: { ...rest, n: j - i + 1, total: (j - i) * route.step, loop: false, lat: cut(route.lat), lon: cut(route.lon), ele: cut(route.ele), grade: cut(route.grade) } };
}
