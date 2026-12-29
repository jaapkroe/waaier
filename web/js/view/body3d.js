// What a rider on a racing bike in the 3D world is made of (docs/world3d.md, "The riders"): the shape, on the bones of
// rider3d.js, and how the shader dresses it. Apart from those, as the home page needs only them: this comes with the first
// rider that is drawn in 3D.
import { DESIGNS } from '../engine/kit.js';
import { bikeOf, handOf } from './bike3d.js';
import { BONE, BOTTOM, FORE, LOOKS, SHIN, THIGH, UPPER, add, cross, sub, unit } from './rider3d.js';

// n points round: at(cos, sin) of each.
const dot = (a, b) => a.reduce((t, v, i) => t + v * b[i], 0);
const round = (n, at) => Array.from({ length: n }, (_, i) => { const w = (i / n) * Math.PI * 2; return at(Math.cos(w), Math.sin(w)); });

// What a rider is made of: a picture of each (generate/textures.py makes
// them, engine/scenery.js's materialPicture names it), size m to a side in
// the part's own frame, which gives its paint the skin's, the hair's or the
// rubber's light and dark (docs/world3d.md, "Drawing it").
export const KIT = [{ name: 'skin', size: 0.2 }, { name: 'hair', size: 0.15 }, { name: 'tyre', size: 0.12 }];
// What a corner of the model is part of: the shader (DRESS) gives it one of
// the rider's colours, look, or by where on its bone it is; and what it is
// made of, kit, or no picture where its paint or cloth is smooth. Wherever it
// is skin, it is of skin.
export const PARTS = [
  { name: 'frame', look: 'frame' }, { name: 'dark', look: 'dark' }, { name: 'steel', look: 'steel' }, { name: 'tyre', look: 'tyre', kit: 'tyre' },
  { name: 'wall', look: 'wall' }, { name: 'disc', look: 'steel' }, { name: 'chain', look: 'steel' }, { name: 'tape', look: 'tyre' }, // a tyre's side; the bars' tape and the hoods
  { name: 'jersey', look: 'jersey' }, // the torso: the shorts below the jersey, the neck above
  { name: 'sleeve', look: 'jersey' }, { name: 'fore', look: 'skin' }, { name: 'hand', look: 'skin' }, { name: 'thumb', look: 'skin' }, // the upper arm, the forearm, and a glove
  { name: 'thigh', look: 'shorts' }, { name: 'shin', look: 'skin' }, // the shorts' legs; a sock
  { name: 'shoe', look: 'shoes' }, { name: 'face', look: 'skin', kit: 'skin' }, { name: 'helmet', look: 'helmet' }, { name: 'stripe', look: 'accent' },
  { name: 'hair', look: 'hair', kit: 'hair' }, { name: 'lens', look: 'lens' }, { name: 'bottle', look: 'accent' },
];
const PART = Object.fromEntries(PARTS.map((p, i) => [p.name, i]));
// The numbers of a corner of the model: its place, its normal, its bone and its part.
export const RIDER_CORNER = 8;

// The tables of shapes below are in mm.
const mm = rows => rows.map(r => r.map(v => v / 1000));
// How thick the arms and the calves of a man and a woman are, and the torso from the hips up: [height, half its width, how deep
// it is in front, and behind].
const MAN = { slim: 1,
  torso: mm([[-115, 12, 12, 14], [-100, 66, 50, 58], [-70, 132, 85, 108], [-10, 166, 106, 134], [50, 161, 103, 121], [110, 147, 99, 100], [190, 138, 96, 90],
    [270, 147, 103, 95], [350, 166, 111, 105], [420, 181, 112, 112], [480, 184, 99, 107], [535, 152, 77, 90], [572, 92, 63, 74], [600, 62, 57, 62], [650, 54, 54, 56]]) };
const WOMAN = { slim: 0.9,
  torso: mm([[-115, 12, 12, 14], [-100, 70, 50, 60], [-70, 143, 84, 112], [-10, 177, 106, 138], [50, 169, 102, 123], [110, 147, 95, 98], [190, 123, 87, 83],
    [270, 127, 94, 86], [350, 141, 100, 94], [420, 153, 100, 98], [480, 156, 87, 93], [535, 128, 67, 78], [572, 78, 55, 63], [600, 53, 49, 53], [650, 46, 46, 48]]) };
// The limbs of who rides a lot, lean, with the muscles that do it: along the
// bone (m), how far the flesh reaches outward, inward, in front and behind.
const FLESH = {
  // The broad muscle in front, the drop above the inside of the knee, and the kneecap.
  thigh: mm([[-60, 12, 12, 12, 14], [-45, 56, 48, 52, 64], [0, 86, 72, 78, 95], [80, 89, 76, 86, 92], [170, 83, 71, 88, 81], [260, 71, 64, 79, 67],
    [340, 57, 61, 65, 55], [390, 50, 53, 57, 51], [430, 47, 48, 57, 48], [460, 36, 37, 46, 36], [474, 10, 10, 14, 10]]),
  // The calf, high and behind, and a thin ankle.
  shin: mm([[-36, 10, 10, 14, 10], [-26, 34, 34, 42, 34], [5, 46, 46, 50, 46], [50, 48, 49, 43, 56], [105, 52, 55, 41, 70], [160, 50, 54, 40, 71],
    [225, 41, 43, 37, 57], [300, 32, 33, 33, 41], [375, 28, 29, 31, 36], [420, 31, 32, 32, 35], [455, 12, 12, 14, 14]]),
  arm: mm([[-56, 10, 10, 10, 10], [-42, 36, 30, 33, 35], [0, 51, 41, 48, 48], [55, 47, 39, 47, 44], [130, 38, 36, 45, 41], [215, 34, 33, 38, 36],
    [275, 32, 32, 32, 34], [317, 32, 32, 31, 34], [347, 10, 10, 10, 12]]),
  // The forearm, to a flat wrist; in front is the back of the hand's side.
  fore: mm([[-30, 10, 10, 10, 10], [-12, 31, 31, 29, 32], [35, 37, 35, 35, 36], [90, 34, 33, 32, 31], [150, 28, 27, 25, 25], [210, 24, 24, 19, 19],
    [245, 24, 23, 17, 17], [267, 21, 20, 14, 14], [277, 8, 8, 6, 6]]),
};
// The head from the chin to the crown, and a helmet over it: [height, half its width, and how far it reaches ahead and back].
const SKULL = mm([[-34, 8, 76, 58], [-28, 24, 88, 36], [-10, 43, 96, 0], [14, 55, 98, -36], [45, 66, 97, -66], [82, 71, 93, -85], [108, 73, 99, -92],
  [150, 71, 88, -90], [188, 50, 56, -62], [203, 10, 10, -14]]);
const HELMET = mm([[119, 12, 20, -20], [114, 84, 106, -104], [122, 96, 121, -130], [142, 100, 130, -166], [166, 99, 128, -180], [194, 92, 114, -166],
  [218, 77, 86, -130], [236, 54, 52, -84], [248, 26, 18, -40], [252, 4, -6, -16]]);
// Where on the torso the jersey ends below and the collar and the neck begin, m up the back.
const HEM = 0.06, COLLAR = 0.565, NECK = 0.59;
// How many corners round and along: far off, near by, and of my own as I see it from the bike. path: along a bent tube.
const FINENESS = [{ around: 14, limb: 8, tube: 5, flat: 6, finger: 4, lump: [7, 5], small: [5, 4], hoop: 24, along: 1, path: 1, spokes: 10 },
  { around: 26, limb: 12, tube: 8, flat: 10, finger: 7, lump: [12, 7], small: [8, 5], hoop: 46, along: 2, path: 1, spokes: 20 },
  { around: 28, limb: 20, tube: 14, flat: 16, finger: 12, lump: [16, 10], small: [14, 10], hoop: 80, along: 3, path: 3, spokes: 20 }];

// Rows of numbers with k − 1 more between each two, on a smooth curve through them.
const finer = (rows, k) => rows.flatMap((r, i) => (i + 1 < rows.length ? Array.from({ length: k }, (_, j) => {
  const [a, b, c] = [rows[Math.max(0, i - 1)], rows[i + 1], rows[Math.min(rows.length - 1, i + 2)]], t = j / k;
  return r.map((v, n) => 0.5 * (2 * v + (b[n] - a[n]) * t + (2 * a[n] - 5 * v + 4 * b[n] - c[n]) * t * t + (3 * v - a[n] - 3 * b[n] + c[n]) * t * t * t));
}) : [r]));

// The model: for each corner its place and normal on its bone, the bone and the part (RIDER_CORNER). level: how fine (FINENESS);
// 2: as I see myself, without my head and my body.
export function riderModel(woman = false, level = 0) {
  const out = [], { torso, slim } = woman ? WOMAN : MAN, F = FINENESS[+level], fine = level > 0;
  let bone = 0, part = 0, size = 1; // size: m to one of what the shapes are given in
  const on = (b, p) => { bone = BONE[b]; part = PART[p]; };
  const put = (p, n) => out.push(...p.map(v => v * size), ...n, bone, part);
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
  // Through its cuts: rows of a middle and two half axes, [...middle, ...across, ...up], on a smooth curve; flat at its ends.
  const loft = (rows, n = F.flat, e = 0.85) => {
    const all = finer(rows, F.path), at = (r, k) => r.slice(3 * k, 3 * k + 3), ring = (r, more) => {
      const [m, a, b] = [0, 1, 2].map(k => at(r, k)), i = all.indexOf(r), way = sub(at(all[Math.min(all.length - 1, i + 1)], 0), at(all[Math.max(0, i - 1)], 0));
      const up = dot(cross(a, b), way) < 0 ? -1 : 1, bent = v => Math.sign(v) * Math.abs(v) ** e;
      return round(n, (c, s) => add(add(m, a, bent(c) * more), b, bent(s) * more * up));
    };
    skin([ring(all[0], 0.02), ...all.map(r => ring(r, 1)), ring(all.at(-1), 0.02)]);
  };
  // A tube, square with its rounded corners: rows of its middle, and how far it reaches to `aside` and to the other way across it.
  const sweep = (rows, aside = [1, 0, 0]) => loft(rows.map(([x, y, z, wide, deep], i) => {
    const way = unit(sub((rows[i + 1] || rows[i]).slice(0, 3), (rows[i - 1] || rows[i]).slice(0, 3))), up = unit(cross(way, aside)), side = cross(up, way);
    return [x, y, z, ...side.map(v => v * wide), ...up.map(v => v * deep)];
  }));
  // A round one through a row of points, each with how thick it is there; round at its ends too.
  const cord = (rows, n = F.tube, along = F.path) => {
    const all = finer(rows, along), last = all.length - 1, caps = n > 6 ? [0.05, 0.75] : n > 3 ? [0.05] : [], cuts = [];
    for (const w of caps) cuts.push([0, Math.sin(w) * all[0][3], -0.8 * Math.cos(w) * all[0][3]]); // of which row, how thick, and how far past it
    all.forEach((r, i) => cuts.push([i, r[3], 0]));
    for (const w of [...caps].reverse()) cuts.push([last, Math.sin(w) * all[last][3], 0.8 * Math.cos(w) * all[last][3]]);
    let x = null;
    skin(cuts.map(([i, r, past]) => {
      const z = unit(sub(all[Math.min(last, i + 1)], all[Math.max(0, i - 1)]).slice(0, 3)), was = x || (Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
      x = unit(add(was, z, -dot(was, z))); // as the ring before it: so it does not wring
      const y = cross(z, x), m = add(all[i].slice(0, 3), z, past);
      return round(n, (c, s) => add(add(m, x, c * r), y, s * r));
    }));
  };
  // A round lump: its half sizes.
  const lump = (at, [rx, ry, rz], [n, rings] = F.lump) => skin(Array.from({ length: rings }, (_, i) => {
    const v = -Math.PI / 2 + ((i + 0.02) / (rings - 0.96)) * Math.PI;
    return round(n, (c, s) => [at[0] + c * Math.cos(v) * rx, at[1] + s * Math.cos(v) * ry, at[2] + Math.sin(v) * rz]);
  }));
  const small = F.lump.map(k => Math.max(5, Math.round(k * 0.7)));
  // A shape through its cuts: rows of numbers along it, on a smooth curve, each a ring of points at(row, cos, sin).
  const cuts = (rows, at, n = F.limb, along = F.along) => skin(finer(rows, along).map(row => round(n, (c, s) => at(row, c, s))));
  // A ring in the wheel's plane, open or closed: cut as the corners [to the right, out from the hub, which is at `at`] go round.
  const band = (corners, n = F.hoop, [y, z] = [0, 0]) => skin(corners.map(([x, r]) => round(n, (c, s) => [x, y + c * r, z + s * r])));
  const hoop = (corners, n, at) => band([...corners, corners[0]], n, at);

  size = 0.001;
  bikeOf(on, { sweep, cord, tube, lump, cuts, band, hoop }, F);
  for (const side of ['L', 'R']) handOf(on, { loft, cord }, F, side);
  size = 1;

  const square = v => Math.sign(v) * Math.abs(v) ** 0.85, hump = (x, at, w) => Math.exp(-(((x - at) / w) ** 2));
  // The rider, whose body and head I do not see of myself. The back along z from the hips, a little square across: the
  // groove of the spine, the shoulder blades beside it, and the seat in two.
  if (level < 2) {
  on('torso', 'jersey');
  cuts(torso, ([z, w, front, behind], c, s) => {
    const spine = 0.08 * hump(c, 0, 0.2) * hump(z, 0.3, 0.2), blades = 0.07 * hump(Math.abs(c), 0.52, 0.2) * hump(z, 0.44, 0.07);
    const back = s < 0 ? 1 - spine + blades - 0.2 * hump(c, 0, 0.13) * hump(z, -0.06, 0.08) : 1;
    return [square(c) * w, square(s) * (s < 0 ? behind : front) * back, z];
  }, F.around);
  if (woman) for (const s of [-1, 1]) lump([s * 0.056, 0.058, 0.35], [0.055, 0.046, 0.058], small);

  bone = BONE.head;
  part = PART.face;
  const egg = ([z, w, ahead, back], c, s) => [square(c) * w, (ahead + back) / 2 + (s * (ahead - back)) / 2, z];
  cuts(SKULL, egg);
  if (fine) {
    cuts(mm([[84, 4, 90, 80], [70, 8, 103, 80], [52, 12, 114, 80], [40, 14, 112, 80], [33, 6, 98, 80]]).reverse(), egg, 8); // the nose
    for (const s of [-1, 1]) lump([s * 0.071, -0.004, 0.066], [0.009, 0.017, 0.028], small); // the ears
  }
  // Hair under the helmet, at the back and the sides; and a ponytail.
  part = PART.hair;
  lump([0, -0.018, 0.094], [0.076, 0.082, 0.07]);
  if (woman) limb([0, -0.092, 0.075], [0, -0.215, -0.085], [[0, 0.016], [0.15, 0.028], [0.5, 0.027], [0.8, 0.019], [1, 0.007]]);
  // The helmet, narrower behind; the air goes in between its ribs (DRESS).
  part = PART.helmet;
  cuts(HELMET, ([z, w, ahead, back], c, s) => [c * w * (1 - 0.2 * Math.max(0, -s) ** 2), (ahead + back) / 2 + (s * (ahead - back)) / 2, z], F.around);
  part = PART.stripe;
  cuts(HELMET.slice(3).map(([z, , ahead, back]) => [z, ahead, back]), ([z, ahead, back], c, s) => [c * 0.012, (ahead + back) / 2 + s * ((ahead - back) / 2 + 0.003), z + 0.003], 8);
  // Glasses round the face at the eyes: a shield out and back in, cut out over the nose.
  part = PART.lens;
  const eyes = z => { const k = Math.sqrt(1 - ((z - 0.09) / 0.125) ** 2); return [0.076 * k, 0.095 * k]; };
  const arc = (z, out, n = F.limb) => Array.from({ length: n + 1 }, (_, i) => {
    const w = (i / n - 0.5) * 2.7, [rx, ry] = eyes(z), up = z < 0.075 ? 0.014 * hump(w, 0, 0.22) : 0;
    return [Math.sin(w) * rx * out, 0.01 + Math.cos(w) * ry * out, z + up + 0.012 * Math.abs(w / 1.35) ** 2 * (z < 0.09 ? 1 : 0)];
  });
  skin([0.066, 0.082, 0.1, 0.115].map(z => [...arc(z, 1.13).reverse(), ...arc(z, 1.06)]));

  }

  // The limbs: out: which way of its bone is outward on this side.
  const flesh = (rows, out, slimmer) => cuts(rows, ([z, outer, inner, front, back], c, s) =>
    [c * (c * out > 0 ? outer : inner) * slimmer, s * (s > 0 ? front : back) * slimmer, z]);
  for (const [s, out] of [['L', 1], ['R', -1]]) {
    bone = BONE['thigh' + s];
    part = PART.thigh;
    flesh(FLESH.thigh, out, 1);
    bone = BONE['shin' + s];
    part = PART.shin;
    flesh(FLESH.shin, out, slim);
    // A shoe, from the heel to the toe: [along, half its width, top, bottom]; the ankle goes into it.
    bone = BONE['foot' + s];
    part = PART.shoe;
    cuts(mm([[-100, 8, -30, -70], [-92, 26, -8, -86], [-60, 34, 4, -92], [-20, 34, 2, -90], [40, 39, -22, -90], [100, 45, -42, -93], [145, 37, -54, -90],
      [168, 8, -66, -80]]),
      ([y, w, up, low], c, n) => [n * w, y, (up + low) / 2 + (square(c) * (up - low)) / 2]);
    if (fine) lump([0, 0.085, -0.102], [0.03, 0.042, 0.011], small); // the pedal under it
    bone = BONE['arm' + s];
    part = PART.sleeve;
    flesh(FLESH.arm, out, slim);
    on('fore' + s, 'fore');
    flesh(FLESH.fore, out, slim);
  }
  return new Float32Array(out);
}

// How much each of a rider's colours shines: lacquer and glass a lot, cloth not at all (on dark shorts the least of it is a gleam).
export const GLOSS = { frame: 0.6, dark: 0.25, steel: 0.9, tyre: 0.03, jersey: 0, accent: 0, shorts: 0,
  skin: 0.07, socks: 0, shoes: 0.4, helmet: 0.5, gloves: 0, hair: 0.2, lens: 1, wall: 0 };
// How the shader dresses a rider: the colour (LOOKS) of a corner of a part
// (PARTS), at p on its bone, facing n there, by the rider's uDesign (one of
// engine/kit.js's DESIGNS) and uCut (lookOf); how much of the jersey's second
// colour lies on it there, two; how dark it is there, dim: a seam, a zip, a
// pocket, a fold, an eye, the air holes of the helmet, the shadow of a hem on
// the skin under it; and kit, what it is made of (KIT, or none past its end).
// All of it is as soft at its edges as a pixel is wide (w), and evens out
// where that is wider than what it draws, so nothing glitters far off. shine:
// what its gloss (GLOSS) adds to its light, squared.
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
// A line, or a soft groove, r wide to each side of x = 0, that takes so much of the light.
float seam(highp float x, float r, float takes, float w) { return 1.0 - takes * between(x, -r, r, max(w, r * 0.8)); }
float groove(highp float x, float r, float takes) { return 1.0 - takes * exp(-(x * x) / (r * r)); }
// Within a to b, softly.
float in_(highp float x, float a, float b, float soft) { return smoothstep(a - soft, a + soft, x) * (1.0 - smoothstep(b - soft, b + soft, x)); }
// Cloth that folds over a body bent ahead, by how much of it there is (much).
float folds(highp vec3 p, float much, float w) {
  float f = sin(p.z * 82.0 + 2.6 * sin(p.x * 21.0 + 1.0) + 2.0 * sin(p.y * 24.0)) * clamp(1.6 - w / 0.01, 0.0, 1.0);
  return 1.0 + much * (0.05 * f + 0.075 * sin(p.z * 44.0 - abs(p.x) * 46.0 + 1.5 * sin(p.x * 9.0)) * clamp(1.6 - w / 0.025, 0.0, 1.0));
}
float jersey(highp vec3 p, vec3 n, float w) {
  float behind = smoothstep(0.1, -0.2, n.y), before = 1.0 - behind, dim = 1.0;
  // Three pockets low on the back, and the zip in front.
  dim *= mix(1.0, seam(p.z - 0.185, 0.003, 0.45, w), behind) * mix(1.0, seam(abs(p.x) - 0.045, 0.002, 0.35, w), behind * in_(p.z, 0.08, 0.185, 0.004));
  dim *= mix(1.0, seam(p.x, 0.003, 0.4, w), before) * seam(p.z - ${HEM} - 0.012, 0.002, 0.3, w);
  // Where the arms come out, and at the waist, it folds; under the arms it is dark.
  dim *= folds(p, max(in_(p.z, 0.06, 0.2, 0.05), 0.8 * in_(p.z, 0.36, 0.5, 0.03) * smoothstep(0.08, 0.14, abs(p.x))), w);
  // The hollow of the spine between the shoulder blades.
  dim *= 1.0 - 0.13 * behind * exp(-p.x * p.x / 0.0009) * in_(p.z, 0.14, 0.44, 0.06);
  return dim * (1.0 - 0.3 * in_(p.z, 0.3, 0.46, 0.05) * smoothstep(0.75, 0.98, abs(n.x)));
}
float face(highp vec3 p, vec3 n, float w) {
  highp float x = abs(p.x);
  float dim = 1.0 - 0.3 * smoothstep(0.1, 0.116, p.z); // under the rim of the helmet
  // The straps, from before and behind the ear to under the chin.
  if (x > 0.02) {
    highp float t = clamp((0.11 - p.z) / 0.125, 0.0, 1.0);
    dim *= seam(p.y - mix(0.03, 0.032, t), 0.0035, 0.85, w) * (p.z > 0.045 ? seam(p.y - mix(-0.05, 0.03, clamp((0.11 - p.z) / 0.06, 0.0, 1.0)), 0.003, 0.85, w) : 1.0);
  }
  if (p.y < 0.05) return dim;
  // The brows, the eyes with their lids, and the mouth.
  dim *= 1.0 - 0.6 * in_(x, 0.015, 0.046, 0.003) * between(p.z - 0.004 * cos((x - 0.03) * 60.0), 0.097, 0.103, w);
  float eye = 1.0 - over(length(vec2(x - 0.031, (p.z - 0.083) * 1.9)), 0.012, w);
  dim *= 1.0 + 0.35 * eye * (1.0 - 3.6 * (1.0 - over(length(vec2(x - 0.031, p.z - 0.083)), 0.0052, w)));
  dim *= 1.0 - 0.5 * in_(x, 0.02, 0.043, 0.002) * between(p.z, 0.0885, 0.0915, w);
  dim *= (1.0 - 0.45 * in_(x, -1.0, 0.021, 0.003) * between(p.z, 0.0125, 0.0155, w)) * (1.0 - 0.13 * in_(x, -1.0, 0.018, 0.004) * between(p.z, 0.006, 0.022, 0.003));
  return dim * (1.0 - 0.2 * in_(x, -1.0, 0.012, 0.003) * in_(p.z, 0.024, 0.036, 0.003));
}
// The air holes between the ribs of a helmet: long, in five rows, and one low on each side.
float holes(highp vec3 p, float w) {
  highp float x = abs(p.x), lane = x < 0.016 ? 1.0 : x < 0.049 ? abs(x - 0.0325) / 0.009 : abs(x - 0.0655) / 0.008;
  float rib = max(between(p.y, -0.062, -0.05, w), between(p.y, 0.022, 0.034, w)), run = in_(p.y, x < 0.049 ? -0.172 : -0.13, x < 0.049 ? 0.105 : 0.075, 0.006);
  float up = (1.0 - over(lane * 0.01, 0.01, w)) * run * (1.0 - rib) * over(p.z, 0.15, w);
  return max(up, (1.0 - over(length(vec2((p.y + 0.01) / 5.5, p.z - 0.157)), 0.0075, w)) * step(0.086, x));
}
const highp vec3 BOTTOM = vec3(${BOTTOM.map(v => v.toFixed(3))});
int dress(int part, highp vec3 p, vec3 n, out int kit, out float two, out float dim) {
  int d = int(uDesign + 0.5), c = LOOK_OF[part];
  highp vec3 wide = fwidth(p);
  float w = max(0.0004, length(wide) * 0.8);
  kit = KIT_OF[part];
  two = 0.0;
  dim = 1.0;
  if (part == P_JERSEY) {
    c = p.z < ${HEM} ? L_SHORTS : p.z > ${NECK} ? L_SKIN : L_JERSEY;
    if (c == L_JERSEY) {
      two = max(over(p.z, ${COLLAR}, w), onTorso(d, p, n, w));
      dim = jersey(p, n, w);
    } else if (c == L_SHORTS) dim = (1.0 - 0.3 * over(p.z, ${HEM} - 0.006, w)) // the jersey's hem lies over them
      * (1.0 - 0.35 * exp(-p.x * p.x / 0.0003) * smoothstep(0.0, -0.4, n.y) * (1.0 - smoothstep(-0.02, 0.03, p.z)));
    else dim = 0.72; // in the shade of the chin and the helmet
  } else if (part == P_SLEEVE) {
    highp float end = uCut.z * ${UPPER};
    c = p.z > end ? L_SKIN : L_JERSEY;
    if (c == L_JERSEY) {
      two = onSleeve(d, p, end, w);
      dim = folds(p, 0.9 * (1.0 - smoothstep(0.02, 0.1, p.z)), w);
    } else dim = 1.0 - 0.3 * (1.0 - over(p.z, end + 0.007, max(w, 0.006)));
  } else if (part == P_FORE) {
    if (p.z > uCut.w * ${FORE}) c = L_GLOVES; // its cuff
  } else if (part == P_HAND || part == P_THUMB) {
    // A glove to the middle of the fingers: how far round the bar it reaches.
    float open = part == P_THUMB ? over(p.y, 0.012, w) : over(atan(abs(p.x), p.z) + 18.3 * p.y, 1.52, 0.03);
    if (uCut.w < 1.0 && open < 0.5) c = L_GLOVES;
    if (uCut.w < 1.0) dim = 1.0 - 0.3 * in_(open, 0.05, 0.95, 0.05);
  } else if (part == P_TAPE) {
    // Tape wound round the bars, one turn over the other: how far along, from the middle or round the bend. The hoods are plain.
    highp vec2 from = p.yz - vec2(0.52, 0.84);
    highp float along = p.z > 0.892 ? abs(p.x) : atan(-from.y, from.x) * 0.068;
    if (p.z < 0.892 || p.y < 0.5) dim = mix(1.0, 0.72 + 0.56 * fract((along + 0.004 * n.x) / 0.0125), clamp(1.6 - w / 0.005, 0.0, 1.0));
  } else if (part == P_DISC) {
    // Its holes, in rows aslant.
    highp float r = length(p.yz), turn = atan(p.y, p.z) / 6.2831853 * 24.0 + (r - 0.07) * 60.0;
    highp vec2 at = vec2((fract(turn) - 0.5) * 0.0183, abs(abs(r - 0.069) - 0.0045));
    dim = mix(1.0, 0.25, (1.0 - over(length(at), 0.0032, w)) * clamp(1.6 - w / 0.004, 0.0, 1.0));
  } else if (part == P_CHAIN) dim = mix(0.8, 0.45 + 0.7 * step(0.45, fract((p.y + 0.6 * p.z) / 0.0127)), clamp(1.6 - w / 0.005, 0.0, 1.0));
  else if (part == P_THIGH) {
    highp float end = uCut.x * ${THIGH};
    c = p.z < end ? L_SHORTS : L_SKIN;
    // The groove between the muscles before and behind, on both sides.
    dim = mix(1.0, groove(p.y + 0.004 + 0.05 * (p.z - 0.2), 0.01, 0.16), in_(p.z, 0.1, 0.37, 0.05) * smoothstep(0.4, 0.8, abs(n.x)));
    if (c == L_SHORTS) dim *= (1.0 + 0.35 * between(p.z, end - 0.024, end, w)) * seam(p.z - end + 0.024, 0.0012, 0.3, w); // the band that holds them
    else dim *= 1.0 - 0.32 * (1.0 - over(p.z, end + 0.008, max(w, 0.006)));
  } else if (part == P_SHIN) {
    highp float top = uCut.y * ${SHIN};
    c = p.z > top ? L_SOCKS : L_SKIN;
    // The two halves of the calf, and where they end.
    dim = 1.0 - (c == L_SOCKS ? 0.07 : 0.13) * smoothstep(-0.2, -0.7, n.y) * max(exp(-p.x * p.x / 0.00016) * in_(p.z, 0.05, 0.2, 0.03),
      exp(-pow((p.z - 0.226 + 9.0 * p.x * p.x) / 0.02, 2.0)));
    if (c == L_SOCKS) dim *= seam(p.z - top - 0.02, 0.0015, 0.18, w);
    else dim *= 1.0 - 0.22 * over(p.z, top - 0.007, max(w, 0.006));
  } else if (part == P_SHOE) {
    // The sole and the pedal under it, the laces' dial, and a strap.
    dim = p.z < -0.076 - 0.1 * max(0.0, p.y - 0.07) ? 0.22 : seam(p.y - 0.075, 0.0045, 0.35, w)
      * (1.0 - 0.55 * (1.0 - over(length(vec2(p.x, p.y - 0.03)), 0.011, w)));
    if (p.z < -0.0915) c = L_DARK;
  } else if (part == P_FACE) dim = face(p, n, w);
  else if (part == P_HELMET) {
    c = p.z < 0.128 ? L_DARK : L_HELMET;
    if (c == L_HELMET) dim = mix(1.0, 0.2, holes(p, w));
  } else if (part == P_FRAME) {
    if (p.y > 0.42 && p.z < 0.62) two = 1.0 - over(p.z, 0.52, w); // the fork's ends in the second colour
  } else if (part == P_BOTTLE) dim = length(p - BOTTOM) > 0.3 ? 0.25 : 1.0;
  if (c == L_SKIN) kit = ${MADE.indexOf('skin')};
  return c;
}
const float GLOSS[${LOOKS.length}] = float[](${LOOKS.map(k => GLOSS[k].toFixed(2)).join(', ')});
vec3 shine(int c, vec3 n, vec3 toEye, vec3 toSun, vec3 sun, vec3 sky) {
  float g = GLOSS[c], f = pow(1.0 - max(dot(n, toEye), 0.0), 5.0);
  vec3 r = reflect(-toEye, n);
  return g * (sun * pow(max(dot(r, toSun), 0.0), mix(8.0, 70.0, g)) + sky * (0.05 + 0.5 * f) * smoothstep(-0.2, 0.5, r.z));
}`;
