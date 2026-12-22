// The sky of the 3D world (world3d.js).
import { GRADED, SCENE, SKY_AT } from './scene.js';

// The sky: one triangle over the whole screen, behind all else, drawn last
// so only what nothing covers is coloured. Its colours from the horizon up,
// and over them its picture all the way round (docs/world3d.md, "The sky"):
// by the way each pixel looks (uRay: lens's rays), its sun towards the sun
// (uSkies), up to the top of the picture. Below the horizon the haze.
export const SKY_VS = `#version 300 es
layout(location = 0) in vec2 aXY;
uniform mat3 uRay;
out float vY;
out vec3 vWay;
void main() { gl_Position = vec4(aXY, 1.0, 1.0); vY = aXY.y; vWay = uRay * vec3(aXY, 1.0); }`;
export const SKY_FS = `#version 300 es
precision highp float;
${SCENE}
in float vY;
in vec3 vWay;
uniform float uHorizon;
${GRADED}
${SKY_AT}
out vec4 o;
void main() {
  float t = clamp((vY - uHorizon) / max(0.05, 1.0 - uHorizon), 0.0, 1.0);
  vec3 c = mix(uLow.rgb, uTop.rgb, sqrt(t));
  float span = mix(uSkies.x, uSkies.y, uSkies.z);
  if (span > 0.0) {
    vec3 d = normalize(vWay);
    c = mix(skyAt(d, 0.0), c, smoothstep(0.75, 1.0, asin(d.z) / span));
  }
  o = vec4(vY < uHorizon ? uHaze : c, 1.0);
}`;

