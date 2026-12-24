// The other roads of the map in the 3D world (scenery.js): where they run and
// meet, and their surface.
import { kerbs, mainOf, rankOf, wayOut } from '../junction.js';
import { band, covers, cutShort, outside, pave, shape } from '../paving.js';
import { FRONTS } from '../things.js';
import { sideOf } from './classes.js';
import { GROUND, MAT, PAINT_MAT, PAVED } from './land.js';
import { LINES, MIN_PIECE, MOUTH, RAIL_DECK, ROAD_STEP, TILE } from './levels.js';
import { cellKey, hex, smooth, spot } from './maths.js';
import { LEVEL } from './mesh.js';
import { deckAt, runOf } from './over.js';
import { PAVEMENT } from './sides.js';

const WALKED = /footway|path|bridleway|steps|track|pedestrian/, FOOT = /^(footway|sidewalk|path)$/;
const STRIP = 0.7; // m of grass between a pavement and a footway, at least

// The map's other roads, where they are not ours.
export function planSides(W) {
  const { world, overs, DET, S, near, land, cls, road, nearRoad, inTown, kerbed, footway, wet, deck, byDeck, tips, G, waterAt, lineBy, lost, far2, past } = W;
  // Its roads and paths as points, 2 m apart near ours and 6 m elsewhere,
  // the map's own among them (corner): which way, and where they run. Where
  // one runs along ours (its middle on ours, the same way: the same road) it
  // is ours there and not drawn. Not on the water but on a bridge. Its runs:
  // from a point drawn to the last before one not.
  // How our road ranks where the map has it, as the map's road it runs along
  // (the route's own class is not known where it rides part of one).
  const alongRank = new Uint8Array(road.length);
  // Where ours is a bridge of the map's (over a road, a railway): no road
  // under it meets it.
  const raised = new Uint8Array(road.length);
  const sides = [];
  // How high the map's bridges lie that do not go over ours, as over.js's runs, and whether each point is on our deck: as that
  // where they are on it, and from there, or from the land they end on, straight on to the next. An end where only bridges meet
  // lies between those; one where nothing does on the land or just over the water (a jetty), but as high as its other end if that
  // is on our deck. `ends` has each, with the lines to it.
  const close = (world.roads || []).filter(([, , pts]) => pts.some(([x, y]) => far2(x, y) <= DET.roads));
  const bridges = new Map(), ends = new Map(), tied = new Map(), landed = new Set();
  // Down to the land at our deck's ends (bridges.js's tipAt): 1 there, 0 from 10 m on.
  const nearTip = n => Math.max(0, ...tips.map(t => 1 - Math.abs(n - t.n) / 4));
  for (const r of world.roads || []) if (r[3] !== 1) for (const p of r[2]) landed.add(spot(p));
  for (const r of close) if (r[3] === 1 && !overs.has(r)) {
    const run = runOf(r[2], () => NaN), last = run.length - 1;
    run.forEach((p, i) => {
      const a = run[Math.max(0, i - 1)], b = run[Math.min(last, i + 1)], { n, d } = nearRoad(p[0], p[1], 30), o = road[n];
      const along = o && Math.abs((b[0] - a[0]) * o.sa + (b[1] - a[1]) * o.ca) >= 0.7 * Math.hypot(b[0] - a[0], b[1] - a[1]);
      // On our deck along with us; or on our asphalt where that is no deck, as the map has some bridges that begin on our road.
      if (!(deck[n] === 1 ? along && byDeck(p[0], p[1]) : o && !deck[n] && d < o.q.w / 2)) return;
      // As high as ours is just there, between two samples.
      const on = road[n + 1] || road[n - 1], m = (p[0] - o.x) * o.sa + (p[1] - o.y) * o.ca;
      p[2] = o.z + ((on.z - o.z) * m) / (on.d - o.d) - 0.05 - 0.12 * nearTip(n);
      p[5] = true;
      if (p[4]) tied.set(spot(p), p[2]);
    });
    bridges.set(r, run);
    for (const p of [run[0], run[last]]) { const at = spot(p); (ends.get(at) || ends.set(at, []).get(at)).push([run, p]); }
  }
  const known = p => p[2] === p[2];
  // As high as the road lies that goes on there (laid.js), else as the land.
  const endAt = ([x, y]) => { const line = lineBy(x, y, Infinity); return line?.[0] > 0.9 ? line[1] : G.at(x, y); };
  for (const [at, list] of ends) {
    const [run, p] = list[0];
    if (tied.has(at) || (!landed.has(at) && (list.length > 1 || run[0][5] || run.at(-1)[5]))) continue;
    tied.set(at, endAt(p) + (!landed.has(at) && wet(cls.nearest(p[0], p[1])) ? 0.6 : 0));
  }
  const high = new Map([...ends].map(([at, list]) => [at, tied.get(at) ?? endAt(list[0][1])]));
  for (let t = 0; t < 40; t++) for (const [at, list] of ends) if (!tied.has(at)) {
    let sum = 0, all = 0;
    for (const [run, p] of list) {
      const out = p === run[0] ? run : [...run].reverse(), q = out.find(known) || out.at(-1), w = 1 / Math.max(1, Math.abs(q[3] - p[3]));
      sum += w * (known(q) ? q[2] : high.get(spot(q)));
      all += w;
    }
    high.set(at, sum / all);
  }
  for (const run of bridges.values()) {
    for (const p of [run[0], run.at(-1)]) if (!known(p)) p[2] = high.get(spot(p));
    for (let a = 0, b = 1; b < run.length; b++) if (known(run[b])) {
      for (let i = a + 1; i < b; i++) run[i][2] = run[a][2] + ((run[b][2] - run[a][2]) * (run[i][3] - run[a][3])) / (run[b][3] - run[a][3]);
      a = b;
    }
  }
  // Such a road in parts, each with how high it lies: where the land comes up to it for a while (a ramp, a dike) it is a road on the land.
  const onLand = (x, y) => G.at(x, y), LANDED = 10; // m
  const partsOf = r => {
    if (r[3] !== 1) return [[r[2], r[3], onLand]];
    const line = bridges.get(r), zOf = deckAt({ run: line }), n = line.length, parts = [], up = line.map(([x, y, z, , , ours]) => {
      const hit = nearRoad(x, y, 30), o = road[hit.n];
      return ours || !near.inside(x, y) || wet(cls.nearest(x, y)) || !!(o && hit.d < o.q.w / 2) || z - G.at(x, y) >= 1;
    });
    // From where it stands clear on to where the land is as high as it: no step there.
    const clear = i => line[i][2] - G.at(line[i][0], line[i][1]) > 0.1;
    for (let i = 1; i < n; i++) up[i] ||= up[i - 1] && clear(i);
    for (let i = n - 2; i >= 0; i--) up[i] ||= up[i + 1] && clear(i);
    const last = i => { while (i + 1 < n && up[i + 1] === up[i]) i++; return i; };
    for (let i = 0, j; i < n; i = j + 1) { j = last(i); if (!up[i] && i > 0 && j < n - 1 && line[j][3] - line[i][3] < LANDED) up.fill(true, i, j + 1); }
    for (let i = 0, j; i < n; i = j + 1) {
      j = last(i);
      // On the land it goes on to where the deck begins.
      const own = up[i], a = own ? i : Math.max(0, i - 1), b = own ? j : Math.min(n - 1, j + 1);
      const part = line.slice(a, b + 1).filter((p, t) => p[4] || t === 0 || t === b - a).map(([x, y]) => [x, y]);
      if (b > a) parts.push([part, own ? 1 : 0, own ? zOf : onLand]);
    }
    return parts;
  };
  const parts = close.flatMap(r => (overs.has(r) ? [[r, r[2], 1, deckAt(overs.get(r))]] : partsOf(r).map(p => [r, ...p])));
  // A path beside a stretch of ours that says how it looks (stretches.js's path): of asphalt, so wide that one rides there.
  const said = road.some(p => p.has.path), ownPath = pts => pts.map(([x, y]) => road[nearRoad(x, y, 20).n]?.has.path).find(Boolean);
  for (const [[k, surf], pts, bridge, zOf] of parts) {
    const q = sideOf([k, surf], S), own = said && (k === 'path' || k === 'cycleway') && ownPath(pts);
    if (own) Object.assign(q, { w: Math.max(2.4, q.w), colour: own, mat: 'asphalt' });
    const hw = q.w / 2;
    const P = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      if (l < 0.05) continue;
      const m = Math.max(1, Math.ceil(l / (Math.min(far2(x0, y0), far2(x1, y1)) < 40 ? 2 : 6)));
      for (let s2 = 0; s2 < m; s2++) P.push({ x: x0 + ((x1 - x0) * s2) / m, y: y0 + ((y1 - y0) * s2) / m, corner: s2 === 0 });
    }
    if (!P.length) continue;
    P.push({ x: pts.at(-1)[0], y: pts.at(-1)[1], corner: true });
    const n = P.length;
    for (let i = 0; i < n; i++) {
      const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      // The mitre (of a bridge's band): wider by 1/cos of half the turn at a corner of the map's line.
      let k2 = 1;
      if (p.corner && i > 0 && i < n - 1) {
        const ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y, lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
        k2 = 1 / Math.max(0.5, Math.sqrt((1 + (ux * vx + uy * vy) / (lu * lv)) / 2));
      }
      p.s = i ? P[i - 1].s + Math.hypot(p.x - P[i - 1].x, p.y - P[i - 1].y) : 0;
      p.rx = dy * k2; p.ry = -dx * k2;
      // Out in the water there is none that is no bridge, but a road on its quay, or up to its bridge (laid.js).
      p.off = !near.inside(p.x, p.y) || (bridge !== 1 && wet(cls.nearest(p.x, p.y)) && (WALKED.test(k) || G.at(p.x, p.y) < (waterAt(p.x, p.y) ?? -Infinity) + 0.2));
      // Nobody walks up a wall: a path the map has over one ends below it, and goes on above (laid.js).
      if (bridge !== 1 && WALKED.test(k) && lost(p.x, p.y)) p.off = true;
      p.under = p.along = false;
      p.z = zOf(p.x, p.y);
      if (far2(p.x, p.y) < 30) {
        const hit = nearRoad(p.x, p.y, 25);
        if (hit.n >= 0 && !past(hit.n, p.x, p.y)) {
          const o = road[hit.n], along = Math.abs(dx * Math.sin(o.dir) + dy * Math.cos(o.dir)) > 0.85;
          // Its middle on ours: under it (a junction), or ours itself.
          if (hit.d < o.q.w / 2 - 0.2) {
            p.under = true;
            if (along) { p.off = p.along = true; alongRank[hit.n] = Math.max(alongRank[hit.n], rankOf(k)); if (bridge === 1) raised[hit.n] = 1; }
            // A little bridge level across ours lies under it.
            else if (bridge === 1 && Math.abs(p.z - o.z) < 1) p.off = true;
          }
          // A footway right beside ours is its pavement, and not drawn as well; one further off, past a strip of grass, is its own.
          const aside = (p.x - o.x) * o.ca - (p.y - o.y) * o.sa, e = aside > 0 ? 1 : 0;
          const walk = FOOT.test(k) && bridge !== 1 && !own && (inTown[hit.n] || k !== 'path') && !deck[hit.n] && kerbed(hit.n, e);
          if (along && walk && Math.abs(aside) < o.q.w / 2 + PAVEMENT + hw + STRIP) {
            p.off = p.along = true;
            footway[e].fill(1, Math.max(0, hit.n - 1), hit.n + 2);
          }
        }
      }
    }
    sides.push({ k, surf, q, hw, bridge, pts, P, zOf, runs: [] });
  }
  // Ours where it rides part of a road, or the map has it a few metres
  // apart (the ring of a roundabout the route cuts inside): a road of the
  // class ours has there (the route's own, else of what runs along it), the
  // same way, over ours.
  const rankAt = n => {
    if (road[n].k) return rankOf(road[n].k);
    let v = 1;
    for (let t = Math.max(0, n - 4); t <= Math.min(road.length - 1, n + 4); t++) v = Math.max(v, alongRank[t]);
    return v;
  };
  for (const { k, hw, bridge, P } of sides) {
    if (bridge === 1) continue;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      if (p.off || far2(p.x, p.y) > 12) continue;
      const hit = nearRoad(p.x, p.y, 15), o = road[hit.n];
      if (hit.n < 0 || past(hit.n, p.x, p.y) || hit.d > o.q.w / 2 + hw - 0.1 || rankOf(k) !== rankAt(hit.n)) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx * Math.sin(o.dir) + dy * Math.cos(o.dir)) > 0.85 * (Math.hypot(dx, dy) || 1)) p.off = p.under = p.along = true;
    }
  }
  // Its runs. One under 20 m from a stretch of ours to another, or to its
  // road's end within 10 m of ours (the corner of the map's that ours cuts
  // where it turns; not where a bridge begins), is ours too; and one on a bridge less than 4 m from ours all along, and the
  // stairs down from our deck with the few metres of path to them. One that crosses ours where ours is no
  // bridge meets it: a crossing, its two halves two arms (not drawn over ours).
  // Where it is on a deck (or on a little bridge of the map's, just before it and after it): there the others go on under it. At
  // the end of a deck they meet it.
  const by = (n, is) => { for (let t = Math.max(0, n - 4); t <= Math.min(road.length - 1, n + 4); t++) if (is(t)) return true; return false; };
  const decked = n => deck[n] === 1 || by(n, t => deck[t] === 2), atTip = (n, by) => tips.some(t => Math.abs(t.n - n) <= by);
  const aloft = n => (deck[n] === 1 && !atTip(n, 1)) || by(n, t => deck[t] === 2 || (raised[t] && !deck[t]));
  for (const r of sides) {
    const { P } = r, n = P.length, near10 = p => { const h = nearRoad(p.x, p.y, 15); return h.n >= 0 && h.d < 10 && !ends.has(spot([p.x, p.y])); };
    if (r.bridge !== 1) for (let i = 1; i < n - 1; i++) {
      if (!P[i].under || P[i].off || P[i - 1].under || P[i - 1].off) continue;
      let j = i;
      while (j + 1 < n && P[j + 1].under && !P[j + 1].off) j++;
      const mid = P[(i + j) >> 1], hit = nearRoad(mid.x, mid.y, 15);
      // Nor has it room under the end of a deck where the land lies as high as that.
      const room = hit.n < 0 || !atTip(hit.n, 8) || land.at(mid.x, mid.y) < road[hit.n].z - 1;
      if (j + 1 < n && !P[j + 1].off && hit.n >= 0 && !(aloft(hit.n) && room)) for (let t = i; t <= j; t++) P[t].off = P[t].cross = true;
      i = j;
    }
    for (let i = 0; i < n;) {
      if (P[i].off) { i++; continue; }
      let j = i;
      while (j + 1 < n && !P[j + 1].off) j++;
      const a = i > 0 && P[i - 1].along, b = j + 1 < n && P[j + 1].along;
      const short = P[j].s - P[i].s < 20, close = () => P.slice(i, j + 1).every(p => nearRoad(p.x, p.y, 15).d < 4);
      const down = () => (r.k === 'steps' || (short && FOOT.test(r.k) && (P[i - 1]?.off || P[j + 1]?.off))) && P.slice(i, j + 1).every(p => byDeck(p.x, p.y));
      if ((short && ((a && b) || (a && j === n - 1 && near10(P[j])) || (b && i === 0 && near10(P[i])))) || (r.bridge === 1 && (close() || down()))) {
        for (let t = i; t <= j; t++) P[t].off = P[t].along = true;
      } else if (j > i) r.runs.push({ i, j });
      i = j + 1;
    }
  }
  Object.assign(W, { sides, rankAt, aloft, decked, atTip, bridgeEnds: ends });
}

// Those as ways, and the junctions where they meet each other and ours.
export function joinWays(W) {
  const { route, road, place, around, nearRoad, onRoad, deck, sides, rankAt, aloft, decked, atTip, bridgeEnds, ring, overs, G, cls, wet } = W;
  // Each run a way (paving.js): its line widened to its width, square
  // across where the run was cut off (the water, the edge of the world),
  // round where its road ends. One that comes onto ours (its end on ours,
  // where it leaves ours, or across it) goes on to ours' middle, where it
  // meets ours in a junction: those within 6 m along ours in one. Two ways
  // of the same road end to end are one; where more meet, or one ends on
  // another, a junction too. In each the kerbs between its arms
  // (junction.js).
  const kerbOf = k => (/cycleway|footway|path|bridleway|steps|pedestrian|sidewalk/.test(k) ? 1.5 : k === 'track' || k === 'service' ? 2.5 : rankOf(k) >= 4 ? 6 : 4);
  // Of our road: where another road leaves its side (mouth, each side: 0
  // left, 1 right), and where it gives way (bare: no lines on it there).
  const mouth = [new Uint8Array(road.length), new Uint8Array(road.length)], bare = new Uint8Array(road.length);
  const mark = (flags, d0, a, b) => { for (let k = Math.max(0, Math.ceil((d0 + a) / ROAD_STEP)); k < road.length && road[k].d <= d0 + b; k++) flags[k] = 1; };
  const on = dd => (route.loop ? dd : Math.min(route.total - 1e-6, Math.max(0, dd)));
  // A run's point s m along it.
  const pointAt = (P, i, j, s) => {
    let t = i;
    while (t + 1 < j && P[t + 1].s < s) t++;
    const A = P[t], B = P[t + 1], f = B.s > A.s ? Math.min(1, Math.max(0, (s - A.s) / (B.s - A.s))) : 0;
    return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f };
  };
  // The sample nearest (x, y); of a road ridden again, the first time's.
  const firstAt = (x, y, R) => {
    const hit = nearRoad(x, y, R);
    if (hit.n < 0 || !onRoad[hit.n]) return hit;
    let n = hit.n;
    around(x, y, R, (p, k) => { if (!onRoad[k] && k < n && Math.hypot(p.x - x, p.y - y) < hit.d + 1.5) n = k; });
    return { n, d: Math.hypot(road[n].x - x, road[n].y - y) };
  };
  // The map's points where roads that are ours there end or bend, with
  // ours along them on both sides: what ends at one meets ours, also where
  // ours cuts the corner of the map's (not where the other half of a dual
  // carriageway comes beside ours on one side only).
  const sidesOf = new Map();
  sides.forEach(({ P }, k) => {
    const ends = P.filter((p, i) => p.corner || i === P.length - 1);
    for (const p of P) if (p.along) for (const e of ends) if (Math.abs(e.s - p.s) < 15) {
      const at = spot([e.x, e.y]);
      (sidesOf.get(at) || sidesOf.set(at, new Set()).get(at)).add(`${k}${p.s < e.s ? '<' : '>'}`);
    }
  });
  const ourNodes = new Set([...sidesOf].filter(([, s]) => s.size > 1).map(([at]) => at));
  // Where a way's end e, near ours' sample n, comes onto ours' middle: on
  // straight as it runs, or (along it, more or less) across: m along ours.
  const onto = (pts, e, n) => {
    const [px, py] = e ? pts.at(-1) : pts[0], [qx, qy] = e ? pts.at(-2) || pts[0] : pts[1] || pts[0], O = road[n];
    const ux = px - qx, uy = py - qy, ul = Math.hypot(ux, uy) || 1, Dx = Math.sin(O.dir), Dy = Math.cos(O.dir), c = (ux * Dy - uy * Dx) / ul;
    const f = Math.abs(c) > 0.35 ? ((O.x - px) * Dy - (O.y - py) * Dx) / c : 0, hx = px + (ux / ul) * f, hy = py + (uy / ul) * f;
    return O.d + (f >= 0 && f < 15 ? (hx - O.x) * Dx + (hy - O.y) * Dy : (px - O.x) * Dx + (py - O.y) * Dy);
  };
  // Where a way comes to lie on ours, or so near that it is taken for ours from there on, it runs into it, as two carriageways come
  // together: on along ours and to its middle, until ours lies over it, MERGE m at most.
  const MERGE = 30, into = (w, e) => {
    if (w.pts.length < 2) return;
    const [x, y] = e ? w.pts.at(-1) : w.pts[0], [bx, by] = e ? w.pts.at(-2) : w.pts[1], { n } = nearRoad(x, y, 15), o = road[n];
    if (!o) return;
    const way = Math.sign((x - bx) * o.sa + (y - by) * o.ca), off = (x - o.x) * o.ca - (y - o.y) * o.sa;
    for (let m = 5; m <= MERGE; m += 5) {
      const k = n + way * Math.round(m / ROAD_STEP), q = road[k], f = off * smooth(MERGE, 0, m);
      if (!q || deck[k]) return;
      const p = [q.x + q.ca * f, q.y - q.sa * f];
      if (e) w.pts.push(p); else w.pts.unshift(p);
      if (Math.abs(f) + w.r.hw < q.q.w / 2) break;
    }
    (w.merged ||= [])[e] = true;
  };
  // Each end of a way: 'cut' (square), 'end' of its road (round, or a
  // junction of the map's), 'ours' (at[e] m along ours).
  const ways = [], many = new Map();
  for (const { pts } of sides) for (const p of pts) many.set(spot(p), (many.get(spot(p)) || 0) + 1);
  for (const r of sides) {
    if (r.bridge === 1) continue;
    for (const { i, j } of r.runs) {
      const P = r.P, w = { r, rank: rankOf(r.k), pts: P.slice(i, j + 1).filter((p, t) => p.corner || t === 0 || t === j - i).map(p => [p.x, p.y]),
        ends: ['cut', 'cut'], at: [-1, -1], len: P[j].s - P[i].s };
      for (const e of [0, 1]) {
        const end = e ? j : i, p = P[end], next = P[e ? j + 1 : i - 1], cut = !!next && (next.along || next.cross), own = end === 0 || end === P.length - 1;
        if (!cut && !own) continue;
        const hit = firstAt(p.x, p.y, 15);
        // Near ours, but not on it, one goes on to the bridge that begins there.
        const at = spot([p.x, p.y]), off = hit.n < 0 ? 0 : hit.d - road[hit.n].q.w / 2;
        // One to drive on that stops just short of ours, as high as it and by no other, comes out on it.
        const short = many.get(at) === 1 && !WALKED.test(r.k) && hit.n >= 0 && Math.abs(p.z - road[hit.n].z) < 1 ? SHORT : 3;
        let ours = hit.n >= 0 && !aloft(hit.n) && (cut || off <= (bridgeEnds.has(at) ? 0 : short) || ourNodes.has(at));
        // Where it leaves ours, it meets ours only if it goes its own way: one
        // still beside ours 15 m on is the same road mapped twice.
        if (ours && cut) {
          const by = pointAt(P, i, j, p.s + (e ? -1 : 1) * Math.min(15, w.len)), o = nearRoad(by.x, by.y, 30);
          ours = !(o.n >= 0 && o.d < road[o.n].q.w / 2 + r.hw + 1);
        }
        if (ours) { w.ends[e] = 'ours'; w.at[e] = onto(w.pts, e, hit.n); } else if (next?.along) into(w, e); else if (own) w.ends[e] = 'end';
      }
      ways.push(w);
    }
  }
  // The ends and the map's points of the ways, by where they lie: [{ w, e }] an end, [{ w, v }] a point between.
  const byPoint = () => {
    const at = new Map(), add = (p, x) => { const k = spot(p); (at.get(k) || at.set(k, []).get(k)).push(x); };
    for (const w of ways) {
      if (w.gone) continue;
      w.pts.forEach((p, v) => (v === 0 || v === w.pts.length - 1 ? add(p, { w, e: v ? 1 : 0 }) : add(p, { w, v })));
    }
    return at;
  };
  // Two ways of a road that end on each other, and nothing else there: one,
  // along each chain of them from its first.
  for (const list of byPoint().values()) {
    const [a, b] = list;
    if (list.length !== 2 || a.e === undefined || b.e === undefined || a.w === b.w) continue;
    if (a.w.ends[a.e] !== 'end' || b.w.ends[b.e] !== 'end' || a.w.r.k !== b.w.r.k || a.w.r.surf !== b.w.r.surf) continue;
    (a.w.next ||= [null, null])[a.e] = [b.w, b.e];
    (b.w.next ||= [null, null])[b.e] = [a.w, a.e];
  }
  for (const w of ways) {
    if (!w.next || w.seen) continue;
    // Back to its first (or round a ring to itself), then on from there.
    let first = w, e = 0;
    while (first.next?.[e] && first.next[e][0] !== w) [first, e] = [first.next[e][0], 1 - first.next[e][1]];
    const pts = e ? [...first.pts].reverse() : [...first.pts], ends = [first.ends[e], null], at = [first.at[e], -1];
    let cur = first, o = 1 - e, len = first.len;
    first.seen = true;
    while (cur.next?.[o] && !cur.next[o][0].seen) {
      const [nw, ne] = cur.next[o];
      for (const p of (ne ? [...nw.pts].reverse() : nw.pts).slice(1)) pts.push(p);
      nw.seen = nw.gone = true;
      len += nw.len;
      [cur, o] = [nw, 1 - ne];
    }
    ends[1] = cur.ends[o];
    at[1] = cur.at[o];
    Object.assign(first, { pts, ends, at, len });
  }
  // An arm of a way, from its point v out, one way (dir).
  const armOf = (w, v, dir) => ({ line: dir > 0 ? w.pts.slice(v) : w.pts.slice(0, v + 1).reverse(), w: w.r.hw, r: kerbOf(w.r.k), rank: w.rank, q: w.r.q, way: w });
  const knots = [];
  // Where the map's ways meet: a point with three arms or more.
  // A road that stops there, or a path that is left out from there on, grows over, but by a bridge: over how many metres.
  const decks = new Set(sides.filter(r => r.bridge === 1).flatMap(({ P }) => [P[0], P.at(-1)].map(p => spot([p.x, p.y]))));
  for (const [at, list] of byPoint()) {
    const [{ w, e }] = list;
    if (list.length === 1 && (w.ends[e] === 'end' || w.ends[e] === 'cut') && !w.merged?.[e] && !decks.has(at)) (w.frays ||= [0, 0])[e] = Math.min(4 * w.r.hw, w.len / 3);
    if (list.reduce((t, x) => t + (x.e === undefined ? 2 : 1), 0) < 3) continue;
    const arms = [];
    for (const x of list) {
      if (x.e !== undefined) { x.w.ends[x.e] = 'knot'; arms.push(armOf(x.w, x.e ? x.w.pts.length - 1 : 0, x.e ? -1 : 1)); continue; }
      // A road through: its two arms, the one the other's.
      arms.push({ ...armOf(x.w, x.v, -1), from: arms.length + 1 }, { ...armOf(x.w, x.v, 1), from: arms.length });
    }
    knots.push({ at: arms[0].line[0], arms, K: kerbs(arms) });
  }
  // A scrap of a way that meets nothing at either end is left out.
  for (const w of ways) if (w.len < MIN_PIECE && w.ends.every(e => e === 'cut' || e === 'end')) w.gone = true;
  // A bridge on foot that would begin or end in the air, for what leads to it there is not on the land we have, is left out.
  const over = new Set([...overs.keys()].map(r => r[2])), little = sides.filter(r => r.bridge === 1 && r.runs.length && WALKED.test(r.k) && !over.has(r.pts));
  for (let many = Infinity; many > (many = little.filter(r => r.runs.length).length);) {
    const met = new Map([...byPoint().keys()].map(at => [at, 2])), at = p => spot([p.x, p.y]);
    for (const { bridge, runs, P } of sides) if (bridge === 1 && runs.length) for (const p of [P[0], P.at(-1)]) met.set(at(p), (met.get(at(p)) || 0) + 1);
    const hangs = p => {
      const { n, d } = nearRoad(p.x, p.y, 15);
      return p.z - G.at(p.x, p.y) > HANGS && !wet(cls.nearest(p.x, p.y)) && met.get(at(p)) < 2 && !(n >= 0 && d < road[n].q.w / 2 + 3);
    };
    for (const r of little) if (hangs(r.P[0]) || hangs(r.P.at(-1))) r.runs = [];
  }
  // An arm of ours at d0 (its place there O), one way along it (dir).
  const ourArm = (d0, O, dir) => {
    const line = [[O.x, O.y]];
    for (let t = 2; t <= 24; t += 2) {
      const dd = d0 + dir * t;
      if (!route.loop && (dd < 0 || dd > route.total)) break;
      const p = place(on(dd));
      line.push([p.x, p.y]);
    }
    const k = Math.max(0, Math.min(road.length - 1, Math.round(on(d0 + dir * 10) / ROAD_STEP)));
    return { line, w: O.q.w / 2 - HEM, r: kerbOf(O.k), rank: rankAt(k), q: road[k].q, ours: dir };
  };
  // Where ways come onto ours: those within 1.5 m along ours in one
  // junction, where they come on the middle; each way on to there. Our two arms there,
  // each as ours runs, as it ranks on its side. One that runs on along ours
  // either way, and still lies beside it 20 m out, is ours mapped a little
  // apart (a roundabout's ring where the route cuts inside it): no arm, and
  // it runs into ours. A scrap with both ends in one junction lies on ours:
  // left out.
  const meets = ways.flatMap(w => (w.gone ? [] : [0, 1].filter(e => w.ends[e] === 'ours').map(e => ({ w, e, d: w.at[e] })))).sort((a, b) => a.d - b.d);
  for (let g = 0; g < meets.length;) {
    let h = g;
    while (h + 1 < meets.length && meets[h + 1].d - meets[g].d <= 1.5) h++;
    const group = meets.slice(g, h + 1), d0 = on(group[(group.length - 1) >> 1].d), n0 = Math.max(0, Math.min(road.length - 1, Math.round(d0 / ROAD_STEP)));
    const O = { ...place(d0), q: road[n0].q, k: road[n0].k };
    g = h + 1;
    // Ours one road through: each the other's from (mainOf).
    const arms = [ourArm(d0, O, -1), ourArm(d0, O, 1)].filter(a => a.line.length > 4);
    if (arms.length === 2) { arms[0].from = 1; arms[1].from = 0; }
    const ourWays = arms.map(a => wayOut(a.line, 8));
    // How far a point lies to the left of ours' middle there.
    const left = ([x, y]) => (y - O.y) * Math.sin(O.dir) - (x - O.x) * Math.cos(O.dir);
    // Whether a line from there, of a road hw m to each side, lies beside ours 20 m out.
    const alongside = (line, hw) => {
      let [x, y] = line.at(-1);
      for (let i = 1, s = 0; i < line.length; i++) {
        const l = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        if (s + l >= 20) { const f = (20 - s) / l; x = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f; y = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f; break; }
        s += l;
      }
      const hit = nearRoad(x, y, 30);
      return hit.n >= 0 && hit.d < road[hit.n].q.w / 2 + hw + 2;
    };
    for (const { w, e } of group) {
      if (w.gone) continue;
      if (group.some(o => o.w === w && o.e !== e)) { w.gone = true; continue; }
      // Its points past ours' middle left out: on to the middle, not back to it.
      const toward = e ? w.pts : w.pts.reverse(), from = toward.findLast(p => Math.hypot(p[0] - O.x, p[1] - O.y) > 4);
      const s = from ? Math.sign(left(from)) : 0;
      while (s && toward.length > 1 && Math.sign(left(toward.at(-1))) !== s) toward.pop();
      if (!e) w.pts.reverse();
      const line = [[O.x, O.y], ...(e ? [...w.pts].reverse() : w.pts)], u = wayOut(line, 8);
      if (!u || (ourWays.some(v => v && v[0] * u[0] + v[1] * u[1] > 0.9) && alongside(line, w.r.hw))) { w.ends[e] = 'cut'; into(w, e); continue; }
      if (e) w.pts.push([O.x, O.y]); else w.pts.unshift([O.x, O.y]);
      arms.push({ ...armOf(w, e ? w.pts.length - 1 : 0, e ? -1 : 1) });
    }
    if (arms.every(a => a.ours)) continue;
    const K = kerbs(arms);
    // Ours draws its own corner.
    K.kerbs = K.kerbs.filter(k => !(arms[k.i].ours && arms[k.j].ours));
    knots.push({ at: [O.x, O.y], arms, K, d0, n0 });
  }
  // And where ours comes onto itself, a road it rode before, or leaves it
  // (onRoad): a junction of the one with the other, whose kerbs and open
  // side are as any other's.
  for (let n = 1; n < road.length; n++) {
    if (onRoad[n] === onRoad[n - 1]) continue;
    const dir = onRoad[n] ? -1 : 1, own = onRoad[n] ? n - 1 : n, { x, y } = road[own], hit = { n: -1, d: 15 };
    around(x, y, 15, (p, k) => { const d = Math.hypot(p.x - x, p.y - y); if (!onRoad[k] && d < hit.d && Math.abs(p.d - road[own].d) > 40) { hit.d = d; hit.n = k; } });
    if (hit.n < 0 || aloft(hit.n) || Math.abs(Math.cos(road[hit.n].dir - road[own].dir)) > 0.94) continue;
    const list = [];
    for (let k = own, len = 0; road[k] && !onRoad[k] && len < 26; k += dir, len += ROAD_STEP) list.push([road[k].x, road[k].y]);
    if (list.length < 5) continue;
    const d0 = road[hit.n].d, O = road[hit.n], q = road[own].q, way = { band: null, own: true, pts: [[O.x, O.y], ...list], hw: q.w / 2 };
    const arms = [ourArm(d0, O, -1), ourArm(d0, O, 1)].filter(a => a.line.length > 4);
    if (arms.length === 2) { arms[0].from = 1; arms[1].from = 0; }
    arms.push({ line: way.pts, w: q.w / 2, r: kerbOf(road[own].k), rank: rankAt(own), q, way });
    const K = kerbs(arms);
    K.kerbs = K.kerbs.filter(k => !(arms[k.i].ours && arms[k.j].ours));
    knots.push({ at: [O.x, O.y], arms, K, d0, n0: hit.n, self: [own, dir] });
  }
  // Each way's band, each kerb's piece, and our road's band (where it is no
  // bridge): with its box, [x0, y0, x1, y1].
  const boxOf = (pts, m) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    return [x0 - m, y0 - m, x1 + m, y1 + m];
  };
  const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  for (const J of knots) for (const a of J.arms) if (a.way) { (a.way.knots ||= []).push(J); if (a.way.own) a.way.band = band(a.way.pts, a.way.hw, [false, false]); }
  for (const w of ways) {
    w.knots ||= [];
    if (w.gone) continue;
    w.band = band(w.pts, w.r.hw + SEAM, w.ends.map(e => e === 'end' || e === 'knot'), w.frays);
    w.box = boxOf(w.pts, w.r.hw);
    w.c = hex(w.r.q.colour);
  }
  // The main road of each junction (with arms too short to tell, none).
  // A kerb between it and another road is that road's, under the main
  // road, so that the main road's edge runs on along it; else of the
  // higher of its two arms.
  for (const J of knots) {
    const { arms, K } = J;
    J.main = arms.every((_, i) => K.u[i]) ? mainOf(arms.map((a, i) => ({ ...a, u: K.u[i], from: a.from ?? -1 }))) : null;
    for (const k of K.kerbs) {
      const [A, B] = [arms[k.i], arms[k.j]], side = J.main && J.main.includes(k.i) !== J.main.includes(k.j);
      const lead = side ? (J.main.includes(k.i) ? B : A) : A.rank >= B.rank ? A : B, yields = !!J.main && !J.main.includes(arms.indexOf(lead));
      Object.assign(k, { shape: shape(k.ring), box: boxOf(k.ring, 0), rank: lead.rank, ours: !!lead.ours, colour: lead.q.colour, mat: lead.q.mat, yields });
    }
    // A way that gives way here lies under the others of its class.
    if (J.main) arms.forEach((a, i) => { if (a.way && !J.main.includes(i)) a.way.yields = true; });
  }
  // Ours, which the others go on to, HEM m in under its edge.
  const ourBand = [];
  for (let a = 0; a < road.length;) {
    let b = a;
    while (b + 1 < road.length && road[b + 1].q.w === road[a].q.w && decked(b + 1) === decked(a)) b++;
    if (b > a && !decked(a)) {
      const pts = road.slice(a, b + 1).map(p => [p.x, p.y]);
      // Round at its ends: where ours changes in a bend, no wedge between the two; but not where it stops, and the map's goes on.
      const round = [ring || a > 0, ring || b < road.length - 1];
      ourBand.push({ shape: band(pts, road[a].q.w / 2 - HEM, round), box: boxOf(pts, road[a].q.w / 2) });
    }
    a = b + 1;
  }
  // Where other roads leave ours, its sides open (mouth); where it gives
  // way, no lines on it (bare) between its kerbs.
  for (const J of knots) {
    const { arms, K } = J;
    if (J.d0 === undefined) continue;
    const { d0, n0, main } = J, by = [...K.kerbs.map(k => k.shape), ...arms.filter(a => a.way?.band).map(a => a.way.band)];
    // A path can come out between two of our samples.
    const slim = arms.filter(a => a.way?.band && a.w < ROAD_STEP / 2).map(a => a.way.band);
    const open = n => {
      if (deck[n] && !(atTip(n, 2) && atTip(n0, 5))) return; // they go under it
      const p = road[n], o = p.q.w / 2 + 0.3, lx = -Math.cos(p.dir), ly = Math.sin(p.dir);
      const meets = side => covers(by, p.x + lx * o * side, p.y + ly * o * side) || [0.8, -0.8].some(m => covers(slim, p.x + lx * o * side + ly * m, p.y + ly * o * side - lx * m));
      if (meets(1)) mouth[0][n] = 1;
      if (meets(-1)) mouth[1][n] = 1;
    };
    for (let n = n0; n >= 0 && road[n].d > d0 - 25; n--) open(n);
    for (let n = n0 + 1; n < road.length && road[n].d < d0 + 25; n++) open(n);
    // The later road's own sides, along the kerbs and over the first.
    if (J.self) {
      const [own, dir] = J.self, first = band(arms.filter(a => a.ours).flatMap(a => (a.ours < 0 ? [...a.line].reverse() : a.line.slice(1))), arms[0].w);
      by.splice(0, by.length, ...K.kerbs.map(k => k.shape), first);
      for (let n = own; road[n] && Math.abs(road[n].d - road[own].d) < 25; n += dir) open(n);
    }
    if (!(main && arms[main[0]].ours && arms[main[1]].ours)) {
      const back = arms.findIndex(a => a.ours < 0), ahead = arms.findIndex(a => a.ours > 0);
      mark(bare, d0, back >= 0 ? -K.throat[back] : 0, ahead >= 0 ? K.throat[ahead] : 0);
    }
  }
  // Strips along a line [[x, y]], o0 to o1 m to its left, whole or in dashes
  // ([on, every] m): quads [[x, y] × 4].
  function stripsAlong(line, o0, o1, dash) {
    const out = [];
    let s = 0;
    for (let i = 0; i + 1 < line.length; i++) {
      const [x0, y0] = line[i], [x1, y1] = line[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      if (l < 1e-6) continue;
      const nx = -(y1 - y0) / l, ny = (x1 - x0) / l, pt = (f, o) => [x0 + (x1 - x0) * f + nx * o, y0 + (y1 - y0) * f + ny * o];
      const spans = dash ? [] : [[0, l]];
      if (dash) for (let k = Math.floor(s / dash[1]) * dash[1]; k < s + l; k += dash[1]) spans.push([Math.max(0, k - s), Math.min(l, k + dash[0] - s)]);
      for (const [a, b] of spans) if (b > a) out.push([pt(a / l, o0), pt(a / l, o1), pt(b / l, o1), pt(b / l, o0)]);
      s += l;
    }
    return out;
  }
  Object.assign(W, { mouth, bare, ways, knots, boxOf, meet, ourBand, stripsAlong });
}

// Where the other roads lie, to ask whether something stands on one.
export function fileWays(W) {
  const { world, road, nearRoad, sides, ways, knots, boxOf } = W;
  const allKerbs = knots.flatMap(J => J.K.kerbs);
  const offRoad = pad => (x, y) => { const h2 = nearRoad(x, y, 12); return h2.n < 0 || h2.d > road[h2.n].q.w / 2 + pad; };
  // Whether (x, y) lies pad m or more off the map's other roads: their
  // bands and the kerbs of their junctions, filed in squares of BIN m.
  // Of each square the lines, five numbers each (its ends, half its width), as these are asked some millions of times, and the kerbs.
  const BIN = 32, filed = new Map(), decks = new Map();
  const file = (box, s, at = filed) => {
    for (let i = Math.floor(box[0] / BIN); i <= Math.floor(box[2] / BIN); i++) for (let j = Math.floor(box[1] / BIN); j <= Math.floor(box[3] / BIN); j++) {
      const k = cellKey(i, j), its = at.get(k) || at.set(k, { lines: [], kerbs: [] }).get(k);
      if (s.shape) its.kerbs.push(s); else its.lines.push(s[0][0], s[0][1], s[1][0], s[1][1], s[2]);
    }
  };
  for (const w of ways) if (!w.gone) for (let i = 1; i < w.pts.length; i++) file(boxOf(w.pts.slice(i - 1, i + 1), w.r.hw), [w.pts[i - 1], w.pts[i], w.r.hw]);
  // And ours where it comes onto itself.
  const selves = knots.filter(J => J.self).flatMap(J => { const { pts, hw } = J.arms.at(-1).way; return pts.slice(1).map((p, i) => [pts[i], p, hw - 0.15]); });
  for (const s of selves) file(boxOf(s.slice(0, 2), s[2]), s);
  for (const k of allKerbs) {
    file(k.box, k);
    k.ring.forEach((p, i) => file(boxOf([p, k.ring[(i + 1) % k.ring.length]], 0), [p, k.ring[(i + 1) % k.ring.length], 0]));
  }
  // The map's bridges, the same way: nothing grows through their decks; nor
  // on a railway, on a bridge or not (RAIL_DECK wide).
  for (const r of sides) if (r.bridge === 1) for (const { i, j } of r.runs) for (let t = i + 1; t <= j; t++) {
    const seg = [[r.P[t - 1].x, r.P[t - 1].y], [r.P[t].x, r.P[t].y]];
    file(boxOf(seg, r.hw), [...seg, r.hw], decks);
  }
  for (const { pts } of W.tracks) for (let i = 1; i < pts.length; i++) {
    file(boxOf(pts.slice(i - 1, i + 1), RAIL_DECK[0] / 2), [pts[i - 1], pts[i], RAIL_DECK[0] / 2], decks);
  }
  const offWays = (pad, at = filed) => (x, y) => {
    for (let i = Math.floor((x - pad) / BIN); i <= Math.floor((x + pad) / BIN); i++) for (let j = Math.floor((y - pad) / BIN); j <= Math.floor((y + pad) / BIN); j++) {
      const its = at.get(cellKey(i, j));
      if (!its) continue;
      const { lines, kerbs } = its;
      for (let k = 0; k < lines.length; k += 5) {
        const ax = lines[k], ay = lines[k + 1], dx = lines[k + 2] - ax, dy = lines[k + 3] - ay, r = lines[k + 4] + pad;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), u = x - ax - t * dx, v = y - ay - t * dy;
        if (r > 0 && u * u + v * v < r * r) return false;
      }
      for (const { shape: s, box } of kerbs) if (x > box[0] && x < box[2] && y > box[1] && y < box[3] && covers([s], x, y)) return false;
    }
    return true;
  };
  Object.assign(W, { allKerbs, selves, offRoad, decks, file, offWays });
}

const SHORT = 8; // m from ours' edge
const HANGS = 1.5; // m over the ground
// So that no slit shows between two: how far another road goes on in under ours, whose edge is drawn in longer pieces than its
// line has, and how much wider each is, m.
const HEM = 0.08, SEAM = 0.03;
const RISER = 0.17; // m: how high a step is
const WALLED = 0.8; // m
const RIMS = 32; // m from our road: further off the edge of another is only its colour's
// The other roads and paths, as one surface, and their lines.
export function drawWays(W) {
  const {
    DET, S, C, mine, phase, near, cls, road, G, upAt, blockAt, meshOf, grow, far2, tileStep, edgeLine, midOf, sides, decked, ways, knots, meet, ourBand,
    stripsAlong, allKerbs, small: near2, reach, verge, offRoad, rough,
  } = W;
  phase('roads');
  // The surface (paving.js) in layers: ours on top, not drawn here (ours
  // draws its own, above), then of each colour, the higher its class the
  // higher; in the ground's tiles and cells, THICK over the ground, or at
  // ours where it lies on ours' edge (top: of a mark on it).
  const stone = hex(S.stone), stoneMat = FRONTS.find(f => f.name === 'stone').at;
  const THICK = 0.035, free = offRoad(-0.1), before = offRoad(2);
  const zAt = (x, y, top = false) => {
    let thick = THICK;
    if (far2(x, y) < 20) {
      const n = near2.sample(x, y), p = road[n];
      // From ours' edge on, just under which it begins, thicker over half a metre; as far as our own side lies under it, whose points
      // are not its own, twice as thick.
      const off = p ? Math.abs((x - p.x) * p.ca - (y - p.y) * p.sa) - p.q.w / 2 : 0;
      if (p && !decked(n)) thick = Math.min(THICK * (off < MOUTH + 0.6 ? 2 : 1), off * 0.09 - 0.01);
      if (thick < -0.01) thick = -0.01;
    }
    return (rough ? Math.max(G.at(x, y), rough.at(x, y)) : G.at(x, y)) + thick + (top ? 0.004 : 0);
  };
  const colours = new Map();
  // A layer of a colour and material; of a class (rank), the roads that give way somewhere under those that do not.
  const layer = (key, c, mat, rank, yields, s) => {
    const L = colours.get(key) || colours.set(key, { c, mat: MAT[mat] || 0, rank, yields, shapes: [] }).get(key);
    L.rank = Math.max(L.rank, rank);
    L.shapes.push(s);
  };
  for (const w of ways) if (!w.gone) layer((w.yields ? '~' : '') + w.r.q.colour + w.r.q.mat, w.c, w.r.q.mat, w.rank, !!w.yields, w.band);
  for (const k of allKerbs) {
    layer((k.ours ? '*' : '') + (k.yields ? '~' : '') + k.colour + k.mat, hex(k.colour), k.mat, k.rank, k.yields, k.shape);
  }
  const layers = [...colours.values()].sort((a, b) => b.rank - a.rank || a.yields - b.yields);
  const lattice = { x0: near.x0 + near.cell / 2, y0: near.y1 - near.cell / 2, size: TILE * near.cell };
  pave(ourBand.map(b => b.shape), layers.map(L => L.shapes), lattice, (i, j) => tileStep(i, j) * near.cell, (l, pts, tris, close) => {
    let cx = 0, cy = 0;
    for (const [x, y] of pts) { cx += x / pts.length; cy += y / pts.length; }
    if (!mine(cx, cy)) return;
    const { c, mat } = layers[l], b = blockAt(cx, cy), m = meshOf(b, close ? 'close' : close === false ? 'plain' : 'road');
    // A point keeps its height and which way it faces, as a piece in small cells has those of the large ones again.
    const v = pts.map(p => { const [x, y] = p, z = (p[2] ??= zAt(x, y)); grow(b, x, y, z); return m.v(x, y, z, (p[3] ??= upAt(x, y)), c, mat); });
    for (let k = 0; k < tris.length; k += 3) m.tri(v[tris[k]], v[tris[k + 2]], v[tris[k + 1]]);
  }, { small, rim });
  // Beside ours in the ground's small cells; far off it need not lie as flat on them (passes.js draws it a little nearer).
  function small(x, y) {
    const k = Math.round((lattice.y0 - y) / near.cell) * near.w + Math.round((x - lattice.x0) / near.cell);
    return !DET.rough && near2.by[k] & 6 ? 4 : reach[k] < 160 ? 1 : 0;
  }
  // Its edge, near ours: a hand of grit beside it, down into the ground, so that it lies on the land with a thickness of its own (where the
  // land is paved, of that); where it stands WALLED m or more over that, a wall of stone.
  function rim(l, [x0, y0], [x1, y1]) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, len = Math.hypot(x1 - x0, y1 - y0);
    if (DET.rough || len < 0.02 || far2(cx, cy) > RIMS || !mine(cx, cy)) return;
    const { c, mat } = layers[l], b = blockAt(cx, cy), m = meshOf(b, 'close'), nx = (y1 - y0) / len, ny = -(x1 - x0) / len;
    const [col, grit, sward] = cls.nearest(cx + nx * 0.5, cy + ny * 0.5) === PAVED ? [GROUND[PAVED][0], MAT.slabs, MAT.slabs] : [verge, MAT.dirt, MAT.verge];
    const row = t => {
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, z = zAt(x, y), at = o => [x + nx * o, y + ny * o];
      const [ex, ey] = at(0.26), low = Math.min(z, G.at(ex, ey) + 0.012), way = (out, up) => [nx * out, ny * out, up], wall = z - low > WALLED;
      return [[x, y, z, c, mat, way(0, 1), 0.9], [...at(0.04), z - 0.03, ...(wall ? [stone, stoneMat, way(1, 0)] : [col, grit, way(0.7, 1)]), 0.8],
        [ex, ey, low, ...(wall ? [stone, stoneMat, way(1, 0)] : [col, sward, way(0.1, 1)]), 1], [...at(0.32), low - 0.25, col, sward, way(1, 0.3), 0.8]]
        .map(([px, py, pz, own, of, n, ao]) => { grow(b, px, py, pz); return m.v(px, py, pz, n, own, of, ao); });
    };
    // Not where the road goes on beyond it, or ours: a hair of an opening between two pieces of it is no edge.
    const off = t => { const x = x0 + (x1 - x0) * t + nx * 0.3, y = y0 + (y1 - y0) * t + ny * 0.3; return near2.offWay(x, y, 0) && free(x, y); };
    const by = far2(cx, cy) < 16, many = Math.max(1, Math.ceil(len / (by ? 0.5 : 1.5))), most = by ? 5 : 4;
    for (let k = 0, j; k < many; k = j) {
      const is = off((k + 0.5) / many);
      for (j = k + 1; j < many && j - k < most && off((j + 0.5) / many) === is;) j++;
      if (!is) continue;
      const a = row(k / many), d = row(j / many);
      for (let i = 0; i < 3; i++) m.quad(a[i], d[i], d[i + 1], a[i + 1]);
    }
  }
  // A mark, a quad [[x, y] × 4], within LINES m of ours; zf its height.
  const markAt = (quad, col, zf = zAt) => {
    const cx = (quad[0][0] + quad[2][0]) / 2, cy = (quad[0][1] + quad[2][1]) / 2, off = far2(cx, cy);
    if (!mine(cx, cy) || off > LINES) return;
    // In pieces as short as the ground's small cells near ours, so that it lies on them.
    const many = off < 25 ? Math.ceil(Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]) / 1.3) : 1;
    if (many > 1) {
      const at = (a, b, t) => [quad[a][0] + (quad[b][0] - quad[a][0]) * t, quad[a][1] + (quad[b][1] - quad[a][1]) * t];
      for (let k = 0; k < many; k++) markAt([at(0, 3, k / many), at(1, 2, k / many), at(1, 2, (k + 1) / many), at(0, 3, (k + 1) / many)], col, zf);
      return;
    }
    const b = blockAt(cx, cy), mk = meshOf(b, 'mark');
    const v = quad.map(([x, y], i) => { const z = zf(x, y, true); grow(b, x, y, z); return mk.v(x, y, z, upAt(x, y), col, PAINT_MAT, 1, i === 1 || i === 2 ? 1 : 0, 1); });
    mk.quad(v[0], v[1], v[2], v[3]);
  };
  // A line [[x, y]] o m to its left.
  const aside = (pts, o) => pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / l) * o, p[1] + (dx / l) * o];
  });
  // Their lines as the country paints their class, as on ours: down the
  // middle but where it meets ours, a road of a higher class, or the main
  // road of a junction it is not; along the edges where no other road,
  // kerb or ours lies over them.
  for (const w of ways) {
    const q = w.r.q, own = w.r.k === 'tertiary' && C.lesser, mid = own && own.mid !== undefined ? own.mid : midOf(q),
      pts = [0, 1].reduce((l, e) => cutShort(l, e, (w.frays?.[e] || 0) * 1.3), w.pts);
    if (w.gone || (!q.edge && !mid) || !w.pts.some(([x, y]) => far2(x, y) < LINES)) continue;
    // What lies over it: ours, the other roads there, of one junction with it or not, and the kerbs of its junctions.
    const ours = ourBand.filter(b => meet(b.box, w.box)).map(b => b.shape), arms = w.knots.flatMap(J => J.arms.filter(a => a.way?.band && a.way !== w));
    if (mid) {
      const main = w.knots.flatMap(J => (J.main && !J.main.some(i => J.arms[i].way === w) ? J.main.map(i => J.arms[i].way).filter(o => o?.band) : []));
      const over = [...ours, ...arms.filter(a => a.rank > w.rank).map(a => a.way.band), ...main.map(o => o.band)];
      for (const piece of outside([pts], over)) for (const [o0, o1] of mid.at) for (const quad of stripsAlong(piece, o0, o1, mid.dash)) {
        // It ends a car's bonnet before ours.
        if (before((quad[0][0] + quad[2][0]) / 2, (quad[0][1] + quad[2][1]) / 2)) markAt(quad, mid.c);
      }
    }
    if (q.edge && own?.edge !== null) {
      const others = ways.filter(o => o !== w && !o.gone && o.band && meet(o.box, w.box)).map(o => o.band), o = w.r.hw - (own?.edge?.in ?? C.edgeIn) - 0.06;
      const over = [...ours, ...others, ...w.knots.flatMap(J => J.K.kerbs.map(k => k.shape))];
      for (const piece of outside([aside(pts, o), aside(pts, -o)], over)) for (const quad of stripsAlong(piece, -0.06, 0.06, own?.edge?.dash)) markAt(quad, edgeLine);
    }
  }
  // Steps, near ours, go up in treads on the slope their surface has there.
  if (!DET.rough) for (const w of ways) if (w.r.k === 'steps' && !w.gone) for (let i = 1; i < w.pts.length; i++) {
    const [p, q] = [w.pts[i - 1], w.pts[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]), many = Math.ceil(l / 2), at = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    for (let k = 0; k < many; k++) flight(at(k / many), at((k + 1) / many), w);
  }
  function flight(p, q, { c, r: { hw, q: { mat } } }) {
    let a = [...p, zAt(...p)], b = [...q, zAt(...q)];
    if (a[2] > b[2]) [a, b] = [b, a];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), up = b[2] - a[2], many = Math.round(up / RISER);
    if (!many || !mine(a[0], a[1]) || far2(a[0], a[1]) > RIMS) return;
    const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, block = blockAt(a[0], a[1]), m = meshOf(block, 'close');
    // A corner of tread k: t treads on from its foot, on side o, so many high.
    const v = (t, o, high, n, ao = 1) => {
      const s = (l * t) / many, x = a[0] + ux * s + uy * hw * o, y = a[1] + uy * s - ux * hw * o, z = a[2] + (up * high) / many;
      grow(block, x, y, z);
      return m.v(x, y, z, n, c, MAT[mat], ao);
    };
    for (let k = 0; k < many; k++) {
      const front = [-ux, -uy, 0.2];
      m.quad(v(k, -1, k + 1, LEVEL), v(k + 1, -1, k + 1, LEVEL), v(k + 1, 1, k + 1, LEVEL), v(k, 1, k + 1, LEVEL));
      m.quad(v(k, -1, k, front, 0.6), v(k, -1, k + 1, front, 0.85), v(k, 1, k + 1, front, 0.85), v(k, 1, k, front, 0.6));
      const [left, right] = [-1, 1].map(o => { const n = [uy * o, -ux * o, 0.2]; return [v(k, o, k, n, 0.7), v(k + 1, o, k + 1, n, 0.8), v(k, o, k + 1, n, 0.8)]; });
      m.tri(left[0], left[1], left[2]);
      m.tri(right[0], right[2], right[1]);
    }
  }
  // The map's bridges: each a band on its deck, with its lines.
  for (const r of sides) {
    if (r.bridge !== 1) continue;
    const c = hex(r.q.colour), mid = midOf(r.q), hw = r.hw;
    for (const { i, j } of r.runs) {
      const P = r.P.slice(i, j + 1);
      if (P.at(-1).s - P[0].s < 0.5) continue;
      for (let t = 0; t + 1 < P.length; t++) {
        const A = P[t], B = P[t + 1];
        if (!mine((A.x + B.x) / 2, (A.y + B.y) / 2)) continue;
        const b = blockAt((A.x + B.x) / 2, (A.y + B.y) / 2), m = meshOf(b, 'road');
        const v = [[A.x - A.rx * hw, A.y - A.ry * hw, A.z], [B.x - B.rx * hw, B.y - B.ry * hw, B.z], [B.x + B.rx * hw, B.y + B.ry * hw, B.z],
          [A.x + A.rx * hw, A.y + A.ry * hw, A.z]].map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, LEVEL, c, MAT[r.q.mat]); });
        m.quad(v[0], v[1], v[2], v[3]);
      }
      const pts = P.map(p => [p.x, p.y]), deckZ = r.zOf;
      if (mid) for (const [o0, o1] of mid.at) for (const quad of stripsAlong(pts, o0, o1, mid.dash)) markAt(quad, mid.c, deckZ);
      if (r.q.edge) for (const [o0, o1] of [[hw - 0.3, hw - 0.18], [0.18 - hw, 0.3 - hw]]) for (const quad of stripsAlong(pts, o0, o1)) markAt(quad, edgeLine, deckZ);
    }
  }
}
