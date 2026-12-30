// The picture of the 3D world as a camera would have it (view/film.js), after all of it is drawn: the shade where things meet, and the
// light that spills round the sun. docs/world3d.md, "The camera's film".
import { SCENE } from './scene.js';

export const FILM_VS = `#version 300 es
out highp vec2 vAt;
void main() { vAt = vec2(gl_VertexID == 1, gl_VertexID == 2) * 2.0; gl_Position = vec4(vAt * 2.0 - 1.0, 0.0, 1.0); }`;

// How far off what a pixel shows is, m along the way the camera looks. uLens: of camera.js's lens the two numbers its depth is made with.
// What lies before NEARBY was drawn through a lens of its own (passes.js's nearBy).
export const NEARBY = 0.01;
const DEEP = `uniform highp sampler2D uDeep;
uniform highp vec2 uLens;
highp float deep(highp vec2 at) {
  highp float d = textureLod(uDeep, at, 0.0).r;
  return d < ${NEARBY.toFixed(3)} ? 0.0 : uLens.y / (2.0 * (d - ${NEARBY.toFixed(3)}) / ${(1 - NEARBY).toFixed(3)} - 1.0 - uLens.x);
}`;

// The shade where things meet: how much of the sky each spot sees past what stands round it, by what the picture has of that (McGuire
// and others, "Scalable Ambient Obscurance", 2012). In REACH m round it LOOKS looks along a spiral, turned otherwise in each pixel of
// four by four, which the next step evens out. With it how far off the spot is, in two bytes, for that step. uBroad: how wide and
// high the picture is at 1 m off; uMiddle: where its middle is.
export const SHADE_FAR = 90; // m: further off there is none
const LOOKS = 11, REACH = 1.3;
export const SHADE_FS = `#version 300 es
precision highp float;
in vec2 vAt;
uniform vec2 uBroad, uMiddle;
out vec4 o;
${DEEP}
// Of the whole pixel there: half a pixel beside it a level road would have steps.
vec3 place(vec2 at) { vec2 n = vec2(textureSize(uDeep, 0)); at = (floor(at * n) + 0.5) / n; float f = deep(at); return vec3((at - uMiddle) * uBroad * f, f); }
void main() {
  vec3 p = place(vAt);
  if (p.z <= 0.0 || p.z > ${SHADE_FAR.toFixed(1)}) { o = vec4(1.0, 1.0, 1.0, 1.0); return; }
  vec2 px = 1.0 / vec2(textureSize(uDeep, 0));
  vec3 l = p - place(vAt - vec2(px.x, 0.0)), r = place(vAt + vec2(px.x, 0.0)) - p, d = p - place(vAt - vec2(0.0, px.y)), u = place(vAt + vec2(0.0, px.y)) - p;
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
  if (dot(n, p) > 0.0) n = -n;
  ivec2 at = ivec2(gl_FragCoord.xy) & 3;
  float turn = float((at.x * 5 + at.y * 7 + (at.x ^ at.y) * 3) & 15) * 0.3927, all = 0.0, wide = min(${REACH.toFixed(2)} / (uBroad.y * p.z), 0.22);
  for (int i = 0; i < ${LOOKS}; i++) {
    float k = (float(i) + 0.5) / ${LOOKS.toFixed(1)}, a = float(i) * 2.39996 + turn;
    vec3 v = place(vAt + vec2(cos(a), sin(a)) * vec2(uBroad.y / uBroad.x, 1.0) * k * k * wide) - p;
    float vv = dot(v, v), f = max(${(REACH * REACH).toFixed(3)} - vv, 0.0) / ${(REACH * REACH).toFixed(3)};
    all += f * f * max((dot(v, n) - 0.012 - 0.0025 * p.z) / (sqrt(vv) + 0.02), 0.0);
  }
  float open = max(0.0, 1.0 - 2.1 * all / ${LOOKS.toFixed(1)}), far = p.z / ${SHADE_FAR.toFixed(1)} * 255.0;
  o = vec4(mix(open, 1.0, smoothstep(${(SHADE_FAR * 0.5).toFixed(1)}, ${SHADE_FAR.toFixed(1)}, p.z)), floor(far) / 255.0, fract(far), 1.0);
}`;

// A quarter as large as the picture: in red what is lightest in it, in green how light it is, and in alpha how much of the sun's own light comes from there: from the sky near it,
// where nothing stands before it. uSun2: where it stands in the picture; how much it counts there, 0..1.
const NEAR_SUN = `uniform highp vec3 uSunAt;
uniform highp vec2 uBroad;
highp float offSun(highp vec2 at) { return length((at - uSunAt.xy) * uBroad); }`;
export const LIGHT_FS = `#version 300 es
precision mediump float;
in highp vec2 vAt;
uniform sampler2D uPicture;
${NEAR_SUN}
out vec4 o;
void main() {
  highp vec2 px = 1.0 / vec2(textureSize(uPicture, 0));
  vec3 a = texture(uPicture, vAt + px * vec2(-1.0, -1.0)).rgb, b = texture(uPicture, vAt + px * vec2(1.0, -1.0)).rgb;
  vec3 c = texture(uPicture, vAt + px * vec2(-1.0, 1.0)).rgb, d = texture(uPicture, vAt + px).rgb, all = 0.25 * (a + b + c + d);
  float light = min(all.r, min(all.g, all.b)), most = max(all.r, max(all.g, all.b));
  float off = offSun(vAt);
  o = vec4(most * smoothstep(0.84, 1.0, 0.5 * (light + most)), dot(all, vec3(0.3, 0.59, 0.11)), 0.0,
    uSunAt.z * smoothstep(0.45, 0.85, most) * (0.75 * exp(-7.0 * off) + 0.25 * exp(-2.0 * off)));
}`;

// Spread: what is light all round, by \`uStep\` pixels, the sun's along the way from it, as far as it still goes on (shafts: Mitchell, GPU Gems 3, 13).
const ALONG = 8;
export const SPREAD_FS = `#version 300 es
precision mediump float;
in highp vec2 vAt;
uniform sampler2D uLight;
uniform highp float uStep, uReach;
${NEAR_SUN}
out vec4 o;
void main() {
  highp vec2 px = uStep / vec2(textureSize(uLight, 0));
  vec3 c = texture(uLight, vAt).rgb * 0.25;
  c += (texture(uLight, vAt + px * vec2(1.0, 0.0)).rgb + texture(uLight, vAt - px * vec2(1.0, 0.0)).rgb + texture(uLight, vAt + px * vec2(0.0, 1.0)).rgb
    + texture(uLight, vAt - px * vec2(0.0, 1.0)).rgb) * 0.125;
  c += (texture(uLight, vAt + px).rgb + texture(uLight, vAt - px).rgb + texture(uLight, vAt + px * vec2(1.0, -1.0)).rgb + texture(uLight, vAt - px * vec2(1.0, -1.0)).rgb) * 0.0625;
  float all = 0.0;
  if (uSunAt.z > 0.0) {
    highp vec2 to = (uSunAt.xy - vAt) * uReach / ${ALONG.toFixed(1)};
    for (int i = 0; i < ${ALONG}; i++) all += texture(uLight, vAt + to * float(i)).a;
  }
  o = vec4(c, all / ${ALONG.toFixed(1)});
}`;

// All of it together. As the eye and a phone's camera do, it opens up what is dark for some way round (lift), but where all is dark, as at
// night, so that under trees one sees more than black. The shade takes from what is dim more than from what is light: that is lit by the sun, not by the sky.
export const FILM_FS = shade => `#version 300 es
precision mediump float;
${SCENE}
in highp vec2 vAt;
uniform sampler2D uPicture, uLight;
uniform float uMuch; // 0: without the shade
${shade ? `uniform sampler2D uOpen;
${DEEP}` : ''}
out vec4 o;
void main() {
  vec3 c = texture(uPicture, vAt).rgb;
${shade ? `  highp float f = deep(vAt);
  if (uMuch > 0.0 && f > 0.0 && f < ${SHADE_FAR.toFixed(1)}) {
    // Four by four of the shade's pixels round it, those as far off as it is.
    highp vec2 px = 1.0 / vec2(textureSize(uOpen, 0)), from = (floor(vAt / px - 0.5) - 0.5) * px;
    float all = 0.0, much = 1e-3;
    for (int i = 0; i < 16; i++) {
      vec3 s = textureLod(uOpen, from + vec2(i & 3, i >> 2) * px, 0.0).rgb;
      highp float off = abs((s.g + s.b / 255.0) * ${SHADE_FAR.toFixed(1)} - f);
      float w = 1.0 / (1.0 + 40.0 * off / (0.3 + 0.05 * f));
      all += w * s.r;
      much += w;
    }
    float open = all / much, y = dot(c, vec3(0.3, 0.59, 0.11));
    c *= mix(vec3(1.0), mix(vec3(open), vec3(1.0), 0.45 * smoothstep(0.35, 0.9, y)), 1.0 - 0.8 * float(f > ${SHADE_FAR.toFixed(1)}));
  }` : ''}
  vec4 l = texture(uLight, vAt);
  float day = smoothstep(0.25, 0.75, dot(sqrt(uSky + uSun * uShine * 0.5), vec3(0.3, 0.59, 0.11))), y1 = dot(c, vec3(0.3, 0.59, 0.11));
  float lift = pow(0.46 / clamp(l.g, 0.14, 0.46), 0.5 * day);
  c *= lift / (1.0 + (lift - 1.0) * y1);
  vec3 sun = uSun / max(max(uSun.r, max(uSun.g, uSun.b)), 1e-3);
  vec3 more = vec3(0.3 * l.r) + l.a * sun * mix(vec3(1.0), uHaze, 0.35);
  c = 1.0 - (1.0 - c) * (1.0 - min(more, 1.0));
  // No bands in a sky that goes over from one blue into another.
  highp float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  o = vec4(c + (grain - 0.5) / 255.0, 1.0);
}`;
