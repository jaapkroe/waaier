// What shows who explores (engine/explore.js) the way in the 3D world (world3d.js): from just before a junction the way one takes, a band
// on the road that turns with it, with small arrows in it; at the junction a white arrow for each other way on; and the barrier across the
// road where it ends and one turns round. None of it is part of the world that is built: it goes by the road as it is chosen now.
import { acrossAt } from '../engine/seen.js';
import { hex, smooth } from '../engine/world/maths.js';
import { GUIDE_FS, GUIDE_VS } from './shaders/guide.js';

const WIDE = 0.35;       // m: half of the band
const BAND = [20, 10];   // m before the junction that it begins, and past where the ways part that it ends
const FADE = 4;          // m at either end over which it comes and goes
const SEEN = [55, 40];   // m before the junction that all of it begins to show, and does
// An arrow for another way on, as if that went straight on, from the middle of the junction: the corners of its triangles, [aside, on],
// in parts of how far it reaches across the road and along it: long, as any on a road, for who looks along it.
const REACH = [2.4, 6.5]; // m
const ARROW = [[-0.06, 0.25], [0.06, 0.25], [0.06, 0.68], [-0.06, 0.25], [0.06, 0.68], [-0.06, 0.68], [-0.22, 0.62], [0.22, 0.62], [0, 1]];
const PAST = 30;         // m past the barrier that it still stands: one turns round before it
const NUMBERS = 6;       // to a corner: place; how far aside in the band, -1..1, m along, and how much of it shows, or -1 for another way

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
    const out = J ? [...this.#band(on, J), ...this.#others(on, J)] : [];
    this.n = out.length / NUMBERS;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(out), this.gl.DYNAMIC_DRAW);
    this.#barrier(end, end < Infinity ? on : null);
    return true;
  }

  // The corners of the band, a quad to a metre, on the middle of the road, where I do not ride before it.
  #band({ place, from }, { at, to }) {
    const [sx, sy, sz] = place.slip, a = Math.max(from, at - BAND[0]), b = to + BAND[1], n = Math.ceil(b - a), out = [];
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
        out.push(o.x + fx * y + fy * x - sx, o.y + fy * y - fx * x - sy, o.z + up * y - sz, 0, 0, -1);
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
