// What grows where on earth → web/js/engine/biomes.js: of each half degree the
// realm and biome of RESOLVE's Ecoregions 2017 (Dinerstein et al.,
// CC BY 4.0) that most of its land is of. From the files of
// https://storage.googleapis.com/teow2016/Ecoregions2017.zip, in the folder given.
//   node routes/biomes.mjs <folder>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const from = process.argv[2], CELL = 0.5, N = 4; // N × N samples a cell
const W = 360 / CELL, H = 180 / CELL, step = CELL / N;

// The code of each region (its table, .dbf): AN11: realm Antarctica, biome 11; '' for rock and ice, which takes what lies beside it.
const dbf = readFileSync(join(from, 'Ecoregions2017.dbf')), head = dbf.readUInt16LE(8), row = dbf.readUInt16LE(10);
const text = (a, n) => dbf.toString('latin1', a, a + n).replace(/\0.*/s, '').trim(), at = {};
for (let p = 32, o = 1; dbf[p] !== 13; o += dbf[p + 16], p += 32) at[text(p, 11)] = [o, dbf[p + 16]];
const codes = Array.from({ length: dbf.readUInt32LE(4) }, (_, i) => {
  const [realm, biome] = ['REALM', 'BIOME_NUM'].map(k => text(head + i * row + at[k][0], at[k][1]));
  return realm === 'N/A' ? '' : { Antarctica: 'AN', Australasia: 'AA', Palearctic: 'PA', Nearctic: 'NA', Afrotropic: 'AT', Neotropic: 'NT', Indomalayan: 'IM', Oceania: 'OC' }[realm] + +biome;
});
const CODES = [...new Set(codes)].filter(Boolean).sort();
if (CODES.some(c => !/^[A-Z]{2}\d+$/.test(c))) throw new Error(`a realm we do not know: ${CODES.join(' ')}`);

// Its shapes (.shp), a row of samples at a time; and of an island between the samples its corners.
const shp = readFileSync(join(from, 'Ecoregions2017.shp')), fine = new Uint8Array(W * N * H * N), least = new Uint8Array(W * H);
for (let p = 100, k = 0; p < shp.length; k++) {
  const b = p + 8, code = CODES.indexOf(codes[k]) + 1, rows = new Map();
  p = b + shp.readUInt32BE(p + 4) * 2;
  if (!code || !shp.readUInt32LE(b)) continue;
  const parts = shp.readUInt32LE(b + 36), points = shp.readUInt32LE(b + 40), pts = b + 44 + parts * 4, x = i => shp.readDoubleLE(pts + i * 16) + 180, y = i => 90 - shp.readDoubleLE(pts + i * 16 + 8);
  for (let q = 0; q < parts; q++) {
    const end = q + 1 < parts ? shp.readUInt32LE(b + 48 + q * 4) : points;
    for (let i = shp.readUInt32LE(b + 44 + q * 4); i < end - 1; i++) {
      const [x0, y0, x1, y1] = [x(i), y(i), x(i + 1), y(i + 1)];
      least[Math.min(H - 1, Math.floor(y0 / CELL)) * W + Math.min(W - 1, Math.floor(x0 / CELL))] ||= code;
      for (let j = Math.ceil(Math.min(y0, y1) / step - 0.5); j < Math.ceil(Math.max(y0, y1) / step - 0.5); j++) {
        if (!rows.has(j)) rows.set(j, []);
        rows.get(j).push(x0 + (((j + 0.5) * step - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
  }
  for (const [j, cuts] of rows) {
    cuts.sort((a, c) => a - c);
    for (let q = 0; q + 1 < cuts.length; q += 2) for (let i = Math.max(0, Math.ceil(cuts[q] / step - 0.5)); i < Math.min(W * N, cuts[q + 1] / step - 0.5); i++) fine[j * W * N + i] = code;
  }
}

// What most of a cell's land is of, in runs along a row: a letter for the code (- for sea), and how many cells more.
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#%&()*+/:;<=>?@', letter = v => (v ? LETTERS[v - 1] : '-'), lines = [];
if (CODES.length > LETTERS.length) throw new Error(`${CODES.length} codes`);
for (let j = 0; j < H; j++) {
  let line = '', was = '', n = 0;
  const put = () => { if (was) line += was + (n > 1 ? n - 1 : ''); };
  for (let i = 0; i < W; i++) {
    const count = new Uint8Array(CODES.length + 1);
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) count[fine[(j * N + a) * W * N + i * N + b]]++;
    count[0] = 0;
    const most = Math.max(...count), c = letter(most ? count.indexOf(most) : least[j * W + i]);
    if (c === was) n++; else { put(); was = c; n = 1; }
  }
  if (was !== '-') put();
  lines.push(line);
}
const all = lines.join('.').replace(/\.+$/, '');
writeFileSync(new URL('../web/js/engine/biomes.js', import.meta.url), `// What grows where on earth, made by routes/biomes.mjs from RESOLVE's Ecoregions
// 2017 (https://ecoregions.appspot.com, CC BY 4.0): do not change it by hand. No DOM.

// A realm (AA Australasia, AN Antarctica, AT Africa, IM south and south-east Asia, NA and NT
// North and South America, OC the Pacific, PA Europe and the rest of Asia) and a biome of it: 1 to 3
// woods of the tropics, damp, dry and of pines, 4 broad woods, 5 of conifers, 6 taiga, 7 savanna, 8 steppe,
// 9 flooded grass, 10 high grass, 11 tundra, 12 Mediterranean, 13 desert, 14 mangroves.
export const CODES = \`
${CODES.join(' ').match(/.{1,150}( |$)/g).map(l => l.trim()).join('\n')}\`.trim().split(/\\s+/);
// Rows of ${CELL}° from the north, a dot between; in each, from 180° west, a letter of
// LETTERS for its place in CODES (- the sea) and how many cells more are the same.
const LETTERS = '${LETTERS.slice(0, CODES.length)}';
const CELL = ${CELL}, W = 360 / CELL, H = 180 / CELL, ROWS = \`
${all.match(/.{1,170}/g).join('\n')}\`;

let grid = null;
function read() {
  grid = new Uint8Array(W * H);
  ROWS.replace(/\\n/g, '').split('.').forEach((row, j) => {
    let i = j * W;
    for (const [, c, n] of row.matchAll(/(\\D)(\\d*)/g)) {
      const to = i + 1 + +n;
      if (c !== '-') grid.fill(LETTERS.indexOf(c) + 1, i, to);
      i = to;
    }
  });
}

// The code of a place, or by the sea of the closest land within FAR cells; '' where there is none.
const FAR = 4;
export function biomeAt(lat, lon) {
  if (!grid) read();
  const y = (90 - lat) / CELL, x = (((lon + 180) % 360 + 360) % 360) / CELL, wide = Math.cos((lat * Math.PI) / 180);
  const j = Math.min(H - 1, Math.floor(y)), i = Math.floor(x);
  let best = grid[j * W + i], least = Infinity;
  for (let b = -FAR; !grid[j * W + i] && b <= FAR; b++) for (let a = -FAR; a <= FAR; a++) {
    const v = j + b < 0 || j + b >= H ? 0 : grid[(j + b) * W + ((i + a + W) % W)], d = Math.hypot((i + a + 0.5 - x) * wide, j + b + 0.5 - y);
    if (v && d < least) { least = d; best = v; }
  }
  return best ? CODES[best - 1] : '';
}
`);
console.log(`biomes.js: ${CODES.length} codes, ${Math.round(all.length / 1000)} kB`);
