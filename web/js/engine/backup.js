// All rides and settings as one file, to keep or to move to another device,
// and back again; and all rides as FIT files in one zip. A ride that is there
// already is not taken twice: rides are the same by their id, the moment they
// began.
import { validClub } from './club.js';
import { CHOICES, COLOURS } from './kit.js';
import { stats } from './recorder.js';
import { unpack } from './route.js';
import { validCourse, valid as validSky, validWind } from './sky.js';
import { LEVELS, valid } from './workout.js';

// What a backup takes of the settings. Never a key or a token of a link
// (Strava, Endurain, intervals.icu), nor a ride under way; nor what this
// browser is in a group: its person, a club's host key (owns); a place's
// key and a second screen's are the tab's. Another device with a copy
// would be the same person there, with the same roles. The clubs ridden
// with are their names and weekly times only, as anyone with the link has.
// Nor what sends something to another by itself, chosen on each device:
// street view (view 'street', me.street) and each ride sent by itself (auto);
// nor a Mapillary token of one's own. world3d is the picture as it was kept
// before view (false: 2D): a backup of then still brings it, and picture()
// in screens/picture.js reads it where no view is chosen; sound likewise is
// the beeps on or off, as sound.js still reads it.
export const KEPT = ['me', 'lang', 'sound', 'big', 'view', 'world3d', 'detail3d', 'textures3d', 'resources', 'scale3d', 'watts', 'fields', 'call',
  'solo', 'plan', 'schedule', 'workouts', 'routes', 'likes', 'records', 'clubs', 'gears', 'ghost', 'wide', 'bars', 'zen', 'corner', 'hud', 'volume', 'ambience', 'voice'];
// Marks of where a ride went, so it does not go twice from another device.
const SENT = ['strava', 'endurain', 'intervals'];
const MOST = 20000; // rides in one file, more than anyone rides in years

// The file: {waaier: 'backup', v, at, settings, rides}.
export function backup(rides, settings, at = Date.now()) {
  const kept = {};
  for (const k of KEPT) if (settings[k] !== undefined) kept[k] = settings[k];
  return { waaier: 'backup', v: 1, at, settings: kept, rides };
}

const num = x => typeof x === 'number' && Number.isFinite(x);
const text = (x, n) => (typeof x === 'string' ? x.slice(0, n) : undefined);
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const within = (x, lo, hi) => num(x) && x >= lo && x <= hi;
const flag = x => typeof x === 'boolean';
const short = x => typeof x === 'string' && x.length <= 12;
const one = (...xs) => x => xs.includes(x);
const list = (x, most, ok) => Array.isArray(x) && x.length <= most && x.every(ok);

// What each setting must be to be taken from a file: of its own shape, as
// the app makes it, or it stays out. A value of another kind broke screens
// for good (records that were no list emptied My rides), and an own key
// '__proto__' of me would have become its prototype.
const rising = (n, lo, hi) => x => x === null || (Array.isArray(x) && x.length === n && x.every((v, i) => within(v, lo, hi) && (!i || v > x[i - 1])));
const ME = {
  name: x => typeof x === 'string' && x.length <= 16, kg: x => within(x, 35, 160), level: one(...LEVELS.map(l => l[0])),
  ftp: x => x === 0 || within(x, 50, 600), maxhr: x => x === 0 || within(x, 120, 230), age: x => x === 0 || within(x, 12, 99),
  lthr: x => x === 0 || within(x, 100, 220), pzones: rising(6, 10, 500), hzones: rising(4, 40, 230),
  map: x => x === 0 || within(x, 100, 1500), color: x => Number.isInteger(x) && x >= 0 && x < COLOURS.length,
  steep: x => within(x, 0, 1), erg: flag, tells: flag, woman: flag, skin: x => Number.isInteger(x) && x >= 0 && x <= 7, hair: x => Number.isInteger(x) && x >= 0 && x <= 8,
  kit: x => obj(x) && Object.entries(x).every(([k, v]) => Object.hasOwn(CHOICES, k) && Number.isInteger(v) && v >= 0 && v <= CHOICES[k]),
};
// Where one starts exploring: at one of our routes, or a place.
const start = x => (typeof x === 'string' ? x.length <= 64 : obj(x) && within(x.lat, -90, 90) && within(x.lon, -180, 180));
const plan = p => obj(p) && one('ride', 'workout', 'explore')(p.mode) && typeof p.route === 'string' && p.route.length <= 64
  && [p.even, p.together].every(x => x === undefined || flag(x)) && (p.workout === undefined || valid(p.workout))
  && (p.finish === undefined || (obj(p.finish) && [p.finish.km, p.finish.laps].every(x => x === undefined || within(x, 0, 500))))
  && [p.bots, p.pace].every(x => x === undefined || within(x, 0, 1000)) && validSky(p.sky) && validCourse(p.changing) && validWind(p.wind)
  && (p.from === undefined || start(p.from));
const workout = w => obj(w) && typeof w.name === 'string' && w.name.length <= 100 && valid(w);
const is = ok => x => (ok(x) ? x : undefined);
// Of a list or a book, the entries of their kind; none: nothing.
const some = (ok, most) => x => { const y = Array.isArray(x) ? x.filter(ok).slice(0, most) : []; return y.length ? y : undefined; };
const record = ([k, r]) => k.length <= 200 && obj(r) && within(r.secs, 0, 1e6) && (r.at === undefined || num(r.at));
const SHAPES = {
  volume: is(x => within(x, 0, 100)), ambience: is(x => within(x, 0, 100)), voice: is(flag),
  lang: is(one('nl', 'en', 'de', 'fr')), sound: is(flag), big: is(flag), view: is(one('2d', '3d')), resources: is(flag), watts: is(flag), detail3d: is(one(0, 1, 2)),
  textures3d: is(flag), gears: is(flag), ghost: is(flag), wide: is(flag), bars: is(flag), zen: is(flag), corner: is(flag), world3d: is(flag),
  scale3d: is(x => within(x, 0.25, 4)), call: is(x => obj(x) && flag(x.mic) && flag(x.cam)), plan: is(plan),
  fields: is(x => obj(x) && Object.keys(x).length <= 12 && Object.values(x).every(short)),
  // The parts on or off, the size and the look, the numbers: hud.js takes of these the ones it knows.
  hud: is(x => obj(x) && Object.keys(x).length <= 20 && Object.values(x).every(v => flag(v) || short(v) || list(v, 8, short))),
  solo: is(x => obj(x) && plan(x.plan) && (x.road == null || !!unpack(x.road)) && (x.v === undefined || Number.isInteger(x.v))),
  schedule: is(x => obj(x) && typeof x.id === 'string' && x.id.length <= 40 && Number.isInteger(x.n ?? 0) && (x.n ?? 0) >= 0),
  workouts: some(workout, 200), routes: some(r => !!unpack(r), 12), likes: some(x => typeof x === 'string' && x.length <= 64, 200), clubs: some(c => club(c), 3),
  records: x => { const y = obj(x) ? Object.fromEntries(Object.entries(x).filter(record)) : {}; return Object.keys(y).length ? y : undefined; },
};

// A setting from a file, as it may be kept here, or undefined. Of me only
// what the app has, each of its kind; never a key of its own (__proto__).
function shaped(k, x) {
  if (k !== 'me') return SHAPES[k]?.(x);
  if (!obj(x)) return undefined;
  const out = {};
  for (const [key, ok] of Object.entries(ME)) if (Object.hasOwn(x, key) && ok(x[key])) out[key] = x[key];
  return Object.keys(out).length ? out : undefined;
}

// What a ride keeps besides its numbers, for the screens that read it: the
// race and its result, the intervals as counted, the times against records.
const times = x => obj(x) && Object.keys(x).length <= 200 && Object.values(x).every(num);
// A climb or the sprint, as the result names it: an id as k1 or s, its kind,
// where it is and how high.
const seg = o => obj(o) && typeof o.id === 'string' && o.id.length <= 6 && (o.kind === undefined || typeof o.kind === 'string')
  && [o.from, o.to, o.gain].every(v => v === undefined || num(v));
const META = {
  race: x => obj(x) && num(x.line) && Number.isInteger(x.place ?? 0) && Number.isInteger(x.of ?? 0) && (x.segs === undefined || list(x.segs, 100, seg))
    && list(x.riders, 200, r => obj(r) && typeof r.name === 'string' && (r.times === undefined || times(r.times)) && (r.d === undefined || num(r.d))),
  reps: x => list(x, 300, r => Array.isArray(r) && r.length === 2 && r.every(Number.isInteger)),
  records: x => list(x, 200, r => obj(r) && typeof r.id === 'string' && num(r.secs)),
  wind: x => obj(x) && num(x.bft) && num(x.from),
  kg: num, maxhr: num, lthr: num, rpe: x => Number.isInteger(x) && x >= 1 && x <= 10,
};

// A ride from a file, as this app makes them, or null. Its numbers are worked
// out again from its samples, so they fit them.
export function ride(r) {
  if (!r || typeof r !== 'object' || !Number.isSafeInteger(r.id) || r.id <= 0 || !r.meta || typeof r.meta !== 'object' || !Array.isArray(r.samples)) return null;
  if (r.samples.length < 30 || !r.samples.every(s => Array.isArray(s) && s.length >= 9 && s.length <= 11 && s.every(x => x === null || num(x)))) return null;
  const meta = { ...r.meta, start: r.id, name: text(r.meta.name, 100) || 'Indoor Tourist', ftp: num(r.meta.ftp) ? r.meta.ftp : 0 };
  if (!Array.isArray(meta.partners) || !meta.partners.every(p => typeof p === 'string')) delete meta.partners;
  for (const k of ['road', 'code']) if (meta[k] !== undefined && typeof meta[k] !== 'string') delete meta[k];
  // Of what the screens read, as the app keeps it; else not at all.
  for (const [k, ok] of Object.entries(META)) if (meta[k] !== undefined && !ok(meta[k])) delete meta[k];
  const laps = Array.isArray(r.laps) && r.laps.every(i => Number.isInteger(i) && i >= 0 && i <= r.samples.length) ? r.laps : [0];
  const out = { id: r.id, meta, samples: r.samples, laps, stats: stats(r.samples, meta.ftp) };
  for (const k of SENT) if (text(r[k], 64)) out[k] = text(r[k], 64);
  return out;
}

// A backup read back: {at, settings, rides}, or null when it is none.
export function read(json) {
  let o;
  try { o = typeof json === 'string' ? JSON.parse(json) : json; } catch { return null; }
  if (!o || o.waaier !== 'backup' || !Array.isArray(o.rides)) return null;
  const settings = {};
  for (const k of KEPT) {
    const x = obj(o.settings) ? shaped(k, o.settings[k]) : undefined;
    if (x !== undefined) settings[k] = x;
  }
  const rides = o.rides.slice(0, MOST).map(ride).filter(Boolean);
  return { at: num(o.at) ? o.at : 0, settings, rides };
}

// What to put on this device: the rides it lacks, and those it has that went
// somewhere from the other one (that mark comes along).
export function merge(here, there) {
  const have = new Map(here.map(r => [r.id, r]));
  const add = [];
  const marked = [];
  for (const r of there) {
    const x = have.get(r.id);
    if (!x) { add.push(r); have.set(r.id, r); continue; }
    const more = SENT.filter(k => r[k] && !x[k]);
    if (more.length) marked.push({ ...x, ...Object.fromEntries(more.map(k => [k, r[k]])) });
  }
  return { add, marked };
}

// A club of the home screen: its name, and its ride each week or none.
const club = c => !!c && validClub(c.name) && (c.when === null || (Number.isInteger(c.when?.day) && c.when.day >= 0 && c.when.day <= 6
  && Number.isInteger(c.when.min) && c.when.min >= 0 && c.when.min < 1440));

// Settings from a backup over those here. all: the rider's own (name,
// weight, FTP and the rest) too, else only what this device has none of. Own
// workouts and routes and favourites are put together, the best time of each road kept.
export function settle(here, there, all = false) {
  const out = {};
  for (const k of KEPT) {
    const [a, b] = [here[k], there[k]];
    if (b === undefined) continue;
    if (['workouts', 'routes', 'likes'].includes(k)) {
      const seen = new Set((a || []).map(x => JSON.stringify(x)));
      const both = [...(a || []), ...(Array.isArray(b) ? b : []).filter(x => !seen.has(JSON.stringify(x)))];
      if (both.length > (a || []).length) out[k] = k === 'routes' ? both.slice(0, 12) : both;
    } else if (k === 'clubs') { // the three last ridden with: those here first
      const names = new Set((a || []).map(c => c.name));
      const both = [...(a || []), ...(Array.isArray(b) ? b : []).filter(c => club(c) && !names.has(c.name))].slice(0, 3);
      if (both.length > (a || []).length) out[k] = both;
    } else if (k === 'records') {
      const best = { ...(a || {}) };
      for (const [id, x] of Object.entries(b && typeof b === 'object' ? b : {})) if (num(x?.secs) && !(best[id]?.secs <= x.secs)) best[id] = x;
      if (JSON.stringify(best) !== JSON.stringify(a || {})) out[k] = best;
    } else if (all || a === undefined) out[k] = b;
  }
  return out;
}

// ---------- zip ----------

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Files as one zip, stored as they are: FIT files pack little, and every
// system opens it. files: [{name, bytes, at}], at in ms, the local time.
export function zip(files) {
  const parts = [];
  const central = [];
  let at = 0;
  const le = (n, size) => Array.from({ length: size }, (_, i) => (n >>> (8 * i)) & 255);
  for (const f of files) {
    const name = new TextEncoder().encode(f.name);
    const d = new Date(f.at || Date.now());
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const c = crc32(f.bytes);
    // version 2.0, bit 11: the name is UTF-8; no compression
    const common = [...le(20, 2), ...le(0x0800, 2), ...le(0, 2), ...le(time, 2), ...le(date, 2), ...le(c, 4), ...le(f.bytes.length, 4), ...le(f.bytes.length, 4),
      ...le(name.length, 2), ...le(0, 2)];
    const head = Uint8Array.from([...le(0x04034b50, 4), ...common]);
    central.push(Uint8Array.from([...le(0x02014b50, 4), ...le(20, 2), ...common, ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(at, 4)]), name);
    parts.push(head, name, f.bytes);
    at += head.length + name.length + f.bytes.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  const end = Uint8Array.from([...le(0x06054b50, 4), 0, 0, 0, 0, ...le(files.length, 2), ...le(files.length, 2), ...le(size, 4), ...le(at, 4), 0, 0]);
  const out = new Uint8Array(at + size + end.length);
  let i = 0;
  for (const p of [...parts, ...central, end]) { out.set(p, i); i += p.length; }
  return out;
}
