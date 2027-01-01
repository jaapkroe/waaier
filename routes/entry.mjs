// A route's entry, <id>.json (README.md), read and checked: every step that
// makes a route begins here, so a field forgotten or mistyped stops the
// first one, and it says which. node routes/entry.mjs <id> prints the entry,
// for route.py.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { KINDS, MOODS } from '../web/js/engine/lands.js';
import { LANDS, REGIONS } from '../web/js/engine/looks.js';
import { DEFAULTS, valid } from '../web/js/engine/sky.js';

const HERE = new URL('.', import.meta.url);
export const ids = readdirSync(HERE).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();

const text = v => typeof v === 'string' && !!v.trim(), more = v => Number.isFinite(v) && v > 0;
const inBox = ([w, s, e, n], [lat, lon]) => lat >= s && lat <= n && lon >= w && lon <= e;
// What each field may be, and that in words; with ? it may be left out.
const ENTRY = {
  name: [text, 'a text'],
  land: [v => Object.hasOwn(LANDS, v), 'a country of LANDS in web/js/engine/looks.js'],
  kind: [v => KINDS.includes(v), `one of ${KINDS.join(', ')}`],
  hint: [v => Array.isArray(v) && v.length === 4 && v.every(text), 'a text in Dutch, English, German and French'],
  'mood?': [v => Array.isArray(v) && v.length > 0 && v.every(x => MOODS.includes(x)), `some of ${MOODS.join(', ')}`],
  sky: [v => valid(v) && Object.keys(DEFAULTS).every(k => Object.hasOwn(Object(v), k)), 'a season, a time and a weather of web/js/engine/sky.js'],
  view: [v => { const { at, ...rest } = Object(v); return more(at) && !Object.keys(rest).length; }, 'at: a number of m'],
  'note?': [text, 'a text'],
  src: [text, 'a text'],
  licence: [text, 'a text'],
  smooth: [more, 'a number of m'],
  'way?': [v => Object(v) === v, 'an object'],
  world: [v => Object(v) === v, 'an object'],
};
const WAY = {
  bbox: [v => Array.isArray(v) && v.length === 4 && v[0] < v[2] && v[1] < v[3], '[west, south, east, north]'],
  via: [(v, { bbox }) => Array.isArray(v) && v.length > 1 && v.every(p => Array.isArray(p) && (!bbox || inBox(bbox, p))), 'two places [north, east] or more, in its bbox'],
  'roads?': [v => ['bike', 'road', 'pass'].includes(v), 'bike, road or pass'],
  'costs?': [v => Object(v) === v && Object.values(v).every(more), 'a number for each class of road'],
  'tunnels?': [more, 'a number of m'],
  'median?': [v => more(v) || (Array.isArray(v) && v.length === 3 && more(v[0]) && v.slice(1).every(Array.isArray)), 'a number of m, or that and two places [north, east]'],
  'top?': [v => v === true, 'true'],
  'track?': [v => { const { ends, round, laps, ...rest } = Object(v); return !Object.keys(rest).length && Array.isArray(ends) && ends.length === 2 && ends.every(Array.isArray) && more(round) && more(laps); },
    'ends: two places [north, east], round: a number of m, laps: how many'],
  'over?': [v => Array.isArray(v) && v.every(b => b.length === 2 || (b.length === 3 && b[2] >= 0)), 'pairs of places [north, east], with how many m it rises or without'],
};
const WORLD = {
  margin: [more, 'a number of m'],
  far: [v => typeof v === 'boolean', 'true or false'],
  style: [v => Object.hasOwn(REGIONS, v), 'a region of REGIONS in web/js/engine/looks.js'],
  fog: [more, 'a number of m'],
  'signs?': [v => text(v) && v.split(' ').every(s => ['bends', 'km'].includes(s)), 'bends, km or both'],
};

function check(m, fields, of) {
  const out = Object.keys(m).filter(k => !(k in fields) && !(`${k}?` in fields)).map(k => `${of}${k} is nothing we know`);
  for (const [f, [ok, what]] of Object.entries(fields)) {
    const k = f.replace('?', '');
    if (m[k] === undefined ? k === f : !ok(m[k], m)) out.push(`${of}${k} ${m[k] === undefined ? 'is missing' : `is ${JSON.stringify(m[k])}`}: ${what}`);
  }
  return out;
}
// All that is wrong with an entry, in words.
export function faults(m) {
  const { way, world } = m, out = [...check(m, ENTRY, ''), ...(Object(way) === way ? check(way, WAY, 'way.') : []), ...(Object(world) === world ? check(world, WORLD, 'world.') : [])];
  if (way && !way.roads && !way.costs) out.push('way.roads is missing: bike, road or pass, or costs of its own');
  return out;
}

// The entry of a route of ours; throws what is wrong with it.
export function entry(id) {
  const file = new URL(`${id}.json`, HERE);
  if (!existsSync(file)) throw new Error(`no routes/${id}.json`);
  let m;
  try { m = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`routes/${id}.json: ${e.message}`); }
  const bad = faults(m);
  if (bad.length) throw new Error(bad.map(b => `routes/${id}.json: ${b}`).join('\n'));
  return m;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(entry(process.argv[2]))); } catch (e) { console.error(e.message); process.exit(1); }
}
