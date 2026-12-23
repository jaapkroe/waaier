// Ten riders on a random stretch of every route, and over the turn at its end
// where it has one: how they move is measured on what the 3D world would draw,
// and what is odd is counted, per route, with the metre of the worst. And the
// road itself, all of it, where they ride: every stretch of it that is odd is
// named with --road.
//   node test/ten.mjs [--routes alpe,posbank] [--secs 90] [--seed 1] [--jobs 4] [--road]
// Not in `make test`: it says what it finds and fails on nothing. Where the
// worlds are built (make worlds) it rides on their road, with its width, the
// cars that come and what stands by it; else on a road of 6 m.
import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { aside, driving, makeWay } from '../web/js/engine/actors.js';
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
  car: 'cars that came towards them and were gone for want of room',
  object: 'metres of road where something stands where one rides, 0.4 to 1.8 m up',
  speed: 'metres drawn at under 0.5 (but in the turn at the end) or over 1.5 of the speed ridden',
  turn: 'metres turning more than 35 degrees a metre, but in that turn',
  step: 'metres where the road goes up or down by over 30%',
};
const LINES = [-0.95, 0.1, 0.75]; // where they ride, m from their path toward the verge: the others from .. to, and I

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
  return { lat0: s.lat0, lon0: s.lon0, lane: s.lane, leeway: s.leeway, solid: solid(s, S.placer(route, s.lat0, s.lon0), route.total), cars: s.life.ways.filter(x => x.own !== null) };
}
// What stands up out of the ground by our road, as high as it is drawn, in
// cells of 2 m: points of every mesh but the roads and their lines, the
// trunks, and who and what stands there. (x, y, z) => is something there?
const LOW = 0.4, HIGH = 1.8; // m above the road: what a rider would hit
function solid(s, place, total) {
  const cells = new Map(), by = new Map(), cell = (x, y, m = 2) => Math.floor(x / m) * 1e6 + Math.floor(y / m), about = new Set(); // about: squares of 64 m
  for (let d = 0; d < total; d++) {
    const { x, y, z } = place(d);
    for (let a = -3; a < 4; a += 1.5) for (let b = -3; b < 4; b += 1.5) {
      const k = cell(x + a, y + b), l = by.get(k);
      by.set(k, l ? [Math.min(l[0], z * S.EX), Math.max(l[1], z * S.EX)] : [z * S.EX, z * S.EX]);
      about.add(cell(x + a, y + b, 64));
    }
  }
  // Only what reaches a rider's height above the road there; of points in the same 0.2 m one.
  const reach = (k, z0, z1) => { const l = by.get(k); return l && z1 > l[0] + LOW && z0 < l[1] + HIGH; };
  const put = (x, y, z0, z1, r, what) => {
    const k = cell(x, y);
    if (!reach(k, z0, z1)) return;
    if (!cells.has(k)) cells.set(k, new Map());
    const [i, j, h] = [x, y, z0].map(v => Math.round(v * 5));
    cells.get(k).set(((i & 15) * 16 + (j & 15)) * 65536 + (h & 65535), [x, y, z0, z1, r, what]);
  };
  for (const { kind, x, y, z } of s.life.still) put(x, y, z * S.EX, z * S.EX + 1, 0.3, kind);
  for (const [kind, runs] of Object.entries(s.runs)) {
    if (s.trees[kind]) { if (S.TREES.includes(kind)) for (let i = 0; i < s.trees[kind].length; i += 8) { const [x, y, z, h] = s.trees[kind].subarray(i, i + 4); put(x, y, z * S.EX, z * S.EX + h, 0.2, kind); } continue; }
    if (kind === 'road' || kind === 'mark') continue;
    // Each triangle that reaches there, in points 0.4 m apart at the most.
    for (let r = 0; r < runs.length; r += 3) for (let i = runs[r + 1]; i < runs[r + 1] + runs[r + 2]; i += 3) {
      const [a, b, c] = [s.idx[i] * 3, s.idx[i + 1] * 3, s.idx[i + 2] * 3], P = s.pos, lo = k => Math.min(P[a + k], P[b + k], P[c + k]), hi = k => Math.max(P[a + k], P[b + k], P[c + k]);
      const x1 = hi(0) + 2, y1 = hi(1) + 2, z0 = lo(2) * S.EX, z1 = hi(2) * S.EX;
      let near = false;
      for (let x = lo(0); !near && x < x1 + 62; x += 64) for (let y = lo(1); !near && y < y1 + 62; y += 64) near = about.has(cell(x, y, 64));
      if (near) for (let x = ((near = false), lo(0)); !near && x < x1; x += 2) for (let y = lo(1); !near && y < y1; y += 2) near = reach(cell(x, y), z0, z1);
      if (!near) continue;
      const n = Math.min(200, Math.ceil(Math.hypot(x1 - 2 - lo(0), y1 - 2 - lo(1), hi(2) - lo(2)) / 0.4)) || 1, at = (k, u, v) => P[a + k] + ((P[b + k] - P[a + k]) * u + (P[c + k] - P[a + k]) * v) / n;
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { const z = at(2, u, v) * S.EX; put(at(0, u, v), at(1, u, v), z, z, 0.1, kind); }
    }
  }
  return (x, y, z) => {
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const [px, py, z0, z1, r, what] of cells.get(cell(x + 2 * a, y + 2 * b))?.values() || []) {
      if (Math.hypot(px - x, py - y) < 0.2 + r && z1 > z * S.EX + LOW && z0 < z * S.EX + HIGH) return what;
    }
    return null;
  };
}

function part(id, { secs, seed }) {
  const k = LIGHT.findIndex(r => r.id === id), route = unpack(ROADS[k]), w = world(id, route);
  const place = S.placer(route, w?.lat0 ?? route.lat[0], w?.lon0 ?? route.lon[0]), keep = keepsLeft(LIGHT[k].land) ? -1 : 1;
  const path = w || { lane: keep, leeway: S.leewayOf(place, new Float32Array(Math.ceil(route.total / 2.5) + 2).fill(3)) };
  place.keep = keep;
  const rnd = seeded(1000 * seed + 37 * k + 1), odd = Object.fromEntries(Object.keys(ODD).map(o => [o, { n: 0, at: null, worst: 0 }])), T = route.total;
  const add = (o, n, d, how, what = '') => { odd[o].n += n; if (how > odd[o].worst) Object.assign(odd[o], { worst: how, at: Math.round(d), what }); };
  const road = d => ({ grade: spot(route, d).grade, crr: crrOf(surfaceAt(route, d)) }), end = place.turn(T, 40) !== null;
  rnd();
  const starts = [['like', rnd() * (T - 1500)], ['level', rnd() * (T - 1500)], ['own', rnd() * (T - 1500)], ...(end ? [['own', T - 260]] : [])];
  let mins = 0;
  for (const [how, d0] of starts) {
    const all = riders(how, seed + k, Math.max(0, d0)), bunch = new Bunch({ keep }), was = new Map(), gone = new Set();
    for (let t = 0; t < secs; t += DT) {
      all.step(t, road);
      const now = all.seen();
      const cars = driving(w?.cars || [], 1000 * seed + t), x = d => (route.loop ? ((d % T) + T) % T : d);
      bunch.step(DT, now.map(r => ({ ...r, me: r.id === 'me' })), d => makeWay(S.acrossAt(path, route, d), x(d), cars));
      if (t < 5) continue;
      mins += DT / 60;
      const drawn = now.map(r => { const b = bunch.of(r.id, r.d); return { ...r, ...b, off: S.pathAt(path, route, b.d, b.side) }; });
      for (const [i, a] of drawn.entries()) for (const b of drawn.slice(i + 1)) {
        const x = Math.abs(a.d - b.d), y = Math.abs(a.off - b.off);
        if (x < BIKE_LEN && y < 0.5) add('through', DT / 60 * 60, a.d, (1 - x / BIKE_LEN) * (1 - y / 0.5), how);
      }
      for (const c of cars) {
        const near = drawn.map(r => ({ d: x(r.d), off: r.off }));
        if (near.some(r => Math.abs(r.d - c.d) < 14) && !aside(c, near, keep)[1] && !gone.has(c.seed)) { gone.add(c.seed); add('car', 1, c.d, 1, how); }
      }
      for (const r of drawn) {
        const p = place.ride(r.d, r.off), l = was.get(r.id);
        was.set(r.id, { ...p, d: r.d, side: r.side });
        if (Math.abs(r.off - (r.side + path.lane)) > 0.1) add('off', 1, r.d, Math.abs(r.off - r.side - path.lane), how);
        if (!l) continue;
        const by = r.d - l.d, across = Math.abs(r.side - l.side) / DT;
        if (across > 0.8) add('aside', 1, r.d, across, how);
        if (by < -1e-6) add('back', 1, r.d, -by, how);
      }
    }
  }
  return { id, mins, odd, world: !!w, road: along(route, place, path, keep, w, add) };
}

// The road itself, every STEP m of it, on each of the lines they ride: [[what, from, to, the worst of it, on which line], ...].
const STEP = 0.5;
function along(route, place, path, keep, w, add) {
  const found = [];
  for (const line of LINES) {
    let was = null;
    const odd = (what, d, how, say) => {
      add(what, STEP / LINES.length, d, how, say);
      const l = found.findLast(f => f[0] === what && f[4] === line);
      if (l && d - l[2] < 5) { l[2] = d; if (how > l[5]) [l[3], l[5]] = [say, how]; } else found.push([what, d, d, say, line, how]);
    };
    for (let d = 1; d < route.total; d += STEP) {
      const p = place.ride(d, S.pathAt(path, route, d, keep * line)), l = was;
      was = p;
      const what = w?.solid(p.x, p.y, p.z);
      if (what) odd('object', d, 1, what);
      if (!l) continue;
      const round = place.turn(d, 8) !== null, rate = Math.hypot(p.x - l.x, p.y - l.y) / STEP, turned = (Math.abs(wrap(p.dir - l.dir)) * 57.3) / STEP, up = (p.z - l.z) / STEP;
      if ((rate < 0.5 && !round) || rate > 1.5) odd('speed', d, rate > 1 ? rate : 1 / Math.max(0.01, rate), rate.toFixed(2));
      if (turned > 35 && !round) odd('turn', d, turned, turned.toFixed(0));
      if (Math.abs(up) > 0.3) odd('step', d, Math.abs(up), `${(100 * up).toFixed(0)}%`);
    }
  }
  return found;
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
  if (process.argv.includes('--road')) for (const r of ids.map(id => rows.find(x => x.id === id))) for (const [what, from, to, say, line] of r.road.sort((a, b) => a[1] - b[1])) {
    console.log(`${r.id.padEnd(14)} ${what.padEnd(7)} ${Math.round(from)}${to - from > 1 ? `-${Math.round(to)}` : ''} m, ${line} m: ${say}`);
  }
  if (rows.some(r => !r.world)) console.log('* no world of it here: on a road of 6 m, with nothing beside it');
}
