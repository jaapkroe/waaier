// Small sums the 3D world is made with (scenery.js).

export const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// 0..1 for a pair of whole numbers: the same each time, and quick.
export const hash2 = (a, b) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
// Smooth noise, 0..1, at a scale of s metres.
export function noise(x, y, s) {
  const X = x / s, Y = y / s, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j;
  const f = t => t * t * (3 - 2 * t);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * f(u) + (c - a) * f(v) + (a - b - c + d) * f(u) * f(v);
}
export const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// How far (x, y) lies from the line from a to b.
export const toLine = (x, y, a, b) => {
  const ax = a[0], ay = a[1], dx = b[0] - ax, dy = b[1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  const u = x - ax - t * dx, v = y - ay - t * dy;
  return Math.sqrt(u * u + v * v);
};
// Square (i, j) of a grid, as one number to keep what lies in it by.
export const cellKey = (i, j) => i * 65536 + j;
export const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
// A point of the map's by its place, to a tenth of a metre, as one number: where lines meet.
export const spot = p => Math.round(p[0] * 10) * 4194304 + Math.round(p[1] * 10);
