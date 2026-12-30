// Where the tufts of the lawn stand (view/lawn.js): on grids over the whole land, so that each is where it was when the camera comes
// back, one ring of them after the other round it. docs/world3d.md, "The lawn".
import { TURN } from './drawn.js';
import { LEVELS } from './levels.js';

// From near to far, each on a grid of so many m (cell), up to so far off (to): fewer and wider the further. wide: a blade, m.
const RINGS = [{ cell: 0.17, to: 8, wide: 0.012 }, { cell: 0.36, to: 22, wide: 0.026 }, { cell: 0.75, to: 48, wide: 0.055 }];
export const BLADES = 9; // to a tuft
export const BLADE_TRIS = 3; // to a blade
export const GOES = 0.6; // m the camera goes till they are looked for again
export const COMES = 0.65; // of where a ring ends: from there on the next begins, so that the one goes over into the other

// The rings of a level of detail, [{cell, wide, from, to}].
export function ringsOf(detail) {
  const { lawn, thin } = LEVELS[detail];
  return RINGS.map((r, i) => ({ cell: r.cell * thin, wide: r.wide * thin, from: i ? RINGS[i - 1].to : 0, to: Math.min(r.to, lawn) })).filter(r => r.from < lawn);
}

const own = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };

// Those of a ring the camera may see before it goes GOES m or turns by TURN, put into `out` ({a, n}, as drawn.js's within): where each
// stands, its cell, and a number of its own. half: half as wide as it sees, rad.
export function tufts({ cell, from, to }, cam, half, out) {
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), most = half + TURN + 0.05, least = most < Math.PI ? Math.cos(most) : -2, far = to + GOES, by = from * COMES - GOES;
  for (let j = Math.floor((cam.y - far) / cell); j <= (cam.y + far) / cell; j++) {
    for (let i = Math.floor((cam.x - far) / cell); i <= (cam.x + far) / cell; i++) {
      const x = (i + 0.5) * cell, y = (j + 0.5) * cell, dx = x - cam.x, dy = y - cam.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d > far || d < by || (d > 1.5 && dx * sy + dy * cy < least * d)) continue;
      if (out.n + 4 > out.a.length) { const more = new Float32Array(2 * out.n + 4096); more.set(out.a); out.a = more; }
      out.a[out.n++] = x;
      out.a[out.n++] = y;
      out.a[out.n++] = cell;
      out.a[out.n++] = own(i, j);
    }
  }
  return out;
}
