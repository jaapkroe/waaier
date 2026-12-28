// The sky of the 3D world (world3d.js).
import { CLOUDS, GRADED, HAZED, SCENE, SKY_AT, SKY_UP, SKY_WIDE } from './scene.js';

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
const STEPS = 8;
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
// The painted sky: its blue, the sun, and over them the clouds. They are heaps on a flat foot, TALL m high at most, where there is much of
// them (CLOUDS' thick) the higher: one looks through them in STEPS, from the near side on, and each spot is lit by how much of them lies
// between it and the sun. So a heap is white on its sunny side and on top, grey in its own shade and at its foot. Towards the horizon,
// where a sheet of them would be a line, they lie as if the earth were not as wide.
const int STEPS = ${STEPS};
const float TALL = 700.0;
float dither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
// How much of a heap there is h of its height up, where t of it lies under and over it.
float heap(float t, float h) { return t - 1.9 * h * h - 0.3 * smoothstep(0.1, 0.0, h); }
// How much of it frays away: heaps on its heaps, and the more the higher.
float fray(highp vec2 at, float h) {
  highp vec2 u = at / ${SKY_WIDE.toFixed(1)};
  float a = 1.0 - textureLod(uWide, vec3(u * 2.0, 1.0), 0.0).g, b = 1.0 - textureLod(uWide, vec3(u * 5.0, 1.0), 0.0).b;
  return (0.24 * a + 0.13 * b) * (0.5 + 0.8 * h);
}
vec3 painted(vec3 d) {
  float up = max(d.z, 0.0), s = max(dot(d, uToSun), 0.0);
  vec3 c = blue(d);
  c += uShine * uSun * (smoothstep(0.99962, 0.99984, s) + 0.35 * pow(s, 900.0)) * exp2(-2.0 * uTop.a);
  if (uLow.a < 0.5 || uTop.a <= 0.0 || up <= 0.0) return c;
  highp vec2 way = d.xy / (up + 0.2), from = uEye + uSpan.zw, to = uToSun.xy / max(uToSun.z, 0.35) * 170.0;
  float far = smoothstep(0.0, 0.14 + 0.3 * uTop.a, up), all = 0.0, k = 0.0, lit = 0.0, start = 0.32 + 0.36 * dither();
  for (int i = 0; i < STEPS && k < 0.97; i++) {
    float h = (float(i) + start) / float(STEPS);
    highp vec2 at = from + way * (${SKY_UP.toFixed(1)} + h * TALL);
    float t = thick(at, 0.0);
    if (heap(t, h) <= -0.2) continue;
    // Frayed otherwise at every height: so its side is of heaps as well, not of stripes up.
    t = min(t, thick(at + h * vec2(410.0, -290.0), 0.0) + 0.6) - 1.5 * fray(at + h * vec2(520.0, 370.0), h);
    all = max(all, t);
    float here = smoothstep(-0.05, 0.7, heap(t, h)) * 0.6 * (1.0 - k);
    if (here <= 0.0) continue;
    float shade = max(heap(thick(at + to, 0.0) - 0.2, h + 170.0 / TALL), 0.0) + 0.45 * max(heap(thick(at + to * 2.4, 0.0), h + 400.0 / TALL), 0.0);
    lit += here * mix(0.1, 1.08, exp(-1.5 * shade)) * (0.55 + 0.45 * smoothstep(0.0, 0.35, h));
    k += here;
  }
  if (k <= 0.0) return c;
  lit /= k;
  k = min(k * 1.3, 1.0);
  vec3 sun = mix(vec3(1.0), uSun / max(max(max(uSun.r, uSun.g), uSun.b), 1e-3), 0.72 * smoothstep(0.0, 0.2, uShine)), foot = mix(uTop.rgb, vec3(dot(uTop.rgb, vec3(0.33))), 0.65);
  // The more of them, the darker their feet.
  foot *= mix(0.96, 0.8, uTop.a * uTop.a) * (1.08 - 0.1 * all);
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

// The same at the low detail, for a phone that has little to spare: the clouds in half as many steps.
export const SKY_LOW_FS = SKY_FS.replace(`STEPS = ${STEPS};`, `STEPS = ${STEPS / 2};`);
