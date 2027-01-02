// A rider on a racing bike in the 3D world (world3d.js), a man or a woman,
// fine for near by or coarse for far off: a model (body3d.js) whose parts hang on
// bones that pose() puts where the cranks and the rider's mode (riding()) have
// them, dressed as the rider's looks (lookOf) say. Metres: x to the right,
// y ahead, z up, from the road under the bike.
import { COLOURS, DESIGNS, NAMED, kitOf, rgb, seeded, toward } from '../engine/kit.js';

// Of three numbers each.
export const add = (a, b, t = 1) => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => a + (b - a) * t;
export const unit = ([x, y, z]) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

// A rider's colours (lookOf), by name.
export const LOOKS = ['frame', 'dark', 'steel', 'tyre', 'jersey', 'accent', 'shorts', 'skin', 'socks', 'shoes', 'helmet', 'gloves', 'hair', 'lens', 'wall', 'eye'];
// The bones: the bike (which leans under a sprinting rider) and what turns in it, then the rider's.
export const BONES = ['bike', 'front', 'rear', 'cranks', 'torso', 'head', 'thighL', 'thighR', 'shinL', 'shinR',
  'footL', 'footR', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR'];
export const BONE = Object.fromEntries(BONES.map((k, i) => [k, i]));
export const BONES_N = BONES.length;
export const WHEEL = 0.34, CRANK = 0.1725;
export const REAR = [0, -0.41, WHEEL], FRONT = [0, 0.58, WHEEL], BOTTOM = [0, 0, 0.27]; // the hubs, and where the cranks turn
export const SADDLE = [0, -0.235, 0.905]; // the top of the saddle, some 10 cm under the hips, where the rider sits on it
// Where the hands hold the bars, the middle of the grip and how far up it points there, rad: on the hoods, and low in the drops;
// from the one to the other along the front of the bend (ROUND, a curve's pull). WRIST: from there to the wrist, in the hand's own frame (generate/riders.py's FINGERS).
export const HOODS = [0.202, 0.572, 0.92], DROPS = [0.21, 0.556, 0.787], ROUND = [0.215, 0.7, 0.85], POINTS = [0.2, 0.56], WRIST = [0.001, -0.068, 0.035];
export const HIP = [-0.23, 1.01], THIGH = 0.43, SHIN = 0.425, UPPER = 0.315, FORE = 0.26; // the forearm to the wrist
export const SPINE = 0.555; // the back, from the hips to the head
// How far the back leans ahead, rad from upright: relaxed, with the hands
// on the hoods; racing, low, in the drops, and sprinting as low, out of the saddle.
const TIP = { relaxed: 0.82, racing: 1.12 };
// How a man and a woman are built, for a weight (kg; lookOf's heavy): how far out the
// hips and the shoulders are.
export const BUILDS = { man: { kg: 75, hip: 0.085, shoulder: 0.16 }, woman: { kg: 62, hip: 0.093, shoulder: 0.137 } };
const buildOf = woman => BUILDS[woman ? 'woman' : 'man'];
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
// (heavy: 0 as it is, 1 a heavy one), and how it rides: how its head
// looks up (nod), its elbows and its knees out, its back more or less bent (hunch), and where on its way it looks about (curious).
export function lookOf(who, color, { woman = false, kg = 0, skin = 0, hair = 0, kit } = {}) {
  const mine = kitOf(kit), r = seeded(`${mine.seed || who}`), pick = list => list[Math.floor(r() * list.length)], between = (a, b) => lerp(a, b, r());
  woman = !!woman;
  const built = buildOf(woman), heavy = kg ? Math.min(1, Math.max(-0.8, ((kg / built.kg) ** 0.3 - 1) / 0.12)) : 0;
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
    frame: or('frame', [BLACK, WHITE, GREY, accent]), dark: '#20262b', steel: '#8d959b', tyre: '#1f262b', wall: '#a56a3a', eye: '#d9d2c8',
    jersey: color, accent, shorts: pick([BLACK, BLACK, BLACK, NAVY, '#3a3f45']), skin: SKINS[tone],
    socks: or('socks', [WHITE, WHITE, BLACK, accent]), shoes: or('shoes', [WHITE, BLACK, BLACK, GREY]),
    helmet: or('helmet', [WHITE, WHITE, BLACK, accent, GREY]), gloves: gloves || BLACK,
    hair: pick(drawn < DARK_SKIN ? HAIRS : HAIRS.slice(0, 2).concat(GREY_HAIR)), lens: pick(LENSES),
  };
  if (hair >= 1 && hair <= HAIRS.length) by.hair = HAIRS[hair - 1];
  const look = {
    woman, skin: tone + 1, hair: HAIRS.indexOf(by.hair) + 1, design, glasses: r() < 0.7, wear: by, paint: null,
    cut: [between(0.55, 0.75), between(0.55, 0.75), between(0.6, 0.85), gloves ? 0.95 : 2],
    heavy, nod: between(0.06, 0.3), elbows: between(0.2, 0.75), hunch: between(-0.02, 0.09), knees: between(0.02, 0.24), curious: between(0, 1000),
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
// the saddle, likewise, and only while pedalling; climbing, standing on the
// pedals with the hands on the hoods, who pushes hard at a low cadence: below
// the first of `slow`, till over the second. Each comes and goes at its
// rate a second. o: the rider's from the frame before; for pose().
export const MODES = { racing: { on: 0.8, off: 0.65, rate: 2 }, sprinting: { on: 1.5, off: 1.3, rate: 5, pedal: 30 },
  climbing: { on: 0.7, off: 0.55, rate: 2.5, pedal: 30, slow: [64, 72] } };
export function riding(o, effort, cadence, dt) {
  o.on ||= {};
  for (const [k, m] of Object.entries(MODES)) {
    o.on[k] = (cadence || 0) > (m.pedal ?? -1) && (cadence || 0) < (m.slow?.[o.on[k] ? 1 : 0] ?? Infinity) && (effort >= m.on || (o.on[k] && effort >= m.off));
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
// Out of the saddle the bike leans from side to side under the rider, about the road, and a little under who works hard in it: rad.
export const swing = (a, { racing = 0, sprinting = 0, climbing = 0 } = {}) => Math.sin(a) * (Math.max(racing * 0.012, sprinting * 0.13, climbing * 0.1));
// Which way a rider looks, rad to the right of ahead, and how much of a look down that is, 0 to 1, m along: ahead, and now and then a while
// to a side, at what is there or who is beside it, or down at the bars.
export function glance(m, curious = 0) {
  const at = (m + curious * 7) / 55, n = Math.floor(at), one = seeded(`${n} ${Math.round(curious)}`), what = one(), much = one(), from = 0.1 + 0.4 * one(), f = at - n;
  const on = Math.min(1, Math.max(0, Math.min((f - from) / 0.06, (from + 0.14 + 0.25 * much - f) / 0.06))), k = on * on * (3 - 2 * on);
  return { yaw: what < 0.55 ? k * (0.25 + 0.5 * much) * (what < 0.275 ? -1 : 1) : 0, down: what > 0.8 ? k : 0 };
}
// The bones of a rider, 16 numbers each, column by column. a: the cranks' angle, 0 with the right foot
// down; rolled: m the wheels have gone; how: its modes (riding()), each 0 to 1; look: lookOf's. eyes: of my own as I see myself
// from there (engine/world/camera.js's eyesAt), my arms come from under them, into the foot of the picture; a third number: how far they have, 0 to 1.
export const lowOf = ({ racing = 0, sprinting = 0, climbing = 0 }) => Math.max(racing * (1 - climbing), sprinting);
export function pose(a, rolled = 0, how = {}, look = PLAIN, eyes = null) {
  const { racing = 0, sprinting = 0 } = how, climbing = (how.climbing || 0) * (1 - sprinting), stands = Math.max(sprinting, climbing);
  const out = new Float32Array(16 * BONES_N), build = buildOf(look.woman), low = lowOf({ racing, sprinting, climbing });
  const put = (k, x, y, z, at) => {
    const o = BONE[k] * 16;
    for (let i = 0; i < 3; i++) { out[o + i] = x[i]; out[o + 4 + i] = y[i]; out[o + 8 + i] = z[i]; out[o + 12 + i] = at[i]; }
    out[o + 15] = 1;
  };
  const tilt = swing(a, { racing, sprinting, climbing }), ct = Math.cos(tilt), st = Math.sin(tilt);
  const lean = ([x, y, z]) => [x * ct + z * st, y, z * ct - x * st];
  const X = lean([1, 0, 0]), Z = lean([0, 0, 1]), Y = [0, 1, 0];
  const turned = w => [add(Y.map(v => v * Math.cos(w)), Z, -Math.sin(w)), add(Y.map(v => v * Math.sin(w)), Z, Math.cos(w))];
  put('bike', X, Y, Z, [0, 0, 0]);
  const roll = (rolled / WHEEL) % (Math.PI * 2);
  put('front', X, ...turned(roll), lean(FRONT));
  put('rear', X, ...turned(roll), lean(REAR));
  put('cranks', X, ...turned(a + Math.PI), lean(BOTTOM));

  const sway = Math.sin(a) * (0.008 + stands * 0.02), hips = [sway, HIP[0] + racing * (1 - climbing) * 0.02 + sprinting * 0.13 + climbing * 0.16, HIP[1] + stands * 0.052];
  // The back gives with each stroke: it bends over to the side that pushes, turns with it, and dips twice a turn, the more the harder one works.
  const works = 0.35 + 0.65 * Math.max(racing, stands), give = Math.sin(a + 0.4) * works, turn = give * 0.045;
  const tip = lerp(TIP.relaxed, TIP.racing, low) + look.hunch + sprinting * 0.045 + climbing * 0.06 + Math.cos(2 * a) * 0.008 * works;
  const up = [-sway * 0.8 + give * 0.028, Math.sin(tip), Math.cos(tip)], spine = unit(up), ahead = unit(cross(spine, [Math.cos(turn), Math.sin(turn), 0])),
    right = cross(ahead, spine);
  put('torso', right, ahead, spine, hips);
  // The head looks ahead, not down with the back; now and then about, but for who sprints.
  const neck = add(hips, spine, SPINE + 0.055), { yaw, down } = glance(rolled, look.curious), w = yaw * (1 - sprinting),
    nod = look.nod + down * 0.28 * (1 - sprinting) + 0.06 * stands;
  const side = [Math.cos(w), -Math.sin(w), 0], fore = [Math.sin(w) * Math.cos(nod), Math.cos(w) * Math.cos(nod), -Math.sin(nod)];
  put('head', side, fore, cross(side, fore), neck);
  // The two bones of a limb, from a by b, its knee or elbow, to c: both turn about that joint's one hinge, x (side: which way that goes).
  const limb = (k0, k1, a, b, c, side) => {
    const z0 = unit(sub(b, a)), z1 = unit(sub(c, b)), x = unit(cross(z0, z1)).map(v => v * side);
    put(k0, x, cross(z0, x), z0, a);
    put(k1, x, cross(z1, x), z1, b);
  };
  // The hands from the hoods round the front of the bend to the drops.
  const grip = HOODS.map((v, c) => (1 - low) ** 2 * v + 2 * low * (1 - low) * ROUND[c] + low ** 2 * DROPS[c]), point = lerp(...POINTS, low);
  const [Y2, Z2] = [lean([0, Math.cos(point), Math.sin(point)]), lean([0, -Math.sin(point), Math.cos(point)])];
  for (const [k, s] of [['L', -1], ['R', 1]]) {
    const w = a + (s > 0 ? 0 : Math.PI);
    const pedal = lean(add(BOTTOM, [s * 0.115, -Math.sin(w) * CRANK, -Math.cos(w) * CRANK]));
    // The heel a little up behind and a little down in front, and up sprinting.
    const heel = 0.22 + 0.16 * Math.sin(w) + 0.2 * stands, foot = [0, Math.cos(heel), -Math.sin(heel)], rise = [0, Math.sin(heel), Math.cos(heel)];
    const ankle = add(add(pedal, foot, -0.1), rise, 0.105), hip = add(hips, right, s * build.hip);
    const knee = bend(hip, ankle, THIGH, SHIN, [s * look.knees, 1, 0.3]);
    limb('thigh' + k, 'shin' + k, hip, knee, ankle, 1);
    put('foot' + k, [1, 0, 0], foot, rise, ankle);
    const own = add(add(hips, spine, SPINE - 0.055), right, s * build.shoulder);
    const shoulder = eyes ? [s * 0.17, eyes[0] - 0.02, eyes[1] - 0.42].map((v, c) => lerp(own[c], v, eyes[2] ?? 1)) : own;
    const hand = lean([s * grip[0], grip[1], grip[2]]);
    const wrist = add(add(add(hand, X, s * WRIST[0]), Y2, WRIST[1]), Z2, WRIST[2]), elbow = bend(shoulder, wrist, UPPER, FORE, [s * look.elbows, -0.25, -0.6]);
    limb('arm' + k, 'fore' + k, shoulder, elbow, wrist, -1);
    put('hand' + k, X, Y2, Z2, hand);
  }
  return out;
}
