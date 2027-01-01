import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32 as zcrc } from 'node:zlib';
import * as B from '../web/js/engine/backup.js';
import { encode } from '../web/js/engine/fit.js';
import { stats } from '../web/js/engine/recorder.js';
import { LANGS } from '../web/js/ui.js';

const sample = (t, w) => [t, w, 90, 140, 10, t * 10, null, null, 0];
const ride = (id, watts = 200, n = 60, more = {}) => {
  const samples = Array.from({ length: n }, (_, t) => sample(t, watts));
  return { id, meta: { start: id, ftp: 250, name: 'Rit', partners: [] }, samples, laps: [0], stats: stats(samples, 250), ...more };
};

test('a backup keeps the rides and the settings, never a key of a link nor a ride under way', () => {
  const settings = { me: { name: 'Lotte', ftp: 146 }, lang: 'nl', workouts: [{ name: 'Mijn', steps: [{ s: 60, p: 0.5 }] }], strava: { access: 'A' },
    endurain: 'endurain_x', 'endurain.at': 'https://e.example.org', intervals: { id: 'i1', key: 'k' }, live: { rec: {} }, room: 'ABCD' };
  const b = B.backup([ride(1)], settings, 5);
  assert.deepEqual(Object.keys(b.settings).sort(), ['lang', 'me', 'workouts']);
  assert.equal(b.at, 5);
  const back = B.read(JSON.stringify(b));
  assert.deepEqual(back.settings, b.settings);
  assert.equal(back.rides.length, 1);
  assert.deepEqual(back.rides[0].stats, ride(1).stats);
});

test('a backup carries nothing that is this browser in a group: not its person, a club key, a place', () => {
  const settings = { me: { name: 'Lotte' }, person: 'f'.repeat(32), owns: { 'dinsdag-team': '0123456789abcdef0123' },
    seat: { code: 'ABCD', key: 'k' }, mate: { code: 'ABCD', key: 'm' }, own: { code: 'ABCD', x: 1.02 } };
  assert.deepEqual(Object.keys(B.backup([], settings).settings), ['me']);
  // Nor from a file made to bring them.
  assert.deepEqual(Object.keys(B.read({ waaier: 'backup', v: 1, settings, rides: [] }).settings), ['me']);
  for (const k of ['person', 'owns', 'seat', 'mate', 'own', 'room']) assert.ok(!B.KEPT.includes(k), k);
});

test('read back: what is no backup, or no ride, stays out; the numbers are worked out again', () => {
  assert.equal(B.read('not json'), null);
  assert.equal(B.read('{"rides":[]}'), null, 'not one of ours');
  assert.equal(B.read({ waaier: 'backup', rides: 'x' }), null);
  const fine = ride(10, 300);
  const wrong = { ...ride(11), stats: { power: 9999 }, meta: { name: 7, partners: 'Sem', race: 3, ftp: '250' }, strava: '123', endurain: { a: 1 } };
  const back = B.read({ waaier: 'backup', v: 1, rides: [fine, wrong, ride(12, 200, 10), ride(-1), { ...ride(13), samples: [[0, 'x']] }, null, ride(14.5)] });
  assert.deepEqual(back.rides.map(r => r.id), [10, 11]);
  const [a, b] = back.rides;
  assert.equal(a.stats.power, 300);
  assert.equal(b.stats.power, 200, 'its own numbers, from its samples');
  assert.equal(b.meta.start, 11);
  assert.equal(b.meta.name, 'Indoor Tourist');
  assert.equal(b.meta.ftp, 0);
  assert.ok(!('partners' in b.meta) && !('race' in b.meta));
  assert.equal(b.strava, '123');
  assert.ok(!('endurain' in b));
  assert.equal(encode(b).subarray(8, 12).reduce((s, c) => s + String.fromCharCode(c), ''), '.FIT', 'and it makes a FIT file');
});

test('merged by ride: none twice, and where one went comes along', () => {
  const here = [ride(1), ride(2, 200, 60, { strava: '9' })];
  const there = [ride(2, 200, 60, { endurain: 'u' }), ride(3), ride(1), ride(3)];
  const { add, marked } = B.merge(here, there);
  assert.deepEqual(add.map(r => r.id), [3]);
  assert.deepEqual(marked.map(r => [r.id, r.strava, r.endurain]), [[2, '9', 'u']]);
  assert.deepEqual(B.merge(here, here), { add: [], marked: [] });
});

test('settings put together: only what is missing here, unless all; own workouts and records joined', () => {
  const here = { me: { name: 'Laptop' }, workouts: [{ name: 'A' }], records: { posbank: { secs: 1500, at: 1 }, alpe: { secs: 3600, at: 1 } } };
  const there = { me: { name: 'Telefoon' }, lang: 'en', workouts: [{ name: 'A' }, { name: 'B' }],
    records: { posbank: { secs: 1400, at: 2 }, alpe: { secs: 3700, at: 2 }, nk: { secs: 900, at: 2 } } };
  const some = B.settle(here, there);
  assert.deepEqual(Object.keys(some).sort(), ['lang', 'records', 'workouts']);
  assert.deepEqual(some.workouts, [{ name: 'A' }, { name: 'B' }]);
  assert.deepEqual(some.records, { posbank: { secs: 1400, at: 2 }, alpe: { secs: 3600, at: 1 }, nk: { secs: 900, at: 2 } });
  assert.deepEqual(B.settle(here, there, true).me, { name: 'Telefoon' });
  assert.deepEqual(B.settle(there, there, true).workouts, undefined, 'nothing new');
  assert.deepEqual(B.settle({ likes: ['huez'] }, { likes: ['ronde', 'huez'] }).likes, ['huez', 'ronde'], 'the favourites of both');
});

test('a setting or a ride of another kind than the app makes stays out: nothing breaks, nothing comes along unasked', () => {
  const settings = JSON.parse(`{"me": {"name": {"a": 1}, "kg": -5, "color": "x", "ftp": 210, "street": "google", "__proto__": {"p": 1}, "evil": 1,
    "woman": true, "skin": 9, "hair": 8},
    "workouts": [null, 42, {"name": "Goed", "steps": [{"s": 60, "p": 0.5}]}], "solo": "x", "zoom": {"a": 1}, "lang": "es", "sound": false, "volume": 140, "ambience": 20, "voice": "yes",
    "auto": {"strava": true}, "records": {"posbank": {"secs": 1500, "at": 1}}, "routes": [{"name": "kapot"}], "plan": {"mode": "ride", "route": "alpe"}}`);
  const r = { ...ride(5), meta: { ...ride(5).meta, records: {}, race: { place: 'x' }, reps: [[1, 2]], kg: 'zwaar', wind: { bft: 'x', from: 0 }, rpe: 7 } };
  const back = B.read({ waaier: 'backup', v: 1, settings, rides: [r] });
  assert.deepEqual(back.settings, { me: { ftp: 210, woman: true, hair: 8 }, sound: false, ambience: 20, records: { posbank: { secs: 1500, at: 1 } }, plan: { mode: 'ride', route: 'alpe' },
    workouts: [{ name: 'Goed', steps: [{ s: 60, p: 0.5 }] }] }, 'of me only its own keys, each of its kind; of a list what is of its kind; the rest left out');
  assert.equal(Object.getPrototypeOf(back.settings.me), Object.prototype);
  assert.ok(!('evil' in back.settings.me) && !('street' in back.settings.me), 'nor photos chosen on another device');
  assert.ok(!B.KEPT.includes('auto'), 'nor each ride sent by itself');
  const m = back.rides[0].meta;
  assert.ok(!('records' in m) && !('race' in m) && !('kg' in m));
  assert.deepEqual([m.reps, m.rpe], [[[1, 2]], 7]);
  assert.equal(B.read({ waaier: 'backup', settings: { workouts: [null], routes: [{}], records: { x: 1 } }, rides: [] }).settings.workouts, undefined, 'none of them: nothing');
});

// What I wear (engine/kit.js) comes along with my colour, whole or not at
// all: a number that is not there, or a part of another kind, and I am
// dressed by my name.
test('the kit comes along', () => {
  const of = me => B.read(JSON.parse(JSON.stringify(B.backup([], { me })))).settings.me;
  const me = { color: 17, kit: { design: 12, second: 7, high: 2 } };
  assert.deepEqual(of(me), me);
  assert.deepEqual(of({ color: 2, kit: {} }), { color: 2, kit: {} });
  for (const kit of [{ design: 99 }, { cape: 1 }, { second: 'rood' }, [1], 'x', null]) assert.deepEqual(of({ color: 18, name: 'Eva', kit }), { name: 'Eva' }, JSON.stringify(kit));
});

test('the clubs ridden with come along, at most three, those here first', () => {
  const here = { clubs: [{ name: 'dinsdag-team', when: { day: 2, min: 1170 } }] };
  const there = { clubs: [{ name: 'wtc-de-waaier', when: null }, { name: 'dinsdag-team', when: null }, { name: 'X', when: null },
    { name: 'nog-een-club', when: { day: 9, min: 0 } }, { name: 'de-derde', when: { day: 0, min: 420 } }, { name: 'de-vierde', when: null }] };
  assert.ok(B.KEPT.includes('clubs'));
  assert.deepEqual(B.settle(here, there).clubs.map(c => c.name), ['dinsdag-team', 'wtc-de-waaier', 'de-derde']);
  assert.deepEqual(B.settle({}, there).clubs.map(c => c.name), ['wtc-de-waaier', 'dinsdag-team', 'de-derde']);
  assert.equal(B.settle(there, here).clubs, undefined, 'nothing new');
});

test('a zip of FIT files, stored: each file whole, with its CRC, and a directory at the end', () => {
  const files = [{ name: 'indoor-tourist-2026-12-14-0730.fit', bytes: encode(ride(Date.UTC(2026, 11, 14, 7, 30))), at: Date.UTC(2026, 11, 14, 7, 30) },
    { name: 'rit é.fit', bytes: Uint8Array.from([1, 2, 3]), at: 0 }];
  assert.equal(B.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const z = B.zip(files);
  const v = new DataView(z.buffer);
  let at = 0;
  for (const f of files) {
    assert.equal(v.getUint32(at, true), 0x04034b50);
    assert.equal(v.getUint16(at + 6, true), 0x0800, 'a name in UTF-8');
    assert.equal(v.getUint32(at + 14, true), zcrc(f.bytes));
    assert.equal(v.getUint32(at + 18, true), f.bytes.length);
    const n = v.getUint16(at + 26, true);
    assert.equal(new TextDecoder().decode(z.subarray(at + 30, at + 30 + n)), f.name);
    assert.deepEqual(z.subarray(at + 30 + n, at + 30 + n + f.bytes.length), f.bytes);
    at += 30 + n + f.bytes.length;
  }
  const end = z.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50);
  assert.equal(v.getUint16(end + 10, true), 2);
  assert.equal(v.getUint32(end + 16, true), at, 'the directory starts after the files');
  assert.equal(v.getUint32(at, true), 0x02014b50);
  assert.equal(v.getUint32(at + 42, true), 0, 'the first file at the start');
});

// What lies over the ride, as chosen (hud.js): the kinds of it, no more.
test('the parts, the size, the look and the numbers of the ride screen come along', () => {
  const read = hud => B.read({ waaier: 'backup', v: 1, settings: { hud }, rides: [] }).settings;
  const hud = { map: true, riders: false, size: 'big', look: 'dark', fields: ['w', 'np', 'hr', 'togo', 'clock'] };
  assert.deepEqual(read(hud), { hud });
  for (const x of ['big', [1], { map: 1 }, { look: 'x'.repeat(40) }, { fields: [{}] }]) assert.deepEqual(read(x), {});
});

// The textures of the 3D world turned off come along, as off or on alone.
test('the textures off come along, and nothing else for them', () => {
  assert.ok(B.KEPT.includes('textures3d'));
  assert.deepEqual(B.read({ waaier: 'backup', v: 1, settings: { textures3d: false }, rides: [] }).settings, { textures3d: false });
  assert.deepEqual(B.read({ waaier: 'backup', v: 1, settings: { textures3d: 'off' }, rides: [] }).settings, {});
});

test('the gears, the wide view, zen and the map in the corner come along, each of its kind; the look of an older backup, of when there were three, stays out', () => {
  for (const k of ['gears', 'ghost', 'wide', 'zen', 'corner']) assert.ok(B.KEPT.includes(k), k);
  assert.ok(!B.KEPT.includes('theme'));
  for (const lang of Object.keys(LANGS)) assert.equal(B.read({ waaier: 'backup', v: 1, settings: { lang }, rides: [] }).settings.lang, lang);
  const back = B.read({ waaier: 'backup', v: 1, settings: { gears: true, theme: 'dark', wide: true, zen: true, corner: true, lang: 'en' }, rides: [ride(9)] });
  assert.deepEqual(back.settings, { gears: true, wide: true, zen: true, corner: true, lang: 'en' });
  assert.equal(back.rides.length, 1, 'and its rides come all the same');
  const wrong = B.read({ waaier: 'backup', v: 1, settings: { gears: 'yes', theme: 'pink', wide: 1, zen: 'on' }, rides: [] });
  assert.deepEqual(wrong.settings, {});
});

test('no key of a link comes along: not Strava\'s app or tokens, an Endurain\'s address or key, nor intervals.icu\'s', () => {
  for (const k of ['strava', 'strava.app', 'strava.wait', 'endurain', 'endurain.at', 'intervals', 'auto']) assert.ok(!B.KEPT.includes(k), k);
  const settings = { strava: { access: 'a', refresh: 'r', expires: 1 }, 'strava.app': { id: '1', secret: 's' }, endurain: 'endurain_x', intervals: { id: 'i1', key: 'k' } };
  assert.deepEqual(B.backup([], settings, 1).settings, {});
});

test('a race whose climbs the result cannot name stays out of the ride: its screen opens', () => {
  const race = segs => ({ line: 5000, place: 1, of: 2, segs, riders: [{ name: 'A', times: { k1: 60 } }, { name: 'B', times: { k1: 70 } }] });
  const with_ = segs => B.read({ waaier: 'backup', v: 1, settings: {}, rides: [{ ...ride(9), meta: { ...ride(9).meta, race: race(segs) } }] }).rides[0].meta;
  assert.ok(!('race' in with_([{ id: 7 }])), 'an id that is a number');
  assert.ok(!('race' in with_([{ id: 'k1', gain: 'hoog' }])), 'a height that is no number');
  assert.ok(!('race' in with_([{ id: 'k'.repeat(40) }])), 'a long id');
  assert.deepEqual(with_([{ id: 'k1', kind: 'climb', from: 100, to: 900, gain: 40 }]).race.segs[0].id, 'k1');
});

test('the picture comes along as 2D or 3D, also from a backup of before, never street view, nor a Mapillary token; a plan’s sky only of its kind', () => {
  const read = settings => B.read({ waaier: 'backup', v: 1, settings, rides: [] }).settings;
  assert.ok(B.KEPT.includes('view') && !B.KEPT.includes('mapillary'));
  assert.equal(read({ view: '2d' }).view, '2d');
  assert.equal(read({ view: 'street' }).view, undefined, 'street view sends where one rides: chosen on each device');
  // A backup of before view: the picture as it was kept then still comes along, and on a device with none chosen it is put there.
  const old = B.read({ waaier: 'backup', v: 1, settings: { world3d: false, lang: 'nl' }, rides: [] }).settings;
  assert.deepEqual(old, { world3d: false, lang: 'nl' });
  assert.deepEqual(B.settle({}, old), { world3d: false, lang: 'nl' });
  assert.equal(read({ world3d: 'no' }).world3d, undefined);
  assert.deepEqual(read({ plan: { mode: 'ride', route: 'alpe', sky: { season: 'winter', weather: 'fog' } } }).plan.sky, { season: 'winter', weather: 'fog' });
  assert.equal(read({ plan: { mode: 'ride', route: 'alpe', sky: { season: 'monsoon' } } }).plan, undefined);
  assert.equal(read({ plan: { mode: 'ride', route: 'alpe', sky: { weather: 'clouds' }, changing: 48213 } }).plan.changing, 48213, 'weather that changes');
  assert.equal(read({ plan: { mode: 'ride', route: 'alpe', changing: 'yes' } }).plan, undefined);
  for (const from of ['groesbeek', { lat: 52.1, lon: -5.9 }]) assert.deepEqual(read({ plan: { mode: 'explore', route: 'alpe', from } }).plan.from, from, 'where one starts exploring');
  for (const from of [7, null, { lat: 52.1 }, { lat: 91, lon: 5 }]) assert.equal(read({ plan: { mode: 'explore', route: 'alpe', from } }).plan, undefined, JSON.stringify(from));
  assert.deepEqual(read({ plan: { mode: 'ride', route: 'alpe', wind: { bft: 5, from: 225, any: true } } }).plan.wind, { bft: 5, from: 225, any: true }, 'a wind');
  assert.equal(read({ plan: { mode: 'ride', route: 'alpe', wind: { bft: 9, from: 0 } } }).plan.wind.bft, 9);
  for (const wind of [{ bft: '5', from: 0 }, { bft: 5 }, { bft: 10, from: 0 }, { bft: 5, from: 360 }, { bft: 5, from: 0, any: 1 }, null, 5]) {
    assert.equal(read({ plan: { mode: 'ride', route: 'alpe', wind } }).plan, undefined, JSON.stringify(wind));
  }
  assert.equal(read({ solo: { plan: { mode: 'ride', route: 'alpe', sky: 'rain' }, road: null } }).solo, undefined);
  assert.equal(read({ solo: { plan: { mode: 'explore', route: 'groesbeek' }, road: null } }).solo.plan.mode, 'explore', 'who explores');
});
