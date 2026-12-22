// The light and the weather over the 3D world (world3d.js), as its shaders
// have them (shaders/scene.js's SCENE): one block of numbers, written once a
// frame, so that all of them may change while one rides. docs/world3d.md,
// "The light". Of two skies a part of each: lightOf's numbers mixed
// (engine/sky.js's mixLight), and both their pictures.
import { graded, lightOf, mixLight, skyPicture } from '../engine/sky.js';

// The binding every program has its block Scene on.
const AT = 0;

export class Light {
  // sky: skyOf's. fog: m, how far one sees at most, whatever the weather. come: called when a sky's picture has.
  constructor(gl, sky, come) {
    this.gl = gl;
    this.come = come;
    this.far = Infinity;
    this.data = new Float32Array(40);
    this.buffer = gl.createBuffer();
    gl.bindBufferBase(gl.UNIFORM_BUFFER, AT, this.buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    this.pictures = new Map(); // the skies', by url: {map, span}, and the promise of each
    this.set(sky);
  }

  // The sky is k of the way from sky a to sky b (skyOf's). Their season is the build's, not this.
  // True: another light than there was.
  set(a, b = a, k = 0) {
    const key = [a.time, a.weather, a.lat, b.time, b.weather, b.lat, k].join();
    if (key === this.key) return false;
    this.key = key;
    this.L = k ? mixLight(lightOf(a), lightOf(b), k) : lightOf(a);
    this.of = [skyPicture(a), skyPicture(b)];
    this.k = this.of[0] === this.of[1] ? 0 : k;
    return true;
  }

  // The pictures of these skies, as they come; the others go.
  ask() {
    for (const [url, p] of this.pictures) if (!this.of.includes(url)) { this.gl.deleteTexture(p.map || null); this.pictures.delete(url); }
    return Promise.all(this.of.map(url => {
      if (!this.pictures.has(url)) { const p = { span: 0 }; p.come = this.#picture(url, p); this.pictures.set(url, p); }
      return this.pictures.get(url).come;
    }));
  }

  // The picture of a sky, once it has come; till then only its colours;
  // with mipmaps for the sky on a wet road, blurred.
  async #picture(url, p) {
    const { gl } = this, r = await fetch(url).catch(() => null);
    const img = r?.ok ? await createImageBitmap(await r.blob()).catch(() => null) : null;
    if (!img || gl.isContextLost() || this.pictures.get(url) !== p) return;
    p.map = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, p.map);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    p.span = (2 * Math.PI * img.height) / img.width; // as many pixels a degree up as round: it reaches this high (rad)
    img.close();
    this.come();
  }

  // How far one sees on the level, m.
  get fog() { return Math.min(this.far, this.L.far); }

  // As this frame has it: into the block, and the skies' pictures on units 3 and 7. time: s of riding; clouds:
  // whether they are painted (pictures.js).
  write(time, clouds) {
    const { gl, L } = this, [a, b] = this.of.map(url => this.pictures.get(url)), spans = [a?.span || 0, b?.span || 0];
    // Lifted as the skies' pictures are, which the haze meets; the painted sky has its own colours.
    const h = spans[0] || spans[1] ? L.grade[3] : 0, up = [L.top, L.low, L.haze].map(c => graded([1, h, 1], c));
    // Of two skies only one's picture there: that one.
    const k = !spans[1] ? 0 : !spans[0] ? 1 : this.k;
    this.haze = up[2];
    this.data.set([...L.sunlight, L.shine, ...L.sun, time % 3600, ...L.skylight, L.clouds.grey, ...L.groundlight, L.wet, ...up[2], this.fog, ...L.air, L.rain,
      ...L.grade, ...up[0], L.clouds.cover, ...up[1], clouds ? 1 : 0, spans[0], spans[1] || spans[0], k, Math.atan2(L.sun[0], L.sun[1])]);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, AT, this.buffer);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.data);
    [[gl.TEXTURE3, a], [gl.TEXTURE7, b]].forEach(([unit, p]) => { if (p?.map) { gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D, p.map); } });
    gl.activeTexture(gl.TEXTURE0);
  }

  // A program just made: its block, and the units of the skies' pictures.
  bind(p, u) {
    const { gl } = this, i = gl.getUniformBlockIndex(p, 'Scene');
    if (i !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, i, AT);
    if (u.uSkyA) { gl.useProgram(p); gl.uniform1i(u.uSkyA, 3); gl.uniform1i(u.uSkyB, 7); }
  }

  close() {
    this.gl.deleteBuffer(this.buffer);
    for (const p of this.pictures.values()) this.gl.deleteTexture(p.map || null);
    this.pictures.clear();
  }
}
