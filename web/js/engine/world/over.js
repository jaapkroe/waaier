// The bridges of the map's in the 3D world (scenery.js) that go over our
// road: a road or a path here, a railway's in rails.js. The map says where a
// bridge is, not how high (docs/world3d.md, "How the other roads lie").
import { lookOf } from './classes.js';
import { DECK, OVER_CLEAR, OVER_GRADE, PATH_CLEAR, PATH_WIDE } from './levels.js';
import { hex, spot } from './maths.js';

const AWAY = 18;  // m from the middle of ours to where such a bridge ends: there the land is its own again (heights.js)
const ON = 9;     // m that its deck goes on over the bank it ends on
const WALKED = /footway|steps|path|pedestrian/, STEEP = 4; // on foot it goes up 1 m in so many
const SHORT = 5;  // m: a bridge that stands clear of the land for less, over a dip or a ditch, has no deck to see
const BANK = 10;  // m: how wide the top of that bank is, each side of its middle
const RAMP = 100; // m of the road that goes on, at most, in which that comes down to the land, also where this falls as fast

// A line of the map's as points 2 m apart, with its own among them: [x, y, height, m along, whether it is the map's].
export function runOf(pts, heightAt) {
  const run = [];
  for (const [x, y] of pts) {
    const last = run.at(-1), l = last ? Math.hypot(x - last[0], y - last[1]) : 0;
    if (last && l < 0.1) continue;
    for (let j = 1, n = Math.ceil(l / 2); j < n; j++) run.push([last[0] + ((x - last[0]) * j) / n, last[1] + ((y - last[1]) * j) / n, 0, last[3] + (l * j) / n, false]);
    run.push([x, y, 0, last ? last[3] + l : 0, true]);
  }
  const all = run.at(-1)[3] || 1, a = heightAt(...run[0]), b = heightAt(...run.at(-1));
  for (const p of run) p[2] = a + ((b - a) * p[3]) / all;
  return run;
}

// Where a line of the map's goes over the middle of ours, which is no bridge there itself, and not along it: our sample there, or -1.
export function overAt({ road, nearRoad, deck }, pts) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [[x0, y0], [x1, y1]] = [pts[i], pts[i + 1]], dir = Math.atan2(x1 - x0, y1 - y0), n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    for (let t = 0; t < n; t++) {
      const hit = nearRoad(x0 + ((x1 - x0) * t) / n, y0 + ((y1 - y0) * t) / n, 5);
      if (hit.n >= 0 && hit.d < 1.3 && Math.abs(Math.sin(dir - road[hit.n].dir)) > 0.5 && !deck[hit.n]) return hit.n;
    }
  }
  return -1;
}

// Where one of the map's bridges goes over ours: our sample there, or -1. Not where ours rides it, or one beside it on the same, nor
// where it ends beside ours.
export function crossingOf(W, pts) {
  const { road, around, nearRoad } = W, at = overAt(W, pts), ours = () => pts.some(([x1, y1], i) => {
    const [x0, y0] = pts[Math.max(0, i - 1)], dir = Math.atan2(x1 - x0, y1 - y0), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    let is = false;
    if (i) around(mx, my, 8, p => { is ||= Math.abs(Math.cos(dir - p.dir)) > 0.9 && Math.hypot(mx - p.x, my - p.y) < 8; });
    return is;
  });
  return at < 0 || ours() || [pts[0], pts.at(-1)].some(([x, y]) => nearRoad(x, y, 60).d < road[at].q.w / 2 + 1) ? -1 : at;
}

// How far such a road stays clear of ours at a sample: of a path for bicycles or on foot less than of a street with its lorries.
export const clearOf = p => (p.q.w <= PATH_WIDE ? PATH_CLEAR : OVER_CLEAR);

// Such a run, clear of our road where it crosses that, by clear(our sample there) m and its own depth, and down from there no steeper than 1 in `grade`.
export function lifted({ near, road, nearRoad }, run, clear, depth, grade) {
  const need = run.map(([x, y]) => {
    const hit = near.inside(x, y) ? nearRoad(x, y, 15) : { n: -1 }, p = road[hit.n], m = p && clear(p);
    return p && hit.d < p.q.w / 2 + m ? p.z + m + depth : -Infinity;
  }), k = run.length - 1;
  for (let i = 1; i <= k; i++) need[i] = Math.max(need[i], need[i - 1] - (run[i][3] - run[i - 1][3]) / grade);
  for (let i = k - 1; i >= 0; i--) need[i] = Math.max(need[i], need[i + 1] - (run[i + 1][3] - run[i][3]) / grade);
  return run.map(([x, y, z, ...more], i) => [x, y, Math.max(z, need[i]), ...more]);
}

// What carries it, of two columns each, where its underside is 2 m or more over the ground: one just beside each road under
// it, ours or the map's, and 20 m apart between; none closer than 6 m.
export function piers({ near, mine, G, penAt, offRoad, offWays, CONCRETE }, up, wide, depth) {
  const k = up.length - 1, ours = offRoad(0.8), theirs = offWays(0.5);
  // Which way it runs at i, and where its two columns stand there; and whether they are clear of the roads under it.
  const angle = i => { const A = up[Math.max(0, i - 1)], B = up[Math.min(k, i + 1)]; return Math.atan2(B[1] - A[1], B[0] - A[0]); };
  const stand = i => [0.6 - wide / 2, wide / 2 - 0.6].map(o => [up[i][0] - Math.sin(angle(i)) * o, up[i][1] + Math.cos(angle(i)) * o]);
  const clear = i => i < 0 || i > k || [up[i], ...stand(i)].every(([x, y]) => ours(x, y) && theirs(x, y));
  for (let i = 0, last = -Infinity; i <= k; i++) {
    const [x, y, z, s] = up[i], g = G.at(x, y) - 0.5;
    if (!near.inside(x, y) || !mine(x, y) || z - depth - g < 2.5 || !clear(i) || s - last < 6) continue;
    if (s - last < 20 && clear(i - 1) && clear(i + 1)) continue;
    last = s;
    for (const [cx, cy] of stand(i)) {
      const foot = Math.min(g, G.at(cx, cy) - 0.5);
      penAt(cx, cy, 'road').box(cx, cy, foot, 0.6, 0.6, z - depth - foot, angle(i), CONCRETE);
    }
  }
}

// The map's roads on a bridge over ours: from where the land is its own again on one side to there on the other, clear of
// ours, with the land raised to their ends. overs: of each such road (world.roads), its run.
export function liftBridges(W) {
  const { world, S, near, nearRoad, ground, land, dist, isWet, lift, capped, rides } = W, overs = new Map(), roads = [...(world.roads || [])];
  const off = ([x, y]) => Math.min(60, nearRoad(x, y, 60).d);
  // Which way a line begins, over its first 2 m: the map can have two points in one place.
  const heading = p => { const b = p.find(q => Math.hypot(q[0] - p[0][0], q[1] - p[0][1]) > 2) || p.at(-1); return Math.atan2(b[0] - p[0][0], b[1] - p[0][1]); };
  // The road that goes on from a line's end the straightest, the same kind first: its number, and whether it ends there.
  const onward = (line, k) => {
    const at = spot(line.at(-1)), dir = heading([...line].reverse()) + Math.PI;
    let best = null, most = WALKED.test(k) ? -0.3 : 0.2;
    roads.forEach((r, i) => {
      if (!r || r[3] === 1 || r[2].length < 2 || rides(r[2][0], r[2][1]) !== undefined) return;
      for (const back of [false, true]) {
        const p = back ? [...r[2]].reverse() : r[2];
        if (spot(p[0]) !== at) continue;
        const way = Math.cos(heading(p) - dir) + (r[0] === k ? 0.4 : 0);
        if (way > most) { most = way; best = { i, back, pts: p }; }
      }
    });
    return best;
  };
  // A line on along those until it is AWAY from ours, and ON further, but not back to ours; it takes them over up to there.
  // How far that is from where the bank begins, m.
  const goOn = (line, k) => {
    let bank = -1, most = 0;
    for (let t = 0; t < 8 && bank < ON; t++) {
      const next = onward(line, k);
      if (!next) break;
      const { i, back, pts } = next, rest = [...pts];
      while (rest.length > 1 && bank < ON && off(rest[0]) > most - 3) {
        most = Math.max(most, off(rest[0]));
        const [a, b] = rest, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l > 1.5) rest.splice(1, 0, [a[0] + (b[0] - a[0]) / l, a[1] + (b[1] - a[1]) / l]);
        if (bank >= 0 || off(rest[1]) >= AWAY) bank = Math.max(0, bank) + Math.min(l, 1);
        line.push(rest[1]);
        rest.shift();
      }
      const [kind, surf] = roads[i], more = rest.length > 1;
      roads[i] = more ? [kind, surf, back ? rest.reverse() : rest, 0] : null;
      if (more) break;
    }
    return Math.max(0, bank);
  };
  // The bank up to a deck's end: from u m along it on (its line [x, y, height, m along] outward) as high as it, no nearer to ours, its sides 2
  // in 3; the roads that come to it go up to it, and it comes down to those that pass (laid.js).
  const raise = way => {
    for (const [x, y, z] of way) lift(x, y, z - 0.15);
    for (let i = 0; i < way.length; i++) {
      const [x, y, z] = way[i], [x1, y1] = way[Math.min(way.length - 1, i + 1)], [x0, y0] = way[Math.max(0, i - 1)], l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const R = BANK + 14, c = near.cell, ci = (x - near.x0) / c - 0.5, cj = (near.y1 - y) / c - 0.5, r = Math.ceil(R / c);
      const from = v => Math.max(0, Math.floor(v) - r), to = (v, n) => Math.min(n - 1, Math.ceil(v) + r);
      for (let j = from(cj); j <= to(cj, near.h); j++) for (let q = from(ci); q <= to(ci, near.w); q++) {
        const m = j * near.w + q, dx = near.x(q) - x, dy = near.y(j) - y, far = Math.hypot(dx, dy), u = (dx * (x1 - x0) + dy * (y1 - y0)) / l;
        const h = z - 0.07 - Math.max(0, far - BANK) / 1.5 - (i ? 0 : Math.max(0, -u)) - Math.max(0, AWAY - 1 - dist[m]);
        if (far >= R || isWet[m] || h <= ground[m]) continue;
        const to = Math.min(h, capped(near.x(q), near.y(j)) + 0.08);
        if (to > ground[m]) ground[m] = land.data[m] = to;
      }
    }
  };
  for (let r = 0; r < roads.length; r++) {
    if (!roads[r] || roads[r][3] !== 1 || roads[r][2].length < 2) continue;
    const [k, surf, pts] = roads[r], n = crossingOf(W, pts), wide = lookOf([k, surf], S).w;
    if (n < 0) continue;
    const line = [...pts], end = goOn(line, k), back = line.reverse(), begin = goOn(back, k), whole = back.reverse();
    const grade = WALKED.test(k) ? STEEP : OVER_GRADE;
    const run = lifted(W, runOf(whole, (x, y) => land.at(x, y)), clearOf, DECK, grade), all = run.at(-1)[3];
    roads[r] = [k, surf, whole, 1];
    overs.set(roads[r], { run, wide });
    // Where it ends above the land, that comes up to it, and goes down again along the road that goes on.
    for (const [list, on, to] of [[run.filter(p => p[3] >= all - end), end, run], [run.filter(p => p[3] <= begin).reverse(), begin, [...run].reverse()]]) {
      const last = to.at(-1);
      if (last[2] - land.at(last[0], last[1]) < 0.3 || !on) continue;
      const way = list.map(p => [...p]), high = last[2] - land.at(last[0], last[1]);
      let tail = to;
      for (let t = 0, m = 0; t < 4; t++) {
        const next = onward(tail, k);
        if (!next) break;
        const run = runOf(next.pts, () => 0).slice(1);
        let low = false;
        for (const [x, y, , s] of run) {
          const lies = land.at(x, y), h = Math.min(last[2] - (m + s) / grade, lies + high * (1 - (m + s) / RAMP));
          if (h < lies) { low = true; break; }
          way.push([x, y, h]);
        }
        if (low) break;
        m += run.at(-1)[3];
        tail = next.pts;
      }
      raise(way);
    }
  }
  W.world = { ...world, roads: roads.filter(Boolean) };
  W.overs = overs;
}

// How high such a bridge's deck lies at (x, y). Asked for each corner of all that lies on one, so it first looks where the last was, and as
// its points are 2 m apart at most, not at those that cannot be nearer than the best so far.
export const deckAt = ({ run }) => {
  let last = 1, best = Infinity, z = 0;
  const look = (i, x, y) => {
    const a = run[i - 1], b = run[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const u = a[0] + dx * t - x, v = a[1] + dy * t - y, d = Math.sqrt(u * u + v * v);
    if (d < best) { best = d; last = i; z = a[2] + (b[2] - a[2]) * t; }
    return d;
  };
  return (x, y) => {
    best = Infinity;
    look(last, x, y);
    for (let i = 1; i < run.length;) i += 1 + Math.floor((look(i, x, y) - best) / 2);
    return z;
  };
};

// Their decks, with a rail each side, and what carries them (ways.js draws the road on it); and those of the map's other bridges, where
// they stand clear of the land, for SHORT m or more and half a metre somewhere, and are not on our deck nor on our road.
export function drawOvers(W) {
  const { overs, sides, mine, near, G, byDeck, offRoad, penAt, cut, CONCRETE } = W, STEEL = hex('#7f8a8c'), over = new Set([...overs.keys()].map(r => r[2]));
  const decks = [...overs.values()].map(({ run, wide }) => ({ run, wide, deep: DECK }));
  for (const { bridge, pts, P, hw, runs, ours } of sides) if (bridge === 1 && !ours && !over.has(pts)) for (const { i, j } of runs) {
    const clear = t => P[t].z - G.at(P[t].x, P[t].y), off = offRoad(hw + 0.5), free = t => t >= i && t <= j && clear(t) > 0.1 && !byDeck(P[t].x, P[t].y) && off(P[t].x, P[t].y);
    for (let a = i; a <= j; a++) if (free(a)) {
      let b = a, most = clear(a);
      while (free(b + 1)) most = Math.max(most, clear(++b));
      const [from, to] = [a - 1, b + 1].map((t, e) => (t >= i && t <= j && off(P[t].x, P[t].y) ? t : [a, b][e]));
      if (most >= 0.5 && P[to].s - P[from].s >= SHORT) decks.push({ run: P.slice(from, to + 1).map(p => [p.x, p.y, p.z, p.s]), wide: 2 * hw, deep: hw < 2 ? DECK / 2 : DECK });
      a = b;
    }
  }
  for (const { run, wide, deep } of decks) {
    const w = wide + 0.9, on = run.filter(([x, y]) => near.inside(x, y));
    if (on.length < 2 || !mine(on[0][0], on[0][1])) continue;
    // To the left of its line by o m, and up.
    const aside = (o, up) => on.map(([x, y, z], i) => {
      const a = on[Math.max(0, i - 1)], b = on[Math.min(on.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [x - ((b[1] - a[1]) / l) * o, y + ((b[0] - a[0]) / l) * o, z + up];
    });
    const each = (pts, fn) => { for (const part of cut(pts)) fn(penAt(part[0][0], part[0][1], 'road'), part); };
    each(aside(0, -deep - 0.03), (pen, p) => pen.band(p, w, deep, CONCRETE, CONCRETE, 0, true));
    for (const e of [-1, 1]) {
      each(aside(e * (w / 2 - 0.12), -0.03), (pen, p) => pen.band(p, 0.3, 0.28, CONCRETE.map(v => v * 1.06)));
      const line = aside(e * (w / 2 - 0.12), 0.25);
      for (const up of [0.4, 0.78]) each(line, (pen, p) => pen.ribbon(p.map(([x, y, z]) => [x, y, z + up]), 0.07, STEEL));
      for (let i = 0; i < line.length; i += 1) { const [x, y, z] = line[i]; penAt(x, y, 'road').box(x, y, z, 0.07, 0.07, 0.85, 0, STEEL); }
    }
    piers(W, on, w, deep);
  }
}
