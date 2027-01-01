// The sky of the 3D world (world3d.js).
import { GRADED, HAZED, SCENE, SKY_AT } from './scene.js';

// The sky: one triangle over the whole screen, behind all else, drawn last
// so only what nothing covers is coloured, by the way each pixel looks
// (uRay: lens's rays; docs/world3d.md, "The sky"). Below the horizon the
// haze.
export const SKY_VS = `#version 300 es
layout(location = 0) in vec2 aXY;
uniform mat3 uRay;
out float vY;
out vec3 vWay;
void main() { gl_Position = vec4(aXY, 1.0, 1.0); vY = aXY.y; vWay = uRay * vec3(aXY, 1.0); }`;
// By day its blue, the sun, and over them the clouds as they are painted ahead (view/clouds.js), the last picture of them
// going over into the next.
export const SKY_FS = `#version 300 es
precision highp float;
${SCENE}
in float vY;
in vec3 vWay;
uniform float uHorizon;
uniform sampler2D uSkyNext;
uniform vec2 uGone; // as uDome.xy, of the next
${GRADED}
${HAZED}
${SKY_AT}
out vec4 o;
vec3 painted(vec3 d) {
  float s = max(dot(d, uToSun), 0.0);
  vec4 c = vec4(0.0);
  if (uDome.z > 0.0 && d.z > 0.0) {
    c = textureLod(uSkyMap, onDome(skyGone(d, uDome.xy)), 0.0);
    if (uDome.w > 0.0) c = mix(c, textureLod(uSkyNext, onDome(skyGone(d, uGone)), 0.0), uDome.w);
  }
  vec3 sun = uShine * uSun * (smoothstep(0.99962, 0.99984, s) + 0.35 * pow(s, 900.0));
  return (blue(d) + sun) * (1.0 - c.a) + c.rgb;
}
void main() {
  vec3 d = normalize(vWay), c;
  if (uSpan.x > 0.0) c = mix(skyAt(d, 0.0), blue(d), smoothstep(0.75, 1.0, asin(d.z) / uSpan.x));
  else c = painted(d);
  o = vec4(min(vY < uHorizon ? hazeTo(d) : c, 1.0), 1.0);
}`;
