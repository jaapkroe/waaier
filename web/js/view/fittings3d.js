// The windows, doors, gutters, chimneys, lamps and other small things of the
// 3D world (world3d.js), each kind one model drawn as often as there are of
// it in the blocks in sight. Where they are comes with the world
// (engine/fittings.js). docs/world3d.md, "Fittings".
import { FACE_TRIS, FIT, FITS } from '../engine/fittings.js';
import { LEVELS, inSight, reachOf } from '../engine/seen.js';
import { ROW, ROWS, SOLID_FS, SOLID_VS, WINDOW_FS, WINDOW_VS, WORDS_W } from './shaders/fittings.js';
import { DEPTH_FS } from './shaders/ground.js';
import { OPEN, SUNLIT } from './shadows.js';

const SIDES = 10; // of a round one
const WORDS = 11; // the texture unit of the shops' words
const CORNER = 7; // numbers to a corner of a model: its place, the way it faces, its part

// A model as it is made: corners and triangles. face: four corners in a ring, seen from outside anticlockwise.
class Model {
  constructor() { this.v = []; this.i = []; }
  face(pts, n, part = 0) {
    const at = this.v.length / CORNER;
    pts.forEach((p, k) => this.v.push(...p, ...(typeof n[0] === 'number' ? n : n[k]), part));
    for (let k = 2; k < pts.length; k++) this.i.push(at, at + k - 1, at + k);
  }
  // A box from a to b ([x, y, z]), but its faces that no one sees (without: the ways they face).
  box([x0, y0, z0], [x1, y1, z1], without = [], part = 0) {
    for (const [n, pts] of [[[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]], [[0, 0, -1], [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]]],
      [[0, 1, 0], [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]]], [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
      [[1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]], [[-1, 0, 0], [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]]]]) {
      if (!without.some(w => w.join() === n.join())) this.face(pts, n, part);
    }
  }
}

// The models by kind: {v, i}. Of a window first its face (FACE numbers of its indices), which is all of it from far off.
export const FACE = 3 * FACE_TRIS;
export function models() {
  const window = new Model(), shuttered = new Model(), box = new Model(), round = new Model();
  for (const m of [window, shuttered]) {
    m.face([[-0.5, 0, 0], [0.5, 0, 0], [0.5, 0, 1], [-0.5, 0, 1]], [0, 1, 0]);
    m.box([-0.5, 0, 0], [0.5, 1, 1], [[0, -1, 0]], 1);
  }
  for (const part of [2, 3]) shuttered.box([-0.5, 0, 0], [0.5, 1, 1], [[0, -1, 0]], part);
  box.box([-0.5, -0.5, 0], [0.5, 0.5, 1]);
  const at = (k, z) => { const a = (k / SIDES) * 2 * Math.PI; return [0.5 * Math.cos(a), 0.5 * Math.sin(a), z]; },
    way = k => { const [x, y] = at(k, 0); return [2 * x, 2 * y, 0]; };
  for (let k = 0; k < SIDES; k++) round.face([at(k, 0), at(k + 1, 0), at(k + 1, 1), at(k, 1)], [way(k), way(k + 1), way(k + 1), way(k)]);
  round.face(Array.from({ length: SIDES }, (_, k) => at(k, 1)), [0, 0, 1]);
  return { window, shuttered, box, round, bit: box, rod: round };
}

export class Fittings {
  // program(vs, fs): makes one ({p, u}); shaded: with the sun's shadows.
  constructor(gl, program, shaded) {
    this.gl = gl;
    const both = (vs, fs) => [program(vs, fs.replace(SUNLIT, OPEN)), ...(shaded ? [program(vs, fs)] : [])];
    this.windows = both(WINDOW_VS, WINDOW_FS);
    this.solids = both(SOLID_VS, SOLID_FS);
    if (shaded) this.casts = { window: program(WINDOW_VS, DEPTH_FS), solid: program(SOLID_VS, DEPTH_FS) };
    this.buffers = [];
    this.wide = new Float32Array(ROWS).fill(1);
    this.map = gl.createTexture();
    this.models = Object.fromEntries(Object.entries(models()).map(([kind, m]) => [kind, { n: m.i.length, shape: this.#buffer(gl.ARRAY_BUFFER, new Float32Array(m.v)),
      numbers: this.#buffer(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(m.i)) }]));
  }

  // The words on the shops (engine/looks.js); again once its letters are there. sharp(target): world3d.js's.
  say(words, sharp) {
    this.words = words;
    this.#write(sharp);
    this.come = document.fonts.load(`600 ${ROW}px Overpass`).then(() => { if (!this.gl.isContextLost()) this.#write(sharp); }, () => {});
  }

  // A row to a word, white on black, on unit WORDS.
  #write(sharp) {
    const { gl } = this, c = document.createElement('canvas'), ctx = c.getContext('2d');
    c.width = WORDS_W;
    c.height = ROWS * ROW;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    for (let k = 0; k < ROWS; k++) {
      ctx.font = `${k % 3 === 1 ? 700 : 600} ${Math.round(ROW * 0.68)}px ${k % 4 === 3 ? 'Georgia, serif' : 'Overpass, sans-serif'}`;
      const word = this.words[k % this.words.length], w = Math.min(WORDS_W - 8, ctx.measureText(word).width);
      ctx.fillText(word, 4, (k + 0.54) * ROW, WORDS_W - 8);
      this.wide[k] = (w + 8) / ROW;
    }
    gl.activeTexture(gl.TEXTURE0 + WORDS);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    sharp(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
  }

  #buffer(target, data) {
    const { gl } = this, b = gl.createBuffer();
    gl.bindVertexArray(null);
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    this.buffers.push(b);
    return b;
  }

  // Those of a kind in a piece of the world onto the GPU (engine/world/pack.js's fits): {vao, inst}, also in the piece's lists.
  upload(kind, fits, { buffers, arrays }) {
    const { gl } = this, m = this.models[kind], inst = gl.createBuffer(), vao = gl.createVertexArray();
    buffers.push(inst);
    arrays.push(vao);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.numbers);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.shape);
    for (const [a, n, o] of [[0, 3, 0], [1, 4, 12]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, n, gl.FLOAT, false, CORNER * 4, o); }
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.bufferData(gl.ARRAY_BUFFER, fits.length ? fits : new Uint8Array(FIT), gl.STATIC_DRAW);
    for (const a of [3, 4, 5, 6, 7]) { gl.enableVertexAttribArray(a); gl.vertexAttribDivisor(a, 1); }
    gl.bindVertexArray(null);
    return { vao, inst };
  }

  // Those of the pieces of a frame (passes.js's) in sight; what: 0 or 1: as seen, without or with shadows;
  // 'sun': as the sun sees them.
  draw(f, what) {
    const { gl } = this, sun = what === 'sun', { detail } = f.world, near = LEVELS[detail].bits;
    // Glass and railings one sees through, as far as they cover a pixel.
    if (!sun) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    for (const kind of FITS) {
      const window = kind === 'window' || kind === 'shuttered', [, reach] = reachOf(kind, detail);
      // Only what stands out throws a shadow.
      if (!reach || (sun && kind === 'window')) continue;
      const prog = sun ? this.casts[window ? 'window' : 'solid'] : (window ? this.windows : this.solids)[what], m = this.models[kind];
      f.use(prog);
      gl.uniform1f(prog.u.uFar, sun ? 1e6 : reach);
      if (prog.u.uRound) gl.uniform1f(prog.u.uRound, kind === 'round' || kind === 'rod' ? 1 : 0);
      if (prog.u.uWords) { gl.uniform1i(prog.u.uWords, WORDS); gl.uniform1fv(prog.u['uWide_[0]'], this.wide); }
      for (const p of f.parts) {
        gl.bindVertexArray(p.fits[kind].vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, p.fits[kind].inst);
        // Of a window far off its face alone.
        for (const [lo, hi, n] of window && !sun ? [[0, near, m.n], [near, reach, FACE]] : [[0, sun ? Infinity : reach, m.n]]) {
          for (const [first, count] of hi > lo ? inSight(p, kind, lo, hi) : []) {
            const [from, many] = f.share(count), o = (first + from) * FIT;
            if (!many) continue;
            gl.vertexAttribPointer(3, 3, gl.FLOAT, false, FIT, o);
            gl.vertexAttribPointer(4, 4, gl.UNSIGNED_SHORT, false, FIT, o + 12);
            gl.vertexAttribPointer(5, 4, gl.UNSIGNED_BYTE, true, FIT, o + 20);
            gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, FIT, o + 24);
            gl.vertexAttribIPointer(7, 2, gl.UNSIGNED_SHORT, FIT, o + 28);
            gl.drawElementsInstanced(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0, many);
            f.count([(many * n) / 3], 'fittings');
          }
        }
      }
    }
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(null);
  }

  close() {
    this.gl.deleteTexture(this.map);
    for (const b of this.buffers) this.gl.deleteBuffer(b);
  }
}
