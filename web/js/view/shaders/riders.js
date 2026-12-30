// The riders of the 3D world (world3d.js): body3d.js's models.
import { ATTRIBUTES, DRESS, KIT } from '../body3d.js';
import { LOOKS } from '../rider3d.js';
import { SUNLIT } from '../shadows.js';
import { CLOUDS, GRADED, HAZE, HAZED, SCENE } from './scene.js';

// A rider (rider3d.js): its bones from uAt, the road under the bike, as
// thick as it is built (uHeavy); its glasses only if it wears them.
export const RIDER_VS = `#version 300 es
${SCENE}
${ATTRIBUTES}
uniform mat4 uM;
uniform vec3 uAt;
out vec3 vP;
out vec3 vN;
out float vFog;
out vec3 vOn; // where on its part, m, and which way it faces there (RIDER_FS's dress and worn)
out vec3 vOnN;
flat out int vPart;
out float vSees; // how much of the sky it sees, past the rest of the rider
flat out float vSunny; // how much of the sun the clouds let through
uniform vec3 uCam;
${HAZE}
${CLOUDS}
void main() {
  vec3 p;
  stands(p, vN);
  p += uAt;
  vPart = int(aOf.x + 0.5);
  vSees = aOf.y;
  vOn = aOn;
  vOnN = aFaces;
  vP = p;
  vFog = haze(p);
  vSunny = shaded(uCam.xy + uAt.xy);
  gl_Position = worn() ? uM * vec4(p, 1.0) : vec4(0.0, 0.0, -2.0, 1.0);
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
in float vSees;
flat in float vSunny;
uniform vec3 uPaint[${LOOKS.length}];
uniform mediump sampler2DArray uKit;
uniform float uKits;
${HAZED}
out vec4 o;
${SUNLIT}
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
  float two, dim, high;
  int c = dress(vPart, vOn, normalize(vOnN), kit, two, dim, high);
  vec3 n = normalize(vN), col = mix(uPaint[c], uPaint[L_ACCENT], two) * dim;
  float s = sunlit(n, 1.0) * vSunny;
  n = raised(n, vP, high);
  if (uKits > 0.5 && kit < ${KIT.length}) col *= c == L_SKIN ? mix(1.0, worn(kit), 0.5) : worn(kit);
  // In the shade too the side towards the sun has the brighter part of the sky.
  highp float f = dot(n, uToSun);
  float open = vSees * (1.0 + 0.3 * f - 0.12 * max(-n.z, 0.0));
  col *= sqrt(uSun * s * through(c, f) + mix(uGround, uSky, n.z * 0.5 + 0.5) * openTo(c, open));
  col = sqrt(col * col + shine(c, n, normalize(-vP), uToSun, uSun * s, uSky * vSees) * min(dim, 1.0));
  o = vec4(hazed(graded(col), vFog, vP), 1.0);
}`;

