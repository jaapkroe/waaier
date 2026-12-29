// The pictures of what the 3D world is made of (pictures.js), each by itself,
// for who looks them through (screens/review.js): those of its own lists, as a
// world paints them, or a server's in their place.
import { KINDS, Pictures } from './pictures.js';
import { SURFACES, weathered } from './signs3d.js';

// Those there are: {group, name, size (m to a side, where it has one)}. The signs' are no part of KINDS: they are painted without the GPU.
export const swatches = () => [...Object.entries(KINDS).flatMap(([group, { list, slopes }]) => list.map((m, i) => ({ group, name: m.name, size: m.size, i, slopes: !!slopes }))),
  ...SURFACES.map((m, i) => ({ group: 'signs', name: m.name, size: m.size, i, slopes: false }))];

// What is laid over a paint of any colour (paintings.js's worn), over this one: as ground.js's front does.
const PAINT = [176, 146, 122], LUMA = [0.3, 0.59, 0.11];
function laid(px) {
  const y = PAINT.reduce((s, v, i) => s + v * LUMA[i], 0), joint = [1.03, 1, 0.95].map(v => v * (0.5 * y + 0.36 * 255)), mix = (a, b, t) => a + (b - a) * t;
  for (let k = 0; k < px.length; k += 4) {
    const [light, mortar, hue] = [px[k] / 255, px[k + 1] / 255, px[k + 2] / 255];
    for (let i = 0; i < 3; i++) {
      const c = mix(PAINT[i], y, 1.2 * Math.max(0, 0.5 - hue)) * mix(1, [1.25, 0.95, 0.75][i], Math.max(0, hue - 0.5));
      px[k + i] = 2 * light * mix(c, joint[i], 0.75 * mortar);
    }
  }
}

export class Swatches {
  constructor() {
    this.c = document.createElement('canvas');
    this.gl = this.c.getContext('webgl2');
    this.signs = weathered();
    if (!this.gl) return;
    this.frame = this.gl.createFramebuffer();
    this.made = new Pictures(this.gl, {});
  }

  // One as an ImageData; slopes: which way its surface leans, in red and green, of those that have that. null: it cannot be painted here.
  async of({ group, i, name }, slopes = false) {
    if (group === 'signs') { const c = this.signs[name]; return c.getContext('2d').getImageData(0, 0, c.width, c.height); }
    const { gl, made } = this;
    if (!made) return null;
    made.want(group, [i]);
    await made.all;
    const a = made.maps[group], layer = made.at[group][i];
    if (!a || layer < 0 || gl.isContextLost()) return null;
    const { n } = a, px = new Uint8Array(4 * n * n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, slopes ? a.slopes : a.map, 0, layer);
    gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // Only a leaf is cut out by its alpha: of the others that is no colour.
    const out = new ImageData(new Uint8ClampedArray(px.buffer), n, n);
    if (KINDS[group].of[name].worn && !slopes) laid(out.data);
    if (group !== 'sheets') for (let k = 3; k < out.data.length; k += 4) out.data[k] = 255;
    return out;
  }

  close() {
    this.made?.close();
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
