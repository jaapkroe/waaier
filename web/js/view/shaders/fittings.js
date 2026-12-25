// The windows, doors and small things of the 3D world (view/fittings3d.js),
// each one of a few models. Of a window all but its sill and shutters lies in
// one flat face: how deep it sits in its wall, its frame, bars and panes, the
// curtains and the room behind, and what of the sky its glass shows are
// worked out for each pixel, by where one looks from. docs/world3d.md, "Fittings".
import { EX } from '../../engine/seen.js';
import { OPENING, STUFF, SURROUNDS } from '../../engine/fittings.js';
import { SIGNS } from '../../engine/looks.js';
import { SUNLIT } from '../shadows.js';
import { CLOUDS, CURVE, GRADED, HAZE, HAZED, LIGHT, SCENE, SKY_AT } from './scene.js';

// The words of shops (view/fittings3d.js): so many rows of ROW pixels, WORDS_W wide.
export const ROWS = SIGNS.all, ROW = 64, WORDS_W = 1024;
const f3 = v => v.toFixed(3);
const rgb = c => `vec3(${[1, 3, 5].map(i => f3(parseInt(c.slice(i, i + 2), 16) / 255))})`;

// What each has (engine/fittings.js's Fits): sizes in steps of 5 mm, turns in 65536ths.
const EACH = `
layout(location = 0) in vec3 aPos;   // on the model
layout(location = 1) in vec4 aN;     // the way it faces there; of a window which part it is: 0 its face, 1 its sill, 2 and 3 its shutters
layout(location = 3) in vec3 aAt;
layout(location = 4) in vec4 aSize;
layout(location = 5) in vec4 aA;
layout(location = 6) in vec4 aB;
layout(location = 7) in uvec2 aOf;
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform float uFar; // m: none is seen beyond
const float TURN = 6.2831853 / 65536.0;
vec3 stand() { return vec3(aAt.xy - uCam.xy, uBase + (aAt.z - uBase) * ${f3(EX)} - uCam.z); }
// How much of it is there, by how far it is: it comes over the last stretch, not all at once.
float there(vec3 b) { return clamp((uFar - length(b)) / (0.15 * uFar), 0.0, 1.0); }`;

export const WINDOW_VS = `#version 300 es
${SCENE}
${EACH}
out highp vec3 vP;
out highp vec2 vAt;    // where on it: m to the right of its middle and up from its sill
out highp vec3 vN;
flat out highp vec2 vAlong; // the way its wall runs
flat out highp vec3 vSize;  // half its width, its height, how deep it is
flat out vec4 vFrame;       // and how wide the band round it is, m
flat out vec4 vLeaf;        // and how much of it is there: far off it goes over into its wall
flat out vec3 vWall;
flat out ivec3 vWhat;       // which of OPENINGS, of SURROUNDS, which part
flat out float vSeed;
flat out float vSunny;
out float vFog;
${HAZE}
${CURVE}
${CLOUDS}
void main() {
  highp vec3 b = stand();
  float turn = aSize.w * TURN, l = aSize.x * 0.005, deep = aSize.y * 0.005, h = aSize.z * 0.005, band = aA.a * 0.5;
  int what = int(aOf.y & 255u), round_ = int(aB.a * 255.0 + 0.5), part = int(aN.w + 0.5);
  bool goes = what >= ${OPENING.door} && what != ${OPENING.glazed}; // down to the floor: a step, not a sill
  // m along the wall, out of it, and up.
  vec3 p;
  if (part == 0) p = vec3(aPos.x * (l + 2.0 * band), 0.012, mix(goes || band == 0.0 ? 0.0 : -band, h + band, aPos.z));
  else if (part == 1) {
    float out_ = goes ? 0.02 : 0.075;
    p = vec3(aPos.x * (l + 2.0 * band + (goes ? 0.0 : 0.1)), aPos.y * out_, (aPos.z - 1.0) * (goes ? 0.02 : 0.065) + aPos.y * -0.012 * aPos.z);
    if (what == ${OPENING.clock} || what == ${OPENING.louvre} || what == ${OPENING.leaded}) p *= 0.0;
  } else {
    float s = part == 2 ? -1.0 : 1.0;
    p = vec3(s * (l * 0.75 + band + 0.03) + aPos.x * l * 0.5, 0.01 + aPos.y * 0.04, aPos.z * h);
  }
  highp vec2 along = vec2(cos(turn), sin(turn)), out2 = vec2(along.y, -along.x);
  float is = there(b);
  vFog = haze(b);
  b.z -= fall(b.xy);
  // What stands out in the sun of it, and what lies in the wall: nearer the wall when far off, so that it never lies in it.
  b += vec3(along * p.x + out2 * (p.y + 0.0006 * length(b)), p.z);
  gl_Position = is <= 0.0 ? vec4(0.0, 0.0, -2.0, 1.0) : uM * vec4(b, 1.0);
  vP = b;
  vAt = p.xz;
  vN = vec3(along * aN.x + out2 * aN.y, aN.z);
  vAlong = along;
  vSize = vec3(0.5 * l, h, deep);
  vFrame = vec4(aA.rgb, band);
  vLeaf = vec4(aB.rgb, is);
  uint w = aOf.x;
  vWall = vec3(float(w >> 11), float((w >> 5) & 63u) * 0.5, float(w & 31u)) / 31.0;
  vWhat = ivec3(what, round_, part);
  vSeed = float(aOf.y >> 8) / 255.0;
  vSunny = shaded(aAt.xy);
}`;

// How dark it is, so that lamps are on: a low sun, or a grey sky.
const DUSK = 'float dusk() { return clamp(0.8 * (1.0 - smoothstep(0.17, 0.42, uToSun.z)) + 0.45 * uCover, 0.0, 1.0); }';
const RND = 'float rnd(float n) { return fract(sin(n * 91.345 + 7.13) * 4375.545); }';

export const WINDOW_FS = `#version 300 es
precision highp float;
precision highp int;
${SCENE}
in vec2 vAt;
in vec3 vN;
flat in vec2 vAlong;
flat in vec3 vSize;
flat in vec4 vFrame;
flat in vec4 vLeaf;
flat in vec3 vWall;
flat in ivec3 vWhat;
flat in float vSeed;
flat in float vSunny;
in float vFog;
out vec4 o;
${SUNLIT}
${LIGHT}
${GRADED}
${HAZED}
${SKY_AT}
${DUSK}
${RND}
const vec3 ROUND[${SURROUNDS.length}] = vec3[](${SURROUNDS.map(s => rgb(s.c)).join(', ')});
const vec3 SILL[${SURROUNDS.length}] = vec3[](${SURROUNDS.map(s => rgb(s.sill)).join(', ')});
const int WAY[${SURROUNDS.length}] = int[](${SURROUNDS.map(s => s.way).join(', ')});
vec2 px; // m to a pixel, along the wall and up it
float in1(float d, float w) { return clamp(d / w + 0.5, 0.0, 1.0); }
// How much of a pixel at x a bar round 0, half m to each side, fills.
float bar(float x, float half_, float w) { return in1(x + half_, w) - in1(x - half_, w); }
// How far in it p lies, m; less than 0 beside it.
float inside(vec2 p) {
  float e = min(vSize.x - abs(p.x), min(p.y, vSize.y - p.y)), r = vSize.x;
  if (vWhat.x == ${OPENING.arch} && p.y > vSize.y - r) return r - length(vec2(p.x, p.y - vSize.y + r));
  if ((vWhat.x == ${OPENING.leaded} || vWhat.x == ${OPENING.louvre}) && p.y > vSize.y - 1.732 * r) return 2.0 * r - length(vec2(abs(p.x) + r, p.y - vSize.y + 1.732 * r));
  if (vWhat.x == ${OPENING.clock}) return r - length(p - vec2(0.0, 0.5 * vSize.y));
  return e;
}
// What glass shows: the room behind (within), and in it, more the flatter one looks, the sky, or what stands along the street.
vec3 glass(vec3 within, vec3 d, vec3 n, float own) {
  vec3 m = normalize(n + 0.03 * vec3(rnd(own + 1.0) - 0.5, rnd(own + 2.0) - 0.5, 0.8 * (rnd(own + 3.0) - 0.5))), r = reflect(d, m);
  float up = r.z + 0.05 * sin(r.x * 9.0 + own * 40.0) + 0.03 * sin(r.y * 23.0 + own * 17.0);
  vec3 sky = skyAt(normalize(vec3(r.xy, max(r.z, 0.02))), 3.0),
    street = graded(light(vec3(0.0, 0.0, 1.0), 0.5, 0.8) * mix(vec3(0.3, 0.31, 0.25), vec3(0.46, 0.43, 0.38), smoothstep(-0.1, 0.1, up)));
  vec3 seen = mix(street, sky, smoothstep(0.04, 0.16, up));
  float bare = 1.0 - abs(dot(d, m)), k = 0.34 + 0.6 * bare * bare * bare;
  vec3 sun = uShine * uSun * pow(max(dot(r, uToSun), 0.0), 400.0) * 2.0;
  return mix(within, seen, k) + sun;
}
void main() {
  vec3 T = vec3(vAlong, 0.0), N = vec3(vAlong.y, -vAlong.x, 0.0), d = normalize(vP);
  int what = vWhat.x, way = WAY[vWhat.y];
  px = max(fwidth(vAt), vec2(1e-4));
  float w = max(px.x, px.y), s = sunlit(N, 1.0) * vSunny, wet = 1.0 - 0.12 * uWet;
  if (vWhat.z > 0) {
    // Its sill or step, and its shutters: slats in a frame.
    vec3 n = normalize(vN), c = vWhat.z == 1 ? SILL[vWhat.y] : vLeaf.rgb;
    if (vWhat.z > 1 && dot(n, N) > 0.5) {
      float x = abs(abs(vAt.x) - 1.5 * vSize.x - vFrame.a - 0.03), e = min(0.5 * vSize.x - x, min(vAt.y, vSize.y - vAt.y)), mid = abs(vAt.y - 0.55 * vSize.y);
      float slat = fract(vAt.y / 0.055), on = in1(min(e, mid) - 0.055, w), sharp = clamp(1.6 - px.y / 0.03, 0.0, 1.0);
      n = normalize(n + vec3(0.0, 0.0, on * sharp * (slat - 0.35) * 0.9));
      c *= mix(1.0, mix(0.82, mix(0.45, 1.0, smoothstep(0.0, 0.35, slat)), sharp), on) * (0.93 + 0.14 * rnd(vSeed + sign(vAt.x)));
    }
    c *= light(n, sunlit(n, 1.0) * vSunny, 0.85) * wet;
    o = vec4(hazed(graded(c), vFog, vP), 1.0);
    return;
  }
  float at = inside(vAt), frontAo = 0.95;
  vec3 c = vWall;
  float cover_ = 1.0; // of what is there
  if (at < 0.5 * w) {
    // Round it: a band, a lintel or a row of bricks over it, else the wall itself.
    bool over_ = vAt.y > vSize.y, there = way == 3 || (way > 0 && over_ && abs(vAt.x) < vSize.x + 0.5 * vFrame.a);
    if (!there && at < -0.5 * w) discard;
    vec3 n = N;
    c = there ? ROUND[vWhat.y] : vWall;
    if (way == 1) {
      float x = vAt.x / 0.065, joint = 1.0 - bar(fract(x) - 0.5, 0.42, px.x / 0.065);
      c = mix(mix(vWall, c, 0.35) * (0.8 + 0.4 * rnd(floor(x) + vSeed * 50.0)), vec3(0.66, 0.63, 0.58), joint * 0.7);
    } else if (there) {
      float e = min(vFrame.a + at, -at) / 0.02;
      if (px.x < 0.02) n = normalize(N + (1.0 - clamp(e, 0.0, 1.0)) * 0.5 * (at + 0.5 * vFrame.a > 0.0 ? -1.0 : 1.0) * (abs(vAt.x) - vSize.x > vAt.y - vSize.y ? T * sign(vAt.x)
        : vec3(0.0, 0.0, 1.0)));
      c *= 0.94 + 0.12 * rnd(floor((over_ ? vAt.x : vAt.y) / 0.45) + vSeed * 31.0 + sign(vAt.x));
    }
    c *= light(n, s, frontAo);
  }
  float on = in1(at, w);
  vec3 glassy = vec3(0.0);
  float isGlass = 0.0;
  if (on > 0.0) {
    // The way one looks goes on into the wall as deep as it is: to the back of the opening, or a side of it first.
    float into_ = 1.0 / max(-dot(d, N), 0.06);
    vec2 go = vec2(dot(d, T), d.z) * into_, q = vAt + go * vSize.z;
    float e = inside(q), back = in1(e, w), below = q.y;
    // The sides of the hole, of the wall's own stuff, in the light that comes in.
    vec3 side = abs(q.x) - vSize.x > max(q.y - vSize.y, -q.y) ? -sign(q.x) * T : vec3(0.0, 0.0, q.y < 0.0 ? 1.0 : -1.0);
    vec3 hole = mix(vWall, SILL[vWhat.y], side.z > 0.5 ? 1.0 : 0.0) * light(side, s, 0.55);
    // Of the back the part the sun reaches past the edges of the hole.
    float sn = dot(uToSun, N);
    float lit = sn > 0.0 ? in1(inside(q + vec2(dot(uToSun, T), uToSun.z) * (vSize.z / max(sn, 0.05))), w + 0.01) : 1.0;
    float ao = 0.62 + 0.3 * smoothstep(0.0, 0.18, e), room = 0.0, own = floor(vSeed * 255.0), dark = dusk();
    vec3 n = N, b = vFrame.rgb, inn = vec3(0.0);
    vec2 m = vec2(vSize.x, vSize.y);
    float fw = 0.055, frame = 1.0, tone = 1.0;
    if (what <= ${OPENING.leaded} || what == ${OPENING.glazed} || what == ${OPENING.shop}) {
      // Its frame and bars; between them panes.
      float bars = 0.0, pane = 0.0;
      if (what == ${OPENING.pair} || what == ${OPENING.bars} || what == ${OPENING.arch} || (what == ${OPENING.glazed} && m.x > 0.55)) { bars = bar(q.x, 0.045, px.x);
        pane = step(0.0, q.x); }
      if (what == ${OPENING.bars} || what == ${OPENING.arch}) for (float k = 1.0; k < 4.0; k++) bars = max(bars, bar(q.y - k * m.y / (m.y > 1.25 ? 4.0 : 3.0), 0.013, px.y));
      if (what == ${OPENING.cross}) {
        float z = m.y - 0.42, x = m.x > 0.62 ? (vSeed < 0.5 ? -1.0 : 1.0) * m.x * 0.36 : 0.0;
        bars = m.y > 1.15 ? bar(q.y - z, 0.035, px.y) : 0.0;
        if (m.x > 0.45) bars = max(bars, bar(q.x - x, 0.04, px.x));
        pane = step(z, q.y) + 2.0 * step(x, q.x);
      }
      if (what == ${OPENING.sash}) { bars = max(bar(q.y - 0.5 * m.y, 0.026, px.y), vSeed < 0.4 ? bar(q.x, 0.012, px.x) : 0.0); pane = step(0.5 * m.y, q.y); }
      if (what == ${OPENING.ribbon} || what == ${OPENING.shop}) {
        float many = max(1.0, floor(2.0 * m.x / (what == ${OPENING.shop} ? 1.7 : 1.25) + 0.5)), g = (q.x + m.x) / (2.0 * m.x) * many;
        bars = many > 1.5 ? 1.0 - bar(fract(g) - 0.5, 0.5 - 0.035 * many / (2.0 * m.x), px.x * many / (2.0 * m.x)) : 0.0;
        pane = floor(g);
        if (what == ${OPENING.shop}) {
          // Under its panes a low wall, but at the door; over them a row of small ones.
          float door = floor(many * (0.3 + 0.5 * vSeed)), low = in1(0.42 - q.y, px.y) * (pane == door ? 0.0 : 1.0);
          bars = max(bars, max(low, m.y > 2.4 ? bar(q.y - 2.15, 0.03, px.y) : 0.0));
          b = mix(b, vLeaf.rgb, low);
        }
      }
      if (what == ${OPENING.leaded}) {
        vec2 g = abs(fract(mat2(1.0, 1.0, -1.0, 1.0) * q / 0.2) - 0.5);
        bars = max(max(1.0 - smoothstep(0.0, 0.05 + 2.0 * w, 0.5 - max(g.x, g.y)), bar(q.x, 0.05, px.x) * step(0.7, m.x)), bar(fract(q.y / 1.1) - 0.5, 0.03, px.y));
        fw = 0.09;
      }
      if (what == ${OPENING.glazed}) bars = max(bars, in1(0.3 - q.y, px.y));
      frame = max(1.0 - in1(e - fw, w), bars);
      isGlass = 1.0 - frame;
      if (isGlass > 0.0) {
        // Behind the glass, a hand further, the curtains; and a room, dark by day.
        vec2 k = q + go * 0.14;
        float cut = rnd(own + 0.5), half_ = m.x, c0 = rnd(own + 9.0);
        vec3 cloth = c0 < 0.62 ? vec3(0.88, 0.86, 0.8) : c0 < 0.75 ? vec3(0.72, 0.62, 0.48) : c0 < 0.87 ? vec3(0.55, 0.6, 0.62) : vec3(0.7, 0.45, 0.36);
        float fold = 0.8 + 0.2 * sin(k.x * 58.0 + own) * clamp(1.5 - px.x / 0.04, 0.0, 1.0), hang = 0.0;
        if (what == ${OPENING.shop} || what == ${OPENING.ribbon} || what == ${OPENING.leaded}) hang = 0.0;
        else if (cut < 0.4) hang = smoothstep(half_ * 0.55, half_ * 0.62, abs(k.x) + 0.12 * (1.0 - k.y / m.y)); // to the sides
        else if (cut < 0.68) hang = 0.82; // net curtains
        else if (cut < 0.8) hang = 1.0 - smoothstep(m.y * 0.5, m.y * 0.52, k.y); // half way up
        else if (cut < 0.9) hang = smoothstep(m.y * (0.35 + 0.5 * c0), m.y * (0.35 + 0.5 * c0) + 0.02, k.y); // a blind
        float on_ = step(rnd(own + 5.0), 0.62 * dark); // its lamp
        vec3 lamp = mix(vec3(1.0, 0.72, 0.4), vec3(1.0, 0.84, 0.62), rnd(own + 6.0));
        inn = mix(vec3(0.15, 0.145, 0.135), vec3(0.085, 0.085, 0.09), clamp(k.y / m.y, 0.0, 1.0)) * (0.8 + 0.6 * uSky);
        inn = mix(inn, lamp * (0.42 + 0.3 * smoothstep(0.0, m.y, k.y)), on_);
        if (what == ${OPENING.shop} || what == ${OPENING.ribbon}) {
          // Under lamps, shelves along the wall behind, a stretch of them with books, the next with boxes or jars, each of one kind of colour.
          vec2 r = q + go * 1.1;
          float part = floor(r.x / 0.9 + own * 0.37), row = floor(r.y / 0.42), z = fract(r.y / 0.42) * 0.42 - 0.03, kind = rnd(part + own), wide = kind < 0.35 ? 0.045
            : kind < 0.7 ? 0.21 : 0.11, x = r.x / wide, one = rnd(floor(x) + 31.0 * row + own), hue = rnd(part * 3.0 + row + own) + 0.12 * one;
          float tall = kind < 0.35 ? 0.2 + 0.1 * one : kind < 0.7 ? 0.12 + 0.2 * one : 0.19, on_shelf = step(r.y, 2.1) * step(0.0, r.y) * step(fract(one * 7.0), 0.88);
          float is = on_shelf * step(0.0, z) * step(z, tall) * step(0.1, fract(x)), sharp = clamp(1.7 - w / (0.6 * wide), 0.0, 1.0);
          vec3 wares = (vec3(0.5, 0.42, 0.34) + 0.2 * cos(6.28 * (hue + vec3(0.0, 0.14, 0.3)))) * (0.5 + 0.7 * fract(one * 13.0));
          vec3 hall = mix(vec3(0.2, 0.185, 0.17), vec3(0.33, 0.27, 0.21), step(z, 0.0) * step(r.y, 2.12)) * (0.7 + 0.5 * smoothstep(0.0, 2.4, r.y));
          if (what == ${OPENING.shop} && vSeed < 0.5) {
            // Where one eats: a wall in warm light with wood below, lamps hung over tables.
            float table = abs(fract(r.x / 1.35 + own * 0.21) - 0.5) * 1.35, lamp_ = length(vec2(table, r.y - 1.78));
            hall = mix(vec3(0.36, 0.29, 0.22), vec3(0.17, 0.12, 0.085), smoothstep(1.02 + w, 1.02 - w, r.y)) * (0.75 + 0.5 * smoothstep(1.0, 0.1, lamp_));
            hall *= 1.0 - 0.75 * max(max(bar(r.y - 0.72, 0.025, px.y) * step(table, 0.42), step(r.y, 0.72) * bar(table, 0.04, px.x)), step(1.86, r.y) * bar(table, 0.01, px.x));
            hall += vec3(1.0, 0.78, 0.46) * smoothstep(0.11 + w, 0.09, lamp_) * step(1.72, r.y);
          } else if (what == ${OPENING.shop}) hall = mix(hall, mix(vec3(0.42, 0.35, 0.27) * 0.62, wares, sharp), is * sharp + 0.45 * on_shelf * (1.0 - sharp));
          inn = hall * mix(uSky * 1.5 + 0.35, vec3(2.0, 1.75, 1.4), max(on_, 0.8 * dark * step(cut, 0.75)));
        } else if (what == ${OPENING.leaded}) inn = mix(vec3(0.06, 0.07, 0.09), vec3(0.16, 0.1, 0.07), rnd(floor(q.y / 0.55) + own)) * (1.0 + 3.0 * on_ * lamp);
        inn = mix(inn, cloth * fold * mix(light(N, s * lit * 0.55, 0.42) * 0.8, lamp * 0.95, on_), hang);
        room = on_;
        glassy = glass(graded(inn), d, N, own + pane * 3.7);
      }
      if (w < 0.03 && frame > 0.5) { float g = clamp((e - fw) / 0.02 + 1.0, 0.0, 1.0) * step(e, fw);
        n = normalize(N + (abs(q.x) - m.x > q.y - m.y ? -T * sign(q.x) : vec3(0.0, 0.0, -1.0)) * -0.35 * g); }
    } else if (what == ${OPENING.louvre}) {
      float g = fract(q.y / 0.2);
      b = vFrame.rgb * mix(0.45, mix(0.25, 1.0, smoothstep(0.1, 0.6, g)), clamp(1.4 - px.y / 0.1, 0.0, 1.0));
    } else if (what == ${OPENING.clock}) {
      vec2 g = q - vec2(0.0, m.x);
      float r = length(g) / m.x, a = atan(g.x, g.y) / 6.2831853 * 12.0, mark = step(0.76, r) * step(r, 0.92) * step(abs(fract(a + 0.5) - 0.5), 0.09);
      vec2 h1 = vec2(sin(1.05), cos(1.05)), h2 = vec2(sin(5.2), cos(5.2));
      float hand = max(step(abs(dot(g, vec2(h1.y, -h1.x))), 0.045 * m.x) * step(0.0, dot(g, h1)) * step(r, 0.5),
        step(abs(dot(g, vec2(h2.y, -h2.x))), 0.03 * m.x) * step(0.0, dot(g, h2)) * step(r, 0.78));
      b = mix(vec3(0.9, 0.89, 0.84), vec3(0.12), max(max(mark, hand), step(0.94, r)));
      b = mix(b, vec3(1.0, 0.86, 0.6) * 1.3, 0.6 * dark * (1.0 - max(mark, hand)));
      ao = 0.95;
    } else {
      // Doors: their leaf in its frame.
      float leaf = in1(e - (what == ${OPENING.door} || what == ${OPENING.boarded} ? 0.07 : 0.03), w);
      vec3 paint = vLeaf.rgb;
      if (what == ${OPENING.door}) {
        float top = min(m.y, 2.12);
        // Over a high one a light; in its leaf two or three panels, or a pane.
        float over_ = step(2.3, m.y) * in1(q.y - top - 0.05, px.y), two = step(0.75, m.x), x = two > 0.0 ? abs(q.x) - 0.5 * m.x : q.x, half_ = (two > 0.0 ? 0.5 * m.x : m.x) - 0.2;
        float z = q.y / top * 3.0, row = floor(z), edge = min(half_ - abs(x), min(fract(z), 1.0 - fract(z)) * top / 3.0 - 0.07), in_ = in1(edge, w) * step(row, 2.5);
        paint *= mix(1.0, w < 0.02 ? (edge < 0.025 ? 0.72 : 1.04) : 0.96, in_);
        paint = mix(paint, vec3(0.75, 0.72, 0.62), step(length(q - vec2((vSeed < 0.5 ? 1.0 : -1.0) * (m.x - 0.16), 1.02)), 0.035));
        if (two > 0.0) paint *= 1.0 - 0.5 * bar(q.x, 0.006, px.x);
        isGlass = max(over_ * leaf, vSeed > 0.4 && row > 1.5 && row < 2.5 ? in_ : 0.0);
        if (isGlass > 0.0) { inn = mix(vec3(0.14), vec3(0.9, 0.62, 0.34), step(rnd(own + 5.0), 0.5 * dark)); glassy = glass(graded(inn), d, N, own); }
      } else if (what == ${OPENING.boarded}) {
        float x = q.x / 0.14;
        paint *= (0.86 + 0.28 * rnd(floor(x) + own)) * (1.0 - 0.6 * (1.0 - bar(fract(x) - 0.5, 0.45, px.x / 0.14)));
      } else if (what == ${OPENING.garage}) {
        float z = fract(q.y / 0.52);
        paint *= mix(0.97, 0.7 + 0.35 * smoothstep(0.0, 0.06, min(z, 1.0 - z)), clamp(1.5 - px.y / 0.03, 0.0, 1.0));
        n = normalize(N + vec3(0.0, 0.0, 0.25 * (smoothstep(0.9, 1.0, z) - smoothstep(0.1, 0.0, z))) * step(w, 0.05));
      } else if (what == ${OPENING.barn}) {
        float x = q.x / 0.2, z = abs(q.y - 0.5 * m.y) / (0.5 * m.y), h = abs(abs(q.x) - 0.5 * m.x) / (0.5 * m.x);
        paint *= (0.82 + 0.36 * rnd(floor(x) + own)) * (1.0 - 0.55 * (1.0 - bar(fract(x) - 0.5, 0.46, px.x / 0.2)));
        paint = mix(paint, vLeaf.rgb * 1.16, max(bar((z - 0.72) * m.y * 0.5, 0.08, px.y), bar((h - z * 0.8) * m.x * 0.4, 0.08, w) * step(z, 0.72)));
        paint *= 1.0 - 0.75 * bar(q.x, 0.015, px.x);
      } else {
        float z = fract(q.y / 0.09), sharp = clamp(1.5 - px.y / 0.04, 0.0, 1.0);
        n = normalize(N + vec3(0.0, 0.0, 0.7 * sin(z * 6.2831853) * sharp));
      }
      b = mix(b, paint, leaf);
    }
    b *= light(n, s * lit, ao);
    c = mix(c, mix(hole, b, back), on);
    isGlass *= on * back;
  }
  c = mix(vWall * light(N, s, 0.95), c, vLeaf.a);
  c = graded(c * wet);
  c = mix(c, glassy, isGlass * vLeaf.a);
  o = vec4(hazed(c, vFog, vP), 1.0);
}`;

export const SOLID_VS = `#version 300 es
${SCENE}
${EACH}
uniform float uRound; // 1: a round one
out highp vec3 vP;
out highp vec3 vOn;    // where on it, m from the middle of its foot
out highp vec3 vN;     // the way it faces on it, not turned
flat out highp vec3 vHalf;
flat out highp vec4 vTurned; // cos and sin of its turn and of its tilt
flat out vec3 vSide;
flat out vec3 vTop;
flat out float vTaper;
flat out ivec3 vWhat;  // which of STUFFS; whether it is round; its own number, 0..255
flat out float vSeed;
flat out float vSunny;
out float vAo;
out float vFog;
${HAZE}
${CURVE}
${CLOUDS}
void main() {
  highp vec3 b = stand(), size = aSize.xyz * 0.005;
  highp float turn = aSize.w * TURN, tilt = float(aOf.x) * TURN;
  float taper = aB.a;
  vec3 p = vec3(aPos.xy * size.xy * mix(1.0, taper, aPos.z), aPos.z * size.z), n = aN.xyz;
  if (abs(aN.z) < 0.5) n.z = (1.0 - taper) * 0.5 * dot(abs(n.xy), size.xy) / max(size.z, 0.01);
  vOn = p;
  vN = n;
  vHalf = vec3(0.5 * size.xy, size.z);
  vTurned = vec4(cos(turn), sin(turn), cos(tilt), sin(tilt));
  p.xz = vec2(vTurned.z * p.x - vTurned.w * p.z, vTurned.w * p.x + vTurned.z * p.z);
  p.xy = vec2(vTurned.x * p.x - vTurned.y * p.y, vTurned.y * p.x + vTurned.x * p.y);
  float is = there(b);
  vFog = haze(b);
  b.z -= fall(b.xy);
  b += p * is;
  gl_Position = is <= 0.0 ? vec4(0.0, 0.0, -2.0, 1.0) : uM * vec4(b, 1.0);
  vP = b;
  vSide = aA.rgb;
  vTop = aB.rgb;
  vTaper = taper;
  vWhat = ivec3(int(aOf.y & 255u), int(uRound), int(aOf.y >> 8));
  vSeed = float(aOf.y >> 8) / 255.0;
  vSunny = shaded(aAt.xy);
  vAo = size.z > 0.4 && tilt == 0.0 ? mix(0.7, 1.0, smoothstep(0.0, 0.5, p.z)) : 0.9;
}`;

export const SOLID_FS = `#version 300 es
precision highp float;
precision highp int;
${SCENE}
in vec3 vOn;
in vec3 vN;
flat in vec3 vHalf;
flat in vec4 vTurned;
flat in vec3 vSide;
flat in vec3 vTop;
flat in float vTaper;
flat in ivec3 vWhat;
flat in float vSeed;
flat in float vSunny;
in float vAo;
in float vFog;
out vec4 o;
${SUNLIT}
${LIGHT}
${GRADED}
${HAZED}
${SKY_AT}
${DUSK}
${RND}
float bar(float x, float half_, float w) { return clamp((x + half_) / w + 0.5, 0.0, 1.0) - clamp((x - half_) / w + 0.5, 0.0, 1.0); }
uniform mediump sampler2D uWords;  // a shop's word to a row
uniform float uWide_[${ROWS}]; // how wide each is, rows
float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = i.x + 57.0 * i.y;
  return mix(mix(rnd(a), rnd(a + 1.0), f.x), mix(rnd(a + 57.0), rnd(a + 58.0), f.x), f.y); }
void main() {
  int k = vWhat.x;
  vec3 n = normalize(vN), a = abs(n), c = n.z > 0.7 ? vTop : vSide, half_ = vec3(vHalf.xy * mix(1.0, vTaper, clamp(vOn.z / vHalf.z, 0.0, 1.0)), 0.5 * vHalf.z),
    p = vec3(vOn.xy, vOn.z - half_.z);
  // On the face: along it and up it, m.
  vec2 u = a.z > 0.7 ? vOn.xy : vWhat.y == 1 ? vec2(atan(n.y, n.x) * vHalf.x, vOn.z) : a.x > a.y ? vec2(vOn.y, vOn.z) : vec2(vOn.x, vOn.z);
  vec2 px = max(fwidth(u), vec2(1e-4));
  float w = max(px.x, px.y), shine = 0.0, open = 1.0, glow = 0.0;
  // Its edges are worn round, and catch the light.
  float r = min(0.022, 0.3 * min(half_.x, min(half_.y, half_.z)));
  if (vWhat.y == 0 && r > 0.8 * w) {
    vec3 e = 1.0 - clamp((half_ - abs(p)) / r, 0.0, 1.0);
    n = normalize(n + sign(p) * e * (1.0 - step(0.7, a)) * 0.8);
  }
  if (k == ${STUFF.paint}) c *= 0.97 + 0.06 * grain(u * 7.0 + vSeed * 40.0);
  else if (k == ${STUFF.boards} || k == ${STUFF.planks} || k == ${STUFF.slats}) {
    // Boards along it, planks on end, or slats.
    float g = (k == ${STUFF.planks} ? u.x : u.y) / (k == ${STUFF.slats} ? 0.06 : 0.14), q = (k == ${STUFF.planks} ? px.x : px.y) / (k == ${STUFF.slats} ? 0.06 : 0.14);
    c *= (0.86 + 0.28 * rnd(floor(g) + vSeed * 90.0)) * (1.0 - 0.6 * (1.0 - bar(fract(g) - 0.5, 0.44, q))) * (0.94 + 0.12 * grain(k == ${STUFF.planks} ? u * vec2(60.0, 4.0)
      : u * vec2(4.0, 60.0)));
  } else if (k == ${STUFF.brick}) {
    float row = floor(u.y / 0.066);
    vec2 g = vec2(u.x / 0.22 + 0.5 * mod(row, 2.0), u.y / 0.066);
    float on = bar(fract(g.x) - 0.5, 0.47, px.x / 0.22) * bar(fract(g.y) - 0.5, 0.41, px.y / 0.066);
    c = mix(vec3(dot(c, vec3(0.33))) * 1.35 + 0.05, c * (0.76 + 0.46 * rnd(floor(g.x) + 31.0 * row + vSeed * 9.0)), on);
  } else if (k == ${STUFF.stone}) c *= 0.9 + 0.1 * grain(u * 4.0 + vSeed * 40.0) + 0.12 * (grain(u * 40.0) - 0.4) * clamp(1.5 - w / 0.02, 0.0, 1.0);
  else if (k == ${STUFF.metal}) { shine = 0.22; c *= 0.95 + 0.1 * grain(u * 3.0); }
  else if (k == ${STUFF.glass}) {
    float e = min(half_.x - abs(p.x), half_.y - abs(p.y));
    c = a.z > 0.7 && e < 0.05 ? vSide : a.z > 0.7 ? vTop : vSide;
    shine = 0.45;
    // A pane that stands on its own one sees through.
    if (vHalf.z > 0.5 && min(vHalf.x, vHalf.y) < 0.03) open = 0.3 + 0.5 * pow(1.0 - abs(dot(normalize(vP),
      vec3(a.x > a.y ? vec2(vTurned.x, vTurned.y) : vec2(-vTurned.y, vTurned.x), 0.0))), 3.0);
  } else if (k == ${STUFF.flowers} || k == ${STUFF.leaves}) {
    vec2 g = u * (k == ${STUFF.flowers} ? 11.0 : 9.0);
    // Leaves of 3 cm, each turned its own way, in tufts; further off the tufts alone.
    vec2 one = floor(u * 34.0 + vec2(0.5 * mod(floor(u.y * 34.0), 2.0), 0.0) + 0.7 * (grain(g * 2.3) - 0.5));
    float near = clamp(1.6 - w / 0.02, 0.0, 1.0), own = rnd(one.x + 57.0 * one.y + vSeed * 9.0), tuft = grain(g * 0.8 + vSeed * 30.0),
      b = mix(0.5, tuft, 0.6) + near * 0.6 * (own - 0.5) + (1.0 - near) * 0.25 * (grain(g * 1.7) - 0.5);
    n = normalize(n + 0.9 * vec3(grain(g + 5.0) - 0.5, grain(g + 9.0) - 0.5, grain(g + 13.0) - 0.4)
      + near * 0.7 * vec3(fract(own * 7.0) - 0.5, fract(own * 13.0) - 0.5, 0.3 * own));
    vec3 leaf = k == ${STUFF.leaves} ? c : vec3(0.27, 0.36, 0.17);
    c = leaf * (0.45 + 0.85 * b);
    if (k == ${STUFF.flowers}) {
      // Its blooms in round heads of some 6 cm, in rows that shift, where the leaves lie high larger and closer.
      vec2 h = g * 1.5 + vec2(0.0, vSeed * 7.0);
      h.x += 0.5 * mod(floor(h.y), 2.0);
      float o = floor(h.x) + 13.0 * floor(h.y) + vSeed * 77.0;
      float head = length(fract(h) - 0.5 - 0.2 * vec2(rnd(o + 3.0) - 0.5, rnd(o + 5.0) - 0.5)) / (0.22 + 0.3 * tuft + 0.1 * rnd(o));
      c = mix(vSide * (1.2 - 0.35 * head) * (0.72 + 0.4 * b), c, clamp((head - 1.0 + 0.5 * (own - 0.5) * near) * 6.0 + 0.5, 0.0, 1.0));
    }
    // Its outline is as rough as what grows in it.
    float rough = k == ${STUFF.leaves} ? 0.07 : 0.11;
    vec3 e = (half_ - abs(p)) / rough;
    float edge = min(max(e.x, e.y) , max(min(e.x, e.y), 0.0) + (p.z > 0.0 ? e.z : 9.0));
    open = clamp((edge + 0.2 - 1.1 * grain(g * 2.1 + 3.0 + p.z * 7.0)) * 3.0 + 0.5, 0.0, 1.0);
    if (open < 0.05) discard;
  } else if (k == ${STUFF.cornice}) {
    float g = fract(u.x / 0.42);
    c *= u.y < 0.45 * vHalf.z && a.z < 0.7 ? mix(0.8, mix(0.55, 1.0, step(0.5, g)), clamp(1.5 - px.x / 0.12, 0.0, 1.0)) : 1.0;
  } else if (k == ${STUFF.stripes}) c = mix(vSide, vTop, bar(fract(vOn.y / 0.5) - 0.5, 0.25, max(fwidth(vOn.y), 1e-4) / 0.5));
  else if (k == ${STUFF.iron}) {
    float g = vOn.y / 0.09, q = clamp(1.4 - fwidth(vOn.y) / 0.045, 0.0, 1.0);
    n = normalize(n + vec3(0.0, 0.6 * sin(g * 6.2831853) * q, 0.0));
    c *= 0.9 + 0.2 * grain(vOn.xy * vec2(0.7, 3.0) + vSeed * 50.0);
    shine = 0.12;
  } else if (k == ${STUFF.lamp}) glow = dusk();
  else if (k == ${STUFF.rails}) {
    // Uprights under a rail: what is between them is not there.
    float g = u.x / 0.13, on = bar(fract(g) - 0.5, 0.14, px.x / 0.13), rail = max(bar(u.y - vHalf.z + 0.03, 0.03, px.y), bar(u.y - 0.05, 0.025, px.y));
    open = max(rail, on);
    if (open < 0.05) discard;
  } else if (k == ${STUFF.letters} && a.z < 0.7) {
    // A shop's word, in the middle of its board.
    int row = vWhat.z % ${ROWS};
    float tall = vHalf.z * 0.92, wide = uWide_[row] * tall, room = min(1.0, 1.7 * max(half_.x, half_.y) / wide);
    vec2 q = vec2(u.x / (tall * room) + 0.5 * uWide_[row], (u.y - 0.5 * vHalf.z) / (tall * room) + 0.5);
    if (q.x > 0.0 && q.x < uWide_[row] && q.y > 0.0 && q.y < 1.0) {
      vec2 at = vec2(q.x * ${f3(ROW / WORDS_W)}, (float(row) + 1.0 - q.y) / ${f3(ROWS)});
      c = mix(c, vTop, texture(uWords, at).r);
    }
  } else if (k == ${STUFF.print}) {
    // Small print, a heading, a map.
    float x = abs(u.x) / max(half_.x, half_.y), z = u.y / vHalf.z, line = floor(z * 14.0);
    float ink = step(x, 0.42 + 0.4 * rnd(line + vSeed * 40.0)) * step(0.4, fract(z * 14.0)) * step(z, 0.62) * step(0.08, z) + step(x, 0.7) * step(0.72, z) * step(z, 0.86);
    c = mix(c, vec3(0.22, 0.27, 0.3), a.z < 0.7 ? ink * 0.6 : 0.0);
  }
  // Turned as it stands.
  n.xz = vec2(vTurned.z * n.x - vTurned.w * n.z, vTurned.w * n.x + vTurned.z * n.z);
  n.xy = vec2(vTurned.x * n.x - vTurned.y * n.y, vTurned.y * n.x + vTurned.x * n.y);
  vec3 d = normalize(vP);
  c *= light(n, sunlit(n, 1.0) * vSunny, vAo) * (1.0 - 0.12 * uWet);
  c = graded(c);
  if (shine > 0.0) {
    vec3 q = reflect(d, n);
    float bare = 1.0 - abs(dot(d, n));
    c = mix(c, skyAt(normalize(vec3(q.xy, max(q.z, 0.03))), 4.0), (shine * 0.4 + shine * 1.4 * bare * bare * bare) * smoothstep(-0.3, 0.2,
      q.z)) + uShine * uSun * shine * 0.7 * pow(max(dot(q, uToSun), 0.0), 60.0);
  }
  c = mix(c, vec3(1.0, 0.9, 0.7), glow * 0.9);
  o = vec4(hazed(c, vFog, vP), open);
}`;
