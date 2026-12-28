// What lies on the road for who explores (guide3d.js): the way one takes, a band with small arrows in it, and an arrow for each other way
// on. Of its own light, so as clear by night and in the rain as in the sun, over any surface.
import { EX, liftOf } from '../../engine/seen.js';
import { HAZE, HAZED, SCENE } from './scene.js';

export const GUIDE_VS = `#version 300 es
${SCENE}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aWay; // how far aside in the band, -1..1, m along, and how much of it shows; or what else it is, below 0 (guide3d.js)
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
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
  vWay = aWay;
  // Nearer than it is, where it is in the picture: over the road, however that is laid there, and under who rides on it.
  gl_Position = uM * vec4(p * (1.0 - min(0.15, 2.5 / far)), 1.0);
}`;
export const GUIDE_FS = `#version 300 es
precision highp float;
${SCENE}
in vec3 vWay;
in float vFog;
in highp vec3 vP;
uniform vec3 uTaken;
uniform float uShow; // all of it, 0..1: it comes as one comes nearer
out vec4 o;
${HAZED}
void main() {
  const vec3 WHITE = vec3(0.95, 0.94, 0.9); // as the paint on a road
  float aside = abs(vWay.x), m = vWay.y + 0.5 * aside, soft = fwidth(m), edge = fwidth(vWay.x);
  // Another way on, the plate, and on that the way one takes and the others.
  if (vWay.z < -0.5) {
    int what = int(-vWay.z + 0.5);
    o = vec4(hazed(what == 2 ? uTaken : WHITE, vFog, vP), uShow * (what == 1 ? 0.75 : what == 2 ? 0.88 : what == 3 ? 1.0 : 0.42));
    return;
  }
  // Arrowheads 0.6 m deep, one every 2.5 m; from far off, where they are thinner than a pixel, as light as they are together.
  float at = abs(fract(m / 2.5) - 0.5) * 2.0, head = mix(1.0 - smoothstep(0.24 - soft, 0.24 + soft, at), 0.24, clamp(soft * 1.2 - 0.3, 0.0, 1.0));
  head *= 1.0 - smoothstep(0.72 - edge, 0.72 + edge, aside);
  float band = 1.0 - smoothstep(1.0 - 2.0 * edge, 1.0, aside);
  o = vec4(hazed(mix(uTaken, WHITE, head), vFog, vP), band * vWay.z * uShow * mix(0.75, 0.95, head));
}`;
