// What shows who explores (engine/explore.js) the way in the 3D world (world3d.js): some way before a junction a plate on the road with an
// arrow for each way on there, the one taken the clearest; from there on the way one takes, a band on the road that turns with it, with
// small arrows in it; at the junction a white arrow for each other way on; and the barrier across the
// road where it ends and one turns round. None of it is part of the world that is built: it goes by the road as it is chosen now.
import { acrossAt } from '../engine/seen.js';
import { hex, smooth } from '../engine/world/maths.js';
import { GUIDE_FS, GUIDE_VS } from './shaders/guide.js';

const WIDE = 0.35;       // m: half of the band
const BAND = [50, 10];   // m before the junction that it begins, but past the one before that, and past where the ways part that it ends
const FADE = 4;          // m at either end over which it comes and goes
const SEEN = [95, 70];   // m before the junction that all of it begins to show, and does
// An arrow for another way on, as if that went straight on, from the middle of the junction: the corners of its triangles, [aside, on],
// in parts of how far it reaches across the road and along it: long, as any on a road, for who looks along it.
const REACH = [2.4, 6.5]; // m
const ARROW = [[-0.06, 0.25], [0.06, 0.25], [0.06, 0.68], [-0.06, 0.25], [0.06, 0.68], [-0.06, 0.68], [-0.22, 0.62], [0.22, 0.62], [0, 1]];
// The plate: half as wide and as long, m, long as all that is painted on a road to be read from a bike; the rays of its arrows reach so far
// from its middle aside and along; and how thick a ray is and how long its head and half as wide, in parts of that.
const PLATE = { wide: 1.6, long: 13, ray: [1.25, 4.9], thick: 0.13, head: [0.42, 0.34] };
const [PAINT, GREEN, CLEAR, FAINT] = [-1, -2, -3, -4]; // what a corner is of that is no band (shaders/guide.js)
const PAST = 30;         // m past the barrier that it still stands: one turns round before it
const NUMBERS = 6;       // to a corner: place; how far aside in the band, -1..1, m along, and how much of it shows, or one of PAINT .. FAINT

export class Guide {
  // program: as the world's; colour: of the way one takes, '#rrggbb'.
  constructor(gl, program, colour) {
    Object.assign(this, { gl, p: program(GUIDE_VS, GUIDE_FS), taken: hex(colour).map(v => v / 255), n: 0, show: 0, key: '', signs: [] });
    Object.assign(this, { vao: gl.createVertexArray(), buffer: gl.createBuffer() });
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const a of [0, 1]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, NUMBERS * 4, a * 12); }
    gl.bindVertexArray(null);
  }

  // For who rides d m along: what lies on the way (`on`: world3d.js's course). Whether that is another now.
  at(explorer, d, on) {
    const J = explorer.junction(d), end = explorer.end(d, PAST), key = [explorer.parted, J?.at, end, d < end].join();
    this.show = J && J.at < end ? smooth(...SEEN, J.at - d) : 0;
    if (key === this.key && on === this.on) return false;
    Object.assign(this, { key, on });
    const out = J ? [...this.#plate(on, J), ...this.#band(on, J), ...this.#others(on, J)] : [];
    this.n = out.length / NUMBERS;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(out), this.gl.DYNAMIC_DRAW);
    this.#barrier(end, end < Infinity ? on : null);
    return true;
  }

  // Where the way one takes begins to lie on the road, m along, and whether there is room for the plate before the junction.
  #begin({ from }, { at, since }) {
    const a = Math.max(from, at - BAND[0], Math.min(at - FADE, since + BAND[1]));
    return [a, at - a > PLATE.long + FADE];
  }

  // The corners of the plate: itself, then an arrow for each way on, all from its middle, up from its foot; the one taken last, over the others.
  #plate(on, J) {
    const { place, from } = on, [a, room] = this.#begin(on, J), { wide, long, ray: [rx, ry], thick, head: [deep, half] } = PLATE;
    if (!room) return [];
    const [sx, sy, sz] = place.slip, out = [], mid = a + long * 0.46;
    const put = (corners, what) => { for (const [x, y] of corners) { const p = place.on(mid + y * ry - from, x * rx); out.push(p.x - sx, p.y - sy, p.z - sz, 0, 0, what); } };
    const quad = (p, q, r, s, what) => put([p, q, r, p, r, s], what), [w, b, t] = [wide / rx, (a - mid) / ry, (a + long - mid) / ry];
    // In a few pieces, as the road under it may bend.
    for (let i = 0; i < 6; i++) { const [y0, y1] = [i, i + 1].map(k => b + ((t - b) * k) / 6); quad([-w, y0], [w, y0], [w, y1], [-w, y1], GREEN); }
    const arm = (turn, what, k) => {
      const sin = Math.sin((turn / 180) * Math.PI), cos = Math.cos((turn / 180) * Math.PI), at = (u, v) => [u * cos + v * sin, v * cos - u * sin], e = 1 - deep;
      quad(at(-thick * k, 0), at(thick * k, 0), at(thick * k, e), at(-thick * k, e), what);
      put([at(-half * k, e), at(half * k, e), at(0, 1)], what);
    };
    for (const turn of J.others) arm(turn, FAINT, 0.8);
    quad([-thick, b * 0.86], [thick, b * 0.86], [thick, thick], [-thick, thick], CLEAR);
    arm(J.mine, CLEAR, 1);
    return out;
  }

  // The corners of the band, a quad to a metre, on the middle of the road, where I do not ride before it.
  #band(on, J) {
    const { place, from } = on, [sx, sy, sz] = place.slip, [begin, plate] = this.#begin(on, J), a = begin + (plate ? PLATE.long : 0), b = J.to + BAND[1];
    const n = Math.ceil(b - a), out = [];
    const across = i => {
      const m = a + ((b - a) * i) / n, show = Math.min(1, (m - a) / FADE, (b - m) / FADE);
      return [-1, 1].map(e => { const p = place.on(m - from, e * WIDE); return [p.x - sx, p.y - sy, p.z - sz, e, m, show]; });
    };
    for (let i = 0, was = across(0); i < n; i++) { const now = across(i + 1); out.push(...was[0], ...was[1], ...now[1], ...was[0], ...now[1], ...now[0]); was = now; }
    return out;
  }

  // Those of the arrows for the others, on the road as it comes to the junction.
  #others({ place, from }, { at, others }) {
    const [sx, sy, sz] = place.slip, o = place(at - from), q = place(Math.max(0, at - from - 5)), [fx, fy, up] = [Math.sin(q.dir), Math.cos(q.dir), (o.z - q.z) / 5], out = [];
    for (const turn of others) {
      const [sin, cos] = [Math.sin, Math.cos].map(f => f((turn / 180) * Math.PI));
      for (const [a, b] of ARROW) {
        const x = (a * cos + b * sin) * REACH[0], y = (b * cos - a * sin) * REACH[1];
        out.push(o.x + fx * y + fy * x - sx, o.y + fy * y - fx * x - sy, o.z + up * y - sz, 0, 0, PAINT);
      }
    }
    return out;
  }

  // A sign as the world's (signs3d.js), as wide as the road; its picture stays as long as it is as wide.
  #barrier(end, course) {
    const [was] = this.signs;
    this.signs = [];
    if (course) {
      const { place, path, route, from } = course, back = 3, d = end - from, p = place(d - back), q = place(d), [sx, sy, sz] = place.slip;
      const { lo, hi } = acrossAt(path, route, d - back), w = hi - lo + 2.6; // from side to side of the road, and a little over
      const at = { kind: 'end', x: q.x - sx + Math.sin(p.dir) * 0.6, y: q.y - sy + Math.cos(p.dir) * 0.6, z: q.z - sz, dir: p.dir, size: [w, 2.1, 0], left: place.keep < 0 };
      this.signs.push(was?.size[0] === w ? Object.assign(was, at) : at);
    }
    if (was?.map && this.signs[0] !== was) this.gl.deleteTexture(was.map);
  }

  // Draws it, blending on; f: the frame (passes.js).
  draw(f) {
    if (!this.n || !this.show) return;
    const { gl, p } = this;
    f.use(p);
    gl.uniform3f(p.u.uTaken, ...this.taken);
    gl.uniform1f(p.u.uShow, this.show);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.n);
    f.count([this.n / 3]);
  }

  close() {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteVertexArray(this.vao);
    this.#barrier();
  }
}
