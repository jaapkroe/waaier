// What shows who explores (engine/explore.js) the way in the 3D world (world3d.js): the way one will ride, lit on the road round a
// junction, and the barrier across the road where it ends and one turns round. Neither is part of the world that is built: they go
// by the road as it is chosen now.
import { MINE } from '../engine/bunch.js';
import { acrossAt, pathAt } from '../engine/seen.js';
import { hex } from '../engine/world/maths.js';
import { GUIDE_FS, GUIDE_VS } from './shaders/guide.js';

const WIDE = 0.75;       // m: half of the band
const AHEAD = 250;       // m ahead that it is lit at most
const FADE = [12, 12];   // m in which it comes and goes
const AGAIN = 10;        // m of riding after which it is looked at again
const PAST = 30;         // m past the barrier that it still stands: one turns round before it
const TURNED = 3;        // m past it that one is round
const NUMBERS = 6;       // to a corner: place, how far aside, m along, how much it shows

export class Guide {
  // program: as the world's; colour: of the band, '#rrggbb'.
  constructor(gl, program, colour) {
    Object.assign(this, { gl, p: program(GUIDE_VS, GUIDE_FS), band: hex(colour).map(v => v / 255), n: 0, key: '', signs: [] });
    Object.assign(this, { vao: gl.createVertexArray(), buffer: gl.createBuffer() });
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const a of [0, 1]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, NUMBERS * 4, a * 12); }
    gl.bindVertexArray(null);
  }

  // For who rides d m along: the way and the barrier, on the road that courseOf(m) says lies m along (world3d.js's), none where it has none
  // yet. Whether they are others now.
  at(explorer, d, courseOf) {
    this.d = d;
    const end = explorer.end(d, PAST), there = d < end, on = courseOf(d + AHEAD), key = [explorer.route.grows, Math.floor(d / AGAIN), end, there].join();
    if (key === this.key && on === this.on) return false;
    Object.assign(this, { key, on });
    const out = [];
    // The way there and the way back lie on each other on a narrow road: the one until one is round, then the other.
    for (const q of explorer.lit(d, d + AHEAD)) {
      const [lo, hi] = there ? [q[0], Math.min(q[1], end + TURNED)] : [Math.max(q[0], end), q[1]], c = hi > lo && courseOf(hi);
      if (c) this.#band(out, c, q, lo, hi);
    }
    this.n = out.length / NUMBERS;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(out), this.gl.DYNAMIC_DRAW);
    this.#barrier(end, end < Infinity ? courseOf(end) : null);
    return true;
  }

  // The band of a to b from lo to hi, a quad to a metre, along the line one rides: also round, where one turns.
  #band(out, { place, path, route, from }, [a, b], lo, hi) {
    const n = Math.ceil(hi - lo), mine = place.keep * MINE, [sx, sy, sz] = place.slip;
    const row = i => {
      const m = lo + ((hi - lo) * i) / n, p = place.ride(m - from, pathAt(path, route, m - from, mine)), cos = Math.cos(p.dir) * WIDE, sin = Math.sin(p.dir) * WIDE;
      const shows = Math.min(1, (m - a) / FADE[0], (b - m) / FADE[1]);
      return [-1, 1].map(e => [p.x - sx + e * cos, p.y - sy - e * sin, p.z - sz + 0.01, e, m, shows]);
    };
    for (let i = 0, p = row(0); i < n; i++) { const q = row(i + 1); out.push(...p[0], ...p[1], ...q[1], ...p[0], ...q[1], ...q[0]); p = q; }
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

  // Draws the way, blending on; f: the frame (passes.js).
  draw(f) {
    if (!this.n) return;
    const { gl, p } = this;
    f.use(p);
    gl.uniform3f(p.u.uBand, ...this.band);
    gl.uniform1f(p.u.uMe, this.d);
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
