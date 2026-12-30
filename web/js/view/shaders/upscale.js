// The 3D world's picture, drawn of fewer pixels than the screen has, brought to those of the screen (view/upscale.js), its edges sharp.
// docs/world3d.md, "Fewer pixels than the screen".
export const UPSCALE_VS = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1, gl_VertexID == 2) * 4.0 - 1.0, 0.0, 1.0); }`;

// Just as large, or smaller: as it is.
export const SAME_FS = `#version 300 es
precision mediump float;
uniform sampler2D uPicture;
uniform highp vec2 uTo;
out vec4 o;
void main() { o = vec4(texture(uPicture, gl_FragCoord.xy / uTo).rgb, 1.0); }`;

// How a pixel comes of the twelve round it, by the way the edge runs there: along it they are taken wide, so that it has no steps,
// and across it narrow, so that it stays sharp. After EASU of AMD's FidelityFX Super Resolution 1
// (ffx_fsr1.h, its licence below), its four looks for the edge in one. Where the four nearest are alike they are enough.
// Where a pixel lies comes of gl_FragCoord, not of a corner's number: an Adreno works that out wrongly on a large screen (choice3d.js's most3d).
//    b c
//  e f g h
//  i j k l
//    n o
/* FidelityFX Super Resolution 1:
   Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved.
   Permission is hereby granted, free of charge, to any person obtaining a copy
   of this software and associated documentation files(the "Software"), to deal
   in the Software without restriction, including without limitation the rights
   to use, copy, modify, merge, publish, distribute, sublicense, and / or sell
   copies of the Software, and to permit persons to whom the Software is
   furnished to do so, subject to the following conditions :
   The above copyright notice and this permission notice shall be included in
   all copies or substantial portions of the Software.
   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.IN NO EVENT SHALL THE
   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
   THE SOFTWARE. */
const MORE = 0.6;   // how much sharper than it comes out
const PLAIN = 0.02; // the four nearest differ less than this in lightness (0..2): no edge
export const UPSCALE_FS = `#version 300 es
precision mediump float;
uniform sampler2D uPicture;
uniform highp vec2 uTo; // how large the screen's is, pixels
out vec4 o;
highp ivec2 most;
vec3 at(highp ivec2 p) { return texelFetch(uPicture, clamp(p, ivec2(0), most), 0).rgb; }
float light(vec3 c) { return c.g + 0.5 * (c.r + c.b); }
void main() {
  highp ivec2 size = textureSize(uPicture, 0);
  most = size - 1;
  highp vec2 from = gl_FragCoord.xy / uTo * vec2(size) - 0.5;
  highp ivec2 p = ivec2(floor(from));
  vec2 s = fract(from);
  vec3 f = at(p), g = at(p + ivec2(1, 0)), j = at(p + ivec2(0, 1)), k = at(p + ivec2(1, 1));
  vec4 near = vec4(light(f), light(g), light(j), light(k)), w = vec4(1.0 - s.x, s.x, 1.0 - s.x, s.x) * vec4(1.0 - s.yy, s.yy);
  vec3 even = f * w.x + g * w.y + j * w.z + k * w.w, least = min(min(f, g), min(j, k)), top = max(max(f, g), max(j, k));
  o = vec4(even, 1.0);
  if (max(max(near.x, near.y), max(near.z, near.w)) - min(min(near.x, near.y), min(near.z, near.w)) < ${PLAIN}) return;
  vec3 b = at(p + ivec2(0, -1)), c = at(p + ivec2(1, -1)), e = at(p + ivec2(-1, 0)), h = at(p + ivec2(2, 0));
  vec3 i = at(p + ivec2(-1, 1)), l = at(p + ivec2(2, 1)), n = at(p + ivec2(0, 2)), q = at(p + ivec2(1, 2));
  // Of each of the four nearest what lies to its left, right, below and above; how it goes over from the one to the other, and how evenly.
  highp vec4 left = vec4(light(e), near.x, light(i), near.z), right = vec4(near.y, light(h), near.w, light(l));
  highp vec4 under = vec4(light(b), light(c), near.xy), over = vec4(near.zw, light(n), light(q)), across = right - left, up = over - under;
  vec4 a1 = min(abs(across) / max(max(abs(right - near), abs(near - left)), 1e-3), 1.0), a2 = min(abs(up) / max(max(abs(over - near), abs(near - under)), 1e-3), 1.0);
  highp vec2 way = vec2(dot(across, w), dot(up, w));
  highp float steep = dot(way, way);
  way = steep < 1e-5 ? vec2(1.0, 0.0) : way * inversesqrt(steep);
  float edge = 0.5 * (dot(a1 * a1, w) + dot(a2 * a2, w));
  edge *= edge;
  vec2 wide = vec2(1.0 + (1.0 / max(abs(way.x), abs(way.y)) - 1.0) * edge, 1.0 - 0.5 * edge);
  float lobe = 0.5 - 0.29 * edge, end = 1.0 / lobe;
  vec3 all = vec3(0.0);
  float much = 0.0;
  // Four at a time, x and y how far off: how much each counts (a Lanczos window, near enough).
#define FOUR(X, Y, A, B, C, D) { \\
    vec4 x = (X) - s.x, y = (Y) - s.y, u = (x * way.x + y * way.y) * wide.x, v = (y * way.x - x * way.y) * wide.y, d = min(u * u + v * v, end); \\
    vec4 t = 0.4 * d - 1.0, r = lobe * d - 1.0, m = (1.5625 * t * t - 0.5625) * r * r; \\
    all += A * m.x + B * m.y + C * m.z + D * m.w; much += dot(m, vec4(1.0)); }
  FOUR(vec4(0.0, 1.0, 0.0, 1.0), vec4(0.0, 0.0, 1.0, 1.0), f, g, j, k)
  FOUR(vec4(0.0, 1.0, -1.0, 2.0), vec4(-1.0, -1.0, 0.0, 0.0), b, c, e, h)
  FOUR(vec4(-1.0, 2.0, 0.0, 1.0), vec4(1.0, 1.0, 2.0, 2.0), i, l, n, q)
  // A little further from what the four alone would give, as that is softer; but no lighter and no darker than those: no rim round what is dark.
  all /= much;
  o.rgb = clamp(all + ${MORE} * (all - even), least, top);
}`;
