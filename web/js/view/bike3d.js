// The racing bike of a rider in the 3D world (body3d.js's riderModel), and the hands that hold it: an aero frame, deep rims,
// disc brakes, and bars and stem in one. on(bone, part): what is made next hangs there; S: the shapes it is made with; F: how
// fine (FINENESS). In mm here, x to the right, y ahead, z up: from the road under the bike, or from the hub or the axle it turns on.
import { BOTTOM, CRANK, FRONT, REAR, SADDLE, WHEEL } from './rider3d.js';

const HUB = REAR.map(v => v * 1000), AXLE = FRONT.map(v => v * 1000), CRANKS = BOTTOM.map(v => v * 1000), ON = SADDLE.map(v => v * 1000), R = WHEEL * 1000, SIDES = [-1, 1];
// The tubes of the frame: along each its middle, and how far it reaches across and deep (sweep).
const FRAME = [
  [[0, 2, 268, 27, 27], [0, 40, 312, 27, 34], [0, 130, 405, 26, 40], [0, 250, 528, 25, 42],
    [0, 345, 630, 24, 47], [0, 392, 700, 22, 48], [0, 414, 748, 14, 30]], // down
  [[0, 372, 874, 21, 21], [0, 371, 842, 22, 36], [0, 372, 806, 22, 52], [0, 384, 764, 23, 56], [0, 410, 722, 24, 45], [0, 434, 688, 26, 32], [0, 441, 676, 26, 27]], // head
  [[0, -158, 749, 9, 17], [0, -128, 755, 12, 26], [0, -92, 764, 13, 18], [0, -50, 771, 15, 14], [0, 120, 791, 16, 14],
    [0, 280, 811, 17, 17], [0, 330, 814, 19, 27], [0, 380, 816, 17, 40]], // top
  [[0, 0, 285, 24, 24], [0, -36, 385, 14, 20], [0, -69, 485, 12, 21], [0, -103, 560, 12, 33], [0, -125, 603, 13, 41], [0, -139, 660, 12, 36],
    [0, -153, 715, 12, 34], [0, -166, 768, 13, 36]], // seat, cut out round the wheel
];
// ... and those on both sides, x outward: the fork, and what holds the wheel behind.
const PAIRS = [
  [[7, 434, 716, 10, 20], [15, 446, 688, 13, 29], [22, 458, 655, 11, 26], [35, 494, 545, 8, 21], [46, 544, 425, 7, 17], [52, 581, 334, 7, 15]],
  [[4, -122, 640, 5, 12], [11, -152, 610, 9, 20], [23, -186, 576, 9, 19], [42, -290, 478, 7, 16], [58, -386, 380, 6, 16], [61, -414, 334, 7, 17]],
  [[20, -8, 277, 12, 21], [28, -95, 290, 8, 19], [45, -250, 314, 7, 18], [60, -400, 337, 7, 16]],
];
// The bars, across: flat on top, round where the tape begins; and one side of the tape: across, ahead to the hood, round and back.
const TOPS = [[-118, 469, 911, 14, 12], [-95, 468, 912, 18, 9], [-45, 470, 913, 22, 8], [0, 470, 913, 23, 9],
  [45, 470, 913, 22, 8], [95, 468, 912, 18, 9], [118, 469, 911, 14, 12]];
const DROP = [[112, 469, 911], [150, 470, 910], [180, 480, 909], [197, 508, 906], [202, 548, 898], [205, 580, 876], [207, 592, 845], [209, 580, 812],
  [210, 552, 788], [211, 512, 774], [211, 462, 768]];
// The rubber hood over the top of the brake lever's body, up to its knob; and the lever before it.
const HOOD = [[201, 512, 906, 14, 14], [201, 545, 913, 17, 18], [202, 580, 919, 16, 20], [203, 610, 929, 15, 22], [203, 628, 948, 13, 18], [203, 634, 970, 11, 11]];
const LEVER = [[204, 630, 928, 9, 8], [205, 646, 905, 8, 6], [206, 654, 870, 8, 5], [207, 651, 832, 9, 4], [208, 640, 800, 8, 4], [208, 634, 788, 5, 3]];
// The saddle, from its wide back to its nose: along, half its width, top and bottom.
const SEAT = [[-119, 1, -8, -10], [-117, 14, -4, -14], [-108, 56, 3, -20], [-72, 71, 2, -28], [-22, 54, -4, -30], [38, 28, -8, -28],
  [100, 19, -9, -24], [120, 8, -12, -20], [122, 1, -15, -17]];

export function bikeOf(on, { sweep, cord, tube, lump, cuts, band, hoop }, F) {
  const near = F.along > 1, both = rows => SIDES.map(s => rows.map(([x, ...r]) => [s * x, ...r]));
  // Far off every other row of a tube will do.
  const some = rows => (near ? rows : rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1));
  on('bike', 'frame');
  for (const t of [...FRAME, ...PAIRS.flatMap(both)]) sweep(some(t));

  on('bike', 'dark');
  sweep([[0, -158, 745, 9, 23], [0, -203, 878, 9, 22]]); // the seat post
  cuts(SEAT, ([y, w, up, low], c, s) => [s * w, ON[1] + y, ON[2] + (up + low) / 2 + (c * (up - low)) / 2], F.limb, F.path);
  tube([0, 374, 866], [0, 369, 890], 19);
  sweep([[0, 366, 886, 19, 13], [0, 415, 901, 19, 12], [0, 470, 912, 24, 9]]); // the stem, one with the bars
  sweep(some(TOPS), [0, 1, 0]);
  for (const lever of both(LEVER)) sweep(some(lever));
  on('bike', 'tape');
  for (const s of SIDES) {
    cord(some(DROP).map(([x, y, z]) => [s * x, y, z, 15]));
    sweep(some(HOOD).map(([x, ...r]) => [s * x, ...r]));
  }

  // The brakes on the left; on the right what shifts, and the chain: over the ring and the cogs, and back by two little wheels.
  on('bike', 'dark');
  lump([-46, AXLE[1] - 46, AXLE[2] + 52], [13, 17, 25], F.small);
  lump([-46, HUB[1] + 58, HUB[2] + 22], [13, 26, 15], F.small);
  const [high, low] = [[53, HUB[1] + 16, HUB[2] - 62], [53, HUB[1] + 50, HUB[2] - 136]];
  sweep([[64, HUB[1] - 4, HUB[2] - 14, 9, 11], [68, HUB[1] - 6, HUB[2] - 40, 11, 15], [62, high[1], high[2], 8, 12]]);
  if (near) sweep([[60, high[1] - 4, high[2] + 6, 3, 13], [59, (high[1] + low[1]) / 2, (high[2] + low[2]) / 2, 3, 9], [60, low[1], low[2] - 6, 3, 12]]);
  if (near) {
    for (const s of SIDES) tube([s * 52, HUB[1], HUB[2]], [s * 71, HUB[1], HUB[2]], 9, F.finger);
    for (const s of SIDES) tube([s * 46, AXLE[1], AXLE[2]], [s * 61, AXLE[1], AXLE[2]], 8, F.finger);
    for (const [, y, z] of [high, low]) band([[50, 5], [50, 15], [56, 15], [56, 5]], F.tube, [y, z]);
    sweep([[34, -44, 425, 9, 14], [44, -38, 408, 12, 16], [50, -30, 388, 8, 11]]); // the shifter over the ring
    for (const s of SIDES) cord([[s * 21, ON[1] - 78, 884, 3.5], [s * 21, ON[1] - 40, 872, 3.5],
      [s * 21, ON[1] + 58, 872, 3.5], [s * 10, ON[1] + 96, 884, 3.5]], 4);
  }
  on('bike', 'chain');
  const ring = Array.from({ length: near ? 11 : 5 }, (_, i, a = Math.PI * (0.5 - i / (near ? 10 : 4))) => [55, Math.cos(a) * 101, CRANKS[2] + Math.sin(a) * 101, 4]);
  cord([[53, HUB[1] + 4, HUB[2] + 36, 4], ...ring, [54, low[1], low[2] - 15, 4]], 4, 1);
  if (near) cord([[53, low[1] - 15, low[2], 3.5], [53, high[1] + 14, high[2] - 2, 3.5], [53, high[1] - 14, high[2] + 4, 3.5], [52, HUB[1] - 34, HUB[2] - 14, 3.5]], 4, 1);

  // Two bottles in their cages, inside the frame.
  on('bike', 'bottle');
  for (const [a, b] of [[[0, 80, 461], [0, 184, 565]], [[0, -9, 500], [0, -57, 640]]]) {
    const at = t => a.map((v, i) => v + (b[i] - v) * t);
    const cuts = near ? [[0, 30], [0.62, 36], [0.7, 32], [0.78, 36], [0.92, 34], [1, 16], [1.1, 12]] : [[0, 30], [0.62, 36], [0.7, 32], [0.92, 34], [1.1, 12]];
    cord(cuts.map(([t, r]) => [...at(t), r]), F.tube + 1, 1);
  }
  on('bike', 'dark');
  if (near) for (const cage of [[[0, 86, 424, 15, 14], [0, 166, 504, 15, 14]], [[0, -36, 510, 15, 16], [0, -80, 610, 15, 14]]]) {
    sweep(cage);
  }

  // A wheel, round its hub: the tread, its light side walls, a rim as deep as the wind likes it, spokes, and the brake's disc.
  for (const k of ['front', 'rear']) {
    const rim = rows => band(rows.map(([x, r]) => [x, R - r])), mirrored = rows => { rim(rows); rim(rows.map(([x, r]) => [-x, r]).reverse()); };
    on(k, 'tyre');
    rim(near ? [[-12.5, 7.5], [-8, 2.2], [0, 0], [8, 2.2], [12.5, 7.5]] : [[-13, 9], [0, 0], [13, 9]]);
    on(k, 'wall');
    mirrored(near ? [[12.5, 7.5], [14, 13], [12.8, 20]] : [[13, 9], [13, 20]]);
    on(k, 'dark');
    rim(near ? [[-12.8, 19], [12.8, 19], [14, 42], [3, 78], [-3, 78], [-14, 42], [-12.8, 19]] : [[-13, 19], [13, 19], [0, 78], [-13, 19]]);
    if (near) tube([-46, 0, 0], [46, 0, 0], 15);
    for (let i = 0; i < F.spokes; i++) {
      const w = (i / F.spokes) * Math.PI * 2, s = i % 2 ? 1 : -1, from = w + (i % 4 < 2 ? 0.35 : -0.35);
      cord([[s * 28, Math.cos(from) * 19, Math.sin(from) * 19, 1.3], [0, Math.cos(w) * (R - 77), Math.sin(w) * (R - 77), 1.3]], 3, 1);
    }
    for (let i = 0; near && i < 5; i++) {
      const w = i * Math.PI * 0.4, to = w + 0.3;
      cord([[-41, Math.cos(w) * 14, Math.sin(w) * 14, 5], [-41, Math.cos(to) * 62, Math.sin(to) * 62, 3.5]], 4, 1);
    }
    on(k, 'disc');
    for (const face of [[[-42, 58], [-42, 80]], [[-40, 80], [-40, 58]]]) band(face, F.hoop / 2);
    if (k === 'rear') {
      on(k, 'steel');
      const cogs = [[20, 54], [26, 46], [32, 38], [38, 31], [44, 24]].flatMap(([x, r]) => [[x - 2, r], [x + 1, r]]);
      band(near ? [[18, 20], ...cogs, [47, 10]] : [[18, 54], [47, 20]], F.hoop / 2);
    }
  }

  // The cranks: the arms, the pedals' axles, and the ring they turn, on its four arms.
  on('cranks', 'dark');
  if (near) tube([-66, 0, 0], [66, 0, 0], 16);
  for (const s of SIDES) {
    sweep([[s * 72, 0, -s * 20, 9, 16], [s * 74, 0, s * 20, 10, 19], [s * 80, 0, s * 100, 9, 14], [s * 86, 0, s * (CRANK * 1000 + 6), 8, 12]]);
    if (near) tube([s * 84, 0, s * CRANK * 1000], [s * 145, 0, s * CRANK * 1000], 8);
  }
  for (let i = 0; near && i < 4; i++) { const w = (i + 0.5) * (Math.PI / 2); sweep([[64, 0, 0, 6, 26], [60, Math.cos(w) * 80, Math.sin(w) * 80, 4, 13]]); }
  hoop([[60, 97], [59, 74], [54, 74], [54, 97]], F.hoop * 0.75);
  on('cranks', 'steel');
  hoop([[56.5, 101], [56.5, 96], [54, 96], [54, 101]], F.hoop * 0.75);
}

// A hand on the bars, from the middle of its grip: y along the bar to where the thumb and the first finger are, z to the palm on
// it, x outward (mirrored on the left). The back of the hand: its middle, half of it across, and half of it thick.
const BACK = [[0, -82, 36, 19, 1, -2, 1, 1, 13], [1, -66, 36, 22, 0, -4, 2, 1, 15], [4, -48, 35, 26, -3, -6, 4, 1, 16], [10, -20, 31, 25, -13, -9, 6, 1, 14],
  [20, 5, 23, 17, -23, -11, 8, 1, 11], [26, 15, 16, 13, -19, -9, 6, 0, 7]];
// The fingers from the knuckle: the middle of each joint, and how thick it is there. The first lies on the lever.
const FINGERS = [
  [[13, 26, 25, 9.8], [24, 46, 19, 9], [31, 61, 5, 9], [26, 71, -11, 8], [13, 75, -22, 6.8]],
  [[22, 13, 21, 10.2], [35, 27, 12, 9.2], [40, 35, -5, 9.2], [30, 38, -20, 8.2], [13, 38, -28, 7]],
  [[30, 2, 14, 9.8], [41, 11, 2, 9], [41, 16, -14, 9], [28, 17, -26, 8], [12, 17, -30, 6.8]],
  [[36, -10, 6, 8.8], [44, -4, -5, 8], [40, -2, -19, 7.8], [27, -1, -28, 7], [12, -1, -30, 6]],
];
const THUMB = [[-4, -46, 27, 13], [-14, -22, 19, 12], [-21, 2, 10, 9.6], [-22, 22, 4, 8.8], [-18, 40, -1, 7.4], [-14, 48, -4, 6]];

export function handOf(on, { loft, cord }, F, side) {
  const s = side === 'L' ? -1 : 1, near = F.along > 1, mirror = r => r.map((v, i) => (i % 3 ? v : s * v)), cordOf = rows => cord(rows.map(([x, ...r]) => [s * x, ...r]), F.finger);
  on('hand' + side, 'hand');
  loft(BACK.filter((_, i) => near || i % 2 === 0).map(mirror));
  if (near) FINGERS.forEach(cordOf);
  // Far off the four of them are one.
  else loft([1, 2, 4].map(j => {
    const [a, b] = [FINGERS[0][j], FINGERS[3][j]];
    return [0, 1, 2].map(i => (a[i] + b[i]) / 2).concat((b[0] - a[0]) / 2, (b[1] - a[1]) / 2 - 7, (b[2] - a[2]) / 2, 7, 0, j - 5);
  }).map(mirror));
  if (!near) return;
  on('hand' + side, 'thumb');
  cordOf(THUMB);
}
