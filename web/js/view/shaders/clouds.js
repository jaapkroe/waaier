// The clouds of the 3D world, painted ahead into a picture of the whole sky
// (view/clouds.js), which the sky and all that mirrors it look up.
// docs/world3d.md, "The sky".
import { CLOUDS, DOME, HAZED, SCENE, SKY_CURVE, SKY_UP } from './scene.js';
import { NOISE } from '../paint.js';

export const FLAT_VS = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1, gl_VertexID == 2) * 4.0 - 1.0, 0.0, 1.0); }`;

// What a cloud's sides are made of: a block of noise, SIDE to a side, that goes on in every direction, painted a sheet at
// a time (uDeep): round heaps of three sizes, in red the largest, billowing, in green and blue what frays them.
export const SIDE = 64;
export const PUFFS_FS = `#version 300 es
precision highp float;
precision highp int;
uniform float uDeep;
out vec4 o;
uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x;
  v.z += v.x * v.y; return v; }
vec3 rnd(ivec3 c, int per) { c = (c + 8 * per) % per; return vec3(pcg(uvec3(c) + uint(per) * 97u) >> 8u) / 16777215.0; }
float heaps(vec3 u, int per) {
  vec3 x = u * float(per), f = fract(x);
  ivec3 i = ivec3(floor(x));
  float d = 9.0;
  for (int k = 0; k < 27; k++) { ivec3 c = ivec3(k % 3, (k / 3) % 3, k / 9) - 1; vec3 to = vec3(c) + rnd(i + c, per) - f; d = min(d, dot(to, to)); }
  return 1.0 - min(sqrt(d), 1.0);
}
void main() {
  vec3 u = vec3(gl_FragCoord.xy, uDeep + 0.5) / ${SIDE}.0;
  float a = heaps(u, 4), b = heaps(u, 8), c = heaps(u, 16), d = heaps(u, 30);
  o = vec4(0.62 * a + 0.26 * b + 0.12 * c, 0.62 * b + 0.26 * c + 0.12 * d, 0.65 * c + 0.35 * d, 1.0);
}`;

// The clouds in a part of the picture: uPart, where it begins on it, over its size. One looks through them in STEPS, from the near side
// on, and each spot is lit by what of the sun comes through what lies between (reach), some of it by way of other drops, and
// by the sky. So a heap is white where it bulges to the sun, dark in its folds and at its flat foot, and shines at its edges before the sun.
// uFrom: what lies over the eye, m on the field of clouds (CLOUDS).
const TALL = 1000;
export const CLOUDS_FS = `#version 300 es
precision highp float;
precision highp sampler3D;
${SCENE}
uniform vec4 uPart;
uniform vec2 uFrom;
uniform sampler3D uPuffs;
${HAZED}
${CLOUDS}
${DOME}
out vec4 o;
const int STEPS = 128;
const float FOOT = ${SKY_UP.toFixed(1)}, TALL = ${TALL.toFixed(1)}, ROUND = ${SKY_CURVE.toFixed(1)};
// How far along d one is as high as h.
float upTo(vec3 d, float h) { float l = dot(d.xy, d.xy); return 2.0 * h / (sqrt(d.z * d.z + 2.0 * h * l / ROUND) + d.z); }
// How thick a cloud is at a place on the field, h of TALL up, 0..1; t: thick there; fine: its sides frayed.
float dense(vec2 at, float h, float t, bool fine) {
  // Flat below, and the thicker the higher: a dome over its middle.
  float high = 0.12 + 0.7 * min(t, 1.4) / 1.4, up = h / high;
  if (up >= 1.0) return 0.0;
  vec3 p = vec3(at, h * TALL);
  float a = textureLod(uPuffs, p / 1755.0, 0.0).r, b = textureLod(uPuffs, p.yxz / 768.0 + 0.37, 0.0).r;
  float c = min(1.0, 2.4 * max(t - 0.03, 0.0)) * (1.0 - up * up * up) * smoothstep(0.0, 0.08, h) + 0.75 * a + 0.6 * b - 1.13;
  if (!fine) return clamp(c * 2.0, 0.0, 1.0);
  if (c <= 0.0) return 0.0;
  // Heaps on its heaps, and at its edges shreds, torn the way the air turns there, and the less the thicker it is.
  vec4 e = textureLod(uPuffs, p.yzx / 293.0 + 0.71, 0.0), f = textureLod(uPuffs, (p.zxy + 90.0 * e.gbr) / 113.0 + 0.13, 0.0);
  c -= (0.6 * (1.0 - e.r) + 0.6 * (1.0 - f.r) + 0.2 * (1.0 - f.b)) * (1.0 - 0.5 * min(t, 1.0)) - 0.12;
  return clamp(c * 4.0, 0.0, 1.0);
}
float phase(float c, float g) { float k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (k * sqrt(k)); }
void main() {
  vec3 d = skyWay((uPart.xy + gl_FragCoord.xy) / uPart.zw);
  float a = upTo(d, FOOT), b = upTo(d, FOOT + TALL), run = (b - a) / 40.0, left = 1.0;
  float c = dot(d, uToSun), low = 1.0 - uToSun.z;
  // Of the light that comes through once, and by way of one drop more, and two.
  vec3 ph = vec3(mix(phase(c, 0.75), phase(c, -0.2), 0.62), mix(phase(c, 0.4), 1.0, 0.5), 1.0);
  vec3 sun = uSun * uShine, sky = uSky, all = vec3(0.0), toSun = normalize(vec3(uToSun.xy, max(uToSun.z, 0.16)));
  float away = 0.0, seen = 0.0, s = a + run * (0.3 + 0.4 * fract(sin(dot(gl_FragCoord.xy + uPart.xy, vec2(12.9898, 78.233))) * 43758.5)), step_ = run;
  bool in_ = false;
  for (int i = 0; i < STEPS && left > 0.02 && s < b; i++, s += step_) {
    float l = length(d.xy) * s, h = (d.z * s + l * l / (2.0 * ROUND) - FOOT) / TALL;
    vec2 at = uFrom + d.xy * s;
    float t = thick(at, 0.0), k = t > 0.0 ? dense(at, h, t, in_) : 0.0;
    // Large steps till there is some of one, then from the last on in small ones.
    if (k <= 0.0) { if (in_ && t <= 0.0) { in_ = false; step_ = run; } continue; }
    if (!in_) { in_ = true; step_ = run * 0.3; s -= run; continue; }
    // What lies between it and the sun.
    float reach = 0.0, to = 0.0;
    for (int j = 0; j < 5; j++) {
      float next = 30.0 * exp2(float(j)), m = to + 0.5 * next;
      vec3 q = toSun * m;
      float hq = h + q.z / TALL;
      if (hq < 1.0) reach += next * dense(at + q.xy, hq, thick(at + q.xy, 0.0), j < 2);
      to += next;
    }
    reach *= 0.022;
    // The folds of a heap get less of it: there the light has not come from all sides yet.
    float fold = mix(1.0 - 0.6 * exp(-3.0 * k), 1.0, 0.5 + 0.5 * c);
    vec3 lit = sun * fold * (0.75 * ph.x * exp(-reach) + 0.5 * ph.y * exp(-0.3 * reach) + 0.13 * exp(-0.07 * reach));
    vec3 over = sky * mix(0.7, 2.0, smoothstep(0.0, 0.7, h)) + uGround * 0.8 * (1.0 - h);
    float gone = 1.0 - exp(-k * step_ * 0.022);
    all += left * gone * (1.05 * lit + 0.42 * over);
    away += left * gone * s;
    seen += left * gone;
    left *= 1.0 - gone;
  }
  // High over them thin streaks of ice, drawn out by a wind of their own.
  vec2 high = uFrom + skyOver(d) * 5.5, bent = high / 98000.0 + 0.05 * textureLod(uWide, vec3(high / 150000.0, 1.0), 2.0).ar;
  vec2 u = vec2(dot(bent, vec2(0.8, 0.6)) * 1.1, dot(bent, vec2(-0.6, 0.8)) * 3.4);
  float w = 0.5 * textureLod(uWide, vec3(u, 1.0), 1.0).a + 0.3 * textureLod(uWide, vec3(u * 2.0, 1.0), 0.0).g + 0.3 * textureLod(uWide, vec3(u * vec2(1.0, 3.0), 0.0), 0.0).g;
  float ice = 0.42 * smoothstep(0.52, 0.86, w) * smoothstep(0.02, 0.3, d.z) * (1.0 - uCover);
  vec3 thin = 0.7 * sun * (0.55 + 0.25 * phase(c, 0.5)) + 1.2 * sky;
  // What is lightest keeps its shape and its colour.
  vec3 col = seen > 0.0 ? all / seen : vec3(0.0);
  float y = max(col.r, max(col.g, col.b));
  col = sqrt(col * (1.0 - exp(-1.55 * y)) / max(y, 1e-3));
  float far = seen > 0.0 ? 1.0 - exp(-pow(away / seen / min(19000.0, 1.6 * uFog), 1.6)) : 0.0;
  col = mix(col, min(hazeTo(d), 1.0), far);
  float back = left * ice;
  o = vec4(min(col, 1.0) * seen + min(sqrt(thin), 1.0) * back, seen + back) * smoothstep(0.0, 0.03, d.z);
}`;
