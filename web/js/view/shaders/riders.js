// The riders of the 3D world (world3d.js): body3d.js's models.
import { DRESS, KIT, PARTS } from '../body3d.js';
import { BONES, BONES_N, BUILT, LOOKS } from '../rider3d.js';
import { SUNLIT } from '../shadows.js';
import { CLOUDS, GRADED, HAZE, HAZED, LIGHT, SCENE } from './scene.js';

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
flat out float vSunny; // how much of the sun the clouds let through
uniform vec3 uCam;
uniform float uOwn; // 1: as I see myself: without my head and what I look out over
const float BUILT[${BONES_N}] = float[](${BUILT.map(b => (b ? '1.0' : '0.0'))});
${HAZE}
${CLOUDS}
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
  vSunny = shaded(uCam.xy + uAt.xy);
  bool gone = uOwn > 0.5 && (bone == ${BONES.indexOf('head')} || vPart == ${PARTS.findIndex(p => p.name === 'jersey')});
  gl_Position = gone || (vPart == ${PARTS.findIndex(p => p.name === 'lens')} && uGlasses < 0.5) ? vec4(0.0, 0.0, -2.0, 1.0) : uM * vec4(p, 1.0);
}`;

// A rider (rider3d.js), lit here for each pixel: dressed by its part, in the
// rider's colours (uPaint, by LOOKS), with the picture of what it is made of, and its gloss.
export const RIDER_FS = `#version 300 es
precision mediump float;
${SCENE}
in float vFog;
in highp vec3 vN;
in highp vec3 vOn;
in vec3 vOnN;
flat in int vPart;
flat in float vSunny;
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
// How much lighter or darker what a rider's part is made of (paintings.js) is
// here than all over: laid on along each of the part's own three axes, each
// counting as much as the part faces along it.
float worn(int kit) {
  vec3 w = pow(abs(normalize(vOnN)), vec3(4.0));
  w /= w.x + w.y + w.z;
  highp vec3 p = vOn / KIT_SIZE[kit];
  float k = float(kit);
  return 2.0 * (w.x * texture(uKit, vec3(p.yz, k)).r + w.y * texture(uKit, vec3(p.xz, k)).r + w.z * texture(uKit, vec3(p.xy, k)).r);
}
void main() {
  int kit;
  float two, dim;
  int c = dress(vPart, vOn, normalize(vOnN), kit, two, dim);
  vec3 n = normalize(vN), col = mix(uPaint[c], uPaint[L_ACCENT], two) * dim;
  if (uKits > 0.5 && kit < ${KIT.length}) col *= worn(kit);
  float s = sunlit(n, 1.0) * vSunny;
  // In the shade too the side towards the sun has the brighter part of the sky.
  col *= light(n, s, 1.0 + 0.3 * dot(n, uToSun) - 0.12 * max(-n.z, 0.0));
  col = sqrt(col * col + shine(c, n, normalize(-vP), uToSun, uSun * s, uSky) * min(dim, 1.0));
  o = vec4(hazed(graded(col), vFog, vP), 1.0);
}`;

