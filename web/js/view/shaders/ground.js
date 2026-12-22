// The ground, the roads and the houses: all of the 3D world (world3d.js)
// that is not a tree, a rider or a sign. docs/world3d.md, "A corner" and "Materials".
import { EX, MATERIALS, ORIGIN, PAINT_MAT, WATER_MAT } from '../../engine/scenery.js';
import { FRONTS, FRONT_AT } from '../../engine/things.js';
import { SUNLIT } from '../shadows.js';
import { CURVE, GRADED, GRAIN, HAZE, HAZED, LIGHT, SCENE, SKY_AT, TINT } from './scene.js';

const f3 = v => v.toFixed(3), f6 = v => v.toFixed(6);
const N = MATERIALS.length;
const list = (type, name, of) => `const ${type} ${name}[${of.length}] = ${type}[](${of.join(', ')});`;
// Of every material by its number (Mesh.v): how much darker the rain makes it, and how much of the sky it then shows.
const WET = Array.from({ length: FRONT_AT + FRONTS.length }, (_, i) => {
  const m = MATERIALS[i - 1] || (i === PAINT_MAT ? { dark: 0.1 } : {});
  return `vec2(${f3(m.dark || 0)}, ${f3(m.shine || 0)})`;
});

// uLift: how much higher than the ground it is drawn (the roads); uOrigin: the ground's
// pictures are laid from there, near the eye, so vW stays small enough for its precision.
export const MESH_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aCol; // its colour in white light, and how open it lies
layout(location = 2) in vec4 aN;   // the way it faces; w 1: seen from both sides
layout(location = 3) in uvec4 aMat; // the materials of its triangle's corners, and which of them is its own; or its own, two numbers, and 3
${SCENE}
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform float uLift;
uniform highp vec2 uOrigin;
out vec3 vCol;
out float vAo;
out highp vec3 vN;
out float vFog; // how far into the haze
out highp vec2 vW; // where on the ground, m from uOrigin
out highp float vZ; // its height as drawn over the eye's ground (uBase)
out vec3 vP; // where from the eye, for SUNLIT
flat out ivec4 vOf; // of the triangle's three corners the material (-1: none), and of a house's face what it is made of, of FRONTS (-1: not one)
out vec3 vPart; // how much of each of those three
out vec4 vTo; // toward: this corner's colour from its material's plain one
out vec3 vWet; // how much darker the rain makes it, how much of the sky it then shows; 1 on water
out vec2 vOwn; // Mesh.v's a and b
${HAZE}
${CURVE}
${TINT}
${list('vec3', 'PLAIN', MATERIALS.map(m => `vec3(${m.plain.map(v => f3(v / 255))})`))}
// 0 for a material that lies under what stands over it (MATERIALS), whose corner is its plain colour as light as the corner's, else 1.
${list('float', 'HUE', MATERIALS.map(m => (m.under ? '0.0' : '1.0')))}
${list('vec2', 'WET', WET)}
void main() {
  vZ = (aPos.z - uBase) * ${f3(EX)};
  vec3 p = vec3(aPos.xy - uCam.xy, uBase + vZ - uCam.z);
  vFog = haze(p);
  p.z -= fall(p.xy);
  float d = length(p);
  p.z += uLift * (1.0 + d * 0.004);
  gl_Position = uM * vec4(p, 1.0);
  vP = p;
  vW = aPos.xy - uOrigin;
  vCol = aCol.rgb;
  vAo = aCol.a;
  vN = aN.w > 0.5 && dot(aN.xyz, p) > 0.0 ? -aN.xyz : aN.xyz;
  ivec4 of = ivec4(aMat);
  int m = of.w == 1 ? of.y : of.w == 2 ? of.z : of.x;
  if (of.w == 3) { vOf = ivec4(m - 1, -1, -1, m - ${FRONT_AT}); vPart = vec3(1.0, 0.0, 0.0); vOwn = vec2(aMat.yz) / 255.0; }
  else { vOf = ivec4(of.xyz - 1, -1); vPart = vec3(equal(ivec3(0, 1, 2), ivec3(of.w))); vOwn = vec2(0.0); }
  vWet = vec3(WET[m], m == ${WATER_MAT} ? 1.0 : 0.0);
  vTo = m < 1 || m > ${N} ? vec4(0.0, 0.0, 0.0, 1.0)
    : toward(mix(PLAIN[m - 1] * dot(aCol.rgb, LUMA) / max(dot(PLAIN[m - 1], LUMA), 0.02), aCol.rgb, HUE[m - 1]), PLAIN[m - 1]);
}`;

// A shadow on water, as a part of one on land: most of what water shows is
// the sky it mirrors.
const WATER_SHADOW = 0.35;

// The ground in its materials (docs/world3d.md, "Materials"): the photos
// of those of the triangle's corners, each changed as its corners' colours
// are from its plain one (vTo, tint). Each photo twice, shifted by a noise
// fixed to the ground (Quilez, "Texture repetition", 3): the lighter of the
// two where both are as near, a stone over its joint. From PHOTO_FAR / 2 to
// PHOTO_FAR m off it goes over into its mean, its last mip. The noise's
// cells, CELL m, repeat over ORIGIN m, which uOrigin moves by. A wet road
// shows the sky, the more the flatter one looks along it.
const PHOTO_FAR = 300, CELL = 8;
export const GROUND_FS = `#version 300 es
precision mediump float;
precision mediump int;
${SCENE}
in vec3 vCol;
in float vAo;
in highp vec3 vN;
in float vFog;
in highp vec2 vW;
in highp float vZ;
flat in ivec4 vOf;
in vec3 vPart;
in vec4 vTo;
in vec3 vWet;
in vec2 vOwn;
uniform highp float uBase;
uniform mediump sampler2DArray uMats;
uniform float uPhotos; // 1 with the materials' photos
uniform mediump sampler2DArray uFronts;
uniform float uFronted; // 1 with the pictures of FRONTS
uniform highp vec2 uOrigin;
${HAZED}
out vec4 o;
${SUNLIT}
${LIGHT}
${GRADED}
${SKY_AT}
${TINT}
${list('float', 'SIZE', MATERIALS.map(m => f6(m.size)))}
highp float hash(highp vec2 c) {
  highp vec3 p = fract(vec3(mod(c, ${f3(ORIGIN / CELL)}).xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(highp vec2 x) {
  highp vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 photo(int m, float k, vec2 dx, vec2 dy) {
  highp vec2 uv = vW / SIZE[m];
  float l = k * 8.0, i = floor(l);
  vec2 ga = dx / SIZE[m], gb = dy / SIZE[m];
  vec3 a = textureGrad(uMats, vec3(uv + sin(vec2(3.0, 7.0) * i), float(m)), ga, gb).rgb;
  vec3 b = textureGrad(uMats, vec3(uv + sin(vec2(3.0, 7.0) * (i + 1.0)), float(m)), ga, gb).rgb;
  return mix(a, b, smoothstep(-0.1, 0.1, 2.0 * fract(l) - 1.0 + dot(b - a, vec3(0.33))));
}
${list('float', 'FRONT_SIZE', FRONTS.map(f => f6(f.size)))}
${list('bool', 'FRONT_ROOF', FRONTS.map(f => !!f.roof))}
// How much lighter or darker the picture of what a house's face is made of
// (vOf.w) is here than on the whole. Its rows lie level along the face (n:
// the way it faces), and it goes down the face: down a wall by the height,
// down a roof's slope by the way seen from above (so it is longer on a steep
// roof), its top always up. Of the world's place within a picture of
// uOrigin's and the eye's ground's, so no pixel loses precision. dx, dy: how
// vW and vZ change to the next pixel across and down.
float front(int k, highp vec3 n, highp vec3 dx, highp vec3 dy) {
  float s = FRONT_SIZE[k];
  highp vec2 out2 = length(n.xy) > 0.01 ? normalize(n.xy) : vec2(1.0, 0.0);
  highp vec3 q = vec3(-out2.y, out2.x, 0.0), o = vec3(uOrigin, uBase * ${f3(EX)}), p = vec3(vW, vZ);
  highp vec3 down = FRONT_ROOF[k] ? vec3(out2, 0.0) : vec3(0.0, 0.0, -1.0);
  highp vec2 uv = vec2(dot(p, q) + mod(dot(o, q), s), dot(p, down) + mod(dot(o, down), s)) / s;
  vec3 c = textureGrad(uFronts, vec3(uv, float(k)), vec2(dot(dx, q), dot(dx, down)) / s, vec2(dot(dy, q), dot(dy, down)) / s).rgb;
  return dot(c, LUMA) / max(dot(textureLod(uFronts, vec3(0.5, 0.5, float(k)), 12.0).rgb, LUMA), 0.02);
}
vec3 look(int m, float k, vec2 dx, vec2 dy, float near) {
  vec3 p = textureLod(uMats, vec3(0.5, 0.5, float(m)), 16.0).rgb;
  if (near > 0.0) p = mix(p, photo(m, k, dx, dy), near * ${f3(GRAIN)});
  return tint(p, vTo);
}
void main() {
  vec2 dx = dFdx(vW), dy = dFdy(vW);
  highp vec3 ex = vec3(dFdx(vW), dFdx(vZ)), ey = vec3(dFdy(vW), dFdy(vZ)), n = normalize(vN);
  vec3 c = vCol;
  if (uPhotos > 0.0) {
    // The same material twice is one.
    vec3 w = vPart;
    if (vOf.y == vOf.x) { w.x += w.y; w.y = 0.0; }
    if (vOf.z == vOf.x) { w.x += w.z; w.z = 0.0; } else if (vOf.z == vOf.y) { w.y += w.z; w.z = 0.0; }
    float near = 1.0 - smoothstep(${f3(PHOTO_FAR / 2)}, ${f3(PHOTO_FAR)}, length(vP)), k = near > 0.0 ? noise(vW / ${f3(CELL)}) : 0.0;
    vec3 g = vec3(0.0);
    for (int i = 0; i < 3; i++) if (w[i] > 0.0) g += w[i] * (vOf[i] < 0 || vOf[i] >= ${N} ? vCol : look(vOf[i], k, dx, dy, near));
    c = g;
  }
  if (uFronted > 0.0 && vOf.w >= 0) c *= mix(1.0, front(vOf.w, n, ex, ey), ${f3(GRAIN)});
  float s = sunlit(n, 1.0);
  c *= (1.0 - uWet * vWet.x) * light(n, mix(s, 1.0, ${f3(1 - WATER_SHADOW)} * vWet.z), vAo);
  c = graded(c);
  if (uWet * vWet.y > 0.0) {
    highp vec3 v = normalize(vP);
    vec3 sky = uSkies.x > 0.0 ? skyAt(vec3(v.xy, -v.z), 4.0) : uHaze;
    c = mix(c, sky, uWet * vWet.y * (0.04 + 0.5 * pow(1.0 - abs(v.z), 5.0)));
  }
  o = vec4(hazed(c, vFog), 1.0);
}`;

// For the sun's maps (shadows.js), which keep only how far it sees.
export const DEPTH_FS = `#version 300 es
precision mediump float;
void main() {}`;
