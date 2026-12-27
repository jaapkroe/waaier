import test from 'node:test';
import assert from 'node:assert/strict';
import { along, DETAIL, grid, WHOLE } from '../web/js/engine/heights.js';
import { webp } from '../web/js/engine/webp.js';
import { colour, rgb, tile } from './webp.mjs';

// Small pictures made by a formula and written by libwebp (Pillow 12), which between them have the four transforms, copies of what
// came before, a cache of colours, codes of their own for blocks and codes longer than a byte.
const FIVE = [[10, 200, 30], [250, 40, 90], [0, 0, 0], [255, 255, 255], [77, 88, 99]];
const MADE = [
  ['a ramp', 37, 24, (x, y) => [x * 6, y * 10, (x * 6 + y * 10) >> 1, 255],
    'UklGRjAAAABXRUJQVlA4TCQAAAAvJMAFAM1lRP9jF4WI/geEBITs/2pVERIkJP+vNUdMACjpRwE='],
  ['of five colours', 20, 16, (x, y) => [...FIVE[(Math.floor(x / 5) + Math.floor(y / 4)) % 5], 255],
    'UklGRmwAAABXRUJQVlA4TGAAAAAvE8ADACdApG0z/2iyBs9uTUHbNkzb/dEa3nEkzDYayWyGeoz3nf8AbOVlf4+BgkaSmktQcEi4YICcAcr7V0V1ENF/BWkbMBGwY4OsNtAiftkJiCjSryVCyuSvJW'
    + 'K59ck='],
  ['blue that goes with the green', 20, 16, (x, y) => { const n = (x * y * 5) % 31, v = x * x * 7 + y * 13; return [v + n, 2 * v + 2 * n, 255 - v, 255].map(c => c & 255); },
    'UklGRqABAABXRUJQVlA4TJMBAAAvE8ADALkyRPQ/dhGF6H94pMjatuwN0xtmZmZFjpkTyRyVFaBKyTKoTmUlo65iVpWMjrn/dA/1zzXzrqu7uFfQNcCtbVtVtTbumbZApB3Q2AYaIqIS98zdv38n1b'
    + 'Y9y6X/PwEJsNvhpsbupUlAAUiw7dQcAhCAQwISIPcmJiCIfzzPak49HBc5bLM77s15z+96+NYD5165ux1uzLq07uxh0qeJ3iTykjCCbzZnByh5OFU2qtv11gygUWYNyBCuI0AECsfVUYz7d75Ejp8j'
    + 'wMOLmz6ItG9hQdfbLHhlvg9kcnyyxCNb6wAU3XS9CJDJhAcBFOgX5D4mePTNBJ6EPxMzNMg1A1p1XXQHiMHlOMDfwPeI4SX+OtYIoEBOAAVQd7bTIFAfQDge18lgCP9/ckSmfyfrEPbkAfi0A/iWLV'
    + 'mwrAJAADKBB4XBhIzHkvRrvsv2Q5g84DhfZwsPTQDaJ9a6UtqDF4GOv2P4PoHrWVCk11ViAjzkyAgAvcuIkj5eEy4Df7jOt4/9qyvIe3MZzgCeiQkAAA=='],
  ['with alpha', 64, 48, (x, y) => [(x * 3) & 255, (y * 5) & 255, (x * y) & 255, (Math.floor(x / 10) * 60) & 255],
    'UklGRuoCAABXRUJQVlA4TN4CAAAvP8ALELkyRPQ/BmoCEIL0TymInXvn8kf/J0Bw/8EyApG2Teff+NFxRKS96KHatm0Ypf1/tae0VSGAAChoJkAgkML2WkhAkDQ7ILSRJEnyffw572RlV88RCAiSJJ'
    + 'u2dUVf+9n2eb423rdtIxi4bdvItzrTDKe9N4A4ld90UAR1+zPY/wJa4b8PTMC6MZB/a8YB6O91Qt0DC2C41Yj4QHgLIuiuPQEg7pV1SX9LF/Y7zVjQ3fnK9qwLdQuy+lkTPAB9xUGnS8jpwAk0sFzY'
    + 'K7iobGTSz4rYvclbef2TT05G0BaQ0z9EAGxOIsWnbudnkHUOzDarWlCAcWgRrSpY9c4U7R6qzjgF4L/RTKtJQwJWZ77DknsnEHWrbabVSTY1EtyigxJIL16KSAulSZ0gqHng6lgh6rcysqIdEfit2+'
    + '6umVZ6CfrFx22CCjiePKzAln5ikUY1LZZatJLToYEGuNy9UNqF9RZlCr/IcVz2Yo/XeaNgNcUiZYzd3FrEx2ac4aSG2SzPR2UyXnNIRk3W469e1NmrxR+cm7M0uNMLDjeQtxkLTWl6EgiocWasXY4R'
    + 'DntFf70A2O0XePfcJCDDK4PF6vxh3Rpy9NFrlzEYztSRjgi4zoiA7yNo9OSZyZAmSWuZgyzOc6oscxO8XFdU+Mk/dg6nj2i7TSNc1mYMkrG0zH3GJhVlZDkfJR48UBXmCukR7asXGsmpzJSVRDdwnK'
    + '1uk0Led6Cy+kI2aacs8i/1Vc4BJi4A/tjD4UjvWZeDkHzsql4GTjOD/UJD3+HZkVsWVRW1KFM5OcAjfGDoPPi3AnR5diEtZsjxg3PsTBrvYYLnBNo6omEbKjHCRaxQkhP28uIRhLdEYUjMVpFtKrvf'
    + 'CHoM5YeqdkFcpzHSLVyAElpqOm4h5YQbHYQ8d3H++HkYsICcuOnKDSOdP46lx+MQPrD0+qwkDQvcV+DY7XgStH1I2tIoyra+Ho84Dfb6Bw=='],
];
test('a lossless WebP decodes to its pixels', () => {
  for (const [name, w, h, pixel, file] of MADE) {
    const im = webp(new Uint8Array(Buffer.from(file, 'base64')));
    assert.deepEqual([im.width, im.height], [w, h], name);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) assert.deepEqual([...im.data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)], pixel(x, y), `${name} (${x}, ${y})`);
  }
  // As the tests make their tiles.
  assert.deepEqual([...webp(rgb(3, 2, (x, y) => colour(x * 97.25 - y * 1301.5))).data.subarray(20, 23)], colour(2 * 97.25 - 1301.5));
  assert.throws(() => webp(new Uint8Array(40)), /not a WebP/);
  const whole = new Uint8Array(Buffer.from(MADE[2][4], 'base64'));
  assert.throws(() => webp(whole.subarray(0, 60)), /webp: /, 'cut off');
});

// Ground that rises evenly with the pixel of zoom DETAIL, 0.5 m to the east and 0.25 m to the south; the tiles of WHOLE, 2 zooms
// coarser, 100 m higher, to tell which was read. [x0, y0]: the tile beside which there is none of DETAIL to the east.
const [x0, y0] = [8459, 5410], height = (px, py) => 0.5 * (px - x0 * 512) + 0.25 * (py - y0 * 512) + 200, many = 2 ** (DETAIL - WHOLE);
const world = asked => async (z, x, y) => {
  asked.push(`${z}/${x}/${y}`);
  if (z === DETAIL) return x > x0 ? null : tile((i, j) => height(x * 512 + i, y * 512 + j));
  return tile((i, j) => 100 + height((x * 512 + i + 0.5) * many - 0.5, (y * 512 + j + 0.5) * many - 0.5));
};
const lonAt = px => ((px + 0.5) / (512 * 2 ** DETAIL)) * 360 - 180, latAt = py => (Math.atan(Math.sinh(Math.PI * (1 - (2 * (py + 0.5)) / (512 * 2 ** DETAIL)))) * 180) / Math.PI;

// Bilinear between the middles of the pixels, also across the edge of two tiles; and where a country has not measured closely, what
// the map has of all the earth. In a grid and along a line, each tile asked for once.
test('the heights are the map’s, and where it has none closely measured those it has of all the earth', async () => {
  const xs = [x0 * 512 + 3.25, x0 * 512 + 400.5, (x0 + 1) * 512 + 90.75], ys = [y0 * 512 + 500.5, y0 * 512 + 511.5, y0 * 512 + 700.25];
  const want = (px, py) => height(px, py) + (px > (x0 + 1) * 512 ? 100 : 0);
  const a = [], g = await grid(ys.map(latAt), xs.map(lonAt), DETAIL, world(a));
  ys.forEach((py, j) => xs.forEach((px, i) => assert.ok(Math.abs(g[j * 3 + i] - want(px, py)) < 0.02, `${i}, ${j}: ${g[j * 3 + i]}, want ${want(px, py)}`)));
  assert.equal(new Set(a).size, a.length);
  const b = [], l = await along(ys.map(latAt), xs.map(lonAt), world(b));
  xs.forEach((px, i) => assert.ok(Math.abs(l[i] - want(px, ys[i])) < 0.02, `${i}: ${l[i]}, want ${want(px, ys[i])}`));
  assert.equal(new Set(b).size, b.length);
  // Out at sea there is none at all: that lies at 0 m. And what is no tile is no sea.
  assert.deepEqual([...await along([latAt(ys[0])], [lonAt(xs[2])], async () => null)], [0]);
  await assert.rejects(along([latAt(ys[0])], [lonAt(xs[2])], async () => rgb(8, 8, () => [128, 0, 0])), /is 8 × 8/);
});
