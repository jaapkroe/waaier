// A rider on a racing bike in the 3D world (world3d.js), a man or a woman:
// a model whose parts hang on bones that pose() puts where the cranks and
// the rider's stand have them. Metres: x to the right, y ahead, z up, from the road under
// the bike.

const add = (a, b, t = 1) => a.map((v, i) => v + b[i] * t);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// n points round: at(cos, sin) of each.
const round = (n, at) => Array.from({ length: n }, (_, i) => { const w = (i / n) * Math.PI * 2; return at(Math.cos(w), Math.sin(w)); });
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };

// What a part is painted as: the rider's own colour (OWN), the rest alike for all.
const OWN = 0, DARK = 1, SKIN = 2, WHITE = 3, STEEL = 4, TYRE = 5, HAIR = 6;
export const PAINTS = [null, '#2b3b44', '#e0b394', '#f4f4f2', '#8d959b', '#1f262b', '#5b3d28'];
// What a part is made of: a picture of it (generate/textures.py makes them,
// engine/scenery.js's materialPicture names it), size m to a side in the
// part's own frame, which gives its paint the cloth's or the skin's light and
// dark (docs/world3d.md, "Drawing it"). The bike's frame, the helmet and the
// shoes have none (NONE): their paint is smooth, and what shows of it is its
// gloss, which is not drawn.
export const KIT = [{ name: 'fabric', size: 0.4 }, { name: 'skin', size: 0.2 }, { name: 'hair', size: 0.15 }, { name: 'tyre', size: 0.12 }];
const MADE = Object.fromEntries(KIT.map((k, i) => [k.name, i])), NONE = KIT.length;
// The numbers of a corner of the model: its place, its normal, its bone, its paint and its kit.
export const RIDER_CORNER = 9;

// The bones: the bike (which leans under a standing rider) and what turns in it, then the rider's.
export const BONES = ['bike', 'front', 'rear', 'cranks', 'torso', 'head', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'armL', 'armR', 'foreL', 'foreR'];
const BONE = Object.fromEntries(BONES.map((k, i) => [k, i]));
export const BONES_N = BONES.length;

const WHEEL = 0.34, CRANK = 0.1725;
const REAR = [0, -0.41, WHEEL], FRONT = [0, 0.58, WHEEL], BOTTOM = [0, 0, 0.27]; // the hubs, and where the cranks turn
const SEAT = [0, -0.21, 0.93], HEAD = [0, 0.38, 0.86], CROWN = [0, 0.44, 0.69], BAR = [0, 0.47, 0.91], HOOD = [0.2, 0.56, 0.94];
const HIP = [-0.17, 1.01], THIGH = 0.43, SHIN = 0.425, UPPER = 0.29, FORE = 0.27;
const SPINE = 0.53, LEAN = 0.8; // the back, and how far it leans ahead, rad
// How a man and a woman are built: how far out the hips and the shoulders are,
// how thick the arms and the calves, and the back from the hips up, [height, half its width, half its depth].
const MAN = { hip: 0.085, shoulder: 0.17, slim: 1, back: [[-0.1, 0.06, 0.05], [-0.07, 0.13, 0.1], [0, 0.17, 0.125], [0.09, 0.158, 0.115], [0.2, 0.146, 0.105],
  [0.31, 0.162, 0.115], [0.38, 0.175, 0.12], [0.46, 0.182, 0.112], [0.52, 0.15, 0.085], [0.56, 0.075, 0.06], [0.63, 0.05, 0.052]] };
const WOMAN = { hip: 0.093, shoulder: 0.147, slim: 0.86, back: [[-0.1, 0.07, 0.05], [-0.07, 0.145, 0.105], [0, 0.182, 0.13], [0.09, 0.158, 0.113], [0.2, 0.121, 0.092],
  [0.31, 0.135, 0.108], [0.38, 0.145, 0.112], [0.46, 0.153, 0.098], [0.52, 0.128, 0.075], [0.56, 0.062, 0.052], [0.63, 0.042, 0.045]] };

// The model: for each corner its place and normal on its bone, the bone, the paint and the kit (RIDER_CORNER):
// skin, hair and tyres are their own (OWN_KIT), the rest is of what its bone is: the bike's, the
// head's and the feet's of none, the rider's other bones of cloth.
const OWN_KIT = { [SKIN]: MADE.skin, [HAIR]: MADE.hair, [TYRE]: MADE.tyre };
export const kitOf = (bone, paint) => OWN_KIT[paint] ?? (bone < BONE.torso || [BONE.head, BONE.footL, BONE.footR].includes(bone) ? NONE : MADE.fabric);
export function riderModel(woman = false) {
  const out = [], { back, slim } = woman ? WOMAN : MAN;
  let bone = 0;
  const put = (p, n, paint) => out.push(...p, ...n, bone, paint, kitOf(bone, paint));
  // Rings of points joined into a skin; paint(i): that of the band from ring i to the next.
  const skin = (rings, paint) => {
    const at = (i, j) => rings[i][(j + rings[i].length) % rings[i].length], n = rings[0].length;
    const normal = (i, j) => {
      const c = cross(sub(at(i, j + 1), at(i, j - 1)), sub(at(Math.min(rings.length - 1, i + 1), j), at(Math.max(0, i - 1), j)));
      return Math.hypot(...c) > 1e-9 ? unit(c) : null;
    };
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < n; j++) {
      const q = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]], flat = unit(cross(sub(at(i, j + 1), at(i, j)), sub(at(i + 1, j), at(i, j + 1))));
      for (const k of [0, 1, 2, 0, 2, 3]) put(at(...q[k]), normal(...q[k]) || flat, paint(i));
    }
  };
  // From a to b, its radius at some places between (0..1), with round ends.
  const limb = (a, b, radii, paint, n = 8) => {
    const z = unit(sub(b, a)), x = unit(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], z)), y = cross(z, x), l = Math.hypot(...sub(b, a));
    const ring = (t, r, off = 0) => round(n, (c, s) => add(add(add(a, z, t * l + off), x, c * r), y, s * r));
    const [r0, r1] = [radii[0][1], radii.at(-1)[1]], paints = [paint(0), ...radii.slice(1).map(([t], i) => paint((t + radii[i][0]) / 2)), paint(1)];
    skin([ring(0, r0 * 0.1, -r0 * 0.95), ring(0, r0 * 0.75, -r0 * 0.6), ...radii.map(([t, r]) => ring(t, r)), ring(1, r1 * 0.75, r1 * 0.6), ring(1, r1 * 0.1, r1 * 0.95)],
      i => paints[Math.max(0, Math.min(paints.length - 1, i - 1))]);
  };
  const tube = (a, b, r, paint, n = 5) => limb(a, b, [[0, r], [1, r]], () => paint, n);
  // A round lump: its half sizes; paint by how high on it (−1..1).
  const lump = (at, [rx, ry, rz], paint, n = 10, rings = 7) => skin(Array.from({ length: rings }, (_, i) => {
    const v = -Math.PI / 2 + ((i + 0.02) / (rings - 0.96)) * Math.PI;
    return round(n, (c, s) => [at[0] + c * Math.cos(v) * rx, at[1] + s * Math.cos(v) * ry, at[2] + Math.sin(v) * rz]);
  }), i => paint(((i + 0.5) / (rings - 1)) * 2 - 1));

  bone = BONE.bike;
  tube(SEAT, HEAD, 0.016, OWN); tube(BOTTOM, CROWN, 0.021, OWN); tube(BOTTOM, SEAT, 0.016, OWN); tube(HEAD, CROWN, 0.02, OWN);
  for (const s of [-1, 1]) {
    tube([s * 0.03, BOTTOM[1], BOTTOM[2]], [s * 0.06, REAR[1], REAR[2]], 0.009, OWN);
    tube([s * 0.02, SEAT[1] + 0.02, SEAT[2] - 0.12], [s * 0.06, REAR[1], REAR[2]], 0.008, OWN);
    tube([s * 0.03, CROWN[1], CROWN[2]], [s * 0.05, FRONT[1], FRONT[2]], 0.011, DARK);
    // The bars: across, ahead to the hood, and round down.
    const path = [[0, 0, 0], [0.18, 0, 0], [0.2, 0.09, 0], [0.205, 0.13, -0.07], [0.21, 0.06, -0.14]].map(([x, y, z]) => [s * x, BAR[1] + y, BAR[2] + z]);
    for (let i = 0; i + 1 < path.length; i++) tube(path[i], path[i + 1], 0.014, DARK);
    tube([s * 0.2, HOOD[1] - 0.03, BAR[2]], [s * 0.2, HOOD[1] + 0.05, BAR[2] + 0.04], 0.017, DARK);
  }
  tube(HEAD, BAR, 0.016, DARK);
  tube(SEAT, [0, SEAT[1] - 0.01, SEAT[2] + 0.04], 0.014, DARK);
  lump([0, SEAT[1] - 0.06, SEAT[2] + 0.05], [0.07, 0.07, 0.022], () => DARK, 8, 5);
  lump([0, SEAT[1] + 0.05, SEAT[2] + 0.05], [0.025, 0.11, 0.02], () => DARK, 8, 5);
  // A wheel, round its hub: the tyre, the rim, the hub and its spokes.
  for (const k of ['front', 'rear']) {
    bone = BONE[k];
    const hoop = (r, half, wide, paint, n = 28) => skin([[0, half], [1, 0], [0, -half], [-1, 0], [0, half]]
      .map(([x, h]) => round(n, (c, s) => [x * wide, c * (r + h), -s * (r + h)])), () => paint);
    hoop(WHEEL - 0.013, 0.013, 0.013, TYRE);
    hoop(WHEEL - 0.04, 0.016, 0.01, DARK);
    tube([-0.05, 0, 0], [0.05, 0, 0], 0.018, STEEL);
    for (let i = 0; i < 10; i++) { const w = (i / 10) * Math.PI * 2; tube([(i % 2 ? 1 : -1) * 0.025, 0, 0], [0, Math.cos(w) * 0.29, Math.sin(w) * 0.29], 0.0018, STEEL, 3); }
  }
  bone = BONE.cranks;
  for (const s of [-1, 1]) {
    tube([s * 0.07, 0, 0], [s * 0.085, 0, s * CRANK], 0.011, DARK);
    tube([s * 0.085, 0, s * CRANK], [s * 0.15, 0, s * CRANK], 0.012, DARK);
  }
  skin([[0.06, 0.1], [0.064, 0.1], [0.064, 0.085], [0.06, 0.085], [0.06, 0.1]].map(([x, r]) => round(18, (c, s) => [x, c * r, -s * r])), () => STEEL);

  // The rider, in cloth. The back along z from the hips; the shorts below, a white band over the shirt.
  bone = BONE.torso;
  skin(back.map(([z, w, d]) => round(14, (c, s) => [c * w, s * d, z])),
    i => (i < 3 ? DARK : i === 5 ? WHITE : i > 8 ? SKIN : OWN));
  if (woman) for (const s of [-1, 1]) lump([s * 0.06, 0.075, 0.3], [0.062, 0.06, 0.065], () => OWN, 8, 6);
  bone = BONE.head;
  lump([0, 0.01, 0.09], [0.075, 0.095, 0.115], () => SKIN);
  lump([0, -0.015, 0.145], [0.098, 0.14, 0.095], v => (v < -0.35 ? DARK : WHITE), 12, 8);
  lump([0, -0.02, 0.152], [0.03, 0.138, 0.094], () => OWN, 8, 8);
  // A ponytail, from under the helmet down to the back.
  if (woman) limb([0, -0.1, 0.07], [0, -0.17, -0.13], [[0, 0.02], [0.15, 0.03], [0.6, 0.026], [1, 0.01]], () => HAIR);
  const thin = radii => radii.map(([t, r]) => [t, r * slim]);
  for (const s of ['L', 'R']) {
    bone = BONE['thigh' + s];
    limb([0, 0, 0], [0, 0, THIGH], [[0, 0.082], [0.35, 0.078], [0.66, 0.064], [0.67, 0.06], [0.9, 0.051], [1, 0.05]], t => (t < 0.66 ? DARK : SKIN));
    bone = BONE['shin' + s];
    limb([0, 0, 0], [0, 0, SHIN], thin([[0, 0.049], [0.28, 0.053], [0.62, 0.04], [0.66, 0.041], [1, 0.034]]), t => (t < 0.64 ? SKIN : WHITE));
    bone = BONE['foot' + s];
    limb([0, -0.06, -0.045], [0, 0.13, -0.055], [[0, 0.036], [0.5, 0.041], [1, 0.032]], () => WHITE);
    bone = BONE['arm' + s];
    limb([0, 0, 0], [0, 0, UPPER], thin([[0, 0.056], [0.4, 0.047], [0.72, 0.043], [0.74, 0.038], [1, 0.035]]), t => (t < 0.73 ? OWN : SKIN));
    bone = BONE['fore' + s];
    limb([0, 0, 0], [0, 0, FORE], thin([[0, 0.035], [0.3, 0.036], [0.8, 0.027], [0.82, 0.033], [1, 0.036]]), t => (t < 0.8 ? SKIN : DARK));
  }
  return new Float32Array(out);
}

// Where b is, l0 from a and l1 from c: bent towards `to`.
function bend(a, c, l0, l1, to) {
  const ac = sub(c, a), d = Math.min(Math.hypot(...ac), (l0 + l1) * 0.999), z = unit(ac), t = (l0 * l0 - l1 * l1 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l0 * l0 - t * t));
  const side = unit(add(to, z, -(to[0] * z[0] + to[1] * z[1] + to[2] * z[2])));
  return add(add(a, z, t), side, h);
}

// The bones of a rider, 16 numbers each, column by column. a: the cranks' angle, 0 with the right foot
// down; rolled: m the wheels have gone; stand: out of the saddle, 0 to 1.
export function pose(a, rolled = 0, stand = 0, woman = false) {
  const out = new Float32Array(16 * BONES_N), build = woman ? WOMAN : MAN;
  const put = (k, x, y, z, at) => out.set([...x, 0, ...y, 0, ...z, 0, ...at, 1], BONE[k] * 16);
  // Standing, the bike leans from side to side under the rider, about the road.
  const tilt = Math.sin(a) * stand * 0.12, ct = Math.cos(tilt), st = Math.sin(tilt);
  const lean = ([x, y, z]) => [x * ct + z * st, y, z * ct - x * st];
  const X = lean([1, 0, 0]), Z = lean([0, 0, 1]), Y = [0, 1, 0];
  const turned = w => [add(Y.map(v => v * Math.cos(w)), Z, -Math.sin(w)), add(Y.map(v => v * Math.sin(w)), Z, Math.cos(w))];
  put('bike', X, Y, Z, [0, 0, 0]);
  const roll = (rolled / WHEEL) % (Math.PI * 2);
  put('front', X, ...turned(roll), lean(FRONT));
  put('rear', X, ...turned(roll), lean(REAR));
  put('cranks', X, ...turned(a + Math.PI), lean(BOTTOM));

  const sway = Math.sin(a) * (0.008 + stand * 0.02), hips = [sway, HIP[0] + stand * 0.2, HIP[1] + stand * 0.1], tip = LEAN - stand * 0.12;
  const up = [-sway * 0.8, Math.sin(tip), Math.cos(tip)], spine = unit(up), ahead = unit(cross(spine, [1, 0, 0])), right = cross(ahead, spine);
  put('torso', right, ahead, spine, hips);
  // The head looks ahead, not down with the back.
  const neck = add(hips, spine, SPINE + 0.055), nod = 0.18;
  put('head', [1, 0, 0], [0, Math.cos(nod), -Math.sin(nod)], [0, Math.sin(nod), Math.cos(nod)], neck);
  // A limb's bone: along it, its front towards `to`.
  const along = (k, from, till, to) => { const z = unit(sub(till, from)), x = unit(cross(to, z)); put(k, x, cross(z, x), z, from); };
  for (const [k, s] of [['L', -1], ['R', 1]]) {
    const w = a + (s > 0 ? 0 : Math.PI);
    const pedal = lean(add(BOTTOM, [s * 0.115, -Math.sin(w) * CRANK, -Math.cos(w) * CRANK]));
    // The heel a little up behind and a little down in front.
    const heel = 0.22 + 0.16 * Math.sin(w), foot = [0, Math.cos(heel), -Math.sin(heel)], rise = [0, Math.sin(heel), Math.cos(heel)];
    const ankle = add(add(pedal, foot, -0.1), rise, 0.105), hip = add(hips, right, s * build.hip);
    const knee = bend(hip, ankle, THIGH, SHIN, [s * 0.12, 1, 0.3]);
    along('thigh' + k, hip, knee, [0, 1, 0]);
    along('shin' + k, knee, add(knee, unit(sub(ankle, knee)), SHIN), [0, 1, 0]);
    put('foot' + k, [1, 0, 0], foot, rise, ankle);
    const shoulder = add(add(hips, spine, SPINE - 0.055), right, s * build.shoulder), hand = lean([s * HOOD[0], HOOD[1], HOOD[2] + 0.035]);
    const elbow = bend(shoulder, hand, UPPER, FORE, [s * 0.75, -0.25, -0.6]);
    along('arm' + k, shoulder, elbow, [0, 1, 0]);
    along('fore' + k, elbow, add(elbow, unit(sub(hand, elbow)), FORE), [0, 1, 0]);
  }
  return out;
}
