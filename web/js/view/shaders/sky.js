// The sky of the 3D world (world3d.js).
import { CLOUDS, GRADED, HAZED, SCENE, SKY_AT } from './scene.js';

// The sky: one triangle over the whole screen, behind all else, drawn last
// so only what nothing covers is coloured, by the way each pixel looks
// (uRay: lens's rays; docs/world3d.md, "The sky"). Below the horizon the
// haze.
export const SKY_VS = `#version 300 es
layout(location = 0) in vec2 aXY;
uniform mat3 uRay;
out float vY;
out vec3 vWay;
void main() { gl_Position = vec4(aXY, 1.0, 1.0); vY = aXY.y; vWay = uRay * vec3(aXY, 1.0); }`;
export const SKY_FS = `#version 300 es
precision highp float;
${SCENE}
in float vY;
in vec3 vWay;
uniform float uHorizon;
uniform highp vec2 uEye; // where the camera is, m, over which these clouds lie
${GRADED}
${HAZED}
${SKY_AT}
${CLOUDS}
out vec4 o;
// The painted sky: its blue, the sun, and over them the clouds. They are
// flat, but lit as heaps are: a spot by how much of them lies between it and
// the sun, or the top of the sky, which their upper sides here face too; so
// each has a bright rim and a grey foot. Towards the horizon they lie closer,
// but never as flat as a sheet of them would.
vec3 painted(vec3 d) {
  float up = max(d.z, 0.0), s = max(dot(d, uToSun), 0.0);
  vec3 c = blue(d);
  c += uShine * uSun * (smoothstep(0.99962, 0.99984, s) + 0.35 * pow(s, 900.0)) * exp2(-2.0 * uTop.a);
  if (uLow.a < 0.5 || uTop.a <= 0.0 || up <= 0.0) return c;
  highp vec2 q = d.xy / (up + 0.24) * 1200.0, at = uEye + q + WIND * uTime;
  float far = smoothstep(0.0, 0.16 + 0.3 * uTop.a, up), all = thick(at, 1.0), k = min(all, 1.0);
  if (k <= 0.0) return c;
  // Towards the light: the sun, and what is higher in the picture.
  highp vec2 to = normalize(uToSun.xy * 0.8 * uShine - normalize(d.xy + 1e-4) * (1.1 - up) + 1e-4);
  float deep = 0.6 * min(thick(at + to * 110.0, 0.6), 1.0) + 0.8 * min(thick(at + to * 300.0, 0.0), 1.0) + 0.5 * k * k;
  float lit = exp(-1.15 * deep);
  vec3 sun = mix(vec3(1.0), uSun / max(max(max(uSun.r, uSun.g), uSun.b), 1e-3), 0.9 * smoothstep(0.0, 0.2, uShine)), foot = mix(uTop.rgb, vec3(dot(uTop.rgb, vec3(0.33))), 0.65);
  // Their feet hang lower here than there, and are the darker for it.
  foot *= mix(0.94, 0.8, uTop.a * uTop.a) * (1.1 - 0.12 * all - 0.14 * (all - thick(at + to * 200.0, 0.5)));
  vec3 cloud = mix(foot, mix(uLow.rgb, sun, 0.35 + 0.65 * uShine), lit);
  // Thin edges before the sun shine.
  cloud += uShine * sun * 0.5 * pow(s, 10.0) * (1.0 - k);
  return mix(c, mix(hazeTo(d), cloud, far), smoothstep(0.0, 0.42, k) * mix(0.35, 1.0, far) * smoothstep(0.0, 0.05, up));
}
void main() {
  vec3 d = normalize(vWay), c;
  if (uSpan.x > 0.0) c = mix(skyAt(d, 0.0), blue(d), smoothstep(0.75, 1.0, asin(d.z) / uSpan.x));
  else c = min(painted(d), 1.0);
  o = vec4(min(vY < uHorizon ? hazeTo(d) : c, 1.0), 1.0);
}`;
