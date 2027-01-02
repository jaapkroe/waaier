// The ground, the roads and the houses: all of the 3D world (world3d.js)
// that is not a tree, a rider or a sign. docs/world3d.md, "A corner" and "Materials".
import { ALONG, EX, MATERIALS, ORIGIN, PAINT_MAT, PARCEL, CONCRETE_MAT, RUN, STEEL_MAT, WATER_MAT, liftOf } from '../../engine/seen.js';
import { FRONTS, FRONT_AT } from '../../engine/things.js';
import { GROUNDS } from '../paintings.js';
import { OPEN, SUNLIT } from '../shadows.js';
import { CLOUDS, CURVE, GRADED, GUSTS, HAZE, HAZED, LIGHT, SCENE, SKY_AT, TINT } from './scene.js';

const f3 = v => v.toFixed(3), f6 = v => v.toFixed(6);
const N = MATERIALS.length;
const list = (type, name, of) => `const ${type} ${name}[${of.length}] = ${type.split(' ').pop()}[](${of.join(', ')});`;
// Of every material by its number (Mesh.v): how much darker the rain makes it, and how much of the sky it then shows.
const WET = Array.from({ length: FRONT_AT + FRONTS.length }, (_, i) => {
  const m = MATERIALS[i - 1] || (i === PAINT_MAT ? { dark: 0.1 } : i === CONCRETE_MAT ? { dark: 0.25, shine: 0.1 } : {});
  return `vec2(${f3(m.dark || 0)}, ${f3(m.shine || 0)})`;
});

// uLift: how much higher than it is it is drawn far off (the roads, over the
// ground), where the depth buffer is coarser (scenery.js's liftOf); uOrigin: the ground's
// pictures are laid from there, near the eye, so vW stays small enough for its precision.
export const MESH_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aCol; // its colour in white light, and how open it lies
layout(location = 2) in vec4 aN;   // the way it faces; w 1: seen from both sides
layout(location = 3) in uvec4 aMat; // the materials of its triangle's corners, and which of them is its own; or its own, two numbers, and 3
${SCENE}
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform float uLift;
uniform float uSink; // m: how much lower water is drawn: under its own mirror (view/passes.js's mirror)
uniform highp vec2 uOrigin;
out float vAo;
out highp vec3 vN;
out float vFog; // how far into the haze
out highp vec2 vW; // where on the ground, m from uOrigin
out highp float vZ; // its height as drawn over the eye's ground (uBase)
out vec3 vP; // where from the eye, for SUNLIT
// Of the triangle's three corners the material (-1: none; the third -2: vOwn is its place on its road), and of a
// house's face what it is made of, of FRONTS (-1: not one).
flat out ivec4 vOf;
uniform float uMatAt[${N}]; // the layer each of MATERIALS has in uMats, and each of FRONTS in uFronts; -1: none (pictures.js)
uniform float uFrontAt[${FRONTS.length}];
// The layers of those four, looked up once for each corner, not for each pixel.
flat out vec4 vAt;
float layerOf(int m) { return m >= 0 && m < ${N} ? uMatAt[m] : -1.0; }
out vec3 vPart; // how much of each of those three
out highp mat3 vCols; // and their colours, each times that
out vec3 vWet; // how much darker the rain makes it, how much of the sky it then shows; 1 on water
out highp vec2 vOwn; // Mesh.v's a and b
${HAZE}
${CURVE}
${list('vec2', 'WET', WET)}
void main() {
  vZ = (aPos.z - uBase) * ${f3(EX)};
  vec3 p = vec3(aPos.xy - uCam.xy, uBase + vZ - uCam.z);
  vFog = haze(p);
  p.z -= fall(p.xy);
  float d = length(p);
  ivec4 of = ivec4(aMat);
  int m = of.w == 1 ? of.y : of.w == 2 ? of.z : of.x;
  vWet = vec3(WET[m], m == ${WATER_MAT} ? 1.0 : 0.0);
  p.z += uLift * ${liftOf('d')} - uSink * vWet.z;
  gl_Position = uM * vec4(p, 1.0);
  vP = p;
  vW = aPos.xy - uOrigin;
  vAo = aCol.a;
  vN = aN.w > 0.5 && dot(aN.xyz, p) > 0.0 ? -aN.xyz : aN.xyz;
  if (of.w >= 3) { vOf = ivec4(m - 1, -1, of.w == 4 ? -2 : -1, m - ${FRONT_AT}); vPart = vec3(1.0, 0.0, 0.0); vOwn = vec2(aMat.yz) / 255.0; }
  else { vOf = ivec4(of.xyz - 1, -1); vPart = vec3(equal(ivec3(0, 1, 2), ivec3(of.w))); vOwn = vec2(0.0); }
  vAt = vec4(layerOf(vOf.x), layerOf(vOf.y), layerOf(vOf.z), vOf.w >= 0 ? uFrontAt[vOf.w] : -1.0);
  vCols = outerProduct(aCol.rgb, vPart);
}`;

// A shadow on water, as a part of one on land: most of what water shows is
// the sky it mirrors.
const WATER_SHADOW = 0.35;
// Its waves: how many times each goes over ORIGIN m to x and to y, and in the hour uTime goes round in (as fast as
// waves of that length go on deep water), and how steep it is.
const WAVES = [[61, 40, 1702, 0.02], [-131, 101, 2563, 0.026], [83, -217, 3050, 0.028], [331, 223, 3990, 0.034],
  [-541, 640, 5790, 0.036], [1187, -463, 7140, 0.036], [-790, -1630, 8510, 0.036]];

// The ground in its materials (docs/world3d.md, "Materials"): the pictures
// of those of the triangle's corners, each changed as its corners' colours
// are from its plain one (toward, tint), the higher over the lower where they
// meet. Each picture twice, shifted by a noise fixed to the ground (Quilez,
// "Texture repetition", 3) by whole stones where it has a bond (STEP): the
// higher of the two where both are as near. From PHOTO_FAR / 2 to PHOTO_FAR
// m off it goes over into its mean, its last mip, and its slopes, which the
// light falls on, from FINE_FAR / 2 to FINE_FAR into none. The noise's
// cells, CELL m, repeat over ORIGIN m, which uOrigin moves by; so does the
// wear laid over all (paintings.js's WIDE.wear), read some 13, 88 and 360 m
// wide, turned by whole steps. A wet road shows the sky, the more the
// flatter one looks along it, and like a mirror where water stands on it: in
// its low spots (uWet, vWet). Where land meets water a corner is of the one
// or the other, and the shore runs between them, not along the triangles.
// FAR_FS is the same for what lies far off (scenery.js's FAR_AT): without the
// pictures' detail, whose means it has, and without shadows, as there are
// none there; so it costs a fraction.
export const ROCK_AT = MATERIALS.findIndex(m => m.name === 'rock');
const FIELD_AT = MATERIALS.findIndex(m => m.name === 'field'), WOOD_AT = MATERIALS.findIndex(m => m.name === 'forest');
const PHOTO_FAR = 300, FINE_FAR = 70, CELL = 8;
// Of each material how much of the road's wear (its cracks and seals) it shows, and of the land's.
const WORN = { asphalt: [1, 0], setts: [0, 0.5], clinkers: [0, 0.5], slabs: [0, 0.5], gravel: [0, 0.6], dirt: [0, 0.8], verge: [0, 0.8], snow: [0, 0.2], sand: [0, 0.5] };
// How much the patches of lusher and drier ground show in it.
const PATCHY = { grass: 1, meadow: 1, forest: 0.8, heath: 0.7, soil: 0.5, marsh: 0.7, field: 0.35, verge: 0.6 };
// What is laid in rows across the road, a whole number of its pictures to LAID m.
const ROWS = ['setts', 'clinkers', 'slabs'];
const v4 = (...of) => `vec4(${of.join(', ')})`;
// How thick a lawn's blades stand on each (view/lawn.js); on a field only round its parcels.
const LAWNS = { grass: 1, meadow: 1, marsh: 0.9, verge: 0.6, heath: 0.45, forest: 0.2, field: 0.8 };
// far: what lies far off; map: from above, for the lawn: the ground's own colour, no gusts over it, and how high its grass stands, and in oWay
// how high it lies (LAWN_DEEP) and which way it faces.
export const LAWN_DEEP = 128; // m from the lowest ground on that map to the highest
const groundFs = (far, map = false) => `#version 300 es
precision mediump float;
precision mediump int;
${SCENE}
in float vAo;
in highp vec3 vN;
in float vFog;
in highp vec2 vW;
in highp float vZ;
flat in ivec4 vOf;
flat in vec4 vAt;
in vec3 vPart;
in highp mat3 vCols;
in vec3 vWet;
in highp vec2 vOwn;
${map ? 'layout(location = 1) out highp vec4 oWay;\n' : ''}uniform highp float uBase;
uniform mediump sampler2DArray uMats; // MATERIALS' pictures, in alpha how high they are, and their slopes
uniform mediump sampler2DArray uMatSlopes;
uniform float uPhotos; // 1 with them
uniform highp float uFine; // how much finer they are read than the picture drawn has pixels (world3d.js's Frame): 1, or less for finer
uniform float uRockAt; // the layer the rock has there, -1: none
uniform mediump sampler2DArray uFronts; // and of FRONTS
uniform mediump sampler2DArray uFrontSlopes;
uniform highp vec2 uOrigin;
${HAZED}
layout(location = 0) out vec4 o;
${SUNLIT}
${LIGHT}
${GRADED}
${SKY_AT}
${CLOUDS}
${GUSTS}
${TINT}
// Of each material, in as few lists as can be: its plain colour; how large its picture
// is, m, how much of PATCHY, whether it is land (1) or laid in ROWS (-1), and 0 where it lies under what stands over it (MATERIALS:
// of the corner's own colour it has but how light that is, near by: from 200 to 500 m off one sees the crowns of a wood, not
// its floor), else 1; and how its picture shifts, and WORN.
${list('vec3', 'PLAIN', MATERIALS.map(m => `vec3(${m.plain.map(v => f3(v / 255))})`))}
${list('highp vec4', 'MADE', MATERIALS.map(m => v4(f6(m.size), f3(PATCHY[m.name] || 0), ROWS.includes(m.name) ? '-1.0' : m.lands ? '1.0' : '0.0', m.under ? '0.0' : '1.0')))}
${map ? list('float', 'LAWN', MATERIALS.map(m => f3(LAWNS[m.name] || 0))) : ''}
${list('vec4', 'LAID', MATERIALS.map(m => v4(...[...(GROUNDS[m.name]?.step || [512, 512]), ...(WORN[m.name] || [0, 1])].map(f3))))}
highp float hash(highp vec2 c) {
  highp vec3 p = fract(vec3(mod(c, ${f3(ORIGIN / CELL)}).xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(highp vec2 x) {
  highp vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// The picture of material m, layer z, at a place on it, m, and how steep it is (to its right and up it), of which fine
// shows. k: the noise; dx, dy: how the place changes to the next pixel across and down.
vec4 photo(int m, float z, highp vec2 at, float k, highp vec2 dx, highp vec2 dy, float fine, out vec2 steep) {
  highp float size = MADE[m].x;
  highp vec2 uv = at / size, ga = dx * uFine / size, gb = dy * uFine / size, by = LAID[m].xy;
  float l = k * 8.0, i = floor(l);
  highp vec3 p = vec3(uv + floor(sin(vec2(3.0, 7.0) * i) * by) / by, z), q = vec3(uv + floor(sin(vec2(3.0, 7.0) * (i + 1.0)) * by) / by, z);
  // Which of the two: over most of the ground one alone, which is all that is read there.
  float t = 2.0 * fract(l) - 1.0;
  vec4 c;
  if (abs(t) < 0.5) {
    vec4 a = textureGrad(uMats, p, ga, gb), b = textureGrad(uMats, q, ga, gb);
    t = smoothstep(-0.08, 0.08, t + clamp(0.8 * (b.a - a.a), -0.42, 0.42));
    c = mix(a, b, t);
  } else {
    t = step(0.0, t);
    c = textureGrad(uMats, t > 0.5 ? q : p, ga, gb);
  }
  steep = fine > 0.0 ? fine * (textureGrad(uMatSlopes, t > 0.5 ? q : p, ga, gb).rg * 2.0 - 1.0) : vec2(0.0);
  return c;
}
${list('float', 'FRONT_SIZE', FRONTS.map(f => f6(f.size)))}
${list('bool', 'FRONT_ROOF', FRONTS.map(f => !!f.roof))}
// Which way a face lies along, seen from its front: in one of so many ways round, so that on a wall that bends a picture is
// not drawn out by every small turn of it, but goes on a piece at a time.
highp vec2 along(highp vec2 n, highp float ways) {
  highp float a = floor(atan(n.y, n.x) * ways * ${f6(1 / (2 * Math.PI))} + 0.5) * ${f6(2 * Math.PI)} / ways;
  return vec2(-sin(a), cos(a));
}
// A house's face of FRONTS k in the paint c: its picture's light and dark,
// its mortar and its own hues over it (paintings.js), its slopes in n, the
// way it faces. Its rows lie level along the face, and it goes down the
// face: down a wall by the height, down a roof's slope by the way seen from
// above (so it is longer on a steep roof), its top always up. Of the world's
// place within a picture of uOrigin's and the eye's ground's, so no pixel
// loses precision. dx, dy: how vW and vZ change to the next pixel across and
// down.
vec3 front(int k, float z, vec3 c, inout highp vec3 n, highp vec3 dx, highp vec3 dy, float fine) {
  float s = FRONT_SIZE[k];
  highp vec2 out2 = length(n.xy) > 0.01 ? normalize(n.xy) : vec2(1.0, 0.0);
  bool level = FRONT_ROOF[k] || n.z > 0.7;
  highp vec3 q = vec3(level ? vec2(-out2.y, out2.x) : along(out2, 32.0), 0.0), o = vec3(uOrigin, uBase * ${f3(EX)}), p = vec3(vW, vZ);
  highp vec3 down = level ? vec3(out2, 0.0) : vec3(0.0, 0.0, -1.0); // the top of a wall as a roof
  highp vec3 uv = vec3(vec2(dot(p, q) + mod(dot(o, q), s), dot(p, down) + mod(dot(o, down), s)) / s, z);
  highp vec2 ga = vec2(dot(dx, q), dot(dx, down)) * uFine / s, gb = vec2(dot(dy, q), dot(dy, down)) * uFine / s;
  vec4 w = textureGrad(uFronts, uv, ga, gb);
  if (fine > 0.0) {
    vec2 steep = fine * (textureGrad(uFrontSlopes, uv, ga, gb).rg * 2.0 - 1.0);
    n = normalize(n - steep.x * q - steep.y * (down - n * dot(down, n)));
  }
  float y = dot(c, LUMA);
  c = mix(c, vec3(y), max(0.0, 0.5 - w.b) * 1.2) * mix(vec3(1.0), vec3(1.25, 0.95, 0.75), max(0.0, w.b - 0.5));
  return 2.0 * w.r * mix(c, mix(y, 0.72, 0.5) * vec3(1.03, 1.0, 0.95), 0.75 * w.g);
}
// How much of a road's paint is left here: worn at its edges (vOwn.x, across a line where vOwn.y is 1) and where the stones stand out;
// more on some stretches than on others; not where the line is but a few pixels wide, or it would be worn away whole.
float paint(float near) {
  float n = noise(vW * 9.0) * 0.5 + noise(vW * 2.3) * 0.3 + noise(vW * 0.11) * 0.2, side = vOwn.y > 0.5 ? min(vOwn.x, 1.0 - vOwn.x) * 2.0 : 1.0, px = fwidth(side);
  float left = smoothstep(0.32 * n - 0.02, 0.32 * n + max(0.12, px * 1.5), side) * (1.0 - 0.75 * smoothstep(0.52, 0.76, n));
  return mix(0.85, left, near * (1.0 - smoothstep(0.12, 0.4, px)));
}
// A picture over the land at a place at, m, that goes ex and ey on to the next pixels, so many m wide: laid from above, and on a
// face from the side it looks to, by how much of each (side). over: the wear's noise; stone: how light the rock is there.
${[['over', 'uWide', '0.0'], ['stone', 'uMats', 'uRockAt']].map(([name, map, layer]) => {
    const at = (xy, w) => `textureGrad(${map}, vec3(p.${xy}, ${layer}), dx.${xy}, dy.${xy}) * side.${w}`;
    return `vec4 ${name}(highp vec3 at, highp vec3 ex, highp vec3 ey, vec3 side, float wide) {
  highp vec3 p = at / wide, dx = ex / wide, dy = ey / wide;
  vec4 a = ${at('xy', 'z')};
  if (side.x > 0.03) a += ${at('yz', 'x')};
  if (side.y > 0.03) a += ${at('xz', 'y')};
  return a / (side.z + (side.x > 0.03 ? side.x : 0.0) + (side.y > 0.03 ? side.y : 0.0));
}`;
  }).join('\n')}
vec3 sides(highp vec3 n) { vec3 s = vec3(n * n); s *= s; return s / (s.x + s.y + s.z); }
// A face of rock at a place at, m, that goes ex and ey on to the next pixels, of its picture's colour c:
// ledges, the edge of each in the light and what lies under it in the shade, with green on some; cracks, longer than the
// picture is wide; and dark streaks where water runs down. All laid from the same two sides whatever way the face looks:
// it looks another way on the next triangle, and they run on over it. steep: how it leans, as photo gives it; much: how much of it shows here.
vec3 ledges(vec3 c, highp vec3 at, highp vec3 ex, highp vec3 ey, inout vec2 steep, float much) {
  const highp vec3 DOWN = vec3(1.0, 1.0, 0.125);
  const vec3 side = vec3(0.5, 0.5, 0.0);
  vec4 broad = over(at, ex, ey, side, ${f3(ORIGIN / 8)}), small = over(at, ex, ey, side, ${f3(ORIGIN / 32)}), run = over(at * DOWN, ex * DOWN, ey * DOWN, side, ${f3(ORIGIN / 32)});
  float lie = fract(at.z * ${f6(150 / ORIGIN)} + 3.2 * broad.g + 0.7 * small.g), some = much * smoothstep(0.42, 0.58, 0.6 * broad.b + 0.4 * small.b);
  float edge = smoothstep(0.7, 0.93, lie) * (1.0 - smoothstep(0.965, 1.0, lie)) * some, under = (1.0 - smoothstep(0.0, 0.3, lie)) * some;
  steep.y -= 0.8 * edge;
  c *= (1.0 - 0.42 * under) * (1.0 + 0.12 * edge) * (1.0 - 0.45 * much * smoothstep(0.475, 0.4, small.r)) * (1.0 - 0.3 * much * smoothstep(0.51, 0.58, run.a));
  float green = smoothstep(0.5, 0.64, 0.5 * run.g + 0.5 * broad.r) * edge + 0.25 * much * smoothstep(0.56, 0.7, small.g);
  return mix(c, vec3(0.36, 0.42, 0.2) * (0.5 + dot(c, LUMA)), 0.7 * min(green, 1.0));
}
// Water of the colour c in the light l, as far in the sun as s: its waves, warped by the wear's noise, mirror the sky,
// the more the flatter one looks along it, and the sun. Those too small to see from here turn the mirror still, this
// way and that (rough: how much): so far off it shows the sky higher up, and a wide path towards a low sun.
// The wind ruffles it here and leaves it still there. What it mirrors: the picture made for that (view/mirror.js), where the
// water lies as high as that (uGlass: one over the picture's size; how high its level is over the eye; how large a way of
// 1 is, in heights; 0: none), smeared up and down by the waves too small to see, else the sky.
// A ditch between its banks (it sees less than the whole sky: vAo) lies still, and mirrors those too.
${CURVE}
uniform vec3 uFields[${PARCEL.SHARE.length}]; // the colours of the crops (land.js's FIELDS)
// 0..1 for a pair of whole numbers, as maths.js's hash2.
highp float pair(highp int a, highp int b) {
  highp uint h = uint(a) * 374761393u + uint(b) * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return float(h ^ (h >> 16)) / 4294967296.0;
}
// The parcel of farmland at a place, m (land.js's fieldAt): how its rows run (way: the cosine and the sine), its colour, and how far
// (x across it, y along it) from its middle, m, of half its size (all).
vec3 parcel(highp vec2 at, out highp vec2 way, out highp vec2 off, out highp vec2 all) {
  highp vec2 t = mat2(${f3(Math.cos(PARCEL.TURNED))}, ${f3(-Math.sin(PARCEL.TURNED))}, ${f3(Math.sin(PARCEL.TURNED))}, ${f3(Math.cos(PARCEL.TURNED))}) * at;
  highp ivec2 k = ivec2(floor(t / ${f3(PARCEL.TRACT)}));
  highp float a = pair(k.x, k.y) * 3.14159265;
  way = vec2(cos(a), sin(a));
  highp vec2 q = vec2(t.x * way.x + t.y * way.y, t.y * way.x - t.x * way.y);
  all = vec2(${f3(PARCEL.WIDE[0])} + ${f3(PARCEL.WIDE[1])} * pair(k.x + 911, k.y), ${f3(PARCEL.LONG[0])} + ${f3(PARCEL.LONG[1])} * pair(k.x, k.y + 577));
  highp int strip = int(floor(q.x / all.x));
  highp float along = q.y / all.y + pair(strip, k.x * 31 + k.y);
  off = (vec2(fract(q.x / all.x), fract(along)) - 0.5) * all;
  // A tract ends where its square does, whatever lies there: a field's side too.
  highp vec2 rim = (0.5 - abs(fract(t / ${f3(PARCEL.TRACT)}) - 0.5)) * ${f3(PARCEL.TRACT)};
  all = vec2(min(0.5 * all.x - abs(off.x), min(rim.x, rim.y)), 0.5 * all.y - abs(off.y));
  way = vec2(way.x * ${f3(Math.cos(PARCEL.TURNED))} - way.y * ${f3(Math.sin(PARCEL.TURNED))}, way.y * ${f3(Math.cos(PARCEL.TURNED))} + way.x * ${f3(Math.sin(PARCEL.TURNED))});
  highp float n = pair(strip * 7 + k.x * 131, int(floor(along)) * 13 + k.y * 197);
  vec3 c = ${PARCEL.SHARE.slice(0, -1).map((to, i) => `n < ${f3(to)} ? uFields[${i}] : `).join('')}uFields[${PARCEL.SHARE.length - 1}];
  return c * (0.93 + 0.14 * pair(strip, int(floor(along)) + 7 * k.x));
}
uniform highp sampler2DArray uRelief;
uniform highp vec4 uReliefAt[3]; // of the near ground's, the far ground's and the far view's: its corner, m, and one over its sides
uniform vec3 uRock[2];
uniform float uSnow; // m: the height it begins at; below 0: of the near ground; 0: this is of neither
uniform mediump sampler2DArray uLand; // what covers the far ground and the far view (relief.js)
uniform vec3 uWoods[2], uRoof; // the crowns of a wood, low and high up, and the roofs of the houses
uniform float uTrees; // m: further off no tree is drawn, and a wood is as its crowns are
// The mountains, of the colour c, from where the pictures of what they are made of end: their rock where they are steep, in bands
// as it was laid down; grass and wood in the gullies, thinner on the ribs between them; snow from its line up, first in the
// gullies, and never on a face too steep for it. n: the way it faces; s: how much of the sun reaches it; bare: how much of it
// is rock as the map has it, wood: how much of it a wood's floor, near by.
vec3 mountain(vec3 c, inout highp vec3 n, inout float s, float water, float away, float bare, float wood, highp vec3 ex, highp vec3 ey) {
  highp vec2 at = vW + uOrigin, a = (at - uReliefAt[0].xy) * uReliefAt[0].zw, b = (at - uReliefAt[1].xy) * uReliefAt[1].zw, e = min(b, 1.0 - b);
  bool close = uSnow < 0.0;
  float much = close ? smoothstep(${f3(PHOTO_FAR * 0.3)}, ${f3(PHOTO_FAR)}, away) : 1.0;
  if (much <= 0.0) return c;
  vec4 r = texture(uRelief, close ? vec3(a, 0.0) : vec3(b, 1.0));
  highp vec2 wider = (at - uReliefAt[2].xy) * uReliefAt[2].zw;
  float inner = smoothstep(0.0, 0.03, min(e.x, e.y));
  if (!close) r = mix(texture(uRelief, vec3(wider, 2.0)), r, inner);
  highp vec2 xy = r.xy * 2.0 - 1.0;
  s *= mix(1.0, r.a, close ? smoothstep(400.0, 1300.0, away) : 1.0);
  if (water > 0.5) return c;
  n = normalize(mix(n, vec3(xy, sqrt(max(1.0 - dot(xy, xy), 0.05))), much));
  highp float z = vZ / ${f3(EX)} + uBase, line = abs(uSnow), size = close ? 0.2 : 1.0;
  vec3 side = sides(n);
  highp vec3 p = vec3(at, z);
  ex.z /= ${f3(EX)};
  ey.z /= ${f3(EX)};
  vec4 wide = over(p, ex, ey, side, 3100.0 * size), fine = over(p.yxz, ex.yxz, ey.yxz, side.yxz, 610.0 * size);
  float steep = 1.0 - n.z, rough = 0.6 * wide.g + 0.4 * fine.g - 0.5, rib = 0.5 - r.b;
  // Its woods, with crowns to them, its meadows and its towns: each ends in tongues and clearings of its own.
  float crowns = 0.6 * texture(uWide, vec3(at / 330.0, 1.0)).g + 0.4 * texture(uWide, vec3(at.yx / 830.0, 0.0)).b, seen = sqrt(length(ex.xy) * length(ey.xy));
  wood *= smoothstep(0.75, 1.0, away / uTrees);
  if (!close) {
    highp vec2 off = (fine.rg - 0.5) * 0.006 + (wide.gb - 0.5) * 0.004;
    vec4 k = mix(texture(uLand, vec3(wider + 0.25 * off, 1.0)), texture(uLand, vec3(b + off, 0.0)), inner);
    float town = 1.0 - smoothstep(0.18, 0.34, k.a + 0.2 * (crowns - 0.5));
    wood = smoothstep(0.68, 0.8, k.a + 0.3 * (crowns - 0.5));
    c = k.rgb;
    if (town > 0.0) {
      highp vec2 h = at / 24.0, f = abs(fract(h) - 0.5);
      highp float own = pair(int(floor(h.x)), int(floor(h.y)));
      float house = step(own, 0.6) * step(max(f.x * 1.3, f.y), 0.32), whole = smoothstep(22.0, 7.0, seen);
      vec3 wall = vec3(0.86, 0.82, 0.74);
      c = mix(c, mix(mix(c, mix(wall, uRoof, 0.45), 0.5), mix(c, own < 0.24 ? wall : uRoof * (0.75 + own), house), whole), town);
    }
  }
  c = mix(c, mix(uWoods[0], uWoods[1], smoothstep(700.0, 1500.0, z + 500.0 * rough)) * (0.62 + 0.76 * crowns), wood);
  vec3 d = c * (1.0 + 0.5 * rough + 0.35 * rib);
  // Low down grass and scrub hold on to a slope that is bare rock up high.
  float rock = smoothstep(0.42, 0.58, steep + 0.25 * rib + 0.35 * rough + 0.17 * smoothstep(700.0, 2100.0, z));
  float bed = texture(uWide, vec3(at.x / (9000.0 * size) + 0.1 * wide.r, z / (260.0 * size) + 0.6 * wide.g, 0.0)).g;
  float thin = texture(uWide, vec3(at.y / (5000.0 * size), z / (70.0 * size) + 0.8 * wide.b, 0.0)).r;
  rock = max(rock * (1.0 - 0.85 * wood), bare);
  // The picture of the rock itself, larger the further off it is.
  if (rock > 0.0 && uRockAt >= 0.0) {
    float grow = close ? smoothstep(250.0, 900.0, away) : 1.0, tone = 0.0;
    if (grow < 1.0) tone += dot(stone(p, ex, ey, side, 23.0).rgb, LUMA) * (1.0 - grow);
    // Two of it, turned and not as wide, so that neither is seen to repeat.
    float large = close ? 110.0 : 700.0;
    if (grow > 0.0) tone += dot(stone(p, ex, ey, side, large).rgb + stone(-p.yxz, -ex.yxz, -ey.yxz, side.yxz, 0.62 * large).rgb, LUMA) * 0.5 * grow;
    bed *= pow(tone / max(dot(textureLod(uMats, vec3(0.5, 0.5, uRockAt), 16.0).rgb, LUMA), 0.02), 1.6);
  }
  d = mix(d, mix(uRock[0], uRock[1], smoothstep(0.35, 0.65, wide.b)) * (0.42 + 0.95 * bed + 0.3 * thin), rock);
  float lies = smoothstep(-150.0, 250.0, z - line + 700.0 * (r.b - 0.62) + 500.0 * rough), deep = smoothstep(300.0, 1100.0, z - line);
  d = mix(d, vec3(0.95), lies * (1.0 - smoothstep(mix(0.24, 0.42, deep), mix(0.4, 0.62, deep), steep + 0.2 * rough)));
  return mix(c, d, much);
}
// Concrete and steel (land.js's CONCRETE_MAT, STEEL_MAT) as the weather leaves them. Concrete: cast in lengths with a joint between them, or
// kerbstones, each of a tone of its own; mottled, with dirt that ran down its faces and moss where it stays damp. Steel: dull in patches,
// and rust here and there.
vec3 weathered(vec3 c, bool concrete, highp vec3 ex, highp vec3 ey, highp vec3 n) {
  highp vec3 p = vec3(vW, vZ + mod(uBase * ${f3(EX)}, ${f3(ORIGIN)})), f = cross(ex, ey);
  highp vec2 q = along(f.xy, 8.0);
  bool laid = vOwn.x > 0.2, up = abs(f.z) > 0.7 * length(f);
  highp float to = dot(p.xy, q), run = laid ? vOwn.y * ${f3(RUN)} : to, wide = fwidth(run);
  vec3 side = sides(n);
  vec4 big = over(p, ex, ey, side, 9.0), small = over(p.yzx, ex.yzx, ey.yzx, side.yzx, 1.7);
  // What ran down a face: stripes along it, drawn out down it.
  float ran = up ? 0.0 : textureGrad(uWide, vec3(to / 2.3, p.z / 19.0, 0.0), vec2(dot(ex.xy, q) / 2.3, ex.z / 19.0), vec2(dot(ey.xy, q) / 2.3, ey.z / 19.0)).b;
  if (concrete) {
    float len = laid && vOwn.x < 0.75 ? 1.0 : 4.0;
    highp float at = run / len;
    float gap = laid || !up ? (1.0 - smoothstep(0.007, 0.011 + wide, abs(fract(at + 0.5) - 0.5) * len)) * min(1.0, 0.02 / max(wide, 0.02)) : 0.0;
    c *= (0.94 + 0.12 * pair(int(floor(at)), 77)) * (1.0 + 0.5 * (big.g - 0.5) + 0.3 * (small.r - 0.5));
    c *= 1.0 - 0.28 * smoothstep(0.5, 0.7, ran);
    c = mix(c, c * vec3(0.66, 0.72, 0.5), 0.55 * smoothstep(0.55, 0.7, big.b + 0.25 * (small.g - 0.5)));
    return c * (1.0 - 0.6 * gap);
  }
  float rust = smoothstep(0.6, 0.72, 0.65 * big.r + 0.35 * small.g) + 0.5 * smoothstep(0.62, 0.78, ran);
  return mix(c * (1.0 + 0.24 * (small.b - 0.5) + 0.2 * (big.g - 0.5)), vec3(0.4, 0.24, 0.14) * (0.8 + 0.5 * small.r), 0.75 * min(rust, 1.0));
}
uniform sampler2D uMirror;
uniform highp vec4 uGlass;
vec3 mirrored(highp vec3 v, highp vec3 r, highp vec2 slope, float rough) {
  vec3 c = skyAt(r, 3.0);
  // How much higher it lies here than the mirror: far off, where the land is drawn coarsely, more of that is still the same water.
  highp float away = length(vP), off = vP.z + fall(vP.xy) - uGlass.z;
  float same = uGlass.w > 0.0 ? 1.0 - smoothstep(1.5, 3.0, abs(off) / (1.0 + away / 500.0)) : 0.0;
  if (same <= 0.0) return c;
  highp vec2 way = normalize(v.xy), tall = vec2(uGlass.x / uGlass.y, 1.0) * uGlass.w;
  highp float smear = min(1.6 * sqrt(rough), 0.11), up = 2.0 * (dot(slope, way) + max(off, 0.0) / away) + min(0.5 * rough / max(-v.z, 0.02), 0.03);
  highp vec2 at = gl_FragCoord.xy * uGlass.xy + tall * vec2(-2.0 * v.z * (way.x * slope.y - way.y * slope.x), -up);
  float lod = log2(max(1.0, 0.35 * smear * uGlass.w * float(textureSize(uMirror, 0).y)));
  vec3 all = vec3(0.0);
  for (int i = -2; i < 3; i++) all += textureLod(uMirror, at + vec2(0.0, float(i) * 0.5 * smear * tall.y), lod).rgb * (i == 0 ? 0.3 : abs(i) == 1 ? 0.23 : 0.12);
  return mix(c, all, same);
}
const highp vec4 WAVES[${WAVES.length}] = vec4[](${WAVES.map(w => `vec4(${w.map(f3)})`)});
vec3 waves(vec3 c, vec3 l, float s, highp vec2 dx, highp vec2 dy) {
  highp vec3 v = normalize(vP);
  highp vec2 t = vW / ${f3(ORIGIN)}, slope = vec2(0.0);
  vec4 warp = textureGrad(uWide, vec3(t * 7.0, 0.0), dx * ${f6(7 / ORIGIN)}, dy * ${f6(7 / ORIGIN)});
  float pixel = max(length(dx), length(dy)) / ${f3(ORIGIN)}, rough = 0.0004 + 0.004 * uRain, open = smoothstep(0.85, 1.0, vAo);
  vec4 gust = textureGrad(uWide, vec3(t.x - t.y, t.y + t.x, 0.0) + vec3(vec2(uTime * 0.0015), 0.0), dx * ${f6(1 / ORIGIN)}, dy * ${f6(1 / ORIGIN)});
  // Each wave comes and goes by itself, in a warp of its own, so that none runs on in rows.
  vec4 fine = textureGrad(uWide, vec3(vec2(t.x - 0.6 * t.y, t.y + 0.6 * t.x) * 25.0, 0.0), dx * ${f6(29 / ORIGIN)}, dy * ${f6(29 / ORIGIN)});
  vec3 own = 0.25 + 1.9 * smoothstep(0.3, 0.7, 0.5 * (warp.rgb + fine.gbr));
  // Harder as it blows harder, up to half as much again; a storm makes the waves below.
  float wind = mix(0.2, 1.2, smoothstep(0.4, 0.62, gust.g + 0.25 * (warp.r - 0.5))) * min(0.35 + 0.65 * length(uGale.xy), 1.5);
  for (int i = 0; i < ${WAVES.length}; i++) {
    highp vec4 w = WAVES[i];
    float seen = 1.0 - smoothstep(0.15, 0.5, max(abs(dot(dx, w.xy)), abs(dot(dy, w.xy))) / ${f3(ORIGIN)}), a = w.w * wind * own[i % 3] * (0.1 + 0.9 * open);
    slope += normalize(w.xy) * a * seen * cos(6.2831853 * fract(dot(t, w.xy) - uTime / 3600.0 * w.z + 3.0 * warp.g + (i < 2 ? 0.6 : 1.6) * fine.r));
    rough += 0.5 * a * a * (1.0 - seen * seen);
  }
  // In a storm the sea runs before the wind in long waves, steep ahead of their crests, which break; and foam lies on it in streaks along
  // the wind. Water inland, which lies less open, has little of it.
  float foam = 0.0;
  if (uGale.z > 0.0) {
    highp vec2 way = normalize(uGale.xy), at = vW + uOrigin, p = vec2(dot(at, way), dot(at, vec2(-way.y, way.x)));
    highp float w = max(length(dx), length(dy)), bend = 1.3 * (warp.b - 0.5) + 0.16 * sin(p.y * 0.09) + 0.1 * sin(p.y * 0.23 + 1.7);
    float sea = uGale.z * smoothstep(0.3, 1.0, open);
    vec2 crest = vec2(0.0);
    for (int i = 0; i < 2; i++) {
      highp float long_ = i == 0 ? 31.0 : 13.0, turn = i == 0 ? 0.13 : -0.31;
      highp float at1 = 6.2831853 * fract((p.x + turn * p.y) / long_ + bend * (i == 0 ? 1.0 : 1.9) - uTime * 1.25 / sqrt(long_));
      float seen = 1.0 - smoothstep(0.15, 0.5, w / long_), up = 0.5 + 0.5 * cos(at1 + 0.55 * sin(at1));
      slope -= (way + turn * vec2(-way.y, way.x)) * (i == 0 ? 0.24 : 0.15) * sea * seen * sin(at1 + 0.55 * sin(at1));
      rough += 0.01 * sea * (1.0 - seen);
      crest[i] = mix(0.35, up, seen);
    }
    float torn = textureGrad(uWide, vec3(p / vec2(11.0, 7.0), 0.0), dx / 9.0, dy / 9.0).g;
    float along = textureGrad(uWide, vec3(p.y / 5.0, p.x / 85.0, 0.0), dx / 20.0, dy / 20.0).b;
    foam = sea * max(smoothstep(0.8, 1.0, 0.62 * crest.x + 0.3 * crest.y + 0.9 * (torn - 0.42)),
      0.6 * uGale.z * smoothstep(0.53, 0.66, along + 0.12 * crest.x));
  }
  // Ripples on them, finer than those waves, near by: two nets of them that go through each other.
  float small = 1.0 - smoothstep(0.12, 0.7, sqrt(length(dx) * length(dy)));
  if (small > 0.0) {
    highp vec2 at = t * 181.0, go = uGale.xy * uTime * 0.13;
    vec2 a = textureGrad(uWide, vec3(at - go, 1.0), dx * ${f6(181 / ORIGIN)}, dy * ${f6(181 / ORIGIN)}).gb;
    vec2 b = textureGrad(uWide, vec3(at.yx * 1.37 + go.yx * 0.8, 1.0), dx * ${f6(248 / ORIGIN)}, dy * ${f6(248 / ORIGIN)}).bg;
    slope += (a + b - 1.08) * 0.4 * small * (0.35 + wind) * (0.2 + 0.8 * open);
  }
  // Where the sea or a lake runs up its shore the water breaks, white, now higher and now lower.
  float edge = vWet.z + 0.07 * sin(uTime * 0.9 + 9.0 * warp.g + 5.0 * fine.g) + 0.16 * (fine.b - 0.5);
  foam = max(foam, 0.75 * step(vWet.z, 0.999) * open * small * smoothstep(0.66, 0.56, edge) * smoothstep(0.35, 0.6, fine.r + 0.25 * warp.b));
  highp vec3 n = normalize(vec3(-slope, 1.0)), r = reflect(v, n), h = normalize(uToSun - v);
  // Where the wind ruffles it far off it is darker and bluer, in lanes; where it lies still it is as pale as the sky it shows.
  float lane = textureGrad(uWide, vec3(t.x, t.y * 3.0 - t.x, 1.0), dx * ${f6(3 / ORIGIN)}, dy * ${f6(3 / ORIGIN)}).a, lanes = smoothstep(0.35, 0.65, 0.55 * gust.g + 0.45 * lane);
  rough *= mix(0.45, 1.5, lanes);
  // What one sees of far waves is their near sides, which look up: so it is as blue as the sky higher up, not as pale as at the horizon.
  r = normalize(vec3(r.xy, abs(r.z) + 3.2 * rough / max(abs(v.z), 0.05)));
  float f = 0.02 + 0.98 * pow(1.0 - max(-dot(v, n), 0.02), 5.0) * (1.0 - min(25.0 * rough, 0.35)) * (0.55 + 0.45 * open);
  // How much steeper a wave has to stand here to show the sun.
  highp vec2 tilt = h.xy / max(h.z, 0.05) + slope;
  vec3 white = graded(vec3(0.88, 0.91, 0.92) * light(n, s, 1.0));
  return min(mix(mix(graded(c * l), mirrored(v, r, slope, rough), f), white, min(foam, 0.92))
    + (1.0 - foam) * uSun * uShine * s * min(0.007 / rough, 1.6) * exp(-dot(tilt, tilt) / (2.0 * rough)) * (0.15 + f), 1.0);
}
void main() {
  highp vec2 dx = dFdx(vW), dy = dFdy(vW);
  highp vec3 ex = vec3(dx, dFdx(vZ)), ey = vec3(dy, dFdy(vZ)), n = normalize(vN), lit = n;
  float away = length(vP);
  ${far ? 'const float near = 0.0, fine = 0.0;' : `float near = 1.0 - smoothstep(${f3(PHOTO_FAR / 2)}, ${f3(PHOTO_FAR)}, away);
  float fine = 1.0 - smoothstep(${f3(FINE_FAR / 2)}, ${f3(FINE_FAR)}, away);`}
  vec3 c = vCols[0] + vCols[1] + vCols[2];
  // How much of this pixel is water, and of what colour; how high its spot lies in the picture of what it is, and in the wear.
  float water = vWet.z, shore = 1.0, high = 0.5, low = 0.0, lawn = 0.0;
  vec3 deep = c;
  if (uPhotos > 0.0 && (vOf.x < ${N} || max(vOf.y, vOf.z) >= 0) && vOf.w < 0) {
    // The same material twice is one, of the colour between its corners'. Another has its own right up to where they meet:
    // what brings the brown of a wood to snow would make snow pink.
    vec3 w = vPart;
    highp mat3 of3 = vCols;
    if (vOf.y == vOf.x) { w.x += w.y; w.y = 0.0; of3[0] += of3[1]; }
    if (vOf.z == vOf.x) { w.x += w.z; w.z = 0.0; of3[0] += of3[2]; } else if (vOf.z == vOf.y) { w.y += w.z; w.z = 0.0; of3[1] += of3[2]; }
    for (int i = 0; i < 3; i++) of3[i] /= max(w[i], 1e-4);
    float k = near > 0.0 ? noise(vW / ${f3(CELL)}) : 0.0, all = 0.0;
    // A slope has them against it, its rows level, or they would be drawn out down it: from
    // above, at 45° or from the side (lean: 0, 1, 2), which is nearest, a little more or less by turns. What is laid in rows on a
    // road lies as the road runs. (across, up2): the ways a picture lies along.
    bool road = vOf.z == -2, rows = road && MADE[vOf.x].z < 0.0;
    float lean = near > 0.0 && !road ? floor(acos(clamp(n.z, -1.0, 1.0)) * ${f6(4 / Math.PI)} + 0.35 + 0.3 * k) : 0.0;
    bool face = lean > 0.0;
    highp vec2 on = vW, ax = dx, ay = dy;
    highp vec3 across = vec3(1.0, 0.0, 0.0), up2 = vec3(0.0, 1.0, 0.0);
    if (face) {
      highp float a = lean * ${f6(Math.PI / 4)};
      highp vec3 o = vec3(uOrigin, uBase * ${f3(EX)}), p = vec3(vW, vZ);
      across = vec3(along(n.xy, 8.0), 0.0);
      up2 = vec3(vec2(-across.y, across.x) * cos(a), sin(a));
      on = vec2(dot(p, across) + mod(dot(o, across), ${f3(ORIGIN)}), dot(p, up2) + mod(dot(o, up2), ${f3(ORIGIN)}));
      ax = vec2(dot(ex, across), dot(ex, up2));
      ay = vec2(dot(ey, across), dot(ey, up2));
      k = noise(on / ${f3(CELL)});
    } else if (rows) {
      on = vec2((vOwn.x - 0.5) * 16.0, vOwn.y * ${f3(ALONG)});
      ax = dFdx(on);
      ay = dFdy(on);
      highp vec2 g = vec2(ax.x * dy.y - ay.x * dx.y, ay.x * dx.x - ax.x * dy.x) * sign(dx.x * dy.y - dx.y * dy.x);
      across.xy = g / max(length(g), 1e-9);
      up2.xy = vec2(-across.y, across.x);
    }
    highp vec2 t = vW / ${f3(ORIGIN)};
    // Far off the wear goes over into one wider still, as there one sees so much of it.
    float gone = smoothstep(120.0, 500.0, away);
    vec4 worn = ${far ? 'vec4(0.5)' : 'mix(texture(uWide, vec3(dot(t, vec2(39.0, 8.0)), dot(t, vec2(-8.0, 39.0)), 0.0)), vec4(0.5), gone)'};
    vec4 wide = mix(texture(uWide, vec3(dot(t, vec2(5.0, 3.0)), dot(t, vec2(-3.0, 5.0)), 0.0)), texture(uWide, vec3(t.x + t.y, t.y - t.x, 0.0)), 0.75 * gone);
    // On a slope from the side, or it would be drawn out down it.
    float side = road ? 0.0 : smoothstep(0.92, 0.78, n.z);
    // And there tufts and scrub, seen from the front as no level ground is: without them it would be one smooth green from where its
    // picture is too fine to see.
    vec3 tufts = vec3(1.0);
    if (side > 0.0) {
      highp vec3 at = vec3(vW, vZ + mod(uBase * ${f3(EX)}, ${f3(ORIGIN)}));
      vec3 from = sides(n);
      wide = mix(wide, over(at, ex, ey, from, ${f3(ORIGIN / 4)}), side);
      vec4 a = over(at, ex, ey, from, ${f3(ORIGIN / 16)}), b = over(at.yxz, ex.yxz, ey.yxz, from.yxz, ${f3(ORIGIN / 64)});
      float tuft = 0.5 * a.g + 0.5 * b.r, scrub = smoothstep(0.52, 0.64, 0.45 * a.b + 0.55 * b.g);
      tufts = mix(tufts, (1.0 + 1.3 * (tuft - 0.5)) * mix(vec3(1.0), vec3(0.6, 0.72, 0.62), scrub), side);
    }
    // In patches of some metres the land is lusher and darker, or drier and thin.
    vec4 mid = near > 0.0 && !road ? texture(uWide, vec3(dot(t, vec2(17.0, 9.0)), dot(t, vec2(-9.0, 17.0)), 0.0)) : vec4(0.5);
    vec3 patchy = mix(vec3(1.0), mix(vec3(1.13, 1.04, 1.02), vec3(0.79, 0.87, 0.88), smoothstep(0.4, 0.62, 0.7 * mid.g + 0.3 * worn.b)), near);
    float old = smoothstep(0.36, 0.56, wide.g); // a road is cracked and mended here and there, not all along
    // Water ends at a shore, not in a mix with the land: where it is half of what is here, a little more or less by turns, and at the foot of a steep one.
    vec3 sea = vec3(equal(vOf.xyz, ivec3(${WATER_MAT - 1})));
    float half2 = dot(w, sea);
    if (half2 > 0.0 && half2 < 1.0) {
      float s = max(0.04, fwidth(half2) * 0.8), at = half2 + near * 0.28 * (noise(vW * 0.8) - 0.5) - 0.42 * smoothstep(0.015, 0.1, 1.0 - abs(normalize(cross(ex, ey)).z));
      water = smoothstep(0.5 - s, 0.5 + s, at);
      deep = vCols * sea / half2;
      w *= (1.0 - sea) / max(1.0 - half2, 1e-4);
      shore = 1.0 - 0.4 * smoothstep(0.2, 0.5, at); // the land dark where it is wet
    }
    // Farmland: the crop of its parcel, its rows along it, tracks of wheels between them, and grass round it.
    highp vec2 row = vec2(1.0, 0.0), off, rim;
    vec3 crop = vec3(0.0);
    float edge = 0.0, track = 0.0;
    if (any(equal(vOf.xyz, ivec3(${FIELD_AT})))) {
      crop = parcel(vW + uOrigin, row, off, rim);
      float px = max(length(dx), length(dy));
      edge = (1.0 - smoothstep(0.5, 1.1 + px, min(rim.x, rim.y) + 0.5 * noise(vW * 0.6) - 0.25)) * min(1.0, 1.6 / max(px, 0.01));
      highp float lane = abs(mod(off.x, 18.0) - 9.0);
      track = (1.0 - smoothstep(0.18, 0.3 + px, abs(lane - 0.9))) * (1.0 - smoothstep(0.3, 1.2, px));
    }
    vec3 g = vec3(0.0);
    vec2 slope = vec2(0.0);
    float blows = 0.0; // of what is here the wind goes over
    high = 0.0;
    low = 0.5 - 0.35 * worn.r - 0.65 * wide.g;
    float meet = road ? 0.0 : near, tongue = meet * (9.0 * (worn.b - 0.5) + 14.0 * (mix(mid.g, wide.g, side) - 0.5));
    for (int i = 0; i < 3; i++) if (w[i] > 0.0) {
      int m = vOf[i];
      vec3 own = of3[i];
      vec4 p = vec4(own, 0.5);
      vec2 steep = vec2(0.0);
      bool field = m == ${FIELD_AT};
      // Not where snow lies on it.
      if (field) own = mix(mix(mix(crop, crop * vec3(0.72, 0.7, 0.66), track), vec3(0.42, 0.47, 0.26), 0.75 * edge), own, smoothstep(0.7, 0.85, dot(own, LUMA)));
      if (vAt[i] >= 0.0) {
        highp mat2 lay = field && !face ? mat2(row.x, -row.y, row.y, row.x) : mat2(1.0);
        if (near > 0.0) p = photo(m, vAt[i], lay * on, k, lay * ax, lay * ay, fine, steep);
        steep = steep * lay;
        if (near < 1.0) p = mix(textureLod(uMats, vec3(0.5, 0.5, vAt[i]), 16.0), p, near);
        // What is lighter than the picture, as snow, hides it (kept): as many times lighter too, its own hues would be pink and
        // blue in the white.
        float s = dot(own, LUMA) / max(dot(PLAIN[m], LUMA), 0.02), kept = 1.0 / max(1.0, s * s);
        p.rgb = tint(p.rgb, toward(mix(PLAIN[m] * s, own, max(MADE[m].w, max(1.0 - kept, smoothstep(200.0, 500.0, away)))), PLAIN[m], s * kept));
        vec2 of = LAID[m].zw;
        float dry = (wide.b + 0.5 * worn.b - 0.75) * of.y;
        p.rgb *= (1.0 + of.x * (0.95 * old * (2.0 * worn.r - 1.0) + 0.5 * (2.0 * wide.g - 1.0))) * (1.0 + of.y * (0.7 * (2.0 * worn.g - 1.0) + 1.1 * (2.0 * wide.g - 1.0)))
          * (1.0 + dry * vec3(0.22, 0.02, -0.3)) * mix(vec3(1.0), patchy * tufts, MADE[m].y) * shore;
      }
      if (m == ${ROCK_AT} && face) p.rgb = ledges(p.rgb, vec3(vW, vZ + mod(uBase * ${f3(EX)}, ${f3(ORIGIN)})), ex, ey, steep, near * smoothstep(0.8, 0.6, abs(n.z)));
      // Where two meet, the higher of them; what is bare reaches into what is green in tongues, and that into it, so that they
      // meet in an edge, not in a smear as wide as a triangle.
      float at = pow(w[i], 1.0 + 3.0 * meet) * exp2(6.0 * near * (p.a - 0.5) + (MADE[m].y > 0.55 ? tongue : -tongue));
      g += at * p.rgb;
      // A crop, and what is green or heath, but not a wood's floor.
      blows += at * (field ? 1.0 : step(0.55, MADE[m].y) * MADE[m].y * MADE[m].w);
      slope += at * steep;
      high += at * p.a;
${map ? '      lawn += at * LAWN[m] * (field ? edge : 1.0) * smoothstep(0.75, 0.55, dot(own, LUMA));\n' : ''}      all += at;
    }
    all = max(all, 1e-6);
    c = g / all;
    blows = blows / all * (1.0 - water) * (1.0 - smoothstep(600.0, 1500.0, away));
${map ? '' : '    if (blows > 0.02 && !road) c *= gusty(vW, max(0.0, log2(max(length(dx), length(dy)) * 8.0)), blows);\n'}    high /= all;
${map ? '    lawn *= (0.4 + 0.6 * smoothstep(0.35, 0.65, 0.5 * mid.g + 0.5 * worn.b)) / all;\n' : ''}    slope /= all;
    highp vec3 to = slope.x * across + slope.y * up2;
    lit = normalize(n - to + n * dot(to, n));
    // Where the wheels of the cars go the tar is worn paler, and darker between them, where they drip; loose stuff they
    // press flat and bare.
    if (road && !rows) {
      float off = abs(vOwn.x - 0.5) * 16.0, a = (off - 0.82) / 0.34, b = (off - 2.3) / 0.36, on2 = exp(-a * a) + exp(-b * b), mid = (off - 1.56) / 0.3;
      c *= vOf.x == ${MATERIALS.findIndex(m => m.name === 'asphalt')} ? 1.0 + (0.09 * on2 - 0.07 * exp(-mid * mid)) * (0.4 + 1.2 * wide.b) : 0.92 + 0.16 * on2;
    }
  }
${map ? `  highp float up = floor(clamp(vP.z / ${f3(LAWN_DEEP)} + 0.5, 0.0, 1.0) * 65535.0);
  o = vec4(c, vOf.w < 0 ? lawn * (1.0 - water) * smoothstep(0.7, 0.88, n.z) : 0.0);
  oWay = vec4(floor(up / 256.0) / 255.0, mod(up, 256.0) / 255.0, n.xy * 0.5 + 0.5);
  return;
` : ''}  if (vAt.w >= 0.0) c = front(vOf.w, vAt.w, c, lit, ex, ey, fine);
${far ? '' : `  bool concrete = vOf.x == ${CONCRETE_MAT - 1};
  if (uPhotos > 0.0 && near > 0.0 && (concrete || vOf.x == ${STEEL_MAT - 1})) c = mix(c, weathered(c, concrete, ex, ey, n), near);
`}  float s = sunlit(n, 1.0) * shaded(vW + uOrigin);
  if (uSnow != 0.0 && vOf.z != -2 && vOf.w < 0 && (vOf.x == ${WATER_MAT - 1} || (vOf.x >= 0 && vOf.x < ${N} && MADE[vOf.x].z > 0.0))) {
    c = mountain(c, lit, s, water, away, dot(vPart, vec3(equal(vOf.xyz, ivec3(${ROCK_AT})))),
      dot(vPart, vec3(equal(vOf.xyz, ivec3(${WOOD_AT})))), ex, ey);
  }
  // Shallow at the shore, one sees the wet bottom through it, less and less.
  if (water > 0.0 && vWet.z < 1.0) deep = mix(deep, mix(c, vec3(dot(c, LUMA)), 0.4) * vec3(0.66, 0.74, 0.66), exp(-9.0 * max(vWet.z - 0.5, 0.0)));
  vec3 wave = water > 0.0 ? waves(deep, light(n, mix(s, 1.0, ${f3(1 - WATER_SHADOW)}), vAo), s, dx, dy) : vec3(0.0);
  // Wet by the rain, and drying first where it lies high.
  float damp = smoothstep(0.0, 0.1, uWet) * smoothstep(0.0, 0.35, uWet * 1.35 - 0.5 + 2.5 * low);
  c = graded(c * (1.0 - damp * vWet.x) * light(lit, s, vAo));
  if (damp * vWet.y > 0.0) {
    highp vec3 v = normalize(vP);
    // Water stands in the low spots of a level road, and mirrors what is over it; elsewhere it shows the sky blurred.
    float pool = smoothstep(0.0, 0.03, low + 0.2 * (0.5 - high) - 0.11 + 0.1 * uWet) * smoothstep(0.985, 0.998, n.z) * near, mirror = pow(1.0 - abs(v.z), 5.0);
    c = mix(c, skyAt(vec3(v.xy, -v.z), mix(4.0, 1.0, pool)), damp * mix(vWet.y * (0.05 + 0.65 * mirror), 0.05 + 0.9 * mirror, pool));
  }
  o = vec4(hazed(mix(c, wave, water), vFog, vP), vOf.x == ${PAINT_MAT - 1} ? paint(near) : 1.0);
}`;
export const LAWN_MAP_FS = groundFs(false, true).replace(SUNLIT, OPEN);
export const GROUND_FS = groundFs(false), FAR_FS = groundFs(true).replace(SUNLIT, OPEN);

// For the sun's maps (shadows.js), which keep only how far it sees: but its
// place no more of a corner. What is too thin for them (things.js's THIN)
// would be a row of dashes there, and throws none: as in life, where the
// shadow of a wire high up is too faint to see.
export const CAST_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 3) in uvec4 aMat;
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
void main() {
  gl_Position = aMat == uvec4(0, 255, 0, 3) ? vec4(2.0, 2.0, 2.0, 1.0) : uM * vec4(aPos.xy - uCam.xy, uBase + (aPos.z - uBase) * ${f3(EX)} - uCam.z, 1.0);
}`;
export const DEPTH_FS = `#version 300 es
precision mediump float;
void main() {}`;
