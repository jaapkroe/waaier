// The trees, the bushes and the plants of the 3D world (world3d.js), each
// as many times as there are of it: trees3d.js's models.
import { EX } from '../../engine/scenery.js';
import { SUNLIT } from '../shadows.js';
import { SHEET, TREE_IN, TREE_PART } from '../trees3d.js';
import { CLOUDS, CURVE, GRADED, HAZE, HAZED, LIGHT, SCENE, TINT } from './scene.js';

export const TREE_VS = `#version 300 es
${SCENE}
${TREE_IN}
uniform mat4 uM;
uniform vec3 uCam;
uniform vec2 uEye; // where the camera is
uniform float uBase;
uniform float uFar;
uniform float uNear; // how far off the leaves (the plants) come out (LEVELS)
out vec3 vCol;
out float vTone; // how light its spot of the crown is
out float vFog;
out vec3 vP;
out vec3 vN;
out highp vec4 vLeaf;
out highp vec3 vBark;
flat out float vSunny; // how much of the sun the clouds let through
${HAZE}
${CURVE}
${CLOUDS}
void main() {
  vec3 b = vec3(aAt.xy - uCam.xy, uBase + (aAt.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  vFog = haze(b);
  b.z -= fall(b.xy);
  float d = length(b), size = aAt.w * smoothstep(uFar, uFar * 0.7, d);
  // Each tree and plant from a distance of its own (by its turn) up to uNear: one by one, not along a line.
  float reach = uNear * (0.75 + 0.25 * fract(aLeaf.w * 0.477)), grow = uNear > 0.0 ? 1.0 - smoothstep(reach * 0.6, reach, distance(aAt.xy, uEye)) : 0.0;
${TREE_PART}
  vP = b + q * size;
  vN = n;
  vBark = q * size;
  gl_Position = size > 0.05 ? uM * vec4(vP, 1.0) : vec4(0.0, 0.0, -2.0, 1.0);
  vCol = col;
  vTone = tone;
  vSunny = shaded(aAt.xy);
}`;

// A bare tree's crown, in winter, is a haze of twigs that what lies behind
// shows through: drawn last, over the sky, a little of its colour over what
// is there (TWIGS), as often as the crown's faces lie over each other, so
// thicker where its lumps meet. Not a pattern of the screen's pixels, which
// lines up from crown to crown, the more so at a lower sharpness. uBare: 0
// the whole tree; 1 but that haze; 2 only it.
// Each in the colours of its picture (SHEETS, tint), once they have come
// (uSheets): a card's (vLeaf) what its picture leaves open is open, alpha
// saying how much of the pixel a leaf covers, the more of it kept the
// smaller it is; bark round the trunk, twice, BARK m high. A lump keeps its
// tree's colour, which is the picture's plain one as the tree has it.
const TWIGS = 0.35, BARK = 1.2;
// One for each of what a tree is drawn in, so that what is whole has no pixel
// to leave out (a GPU then knows sooner what lies behind it): 'wood', its trunk
// and lumps; 'leaves', cards; 'bare', the wood of a bare one.
export const treeFs = of => `#version 300 es
precision mediump float;
${SCENE}
in vec3 vCol;
in float vTone;
in float vFog;
in vec3 vN;
in highp vec4 vLeaf;
in highp vec3 vBark;
flat in float vSunny;
uniform float uBare;
uniform mediump sampler2DArray uLeaves;
uniform float uSheets;
${HAZED}
out vec4 o;
${SUNLIT}
${LIGHT}
${SHEET}
${TINT}
${GRADED}
float chroma(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
void main() {
  bool crown = abs(vLeaf.z) < 0.5;
${of === 'bare' ? '  if (uBare > 0.5 && crown == (uBare < 1.5)) discard;' : ''}
  vec3 c = vCol;
  vec3 plain = SHEET[int(vLeaf.w + 0.5)];
  vec4 to = toward(vCol, plain);
  float a = 1.0;
${of === 'leaves' ? `  vec4 t = texture(uLeaves, vLeaf.xyw);
  highp vec2 at = vLeaf.xy * vec2(textureSize(uLeaves, 0).xy), x = dFdx(at), y = dFdy(at);
  a = t.a * (1.0 + 0.25 * max(0.0, 0.5 * log2(max(dot(x, x), dot(y, y)))));
  a = clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0);
  // A card seen from its side is but a spike: it goes.
  a *= smoothstep(0.08, 0.3, abs(dot(normalize(cross(dFdx(vP), dFdy(vP))), normalize(vP))));
  if (a < 0.1) discard;
  // The season's colour on what has colour, a leaf's or a blade's, not on its grey twigs.
  c = tint(t.rgb, vec4(to.rgb * clamp(chroma(t.rgb) / max(chroma(plain), 0.05), 0.0, 1.0), to.a));
` : `  if (uSheets > 0.0 && !crown) {
    // Round the trunk from either side, so its seam has no jump in the mips.
    highp float u = atan(vBark.y, vBark.x) / 3.1415927, v = atan(-vBark.y, -vBark.x) / 3.1415927;
    highp float h = vBark.z / ${BARK.toFixed(2)};
    highp vec2 dx = vec2(dFdx(u), dFdx(h)), dy = vec2(dFdy(u), dFdy(h)), dv = vec2(dFdx(v), dFdy(v));
    if (abs(dx.x) + abs(dy.x) > 0.5) { dx.x = dv.x; dy.x = dv.y; }
    c = tint(textureGrad(uLeaves, vec3(u, h, vLeaf.w), dx, dy).rgb, to);
  }
`}  // A bare crown's twigs (uBare 2) of one light all over: no faces to be seen in the haze.
  highp vec3 n = normalize(vN);
  c *= uBare > 1.5 ? 0.8 * sqrt(0.5 * uSun + uSky) : vTone * light(n, vSunny * sunlit(n, vLeaf.z < -0.5 ? 1.0 : 4.0), 1.0, vLeaf.z < -0.5 ? 0.0 : 0.4);
  c = hazed(graded(c), vFog, vP);
  o = vec4(c, uBare > 1.5 ? ${TWIGS.toFixed(2)} : a);
}`;

// For the sun's maps (shadows.js): of a bare tree the boughs.
export const TREE_DEPTH_FS = `#version 300 es
precision mediump float;
in highp vec4 vLeaf;
uniform float uBare;
uniform mediump sampler2DArray uLeaves;
void main() { if ((uBare > 0.5 && abs(vLeaf.z) < 0.5) || (vLeaf.z > 0.5 && texture(uLeaves, vLeaf.xyw).a < 0.5)) discard; }`;

