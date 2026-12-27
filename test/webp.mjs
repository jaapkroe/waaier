// Lossless WebPs for the tests: a tile of heights as Mapterhorn's are, 512 × 512, made here in the plainest form there is.

// A WebP of w × h pixels, pixel(x, y) → [red, green, blue]: no transforms, each colour a Huffman code of 8 bits.
export function rgb(w, h, pixel) {
  const out = [], back = new Uint8Array(256).map((_, v) => { let r = 0; for (let b = 0; b < 8; b++) r |= ((v >> b) & 1) << (7 - b); return r; });
  let have = 0, n = 0;
  const put = (v, k) => { for (let b = 0; b < k; b++) { have |= ((v >> b) & 1) << n; if (++n === 8) { out.push(have); have = n = 0; } } };
  put(0x2f, 8); put(w - 1, 14); put(h - 1, 14); put(0, 1); put(0, 3); // the size, no alpha, version 0
  put(0, 1); put(0, 1); put(0, 1); // no transform, no cache of colours, one group of codes
  // A code by its lengths: 8 for the first 256 symbols, 0 for the rest. The lengths have a code of their own, of 0 (one bit) and 8.
  const eights = rest => { put(0, 1); put(12 - 4, 4); for (const s of [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8]) put(s === 0 || s === 8 ? 1 : 0, 3); put(0, 1); for (let i = 0; i < 256; i++) put(1, 1); for (let i = 0; i < rest; i++) put(0, 1); };
  eights(24); eights(0); eights(0);
  put(1, 1); put(0, 1); put(1, 1); put(255, 8); // alpha: 255 alone, which takes no bits
  put(1, 1); put(0, 1); put(0, 1); put(0, 1);   // no copies: a code of one symbol
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = pixel(x, y); put(back[g], 8); put(back[r], 8); put(back[b], 8); }
  while (n) put(0, 1);
  if (out.length & 1) out.push(0);
  const head = Buffer.alloc(20);
  head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(12 + out.length, 4); head.write('WEBPVP8L', 8, 'latin1'); head.writeUInt32LE(out.length, 16);
  return new Uint8Array(Buffer.concat([head, Buffer.from(out)]));
}

// A height, m, as red, green and blue.
export const colour = h => { const v = Math.round((h + 32768) * 256); return [v >> 16, (v >> 8) & 255, v & 255]; };
// A tile of heights: at(x, y) at each of its pixels, m.
export const tile = at => rgb(512, 512, (x, y) => colour(at(x, y)));
