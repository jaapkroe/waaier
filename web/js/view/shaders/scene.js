// What the shaders of the 3D world (view/world3d.js) share: the scene's
// light and weather, one block of uniforms that light.js writes once a
// frame, and the functions that use it. docs/world3d.md, "The light".
import { EARTH, EX } from '../../engine/seen.js';
import { LUMA, SOFT } from '../../engine/sky.js';

// The block, by name (light.js's SCENE has the same, in the same order):
// uSun, uSky, uGround: the light of the sun on what faces it, of the sky from above
// and of the ground from below; uShine: how much of the sun is out, 0..1.
// uToSun: towards the sun. uTime: s of riding. uCover: how grey the sky is, 0..1.
// uWet: how wet the road is, uRain: how hard it rains, 0..1. uHaze: the haze's
// colour; uAir: how fast the air dims red, green and blue; uFog: m, how
// far one sees on the level. uGrade: sky.js's grade. uTop, uLow: the sky's colours
// at its top and low; uTop.a: how much of it the clouds cover, 0..1, uLow.a:
// 1 once they are painted. uSpan: how high the sky's picture reaches (rad; 0: none),
// where the sun stands (rad from the north), and how far back into the wind the clouds over a place come from (m east and north).
// uDome: how far the clouds went since their picture was painted (DOME), m east and north, and 1 where there is one, 2 where the next
// comes over it; uDome.w: how much of that one.
// uGale: the way the air goes, as long as it is hard (sky.js's blow), and how much of a storm it is, 0..1 (galeOf).
export const SCENE = `layout(std140) uniform Scene {
  highp vec3 uSun; highp float uShine;
  highp vec3 uToSun; highp float uTime;
  highp vec3 uSky; highp float uCover;
  highp vec3 uGround; highp float uWet;
  highp vec3 uHaze; highp float uFog;
  highp vec3 uAir; highp float uRain;
  highp vec4 uGrade;
  highp vec4 uTop;
  highp vec4 uLow;
  highp vec4 uSpan;
  highp vec4 uGale;
  highp vec4 uDome;
};`;

// The light on what faces n (of length 1), to be multiplied by its colour (a
// sum of light, so its root for a colour as a screen has it, near enough 2.2):
// s of the sun reaches it (sunlit), and it lies open to the sky and the ground for ao;
// through: how much of the sun on its other side comes through it, as through a leaf: yellower than it is.
export const LIGHT = `vec3 light(highp vec3 n, float s, float ao, float through) {
  highp float f = dot(n, uToSun);
  return sqrt(uSun * s * (max(f, 0.0) + through * max(-f, 0.0) * vec3(1.0, 1.0, 0.5)) + mix(uGround, uSky, n.z * 0.5 + 0.5) * ao);
}
vec3 light(highp vec3 n, float s, float ao) { return light(n, s, ao, 0.0); }`;

// A picture's colour p where the world's colour is w and the picture
// shows plain (docs/world3d.md, "Materials"): toward gives w's lightness
// over plain's (or s, of how much p's own hues are to count), and what of w that leaves; tint, p times the one and the
// other added, as much as p is light, what would come out lighter than white as light as white.
export const TINT = `const vec3 LUMA = vec3(${LUMA});
vec4 toward(vec3 w, vec3 plain, float s) { return vec4((w - s * plain) / max(dot(plain, LUMA), 0.02), s); }
vec4 toward(vec3 w, vec3 plain) { return toward(w, plain, dot(w, LUMA) / max(dot(plain, LUMA), 0.02)); }
vec3 tint(vec3 p, vec4 t) { vec3 c = max(t.a * p + t.rgb * dot(p, LUMA), 0.0); return c / max(1.0, max(c.r, max(c.g, c.b))); }`;

// The grade (sky.js's graded, by g): of the world's own colours, lit (and
// soft: sky.js's), before the haze and what the wet road shows of the sky
// (graded); of the sky and the haze (lifted). Of uGrade: lightOf's grade.
export const GRADED = `vec3 curve(vec3 c, vec3 g) {
  highp float y = clamp(dot(c, vec3(${LUMA})), 1e-4, 1.0 - 1e-4);
  highp float k = 1.0 / (1.0 + exp(-g.y) * pow((1.0 - y) / y, g.x)) / y;
  return clamp(k * mix(vec3(y), c, g.z), 0.0, 1.0);
}
vec3 graded(vec3 c) {
  float y = dot(c, vec3(${LUMA}));
  return curve(y > ${SOFT} ? c * ((1.0 - ${(1 - SOFT).toFixed(2)} * exp((${SOFT} - y) / ${(1 - SOFT).toFixed(2)})) / y) : c, uGrade.xyz);
}
vec3 lifted(vec3 c) { return curve(c, vec3(1.0, uGrade.w, 1.0)); }`;

// How far into the haze a point p m from the eye is, as drawn (EX higher) before the earth's curve
// lowers it. The haze thins by e every HAZE_UP m higher than the eye, so over the way to p it is as
// thick as at the eye times the mean of that along the way: less looking up at a peak and more
// looking down into a valley than on the level.
const HAZE_UP = 1500;
export const HAZE = `float haze(highp vec3 p) {
  highp float u = p.z / ${EX.toFixed(3)}, k = abs(u) < 1.0 ? 1.0 : ${HAZE_UP.toFixed(1)} * (1.0 - exp(-u / ${HAZE_UP.toFixed(1)})) / u;
  return 1.0 - exp(-length(p) * k / uFog);
}`;

// The haze the way d looks (of any length): while a low sun is out warmer
// and lighter on its side, cooler on the other; and how it hides a colour c
// as far into it as f (HAZE's haze): red, green and blue each as the air
// dims them (sky.js's lightOf, air).
export const HAZED = `vec3 hazeTo(highp vec3 d) {
  highp float a = dot(d.xy, uToSun.xy) / max(length(d.xy) * length(uToSun.xy), 1e-4), low = uShine * (1.0 - uToSun.z) * (1.0 - uToSun.z);
  return uHaze * mix(vec3(1.0), mix(vec3(0.84, 0.92, 1.06), vec3(1.09, 0.99, 0.82), 0.5 + 0.5 * a), low);
}
vec3 hazed(vec3 c, float f, highp vec3 d) { return mix(c, min(hazeTo(d), 1.0), 1.0 - pow(vec3(max(1.0 - f, 1e-4)), uAir)); }`;

// How much lower the earth's curve draws what lies p m off, seen from
// above (EARTH); riders and signs are near, and take none.
export const CURVE = `highp float fall(highp vec2 p) { return dot(p, p) / ${(2 * EARTH).toFixed(1)}; }`;

// The clouds (paintings.js's WIDE.clouds, layer 1 of uWide), which lie flat
// SKY_UP m over the land, repeat over SKY_WIDE m and drift with the wind: thick,
// how thick they are over a place, 0 at their edges to some 2, fine: how far
// those fray.
// shaded: how much of the sun they let through to a place at (m).
export const SKY_WIDE = 12288;
export const SKY_UP = 1200;
export const CLOUDS = `uniform mediump sampler2DArray uWide;
float thick(highp vec2 at, float fine) {
  highp vec2 u = at / ${SKY_WIDE.toFixed(1)};
  vec4 c = textureLod(uWide, vec3(u, 1.0), fine > 0.0 ? 0.0 : 3.5);
  float k = c.r + 0.75 * (c.a - 0.5), over = 1.0 - uTop.a;
  if (fine > 0.0) k -= fine * (0.17 * (1.0 - textureLod(uWide, vec3(u * 2.0, 1.0), 0.0).g) + 0.055 * (1.0 - textureLod(uWide, vec3(u * 7.0, 1.0), 0.0).b));
  return max((k - over) / 0.22 - 0.01, 0.0);
}
float shaded(highp vec2 at) {
  if (uLow.a < 0.5 || uShine < 0.02) return 1.0;
  return 1.0 - 0.7 * smoothstep(0.0, 0.7, thick(at + uToSun.xy / max(uToSun.z, 0.2) * ${SKY_UP.toFixed(1)} + uSpan.zw, 0.0));
}`;

// The picture of the clouds all round (view/clouds.js): which way a place on it (0..1) looks (skyWay), and where on it one looks that way (onDome). The nearer the
// horizon the more of it there is. skyOver: where a way comes through the clouds' feet, m from the eye, as they lie round the earth, but
// one so small (SKY_CURVE) that they go down to the horizon some 20 km off. skyGone: the way to look for what has since gone on by, m.
export const SKY_CURVE = 200000;
export const DOME = `const highp float DOME_K = 1.1;
highp vec3 skyWay(highp vec2 u) {
  highp float a = (u.x - 0.5) * 6.2831853, z = DOME_K * u.y / (1.0 + DOME_K - u.y), l = sqrt(max(1.0 - z * z, 0.0));
  return vec3(sin(a) * l, cos(a) * l, z);
}
highp vec2 onDome(highp vec3 d) { return vec2(0.5 + atan(d.x, d.y) / 6.2831853, max(d.z, 0.0) * (1.0 + DOME_K) / (max(d.z, 0.0) + DOME_K)); }
highp vec2 skyOver(highp vec3 d) { return d.xy * ${(2 * SKY_UP).toFixed(1)} / (sqrt(d.z * d.z + ${((2 * SKY_UP) / SKY_CURVE).toFixed(6)} * dot(d.xy, d.xy)) + d.z); }
highp vec3 skyGone(highp vec3 d, highp vec2 by) {
  highp vec2 p = skyOver(d) + by;
  return normalize(vec3(p, ${SKY_UP.toFixed(1)} - dot(p, p) / ${(2 * SKY_CURVE).toFixed(1)}));
}`;

// The gusts that run over a field with the wind and lay its grass or its corn over, light where they do: 0..1 at a place, m (but for a whole
// number of ORIGIN). The harder it blows the faster they go.
export const GUSTS = `float gusts(highp vec2 at, float lod) {
  highp vec2 u = (at - uGale.xy * 6.5 * uTime) / 512.0;
  return smoothstep(0.42, 0.7, 0.65 * textureLod(uWide, vec3(u * 3.0, 1.0), lod).a + 0.35 * textureLod(uWide, vec3(u.yx * 11.0 + 0.3, 0.0), lod).g);
}
// What they make of a colour, much: how much of it they go over.
vec3 gusty(highp vec2 at, float lod, float much) { return mix(vec3(1.0), mix(vec3(0.93, 0.94, 0.95), vec3(1.17, 1.15, 1.08), gusts(at, lod)), much); }`;

// The sky's picture (uSkyMap) the way d looks, at mip level lod,
// lifted (after GRADED; HAZED), or where there is none its colours without clouds;
// docs/world3d.md, "The sky".
export const SKY_AT = `uniform sampler2D uSkyMap;
${DOME}
vec3 blue(highp vec3 d) {
  float up = max(d.z, 0.0), s = max(dot(d, uToSun), 0.0);
  vec3 top = uTop.rgb * mix(vec3(1.0), uTop.rgb, 0.9 * uShine), c = mix(uLow.rgb, top, 1.0 - exp2(-4.5 * up));
  c += uShine * uSun * (0.1 * pow(s, 6.0) + 0.16 * pow(s, 60.0)) * (1.0 - c);
  return mix(c, hazeTo(d), exp2(-22.0 * up));
}
vec3 skyAt(highp vec3 d, float lod) {
  if (uSpan.x <= 0.0) {
    if (uDome.z <= 0.0) return mix(blue(d), 0.5 * (uLow.rgb + uTop.rgb), 0.6 * uTop.a);
    vec4 c = textureLod(uSkyMap, onDome(skyGone(d, uDome.xy)), lod);
    return blue(d) * (1.0 - c.a) + c.rgb;
  }
  return lifted(textureLod(uSkyMap, vec2(0.5 + (atan(d.x, d.y) - uSpan.y) / 6.2831853, 1.0 - asin(d.z) / uSpan.x), lod).rgb);
}`;

