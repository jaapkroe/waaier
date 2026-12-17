// Zstandard decompression (RFC 8878), the codec of the Parquet files of
// Overture Maps. Every frame a compressor writes without a dictionary:
// skippable frames, raw, RLE and compressed blocks, Huffman literals, FSE
// sequences, and the content checksum (XXH64) where a frame has one. The
// server's bake reads with it (docs/world3d.md, "Overture in JavaScript").

const MAGIC = 0xfd2fb528;
const BLOCK = 1 << 17; // the largest block, 128 KB
const MAX_OUT = 2 ** 31 - 1; // positions stay small integers

const fail = what => {
  throw new Error(`zstd: ${what}`);
};

// The baselines and extra bits of the codes of literal and match lengths
// and offsets (RFC 8878, 3.1.1.3.2.1).
const LL_BITS = Uint8Array.from({ length: 36 }, (_, c) => (c < 16 ? 0 : [1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16][c - 16]));
const ML_BITS = Uint8Array.from({ length: 53 }, (_, c) => (c < 32 ? 0 : [1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16][c - 32]));
const OF_BITS = Uint8Array.from({ length: 32 }, (_, c) => c);
const bases = (bits, first) => {
  const out = new Int32Array(bits.length);
  for (let c = 0, v = first; c < bits.length; v += 2 ** bits[c++]) out[c] = v;
  return out;
};
const LL_BASE = bases(LL_BITS, 0);
const ML_BASE = bases(ML_BITS, 3);
const OF_BASE = Int32Array.from(OF_BITS, c => (c < 31 ? 1 << c : 0));

// The predefined distributions (3.1.1.3.2.2).
const LL_NORM = [4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1];
const ML_NORM = [1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
  1, 1, -1, -1, -1, -1, -1, -1, -1];
const OF_NORM = [1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1];

// Room to work in, made once: the literals of a block, the Huffman table,
// and the tables of the sequences.
const lits = new Uint8Array(BLOCK);
const tiny = new Uint8Array(4); // a bitstream shorter than 4 bytes
const tinyView = new DataView(tiny.buffer);
let view = tinyView; // of the input, for words of 32 bits
const norm = new Int16Array(256);
const syms = new Uint8Array(512);
const next = new Uint16Array(256);
const weights = new Uint8Array(256);
const huf = new Uint16Array(1 << 12); // per state: symbol << 8 | its bits
const wtab = new Int32Array(2 << 6); // the FSE table of Huffman weights
const count = new Uint16Array(13); // symbols of each Huffman weight
const at = new Uint16Array(13); // where the codes of each weight begin

// An FSE table: per state two numbers, the value of its symbol (the code's
// baseline, the symbol itself without bases) and next state | bits of the
// state << 16 | extra bits << 24.
function fse(tab, nsym, log, base, extra) {
  const size = 1 << log;
  let high = size - 1;
  for (let s = 0; s < nsym; s++) {
    if (norm[s] === -1) {
      syms[high--] = s;
      next[s] = 1;
    } else next[s] = norm[s];
  }
  const step = (size >> 1) + (size >> 3) + 3;
  let pos = 0;
  for (let s = 0; s < nsym; s++) {
    for (let i = 0; i < norm[s]; i++) {
      syms[pos] = s;
      do pos = (pos + step) & (size - 1);
      while (pos > high);
    }
  }
  if (pos !== 0) fail('bad FSE distribution');
  for (let i = 0; i < size; i++) {
    const s = syms[i];
    const d = next[s]++;
    const nb = log - 31 + Math.clz32(d);
    tab[2 * i] = base ? base[s] : s;
    tab[2 * i + 1] = ((d << nb) - size) | (nb << 16) | ((extra ? extra[s] : 0) << 24);
  }
}

function predefined(counts, log, base, extra) {
  const tab = new Int32Array(2 << log);
  norm.set(counts);
  fse(tab, counts.length, log, base, extra);
  return tab;
}
const LL_DEF = predefined(LL_NORM, 6, LL_BASE, LL_BITS);
const ML_DEF = predefined(ML_NORM, 6, ML_BASE, ML_BITS);
const OF_DEF = predefined(OF_NORM, 5, OF_BASE, OF_BITS);

// What a frame keeps from block to block: the Huffman table, the tables of
// the sequences (literal lengths, offsets, match lengths) and the three
// repeat offsets.
let hufBits = 0; // 0: no table yet
const own = [new Int32Array(2 << 9), new Int32Array(2 << 8), new Int32Array(2 << 9)];
const tabs = [null, null, null];
const logs = [0, 0, 0];
let rep1 = 1;
let rep2 = 4;
let rep3 = 8;
let fseLog = 0; // the accuracy of the table read last

// Reads an FSE table description (4.1.1) at src[p], forward, with no more
// than maxSym + 1 symbols and an accuracy of maxLog at most, into tab.
// Gives the position after it.
function readFse(src, p, end, maxSym, maxLog, tab, base, extra) {
  let bit = 0;
  const peek = n => {
    const i = p + (bit >> 3);
    const v = (i < end ? src[i] : 0) | (i + 1 < end ? src[i + 1] << 8 : 0) | (i + 2 < end ? src[i + 2] << 16 : 0);
    return (v >>> (bit & 7)) & ((1 << n) - 1);
  };
  const log = peek(4) + 5;
  bit = 4;
  if (log > maxLog) fail('FSE accuracy too high');
  let left = 1 << log;
  let s = 0;
  while (left > 0) {
    if (s > maxSym) fail('too many FSE symbols');
    const nb = 32 - Math.clz32(left + 1);
    const low = (1 << (nb - 1)) - 1;
    const max = (1 << nb) - 1 - (left + 1);
    let v = peek(nb);
    if ((v & low) < max) {
      v &= low;
      bit += nb - 1;
    } else {
      if (v > low) v -= max;
      bit += nb;
    }
    const prob = v - 1;
    left -= prob < 0 ? -prob : prob;
    norm[s++] = prob;
    if (prob === 0) {
      let rep;
      do {
        rep = peek(2);
        bit += 2;
        for (let i = 0; i < rep; i++) {
          if (s > maxSym) fail('too many FSE symbols');
          norm[s++] = 0;
        }
      } while (rep === 3);
    }
  }
  if (left !== 0) fail('bad FSE distribution');
  p += (bit + 7) >> 3;
  if (p > end) fail('FSE table description runs past its block');
  fse(tab, s, log, base, extra);
  fseLog = log;
  return p;
}

// n bits of a backward bitstream starting at byte s, at bit pos; zeros
// below its start. For the few bits of the Huffman weights.
function back(src, s, pos, n) {
  let v = 0;
  for (let k = n - 1; k >= 0; k--) {
    const q = pos + k;
    v = (v << 1) | (q >= 0 ? (src[s + (q >> 3)] >> (q & 7)) & 1 : 0);
  }
  return v;
}

// Reads a Huffman tree description (4.2.1) at src[p] and makes the
// decoding table. Gives the position after it.
function readHuffman(src, p, end) {
  if (p >= end) fail('literals run past their block');
  const head = src[p++];
  let n = 0;
  if (head < 128) {
    // Weights in an FSE bitstream of head bytes, two states taking turns.
    const e = p + head;
    if (e > end) fail('Huffman description runs past its block');
    p = readFse(src, p, e, 12, 6, wtab, null, null);
    if (p >= e || src[e - 1] === 0) fail('bad Huffman weights');
    let pos = (e - p - 1) * 8 + 31 - Math.clz32(src[e - 1]);
    const log = fseLog;
    pos -= log;
    let s1 = back(src, p, pos, log);
    pos -= log;
    let s2 = back(src, p, pos, log);
    // At most 255 weights; the last symbol's comes after them.
    for (;;) {
      if (n > 253) fail('too many Huffman weights');
      let i = s1 << 1;
      weights[n++] = wtab[i];
      let nb = (wtab[i + 1] >> 16) & 255;
      pos -= nb;
      s1 = (wtab[i + 1] & 0xffff) + back(src, p, pos, nb);
      if (pos < 0) {
        weights[n++] = wtab[s2 << 1];
        break;
      }
      if (n > 253) fail('too many Huffman weights');
      i = s2 << 1;
      weights[n++] = wtab[i];
      nb = (wtab[i + 1] >> 16) & 255;
      pos -= nb;
      s2 = (wtab[i + 1] & 0xffff) + back(src, p, pos, nb);
      if (pos < 0) {
        weights[n++] = wtab[s1 << 1];
        break;
      }
    }
    p = e;
  } else {
    // Weights of 4 bits, two to a byte.
    n = head - 127;
    if (p + ((n + 1) >> 1) > end) fail('Huffman description runs past its block');
    for (let i = 0; i < n; i++) weights[i] = i & 1 ? src[p + (i >> 1)] & 15 : src[p + (i >> 1)] >> 4;
    p += (n + 1) >> 1;
  }
  // The last weight is the one that fills the tree.
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (weights[i] > 12) fail('bad Huffman weight');
    if (weights[i]) total += 1 << (weights[i] - 1);
  }
  if (total === 0) fail('bad Huffman weights');
  const bits = 32 - Math.clz32(total);
  if (bits > 12) fail('Huffman codes too long');
  const left = (1 << bits) - total;
  if (left & (left - 1)) fail('Huffman weights do not make a tree');
  weights[n++] = 32 - Math.clz32(left);
  // Codes go to the symbols from the lowest weight up, each in their order.
  count.fill(0);
  for (let i = 0; i < n; i++) count[weights[i]]++;
  for (let w = 1, x = 0; w <= bits; w++) {
    at[w] = x;
    x += count[w] << (w - 1);
  }
  for (let i = 0; i < n; i++) {
    const w = weights[i];
    if (!w) continue;
    const len = 1 << (w - 1);
    const v = (i << 8) | (bits + 1 - w);
    huf.fill(v, at[w], at[w] + len);
    at[w] += len;
  }
  hufBits = bits;
  return p;
}

// The rest of a Huffman stream from byte s of the view v, read backward
// from the word at byte p, bit b of it, into lits[o..oe); it must end there.
function hufRest(v, s, p, b, o, oe) {
  const sh = 32 - hufBits;
  for (;;) {
    let k = b >> 3;
    if (k > p - s) k = p - s;
    p -= k;
    b -= k << 3;
    if (o === oe) break;
    if (b >= 32) fail('Huffman stream ends too soon');
    const x = huf[(v.getInt32(p, true) << b) >>> sh];
    lits[o++] = x >> 8;
    b += x & 255;
  }
  if (p !== s || b !== 32) fail('Huffman stream does not end where it should');
}

// One Huffman stream, src[s..e), into lits[o..oe).
function huffman(src, s, e, o, oe) {
  if (e <= s || src[e - 1] === 0) fail('bad Huffman stream');
  if (e - s >= 4) {
    const p = e - 4;
    hufRest(view, s, p, Math.clz32(view.getInt32(p, true)) + 1, o, oe);
  } else {
    tiny.fill(0);
    tiny.set(src.subarray(s, e));
    hufRest(tinyView, 0, 0, Math.clz32(tinyView.getInt32(0, true)) + 1, o, oe);
  }
}

// Four Huffman streams after a jump table at src[p], to end, into lits[0..n):
// two symbols from each in turn, as long as all four have that many bytes
// and symbols left, so that the four go at once; then each to its end.
function huffman4(src, p, end, n) {
  if (p + 6 > end) fail('bad Huffman jump table');
  const s1 = p + 6;
  const s2 = s1 + (src[p] | (src[p + 1] << 8));
  const s3 = s2 + (src[p + 2] | (src[p + 3] << 8));
  const s4 = s3 + (src[p + 4] | (src[p + 5] << 8));
  const q = (n + 3) >> 2;
  if (s4 >= end || 3 * q > n) fail('bad Huffman jump table');
  if (s2 - s1 < 4 || s3 - s2 < 4 || s4 - s3 < 4 || end - s4 < 4) {
    huffman(src, s1, s2, 0, q);
    huffman(src, s2, s3, q, 2 * q);
    huffman(src, s3, s4, 2 * q, 3 * q);
    huffman(src, s4, end, 3 * q, n);
    return;
  }
  if (src[s2 - 1] === 0 || src[s3 - 1] === 0 || src[s4 - 1] === 0 || src[end - 1] === 0) fail('bad Huffman stream');
  const t = huf;
  const v = view;
  const sh = 32 - hufBits;
  let p1 = s2 - 4;
  let p2 = s3 - 4;
  let p3 = s4 - 4;
  let p4 = end - 4;
  let c1 = v.getInt32(p1, true);
  let c2 = v.getInt32(p2, true);
  let c3 = v.getInt32(p3, true);
  let c4 = v.getInt32(p4, true);
  let b1 = Math.clz32(c1) + 1;
  let b2 = Math.clz32(c2) + 1;
  let b3 = Math.clz32(c3) + 1;
  let b4 = Math.clz32(c4) + 1;
  let o1 = 0;
  let o2 = q;
  let o3 = 2 * q;
  let o4 = 3 * q;
  // Two symbols of 12 bits at most fit in the 25 bits after a reload.
  while (o4 < n - 1 && p1 >= s1 + 4 && p2 >= s2 + 4 && p3 >= s3 + 4 && p4 >= s4 + 4) {
    let x1 = t[(c1 << b1) >>> sh];
    let x2 = t[(c2 << b2) >>> sh];
    let x3 = t[(c3 << b3) >>> sh];
    let x4 = t[(c4 << b4) >>> sh];
    lits[o1++] = x1 >> 8;
    lits[o2++] = x2 >> 8;
    lits[o3++] = x3 >> 8;
    lits[o4++] = x4 >> 8;
    b1 += x1 & 255;
    b2 += x2 & 255;
    b3 += x3 & 255;
    b4 += x4 & 255;
    x1 = t[(c1 << b1) >>> sh];
    x2 = t[(c2 << b2) >>> sh];
    x3 = t[(c3 << b3) >>> sh];
    x4 = t[(c4 << b4) >>> sh];
    lits[o1++] = x1 >> 8;
    lits[o2++] = x2 >> 8;
    lits[o3++] = x3 >> 8;
    lits[o4++] = x4 >> 8;
    b1 += x1 & 255;
    b2 += x2 & 255;
    b3 += x3 & 255;
    b4 += x4 & 255;
    p1 -= b1 >> 3;
    p2 -= b2 >> 3;
    p3 -= b3 >> 3;
    p4 -= b4 >> 3;
    b1 &= 7;
    b2 &= 7;
    b3 &= 7;
    b4 &= 7;
    c1 = v.getInt32(p1, true);
    c2 = v.getInt32(p2, true);
    c3 = v.getInt32(p3, true);
    c4 = v.getInt32(p4, true);
  }
  hufRest(v, s1, p1, b1, o1, q);
  hufRest(v, s2, p2, b2, o2, 2 * q);
  hufRest(v, s3, p3, b3, o3, 3 * q);
  hufRest(v, s4, p4, b4, o4, n);
}

// The literals section of a compressed block (3.1.1.3.1): where the
// literals are, set here.
let litSrc = lits;
let litAt = 0;
let litEnd = 0;
function literals(src, p, end, room) {
  const b0 = src[p];
  const type = b0 & 3;
  const form = (b0 >> 2) & 3;
  if (type < 2) {
    const hs = form === 1 ? 2 : form === 3 ? 3 : 1;
    if (p + hs > end) fail('literals run past their block');
    const n = hs === 1 ? b0 >> 3 : hs === 2 ? (b0 >> 4) | (src[p + 1] << 4) : (b0 >> 4) | (src[p + 1] << 4) | (src[p + 2] << 12);
    p += hs;
    if (n > room) fail('too many literals');
    if (type === 0) {
      if (n > end - p) fail('literals run past their block');
      litSrc = src;
      litAt = p;
      litEnd = p + n;
      return p + n;
    }
    if (p >= end) fail('literals run past their block');
    lits.fill(src[p], 0, n);
    litSrc = lits;
    litAt = 0;
    litEnd = n;
    return p + 1;
  }
  const hs = form < 2 ? 3 : form + 2;
  if (p + hs > end) fail('literals run past their block');
  let n, size;
  if (hs === 3) {
    n = (b0 >> 4) | ((src[p + 1] & 63) << 4);
    size = (src[p + 1] >> 6) | (src[p + 2] << 2);
  } else if (hs === 4) {
    n = (b0 >> 4) | (src[p + 1] << 4) | ((src[p + 2] & 3) << 12);
    size = (src[p + 2] >> 2) | (src[p + 3] << 6);
  } else {
    n = (b0 >> 4) | (src[p + 1] << 4) | ((src[p + 2] & 63) << 12);
    size = (src[p + 2] >> 6) | (src[p + 3] << 2) | (src[p + 4] << 10);
  }
  p += hs;
  const e = p + size;
  if (e > end) fail('literals run past their block');
  if (n > room) fail('too many literals');
  if (type === 2) p = readHuffman(src, p, e);
  else if (!hufBits) fail('literals reuse a Huffman table there is not');
  if (form === 0) huffman(src, p, e, 0, n);
  else huffman4(src, p, e, n);
  litSrc = lits;
  litAt = 0;
  litEnd = n;
  return e;
}

// The table for literal lengths (0), offsets (1) or match lengths (2).
const MAX_SYM = [35, 31, 52];
const MAX_LOG = [9, 8, 9];
const BASES = [LL_BASE, OF_BASE, ML_BASE];
const EXTRA = [LL_BITS, OF_BITS, ML_BITS];
const DEFS = [LL_DEF, OF_DEF, ML_DEF];
const DEF_LOGS = [6, 5, 6];
function table(f, mode, src, p, end) {
  if (mode === 0) {
    tabs[f] = DEFS[f];
    logs[f] = DEF_LOGS[f];
  } else if (mode === 1) {
    if (p >= end) fail('sequences run past their block');
    const s = src[p++];
    if (s > MAX_SYM[f]) fail('bad RLE code');
    own[f][0] = BASES[f][s];
    own[f][1] = EXTRA[f][s] << 24;
    tabs[f] = own[f];
    logs[f] = 0;
  } else if (mode === 2) {
    p = readFse(src, p, end, MAX_SYM[f], MAX_LOG[f], own[f], BASES[f], EXTRA[f]);
    tabs[f] = own[f];
    logs[f] = fseLog;
  } else if (!tabs[f]) fail('sequences reuse a table there is not');
  return p;
}

// A compressed block, src[p..end), to out[op..lim). Gives the end of what
// it wrote. Matches reach back to the frame's start, fs, at most.
function compressed(src, p, end, out, op, lim, fs) {
  p = literals(src, p, end, lim - op);
  if (p >= end) fail('no sequences header');
  let ns = src[p++];
  if (ns >= 128) {
    if (ns === 255) {
      if (p + 2 > end) fail('sequences run past their block');
      ns = src[p] + (src[p + 1] << 8) + 0x7f00;
      p += 2;
    } else {
      if (p >= end) fail('sequences run past their block');
      ns = ((ns - 128) << 8) + src[p++];
    }
  }
  const la = litSrc;
  let lp = litAt;
  const le = litEnd;
  if (ns > 0) {
    if (p >= end) fail('sequences run past their block');
    const modes = src[p++];
    if (modes & 3) fail('reserved bits set');
    p = table(0, modes >> 6, src, p, end);
    p = table(1, (modes >> 4) & 3, src, p, end);
    p = table(2, (modes >> 2) & 3, src, p, end);
    // The bitstream of the sequences, read backward from the block's end: c
    // holds the 32 bits at bp, b of them read from the top. A reload steps
    // bp back by the whole bytes read, not past the start s, which leaves 25
    // bits or more to read unless at the start.
    if (p >= end || src[end - 1] === 0) fail('bad sequences bitstream');
    let v = view;
    let s = p;
    let bp = end - 4;
    if (bp < s) {
      tiny.fill(0);
      tiny.set(src.subarray(p, end));
      v = tinyView;
      s = bp = 0;
    }
    let c = v.getInt32(bp, true);
    let b = Math.clz32(c) + 1;
    let k = 0;
    const llT = tabs[0];
    const ofT = tabs[1];
    const mlT = tabs[2];
    let llS = (c << b) >>> 1 >>> (31 - logs[0]);
    b += logs[0];
    let ofS = (c << b) >>> 1 >>> (31 - logs[1]);
    b += logs[1];
    k = b >> 3;
    if (k > bp - s) k = bp - s;
    bp -= k;
    b -= k << 3;
    c = v.getInt32(bp, true);
    let mlS = (c << b) >>> 1 >>> (31 - logs[2]);
    b += logs[2];
    let r1 = rep1;
    let r2 = rep2;
    let r3 = rep3;
    for (let i = 0; i < ns; i++) {
      const ofI = ofT[2 * ofS + 1];
      const mlI = mlT[2 * mlS + 1];
      const llI = llT[2 * llS + 1];
      const ofB = ofI >>> 24;
      const mlB = mlI >>> 24;
      const llB = llI >>> 24;
      // The offset, the match length, the literal length, in that order.
      k = b >> 3;
      if (k > bp - s) k = bp - s;
      bp -= k;
      b -= k << 3;
      c = v.getInt32(bp, true);
      let off = ofT[2 * ofS];
      if (ofB > 25) {
        if (ofB > 30) fail('offset too large');
        off += ((c << b) >>> 1 >>> (47 - ofB)) << 16;
        b += ofB - 16;
        k = b >> 3;
        if (k > bp - s) k = bp - s;
        bp -= k;
        b -= k << 3;
        c = v.getInt32(bp, true);
        off += (c << b) >>> 16;
        b += 16;
      } else {
        off += (c << b) >>> 1 >>> (31 - ofB);
        b += ofB;
      }
      if (b + mlB + llB > 32) {
        k = b >> 3;
        if (k > bp - s) k = bp - s;
        bp -= k;
        b -= k << 3;
        c = v.getInt32(bp, true);
      }
      const ml = mlT[2 * mlS] + ((c << b) >>> 1 >>> (31 - mlB));
      b += mlB;
      if (b + llB > 32) {
        k = b >> 3;
        if (k > bp - s) k = bp - s;
        bp -= k;
        b -= k << 3;
        c = v.getInt32(bp, true);
      }
      const ll = llT[2 * llS] + ((c << b) >>> 1 >>> (31 - llB));
      b += llB;
      // The repeat offsets (3.1.2.5).
      if (off > 3) {
        off -= 3;
        r3 = r2;
        r2 = r1;
        r1 = off;
      } else {
        const r = ll === 0 ? off : off - 1;
        if (r === 0) off = r1;
        else {
          off = r === 1 ? r2 : r === 2 ? r3 : r1 - 1;
          if (r !== 1) r3 = r2;
          r2 = r1;
          r1 = off;
        }
      }
      // The states, for the next sequence.
      if (i < ns - 1) {
        const llN = (llI >> 16) & 255;
        const mlN = (mlI >> 16) & 255;
        const ofN = (ofI >> 16) & 255;
        if (b + llN + mlN > 32) {
          k = b >> 3;
          if (k > bp - s) k = bp - s;
          bp -= k;
          b -= k << 3;
          c = v.getInt32(bp, true);
        }
        llS = (llI & 0xffff) + ((c << b) >>> 1 >>> (31 - llN));
        b += llN;
        mlS = (mlI & 0xffff) + ((c << b) >>> 1 >>> (31 - mlN));
        b += mlN;
        if (b + ofN > 32) {
          k = b >> 3;
          if (k > bp - s) k = bp - s;
          bp -= k;
          b -= k << 3;
          c = v.getInt32(bp, true);
        }
        ofS = (ofI & 0xffff) + ((c << b) >>> 1 >>> (31 - ofN));
        b += ofN;
      }
      // The literals, then the match.
      if (ll > le - lp) fail('sequences ask for more literals than there are');
      if (ll + ml > lim - op) fail('block too large');
      if (off > op + ll - fs || off <= 0) fail('offset before the start of the frame');
      if (ll < 32) {
        for (let j = 0; j < ll; j++) out[op + j] = la[lp + j];
      } else out.set(la.subarray(lp, lp + ll), op);
      op += ll;
      lp += ll;
      let m = op - off;
      if (off < ml || ml < 32) {
        const e = op + ml;
        while (op < e) out[op++] = out[m++];
      } else {
        out.copyWithin(op, m, m + ml);
        op += ml;
      }
    }
    k = b >> 3;
    if (k > bp - s) k = bp - s;
    bp -= k;
    b -= k << 3;
    if (bp !== s || b !== 32) fail('sequences do not end where the block ends');
    rep1 = r1;
    rep2 = r2;
    rep3 = r3;
  } else if (p !== end) fail('bytes after a block without sequences');
  // The literals after the last match.
  if (le - lp > lim - op) fail('block too large');
  out.set(la.subarray(lp, le), op);
  return op + le - lp;
}

// XXH64 (xxhash.com), with 64-bit numbers as two halves of 32 bits; the
// results of mul, add and rotl in H and L.
let H = 0;
let L = 0;
const P1H = 0x9e3779b1;
const P1L = 0x85ebca87;
const P2H = 0xc2b2ae3d;
const P2L = 0x27d4eb4f;
const P3H = 0x165667b1;
const P3L = 0x9e3779f9;
const P4H = 0x85ebca77;
const P4L = 0xc2b2ae63;
const P5H = 0x27d4eb2f;
const P5L = 0x165667c5;
// The high half of a × b, both of 32 bits.
const high = (a, b) => Math.floor(((a >>> 16) * b + Math.floor(((a & 0xffff) * b) / 65536)) / 65536);
function mul(ah, al, bh, bl) {
  H = (high(al, bl) + Math.imul(ah, bl) + Math.imul(al, bh)) >>> 0;
  L = Math.imul(al, bl) >>> 0;
}
function add(ah, al, bh, bl) {
  const lo = al + bl;
  H = (ah + bh + (lo > 0xffffffff ? 1 : 0)) >>> 0;
  L = lo >>> 0;
}
function rotl(h, l, r) {
  H = ((h << r) | (l >>> (32 - r))) >>> 0;
  L = ((l << r) | (h >>> (32 - r))) >>> 0;
}
// acc + input × P2, turned left by 31, × P1.
function round(ah, al, ih, il) {
  mul(ih, il, P2H, P2L);
  add(ah, al, H, L);
  rotl(H, L, 31);
  mul(H, L, P1H, P1L);
}
// h ^ round(0, v), × P1, + P4.
function merge(hh, hl, vh, vl) {
  round(0, 0, vh, vl);
  mul((hh ^ H) >>> 0, (hl ^ L) >>> 0, P1H, P1L);
  add(H, L, P4H, P4L);
}
const u32 = (a, i) => (a[i] | (a[i + 1] << 8) | (a[i + 2] << 16) | (a[i + 3] << 24)) >>> 0;
const lanes = new Uint32Array(8); // high, low of each of the four

// The low 32 bits of XXH64 of a[start..end), with seed 0.
function xxh64(a, start, end) {
  let i = start;
  let hh = P5H;
  let hl = P5L;
  if (end - start >= 32) {
    const v = lanes;
    add(P1H, P1L, P2H, P2L);
    v.set([H, L, P2H, P2L, 0, 0, 0x61c8864e, 0x7a143579]); // P1 + P2, P2, 0, −P1
    for (; i <= end - 32; i += 32) {
      for (let k = 0; k < 8; k += 2) {
        const j = i + 4 * k;
        const il = (a[j] | (a[j + 1] << 8) | (a[j + 2] << 16) | (a[j + 3] << 24)) >>> 0;
        const ih = (a[j + 4] | (a[j + 5] << 8) | (a[j + 6] << 16) | (a[j + 7] << 24)) >>> 0;
        const l = v[k + 1] + (Math.imul(il, P2L) >>> 0);
        const h = (v[k] + high(il, P2L) + Math.imul(ih, P2L) + Math.imul(il, P2H) + (l > 0xffffffff ? 1 : 0)) >>> 0;
        const rh = ((h << 31) | (l >>> 1)) >>> 0;
        const rl = ((l << 31) | (h >>> 1)) >>> 0;
        v[k] = high(rl, P1L) + Math.imul(rh, P1L) + Math.imul(rl, P1H);
        v[k + 1] = Math.imul(rl, P1L);
      }
    }
    rotl(v[0], v[1], 1);
    hh = H;
    hl = L;
    rotl(v[2], v[3], 7);
    add(hh, hl, H, L);
    hh = H;
    hl = L;
    rotl(v[4], v[5], 12);
    add(hh, hl, H, L);
    hh = H;
    hl = L;
    rotl(v[6], v[7], 18);
    add(hh, hl, H, L);
    for (let k = 0; k < 8; k += 2) merge(H, L, v[k], v[k + 1]);
    hh = H;
    hl = L;
  }
  add(hh, hl, 0, end - start);
  hh = H;
  hl = L;
  for (; i <= end - 8; i += 8) {
    round(0, 0, u32(a, i + 4), u32(a, i));
    rotl((hh ^ H) >>> 0, (hl ^ L) >>> 0, 27);
    mul(H, L, P1H, P1L);
    add(H, L, P4H, P4L);
    hh = H;
    hl = L;
  }
  if (i <= end - 4) {
    mul(0, u32(a, i), P1H, P1L);
    rotl((hh ^ H) >>> 0, (hl ^ L) >>> 0, 23);
    mul(H, L, P2H, P2L);
    add(H, L, P3H, P3L);
    hh = H;
    hl = L;
    i += 4;
  }
  for (; i < end; i++) {
    mul(0, a[i], P5H, P5L);
    rotl((hh ^ H) >>> 0, (hl ^ L) >>> 0, 11);
    mul(H, L, P1H, P1L);
    hh = H;
    hl = L;
  }
  mul(hh, (hl ^ (hh >>> 1)) >>> 0, P2H, P2L);
  mul((H ^ (H >>> 29)) >>> 0, (L ^ ((L >>> 29) | (H << 3))) >>> 0, P3H, P3L);
  return (L ^ H) >>> 0;
}

// The frames of src, one after another, decompressed. With size, the size
// of all of it, when known: the output is made that size, and anything else
// is an error. Throws on what is no Zstandard or is damaged.
export function unzstd(src, size) {
  view = new DataView(src.buffer, src.byteOffset, src.byteLength);
  try {
    return frames(src, size);
  } finally {
    view = tinyView;
  }
}

function frames(src, size) {
  const fixed = size !== undefined && size !== null;
  if (fixed && !(Number.isInteger(size) && size >= 0 && size <= MAX_OUT)) fail(`bad size ${size}`);
  let out = new Uint8Array(fixed ? size : 0);
  let op = 0;
  let p = 0;
  const need = n => {
    if (n > src.length - p) fail('input ends too soon');
  };
  const grow = n => {
    if (n > MAX_OUT) fail('output too large');
    const bigger = new Uint8Array(Math.min(MAX_OUT, Math.max(n, 2 * out.length)));
    bigger.set(out.subarray(0, op));
    out = bigger;
  };
  while (p < src.length) {
    need(4);
    const magic = u32(src, p);
    p += 4;
    if (magic >>> 4 === 0x184d2a5) {
      need(4);
      const n = u32(src, p);
      p += 4;
      need(n);
      p += n;
      continue;
    }
    if (magic !== MAGIC) fail('no Zstandard frame');
    // The frame header (3.1.1.1).
    need(1);
    const fd = src[p++];
    const single = (fd >> 5) & 1;
    if (fd & 8) fail('reserved bit set');
    let win = 0;
    if (!single) {
      need(1);
      const wd = src[p++];
      win = 2 ** (10 + (wd >> 3)) * (1 + (wd & 7) / 8);
    }
    const idSize = [0, 1, 2, 4][fd & 3];
    need(idSize);
    for (let i = 0; i < idSize; i++) if (src[p + i]) fail('frames with a dictionary are not supported');
    p += idSize;
    const fcsSize = [single, 2, 4, 8][fd >> 6];
    need(fcsSize);
    let fcs = -1;
    if (fcsSize) {
      fcs = 0;
      for (let i = fcsSize - 1; i >= 0; i--) fcs = fcs * 256 + src[p + i];
      if (fcsSize === 2) fcs += 256;
      p += fcsSize;
      if (single) win = fcs;
    }
    const fs = op;
    let flim = fixed ? size : Infinity;
    if (fcs >= 0) {
      if (fcs > flim - op) fail('frame larger than the size given');
      // No block gives more than 32768 times its size: 4 bytes of RLE, 128 KB.
      if (fcs > (src.length - p) * 32768) fail('frame larger than its input can hold');
      flim = op + fcs;
      if (!fixed && flim > out.length) grow(flim);
    }
    // The blocks (3.1.1.2).
    const bmax = Math.min(win, BLOCK);
    hufBits = 0;
    tabs[0] = tabs[1] = tabs[2] = null;
    rep1 = 1;
    rep2 = 4;
    rep3 = 8;
    for (let last = 0; !last; ) {
      need(3);
      const bh = src[p] | (src[p + 1] << 8) | (src[p + 2] << 16);
      p += 3;
      last = bh & 1;
      const type = (bh >> 1) & 3;
      const n = bh >>> 3;
      if (n > bmax) fail('block larger than the window');
      const lim = Math.min(op + bmax, flim);
      if (lim > out.length) grow(lim);
      if (type === 0) {
        need(n);
        if (n > lim - op) fail('more than the frame holds');
        out.set(src.subarray(p, p + n), op);
        op += n;
        p += n;
      } else if (type === 1) {
        need(1);
        if (n > lim - op) fail('more than the frame holds');
        out.fill(src[p++], op, op + n);
        op += n;
      } else if (type === 2) {
        need(n);
        op = compressed(src, p, p + n, out, op, lim, fs);
        p += n;
      } else fail('reserved block type');
    }
    if (fcs >= 0 && op - fs !== fcs) fail('frame shorter than its header says');
    if ((fd >> 2) & 1) {
      need(4);
      if (xxh64(out, fs, op) !== u32(src, p)) fail('checksum does not match');
      p += 4;
    }
  }
  if (fixed && op !== size) fail(`${op} bytes, not the ${size} given`);
  return op === out.length ? out : out.slice(0, op);
}
