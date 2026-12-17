// The height profile of a route of one's own, for a GPX file without
// heights (docs/world3d.md, "Worlds from the server"): the server runs it
// under Node (routes/bake.mjs --profile). No DOM.
//
// heightsAlong(route, dem): the height map's height at each point, from
// Terrarium tiles of zoom 14, bilinear between the pixels' centres, to
// 0.1 m. dem(z, x, y) gives a Promise of a tile's PNG, as bake.js's.
// crossings(route, sources): where the route rides a bridge or goes through
// a tunnel of Overture's roads (onRoads): a Uint8Array, BRIDGE or TUNNEL at
// each such point. sources as bake.js's: plan(type, box), bytes(file,
// start, length).
// straighten(route, ele, marks): the heights straight over each bridge and
// through each tunnel, where the height map has the ground: the water under
// the deck, the hill over the tube.
//
// route: { lat, lon }, in degrees.

import { fromPlan, readRows } from './parquet.js';
import { wkb } from './wkb.js';
import { png } from './png.js';
import { local, length, segDist2, substring } from './geom.js';
import { meters } from './route.js';

const M = 111195.08; // m per degree of latitude, as route.js
const RAD = Math.PI / 180;
export const BRIDGE = 2, TUNNEL = 1;
// A point is on a bridge or in a tunnel when the road's flagged stretch
// runs within NEAR m of it and the same way as the route there (the cosine
// of the angle between them PARALLEL or more): a road crossing over or
// under it is not. The route is read STRETCH m at a time, each in a box of
// its own. Tiles, and row groups, AT_ONCE at a time.
const NEAR = 10, PARALLEL = 0.9, STRETCH = 5000, AT_ONCE = 4;

// ---------- the height map ----------

export async function heightsAlong(route, dem) {
  const Z = 14, SIDE = 256 * 2 ** Z, N = route.lat.length;
  // Of each point the pixel up and left of it and how far on; of each
  // tile the corners (point·4 + k) in it.
  const c0 = new Int32Array(N), r0 = new Int32Array(N), fx = new Float64Array(N), fy = new Float64Array(N), need = new Map();
  for (let i = 0; i < N; i++) {
    const lat = Math.max(-85.05, Math.min(85.05, route.lat[i])) * RAD;
    const x = ((route.lon[i] + 180) / 360) * SIDE - 0.5, y = ((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * SIDE - 0.5;
    const c = Math.min(Math.max(Math.floor(x), 0), SIDE - 2), r = Math.min(Math.max(Math.floor(y), 0), SIDE - 2);
    [c0[i], r0[i], fx[i], fy[i]] = [c, r, Math.min(Math.max(x - c, 0), 1), Math.min(Math.max(y - r, 0), 1)];
    for (let k = 0; k < 4; k++) {
      const key = ((c + (k % 2)) >> 8) * 65536 + ((r + (k >> 1)) >> 8);
      (need.get(key) ?? need.set(key, []).get(key)).push(i * 4 + k);
    }
  }
  const px = new Float64Array(4 * N);
  await many([...need], AT_ONCE, async ([key, corners]) => {
    const x = Math.floor(key / 65536), y = key % 65536, im = await png(await dem(Z, x, y)), ch = im.channels;
    if (im.width !== 256 || im.height !== 256 || ch < 3) throw new Error(`profile: tile ${Z}/${x}/${y} is no Terrarium tile`);
    for (const at of corners) {
      const i = at >> 2, k = at & 3, p = ((((r0[i] + (k >> 1)) & 255) * 256) + ((c0[i] + (k % 2)) & 255)) * ch;
      px[at] = im.data[p] * 256 + im.data[p + 1] + im.data[p + 2] / 256 - 32768;
    }
  });
  const ele = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const p = 4 * i, h = px[p] * (1 - fx[i]) * (1 - fy[i]) + px[p + 1] * fx[i] * (1 - fy[i]) + px[p + 2] * (1 - fx[i]) * fy[i] + px[p + 3] * fx[i] * fy[i];
    ele[i] = tenth(h);
  }
  return ele;
}

// To 0.1 m, a half away from zero (as Go's math.Round).
const tenth = h => (Math.sign(h) * Math.round(Math.abs(h) * 10)) / 10;

// ---------- bridges and tunnels ----------

export async function crossings(route, sources) {
  const N = route.lat.length, roads = onRoads(route);
  // The boxes of the stretches (degrees), each 2·NEAR beyond its points.
  const boxes = [];
  for (let a = 0, run = 0, i = 1; i < N; i++) {
    run += meters(route.lat[i - 1], route.lon[i - 1], route.lat[i], route.lon[i]);
    if (run < STRETCH && i < N - 1) continue;
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (let k = a; k <= i; k++) { w = Math.min(w, route.lon[k]); e = Math.max(e, route.lon[k]); s = Math.min(s, route.lat[k]); n = Math.max(n, route.lat[k]); }
    const dy = (2 * NEAR) / M, dx = (2 * NEAR) / (M * Math.cos(Math.max(Math.abs(s), Math.abs(n)) * RAD));
    boxes.push([w - dx, s - dy, e + dx, n + dy]);
    [a, run] = [i, 0];
  }
  const near = b => b && boxes.some(q => b.xmin < q[2] && b.xmax > q[0] && b.ymin < q[3] && b.ymax > q[1]);
  // Of the roads near the route only those with a bridge or a tunnel have
  // their geometry read; each row group once, however many stretches meet it.
  const seen = new Set();
  const read = async (f, g) => {
    const rows = await readRows(f, g, ['subtype', 'road_flags', 'bbox', 'geometry'],
      { where: [['subtype', 'road_flags', 'bbox'], (sub, flags, b) => sub === 'road' && !!flags?.some(kindOf) && near(b)] });
    for (const row of rows) roads.add(local(wkb(row.geometry), roads.lat0, roads.lon0).lines, row.road_flags);
  };
  let next = sources.plan('segment', boxes[0]);
  for (let k = 0; k < boxes.length; k++) {
    const plan = await next;
    if (k + 1 < boxes.length) (next = sources.plan('segment', boxes[k + 1])).catch(() => {});
    const todo = [];
    for (const f of fromPlan(plan, sources.bytes)) {
      for (let g = 0; g < f.rowGroups.length; g++) {
        const id = `${f.path}:${f.rowGroups[g].columns[0].start}`;
        if (!seen.has(id)) { seen.add(id); todo.push([f, g]); }
      }
    }
    await many(todo, AT_ONCE, ([f, g]) => read(f, g));
  }
  return roads.marks;
}

const kindOf = f => (f.values?.includes('is_bridge') ? BRIDGE : f.values?.includes('is_tunnel') ? TUNNEL : 0);

// The points of route that roads run along where flagged: add(lines, flags)
// with a road's lines in metres from (lat0, lon0) (geom.js's local) and its
// road_flags, each over its stretch (between, fractions of its length) or
// all of it; marks has BRIDGE or TUNNEL at each such point, a bridge before
// a tunnel.
export function onRoads(route) {
  const N = route.lat.length, lat0 = route.lat[0], lon0 = route.lon[0], kx = M * Math.cos(lat0 * RAD), CELL = 50;
  const xs = new Float64Array(N), ys = new Float64Array(N), cells = new Map(), marks = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    xs[i] = (route.lon[i] - lon0) * kx;
    ys[i] = (route.lat[i] - lat0) * M;
    const k = Math.floor(xs[i] / CELL) * 1e6 + Math.floor(ys[i] / CELL);
    (cells.get(k) ?? cells.set(k, []).get(k)).push(i);
  }
  // The points within NEAR of a stretch that runs their way.
  const mark = (l, kind) => {
    for (let k = 0; k + 3 < l.length; k += 2) {
      const ax = l[k], ay = l[k + 1], bx = l[k + 2], by = l[k + 3], ex = bx - ax, ey = by - ay, el = Math.hypot(ex, ey);
      if (el < 1e-3) continue;
      for (let i0 = Math.floor((Math.min(ax, bx) - NEAR) / CELL); i0 <= Math.floor((Math.max(ax, bx) + NEAR) / CELL); i0++) {
        for (let j0 = Math.floor((Math.min(ay, by) - NEAR) / CELL); j0 <= Math.floor((Math.max(ay, by) + NEAR) / CELL); j0++) {
          for (const i of cells.get(i0 * 1e6 + j0) ?? []) {
            if (segDist2(xs[i], ys[i], ax, ay, bx, by) > NEAR * NEAR) continue;
            const p = Math.max(0, i - 1), q = Math.min(N - 1, i + 1), rx = xs[q] - xs[p], ry = ys[q] - ys[p], rl = Math.hypot(rx, ry);
            if (rl > 0 && Math.abs(rx * ex + ry * ey) >= PARALLEL * rl * el && (kind === BRIDGE || !marks[i])) marks[i] = kind;
          }
        }
      }
    }
  };
  return {
    lat0, lon0, marks,
    add(lines, flags) {
      for (const l of lines) {
        const L = length(l);
        for (const f of flags ?? []) {
          const kind = kindOf(f), [a, b] = f.between?.length === 2 ? f.between : [0, 1];
          if (kind && b > a) mark(substring(l, a * L, b * L), kind);
        }
      }
    },
  };
}

// Straight from the point before a bridge to the point after it, with a
// gentle rise over a long one; through a tunnel straight. This is
// routes/route.py's rule for the app's own routes.
export function straighten(route, ele, marks) {
  const N = ele.length, d = new Float64Array(N), out = Float64Array.from(ele);
  for (let i = 1; i < N; i++) d[i] = d[i - 1] + meters(route.lat[i - 1], route.lon[i - 1], route.lat[i], route.lon[i]);
  for (let i = 0; i < N;) {
    const kind = marks[i];
    let j = i + 1;
    while (j < N && marks[j] === kind) j++;
    const a = Math.max(0, i - 1), b = Math.min(N - 1, j), span = d[b] - d[a], ea = out[a], eb = out[b];
    if (kind && span > 0) {
      const rise = kind === BRIDGE ? Math.min(6, span * 0.008) : 0;
      for (let k = a; k <= b; k++) {
        const t = (d[k] - d[a]) / span;
        out[k] = tenth(ea + (eb - ea) * t + rise * Math.sin(Math.PI * t));
      }
    }
    i = j;
  }
  return out;
}

// fn of each of list, n at once.
async function many(list, n, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (next < list.length) await fn(list[next++]);
  }));
}
