// The word on the arch over the finish in the 3D world (world3d.js), on
// either side of its beam, as large as it has room.
import { ARCH } from './models3d.js';
import { EX } from '../engine/seen.js';
import { WORD_FS, WORD_VS } from './shaders/actors.js';
import { OPEN, SUNLIT } from './shadows.js';

const WORD = 'FINISH', W = 512, H = 96, HIGH = 92; // the word, its picture and its height in it, pixels
const NUMBERS = 8;                                  // to a corner: place, normal, where in the picture

export class Letters {
  // program: as Actors'; sharp(target): how the world samples a picture seen at a slant.
  constructor(gl, program, shaded, sharp) {
    Object.assign(this, { gl, sharp });
    this.programs = [program(WORD_VS, WORD_FS.replace(SUNLIT, OPEN)), ...(shaded ? [program(WORD_VS, WORD_FS)] : [])];
    this.parts = new Map();
    this.map = gl.createTexture();
    this.wide = 0; // of the word, pixels
    // Drawn once the app's letters have come, and with others' for now.
    this.come = document.fonts.load(`600 ${HIGH}px Overpass`).then(() => this.#picture(), () => {});
    this.#picture();
  }

  #picture() {
    const { gl } = this, c = document.createElement('canvas'), ctx = c.getContext('2d');
    if (gl.isContextLost()) return;
    c.width = W;
    c.height = H;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    ctx.lineWidth = 6;
    ctx.font = `600 ${HIGH}px Overpass, sans-serif`;
    ctx.fillText(WORD, 8, 81);
    ctx.strokeText(WORD, 8, 81);
    const wide = ctx.measureText(WORD).width + 16;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.sharp(gl.TEXTURE_2D);
    if (wide !== this.wide) { this.wide = wide; for (const part of this.parts.values()) this.#make(part); }
  }

  // A piece of the world: its arches (engine/actors.js's gates).
  add(key, { gates }) {
    if (!gates.length) return;
    const { gl } = this, part = { gates, vao: gl.createVertexArray(), buffer: gl.createBuffer(), n: gates.length * 12 };
    this.parts.set(key, part);
    this.#make(part);
  }

  drop(key) {
    const p = this.parts.get(key);
    if (!p) return;
    this.parts.delete(key);
    this.gl.deleteVertexArray(p.vao);
    this.gl.deleteBuffer(p.buffer);
  }

  #make({ gates, vao, buffer }) {
    const { gl } = this, out = [], u1 = this.wide / W;
    for (const g of gates) for (const e of [-1, 1]) {
      const f = [Math.sin(g.dir) * e, Math.cos(g.dir) * e], side = [f[1], -f[0]], h = Math.min(0.8, (g.w - 1.2) * 0.22), w = (h * this.wide) / H / 2, o = ARCH.r + 0.03;
      // Read by who looks along f, from behind it: its left is theirs.
      const p = (s, t) => [g.x - f[0] * o + side[0] * s * w, g.y - f[1] * o + side[1] * s * w, g.z + (ARCH.beam + (t * h) / 2) / EX,
        -f[0], -f[1], 0, s > 0 ? u1 : 0, t > 0 ? 0 : 1];
      const [a, b, c, d] = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)];
      out.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
    [[3, 0], [3, 3], [2, 6]].forEach(([n, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, NUMBERS * 4, at * 4); });
    gl.bindVertexArray(null);
  }

  // Draws them, blending on; use(program): makes it the one in use. Gives [triangles, draws].
  draw(use, shaded) {
    const { gl } = this, parts = [...this.parts.values()];
    if (!parts.length) return [0, 0];
    use(this.programs[shaded]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    for (const p of parts) { gl.bindVertexArray(p.vao); gl.drawArrays(gl.TRIANGLES, 0, p.n); }
    gl.bindVertexArray(null);
    return [parts.reduce((sum, p) => sum + p.n / 3, 0), parts.length];
  }

  close() {
    for (const key of [...this.parts.keys()]) this.drop(key);
    this.gl.deleteTexture(this.map);
  }
}
