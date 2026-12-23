// A rider on a racing bike in the 3D world (world3d.js), a man or a woman,
// fine for near by or coarse for far off: a model whose parts hang on bones
// that pose() puts where the cranks and the rider's mode (riding()) have
// them, dressed as the rider's looks (lookOf) say. Metres: x to the right,
// y ahead, z up, from the road under the bike.
import { COLOURS, DESIGNS, NAMED, kitOf, rgb, seeded, toward } from '../engine/kit.js';

const add = (a, b, t = 1) => a.map((v, i) => v + b[i] * t);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => a + (b - a) * t;
// n points round: at(cos, sin) of each.
const round = (n, at) => Array.from({ length: n }, (_, i) => { const w = (i / n) * Math.PI * 2; return at(Math.cos(w), Math.sin(w)); });
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

// What a rider is made of: a picture of each (generate/textures.py makes
// them, engine/scenery.js's materialPicture names it), size m to a side in
// the part's own frame, which gives its paint the skin's, the hair's or the
// rubber's light and dark (docs/world3d.md, "Drawing it").
export const KIT = [{ name: 'skin', size: 0.2 }, { name: 'hair', size: 0.15 }, { name: 'tyre', size: 0.12 }];
// A rider's colours (lookOf), by name.
export const LOOKS = ['frame', 'dark', 'steel', 'tyre', 'jersey', 'accent', 'shorts', 'skin', 'socks', 'shoes', 'helmet', 'gloves', 'hair', 'lens'];
// What a corner of the model is part of: the shader (DRESS) gives it one of
// the rider's colours, look, or by where on its bone it is; and what it is
// made of, kit, or no picture where its paint or cloth is smooth (its gloss
// is not drawn). Wherever it is skin, it is of skin.
export const PARTS = [
  { name: 'frame', look: 'frame' }, { name: 'dark', look: 'dark' }, { name: 'steel', look: 'steel' }, { name: 'tyre', look: 'tyre', kit: 'tyre' },
  { name: 'jersey', look: 'jersey' }, // the torso: the shorts below the jersey, the neck above
  { name: 'sleeve', look: 'jersey' }, { name: 'hand', look: 'skin' }, // the upper arm; the forearm and a glove
  { name: 'thigh', look: 'shorts' }, { name: 'shin', look: 'skin' }, // the shorts' legs; a sock
  { name: 'shoe', look: 'shoes' }, { name: 'face', look: 'skin', kit: 'skin' }, { name: 'helmet', look: 'helmet' }, { name: 'stripe', look: 'accent' },
  { name: 'hair', look: 'hair', kit: 'hair' }, { name: 'lens', look: 'lens' },
];
const PART = Object.fromEntries(PARTS.map((p, i) => [p.name, i]));
// The numbers of a corner of the model: its place, its normal, its bone and its part.
export const RIDER_CORNER = 8;

// The bones: the bike (which leans under a sprinting rider) and what turns in it, then the rider's.
export const BONES = ['bike', 'front', 'rear', 'cranks', 'torso', 'head', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'armL', 'armR', 'foreL', 'foreR'];
const BONE = Object.fromEntries(BONES.map((k, i) => [k, i]));
export const BONES_N = BONES.length;
// The bones whose flesh is thicker or thinner with the rider's build (lookOf's girth).
export const BUILT = BONES.map(k => /^(torso|thigh|shin|arm|fore)/.test(k));

const WHEEL = 0.34, CRANK = 0.1725;
const REAR = [0, -0.41, WHEEL], FRONT = [0, 0.58, WHEEL], BOTTOM = [0, 0, 0.27]; // the hubs, and where the cranks turn
const SEAT = [0, -0.2, 0.8], HEAD = [0, 0.38, 0.86], CROWN = [0, 0.44, 0.69], BAR = [0, 0.47, 0.91];
const SADDLE = [0, -0.235, 0.905]; // the top of the saddle, some 10 cm under the hips, where the rider sits on it
// Where the hands hold the bars: on the hoods, and low in the drops; from
// the one to the other along the front of the bend (ROUND, a curve's pull).
const HOODS = [0.2, 0.56, 0.975], DROPS = [0.21, 0.545, 0.795], ROUND = [0.205, 0.71, 0.855];
const HIP = [-0.23, 1.01], THIGH = 0.43, SHIN = 0.425, UPPER = 0.29, FORE = 0.31; // the forearm to the middle of the hand
const SPINE = 0.555; // the back, from the hips to the head
// How far the back leans ahead, rad from upright: relaxed, with the hands
// on the hoods; racing, low, in the drops, and sprinting as low, out of the saddle.
const TIP = { relaxed: 0.82, racing: 1.12 };
// How a man and a woman are built, for a weight (kg; lookOf's girth makes a
// heavier rider a little thicker): how far out the hips and the shoulders are, how
// thick the arms and the calves, and the back from the hips up, [height, half its width, half its depth].
const MAN = { kg: 75, hip: 0.085, shoulder: 0.162, slim: 1, back: [[-0.1, 0.062, 0.052], [-0.07, 0.134, 0.1], [0, 0.17, 0.12], [0.09, 0.158, 0.108],
  [0.2, 0.145, 0.097], [0.31, 0.162, 0.11], [0.4, 0.18, 0.12], [0.48, 0.19, 0.11], [0.54, 0.155, 0.086], [0.585, 0.078, 0.066], [0.65, 0.06, 0.06]] };
const WOMAN = { kg: 62, hip: 0.093, shoulder: 0.138, slim: 0.9, back: [[-0.1, 0.067, 0.052], [-0.07, 0.146, 0.103], [0, 0.182, 0.124], [0.09, 0.16, 0.11],
  [0.2, 0.128, 0.092], [0.31, 0.138, 0.102], [0.4, 0.15, 0.106], [0.48, 0.16, 0.1], [0.54, 0.13, 0.076], [0.585, 0.066, 0.056], [0.65, 0.05, 0.05]] };
// Where on the torso the jersey ends below and the collar and the neck begin, m up the back.
const HEM = 0.06, COLLAR = 0.565, NECK = 0.59;
// How many corners round and along: far off, and near by.
const FINENESS = [{ around: 14, limb: 8, tube: 5, lump: [10, 7], hoop: 28, along: 1 }, { around: 32, limb: 16, tube: 8, lump: [20, 13], hoop: 56, along: 3 }];

// Rows of numbers with k − 1 more between each two, on a smooth curve through them.
const finer = (rows, k) => rows.flatMap((r, i) => (i + 1 < rows.length ? Array.from({ length: k }, (_, j) => {
  const [a, b, c] = [rows[Math.max(0, i - 1)], rows[i + 1], rows[Math.min(rows.length - 1, i + 2)]], t = j / k;
  return r.map((v, n) => 0.5 * (2 * v + (b[n] - a[n]) * t + (2 * a[n] - 5 * v + 4 * b[n] - c[n]) * t * t + (3 * v - a[n] - 3 * b[n] + c[n]) * t * t * t));
}) : [r]));

// The model: for each corner its place and normal on its bone, the bone and the part (RIDER_CORNER).
export function riderModel(woman = false, fine = false) {
  const out = [], { back, slim } = woman ? WOMAN : MAN, F = FINENESS[fine ? 1 : 0];
  let bone = 0, part = 0;
  const put = (p, n) => out.push(...p, ...n, bone, part);
  // Rings of points joined into a skin.
  const skin = rings => {
    const at = (i, j) => rings[i][(j + rings[i].length) % rings[i].length], n = rings[0].length;
    const middle = r => r.reduce((s, p) => add(s, p, 1 / r.length), [0, 0, 0]);
    const normal = (i, j) => {
      const c = cross(sub(at(i, j + 1), at(i, j - 1)), sub(at(Math.min(rings.length - 1, i + 1), j), at(Math.max(0, i - 1), j)));
      if (Math.hypot(...c) > 1e-9) return unit(c);
      // A ring that is a point closes the skin: there it faces straight out, away from the ring beside it.
      return Math.hypot(...sub(at(i, 1), at(i, 0))) < 1e-9 ? unit(sub(at(i, j), middle(rings[i ? i - 1 : 1]))) : null;
    };
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < n; j++) {
      const q = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]], flat = unit(cross(sub(at(i, j + 1), at(i, j)), sub(at(i + 1, j), at(i, j + 1))));
      for (const k of [0, 1, 2, 0, 2, 3]) put(at(...q[k]), normal(...q[k]) || flat);
    }
  };
  // From a to b, its radius at some places between (0..1), with round ends.
  const limb = (a, b, radii, n = F.limb) => {
    const z = unit(sub(b, a)), x = unit(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], z)), y = cross(z, x), l = Math.hypot(...sub(b, a));
    const ring = (t, r, off = 0) => round(n, (c, s) => add(add(add(a, z, t * l + off), x, c * r), y, s * r));
    const [r0, r1] = [radii[0][1], radii.at(-1)[1]], caps = n > 8 ? 4 : 2;
    const cap = (r, side) => Array.from({ length: caps }, (_, i) => (w => [Math.sin(w) * r, side * Math.cos(w) * r * 0.95])((0.06 + (0.94 * i) / caps) * (Math.PI / 2)));
    skin([...cap(r0, -1).map(([r, off]) => ring(0, r, off)), ...finer(radii, n > 8 ? 2 : 1).map(([t, r]) => ring(t, r)),
      ...cap(r1, 1).reverse().map(([r, off]) => ring(1, r, off))]);
  };
  const tube = (a, b, r, n = F.tube) => limb(a, b, [[0, r], [1, r]], n);
  // A round lump: its half sizes.
  const lump = (at, [rx, ry, rz], [n, rings] = F.lump) => skin(Array.from({ length: rings }, (_, i) => {
    const v = -Math.PI / 2 + ((i + 0.02) / (rings - 0.96)) * Math.PI;
    return round(n, (c, s) => [at[0] + c * Math.cos(v) * rx, at[1] + s * Math.cos(v) * ry, at[2] + Math.sin(v) * rz]);
  }));
  const small = F.lump.map(k => Math.max(5, Math.round(k * 0.7)));

  bone = BONE.bike;
  part = PART.frame;
  tube(SEAT, HEAD, 0.016); tube(BOTTOM, CROWN, 0.021); tube(BOTTOM, SEAT, 0.016); tube(HEAD, CROWN, 0.02);
  for (const s of [-1, 1]) {
    part = PART.frame;
    tube([s * 0.03, BOTTOM[1], BOTTOM[2]], [s * 0.06, REAR[1], REAR[2]], 0.009);
    tube([s * 0.02, SEAT[1] + 0.02, SEAT[2] - 0.12], [s * 0.06, REAR[1], REAR[2]], 0.008);
    part = PART.dark;
    tube([s * 0.03, CROWN[1], CROWN[2]], [s * 0.05, FRONT[1], FRONT[2]], 0.011);
    // The bars: across, ahead to the hood, and round down.
    const path = [[0, 0, 0], [0.18, 0, 0], [0.2, 0.09, 0], [0.205, 0.13, -0.07], [0.21, 0.06, -0.14]].map(([x, y, z]) => [s * x, BAR[1] + y, BAR[2] + z]);
    for (let i = 0; i + 1 < path.length; i++) tube(path[i], path[i + 1], 0.014);
    tube([s * 0.2, HOODS[1] - 0.03, BAR[2]], [s * 0.2, HOODS[1] + 0.05, BAR[2] + 0.04], 0.017);
  }
  tube(HEAD, BAR, 0.016);
  tube(SEAT, [0, SADDLE[1] + 0.01, SADDLE[2] - 0.035], 0.014);
  lump([0, SADDLE[1] - 0.035, SADDLE[2] - 0.022], [0.07, 0.07, 0.022], small);
  lump([0, SADDLE[1] + 0.075, SADDLE[2] - 0.02], [0.025, 0.11, 0.02], small);
  // A wheel, round its hub: the tyre, the rim, the hub and its spokes.
  for (const k of ['front', 'rear']) {
    bone = BONE[k];
    const hoop = (r, half, wide) => skin([[0, half], [1, 0], [0, -half], [-1, 0], [0, half]]
      .map(([x, h]) => round(F.hoop, (c, s) => [x * wide, c * (r + h), -s * (r + h)])));
    part = PART.tyre;
    hoop(WHEEL - 0.013, 0.013, 0.013);
    part = PART.dark;
    hoop(WHEEL - 0.04, 0.016, 0.01);
    part = PART.steel;
    tube([-0.05, 0, 0], [0.05, 0, 0], 0.018);
    for (let i = 0; i < 10; i++) { const w = (i / 10) * Math.PI * 2; tube([(i % 2 ? 1 : -1) * 0.025, 0, 0], [0, Math.cos(w) * 0.29, Math.sin(w) * 0.29], 0.0018, 3); }
  }
  bone = BONE.cranks;
  part = PART.dark;
  for (const s of [-1, 1]) {
    tube([s * 0.07, 0, 0], [s * 0.085, 0, s * CRANK], 0.011);
    tube([s * 0.085, 0, s * CRANK], [s * 0.15, 0, s * CRANK], 0.012);
  }
  part = PART.steel;
  skin([[0.06, 0.1], [0.064, 0.1], [0.064, 0.085], [0.06, 0.085], [0.06, 0.1]].map(([x, r]) => round(F.hoop / 2, (c, s) => [x, c * r, -s * r])));

  // The rider. The back along z from the hips, a little square across, closed below.
  bone = BONE.torso;
  part = PART.jersey;
  const square = v => Math.sign(v) * Math.abs(v) ** 0.85;
  skin(finer([[back[0][0] - 0.015, 0, 0], ...back], F.along).map(([z, w, d]) => round(F.around, (c, s) => [square(c) * w, square(s) * d, z])));
  if (woman) for (const s of [-1, 1]) lump([s * 0.058, 0.062, 0.33], [0.056, 0.048, 0.058], small);
  bone = BONE.head;
  part = PART.face;
  lump([0, 0.01, 0.09], [0.075, 0.095, 0.115]);
  // Hair under the helmet, at the back and the sides; and a ponytail.
  part = PART.hair;
  lump([0, -0.014, 0.098], [0.078, 0.09, 0.072]);
  if (woman) limb([0, -0.1, 0.07], [0, -0.21, -0.07], [[0, 0.02], [0.15, 0.03], [0.6, 0.026], [1, 0.01]]);
  part = PART.helmet;
  lump([0, -0.015, 0.165], [0.098, 0.14, 0.085], F.lump.map(k => k + 2));
  part = PART.stripe;
  lump([0, -0.02, 0.172], [0.03, 0.138, 0.084], small);
  // Glasses round the face at the eyes: a band out and back in.
  part = PART.lens;
  const eyes = z => { const k = Math.sqrt(1 - ((z - 0.09) / 0.115) ** 2); return [0.075 * k, 0.095 * k]; };
  const arc = (z, out, n = F.limb) => Array.from({ length: n + 1 }, (_, i) => {
    const w = (i / n - 0.5) * 2.6, [rx, ry] = eyes(z);
    return [Math.sin(w) * rx * out, 0.01 + Math.cos(w) * ry * out, z];
  });
  skin([0.086, 0.099, 0.112].map(z => [...arc(z, 1.12).reverse(), ...arc(z, 1.05)]));
  const thin = radii => radii.map(([t, r]) => [t, r * slim]);
  for (const s of ['L', 'R']) {
    bone = BONE['thigh' + s];
    part = PART.thigh;
    limb([0, 0, 0], [0, 0, THIGH], [[0, 0.09], [0.35, 0.084], [0.7, 0.066], [0.9, 0.055], [1, 0.053]]);
    bone = BONE['shin' + s];
    part = PART.shin;
    limb([0, 0, 0], [0, 0, SHIN], thin([[0, 0.052], [0.28, 0.059], [0.65, 0.043], [1, 0.035]]));
    bone = BONE['foot' + s];
    part = PART.shoe;
    limb([0, -0.06, -0.045], [0, 0.13, -0.055], [[0, 0.036], [0.5, 0.041], [1, 0.032]]);
    bone = BONE['arm' + s];
    part = PART.sleeve;
    limb([0, 0, 0], [0, 0, UPPER], thin([[0, 0.057], [0.4, 0.05], [0.8, 0.041], [1, 0.038]]));
    bone = BONE['fore' + s];
    part = PART.hand;
    limb([0, 0, 0], [0, 0, FORE], thin([[0, 0.04], [0.3, 0.041], [0.76, 0.028], [0.82, 0.031], [1, 0.034]]));
  }
  return new Float32Array(out);
}

// How the shader dresses a rider: the colour (LOOKS) of a corner of a part
// (PARTS), at p on its bone, facing n there, by the rider's uDesign (one of
// engine/kit.js's DESIGNS) and uCut (lookOf); how much of the jersey's second
// colour lies on it there, two; and kit, what it is made of (KIT, or none
// past its end). A design is as soft at its edges as a pixel is wide (w), and
// evens out where that is wider than what it repeats.
const glsl = (name, list) => list.map((k, i) => `const int ${name}_${(k.name || k).toUpperCase()} = ${i};`).join('\n');
const MADE = KIT.map(k => k.name), LOOK = Object.fromEntries(LOOKS.map((k, i) => [k, i]));
export const DRESS = `uniform float uDesign;
uniform vec4 uCut;
${glsl('P', PARTS)}
${glsl('L', LOOKS)}
${glsl('D', DESIGNS)}
const int LOOK_OF[${PARTS.length}] = int[](${PARTS.map(p => LOOK[p.look]).join(', ')});
const int KIT_OF[${PARTS.length}] = int[](${PARTS.map(p => (p.kit ? MADE.indexOf(p.kit) : KIT.length)).join(', ')});
float over(highp float x, float edge, float w) { return clamp((x - edge) / w + 0.5, 0.0, 1.0); }
float between(highp float x, float a, float b, float w) { return over(x, a, w) - over(x, b, w); }
// The first 'part' of every 'size'.
float every(highp float x, float size, float part, float w) {
  highp float at = fract(x / size) * size;
  return mix(between(at, 0.0, part * size, w) + over(at, size, w), part, clamp(1.5 * w / size - 0.5, 0.0, 1.0));
}
// Dots, n round a part r thick: v along it.
float dots(highp vec3 p, float n, float r, float w) {
  highp float row = p.z / 0.082, u = atan(p.x, p.y) / 6.2831853 * n + 0.5 * mod(floor(row), 2.0);
  highp vec2 at = (vec2(fract(u), fract(row)) - 0.5) * vec2(6.2831853 * r / n, 0.082);
  return mix(1.0 - over(length(at), 0.027, w), 0.32, clamp(w / 0.05 - 0.5, 0.0, 1.0));
}
// How much of the second colour is on the torso here, and on a sleeve.
float onTorso(int d, highp vec3 p, vec3 n, float w) {
  highp float z = p.z, x = abs(p.x);
  if (d == D_BAND) return between(z, 0.3, 0.37, w);
  if (d == D_HOOPS) return z > 0.12 && z < 0.5 ? every(z - 0.12, 0.11, 0.45, w) : 0.0;
  if (d == D_SIDES) return abs(n.x) > 0.72 ? 1.0 : 0.0;
  if (d == D_YOKE) return over(z, 0.42, w);
  if (d == D_HALVES) return 1.0 - over(z, 0.25, w);
  if (d == D_STRIPE) return 1.0 - over(x, 0.035, w);
  if (d == D_SASH) return 1.0 - over(abs(p.x + (z - 0.3) * 0.9), 0.05, w);
  if (d == D_CHEVRON) return 1.0 - over(abs(z - 0.36 + x * 0.7), 0.035, w);
  if (d == D_PANEL) return between(z, 0.225, 0.425, w) - between(z, 0.24, 0.252, w) - between(z, 0.398, 0.41, w);
  if (d == D_STRIPES) return every((atan(p.x, p.y) / 6.2831853 + 0.25 / 16.0) * 0.85, 0.85 / 16.0, 0.5, w); // 16 round it
  if (d == D_DOTS) return dots(p, 11.0, 0.155, w);
  if (d == D_FADE) return 0.2 * (over(z, 0.14, w) + over(z, 0.215, w) + over(z, 0.29, w) + over(z, 0.365, w) + over(z, 0.44, w));
  return 0.0;
}
float onSleeve(int d, highp vec3 p, float end, float w) {
  float hem = over(p.z, end - 0.025, w);
  if (d == D_SIDES || d == D_YOKE || d == D_FADE) return 1.0;
  if (d == D_HOOPS) return max(hem, every(p.z - 0.03, 0.11, 0.45, w));
  if (d == D_DOTS) return max(hem, dots(p, 4.0, 0.05, w));
  return hem;
}
int dress(int part, highp vec3 p, vec3 n, out int kit, out float two) {
  int d = int(uDesign + 0.5), c = LOOK_OF[part];
  highp vec3 wide = fwidth(p);
  float w = max(0.0004, length(wide) * 0.8);
  kit = KIT_OF[part];
  two = 0.0;
  if (part == P_JERSEY) {
    c = p.z < ${HEM} ? L_SHORTS : p.z > ${NECK} ? L_SKIN : L_JERSEY;
    if (c == L_JERSEY) two = max(over(p.z, ${COLLAR}, w), onTorso(d, p, n, w));
  } else if (part == P_SLEEVE) {
    c = p.z > uCut.z * ${UPPER} ? L_SKIN : L_JERSEY;
    if (c == L_JERSEY) two = onSleeve(d, p, uCut.z * ${UPPER}, w);
  } else if (part == P_HAND) c = p.z > uCut.w * ${FORE} ? L_GLOVES : L_SKIN;
  else if (part == P_THIGH) c = p.z < uCut.x * ${THIGH} ? L_SHORTS : L_SKIN;
  else if (part == P_SHIN) c = p.z > uCut.y * ${SHIN} ? L_SOCKS : L_SKIN;
  else if (part == P_HELMET) c = p.z < 0.13 ? L_DARK : L_HELMET;
  if (c == L_SKIN) kit = ${MADE.indexOf('skin')};
  return c;
}`;

// Black cloth and paint as dark as they are, with light enough on them to show their form.
const [WHITE, BLACK, YELLOW, SKY, NAVY] = COLOURS.slice(8), GREY = '#c9ccd0';
// Skins from light to dark, and hair, each named in screens/wardrobe.js. By a name, from DARK_SKIN on only the dark hair (the first two) or grey.
export const SKINS = ['#f3d2b6', '#e8bc98', '#d9a47c', '#b97c53', '#8f5a38', '#6a3f26', '#4e2d1c'];
const DARK_SKIN = 4, GREY_HAIR = '#9a9a96';
export const HAIRS = ['#1e1612', '#3b2618', '#5b3d28', '#8a5a33', '#b58a52', '#d8bd86', '#8e4325', GREY_HAIR];
const SOCKS = [0.86, 0.46]; // where short and long ones begin, of the shin from the knee down
const LENSES = [BLACK, BLACK, '#26314f', '#4a2d5c', '#5e3a14', '#2a4a3a'];
// How a rider looks, the same on every screen: by who it is (its kit's seed,
// else a name, else its id), in its colour (engine/kit.js's COLOURS), and as it is or chose: a
// man or a woman, its weight kg, its skin (1 to 7 of SKINS) and hair (1 to 8
// of HAIRS), 0 where not known, and its kit (engine/kit.js's CHOICES). Its
// clothes, skin and hair (wear, a colour each of LOOKS; paint, the same for
// the shader, 0..1; skin and hair, which of them), the jersey's design (of
// DESIGNS), where the shorts, the socks, the sleeves and the gloves begin or
// end (cut, of their bones), whether it wears glasses, how thick it is built
// (girth: a little more as it is heavier), and how it rides: how its head
// looks up (nod), its elbows out and its back more or less bent (hunch).
export function lookOf(who, color, { woman = false, kg = 0, skin = 0, hair = 0, kit } = {}) {
  const mine = kitOf(kit), r = seeded(`${mine.seed || who}`), pick = list => list[Math.floor(r() * list.length)], between = (a, b) => lerp(a, b, r());
  woman = !!woman;
  const built = woman ? WOMAN : MAN, girth = kg ? Math.min(1.12, Math.max(0.9, (kg / built.kg) ** 0.3)) : 1;
  const far = (c, from, d) => rgb(c).reduce((s, v, i) => s + Math.abs(v - rgb(from)[i]), 0) > d;
  // A second colour, not one to take for skin; drawn even where it chose its own, so the rest of its kit stays as its name has it.
  const given = pick([WHITE, WHITE, BLACK, NAVY, YELLOW, '#d23a32', SKY, toward(color, 0.55), toward(color, -0.55)]
    .filter(c => far(c, color, 0.45) && SKINS.every(k => far(c, k, 0.35)))), accent = mine.second ? COLOURS[mine.second - 1] : given;
  // One thing besides the jersey, or none, in its colour; never the shorts, which with the jersey seen from behind are one bulge.
  const own = pick(['frame', 'frame', 'helmet', 'socks', 'shoes', 'gloves', '', '']), or = (k, list) => (own === k ? color : pick(list));
  const design = Math.floor(r() * NAMED), gloves = own === 'gloves' ? color : pick([BLACK, '#2b3b44', WHITE, null]);
  // The skin and the hair as its name has them, likewise.
  const drawn = Math.floor(r() * SKINS.length), tone = skin >= 1 && skin <= SKINS.length ? skin - 1 : drawn;
  const by = {
    frame: or('frame', [BLACK, WHITE, GREY, accent]), dark: '#20262b', steel: '#8d959b', tyre: '#1f262b',
    jersey: color, accent, shorts: pick([BLACK, BLACK, BLACK, NAVY, '#3a3f45']), skin: SKINS[tone],
    socks: or('socks', [WHITE, WHITE, BLACK, accent]), shoes: or('shoes', [WHITE, BLACK, BLACK, GREY]),
    helmet: or('helmet', [WHITE, WHITE, BLACK, accent, GREY]), gloves: gloves || BLACK,
    hair: pick(drawn < DARK_SKIN ? HAIRS : HAIRS.slice(0, 2).concat(GREY_HAIR)), lens: pick(LENSES),
  };
  if (hair >= 1 && hair <= HAIRS.length) by.hair = HAIRS[hair - 1];
  const look = {
    woman, skin: tone + 1, hair: HAIRS.indexOf(by.hair) + 1, design, glasses: r() < 0.7, wear: by, paint: null,
    cut: [between(0.55, 0.75), between(0.55, 0.75), between(0.6, 0.85), gloves ? 0.8 : 2],
    girth, nod: between(0.1, 0.26), elbows: between(0.25, 0.6), hunch: between(-0.04, 0.06),
  };
  // What it chose of its kit in place of what its name gives.
  for (const [k, part] of [['shorts', 'shorts'], ['helmet', 'helmet'], ['socks', 'socks'], ['bike', 'frame']]) if (mine[k]) by[part] = COLOURS[mine[k] - 1];
  if (mine.design) look.design = mine.design - 1;
  if (mine.high) look.cut[1] = SOCKS[mine.high - 1];
  look.paint = new Float32Array(LOOKS.flatMap(k => rgb(by[k])));
  return look;
}
// ... kept, by who it is, for the pictures that ask it every frame. r: a rider as ride.js gives the picture.
const kept = new Map();
export function lookFor(r) {
  const who = r.who || r.id, key = [who, r.color, !!r.woman, r.kg || 0, r.skin || 0, r.hair || 0, ...Object.entries(r.kit || {})].join();
  if (kept.size > 500) kept.clear();
  if (!kept.has(key)) kept.set(key, lookOf(who, r.color, r));
  return kept.get(key);
}

// How a rider rides (docs/world3d.md, "The riders"), by effort (watts over FTP):
// relaxed; racing, low, from `on` and till below `off`; sprinting, out of
// the saddle, likewise, and only while pedalling. Each comes and goes at its
// rate a second. o: the rider's from the frame before; for pose().
export const MODES = { racing: { on: 0.8, off: 0.65, rate: 2 }, sprinting: { on: 1.5, off: 1.3, rate: 5, pedal: 30 } };
export function riding(o, effort, cadence, dt) {
  o.on ||= {};
  for (const [k, m] of Object.entries(MODES)) {
    o.on[k] = (cadence || 0) > (m.pedal ?? -1) && (effort >= m.on || (o.on[k] && effort >= m.off));
    o[k] = (o[k] || 0) + ((o.on[k] ? 1 : 0) - (o[k] || 0)) * Math.min(1, dt * m.rate);
  }
  return o;
}

// Where b is, l0 from a and l1 from c: bent towards `to`.
function bend(a, c, l0, l1, to) {
  const ac = sub(c, a), d = Math.min(Math.hypot(...ac), (l0 + l1) * 0.999), z = unit(ac), t = (l0 * l0 - l1 * l1 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l0 * l0 - t * t));
  const side = unit(add(to, z, -(to[0] * z[0] + to[1] * z[1] + to[2] * z[2])));
  return add(add(a, z, t), side, h);
}

const PLAIN = lookOf('', '#888888');
// The bones of a rider, 16 numbers each, column by column. a: the cranks' angle, 0 with the right foot
// down; rolled: m the wheels have gone; how: its modes (riding()), each 0 to 1; look: lookOf's.
export function pose(a, rolled = 0, { racing = 0, sprinting = 0 } = {}, look = PLAIN) {
  const out = new Float32Array(16 * BONES_N), build = look.woman ? WOMAN : MAN, low = Math.max(racing, sprinting);
  const put = (k, x, y, z, at) => out.set([...x, 0, ...y, 0, ...z, 0, ...at, 1], BONE[k] * 16);
  // Sprinting, the bike leans from side to side under the rider, about the road.
  const tilt = Math.sin(a) * sprinting * 0.16, ct = Math.cos(tilt), st = Math.sin(tilt);
  const lean = ([x, y, z]) => [x * ct + z * st, y, z * ct - x * st];
  const X = lean([1, 0, 0]), Z = lean([0, 0, 1]), Y = [0, 1, 0];
  const turned = w => [add(Y.map(v => v * Math.cos(w)), Z, -Math.sin(w)), add(Y.map(v => v * Math.sin(w)), Z, Math.cos(w))];
  put('bike', X, Y, Z, [0, 0, 0]);
  const roll = (rolled / WHEEL) % (Math.PI * 2);
  put('front', X, ...turned(roll), lean(FRONT));
  put('rear', X, ...turned(roll), lean(REAR));
  put('cranks', X, ...turned(a + Math.PI), lean(BOTTOM));

  const sway = Math.sin(a) * (0.008 + sprinting * 0.02), hips = [sway, HIP[0] + racing * 0.02 + sprinting * 0.2, HIP[1] + sprinting * 0.06];
  const tip = lerp(TIP.relaxed, TIP.racing, low) + look.hunch;
  const up = [-sway * 0.8, Math.sin(tip), Math.cos(tip)], spine = unit(up), ahead = unit(cross(spine, [1, 0, 0])), right = cross(ahead, spine);
  put('torso', right, ahead, spine, hips);
  // The head looks ahead, not down with the back.
  const neck = add(hips, spine, SPINE + 0.055), nod = look.nod;
  put('head', [1, 0, 0], [0, Math.cos(nod), -Math.sin(nod)], [0, Math.sin(nod), Math.cos(nod)], neck);
  // A limb's bone: along it, its front towards `to`.
  const along = (k, from, till, to) => { const z = unit(sub(till, from)), x = unit(cross(to, z)); put(k, x, cross(z, x), z, from); };
  // The hands from the hoods round the front of the bend to the drops.
  const grip = HOODS.map((v, c) => (1 - low) ** 2 * v + 2 * low * (1 - low) * ROUND[c] + low ** 2 * DROPS[c]);
  for (const [k, s] of [['L', -1], ['R', 1]]) {
    const w = a + (s > 0 ? 0 : Math.PI);
    const pedal = lean(add(BOTTOM, [s * 0.115, -Math.sin(w) * CRANK, -Math.cos(w) * CRANK]));
    // The heel a little up behind and a little down in front, and up sprinting.
    const heel = 0.22 + 0.16 * Math.sin(w) + 0.2 * sprinting, foot = [0, Math.cos(heel), -Math.sin(heel)], rise = [0, Math.sin(heel), Math.cos(heel)];
    const ankle = add(add(pedal, foot, -0.1), rise, 0.105), hip = add(hips, right, s * build.hip);
    const knee = bend(hip, ankle, THIGH, SHIN, [s * 0.12, 1, 0.3]);
    along('thigh' + k, hip, knee, [0, 1, 0]);
    along('shin' + k, knee, add(knee, unit(sub(ankle, knee)), SHIN), [0, 1, 0]);
    put('foot' + k, [1, 0, 0], foot, rise, ankle);
    const shoulder = add(add(hips, spine, SPINE - 0.055), right, s * build.shoulder), hand = lean([s * grip[0], grip[1], grip[2]]);
    const elbow = bend(shoulder, hand, UPPER, FORE, [s * look.elbows, -0.25, -0.6]);
    along('arm' + k, shoulder, elbow, [0, 1, 0]);
    along('fore' + k, elbow, add(elbow, unit(sub(hand, elbow)), FORE), [0, 1, 0]);
  }
  return out;
}
