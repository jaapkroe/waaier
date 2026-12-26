// The outlines of the countries for the globe of the route choice →
// web/countries.json (make countries): {all, europe}, each a list of
// [code, numbers], as engine/globe.js reads them. All: every country, coarse
// (Natural Earth's 1:110m); europe: that part of the world finer (1:50m),
// for close by, where most routes are. From the npm packages world-atlas
// (Natural Earth, in the public domain) and i18n-iso-countries (the codes),
// in the folder given.
//   node routes/countries.mjs <node_modules>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const from = process.argv[2], json = f => JSON.parse(readFileSync(join(from, f), 'utf8'));
const CODE = Object.fromEntries(json('i18n-iso-countries/codes.json').map(([a2, , n]) => [String(n).padStart(3, '0'), a2]));

// The outer rings of each country, in hundredths of a degree.
function rings(file) {
  const { arcs, objects, transform: { scale, translate } } = json(`world-atlas/${file}`);
  const lines = arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]].map(v => Math.round(v * 100))); });
  const line = i => (i < 0 ? [...lines[~i]].reverse() : lines[i]);
  return objects.countries.geometries.flatMap(g => (g.type === 'Polygon' ? [g.arcs] : g.arcs || []).map(([outer]) => [CODE[g.id] || '', outer.flatMap((i, k) => line(i).slice(k ? 1 : 0))]));
}
const box = ring => { const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(v => v / 100); };
const EUROPE = [-25, 34, 41, 72];
// No islands of a few km, and no country far wider than Europe.
const near = ring => { const [w, s, e, n] = box(ring); return e > EUROPE[0] && w < EUROPE[2] && n > EUROPE[1] && s < EUROPE[3] && e - w < 60 && (e - w) * (n - s) > 0.02; };
const steps = ring => ring.flatMap(([x, y], i) => (i ? [x - ring[i - 1][0], y - ring[i - 1][1]] : [x, y]));

const out = { all: rings('countries-110m.json').map(([c, r]) => [c, steps(r)]), europe: rings('countries-50m.json').filter(([, r]) => near(r)).map(([c, r]) => [c, steps(r)]) };
const file = new URL('../web/countries.json', import.meta.url);
writeFileSync(file, JSON.stringify(out) + '\n');
console.log(`countries.json: ${out.all.length} outlines, ${out.europe.length} of Europe, ${Math.round(readFileSync(file).length / 1000)} kB`);
