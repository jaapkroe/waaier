// The relief of the mountains (view/relief.js; docs/world3d.md, "The mountains far off"): painted once, of all of
// it from above, over the heights the world has of it.
import { EX } from '../../engine/seen.js';

const f3 = v => v.toFixed(3);
export const RELIEF_VS = `#version 300 es
layout(location = 0) in vec2 aXY;
void main() { gl_Position = vec4(aXY, 0.0, 1.0); }`;

// Of a spot: the way it faces as drawn (x, y), how deep it lies in a gully (0 on a ridge, 1 in it), and how much of the sun
// reaches it past the mountains round it.
//
// The heights lie uCell m apart: a curve goes through them (Catmull-Rom). What is finer than they are is made here as water
// makes it: a slope is cut by gullies that run down it, side by side, the deeper the steeper it is, and those again by
// smaller ones (WAVES: how far apart, in cells). In a round cell of its own each few run straight down, by the way the slope
// falls there, and between two cells the one goes over into the other, so they bend and run together as the slope turns.
// Their ridges are sharp and their beds are round.
const WAVES = [4.6, 2.2, 1.05, 0.5];
const LEAST = 150; // m: the widest are so far apart at least: the heights near by are as smooth as that
const DEEP = 0.13; // of how far apart they are, on a steep slope
const STEPS = 48;  // towards the sun
export const RELIEF_FS = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uHeights;
uniform float uCell;
uniform vec2 uSize; // of the picture, pixels
uniform vec3 uSunAt; // towards the sun
uniform highp sampler2D uRound; // the heights further round it
uniform vec3 uRoundAt; // where on those these begin, in their cells, and how large a cell of these is; 0: there are none
out vec4 o;
float tall(ivec2 c) { return texelFetch(uHeights, clamp(c, ivec2(0), textureSize(uHeights, 0) - 1), 0).r; }
float around(ivec2 c) { return texelFetch(uRound, clamp(c, ivec2(0), textureSize(uRound, 0) - 1), 0).r; }
// The heights with straight lines between them, for the way to the sun; past their edge those round them.
float plain(vec2 q, bool out_) {
  vec2 b = floor(q - 0.5), t = q - 0.5 - b;
  ivec2 c = ivec2(b), x = c + ivec2(1, 0), y = c + ivec2(0, 1);
  return out_ ? mix(mix(around(c), around(x), t.x), mix(around(y), around(c + 1), t.x), t.y) : mix(mix(tall(c), tall(x), t.x), mix(tall(y), tall(c + 1), t.x), t.y);
}
vec4 through(float t) { return 0.5 * vec4(-t + 2.0 * t * t - t * t * t, 2.0 - 5.0 * t * t + 3.0 * t * t * t, t + 4.0 * t * t - 3.0 * t * t * t, t * t * t - t * t); }
vec4 falls(float t) { return 0.5 * vec4(-1.0 + 4.0 * t - 3.0 * t * t, -10.0 * t + 9.0 * t * t, 1.0 + 8.0 * t - 9.0 * t * t, 3.0 * t * t - 2.0 * t); }
// How high it is at q (in cells from the north-west), and how fast it rises to the east and to the north.
vec3 land(vec2 q) {
  vec2 b = floor(q - 0.5), t = q - 0.5 - b;
  vec4 x = through(t.x), y = through(t.y), dx = falls(t.x), dy = falls(t.y);
  vec3 all = vec3(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    float z = tall(ivec2(b) + ivec2(i - 1, j - 1));
    all += z * vec3(x[i] * y[j], dx[i] * y[j], -x[i] * dy[j]);
  }
  return all / vec3(1.0, uCell, uCell);
}
vec2 chance(ivec2 c) {
  uvec2 v = uvec2(c + 40000);
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  return vec2(v & 0xffffu) / 65535.0;
}
// Gullies so many m apart at p (m), on a slope that rises by g: how deep, 0..1, and how fast that grows to the east and north.
vec3 gullies(vec2 p, vec2 g, float apart) {
  float cell = apart * 1.7;
  vec2 c = p / cell, side = vec2(-g.y, g.x) / max(length(g), 1e-4);
  ivec2 at = ivec2(floor(c));
  float all = 0.0, x = 0.0;
  vec2 dx = vec2(0.0);
  for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) {
    ivec2 k = at + ivec2(i, j);
    vec2 d = c - vec2(k) - chance(k);
    float w = exp(-2.6 * dot(d, d)), a = dot(d, side) * cell / apart * 6.2831853;
    all += w;
    x += w * cos(a);
    dx -= w * sin(a) * side * 6.2831853 / apart;
  }
  x /= all;
  float deep = sqrt(max(0.5 - 0.5 * x, 0.0) + 0.004);
  return vec3(deep, -dx / all / (4.0 * deep));
}
void main() {
  vec2 cells = vec2(textureSize(uHeights, 0)), q = gl_FragCoord.xy / uSize * cells, p = vec2(q.x, -q.y) * uCell;
  vec3 l = land(q);
  vec2 g = l.yz;
  float steep = smoothstep(0.12, 0.55, length(g)), gully = 0.0, of = 0.0, pixel = uCell * cells.x / uSize.x;
  const float WAVE[${WAVES.length}] = float[](${WAVES.map(f3)});
  for (int k = 0; k < ${WAVES.length}; k++) {
    float apart = WAVE[k] * max(uCell, ${f3(LEAST / WAVES[0])}), w = smoothstep(2.0, 3.5, apart / pixel), part = exp2(-0.8 * float(k));
    if (w <= 0.0) break;
    vec3 cut = gullies(p, g, apart);
    g -= cut.yz * ${f3(DEEP)} * apart * steep * w;
    gully += cut.x * part;
    of += part;
  }
  vec3 n = normalize(vec3(-g * ${f3(EX)}, 1.0));
  // The way to the sun: how far over the land it goes at the least, for how far it has come.
  float sun = 1.0;
  if (uSunAt.z > 0.0) {
    vec2 way = normalize(uSunAt.xy) / uCell;
    float up = uSunAt.z / length(uSunAt.xy) / ${f3(EX)}, t = 1.6 * uCell;
    for (int i = 0; i < ${STEPS}; i++) {
      vec2 s = q + vec2(way.x, -way.y) * t;
      bool gone = s.x < 0.0 || s.y < 0.0 || s.x > cells.x || s.y > cells.y;
      if (gone && uRoundAt.z <= 0.0) break;
      float land = plain(gone ? s * uRoundAt.z + uRoundAt.xy : s, gone);
      sun = min(sun, 0.5 + (l.x + up * t - land) / (0.045 * t + 0.06 * uCell));
      if (sun <= 0.0) break;
      t *= 1.13;
    }
  }
  o = vec4(n.xy * 0.5 + 0.5, mix(0.5, gully / max(of, 1e-3), steep), smoothstep(0.0, 1.0, sun));
}`;
