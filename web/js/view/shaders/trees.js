// The trees, the bushes and the plants of the 3D world (forest.js), each
// as many times as there are of it: trees3d.js's models near by, and further
// off a picture of each kind's, made of those same models (FAR_*, SHOT_*).
import { CLEAR, EX, OVER } from '../../engine/seen.js';
import { SUNLIT } from '../shadows.js';
import { ALONG, COMING, FIXED, HANGS, LAYER, LAYERS, SHEET } from '../trees3d.js';
import { CLOUDS, CURVE, GRADED, GUSTS, HAZE, HAZED, LIGHT, SCENE, TINT } from './scene.js';

const span = ([a, b]) => `${a.toFixed(3)}, ${b.toFixed(3)}`; // a smoothstep's
const BARK = 0.9; // m: a bark's picture is so high
export const VIEWS = 8; // the ways round a tree its picture is made from
const OFF = 'vec4(0.0, 0.0, -2.0, 1.0)'; // nowhere in the picture

// A tree or a plant (Many's numbers): its foot and its height; the colour of
// its leaves, and its turn, and of woodsOf's its kind, times 8.
const ONE = `layout(location = 2) in vec4 aAt;
layout(location = 3) in vec4 aLeaf;`;

// How wide one of them is, of its model's: no two alike. How it has grown (grown, of a place in the model, by its kind's own, uOwn,
// 0 to 1): it bows a little, and its crown is fuller here and thinner there, never wider than the model's. And how far off it
// goes over into its picture, of the usual, so that they do not all along one
// line: from OVER of that to all of it (over: 0 to 1).
const OWN = `
float girth(float turn) { return 0.86 + 0.28 * fract(turn * 5.31); }
vec2 bow(float turn) { return (fract(turn * vec2(3.17, 7.31)) - 0.5) * 0.2; }
vec3 grown(vec3 q, float turn, float own) {
  vec3 r = fract(turn * vec3(12.7, 23.3, 41.9)) * 6.2832;
  float full = 0.9 + 0.1 * sin(6.0 * q.z + r.x) + 0.1 * sin(5.0 * q.x + 4.0 * q.z + r.y) + 0.1 * sin(5.0 * q.y - 3.0 * q.z + r.z);
  return vec3(q.xy * mix(1.0, min(full, 1.08), own) + bow(turn) * own * q.z * q.z, q.z);
}
float over(float d, float at, float turn) { return smoothstep(${OVER.toFixed(2)}, 1.0, d / at * (1.0 + 0.16 * fract(turn * 2.77))); }`;

// What shows in part (a, 0 to 1), as so many of a pixel's samples: with a
// little noise, so that there are no steps.
const PART = `float dither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
float part(float a) { return a >= 1.0 ? 1.0 : a + (dither() - 0.5) * 0.24; }`, TWIGS = `${LAYER.twigs}.0`, BLOOMS = `${LAYER.blooms}.0`;

// How far a leaf goes with the wind: it leans the way that goes, swaying, and
// gusts run over the land. at: where it stands; k: how far, of its own.
export const WIND = `
uniform vec2 uWind; // the way the air goes, as long as it is hard (sky.js's blow); 0: still
vec3 blown(highp vec2 at, highp vec3 q, float k) {
  highp float t = uTime, hard = length(uWind), along = dot(at, uWind) / hard, across = dot(at, vec2(-uWind.y, uWind.x)) / hard;
  float gust = 0.35 + 0.65 * smoothstep(0.2, 0.9, 0.5 + 0.5 * sin(0.048 * along - 0.75 * hard * t) * sin(0.034 * across - 0.31 * t));
  float a = sin(t * 1.3 + dot(at, vec2(0.31, 0.17))) * 0.6 + 0.5;
  vec2 flutter = vec2(sin(t * 4.7 + dot(q, vec3(3.1, 1.7, 2.3))), sin(t * 4.1 + dot(q, vec3(1.9, 2.9, 1.3)))) * 0.22;
  return vec3((uWind * a + flutter * hard) * gust, 0.0) * k;
}`;

// The layer each of SHEETS has among the pictures, -1: none (pictures.js): looked up at the corners, as ground.js's.
const SHEET_AT = `uniform float uSheetAt[${LAYERS}];
vec3 sheet(float of, float leaf) { return vec3(of, leaf, uSheetAt[int(of + 0.5)]); }`;

// A card stands to who looks (to: the way there) as its leaves do, so it is never seen from its side: one in a crown lies flat to that,
// turned and leaning its own way (own), or upright where its leaves hang; one along a bough, that hangs a little, only round it. long: half its length, up: which half.
const STANDS = `
vec3 stands(vec3 mid, highp vec3 to, vec3 lengthways, float wide, float up, float how, float own) {
  if (how < ${ALONG.toFixed(1)}) {
    vec3 right = normalize(cross(vec3(0.0, 0.0, 1.0), to) + vec3(1e-4, 0.0, 0.0)), top = cross(to, right);
    float a = (fract(own * 7.7) - 0.5) * (how < ${HANGS.toFixed(1)} ? 2.4 : 0.3), b = own * 40.0;
    vec2 q = vec2(wide, up * length(lengthways));
    q = vec2(cos(a) * q.x - sin(a) * q.y, sin(a) * q.x + cos(a) * q.y);
    return mid + right * q.x + top * q.y + to * dot(q, vec2(cos(b), sin(b))) * 0.5;
  }
  vec3 bough = lengthways * up - vec3(0.0, 0.0, 0.3 * length(lengthways.xy));
  // A bough's twigs lie flat: from the side one sees it thin, and between it and the next into the tree.
  vec3 side = normalize(cross(bough, to) + vec3(1e-5, 0.0, 0.0));
  return mid + side * wide * (1.0 - 0.5 * abs(side.z)) + bough * up;
}`;

// How much of a card or a bough of a rank there is where so much of its tree shows (uMany): it comes from nothing, slowly, and what is
// there while others are not is so much larger that the crown stays as full.
const THINNED = `
uniform vec3 uMany; // of a tree shows all up to so far off, m, and then the less the further; at least, and at most
vec2 thinned(float d, float rank) {
  float much = clamp(uMany.x / max(d, 1.0), uMany.y, uMany.z), come = smoothstep(0.0, 1.0, (much - rank * ${(1 - COMING).toFixed(3)}) / ${COMING.toFixed(3)});
  return vec2(come, come * pow(much, -0.45));
}`;

export const TREE_VS = `#version 300 es
${SCENE}
layout(location = 0) in vec4 aPos;  // the place, and what it is of: WOOD's number + 1, or below 1 a leaf, and its card's rank (trees3d.js)
layout(location = 1) in vec4 aN;    // the way it faces, and how light its spot of the crown is
layout(location = 4) in vec4 aCard; // where on its picture it is, that picture's layer and a tenth of how fine it lies there, and how far it goes with the wind
layout(location = 5) in vec4 aMid;  // the middle of its card, or of the bough there; and how that stands (trees3d.js's FIXED, ...)
layout(location = 6) in vec4 aLong; // half that card's length, the way it goes, and half its width; or a bough's rank; 0: it stands on its
// foot, corn say, and is never larger
${ONE}
${SHEET}
uniform mat4 uM;
uniform vec3 uCam;
uniform vec2 uEye; // where the camera is
uniform float uBase;
uniform vec3 uReach; // from how far off on it is there, and to how far, m; and where its picture takes over
uniform vec4 uToward; // 0: seen from the camera; 1: from this way
uniform float uGrow; // 1: it comes out of the ground (a plant)
uniform float uOwn; // how much each differs from its kind's model
uniform vec3 uMe;    // where I ride, from the camera: nothing hides me; 0: who looks is the sun
out vec3 vCol;
out float vTone;
out float vFog;
out vec3 vP;
out vec3 vN;
out vec2 vAt;
out vec2 vOn; // where on its card, 0 to 1
out float vShow; // how much of it is there
out float vMoss; // of a trunk, how near its foot
flat out vec3 vOf; // its picture's number (SHEETS); 1 a leaf, 0 wood; and the layer that has, -1: none (SHEET_AT)
${SHEET_AT}
flat out vec2 vLies; // of a leaf's card how fine its picture lies on it (Grower's), and a number of its own
flat out float vSunny; // how much of the sun the clouds let through
${HAZE}
${CURVE}
${CLOUDS}
${GUSTS}
${OWN}
${WIND}
${STANDS}
${THINNED}
void main() {
  vec3 b = vec3(aAt.xy - uCam.xy, uBase + (aAt.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  vFog = haze(b);
  b.z -= fall(b.xy);
  float d = distance(aAt.xy, uEye), size = aAt.w, turn = aLeaf.w;
  float leaf = float(aPos.w < 1.0), own = aPos.w, how = aMid.w;
  // Once its picture is there what is before that shrinks away.
  float gone = over(d, uReach.z, turn);
  vec2 thin = thinned(d, leaf > 0.5 ? own : aLong.w);
  float grows = (leaf > 0.5 && aLong.w != 0.0 ? thin.y : thin.x) * (uGrow > 0.5 ? 1.0 : 1.0 - smoothstep(0.45, 1.0, gone));
  vShow = float(d >= uReach.x && d < uReach.y && grows > 0.0);
  if (uGrow > 0.5) { size *= 1.0 - gone; vShow *= float(gone < 0.98); }
  if (vShow <= 0.0) { gl_Position = ${OFF}; return; }
  float c = cos(turn), s = sin(turn);
  mat3 round = mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
  vec3 wide = vec3(vec2(uGrow > 0.5 ? 1.0 : girth(turn)), 1.0), n = round * aN.xyz;
  vec3 mid = round * (grown(aMid.xyz, turn, uOwn) * wide) * size, q;
  float fine = floor(0.5 + fract(aCard.z) * 10.0);
  vOn = aCard.xy / max(fine, 1.0);
  if (how == ${FIXED.toFixed(1)}) q = mix(mid, round * (grown(aPos.xyz, turn, uOwn) * wide) * size, grows);
  else {
    // One along a bough grows wider for others, never longer.
    vec3 to = uToward.w > 0.5 ? uToward.xyz : normalize(-(b + mid)), lengthways = round * aLong.xyz * (how == ${ALONG.toFixed(1)} ? thin.x / thin.y : 1.0);
    vec3 off = stands(vec3(0.0), to, lengthways, aLong.w, vOn.y < 0.5 ? 1.0 : -1.0, how, own) * size * grows;
    n = normalize(n + 0.25 * normalize(off));
    q = mid + off;
  }
  if (uWind != vec2(0.0)) q += blown(aAt.xy, mid, aCard.w * (uGrow > 0.5 ? 0.34 * size : 0.05 * sqrt(size * 8.0)) * (1.0 - smoothstep(45.0, 75.0, d)));
  vP = b + q;
  // What hides me, or hangs right before the lens, is not there (camera.js's shownAt).
  float far = length(uMe);
  if (far > 0.0) {
    float t = dot(vP, uMe) / (far * far), wide = max(min(t, ${(CLEAR.end / (1 - CLEAR.end)).toFixed(3)} * (1.0 - t)), 0.001);
    vShow *= smoothstep(${span(CLEAR.lens)}, length(vP) / far) * smoothstep(${span(CLEAR.me)}, length(vP - t * uMe) / far / wide);
  }
  gl_Position = uM * vec4(vP, 1.0);
  vN = n;
  // No two sprays of quite the same green.
  float each = fract(own * 13.7);
  vCol = leaf > 0.5 ? aLeaf.rgb * mix(vec3(0.95, 0.975, 1.02), vec3(1.05, 1.025, 0.95), each) : WOOD[int(aPos.w) - 1].rgb;
  vMoss = (1.0 - leaf) * (1.0 - smoothstep(0.1, 2.2, q.z)) * step(5.0, size);
  // A plant that a gust lays over shows its light side, as the field it stands in does.
  vTone = aN.w * (uGrow > 0.5 ? 0.92 + 0.24 * gusts(aAt.xy, 0.0) : 1.0);
  // Of a card on which its picture lies more than once a leaf stays as large as it is, however large the card.
  vAt = leaf > 0.5 ? (fine > 1.5 ? (vOn - 0.5) * fine * grows : aCard.xy) : vec2(aCard.x, aCard.y * size / ${BARK.toFixed(1)});
  vOf = sheet(leaf > 0.5 ? floor(aCard.z) : WOOD[int(aPos.w) - 1].w, leaf);
  vLies = vec2(leaf * fine, own);
  vSunny = shaded(aAt.xy);
}`;

// The pictures of SHEETS.
const LEAVES = `uniform mediump sampler2DArray uLeaves;
flat in vec2 vLies;
// A card whose picture has not come yet: leaves that lie over each other each their own way, in a tuft with a ragged edge. How light it is
// there, and how much there is of it.
vec2 tuft(highp vec2 at) {
  vec2 on = fract(at), lit = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    vec2 q = on * 6.0 + float(k) * vec2(0.37, 0.61), i = floor(q), f = q - i - 0.5;
    float n = fract(sin(dot(i, vec2(12.99, 78.23)) + float(k) * 3.7) * 437.58), a = 6.2832 * n;
    f = mat2(cos(a), -sin(a), sin(a), cos(a)) * f;
    float far = length((i + 0.5 - float(k) * vec2(0.37, 0.61)) / 6.0 - 0.5) + 0.12 * n;
    if (far < 0.47 && abs(f.x) < 0.3 * (1.0 - 4.0 * f.y * f.y) + 0.02) lit = vec2(0.6 + 0.2 * float(k) + 0.25 * n, 1.0);
  }
  return lit;
}
// What a card has at a place on its picture. Where that lies on it more than once the card has a ragged edge of its own. on: where on the card.
vec4 spray(highp vec2 at, highp vec2 on, float layer) {
  if (vLies.x < 1.5) return texture(uLeaves, vec3(at, layer));
  vec4 t = texture(uLeaves, vec3(at + vLies.y * vec2(7.3, 3.9), layer));
  float s = vLies.y * 43.0, n = sin(13.0 * on.x + 2.5 * sin(8.0 * on.y + s) + s) * sin(12.0 * on.y + 2.5 * sin(9.0 * on.x + 1.7 * s));
  n += 0.35 * sin(31.0 * on.x + s) * sin(29.0 * on.y + s);
  t.rgb *= 1.04 + 0.12 * n; // some of its twigs lie deeper than others
  t.a *= smoothstep(1.0, 0.75, 2.0 * length(on - 0.5) + 0.25 * n);
  return t;
}`;

// A card has the colours of its picture (SHEETS, tint), its tree's as that is
// from the plain one; what the picture leaves open is open, alpha saying
// how much of the pixel a leaf covers, the more of it kept the smaller it
// is.
const LEAFY = `
in vec3 vCol;
in float vTone;
in vec2 vAt;
in vec2 vOn;
flat in vec3 vOf;
${LEAVES}
${SHEET}
${TINT}
float chroma(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
vec4 leafy() {
  vec3 plain = SHEET[int(vOf.x + 0.5)];
  vec4 to = toward(vCol, plain);
  float layer = vOf.z;
  if (layer < 0.0) { vec2 t = vOf.y < 0.5 ? vec2(1.0) : tuft(vAt); return vec4(vCol * t.x, t.y); }
  vec4 t = spray(vAt, vOn, layer);
  if (vOf.y < 0.5) return vec4(tint(t.rgb, to), 1.0);
  highp vec2 at = vAt * vec2(textureSize(uLeaves, 0).xy), x = dFdx(at), y = dFdy(at);
  float a = t.a * (1.0 + 0.25 * max(0.0, 0.5 * log2(max(dot(x, x), dot(y, y)))));
  a = clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0);
  // Of a tub's flowers the petals, red in the picture, are of its own colour, and the leaves as they are there.
  if (vOf.x == ${BLOOMS}) return vec4(mix(t.rgb, vCol * t.r * 1.2, smoothstep(0.1, 0.3, t.r - t.g)), a);
  // Twigs are finer than a pixel: one sees through them, as far as they leave it open.
  if (vOf.x == ${TWIGS}) return vec4(tint(t.rgb, to), part(t.a * 0.999));
  // The season's colour on what has colour, a leaf's or a blade's, not on its grey twigs.
  return vec4(tint(t.rgb, vec4(to.rgb * clamp(chroma(t.rgb) / max(chroma(plain), 0.05), 0.0, 1.0), to.a)), a);
}`;

// A card of leaves seen from its side is but a spike: it goes. p: a place on it; to: along the look.
const EDGE = `float edge(highp vec3 p, highp vec3 to) {
  return vOf.y < 0.5 ? 1.0 : smoothstep(0.13, 0.22, abs(dot(normalize(cross(dFdx(p), dFdy(p))), to)));
}`;

// How a leaf lies in the light: warm where that falls on the crown, cooler within.
const CROWN = 'vec3 crown(float tone) { return mix(vec3(0.9, 0.98, 1.1), vec3(1.03, 1.0, 0.95), tone) * (0.2 + 0.8 * tone); }';
// The light on what is leaves for `leaf`, seen the way v looks, s of the sun on it: leaves hang all ways, so a crown takes less of the sun it
// faces than a wall does; some of it goes from leaf to leaf into the shade, and through them it comes to who looks towards it, who sees them glow.
const LEAFLIT = `vec3 leaflit(highp vec3 n, float s, float leaf, highp vec3 v) {
  float to = max(dot(normalize(v), uToSun), 0.0);
  return light(n, mix(s, 0.16 + 0.68 * s, leaf), 1.0, leaf * (0.75 + 0.8 * to * to * to));
}`;

export const TREE_FS = `#version 300 es
precision mediump float;
${SCENE}
in float vFog;
in vec3 vN;
in float vShow;
in float vMoss;
flat in float vSunny;
${HAZED}
out vec4 o;
${SUNLIT}
${LIGHT}
${PART}
${LEAFY}
${GRADED}
${EDGE}
${CROWN}
${LEAFLIT}
void main() {
  vec4 c = leafy();
  c.a *= edge(vP, normalize(vP)) * part(vShow);
  if (c.a < 0.2) discard;
  highp vec3 n = normalize(vN);
  float leaf = vOf.y;
  // Moss at the foot of a trunk, in patches, most on its north side.
  if (vMoss > 0.0) {
    float patchy = sin(vAt.x * 7.0 + 2.0 * sin(vAt.y * 3.1)) * 0.3 + sin(vAt.y * 5.3 + vAt.x * 3.0) * 0.2;
    c.rgb = mix(c.rgb, vec3(0.42, 0.47, 0.24) * (0.35 + 1.7 * dot(c.rgb, vec3(0.33))), 0.75 * smoothstep(0.35, 0.85, vMoss * (0.75 + 0.3 * n.y) + patchy));
  }
  c.rgb *= crown(vTone) * leaflit(n, vSunny * sunlit(n, leaf > 0.5 ? 4.0 : 1.0), leaf, vP);
  o = vec4(hazed(graded(c.rgb), vFog, vP), c.a);
}`;

// For the sun's maps (shadows.js). Between the leaves it finds its way to the
// ground in flecks, some `size` m wide and smaller ones: where, goes by the
// ray, so that it comes through all the crowns there.
const FLECK = `
in highp vec3 vP;
uniform highp mat4 uM;
uniform highp vec3 uCam;
highp float rand(highp vec2 i) { return fract(sin(dot(mod(i, 289.0), vec2(12.9898, 78.233))) * 4375.85); }
highp float spots(highp vec2 q) {
  highp vec2 i = floor(q), f = q - i;
  f *= f * (3.0 - 2.0 * f);
  return mix(mix(rand(i), rand(i + vec2(1.0, 0.0)), f.x), mix(rand(i + vec2(0.0, 1.0)), rand(i + 1.0), f.x), f.y);
}
bool fleck(highp float size) {
  highp vec3 p = vP + uCam, a = normalize(vec3(uM[0].x, uM[1].x, uM[2].x)), b = normalize(vec3(uM[0].y, uM[1].y, uM[2].y));
  highp vec2 q = vec2(dot(a, p), dot(b, p)) / size;
  return 0.55 * spots(q) + 0.45 * spots(q * 2.6 + 7.0) > 0.62;
}`;
export const TREE_DEPTH_FS = `#version 300 es
precision mediump float;
${FLECK}
in vec2 vAt;
in vec2 vOn;
flat in vec3 vOf;
${LEAVES}
void main() {
  float layer = vOf.z;
  if (vOf.y > 0.5 && (fleck(0.8) || (layer >= 0.0 ? spray(vAt, vOn, layer).a < 0.5 : tuft(vAt).y < 0.5))) discard;
}`;

// The picture of a kind, from one of VIEWS sides (uSide: towards who looks,
// lying flat; uBox: how wide it is from its middle, and from where to where
// high). What it has: its colour, its leaves in the plain one of their
// picture, times how much is there; and the way each spot faces, as
// round() lays it flat, and how much of it is leaves.
// Of a slender one the picture is as wide as it is high: squeezed to its width it would be made smaller far off by that, and lose its boughs up and down too.
const ACROSS = 'float across(vec3 box) { return max(box.x, 0.5 * (box.z - box.y)); }';
export const SHOT_VS = `#version 300 es
layout(location = 0) in vec4 aPos;
layout(location = 1) in vec4 aN;
layout(location = 4) in vec4 aCard;
layout(location = 5) in vec4 aMid;
layout(location = 6) in vec4 aLong;
${SHEET}
uniform vec2 uSide;
uniform vec3 uBox;
uniform float uTall;
out vec3 vCol;
out float vTone;
out vec3 vN;
out highp vec3 vP;
out vec2 vAt;
out vec2 vOn;
flat out vec3 vOf;
${SHEET_AT}
flat out vec2 vLies;
${STANDS}
${THINNED}
${ACROSS}
void main() {
  float leaf = float(aPos.w < 1.0), fine = floor(0.5 + fract(aCard.z) * 10.0);
  vOn = aCard.xy / max(fine, 1.0);
  // As much of it as there is of a tree where its picture takes over (TREE_VS).
  vec2 thin = thinned(1.0, leaf > 0.5 ? aPos.w : aLong.w);
  float grows = leaf > 0.5 && aLong.w != 0.0 ? thin.y : thin.x;
  if (grows <= 0.0) { gl_Position = ${OFF}; return; }
  vP = aMid.xyz + grows * (aMid.w == ${FIXED.toFixed(1)} ? aPos.xyz - aMid.xyz
    : stands(vec3(0.0), vec3(uSide, 0.0), aLong.xyz * (aMid.w == ${ALONG.toFixed(1)} ? thin.x / thin.y : 1.0), aLong.w, vOn.y < 0.5 ? 1.0 : -1.0, aMid.w, aPos.w));
  gl_Position = vec4(dot(vP.xy, vec2(-uSide.y, uSide.x)) / across(uBox), 2.0 * (vP.z - uBox.y) / (uBox.z - uBox.y) - 1.0, -0.5 * dot(vP.xy, uSide) / uBox.x, 1.0);
  vOf = sheet(leaf > 0.5 ? floor(aCard.z) : WOOD[int(aPos.w) - 1].w, leaf);
  vLies = vec2(leaf * fine, aPos.w);
  vCol = leaf > 0.5 ? SHEET[int(aCard.z)] : WOOD[int(aPos.w) - 1].rgb;
  vTone = aN.w;
  vN = aMid.w == ${FIXED.toFixed(1)} ? aN.xyz : normalize(aN.xyz + 0.25 * normalize(vP - aMid.xyz));
  vAt = leaf > 0.5 ? (fine > 1.5 ? (vOn - 0.5) * fine : aCard.xy) : vec2(aCard.x, aCard.y * uTall / ${BARK.toFixed(1)});
}`;
export const SHOT_FS = `#version 300 es
precision mediump float;
in vec3 vN;
in highp vec3 vP;
uniform highp vec2 uSide;
${PART}
${LEAFY}
${EDGE}
${CROWN}
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oWay;
void main() {
  vec4 c = leafy();
  c.a *= edge(vP, vec3(uSide, 0.0));
  if (c.a < (vOf.x == ${TWIGS} ? 0.1 + 0.8 * dither() : 0.4)) discard;
  vec3 n = normalize(vN);
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x < 0.0 ? -1.0 : 1.0, n.y < 0.0 ? -1.0 : 1.0);
  oCol = vec4(c.rgb * crown(vTone) * 0.9, 1.0);
  oWay = vec4(n.xy * 0.5 + 0.5, vOf.y, 1.0);
}`;

// A tree far off: its kind's picture, upright, turned to who looks, or to the
// sun, of the two sides it was made from nearest to that.
export const FAR_VS = kinds => `#version 300 es
${SCENE}
layout(location = 0) in vec2 aPos; // −1 to 1, 0 to 1
${ONE}
uniform mat4 uM;
uniform vec3 uCam;
uniform vec2 uEye;
uniform float uBase;
uniform float uFar;   // where the last of them ends, m
uniform vec2 uReach;  // from how far off on it is there
uniform vec4 uToward; // 0: towards who looks; 1: this way
uniform vec4 uKind[${kinds}]; // of each kind its box, and its picture's layer, −1: none
uniform vec2 uPlain[${kinds}]; // and the layer of its leaves, and how much each differs from its model (uOwn)
out vec3 vCol;
out float vFog;
out vec3 vP;
out vec3 vAt;
flat out float vShow;
flat out vec4 vOf; // the two sides, the leaves' layer, and how wide it is, m
flat out vec2 vTurn;
out float vSide;
flat out float vSunny;
${HAZE}
${CURVE}
${CLOUDS}
${OWN}
${ACROSS}
void main() {
  float turn = mod(aLeaf.w, 8.0), d = distance(aAt.xy, uEye);
  int kind = int(aLeaf.w / 8.0);
  vec4 box = uKind[kind];
  vShow = uReach.x > 0.0 ? smoothstep(0.0, 0.5, over(d, uReach.x, turn)) : 1.0;
  float size = aAt.w * smoothstep(uFar, uFar * 0.75, d);
  if (vShow <= 0.0 || size < 0.05 || box.w < 0.0) { gl_Position = ${OFF}; return; }
  vec3 b = vec3(aAt.xy - uCam.xy, uBase + (aAt.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  vFog = haze(b);
  b.z -= fall(b.xy);
  vec3 to = uToward.w > 0.5 ? uToward.xyz : normalize(-b);
  vec2 way = normalize(to.xy + 1e-5);
  // Seen from above it leans back, towards who looks.
  vec3 right = vec3(-way.y, way.x, 0.0), up = normalize(vec3(-way * to.z * 0.7, 1.0));
  float wide = box.x * girth(turn) * size;
  vec2 lean = bow(turn) * uPlain[kind].y * aPos.y * aPos.y;
  lean = vec2(cos(turn) * lean.x - sin(turn) * lean.y, sin(turn) * lean.x + cos(turn) * lean.y) * size;
  vP = b + right * (aPos.x * wide + dot(right.xy, lean)) + up * mix(box.y, box.z, aPos.y) * size;
  gl_Position = uM * vec4(vP, 1.0);
  float side = mod((atan(way.y, way.x) - turn) / 6.2831853 + 2.0, 1.0) * ${VIEWS.toFixed(1)}, one = floor(side);
  vSide = smoothstep(0.3, 0.7, side - one);
  vOf = vec4(one, mod(one + 1.0, ${VIEWS.toFixed(1)}), uPlain[kind].x, wide);
  vAt = vec3(aPos.x * 0.5 * box.x / across(box.xyz) + 0.5, aPos.y, box.w);
  vTurn = vec2(cos(turn), sin(turn));
  vCol = aLeaf.rgb;
  vSunny = shaded(aAt.xy);
}`;
// Where on a kind's picture (VIEWS of them, four in a row) a spot is, of view v.
const TILE = 'vec3 tile(float v) { return vec3((clamp(vAt.xy, 0.01, 0.99) + vec2(mod(v, 4.0), floor(v / 4.0))) * vec2(0.25, 0.5), vAt.z); }';
export const FAR_FS = `#version 300 es
precision mediump float;
${SCENE}
in vec3 vCol;
in float vFog;
in vec3 vAt;
flat in float vShow;
in float vSide;
flat in vec4 vOf;
flat in vec2 vTurn;
flat in float vSunny;
uniform mediump sampler2DArray uShots;
uniform mediump sampler2DArray uShotWays;
${HAZED}
out vec4 o;
${SUNLIT}
${LIGHT}
${SHEET}
${TINT}
${GRADED}
${PART}
${TILE}
${LEAFLIT}
void main() {
  // Between two sides the one goes over into the other.
  highp vec2 g = vAt.xy * vec2(0.25, 0.5), gx = dFdx(g), gy = dFdy(g), size = vec2(textureSize(uShots, 0).xy), x = gx * size, y = gy * size;
  vec3 one = tile(vOf.x), two = tile(vOf.y);
  vec4 t = textureGrad(uShots, one, gx, gy);
  if (vSide > 0.0) t = mix(t, textureGrad(uShots, two, gx, gy), vSide);
  float a = t.a * (1.0 + 0.2 * max(0.0, 0.5 * log2(max(dot(x, x), dot(y, y)))));
  a = (vOf.z == ${TWIGS} ? part(t.a * 0.999) : clamp((a - 0.42) / max(fwidth(a), 0.25) + 0.5, 0.0, 1.0)) * part(vShow);
  if (a < 0.1) discard;
  vec4 w = textureGrad(uShotWays, one, gx, gy);
  if (vSide > 0.0) w = mix(w, textureGrad(uShotWays, two, gx, gy), vSide);
  vec3 c = t.rgb / max(t.a, 0.01) / 0.9;
  w.xyz /= max(w.a, 0.01);
  highp vec3 n = vec3(w.xy * 2.0 - 1.0, 0.0);
  n.z = 1.0 - abs(n.x) - abs(n.y);
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x < 0.0 ? -1.0 : 1.0, n.y < 0.0 ? -1.0 : 1.0);
  n = normalize(vec3(vTurn.x * n.x - vTurn.y * n.y, vTurn.y * n.x + vTurn.x * n.y, n.z));
  c = mix(c, tint(c, toward(vCol, SHEET[int(vOf.z + 0.5)])), w.z);
  c *= leaflit(n, vSunny * sunlit(n, 6.0), w.z, vP);
  o = vec4(hazed(graded(c), vFog, vP), a);
}`;
export const FAR_DEPTH_FS = `#version 300 es
precision mediump float;
${FLECK}
in vec3 vAt;
flat in vec4 vOf;
uniform mediump sampler2DArray uShots;
${TILE}
void main() {
  if (fleck(2.2) || texture(uShots, tile(vOf.x)).a < 0.5) discard;
}`;
