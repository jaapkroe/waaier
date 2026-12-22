// Ten riders on a random stretch of every route, and over the turn at its end
// where it has one: how they move is measured on what the 3D world would draw,
// and what is odd is counted, per route, with the metre of the worst.
//   node test/ten.mjs [--routes alpe,posbank] [--secs 90] [--seed 1] [--jobs 4]
// Not in `make test`: it says what it finds and fails on nothing. Where the
// worlds are built (make worlds) it rides on their road, with its width and
// what stands by it; else on a road of 6 m.
import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { Bunch } from '../web/js/engine/bunch.js';
import { Company, RIDERS, companyEffort, likeYou } from '../web/js/engine/company.js';
import { keepsLeft } from '../web/js/engine/lands.js';
import { BIKE_LEN, crrOf } from '../web/js/engine/physics.js';
import { Ride } from '../web/js/engine/ride.js';
import { spot, surfaceAt, unpack } from '../web/js/engine/route.js';
import * as S from '../web/js/engine/scenery.js';
import { LIGHT, ROADS } from './roads.mjs';

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const seeded = (x = 7) => () => ((x = (x * 16807) % 2147483647) / 2147483647);
const DT = 0.05;

// What is odd, and from where on: {what: [unit, how it is counted]}.
const ODD = {
  through: 's/min two bikes are in each other: under a bike\'s length along and 0.5 m across',
  aside: 'times sideways faster than 0.8 m/s',
  back: 'times rolling backwards',
  off: 'times off the asphalt',
  object: 'metres of road where something stands where one rides, 0.4 to 1.8 m up',
  speed: 'metres drawn at under 0.5 (but in the turn at the end) or over 1.5 of the speed ridden',
  turn: 'metres turning more than 35 degrees a metre, but in that turn',
};

// The nine beside me: the company like me, the company at a level of its own,
// or nine who each ride as they like, some 60 to 85% of FTP with a dig now and then.
function riders(how, seed, d) {
  const rnd = seeded(seed), ftp = 265, kg = 72, me = new Ride({ ftp, kg, d: d + 7.7 });
  let like = { avg: null, secs: 0 }, next = 0, mine = 0;
  if (how === 'own') {
    const who = Array.from({ length: 10 }, (_, i) => ({ ride: i ? new Ride({ ftp, kg, d: d + 7.7 + i * 2.3 }) : me, base: 0.6 + 0.25 * rnd(), a: 6.3 * rnd(), dig: 30 + 200 * rnd() }));
    const seen = () => who.map((w, i) => ({ id: i ? 'r' + i : 'me', d: w.ride.d, v: w.ride.v, power: w.ride.power }));
    return { seen, step(t, road) {
      const all = seen();
      who.forEach((w, i) => w.ride.step(DT, { power: ftp * w.base * (1 + 0.1 * Math.sin(t / 11 + w.a) + (t > w.dig && t < w.dig + 20 ? 0.3 : 0)), ...road(w.ride.d), others: all.filter((_, k) => k !== i) }));
    } };
  }
  const co = new Company(Object.keys(RIDERS).slice(0, 9), { ftp, kg, even: false, wkg: how === 'like' ? 0 : 2.6, random: seeded(seed) });
  for (const b of co.bots) b.ride.d += d;
  return { seen: () => [{ id: 'me', d: me.d, v: me.v }, ...co.seen()], step(t, road) {
    if (t >= next) { next++; mine = 0.7 * ftp + (rnd() - 0.5) * 12; like = likeYou(like, mine / ftp, me.cf); }
    const others = co.seen();
    co.step(DT, { effort: companyEffort(like), road, me: { id: 'me', d: me.d, v: me.v, power: mine, wind: me.wind, ftp } });
    me.step(DT, { power: mine, ...road(me.d), others });
  } };
}

function world(id, route) {
  const file = new URL(`../web/worlds/${id}.bin`, import.meta.url);
  if (!existsSync(file)) return null;
  const b = gunzipSync(readFileSync(file)), w = S.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), s = S.build(w, route, { detail: 1 });
  return { lat0: s.lat0, lon0: s.lon0, lane: s.lane, leeway: s.leeway, solid: solid(s) };
}
// What stands up out of the ground, in cells of 2 m: the corners of every
// mesh but the ground and the roads, and the trunks. (x, y, z, r) => is something there?
function solid(s) {
  const cells = new Map(), put = (x, y, z0, z1, r, what) => { const k = `${Math.floor(x / 2)},${Math.floor(y / 2)}`; (cells.get(k) || cells.set(k, []).get(k)).push([x, y, z0, z1, r, what]); };
  for (const [kind, runs] of Object.entries(s.runs)) {
    if (s.trees[kind]) { if (S.TREES.includes(kind)) for (let i = 0; i < s.trees[kind].length; i += 8) { const [x, y, z, h] = s.trees[kind].subarray(i, i + 4); put(x, y, z, z + h, 0.2, kind); } continue; }
    if (kind === 'road' || kind === 'mark') continue;
    const seen = new Set();
    for (let r = 0; r < runs.length; r += 3) for (let i = runs[r + 1]; i < runs[r + 1] + runs[r + 2]; i++) {
      const v = s.idx[i];
      if (seen.has(v)) continue;
      seen.add(v);
      put(s.pos[v * 3], s.pos[v * 3 + 1], s.pos[v * 3 + 2], s.pos[v * 3 + 2], 0.1, kind);
    }
  }
  return (x, y, z) => {
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const [px, py, z0, z1, r, what] of cells.get(`${Math.floor(x / 2) + a},${Math.floor(y / 2) + b}`) || []) {
      if (Math.hypot(px - x, py - y) < 0.2 + r && z1 > z * S.EX + 0.4 && z0 < z * S.EX + 1.8) return what;
    }
    return null;
  };
}

function part(id, { secs, seed }) {
  const k = LIGHT.findIndex(r => r.id === id), route = unpack(ROADS[k]), w = world(id, route);
  const place = S.placer(route, w?.lat0 ?? route.lat[0], w?.lon0 ?? route.lon[0]), keep = keepsLeft(LIGHT[k].land) ? -1 : 1;
  const path = w || { lane: keep, leeway: new Float32Array(Math.ceil(route.total / 2.5) + 2).fill(2.6) };
  place.keep = keep;
  const rnd = seeded(1000 * seed + 37 * k + 1), odd = Object.fromEntries(Object.keys(ODD).map(o => [o, { n: 0, at: null, worst: 0 }])), T = route.total;
  const add = (o, n, d, how, what = '') => { odd[o].n += n; if (how > odd[o].worst) Object.assign(odd[o], { worst: how, at: Math.round(d), what }); };
  const road = d => ({ grade: spot(route, d).grade, crr: crrOf(surfaceAt(route, d)) }), end = place.turn(T, 40) !== null;
  rnd();
  const starts = [['like', rnd() * (T - 1500)], ['level', rnd() * (T - 1500)], ['own', rnd() * (T - 1500)], ...(end ? [['own', T - 260]] : [])];
  let mins = 0;
  for (const [how, d0] of starts) {
    const all = riders(how, seed + k, Math.max(0, d0)), bunch = new Bunch({ keep }), was = new Map();
    for (let t = 0; t < secs; t += DT) {
      all.step(t, road);
      const now = all.seen();
      bunch.step(DT, now.map(r => ({ ...r, me: r.id === 'me' })), d => S.acrossAt(path, route, d));
      if (t < 5) continue;
      mins += DT / 60;
      const drawn = now.map(r => { const b = bunch.of(r.id, r.d); return { ...r, ...b, off: S.pathAt(path, route, b.d, b.side) }; });
      for (const [i, a] of drawn.entries()) for (const b of drawn.slice(i + 1)) {
        const x = Math.abs(a.d - b.d), y = Math.abs(a.off - b.off);
        if (x < BIKE_LEN && y < 0.5) add('through', DT / 60 * 60, a.d, (1 - x / BIKE_LEN) * (1 - y / 0.5), how);
      }
      for (const r of drawn) {
        const p = place.ride(r.d, r.off), l = was.get(r.id);
        was.set(r.id, { ...p, d: r.d, side: r.side });
        if (Math.abs(r.off - (r.side + path.lane)) > 0.1) add('off', 1, r.d, Math.abs(r.off - r.side - path.lane), how);
        if (!l) continue;
        const gone = r.d - l.d, aside = Math.abs(r.side - l.side) / DT;
        if (aside > 0.8) add('aside', 1, r.d, aside, how);
        if (gone < -1e-6) add('back', 1, r.d, -gone, how);
        if (gone > 0.02) {
          const round = place.turn(r.d, 8) !== null, rate = Math.hypot(p.x - l.x, p.y - l.y) / gone, turned = Math.abs(wrap(p.dir - l.dir)) * 57.3 / gone;
          if ((rate < 0.5 && !round) || rate > 1.5) add('speed', gone / 10, r.d, rate > 1 ? rate : 1 / Math.max(0.01, rate), rate.toFixed(2));
          if (turned > 35 && !round) add('turn', gone / 10, r.d, turned);
        }
        const what = w?.solid(p.x, p.y, p.z);
        if (what) add('object', gone / 10, r.d, 1, what);
      }
    }
  }
  return { id, mins, odd, world: !!w };
}

if (!isMainThread) {
  parentPort.on('message', id => { if (!id) process.exit(0); parentPort.postMessage(part(id, workerData)); });
} else {
  const arg = (k, v) => { const i = process.argv.indexOf('--' + k); return i < 0 ? v : process.argv[i + 1]; };
  const ids = arg('routes', LIGHT.map(r => r.id).join(',')).split(','), o = { secs: +arg('secs', 90), seed: +arg('seed', 1) }, rows = [], left = [...ids];
  await Promise.all(Array.from({ length: Math.min(ids.length, +arg('jobs', cpus().length)) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: o });
    const next = () => { const id = left.shift(); if (!id) w.terminate().then(done); else w.postMessage(id); };
    w.on('message', r => { rows.push(r); next(); }).on('error', fail);
    next();
  })));
  const names = Object.keys(ODD);
  console.log(`Ten riders, ${o.secs} s on each of three random stretches and over the end; a number is ...`);
  for (const [k, v] of Object.entries(ODD)) console.log(`  ${k.padEnd(8)}${v}`);
  console.log(['route'.padEnd(14), ...names.map(n => n.padStart(8))].join(' '));
  const said = (n, k) => (k === 'through' ? n.toFixed(1) : String(Math.ceil(n - 1e-9)));
  for (const r of ids.map(id => rows.find(x => x.id === id))) {
    const n = k => (k === 'through' ? r.odd[k].n / r.mins : r.odd[k].n);
    const where = names.filter(k => r.odd[k].n && (k !== 'through' || n(k) > 0.5)).map(k => `${k} ${r.odd[k].at} m${r.odd[k].what ? ` (${r.odd[k].what})` : ''}`);
    console.log([(r.id + (r.world ? '' : ' *')).padEnd(14), ...names.map(k => (r.odd[k].n ? said(n(k), k) : '-').padStart(8))].join(' '), where.join(', '));
  }
  if (rows.some(r => !r.world)) console.log('* no world of it here: on a road of 6 m, with nothing beside it');
}
