// The roofs of a city that the height map has as hills (web/js/engine/world/bared.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { bare } from '../web/js/engine/world/bared.js';
import { Grid } from '../web/js/engine/world/grids.js';

// 2 km square, 10 m a cell, its middle at (0, 0); homes of ht m on a third of the land within 250 m of there.
const land = z => { const g = { x0: -1000, y1: 1000, cell: 10, w: 200, h: 200 }, at = (i, j) => z(g.x0 + (i + 0.5) * 10, g.y1 - (j + 0.5) * 10);
  return new Grid(g, Float32Array.from({ length: 40000 }, (_, k) => at(k % 200, Math.floor(k / 200)))); };
const town = ht => Array.from({ length: 169 }, (_, k) => [((k % 13) - 6) * 40, (Math.floor(k / 13) - 6) * 40, 28, 20, 0, ht]);

test('a hill that is as wide as a few blocks and has tall ones on it is their roofs, and goes', () => {
  const hill = (x, y) => 5 + 20 * Math.exp(-((x * x + y * y) / 160 ** 2)), blocks = land(hill), bareHill = land(hill);
  bare(blocks, town(25));
  assert.ok(blocks.at(0, 0) < 11 && blocks.at(150, 0) < 9, `${blocks.at(0, 0).toFixed(1)} m in its middle`);
  bare(bareHill, []);
  assert.ok(Math.abs(bareHill.at(0, 0) - land(hill).at(0, 0)) < 0.01, 'one that nobody lives on stays');
});

test('a slope with houses on it stays a slope, and a mountain a mountain', () => {
  const slope = land((x, y) => 200 + 0.2 * x), high = land((x, y) => 300 - 0.35 * Math.hypot(x, y));
  bare(slope, town(9));
  for (const x of [-200, 0, 200]) assert.ok(Math.abs(slope.at(x, 0) - 200 - 0.2 * x) < 1.6, `${slope.at(x, 0).toFixed(1)} at ${x}`);
  bare(high, town(4));
  assert.ok(high.at(0, 0) > 292, `its top ${high.at(0, 0).toFixed(0)} m`);
});
