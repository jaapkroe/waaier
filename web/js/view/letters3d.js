// What fans painted on the road in the 3D world (world3d.js): names and
// cheers in white, in letters as a roller makes them, for who comes up to
// read (engine/actors.js's painted says which and where), and the word over
// the finish. One picture has all the words; each lies on the road as a
// strip that follows it. In some of the places for a name stands a rider's
// of the group (names).
import { ARCH } from './models3d.js';
import { dice } from '../engine/actors.js';
import { EX } from '../engine/scenery.js';
import { WORD_FS, WORD_VS } from './shaders/actors.js';
import { OPEN, SUNLIT } from './shadows.js';

const W = 2048, H = 1024, HIGH = 92; // the picture, and a word's height in it, pixels
const OVER = 'FINISH';               // the word on the arch
const NUMBERS = 10;                  // to a corner: place, normal, where in the picture, how worn, seed
const EVERY = 3;                     // of the places for a rider's name at most one in so many has one's, where few ride

// A rider's name as fans paint it: the first word, in capitals; '' if it has no letters.
export const painted = name => (String(name || '').trim().match(/^[\p{L}\p{N}’'-]{1,12}/u)?.[0] || '').toUpperCase();

export class Letters {
  // program: as Actors'; sharp(target): how the world samples a picture seen at a slant.
  constructor(gl, program, shaded, sharp) {
    Object.assign(this, { gl, sharp });
    this.programs = [program(WORD_VS, WORD_FS.replace(SUNLIT, OPEN)), ...(shaded ? [program(WORD_VS, WORD_FS)] : [])];
    this.parts = new Map();
    this.names = [];
    this.map = gl.createTexture();
    this.stale = false;
    // Drawn once the app's letters have come, and with others' for now.
    globalThis.document?.fonts?.load(`600 ${HIGH}px Overpass`).then(() => { this.stale = true; }, () => {});
  }

  // A piece of the world: its words and its arch. place: the world's.
  add(key, life, place) { this.parts.set(key, { life, place }); this.stale = true; }

  drop(key) {
    const p = this.parts.get(key);
    this.parts.delete(key);
    if (p?.vao) { this.gl.deleteVertexArray(p.vao); this.gl.deleteBuffer(p.buffer); }
  }

  // The riders in the group, by the names they go by.
  riders(list) {
    const names = [...new Set(list.map(painted).filter(Boolean))].sort();
    if (names.join() !== this.names.join()) { this.names = names; this.stale = true; }
  }

  // Which word stands at a place of the list.
  word(p) {
    const slot = p.own < 0 ? Infinity : p.own % Math.max(EVERY, this.names.length);
    return this.names[slot] || p.text;
  }

  // The words into the picture, each twice, as two hands paint it: {word + hand: [u0, v0, u1, v1]}.
  #picture(words) {
    const { gl } = this, c = document.createElement('canvas'), ctx = c.getContext('2d'), at = new Map();
    c.width = W;
    c.height = H;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    ctx.lineJoin = ctx.lineCap = 'round';
    let x = 8, y = 8;
    for (const word of words) for (const hand of word === OVER ? [0] : [0, 1]) {
      const r = dice(...[...word].map(l => l.codePointAt(0)), hand), clean = word === OVER;
      ctx.font = `600 ${HIGH}px Overpass, sans-serif`;
      const letters = [...word].map(l => ({ l, w: ctx.measureText(l).width, k: clean ? 1 : 0.9 + 0.2 * r(), turn: clean ? 0 : (r() - 0.5) * 0.14,
        up: clean ? 0 : (r() - 0.5) * 9 }));
      const line = 11 + 4 * r(), wide = letters.reduce((s, o) => s + o.w * o.k + 9, 0) + line;
      if (x + wide + 8 > W) { x = 8; y += HIGH + 16; }
      if (y + HIGH + 8 > H) return at; // no more room: those without a place are not drawn
      const from = x;
      x += line / 2;
      for (const o of letters) {
        ctx.save();
        ctx.translate(x + (o.w * o.k) / 2, y + HIGH * 0.88 + o.up * 0.5);
        ctx.rotate(o.turn);
        ctx.scale(o.k, clean ? 1.12 : 1.06);
        ctx.textAlign = 'center';
        ctx.lineWidth = line * 0.55;
        ctx.fillText(o.l, 0, 0);
        ctx.strokeText(o.l, 0, 0);
        ctx.restore();
        x += o.w * o.k + 9;
      }
      x = from + wide;
      at.set(word + hand, [from / W, y / H, x / W, (y + HIGH + 4) / H]);
      x += 12;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.sharp(gl.TEXTURE_2D);
    return at;
  }

  // The picture and the strips, as the words are now.
  #make() {
    this.stale = false;
    const { gl } = this, lists = [...this.parts.values()], words = new Set(lists.some(p => p.life.gates.length) ? [OVER] : []);
    for (const { life } of lists) for (const p of life.painted) words.add(this.word(p));
    if (!words.size) return;
    const at = this.#picture(words);
    for (const part of lists) {
      const { life, place } = part, out = [];
      const quad = (a, b, c, d) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (const p of life.painted) {
        const uv = at.get(this.word(p) + (p.seed < 0.5 ? 0 : 1));
        if (!uv) continue;
        const n = Math.max(2, Math.ceil(p.long / 0.8)), seen = i => Math.min(1, Math.max(0, i / n));
        // Over a stretch of road from its foot to its top, as the road runs.
        const row = i => { const q = place(p.d + (seen(i) - 0.5) * p.long); return [-1, 1].map((e, k) => { const o = p.off + (e * p.wide) / 2;
          return [q.x + Math.cos(q.dir) * o, q.y - Math.sin(q.dir) * o, q.z, 0, 0, 1, k ? uv[2] : uv[0], uv[3] + (uv[1] - uv[3]) * seen(i), p.worn, p.seed]; }); };
        for (let i = 0, a = row(0); i < n; i++) { const b = row(i + 1); quad(a[0], a[1], b[1], b[0]); a = b; }
      }
      part.flat = out.length / NUMBERS;
      const uv = at.get(OVER + 0);
      if (uv) for (const g of life.gates) for (const e of [-1, 1]) {
        // On either side of the beam, as large as it has room.
        const f = [Math.sin(g.dir) * e, Math.cos(g.dir) * e], side = [f[1], -f[0]], h = Math.min(0.8, (g.w - 1.2) * 0.22),
          w = h * (((uv[2] - uv[0]) * W) / ((uv[3] - uv[1]) * H)) * 0.5, o = ARCH.r + 0.03;
        // Read by who looks along f, from behind it: its left is theirs.
        const p = (s, t, u, v) => [g.x - f[0] * o + side[0] * s * w, g.y - f[1] * o + side[1] * s * w, g.z + (ARCH.beam + (t * h) / 2) / EX, -f[0], -f[1], 0, u, v, 0, 0];
        quad(p(-1, -1, uv[0], uv[3]), p(1, -1, uv[2], uv[3]), p(1, 1, uv[2], uv[1]), p(-1, 1, uv[0], uv[1]));
      }
      if (!part.vao) { part.vao = gl.createVertexArray(); part.buffer = gl.createBuffer(); }
      gl.bindVertexArray(part.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
      [[3, 0], [3, 3], [4, 6]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, NUMBERS * 4, o * 4); });
      gl.bindVertexArray(null);
      part.n = out.length / NUMBERS;
    }
  }

  // Draws those on the road, or those over it, blending on; use(program):
  // makes it the one in use. Gives [triangles, draws].
  draw(use, shaded, over) {
    if (this.stale) this.#make();
    const { gl } = this, parts = [...this.parts.values()].filter(p => (over ? p.n > p.flat : p.flat));
    if (!parts.length) return [0, 0];
    use(this.programs[shaded]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    let tris = 0;
    for (const p of parts) {
      const [from, n] = over ? [p.flat, p.n - p.flat] : [0, p.flat];
      gl.bindVertexArray(p.vao);
      gl.drawArrays(gl.TRIANGLES, from, n);
      tris += n / 3;
    }
    gl.bindVertexArray(null);
    return [tris, parts.length];
  }

  close() {
    for (const key of [...this.parts.keys()]) this.drop(key);
    this.gl.deleteTexture(this.map);
  }
}
