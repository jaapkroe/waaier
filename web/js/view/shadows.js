// The shadows the sun throws in the 3D world (world3d.js; docs/world3d.md,
// "Shadows"): what it sees, as depths, in LAYERS round the camera. What
// stands still is drawn in them once and again only when the camera has come
// some way; the riders every picture, in a layer of their own.
import { EX } from '../engine/scenery.js';

const SIZE = 2048; // pixels to a side of each layer
const DEEP = 700;  // m towards the sun and away from it
// r: m from the middle to each side; ahead: m from the camera to the middle.
export const LAYERS = [{ r: 26, ahead: 24 }, { r: 60, ahead: 48 }, { r: 480, ahead: 400 }];
const MOVES = 0.12; // of r: how far the middle goes before what stands still is drawn again

const NOWHERE = new Float32Array(16 * LAYERS.length);

// For the shaders. In the vertex shader vP is the place from the camera, m,
// as drawn. shaded(c, n, k): the colour c of what faces n, that has the sun
// in it, as it is where something stands between; k: how rough it is, so
// that it does not shade itself. How much darker comes from how much of a place's
// light the sun gives: SKY against the sun on the face, as on a screen (2.2).
export const SHADED = `
in highp vec3 vP;
uniform highp sampler2DArrayShadow uShade;
uniform highp mat4 uSunM[${LAYERS.length}];
uniform highp vec3 uToSun; // towards the sun
uniform highp float uFog;
const float SKY = 0.3;
float lit(int k, highp vec3 q) {
  highp float t = ${(0.75 / SIZE).toFixed(6)};
  return (texture(uShade, vec4(q.xy + vec2(-t, -t), float(k), q.z)) + texture(uShade, vec4(q.xy + vec2(t, -t), float(k), q.z))
    + texture(uShade, vec4(q.xy + vec2(-t, t), float(k), q.z)) + texture(uShade, vec4(q.xy + vec2(t, t), float(k), q.z))) * 0.25;
}
bool within(highp vec3 q) { return all(greaterThan(q, vec3(0.004))) && all(lessThan(q, vec3(0.996))); }
vec3 shaded(vec3 c, highp vec3 n, float k) {
  float sun = dot(n, uToSun);
  if (sun <= 0.0) return c;
  highp vec3 q0 = (uSunM[0] * vec4(vP + n * 0.03 * k, 1.0)).xyz, q1 = (uSunM[1] * vec4(vP + n * 0.1 * k, 1.0)).xyz, q2 = (uSunM[2] * vec4(vP + n * 0.7 * k, 1.0)).xyz;
  float l = within(q1) ? lit(1, q1) : 1.0;
  if (!within(q1) && within(q2)) { highp vec2 e = abs(q2.xy - 0.5) * 2.0; l = mix(lit(2, q2), 1.0, smoothstep(0.8, 1.0, max(e.x, e.y))); }
  if (within(q0)) l = min(l, lit(0, q0));
  vec3 dark = pow(vec3(SKY) / (SKY + sun), vec3(0.47, 0.455, 0.42)); // the sky's light is a little blue
  return c * mix(vec3(1.0), dark, (1.0 - l) * exp(-length(vP) / uFog));
}
// Of a flat face.
vec3 shaded(vec3 c) {
  highp vec3 n = cross(dFdx(vP), dFdy(vP));
  return shaded(c, normalize(n) * (dot(n, vP) > 0.0 ? -1.0 : 1.0), 1.0);
}`;

export class Shadows {
  // sun: towards it (engine/sky.js's lightOf).
  constructor(gl, sun) {
    this.gl = gl;
    this.sun = sun;
    const [x, y] = sun, h = Math.hypot(x, y) || 1;
    this.right = [y / h, -x / h, 0];
    this.up = [-this.right[1] * -sun[2], -sun[2] * this.right[0], -(sun[0] * this.right[1] - sun[1] * this.right[0])];
    this.map = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.map);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT16, SIZE, SIZE, LAYERS.length);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.activeTexture(gl.TEXTURE0);
    const was = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    this.layers = LAYERS.map((l, k) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.map, 0, k);
      gl.drawBuffers([gl.NONE]);
      return { ...l, f, at: null, key: null };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, was);
    this.matrices = new Float32Array(16 * LAYERS.length);
  }

  // The layers for this camera. key: what stands still is another when this
  // is; draw(k, view, at): draws what throws shadows in layer k, as seen by
  // view (scenery.js's lens, as far as its `sight` reads it) from `at`.
  frame(cam, key, draw) {
    const { gl } = this, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    // The camera as drawn: heights EX times as big, above the sea.
    const eye = [cam.x, cam.y, cam.z - cam.ground * (1 - EX)], foot = cam.ground * EX;
    const was = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    this.layers.forEach((l, k) => {
      const want = [cam.x + Math.sin(cam.yaw) * l.ahead, cam.y + Math.cos(cam.yaw) * l.ahead, foot];
      const gone = !l.at || Math.hypot(want[0] - l.at[0], want[1] - l.at[1], want[2] - l.at[2]) > l.r * MOVES;
      if (k && !gone && l.key === key) return;
      // Its middle on whole pixels: what stands still throws the same shadow each time.
      const px = (2 * l.r) / SIZE, a = Math.round(dot(this.right, want) / px) * px, b = Math.round(dot(this.up, want) / px) * px, c = dot(this.sun, want);
      l.at = [0, 1, 2].map(i => this.right[i] * a + this.up[i] * b + this.sun[i] * c);
      l.key = key;
      gl.bindFramebuffer(gl.FRAMEBUFFER, l.f);
      gl.viewport(0, 0, SIZE, SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      // Twice all of it: the same place on the map, and 2 m ahead for `sight`, not behind.
      const m = this.#matrix(l, [0, 0, 0], 2, 0);
      const at = l.at;
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 3);
      draw(k, { m, lift: z => z * EX - at[2] }, { x: at[0], y: at[1], z: at[2], ground: 0 });
      gl.disable(gl.POLYGON_OFFSET_FILL);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, was);
    this.layers.forEach((l, k) => this.matrices.set(this.#matrix(l, eye.map((v, i) => v - l.at[i]), 0.5, 0.5), k * 16));
  }

  // From a place (from `off` m beside the layer's middle) to where it lies on its map, times k plus `plus`.
  #matrix({ r }, off, k, plus) {
    const rows = [this.right.map(v => v / r), this.up.map(v => v / r), this.sun.map(v => -v / DEEP)], m = new Float32Array(16);
    rows.forEach((row, i) => {
      for (let c = 0; c < 3; c++) m[c * 4 + i] = row[c] * k;
      m[12 + i] = (row[0] * off[0] + row[1] * off[1] + row[2] * off[2]) * k + plus;
    });
    m[15] = plus ? 1 : k;
    return m;
  }

  // For a program that has SHADED. on: else every place lies outside the maps, in the sun.
  tell(u, on = true) {
    const { gl } = this;
    gl.uniform1i(u.uShade, 1);
    gl.uniformMatrix4fv(u['uSunM[0]'], false, on ? this.matrices : NOWHERE);
    gl.uniform3f(u.uToSun, ...this.sun);
  }

  close() {
    for (const l of this.layers) this.gl.deleteFramebuffer(l.f);
    this.gl.deleteTexture(this.map);
  }
}
