// What the shaders of the 3D world (view/world3d.js) share: the scene's
// light and weather, one block of uniforms that light.js writes once a
// frame, and the functions that use it. docs/world3d.md, "The light".
import { EARTH, EX } from '../../engine/scenery.js';
import { LUMA } from '../../engine/sky.js';

// The block, by name (light.js's SCENE has the same, in the same order):
// uSun, uSky, uGround: the light of the sun on what faces it, of the sky from above
// and of the ground from below; uShine: how much of the sun is out, 0..1.
// uToSun: towards the sun. uTime: s of riding. uCover: how grey the sky is, 0..1.
// uWet: how wet the road is, uRain: how hard it rains, 0..1. uHaze: the haze's
// colour; uAir: how fast the air dims red, green and blue; uFog: m, how
// far one sees on the level. uGrade: sky.js's grade. uTop, uLow: the sky's colours
// without its picture. uSkies: how high each of the two skies' pictures
// reaches (rad; 0: none), how far of the way from the first to the second,
// and where the sun stands (rad from the north).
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
  highp vec4 uSkies;
};`;

// The light on what faces n (of length 1), to be multiplied by its colour:
// s of the sun reaches it (sunlit), and it lies open to the sky and the ground for ao.
export const LIGHT = `vec3 light(highp vec3 n, float s, float ao) {
  return uSun * (max(0.0, dot(n, uToSun)) * s) + mix(uGround, uSky, n.z * 0.5 + 0.5) * ao;
}`;

// A picture's colour p where the world's colour is w and the picture
// shows plain (docs/world3d.md, "Materials"): toward gives w's lightness
// over plain's, and what of w that leaves; tint, p times the one and the
// other added, what would come out lighter than white as light as white.
export const TINT = `const vec3 LUMA = vec3(${LUMA});
vec4 toward(vec3 w, vec3 plain) { float s = dot(w, LUMA) / max(dot(plain, LUMA), 0.02); return vec4(w - s * plain, s); }
vec3 tint(vec3 p, vec4 t) { vec3 c = max(t.a * p + t.rgb, 0.0); return c / max(1.0, max(c.r, max(c.g, c.b))); }`;

// The grade (sky.js's graded, by g): of the world's own colours, lit,
// before the haze and what the wet road shows of the sky (graded); of the
// sky and the haze (lifted). Of uGrade: lightOf's grade.
export const GRADED = `vec3 curve(vec3 c, vec3 g) {
  highp float y = clamp(dot(c, vec3(${LUMA})), 1e-4, 1.0 - 1e-4);
  highp float k = 1.0 / (1.0 + exp(-g.y) * pow((1.0 - y) / y, g.x)) / y;
  return clamp(k * mix(vec3(y), c, g.z), 0.0, 1.0);
}
vec3 graded(vec3 c) { return curve(c, uGrade.xyz); }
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

// How the haze hides a colour c as far into it as f (HAZE's haze): red,
// green and blue each as the air dims them (sky.js's lightOf, air).
export const HAZED = 'vec3 hazed(vec3 c, float f) { return mix(c, uHaze, 1.0 - pow(vec3(max(1.0 - f, 1e-4)), uAir)); }';

// How much lower the earth's curve draws what lies p m off, seen from
// above (EARTH); riders and signs are near, and take none.
export const CURVE = `highp float fall(highp vec2 p) { return dot(p, p) / ${(2 * EARTH).toFixed(1)}; }`;

// The sky's pictures (uSkyA, uSkyB) the way d looks, at mip level lod,
// lifted (after GRADED); docs/world3d.md, "The sky".
export const SKY_AT = `uniform sampler2D uSkyA;
uniform sampler2D uSkyB;
vec3 skyAt(highp vec3 d, float lod) {
  highp vec2 at = vec2(0.5 + (atan(d.x, d.y) - uSkies.w) / 6.2831853, asin(d.z));
  vec3 c = uSkies.z < 1.0 ? textureLod(uSkyA, vec2(at.x, 1.0 - at.y / uSkies.x), lod).rgb : vec3(0.0);
  if (uSkies.z > 0.0) c = mix(c, textureLod(uSkyB, vec2(at.x, 1.0 - at.y / uSkies.y), lod).rgb, uSkies.z);
  return lifted(c);
}`;

// How much lighter or darker the ground's, the roads', the houses' and the riders' skin's and hair's
// pictures make them: a hint of what they are made of, not a pattern laid over them.
export const GRAIN = 0.45;
