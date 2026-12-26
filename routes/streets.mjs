// The streets a route rides, by name, for the title over the profile
// (web/js/engine/names.js): from Overture's roads, as the bake finds the
// road ridden among them (web/js/engine/follow.js), so not a side street or
// the road over a bridge. routes.mjs puts them in web/roads/<id>.json.
import { follow, NEAR } from '../web/js/engine/follow.js';
import { Lines, length, local } from '../web/js/engine/geom.js';
import { readable } from '../web/js/engine/latin.js';
import { wkb } from '../web/js/engine/wkb.js';
import { rowsOf } from './bake.mjs';

// How far a street is ridden at least, m, to be said: between two bits of another one it is a crossing, or a corner cut; where a street
// has no name for a while, it goes on.
const AMID = 100, GAP = 500, LEAST = 50, NAMELESS = 100;

// [[from, name], ...], in m along the route; '' where the map has no name for the road.
export async function streets(route) {
  const m = 0.0005, ends = a => [a.reduce((p, q) => Math.min(p, q)) - m, a.reduce((p, q) => Math.max(p, q)) + m];
  const [w, e] = ends(route.lon), [s, n] = ends(route.lat);
  return along(await rowsOf('segment', [w, s, e, n], ['subtype', 'class', 'names', 'routes', 'geometry']), route);
}

// Where a street lies beside a cycle path that has no name of its own, it is the street's.
const STREET = /^(primary|secondary|tertiary|trunk|residential|unclassified|living_street)$/;

// rows: Overture's segments, with their geometry as it stands there.
export function along(rows, route) {
  const [lat0, lon0] = [route.lat[0], route.lon[0]], coords = Float64Array.from(route.lat.flatMap((lat, i) => [route.lon[i], lat]));
  const { points } = local({ type: 'MultiPoint', dims: 'XY', coords }, lat0, lon0), line = new Lines([points]), roads = [], said = new Map();
  const xs = points.filter((_, i) => i % 2 === 0), ys = points.filter((_, i) => i % 2);
  for (const { subtype, class: k, names, routes, geometry } of rows) {
    if (subtype !== 'road') continue;
    // A name in another script is said as the first road of that name says it.
    if (names?.primary && !said.get(names.primary)) said.set(names.primary, readable(names.primary, names.common));
    const g = local(wkb(geometry), lat0, lon0);
    if (g.type === 'LineString' && line.within(g, NEAR)) roads.push({ line: g.lines[0], foot: /footway|steps|pedestrian/.test(k), k, names, routes, long: length(g.lines[0]) });
  }
  const name = (road, m) => called(road, m / road.long, said), on = follow(roads, xs, ys).map(p => p && [roads[p[0]], p[1]]);
  const streets = roads.filter(r => STREET.test(r.k) && r.names?.primary), beside = follow(streets, xs, ys);
  return steady(on.map((p, i) => (p && name(...p)) || (p?.[0].k === 'cycleway' && beside[i] ? name(streets[beside[i][0]], beside[i][1]) : '')), route.step);
}

const covers = (o, t) => !o.between || (t >= o.between[0] && t <= o.between[1]);
// What a road is called at share t of it: its name there, else that of the through road it is part of: its number (N375), or its name.
function called({ names, routes }, t, said) {
  const rules = names?.rules?.filter(r => r.variant === 'common' && !r.language), own = rules?.length ? rules.find(r => covers(r, t))?.value : names?.primary;
  const through = (routes || []).filter(r => covers(r, t)).flatMap(r => [/^[\w -]*[A-Z][\w -]*$/.test(r.ref || '') ? r.ref : '', readable((r.name || '').replace(/ \(.*\)$/, ''))]);
  return (own && (said.get(own) ?? readable(own))) || through.find(Boolean) || '';
}

// The names of the route's points as runs, a short one gone into the one before it.
export function steady(names, step) {
  const runs = [];
  for (const [i, name] of names.entries()) if (runs.at(-1)?.name === name) runs.at(-1).n++; else runs.push({ at: i, n: 1, name });
  const join = () => { for (let i = runs.length - 1; i > 0; i--) if (runs[i].name === runs[i - 1].name) { runs[i - 1].n += runs[i].n; runs.splice(i, 1); } };
  const least = (r, i) => (i && runs[i - 1].name === runs[i + 1]?.name ? (r.name ? AMID : GAP) : r.name ? LEAST : NAMELESS);
  // The shortest first, so that what is left of a street cut up by crossings is whole again.
  for (;;) {
    join();
    const gone = runs.length > 1 && runs.map((r, i) => [r.n * step, i, least(r, i)]).filter(([m, , min]) => m < min).sort((a, b) => a[0] - b[0])[0];
    if (!gone) return runs.map(r => [Math.round(r.at * step), r.name]);
    const [, i] = gone, to = runs[i ? i - 1 : 1];
    to.n += runs[i].n;
    if (!i) to.at = 0;
    runs.splice(i, 1);
  }
}
