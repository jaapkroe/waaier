import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { entry, faults, ids } from '../routes/entry.mjs';
import { landOf, partOf } from '../web/js/engine/lands.js';
import { unpack } from '../web/js/engine/route.js';
import { DEFAULTS, keep } from '../web/js/engine/sky.js';
import { FIRST, WENT, nowOf, skyWith } from '../web/js/roads.js';

test('the country of a route and the part of the world that is in; without a land the Netherlands', () => {
  assert.deepEqual([{ id: 'a' }, { land: 'FR' }, { land: 'nl' }].map(landOf), ['NL', 'FR', 'NL'], 'not a code: as if none');
  assert.deepEqual(['NL', 'ZA', 'JP', 'US', 'BR', 'NZ', 'TR', 'XX'].map(partOf), ['europe', 'africa', 'asia', 'america', 'america', 'oceania', 'asia', 'europe']);
});

// One file for each route holds all of it (routes/README.md): what the choice
// shows, where its road comes from, and how its world is baked.
test('each route has its entry in routes/, and routes.json says the same', () => {
  const dir = new URL('../routes/', import.meta.url), files = readdirSync(dir), light = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
  assert.deepEqual(light.map(p => p.id), ids, 'by id: node routes/routes.mjs');
  assert.deepEqual(files.filter(f => f.endsWith('.gpx') && !ids.includes(f.slice(0, -4))), [], 'no road without a route');
  for (const p of light) {
    const { name, land, kind, mood, sky, hint, src, world } = entry(p.id);
    assert.deepEqual([p.name, p.land, p.kind, p.mood, p.sky, p.hint, p.src, p.world], [name, land, kind, mood, keep(sky), hint, src, !!world], `${p.id}: node routes/routes.mjs ${p.id}`);
    assert.ok(files.includes(`${p.id}.gpx`), `${p.id}: no road`);
  }
});

// A route of ours chosen brings the sky it proposes; one of one's own, or a place on the map, leaves the plan's as it is.
// The first route's is as at first, so that who never chose one rides in what it proposes too.
test('a plan gets the sky its route proposes', () => {
  const routes = [{ id: 'a', sky: { season: 'spring' } }, { id: 'b' }], plan = { route: 'b', sky: { weather: 'rain' }, changing: 7, wind: { bft: 5, from: 90 } };
  assert.deepEqual({ ...plan, ...skyWith(routes, 'a') }, { ...plan, sky: { season: 'spring' }, changing: undefined }, 'the wind stays');
  assert.deepEqual({ ...plan, ...skyWith(routes, 'b') }, { ...plan, sky: undefined, changing: undefined }, 'a clear summer’s day');
  for (const id of ['gpx', 'open', { lat: 52, lon: 5 }, undefined]) assert.deepEqual(skyWith(routes, id), {});
  assert.deepEqual(entry(FIRST).sky, DEFAULTS);
});

// Who takes a route out is told here what still names it: the plan of who never
// chose one, and a plan or a time of before (roads.js's WENT).
test('a route that went keeps its name, and one there is now takes its place', () => {
  assert.ok(ids.includes(FIRST), `${FIRST} (roads.js's FIRST) is no route: whoever has not chosen one rides it`);
  for (const [id, { name, now }] of Object.entries(WENT)) {
    assert.ok(!ids.includes(id), `${id} is still a route`);
    assert.ok(typeof name === 'string' && name, `${id}: the name it had`);
    assert.ok(ids.includes(now), `${id}: ${now}, in its place, is no route`);
    assert.equal(nowOf(id), now);
  }
  assert.deepEqual([FIRST, 'open', 'gpx', undefined].map(nowOf), [FIRST, 'open', 'gpx', undefined], 'any other as it is');
});

// Who makes a route hears at the first step which field is forgotten or
// mistyped, not from what goes wrong with it later.
test('an entry with a field missing, wrong or unknown is refused, and it says which', () => {
  const { costs, ...way } = entry('prato').way, whole = { ...entry('prato'), way: { ...way, roads: 'pass' } };
  assert.ok(costs);
  const without = path => { const m = structuredClone(whole), keys = path.split('.'), last = keys.pop(); delete keys.reduce((o, k) => o[k], m)[last]; return faults(m); };
  for (const path of ['name', 'land', 'kind', 'hint', 'src', 'licence', 'smooth', 'sky', 'view', 'world', 'way.bbox', 'way.via', 'way.roads', 'world.margin', 'world.far', 'world.style', 'world.fog'])
    assert.match(without(path)[0] || '', new RegExp(`^${path} is missing: .`), path);
  for (const path of ['note', 'mood', 'way.top', 'world.signs', 'way']) assert.deepEqual(without(path), [], `${path} may be left out`);
  const wrong = more => faults({ ...whole, ...more }).join();
  assert.match(wrong({ land: 'fr' }), /^land is "fr": a country/);
  assert.match(wrong({ kind: 'mountain' }), /^kind is "mountain": one of climb, flat/);
  assert.match(wrong({ mood: ['steep'] }), /^mood is .*some of sea, high/);
  assert.match(wrong({ view: { at: 500, time: 'evening' } }), /^view is .*a number of m/, 'its picture is in its own sky');
  for (const sky of [{ ...whole.sky, time: 'night' }, { season: 'spring', time: 'day' }]) assert.match(wrong({ sky }), /^sky is .*a season, a time and a weather/);
  assert.match(wrong({ hint: ['Alleen Nederlands'] }), /^hint is .*Dutch, English, German and French$/);
  assert.match(wrong({ smoth: 120 }), /^smoth is nothing we know$/);
  assert.match(wrong({ world: { ...whole.world, style: 'vogezen' } }), /^world\.style is "vogezen": a region/);
  assert.match(wrong({ way: { ...whole.way, via: whole.way.via.map(([lat, lon]) => [lon, lat]) } }), /^way\.via is .*north, east/, 'the wrong way round');
  // A bridge the map has in part: its two ends, and how many m it rises.
  const over = rise => wrong({ way: { ...whole.way, over: [[[46.5, 10.5], [46.6, 10.6], ...rise]] } });
  assert.deepEqual([[], [0], [10]].map(over), ['', '', '']);
  assert.match(over(['hoog']), /^way\.over is .*how many m it rises/);
  assert.throws(() => entry('nergens'), /^Error: no routes\/nergens\.json$/);
});

// routes.json is light, for the choice; each road a file of its own, and
// both say the same of it.
test('routes.json says of each route what its road in roads/ is', () => {
  const light = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
  const files = readdirSync(new URL('../web/roads/', import.meta.url)).sort();
  assert.deepEqual(files, light.map(p => `${p.id}.json`).sort(), 'one road for each route, and no other');
  for (const p of light) {
    assert.equal(p.lat, undefined, `${p.id}: no points in routes.json`);
    const r = unpack(JSON.parse(readFileSync(new URL(`../web/roads/${p.id}.json`, import.meta.url), 'utf8')));
    assert.ok(r, p.id);
    assert.equal(p.name, r.name);
    assert.equal(p.loop, r.loop);
    assert.equal(p.gain, r.gain, `${p.id}: the climbing the ride has`);
    assert.equal(p.total, Math.round(r.total));
    assert.equal(p.src, r.src);
    if (!r.flat) {
      assert.ok(p.shape.length >= 50 && p.shape.length <= 100, `${p.id}: a small profile`);
      assert.ok(Math.abs(p.shape[0] - r.ele[0]) <= 1 && Math.abs(p.shape.at(-1) - r.ele[r.n - 1]) <= 1, p.id);
      assert.ok(p.steep > 0 && p.steep < 30, `${p.id}: steepest ${p.steep}%`);
    }
  }
  assert.ok(JSON.stringify(light).length < 1100 * light.length, 'about 1 kB a route');
});
