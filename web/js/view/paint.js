// The pictures of the 3D world made by the app itself, on the GPU, while the
// world builds (docs/world3d.md, "Pictures"): of what the ground, the roads,
// the houses, the riders and the trunks are made of (paintings.js) and the
// sprays of leaves (leaves.js), each a layer of a texture array with its
// mipmaps. Where the server has a model's picture of one (generate/), that
// takes its layer's place as it comes.
//
// A layer is made in two steps: its painting, or a picture, on a sheet of
// its own, with its colours and how high it is (its alpha); then from that
// the layer, brought to its plain colour on the whole, and how steeply it
// slopes at each point (`slopes`), for its light.

import { LUMA } from '../engine/sky.js';
import { linked, pause, program } from './programs.js';

// The noises the paintings are made of. All repeat over a whole number of
// cells, so a painting's edges meet. u: the place on the painting, 0..1.
export const NOISE = `
uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
// A cell that lies up to 8 paintings before the first, as one of the painting: what % gives below 0 is each GPU's own.
ivec2 wrap(ivec2 c, ivec2 per) { return (c + 8 * per) % per; }
// Three numbers, 0..1, of a cell.
vec3 rnd(ivec2 c, ivec2 per, int s) { return vec3(pcg(uvec3(wrap(c, per), s)) >> 8u) / 16777215.0; }
// Noise of all sizes, some -1..1, the largest of per cells (a whole number of times 4, 8, 16 or 32), read from
// CLOUDY's field that begins there, so that it does not repeat within the painting where it can be seen; s: which.
float fbm(vec2 u, ivec2 per, int s) {
  float few = float(min(per.x, per.y));
  int c = few < 6.0 ? 0 : few < 12.0 ? 1 : few < 24.0 ? 2 : 3;
  vec2 k = max(floor(vec2(per) / float(4 << c) + 0.5), 1.0);
  return textureLod(uNoise, u * k + vec2(float(s) * 0.37, float(s) * 0.613), log2(max(k.x, k.y) * 512.0 / uN))[c] * 2.4 - 1.2;
}
float fbm(vec2 u, int per, int s) { return fbm(u, ivec2(per), s); }
// Grains: noise of one size, of per cells, no two alike.
float grit(vec2 u, int per, int s) {
  vec2 x = u * float(per), f = fract(x), w = f * f * (3.0 - 2.0 * f);
  ivec2 i = ivec2(floor(x)), n = ivec2(per);
  return mix(mix(rnd(i, n, s).x, rnd(i + ivec2(1, 0), n, s).x, w.x), mix(rnd(i + ivec2(0, 1), n, s).x, rnd(i + 1, n, s).x, w.x), w.y) * 2.0 - 1.0;
}
// Stones, clods, plates: cells round a point each (Worley). How far to the
// nearest point, how far to the edge with the next cell, and two numbers of its own; from it: the way from that point.
vec2 from;
vec4 cells(vec2 u, ivec2 per, int s, float loose) {
  vec2 x = u * vec2(per), f = fract(x), near = vec2(0.0), at[9];
  ivec2 i = ivec2(floor(x));
  vec3 own = vec3(0.0);
  float d1 = 9.0, edge = 9.0;
  for (int k = 0; k < 9; k++) {
    ivec2 o = ivec2(k % 3, k / 3) - 1;
    vec3 r = rnd(i + o, per, s);
    at[k] = vec2(o) + 0.5 + loose * (r.xy - 0.5) - f;
    float d = dot(at[k], at[k]);
    if (d < d1) { d1 = d; near = at[k]; own = r; }
  }
  for (int k = 0; k < 9; k++) {
    vec2 to = at[k] - near;
    if (dot(to, to) > 1e-4) edge = min(edge, dot(0.5 * (near + at[k]), normalize(to)));
  }
  from = -near;
  return vec4(sqrt(d1), edge, own.z, fract(own.x * 17.31 + own.y * 5.17));
}
// A pebble in some of the cells, those whose number is over few: how high it stands here, 0..1, and two numbers of its own.
vec3 pebble(vec2 u, int per, int s, float few) {
  vec4 c = cells(u, ivec2(per), s, 0.8);
  float a = c.w * 6.2832, r = 0.36 * (0.45 + 0.55 * fract(c.z * 91.7));
  vec2 d = abs(mat2(cos(a), -sin(a), sin(a), cos(a)) * from) * vec2(1.0, 1.15 + 0.5 * fract(c.w * 13.3));
  float l = pow(d.x * d.x * d.x + d.y * d.y * d.y, 0.3333) / r;
  return vec3(c.z > few ? max(0.0, 1.0 - l * l) : 0.0, c.w, fract(c.z * 37.1));
}
// A row of bricks, slabs or tiles, one over the other, each row shifted by
// shift of a brick: how far from the joint (m), the place on the brick (m, from its middle) and two numbers of its own.
struct Brick { float edge; vec2 at; vec3 own; };
Brick bricks(vec2 u, ivec2 per, vec2 size, float shift, float joint, float corner, float uneven, int s) {
  float row = floor(u.y * float(per.y));
  vec2 x = vec2(u.x * float(per.x) + shift * mod(row, 2.0), u.y * float(per.y));
  ivec2 c = ivec2(floor(x));
  vec3 r = rnd(c, per, s), q = rnd(c, per, s + 1);
  vec2 cell = size / vec2(per), at = (fract(x) - 0.5) * cell, half_ = 0.5 * cell - 0.5 * joint - uneven * q.xy * joint;
  vec2 e = abs(at + (r.xy - 0.5) * uneven * joint) - half_ + corner;
  float d = corner - length(max(e, 0.0)) - min(max(e.x, e.y), 0.0);
  return Brick(d, at, vec3(r.z, q.z, fract(r.x * 13.7 + q.y * 3.1)));
}
`;

const VS = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1, gl_VertexID == 2) * 4.0 - 1.0, 0.0, 1.0); }`;
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;`;
const GIVEN = `
uniform vec3 P;
uniform float S;
uniform float uN;
uniform sampler2D uNoise;
${NOISE}`;

// A painting's own shader: paint gives of a place u its colour and how
// high it is, 0..1; P: its plain colour; S: m to a side.
const ground = glsl => `${HEAD}
out vec4 o;
${GIVEN}
${glsl}
void main() { o = max(paint(gl_FragCoord.xy / uN), 0.0); }`;
// A photo (generate/scans.py) as a painting: its colours in its upper half, how high it is in its lower. worn: laid over a paint, as
// paintings.js has it: how light it is, its mortar, up to joint high, and how much warmer than the rest of it.
const PHOTO = (worn, joint = 0) => `
uniform sampler2D uPhoto;
vec4 paint(vec2 u) {
  vec2 at = u * vec2(1.0, 0.5);
  vec3 c = textureLod(uPhoto, at, 0.0).rgb;
  float high = textureLod(uPhoto, at + vec2(0.0, 0.5), 0.0).g;
  ${worn ? `float y = dot(c, vec3(${LUMA})), mortar = ${joint ? `smoothstep(${(joint + 0.1).toFixed(2)}, ${(joint - 0.1).toFixed(2)}, high)` : '0.0'};
  return vec4(y, mortar, clamp(0.5 + 0.8 * (c.r - c.b) / max(y, 0.1), 0.0, 1.0), high);` : 'return vec4(c, high);'}
}`;
// What is strewn over it (paintings.js: strew), n of them, one over the
// other: blades, leaves, twigs. lie: how long and how wide it is (m; 0: not
// there), which way it lies and how far it bends, of where it lies (at),
// numbers of its own (r, q) and how late it comes, so how high it lies (z);
// look: its colour and height, of how far along it is (k), how far beside
// its midrib (x, -1..1) and the same. leaf: 1 pointed at both ends, 0 only at
// its tip. Each four times, so that what goes over an edge comes in at the
// other: far: how far it can reach, m.
const BENDS = 5;
const strewn = ({ lie, look, leaf = 0, far = 0.12 }) => [`${HEAD}
uniform float uMany;
uniform int uSeed;
${GIVEN}
out vec2 vOn;
flat out vec3 vR, vQ;
flat out float vZ;
vec4 lie(vec2 at, vec3 r, vec3 q, float z) { ${lie} }
void main() {
  int id = gl_InstanceID >> 2, n = gl_InstanceID & 3;
  vec2 at = rnd(ivec2(id, 0), ivec2(1 << 20), uSeed).xy, to = vec2(n & 1, n >> 1) * (1.0 - 2.0 * step(0.5, at)), edge = min(at, 1.0 - at);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if ((to.x != 0.0 && edge.x > ${far.toFixed(3)} / S) || (to.y != 0.0 && edge.y > ${far.toFixed(3)} / S)) return;
  vR = rnd(ivec2(id, 1), ivec2(1 << 20), uSeed);
  vQ = rnd(ivec2(id, 2), ivec2(1 << 20), uSeed);
  vZ = (float(id) + 0.5) / uMany;
  vec4 it = lie(at, vR, vQ, vZ);
  if (it.x <= 0.0) return;
  float k = float(gl_VertexID >> 1) / ${BENDS}.0, side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float w = max(it.y / S * 0.5 * ${leaf ? '2.6 * sqrt(k) * (1.0 - k)' : 'min(1.0, 1.35 * (1.0 - k * k))'}, 0.5 / uN);
  vec2 d = vec2(cos(it.z), sin(it.z));
  vOn = vec2(k, side);
  gl_Position = vec4((at + to + (d * (k - 0.5) + vec2(-d.y, d.x) * it.w * (k * k - 0.33)) * it.x / S + vec2(-d.y, d.x) * side * w) * 2.0 - 1.0, 0.0, 1.0);
}`, `${HEAD}
${GIVEN}
in vec2 vOn;
flat in vec3 vR, vQ;
flat in float vZ;
out vec4 o;
vec4 look(float k, float x, vec3 r, vec3 q, float z, vec2 u) { ${look} }
void main() { o = max(look(vOn.x, vOn.y, vR, vQ, vZ, gl_FragCoord.xy / uN), 0.0); }`];
// The noise fbm reads: four fields of slopes at a grid's corners (Perlin), octave on octave, the first of 4, 8, 16 and 32 cells.
const CLOUDY = `${HEAD}
out vec4 o;
uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x;
  v.z += v.x * v.y; return v; }
float noise(vec2 x, int per, int s) {
  ivec2 i = ivec2(floor(x));
  vec2 f = fract(x), w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float v[4];
  for (int k = 0; k < 4; k++) {
    ivec2 at = ivec2(k & 1, k >> 1);
    float a = float(pcg(uvec3((i + at) % per, s)).x >> 8u) * 6.2831853 / 16777216.0;
    v[k] = dot(vec2(cos(a), sin(a)), f - vec2(at));
  }
  return 1.6 * mix(mix(v[0], v[1], w.x), mix(v[2], v[3], w.x), w.y);
}
void main() {
  vec4 all;
  for (int c = 0; c < 4; c++) {
    float v = 0.0, a = 0.55;
    for (int per = 4 << c; per <= 256; per *= 2) { v += a * noise(gl_FragCoord.xy / 512.0 * float(per), per, 7 * c + per); a *= 0.5; }
    all[c] = (v + 1.2) / 2.4;
  }
  o = all;
}`;

// The sheet (uFrom) as its layer, and as its slopes. uGoal: the colour it is
// to have on the whole, or below 0 its own; uShow: how much of its light and
// dark it keeps; uSteep: how high its highest is, in pixels; uEven: 1: its
// patches of a quarter of its width and more are evened out, so that laid side
// by side it shows no pattern. uKind: 0 a
// painting; 1 one with holes, its colours times its alpha, its colour beyond
// its edges that of what is nearest, so that no rim shows; 2 one only laid
// over a paint (WORN); 3 and 4 a picture, of colour and laid over a paint:
// as high as it is light.
const LAYER = `${HEAD}
uniform sampler2D uFrom;
uniform float uLast; // its last mip
uniform float uN;
uniform int uKind;
uniform vec4 uGoal;
uniform sampler2D uFirst;
uniform float uShow, uSteep, uEven;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oSlope;
const vec3 LUMA = vec3(${LUMA});
vec4 at(vec2 p) { return textureLod(uFrom, p / uN, log2(float(textureSize(uFrom, 0).x) / uN)); }
float high(vec2 p) { return uKind < 3 ? at(p).a : dot(textureLod(uFrom, p / uN, log2(float(textureSize(uFrom, 0).x) / uN) + 1.0).rgb, LUMA); }
// How much of the goal the first try, uFirst, fell short (uGoal.a 1), as what is lightest is white already; of one with holes, where it is there.
vec3 lost() { vec4 f = textureLod(uFirst, vec2(0.5), 7.0); return uGoal.rgb - f.rgb / (uKind == 1 ? max(f.a, 0.001) : 1.0); }
void main() {
  vec2 p = gl_FragCoord.xy;
  vec4 c = at(p), all = textureLod(uFrom, vec2(0.5), uLast);
  if (uKind == 1) {
    vec4 q = c;
    for (float l = 1.0; l <= uLast && q.a < 0.1; l += 1.0) q = textureLod(uFrom, p / uN, l);
    c.rgb = q.rgb / max(q.a, 0.001);
    all.rgb /= max(all.a, 0.001);
  }
  if (uEven > 0.5) c.rgb *= mix(vec3(1.0), all.rgb / max(textureLod(uFrom, p / uN, uLast - 2.5).rgb, vec3(0.02)), uKind == 2 ? vec3(1.0, 0.0, 0.0) : vec3(1.0));
  float y = dot(c.rgb, LUMA), mean = max(dot(all.rgb, LUMA), 0.02);
  vec3 goal = uGoal.r < 0.0 ? all.rgb : uGoal.rgb;
  if (uGoal.a > 0.5) goal += lost();
  if (uKind == 2) o = vec4(0.5 * c.r / max(all.r, 0.02), c.gba);
  else if (uKind == 4) o = vec4(0.5 * mix(1.0, y / mean, uShow), 0.0, 0.5, y);
  else o = vec4(mix(goal, c.rgb * goal / max(all.rgb, vec3(0.004)), uShow), uKind == 3 ? y : c.a);
  o = clamp(o, 0.0, 1.0); // as a layer holds it, so that the first try shows what is lost
  if (uKind == 1 && uGoal.a < 0.5) o.rgb *= o.a;
  vec2 g = vec2(high(p + vec2(1, 0)) - high(p - vec2(1, 0)), high(p + vec2(0, 1)) - high(p - vec2(0, 1))) * 0.5 * uSteep;
  oSlope = vec4(g / max(1.0, max(abs(g.x), abs(g.y))) * 0.5 + 0.5, 0.0, 1.0);
}`;
// A layer of an array as it is.
const COPY = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uMap, uSlopes;
uniform int uLayer;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oSlope;
void main() {
  ivec3 at = ivec3(gl_FragCoord.xy, uLayer);
  o = texelFetch(uMap, at, 0);
  oSlope = texelFetch(uSlopes, at, 0);
}`;
const OPEN = 1, WORN = 2;
// The first of two texture units of its own, and how many pixels to a side its goal is measured at.
const FROM = 14, FIRST = 128;

// The colour [r, g, b] a painting has on the whole: its plain one, or as light as that its own.
export function wholeOf({ own }, plain) {
  if (!own) return plain;
  const c = [1, 3, 5].map(k => parseInt(own.slice(k, k + 2), 16)), y = v => LUMA[0] * v[0] + LUMA[1] * v[1] + LUMA[2] * v[2];
  return c.map(v => (v * y(plain)) / y(c));
}

export class Painter {
  constructor(gl) {
    this.gl = gl;
    this.layer = program(gl, VS, LAYER);
    this.copier = program(gl, VS, COPY);
    this.frame = gl.createFramebuffer();
    this.sent = []; // fences after its last paintings (keepUp)
    // As fine as the GPU has it: of 8 bits its slopes would show steps.
    this.fine = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  }

  // Waits until the GPU is at most `behind` paintings behind, so that it has time for the page between them.
  async #keepUp(behind = 1) {
    const { gl, sent } = this;
    sent.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0));
    gl.flush();
    await pause();
    while (sent.length > behind && !gl.isContextLost()) {
      if (gl.getSyncParameter(sent[0], gl.SYNC_STATUS) === gl.SIGNALED) gl.deleteSync(sent.shift()); else await pause();
    }
  }

  // An array of n × n pixels for `layers` pictures: map, and slopes with it
  // (its light: which way and how steep it slopes, per m, ±1 over 0..1). Its
  // colours are sharp also where they are seen at a slant, in up to so many looks (slant). null: no room.
  array(n, layers, sloping, slant = 4) {
    const { gl } = this, make = (format, looks) => {
      const map = gl.createTexture(), an = gl.getExtension('EXT_texture_filter_anisotropic');
      gl.activeTexture(gl.TEXTURE0 + FROM);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, map);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(n) + 1, format, n, n, layers);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(looks, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      return map;
    };
    while (gl.getError() !== gl.NO_ERROR && !gl.isContextLost());
    const out = { n, layers, map: make(gl.RGBA8, slant), slopes: sloping ? make(gl.RG8, 1) : null };
    if (gl.getError() === gl.NO_ERROR) return out;
    this.drop(out);
    return null;
  }

  // The layers of `from` as the first of a, which is of the same size; false when the GPU is gone. Painted over, not copied
  // (copyTexSubImage3D): there a phone's GPU, an Adreno, read the first layer for each, so grass and asphalt came out as slabs.
  async copy(from, a) {
    const { gl, copier: { p, u } } = this;
    if (!(await linked(gl, this.copier))) return false;
    for (let i = 0; i < from.layers; i++) {
      gl.useProgram(p);
      [from.map, from.slopes || from.map].forEach((map, k) => { gl.activeTexture(gl.TEXTURE0 + FROM + k); gl.bindTexture(gl.TEXTURE_2D_ARRAY, map); });
      gl.uniform1i(u.uMap, FROM);
      gl.uniform1i(u.uSlopes, FROM + 1);
      gl.uniform1i(u.uLayer, i);
      this.#draw(a.n, [[a.map, i], ...(a.slopes ? [[a.slopes, i]] : [])]);
    }
    gl.activeTexture(gl.TEXTURE0);
    return true;
  }

  drop(a) { for (const t of [a?.map, a?.slopes]) if (t) this.gl.deleteTexture(t); }

  // A sheet of n × n, painted on or a picture put on it, with its mipmaps. times: its colours times its alpha.
  #sheet(n, source, times = true) {
    const { gl } = this, map = gl.createTexture(), last = Math.floor(Math.log2(n));
    gl.activeTexture(gl.TEXTURE0 + FROM);
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (!source) gl.texStorage2D(gl.TEXTURE_2D, last + 1, this.fine ? gl.RGBA16F : gl.RGBA8, n, n);
    else {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, times);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    return { map, last };
  }

  // The program in use over the whole of what is attached, [map, layer], n × n; or `many` strips strewn over it.
  #draw(n, at, many = 0) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    at.forEach(([map, layer], i) => (layer === undefined ? gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, map, 0)
      : gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, map, 0, layer)));
    gl.drawBuffers(at.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    for (const k of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SAMPLE_ALPHA_TO_COVERAGE]) gl.disable(k);
    gl.viewport(0, 0, n, n);
    gl.bindVertexArray(null);
    if (many) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * BENDS + 2, 4 * many);
    else gl.drawArrays(gl.TRIANGLES, 0, 3);
    at.forEach((_, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, null, 0));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // A sheet as layer i of a: kind, goal, show, steep and even as LAYER has them.
  #put(a, i, sheet, { kind, goal, show = 1, steep = 0, even = false }) {
    const { gl } = this, { u } = this.layer;
    const lay = (n, uGoal, to) => {
      gl.useProgram(this.layer.p);
      gl.activeTexture(gl.TEXTURE0 + FROM);
      gl.bindTexture(gl.TEXTURE_2D, sheet.map);
      gl.uniform1i(u.uFrom, FROM);
      gl.uniform1i(u.uFirst, FROM + 1);
      gl.uniform1f(u.uLast, sheet.last);
      gl.uniform1f(u.uN, n);
      gl.uniform1i(u.uKind, kind);
      gl.uniform4f(u.uGoal, ...uGoal);
      gl.uniform1f(u.uShow, show);
      gl.uniform1f(u.uSteep, steep);
      gl.uniform1f(u.uEven, even ? 1 : 0);
      this.#draw(n, to);
    };
    // First small, to see what is lost of its lightest: that is added.
    let first = null;
    if (goal) {
      first = this.#sheet(FIRST);
      gl.activeTexture(gl.TEXTURE0 + FROM + 1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      lay(FIRST, [...goal, 0], [[first.map]]);
      gl.activeTexture(gl.TEXTURE0 + FROM + 1);
      gl.bindTexture(gl.TEXTURE_2D, first.map);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    lay(a.n, goal ? [...goal, 1] : [-1, -1, -1, 0], [[a.map, i], ...(a.slopes ? [[a.slopes, i]] : [])]);
    for (const m of [sheet, first]) if (m) gl.deleteTexture(m.map);
  }

  // The paintings (paintings.js's, or of leaves.js, {draw} on a canvas), each
  // {painting, plain, size}, as the layers of a from `first` on, one by one, the page free in between. True once all are.
  async paint(a, list, first = 0) {
    const { gl } = this, of = ({ painting: { glsl, strew = [] } }) => (glsl ? [program(gl, VS, ground(glsl)), ...strew.map(s => program(gl, ...strewn(s)))] : []);
    const cloudy = !this.cloudy && program(gl, VS, CLOUDY), programs = list.map(of);
    if (!(await linked(gl, this.layer))) return false;
    if (cloudy) {
      if (!(await linked(gl, cloudy))) return false;
      this.cloudy = this.#sheet(512).map;
      gl.useProgram(cloudy.p);
      this.#draw(512, [[this.cloudy]]);
      gl.bindTexture(gl.TEXTURE_2D, this.cloudy);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.deleteProgram(cloudy.p);
    }
    for (const [i, { painting, plain, size = 1 }] of list.entries()) {
      const goal = plain && wholeOf(painting, plain).map(v => v / 255);
      if (painting.draw) this.#put(a, first + i, this.#sheet(a.n, painting.draw(a.n, plain)), { kind: OPEN, goal });
      else {
        const sheet = this.#sheet(a.n);
        for (const [k, q] of programs[i].entries()) {
          if (!(await linked(gl, q))) return false;
          gl.useProgram(q.p);
          gl.activeTexture(gl.TEXTURE0 + FROM + 1);
          gl.bindTexture(gl.TEXTURE_2D, this.cloudy);
          gl.uniform1i(q.u.uNoise, FROM + 1);
          gl.uniform1f(q.u.uN, a.n);
          gl.uniform1f(q.u.S, size);
          gl.uniform3f(q.u.P, ...(goal || [1, 1, 1]));
          const { n } = painting.strew?.[k - 1] || {};
          if (n) { gl.uniform1f(q.u.uMany, n); gl.uniform1i(q.u.uSeed, k); }
          this.#draw(a.n, [[sheet.map]], n);
          gl.deleteProgram(q.p);
        }
        gl.activeTexture(gl.TEXTURE0 + FROM);
        gl.bindTexture(gl.TEXTURE_2D, sheet.map);
        gl.generateMipmap(gl.TEXTURE_2D);
        const { worn, show, relief = 0, wide } = painting;
        this.#put(a, first + i, sheet, { kind: worn ? WORN : 0, goal: worn ? undefined : goal, show, steep: (relief * a.n) / size, even: !wide });
      }
      gl.activeTexture(gl.TEXTURE0);
      await this.#keepUp();
      if (gl.isContextLost()) return false;
    }
    this.finish(a);
    await this.#keepUp(0);
    return !gl.isContextLost();
  }

  // Its mipmaps.
  finish(a) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + FROM);
    for (const t of [a.map, a.slopes]) if (t) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
    gl.activeTexture(gl.TEXTURE0);
  }

  // The photo (an ImageBitmap) of what a painting is of (paintings.js's photo), as layer i of a: finish() when all are there. False when the GPU is gone.
  async photo(a, i, img, { painting: { worn, relief, own, photo }, plain, size }) {
    const { gl } = this, it = { relief, own, ...photo }, q = program(gl, VS, ground(PHOTO(worn, it.joint)));
    if (!(await linked(gl, q))) return false;
    const from = this.#sheet(img.width, img), sheet = this.#sheet(a.n);
    gl.useProgram(q.p);
    gl.activeTexture(gl.TEXTURE0 + FROM + 1);
    gl.bindTexture(gl.TEXTURE_2D, from.map);
    gl.uniform1i(q.u.uPhoto, FROM + 1);
    gl.uniform1f(q.u.uN, a.n);
    this.#draw(a.n, [[sheet.map]]);
    gl.deleteProgram(q.p);
    gl.deleteTexture(from.map);
    gl.activeTexture(gl.TEXTURE0 + FROM);
    gl.bindTexture(gl.TEXTURE_2D, sheet.map);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.#put(a, i, sheet, { kind: worn ? WORN : 0, goal: worn ? undefined : wholeOf(it, plain).map(v => v / 255), show: it.show, steep: (it.relief * a.n) / size });
    gl.activeTexture(gl.TEXTURE0);
    await this.#keepUp();
    return !gl.isContextLost();
  }

  // A model's picture (an ImageBitmap) as layer i of a, its colours its own: finish() when all are there.
  // show: how much of its light and dark it shows; relief: how high its lightest is, m; size: m to a side.
  picture(a, i, img, { worn, show, relief, size }) {
    this.#put(a, i, this.#sheet(img.width, img), { kind: worn ? 4 : 3, show, steep: (relief * a.n) / size });
  }

  // One cut out (an ImageBitmap) as layer i of a, its colours and its alpha its own, its colours also where it is not there.
  cut(a, i, img) { this.#put(a, i, this.#sheet(img.width, img, false), { kind: 0 }); }

  close() {
    this.gl.deleteFramebuffer(this.frame);
    for (const q of [this.layer, this.copier]) this.gl.deleteProgram(q.p);
    this.gl.deleteTexture(this.cloudy || null);
  }
}
