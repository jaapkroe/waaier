// The riders of the 3D world (world3d.js): rider3d.js's models.
import { LUMA } from '../../engine/sky.js';
import { BONES_N, BUILT, DRESS, KIT, LOOKS, PARTS } from '../rider3d.js';
import { SUNLIT } from '../shadows.js';
import { GRADED, GRAIN, HAZE, HAZED, LIGHT, SCENE } from './scene.js';

// A rider (rider3d.js): its bones from uAt, the road under the bike, as
// thick as it is built (uGirth); its glasses only if it wears them.
export const RIDER_VS = `#version 300 es
${SCENE}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec2 aOf; // the bone and the part
uniform mat4 uM;
uniform vec3 uAt;
uniform mat4 uBone[${BONES_N}];
uniform float uGirth;
uniform float uGlasses;
out vec3 vP;
out vec3 vN;
out float vFog;
out vec3 vOn; // where on its part, m, and which way it faces there (RIDER_FS's dress and worn)
out vec3 vOnN;
flat out int vPart;
const float BUILT[${BONES_N}] = float[](${BUILT.map(b => (b ? '1.0' : '0.0'))});
${HAZE}
void main() {
  int bone = int(aOf.x + 0.5);
  vPart = int(aOf.y + 0.5);
  vOn = aPos;
  vOnN = aN;
  mat4 b = uBone[bone];
  vec3 p = uAt + (b * vec4(aPos.xy * mix(1.0, uGirth, BUILT[bone]), aPos.z, 1.0)).xyz;
  vN = normalize(mat3(b) * aN);
  vP = p;
  vFog = haze(p);
  gl_Position = vPart == ${PARTS.findIndex(p => p.name === 'lens')} && uGlasses < 0.5 ? vec4(0.0, 0.0, -2.0, 1.0) : uM * vec4(p, 1.0);
}`;

// A rider (rider3d.js), lit here for each pixel: dressed by its part, in the
// rider's colours (uPaint, by LOOKS), with the picture of what it is made of.
export const RIDER_FS = `#version 300 es
precision mediump float;
${SCENE}
in float vFog;
in highp vec3 vN;
in highp vec3 vOn;
in vec3 vOnN;
flat in int vPart;
uniform vec3 uPaint[${LOOKS.length}];
uniform mediump sampler2DArray uKit;
uniform float uKits;
${HAZED}
out vec4 o;
${SUNLIT}
${LIGHT}
${GRADED}
${DRESS}
const float KIT_SIZE[${KIT.length}] = float[](${KIT.map(k => k.size.toFixed(3))});
// How much lighter or darker the picture of what a rider's part is made of
// is here than all over: laid on along each of the part's own three axes,
// each counting as much as the part faces along it.
float worn(int kit) {
  vec3 w = pow(abs(normalize(vOnN)), vec3(4.0));
  w /= w.x + w.y + w.z;
  highp vec3 p = vOn / KIT_SIZE[kit];
  float k = float(kit);
  vec3 c = w.x * texture(uKit, vec3(p.yz, k)).rgb + w.y * texture(uKit, vec3(p.xz, k)).rgb + w.z * texture(uKit, vec3(p.xy, k)).rgb;
  return dot(c, vec3(${LUMA})) / max(dot(textureLod(uKit, vec3(0.5, 0.5, k), 12.0).rgb, vec3(${LUMA})), 0.02);
}
void main() {
  int kit;
  int c = dress(vPart, vOn, normalize(vOnN), kit);
  vec3 n = normalize(vN), col = uPaint[c];
  if (uKits > 0.5 && kit < ${KIT.length}) col *= mix(1.0, worn(kit), ${GRAIN.toFixed(3)});
  o = vec4(hazed(graded(col * light(n, sunlit(n, 1.0), 1.0)), vFog), 1.0);
}`;

