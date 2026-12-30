// The lawn: blades of grass round the camera of the 3D world (world3d.js), on all ground that has some. Nothing of it is in the world
// that is built: its ground near the camera is drawn once from above, as a map of its colours, its height and how high its grass stands,
// again as the camera has gone some way, and the blades' corners read that. docs/world3d.md, "The lawn".
import { BLADES, BLADE_TRIS, EX, GOES, LEVELS, TURN, ringsOf, tufts } from '../engine/seen.js';
import { LAWN_DEEP, LAWN_MAP_FS, MESH_VS } from './shaders/ground.js';
import { LAWN_FS, LAWN_VS } from './shaders/lawn.js';

const PIXELS = 512; // the map's, to a side
const [GREEN, WAY] = [20, 21]; // its texture units
export const LAWN_UNITS = { uLawn: GREEN, uLawnWay: WAY };
const GROWN = { spring: 0.8, summer: 1, autumn: 0.75, winter: 0.5 };

export class Lawn {
  // program(vs, fs): world3d.js's. detail: LEVELS'. still: no wind.
  constructor(gl, program, { detail, still, season }) {
    Object.assign(this, { gl, reach: LEVELS[detail].lawn, still, grown: GROWN[season] ?? 1, rings: ringsOf(detail), map: null, at: null });
    this.found = { a: new Float32Array(0), n: 0 }; // for tufts, over and over
    this.above = program(MESH_VS, LAWN_MAP_FS);
    this.blades = program(LAWN_VS, LAWN_FS);
    this.maps = [0, 1].map(() => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, PIXELS, PIXELS);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      return t;
    });
    this.to = gl.createFramebuffer();
    this.deep = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.to);
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.deep);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, PIXELS, PIXELS);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.deep);
    this.maps.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // A blade's five corners: two at its foot, two half way up, and its tip.
    const corners = [], numbers = [];
    for (let i = 0; i < BLADES; i++) {
      const a = i * 2.39996, o = Math.sqrt((i + 0.5) / BLADES) * 0.75, of = [Math.cos(a) * o, Math.sin(a) * o, (i + 0.5) / BLADES];
      for (const up of [-0.001, 0.001, -0.5, 0.5, 1]) corners.push(...of, up);
      for (const c of [0, 1, 2, 2, 1, 3, 2, 3, 4]) numbers.push(i * 5 + c);
    }
    this.n = numbers.length;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.buffers = [new Float32Array(corners), null].map((data, i) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 0, 0);
      return b;
    });
    gl.vertexAttribDivisor(1, 1);
    this.buffers.push(gl.createBuffer());
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers[2]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(numbers), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  // The ground is another, or has other colours: the map again.
  come() { this.map = null; }

  // The ground round the camera from above, before the picture, where the camera has gone a good way from the middle of what there is.
  draw(f) {
    const { gl, reach } = this, { cam } = f, r = reach * 1.3, key = [...f.world.parts.keys()].join();
    if (this.map && this.map.key === key && Math.hypot(cam.x - this.map.x, cam.y - this.map.y) < reach * 0.25) return;
    const x = Math.round(cam.x), y = Math.round(cam.y), z = cam.ground * EX;
    this.map = { x, y, z, r, key };
    // Twice all of it, as shadows.js has it, for `sight`.
    const m = new Float32Array([2 / r, 0, 0, 0, 0, 2 / r, 0, 0, 0, 0, -4 / LAWN_DEEP, 0, 0, 0, 0, 2]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.to);
    gl.viewport(0, 0, PIXELS, PIXELS);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    f.asSun({ m, low: -z, curve: 0 }, { x, y, z, ground: 0 }, true, () => {
      f.use(this.above);
      for (const kind of ['near', 'road', 'close']) {
        gl.uniform1f(this.above.u.uLift, kind === 'road' ? 0.1 : 0);
        f.meshes(kind, 0, Infinity, this.above);
      }
    }, 'lawn');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // The tufts in sight, `half` rad to each side, ring by ring.
  #find(cam, half) {
    const a = this.at, turned = a ? Math.abs(((cam.yaw - a.yaw + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) : 9;
    if (a && a.half === half && turned < TURN && Math.hypot(cam.x - a.x, cam.y - a.y) < GOES) return;
    this.at = { x: cam.x, y: cam.y, yaw: cam.yaw, half };
    const out = this.found;
    out.n = 0;
    for (const ring of this.rings) {
      ring.first = out.n / 4;
      ring.count = tufts(ring, cam, half, out).n / 4 - ring.first;
    }
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[1]);
    gl.bufferData(gl.ARRAY_BUFFER, out.a.subarray(0, out.n), gl.DYNAMIC_DRAW);
  }

  // Into the picture, after the ground they stand on.
  grow(f) {
    const { gl, map, blades: { u } } = this, { view, world } = f;
    this.#find(f.cam, Math.atan2(world.c.clientWidth, 2 * view.F));
    f.use(this.blades);
    if (world.shadows) world.shadows.tell(u);
    [GREEN, WAY].forEach((unit, i) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.maps[i]); });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(u.uMap, map.x, map.y, map.z + f.cam.ground * (1 - EX), map.r); // as heights are drawn: Frame's eye
    gl.uniform1f(u.uGrown, this.grown);
    gl.uniform1f(u.uPixel, 1 / (view.F * f.H / world.c.clientHeight));
    gl.uniform2f(u.uWind, ...(this.still ? [0, 0] : world.light.blow));
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[1]);
    for (const { from, to, wide, first, count } of this.rings) if (count) {
      gl.uniform3f(u.uRing, from, to, wide);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, first * 16);
      gl.drawElementsInstanced(gl.TRIANGLES, this.n, gl.UNSIGNED_SHORT, 0, count);
      f.count([count * BLADES * BLADE_TRIS], 'lawn');
    }
  }

  close() {
    const { gl } = this;
    for (const t of this.maps) gl.deleteTexture(t);
    for (const b of this.buffers) gl.deleteBuffer(b);
    gl.deleteFramebuffer(this.to);
    gl.deleteRenderbuffer(this.deep);
    gl.deleteVertexArray(this.vao);
  }
}
