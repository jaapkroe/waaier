import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grouped, landOf, partOf } from '../web/js/engine/lands.js';

test('the routes by part of the world and country: the most routes first; without a land the Netherlands, the two old climbs France', () => {
  const routes = [{ id: 'a' }, { id: 'alpe' }, { id: 'x', land: 'JP' }, { id: 'ballon' }, { id: 'b' }, { id: 'y', land: 'US' }, { id: 'z', land: 'CO' },
    { id: 'q', land: 'IT' }, { id: 'bad', land: 'nl' }];
  assert.equal(landOf(routes[0]), 'NL');
  assert.equal(landOf({ id: 'alpe' }), 'FR');
  assert.equal(landOf({ id: 'bad', land: 'nl' }), 'NL', 'not a code: as if none');
  assert.deepEqual(['NL', 'ZA', 'JP', 'US', 'BR', 'NZ', 'TR', 'XX'].map(partOf), ['europe', 'africa', 'asia', 'america', 'america', 'oceania', 'asia', 'europe']);
  const g = grouped(routes, c => ({ NL: 'Nederland', FR: 'Frankrijk', IT: 'Italië', JP: 'Japan', US: 'Verenigde Staten', CO: 'Colombia' })[c]);
  assert.deepEqual(g.map(p => p.part), ['europe', 'asia', 'america']);
  assert.deepEqual(g[0].lands.map(l => [l.land, l.routes.map(r => r.id)]), [['NL', ['a', 'b', 'bad']], ['FR', ['alpe', 'ballon']], ['IT', ['q']]]);
  assert.deepEqual(g[2].lands.map(l => l.land), ['CO', 'US'], 'as many: by name');
});

test('every route of routes.json has a country, and a known one', () => {
  const routes = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
  for (const r of routes) assert.match(landOf(r), /^[A-Z]{2}$/, r.id);
  assert.ok(grouped(routes).length >= 1);
});
