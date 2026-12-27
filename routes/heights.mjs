// The heights of a route's points, for route.py: { lat: [...], lon: [...] } on stdin, in degrees, gives [m, ...] on stdout, as a
// rider's own route gets them (web/js/engine/profile.js).
import { readFileSync } from 'node:fs';
import { heightsAlong } from '../web/js/engine/profile.js';
import { direct } from './bake.mjs';

console.log(JSON.stringify(Array.from(await heightsAlong(JSON.parse(readFileSync(0, 'utf8')), direct().dem))));
