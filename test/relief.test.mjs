import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../web/js/engine/scenery.js';
import { FOREST, SNOW } from '../web/js/engine/world/land.js';
import { world } from './small-world.mjs';

// What the relief of the mountains is painted from (view/relief.js), as the build hands it over.

// The land round a small world: a cone of 3000 m, 6 km off, in cells of 200 m, and the same in cells of 500 m further out.
const peak = (x, y) => Math.max(500, 3000 - Math.hypot(x - 6000, y) * 0.6);
const round = (cell, w) => {
  const g = new S.Grid({ x0: (-w / 2) * cell, y1: (w / 2) * cell, cell, w, h: w }, new Float32Array(w * w));
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) g.data[j * w + i] = peak(g.x(i), g.y(j));
  return g;
};
const hills = detail => world({ z: () => 500, land: FOREST, far: round(200, 100), view: round(500, 80), detail }).s;

test('the build hands over the heights near by, far off and further, for the relief of the mountains', () => {
  const { relief } = hills(1);
  assert.deepEqual(relief.grids.map(g => [g.cell, g.w, g.h]), [[10, 60, 100], [200, 100, 100], [500, 80, 80]]);
  for (const g of relief.grids) assert.equal(g.data.length, g.w * g.h);
  assert.ok(Math.max(...relief.grids[1].data) > 2800 && relief.grids[0].data.every(z => Math.abs(z - 500) < 5));
  assert.ok(relief.snow > 1000 && relief.rock.length === 6 && relief.rock.every(v => v > 0 && v < 1));
});

test('there is no relief at the low detail, nor in a world without mountains', () => {
  assert.equal(hills(0).relief, null);
  assert.equal(world({ z: () => 5 }).s.relief, null);
});

// With a relief the shader puts the snow and the rock on the far ground, so its corners have neither; without one they do.
test('the far ground has its snow from the relief, or without one in its corners', () => {
  const snowy = s => {
    let n = 0;
    for (let r = s.runs.far, i = 0; i < r.length; i += 3) for (let k = r[i + 1]; k < r[i + 1] + r[i + 2]; k++) if (S.MATERIALS[s.mat[s.idx[k] * 4] - 1]?.lands?.includes(SNOW)) n++;
    return n;
  };
  assert.ok(snowy(hills(0)) > 0, 'without');
  assert.equal(snowy(hills(1)), 0, 'with');
});
