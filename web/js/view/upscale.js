// What the 3D world (world3d.js) is drawn on, of fewer pixels than the screen has, and how it comes to the screen (shaders/upscale.js).
// passes.js begins it (clear), or lets the camera's film draw into it (film.js), and ends with it. docs/world3d.md, "Fewer pixels than the screen".
import { SAME_FS, UPSCALE_FS, UPSCALE_VS } from './shaders/upscale.js';

const UNIT = 0; // of the textures: free, as nothing is drawn after it

export class Upscale {
  // program(vs, fs): world3d.js's.
  constructor(gl, program) {
    Object.assign(this, { gl, w: 0, h: 0, kept: [] });
    this.up = program(UPSCALE_VS, UPSCALE_FS);
    this.same = program(UPSCALE_VS, SAME_FS);
    this.none = gl.createVertexArray();
  }

  // From now on all is drawn on it, w by h pixels.
  begin(w, h) {
    const { gl } = this;
    this.#size(w, h, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.to);
    gl.viewport(0, 0, w, h);
  }

  // Where the film's picture of w by h goes: into the texture itself, or to the canvas (null) where that has no more pixels.
  under(w, h) {
    if (this.gl.canvas.width > w) this.#size(w, h, false); else this.#free();
    return this.flat;
  }

  // What is on it to the canvas.
  end() {
    if (!this.flat) return;
    if (this.to) this.#flatten();
    const { gl, w } = this, { width, height } = gl.canvas, { p, u } = width > w ? this.up : this.same;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.uniform1i(u.uPicture, UNIT);
    gl.uniform2f(u.uTo, width, height);
    gl.activeTexture(gl.TEXTURE0 + UNIT);
    const was = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.bindVertexArray(this.none);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, was);
    gl.enable(gl.DEPTH_TEST);
  }

  // What was drawn on it, its edges made smooth, into the texture.
  #flatten() {
    const { gl, w, h } = this;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.to);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.flat);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    // Nothing of it is needed again: a phone's GPU need not write it to its memory.
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
  }

  // drawn: with what one draws on, beside the texture it ends in.
  #size(w, h, drawn) {
    if (this.flat && this.w === w && this.h === h && !!this.to === drawn) return;
    this.#free();
    const { gl } = this, most = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), was = gl.getParameter(gl.TEXTURE_BINDING_2D);
    Object.assign(this, { w, h, map: gl.createTexture(), to: drawn ? gl.createFramebuffer() : null, flat: gl.createFramebuffer() });
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, was);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.flat);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.map, 0);
    if (!drawn) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.to);
    for (const [of, as] of [[gl.COLOR_ATTACHMENT0, gl.RGBA8], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24]]) {
      const b = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, b);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, most, as, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, of, gl.RENDERBUFFER, b);
      this.kept.push(b);
    }
  }

  #free() {
    const { gl } = this;
    if (!this.flat) return;
    gl.deleteTexture(this.map);
    for (const f of [this.to, this.flat]) gl.deleteFramebuffer(f);
    for (const b of this.kept.splice(0)) gl.deleteRenderbuffer(b);
    this.to = this.flat = null;
  }

  close() { this.#free(); this.gl.deleteVertexArray(this.none); }
}
