// The objects of the dashboard (web/js/view/exhibits.js, docs/world3d.md,
// "Checking it"): its lists are the app's own tables, so what is new there is
// in it; and each of them builds and stands in a box of a size, but what is
// drawn only with something else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANDMARKS } from '../web/js/engine/landmarks.js';
import { LOW, TREES } from '../web/js/engine/world/kinds.js';
import { PLANTS } from '../web/js/engine/world/land.js';
import { GROUPS, exhibits, show } from '../web/js/view/exhibits.js';
import { ready } from '../web/js/view/folk.js';

await ready(async () => readFileSync(new URL('../web/riders/crowd.bin', import.meta.url)));
const PLACE = { style: 'nl', land: 'NL' };
const ALONE = new Set(['street/power_tower']); // drawn with its line

test('the lists are those of the app', () => {
  const all = exhibits(), of = group => all.filter(o => o.group === group).map(o => o.name);
  assert.deepEqual(new Set(all.map(o => o.group)), new Set(Object.keys(GROUPS)), 'a group is empty');
  assert.equal(new Set(all.map(o => `${o.group}/${o.name}`)).size, all.length, 'one is there twice');
  assert.deepEqual(new Set([...of('trees'), ...of('plants')]), new Set([...TREES, ...LOW, ...PLANTS]));
  for (const { draw } of LANDMARKS) if (draw) assert.ok(of('landmarks').includes(draw), draw);
  // Those read from the source of what draws them.
  for (const [group, name] of [['street', 'bench'], ['street', 'wind_turbine'], ['lines', 'hedge'], ['lines', 'power_line']]) assert.ok(of(group).includes(name), name);
});

test('each of them can be looked at', () => {
  for (const o of exhibits()) {
    const { look } = show(o, PLACE), k = `${o.group}/${o.name}`;
    if (ALONE.has(k)) { assert.equal(look, null, k); continue; }
    assert.ok(look, `${k}: nothing is drawn`);
    for (const v of [...look.at, ...look.half]) assert.ok(Number.isFinite(v) && Math.abs(v) < 1000, `${k}: ${v}`);
    assert.ok(Math.max(...look.half) > 0.05, `${k} has no size`);
  }
});

test('side by side they take more room', () => {
  const one = show({ group: 'trees', name: 'oak' }, PLACE), five = show({ group: 'trees', name: 'oak' }, { ...PLACE, many: 5 });
  assert.ok(five.look.half[1] > 2 * one.look.half[1]);
});
