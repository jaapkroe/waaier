import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unzstd } from '../web/js/engine/zstd.js';

// The frames of test/zstd.py: synthetic data compressed by pyarrow (and by
// libzstd, for a checksum and for tables repeated from the block before),
// and frames made by hand for the rare forms, with the size and SHA-256 of
// what libzstd makes of each. Between them they reach every kind of block,
// literals section, table and header: zstd.py counts them and writes no
// frames unless they do.
const FRAMES = readFileSync(new URL('zstd.bin', import.meta.url));
const CASES = JSON.parse(readFileSync(new URL('zstd.json', import.meta.url), 'utf8')).map(c => ({ ...c, zstd: new Uint8Array(FRAMES.subarray(c.at, c.at + c.length)) }));
const frame = name => CASES.find(c => c.name === name).zstd;
const sha = a => createHash('sha256').update(a).digest('hex');
const zstdError = e => e instanceof Error && e.message.startsWith('zstd: ');

test('zstd: every frame decodes to what libzstd makes of it, with its size given or not', () => {
  for (const c of CASES) {
    for (const size of [c.size, undefined]) {
      const out = unzstd(c.zstd, size);
      assert.equal(out.length, c.size, c.name);
      assert.equal(sha(out), c.sha256, c.name);
    }
  }
});

// Parquet hands over a page as a view into a larger buffer.
test('zstd: a frame in the middle of a larger buffer', () => {
  const c = CASES.find(c => c.name === 'geometry, level 19');
  const big = new Uint8Array(c.zstd.length + 100).fill(0xee);
  big.set(c.zstd, 37);
  assert.equal(sha(unzstd(big.subarray(37, 37 + c.zstd.length), c.size)), c.sha256);
});

test('zstd: a size other than the frames give is an error', () => {
  for (const name of ['text, level 3', 'streamed, no content size', 'two frames']) {
    const { zstd, size } = CASES.find(c => c.name === name);
    assert.throws(() => unzstd(zstd, size - 1), /zstd: /, name);
    assert.throws(() => unzstd(zstd, size + 1), /zstd: /, name);
  }
});

test('zstd: a frame that needs a dictionary is refused', () => {
  const z = frame('header: dictionary ID 0 in 1 byte').slice();
  z[5] = 7; // the dictionary ID, after the frame header descriptor
  assert.throws(() => unzstd(z), /zstd: frames with a dictionary are not supported/);
});

test('zstd: a content checksum that does not match is an error', () => {
  const z = frame('checksum, 1000 bytes').slice();
  z[z.length - 1] ^= 1;
  assert.throws(() => unzstd(z), /zstd: checksum does not match/);
});

// Window descriptor 1: 2^10 and an eighth of it, 1152 bytes, the largest
// block it allows.
test('zstd: the window size, from its exponent and mantissa, bounds a block', () => {
  const raw = n => {
    const z = new Uint8Array(9 + n);
    z.set([0x28, 0xb5, 0x2f, 0xfd, 0, 1, ((n << 3) | 1) & 255, (n >> 5) & 255, n >> 13]);
    for (let i = 0; i < n; i++) z[9 + i] = i * 31;
    return z;
  };
  assert.deepEqual(unzstd(raw(1152)), raw(1152).subarray(9));
  assert.throws(() => unzstd(raw(1153)), /zstd: block larger than the window/);
});

test('zstd: what is not a frame is an error', () => {
  assert.equal(unzstd(new Uint8Array(0)).length, 0);
  assert.throws(() => unzstd(new Uint8Array([1, 2, 3, 4, 5, 6])), /zstd: no Zstandard frame/);
  const z = frame('text, level 3');
  const tail = new Uint8Array(z.length + 2);
  tail.set(z);
  assert.throws(() => unzstd(tail), /zstd: input ends too soon/);
});

// Cuts and bit flips at places from a fixed seed, in all but the frames of
// many megabytes: each ends in an error of this module or in some output,
// soon; a frame cut short is always an error.
test('zstd: a damaged frame gives an error or some output, nothing else', () => {
  let seed = 8878;
  const rnd = n => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  const decode = (z, size) => {
    try {
      return unzstd(z, size);
    } catch (e) {
      assert.ok(zstdError(e), String(e));
      return null;
    }
  };
  for (const c of CASES.filter(c => c.size < 1e6)) {
    const z = c.zstd;
    const whole = !/frames/.test(c.name); // more frames may end at a cut
    for (let cut = 1; cut < z.length; cut += 1 + rnd(1 + (z.length >> 5))) {
      const out = decode(z.subarray(0, cut), rnd(2) ? c.size : undefined);
      if (whole) assert.equal(out, null, `${c.name} cut at ${cut}`);
    }
    for (let k = 0; k < 40; k++) {
      const y = z.slice();
      for (let n = 1 + rnd(3); n > 0; n--) y[rnd(y.length)] ^= 1 << rnd(8);
      decode(y, rnd(2) ? c.size : undefined);
    }
  }
});
