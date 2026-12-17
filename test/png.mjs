// PNGs for the tests: a Terrarium tile's form, made here with zlib.
import { deflateSync } from 'node:zlib';

// A PNG of RGB rows, each with its filter byte: made here with zlib, as a
// Terrarium tile is made.
export function rgb(w, h, pixel, filters) {
  const crc = b => {
    let c = ~0;
    for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    return ~c >>> 0;
  };
  const chunk = (type, body) => {
    const b = Buffer.alloc(12 + body.length);
    b.writeUInt32BE(body.length, 0);
    b.write(type, 4, 'latin1');
    body.copy(b, 8);
    b.writeUInt32BE(crc(b.subarray(4, 8 + body.length)), 8 + body.length);
    return b;
  };
  const raw = Buffer.alloc(h * (1 + 3 * w)), px = (x, y) => (x < 0 || y < 0 ? [0, 0, 0] : pixel(x, y));
  for (let y = 0; y < h; y++) {
    const f = filters[y % filters.length];
    raw[y * (1 + 3 * w)] = f;
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        const v = px(x, y)[c], a = px(x - 1, y)[c], b = px(x, y - 1)[c], d = px(x - 1, y - 1)[c];
        const p = a + b - d, paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - d) ? a : Math.abs(p - b) <= Math.abs(p - d) ? b : d;
        raw[y * (1 + 3 * w) + 1 + 3 * x + c] = (v - [0, a, b, (a + b) >> 1, paeth][f] + 256) % 256;
      }
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  head[9] = 2;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))]));
}

// Terrarium: red·256 + green + blue/256 − 32768 m.
export const terrarium = m => {
  const v = m + 32768;
  return [Math.floor(v / 256), Math.floor(v) % 256, Math.round((v % 1) * 256)];
};
