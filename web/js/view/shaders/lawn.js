// The blades of grass near the camera (view/lawn.js), each a triangle or a few. Where they stand, how high and of what colour they read
// from a map of the ground, seen from above. docs/world3d.md, "The lawn".
import { COMES } from '../../engine/seen.js';
import { SUNLIT } from '../shadows.js';
import { LAWN_DEEP } from './ground.js';
import { CLOUDS, GRADED, GUSTS, HAZE, HAZED, LIGHT, SCENE } from './scene.js';
import { WIND } from './trees.js';

const HIGH = 0.2; // m: a blade at the most, as drawn; some are half as high again
const IN = 'in highp vec3 vP;'; // of SUNLIT, which here is asked at the corners
export const LAWN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aBlade; // of a tuft's blade: where it stands (−1 to 1), which it is, 0 to 1, and how far up it this corner is; below 0: its left
layout(location = 1) in vec4 aTuft;  // where the tuft stands, how wide it is, and a number of its own
${SCENE}
uniform mat4 uM;
uniform vec3 uCam;
uniform vec2 uEye;
uniform vec4 uMap;   // the map's middle, how high its middle lies, and how far it goes to each side, m
uniform vec3 uRing;  // from how far off to how far these tufts stand, m, and how wide a blade is
uniform float uGrown; // how high the season lets them stand, 0 to 1
uniform float uPixel; // how wide a pixel is at 1 m
uniform sampler2D uLawn, uLawnWay;
out vec3 vCol;
${SUNLIT.replace(IN, 'vec3 vP;')}
${HAZE}
${HAZED}
${LIGHT}
${GRADED}
${CLOUDS}
${GUSTS}
${WIND}
void main() {
  vec4 r = fract(aTuft.w * vec4(17.3, 41.9, 73.1, 11.7) + aBlade.z * vec4(7.13, 3.71, 5.37, 9.91));
  float up = abs(aBlade.w), side = aBlade.w < 0.0 ? -1.0 : up < 1.0 ? 1.0 : 0.0;
  vec2 at = aTuft.xy + (aBlade.xy + r.xy - 0.5) * aTuft.z, uv = (at - uMap.xy) / uMap.w * 0.5 + 0.5;
  float d = distance(at, uEye), own = 1.0 + 0.2 * (r.w - 0.5);
  vec4 ground = texture(uLawn, uv), way = texture(uLawnWay, uv);
  float tall = ground.a * ${HIGH.toFixed(3)} * uGrown * (0.55 + r.z * r.z) * smoothstep(0.08, 0.3, ground.a);
  tall *= (1.0 - smoothstep(0.75, 1.0, d / uRing.y * own)) * (uRing.x > 0.0 ? smoothstep(${COMES + 0.1}, 1.0, d / uRing.x * own) : 1.0);
  if (tall < 0.012) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
  vec3 n = vec3(way.ba * 2.0 - 1.0, 0.0);
  n.z = sqrt(max(1.0 - dot(n.xy, n.xy), 0.01));
  // The map's pixel lies where its middle is: the ground goes on from there as it slopes.
  vec2 px = vec2(textureSize(uLawnWay, 0)), off = (fract(uv * px) - 0.5) / px * 2.0 * uMap.w;
  float z = uMap.z + (floor(way.r * 255.0 + 0.5) * 256.0 + floor(way.g * 255.0 + 0.5)) / 65535.0 * ${LAWN_DEEP.toFixed(1)} - ${(LAWN_DEEP / 2).toFixed(1)} - dot(off, n.xy) / n.z;
  float a = 6.2832 * fract(r.x * 5.3 + r.y), bend = 0.25 + 0.6 * r.w;
  vec2 lean = vec2(cos(a), sin(a)), across = vec2(-lean.y, lean.x);
  vec3 root = vec3(at, z) - uCam, q = vec3(lean * bend * up * up * tall, tall * up * (1.0 - 0.25 * bend * up));
  if (uWind != vec2(0.0)) q += blown(at, vec3(at, 0.0), 0.5 * tall * up * up);
  float wide = max(uRing.z * (0.7 + 0.6 * r.z), 1.1 * uPixel * d) * (1.0 - 0.55 * up);
  // Turned to who looks, so that none is seen from its edge alone.
  vec2 look = normalize(root.xy), flat_ = normalize(mix(across, vec2(-look.y, look.x), 0.6) + 1e-3);
  vP = root + q;
  vP.xy += flat_ * side * wide * 0.5;
  gl_Position = uM * vec4(vP, 1.0);
  // It has the ground's colour, darker at its foot, where the others shade it, and lighter at its tip; some are dry.
  // Far off, where one sees but its tip, as light as the ground.
  float afar = smoothstep(5.0, 28.0, d);
  vec3 c = ground.rgb * mix(mix(0.66, 0.95, afar), mix(1.32, 1.18, afar), up) * (0.86 + 0.28 * r.y);
  c = mix(c, c * vec3(1.25, 1.12, 0.75), up * r.x * 0.7) * gusty(at, 0.0, 1.0);
  vec3 face = normalize(n + vec3(lean * (0.35 + 0.4 * up) * (r.y - 0.3), 0.0));
  float s = uShine > 0.02 ? shaded(at) * sunlit(n, 1.0) : 1.0;
  vCol = min(hazed(graded(c * light(face, s, mix(0.75, 1.0, up), 0.7 * up)), haze(vP), vP), 1.0);
}`;
export const LAWN_FS = `#version 300 es
precision mediump float;
in vec3 vCol;
out vec4 o;
void main() { o = vec4(vCol, 1.0); }`;
