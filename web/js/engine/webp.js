// Lossless WebP images (VP8L) to their pixels, without a canvas: in a worker and in Node. For the heights of the ground
// (heights.js), whose tiles are such images. RFC 9649, section 3: pixels as Huffman codes, copies of pixels before and a cache of
// colours, and transforms that made them small, undone in turn at the end.

// bytes: the file. Returns { width, height, data }, data the samples row by row: red, green, blue and alpha.
export function webp(bytes) {
  const name = at => String.fromCharCode(...bytes.subarray(at, at + 4)), size = at => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24);
  if (name(0) !== 'RIFF' || name(8) !== 'WEBP') fail('not a WebP');
  let p = 12;
  while (p + 8 <= bytes.length && name(p) !== 'VP8L') p += 8 + size(p + 4) + (size(p + 4) & 1);
  if (p + 8 > bytes.length) fail('not lossless');
  const bits = new Bits(bytes.subarray(p + 8, p + 8 + size(p + 4)));
  if (bits.read(8) !== 0x2f) fail('no VP8L');
  const width = bits.read(14) + 1, height = bits.read(14) + 1;
  bits.read(1); // whether alpha is used: a hint
  if (bits.read(3)) fail('of a version not known');
  const undo = [];
  let w = width;
  while (bits.read(1)) {
    const kind = bits.read(2);
    if (kind < 2) { const by = bits.read(3) + 2; undo.push([kind ? hues : predicted, w, by, image(bits, part(w, by), part(height, by))]); }
    else if (kind === 2) undo.push([greens, w]);
    else {
      const n = bits.read(8) + 1, table = image(bits, n, 1), by = n <= 2 ? 3 : n <= 4 ? 2 : n <= 16 ? 1 : 0;
      for (let i = 1; i < n; i++) table[i] = sum(table[i], table[i - 1]);
      undo.push([indexed, w, by, table]);
      w = part(w, by);
    }
  }
  let px = image(bits, w, height, true);
  if (bits.over()) fail('cut off');
  for (const [fn, wide, by, from] of undo.reverse()) px = fn(px, wide, height, by, from) || px;
  const data = new Uint8Array(4 * width * height);
  for (let i = 0; i < px.length; i++) { const c = px[i]; data[4 * i] = c >> 16; data[4 * i + 1] = c >> 8; data[4 * i + 2] = c; data[4 * i + 3] = c >>> 24; }
  return { width, height, data };
}

function fail(why) { throw new Error(`webp: ${why}`); }
const part = (n, by) => (n + (1 << by) - 1) >> by;

// The bits of the stream, the lowest of a byte first.
class Bits {
  constructor(bytes) { this.b = bytes; this.at = 0; this.have = 0; this.n = 0; }
  // At least 15 of them in `have`, zeros past the end.
  fill() { while (this.n <= 16) { this.have |= (this.at < this.b.length ? this.b[this.at] : 0) << this.n; this.at++; this.n += 8; } }
  read(k) {
    if (k > 15) { const low = this.read(15); return low | (this.read(k - 15) << 15); }
    this.fill();
    const v = this.have & ((1 << k) - 1);
    this.have >>>= k;
    this.n -= k;
    return v;
  }
  over() { return this.at - (this.n >> 3) > this.b.length; }
}

// A Huffman code by the length of each symbol's: those of at most FAST bits by a table, the longer a bit at a time.
const FAST = 8;
class Code {
  constructor(lengths) {
    const count = new Uint16Array(16), first = new Uint16Array(17);
    for (const l of lengths) count[l]++;
    count[0] = 0;
    for (let l = 1; l < 16; l++) first[l + 1] = first[l] + count[l];
    this.count = count;
    this.of = new Uint16Array(first[16]);
    lengths.forEach((l, s) => { if (l) this.of[first[l]++] = s; });
    // One symbol alone takes no bits.
    this.one = this.of.length < 2 ? this.of[0] || 0 : -1;
    this.fast = new Int32Array(1 << FAST);
    let code = 0, k = 0;
    for (let l = 1; l <= FAST; l++, code <<= 1) for (let i = 0; i < count[l]; i++, code++, k++) {
      let back = 0;
      for (let b = 0; b < l; b++) if (code & (1 << b)) back |= 1 << (l - 1 - b);
      for (let v = back; v < 1 << FAST; v += 1 << l) this.fast[v] = (this.of[k] << 4) | l;
    }
  }
  read(bits) {
    if (this.one >= 0) return this.one;
    bits.fill();
    const f = this.fast[bits.have & ((1 << FAST) - 1)];
    if (f) { bits.have >>>= f & 15; bits.n -= f & 15; return f >> 4; }
    let code = 0, first = 0, k = 0;
    for (let l = 1; l < 16; l++) {
      code |= (bits.have >>> (l - 1)) & 1;
      const n = this.count[l];
      if (code - n < first) { bits.have >>>= l; bits.n -= l; return this.of[k + code - first]; }
      k += n;
      first = (first + n) << 1;
      code <<= 1;
    }
    return fail('a code not known');
  }
}

const ORDER = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
function code(bits, n) {
  const lengths = new Uint8Array(n);
  if (bits.read(1)) {
    const two = bits.read(1);
    lengths[bits.read(bits.read(1) ? 8 : 1)] = 1;
    if (two) lengths[bits.read(8)] = 1;
    return new Code(lengths);
  }
  const own = new Uint8Array(19);
  for (let i = 0, m = bits.read(4) + 4; i < m; i++) own[ORDER[i]] = bits.read(3);
  const by = new Code(own);
  let left = bits.read(1) ? 2 + bits.read(2 + 2 * bits.read(3)) : n;
  for (let i = 0, was = 8; i < n && left-- > 0;) {
    const c = by.read(bits);
    if (c < 16) { lengths[i++] = c; if (c) was = c; continue; }
    let times = c === 16 ? 3 + bits.read(2) : c === 17 ? 3 + bits.read(3) : 11 + bits.read(7);
    if (i + times > n) fail('too many codes');
    while (times--) lengths[i++] = c === 16 ? was : 0;
  }
  return new Code(lengths);
}

// Where a copy comes from, by its number: first the pixels near by, [how far left, how far up], the nearest first; then so many before.
const NEAR = Array.from({ length: 8 }, (_, up) => Array.from({ length: 16 }, (_, i) => [i - 7, up])).flat().filter(([x, y]) => y || x > 0)
  .sort(([a, b], [c, d]) => a * a + b * b - c * c - d * d || Math.abs(a) - Math.abs(c) || c - a);
const many = (bits, s) => { if (s < 4) return s + 1; const more = (s - 2) >> 1; return ((2 + (s & 1)) << more) + bits.read(more) + 1; };

// w × h pixels, each alpha, red, green and blue in one number. whole: the image itself, which may have codes of its own for each block.
function image(bits, w, h, whole = false) {
  const keeps = bits.read(1) ? bits.read(4) : 0, cache = keeps ? new Int32Array(1 << keeps) : null;
  let by = 0, blocks = null, groups = 1;
  if (whole && bits.read(1)) {
    by = bits.read(3) + 2;
    blocks = image(bits, part(w, by), part(h, by)).map(c => (c >> 8) & 0xffff);
    groups = blocks.reduce((a, b) => Math.max(a, b), 0) + 1;
  }
  const codes = Array.from({ length: groups }, () => [280 + (cache ? 1 << keeps : 0), 256, 256, 256, 40].map(n => code(bits, n)));
  const out = new Int32Array(w * h), wide = part(w, by), put = (i, c) => { out[i] = c; if (cache) cache[Math.imul(0x1e35a7bd, c) >>> (32 - keeps)] = c; };
  let [green, red, blue, alpha, far] = codes[0];
  for (let i = 0; i < out.length;) {
    if (blocks) [green, red, blue, alpha, far] = codes[blocks[((i / w) >> by) * wide + ((i % w) >> by)]];
    const s = green.read(bits);
    if (s < 256) { const r = red.read(bits), b = blue.read(bits); put(i++, (alpha.read(bits) << 24) | (r << 16) | (s << 8) | b); continue; }
    if (s >= 280) { put(i++, cache[s - 280]); continue; }
    const n = many(bits, s - 256), d = many(bits, far.read(bits)), from = i - (d > 120 ? d - 120 : Math.max(1, NEAR[d - 1][0] + NEAR[d - 1][1] * w));
    if (from < 0 || i + n > out.length) fail('a copy from outside');
    for (let k = 0; k < n; k++) put(i++, out[from + k]);
  }
  return out;
}

// ---------- the transforms, undone ----------

// The sum of two pixels, and their mean, each of the four apart.
const sum = (a, b) => (((a & 0xff00ff00) + (b & 0xff00ff00)) & 0xff00ff00) | (((a & 0xff00ff) + (b & 0xff00ff)) & 0xff00ff);
const mean = (a, b) => (((a ^ b) & 0xfefefefe) >>> 1) + (a & b);
const clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v);
const each = fn => (a, b, c) => { let o = 0; for (let k = 0; k < 32; k += 8) o |= clamp(fn((a >>> k) & 255, (b >>> k) & 255, (c >>> k) & 255)) << k; return o; };
const full = each((a, b, c) => a + b - c), half = each((a, b) => a + Math.trunc((a - b) / 2));
const nearer = (l, t, tl) => {
  let toL = 0, toT = 0;
  for (let k = 0; k < 32; k += 8) { const a = (l >>> k) & 255, b = (t >>> k) & 255, c = (tl >>> k) & 255; toL += Math.abs(b - c); toT += Math.abs(a - c); }
  return toL < toT ? l : t;
};
const BLACK = 0xff000000 | 0;
// Each pixel is what it differs by from what its neighbours (left, top, top right, top left) make it, in one of 14 ways a block.
const WAYS = [() => BLACK, l => l, (l, t) => t, (l, t, tr) => tr, (l, t, tr, tl) => tl, (l, t, tr) => mean(mean(l, tr), t), (l, t, tr, tl) => mean(l, tl), (l, t) => mean(l, t),
  (l, t, tr, tl) => mean(tl, t), (l, t, tr) => mean(t, tr), (l, t, tr, tl) => mean(mean(l, tl), mean(t, tr)), (l, t, tr, tl) => nearer(l, t, tl),
  (l, t, tr, tl) => full(l, t, tl), (l, t, tr, tl) => half(mean(l, t), tl), () => BLACK, () => BLACK];
function predicted(px, w, h, by, ways) {
  const wide = part(w, by);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const p = !y ? (x ? px[i - 1] : BLACK) : !x ? px[i - w] : WAYS[(ways[(y >> by) * wide + (x >> by)] >> 8) & 15](px[i - 1], px[i - w], px[i - w + 1], px[i - w - 1]);
    px[i] = sum(px[i], p);
  }
}
// Red and blue less a part of the green, and blue less a part of the red.
function hues(px, w, h, by, of) {
  const wide = part(w, by), times = (k, v) => (((k << 24) >> 24) * ((v << 24) >> 24)) >> 5;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const k = of[(y >> by) * wide + (x >> by)], c = px[i], g = (c >> 8) & 255, r = (((c >> 16) & 255) + times(k & 255, g)) & 255;
    px[i] = (c & 0xff00ff00) | (r << 16) | (((c & 255) + times((k >> 8) & 255, g) + times((k >> 16) & 255, r)) & 255);
  }
}
function greens(px) { for (let i = 0; i < px.length; i++) { const c = px[i], g = (c >> 8) & 255; px[i] = sum(c, (g << 16) | g) & 0xffffffff; } }
// Numbers in a table of colours, several to a pixel where that is small.
function indexed(px, w, h, by, table) {
  const out = new Int32Array(w * h), wide = part(w, by), bits = 8 >> by, mask = (1 << bits) - 1;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) out[i] = table[((px[y * wide + (x >> by)] >> 8) >> ((x & ((1 << by) - 1)) * bits)) & mask] || 0;
  return out;
}
