// What the 3D world (world3d.js) is drawn on before it comes to the screen, and what is done with it there (shaders/film.js): the shade
// where things meet, at the high detail, and the light that spills round the sun and from what is lightest. passes.js begins it (clear)
// and ends with it. docs/world3d.md, "The camera's film".
import { FILM_FS, FILM_VS, LIGHT_FS, NEARBY, SHADE_FS, SPREAD_FS } from './shaders/film.js';

// The texture units, which nothing drawn before has: all of it is over by then.
const UNIT = { uPicture: 0, uDeep: 2, uOpen: 4, uLight: 5 };

export class Film {
  // program(vs, fs): world3d.js's. shade: with the shade where things meet.
  constructor(gl, program, { shade }) {
    Object.assign(this, { gl, shade, kept: [], w: 0, h: 0 });
    this.light = program(FILM_VS, LIGHT_FS);
    this.spread = program(FILM_VS, SPREAD_FS);
    this.last = program(FILM_VS, FILM_FS(shade));
    if (shade) this.shades = program(FILM_VS, SHADE_FS);
    this.none = gl.createVertexArray();
  }

  // From now on all is drawn on it, w by h pixels.
  begin(w, h) {
    const { gl } = this;
    if (this.w !== w || this.h !== h) this.#size(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.to);
    gl.viewport(0, 0, w, h);
  }

  // What is on it to the screen. view: camera.js's lens; sun: towards it, shine: how much of it is out, 0..1; quick: without the shade, while pictures come late;
  // into: of what framebuffer that size, null: the canvas's.
  end(view, sun, shine, quick, into) {
    const { gl, w, h, last } = this, { m } = view, dot = (a, b) => m[a] * m[b] + m[a + 4] * m[b + 4] + m[a + 8] * m[b + 8];
    // It looks along the last row of m; there what the depth is made of, and where the middle is (camera.js's lens).
    const lens = [dot(2, 3), m[14]], mx = dot(0, 3), my = dot(1, 3), ax = Math.sqrt(dot(0, 0) - mx * mx), ay = Math.sqrt(dot(1, 1) - my * my);
    const wide = [2 / ax, 2 / ay], middle = [mx / 2 + 0.5, my / 2 + 0.5];
    const [x, y, f] = [0, 1, 3].map(r => m[r] * sun[0] + m[r + 4] * sun[1] + m[r + 8] * sun[2]), at = f > 0.05 ? [x / f / 2 + 0.5, y / f / 2 + 0.5] : [0, 0];
    // Where it stands outside the picture its light still comes in, the less the further.
    const out = Math.hypot(Math.max(0, -at[0], at[0] - 1) * wide[0], Math.max(0, -at[1], at[1] - 1) * wide[1]), much = f > 0.05 ? shine * Math.max(0, 1 - out / 0.7) : 0;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.to);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.flat);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | (this.shade && !quick ? gl.DEPTH_BUFFER_BIT : 0), gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.none);
    const maps = [];
    for (const [name, map] of [['uPicture', this.picture], ['uDeep', this.deep], ['uOpen', this.open?.map], ['uLight', this.lights[0].map]]) if (map) {
      gl.activeTexture(gl.TEXTURE0 + UNIT[name]);
      maps.push([UNIT[name], gl.getParameter(gl.TEXTURE_BINDING_2D)]);
      gl.bindTexture(gl.TEXTURE_2D, map);
    }
    const run = ({ p, u }, to, set) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.to);
      gl.viewport(0, 0, to.w, to.h);
      gl.useProgram(p);
      for (const [name, unit] of Object.entries(UNIT)) if (u[name]) gl.uniform1i(u[name], unit);
      if (u.uLens) gl.uniform2f(u.uLens, ...lens);
      if (u.uBroad) gl.uniform2f(u.uBroad, ...wide);
      if (u.uSunAt) gl.uniform3f(u.uSunAt, ...at, much);
      set?.(u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    if (this.shade && !quick) run(this.shades, this.open, u => gl.uniform2f(u.uMiddle, ...middle));
    const [a, b] = this.lights;
    run(this.light, a);
    // Three times, each over what the one before has spread.
    for (const [from, to, step, reach] of [[a, b, 1.5, 0.12], [b, a, 4.5, 0.85], [a, b, 11, 0]]) {
      gl.activeTexture(gl.TEXTURE0 + UNIT.uLight);
      gl.bindTexture(gl.TEXTURE_2D, from.map);
      run(this.spread, to, u => { gl.uniform1f(u.uStep, step); gl.uniform1f(u.uReach, reach); });
    }
    gl.bindTexture(gl.TEXTURE_2D, b.map);
    run(last, { to: into, w, h }, u => gl.uniform1f(u.uMuch, quick ? 0 : 1));
    for (const [unit, map] of maps) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, map); }
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
  }

  // A picture of w by h to draw on.
  #sheet(w, h, format = this.gl.RGBA8, filter = this.gl.LINEAR) {
    const { gl } = this, map = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    this.kept.push(() => gl.deleteTexture(map));
    return map;
  }

  // Something to draw into, of these: [attachment, map].
  #target(...maps) {
    const { gl } = this, to = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    for (const [of, map] of maps) gl.framebufferTexture2D(gl.FRAMEBUFFER, of, gl.TEXTURE_2D, map, 0);
    this.kept.push(() => gl.deleteFramebuffer(to));
    return to;
  }

  #size(w, h) {
    this.#free();
    const { gl } = this, was = gl.getParameter(gl.TEXTURE_BINDING_2D), many = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), color = gl.COLOR_ATTACHMENT0;
    Object.assign(this, { w, h, to: gl.createFramebuffer() });
    const { to } = this;
    this.kept.push(() => gl.deleteFramebuffer(to));
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    for (const [of, as] of [[color, gl.RGBA8], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24]]) {
      const b = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, b);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, as, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, of, gl.RENDERBUFFER, b);
      this.kept.push(() => gl.deleteRenderbuffer(b));
    }
    this.picture = this.#sheet(w, h);
    this.deep = this.shade ? this.#sheet(w, h, gl.DEPTH_COMPONENT24, gl.NEAREST) : null;
    this.flat = this.#target([color, this.picture], ...(this.deep ? [[gl.DEPTH_ATTACHMENT, this.deep]] : []));
    const small = (k, ...of) => {
      const [a, b] = [w, h].map(v => Math.max(1, Math.ceil(v / k))), map = this.#sheet(a, b, ...of);
      return { map, w: a, h: b, to: this.#target([color, map]) };
    };
    this.open = this.shade ? small(2, gl.RGBA8, gl.NEAREST) : null;
    this.lights = [small(4), small(4)];
    gl.bindTexture(gl.TEXTURE_2D, was);
  }

  #free() { for (const f of this.kept.splice(0)) f(); }

  close() { this.#free(); this.gl.deleteVertexArray(this.none); }
}
export { NEARBY };
