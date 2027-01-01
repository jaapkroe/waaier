// The track of a velodrome (docs/world3d.md, "The track of a velodrome"), where stretches.js says that ours runs on one: of concrete,
// banked more in its bends than along its straights, with its lines, a flat strip inside it and a wall outside.
import { CONCRETE_MAT, MAT, PAINT_MAT, PITCH } from './land.js';
import { ROAD_STEP } from './levels.js';
import { hex, smooth, wrap } from './maths.js';

// How it looks, as lookOf has it: m wide, its colour and its material; where none of the country's lines lie (classes.js).
export const TRACK = { w: 6.8, colour: '#c9b3a0', mat: 'asphalt', mid: false, edge: false };
// m a m up to the outside: along a straight, and in a bend of ROUND m or less; which comes and goes over RAMP m each way.
const FLAT = 0.1, STEEP = 0.4, ROUND = 45, RAMP = 15;
// The wall round it, m high; the strip inside it, m wide; the bank of earth behind it: how much lower than the wall, and level for so
// many m; and over how many m a road rises to it.
const WALL = 0.9, INSIDE = 3.4, UNDER = 0.3, LEVEL = 4, UP = 10;
const PALE = hex('#d5d2c9'), APRON = hex('#6d4244');
// The blue strip along its inner edge, m wide, and the lines: m from that edge, m wide, colour.
export const BLUE = { w: 0.9, c: hex('#4fb4d2') };
const LINES = [[1.15, 0.06, hex('#2c2b2a')], [1.95, 0.06, hex('#8d3a3c')], [3.5, 0.06, hex('#6fa9bd')]];

// How steeply it goes up to the outside at each sample of the road, 0 where it is no track, by how sharply it turns there.
export const BENDS = 0.15; // and from so steeply on it is in a bend
export function slopesOf({ road }) {
  const at = n => road[Math.min(road.length - 1, Math.max(0, n))], k = Math.round(RAMP / ROAD_STEP);
  return road.map((p, n) => {
    if (!p.has.track) return 0;
    // Only as it turns about its middle: not as one comes onto it. The middle one of three, as the line has a kink where laps part.
    const [, turn] = [-3, 0, 3].map(i => p.has.track * wrap(at(n + i + k).dir - at(n + i - k).dir)).sort((a, b) => a - b);
    return FLAT + (STEEP - FLAT) * smooth(0, 1 / ROUND, turn / (2 * RAMP));
  });
}

// Our road where it comes onto a track, or leaves one, over its outer edge: [{ n, off, up }], off m beyond that edge (less than 0: on the track),
// and lifted up m to lie on it there, or a little under it, and over UP m on the way to it.
export function ontoTrack(W) {
  const { road } = W, slopes = slopesOf(W), out = [];
  road.forEach((t, k) => {
    if (t.has.track) for (const way of [-1, 1]) for (let n = k + way, least; road[n] && !road[n].has.track; n += way) {
      const p = road[n];
      least = { d: Infinity };
      road.forEach((q, m) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (q.has.track && d < least.d) least = { d, m, q }; });
      const { q, m } = least, off = -q.has.track * ((p.x - q.x) * q.ca - (p.y - q.y) * q.sa) - q.q.w / 2, c = slopes[m];
      if (off > UP) break;
      out.push({ n, off, up: off < 0 ? c * (q.q.w + off) - 0.03 : c * q.q.w * smooth(UP, 0, off) });
    }
  });
  return out;
}

// The bank of earth outside it, over its own land, off m from its edge, where that edge stands `high` m over that land.
export const moundAt = (high, off) => Math.max(0, Math.min(1, 1 + (LEVEL - off) / (2 * high))) * (high + WALL - UNDER);

// The land within it is a field of grass, whatever the map has there: into `data`, the classes of cls.
export function infield({ road, cls }, data) {
  for (const p of road) if (p.has.track) for (let o = p.q.w / 2; o < ROUND; o += cls.cell / 2) {
    const i = Math.floor((p.x + p.ca * p.has.track * o - cls.x0) / cls.cell), j = Math.floor((cls.y1 - p.y + p.sa * p.has.track * o) / cls.cell);
    if (i >= 0 && j >= 0 && i < cls.w && j < cls.h) data[j * cls.w + i] = PITCH;
  }
}

// The points of a side of it (sides.js's lay): inside (o.s is the side the land in its middle lies), or outside, where it is open at a gate. set(j, m, up), and land(j, up)
// from point j on over the land.
export const layTrack = (o, inside, set, land) => {
  const wide = Math.min(INSIDE, o.to * 0.8);
  const points = inside ? [[0.02, 0], [0.04, 0], [wide, -0.02], [wide + 0.05, -0.06]]
    : o.open ? [[0.02, 0], [0.18, 0], [0.2, 0]] : [[0.02, WALL], [0.18, WALL], [0.2, WALL - UNDER]];
  points.forEach(([m, up], k) => set(k + 1, m, up));
  land(points.length, points.at(-1)[1]);
};
// What its point j is of: [colour, material], or null where that is the land's.
export const trackOf = (inside, j) => (inside ? j <= 3 && [APRON, MAT.asphalt] : j <= 2 && [PALE, CONCRETE_MAT]) || null;

// Its lines, from one stop of our road to the next (road.js's cutRoad).
export function drawTrack({ stops, twice, ours, surface, across, blockAt, meshOf, grow }) {
  for (let i = 0; i + 1 < stops.length; i++) {
    const [P, Q] = [stops[i], stops[i + 1]], A = P.p, B = Q.p, s = A.has.track;
    if (!s || B.has.track !== s || (twice[P.n] && twice[Q.n]) || !ours(A.d)) continue;
    const b = blockAt((A.x + B.x) / 2, (A.y + B.y) / 2), m = meshOf(b, 'mark');
    for (const [from, wide, c] of LINES) {
      const ends = [-1, 1].map(e => s * (A.q.w / 2 - from) + (e * wide) / 2);
      m.quad(...[[A, 0], [A, 1], [B, 1], [B, 0]].map(([p, k]) => {
        const at = [...across(p, ends[k]), surface(p, ends[k]) + 0.005];
        grow(b, ...at);
        return m.v(...at, p.up, c, PAINT_MAT, 1, k, 1);
      }));
    }
  }
}
