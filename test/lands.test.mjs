import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { KINDS, grouped, landOf, partOf } from '../web/js/engine/lands.js';
import { REGIONS } from '../web/js/engine/looks.js';
import { unpack } from '../web/js/engine/route.js';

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

test('every route of routes.json has a country, and a known one', () => {
  const routes = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
  for (const r of routes) assert.match(landOf(r), /^[A-Z]{2}$/, r.id);
  assert.ok(grouped(routes).length >= 1);
});

// One file for each route holds all of it (routes/README.md): what the choice
// shows, where its road comes from, and how its world is baked.
test('each route has its entry in routes/, and routes.json says the same', () => {
  const dir = new URL('../routes/', import.meta.url), files = readdirSync(dir), light = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
  const ids = files.filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort(), legs = readFileSync(new URL('routes.txt', dir), 'utf8');
  assert.deepEqual(light.map(p => p.id), ids, 'by id: node routes/routes.mjs');
  assert.deepEqual(files.filter(f => f.endsWith('.gpx') && !ids.includes(f.slice(0, -4))), [], 'no road without a route');
  for (const p of light) {
    const { name, land, kind, hint, src, licence, smooth, back, way, world, note, ...more } = JSON.parse(readFileSync(new URL(`${p.id}.json`, dir), 'utf8'));
    assert.deepEqual(more, {}, `${p.id}: what nothing reads`);
    assert.deepEqual([p.name, p.land, p.kind, p.hint, p.src, p.world], [name, land, kind, hint, src, !!world], `${p.id}: node routes/routes.mjs ${p.id}`);
    assert.ok(KINDS.includes(kind) && hint.length === 2 && src && licence && smooth > 0, p.id);
    assert.ok(files.includes(`${p.id}.gpx`) || legs.includes(`\nleg ${p.id} `), `${p.id}: no road`);
    assert.ok(!way || (way.via.length > 1 && way.bbox.length === 4 && (way.roads || way.costs) && [undefined, 'bike', 'road', 'pass'].includes(way.roads)), `${p.id}: its way`);
    assert.ok(REGIONS[world.style] && world.margin > 0 && world.zoom > 10 && world.fog > 0 && typeof world.far === 'boolean', `${p.id}: its world`);
  }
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
