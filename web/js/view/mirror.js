// What the water of the 3D world (world3d.js) mirrors: the land, its trees and the sky, drawn once more as they stand on
// their heads in it (passes.js's mirror), smaller than the picture, and only while there is water in sight. A mirror lies
// at one height: that of the water one sees most of. docs/world3d.md, "Water".
import { rays } from '../engine/seen.js';

export const MIRROR_UNIT = 7;
const LEAST = 0.002; // how much of what one sees (sr) is water, at least
const STAYS = 1.5;   // so many times as much of another there has to be before the mirror goes there

export class Mirror {
  constructor(gl) { this.gl = gl; this.at = null; }

  // How high the water lies that one sees most of from cam (m, on the map), of the pieces' blocks in sight (drawn.js's look)
  // with their waters ([block, height, m²]: pack.js); none: null.
  height(parts, view, cam) {
    const all = new Map();
    for (const { waters, far, boxes } of parts) {
      for (let i = 0; i < waters.length; i += 3) {
        const b = waters[i] * 6, up = -view.lift(waters[i + 1]);
        if (far.boxes[waters[i]] === Infinity || up < 0.3) continue;
        const away = 20 + Math.hypot((boxes[b] + boxes[b + 3]) / 2 - cam.x, (boxes[b + 1] + boxes[b + 4]) / 2 - cam.y);
        const z = Math.round(waters[i + 1] * 5) / 5, much = (waters[i + 2] * Math.min(up, away)) / away ** 3;
        const one = all.get(z) || { much: 0, sum: 0 };
        one.much += much;
        one.sum += much * waters[i + 1];
        all.set(z, one);
      }
    }
    const [z, best] = [...all].reduce((a, b) => (b[1].much > a[1].much ? b : a), [null, { much: 0 }]), was = all.get(this.at);
    if (best.much < LEAST) return (this.at = null);
    if (!was || was.much * STAYS < best.much) this.at = z;
    const { sum, much } = all.get(this.at);
    return sum / much;
  }

  // What the eye's view (camera.js's lens) sees mirrored in a level at height z, for `sight` and the shaders: each thing at
  // the pixel its image is. Nothing that lies under the water: the near plane of m is its level (Lengyel, "Oblique
  // View Frustum Depth Projection and Clipping", 2005), as steep as the picture reaches up.
  view({ m, lift, low, curve }, z) {
    const h = lift(z), to = Float32Array.from(m), ray = rays(m);
    for (let r = 0; r < 4; r++) { to[12 + r] = m[12 + r] + 2 * h * m[8 + r]; to[8 + r] = -m[8 + r]; }
    const up = Math.max(0.02, ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => -(ray[2] * x + ray[5] * y + ray[8]))), k = 2 / up;
    for (let c = 0; c < 4; c++) to[c * 4 + 2] = (c === 2 ? k : c === 3 ? -k * (h + 0.05) : 0) - to[c * 4 + 3];
    return { m: to, low, curve, h };
  }

  // draw() into it, w by h pixels, its edges smooth.
  draw(w, h, draw) {
    const { gl } = this;
    if (this.w !== w || this.h !== h) this.#size(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.to);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    draw();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.to);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.flat);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0 + MIRROR_UNIT);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
  }

  #size(w, h) {
    this.close();
    const { gl } = this, most = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    Object.assign(this, { w, h, map: gl.createTexture(), to: gl.createFramebuffer(), flat: gl.createFramebuffer(), kept: [] });
    gl.activeTexture(gl.TEXTURE0 + MIRROR_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.flat);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.map, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.to);
    for (const [of, as] of [[gl.COLOR_ATTACHMENT0, gl.RGBA8], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24]]) {
      const b = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, b);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, most, as, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, of, gl.RENDERBUFFER, b);
      this.kept.push(b);
    }
  }

  close() {
    const { gl } = this;
    if (!this.map) return;
    gl.deleteTexture(this.map);
    for (const f of [this.to, this.flat]) gl.deleteFramebuffer(f);
    for (const b of this.kept) gl.deleteRenderbuffer(b);
    this.map = null;
  }
}
