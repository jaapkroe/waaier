// A ride as a FIT activity, the file Garmin, Strava and the rest read; and
// a workout as a FIT workout, for a Garmin to ride. Written by hand: a
// header, definition and data messages, and a CRC.
import { stats } from './recorder.js';
import { blocksOf } from './workout.js';

const EPOCH = 631065600; // FIT counts seconds from 31 December 1989
const ENUM = [0x00, 1];
const U8 = [0x02, 1];
const U16 = [0x84, 2];
const S32 = [0x85, 4];
const U32 = [0x86, 4];
const U32Z = [0x8c, 4];
// Text: its bytes in UTF-8, ending in a 0, cut whole characters at a time.
const STR = 0x07;
export function utf8(text, most = 64) {
  const out = [];
  for (const ch of text) { const b = new TextEncoder().encode(ch); if (out.length + b.length > most - 1) break; out.push(...b); }
  return [...out, 0];
}
const NONE = { 0x00: 0xff, 0x02: 0xff, 0x84: 0xffff, 0x85: 0x7fffffff, 0x86: 0xffffffff, 0x8c: 0 };

const CRC = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
export function crc(bytes) {
  let c = 0;
  for (const b of bytes) {
    c = ((c >> 4) & 0x0fff) ^ CRC[c & 15] ^ CRC[b & 15];
    c = ((c >> 4) & 0x0fff) ^ CRC[c & 15] ^ CRC[b >> 4];
  }
  return c;
}

class Writer {
  constructor() { this.out = []; this.kinds = []; this.n = 0; }

  // fields: [[number, type, value]]; null is "not known". There are 16 local
  // kinds: once all are taken, the oldest is defined anew.
  message(global, fields) {
    const key = global + ':' + fields.map(f => f[0] + '/' + f[1][1]).join();
    let local = this.kinds.indexOf(key);
    if (local < 0) {
      local = this.n++ % 16;
      this.kinds[local] = key;
      this.out.push(0x40 | local, 0, 0, global & 255, global >> 8, fields.length);
      for (const [num, [type, size]] of fields) this.out.push(num, size, type);
    }
    this.out.push(local);
    for (const [, [type, size], value] of fields) {
      if (type === STR) { this.out.push(...value); continue; }
      let v = value == null || Number.isNaN(value) ? NONE[type] : Math.round(value);
      if (value != null && size < 4) v = Math.min(256 ** size - 2, Math.max(0, v));
      for (let i = 0; i < size; i++) this.out.push((v >> (8 * i)) & 255);
    }
  }

  bytes() {
    const n = this.out.length;
    const head = [14, 0x20, 0x54, 0x08, n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255, 0x2e, 0x46, 0x49, 0x54];
    const h = crc(head);
    const all = [...head, h & 255, h >> 8];
    for (const b of this.out) all.push(b);
    const c = crc(all);
    all.push(c & 255, c >> 8);
    return Uint8Array.from(all);
  }
}

const semi = deg => (deg == null ? null : (deg * 2 ** 31) / 180);
const some = x => x || null;

// ride: {meta: {start, ftp, name}, samples, laps}. A ride on a map is a virtual
// activity (58), so that nobody takes a KOM from the sofa; without a map it
// is indoor cycling (6).
export function encode(ride) {
  const { meta, samples, laps } = ride;
  const t0 = Math.round(meta.start / 1000) - EPOCH;
  const mapped = samples.some(s => s[6] != null);
  const end = t0 + (samples.length ? samples[samples.length - 1][0] : 0);
  const w = new Writer();
  w.message(0, [[0, ENUM, 4], [1, U16, 255], [2, U16, 1], [3, U32Z, (t0 % 0x7fffffff) || 1], [4, U32, t0]]);
  // The name, as a workout: that is where Endurain and others look for it.
  if (meta.name) { const name = utf8(meta.name); w.message(26, [[4, ENUM, 2], [8, [STR, name.length], name]]); }
  w.message(21, [[253, U32, t0], [0, ENUM, 0], [1, ENUM, 0]]);
  const zero = samples[0]?.[5] || 0;
  for (const [t, power, cadence, hr, v, d, lat, lon, ele] of samples) {
    const f = [[253, U32, t0 + t], [5, U32, (d - zero) * 100], [6, U16, v * 1000], [7, U16, power], [4, U8, cadence], [3, U8, some(hr)]];
    if (mapped) f.push([0, S32, semi(lat)], [1, S32, semi(lon)], [2, U16, (ele + 500) * 5]);
    w.message(20, f);
  }
  w.message(21, [[253, U32, end], [0, ENUM, 0], [1, ENUM, 4]]);
  const parts = laps.map((from, i) => samples.slice(from, laps[i + 1])).filter(p => p.length);
  parts.forEach((p, i) => {
    const s = stats(p, meta.ftp);
    const secs = timer(p);
    w.message(19, [[254, U16, i], [253, U32, t0 + p[p.length - 1][0]], [0, ENUM, 9], [1, ENUM, 1], [2, U32, t0 + p[0][0]],
      [7, U32, (p[p.length - 1][0] - p[0][0] + 1) * 1000], [8, U32, secs * 1000], [9, U32, s.dist * 100], [11, U16, kcal(s)],
      [13, U16, s.v * 1000], [14, U16, s.maxV * 1000], [15, U8, some(s.hr)], [16, U8, some(s.maxHr)], [17, U8, some(s.cadence)], [18, U8, some(s.maxCadence)],
      [19, U16, s.power], [20, U16, s.maxPower], [21, U16, s.up], [25, ENUM, 2]]);
  });
  const s = stats(samples, meta.ftp);
  w.message(18, [[254, U16, 0], [253, U32, end], [0, ENUM, 8], [1, ENUM, 1], [2, U32, t0], [5, ENUM, 2], [6, ENUM, mapped ? 58 : 6],
    [7, U32, (end - t0 + 1) * 1000], [8, U32, timer(samples) * 1000], [9, U32, s.dist * 100], [11, U16, kcal(s)],
    [14, U16, s.v * 1000], [15, U16, s.maxV * 1000], [16, U8, some(s.hr)], [17, U8, some(s.maxHr)], [18, U8, some(s.cadence)], [19, U8, some(s.maxCadence)],
    [20, U16, s.power], [21, U16, s.maxPower], [22, U16, s.up], [25, U16, 0], [26, U16, parts.length],
    [34, U16, s.np], [35, U16, s.tss * 10], [36, U16, s.if * 1000], [45, U16, some(meta.ftp)], [48, U32, s.work]]);
  const local = end - new Date(meta.start).getTimezoneOffset() * 60;
  w.message(34, [[253, U32, end], [0, U32, timer(samples) * 1000], [1, U16, 1], [2, ENUM, 0], [3, ENUM, 26], [4, ENUM, 1], [5, U32, local]]);
  return w.bytes();
}

// A sample is a second ridden: pauses leave no samples.
const timer = samples => samples.length;
// On a bike 1 kJ of work costs about 1 kcal of food.
const kcal = s => s.work / 1000;

// A workout as a FIT workout file (type 5): what a Garmin rides. Power stays
// a share of FTP, in %, a range of 5% either way as on our screen, so the
// device fills in its own FTP; a ramp is the range from its start to its
// end. A step without a target is open; a block ridden more than once is a
// repeat. Cadence is a second target. w: its name in words already; allOut:
// the name of a step of all you have.
export function workoutFit(w, { now = Date.now(), allOut = 'All out' } = {}) {
  const t0 = Math.round(now / 1000) - EPOCH;
  const out = new Writer();
  out.message(0, [[0, ENUM, 5], [1, U16, 255], [2, U16, 1], [3, U32Z, (t0 % 0x7fffffff) || 1], [4, U32, t0]]);
  const steps = [];
  let i = 0; // in the workout's own steps
  for (const b of blocksOf(w.steps)) {
    const first = steps.length;
    for (const st of b.steps) steps.push(step(st, i++, w.steps.length, allOut));
    i += (b.n - 1) * b.steps.length;
    if (b.n > 1) steps.push([[1, ENUM, 6], [2, U32, first], [4, U32, b.n]]);
  }
  const name = utf8(w.name, 32);
  out.message(26, [[4, ENUM, 2], [6, U16, steps.length], [8, [STR, name.length], name]]);
  steps.forEach((f, k) => out.message(27, [[254, U16, k], ...f]));
  return out.bytes();
}

// The fields of one step: how long, what power, how it is meant.
function step(st, i, n, allOut) {
  const loose = st.free || st.max;
  const [a, b] = [st.p].flat().length > 1 ? [...st.p].sort((x, y) => x - y) : [st.p * 0.95, st.p * 1.05];
  const f = [[1, ENUM, 0], [2, U32, st.s * 1000], [3, ENUM, loose ? 2 : 4], [4, U32, loose ? null : 0],
    [5, U32, loose ? null : Math.round(a * 100)], [6, U32, loose ? null : Math.round(b * 100)], [7, ENUM, intensity(st, i, n)]];
  if (st.rpm) f.push([19, ENUM, 3], [20, U32, 0], [21, U32, st.rpm - 5], [22, U32, st.rpm + 5]);
  // Words for the device's screen: all you have, and the file's own.
  for (const [k, text, most] of [[0, st.max && allOut, 32], [8, st.say?.map(x => x[1]).join(' '), 64]]) {
    if (text) { const s = utf8(text, most); f.push([k, [STR, s.length], s]); }
  }
  return f;
}

// 0 active, 1 rest, 2 warm-up, 3 cool-down.
const intensity = (st, i, n) => {
  const [a, b] = [st.p].flat().length > 1 ? st.p : [st.p, st.p];
  return i === 0 && b > a ? 2 : i === n - 1 && b < a ? 3 : st.free || st.max ? 0 : Math.max(a, b) < 0.6 ? 1 : 0;
};
