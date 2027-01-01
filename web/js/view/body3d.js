// What a rider on a racing bike in the 3D world is made of (docs/world3d.md, "The riders"): the shape, on the bones of
// rider3d.js, and how the shader dresses it. Apart from those, as the home page needs only them: this comes with the first
// rider that is drawn in 3D.
import { DESIGNS } from '../engine/kit.js';
import { bikeOf } from './bike3d.js';
import { UNIT, human } from './human.js';
import { BONE, BONES_N, BOTTOM, FORE, LOOKS, SHIN, THIGH, UPPER, add, cross, sub, unit } from './rider3d.js';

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
  { name: 'sleeve', look: 'jersey' }, { name: 'fore', look: 'skin' }, { name: 'hand', look: 'skin' }, { name: 'eye', look: 'eye' }, // the upper arm, the forearm, and a glove
  { name: 'thigh', look: 'shorts' }, { name: 'shin', look: 'skin' }, // the shorts' legs; a sock
  { name: 'shoe', look: 'shoes' }, { name: 'face', look: 'skin', kit: 'skin' }, { name: 'helmet', look: 'helmet' },
  { name: 'hair', look: 'hair', kit: 'hair' }, { name: 'lens', look: 'lens' }, { name: 'bottle', look: 'accent' },
];
const PART = Object.fromEntries(PARTS.map((p, i) => [p.name, i]));
// The numbers of a corner of the model: its place and its normal, as the body is bound (BOUND), or on its bone for what is of one bone; its
// part, and how much of the sky it sees, 0..1; four bones and how much it follows each; where on its part it is and which way it faces
// there, for what it wears (DRESS); and how far a heavier rider's is from it, m.
const CORNER_AT = { place: [0, 3], normal: [3, 3], of: [6, 2], bones: [8, 4], weights: [12, 4], on: [16, 3], faces: [19, 3], heavy: [22, 3] };
export const RIDER_CORNER = 25;

// The tables of shapes below are in mm.
const mm = rows => rows.map(r => r.map(v => v / 1000));
// The helmet, m: a dome, half so wide, from `back` to `front`, widest at `middle` and up to `top`. Its rim is close round the head, just over the
// brows, over the ears and low behind: so high (RIM: before, at the side and behind); under the middle it goes in by `low`, as a ball so high.
const DOME = { wide: 0.082, front: 0.107, back: -0.125, middle: 0.125, top: 0.213, low: 0.095 }, RIM = [0.12, 0.103, 0.064];
const LONG = (DOME.front - DOME.back) / 2, AMID = (DOME.front + DOME.back) / 2; // half its length, and where it is widest
const rim = s => RIM[1] + ((RIM[0] - RIM[2]) / 2) * s + ((RIM[0] + RIM[2]) / 2 - RIM[1]) * s * s;
// Where on the torso the jersey ends below, and where at the foot of the neck its collar and the bare neck begin: m up the back,
// a little higher behind than before (DIPS: by so much of how far that is), and past the neck's own width as much further up as further out.
const HEM = 0.06, COLLAR = 0.537, NECK = 0.55, DIPS = 0.2;
// What is worn on the head is made round one of another size: how much wider, longer and higher the body's is.
const WORN = [1.05, 1.03, 1];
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
// 2: as I see myself: my arms and the bike, without the rest of me.
export function riderModel(woman = false, level = 0) {
  const out = [], who = woman ? 'woman' : 'man', { [who]: { bind } } = human(), F = FINENESS[+level], fine = level > 0;
  let bone = 0, part = 0, size = 1; // size: m to one of what the shapes are given in
  const on = (b, p) => { bone = BONE[b]; part = PART[p]; };
  // As it is bound.
  const put = (p, n) => {
    const at = p.map(v => v * size), b = bone * 16, turned = ([x, y, z]) => [0, 1, 2].map(r => bind[b + r] * x + bind[b + 4 + r] * y + bind[b + 8 + r] * z);
    const to = turned(bone === BONE.head ? at.map((v, c) => v * WORN[c]) : at);
    out.push(...to.map((v, r) => v + bind[b + 12 + r]), ...turned(n), part, 1, bone, 0, 0, 0, 1, 0, 0, 0, ...at, ...n, 0, 0, 0);
  };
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
  size = 1;

  const hump = (x, at, w) => Math.exp(-(((x - at) / w) ** 2));
  // What is on the head, whose own I do not see.
  if (level < 2) {
    bone = BONE.head;
    // Hair under the helmet, at the back and the sides; and a ponytail.
    part = PART.hair;
    lump([0, -0.018, 0.094], [0.076, 0.082, 0.07]);
    if (woman) limb([0, -0.092, 0.075], [0, -0.215, -0.085], [[0, 0.016], [0.15, 0.028], [0.5, 0.027], [0.8, 0.019], [1, 0.007]]);
    // The helmet, narrower behind, its rim turned in to the head; the air goes in between its ribs (DRESS). Of each ring: how far from the
    // rim to the top, how much of its width, and how much higher.
    part = PART.helmet;
    const rings = [[0, 0.02, 0.03], [0, 0.86, 0.012], [0, 0.95, 0], [0.05, 1, 0], [0.2, 1, 0], [0.38, 1, 0], [0.56, 1, 0], [0.74, 1, 0], [0.9, 1, 0], [1, 1, 0]];
    cuts(rings, ([t, wide, more], c, s) => {
      const from = Math.asin((rim(s) - DOME.middle) / DOME.low), up = from + (Math.PI / 2 - from) * t, out = Math.max(0, Math.cos(up)) ** 0.9 * wide;
      return [c * DOME.wide * out * (1 - 0.12 * Math.max(0, -s) ** 2), AMID + s * LONG * out,
        DOME.middle + Math.sin(up) * (up > 0 ? DOME.top - DOME.middle : DOME.low) + more];
    }, F.around);
    // Glasses round the face at the eyes: a shield out and back in, cut out over the nose.
    part = PART.lens;
    const eyes = z => { const k = Math.sqrt(1 - ((z - 0.09) / 0.125) ** 2); return [0.071 * k, 0.095 * k]; };
    const arc = (z, out, n = F.limb) => Array.from({ length: n + 1 }, (_, i) => {
      const w = (i / n - 0.5) * 2.35, [rx, ry] = eyes(z), up = z < 0.075 ? 0.014 * hump(w, 0, 0.22) : 0;
      return [Math.sin(w) * rx * out, 0.01 + Math.cos(w) * ry * out, z + up + 0.012 * Math.abs(w / 1.35) ** 2 * (z < 0.09 ? 1 : 0)];
    });
    skin([0.071, 0.083, 0.098, 0.11].map(z => [...arc(z, 1.1).reverse(), ...arc(z, 1.05)]));
    if (fine) for (const x of [-1, 1]) tube([x * 0.0705, 0.045, 0.1], [x * 0.0765, -0.02, 0.094], 0.0022, 4); // over the ears
  }

  // A shoe, from the heel to the toe: [along, half its width, top, bottom]; the ankle goes into it.
  const square = v => Math.sign(v) * Math.abs(v) ** 0.85;
  for (const s of ['L', 'R']) {
    on('foot' + s, level < 2 ? 'shoe' : 'dark'); // of my own bike I see the pedal alone
    if (level < 2) cuts(mm([[-100, 8, -30, -70], [-92, 26, -8, -86], [-60, 34, 4, -92], [-20, 34, 2, -90], [40, 39, -22, -90], [100, 45, -42, -93], [145, 37, -54, -90],
      [168, 8, -66, -80]]),
      ([y, w, up, low], c, n) => [n * w, y, (up + low) / 2 + (square(c) * (up - low)) / 2]);
    if (fine) lump([0, 0.085, -0.102], [0.03, 0.042, 0.011], small); // the pedal under it
  }
  flesh(out, who, ['coarse', 'fine', 'own'][+level]);
  return new Float32Array(out);
}

// The body itself (human.js), as fine as lod says. My own arms (own) do not follow the body, which I do not see: pose() has them from under my eyes.
// Nor do I see my legs.
function flesh(out, who, lod) {
  const H = human(), { pos, normal, heavy, bind } = H[who], three = (a, i, unit) => [a[3 * i] * unit, a[3 * i + 1] * unit, a[3 * i + 2] * unit];
  const parts = H.parts.map(k => PART[k]), legs = H.parts.map(k => k === 'thigh' || k === 'shin');
  for (const [j, i] of H.lod[lod].entries()) {
    if (lod === 'own' && legs[H.part[H.lod[lod][j - (j % 3)]]]) continue;
    const b = Array.from(H.bones.subarray(4 * i, 4 * i + 4)), w = Array.from(H.weights.subarray(4 * i, 4 * i + 4), v => v * UNIT.weight), n = three(normal, i, UNIT.normal);
    const own = b.map((k, j) => (lod === 'own' && k === BONE.torso ? 0 : w[j])), all = own.reduce((s, v) => s + v, 0), k = b[0] * 16;
    out.push(...three(pos, i, UNIT.place), ...unit(n), parts[H.part[i]], H.shade[i] * UNIT.shade, ...b, ...(all > 0.02 ? own.map(v => v / all) : w),
      ...three(H.on, i, UNIT.place), ...[0, 4, 8].map(c => dot(n, bind.subarray(k + c, k + c + 3))), ...three(heavy, i, UNIT.heavy));
  }
}

// ... as the GPU gets it: [{at: a number of its shader's attribute, n, type, normalized, offset}], and how many bytes a corner (packed).
// Its places as they are, what is a share or a way in a byte each.
const SHADER = [['place', 'f'], ['normal', 'i'], ['of', 'f'], ['bones', 'u'], ['weights', 'n'], ['on', 'f'], ['faces', 'i'], ['heavy', 'f']];
const BYTES = { f: 4, i: 1, u: 1, n: 1 };
let stride = 0;
const LAYOUT = SHADER.map(([name, kind], at) => {
  const [from, n] = CORNER_AT[name], offset = stride;
  stride += kind === 'f' ? 4 * n : 4;
  return { at, from, n, kind, offset };
});
export function packed(data) {
  const n = data.length / RIDER_CORNER, out = new DataView(new ArrayBuffer(n * stride));
  for (let i = 0; i < n; i++) for (const { from, n: many, kind, offset } of LAYOUT) for (let c = 0; c < many; c++) {
    const v = data[i * RIDER_CORNER + from + c], to = i * stride + offset + c * BYTES[kind];
    if (kind === 'f') out.setFloat32(to, v, true);
    else if (kind === 'i') out.setInt8(to, Math.round(Math.max(-1, Math.min(1, v)) * 127));
    else out.setUint8(to, kind === 'n' ? Math.round(v * 255) : v);
  }
  return out;
}
// The buffer bound is read so (ATTRIBUTES).
export function laidOut(gl) {
  for (const { at, n, kind, offset } of LAYOUT) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, n, kind === 'f' ? gl.FLOAT : kind === 'i' ? gl.BYTE : gl.UNSIGNED_BYTE, kind === 'i' || kind === 'n', stride, offset);
  }
}
// In a vertex shader: a corner of the model, and where it is from the road under the bike, p, and the way it faces there, n: moved by its
// bones (human.js's bound), as thick as the rider is built (uHeavy: 1 a heavy one, 0 one as they are). Glasses only on who wears them (worn).
export const ATTRIBUTES = `layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec2 aOf; // the part, and how much of the sky it sees
layout(location = 3) in vec4 aBones;
layout(location = 4) in vec4 aWeights;
layout(location = 5) in vec3 aOn; // where on its part, m
layout(location = 6) in vec3 aFaces;
layout(location = 7) in vec3 aHeavy;
uniform mat4 uBone[${BONES_N}];
uniform float uHeavy;
uniform float uGlasses;
void stands(out vec3 p, out vec3 n) {
  ivec4 b = ivec4(aBones + 0.5);
  mat4 m = uBone[b.x] * aWeights.x;
  if (aWeights.x < 0.999) m += uBone[b.y] * aWeights.y + uBone[b.z] * aWeights.z + uBone[b.w] * aWeights.w;
  p = (m * vec4(aPos + aHeavy * uHeavy, 1.0)).xyz;
  n = normalize(mat3(m) * aN);
}
bool worn() { return int(aOf.x + 0.5) != ${PART.lens} || uGlasses > 0.5; }`;

// How much each of a rider's colours shines: lacquer and glass a lot, cloth not at all (on dark shorts the least of it is a gleam).
export const GLOSS = { frame: 0.6, dark: 0.25, steel: 0.9, tyre: 0.03, jersey: 0, accent: 0, shorts: 0,
  skin: 0.12, socks: 0, shoes: 0.4, helmet: 0.5, gloves: 0, hair: 0.2, lens: 1, wall: 0, eye: 0.8 };
// How the shader dresses a rider: the colour (LOOKS) of a corner of a part
// (PARTS), at p on its bone, facing n there, by the rider's uDesign (one of
// engine/kit.js's DESIGNS) and uCut (lookOf); how much of the jersey's second
// colour lies on it there, two; how dark it is there, dim: a seam, a zip, a
// pocket, an eye, the air holes of the helmet, the shadow of a hem on
// the skin under it; high, how high the folds of its cloth stand there, m (raised); and kit, what it is made of (KIT, or none past its end).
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
// Dots, whole ones: n round a sleeve r thick, v along it, none where it begins; and on the torso, on whichever of its sides faces that way,
// none where the sleeves begin.
float dot_(highp vec2 at, float w) { return mix(1.0 - over(length(at), 0.027, w), 0.32, clamp(w / 0.05 - 0.5, 0.0, 1.0)); }
float dots(highp vec3 p, float n, float r, float w) {
  highp float row = (p.z - 0.017) / 0.082, u = atan(p.x, p.y) / 6.2831853 * n + 0.5 * mod(floor(row), 2.0);
  return row < 1.0 ? 0.0 : dot_((vec2(fract(u), fract(row)) - 0.5) * vec2(6.2831853 * r / n, 0.082), w);
}
float dotsOn(highp vec3 p, vec3 n, float w) {
  vec3 a = abs(n);
  bool side = a.x > a.y && a.x > 0.6;
  highp float row = floor(p.z / 0.082), u = (side ? p.y : p.x) / 0.082 + 0.5 * mod(row, 2.0), middle = (floor(u) + 0.5 - 0.5 * mod(row, 2.0)) * 0.082;
  if (row > 5.5 || (row > 3.5 && (side || abs(middle) > 0.07))) return 0.0;
  return dot_((vec2(fract(u), fract(p.z / 0.082)) - 0.5) * 0.082, w);
}
// How much of the second colour is on the torso here, and on a sleeve.
float onTorso(int d, highp vec3 p, vec3 n, float w) {
  highp float z = p.z, x = abs(p.x);
  if (d == D_BAND) return between(z, 0.3, 0.37, w);
  if (d == D_HOOPS) return z > 0.12 && z < 0.5 ? every(z - 0.12, 0.11, 0.45, w) * (z > 0.4 ? 1.0 - over(x, 0.125, w) : 1.0) : 0.0;
  if (d == D_SIDES) return abs(n.x) > 0.72 ? 1.0 : 0.0;
  if (d == D_YOKE) return over(z, 0.42, w);
  if (d == D_HALVES) return 1.0 - over(z, 0.25, w);
  if (d == D_STRIPE) return 1.0 - over(x, 0.035, w);
  if (d == D_SASH) return (1.0 - over(abs(p.x + (z - 0.3) * 0.9), 0.05, w)) * (z > 0.4 ? 1.0 - over(x, 0.13, w) : 1.0);
  if (d == D_CHEVRON) return 1.0 - over(abs(z - 0.36 + x * 0.7), 0.035, w);
  if (d == D_PANEL) return between(z, 0.225, 0.425, w) - between(z, 0.24, 0.252, w) - between(z, 0.398, 0.41, w);
  if (d == D_STRIPES) return every((atan(p.x, p.y) / 6.2831853 + 0.25 / 16.0) * 0.85, 0.85 / 16.0, 0.5, w); // 16 round it
  if (d == D_DOTS) return dotsOn(p, n, w);
  if (d == D_FADE) return 0.2 * (over(z, 0.14, w) + over(z, 0.215, w) + over(z, 0.29, w) + over(z, 0.365, w) + over(z, 0.44, w));
  return 0.0;
}
float onSleeve(int d, highp vec3 p, float end, float w) {
  float hem = over(p.z, end - 0.025, w);
  if (d == D_SIDES || d == D_YOKE || d == D_FADE) return 1.0;
  if (d == D_HOOPS) return max(hem, p.z > 0.1 ? every(p.z - 0.03, 0.11, 0.45, w) : 0.0);
  if (d == D_DOTS) return max(hem, dots(p, 4.0, 0.05, w));
  return hem;
}
// A line, r wide to each side of x = 0, that takes so much of the light.
float seam(highp float x, float r, float takes, float w) { return 1.0 - takes * between(x, -r, r, max(w, r * 0.8)); }
// Within a to b, softly.
float in_(highp float x, float a, float b, float soft) { return smoothstep(a - soft, a + soft, x) * (1.0 - smoothstep(b - soft, b + soft, x)); }
// Cloth that folds over a body bent ahead, by how much of it there is (much): how high it stands there, m, in soft folds with sharp
// valleys between them, that wander and end; w: none finer than the pixels.
float fold(highp float x, float w, float size) {
  float s = sin(x), soft = 5.0 * w / size; // no valley sharper than some pixels
  s = sqrt(s * s + soft * soft);
  return (1.0 - s * s * s) * clamp(1.5 - 4.0 * w / size, 0.0, 1.0);
}
float folds(highp vec3 p, float much, float w) {
  highp float a = 2.4 * sin(p.x * 19.0 + 1.0) + 1.9 * sin(p.y * 23.0 + p.z * 9.0), b = abs(p.x) * 30.0 + 1.7 * sin(p.x * 11.0 + p.z * 13.0);
  float ends = 0.5 + 0.5 * sin(p.x * 27.0 + p.z * 15.0 + 2.0 * sin(p.y * 17.0));
  return -much * (0.005 * ends * fold(p.z * 34.0 + 0.5 * a, w, 0.09) + 0.0065 * (1.0 - ends) * fold(p.z * 21.0 - b, w, 0.14));
}
float jersey(highp vec3 p, vec3 n, float w, out float high) {
  float behind = smoothstep(0.1, -0.2, n.y), before = 1.0 - behind, dim = 1.0;
  // Three pockets low on the back, a little full, and the zip in front.
  dim *= mix(1.0, seam(p.z - 0.185, 0.003, 0.45, w), behind) * mix(1.0, seam(abs(p.x) - 0.045, 0.002, 0.35, w), behind * in_(p.z, 0.08, 0.185, 0.004));
  dim *= mix(1.0, seam(p.x, 0.003, 0.4, w), before) * seam(p.z - ${HEM} - 0.012, 0.002, 0.3, w);
  // At the waist, across the belly most, and from the arms over the chest and the shoulder blades it folds; between them it lies smooth.
  float waist = in_(p.z, 0.05, 0.27, 0.05) * (0.55 + 0.6 * before), arms = in_(p.z, 0.33, 0.52, 0.05) * smoothstep(0.05, 0.15, abs(p.x));
  high = folds(p, max(waist, 0.8 * arms), w) + 0.006 * behind * in_(p.z, 0.085, 0.18, 0.012) * (0.4 + 0.6 * abs(sin(p.x * 35.0)));
  return dim;
}
float face(highp vec3 p, vec3 n, float w) {
  highp float x = abs(p.x);
  float dim = 1.0 - 0.3 * smoothstep(0.1, 0.116, p.z); // under the rim of the helmet
  // The straps, from before and behind the ear to under the chin.
  if (x > 0.03 && p.y > -0.06) {
    highp float t = clamp((0.11 - p.z) / 0.125, 0.0, 1.0);
    dim *= seam(p.y - mix(0.035, 0.03, t), 0.0035, 0.85, w) * (p.z > 0.02 ? seam(p.y - mix(-0.05, 0.032, clamp((0.11 - p.z) / 0.09, 0.0, 1.0)), 0.003, 0.85, w) : 1.0);
  }
  if (p.y < 0.05) return dim;
  // The brows, the lashes, and the lips.
  dim *= 1.0 - 0.45 * in_(x, 0.015, 0.046, 0.005) * between(p.z - 0.004 * cos((x - 0.03) * 60.0), 0.1045, 0.1115, max(w, 0.002));
  return dim;
}
// The air holes between the ribs of a helmet: long ones from its front to its back, which draw together there, wide before and narrow
// behind, in lanes to each side of its middle; those beside each other begin at other places. at: how far round it from side to side, and
// from its front to its back, rad.
float hole(highp vec2 at, float lane, float from, float to, float wide, float w) {
  highp float t = (at.y - from) / (to - from), t1 = clamp(t, 0.0, 1.0);
  float broad = wide * pow(4.0 * t1 * (1.0 - t1), 0.4) * (1.15 - 0.45 * t1);
  return t > 0.0 && t < 1.0 ? 1.0 - over(abs(at.x - lane), broad, w) : 0.0;
}
float holes(highp vec2 at, float w) {
  float a = max(hole(at, 0.25, 0.3, 1.28, 0.13, w), hole(at, 0.23, 1.42, 2.4, 0.12, w));
  a = max(a, max(hole(at, 0.67, 0.38, 1.5, 0.145, w), hole(at, 0.65, 1.66, 2.5, 0.13, w)));
  return max(a, max(hole(at, 1.1, 0.5, 1.3, 0.11, w), hole(at, 1.06, 1.46, 2.2, 0.1, w)));
}
const highp float ${Object.entries({ AMID, LONG, WIDE: DOME.wide, MIDDLE: DOME.middle, HIGH: DOME.top - DOME.middle }).map(([k, v]) => `${k} = ${v.toFixed(4)}`).join(', ')};
const highp vec3 RIM = vec3(${RIM.map(v => v.toFixed(3))});
const highp vec3 BOTTOM = vec3(${BOTTOM.map(v => v.toFixed(3))});
int dress(int part, highp vec3 p, vec3 n, out int kit, out float two, out float dim, out float high) {
  int d = int(uDesign + 0.5), c = LOOK_OF[part];
  highp vec3 wide = fwidth(p);
  float w = max(0.0004, length(wide) * 0.8);
  kit = KIT_OF[part];
  two = 0.0;
  dim = 1.0;
  high = 0.0;
  if (part == P_JERSEY) {
    highp float neck = p.z + ${DIPS} * p.y - max(0.0, length(vec2(p.x, p.y + 0.014)) - 0.058);
    c = p.z < ${HEM} ? L_SHORTS : neck > ${NECK} ? L_SKIN : L_JERSEY;
    if (c == L_JERSEY) {
      two = max(over(neck, ${COLLAR}, w), onTorso(d, p, n, w));
      dim = jersey(p, n, w, high);
    } else if (c == L_SHORTS) dim = (1.0 - 0.3 * over(p.z, ${HEM} - 0.006, w)) // the jersey's hem lies over them
      * (1.0 - 0.35 * exp(-p.x * p.x / 0.0003) * smoothstep(0.0, -0.4, n.y) * (1.0 - smoothstep(-0.02, 0.03, p.z)));
  } else if (part == P_SLEEVE) {
    highp float end = uCut.z * ${UPPER};
    c = p.z > end ? L_SKIN : L_JERSEY;
    if (c == L_JERSEY) {
      two = onSleeve(d, p, end, w);
      high = folds(p + 0.3, 0.35 + 0.65 * (1.0 - smoothstep(0.04, 0.14, p.z)), w) * (1.0 - smoothstep(end - 0.05, end - 0.024, p.z));
      dim = seam(p.z - end + 0.022, 0.0012, 0.25, w);
    } else dim = 1.0 - 0.3 * (1.0 - over(p.z, end + 0.007, max(w, 0.006)));
  } else if (part == P_FORE) {
    if (p.z > uCut.w * ${FORE}) c = L_GLOVES; // its cuff
  } else if (part == P_HAND) {
    // A glove to the middle of the fingers; p: on the flat hand, y along it from the wrist, x to the thumb.
    float open = over(p.y - 0.75 * max(0.0, 0.03 - abs(p.x)) + 0.9 * max(0.0, p.x - 0.04), 0.105, max(w, 0.001));
    if (uCut.w < 1.0 && open < 0.5) c = L_GLOVES;
    if (uCut.w < 1.0) dim = 1.0 - 0.3 * in_(open, 0.05, 0.95, 0.05);
    // Its seams, along the back of the hand and across the knuckles, and the band about the wrist.
    if (c == L_GLOVES) dim *= seam(abs(p.x - 0.004) - 0.02, 0.0007, 0.3, w) * seam(p.y - 0.082 + 6.0 * p.x * p.x, 0.0008, 0.3, w) * seam(p.y - 0.014, 0.0008, 0.35, w);
  } else if (part == P_EYE) {
    highp float r = length(p.xz);
    dim = p.y > 0.0 ? mix(mix(0.05, 0.3, over(r, 0.0024, w)), 1.0, over(r, 0.0058, w)) : 1.0;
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
    if (c == L_SHORTS) dim *= (1.0 + 0.35 * between(p.z, end - 0.024, end, w)) * seam(p.z - end + 0.024, 0.0012, 0.3, w); // the band that holds them
    if (c == L_SHORTS) high = 0.5 * folds(p + 0.7, 1.0 - smoothstep(0.03, 0.16, p.z), w); // at the hip
    else dim *= 1.0 - 0.32 * (1.0 - over(p.z, end + 0.008, max(w, 0.006)));
  } else if (part == P_SHIN) {
    highp float top = uCut.y * ${SHIN};
    c = p.z > top ? L_SOCKS : L_SKIN;
    if (c == L_SOCKS) { dim *= seam(p.z - top - 0.02, 0.0015, 0.18, w); high = 0.35 * folds(p, 1.0, w) * smoothstep(0.33, 0.4, p.z); } // at the ankle
    else dim *= 1.0 - 0.22 * over(p.z, top - 0.007, max(w, 0.006));
  } else if (part == P_SHOE) {
    // The sole and the pedal under it, the laces' dial, and a strap.
    dim = p.z < -0.076 - 0.1 * max(0.0, p.y - 0.07) ? 0.22 : seam(p.y - 0.075, 0.0045, 0.35, w)
      * (1.0 - 0.55 * (1.0 - over(length(vec2(p.x, p.y - 0.03)), 0.011, w)));
    if (p.z < -0.0915) c = L_DARK;
  } else if (part == P_FACE) dim = face(p, n, w);
  else if (part == P_HELMET) {
    highp float along = clamp((p.y - AMID) / LONG, -1.0, 1.0), wide = sqrt(max(0.02, 1.0 - along * along));
    highp vec2 at = vec2(atan(abs(p.x) / WIDE, (p.z - MIDDLE) / HIGH), acos(along));
    // It is dark below, the more so behind, and a stripe over the middle in the second colour.
    c = p.z < RIM.y + 0.5 * (RIM.x - RIM.z) * along + (0.5 * (RIM.x + RIM.z) - RIM.y) * along * along + 0.007 + 0.028 * smoothstep(0.5, -0.7, along) ? L_DARK : L_HELMET;
    if (c == L_HELMET) {
      two = 1.0 - over(abs(p.x), 0.006, w);
      dim = mix(1.0, 0.13, holes(at, max(0.02, w / (WIDE * wide))));
    }
  } else if (part == P_FRAME) {
    if (p.y > 0.42 && p.z < 0.62) two = 1.0 - over(p.z, 0.52, w); // the fork's ends in the second colour
  } else if (part == P_BOTTLE) dim = length(p - BOTTOM) > 0.3 ? 0.25 : 1.0;
  if (c == L_SKIN) kit = ${MADE.indexOf('skin')};
  return c;
}
const float GLOSS[${LOOKS.length}] = float[](${LOOKS.map(k => GLOSS[k].toFixed(2)).join(', ')});
// The way what stands so high (m) on what faces n faces; p: the place, m.
vec3 raised(highp vec3 n, highp vec3 p, highp float high) {
  highp vec3 a = dFdx(p), b = dFdy(p), u = cross(b, n), v = cross(n, a);
  highp float d = dot(a, u);
  return normalize(abs(d) * n - sign(d) * (dFdx(high) * u + dFdy(high) * v));
}
// How much of the light goes out again of what is lit at f, the cosine to the sun: of skin more of the red, where the sun comes aslant, as light
// goes on under it; and of light from all round (open: how much of it comes there) the red goes on into the folds.
vec3 through(int c, float f) { f = max(f, 0.0); return c == L_SKIN ? pow(vec3(f + 1e-4), vec3(0.8, 1.0, 1.05)) : vec3(f); }
vec3 openTo(int c, float open) { return c == L_SKIN ? pow(vec3(open), vec3(0.85, 1.02, 1.05)) : vec3(open); }
// Cloth has fine hairs, lit where one looks along it; skin is a little wet, and shines softly and wide.
vec3 shine(int c, vec3 n, vec3 toEye, vec3 toSun, vec3 sun, vec3 sky) {
  float g = GLOSS[c], f = pow(1.0 - max(dot(n, toEye), 0.0), 5.0);
  vec3 r = reflect(-toEye, n);
  float cloth = c == L_JERSEY || c == L_ACCENT || c == L_SOCKS || c == L_GLOVES ? 0.07 : c == L_SHORTS ? 0.05 : 0.0;
  float edge = 1.0 - max(dot(n, toEye), 0.0);
  return g * (sun * pow(max(dot(r, toSun), 0.0), mix(8.0, 70.0, g)) + sky * (0.05 + 0.5 * f) * smoothstep(-0.2, 0.5, r.z))
    + cloth * edge * edge * edge * (sky + sun * max(dot(n, toSun), 0.0)) + (c == L_SHORTS ? 0.03 * sun * pow(max(dot(r, toSun), 0.0), 9.0) : vec3(0.0));
}`;
