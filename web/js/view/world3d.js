// The world along a route in 3D: the ground, the road, houses
// and trees as triangles on the GPU (WebGL2), built once by a worker at the
// start (engine/scenery.js), or a long route's a piece at a time as the
// rider goes, and from then on only drawn, with the riders (rider3d.js), the
// signs and the sun's shadows (shadows.js); the names and the rain go over it
// on the drawn world's own canvas. While it
// builds, and where it cannot (no WebGL2, the GPU gone), the drawn world
// goes on: `ready` and `failed` say which, and `progress` how far it is.
//
// Cheap on purpose, for a phone on a trainer for an hour: a few dozen draws
// a frame, no light worked out per frame (it is in the colours), what is out
// of sight left out by the block, and nothing drawn at all while nothing moves.
// The season, the time of day and the weather (engine/sky.js) are in the
// colours too, and in a few numbers set once: the sky, the haze, how far
// one sees, the colour of the light.
import { BACK, EARTH, EX, Ground, KINDS, MATERIALS, ORIGIN, PLANTS, Pace, SHEETS, TREES, WATER_MAT, camera, drawnWith, firstTime, half, heldAt, hidden, lens, materialPicture,
  pathAt, placer, rays, room, sheetPicture, sight } from '../engine/scenery.js';
import { LUMA, graded, lightOf, shade, skyPicture } from '../engine/sky.js';
import { FRONTS, hex } from '../engine/things.js';
import { store } from '../store.js';
import { pieces, served } from '../worlds.js';
import { BONES_N, BUILT, DRESS, KIT, LOOKS, PARTS, RIDER_CORNER, lookOf, pose, riderModel } from './rider3d.js';
import { SHADED, Shadows } from './shadows.js';
import { PX, SURFACES, boardOf, surfaceOf } from './signs3d.js';
import { CORNER, NEAR_AT, PLANT_AT, SHEET, TREE_IN, TREE_PART, model } from './trees3d.js';
import { rain, tag } from './world.js';

// The routes of routes.json that have a world (web/worlds/<id>.bin).
const WORLDS = new Set(['alpe', 'ballon', 'mook', 'nijmegen', 'zeeland', 'zevenheuvelen', 'nk2026', 'cauberg', 'posbank', 'kwaremont', 'huy', 'ventoux',
  'arenberg', 'angliru', 'calobra', 'stelvio', 'strade', 'furka', 'lavaux', 'schauinsland', 'mosel', 'vrsic', 'bled', 'glockner', 'kitzhorn',
  'patios', 'chinesa', 'chapman', 'kigali', 'azami', 'japancup', 'willunga', 'crown', 'hawkhill', 'montroyal']);
// A route of one's own has the world the server baked for it, once it is
// there (worlds.js): 'gpx:' and its key.
export const worldOf = (id, route) => (WORLDS.has(id) ? id : id === 'gpx' ? served(route) : null);
// The pieces of a world, [{from, to, url}]: one of ours is one; of one the
// server still bakes, those not baked yet have no url.
const piecesOf = (id, route) => (id.startsWith('gpx:') ? pieces(id.slice(4), route)
  : [{ from: 0, to: Infinity, url: new URL(`../../worlds/${id}.bin`, import.meta.url).href }]);

// How sharp: pixels to a CSS pixel, at most the screen's own. Below 1 for a
// weak GPU; while frames are slow it goes coarser by itself (Pace).
export const SCALES = [0.5, 0.75, 1, 1.5, 2, 3];
const SHARP = 2; // unless chosen: the screen's own, up to this many
// How much is drawn (engine/things.js's DETAIL): 0 low, 1 normal, 2 high.
export const detail3d = () => { const d = store.get('detail3d'); return d === 0 || d === 2 ? d : 1; };
// Whether the pictures of what the world is made of (generate/textures.py's) are drawn: unless turned off.
export const textures3d = () => store.get('textures3d') !== false;
// CSS px a metre: a rider drawn larger than this (some 60 px tall) is drawn
// fine (rider3d.js), except at the low detail and while frames are slow.
const FINE = 35;
// m: groves nearer than FULL have their trees in full; none beyond FAR, they shrink away before.
const TREES_AT = [{ full: 150, far: 900 }, { full: 200, far: 1000 }, { full: 330, far: 1300 }];
const SUMMER = { season: 'summer', time: 'day', weather: 'clear', lat: 52 };

// The colour of the light.
const LIT = 'vec3 lit(vec3 c) { return c * uTint; }';
// A picture's colour p where the world's colour is w and the picture
// shows plain (docs/world3d.md, "Materials"): toward gives w's lightness
// over plain's, and what of w that leaves; tint, p times the one and the
// other added, what would come out lighter than white as light as white.
const TINT = `const vec3 LUMA = vec3(${LUMA});
vec4 toward(vec3 w, vec3 plain) { float s = dot(w, LUMA) / max(dot(plain, LUMA), 0.02); return vec4(w - s * plain, s); }
vec3 tint(vec3 p, vec4 t) { vec3 c = max(t.a * p + t.rgb, 0.0); return c / max(1.0, max(c.r, max(c.g, c.b))); }`;
// The grade (sky.js's graded, by g): of the world's own colours, lit,
// before the haze and what the wet road shows of the sky (graded); of the
// sky and the haze (lifted). uGrade: lightOf's grade.
export const GRADED = `uniform vec4 uGrade;
vec3 curve(vec3 c, vec3 g) {
  highp float y = clamp(dot(c, vec3(${LUMA})), 1e-4, 1.0 - 1e-4);
  highp float k = 1.0 / (1.0 + exp(-g.y) * pow((1.0 - y) / y, g.x)) / y;
  return clamp(k * mix(vec3(y), c, g.z), 0.0, 1.0);
}
vec3 graded(vec3 c) { return curve(c, uGrade.xyz); }
vec3 lifted(vec3 c) { return curve(c, vec3(1.0, uGrade.w, 1.0)); }`;
// The light on what faces n, for what turns: as sky.js's shade (uLight: its amb and norm).
const BRIGHT = `uniform vec3 uSunAt;
uniform vec2 uLight;
float bright(vec3 n) { return (uLight.x + (1.0 - uLight.x) * 1.25 * max(0.0, dot(n, uSunAt))) * uLight.y; }`;

// All that is not a tree or a rider. Each point's material (scenery.js's
// MATERIALS, in its colour's alpha) as a weight of each, for GROUND_FS;
// where on the ground, in m from uOrigin.
const MAT_N = Math.ceil(MATERIALS.length / 4) * 4;
// Each material's plain colour (PLAIN), and HUE: 0 for one `under`, whose
// corner is its plain colour as light as the corner's, else 1.
const PLAINS = `const vec3 PLAIN[${MAT_N}] = vec3[${MAT_N}](${Array.from({ length: MAT_N }, (_, i) =>
  `vec3(${(MATERIALS[i]?.plain || [255, 255, 255]).map(v => (v / 255).toFixed(3))})`).join(', ')});
const float HUE[${MAT_N}] = float[${MAT_N}](${Array.from({ length: MAT_N }, (_, i) => (MATERIALS[i]?.under ? '0.0' : '1.0')).join(', ')});`;
// How far into the haze a point p m from the eye is, as drawn (EX higher) before the earth's curve
// lowers it. The haze thins by e every HAZE_UP m higher than the eye, so over the way to p it is as
// thick as at the eye times the mean of that along the way: less looking up at a peak and more
// looking down into a valley than on the level. uFog: how far one sees on the level.
const HAZE_UP = 1500;
export const HAZE = `uniform highp float uFog;
float haze(highp vec3 p) {
  highp float u = p.z / ${EX.toFixed(3)}, k = abs(u) < 1.0 ? 1.0 : ${HAZE_UP.toFixed(1)} * (1.0 - exp(-u / ${HAZE_UP.toFixed(1)})) / u;
  return 1.0 - exp(-length(p) * k / uFog);
}`;

// How much lower the earth's curve draws what lies p m off, seen from
// above (EARTH); riders and signs are near, and take none.
const CURVE = `highp float fall(highp vec2 p) { return dot(p, p) / ${(2 * EARTH).toFixed(1)}; }`;

// How the haze hides a colour c as far into it as f (HAZE's haze): red,
// green and blue each as the air dims them (sky.js's lightOf, air).
const HAZED = `uniform vec3 uHaze;
uniform vec3 uAir;
vec3 hazed(vec3 c, float f) { return mix(c, uHaze, 1.0 - pow(vec3(max(1.0 - f, 1e-4)), uAir)); }`;

const MESH_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aCol;
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform float uLift;
uniform vec3 uTint;
uniform highp vec2 uOrigin;
out vec3 vCol; // lit, out of the haze
out float vFog; // how far into the haze
out highp vec2 vW;
out vec4 vMat[${MAT_N / 4}];
out vec3 vP; // for SHADED
out vec4 vTo; // toward: this corner's colour from its material's plain one
flat out int vFront; // what a house's face is made of, of things.js's FRONTS, or -1
flat out highp vec2 vAlong; // and which way it faces, seen from above, to a step and either way
out highp float vZ; // its height as drawn over the eye's ground (uBase)
out float vWater; // 1 on water
${HAZE}
${CURVE}
${LIT}
${TINT}
${PLAINS}
const int FRONT_AT[${FRONTS.length}] = int[](${FRONTS.map(f => f.at).join(', ')});
const int FRONT_TURNS[${FRONTS.length}] = int[](${FRONTS.map(f => f.turns).join(', ')});
void main() {
  vZ = (aPos.z - uBase) * ${EX.toFixed(3)};
  vec3 p = vec3(aPos.xy - uCam.xy, uBase + vZ - uCam.z);
  vFog = haze(p);
  p.z -= fall(p.xy);
  float d = length(p);
  p.z += uLift * (1.0 + d * 0.004);
  gl_Position = uM * vec4(p, 1.0);
  vP = p;
  vCol = lit(aCol.rgb);
  vW = aPos.xy - uOrigin;
  int m = int(aCol.a * 255.0 + 0.5) - 1;
  for (int i = 0; i < ${MAT_N / 4}; i++) vMat[i] = vec4(equal(ivec4(4 * i) + ivec4(0, 1, 2, 3), ivec4(m)));
  vFront = -1;
  for (int k = 0; k < ${FRONTS.length}; k++) if (m + 1 >= FRONT_AT[k]) vFront = k;
  float a = vFront < 0 ? 0.0 : float(m + 1 - FRONT_AT[max(vFront, 0)]) * ${Math.PI.toFixed(6)} / float(FRONT_TURNS[max(vFront, 0)]);
  vAlong = vec2(cos(a), sin(a));
  vWater = m + 1 == ${WATER_MAT} ? 1.0 : 0.0;
  vTo = m < 0 || m >= ${MAT_N} ? vec4(0.0, 0.0, 0.0, 1.0)
    : toward(lit(mix(PLAIN[m] * dot(aCol.rgb, LUMA) / max(dot(PLAIN[m], LUMA), 0.02), aCol.rgb, HUE[m])), PLAIN[m]);
}`;

const TREE_VS = `#version 300 es
${TREE_IN}
uniform mat4 uM;
uniform vec3 uCam;
uniform vec2 uEye; // where the camera is
uniform float uBase;
uniform float uFar;
uniform float uNear; // NEAR_AT
uniform vec3 uTint;
uniform mediump float uBare; // as TREE_FS has it
out vec3 vCol;
out float vFog;
out vec3 vP;
out vec3 vN;
out highp vec4 vLeaf;
out highp vec3 vBark;
${HAZE}
${CURVE}
${LIT}
${BRIGHT}
void main() {
  vec3 b = vec3(aAt.xy - uCam.xy, uBase + (aAt.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  vFog = haze(b);
  b.z -= fall(b.xy);
  float d = length(b), size = aAt.w * smoothstep(uFar, uFar * 0.7, d);
  // Each tree and plant from a distance of its own (by its turn) up to uNear: one by one, not along a line.
  float reach = uNear * (0.75 + 0.25 * fract(aLeaf.w * 0.477)), grow = uNear > 0.0 ? 1.0 - smoothstep(reach * 0.6, reach, distance(aAt.xy, uEye)) : 0.0;
${TREE_PART}
  vP = b + q * size;
  vN = n;
  vBark = q * size;
  gl_Position = size > 0.05 ? uM * vec4(vP, 1.0) : vec4(0.0, 0.0, -2.0, 1.0);
  // A bare crown's twigs (uBare 2, TREE_FS) of one light all over: no faces to be seen in the haze.
  col *= uBare > 1.5 ? 0.75 : bright(n) * tone;
  vCol = lit(col);
}`;

// How much of their pictures' light and dark the ground, the roads, the houses and the riders' skin and hair show:
// a hint of what they are made of, not a pattern laid over them.
const GRAIN = 0.45;
// A shadow on water (scenery.js's WATER_MAT), as a part of one on land: most
// of what water shows is the sky it mirrors.
const WATER_SHADOW = 0.35;

// A rider (rider3d.js), lit here for each pixel: dressed by its part, in the
// rider's colours (uPaint, by LOOKS), with the picture of what it is made of.
const RIDER_FS = `#version 300 es
precision mediump float;
in float vFog;
in highp vec3 vN;
in highp vec3 vOn;
in vec3 vOnN;
flat in int vPart;
uniform vec3 uPaint[${LOOKS.length}];
uniform mediump sampler2DArray uKit;
uniform float uKits;
uniform vec3 uTint;
${LIT}
${BRIGHT}
${HAZED}
out vec4 o;
${SHADED}
${GRADED}
${DRESS}
const float KIT_SIZE[${KIT.length}] = float[](${KIT.map(k => k.size.toFixed(3))});
// How much lighter or darker the picture of what a rider's part is made of
// is here than all over: laid on along each of the part's own three axes,
// each counting as much as the part faces along it.
float worn(int kit) {
  vec3 w = pow(abs(normalize(vOnN)), vec3(4.0));
  w /= w.x + w.y + w.z;
  highp vec3 p = vOn / KIT_SIZE[kit];
  float k = float(kit);
  vec3 c = w.x * texture(uKit, vec3(p.yz, k)).rgb + w.y * texture(uKit, vec3(p.xz, k)).rgb + w.z * texture(uKit, vec3(p.xy, k)).rgb;
  return dot(c, vec3(${LUMA})) / max(dot(textureLod(uKit, vec3(0.5, 0.5, k), 12.0).rgb, vec3(${LUMA})), 0.02);
}
void main() {
  int kit;
  int c = dress(vPart, vOn, normalize(vOnN), kit);
  vec3 n = normalize(vN), col = lit(min(uPaint[c] * bright(n), 1.0));
  if (uKits > 0.5 && kit < ${KIT.length}) col *= mix(1.0, worn(kit), ${GRAIN.toFixed(3)});
  o = vec4(hazed(graded(shaded(col, n, 1.0)), vFog), 1.0);
}`;

// The sky's picture the way d looks, at mip level lod, lifted (after
// GRADED); uSpan: how high it reaches (docs/world3d.md, "The sky").
const SKY_AT = `uniform sampler2D uSky;
uniform float uSpan;
uniform float uSun;
vec3 skyAt(highp vec3 d, float lod) {
  return lifted(textureLod(uSky, vec2(0.5 + (atan(d.x, d.y) - uSun) / 6.2831853, 1.0 - asin(d.z) / uSpan), lod).rgb);
}`;
// The light with the colours of its sky and haze as its grade lifts them,
// like the sky's picture (GRADED's lifted).
const lifted = L => {
  const up = c => graded([1, L.grade[3], 1], c);
  return { ...L, top: up(L.top), low: up(L.low), haze: up(L.haze) };
};

// The ground in its materials (docs/world3d.md, "Materials"): the photos
// of the two it has most of, each changed as its corners' colours are from
// its plain one (vTo, tint), sharing what the others have. Each photo
// twice, shifted by a noise fixed to the ground (Quilez, "Texture
// repetition", 3): the lighter of the two where both are as near, a stone
// over its joint. From PHOTO_FAR / 2 to PHOTO_FAR m off it goes over into
// its mean, its last mip. The noise's cells, CELL m, repeat over ORIGIN m,
// which uOrigin moves by, so vW stays small enough for its precision. A wet
// road (darker by the build) shows the sky, the more the flatter one looks
// along it.
const PHOTO_FAR = 300, CELL = 8;
const f3 = v => v.toFixed(3), f6 = v => v.toFixed(6);
const GROUND_FS = `#version 300 es
precision mediump float;
in vec3 vCol;
in float vFog;
in highp vec2 vW;
in vec4 vMat[${MAT_N / 4}];
in vec4 vTo;
flat in int vFront;
flat in highp vec2 vAlong;
in highp float vZ;
in float vWater;
uniform highp float uBase;
uniform mediump sampler2DArray uMats;
uniform float uPhotos; // 1 with the materials' photos
uniform mediump sampler2DArray uFronts;
uniform float uFronted; // 1 with the pictures of FRONTS
uniform highp vec2 uOrigin;
uniform float uWet;
${HAZED}
out vec4 o;
${SHADED}
${GRADED}
${SKY_AT}
${TINT}
const float SIZE[${MAT_N}] = float[${MAT_N}](${Array.from({ length: MAT_N }, (_, i) => f6(MATERIALS[i]?.size || 1)).join(', ')});
const float SHINE[${MAT_N}] = float[${MAT_N}](${Array.from({ length: MAT_N }, (_, i) => f3(MATERIALS[i]?.shine || 0)).join(', ')});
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
vec3 photo(int m, float k, vec2 dx, vec2 dy) {
  highp vec2 uv = vW / SIZE[m];
  float l = k * 8.0, i = floor(l);
  vec2 ga = dx / SIZE[m], gb = dy / SIZE[m];
  vec3 a = textureGrad(uMats, vec3(uv + sin(vec2(3.0, 7.0) * i), float(m)), ga, gb).rgb;
  vec3 b = textureGrad(uMats, vec3(uv + sin(vec2(3.0, 7.0) * (i + 1.0)), float(m)), ga, gb).rgb;
  return mix(a, b, smoothstep(-0.1, 0.1, 2.0 * fract(l) - 1.0 + dot(b - a, vec3(0.33))));
}
const float FRONT_SIZE[${FRONTS.length}] = float[](${FRONTS.map(f => f6(f.size)).join(', ')});
const bool FRONT_ROOF[${FRONTS.length}] = bool[](${FRONTS.map(f => !!f.roof).join(', ')});
// How much lighter or darker the picture of what a house's face is made of
// (vFront) is here than on the whole. Its rows lie level along the face, and
// it goes down the face: down a wall by the height, down a roof's slope by
// the way seen from above (so it is longer on a steep roof), its top always
// up. Of the world's place within a picture of uOrigin's and the eye's
// ground's, so no pixel loses precision. dx, dy: how vW and vZ change to the
// next pixel across and down.
float front(highp vec3 dx, highp vec3 dy) {
  int k = vFront;
  float s = FRONT_SIZE[k];
  highp vec3 n = cross(dx, dy), q = vec3(-vAlong.y, vAlong.x, 0.0), o = vec3(uOrigin, uBase * ${EX.toFixed(3)}), p = vec3(vW, vZ);
  // Down a roof is vAlong or the other way: where it falls.
  highp vec3 down = FRONT_ROOF[k] ? vec3(dot(vAlong, n.xy) * n.z < 0.0 ? -vAlong : vAlong, 0.0) : vec3(0.0, 0.0, -1.0);
  highp vec2 uv = vec2(dot(p, q) + mod(dot(o, q), s), dot(p, down) + mod(dot(o, down), s)) / s;
  vec3 c = textureGrad(uFronts, vec3(uv, float(k)), vec2(dot(dx, q), dot(dx, down)) / s, vec2(dot(dy, q), dot(dy, down)) / s).rgb;
  return dot(c, LUMA) / max(dot(textureLod(uFronts, vec3(0.5, 0.5, float(k)), 12.0).rgb, LUMA), 0.02);
}
vec3 look(int m, float k, vec2 dx, vec2 dy, float near) {
  vec3 p = textureLod(uMats, vec3(0.5, 0.5, float(m)), 16.0).rgb;
  if (near > 0.0) p = mix(p, photo(m, k, dx, dy), near * ${f3(GRAIN)});
  return tint(p, vTo);
}
void main() {
  vec2 dx = dFdx(vW), dy = dFdy(vW);
  highp vec3 ex = vec3(dFdx(vW), dFdx(vZ)), ey = vec3(dFdy(vW), dFdy(vZ));
  float w[${MAT_N}] = float[${MAT_N}](${Array.from({ length: MAT_N }, (_, i) => `vMat[${i >> 2}].${'xyzw'[i & 3]}`).join(', ')});
  int a = 0, b = 0;
  float wa = 0.0, wb = 0.0, shine = 0.0, all = 0.0;
  for (int i = 0; i < ${MAT_N}; i++) {
    shine += w[i] * SHINE[i];
    all += w[i];
    if (w[i] > wa) { b = a; wb = wa; a = i; wa = w[i]; } else if (w[i] > wb) { b = i; wb = w[i]; }
  }
  vec3 c = vCol;
  if (uPhotos > 0.0 && wa > 0.0) {
    float near = 1.0 - smoothstep(${f3(PHOTO_FAR / 2)}, ${f3(PHOTO_FAR)}, length(vP)), k = near > 0.0 ? noise(vW / ${f3(CELL)}) : 0.0;
    vec3 g = wa * look(a, k, dx, dy, near);
    if (wb > 0.0) g += wb * look(b, k, dx, dy, near);
    c = (1.0 - all) * c + all / (wa + wb) * g;
  }
  if (uFronted > 0.0 && vFront >= 0) c *= mix(1.0, front(ex, ey), ${f3(GRAIN)});
  vec3 s = shaded(c);
  c = graded(mix(s, mix(c, s, ${f3(WATER_SHADOW)}), vWater));
  if (uWet * shine > 0.0) {
    highp vec3 v = normalize(vP);
    vec3 sky = uSpan > 0.0 ? skyAt(vec3(v.xy, -v.z), 4.0) : uHaze;
    c = mix(c, sky, uWet * shine * (0.04 + 0.5 * pow(1.0 - abs(v.z), 5.0)));
  }
  o = vec4(hazed(c, vFog), 1.0);
}`;

// A bare tree's crown, in winter, is a haze of twigs that what lies behind
// shows through: drawn last, over the sky, a little of its colour over what
// is there (TWIGS), as often as the crown's faces lie over each other, so
// thicker where its lumps meet. Not a pattern of the screen's pixels, which
// lines up from crown to crown, the more so at a lower sharpness. uBare: 0
// the whole tree; 1 but that haze; 2 only it.
// Each in the colours of its picture (SHEETS, tint), once they have come
// (uSheets): a card's (vLeaf) what its picture leaves open is open, alpha
// saying how much of the pixel a leaf covers, the more of it kept the
// smaller it is; bark round the trunk, twice, BARK m high. A lump keeps its
// tree's colour, which is the picture's plain one as the tree has it.
const TWIGS = 0.35, BARK = 1.2;
const TREE_FS = `#version 300 es
precision mediump float;
in vec3 vCol;
in float vFog;
in vec3 vN;
in highp vec4 vLeaf;
in highp vec3 vBark;
uniform float uBare;
uniform mediump sampler2DArray uLeaves;
uniform float uSheets;
${HAZED}
out vec4 o;
${SHADED}
${SHEET}
${TINT}
${GRADED}
float chroma(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
void main() {
  bool crown = abs(vLeaf.z) < 0.5;
  if (uBare > 0.5 && crown == (uBare < 1.5)) discard;
  vec3 c = vCol;
  vec3 plain = SHEET[int(vLeaf.w + 0.5)];
  vec4 to = toward(vCol, plain);
  float a = 1.0;
  if (vLeaf.z > 0.5) {
    vec4 t = texture(uLeaves, vLeaf.xyw);
    highp vec2 at = vLeaf.xy * vec2(textureSize(uLeaves, 0).xy), x = dFdx(at), y = dFdy(at);
    a = t.a * (1.0 + 0.25 * max(0.0, 0.5 * log2(max(dot(x, x), dot(y, y)))));
    a = clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0);
    // A card seen from its side is but a spike: it goes.
    a *= smoothstep(0.08, 0.3, abs(dot(normalize(cross(dFdx(vP), dFdy(vP))), normalize(vP))));
    if (a < 0.1) discard;
    // The season's colour on what has colour, a leaf's or a blade's, not on its grey twigs.
    c = tint(t.rgb, vec4(to.rgb * clamp(chroma(t.rgb) / max(chroma(plain), 0.05), 0.0, 1.0), to.a));
  } else if (uSheets > 0.0 && !crown) {
    // Round the trunk from either side, so its seam has no jump in the mips.
    highp float u = atan(vBark.y, vBark.x) / 3.1415927, v = atan(-vBark.y, -vBark.x) / 3.1415927;
    highp float h = vBark.z / ${BARK.toFixed(2)};
    highp vec2 dx = vec2(dFdx(u), dFdx(h)), dy = vec2(dFdy(u), dFdy(h)), dv = vec2(dFdx(v), dFdy(v));
    if (abs(dx.x) + abs(dy.x) > 0.5) { dx.x = dv.x; dy.x = dv.y; }
    c = tint(textureGrad(uLeaves, vec3(u, h, vLeaf.w), dx, dy).rgb, to);
  }
  c = hazed(graded(uBare > 1.5 ? c : shaded(c, normalize(vN), vLeaf.z < -0.5 ? 1.0 : 4.0)), vFog);
  o = vec4(c, uBare > 1.5 ? ${TWIGS.toFixed(2)} : a);
}`;

// For the sun's maps (shadows.js), which keep only how far it sees: of a
// bare tree the boughs.
const UNSHADED = 'in highp vec3 vP;\nvec3 shaded(vec3 c) { return c; }\nvec3 shaded(vec3 c, vec3 n, float k) { return c; }'; // for SHADED where there are no shadows
const DEPTH_FS = `#version 300 es
precision mediump float;
void main() {}`;
const TREE_DEPTH_FS = `#version 300 es
precision mediump float;
in highp vec4 vLeaf;
uniform float uBare;
uniform mediump sampler2DArray uLeaves;
void main() { if ((uBare > 0.5 && abs(vLeaf.z) < 0.5) || (vLeaf.z > 0.5 && texture(uLeaves, vLeaf.xyw).a < 0.5)) discard; }`;

// A rider (rider3d.js): its bones from uAt, the road under the bike, as
// thick as it is built (uGirth); its glasses only if it wears them.
const RIDER_VS = `#version 300 es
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
const float BUILT[${BONES_N}] = float[](${BUILT.map(b => (b ? '1.0' : '0.0'))});
${HAZE}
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
  gl_Position = vPart == ${PARTS.findIndex(p => p.name === 'lens')} && uGlasses < 0.5 ? vec4(0.0, 0.0, -2.0, 1.0) : uM * vec4(p, 1.0);
}`;

// A dim patch on the road under a rider, under any sky; and a sign, a
// picture on a board that stands as it is turned (uSide), with its back of one colour.
const BOARD_VS = `#version 300 es
layout(location = 0) in vec2 aXY; // -0.5..0.5 across, 0..1 up
uniform mat4 uM;
uniform vec3 uAt;
uniform vec3 uSide;
uniform vec3 uUp;
out vec2 vXY;
out float vFog;
${HAZE}
void main() {
  vec3 p = uAt + uSide * aXY.x + uUp * aXY.y;
  gl_Position = uM * vec4(p, 1.0);
  vXY = aXY;
  vFog = haze(p);
}`;
const PATCH_FS = `#version 300 es
precision mediump float;
in vec2 vXY;
out vec4 o;
void main() { o = vec4(0.0, 0.0, 0.0, 0.35 * smoothstep(0.5, 0.1, length(vXY - vec2(0.0, 0.5)))); }`;
const SIGN_FS = `#version 300 es
precision mediump float;
in vec2 vXY;
in float vFog;
uniform sampler2D uPicture;
${HAZED}
uniform vec3 uTint;
uniform vec2 uLit; // the light on its face, and on its back
uniform vec3 uBack; // the colour of its back
out vec4 o;
${GRADED}
void main() {
  vec4 c = texture(uPicture, vec2(vXY.x + 0.5, 1.0 - vXY.y));
  if (c.a < 0.02) discard;
  vec3 seen = gl_FrontFacing ? c.rgb / c.a * uLit.x : uBack * uLit.y;
  o = vec4(hazed(graded(seen * uTint), vFog), c.a);
}`;

// The sky: one triangle over the whole screen, behind all else, drawn last
// so only what nothing covers is coloured. Its colours from the horizon up,
// and over them its picture all the way round (docs/world3d.md, "The sky"):
// by the way each pixel looks (uRay: lens's rays), its sun towards the sun
// (uSun), up to the top of the picture (uSpan: how high that is, 0 without
// one). Below the horizon the haze.
const SKY_VS = `#version 300 es
layout(location = 0) in vec2 aXY;
uniform mat3 uRay;
out float vY;
out vec3 vWay;
void main() { gl_Position = vec4(aXY, 1.0, 1.0); vY = aXY.y; vWay = uRay * vec3(aXY, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float;
in float vY;
in vec3 vWay;
uniform float uHorizon;
uniform vec3 uTop;
uniform vec3 uLow;
uniform vec3 uHaze;
${GRADED}
${SKY_AT}
out vec4 o;
void main() {
  float t = clamp((vY - uHorizon) / max(0.05, 1.0 - uHorizon), 0.0, 1.0);
  vec3 c = mix(uLow, uTop, sqrt(t));
  if (uSpan > 0.0) {
    vec3 d = normalize(vWay);
    c = mix(skyAt(d, 0.0), c, smoothstep(0.75, 1.0, asin(d.z) / uSpan));
  }
  o = vec4(vY < uHorizon ? uHaze : c, 1.0);
}`;

export class World3D {
  // overlay: the drawn World, whose canvas the names go on. id: worldOf's.
  // sky: the season, time and weather (engine/sky.js's skyOf); none: a
  // summer's day. lines: those across the road (engine/lines.js). Nothing is
  // built until go(d) says where the rider is.
  constructor(overlay, id, route, sky = null, lines = []) {
    this.ov = overlay;
    this.route = route;
    this.lines = lines;
    this.sky = sky || { ...SUMMER, lat: route?.lat?.[0] ?? 52 };
    this.L = lightOf(this.sky);
    this.time = 0;
    this.ready = false;
    this.failed = '';
    this.cam = null;
    this.pedal = new Map();
    this.drawn = '';
    this.went = 0; // when the last picture was drawn, while it moves
    this.pace = null;
    this.frame = { tris: 0, draws: 0, gpu: null, drew: false };
    this.built = null;
    // Its pieces, [{from, to, url}] in m along the route (one of ours is one
    // piece), and those built, by number, each its meshes on the GPU: those
    // under the rider, the next and the one before at most (engine/scenery.js's
    // heldAt), so a long route's world takes no more memory than four pieces.
    // One is built at a time (job: {i, worker}); at: the piece under the
    // rider, whose world is drawn there. Of a world the server still bakes
    // they come as it bakes them; waiting: one under the rider is not baked
    // yet. first: of a world in pieces, where the route first came by each
    // of its points (firstTime).
    this.id = id;
    this.pieces = piecesOf(id, route);
    this.first = null;
    this.waiting = !this.pieces[0]?.url;
    this.parts = new Map();
    this.job = null;
    this.at = -1;
    this.shared = []; // the buffers all pieces draw with: the trees' models, the sky
    this.detail = detail3d();
    this.textures = textures3d();
    this.looks = new Map();
    // How far the build is: its stage, and how far of all as it began (at)
    // and once it is done (to), 0..1; since when (t).
    this.progress = { stage: 'fetch', at: 0, to: 0.22, t: performance.now() };
    this.c = document.createElement('canvas');
    this.c.className = 'world3d';
    this.c.setAttribute('aria-hidden', 'true');
    this.c.hidden = true;
    overlay.c.before(this.c);
    const gl = (this.gl = this.c.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false }));
    if (!gl) { this.failed = 'webgl2'; return; }
    if (!this.pieces.length) this.failed = 'no world';
    this.c.addEventListener('webglcontextlost', () => { this.failed = 'lost'; this.ready = false; });
  }

  // Where the rider is, d m along as ridden (route.js's place): the pieces
  // heldAt says are built, those under the rider first, then the next one
  // ahead, then the one behind, if it is not there (a loop's start, a
  // jump): its far ground lies under theirs. The rest is let go. A piece not
  // baked yet waits. Ready while those under the rider are built. Each
  // frame, built or not.
  go(d) {
    if (this.failed || !this.gl) return;
    const more = this.id.startsWith('gpx:') && piecesOf(this.id, this.route);
    if (more?.length) this.pieces = more;
    if (this.pieces.length > 1) this.first ||= firstTime(this.route);
    const { at, own, want } = heldAt(this.pieces, this.route, d, this.first);
    for (const k of [...this.parts.keys()]) if (!want.includes(k)) this.#drop(k);
    if (this.job && !want.includes(this.job.i)) { this.job.worker.terminate(); this.job = null; }
    const next = want.find(k => !this.parts.has(k) && this.pieces[k].url);
    if (!this.job && next !== undefined) this.#build(next);
    this.at = at;
    this.waiting = !this.pieces[at].url || !this.pieces[own].url;
    this.ready = this.parts.has(at) && this.parts.has(own);
    this.c.hidden = !this.ready;
  }

  #build(k) {
    const p = this.pieces[k], worker = new Worker(new URL('./scenery-worker.js', import.meta.url), { type: 'module' });
    const job = (this.job = { i: k, worker });
    this.progress = { stage: 'fetch', at: 0, to: 0.22, t: performance.now() };
    worker.onmessage = e => {
      if (this.job !== job) return;
      if (e.data.progress) { this.progress = { ...e.data.progress, t: performance.now() }; return; }
      worker.terminate();
      this.job = null;
      this.#take(k, e.data);
    };
    worker.onerror = e => { if (this.job === job) this.failed = e.message || 'worker'; };
    // A piece of many draws its own stretch (engine/scenery.js's nearestD), its far ground under the
    // near ground of those drawn with it (drawnWith).
    const many = this.pieces.length > 1, held = many && drawnWith(this.pieces, this.route, k, this.first).map(j => [this.pieces[j].from, this.pieces[j].to]);
    const { route, detail, sky, lines } = this;
    worker.postMessage({ url: p.url, route, detail, sky, lines, span: many ? [p.from, p.to] : undefined, held: many ? held : undefined });
  }

  // The sharpness chosen, and the one drawn: that, or coarser while the
  // frames are slow.
  get chosen() {
    const most = Math.max(1, devicePixelRatio || 1);
    return Math.min(most, store.get('scale3d') || SHARP);
  }

  get scale() {
    const c = this.chosen;
    if (this.pace?.top !== c) this.pace = new Pace([...SCALES.filter(s => s < c), c]);
    return this.pace.scale;
  }

  get coarser() { return this.scale < this.chosen; }

  // Too slow for a sharpness of 1: then without shadows and loose leaves too.
  get plain() { return this.scale < 1 && this.coarser; }

  // The next sharpness, round: the meter's tap.
  sharper() {
    const most = Math.max(1, devicePixelRatio || 1);
    const steps = [...new Set([...SCALES.filter(s => s < most), most])];
    const now = steps.findIndex(s => s >= this.chosen - 0.01);
    store.set('scale3d', steps[(now + 1) % steps.length]);
    this.drawn = '';
  }

  close() {
    this.job?.worker.terminate();
    this.job = null;
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      for (const k of [...this.parts.keys()]) this.#drop(k);
      for (const b of this.shared) gl.deleteBuffer(b);
      if (this.skyMap) gl.deleteTexture(this.skyMap);
      if (this.photoMap) gl.deleteTexture(this.photoMap);
      if (this.sheetMap) gl.deleteTexture(this.sheetMap);
      if (this.kitMap) gl.deleteTexture(this.kitMap);
      if (this.frontMap) gl.deleteTexture(this.frontMap);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this.parts.clear();
    this.surfaces = null;
    this.c.remove();
    this.ready = false;
  }

  #take(k, m) {
    if (m.error) { this.failed = m.error; return; }
    if (this.failed) return;
    try {
      this.parts.set(k, this.#upload(m));
    } catch (e) {
      this.failed = String(e?.message || e);
      return;
    }
    // All pieces in one frame: the route's first point (docs/world3d.md, "A world in pieces").
    if (!this.place) {
      this.place = placer(this.route, m.lat0, m.lon0);
      Object.assign(this, { path: { lane: m.lane, leeway: m.leeway }, fog: m.fog, land: m.land, by: m.by, bare: new Set(m.bare) });
    }
    this.built = m.stats;
  }

  // A piece let go: its meshes off the GPU.
  #drop(k) {
    const p = this.parts.get(k), gl = this.gl;
    this.parts.delete(k);
    if (!p || gl.isContextLost()) return;
    for (const b of p.buffers) gl.deleteBuffer(b);
    for (const v of p.vaos) gl.deleteVertexArray(v);
    for (const g of p.signs) if (g.map) gl.deleteTexture(g.map);
  }

  #program(vs, fs) {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }

  // What every piece draws with, once: the programs, the sky, each kind of
  // tree's models (in full, and plain), as the light and the season have them.
  #setup(m) {
    const gl = this.gl;
    const buffer = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); this.shared.push(b); return b; };
    // Shadows where the sun is seen, and not at the lowest detail.
    if (this.detail > 0 && this.L.clouds.grey < 0.5) this.shadows = new Shadows(gl, this.L.sun);
    const seen = fs => (this.shadows ? fs : fs.replace(SHADED, UNSHADED));
    this.mesh = this.#program(MESH_VS, seen(GROUND_FS));
    this.tree = this.#program(TREE_VS, seen(TREE_FS));
    this.rider = this.#program(RIDER_VS, seen(RIDER_FS));
    if (this.shadows) this.casts = { mesh: this.#program(MESH_VS, DEPTH_FS), tree: this.#program(TREE_VS, TREE_DEPTH_FS), rider: this.#program(RIDER_VS, DEPTH_FS) };
    this.patch = this.#program(BOARD_VS, PATCH_FS);
    this.sign = this.#program(BOARD_VS, SIGN_FS);
    this.skyP = this.#program(SKY_VS, SKY_FS);
    const vao = (data, ...sizes) => {
      const v = gl.createVertexArray(), all = sizes.reduce((a, b) => a + b, 0);
      gl.bindVertexArray(v);
      buffer(data);
      let at = 0;
      sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, all * 4, at * 4); at += n; });
      return Object.assign(v, { n: data.length / all });
    };
    // A man and a woman, each coarse and, but at the low detail, fine.
    this.riderVaos = [false, true].map(woman => [false, ...(this.detail ? [true] : [])].map(fine => vao(riderModel(woman, fine), 3, 3, RIDER_CORNER - 6)));
    this.boardVao = vao(new Float32Array([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 0, 0.5, 1, -0.5, 1]), 2);
    this.skyVao = vao(new Float32Array([-1, -1, 3, -1, -1, 3]), 2);
    // The pictures made beforehand, as they come (make views waits for them).
    this.pictures = Promise.all([this.#sky(), this.#sheets(), ...(this.textures ? [this.#photos(), this.#kit(), this.#fronts(), this.#surfaces()] : [])]);
    // Of each kind of tree its models (in full, and plain), and the leaves of those near (#leafy); of each plant its cards.
    const bare = new Set(m.bare);
    this.models = {};
    this.leaf = {};
    for (const kind of [...TREES, ...PLANTS]) {
      const [full, plain] = [false, true].map(far => model(kind, far, this.detail, bare.has(kind)));
      if (TREES.includes(kind)) this.models[kind] = [full, plain].map(({ core }) => ({ shape: buffer(core), n: core.length / CORNER }));
      if (!full.cards.length) continue;
      const shape = buffer(full.cards), inst = buffer(new Float32Array(8)), v = gl.createVertexArray();
      gl.bindVertexArray(v);
      this.#tree(shape, inst);
      this.leaf[kind] = { vao: v, inst, n: full.cards.length / CORNER, trees: 0, near: (PLANTS.includes(kind) ? PLANT_AT : NEAR_AT)[this.detail] };
    }
    gl.bindVertexArray(null);
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.queries = [];
  }

  // What a tree's vertex array reads: its model's corners (trees3d.js's TREE_IN), and the trees.
  #tree(shape, inst) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, shape);
    [0, 1, 4].forEach((a, i) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, CORNER * 4, i * 16); });
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (const a of [2, 3]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, (a - 2) * 16); gl.vertexAttribDivisor(a, 1); }
  }

  // The picture of the sky, on texture 3 once it has come; till then only
  // its colours; with mipmaps for the sky on a wet road, blurred.
  async #sky() {
    const gl = this.gl;
    const r = await fetch(skyPicture(this.sky)).catch(() => null);
    const img = r?.ok ? await createImageBitmap(await r.blob()).catch(() => null) : null;
    if (!img || gl.isContextLost()) return;
    this.skyMap = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.skyMap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D); // for the sky on a wet road, blurred
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    // As many pixels a degree up as round: it reaches this high (radians).
    this.skySpan = (2 * Math.PI * img.height) / img.width;
    img.close();
    this.drawn = null;
  }

  // Pictures of one size, each a layer of a 2D array with its mipmaps on
  // texture unit `unit`: all or none, also without room for them on the GPU.
  async #layers(urls, unit) {
    const gl = this.gl;
    const imgs = await Promise.all(urls.map(u => fetch(u).then(r => (r.ok ? r.blob() : null))
      .then(b => b && createImageBitmap(b, { premultiplyAlpha: 'none' })).catch(() => null)));
    const n = imgs[0]?.width;
    if (gl.isContextLost() || imgs.some(i => !i || i.width !== n || i.height !== n)) { imgs.forEach(i => i?.close()); return null; }
    const map = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, map);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(n)) + 1, gl.RGBA8, n, n, imgs.length);
    if (gl.getError() !== gl.NO_ERROR) { imgs.forEach(i => i.close()); gl.deleteTexture(map); gl.activeTexture(gl.TEXTURE0); return null; }
    imgs.forEach((img, i) => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, n, n, 1, gl.RGBA, gl.UNSIGNED_BYTE, img); img.close(); });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    this.#sharp(gl.TEXTURE_2D_ARRAY);
    gl.activeTexture(gl.TEXTURE0);
    this.drawn = null;
    return map;
  }

  // The materials' photos (docs/world3d.md, "Materials"), on unit 4.
  async #photos() {
    this.photoMap = await this.#layers(MATERIALS.map(materialPicture), 4);
  }

  // What the riders are made of (rider3d.js's KIT), on unit 5.
  async #kit() {
    this.kitMap = await this.#layers(KIT.map(materialPicture), 5);
  }

  // What the houses' walls and roofs are made of (things.js's FRONTS), on unit 6.
  async #fronts() {
    this.frontMap = await this.#layers(FRONTS.map(materialPicture), 6);
  }

  // What the signs are made of (signs3d.js's SURFACES), for their pictures;
  // those already drawn are drawn again with them.
  async #surfaces() {
    const got = await Promise.all(SURFACES.map(s => fetch(materialPicture(s)).then(r => (r.ok ? r.blob() : null)).then(b => b && surfaceOf(b, s))
      .catch(() => null)));
    if (this.gl.isContextLost()) return;
    this.surfaces = Object.fromEntries(SURFACES.map((s, i) => [s.name, got[i]]).filter(([, i]) => i));
    for (const p of this.parts.values()) for (const g of p.signs) if (g.map) { this.gl.deleteTexture(g.map); g.map = null; }
    this.drawn = null;
  }

  // The pictures of the trees and the plants (SHEETS), on unit 2; without
  // them no leaves near, nor plants.
  async #sheets() {
    this.sheetMap = await this.#layers(SHEETS.map(sheetPicture), 2);
    this.leafAt = null;
    // The shadows of the crowns again, now with their leaves.
    this.shadows?.layers.forEach(l => { l.key = null; });
  }

  // The trees near enough for leaves, and the plants near enough to be
  // drawn, by kind, onto the GPU: again each STEP m the camera goes, or when
  // a piece comes or goes.
  #leafy() {
    const { gl, cam } = this, STEP = 8, key = [...this.parts.keys()].join(), was = this.leafAt;
    if (this.plain || !this.sheetMap || (was?.key === key && Math.hypot(cam.x - was.x, cam.y - was.y) < STEP)) return;
    this.leafAt = { key, x: cam.x, y: cam.y };
    for (const [kind, l] of Object.entries(this.leaf)) {
      const out = [], { near } = l;
      if (!near) { l.trees = 0; continue; }
      for (const { runs, groves: g, all } of this.parts.values()) for (let i = 0; i < runs[kind].length; i += 3) {
        const [b, first, n] = [runs[kind][i] * 6, runs[kind][i + 1], runs[kind][i + 2]], a = all[kind];
        if (Math.hypot(Math.max(0, g[b] - cam.x, cam.x - g[b + 3]), Math.max(0, g[b + 1] - cam.y, cam.y - g[b + 4])) > near + STEP) continue;
        for (let o = first * 8; o < (first + n) * 8; o += 8) if (Math.hypot(a[o] - cam.x, a[o + 1] - cam.y) < near + STEP) out.push(...a.subarray(o, o + 8));
      }
      l.trees = out.length / 8;
      gl.bindBuffer(gl.ARRAY_BUFFER, l.inst);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW);
    }
  }

  // A piece's meshes onto the GPU: {vao, buffers, vaos, runs, boxes, ...}.
  #upload(m) {
    const gl = this.gl;
    if (!this.mesh) this.#setup(m);
    const buffers = [], vaos = [];
    const buffer = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); buffers.push(b); return b; };
    const array = () => { const v = gl.createVertexArray(); vaos.push(v); gl.bindVertexArray(v); return v; };
    // The ground, the road, the houses: all in one.
    const vao = array();
    buffer(gl.ARRAY_BUFFER, m.pos);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    buffer(gl.ARRAY_BUFFER, m.col);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    buffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
    // Trees: one model each, as many times as there are trees.
    const trees = {};
    for (const kind of TREES) {
      const inst = buffer(gl.ARRAY_BUFFER, m.trees[kind].length ? m.trees[kind] : new Float32Array(8));
      // In full, and plain: the same trees, each with its own model.
      trees[kind] = this.models[kind].map(({ shape, n }) => { const v = array(); this.#tree(shape, inst); return { vao: v, inst, n }; });
    }
    gl.bindVertexArray(null);
    return {
      vao, buffers, vaos, trees, all: m.trees, runs: m.runs, boxes: m.boxes, near: new Float32Array(m.boxes.length / 6), groves: m.groves,
      groveNear: new Float32Array(m.groves.length / 6), decos: m.decos, decoNear: new Float32Array(m.decos.length / 6), decoFar: m.decoFar,
      ground: new Ground(m.ground, m.ground.data), signs: m.signs,
    };
  }

  // s: as World's: {route, d, dt, eye, riders, wider}
  draw(s) {
    if (!this.ready) return;
    const t0 = performance.now();
    const w = this.c.clientWidth, h = this.c.clientHeight;
    if (!w || !h) return;
    // The part of the screen the numbers leave free: the picture is made
    // for that, and goes on under them.
    const fr = s.frame && s.frame.w > 40 && s.frame.h > 40 ? s.frame : { x: 0, y: 0, w, h };
    this.cam = camera(this.place, s.d, pathAt(this.path, this.route, s.d, s.eye || 0), this.cam, s.dt || 0.03, room(fr.w, fr.h), BACK + (s.wider || 0), half(fr));
    const view = lens(this.cam, w, h, fr);
    const cam = this.cam;
    const scale = this.scale;
    const riders = this.#riders(view, w, s);
    // A piece more or less, or another under the rider (its far ground), is another picture.
    const key = [cam.x.toFixed(2), cam.y.toFixed(2), cam.z.toFixed(2), cam.yaw.toFixed(4), cam.pitch.toFixed(4), w, h, scale, fr.x, fr.y, fr.w, fr.h,
      this.at, ...this.parts.keys(), ...riders.flatMap(r => [...r.at, r.turned].map(v => v.toFixed(2)))].join();
    this.frame.drew = key !== this.drawn;
    if (this.frame.drew) { this.drawn = key; this.#render(view, w, h, scale, riders); }
    // The time from one picture to the next, while it moves, sets the pace.
    if (this.frame.drew && this.went) this.pace.frame(t0 - this.went, t0);
    this.went = this.frame.drew ? t0 : 0;
    this.#readTimer();
    this.#overlay(riders, w, h, s);
    this.frame.js = performance.now() - t0;
  }

  // The riders in sight: where each is on the picture (q), and in the world
  // (at: x, y and the height as drawn), and its bones there.
  #riders(view, w, s) {
    const { cam } = this, ground = this.parts.get(this.at).ground, out = [];
    for (const r of s.riders) {
      const p = this.place(r.d), off = pathAt(this.path, this.route, r.d, r.side || 0);
      const x = p.x + Math.cos(p.dir) * off, y = p.y - Math.sin(p.dir) * off;
      const q = view.project(x, y, p.z + 0.04);
      const turned = (this.pedal.get(r.id) || 0) + ((r.cadence || 0) / 60) * Math.PI * 2 * (s.dt || 0);
      this.pedal.set(r.id, turned);
      if (!q || q[2] > 300 || (!r.me && hidden(ground, cam, x, y, p.z + 1))) continue;
      // On the road as it is drawn: over the ground (the mesh's uLift), its slope between the wheels.
      const at = [x, y, p.z * EX + 0.1 * (1 + q[2] * 0.004)], up = Math.atan((this.place(r.d + 0.6).z - this.place(r.d - 0.4).z) * EX);
      const ahead = [Math.sin(p.dir) * Math.cos(up), Math.cos(p.dir) * Math.cos(up), Math.sin(up)];
      const look = this.#look(r);
      out.push({ r, q, at, turned, ahead, look, fine: this.detail > 0 && !this.plain && q[3] > FINE, bones: standing(pose(turned, r.d, r, look), p.dir, up) });
    }
    return out;
  }

  // A rider's looks (rider3d.js's lookOf), kept: by who it is, else its id, and as it is or chose.
  #look(r) {
    const who = r.who || r.id, own = { woman: !!r.woman, kg: r.kg || 0, skin: r.skin || 0, hair: r.hair || 0 }, key = `${who} ${r.color} ${Object.values(own)}`;
    if (!this.looks.has(key)) this.looks.set(key, lookOf(who, r.color, own));
    return this.looks.get(key);
  }

  // A canvas into the texture bound, for use at every size; its colours times its alpha.
  #image(c) {
    const { gl } = this;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.#sharp(gl.TEXTURE_2D);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }

  // A texture with mipmaps, sharp also where it is seen at a slant.
  #sharp(target) {
    const { gl } = this, an = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (an) gl.texParameterf(target, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }

  // A sign's picture on the GPU, made when it first comes in sight.
  #picture(g) {
    const { gl } = this;
    const { w, h, draw } = (g.board = boardOf(g, this.land, this.surfaces)), c = document.createElement('canvas'), ctx = c.getContext('2d');
    c.width = w * PX;
    c.height = h * PX;
    ctx.setTransform(PX, 0, 0, PX, c.width / 2, c.height);
    draw(ctx);
    g.map = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, g.map);
    this.#image(c);
  }

  #render(view, w, h, scale, riders) {
    const { gl, cam } = this;
    const W = Math.round(w * scale), H = Math.round(h * scale);
    if (this.c.width !== W) this.c.width = W;
    if (this.c.height !== H) this.c.height = H;
    const timing = this.timer && this.queries.length < 4 ? gl.createQuery() : null;
    if (timing) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, timing);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const { plain } = this, L = lifted(this.L), parts = [...this.parts.values()];
    // How far off each block is, seen by `v` from `c`.
    const look = (v, c) => {
      for (const p of parts) for (const [boxes, near] of [[p.boxes, p.near], [p.groves, p.groveNear], [p.decos, p.decoNear]]) {
        for (let n = 0; n < near.length; n++) near[n] = sight(v, c, boxes, n * 6);
      }
    };
    let tris = 0, draws = 0;
    for (const k of [...KINDS, 'deco', ...TREES, ...PLANTS]) this.frame[k] = 0;
    // A program of those above for use: seen by `v` from `c`.
    const use = ({ p, u }, v = view, c = cam) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uM, false, v.m);
      gl.uniform3f(u.uCam, c.x, c.y, c.z);
      gl.uniform1f(u.uBase, c.ground);
      gl.uniform3f(u.uHaze, ...L.haze);
      gl.uniform3f(u.uAir, ...L.air);
      gl.uniform1f(u.uFog, this.fog);
      gl.uniform3f(u.uTint, ...L.tint);
      gl.uniform4fv(u.uGrade, L.grade);
      if (u.uShade) this.shadows.tell(u, !plain);
      if (u.uSunAt) { gl.uniform3f(u.uSunAt, ...L.sun); gl.uniform2f(u.uLight, L.amb, L.norm); }
      if (u.uMats) {
        gl.uniform1i(u.uMats, 4);
        gl.uniform1i(u.uSky, 3);
        gl.uniform1f(u.uPhotos, this.photoMap && !plain ? 1 : 0);
        gl.uniform1i(u.uFronts, 6);
        gl.uniform1f(u.uFronted, this.frontMap && !plain ? 1 : 0);
        gl.uniform2f(u.uOrigin, Math.floor(c.x / ORIGIN) * ORIGIN, Math.floor(c.y / ORIGIN) * ORIGIN);
        gl.uniform1f(u.uWet, L.wet);
        gl.uniform1f(u.uSpan, this.skyMap ? this.skySpan : 0);
        gl.uniform1f(u.uSun, Math.atan2(L.sun[0], L.sun[1]));
      }
      if (u.uKit) {
        gl.uniform1i(u.uKit, 5);
        gl.uniform1f(u.uKits, this.kitMap && !plain ? 1 : 0);
      }
      if (u.uLeaves) {
        gl.uniform1i(u.uLeaves, 2);
        gl.uniform2f(u.uEye, cam.x, cam.y);
        gl.uniform1f(u.uNear, plain || !this.sheetMap ? 0 : NEAR_AT[this.detail]);
        if (u.uSheets) gl.uniform1f(u.uSheets, this.sheetMap && !plain ? 1 : 0);
      }
    };
    // Blocks in sight, from lo to hi m ahead, that lie next to each other are one draw.
    const each = (runs, lo, hi, draw, near) => {
      let first = -1, count = 0;
      for (let i = 0; i < runs.length; i += 3) {
        if (near[runs[i]] >= hi || near[runs[i]] < lo) continue;
        if (first >= 0 && runs[i + 1] === first + count) { count += runs[i + 2]; continue; }
        if (first >= 0) draw(first, count);
        first = runs[i + 1];
        count = runs[i + 2];
      }
      if (first >= 0) draw(first, count);
    };
    // The far ground of the piece under the rider alone: each piece's is all of it round it (engine/scenery.js's build).
    const meshes = (kind, lo, hi, near) => {
      for (const p of kind === 'far' ? [this.parts.get(this.at)] : parts) {
        gl.bindVertexArray(p.vao);
        each(p.runs[kind], lo, hi ?? p.decoFar, (first, count) => {
          gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
          tris += count / 3;
          draws++;
          this.frame[kind] += count / 3;
        }, p[near]);
      }
    };
    const at = TREES_AT[this.detail];
    // The trees of these kinds, from lo to hi m off, in full or plain; bare: uBare of a kind.
    const trees = (prog, kinds, bare, ways) => {
      for (const kind of kinds) for (const p of parts) for (const [far, lo, hi] of ways) {
        const t = p.trees[kind][far];
        gl.uniform1f(prog.u.uBare, bare(kind));
        gl.bindVertexArray(t.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, t.inst);
        each(p.runs[kind], lo, hi, (first, count) => {
          gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, first * 32);
          gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, first * 32 + 16);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, t.n, count);
          tris += (count * t.n) / 3;
          draws++;
          this.frame[kind] += (count * t.n) / 3;
        }, p.groveNear);
      }
    };
    const boughs = kind => (this.bare.has(kind) ? 1 : 0);
    // The leaves near, and the plants: of those kinds.
    const leafy = (prog, kinds = Object.keys(this.leaf)) => {
      if (plain || !this.sheetMap) return;
      for (const kind of kinds) {
        const l = this.leaf[kind];
        if (!l?.trees) continue;
        gl.uniform1f(prog.u.uBare, boughs(kind));
        gl.uniform1f(prog.u.uNear, l.near);
        gl.bindVertexArray(l.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, l.n, l.trees);
        tris += (l.trees * l.n) / 3;
        draws++;
        this.frame[kind] += (l.trees * l.n) / 3;
      }
    };
    this.#leafy();
    // coarse: as the sun sees them, whose map has no room for more.
    const cyclists = (prog, eye, coarse) => {
      for (const r of riders) {
        const body = this.riderVaos[r.look.woman ? 1 : 0][r.fine && !coarse ? 1 : 0], { u } = prog;
        gl.bindVertexArray(body);
        gl.uniform3f(u.uAt, ...r.at.map((v, i) => v - eye[i]));
        gl.uniformMatrix4fv(u['uBone[0]'], false, r.bones);
        gl.uniform1f(u.uGirth, r.look.girth);
        gl.uniform1f(u.uGlasses, r.look.glasses ? 1 : 0);
        if (u['uPaint[0]']) {
          gl.uniform3fv(u['uPaint[0]'], r.look.paint);
          gl.uniform1f(u.uDesign, r.look.design);
          gl.uniform4fv(u.uCut, r.look.cut);
        }
        gl.drawArrays(gl.TRIANGLES, 0, body.n);
        tris += body.n / 3;
        draws++;
      }
    };
    // What the sun sees: the riders in the first layer, what stands still in
    // the others (bridges and walls too), its trees in full in the nearer.
    if (!plain) this.shadows?.frame(cam, [...this.parts.keys()].join(), (k, v, c) => {
      const { mesh, tree, rider } = this.casts;
      if (!k) { use(rider, v, c); cyclists(rider, [c.x, c.y, c.z], true); return; }
      look(v, c);
      use(mesh, v, c);
      gl.uniform1f(mesh.u.uLift, 0);
      for (const kind of ['road', 'near', 'far']) meshes(kind, 0, Infinity, 'near');
      if (k === 1) meshes('deco', 0, Infinity, 'decoNear');
      use(tree, v, c);
      gl.uniform1f(tree.u.uFar, 1e6);
      trees(tree, TREES, boughs, [[k - 1, 0, Infinity]]);
      if (k === 1) leafy(tree, TREES);
    });
    look(view, cam);
    gl.viewport(0, 0, W, H);
    gl.clearColor(...L.haze, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    use(this.mesh);
    for (const kind of KINDS) {
      // The road lies on the ground: 10 cm over it, and more further off,
      // where the depth buffer is coarser; the lines over the road.
      const lift = kind === 'road' ? 1 : kind === 'mark' ? 2 : 0;
      gl.uniform1f(this.mesh.u.uLift, lift ? 0.07 + lift * 0.03 : 0);
      if (lift) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-lift, -2 * lift); } else gl.disable(gl.POLYGON_OFFSET_FILL);
      meshes(kind, 0, Infinity, 'near');
    }
    // What is drawn only near: windows on their walls, lamps, hedges; a
    // little in front of what they lie on.
    gl.uniform1f(this.mesh.u.uLift, 0);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -3);
    meshes('deco', 0, null, 'decoNear');
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // The riders, each over its patch on the road; as far as its bones know, from the camera.
    const eye = [cam.x, cam.y, cam.z - cam.ground * (1 - EX)], over = (on, write) => { (on ? gl.enable : gl.disable).call(gl, gl.BLEND); gl.depthMask(!on || write); };
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const board = ({ u }, p, side, up) => {
      gl.uniform3f(u.uAt, ...p.map((v, i) => v - eye[i]));
      gl.uniform3f(u.uSide, ...side);
      gl.uniform3f(u.uUp, ...up);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      draws++;
    };
    use(this.patch);
    over(true, false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-3, -6);
    gl.bindVertexArray(this.boardVao);
    for (const { at: [x, y, z], ahead: [a, b, c] } of riders) {
      board(this.patch, [x - a * 1.1, y - b * 1.1, z - c * 1.1 + 0.035], [b * 0.8, -a * 0.8, 0], [a * 2.3, b * 2.3, c * 2.3]);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    over(false);
    use(this.rider);
    cyclists(this.rider, eye);
    use(this.tree);
    gl.uniform1f(this.tree.u.uFar, at.far);
    trees(this.tree, TREES, boughs, [[0, 0, at.full], [1, at.full, at.far]]);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    leafy(this.tree);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.useProgram(this.skyP.p);
    gl.bindVertexArray(this.skyVao);
    gl.uniform1f(this.skyP.u.uHorizon, 1 - (2 * view.horizon) / h);
    gl.uniform3f(this.skyP.u.uTop, ...L.top);
    gl.uniform3f(this.skyP.u.uLow, ...L.low);
    gl.uniform3f(this.skyP.u.uHaze, ...L.haze);
    gl.uniformMatrix3fv(this.skyP.u.uRay, false, rays(view.m));
    gl.uniform1i(this.skyP.u.uSky, 3);
    gl.uniform1f(this.skyP.u.uSpan, this.skyMap ? this.skySpan : 0);
    gl.uniform1f(this.skyP.u.uSun, Math.atan2(L.sun[0], L.sun[1]));
    gl.uniform4fv(this.skyP.u.uGrade, L.grade);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;
    // The signs, each standing across the road towards the riders as they
    // come, lit as it faces; their edges over what is behind.
    use(this.sign);
    over(true, true);
    gl.bindVertexArray(this.boardVao);
    const light = shade(L);
    for (const g of parts.flatMap(p => p.signs)) {
      if (Math.abs(g.x - cam.x) > 400 || Math.abs(g.y - cam.y) > 400 || !view.project(g.x, g.y, g.z)) continue;
      if (!g.map) this.#picture(g); else gl.bindTexture(gl.TEXTURE_2D, g.map);
      const ahead = [Math.sin(g.dir), Math.cos(g.dir)];
      gl.uniform2f(this.sign.u.uLit, light(-ahead[0], -ahead[1], 0), light(ahead[0], ahead[1], 0));
      gl.uniform3f(this.sign.u.uBack, ...hex(g.board.back).map(v => v / 255));
      board(this.sign, [g.x, g.y, g.z * EX], [ahead[1] * g.board.w, -ahead[0] * g.board.w, 0], [0, 0, g.board.h]);
    }
    // The twigs of the bare crowns, over all of it (TREE_FS).
    const bare = TREES.filter(kind => this.bare.has(kind));
    if (bare.length) {
      use(this.tree);
      over(true, false);
      trees(this.tree, bare, () => 2, [[0, 0, at.full], [1, at.full, at.far]]);
    }
    over(false);
    gl.bindVertexArray(null);
    if (timing) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.queries.push(timing); }
    this.frame.tris = Math.round(tris);
    this.frame.draws = draws;
  }

  // What the GPU took for a frame some frames ago, where it says.
  #readTimer() {
    const { gl, timer } = this;
    const q = this.queries[0];
    if (!q || !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return;
    if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) this.frame.gpu = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
    gl.deleteQuery(q);
    this.queries.shift();
  }

  // The names and the rain, on the 2D canvas over the GPU's.
  #overlay(riders, w, h, s) {
    const { c, ctx } = this.ov;
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * ratio)) c.width = Math.round(w * ratio);
    if (c.height !== Math.round(h * ratio)) c.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    c.riders = riders.map(({ r, q }) => ({ id: r.id, x: q[0], y: q[1], k: q[3] })); // who was drawn where, for the checks
    // Names: mine first (only the wide view gives me one), the front
    // rider's, then from near to far, where there is room; in the wide view
    // also of who is small.
    const taken = [], least = (s.wider || 0) > 5 ? 4 : 9;
    for (const { r, q } of [...riders].sort((a, b) => !!b.r.me - !!a.r.me || !!b.r.lead - !!a.r.lead || a.q[2] - b.q[2])) {
      if (r.name && (r.me || q[3] >= least)) tag(ctx, q[0], q[1], q[3], r, taken);
    }
    this.time += s.dt || 0;
    rain(ctx, w, h, this.L, this.time);
  }
}

// A rider's bones (pose()), as it rides in direction dir (rad from the
// north), up a slope (rad).
function standing(bones, dir, up) {
  const s = Math.sin(dir), c = Math.cos(dir), su = Math.sin(up), cu = Math.cos(up);
  for (let i = 0; i < bones.length; i += 4) {
    const [x, y, z] = [bones[i], bones[i + 1] * cu - bones[i + 2] * su, bones[i + 1] * su + bones[i + 2] * cu];
    bones[i] = c * x + s * y;
    bones[i + 1] = c * y - s * x;
    bones[i + 2] = z;
  }
  return bones;
}
