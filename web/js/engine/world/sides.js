// What lies beside our road in the 3D world (scenery.js): its cross-section,
// from the crown of the road over its edge out to where the land goes on
// (docs/world3d.md, "The road's cross-section"). Of each sample of the road,
// each side, a row of COLUMNS points; road.js draws the rows as one ground
// along the road, and the ground round it (ground.js) stays under that.
import { riseOf } from './camera.js';
import { FIRM } from './faces.js';
import { FARM, FOREST, GRASS, HEATH, MEADOW, PAVED, TOWN } from './land.js';
import { EX, MOUTH, ROAD_STEP } from './levels.js';
import { noise, smooth, wrap } from './maths.js';
import { LEVEL, MORE, WIDE } from './quays.js';
import { layTrack, ontoTrack, slopesOf } from './track.js';

// m from the asphalt's edge to where the road's own ground ends, at most.
export const OUT = 9;
// The points of a side, from the asphalt's edge out: the edge itself, the foot of its lip, the shoulder, the foot of a face
// or a bank and its top, four over the land, and one under it, so that no slit shows.
export const COLUMNS = 10;
export const [EDGE, LIP, SHOULDER, FOOT, TOP] = [0, 1, 2, 3, 4], LAST = COLUMNS - 1;
// How far the road falls to its sides, m a m: of asphalt, of loose stuff, and of setts, which are laid round.
const camberOf = q => (q.mat === 'setts' || q.mat === 'clinkers' ? 0.04 : /gravel|dirt/.test(q.mat) ? 0.03 : 0.02);
const CANT = 0.055; // and at most to the inside of a bend
export const KERB = 0.12, PAVEMENT = 1.6; // m high, and wide with its kerb
const NARROW = 14; // m from two stretches of our road: nearer to both the land is no higher than they are
const SHORE = 5;   // samples: how far round about a shore is evened out
const CLOSE = 5;   // m between two legs of a hairpin: no further apart one stands over the other on a wall or a bank of its own
const LEAST = 1.5; // m a side goes out before a face has room on it, and that is a wall; other kinds take more
const FALL = 3;    // m the land falls beside a road before it has a rail or a wall
const FACE_LEAST = 20; // m along the road
const ENDS = 0.5;  // m up a m along the road that a face or a wall has at its ends
const WALL_MOST = 3; // m: how high a wall over our road is where the map has none
const LIES = 0.85; // m a m out: how steep a slope lies over the face that holds its foot
const FACE_LOW = [0.7, 2.2], FACE_MOST = 9; // m: how high that is, from and to, where no more is needed; and at most
const TWIST = 0.25, ROUND = 0.8; // m a m up: how much more one leans back than the sample before it; and m, how much nearer its foot is
const EVEN = 6;    // samples: how far round about the top of a wall is evened out
const STRIP = 2;   // m of verge between ours and another road beside it, at most, for it to be one
const WALLS = new Set(['wall', 'retaining_wall']), HOLDS = new Set([...WALLS, 'guard_rail', 'jersey_barrier']); // of the map's lines
const RAIL_LEAST = 20, RAIL_GAP = 25; // m: no shorter piece of one, no shorter gap in one

// Whether side e of our road is one surface there with the stretch across a hairpin (road.js's reach).
const folded = (p, e) => p.reach[e] < p.q.w / 2;

// How the road lies: round, and over to the inside of its bends.
export function tiltRoad(W) {
  const { road, deck, route } = W, N = road.length;
  const on = n => (route.loop ? (n + N) % N : Math.min(N - 1, Math.max(0, n)));
  // How sharply it turns, 1 / m, + to the right.
  const bend = Float32Array.from(road, (_, n) => {
    const a = road[on(n - 3)], b = road[on(n + 3)];
    return wrap(b.dir - a.dir) / (6 * ROAD_STEP);
  });
  const raw = road.map((p, n) => {
    const c = deck[n] ? 0 : camberOf(p.q), s = deck[n] ? 0 : Math.max(-CANT, Math.min(CANT, bend[n] * 2.4)), k = smooth(0, 0.03, Math.abs(s));
    const inner = Math.max(c, Math.abs(s)), outer = c + (-Math.abs(s) - c) * k;
    return s >= 0 ? [outer, inner] : [inner, outer];
  });
  road.forEach((p, n) => {
    p.fall = [0, 1].map(e => {
      if (folded(p, e)) return -p.rise[e] / (Math.hypot(p.reach[e], 0.3) - 0.3);
      let t = 0;
      for (let k = -4; k <= 4; k++) t += raw[on(n + k)][e];
      return t / 9;
    });
    p.bend = bend[n];
  });
  // A velodrome's track is banked: flat from edge to edge, and its inner edge as high as the land, so its middle higher than that (lift).
  slopesOf(W).forEach((c, n) => {
    const p = road[n];
    if (!c) return;
    p.fall = p.has.track < 0 ? [c, -c] : [-c, c];
    p.lift = (c * p.q.w) / 2;
    p.z += p.lift;
  });
  for (const n of W.closes) road[n + 1].z -= 0.02; // just under it
  for (const { n, up } of ontoTrack(W)) { road[n].lift = up; road[n].z += up; }
  // The surface at sample p, off m right of its middle.
  const surface = (p, off) => p.z + riseOf(p.fall, off, p.lift);
  Object.assign(W, { surface });
}

// The rows of points beside the road, and from them how high the ground lies there.
export function shapeSides(W) {
  const {
    world, route, road, around, deck, onRoad, mouth, land, hill, S, cls, waterAt, bedAt, small, walked, bankedAt, blendTo, spare, lineBy, offOurs, bankAt, surface, detail, past,
    ditched, quayAt, tipAt,
  } = W;
  const N = road.length, lap = (p, q) => p.has.track && p.has.track === q.has.track; // of a velodrome's track: the one goes on as the other
  const apart = (a, b) => { const d = Math.abs(a - b); return route.loop ? Math.min(d, route.total - d) : d; };
  const across = (p, off) => [p.x + Math.cos(p.dir) * off, p.y - Math.sin(p.dir) * off];
  // The land itself, brought to the road's height, d m from the middle of it
  // at sample n; between two stretches of it evenly from the edge of the one to that of the other.
  const base = (x, y, d, n) => {
    const w = waterAt(x, y), quay = quayAt?.(x, y);
    // Where another road runs it lies as that does.
    const by = lies => { const line = lineBy(x, y, offOurs(x, y, d, n)); return line ? lies + (line[1] - lies) * line[0] : lies; };
    if (quay?.[0] > 0 && quay[0] < WIDE + 4) return by(quay[1]);
    if (w !== null) return w;
    const q = small.other(x, y, n), far = q ? Math.hypot(q.x - x, q.y - y) : Infinity, own = 1 - blendTo(d - spare(n, x, y)), its = 1 - blendTo(far);
    const z = road[n].z - (road[n].lift || 0);
    const bank = bankAt ? bankAt(x, y) : 0;
    let l = land.at(x, y);
    // Out in the water beside it, land lies as low as that.
    const p = road[n], o = beside[n]?.[(x - p.x) * p.ca - (y - p.y) * p.sa > 0 ? 1 : 0], out = d - p.q.w / 2 - o?.to;
    if (o?.water && out > 0) return Math.min(l, o.z + o.up + 0.2 * out);
    // Between the two, as inside a hairpin, no hill stands over both.
    if (q) l -= Math.max(0, l - Math.max(z, q.z)) * smooth(NARROW + 6, NARROW, Math.max(d, far));
    const mine = own * Math.max(0.1, far - (q?.q.w || 0) / 2), yours = its * Math.max(0.1, d - p.q.w / 2), to = yours > 0 ? (mine * z + yours * q.z) / (mine + yours) : z;
    // At a bridge's end it lies as high as that has it (bridges.js).
    return Math.max(by(l + (to - l) * Math.max(own, its) + bank), tipAt(x, y) ?? -Infinity);
  };
  const banked = (n, o) => bankedAt(n, o.s > 0 ? 1 : 0);
  const beside = Array.from({ length: N }, () => [null, null]);
  // How far out from each sample another stretch of our road comes nearer, m, on both sides: halfway to that, a line as even as the two are.
  const nearer = [-1, 1].map(s => road.map((p, n) => {
    if (!onRoad[n]) for (let m = 0.5, last = Infinity; m <= OUT; m += 0.5) {
      const o = s * (p.q.w / 2 + m), x = p.x + p.ca * o, y = p.y - p.sa * o, q = small.other(x, y, n);
      const left = q && !lap(p, q) ? Math.hypot(q.x - x, q.y - y) - p.q.w / 2 - m : Infinity;
      if (left < 0) return m - (last < Infinity ? (0.5 * -left) / (last - left) : 0);
      last = left;
    }
    return Infinity;
  }));
  // What a side is like, before its points: how far it goes (to), what lies there (leg: another stretch of our road; water),
  // how high the land rises or falls (up), and whether another road runs along in it (way: from, to).
  road.forEach((p, n) => {
    if (onRoad[n] && !(p.has.track && n && !onRoad[n - 1])) return; // a track's go on up to where it has them
    const ca = Math.cos(p.dir), sa = Math.sin(p.dir);
    for (const e of [0, 1]) {
      const hw = p.reach[e], s = e ? 1 : -1, o = { n, s, to: OUT, leg: null, water: false, way: null, face: FOOT, open: !!mouth[e][n], h: 0, ditch: 0 };
      o.town = walked(n, e);
      // Where it joins another stretch of itself there is no side on that one's asphalt, but where that only lies a little aside, is this
      // one on round a bend, or has ended.
      const [ex, ey] = across(p, s * (hw + 0.05)), on = p.gap[e] < Infinity ? null : small.other(ex, ey, n), [dx, dy] = on ? [ex - on.x, ey - on.y] : [];
      if (on && !lap(p, on) && Math.abs(on.z - p.z) < 1 && Math.abs(dx * on.ca - dy * on.sa) < on.q.w / 2 && Math.abs(dx * on.sa + dy * on.ca) < 2 * ROAD_STEP
        && !past(Math.round(on.d / ROAD_STEP), ex, ey)) continue;
      beside[n][e] = o;
      o.hard = o.town || o.open || !!deck[n];
      // In a junction's mouth the other road lies on the land's small cells, which it follows: no further than there.
      if (o.open) o.to = MOUTH;
      const turn = p.bend * s;
      if (turn > 0.02 && !p.has.track) o.to = Math.min(o.to, Math.max(0.5, 1 / turn - hw - 0.4));
      o.short = o.to < OUT;
      o.deck = !!deck[n]; // where the road is a bridge its side ends there (road.js)
      let best = Infinity;
      around(p.x, p.y, hw + CLOSE + 6, (q, k) => {
        if (onRoad[k] || deck[k] === 2 || apart(q.d, p.d) <= 8 || lap(p, q)) return;
        const dx = q.x - p.x, dy = q.y - p.y, off = (dx * ca - dy * sa) * s;
        if (off <= 0 || Math.abs(dx * sa + dy * ca) > 1.8) return;
        const far = off - hw - q.q.w / 2;
        if (far < best) { best = far; o.leg = { far: Math.max(0.05, far), up: q.z - p.z }; }
      });
      if (o.leg && o.leg.far > CLOSE) o.leg = null;
      // Inside a tight bend the stretch across can lie aslant: its asphalt begins gap m out (road.js).
      if (!o.leg && p.gap[e] && p.gap[e] < CLOSE) o.leg = { far: Math.max(0.05, p.gap[e]), up: 2 * p.rise[e] };
      o.meets = !!o.leg; // its end is the side of another stretch
      // Where the two touch they are one surface: no kerb nor lip between.
      if (o.leg && o.leg.far < 0.8 && Math.abs(o.leg.up) < 1) o.open = o.hard = true;
      // Where another stretch comes nearer (the other leg of a hairpin, a junction of ours with ours), the ground is that one's.
      // How much room there is for a face is how much there is for some metres along.
      if (!o.leg && nearer[e][n] <= o.to) { o.to = nearer[e][n] + 0.2; o.short = o.meets = true; }
      o.room = Math.min(...[-2, -1, 0, 1, 2].map(k => nearer[e][n + k] ?? Infinity)) - 0.4;
      // Cut short under a bridge of our own, or in a sunken road: there the land beyond comes up from its end no steeper than so (small.js).
      const cut = o.short || o.leg?.up > 1;
      o.short &&= !!p.bank;
      if (cut) around(p.x, p.y, 12, (_, k) => { o.short ||= deck[k] === 2; });
      const z = (o.z = surface(p, s * hw));
      const at = m => { const [x, y] = across(p, s * (hw + m)); return base(x, y, hw + m, n) - z; };
      // Up to the paving of a quay, or as near its wall as that leaves room for a pavement.
      if (!o.deck && quayAt) for (let m = 0.5; m <= o.to; m += 0.25) {
        const quay = quayAt(...across(p, s * (hw + m)));
        if (quay && quay[0] < (m < PAVEMENT + 0.6 ? 0.8 : quay[3] + (Math.abs(quay[1] - o.z) < LEVEL ? MORE : 0))) { o.to = m; o.quay = true; break; }
      }
      // Also just beyond its end: it does not stand over the water as a step there.
      if (!o.deck && !o.quay) for (let m = 1; m <= o.to + (o.to === OUT ? 2 : 0); m += 1) {
        const [x, y] = across(p, s * (hw + m));
        const level = waterAt(x, y);
        if (level !== null) { o.shore = Math.max(1.6, m); o.level = level - z; break; }
      }
      for (let m = 0.4; m <= o.to; m += 0.5) {
        const at = across(p, s * (hw + m));
        // One between this side and the next is by both.
        if (small.offWay(...at, ROAD_STEP / 2)) continue;
        o.by ??= m;
        if (small.offWay(...at, 0.25)) continue;
        if (!o.way) o.way = [m, m]; else o.way[1] = m;
      }
      if (o.leg) {
        if (o.leg.up > 1) o.to = Math.min(o.to, 0.9);
        else if (o.leg.up < -1) o.to = Math.min(o.to, Math.max(0.9, o.leg.far - 0.6));
        else o.to = Math.min(o.to, o.leg.far / 2);
      }
      // Never on the asphalt of the stretch across a hairpin; where ours is one surface with that, the side has no width.
      o.to = Math.min(o.to, Math.max(0.05, p.gap[e]));
      if (folded(p, e)) Object.assign(o, { leg: null, hard: true, seam: true });
      // On a side cut short there is no room for a face: the land comes up from the road no steeper than so.
      o.at = o.short && o.to < 3.2 ? m => Math.min(at(m), 1.1 * Math.max(0, m - 0.6)) : at;
      o.up = o.leg ? (o.leg.up > 1 ? -0.1 : o.leg.up < -1 ? o.leg.up - 0.05 : o.leg.up / 2) : o.at(o.to);
    }
  });
  // A shore runs on beside the road, where the map's cells have it in steps: evened out, and never nearer than the land goes, so
  // that none of it is left out in the water.
  const round = [...Array(2 * SHORE + 1).keys()].map(k => k - SHORE);
  for (const e of [0, 1]) {
    const its = beside.map(r => r[e]), far = its.map((_, n) => Math.max(...round.map(k => its[n + k]).map(q => (q && !q.deck ? q.shore || OUT : 0))));
    its.forEach((o, n) => {
      if (!o || o.deck || o.leg || o.open) return;
      // With another road between ours and the water the land lies as it does, up to there.
      if (o.way) { if (o.shore) Object.assign(o, { to: Math.min(o.to, o.shore), up: o.level, path: true }); return; }
      let to = 0, level = 0, all = 0, wets = 0;
      for (const k of round) {
        const q = its[n + k], by = SHORE + 1 - Math.abs(k);
        if (!q || q.deck) continue;
        to += by * far[n + k]; all += by;
        if (q.shore) { level += by * q.level; wets += by; }
      }
      if (wets <= all / 3) return;
      // At the ends of a shore its side comes up to the land's.
      const end = Math.min(o.to, to / all), up = level / wets;
      Object.assign(o, { water: true, to: end, up: up + Math.max(0, o.at(end) - up) * smooth(2 / 3, 1 / 3, wets / all) });
    });
  }
  // Where a house stands by the road, its door at the street: no wall before it.
  const fronts = [new Uint8Array(N), new Uint8Array(N)];
  for (const [x, y, len, wid] of world.houses || []) {
    const n = small.sample(x, y);
    if (n < 0) continue;
    const p = road[n], off = (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir), r = Math.max(len, wid) / 2;
    const wide = Math.ceil(r / ROAD_STEP) + 1, by = Math.abs(off) - Math.min(len, wid) / 2 < p.q.w / 2 + 6;
    if (by) fronts[off > 0 ? 1 : 0].fill(1, Math.max(0, n - wide), n + wide + 1);
  }
  // Runs along the road: fn(list of a side's) for each side.
  const along = fn => { for (const e of [0, 1]) fn(beside.map(r => r[e])); };
  // Another road within its first metres that runs along with ours lies on our side of it; any other on the land's small cells,
  // which it follows, so there ours ends before it, as do the sides just before and after that: what lies between them is one ground.
  along(list => {
    const far = list.map(o => o?.way?.[1] ?? 99);
    list.forEach((o, n) => {
      if (!o?.way) return;
      o.along = !road[n].has.track && far[n] <= 4.5 && [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].every(k => Math.abs((far[n + k] ?? 99) - far[n]) < 0.8);
    });
    list.forEach((o, n) => {
      if (!o || o.deck || o.leg || o.s === road[n].has.track) return;
      const from = Math.min(...[-1, 0, 1].map(k => [list[n + k], k]).map(([q, k]) => (q?.by && !q.along ? (k ? q.way?.[0] : q.by) ?? Infinity : Infinity))) - 0.3;
      // Outside a track's wall the land is down at once.
      const least = road[n].has.track ? 1 : MOUTH;
      if (from < o.to) Object.assign(o, { to: Math.min(o.to, Math.max(least, from)), cut: true, shut: from < least });
    });
    // Nor does a lone one between two such reach out further than they do: it would stand there as a spike.
    const cut = list.map(o => !!o?.cut);
    list.forEach((o, n) => {
      if (!o || cut[n] || o.deck || o.leg || road[n].has.track || !cut[n - 1] || !cut[n + 1]) return;
      Object.assign(o, { to: Math.min(o.to, Math.max(list[n - 1].to, list[n + 1].to)), cut: true });
    });
  });
  const roomOf = o => Math.min(o.to, o.room);
  // How high the face or the bank beside it is: where a hill road was cut into the slope, a low face that holds the slope's foot, and as
  // much higher as that rises more than a slope lies (up); where it falls away, a wall or a bank down. Even along the road, so it comes
  // and goes slowly.
  const low = (n, o) => FACE_LOW[0] + (FACE_LOW[1] - FACE_LOW[0]) * noise(road[n].m, o.s * 71 + 9, 110);
  along(list => {
    const raw = list.map((o, n) => {
      if (!o || o.deck || o.open || o.path || (roomOf(o) < LEAST && !o.water && !(o.leg?.up < -1)) || (o.town && fronts[o.s > 0 ? 1 : 0][n])) return 0;
      if (o.leg) return o.leg.up < -1 ? o.up : 0;
      // Not on the inside of a hairpin; nor where another road goes up through it, only beyond one that runs along with ours.
      if (road[n].bend * o.s > 0.045 || o.cut) return 0;
      if (road[n].has.dike?.[o.s > 0 ? 1 : 0] || road[n].has.track) return 0; // a slope from its foot on; or a wall of its own
      if (o.up > 1.1 && banked(n, o)) return Math.min(5.2, o.up * 0.72);
      if (o.up > 1.1 && hill) return Math.min(o.town ? 2.2 : FACE_MOST, o.up * 0.72, Math.max(low(n, o), o.up - LIES * (roomOf(o) - 1)));
      if (o.up < -1 && o.water) return o.up; // down to it, and level from there on
      if (o.up < -1) return Math.max(o.town ? -2.2 : -7, o.up * 0.9);
      return 0;
    });
    list.forEach((o, n) => {
      if (!o || o.deck || o.open || o.seam) return;
      let t = 0, w = 0;
      for (let k = -4; k <= 4; k++) if (list[n + k]) { const q = 5 - Math.abs(k); t += raw[n + k] * q; w += q; }
      let h = o.leg?.up < -1 ? raw[n] : t / w;
      if (h > 0) h *= 0.8 + 0.36 * noise(road[n].m, o.s * 40, 14) + 0.16 * noise(road[n].m, o.s * 40, 4);
      o.shut ||= o.path || (roomOf(o) < LEAST && h > 0);
      o.h = o.shut ? 0 : h;
    });
    // At its ends it comes up from nothing, not at once: beside a street's mouth, at a bridge, where there is no room for it or the
    // land beside the road lies level, and where a face up goes over into one down.
    for (const o of list) if (o && Math.abs(o.h) < 0.35) o.h = 0;
    // street: that is the mouth of one.
    for (const by of [1, -1]) for (let i = 0, most = Infinity, last = null, street = false; i < N; i++) {
      const o = list[by > 0 ? i : N - 1 - i];
      if (o?.open) [most, street] = [-ENDS * ROAD_STEP, true];
      else if (!o?.h || o.deck || o.shut || last?.h * o.h < 0) [most, street] = [0, false];
      else most += ENDS * ROAD_STEP;
      last = o;
      if (!o) continue;
      if (!(o.most <= most)) Object.assign(o, { most, street });
      if (Math.abs(o.h) > most) o.h = Math.sign(o.h) * most;
    }
  });
  // Where the map has a wall along our road, on our side of it: what stands there is a wall.
  for (const [kind, pts] of world.lines || []) if (WALLS.has(kind)) for (let i = 1; i < pts.length; i++) {
    const [[x0, y0], [x1, y1]] = [pts[i - 1], pts[i]], l = Math.hypot(x1 - x0, y1 - y0);
    for (let m = 0; m < l; m += ROAD_STEP / 2) {
      const x = x0 + ((x1 - x0) * m) / l, y = y0 + ((y1 - y0) * m) / l, n = small.sample(x, y), p = road[n];
      if (n < 0 || Math.abs((x1 - x0) * Math.sin(p.dir) + (y1 - y0) * Math.cos(p.dir)) < 0.85 * l) continue;
      const off = (x - p.x) * p.ca - (y - p.y) * p.sa, e = off > 0 ? 1 : 0;
      if (Math.abs(off) - p.q.w / 2 <= beside[n][e]?.to) for (const k of [n - 1, n, n + 1]) if (beside[k]?.[e]) beside[k][e].walled = true;
    }
  }
  // Of what a face is: a wall of stone, rock, or earth (looks.js's or the stretch's cut), a piece at a time.
  const cutOf = n => road[n].has.cut || S.cut;
  // One that nowhere gets a metre high is a bank of earth.
  along(list => {
    for (let a = 0; a < N;) {
      const up = Math.sign(list[a]?.h || 0);
      let b = a, most = 0;
      for (; b < N && Math.sign(list[b]?.h || 0) === up; b++) most = Math.max(most, Math.abs(list[b]?.h || 0));
      for (; a < b; a++) {
        const o = list[a], r = Math.min(0.999, Math.max(0, (noise(road[a].m, (o?.s || 0) * 77 + 13, 90) - 0.5) * 1.5 + 0.5)), cut = cutOf(a);
        if (!up) continue;
        const wall = up < 0 ? (road[a].has.rail.of === 'wall' ? 0.6 : 0.25) : cut.wall, steep = (up < 0 && (o.leg || o.water) && (o.to - 1.2) / -o.h < 0.7) || roomOf(o) < 3.2;
        // One builds no wall over the road higher than need be: what stands higher there is as the slope is, unless the stretch says so.
        const own = !!road[a].has.cut, built = steep || (r < wall && (up < 0 || own || o.h < WALL_MOST));
        // And no bank of earth stands where there is no room for it to lie back.
        const rock = cut.rock && (r < wall + cut.rock || (up > 0 && !own && roomOf(o) - 1 < 0.7 * o.h));
        o.of = o.town || o.walled ? 'wall' : most < 1 || (banked(a, o) && !own) ? 'earth' : built ? 'wall' : rock ? 'rock' : 'earth';
      }
    }
  });
  // No scrap of one: under FACE_LEAST m it is as the face before it or after it, and a wall that stands alone what most of the land's faces are.
  along(list => {
    for (let a = 0; a < N;) {
      let b = a;
      while (b + 1 < N && list[b + 1]?.of === list[a]?.of) b++;
      const o = list[a], alone = o?.of === 'wall' ? (cutOf(a).rock * 2 > 1 - cutOf(a).wall ? 'rock' : 'earth') : o?.of;
      if (o?.of && !o.town && (b - a) * ROAD_STEP < FACE_LEAST) {
        const of = list[a - 1]?.of || list[b + 1]?.of || alone;
        for (let n = a; n <= b; n++) list[n].of = of;
      }
      a = b + 1;
    }
  });
  // The top of a wall runs on evenly, where rock and earth go up and down, and at its ends to theirs.
  along(list => {
    const was = list.map(o => o?.h || 0);
    list.forEach((o, n) => {
      if (o?.of !== 'wall' || !o.h || o.leg) return;
      let t = 0, w = 0;
      for (let k = -EVEN; k <= EVEN; k++) if (was[n + k] * o.h > 0) { const q = EVEN + 1 - Math.abs(k); t += Math.abs(was[n + k]) * q; w += q; }
      o.h = Math.sign(o.h) * Math.min(t / w, o.most);
    });
  });
  // Where two kinds meet, the firmer goes on along the foot of the other, and comes down to the ground as far on as it is high (faces.js):
  // toe: [what it is of, how high it still stands, m].
  along(list => {
    for (const by of [1, -1]) for (let i = 0, last = null; i < N; i++) {
      const o = list[by > 0 ? i : N - 1 - i], was = last;
      last = o;
      if (!(was?.h * o?.h > 0)) continue;
      const [of, high] = FIRM[was.of] > FIRM[o.of] ? [was.of, Math.abs(was.h)] : was.toe || [o.of, 0], left = high - ROAD_STEP;
      if (left > 0 && FIRM[of] > FIRM[o.of] && !(o.toe?.[1] > left)) o.toe = [of, left];
    }
  });
  // How far each leans back, m a m up, and where its foot is, m from the asphalt's edge (beyond a road that runs along in
  // it): a bank rises to the wall it comes to over some metres, and a wall goes round behind that road, not with a twist at once.
  along(list => {
    list.forEach((o, n) => { if (o) o.foot = Math.max(o.h < 0 ? 1.05 : 0.55 + 0.35 * noise(road[n].m, o.s * 33, 12), o.along && o.h ? o.way[1] + 0.5 : 0); });
    for (const o of list) if (o) o.lean = !o.h ? 1 : o.water && o.h < 0 ? 1.15 : o.of === 'wall' ? 0.12 : o.of === 'rock' ? 0.24 : o.h > 0 ? 1 : 1.15;
    for (const by of [1, -1]) for (let i = 0, last = null; i < N; i++) {
      const o = list[by > 0 ? i : N - 1 - i];
      if (last?.h * o?.h > 0) { o.lean = Math.min(o.lean, last.lean + TWIST); o.foot = Math.max(o.foot, last.foot - ROUND); }
      last = o;
    }
  });
  // A ditch beside the road, on runs of 40 m or more where nothing else is and the road hardly climbs: where the map has one there, and
  // along the fields of the low lands.
  if (detail > 0) along(list => {
    const ok = list.map((o, n) => {
      if (!o || o.deck || o.open || o.town || o.leg || o.water || o.way || o.to < 7 || Math.abs(o.up) > 1.2 || Math.hypot(road[n].up[0], road[n].up[1]) > 0.04 * EX) return false;
      if (ditched[o.s > 0 ? 1 : 0][n]) return true;
      const k = cls.nearest(...across(road[n], o.s * (road[n].q.w / 2 + 6))), j = cls.nearest(...across(road[n], o.s * (road[n].q.w / 2 + 3)));
      return [FARM, MEADOW, GRASS].includes(k) && ![FOREST, TOWN, PAVED, HEATH].includes(j) && noise(road[n].m, o.s * 31 + 5, 260) < S.ditches;
    });
    for (let a = 0; a < N;) {
      if (!ok[a]) { a++; continue; }
      let b = a;
      while (b + 1 < N && ok[b + 1]) b++;
      if ((b - a) * ROAD_STEP >= 40) for (let n = a; n <= b; n++)
        list[n].ditch = smooth(0, 5, Math.min(n - a, b - n)) * (0.6 + 0.35 * noise(road[n].m, list[n].s * 9, 40));
      a = b + 1;
    }
  });

  // The points of a side: E m out from the asphalt's edge, Z their height.
  const zero = () => ({ E: new Float32Array(COLUMNS), Z: new Float32Array(COLUMNS) });
  for (let n = 0; n < N; n++) for (const e of [0, 1]) if (beside[n][e]) lay(beside[n][e], road[n], n, e);
  function lay(o, p, n, e) {
    const { E, Z } = zero(), z = o.z, to = o.to;
    // An old edge wanders: broken off here, a hand of tar further out there.
    o.out = o.hard || o.deck || o.leg ? 0 : (noise(p.m, o.s * 50 + 3, 5) - 0.5) * 0.24;
    o.E = E; o.Z = Z;
    const set = (j, m, up) => { E[j] = m; Z[j] = z + up; };
    set(EDGE, 0, 0);
    if (o.deck) { for (let j = 1; j < COLUMNS; j++) set(j, 0.05, 0); return; }
    if (o.seam) { for (let j = 1; j < COLUMNS; j++) set(j, 0.005 * j, j < LAST ? -0.03 : -1); return; }
    // Its last point, well under the ground beyond its end.
    const dive = () => set(LAST, to + 0.4, (o.leg || o.water ? o.up : Math.min(o.at(to), o.at(to + 0.4))) - 1);
    // From point j on over the land, from u above the edge there: what j is off the land it loses on the way to its end.
    const landOn = (j0, u) => {
      const m0 = E[j0], off = u - (o.leg ? u : o.at(m0)), end = o.leg || o.water ? o.up : o.at(to);
      for (let j = j0 + 1; j < LAST; j++) {
        const t = (j - j0) / (LAST - 1 - j0), m = m0 + (to - m0) * t ** 1.35;
        // Where only a corner of the water comes up to it, the land beyond that is not lifted as far as the water lies low.
        const l = o.leg || o.water ? u + (end - u) * t : Math.min(o.at(m) + off * (1 - smooth(m0, to, m)), Math.max(u, o.at(m)) + 0.3);
        // Behind a face it goes on up from its top, or down from its foot, as evenly at least as straight to its end: no trench lies there.
        const line = u + ((end - u) * (m - m0)) / Math.max(0.1, to - m0);
        set(j, m, o.h < 0 ? Math.min(l, line) : o.h > 0 ? Math.max(l, line) : l);
      }
      dive();
    };
    if (p.has.track) { layTrack(o, o.s === p.has.track, set, landOn); return; }
    if (o.town && !o.open) {
      // Up to another road that runs along it, which lies as low as ours.
      const by = o.along || (o.way && o.way[0] < PAVEMENT + 1), wide = Math.min(PAVEMENT, Math.max(0.3, Math.min(to, by ? o.way[0] + 0.1 : Infinity) - 0.5));
      set(LIP, 0.012, KERB - 0.025); set(SHOULDER, 0.04, KERB); set(FOOT, 0.16, KERB + 0.004); set(TOP, wide, KERB + 0.025);
      // Behind the pavement the garden, or a wall where the land rises or falls; behind another road the same, that lies on our side of it.
      o.face = TOP + 1;
      if (by) {
        const from = o.way[1] + 0.5;
        set(TOP + 1, wide + 0.1, -0.05);
        if (!o.along || !o.h || from > to - 1) { landOn(TOP + 1, -0.05); return; }
        o.face = TOP + 2;
        set(TOP + 2, from, -0.05); set(TOP + 3, from + 0.1 + 0.1 * Math.abs(o.h), o.h - 0.05);
        landOn(TOP + 3, o.h - 0.05);
        return;
      }
      set(TOP + 1, wide + 0.06, KERB + 0.01);
      set(TOP + 2, wide + 0.1 + 0.1 * Math.abs(o.h), KERB + 0.01 + o.h);
      landOn(TOP + 2, KERB + 0.01 + o.h);
      return;
    }
    // In a junction's mouth the other road's edge lies on ours: no lip.
    const lip = o.open ? 0.01 : 0.035, sh = Math.min(0.42 + 0.2 * noise(p.m, o.s * 20, 9), to * 0.5);
    set(LIP, Math.min(0.05, to * 0.3), -lip);
    set(SHOULDER, sh, -lip - 0.02 * !o.open);
    if (o.ditch > 0) {
      // Its bank, the water's edge, its middle, and up again to the field.
      const v = 1.5 + 0.5 * noise(p.m, o.s * 60, 30), u = o.at(v) * 0.5 - 0.06, deep = o.ditch, wide = 0.5 + 0.2 * noise(p.m, o.s * 70, 16);
      [[v, u], [v + 0.8, u - deep], [v + 0.8 + wide, u - deep - 0.02], [v + 0.8 + 2 * wide, u - deep]].forEach(([m, z2], k) => set(FOOT + k, m, z2));
      const w = v + 1.7 + 2 * wide;
      set(LAST - 2, w, o.at(w));
      set(LAST - 1, to, o.at(to));
      dive();
      return;
    }
    // At its end by a street's mouth it turns away from ours, up to where it is nothing.
    const turn = o.street && [-1, 0, 1].some(k => beside[n + k]?.[e]?.h > 0) ? 1.8 * Math.max(0, 1 - o.most / 3) : 0;
    set(FOOT, Math.max(Math.min(o.foot + turn, to * 0.75), sh + 0.02), -lip - 0.045);
    if (o.h) {
      const high = Math.abs(o.h), room = Math.max(0.1, to - E[FOOT] - 0.3), shore = o.water && o.h < 0;
      const lean = Math.min(room, high * o.lean);
      // That of a shore is by the water.
      if (shore) E[FOOT] += room - lean;
      // A bank of earth goes down no steeper than it lies, so not as deep.
      const h = o.of === 'earth' && o.h < 0 && !o.leg && !shore ? Math.max(o.h, -lean / o.lean) : o.h;
      set(TOP, E[FOOT] + lean, h - lip - 0.045);
      landOn(TOP, h - lip - 0.045);
    } else {
      set(TOP, E[FOOT] + 0.03, -lip - 0.05);
      landOn(TOP, -lip - 0.05);
      if (o.way && !o.leg) upTo(o, p);
    }
  }
  // Up to the edge of another road that lies close beside ours it goes on level, as one verge, and only from there down under that: the
  // first of its points under it (strip) comes back to that edge.
  function upTo(o, p) {
    const { E, Z } = o, hw = p.reach[o.s > 0 ? 1 : 0], off = m => small.offWay(...across(p, o.s * (hw + m)), -0.02);
    let [m0, m1] = [0, Math.min(STRIP, o.way[0] + 0.5)];
    if (!off(m0) || off(m1)) return;
    for (let k = 0; k < 6; k++) { const m = (m0 + m1) / 2; if (off(m)) m0 = m; else m1 = m; }
    const j = E.findIndex(m => m > m0), i = j - 1;
    if (j > TOP + 2) return;
    Z[j] = Z[i] + ((Z[j] - Z[i]) * (m0 - E[i])) / (E[j] - E[i]);
    E[j] = m0;
    o.strip = j;
  }

  // A stream that comes under the road has its bed in its sides too, up to the shoulder.
  for (let n = 0; n < N; n++) for (const o of beside[n]) if (o && !o.deck && !o.town) for (let j = FOOT; j <= LAST; j++) {
    o.Z[j] += (bedAt(...across(road[n], o.s * (road[n].q.w / 2 + o.E[j])), o.Z[j]) - o.Z[j]) * smooth(0.5, 1.6, o.E[j]);
  }

  // How high the road and its sides lie at (x, y): null where that is the land's.
  const level = (o, m) => {
    const { E, Z } = o;
    if (m <= 0) return null;
    for (let j = 1; j < LAST; j++) if (m <= E[j]) { const t = E[j] > E[j - 1] ? (m - E[j - 1]) / (E[j] - E[j - 1]) : 1; return Z[j - 1] + (Z[j] - Z[j - 1]) * t; }
    return null;
  };
  const topAt = (x, y) => {
    const n = small.sample(x, y);
    if (n < 0) return null;
    const p = road[n], dx = x - p.x, dy = y - p.y, f = (dx * Math.sin(p.dir) + dy * Math.cos(p.dir)) / ROAD_STEP;
    if (past(n, x, y) > 0) return null;
    const m = Math.min(N - 1, Math.max(0, n + (f < 0 ? -1 : 1)));
    const t = Math.min(1, Math.abs(f)), one = k => {
      if (deck[k]) return null; // what is under a bridge
      const q = road[k], off = (x - q.x) * Math.cos(q.dir) - (y - q.y) * Math.sin(q.dir), hw = q.q.w / 2, o = beside[k][off > 0 ? 1 : 0];
      if (Math.abs(off) <= hw) return surface(q, off);
      return !o || o.deck ? null : level(o, Math.abs(off) - hw);
    };
    const a = one(n), b = beside[m][0] ? one(m) : null;
    return a === null ? null : b === null ? a : a + (b - a) * t;
  };
  Object.assign(W, { beside, topAt, sideBase: base, levelOf: (o, m) => level(o, m) ?? o.z });
}

// Where a rail or a low wall stands beside the road: what its country has, where the land falls FALL m or more, not
// inside a hairpin, no scrap of one, and no short gap in one. rails[side][n]: 0, or how much of it is there, to 1 (its ends).
export function planRails(W) {
  const { road, beside, hill, mouth, deck, onRoad, small } = W, N = road.length;
  const rails = [0, 1].map(e => {
    const list = road.map((p, n) => {
      const o = beside[n][e];
      if (!o || onRoad[n] || deck[n] || o.deck || mouth[e][n]) return false;
      if (!p.has.rail.of) return false;
      if (o.town) return o.h < -1;
      // As the stretch has it on this side, also where it is flat, and a barrier before a face too; else where it falls away.
      if (p.has.rail.side !== undefined) return (p.has.rail.side || o.s) === o.s && (!(o.h > 0) || p.has.rail.of === 'barrier') && !o.leg && !o.way;
      if (!p.q.edge && !(p.q.w > 5 && o.up < -FALL)) return false;
      if (!hill && !o.water && !o.path) return false;
      if (p.bend * o.s > 0.045) return false;
      if (o.leg) return o.leg.up < -2.2 && o.leg.far < 12;
      return o.up < -FALL || ((o.water || o.path) && o.up < -1);
    });
    const fill = (value, most) => {
      for (let a = 0; a < N;) {
        if (list[a] !== value) { a++; continue; }
        let b = a;
        while (b + 1 < N && list[b + 1] === value) b++;
        let held = false; // a gap that has to stay
        for (let n = a; n <= b && !value; n++) held ||= !beside[n][e] || beside[n][e].deck || mouth[e][n] || onRoad[n] || road[n].bend * beside[n][e].s > 0.045;
        if ((b - a + 1) * ROAD_STEP < most && a > 0 && b < N - 1 && !held) for (let n = a; n <= b; n++) list[n] = !value;
        a = b + 1;
      }
    };
    fill(false, RAIL_GAP);
    fill(true, RAIL_LEAST);
    const out = new Float32Array(N);
    for (let n = 0; n < N; n++) if (list[n]) { let k = 0; while (k < 3 && list[n - k - 1] && list[n + k + 1]) k++; out[n] = [0.25, 0.8, 1, 1][k]; }
    return out;
  });
  // Our side at (x, y): o, m from the asphalt's edge, and whether it has a rail there; or null.
  const sideAt = (x, y) => {
    const n = small.sample(x, y), p = road[n];
    if (!p) return null;
    const off = (x - p.x) * p.ca - (y - p.y) * p.sa, e = off > 0 ? 1 : 0, o = beside[n][e];
    return o?.E ? { o, m: Math.abs(off) - p.q.w / 2, rail: rails[e][n] > 0 } : null;
  };
  // How far behind what holds the land beside our road (x, y) is, m: less than 0 before it or on it, Infinity where nothing does.
  const behind = (x, y) => { const s = sideAt(x, y); return s?.o.h ? s.m - s.o.E[s.o.face + 1] : Infinity; };
  // Whether a line of the map's, of this kind, is by that or by our rail: a wall or a rail there is that one, and nothing stands on its face.
  const onFace = (kind, x, y) => {
    if (!HOLDS.has(kind)) return behind(x, y) < 0.3;
    const s = sideAt(x, y);
    return !!s && s.m < s.o.to + 1 && (s.o.h !== 0 || s.rail);
  };
  Object.assign(W, { rails, behind, onFace });
}

