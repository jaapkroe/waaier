// The light and the weather over the 3D world (world3d.js), as its shaders
// have them (shaders/scene.js's SCENE): one block of numbers, written once a
// frame, so that all of them may change while one rides. docs/world3d.md,
// "The light".
import { blow, galeOf, graded, lightOf, skyPicture } from '../engine/sky.js';
import { SKY_WIDE } from './shaders/scene.js';

// The binding every program has its block Scene on.
const AT = 0;
const DRIFT = 11.45; // m/s: how fast the clouds go by where the wind is 1 long (sky.js's blow)

export class Light {
  // sky: skyOf's or skyNow's, with the ride's wind. fog: m, how far one sees at most, whatever the weather. come: called when a sky's picture has.
  constructor(gl, sky, come) {
    this.gl = gl;
    this.come = come;
    this.far = Infinity;
    this.data = new Float32Array(44);
    this.buffer = gl.createBuffer();
    gl.bindBufferBase(gl.UNIFORM_BUFFER, AT, this.buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    this.picture = null; // of the sky: {url, map, span, come: the promise of it}
    this.set(sky);
  }

  // From now on it is this sky. Its season is the build's, not this. True: another light than there was.
  set(sky) {
    const { time, weather, lat, to, k = 0, rain, wet, wind } = sky, key = [time, weather, lat, ...(k ? [to, k] : []), rain, wet, wind?.bft, wind?.from].join();
    if (key === this.key) return false;
    this.key = key;
    this.L = lightOf(sky);
    this.blow = blow(wind);
    this.gale = galeOf(wind);
    this.url = skyPicture(sky);
    return true;
  }

  // The picture of this sky, where the server has one, as it comes; that of another goes.
  ask() {
    if (this.picture?.url === this.url) return this.picture.come;
    this.gl.deleteTexture(this.picture?.map || null);
    const p = (this.picture = { url: this.url, span: 0 });
    return (p.come = this.url ? this.#fetch(p) : Promise.resolve());
  }

  // With mipmaps for the sky on a wet road, blurred.
  async #fetch(p) {
    const { gl } = this, r = await fetch(p.url).catch(() => null);
    const img = r?.ok ? await createImageBitmap(await r.blob()).catch(() => null) : null;
    if (!img || gl.isContextLost() || this.picture !== p) return;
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

  // As this frame has it: into the block, and the sky's picture on unit 3. time: s of riding; clouds:
  // whether they are painted (pictures.js).
  write(time, clouds) {
    // The clouds over a place are those that lay so far back, the way the wind comes from.
    const back = this.blow.map(v => (-v * DRIFT * time) % SKY_WIDE);
    const { gl, L } = this, p = this.picture?.url === this.url ? this.picture : null, span = p?.span || 0;
    // Lifted as the sky's picture is, which the haze meets; the painted sky has its own colours.
    const up = [L.top, L.low, L.haze].map(c => graded([1, span ? L.grade[3] : 0, 1], c));
    this.haze = up[2];
    this.data.set([...L.sunlight, L.shine, ...L.sun, time % 3600, ...L.skylight, L.clouds.grey, ...L.groundlight, L.wet, ...up[2], this.fog, ...L.air, L.rain,
      ...L.grade, ...up[0], L.clouds.cover, ...up[1], clouds ? 1 : 0, span, Math.atan2(L.sun[0], L.sun[1]), ...back,
      ...this.blow, this.gale, 0]);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, AT, this.buffer);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.data);
    if (!span) return;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, p.map);
    gl.activeTexture(gl.TEXTURE0);
  }

  // A program just made: its block, and the unit of the sky's picture.
  bind(p, u) {
    const { gl } = this, i = gl.getUniformBlockIndex(p, 'Scene');
    if (i !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, i, AT);
    if (u.uSkyMap) { gl.useProgram(p); gl.uniform1i(u.uSkyMap, 3); }
  }

  close() {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteTexture(this.picture?.map || null);
    this.picture = null;
  }
}
