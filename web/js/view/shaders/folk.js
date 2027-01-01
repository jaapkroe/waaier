// The shaders of the people along the road: folk.js's models, each as many
// times as there are of it (view/actors3d.js). What one does with the arms is
// where its hands go (REACH): the elbows follow from that.
import { HAS, PAINTS, PIECES, POSES } from '../folk.js';
import { SUNLIT } from '../shadows.js';
import { EACH, NOISE, STAND } from './actors.js';
import { CLOUDS, CURVE, GRADED, HAZE, HAZED, LIGHT, SCENE, SKY_AT } from './scene.js';

const P = Object.fromEntries(PAINTS.map((k, i) => [k, i])), POSE = Object.fromEntries(POSES.map((k, i) => [k, i]));
const rgb = c => `vec3(${[1, 3, 5].map(i => (parseInt(c.slice(i, i + 2), 16) / 255).toFixed(3)).join(', ')})`;
const list = (name, all) => `const vec3 ${name}[${all.length}] = vec3[](${all.map(rgb).join(', ')});
vec3 ${name.toLowerCase()}(float u) { return ${name}[int(fract(u) * ${all.length}.0)]; }`;
const PHONE = 'vec3(0.01, 0.45, -0.17)'; // from between the eyes, over how large one is: they look over it
const OF = `uniform highp vec4 uOf[5]; // folk.js's someone`;

export const FOLK_VS = `#version 300 es
${SCENE}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec4 aOf;   // its paint + 32 x its piece; how much it follows the arm, 1 + how much the forearm or less the head, its light
${EACH}
layout(location = 6) in vec4 aA;    // its own colours
layout(location = 7) in vec4 aB;
layout(location = 8) in vec4 aC;
layout(location = 9) in vec4 aD;
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform float uFar;   // m: none is drawn beyond; as the sun sees them 1e6: half there is all there
${OF}
flat out vec3 vCol;
flat out vec3 vInner; // what shows under an open jacket, or is printed on a shirt
flat out vec3 vHair;
flat out int vPaint;
flat out int vHas;
flat out float vSeed;
flat out float vThere;
out highp vec3 vOn;   // where on someone, standing with the arms half out, m
out highp vec3 vOnN;
out highp vec3 vN;
out highp vec3 vP;
out float vAo;
out float vSunny;
out float vFog;
${HAZE}
${CURVE}
${CLOUDS}
${STAND}
${list('HATS', ['#1d1f24', '#26324c', '#d9d6cd', '#1d1f24', '#8f2f2c', '#d9731f', '#3a4a3a', '#c7b48c', '#2c5a94'])}
${list('PACKS', ['#1e2024', '#2a3346', '#1e2024', '#4a4f45', '#2f5d78', '#6b2b2b'])}
${list('PHONES', ['#17181c', '#2c3a55', '#17181c', '#a9a59c', '#7d3f46', '#2d4a44'])}
${list('SHOES', ['#d8d6d0', '#22242a', '#4a3a2e', '#d8d6d0', '#6a6d70', '#2b3a5a', '#22242a'])}
${list('INNER', ['#d9d7d0', '#8d9298', '#2a2d33', '#d9d7d0', '#3a4a66', '#9c3a34', '#c9bda3'])}
vec3 about(vec3 p, vec3 k, float a) { float c = cos(a); return p * c + cross(k, p) * sin(a) + k * dot(k, p) * (1.0 - c); }
// Turns p and n, as far as w says, the way that brings a to b.
void bring(inout vec3 p, inout vec3 n, vec3 at, vec3 a, vec3 b, float w) {
  vec3 k = cross(a, b);
  float s = length(k), t = atan(s, dot(a, b)) * w;
  if (s < 1e-4) return;
  k /= s;
  p = at + about(p - at, k, t);
  n = about(n, k, t);
}
void main() {
  int of = int(aOf.x + 0.5), paint = of & 31, piece = of >> 5, has = int(aHow.z + 0.5), pose = int(aHow.w + 0.5);
  float seed = aHow.y, own = fract(seed * 91.7), other = fract(seed * 337.1), t = uTime, turned = aHow.x;
  float arm = aOf.y, fore = max(0.0, aOf.z - 1.0), head = max(0.0, 1.0 - aOf.z);
  vec3 p = aPos, n = aN, shoulder = uOf[0].xyz, elbow = uOf[1].xyz, wrist = uOf[2].xyz;
  float tall = uOf[2].w, k = tall / 1.78, hem = uOf[0].w, chest = smoothstep(hem, shoulder.z, p.z);
  // No two as thick in their clothes, and each stands with its feet its own way apart, its weight on one leg.
  if (paint == ${P.a} && head == 0.0) p += n * (0.016 * fract(seed * 71.3) - 0.004) * (1.0 - 0.7 * arm) * k;
  // The hair lies flat under a cap.
  if (paint == ${P.d} && (has & ${HAS.cap}) != 0) p -= n * 0.016 * k * smoothstep(uOf[3].z + 0.02, uOf[3].z + 0.06, p.z);
  float low = 1.0 - smoothstep(0.0, hem, p.z);
  p.x *= 1.0 + 0.45 * (fract(seed * 53.9) - 0.35) * low;
  p.y += (p.x > 0.0 ? 1.0 : -1.0) * 0.1 * (other - 0.5) * low * k;
  // The nearer who rides comes, the more they do; till then they wait.
  vec2 to = uCam.xy - aAt.xy;
  float off = length(to), on = smoothstep(75.0, 30.0, off - 22.0 * own);
  float pace = 6.0 + 3.0 * own, beat = t * pace + seed * 40.0;
  if (arm > 0.0) {
    // Where the wrist is, m from the middle under the shoulders, and where the elbow points to.
    float e = p.x < 0.0 ? -1.0 : 1.0, breath = 0.006 * sin(t * 1.5 + seed * 30.0);
    vec3 hand = vec3(0.245, 0.05, -0.5), out_ = vec3(0.3, -1.0, 0.0);
    float rest = pose != ${POSE.stand} ? 0.45 + 0.55 * fract(seed * 19.3) : fract(seed * 19.3); // no one waves out of folded arms
    if (rest < 0.3) { hand = vec3(-0.02, 0.175 + 0.03 * e, -0.25 + 0.03 * e); out_ = vec3(0.9, -0.3, -0.7); } // folded
    else if (rest < 0.52) { hand = vec3(0.205, 0.1, -0.43); out_ = vec3(0.7, -0.8, 0.0); } // in the pockets
    else if (rest < 0.62) { hand = vec3(0.21, 0.03, -0.4); out_ = vec3(1.0, -0.5, 0.1); } // on the hips
    else if (rest < 0.78) { hand = vec3(0.045, 0.24, -0.37); out_ = vec3(0.6, -0.5, -0.5); } // before them
    hand.z += breath;
    vec3 does = hand, way = out_;
    if (pose == ${POSE.clap}) { does = vec3(0.045 + 0.095 * (0.5 + 0.5 * sin(beat * 2.2)), 0.31, -0.17 + 0.05 * sin(t * 0.8 + seed * 9.0) + 0.1 * other);
      way = vec3(0.6, -0.2, -0.8); }
    else if (pose == ${POSE.cheer} && (e > 0.0 || own > 0.45)) {
      does = vec3(0.27, 0.1 + 0.05 * sin(beat), 0.4 + 0.07 * sin(beat + e)); way = vec3(1.0, 0.25, 0.0); }
    else if (pose == ${POSE.wave} && e > 0.0) { does = vec3(0.31 + 0.12 * sin(beat), 0.12, 0.33); way = vec3(1.0, -0.2, -0.4); }
    else if (pose == ${POSE.film}) { does = vec3(e > 0.0 ? 0.065 : 0.045, 0.34, (uOf[3].z - shoulder.z) / k - (e > 0.0 ? 0.28 : 0.3)); way = vec3(0.45, -0.1, -0.9); }
    float much = pose == ${POSE.stand} ? 0.0 : pose == ${POSE.film} ? 1.0 : on;
    if (pose == ${POSE.hold}) { much = e > 0.0 ? 1.0 : 0.0; does = vec3(0.2, 0.23, -0.24); way = vec3(0.7, -0.4, -0.6); }
    vec3 goes_ = mix(hand, does, much);
    goes_ = vec3(goes_.x + 0.1 * (1.0 - abs(2.0 * much - 1.0)), goes_.yz) * k + vec3(0.0, shoulder.yz);
    way = normalize(mix(out_, way, much));
    // From there the elbow: both bones as long as they are.
    float a = distance(shoulder, elbow), b = distance(elbow, wrist);
    vec3 d = goes_ - shoulder;
    float r = clamp(length(d), 0.1, 0.995 * (a + b)), u = (a * a - b * b + r * r) / (2.0 * r);
    d = normalize(d);
    vec3 bend = d * u + normalize(way - d * dot(way, d)) * sqrt(max(a * a - u * u, 0.0)), rest1 = normalize(elbow - shoulder), up1 = normalize(bend);
    vec3 fore1 = normalize(d * r - bend), fore0 = normalize(wrist - elbow), none = vec3(0.0);
    p.x *= e;
    n.x *= e;
    // The forearm first, where it is before the arm turns.
    vec3 first = fore1;
    bring(first, none, vec3(0.0), up1, rest1, 1.0);
    bring(p, n, elbow, fore0, first, fore);
    bring(p, n, shoulder, rest1, up1, arm);
    p += arm * vec3(-0.022, 0.0, 0.05 * max(up1.z, 0.0) - 0.014) * k; // the shoulder goes along
    p.x *= e;
    n.x *= e;
    chest = max(chest, arm);
  }
  if (piece == ${PIECES.indexOf('phone')}) { p = (own < 0.5 ? p : vec3(p.z, p.y, -p.x)) + ${PHONE} * k + vec3(0.0, 0.0, uOf[3].z); chest = 1.0; }
  // They look at who comes by, with the shoulders a little too, who films with all of them, and shift their weight; some jump.
  turned += 0.1 * sin(t * 0.31 + seed * 20.0);
  float look = mod(atan(to.x, to.y) - turned + 3.14159, 6.28318) - 3.14159,
    sees = clamp(look, -1.5, 1.5) * smoothstep(3.1, 2.3, abs(look)) * smoothstep(90.0, 55.0, off), all = pose == ${POSE.film} ? 0.85 : 0.2;
  turned += all * sees;
  sees = (1.0 - all) * sees + 0.14 * sin(t * 0.6 + seed * 50.0);
  if (head > 0.0) {
    vec3 neck = uOf[4].xyz;
    p = neck + about(p - neck, vec3(1.0, 0.0, 0.0), head * (0.05 * sin(t * 0.5 + own * 30.0) - 0.04));
    p = neck + about(p - neck, vec3(0.0, 0.0, 1.0), -0.62 * sees * head);
    n = about(n, vec3(0.0, 0.0, 1.0), -0.62 * sees * head);
  }
  float with_ = -0.38 * sees * chest;
  p = about(p, vec3(0.0, 0.0, 1.0), with_);
  n = about(n, vec3(0.0, 0.0, 1.0), with_);
  float sway = (0.05 * (other - 0.5) + 0.012 * sin(t * 0.45 + seed * 20.0)) * k, by = clamp(p.z / hem, 0.0, 1.0);
  p.x += sway * (by - 0.55 * clamp((p.z - hem) / (shoulder.z - hem), 0.0, 1.0));
  float up = pose == ${POSE.cheer} ? 0.1 * on * step(0.6, own) * max(0.0, sin(beat)) : 0.0;

  vOn = aPos;
  vOnN = aN;
  float c = cos(turned), s = sin(turned);
  p.xy = vec2(c * p.x + s * p.y, c * p.y - s * p.x);
  n.xy = vec2(c * n.x + s * n.y, c * n.y - s * n.x);
  vec3 b = stand(aAt, vec2(0.0), aLean);
  vFog = haze(b);
  vThere = aLean.z * (1.0 - smoothstep(uFar * 0.75, uFar, length(b)));
  b.z -= fall(b.xy);
  b += vec3(p.xy, p.z + up) * aAt.w;
  bool gone = piece > 0 && (has & (1 << piece)) == 0;
  gl_Position = gone || vThere < (uFar > 1e5 ? 0.5 : 0.02) ? vec4(0.0, 0.0, -2.0, 1.0) : uM * vec4(b, 1.0);
  vP = b;
  vN = n;
  vAo = mix(0.3, 1.0, aOf.w) * mix(0.72, 1.0, smoothstep(0.0, 0.5, aPos.z));
  vSunny = shaded(aAt.xy);
  if (paint == ${P.sleeve}) paint = (has & ${HAS.baresleeve}) != 0 ? ${P.c} : ${P.a};
  if (paint == ${P.shin}) paint = (has & ${HAS.bareleg}) != 0 ? ${P.c} : ${P.b};
  if (paint == ${P.d} && piece == 0 && (has & ${HAS.cap}) != 0) paint = ${P.hat};
  vCol = paint == ${P.a} ? aA.rgb : paint == ${P.b} ? aB.rgb : paint == ${P.c} ? aC.rgb : paint == ${P.d} ? aD.rgb
    : paint == ${P.hat} ? ((has & ${HAS.brim}) != 0 ? vec3(0.8, 0.74, 0.6) * (0.85 + 0.2 * own) : hats(seed * 83.1)) : paint == ${P.pack} ? packs(seed * 47.7)
    : paint == ${P.shoe} ? shoes(seed * 61.9) : paint == ${P.eye} ? vec3(0.72, 0.7, 0.67) : phones(seed * 29.3);
  vInner = inner(seed * 29.3);
  vHair = aD.rgb;
  vPaint = paint;
  vHas = has;
  vSeed = seed;
}`;

// Each pixel by where on someone it lies: a face, what a jacket or a shirt has on it, the folds of cloth, the strands of hair. What is finer than
// the pixels fades into what it is on the whole (fine).
export const FOLK_FS = `#version 300 es
precision mediump float;
${SCENE}
flat in vec3 vCol;
flat in vec3 vInner;
flat in vec3 vHair;
flat in int vPaint;
flat in int vHas;
flat in highp float vSeed;
flat in float vThere;
in highp vec3 vOn;
in highp vec3 vOnN;
in highp vec3 vN;
in float vAo;
in float vSunny;
in float vFog;
${OF}
out vec4 o;
${SUNLIT}
${LIGHT}
${GRADED}
${HAZED}
${SKY_AT}
${NOISE}
bool has(int what) { return (vHas & what) != 0; }
float in_(float d, float w) { return clamp(0.5 - d / w, 0.0, 1.0); }
float line_(float x, float half_, float w) { return clamp((half_ - abs(x)) / w + 0.5, 0.0, min(1.0, 2.0 * half_ / w)); }
float bell(float x) { return exp(-x * x); }
float oval(highp vec2 p, vec2 r, float w) { highp float l = length(p / r); return in_((l - 1.0) * min(r.x, r.y), w); }
void main() {
  highp vec3 n = normalize(vN), on = vOn, f = normalize(vOnN);
  float k = uOf[2].w / 1.78;
  highp float w = max(length(fwidth(vOn)) * 0.7, 1e-5);
  float fine = 1.0 - smoothstep(0.006, 0.03, w), gloss = 0.0, through = 0.0;
  vec3 c = vCol;
  highp vec3 at = on / k + vSeed * vec3(31.0, 47.0, 19.0);
  float own = fract(vSeed * 57.31), two = fract(vSeed * 23.17);
  if (vPaint == ${P.a} || vPaint == ${P.b}) {
    bool top = vPaint == ${P.a}, jacket = has(${HAS.collar}) || (has(${HAS.hood}) && own > 0.3);
    highp float z = (on.z - uOf[0].w) / (uOf[0].z - uOf[0].w), x = on.x / k; // 0 at its hem, 1 at the shoulders
    bool body = abs(on.x) < uOf[0].x * 0.98;
    float seam = 0.0;
    if (top && jacket) {
      if (two < 0.22 && z > 0.72) c = mix(c, c * 0.45 + 0.04, in_(0.74 - z, w * 2.0));
      // Down its front a zip, or open over what one wears below it; and its pockets.
      float under = 0.0, pocket = 0.0;
      if (f.y > 0.15 && body) {
        bool open_ = has(${HAS.open});
        float gap = open_ ? 0.03 + 0.05 * clamp(1.0 - abs(z - 0.55), 0.0, 1.0) + 0.012 * sin(z * 9.0 + vSeed * 50.0) : 0.0;
        if (open_) under = in_(abs(x) - gap, w);
        c = mix(c, vInner, under);
        pocket = 0.6 * (open_ ? line_(abs(x) - gap - 0.004, 0.006, w) : line_(x, 0.0035, w));
        highp vec2 q = vec2(abs(x) - 0.105, on.z / k - uOf[0].w / k - 0.13);
        pocket = max(pocket, 0.5 * line_(q.x + 0.3 * q.y, 0.003, w) * step(abs(q.y), 0.065));
      }
      if (has(${HAS.padded})) { // seams round it, and full between them
        highp float q = on.z / k / 0.062 + 0.12 * sin(x * 21.0), r = fract(q) - 0.5;
        seam = 0.55 * line_(r * 0.062, 0.003, w) * step(z, 1.02);
        n = normalize(n + vec3(0.0, 0.0, 0.75 * r * fine * step(z, 1.05) * (1.0 - under)));
        gloss = 0.25 * (1.0 - under);
      }
      seam = max(seam, pocket) * (1.0 - under);
    } else if (top) {
      vec3 print = dot(c, vec3(0.3, 0.6, 0.1)) > 0.45 ? vec3(0.13, 0.17, 0.27) : vec3(0.82, 0.8, 0.75);
      if (own < 0.07) c = mix(c, print, 0.85 * mix(0.35, smoothstep(0.15, 0.3, abs(fract(on.z / k / 0.055) - 0.5)), fine) * step(z, 0.95));
      else if (own < 0.13) { // checked, with a row of buttons
        highp vec2 q = vec2(on.x + on.y * 0.5, on.z) / k / 0.075;
        c *= mix(0.72, (1.0 - 0.38 * step(0.5, fract(q.x))) * (1.0 - 0.38 * step(0.5, fract(q.y))), fine);
        if (f.y > 0.2) seam = 0.4 * line_(x, 0.002, w);
      } else if (own < 0.36 && f.y > 0.3) { // something on its chest
        highp vec2 q = vec2(x, on.z / k - uOf[0].z / k + 0.13);
        float mark = two < 0.5 ? in_(max(abs(q.x) - 0.09 - 0.02 * sin(q.y * 90.0), abs(q.y) - 0.022), w)
      : in_(length(q) - 0.055, w) * (0.35 + 0.65 * step(0.45, noise(vec3(q * 46.0, vSeed * 90.0))));
        c = mix(c, mix(print, vInner, 0.4), 0.85 * mark);
      }
    } else {
      // Denim is paler where it wears; other trousers have a crease.
      if (has(${HAS.jeans})) {
        float worn = bell((on.z - uOf[1].w - 0.14 * k) / (0.2 * k)) * smoothstep(0.0, 0.9, f.y);
        c = c * (1.0 + 0.3 * worn) + 0.03 * worn;
        c *= 1.0 + 0.16 * fine * (noise(at * 260.0) - 0.5);
      }
      seam = 0.4 * line_(on.y / k + 0.01, 0.002, w) * step(0.5, abs(f.x));
    }
    if (top && has(${HAS.pack}) && f.y > -0.2 && z > 0.45 && body) { // its straps
      float strap = in_(abs(abs(x) - 0.085 - 0.09 * max(0.0, 0.85 - z)) - 0.019, w);
      c = mix(c, vec3(0.07, 0.072, 0.08), strap);
      seam *= 1.0 - strap;
    }
    // Folds: across it, more about the elbows, the knees and over the shoes.
    highp vec3 q = at * (top ? vec3(8.0, 8.0, 15.0) : vec3(9.0, 9.0, 13.0));
    float bend = top ? exp(-dot(vec3(abs(on.x), on.yz) - uOf[1].xyz, vec3(abs(on.x), on.yz) - uOf[1].xyz) / 0.02) : bell((on.z - uOf[1].w) / 0.09) + bell((on.z - 0.14) / 0.07);
    float much = (0.26 + 0.5 * bend) * (1.0 - smoothstep(0.02, 0.06, w)) * (has(${HAS.padded}) && top ? 0.5 : 1.0);
    vec3 fold = vec3(noise(q), noise(q + 17.0), noise(q + 31.0)) + 0.5 * vec3(noise(q * 2.3), noise(q * 2.3 + 11.0), noise(q * 2.3 + 23.0)) - 0.75;
    n = normalize(n + much * fold);
    c *= 1.0 + 0.16 * much * fold.z;
    c *= 1.0 - seam;
  } else if (vPaint == ${P.c}) {
    highp vec3 q = (on - uOf[3].xyz) / k;
    highp float x = abs(on.x) / k - uOf[3].x / k, y = q.y;
    if (on.z > uOf[4].z - 0.02) {
      float lips = (uOf[3].w - uOf[3].z) / k, ahead_ = smoothstep(-0.075, -0.045, y);
      // Redder in the cheeks, the nose and the ears, and darker round the eyes.
      float red = oval(vec2(x - 0.014, q.z + 0.042), vec2(0.03, 0.022), 0.03) + oval(vec2(on.x / k, q.z + 0.036), vec2(0.017, 0.016), 0.015) + (1.0 - ahead_) * 0.5;
      c *= mix(vec3(1.0), vec3(1.05, 0.86, 0.82), clamp(red, 0.0, 1.0) * 0.6);
      c *= 1.0 - 0.3 * ahead_ * oval(vec2(x, q.z - 0.002), vec2(0.026, 0.017), 0.02);
      float stubble = ahead_ * smoothstep(lips + 0.03, lips + 0.018, q.z) * (1.0 - 0.8 * oval(vec2(on.x / k, q.z - lips), vec2(0.027, 0.0085), 0.006))
        + (1.0 - ahead_) * smoothstep(-0.11, -0.085, y) * smoothstep(0.0, -0.02, q.z) * step(lips - 0.05, q.z);
      stubble *= smoothstep(lips - 0.075, lips - 0.045, q.z) * smoothstep(0.012, 0.03, length(vec2(x - 0.02, q.z + 0.045)));
      if (has(${HAS.beard})) c = mix(c, vHair * (0.8 + 0.4 * noise(at * vec3(300.0, 300.0, 120.0))), clamp(stubble, 0.0, 1.0) * (two < 0.5 ? 0.85 : 0.4));
      if (ahead_ > 0.0) {
        c = mix(c, c * vec3(0.82, 0.52, 0.5), 0.75 * oval(vec2(on.x / k, q.z - lips), vec2(0.0245, 0.0075), 0.003 + w));
        c *= 1.0 - 0.55 * oval(vec2(on.x / k, q.z - lips - 0.05 * on.x * on.x / k / k * 8.0), vec2(0.023, 0.0013), 0.001 + w);
        c = mix(c, vHair * 0.75, 0.75 * oval(vec2(x - 0.002, q.z - 0.0225 + 5.0 * x * x + 0.1 * x), vec2(0.0195, 0.0036), 0.002 + w));
        c *= 1.0 - 0.6 * oval(vec2(x, q.z - 0.0062 + 9.0 * x * x), vec2(0.0165, 0.0018), 0.001 + w); // the lashes
      }
    } else if (w < 0.006) c *= 1.0 - 0.1 * noise(at * 60.0);
  } else if (vPaint == ${P.d}) {
    float strand = noise(vec3(at.xy * 130.0, at.z * 14.0)) * 0.6 + noise(vec3(at.xy * 46.0, at.z * 6.0)) * 0.4;
    c *= mix(1.0, 0.55 + 0.9 * strand, 1.0 - smoothstep(0.004, 0.02, w));
    n = normalize(n + 0.35 * fine * vec3(strand - 0.5, 0.5 - strand, 0.0));
    gloss = 0.12;
  } else if (vPaint == ${P.eye}) {
    highp vec2 q = vec2(abs(on.x) - uOf[3].x, on.z - uOf[3].z) / k;
    c = mix(c, mix(vec3(0.16, 0.1, 0.06), vec3(0.2, 0.3, 0.36), step(0.6, own)), oval(q, vec2(0.0062), 0.001 + w));
    c = mix(c, vec3(0.02), oval(q, vec2(0.0028), 0.001 + w));
    c *= 1.0 - 0.5 * smoothstep(0.002, 0.008, q.y);
    gloss = 0.3;
  } else if (vPaint == ${P.pack}) c *= 0.85 + 0.3 * step(0.0, on.z - uOf[0].z + 0.16 * k) - 0.5 * line_(on.z - uOf[0].z + 0.16 * k, 0.004, w);
  else if (vPaint == ${P.shoe}) c *= 1.0 - 0.4 * line_(on.z - 0.03, 0.002, w);
  else if (vPaint == ${P.phone}) {
    // Its case, with the lenses in a corner.
    highp vec2 q = abs(on.xz - vec2(0.017, 0.052)) - vec2(0.012, 0.015);
    c = mix(c, vec3(0.02), in_(max(q.x, q.y), 0.001 + w));
    gloss = 0.4;
  }
  if ((vPaint == ${P.c} || vPaint == ${P.eye} || vPaint == ${P.d}) && has(${HAS.glasses | HAS.shades}) && on.z > uOf[4].z && w < 0.02) {
    // Glasses, painted where they lie before the eyes, and their arms back to the ears.
    highp vec3 q = (on - uOf[3].xyz) / k;
    highp float x = abs(on.x) / k - uOf[3].x / k;
    highp vec2 g = abs(vec2(x - 0.001, q.z + 0.003 + 0.1 * x)) - vec2(0.0245, 0.0165) + 0.011;
    float d = length(max(g, 0.0)) + min(max(g.x, g.y), 0.0) - 0.011, lens_ = in_(d, 0.001 + w) * step(-0.05, q.y), rim = line_(d, 0.0016, w) * step(-0.05, q.y),
      arm = max(line_(q.z - 0.008, 0.0018, w) * step(q.y, -0.02) * step(-0.1, q.y) * step(0.02, x), line_(q.z - 0.004, 0.0018, w) * step(abs(on.x) / k, 0.012) * step(-0.03, q.y));
    bool dark = has(${HAS.shades});
    if (vPaint != ${P.d}) { c = mix(c, vec3(0.03, 0.032, 0.038), lens_ * (dark ? 0.94 : 0.08)); gloss = max(gloss, lens_ * (dark ? 0.55 : 0.12)); }
    c = mix(c, vec3(0.05), max(rim, arm));
  }
  float s = sunlit(n, 1.0) * vSunny;
  vec3 lit = light(n, s, vAo, through);
  // Skin and cloth take some of the light round their edge, and skin glows where the sun just leaves it.
  highp vec3 v = normalize(vP);
  float edge = pow(1.0 - clamp(-dot(v, n), 0.0, 1.0), 3.0);
  if (vPaint == ${P.c}) lit *= vec3(1.0 + 0.1 * edge, 1.0, 1.0);
  else lit *= 1.0 + 0.16 * edge * vAo;
  c = graded(c * lit);
  if (gloss > 0.0) {
    highp vec3 r = reflect(v, n);
    c = mix(c, skyAt(vec3(r.xy, max(r.z, 0.03)), 2.5) * smoothstep(-0.2, 0.25, r.z), gloss * (0.06 + 0.5 * edge)) + gloss * uShine * s * pow(max(dot(r, uToSun), 0.0), 24.0) * 0.35;
  }
  o = vec4(hazed(min(c, 1.0), vFog, vP), vThere);
}`;
