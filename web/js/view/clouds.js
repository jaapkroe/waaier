// The clouds of the 3D world (world3d.js): heaps in the round, lit through by
// the sun, which is far too much to work out for every pixel of every
// picture. So a picture of the whole sky is painted ahead, a small part of it
// in each picture of the ride; what is shown is the one before it, moved on
// with the wind, and then goes over into the new one. The sky, the water, the
// windows and a wet road look it up. docs/world3d.md, "The sky".
import { program } from './programs.js';
import { CLOUDS_FS, FLAT_VS, PUFFS_FS, SIDE } from './shaders/clouds.js';

const SKY = 3, NEXT = 22, PUFFS = 23; // texture units: of the picture shown (light.js's too), of the next, and of the noise
export const CLOUD_UNITS = { uSkyNext: NEXT, uPuffs: PUFFS };
const PART = [256, 64];  // pixels of it painted at once
const TAKES = 6;         // s over which one is painted, a part in some pictures of the ride
const OVER = 2.5;        // s in which the one goes over into the next
const JUMP = 500;        // m: clouds that went further than this since are others (another wind): painted anew at once
const LEVELS = 6;        // of its mipmaps, for what mirrors it blurred

export class Clouds {
  // make(vs, fs): world3d.js's; wide: how many pixels round it is.
  constructor(gl, make, wide) {
    Object.assign(this, { gl, w: wide, h: wide / 8, shown: null, next: null, done: 0, since: 0, puffs: null });
    this.paints = make(FLAT_VS, CLOUDS_FS);
    this.noise = make(FLAT_VS, PUFFS_FS);
    this.scene = gl.createBuffer(); // the light as it was when the next was begun
    this.frame = gl.createFramebuffer();
    this.part = this.#map(PART, 1);
    this.maps = [0, 1].map(() => this.#map([this.w, this.h], LEVELS));
    this.parts = (this.w / PART[0]) * (this.h / PART[1]);
  }

  #map([w, h], levels) {
    const { gl } = this, map = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + NEXT);
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    return map;
  }

  // Before all else in a picture (view/passes.js): some more of the next, and where the one shown has gone since, into the light's block.
  // time: s of riding; look: which sky it is, but for what changes slowly.
  tick({ light, cam, time }) {
    const { gl } = this, at = [cam.x + light.drift[0], cam.y + light.drift[1]], gone = m => at.map((v, i) => v - m.at[i]);
    if (light.L.clouds.cover <= 0) { this.shown = this.next = null; light.cloudy([0, 0, 0, 0]); return; }
    if (!this.shown || this.shown.look !== light.look || Math.hypot(...gone(this.shown)) > JUMP) this.shown = this.next = null;
    if (!this.next) this.#begin(at, light, time);
    if (this.next && this.done < this.parts) {
      const all = this.shown ? Math.min(this.parts, Math.ceil(((time - this.next.t) / TAKES) * this.parts)) : this.parts;
      if (all > this.done) this.#paint(all, light);
      if (this.done === this.parts) this.#finish(time);
    }
    const k = this.next && this.done === this.parts ? Math.min(1, (time - this.since) / OVER) : 0;
    if (k >= 1) { this.shown = this.next; this.next = null; }
    light.cloudy([...gone(this.shown), 1, this.next ? k : 0]);
    this.gone = this.next ? gone(this.next) : [0, 0];
    this.bind();
  }

  bind() {
    const { gl, shown, next } = this;
    for (const [unit, m] of [[SKY, shown], [NEXT, next || shown]]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, m.map); }
    gl.activeTexture(gl.TEXTURE0);
  }

  #begin(at, light, t) {
    const { gl } = this;
    this.next = { map: this.maps.find(m => m !== this.shown?.map), at, t, look: light.look };
    this.done = 0;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.scene);
    gl.bufferData(gl.UNIFORM_BUFFER, light.data, gl.DYNAMIC_DRAW);
  }

  // Its parts up to `to`. Each on a small sheet, then onto the picture: so a phone's GPU never takes all of that in hand.
  #paint(to, light) {
    const { gl, frame, part, paints: { p, u }, next } = this, [w, h] = PART, across = this.w / w;
    for (const k of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SAMPLE_ALPHA_TO_COVERAGE]) gl.disable(k);
    gl.bindVertexArray(null);
    if (!this.puffs) this.#stir();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, part, 0);
    gl.viewport(0, 0, w, h);
    gl.useProgram(p);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.scene);
    gl.uniform2f(u.uFrom, ...next.at);
    gl.activeTexture(gl.TEXTURE0 + NEXT);
    gl.bindTexture(gl.TEXTURE_2D, next.map);
    for (; this.done < to; this.done++) {
      const x = (this.done % across) * w, y = Math.floor(this.done / across) * h;
      gl.uniform4f(u.uPart, x, y, this.w, this.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, 0, 0, w, h);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, light.buffer);
    gl.enable(gl.DEPTH_TEST);
  }

  #finish(time) {
    const { gl, next } = this;
    gl.activeTexture(gl.TEXTURE0 + NEXT);
    gl.bindTexture(gl.TEXTURE_2D, next.map);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
    this.since = time;
    if (!this.shown) { this.shown = next; this.next = null; }
  }

  // The block of noise their sides are made of, once.
  #stir() {
    const { gl, frame, noise: { p, u } } = this, map = (this.puffs = gl.createTexture());
    gl.activeTexture(gl.TEXTURE0 + PUFFS);
    gl.bindTexture(gl.TEXTURE_3D, map);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, SIDE, SIDE, SIDE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.viewport(0, 0, SIDE, SIDE);
    for (let i = 0; i < SIDE; i++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, map, 0, i);
      gl.uniform1f(u.uDeep, i);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  close() {
    const { gl } = this;
    for (const t of [this.part, this.puffs, ...this.maps]) if (t) gl.deleteTexture(t);
    gl.deleteFramebuffer(this.frame);
    gl.deleteBuffer(this.scene);
  }
}
