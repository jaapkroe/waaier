// The photo look (docs/painter.md, "In a ride"): the 3D world painted as a
// photo by the painter's network (painter.js), frame by frame on the GPU of
// the device, for who chose it.
//
// The world draws what the network sees (world3d.js with PAINT) into four
// pictures, twice as big each way as the painted one (`target`). PACK makes
// each two by two of their pixels one pixel of five tiles of three bytes,
// in the world's own canvas; WebGPU copies that, moves its own last picture
// along with the camera and the riders (GATHER, as painter/clips.py's flow
// and carry), runs the network, and shows what it paints (COMPOSE).
import { EX } from '../engine/scenery.js';
import { SEASONS, TIMES, WEATHERS } from '../engine/sky.js';
import { store } from '../store.js';
import { Painter, SIZES, biasesOf, count, fromHalves, layers, weightsOf } from './painter.js';
import { BONES_N } from './rider3d.js';

// Chosen in Settings, off unless chosen.
export const photo3d = () => store.get('photo3d') === true;

// The kinds of things the world writes for it (uKind), as painter/clips.py
// has them; a tree's is trees and which of scenery.js's TREES it is.
export const KIND = { sky: 0, road: 1, lines: 2, small: 3, land: 4, trees: 10, rider: 20 };
const SIZE = 'middle'; // the network of web/painter/<SIZE>.bin
const ROWS = 384; // the painted picture's height, as that of the pictures it learned from
const AFAR = 60, BESIDE = 6, LIGHT = 64; // clips.py's
const LANDS = 20, LAND = 4; // painter/net.py's
const RIDERS = 15; // that a byte tells apart with their bones (1 + 16 × which + which bone)
const FAR = 15; // a distance goes in 16 bits as log2(1 + m) of this many
const TILES = 5;

// What it is told of a ride, one for each of its season, hour and weather:
// painter/clips.py's `told`, in the same order.
export const toldOf = sky => [SEASONS, TIMES, WEATHERS].flatMap((all, i) => all.map(v => +(v === sky[['season', 'time', 'weather'][i]])));

// The network's numbers as painter/export.py writes them, in 16 bits: of
// each layer of `layers` its weights, its biases and how much what it is
// told adds to each bias; then of each kind of land its LAND numbers. For a
// ride under sky: the weights as Painter takes them, and those of the lands.
export function weightsFor(halves, w, sky) {
  const all = fromHalves(halves), told = toldOf(sky), out = new Float32Array(count(w)), n = told.length;
  let at = 0, to = 0;
  for (const q of layers(w)) {
    out.set(all.subarray(at, (at += weightsOf(q))), to);
    to += weightsOf(q);
    const look = at + biasesOf(q);
    for (let i = 0; i < biasesOf(q); i++) out[to + i] = told.reduce((b, t, k) => b + t * all[look + i * n + k], all[at + i]);
    to += biasesOf(q);
    at = look + biasesOf(q) * n;
  }
  if (all.length !== at + LANDS * LAND) throw new Error(`photo: ${all.length} numbers, not ${at + LANDS * LAND}`);
  return { weights: out, land: all.slice(at) };
}

// Four pictures of w × h for the world to draw what the network sees into,
// and its depth: the colour, then of world3d.js's oG, oD and oS.
export function targetOf(gl, w, h) {
  const f = gl.createFramebuffer(), maps = [];
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  [gl.RGBA8, gl.RGBA8, gl.RGBA32F, gl.RGBA8].forEach((kind, i) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, kind, w, h);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    maps.push(t);
  });
  const depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  const done = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!done) throw new Error('photo: no pictures to draw in');
  return { f, w, h, maps, depth, twigs: true };
}

// What the target holds, read back (readPixels: rows from the bottom), of
// a picture of W × H: of each pixel, from the four it is made of, the BYTES
// numbers painter/capture.mjs writes: its colour, the kind of the nearest,
// how level, its grain fine and coarse, how much light its shadow leaves,
// the kind of land of the nearest, the kinds of the four, which part of a
// rider the nearest is; each the mean of the four but for what is of the
// nearest. And how far the nearest is, and of a rider where on its part.
export const BYTES = 16;
export function fours({ rgb, g, far, shade }, W, H) {
  const n = W * H, bytes = new Uint8Array(n * BYTES), dist = new Float32Array(n), own = new Float32Array(n * 3), all = [0, 0, 0, 0];
  for (let y = 0, b = 0; y < H; y++) for (let x = 0; x < W; x++, b++) {
    const a = ((H * 2 - 1 - y * 2) * W * 2 + x * 2) * 4, o = b * BYTES;
    all[0] = a; all[1] = a + 4; all[2] = a - W * 8; all[3] = a - W * 8 + 4;
    let near = all[0];
    for (const q of all) if (far[q] > 0 && (far[q] < far[near] || far[near] <= 0)) near = q;
    const mean = (from, k) => (from[all[0] + k] + from[all[1] + k] + from[all[2] + k] + from[all[3] + k] + 2) >> 2;
    for (let k = 0; k < 3; k++) { bytes[o + k] = mean(rgb, k); bytes[o + 4 + k] = mean(g, 1 + k); }
    bytes[o + 3] = g[near];
    bytes[o + 7] = mean(shade, 0);
    bytes[o + 8] = shade[near + 1];
    bytes[o + 13] = shade[near + 2];
    for (let k = 0; k < 4; k++) bytes[o + 9 + k] = g[all[k]];
    dist[b] = far[near];
    if (g[near] === KIND.rider) own.set(far.subarray(near + 1, near + 4), b * 3);
  }
  return { bytes, far: dist, own };
}

// Of each pixel of the painted picture, from the four of the target's that
// it is made of (as `fours` has them), one tile under the
// other: its colour; the kinds of the four; the fourth's kind, how level, the
// kind of land of the nearest; its grain fine and coarse and how much light
// its shadow leaves; how far the nearest is, in 16 bits, and which part of a
// rider it is. Each the mean of the four, but for what is of the nearest.
const PACK_VS = `#version 300 es
layout(location = 0) in vec2 aXY;
void main() { gl_Position = vec4(aXY, 0.0, 1.0); }`;
const PACK_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uC;
uniform sampler2D uG;
uniform sampler2D uD;
uniform sampler2D uS;
uniform int uH;
out vec4 o;
vec4 bytes(sampler2D t, ivec2 p) { return floor(texelFetch(t, p, 0) * 255.0 + 0.5); }
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  int row = ${TILES} * uH - 1 - q.y, tile = row / uH, y = row - tile * uH, top = 2 * uH - 1 - 2 * y;
  ivec2 at[4] = ivec2[4](ivec2(2 * q.x, top), ivec2(2 * q.x + 1, top), ivec2(2 * q.x, top - 1), ivec2(2 * q.x + 1, top - 1));
  int n = 0;
  float far = texelFetch(uD, at[0], 0).r;
  for (int k = 1; k < 4; k++) {
    float f = texelFetch(uD, at[k], 0).r;
    if (f > 0.0 && (f < far || far <= 0.0)) { far = f; n = k; }
  }
  vec4 c = vec4(0.0), g = vec4(0.0), s = vec4(0.0), kinds;
  for (int k = 0; k < 4; k++) { c += bytes(uC, at[k]); g += bytes(uG, at[k]); s += bytes(uS, at[k]); kinds[k] = bytes(uG, at[k]).r; }
  c = floor((c + 2.0) / 4.0); g = floor((g + 2.0) / 4.0); s = floor((s + 2.0) / 4.0);
  vec4 near = bytes(uS, at[n]);
  float u = far > 0.0 ? clamp(floor(log2(far + 1.0) / ${FAR}.0 * 65535.0 + 0.5), 1.0, 65535.0) : 0.0, hi = floor(u / 256.0);
  vec3 b = tile == 0 ? c.rgb : tile == 1 ? kinds.rgb : tile == 2 ? vec3(kinds.a, g.g, near.g) : tile == 3 ? vec3(g.b, g.a, s.r) : vec3(hi, u - hi * 256.0, near.b);
  o = vec4(b / 255.0, 1.0);
}`;

// PACK in the world's GL: pack(target) draws what the target holds, packed,
// in the canvas's own picture, which it sizes to that.
export function packer(gl) {
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, PACK_VS], [gl.FRAGMENT_SHADER, PACK_FS]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const triangle = gl.createVertexArray(), corners = gl.createBuffer(), at = k => gl.getUniformLocation(program, k);
  gl.bindVertexArray(triangle);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const maps = ['uC', 'uG', 'uD', 'uS'].map(at), rows = at('uH');
  return {
    pack(target) {
      const W = target.w / 2, H = target.h / 2, c = gl.canvas;
      if (c.width !== W) c.width = W;
      if (c.height !== H * TILES) c.height = H * TILES;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H * TILES);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.DITHER);
      gl.useProgram(program);
      target.maps.forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE4 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.uniform1i(maps[i], 4 + i);
      });
      gl.uniform1i(rows, H);
      gl.bindVertexArray(triangle);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.DITHER);
    },
    close() {
      if (gl.isContextLost()) return;
      gl.deleteProgram(program);
      gl.deleteVertexArray(triangle);
      gl.deleteBuffer(corners);
    },
  };
}

// WGSL: a pixel's bytes in a tile of a packed picture, and how far it is.
const READ = H => `
fn bytes(t: texture_2d<f32>, x: i32, y: i32, tile: i32) -> vec4<f32> { return round(textureLoad(t, vec2<i32>(x, y + tile * ${H}), 0) * 255.0); }
fn far(b: vec4<f32>) -> f32 { let u = b.r * 256.0 + b.g; return select(0.0, exp2(u / 65535.0 * ${FAR}.0) - 1.0, u > 0.0); }`;

// Of each pixel: the nearest within BESIDE across (the sky far away), and
// whether a rider is there, made wider by as much up and down in a second
// pass: for the next picture, as clips.py's carry and widen.
const ASIDE = (W, H) => `${READ(H)}
@group(0) @binding(0) var P: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> T: array<vec2<f32>>;
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = i32(id.x); let y = i32(id.y);
  if (x >= ${W} || y >= ${H}) { return; }
  var near = 1e6; var rider = 0.0;
  for (var i = max(x - ${BESIDE}, 0); i <= min(x + ${BESIDE}, ${W - 1}); i++) {
    let f = far(bytes(P, i, y, 4));
    if (f > 0.0) { near = min(near, f); }
    if (bytes(P, i, y, 4).b > 0.0) { rider = 1.0; }
  }
  T[y * ${W} + x] = vec2<f32>(near, rider);
}`;
const WIDE = (W, H) => `
@group(0) @binding(0) var<storage, read> T: array<vec2<f32>>;
@group(0) @binding(1) var<storage, read_write> A: array<vec2<f32>>;
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = i32(id.x); let y = i32(id.y);
  if (x >= ${W} || y >= ${H}) { return; }
  var rider = 0.0;
  for (var j = max(y - ${BESIDE}, 0); j <= min(y + ${BESIDE}, ${H - 1}); j++) { rider = max(rider, T[j * ${W} + x].y); }
  A[y * ${W} + x] = vec2<f32>(T[y * ${W} + x].x, rider);
}`;

const HEAD = half => `${half ? 'enable f16;' : ''}
alias v4 = vec4<${half ? 'f16' : 'f32'}>;`;

// What the network gets of two by two pixels, in the order of painter.js's
// SEES: what it sees of each (clips.py's sees), its last picture moved
// along and where that says something (`flow`, `carry`, net.py's `onward`),
// their kinds of land, and what it wrote down at the last picture.
const GATHER = (W, H, half) => `${HEAD(half)}
${READ(H)}
struct Frame { back: mat4x4<f32>, then: mat4x4<f32>, now: vec4<f32>, was: vec4<f32>, size: vec4<f32>, riders: vec4<f32> }
struct Rider { now: vec4<f32>, then: vec4<f32>, bones: array<mat4x4<f32>, ${BONES_N}> }
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> R: array<Rider>;
@group(0) @binding(2) var P: texture_2d<f32>;
@group(0) @binding(3) var Q: texture_2d<f32>;
@group(0) @binding(4) var<storage, read> A: array<vec2<f32>>;
@group(0) @binding(5) var O: texture_2d<f32>;
@group(0) @binding(6) var<storage, read> M: array<vec4<f32>>;
@group(0) @binding(7) var<storage, read> L: array<vec4<f32>>;
@group(0) @binding(8) var<storage, read_write> I: array<v4>;
const size = vec2<f32>(${W}.0, ${H}.0);
// Where g (-1..1) lies on a picture of n pixels, as grid_sample has it, at its edge.
fn spot(g: vec2<f32>, n: vec2<f32>) -> vec2<f32> { return clamp(((g + 1.0) * n - 1.0) / 2.0, vec2<f32>(0.0), n - 1.0); }
fn painted(g: vec2<f32>) -> vec3<f32> {
  let p = spot(g, size); let a = vec2<i32>(floor(p)); let b = min(a + 1, vec2<i32>(${W - 1}, ${H - 1})); let t = p - floor(p);
  let top = mix(textureLoad(O, a, 0).rgb, textureLoad(O, vec2<i32>(b.x, a.y), 0).rgb, t.x);
  return mix(top, mix(textureLoad(O, vec2<i32>(a.x, b.y), 0).rgb, textureLoad(O, b, 0).rgb, t.x), t.y);
}
fn memory(g: vec2<f32>, k: i32) -> vec4<f32> {
  let p = spot(g, size / 2.0); let a = vec2<i32>(floor(p)); let b = min(a + 1, vec2<i32>(${W / 2 - 1}, ${H / 2 - 1})); let t = p - floor(p);
  let at = vec4<i32>(a.y * ${W / 2} + a.x, a.y * ${W / 2} + b.x, b.y * ${W / 2} + a.x, b.y * ${W / 2} + b.x) * 2 + k;
  return mix(mix(M[at.x], M[at.y], t.x), mix(M[at.z], M[at.w], t.x), t.y);
}
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let X = i32(id.x); let Y = i32(id.y);
  if (X >= ${W / 2} || Y >= ${H / 2}) { return; }
  var S: array<vec4<f32>, 15>;
  var land = vec4<f32>(0.0); var m0 = vec4<f32>(0.0); var m1 = vec4<f32>(0.0);
  for (var s = 0; s < 4; s++) {
    let x = 2 * X + (s & 1); let y = 2 * Y + (s >> 1);
    let c = bytes(P, x, y, 0); let t2 = bytes(P, x, y, 2); let t3 = bytes(P, x, y, 3); let t4 = bytes(P, x, y, 4);
    let k = vec4<f32>(bytes(P, x, y, 1).rgb, t2.r);
    let f = far(t4); let part = t4.b; let sun = t3.b;
    S[0][s] = c.r / 255.0; S[1][s] = c.g / 255.0; S[2][s] = c.b / 255.0;
    S[3][s] = log2(max(f, 1.0)) / 14.0;
    S[4][s] = t2.g / 255.0;
    let one = vec4<f32>(1.0); let none = vec4<f32>(0.0);
    S[5][s] = dot(select(none, one * 0.5, k == one * ${KIND.road}.0) + select(none, one, k == one * ${KIND.lines}.0), one) / 4.0;
    S[6][s] = dot(select(none, one, (k >= one * ${KIND.trees}.0) & (k < one * ${KIND.rider}.0)), one) / 4.0;
    S[7][s] = dot(select(none, one, k == one * ${KIND.rider}.0), one) / 4.0;
    S[8][s] = t3.r / 255.0; S[9][s] = t3.g / 255.0; S[10][s] = sun / 255.0;
    land += L[min(u32(t2.b), ${LANDS - 1}u)] / 4.0;
    var ok = 0.0; var was = vec3<f32>(0.0);
    if (F.size.w < 0.5 && f > 0.0) {
      // Where it was in the last picture: what stands still by the cameras, a rider by its bones.
      let r = F.back * vec4<f32>((f32(x) + 0.5) / size.x * 2.0 - 1.0, 1.0 - (f32(y) + 0.5) / size.y * 2.0, 0.0, 1.0);
      let p = normalize(r.xyz / r.w) * f;
      var q = vec3<f32>(0.0); var lost = false;
      if (part > 0.0) {
        let who = i32(part - 1.0) / 16; let bone = i32(part - 1.0) % 16;
        lost = who >= i32(F.riders.x) || bone >= ${BONES_N};
        if (!lost) { lost = R[who].now.w < 0.5; q = R[who].then.xyz + (R[who].bones[bone] * vec4<f32>(p - R[who].now.xyz, 1.0)).xyz; }
      } else {
        let ex = F.size.z; let z = (p.z + F.now.z - F.now.w * (1.0 - ex)) / ex;
        q = vec3<f32>(p.x + F.now.x - F.was.x, p.y + F.now.y - F.was.y, F.was.w * (1.0 - ex) + z * ex - F.was.z);
      }
      let e = F.then * vec4<f32>(q, 1.0);
      let g = vec2<f32>(e.x, -e.y) / max(e.w, 0.01);
      if (!lost && e.w > 0.01 && all(abs(g) <= vec2<f32>(1.0))) {
        // Not where a rider was and is not, or right round one, nor where the sun changed: what rides along with a rider.
        let i = vec2<i32>(clamp(floor((g + 1.0) * size / 2.0), vec2<f32>(0.0), size - 1.0));
        var other = select(A[i.y * ${W} + i.x].y > 0.5, bytes(Q, i.x, i.y, 4).b == 0.0, part > 0.0);
        other = other || abs(bytes(Q, i.x, i.y, 3).b - sun) > ${LIGHT}.0;
        // Nor behind what is there now, or right beside something nearer.
        let j = vec2<i32>(round(spot(g, size)));
        let seen = far(bytes(Q, j.x, j.y, 4)); let near = A[j.y * ${W} + j.x].x; let dist = length(q);
        let off = abs(seen / max(dist, 0.1) - 1.0);
        let same = seen > 0.0 && ((off < 0.06 && near > seen * 0.8) || (dist > ${AFAR}.0 && off < 0.3 && near > ${AFAR * 0.8}));
        if (!other && same) {
          ok = 1.0; was = painted(g);
          if (s == 0) { let h = g + 1.0 / size; m0 = memory(h, 0); m1 = memory(h, 1); }
        }
      }
    }
    S[11][s] = was.r; S[12][s] = was.g; S[13][s] = was.b; S[14][s] = ok;
  }
  let base = (Y * ${W / 2} + X) * 18;
  for (var c = 0; c < 15; c++) { I[base + c] = v4(S[c]); }
  I[base + 15] = v4(land); I[base + 16] = v4(m0); I[base + 17] = v4(m1);
}`;

// What the network made of it, as net.py's `paint`: the 3D picture's colour
// and what it adds, and where the last picture says something, as much of
// that as it keeps. What it writes down goes to the next picture.
const COMPOSE = (W, H, half) => `${HEAD(half)}
@group(0) @binding(0) var<storage, read> I: array<v4>;
@group(0) @binding(1) var<storage, read> Y: array<v4>;
@group(0) @binding(2) var Out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var<storage, read_write> M: array<vec4<f32>>;
fn sigmoid(x: vec4<f32>) -> vec4<f32> { return 1.0 / (1.0 + exp(-x)); }
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let X = i32(id.x); let Y0 = i32(id.y);
  if (X >= ${W / 2} || Y0 >= ${H / 2}) { return; }
  let n = Y0 * ${W / 2} + X; let b = n * 18; let r = n * 6;
  let keep = sigmoid(vec4<f32>(Y[r + 3]) - 1.0) * vec4<f32>(I[b + 14]);
  var out: array<vec4<f32>, 3>;
  for (var c = 0; c < 3; c++) {
    let l = clamp(vec4<f32>(I[b + c]), vec4<f32>(0.02), vec4<f32>(0.98));
    out[c] = sigmoid(vec4<f32>(Y[r + c]) + log(l / (1.0 - l))) * (1.0 - keep) + vec4<f32>(I[b + 11 + c]) * keep;
  }
  for (var s = 0; s < 4; s++) { textureStore(Out, vec2<i32>(2 * X + (s & 1), 2 * Y0 + (s >> 1)), vec4<f32>(out[0][s], out[1][s], out[2][s], 1.0)); }
  M[n * 2] = tanh(vec4<f32>(Y[r + 4])); M[n * 2 + 1] = tanh(vec4<f32>(Y[r + 5]));
}`;

const SHOW = `
@group(0) @binding(0) var T: texture_2d<f32>;
@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> { return vec4<f32>(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
@fragment fn f(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> { return vec4<f32>(textureLoad(T, vec2<i32>(p.xy), 0).rgb, 1.0); }`;

// Column by column, as WebGL and WGSL keep a 4 × 4 matrix; the inverse by
// Gauss-Jordan, each column by its largest row.
const times = (a, b) => Float32Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (i % 4)] * b[(i >> 2) * 4 + k], 0));
export function inverse(m) {
  const a = [0, 1, 2, 3].map(r => [0, 1, 2, 3].map(c => m[c * 4 + r]).concat([0, 1, 2, 3].map(c => +(c === r))));
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    a[c] = a[c].map(v => v / a[c][c]);
    for (let r = 0; r < 4; r++) if (r !== c) a[r] = a[r].map((v, k) => v - a[r][c] * a[c][k]);
  }
  return Float32Array.from({ length: 16 }, (_, i) => a[i % 4][4 + (i >> 2)]);
}

// The WebGPU side, no DOM: a picture packed as PACK has it goes in (`take`
// from a canvas, or `put`), with the camera and the riders (`tell`); `run`
// paints it, `show` puts it on a canvas. k: which of two of each is the
// picture now; the other is the last.
export class Painting {
  static async make({ device, half }, weights, land, W, H) {
    const p = new Painting(), { STORAGE, COPY_DST, COPY_SRC, UNIFORM } = GPUBufferUsage, all = [];
    p.net = await new Painter({ device, half }, SIZES[SIZE], W, H, weights).ready();
    all.push(p.net);
    const buffer = (size, usage = STORAGE) => { const b = device.createBuffer({ size, usage: usage | COPY_DST | COPY_SRC }); all.push(b); return b; };
    const texture = (format, w, h, usage) => { const t = device.createTexture({ format, size: [w, h], usage }); all.push(t); return t; };
    const { TEXTURE_BINDING, STORAGE_BINDING, RENDER_ATTACHMENT } = GPUTextureUsage, moved = GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC;
    Object.assign(p, {
      device, W, H, all, k: 0, first: true, riders: new Map(), last: null,
      packed: [0, 1].map(() => texture('rgba8unorm', W, H * TILES, TEXTURE_BINDING | RENDER_ATTACHMENT | moved)),
      painted: [0, 1].map(() => texture('rgba16float', W, H, TEXTURE_BINDING | STORAGE_BINDING | moved)),
      aside: [0, 1].map(() => buffer(W * H * 8)), wide: buffer(W * H * 8), memory: [0, 1].map(() => buffer(W * H * 8)),
      frame: buffer(64 * 2 + 16 * 4, UNIFORM), people: buffer(RIDERS * (32 + 64 * BONES_N)), lands: buffer(LANDS * 16),
    });
    device.queue.writeBuffer(p.lands, 0, land);
    const make = async (code, entries) => {
      const pipe = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
      const bound = list => list.map((r, binding) => ({ binding, resource: r.createView ? r.createView() : { buffer: r } }));
      return entries.map(list => ({ pipe, bind: device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: bound(list) }) }));
    };
    // Of the picture now (k) and the last one (1 - k).
    const ks = [0, 1], { packed, painted, aside, wide, memory, frame, people, lands, net } = p;
    [p.aside1, p.aside2, p.gathers, p.composes] = await Promise.all([
      make(ASIDE(W, H), ks.map(k => [packed[k], wide])),
      make(WIDE(W, H), ks.map(k => [wide, aside[k]])),
      make(GATHER(W, H, half), ks.map(k => [frame, people, packed[k], packed[1 - k], aside[1 - k], painted[1 - k], memory[1 - k], lands, net.input])),
      make(COMPOSE(W, H, half), ks.map(k => [net.input, net.output, painted[k], memory[k]])),
    ]);
    p.groups = [Math.ceil(W / 8), Math.ceil(H / 8)];
    p.halves = [Math.ceil(W / 16), Math.ceil(H / 16)];
    return p;
  }

  // The packed picture now, from a canvas, or from its bytes: [y][x][rgba].
  take(source) { this.device.queue.copyExternalImageToTexture({ source }, { texture: this.packed[this.k] }, [this.W, this.H * TILES]); }
  put(bytes) { this.device.queue.writeTexture({ texture: this.packed[this.k] }, bytes, { bytesPerRow: this.W * 4 }, [this.W, this.H * TILES]); }

  // Where the camera is now and was, and each rider: where it is now and
  // was, as seen from the camera, and how each of its bones moved since.
  // m: the camera's matrix (world3d.js's view.m); cam: {x, y, z, ground};
  // riders: those drawn (world3d.js's shown).
  tell(m, cam, riders) {
    const eye = [cam.x, cam.y, cam.z - cam.ground * (1 - EX)], f = new Float32Array(48), was = this.last;
    f.set(inverse(m), 0);
    if (was) f.set(was.m, 16);
    f.set([cam.x, cam.y, cam.z, cam.ground], 32);
    if (was) f.set([was.cam.x, was.cam.y, was.cam.z, was.cam.ground], 36);
    f.set([this.W, this.H, EX, this.first || !was ? 1 : 0, Math.min(riders.length, RIDERS)], 40);
    this.device.queue.writeBuffer(this.frame, 0, f);
    const data = new Float32Array(RIDERS * (8 + 16 * BONES_N)), now = new Map();
    riders.slice(0, RIDERS).forEach((r, j) => {
      const at = r.at.map((v, i) => v - eye[i]), then = this.riders.get(r.r.id), o = j * (8 + 16 * BONES_N);
      now.set(r.r.id, { at, bones: r.bones });
      data.set([...at, then ? 1 : 0, ...(then?.at || [0, 0, 0]), 0], o);
      if (then) for (let k = 0; k < BONES_N; k++) data.set(times(then.bones.subarray(k * 16, k * 16 + 16), inverse(r.bones.subarray(k * 16, k * 16 + 16))), o + 8 + k * 16);
    });
    this.device.queue.writeBuffer(this.people, 0, data);
    this.riders = now;
    this.last = { m: Float32Array.from(m), cam: { ...cam } };
  }

  // Into the commands of e: what the network gets, the network, what it paints.
  gather(e) { this.#passes(e, [[this.aside1, this.groups], [this.aside2, this.groups], [this.gathers, this.halves]]); }
  compose(e) { this.#passes(e, [[this.composes, this.halves]]); }
  run(e) { this.gather(e); this.net.run(e); this.compose(e); }
  #passes(e, list) {
    const p = e.beginComputePass();
    for (const [both, groups] of list) { p.setPipeline(both[this.k].pipe); p.setBindGroup(0, both[this.k].bind); p.dispatchWorkgroups(...groups); }
    p.end();
  }

  // Once its commands are sent: the picture now is the last one.
  turn() { this.k = 1 - this.k; this.first = false; }

  close() { for (const x of this.all) (x.close || x.destroy).call(x); }
}

export class Photo {
  // world: the World3D it paints for. Until it paints, and where it cannot
  // (failed says why), the world is shown as it is.
  constructor(world) {
    this.world = world;
    this.gl = world.gl;
    this.c = document.createElement('canvas');
    this.c.className = 'world3d';
    this.c.setAttribute('aria-hidden', 'true');
    this.c.hidden = true;
    world.c.after(this.c);
    Object.assign(this, { failed: '', shown: false, size: '', ready: null });
    this.start = (async () => {
      const gpu = await Painter.gpu();
      if (!gpu) throw new Error('no WebGPU');
      gpu.device.lost.then(e => this.fail(e.message || 'lost'));
      gpu.device.addEventListener('uncapturederror', e => this.fail(e.error?.message || 'gpu'));
      const r = await fetch(new URL(`../../painter/${SIZE}.bin`, import.meta.url));
      if (!r.ok) throw new Error('no network');
      return { gpu, ...weightsFor(new Uint16Array(await r.arrayBuffer()), SIZES[SIZE], world.sky) };
    })();
    this.start.catch(e => this.fail(e));
  }

  fail(e) {
    if (this.failed) return;
    this.failed = String(e?.message || e);
    this.shown = false;
    console.warn('photo:', this.failed);
  }

  // Ready to paint a picture of w × h (CSS pixels): else it gets so.
  fits(w, h) {
    if (this.failed) return false;
    const W = Math.max(16, Math.round((ROWS * w) / h / 16) * 16), size = `${W}x${ROWS}`;
    if (this.size !== size) {
      this.size = size;
      this.ready?.close();
      this.ready = null;
      this.#build(W, ROWS).then(b => { if (this.size === size) { this.ready = b; this.world.drawn = ''; } else b.close(); }, e => this.fail(e));
    }
    return !!this.ready;
  }

  get target() { return this.ready?.target; }

  async #build(W, H) {
    const { gpu, weights, land } = await this.start, { device } = gpu, gl = this.gl;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float pictures');
    const painting = await Painting.make(gpu, weights, land, W, H);
    const format = navigator.gpu.getPreferredCanvasFormat(), module = device.createShaderModule({ code: SHOW });
    const show = await device.createRenderPipelineAsync({ layout: 'auto', vertex: { module, entryPoint: 'v' }, fragment: { module, entryPoint: 'f', targets: [{ format }] } });
    const shows = painting.painted.map(t => device.createBindGroup({ layout: show.getBindGroupLayout(0), entries: [{ binding: 0, resource: t.createView() }] }));
    this.c.width = W;
    this.c.height = H;
    const context = this.c.getContext('webgpu');
    context.configure({ device, format, alphaMode: 'opaque' });
    const packing = packer(gl), target = targetOf(gl, W * 2, H * 2);
    const close = () => {
      painting.close();
      packing.close();
      if (gl.isContextLost()) return;
      for (const t of target.maps) gl.deleteTexture(t);
      gl.deleteRenderbuffer(target.depth);
      gl.deleteFramebuffer(target.f);
    };
    return { device, painting, packing, show, shows, context, target, close };
  }

  // The picture the world just drew into the target, painted: packed into
  // the world's canvas, taken over by WebGPU, and shown. view: the camera's
  // lens (its matrix m), cam where it is, riders those drawn (world3d.js's).
  paint(view, cam, riders) {
    const b = this.ready;
    if (!b || this.failed) return;
    const { device, painting } = b;
    b.packing.pack(b.target);
    painting.take(this.gl.canvas);
    painting.tell(view.m, cam, riders);
    const e = device.createCommandEncoder();
    painting.run(e);
    const s = e.beginRenderPass({ colorAttachments: [{ view: b.context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    s.setPipeline(b.show);
    s.setBindGroup(0, b.shows[painting.k]);
    s.draw(3);
    s.end();
    device.queue.submit([e.finish()]);
    painting.turn();
    this.shown = true;
  }

  close() {
    this.ready?.close();
    this.start.then(({ gpu }) => gpu.device.destroy(), () => {});
    this.c.remove();
  }
}
