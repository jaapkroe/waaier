// The built-in routes as plain points, for bake.py: node docs/mockups/o8/routes.mjs > routes.json
import { readFileSync } from 'node:fs';
import { unpack } from '../../../web/js/engine/route.js';

const all = JSON.parse(readFileSync(new URL('../../../web/routes.json', import.meta.url)));
console.log(JSON.stringify(all.map(p => { const r = unpack(p); return { id: p.id, lat: r.lat, lon: r.lon, ele: r.ele, step: r.step }; })));
