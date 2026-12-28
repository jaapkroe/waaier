// What a rider on a racing bike in the 3D world is made of (docs/world3d.md, "The riders"): the shape, on the bones of
// rider3d.js, and how the shader dresses it. Apart from those, as the home page needs only them: this comes with the first
// rider that is drawn in 3D.
import { DESIGNS } from '../engine/kit.js';
import { BONE, BOTTOM, BAR, CRANK, CROWN, FORE, FRONT, HEAD, HOODS, LOOKS, REAR, SADDLE, SEAT, SHIN, THIGH, UPPER, WHEEL, add, cross, sub, unit } from './rider3d.js';

// n points round: at(cos, sin) of each.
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
  { name: 'jersey', look: 'jersey' }, // the torso: the shorts below the jersey, the neck above
  { name: 'sleeve', look: 'jersey' }, { name: 'hand', look: 'skin' }, // the upper arm; the forearm and a glove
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
  arm: mm([[-56, 10, 10, 10, 10], [-42, 38, 32, 36, 38], [0, 56, 46, 54, 54], [55, 54, 45, 54, 50], [125, 43, 41, 51, 46], [200, 38, 37, 43, 41],
    [255, 35, 35, 36, 38], [292, 35, 35, 34, 38], [322, 10, 10, 10, 12]]),
  // The forearm, the wrist, and a hand closed round the bar.
  fore: mm([[-30, 10, 10, 10, 10], [-12, 34, 34, 32, 35], [40, 42, 39, 39, 40], [110, 38, 36, 36, 34], [190, 28, 27, 26, 25], [232, 26, 25, 22, 22],
    [262, 32, 30, 27, 29], [300, 37, 35, 31, 36], [330, 34, 32, 27, 36], [350, 20, 19, 15, 22], [356, 6, 6, 5, 6]]),
};
// The head from the chin to the crown, and a helmet over it: [height, half its width, and how far it reaches ahead and back].
const SKULL = mm([[-34, 8, 76, 58], [-28, 24, 88, 36], [-10, 43, 96, 0], [14, 55, 98, -36], [45, 66, 97, -66], [82, 71, 93, -85], [108, 73, 99, -92],
  [150, 71, 88, -90], [188, 50, 56, -62], [203, 10, 10, -14]]);
const HELMET = mm([[119, 12, 20, -20], [114, 84, 106, -104], [122, 96, 121, -130], [142, 100, 130, -166], [166, 99, 128, -180], [194, 92, 114, -166],
  [218, 77, 86, -130], [236, 54, 52, -84], [248, 26, 18, -40], [252, 4, -6, -16]]);
// Where on the torso the jersey ends below and the collar and the neck begin, m up the back.
const HEM = 0.06, COLLAR = 0.565, NECK = 0.59;
// How many corners round and along: far off, and near by.
const FINENESS = [{ around: 14, limb: 8, tube: 5, lump: [8, 6], hoop: 26, along: 1, spokes: 10 }, { around: 32, limb: 16, tube: 8, lump: [14, 9], hoop: 56, along: 2, spokes: 20 }];

// Rows of numbers with k − 1 more between each two, on a smooth curve through them.
const finer = (rows, k) => rows.flatMap((r, i) => (i + 1 < rows.length ? Array.from({ length: k }, (_, j) => {
  const [a, b, c] = [rows[Math.max(0, i - 1)], rows[i + 1], rows[Math.min(rows.length - 1, i + 2)]], t = j / k;
  return r.map((v, n) => 0.5 * (2 * v + (b[n] - a[n]) * t + (2 * a[n] - 5 * v + 4 * b[n] - c[n]) * t * t + (3 * v - a[n] - 3 * b[n] + c[n]) * t * t * t));
}) : [r]));

// The model: for each corner its place and normal on its bone, the bone and the part (RIDER_CORNER).
export function riderModel(woman = false, fine = false) {
  const out = [], { torso, slim } = woman ? WOMAN : MAN, F = FINENESS[fine ? 1 : 0];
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
  // One through a row of points, without ends: a bent bar, or a spoke.
  const wire = (points, r, n = F.tube) => skin(points.map((p, i) => {
    const z = unit(sub(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)])), x = unit(cross(Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], z)), y = cross(z, x);
    return round(n, (c, s) => add(add(p, x, c * r), y, s * r));
  }));
  // A flat tube from a to b, half so wide across as deep: a frame's, as the wind likes it.
  const blade = (a, b, wide, deep, end = 1, n = F.limb) => {
    const z = unit(sub(b, a)), x = [1, 0, 0], y = unit(cross(z, x)), side = unit(cross(y, z));
    skin([[a, 0.05], [a, 1], [b, end], [b, 0.05]].map(([p, k]) => round(n, (c, s) => add(add(p, side, c * wide * k), y, s * deep * k))));
  };
  // A round lump: its half sizes.
  const lump = (at, [rx, ry, rz], [n, rings] = F.lump) => skin(Array.from({ length: rings }, (_, i) => {
    const v = -Math.PI / 2 + ((i + 0.02) / (rings - 0.96)) * Math.PI;
    return round(n, (c, s) => [at[0] + c * Math.cos(v) * rx, at[1] + s * Math.cos(v) * ry, at[2] + Math.sin(v) * rz]);
  }));
  const small = F.lump.map(k => Math.max(5, Math.round(k * 0.7)));
  // A shape through its cuts: rows of numbers along it, on a smooth curve, each a ring of points at(row, cos, sin).
  const cuts = (rows, at, n = F.limb, along = F.along) => skin(finer(rows, along).map(row => round(n, (c, s) => at(row, c, s))));
  // A ring in the wheel's plane, m out from the hub: cut as the corners [m to the right, m out] go round.
  const hoop = (corners, n = F.hoop) => skin([...corners, corners[0]].map(([x, r]) => round(n, (c, s) => [x, c * r, s * r])));

  // The bike: a frame of flat tubes, a fork, and what is on it.
  bone = BONE.bike;
  part = PART.frame;
  blade(BOTTOM, CROWN, 0.021, 0.032); blade(BOTTOM, SEAT, 0.015, 0.023); blade(SEAT, HEAD, 0.014, 0.018);
  tube(HEAD, CROWN, 0.022);
  for (const s of [-1, 1]) {
    part = PART.frame;
    blade([s * 0.024, BOTTOM[1] - 0.02, BOTTOM[2]], [s * 0.062, REAR[1], REAR[2]], 0.008, 0.014, 0.7);
    blade(add(add(SEAT, sub(BOTTOM, SEAT), 0.24), [s * 0.012, 0, 0]), [s * 0.062, REAR[1], REAR[2]], 0.007, 0.01, 0.8);
    blade([s * 0.024, CROWN[1] - 0.004, CROWN[2] + 0.02], [s * 0.052, FRONT[1], FRONT[2]], 0.009, 0.021, 0.55);
    // The bars: across, ahead to the hood, and round down; the hood and its lever.
    part = PART.dark;
    const bend = mm([[0, 0, 0], [90, 0, 0], [165, 2, 0], [195, 30, -2], [202, 85, -8], [206, 122, -40], [208, 120, -86], [210, 88, -122], [211, 30, -138]]);
    wire((fine ? bend : bend.filter((_, i) => i % 2 === 0)).map(([x, y, z]) => [s * x, BAR[1] + y, BAR[2] + z]), 0.014);
    limb([s * 0.2, HOODS[1] - 0.02, BAR[2]], [s * 0.2, HOODS[1] + 0.05, BAR[2] + 0.042], [[0, 0.013], [0.5, 0.016], [1, 0.013]], F.tube);
    wire([[0.045, 0.02], [0.075, -0.03], [0.068, -0.085]].map(([y, z]) => [s * 0.203, HOODS[1] + y, BAR[2] + z]), 0.006, 4);
  }
  part = PART.dark;
  blade(HEAD, BAR, 0.017, 0.015);
  blade(SEAT, [0, SADDLE[1] + 0.01, SADDLE[2] - 0.035], 0.012, 0.019);
  // The saddle, from its wide back to its nose: [along, half its width, top, bottom].
  cuts(mm([[-115, 6, -12, -20], [-108, 55, -2, -26], [-70, 70, 0, -36], [-20, 55, -4, -36], [40, 28, -8, -32], [120, 18, -10, -28], [150, 4, -14, -20]]),
    ([y, w, up, low], c, s) => [s * w, SADDLE[1] + y, SADDLE[2] + (up + low) / 2 + (c * (up - low)) / 2]);
  if (fine) lump([0, BAR[1] + 0.075, BAR[2] + 0.02], [0.026, 0.042, 0.008], small); // a computer before the bars
  // The brakes, and the chain on its right, from the chainring to the smallest cogs and under them back.
  part = PART.dark;
  for (const [y, z] of [[REAR[1] + 0.03, REAR[2] + 0.055], [FRONT[1] - 0.025, FRONT[2] + 0.075]]) lump([-0.045, y, z], [0.012, 0.018, 0.026], small);
  part = PART.steel;
  const cog = [0.052, REAR[1], REAR[2]], idle = [0.054, REAR[1] - 0.012, REAR[2] - 0.115];
  wire([[0.052, 0, BOTTOM[2] + 0.097], add(cog, [0, 0, 0.04])], 0.004, 4);
  wire([[0.052, 0, BOTTOM[2] - 0.097], add(idle, [0, 0.02, -0.012])], 0.004, 4);
  part = PART.dark;
  blade([0.062, REAR[1] - 0.004, REAR[2] - 0.045], idle, 0.007, 0.016, 0.8, F.tube);
  // Two bottles in their cages.
  part = PART.bottle;
  for (const [from, to, at] of [[BOTTOM, CROWN, 0.3], [BOTTOM, SEAT, 0.36]]) {
    const way = unit(sub(to, from)), off = cross([1, 0, 0], way), a = add(add(from, sub(to, from), at), off, (off[1] > 0) === (to === SEAT) ? 0.062 : -0.062);
    limb(a, add(a, way, 0.15), [[0, 0.034], [0.62, 0.035], [0.7, 0.031], [0.78, 0.035], [0.92, 0.033], [1, 0.016]], F.tube);
  }

  // A wheel, round its hub: the tyre, a deep rim, the hub, its spokes and a brake disc; behind the cogs too.
  for (const k of ['front', 'rear']) {
    bone = BONE[k];
    part = PART.tyre;
    const rim = rows => hoop(mm(rows).map(([x, r]) => [x, WHEEL - r]));
    rim(fine ? [[0, 0], [10, 5], [12, 20], [-12, 20], [-10, 5]] : [[0, 0], [13, 16], [-13, 16]]);
    part = PART.dark;
    rim(fine ? [[11, 18], [12, 36], [3, 66], [-3, 66], [-12, 36], [-11, 18]] : [[12, 14], [0, 66], [-12, 14]]);
    tube([-0.048, 0, 0], [0.05, 0, 0], 0.017);
    part = PART.steel;
    for (let i = 0; i < F.spokes; i++) {
      const w = (i / F.spokes) * Math.PI * 2, s = i % 2 ? 1 : -1, on = w + (i % 4 < 2 ? 0.35 : -0.35);
      wire([[s * 0.026, Math.cos(on) * 0.02, Math.sin(on) * 0.02], [0, Math.cos(w) * 0.277, Math.sin(w) * 0.277]], 0.0016, 3);
    }
    hoop([[-0.04, 0.074], [-0.04, 0.058], [-0.043, 0.058], [-0.043, 0.074]], F.hoop / 2);
    if (k === 'rear') for (let i = 0; i < (fine ? 3 : 1); i++) {
      const x = 0.028 + i * 0.01, r = 0.056 - i * 0.01;
      hoop([[x + 0.004, r], [x + 0.004, 0.016], [x, 0.016], [x, r]], F.hoop / 2);
    }
  }
  // The cranks, the axles of the pedals, and two chainrings on their arms.
  bone = BONE.cranks;
  part = PART.dark;
  tube([-0.07, 0, 0], [0.07, 0, 0], 0.016);
  for (const s of [-1, 1]) {
    blade([s * 0.072, 0, -s * 0.012], [s * 0.084, 0, s * CRANK], 0.008, 0.015, 0.75, F.tube);
    tube([s * 0.082, 0, s * CRANK], [s * 0.145, 0, s * CRANK], 0.009);
  }
  for (let i = 0; i < 4; i++) { const w = (i + 0.5) * (Math.PI / 2); blade([0.058, 0, 0], [0.056, Math.cos(w) * 0.078, Math.sin(w) * 0.078], 0.004, 0.011, 0.7, F.tube); }
  part = PART.steel;
  hoop([[0.057, 0.1], [0.057, 0.078], [0.053, 0.078], [0.053, 0.1]], F.hoop);
  if (fine) hoop([[0.048, 0.076], [0.048, 0.062], [0.045, 0.062], [0.045, 0.076]], F.hoop / 2);

  // The rider. The back along z from the hips, a little square across: the
  // groove of the spine, the shoulder blades beside it, and the seat in two.
  bone = BONE.torso;
  part = PART.jersey;
  const square = v => Math.sign(v) * Math.abs(v) ** 0.85, hump = (x, at, w) => Math.exp(-(((x - at) / w) ** 2));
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
    bone = BONE['fore' + s];
    part = PART.hand;
    flesh(FLESH.fore, out, slim);
  }
  return new Float32Array(out);
}

// How much each of a rider's colours shines: lacquer and glass a lot, cloth not at all (on dark shorts the least of it is a gleam).
export const GLOSS = { frame: 0.6, dark: 0.25, steel: 0.9, tyre: 0.03, jersey: 0, accent: 0, shorts: 0,
  skin: 0.07, socks: 0, shoes: 0.4, helmet: 0.5, gloves: 0, hair: 0.2, lens: 1 };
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
// The app's mark: riders in an echelon, five slanting bars, each further back; at in its own size.
float mark(highp vec2 at, float w) {
  if (abs(at.x) > 0.62 || abs(at.y) > 0.62) return 0.0;
  highp float u = (at.x + 0.5 - 0.22 * at.y) * 5.0, i = floor(u), v = at.y - (i - 2.0) * 0.12;
  return i < 0.0 || i > 4.0 ? 0.0 : between(fract(u), 0.2, 0.8, w * 5.0) * between(v, -0.24, 0.24, w);
}
// The app's name, as a sponsor's: letters 1 high, WORD long from at.x = 0 on, of strokes, slanted.
const float WORD = 5.1;
float stroke(highp vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
float word(highp vec2 at, float w) {
  at.x -= 0.2 * (at.y - 0.5);
  if (at.x < -0.15 || at.x > WORD + 0.15 || at.y < -0.15 || at.y > 1.15) return 0.0;
  float d;
  if (at.x < 1.15) d = min(min(stroke(at, vec2(0.0, 1.0), vec2(0.27, 0.0)), stroke(at, vec2(0.27, 0.0), vec2(0.52, 0.72))),
    min(stroke(at, vec2(0.52, 0.72), vec2(0.77, 0.0)), stroke(at, vec2(0.77, 0.0), vec2(1.04, 1.0))));
  else if (at.x < 3.05) {
    highp vec2 a = vec2(at.x < 2.1 ? at.x - 1.2 : at.x - 2.16, at.y);
    d = min(min(stroke(a, vec2(0.0), vec2(0.4, 1.0)), stroke(a, vec2(0.4, 1.0), vec2(0.8, 0.0))), stroke(a, vec2(0.18, 0.32), vec2(0.62, 0.32)));
  } else if (at.x < 3.34) d = stroke(at, vec2(3.2, 0.0), vec2(3.2, 1.0));
  else if (at.x < 4.22) {
    highp vec2 e = at - vec2(3.5, 0.0);
    d = min(min(stroke(e, vec2(0.0), vec2(0.0, 1.0)), stroke(e, vec2(0.0, 1.0), vec2(0.58, 1.0))),
      min(stroke(e, vec2(0.0, 0.5), vec2(0.5, 0.5)), stroke(e, vec2(0.0), vec2(0.58, 0.0))));
  } else {
    highp vec2 r = at - vec2(4.38, 0.0);
    d = min(min(stroke(r, vec2(0.0), vec2(0.0, 1.0)), stroke(r, vec2(0.0, 1.0), vec2(0.45, 1.0))),
      min(stroke(r, vec2(0.0, 0.48), vec2(0.45, 0.48)), stroke(r, vec2(0.28, 0.48), vec2(0.64, 0.0))));
    d = min(d, min(stroke(r, vec2(0.45, 1.0), vec2(0.6, 0.74)), stroke(r, vec2(0.6, 0.74), vec2(0.45, 0.48))));
  }
  return 1.0 - over(d, 0.095, w);
}
// Cloth that folds over a body bent ahead, by how much of it there is (much).
float folds(highp vec3 p, float much, float w) {
  float f = sin(p.z * 82.0 + 2.6 * sin(p.x * 21.0 + 1.0) + 2.0 * sin(p.y * 24.0)) * clamp(1.6 - w / 0.01, 0.0, 1.0);
  return 1.0 + much * (0.05 * f + 0.075 * sin(p.z * 44.0 - abs(p.x) * 46.0 + 1.5 * sin(p.x * 9.0)) * clamp(1.6 - w / 0.025, 0.0, 1.0));
}
float jersey(highp vec3 p, vec3 n, inout float two, float w) {
  float behind = smoothstep(0.1, -0.2, n.y), before = 1.0 - behind, dim = 1.0;
  // Three pockets low on the back, and the zip in front.
  dim *= mix(1.0, seam(p.z - 0.185, 0.003, 0.45, w), behind) * mix(1.0, seam(abs(p.x) - 0.045, 0.002, 0.35, w), behind * in_(p.z, 0.08, 0.185, 0.004));
  dim *= mix(1.0, seam(p.x, 0.003, 0.4, w), before) * seam(p.z - ${HEM} - 0.012, 0.002, 0.3, w);
  // The mark between the shoulders and on the chest.
  float sign = mark(vec2(p.x * (behind > 0.5 ? -1.0 : 1.0), p.z - 0.475) / 0.075, w / 0.075) * step(0.35, abs(n.y));
  // And the name: across the chest, and over the pockets on the back.
  float high = behind > 0.5 ? 0.036 : 0.03;
  sign = max(sign, word(vec2(p.x * (behind > 0.5 ? 1.0 : -1.0) / high + 0.5 * WORD, (p.z - (behind > 0.5 ? 0.225 : 0.395)) / high), w / high) * step(0.4, abs(n.y)));
  two = mix(two, 1.0 - two, sign);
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
const highp vec3 BOTTOM = vec3(${BOTTOM.map(v => v.toFixed(3))}), DOWN_TUBE = vec3(${unit(sub(CROWN, BOTTOM)).map(v => v.toFixed(5))});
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
      dim = jersey(p, n, two, w);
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
  } else if (part == P_HAND) {
    highp float end = uCut.w * ${FORE};
    c = p.z > end ? L_GLOVES : L_SKIN;
    dim = p.z > 0.282 ? seam(abs(abs(p.x) - 0.017) - 0.0085, 0.0016, 0.4, w) * seam(p.x, 0.0016, 0.4, w) : 1.0; // the fingers
  } else if (part == P_THIGH) {
    highp float end = uCut.x * ${THIGH};
    c = p.z < end ? L_SHORTS : L_SKIN;
    // The groove between the muscles before and behind, on both sides.
    dim = mix(1.0, groove(p.y + 0.004 + 0.05 * (p.z - 0.2), 0.01, 0.16), in_(p.z, 0.1, 0.37, 0.05) * smoothstep(0.4, 0.8, abs(n.x)));
    // The name down its outer side.
    if (c == L_SHORTS && abs(n.x) > 0.5 && p.x * n.x > 0.0) two = word(vec2((p.z - 0.09) / 0.024, 0.5 - (p.y - 0.008) * sign(p.x) / 0.024), w / 0.024);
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
    // The mark along the tube from the cranks to the head, and the fork's ends in the second colour.
    highp float t = dot(p - BOTTOM, DOWN_TUBE);
    if (p.y > 0.42 && p.z < 0.62) two = 1.0 - over(p.z, 0.52, w);
    else if (abs(p.x) > 0.008 && p.y > 0.05 && p.z < 0.66) {
      highp vec3 up = normalize(cross(vec3(1.0, 0.0, 0.0), DOWN_TUBE));
      // Dark on a light frame, white on a dark one.
      float name = word(vec2((p.x > 0.0 ? t - 0.27 : 0.27 + 0.022 * WORD - t) / 0.022, 0.5 + dot(p - BOTTOM, up) * sign(p.x) / 0.022), w / 0.022);
      if (name > 0.5) { if (dot(uPaint[L_FRAME], vec3(0.3, 0.6, 0.1)) > 0.3) c = L_DARK; else dim = 3.0; }
    }
  } else if (part == P_DARK) {
    highp float r = length(p.yz);
    if (abs(p.x) < 0.0125 && r > 0.27 && r < 0.32) dim = 1.0 + 2.2 * between(r, 0.2895, 0.2925, w); // a line round the rim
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
