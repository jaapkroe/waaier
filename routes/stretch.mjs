// Where a stretch of a route lies on earth, for web/js/engine/stretches.js: node routes/stretch.mjs <id> <from> <to>, in m along the
// route. Prints its from, to and via (the fewest places its road keeps within STRAY m of the line over), and which metres that line gives.
import { readFileSync } from 'node:fs';
import { at, unpack } from '../web/js/engine/route.js';
import { STRETCHES, stretchesOn } from '../web/js/engine/stretches.js';

const STRAY = 10;
const [id, from, to] = process.argv.slice(2), route = unpack(JSON.parse(readFileSync(new URL(`../web/roads/${id}.json`, import.meta.url), 'utf8')));
const ds = Array.from({ length: Math.ceil((to - from) / 10) }, (_, i) => +from + i * 10).concat(+to);
const P = ds.map(d => at(route, d)).map(({ lat, lon }) => ({ lat, lon, x: lon * Math.cos((route.lat[0] * Math.PI) / 180) * 111195, y: lat * 111195 }));
// The places between a and b that are kept: the one furthest from the straight line, where that is more than STRAY, and on.
function kept(a, b) {
  const [p, q] = [P[a], P[b]], dx = q.x - p.x, dy = q.y - p.y, l = dx * dx + dy * dy || 1;
  let most = STRAY, k = -1;
  for (let i = a + 1; i < b; i++) {
    const t = Math.min(1, Math.max(0, ((P[i].x - p.x) * dx + (P[i].y - p.y) * dy) / l)), off = Math.hypot(P[i].x - p.x - dx * t, P[i].y - p.y - dy * t);
    if (off > most) { most = off; k = i; }
  }
  return k < 0 ? [] : [...kept(a, k), P[k], ...kept(k, b)];
}
const place = p => [+p.lat.toFixed(5), +p.lon.toFixed(5)], text = p => `[${p.join(', ')}]`, via = kept(0, P.length - 1).map(place);
console.log(`{ from: ${text(place(P[0]))}, to: ${text(place(P.at(-1)))}, has: {}${via.length ? `, via: [${via.map(text).join(', ')}]` : ''} }`);
for (const k in STRETCHES) delete STRETCHES[k];
STRETCHES.it = [{ from: place(P[0]), to: place(P.at(-1)), via, has: { side: 1 } }];
console.log('on', id, stretchesOn(route).map(([a, b]) => `${a} to ${Math.min(b, Math.round(route.total))} m`).join(', '), `of ${Math.round(route.total)}`);
