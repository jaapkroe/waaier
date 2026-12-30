// The shaders of who lives, stands and drives along the road
// (view/actors3d.js), each as many times as there are of it, and of the
// word over the finish (view/letters3d.js).
import { EX, liftOf } from '../../engine/seen.js';
import { FIXED_AT, JOINTS, PAINTS, fixed } from '../models3d.js';
import { SUNLIT } from '../shadows.js';
import { CLOUDS, CURVE, GRADED, HAZE, HAZED, LIGHT, SCENE, SKY_AT } from './scene.js';

const f3 = v => v.toFixed(3), J = Object.fromEntries(JOINTS.map((k, i) => [k, i]));
// What one has besides its model, as bits of aHow.z: a cap, long hair, horns (of someone a beard, or a tail of hair); lying down; bare shins and bare forearms.
export const HAS = { hat: 1, long: 2, horns: 4, lies: 8, shins: 16, sleeves: 32 };
// How someone stands (aHow.w).
export const POSES = ['stand', 'wave', 'clap', 'cheer', 'hold'];

// What each of them has, 12 numbers and four colours (actors3d.js's ROW).
const EACH = `
layout(location = 3) in vec4 aAt;   // where it stands, and how big it is
layout(location = 4) in vec4 aHow;  // the way it looks (rad from the north), its seed, what it has (HAS); of a car how far it has driven, m,
                                    // of a bird its wings, -1..1, of someone the pose, of the arch half its width
layout(location = 5) in vec4 aLean; // how the ground rises, m a m to the east and the north; how far it is there, 0..1; 1: on a road, which lies higher
`;
// From where it stands, seen from the eye; and where an animal is on its way
// (goes): now and then it walks `walks` m on and turns round, and later goes
// back; one that swims drifts about. along: m from its place, round: how far
// it has turned; gives how much it walks just now, 0..1.
const STAND = `
const float EX = ${f3(EX)};
float part(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
float goes(vec4 how, float walks, bool swims, out vec2 along, out float round) {
  float seed = how.y, own = fract(seed * 91.7), u = fract(uTime / (80.0 + 60.0 * own) + seed * 7.0);
  along = vec2(0.0);
  round = 0.0;
  if ((int(how.z + 0.5) & ${HAS.lies}) != 0) return 0.0;
  if (swims) {
    along = 0.55 * vec2(sin(uTime * 0.11 + seed * 40.0), cos(uTime * 0.083 + own * 50.0));
    round = 0.5 * sin(uTime * 0.07 + seed * 20.0);
    return 0.0;
  }
  if (walks == 0.0) return 0.0;
  along = vec2(sin(how.x), cos(how.x)) * walks * (part(0.40, 0.45, u) - part(0.90, 0.95, u));
  round = 3.14159 * (smoothstep(0.45, 0.49, u) + smoothstep(0.95, 1.0, u));
  return part(0.38, 0.40, u) * (1.0 - part(0.49, 0.51, u)) + part(0.88, 0.90, u);
}
vec3 stand(vec4 at, vec2 along, vec4 lean) {
  vec3 b = vec3(at.xy + along - uCam.xy, uBase + (at.z - uBase) * EX - uCam.z + dot(lean.xy, along));
  b.z += lean.w * 0.1 * ${liftOf('length(b)')};
  return b;
}`;

export const ACTOR_VS = `#version 300 es
${SCENE}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec4 aOf;   // its paint + 32 x its joint, and the joint's point (models3d.js)
${EACH}
layout(location = 6) in vec4 aA;    // its own colours
layout(location = 7) in vec4 aB;
layout(location = 8) in vec4 aC;
layout(location = 9) in vec4 aD;
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform float uFar;   // m: none is drawn beyond; as the sun sees them 1e6: half there is all there
uniform vec4 uHead;   // models3d.js's head
uniform vec4 uWays;   // m it walks at a time; how much of the time its nose is in the grass; whether it swims; how high its belly is, m
uniform float uTall;  // m
out vec4 vCol;        // its paint, and how much that shines
out highp vec3 vOn;   // where on it, m
out highp vec3 vN;
out highp vec3 vP;
out float vAo;
out float vSunny;     // how much of the sun the clouds let through
out float vFog;
flat out float vThere; // how far it is there, 0..1
flat out float vSeed;
flat out float vOwn;  // 1: the paint is its coat; 2: what someone wears below it
flat out vec3 vPatch; // its second colour
flat out float vLit;  // 1: the lamp of one that drives
const vec4 FIXED[${fixed.length}] = vec4[](${fixed.map(c => `vec4(${c.map(f3)})`)});
${HAZE}
${CURVE}
${CLOUDS}
${STAND}
void spin(inout vec2 v, float a) { float c = cos(a), s = sin(a); v = vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
// About the axis across it (x), that along it (y) and the upright one (z), a point and what it faces.
void nod(inout vec3 p, inout vec3 n, vec3 at, float a) { p -= at; spin(p.yz, a); spin(n.yz, a); p += at; }
void roll(inout vec3 p, inout vec3 n, vec3 at, float a) { p -= at; spin(p.xz, a); spin(n.xz, a); p += at; }
void yaw(inout vec3 p, inout vec3 n, vec3 at, float a) { p -= at; spin(p.xy, a); spin(n.xy, a); p += at; }
void main() {
  int of = int(aOf.x + 0.5), paint = of & 31, joint = of >> 5, has = int(aHow.z + 0.5);
  float seed = aHow.y, own = fract(seed * 91.7), t = uTime, turned = aHow.x;
  vec3 p = aPos, n = aN, at = aOf.yzw;
  float e = at.x < 0.0 ? -1.0 : 1.0;
  vec2 along = vec2(0.0);
  float up = 0.0;
  bool lies = (has & ${HAS.lies}) != 0;
  if (uWays.y > 0.0) {
    // It stands with its nose in the grass, and now and then looks up or walks on.
    float round, on = goes(aHow, uWays.x, uWays.z > 0.5, along, round);
    turned += round;
    float looks = sin(t * 0.21 + seed * 60.0) + 0.6 * sin(t * 0.083 + own * 40.0);
    float down = lies ? 0.0 : (1.0 - on) * smoothstep(-0.25, 0.25, uWays.y * 3.2 - 1.6 - looks);
    if (joint == ${J.head} || joint == ${J.horns}) {
      vec3 q = vec3(0.0, uHead.xy);
      p.yz = q.yz + (p.yz - q.yz) * (1.0 + uHead.w * down);
      nod(p, n, q, -uHead.z * down * (1.0 - 0.04 * sin(t * 3.0 + seed * 50.0)));
      yaw(p, n, q, 0.35 * sin(t * 0.4 + seed * 30.0) * (1.0 - 0.6 * down));
    } else if (joint == ${J.tail}) roll(p, n, at, 0.5 * sin(t * 2.6 + seed * 70.0) * smoothstep(0.1, 0.8, sin(t * 0.37 + own * 30.0)));
    else if (joint == ${J.legA} || joint == ${J.legB}) {
      if (lies) p.z *= 0.12; else nod(p, n, at, (joint == ${J.legA} ? 0.34 : -0.34) * on * sin(t * 4.2 + seed * 9.0));
    }
    if (lies && joint != ${J.legA} && joint != ${J.legB}) p.z -= uWays.w * 1.03;
    if (uWays.z > 0.5) up = 0.012 * sin(t * 1.7 + seed * 30.0);
  }
  if (joint == ${J.arm} || joint == ${J.fore}) {
    int pose = int(aHow.w + 0.5);
    float beat = t * (6.0 + 2.5 * own) + seed * 40.0, a = 0.06 + 0.05 * sin(t * 0.7 + seed * 20.0), b = 0.07, bend = 0.2, in_ = 0.0, sway = 0.0;
    bool one = pose == 1 && e > 0.0;
    if (pose == 0 && own > 0.45) { a = 0.32; bend = 1.75; in_ = 0.95; } // arms crossed
    else if (one) { a = 0.25; b = 2.35; sway = 0.55 * sin(beat); bend = 0.1; }
    else if (pose == 2) { a = 0.55; bend = 1.45; in_ = 0.42 + 0.24 * sin(beat * 1.5); }
    else if (pose == 3) { a = 2.65 + 0.28 * sin(beat); b = -0.34 - 0.1 * own; bend = 0.3 + 0.25 * sin(beat + 1.0); }
    else if (pose == 4) { a = 0.75; bend = 0.95; in_ = e > 0.0 ? 0.0 : 1.0; }
    if (joint == ${J.fore}) {
      vec3 q = vec3(e * uHead.z, -0.01, uHead.w);
      nod(p, n, q, bend);
      yaw(p, n, q, e * in_);
      roll(p, n, q, sway);
    }
    vec3 s = vec3(e * uHead.x, 0.0, uHead.y);
    nod(p, n, s, a);
    roll(p, n, s, e * b);
  }
  if (joint == ${J.wheel}) nod(p, n, at, -aHow.w / at.z);
  if (joint == ${J.cloth}) {
    // It streams the way the wind goes, the flatter the harder that blows, and beats with it; without much it hangs by its stick.
    float hard = length(uGale.xy), lift = atan(0.9 * hard * hard, 1.0), u = at.x, beat = t * (5.0 + 2.5 * hard) + seed * 40.0;
    vec2 way = normalize(uGale.xy + 1e-4), aside = vec2(-way.y, way.x);
    float turn = -turned, c2 = cos(turn), s2 = sin(turn); // on its own axes, as all else is turned below
    float wave = sin(u * 8.0 - beat) * 0.09 * u * min(1.6, 0.5 + 0.5 * hard), slope = cos(u * 8.0 - beat) * 0.7 * u + 0.09 * sin(u * 8.0 - beat);
    vec3 to = vec3(way * sin(lift), -cos(lift) * 0.92), q = to * u * at.y * (1.0 - 0.08 * u) + vec3(aside * wave, 0.0);
    // Hanging, its hem folds in under its top.
    float below = at.z - aPos.z;
    q.xy += way * below * 0.3 * cos(lift) * u;
    p = vec3(vec2(c2 * q.x + s2 * q.y, c2 * q.y - s2 * q.x) + vec2(0.1, 0.1), aPos.z + q.z);
    vec3 face = normalize(vec3(aside - way * slope, 0.15));
    n = vec3(c2 * face.x + s2 * face.y, c2 * face.y - s2 * face.x, face.z);
  }
  if (joint == ${J.wing} || joint == ${J.tip}) {
    if (joint == ${J.tip}) roll(p, n, at, e * (aHow.w * 0.55 - 0.08));
    roll(p, n, vec3(0.0), e * (0.14 + aHow.w * 0.7));
  }
  if (joint == ${J.span}) p.x += at.x * aHow.w;
  bool gone = (joint == ${J.hat} && (has & ${HAS.hat}) == 0) || (joint == ${J.long} && (has & ${HAS.long}) == 0) || (joint == ${J.horns} && (has & ${HAS.horns}) == 0);
  if (uWays.y < 0.0) { // people: some jump, all shift their weight, and look at who comes by
    turned += 0.18 * sin(t * 0.5 + seed * 20.0);
    if (joint == ${J.head} || joint == ${J.hat} || joint == ${J.long} || joint == ${J.horns}) {
      vec2 to = uCam.xy - aAt.xy;
      float w = mod(atan(to.x, to.y) - turned + 3.14159, 6.28318) - 3.14159;
      yaw(p, n, at, -clamp(w, -1.15, 1.15) * smoothstep(3.1, 2.3, abs(w)) * smoothstep(70.0, 30.0, length(to)) - 0.12 * sin(t * 0.9 + seed * 50.0));
      nod(p, n, at, 0.05 * sin(t * 0.6 + own * 30.0));
    }
    if (aHow.w > 2.5 && aHow.w < 3.5) up = 0.11 * own * max(0.0, sin(t * (6.0 + 2.5 * own) + seed * 40.0));
  }
  vOn = uWays.y < 0.0 ? aPos * (1.77 / uTall) : aPos;
  float c = cos(turned), s = sin(turned);
  p.xy = vec2(c * p.x + s * p.y, c * p.y - s * p.x);
  n.xy = vec2(c * n.x + s * n.y, c * n.y - s * n.x);
  vec3 b = stand(aAt, along, aLean);
  vFog = haze(b);
  vThere = aLean.z * (1.0 - smoothstep(uFar * 0.75, uFar, length(b)));
  b.z -= fall(b.xy);
  b += vec3(p.xy, p.z + up + dot(aLean.xy, p.xy)) * aAt.w;
  gl_Position = gone || vThere < (uFar > 1e5 ? 0.5 : 0.02) ? vec4(0.0, 0.0, -2.0, 1.0) : uM * vec4(b, 1.0);
  vP = b;
  vN = normalize(n - vec3(aLean.xy * n.z, 0.0));
  if (joint == ${J.cloth} && dot(vN, b) > 0.0) vN = -vN; // both its sides lie in one: that is lit which one sees
  vAo = mix(0.55, 1.0, smoothstep(0.0, 0.45 * uTall, aPos.z));
  if (paint == ${PAINTS.indexOf('shin')}) paint = (has & ${HAS.shins}) != 0 ? 2 : 1;
  if (paint == ${PAINTS.indexOf('sleeve')}) paint = (has & ${HAS.sleeves}) != 0 ? 2 : 0;
  vCol = paint == 0 ? vec4(aA.rgb, 0.0) : paint == 1 ? vec4(aB.rgb, 0.0) : paint == 2 ? vec4(aC.rgb, 0.0) : paint == 3 ? vec4(aD.rgb, 0.0) : FIXED[paint - ${FIXED_AT}];
  vOwn = paint == 0 ? 1.0 : paint == 1 && uWays.y < 0.0 ? 2.0 : 0.0;
  vSeed = seed;
  vSunny = shaded(aAt.xy);
  vPatch = aB.rgb;
  vLit = aLean.w > 0.5 && (paint == ${PAINTS.indexOf('lamp')} || paint == ${PAINTS.indexOf('tail')}) ? 1.0 : 0.0;
}`;

// Lit for each pixel. A coat (uCoat, actors3d.js's COATS): 1 patches of its
// second colour (aB), 2 wool, 3 long hair, 4 pale below, 5 striped in it, 6 clothes: some striped, checked or printed, all in folds. What shines shows
// the sky, more the flatter one looks along it, and the sun.
export const ACTOR_FS = `#version 300 es
precision mediump float;
${SCENE}
in vec4 vCol;
in highp vec3 vOn;
in highp vec3 vN;
in float vAo;
in float vSunny;
in float vFog;
flat in float vThere;
flat in float vSeed;
flat in float vOwn;
uniform int uCoat;
flat in vec3 vPatch;
flat in float vLit;
uniform float uShines; // how much its own paint does
uniform float uThrough; // how much light comes through it, as through a bird's feathers; that is in the open, all round
out vec4 o;
${SUNLIT}
${LIGHT}
${GRADED}
${HAZED}
${SKY_AT}
highp float hash(highp vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(highp vec3 p) {
  highp vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  highp vec3 n = normalize(vN);
  vec3 c = vCol.rgb;
  float shines = max(vCol.a, vOwn * uShines);
  if (vOwn > 0.5 && uCoat > 0) {
    highp vec3 at = vOn + vSeed * vec3(31.0, 47.0, 19.0), wide = fwidth(vOn);
    // How fine a grain one sees at all here: none finer than the pixels.
    float fine = 1.0 - smoothstep(0.015, 0.05, max(wide.x, max(wide.y, wide.z)));
    if (uCoat == 1) c = mix(c, vPatch, smoothstep(0.47, 0.485, noise(at * vec3(2.1, 1.9, 1.8)) * 0.82 + noise(at * 5.0) * 0.18));
    else if (uCoat == 2) { float w = noise(at * 17.0) - 0.5; c *= 1.0 + 0.4 * w * fine;
      n = normalize(n + 0.5 * fine * vec3(noise(at * 17.0 + 5.0) - 0.5, noise(at * 17.0 + 9.0) - 0.5, w)); }
    else if (uCoat == 3) c *= 1.0 + fine * (0.35 * noise(vec3(at.xy * 60.0, at.z * 9.0)) + 0.2 * noise(vec3(at.xy * 24.0, at.z * 5.0)) - 0.28);
    else if (uCoat == 5) {
      // Across its body and neck, and round its legs; of too far off to tell apart, the grey of both.
      highp float s = mix(vOn.z * 1.3, vOn.y + 0.25 * abs(vOn.x), smoothstep(0.62, 0.8, vOn.z)) + 0.035 * noise(at * 6.0);
      c = mix(c, vPatch, mix(0.42, smoothstep(-0.25, 0.45, sin(s * 68.0)), fine));
    } else if (uCoat == 6) {
      float of = fract(vSeed * 57.31), z = vOn.z, print = 0.0;
      if (vOwn < 1.5) {
        if (of < 0.16) print = mix(0.5, smoothstep(-0.2, 0.2, sin(z * 105.0)), fine);
        else if (of < 0.26) print = mix(0.4, 0.5 * step(0.5, fract(z * 13.0)) + 0.5 * step(0.5, fract((vOn.x + vOn.y) * 13.0)), fine);
        else if (of < 0.36) print = step(abs(z - 1.27), 0.055);
        else if (of < 0.52 && vOn.y > 0.03) { // a few words
          highp vec2 q = (vOn.xz - vec2(0.0, 1.27)) / vec2(0.085, 0.045);
          float row = floor(q.y * 1.5 + 1.5);
          if (row >= 0.0 && row < 3.0) print = step(abs(q.x), 0.55 + 0.45 * fract(vSeed * 13.7 + row * 0.37)) * step(0.3, fract(q.y * 1.5 + 1.5))
            * mix(0.7, step(0.25, fract(q.x * 3.7 + row * 0.4)), fine);
        }
        c = mix(c, dot(c, vec3(0.3, 0.6, 0.1)) > 0.45 ? vec3(0.16, 0.2, 0.3) : vec3(0.88, 0.86, 0.8), 0.9 * print);
      }
      highp vec3 q = at * vec3(17.0, 17.0, 10.0);
      float fold = noise(q) - 0.5;
      c *= 1.0 + 0.12 * fold * fine;
      n = normalize(n + 0.3 * fine * vec3(noise(q + 5.0) - 0.5, noise(q + 9.0) - 0.5, fold));
    } else c = mix(c, vec3(0.86, 0.8, 0.7), (1.0 - smoothstep(-0.8, -0.35, vN.z)) * 0.8);
  }
  float s = sunlit(n, 1.0) * vSunny;
  c = graded(c * light(n, s, uThrough > 0.0 ? 1.0 : vAo, uThrough));
  if (shines > 0.0) {
    highp vec3 v = normalize(vP), r = reflect(v, n);
    float edge = pow(1.0 - clamp(-dot(v, n), 0.0, 1.0), 4.0);
    // What stands round it: over the road a dark line of trees and houses, now higher, now lower, and the sky with its clouds over that. Glass
    // shows more of it than paint does.
    float hill = 0.06 + 0.3 * noise(vec3(normalize(r.xy) * 3.0, vSeed * 9.0)), open = smoothstep(hill - 0.03, hill + 0.05 + 0.1 * (1.0 - shines), r.z);
    vec3 about = sqrt(uSky + uSun * uShine * 0.4), sky = mix(vec3(0.17, 0.2, 0.15) * about, skyAt(vec3(r.xy, max(r.z, 0.02)), 2.5), open);
    sky = mix(vec3(0.33, 0.33, 0.34) * about, sky, smoothstep(-0.06, 0.02, r.z));
    c = mix(c, sky, shines * (mix(0.08, 0.3, smoothstep(0.75, 0.9, shines)) + 0.55 * edge)) + shines * uShine * s * pow(max(dot(r, uToSun), 0.0), 90.0) * 0.7;
  }
  // Under a grey sky and a low sun they drive with their lamps on.
  c = mix(c, min(vCol.rgb * 1.5, 1.0), vLit * (1.0 - uShine * smoothstep(0.15, 0.4, uToSun.z)));
  o = vec4(hazed(min(c, 1.0), vFog * (1.0 - 0.4 * vLit), vP), vThere); // as much of each pixel (actors3d.js's draw)
}`;

// The dim patch under each of them, where little of the sky's light comes: 6 corners, no buffer of their own.
export const FOOT_VS = `#version 300 es
${SCENE}
${EACH}
layout(location = 6) in vec4 aFoot; // half as long and as wide as it is, m; how far it walks, m, and whether it swims
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform float uFar;
out vec2 vXY;
out float vDim;
${CURVE}
${STAND}
void main() {
  vec2 q = vec2(gl_VertexID == 1 || gl_VertexID == 2 || gl_VertexID == 4 ? 1.0 : -1.0, gl_VertexID == 2 || gl_VertexID > 3 ? 1.0 : -1.0);
  vec2 along;
  float round;
  goes(aHow, aFoot.z, aFoot.w > 0.5, along, round);
  float c = cos(aHow.x + round), s = sin(aHow.x + round);
  vec2 p = q * (aFoot.yx * 1.12 + 0.12) * aAt.w;
  vec3 b = stand(aAt, along + vec2(c * p.x + s * p.y, c * p.y - s * p.x), aLean);
  b.z += 0.03 * (1.0 + length(b) * 0.02) - fall(b.xy);
  vXY = q;
  vDim = 0.5 * aLean.z * (1.0 - smoothstep(uFar * 0.6, uFar, length(b)));
  gl_Position = vDim > 0.0 ? uM * vec4(b, 1.0) : vec4(0.0, 0.0, -2.0, 1.0);
}`;
export const FOOT_FS = `#version 300 es
precision mediump float;
in vec2 vXY;
in float vDim;
out vec4 o;
void main() { vec2 q = vXY * vXY; o = vec4(0.0, 0.0, 0.0, vDim * (1.0 - smoothstep(0.25, 1.0, sqrt(dot(q, q))))); }`;

// The word on the arch.
export const WORD_VS = `#version 300 es
${SCENE}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec2 aWord; // where in the picture
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
out vec3 vP;
out vec3 vN;
out highp vec2 vWord;
out float vSunny;
out float vFog;
${HAZE}
${CURVE}
${CLOUDS}
void main() {
  vec3 p = vec3(aPos.xy - uCam.xy, uBase + (aPos.z - uBase) * ${f3(EX)} - uCam.z);
  vFog = haze(p);
  p.z -= fall(p.xy);
  vP = p;
  vN = aN;
  vWord = aWord;
  vSunny = shaded(aPos.xy);
  gl_Position = uM * vec4(p, 1.0);
}`;
export const WORD_FS = `#version 300 es
precision mediump float;
${SCENE}
in vec3 vN;
in highp vec2 vWord;
in float vSunny;
in float vFog;
uniform sampler2D uWords;
${HAZED}
out vec4 o;
${SUNLIT}
${LIGHT}
${GRADED}
void main() {
  float a = texture(uWords, vWord).r;
  if (a < 0.02) discard;
  o = vec4(hazed(graded(vec3(0.93) * light(vN, sunlit(vN, 1.0) * vSunny, 1.0)), vFog, vP), a);
}`;
