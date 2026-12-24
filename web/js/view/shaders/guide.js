// The way one will ride, lit on the road of who explores (guide3d.js): a band with arrowheads along it, of its own light, so as clear by
// night and in the rain as in the sun, over any surface.
import { EX, liftOf } from '../../engine/seen.js';
import { HAZE, HAZED, SCENE } from './scene.js';

export const GUIDE_VS = `#version 300 es
${SCENE}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aWay; // how far aside, -1..1, m along, and how much it shows
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform float uMe; // m along, where I ride
out vec3 vWay;
out float vFog;
out highp vec3 vP;
${HAZE}
void main() {
  vec3 p = vec3(aPos.xy - uCam.xy, uBase + (aPos.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  float far = length(p);
  vFog = haze(p);
  p.z += 0.13 * ${liftOf('far')};
  vP = p;
  vWay = vec3(aWay.xy, aWay.z * smoothstep(uMe - 5.0, uMe - 1.0, aWay.y)); // it begins just behind me
  // Nearer than it is, where it is in the picture: over the road, however that is laid there, and under who rides on it.
  gl_Position = uM * vec4(p * (1.0 - min(0.15, 2.5 / far)), 1.0);
}`;
export const GUIDE_FS = `#version 300 es
precision highp float;
${SCENE}
in vec3 vWay;
in float vFog;
in highp vec3 vP;
uniform vec3 uBand;
out vec4 o;
${HAZED}
void main() {
  float aside = abs(vWay.x), m = vWay.y + 0.7 * aside, soft = fwidth(m), edge = fwidth(vWay.x);
  // Arrowheads 0.6 m deep, one every 2.5 m; from far off, where they are thinner than a pixel, as light as they are together.
  float at = abs(fract(m / 2.5) - 0.5) * 2.0, head = mix(1.0 - smoothstep(0.24 - soft, 0.24 + soft, at), 0.24, clamp(soft * 1.2 - 0.3, 0.0, 1.0));
  head *= 1.0 - smoothstep(0.72 - edge, 0.72 + edge, aside);
  float band = 1.0 - smoothstep(1.0 - 2.0 * edge, 1.0, aside);
  o = vec4(hazed(mix(uBand, vec3(0.98, 0.97, 0.93), head), vFog, vP), band * vWay.z * mix(0.55, 0.9, head));
}`;
