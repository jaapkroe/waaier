import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { entry, faults, ids } from '../routes/entry.mjs';
import { grouped, landOf, partOf } from '../web/js/engine/lands.js';
import { unpack } from '../web/js/engine/route.js';
import { FIRST, WENT, nowOf } from '../web/js/roads.js';

test('the routes by part of the world and country: the most routes first; without a land the Netherlands', () => {
  const routes = [{ id: 'a' }, { id: 'alpe', land: 'FR', total: 13794 }, { id: 'x', land: 'JP' }, { id: 'ballon', land: 'FR', total: 8765 }, { id: 'b' }, { id: 'y', land: 'US' },
    { id: 'z', land: 'CO' }, { id: 'q', land: 'IT' }, { id: 'bad', land: 'nl' }].map(r => ({ total: 9000, ...r }));
  assert.equal(landOf(routes[0]), 'NL');
  assert.equal(landOf(routes[1]), 'FR');
  assert.equal(landOf({ id: 'bad', land: 'nl' }), 'NL', 'not a code: as if none');
  assert.deepEqual(['NL', 'ZA', 'JP', 'US', 'BR', 'NZ', 'TR', 'XX'].map(partOf), ['europe', 'africa', 'asia', 'america', 'america', 'oceania', 'asia', 'europe']);
  const g = grouped(routes, c => ({ NL: 'Nederland', FR: 'Frankrijk', IT: 'Italië', JP: 'Japan', US: 'Verenigde Staten', CO: 'Colombia' })[c]);
  assert.deepEqual(g.map(p => p.part), ['europe', 'asia', 'america']);
  assert.deepEqual(g[0].lands.map(l => [l.land, l.routes.map(r => r.id)]), [['NL', ['a', 'b', 'bad']], ['FR', ['ballon', 'alpe']], ['IT', ['q']]], 'the shortest first');
  assert.deepEqual(g[2].lands.map(l => l.land), ['CO', 'US'], 'as many: by name');
});

// One file for each route holds all of it (routes/README.md): what the choice
// shows, where its road comes from, and how its world is baked.
test('each route has its entry in routes/, and routes.json says the same', () => {
  const dir = new URL('../routes/', import.meta.url), files = readdirSync(dir), light = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
  assert.deepEqual(light.map(p => p.id), ids, 'by id: node routes/routes.mjs');
  assert.deepEqual(files.filter(f => f.endsWith('.gpx') && !ids.includes(f.slice(0, -4))), [], 'no road without a route');
  for (const p of light) {
    const { name, land, kind, hint, src, world } = entry(p.id);
    assert.deepEqual([p.name, p.land, p.kind, p.hint, p.src, p.world], [name, land, kind, hint, src, !!world], `${p.id}: node routes/routes.mjs ${p.id}`);
    assert.ok(files.includes(`${p.id}.gpx`), `${p.id}: no road`);
  }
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
  for (const path of ['name', 'land', 'kind', 'hint', 'src', 'licence', 'smooth', 'world', 'way.bbox', 'way.via', 'way.zoom', 'way.roads', 'world.margin', 'world.zoom', 'world.far', 'world.style', 'world.fog'])
    assert.match(without(path)[0] || '', new RegExp(`^${path} is missing: .`), path);
  for (const path of ['note', 'way.top', 'world.signs', 'way']) assert.deepEqual(without(path), [], `${path} may be left out`);
  const wrong = more => faults({ ...whole, ...more }).join();
  assert.match(wrong({ land: 'fr' }), /^land is "fr": a country/);
  assert.match(wrong({ kind: 'mountain' }), /^kind is "mountain": one of climb, flat/);
  assert.match(wrong({ hint: ['Alleen Nederlands'] }), /^hint is .*Dutch and one in English$/);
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
  assert.ok(JSON.stringify(light).length < 1000 * light.length, 'under 1 kB a route');
});
