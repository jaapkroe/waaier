// Of a route's world (bake.mjs's), what the drawn road needs of it, small:
// `around` in web/roads/<id>.json, which routes.mjs writes and
// web/js/engine/around.js opens; docs/world3d.md, "The drawn road". In
// metres east and north of the route's first point.
import { CELL, FARS, FLAT, FURTHER, LAND, NEAR, NEARS, OWN, REACH, ROUND, STEP, V, key, runs, small } from '../web/js/engine/around.js';
import { chance } from '../web/js/engine/herds.js';
import { region } from '../web/js/engine/looks.js';
import { isTrail, placer, steady, surfaces } from '../web/js/engine/scenery.js';

// The classes of land by the numbers a world has them (scenery.js), in LAND's letters.
const LETTERS = 'gambhsrtwwnqopkukkv';
const hyp = Math.hypot;

const OWNS = { cycleway: 'p', footway: 'p', path: 'p', bridleway: 'p', pedestrian: 'p', steps: 'p', track: 't', service: 's', residential: 's', living_street: 's',
  unclassified: 's', tertiary: 'r', secondary: 'r', primary: 'b', trunk: 'b' };
// The roads beside it that are drawn, how wide, and out to how far.
const SIDES = { primary: ['r', 7, 200], trunk: ['r', 7, 200], motorway: ['r', 9, 220], secondary: ['r', 6, 200], tertiary: ['r', 6, 180], residential: ['r', 5, 150],
  living_street: ['r', 5, 150], unclassified: ['r', 5, 180], service: ['r', 3.5, 60], track: ['t', 3, 100], cycleway: ['p', 3, 100] };
const STREAMS = { river: 8, canal: 7, stream: 3, ditch: 2, drain: 2.5 };
const CHURCH = /^(church|cathedral|chapel|monastery)$/, FARM = /farm|barn|stable|cowshed/;
const TOWERS = { wind_turbine: 1500, lighthouse: 1500, communication_tower: 500, water_tower: 500, windmill: 1500 };

// The points of the route's road, every 5 m, by cells of 50 m.
function roadPoints(place, total) {
  const S = 50, cells = new Map(), P = [];
  for (let d = 0; d < total + 5; d += 5) {
    const p = { ...place(Math.min(total - 1e-6, d)), d: Math.min(total, d) }, k = key(Math.floor(p.x / S), Math.floor(p.y / S));
    P.push(p);
    (cells.get(k) || cells.set(k, []).get(k)).push(p);
  }
  // Each of them within r m: f(how far, the point).
  const each = (x, y, r, f) => {
    const i0 = Math.floor((x - r) / S), i1 = Math.floor((x + r) / S), j0 = Math.floor((y - r) / S), j1 = Math.floor((y + r) / S);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const p of cells.get(key(i, j)) || []) { const d = hyp(p.x - x, p.y - y); if (d <= r) f(d, p); }
  };
  return { P, each, off: (x, y, r) => { let m = Infinity; each(x, y, r, d => { m = Math.min(m, d); }); return m; } };
}

// The ground at (x, y), own m high by itself: as high as the road by it, of
// two legs of a hairpin the lower, and away from it as steep as a bank at most.
function held(road, x, y, own) {
  let up = Infinity, lo = -Infinity;
  road.each(x, y, 60, (d, p) => { const e = Math.max(0, d - FLAT); up = Math.min(up, p.z - 0.3 + e * 0.7); lo = Math.max(lo, p.z - 0.3 - e * 0.8); });
  return Math.min(up, Math.max(lo, own));
}

// The corners' heights Z made lower where the ground between them stood over
// the road: between corners 20 m apart it does on a bank, or in a bend.
function under(P, Z) {
  for (let turn = 0; turn < 3; turn++) for (const p of P) for (const o of [-3, 0, 3]) {
    const x = (p.x + Math.cos(p.dir) * o) / CELL, y = (p.y - Math.sin(p.dir) * o) / CELL, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    const at = [[key(i, j), (1 - u) * (1 - v)], [key(i + 1, j), u * (1 - v)], [key(i, j + 1), (1 - u) * v], [key(i + 1, j + 1), u * v]];
    let z = 0, all = 0;
    for (const [k, w] of at) { z += (Z.get(k) ?? p.z) * w; all += w * w; }
    const over = z - (p.z - 0.25);
    if (over > 0) for (const [k, w] of at) if (Z.has(k)) Z.set(k, Z.get(k) - (over * w) / all);
  }
}

// Fewer points for a line, none more than tol m off it (Douglas-Peucker).
function simpler(pts, tol) {
  const keep = new Uint8Array(pts.length), stack = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  while (stack.length) {
    const [i, j] = stack.pop(), dx = pts[j][0] - pts[i][0], dy = pts[j][1] - pts[i][1], l = hyp(dx, dy) || 1;
    let most = tol, at = -1;
    for (let k = i + 1; k < j; k++) { const e = Math.abs((pts[k][0] - pts[i][0]) * dy - (pts[k][1] - pts[i][1]) * dx) / l; if (e > most) { most = e; at = k; } }
    if (at > 0) { keep[at] = 1; stack.push([i, at], [at, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}

// The stretches of lines [head, r, points] within r m of the route's road, not on it.
function cut(lines, road, half) {
  const out = [];
  for (const [head, r, pts] of lines) {
    let run = [];
    const end = () => {
      const s = run.length > 2 ? simpler(run, 2.5).map(p => p.map(Math.round)) : [];
      let L = 0;
      for (let i = 1; i < s.length; i++) L += hyp(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
      if (L > 25) out.push([...head, ...s[0], ...s.slice(1).flatMap((p, i) => [p[0] - s[i][0], p[1] - s[i][1]])].join());
      run = [];
    };
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], n = Math.max(1, Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / 8));
      for (let t = i > 1 ? 1 : 0; t <= n; t++) {
        const p = [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n], d = road.off(p[0], p[1], r);
        if (d > half + 0.8 && d < r) run.push(p); else end();
      }
    }
    end();
  }
  return out;
}

// Of world (decode()'s, scenery.js) what the drawn road needs round route.
export function around(world, route) {
  const place = placer(route, world.lat0, world.lon0), road = roadPoints(place, route.total), { P } = road;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const I0 = Math.floor((x0 - REACH) / CELL), I1 = Math.ceil((x1 + REACH) / CELL), J0 = Math.floor((y0 - REACH) / CELL), J1 = Math.ceil((y1 + REACH) / CELL), w = I1 - I0 + 1;
  // The land: of each square within reach what most of it is.
  const cls = [], K = new Map();
  for (let j = J1; j >= J0; j--) {
    let row = '';
    for (let i = I0; i <= I1; i++) {
      let ch = '.';
      if (road.off((i + 0.5) * CELL, (j + 0.5) * CELL, REACH) < REACH) {
        const n = {};
        for (let q = 0; q < 16; q++) { const c = LETTERS[Math.max(0, world.cls.nearest((i + ((q & 3) + 0.5) / 4) * CELL, (j + ((q >> 2) + 0.5) / 4) * CELL))] || 'g'; n[c] = (n[c] || 0) + 1; }
        ch = Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
        K.set(key(i, j), ch);
      }
      row += ch;
    }
    cls.push(row.replace(/\.+$/, '').replace(/(.)\1+/g, m => m[0] + m.length));
  }
  // The heights at their corners, each the step from the one left of it.
  // Water lies as low as it does near by, whatever the road does over it.
  const Z = new Map();
  for (let j = J0; j <= J1 + 1; j++) for (let i = I0; i <= I1 + 1; i++) {
    const by = [K.get(key(i, j)), K.get(key(i - 1, j)), K.get(key(i, j - 1)), K.get(key(i - 1, j - 1))], x = i * CELL, y = j * CELL;
    if (!by.some(Boolean)) continue;
    let z = world.near.at(x, y);
    if (by.includes('w')) {
      for (let a = -30; a <= 30; a += 15) for (let b = -30; b <= 30; b += 15) z = Math.min(z, world.near.at(x + a, y + b));
      road.each(x, y, 45, (d, p) => { z = Math.min(z, p.z - 1); });
    } else z = held(road, x, y, z);
    Z.set(key(i, j), z);
  }
  under(P, Z);
  const ele = [];
  for (let j = J1 + 1; j >= J0; j--) {
    let s = '', was = null;
    for (let i = I0; i <= I1 + 1; i++) {
      const z = Z.get(key(i, j));
      if (z === undefined) { was = null; continue; }
      const q = Math.floor(z / STEP + 0.2);
      s += was === null ? `(${q})` : small(q - was);
      was = q;
    }
    ele.push(runs(s));
  }
  // Our own road's class, where it changes.
  const own = [], loose = surfaces(world, route).filter(([, , k]) => k === 'dirt' || k === 'unpaved');
  steady(world.own?.length === route.n ? world.own : Array(route.n).fill([''])).forEach(([k], i) => {
    const d = i * route.step, o = isTrail(k) && loose.some(([a, b]) => d >= a && d < b) ? 'e' : OWNS[k] || (region(world.style).hill ? 'r' : 'p');
    if (own.at(-1)?.[1] !== o) own.push([Math.round(i * route.step), o]);
  });
  const half = Math.max(...own.map(o => OWN[o[1]].half));
  const W = roads => roads.flatMap(([k, , pts]) => (SIDES[k] ? [[[SIDES[k][0], SIDES[k][1]], SIDES[k][2], pts]] : []));
  const out = {
    v: V, id: world.id, n: route.n, style: world.style, land: world.land, by: world.by, x: I0, y: J1, w, cls, ele, own,
    houses: housesOf(world, road, half),
    roads: cut(W(world.roads), road, half),
    streams: cut((world.streams || []).filter(s => STREAMS[s[0]]).map(([k, pts]) => [[STREAMS[k]], 120, pts]), road, half),
    rails: cut((world.rails || []).filter(([k]) => /gauge|rail/.test(k)).map(([, pts]) => [[1], 200, pts]), road, half),
    trees: steps((world.trees || []).filter(([x, y]) => { const d = road.off(x, y, 35); return d > half + 2.5 && d < 35; }), P),
    towers: (world.points || []).filter(([k, x, y]) => TOWERS[k] && road.off(x, y, TOWERS[k]) < TOWERS[k]).map(([k, x, y, h]) => [k, Math.round(x), Math.round(y), Math.round(h || 0)]),
    signs: townSigns(world, road, K),
    ...skyline(world, place, route.total),
  };
  return out;
}

// Points as steps from one to the next, in the order the road passes them.
function steps(list, P, more = () => []) {
  const at = list.map(o => { let best = Infinity, d = 0; for (let k = 0; k < P.length; k += 8) { const e = hyp(P[k].x - o[0], P[k].y - o[1]); if (e < best) { best = e; d = k; } } return [d, o]; })
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  let x = 0, y = 0;
  for (const [, o] of at) {
    const [X, Y] = [Math.round(o[0]), Math.round(o[1])];
    out.push(X - x, Y - y, ...more(o));
    x = X; y = Y;
  }
  return out;
}

// The houses by the road: all of the first row, the others only where they
// stand out, and in a city no more than stand beside a road. None reaches
// nearer than CLEAR m to ours: a big one is drawn smaller. [x, y, length,
// width, the way it lies (10° a step), height, kind], one after the other.
const CLEAR = 3, SIDE = 34; // m; houses at most to 100 m of road
function housesOf(world, road, half) {
  const list = [], room = new Map();
  for (const h of world.houses) {
    const [x, y, l0, w0, turn, high] = h, use = h[8]?.use || '', church = CHURCH.test(h[7]) || use === 'church', size = l0 * w0;
    const reach = church ? 300 : 200, d = road.off(x, y, reach);
    if (d > reach || !(d < 45 || church || size > 500 || (d < 110 && size > 60 && chance(Math.round(x), Math.round(y)) < 0.35)) || size < 14) continue;
    const kind = church ? 3 : FARM.test(h[7]) ? 1 : h[6] === 'flat' || size > 450 || /apartments|industrial|warehouse|office|hospital|school|university|retail|commercial/.test(h[7]) ? 2 : 0;
    // As much smaller as it has to be to leave our road free.
    let l = l0, w = w0, k = 0;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    road.each(x, y, hyp(l, w) / 2 + half + CLEAR, (_, p) => {
      const u = Math.abs((p.x - x) * c + (p.y - y) * s) - half - CLEAR, v = Math.abs((p.y - y) * c - (p.x - x) * s) - half - CLEAR;
      if (u < l / 2 && v < w / 2) { if (u / l > v / w) l = 2 * u; else w = 2 * v; }
    });
    if (l < 4 || w < 3.5) continue;
    road.each(x, y, Math.max(45, d + 1), (e, p) => { if (e <= d + 0.01) k = p.d; });
    list.push({ d, k: Math.floor(k / 100), o: [x, y, l, w, turn, high, kind] });
  }
  list.sort((a, b) => (b.o[6] === 3) - (a.o[6] === 3) || a.d - b.d);
  const kept = list.filter(h => { const n = room.get(h.k) || 0; room.set(h.k, n + 1); return n < SIDE; }).map(h => h.o);
  const tens = a => ((Math.round((a * 18) / Math.PI) % 18) + 18) % 18;
  return steps(kept, road.P, o => [Math.round(o[2]), Math.round(o[3]), tens(o[4]), Math.round(Math.max(3, o[5])), o[6]]);
}

// Where the road comes into a town or village, and its name: [[d, name], ...].
// As the 3D world does: built-up on both sides for 60 m, after 400 m outside.
function townSigns(world, { P }, K) {
  const towns = (world.towns || []).filter(t => t[3] === 'locality' && t[2]), out = [];
  if (!towns.length) return out;
  const built = (x, y) => 'tp'.includes(K.get(key(Math.floor(x / CELL), Math.floor(y / CELL))) || '-');
  let outside = 400, inside = 0, last = null;
  for (let n = 0; n < P.length; n += 4) {
    const { x, y, d } = P[n];
    if ([[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]].filter(([a, b]) => built(x + a, y + b)).length < 3) { outside += 20; inside = 0; continue; }
    inside += 20;
    if (inside < 60) continue;
    if (outside >= 400 && d > 150) {
      const [far, t] = towns.map(o => [hyp(o[0] - x, o[1] - y), o[2]]).sort((a, b) => a[0] - b[0])[0];
      if (far < 3000 && !(last?.[1] === t && d - last[0] < 2500)) { last = [d - 60, t]; out.push(last); }
    }
    outside = 0;
  }
  return out;
}

// The skyline at each station: for each direction two letters, how far (NEARS,
// FURTHER) and how high (in steps of 2 m near, 10 m far) the land stands that
// stands out most; and from where to where there is water there (a '.': there is
// none; 'z': to the horizon; a capital: FURTHER) and how high it lies.
function skyline(world, place, total) {
  const grids = [world.near, world.far, world.view].filter(Boolean), at = (x, y) => { for (const g of grids) if (g.inside(x, y)) return g.at(x, y); return null; };
  const look = (d, of, n, unit) => {
    const p = place(Math.min(total - 1e-6, d));
    let far = '', high = '', was = 0;
    for (let a = 0; a < ROUND; a++) {
      const t = (a * 2 * Math.PI) / ROUND;
      let best = -Infinity, q = 0, z = p.z;
      for (let k = 0; k < n; k++) for (const f of [0, 0.5]) {
        const r = of(k + f), h = at(p.x + Math.sin(t) * r, p.y + Math.cos(t) * r);
        if (h === null) continue;
        const e = (h - (r * r) / 1.464e7 - p.z - 2.4) / r;
        if (e > best) { best = e; q = k; z = h; }
      }
      const s = Math.round(z / unit);
      far += String.fromCharCode(97 + q);
      high += small(s - was);
      was = s;
    }
    return [far, high];
  };
  const wet = d => {
    const p = place(Math.min(total - 1e-6, d));
    let from = '', far = '', high = '', was = 0;
    for (let a = 0; a < ROUND; a++) {
      const t = (a * 2 * Math.PI) / ROUND, spot = (r, turn = 0) => [p.x + Math.sin(t + turn) * r, p.y + Math.cos(t + turn) * r];
      const cls = (r, turn) => { const c = world.cls.nearest(...spot(r, turn)); return c < 0 ? '' : LETTERS[c]; };
      // How steep the land before it goes up: water lower than that is not seen.
      let last = '.', first = '.', s = was, up = -Infinity;
      const seen = (r, h) => { const e = (h - (r * r) / 1.464e7 - p.z - 2.4) / r, on = e >= up - 0.001; up = Math.max(up, e); return on; };
      let k = 0;
      for (let on = false; k < 22; k++) {
        const r = NEARS(k), c = cls(r), h = world.near.at(...spot(r));
        if (c !== 'w') {
          if (on || !c || k >= 18) break; // land first, as below a cliff
          seen(r, h);
          continue;
        }
        on = true;
        if (!seen(r, h)) continue;
        last = String.fromCharCode(97 + k);
        if (first === '.') first = last;
        s = Math.round(h / 2);
      }
      // Half a kilometre wide where the land's classes end, it goes on as far as the heights are as its own.
      const r = NEARS(k - 1);
      if (last !== '.' && (k === 22 || !cls(NEARS(k))) && cls(r, -250 / r) === 'w' && cls(r, 250 / r) === 'w') {
        last = 'z';
        for (let n = 0; n < 14; n++) {
          const h = at(...spot(FURTHER(n)));
          if (h === null) break;
          if (Math.abs(h - s * 2) < 2.5) continue;
          last = String.fromCharCode(65 + n);
          break;
        }
      }
      from += first;
      far += last;
      high += small(s - was);
      was = s;
    }
    const few = v => v.replace(/(.)\1{2,}/g, m => m[0] + m.length);
    return /[a-z]/i.test(far) ? [few(from), few(far), runs(high)] : 0;
  };
  const list = (every, f) => Array.from({ length: Math.floor(total / every) + 1 }, (_, k) => f(k * every));
  return { near: list(NEAR, d => look(d, NEARS, 22, 2)), far: list(FARS, d => look(d, FURTHER, 23, 10)), sea: list(NEAR, wet) };
}
