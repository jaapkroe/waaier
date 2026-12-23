// What stands or lies flat in the 3D world (world3d.js) as one board: the
// signs (signs3d.js's pictures), and the patch under a rider.
import { GRADED, HAZE, HAZED, LIGHT, SCENE } from './scene.js';

// A dim patch on the road under a rider, under any sky; and a sign, a
// picture on a board that stands as it is turned (uSide), with its back of one colour.
export const BOARD_VS = `#version 300 es
${SCENE}
layout(location = 0) in vec2 aXY; // -0.5..0.5 across, 0..1 up
uniform mat4 uM;
uniform vec3 uAt;
uniform vec3 uSide;
uniform vec3 uUp;
out vec2 vXY;
out float vFog;
out highp vec3 vP;
${HAZE}
void main() {
  vec3 p = uAt + uSide * aXY.x + uUp * aXY.y;
  gl_Position = uM * vec4(p, 1.0);
  vXY = aXY;
  vFog = haze(p);
  vP = p;
}`;
export const PATCH_FS = `#version 300 es
precision mediump float;
in vec2 vXY;
in float vFog;
out vec4 o;
void main() { o = vec4(0.0, 0.0, 0.0, 0.35 * (1.0 - vFog) * smoothstep(0.5, 0.1, length(vXY - vec2(0.0, 0.5)))); }`;
export const SIGN_FS = `#version 300 es
precision mediump float;
${SCENE}
in vec2 vXY;
in float vFog;
in highp vec3 vP;
uniform sampler2D uPicture;
${HAZED}
uniform vec3 uFace; // the way its picture faces
uniform vec3 uBack; // the colour of its back
out vec4 o;
${LIGHT}
${GRADED}
void main() {
  vec4 c = texture(uPicture, vec2(vXY.x + 0.5, 1.0 - vXY.y));
  if (c.a < 0.02) discard;
  vec3 seen = gl_FrontFacing ? c.rgb / c.a : uBack;
  o = vec4(hazed(graded(seen * light(gl_FrontFacing ? uFace : -uFace, 1.0, 1.0)), vFog, vP), c.a);
}`;

