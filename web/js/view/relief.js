// The relief of the mountains in the distance: the way each spot of them faces, the gullies and the shade of one mountain on
// another, painted on the GPU over the world's heights (shaders/relief.js), once a piece and again as the sun has moved.
// And what covers that land: its woods, meadows and towns (engine/cover.js). The far ground's shader reads both (shaders/ground.js). docs/world3d.md, "The mountains far off".
import { RELIEF_FS, RELIEF_VS } from './shaders/relief.js';

export const RELIEF_UNIT = 16, COVER_UNIT = 19;
const HEIGHTS = 17;
const MOVED = 0.02; // rad: how far the sun goes before their shade is painted anew

export class Relief {
  // make: world3d.js's, for a program; n: how many pixels to a side the picture has.
  constructor(gl, make, n) {
    Object.assign(this, { gl, n, prog: make(RELIEF_VS, RELIEF_FS), of: null, sun: null });
    this.map = gl.createTexture();
    this.to = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0 + RELIEF_UNIT);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.map);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(n)) + 1, gl.RGBA8, n, n, 3);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.CLAMP_TO_EDGE);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.activeTexture(gl.TEXTURE0);
    this.cover = gl.createTexture();
  }

  // What covers the far ground and the far view of the piece, as pictures as large as each other (pack.js's coverOf).
  #covers(covers) {
    const { gl } = this, [{ w, h }] = covers;
    gl.activeTexture(gl.TEXTURE0 + COVER_UNIT);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.cover);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, w, h, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    covers.forEach((c, layer) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, c.data));
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.activeTexture(gl.TEXTURE0);
  }

  // That of the piece under the rider (pack.js's relief: its near ground, its far ground and the far view, {x0, y1, cell, w, h,
  // data} each), with the sun there. quad: a triangle over all of a picture.
  paint(of, sun, quad) {
    if (of === this.of && this.sun && Math.hypot(...sun.map((v, i) => v - this.sun[i])) < MOVED) return;
    const { gl, n, prog: { p, u } } = this;
    if (of !== this.of) this.#covers(of.covers);
    Object.assign(this, { of, sun: [...sun] });
    gl.useProgram(p);
    gl.bindVertexArray(quad);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.to);
    gl.viewport(0, 0, n, n);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform1i(u.uHeights, HEIGHTS);
    gl.uniform1i(u.uRound, HEIGHTS + 1);
    gl.uniform2f(u.uSize, n, n);
    gl.uniform3f(u.uSunAt, ...sun);
    const maps = of.grids.map(g => {
      const map = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + HEIGHTS);
      gl.bindTexture(gl.TEXTURE_2D, map);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, g.w, g.h, 0, gl.RED, gl.FLOAT, g.data);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      return map;
    });
    // Each with the next one round it, whose mountains throw their shade on it.
    of.grids.forEach((g, layer) => {
      const round = of.grids[layer + 1];
      gl.bindTexture(gl.TEXTURE_2D, maps[layer]);
      gl.activeTexture(gl.TEXTURE0 + HEIGHTS + 1);
      gl.bindTexture(gl.TEXTURE_2D, maps[layer + 1] || maps[layer]);
      gl.activeTexture(gl.TEXTURE0 + HEIGHTS);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.map, 0, layer);
      gl.uniform1f(u.uCell, g.cell);
      if (round) gl.uniform3f(u.uRoundAt, (g.x0 - round.x0) / round.cell, (round.y1 - g.y1) / round.cell, g.cell / round.cell);
      else gl.uniform3f(u.uRoundAt, 0, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    for (const map of maps) gl.deleteTexture(map);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0 + RELIEF_UNIT);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.activeTexture(gl.TEXTURE0);
    this.at = of.grids.flatMap(g => [g.x0, g.y1, 1 / (g.w * g.cell), -1 / (g.h * g.cell)]);
  }

  // For a program of the ground, before a kind of mesh is drawn: of the far ground, or of what lies near; null: done.
  tell({ u }, kind) {
    const { gl, of } = this;
    gl.uniform1f(u.uSnow, kind === 'far' ? of.snow : kind ? -of.snow : 0);
    if (!kind) return;
    gl.uniform4fv(u['uReliefAt[0]'], this.at);
    gl.uniform3fv(u['uRock[0]'], of.rock);
    gl.uniform3fv(u['uWoods[0]'], of.woods);
    gl.uniform3fv(u.uRoof, of.roof);
    gl.uniform1f(u.uTrees, of.from);
  }

  close() {
    this.gl.deleteTexture(this.map);
    this.gl.deleteTexture(this.cover);
    this.gl.deleteFramebuffer(this.to);
  }
}
