// The people along the road of the 3D world (docs/world3d.md, "Life along the road"): a man, an older one, a woman and a child, standing, as
// generate/crowd.py made them (web/riders/crowd.bin), each in pieces of which who stands there wears some; and what each of them wears. How they
// move and are painted: shaders/folk.js.

const FILE = '/riders/crowd.bin';
export const FOLK = ['person', 'elder', 'woman', 'child'];
// The pieces someone may have besides the body (0), by number; the file has them under the same names.
export const PIECES = ['body', 'longsleeve', 'baresleeve', 'longleg', 'bareleg', 'trunks', 'skirt',
  'short', 'long', 'tail', 'cap', 'visor', 'brim', 'collar', 'hood', 'pack', 'phone'];
// What else shows on them, painted: a jacket worn open, a padded one, a beard, glasses, dark ones, jeans; as bits after the pieces'.
export const SHOWS = ['open', 'padded', 'beard', 'glasses', 'shades', 'jeans'];
export const HAS = Object.fromEntries([...PIECES, ...SHOWS].map((k, i) => [k, 2 ** i]));
// The paints: a top, b trousers or a skirt, c skin, d hair, of the one's own colours; the others by its seed, or the same for all.
export const PAINTS = ['a', 'b', 'c', 'd', 'sleeve', 'shin', 'hat', 'pack', 'shoe', 'sole', 'eye', 'phone'];
// How someone stands: what the arms do. hold: an umbrella or a flag; film: a phone before the eyes.
export const POSES = ['stand', 'wave', 'clap', 'cheer', 'hold', 'film'];
const CORNER = 10; // numbers to a corner, as models3d.js's: place, normal, paint + 32 × piece; and how much it follows the arm, the forearm
                   // (1 + that: under 1 the head, 1 - how much), and how much of the sky it sees

let made = null, come = null;
// Fetches them, once; again after it failed. read: gives the bytes of the file (the tests').
export function ready(read = () => fetch(FILE).then(r => { if (!r.ok) throw new Error(`${FILE}: ${r.status}`); return r.arrayBuffer(); })) {
  return (come ||= read().then(unpack).then(b => { made = b; }).catch(e => { come = null; throw e; }));
}

async function unpack(packed) {
  const all = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(all).getUint32(0, true), { pieces, paints, unit, who } = JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, n))), out = {};
  let o = 4 + n;
  const take = (Type, many) => { const a = new Type(all.slice(o, o + many * Type.BYTES_PER_ELEMENT)); o += many * Type.BYTES_PER_ELEMENT; return a; };
  for (const [name, { levels, ...at }] of Object.entries(who)) {
    out[name] = { at, levels: levels.map(parts => {
      const data = new Float32Array(parts.reduce((s, [, , , t]) => s + 3 * t, 0) * CORNER);
      let q = 0;
      for (const [piece, paint, corners, tris] of parts) {
        const pos = take(Int16Array, 3 * corners), share = take(Int8Array, 4 * corners), normal = take(Int8Array, 4 * corners), idx = take(Uint16Array, 3 * tris);
        const of = PAINTS.indexOf(paints[paint]) + 32 * PIECES.indexOf(pieces[piece]);
        for (const i of idx) {
          const [arm, fore, head, light] = share.subarray(4 * i, 4 * i + 4), [x, y, z] = normal.subarray(4 * i, 4 * i + 3), l = Math.hypot(x, y, z);
          data.set([pos[3 * i] / unit.place, pos[3 * i + 1] / unit.place, pos[3 * i + 2] / unit.place, x / l, y / l, z / l, of,
            arm / unit.share, 1 + (fore - head) / unit.share, light / unit.share], q);
          q += CORNER;
        }
      }
      return data;
    }) };
  }
  return out;
}

// One of FOLK at a level, as models3d.js's modelOf has its shapes; of: the numbers shaders/folk.js reads (uOf), m: the shoulder and how high the hem
// of a top hangs, the elbow and how high the knee is, the wrist and how high one is, an eye and how high the mouth is, the neck.
export function someone(kind, level) {
  if (!made) throw new Error('people before ready()');
  const { at, levels } = made[kind], data = levels[level], { shoulder, elbow, wrist, eye, neck, mouth, hem, knee, skull } = at;
  return { data, tall: skull + 0.03, long: 0.26, wide: 0.6, of: Float32Array.from([...shoulder, hem, ...elbow, knee, ...wrist, skull, ...eye, mouth[2], ...neck, 0]) };
}

// ---------- what they wear ----------

// By far most wear dark blue, black or grey, and here and there one a bright colour, as the crowd does on a film of the Amstel Gold Race.
const JACKETS = ['#20283a', '#1c1d21', '#2b2d33', '#26324c', '#3a3f47', '#1c1d21', '#474d3c', '#20283a', '#5d6168', '#2456a0', '#26324c', '#2b2d33', '#7d8288', '#6d2530',
  '#3c4a3c', '#9a8a6c', '#1c1d21', '#2f6d78', '#c9a13a', '#20283a', '#a8322c', '#4a3b30', '#d8d5cc', '#5d6168'],
  SHIRTS = ['#e4e2dc', '#dad8d2', '#23293a', '#1e1f23', '#7d8288', '#9db4c8', '#2c5a94', '#a63a34', '#4f6b4c', '#d9b7ae', '#3a3f47', '#c8bda4', '#d08a2e', '#5f4a72'];
const JEANS = ['#3a4a66', '#2b3852', '#55698a', '#232b3c', '#6f83a0', '#1d2027'], TROUSERS = ['#26282d', '#8c7d63', '#4a4d4c', '#1e1f23', '#a3977f', '#3d4636'],
  SKIRTS = ['#2f3a50', '#6f2f3c', '#b9a98c', '#4f6350', '#26272c', '#8f5a66', '#c9c2b2'], HAIR = ['#2a211c', '#3e2d24', '#5f4630', '#927448', '#1f1a18', '#4d3426', '#b39a6a'],
  GREY = ['#8e8a84', '#b9b5ae', '#6c665f', '#d3d0ca', '#55504a'], ORANGE = '#d9731f';
const SKIN = ['#dfb396', '#d6a384', '#c89169', '#a9734f', '#794f35', '#553524'], DARK = { RW: 4, ZA: 2, BR: 1.6, CO: 1.4, IN: 2.4 };
const one = (list, u) => list[Math.floor((u % 1) * list.length)];

// What one of them has (HAS) and its colours [a, b, c, d], by its seed. warm: 0 in the cold or the rain, 1 in spring, 2 in summer; pose: of POSES.
export function wears(kind, seed, land, warm, pose = 'stand') {
  const u = k => (seed * 977.13 * k) % 1, grown = kind !== 'child', woman = kind === 'woman' || (!grown && u(29) < 0.5), old = kind === 'elder' || u(31) < 0.18;
  const has = new Set(), dark = DARK[land] || 0;
  const jacket = u(13) < [0.95, 0.7, 0.12][warm], sleeves = jacket || u(7) < [1, 0.5, 0.12][warm], skirt = kind === 'woman' && u(11) < [0.04, 0.14, 0.4][warm];
  const bare = skirt || u(5) < [0, 0.12, 0.55][warm];
  has.add(sleeves ? 'longsleeve' : 'baresleeve').add(bare ? 'bareleg' : 'longleg').add(skirt ? 'skirt' : 'trunks');
  if (jacket) {
    const how = u(17);
    if (how < 0.62 || kind === 'elder') has.add('collar'); else has.add('hood');
    if (how < 0.3) has.add('padded');
    if (warm && u(19) < 0.45) has.add('open');
  } else if (sleeves && u(17) < 0.35) has.add('hood');
  const hair = u(23);
  has.add(!woman ? 'short' : hair < 0.42 ? 'long' : hair < 0.72 || old ? 'short' : 'tail');
  if (has.has('tail')) has.add('short');
  const hat = u(37);
  if (hat < 0.26) { has.add('cap'); if (warm || hat < 0.1) has.add(hat < (kind === 'person' ? 0.03 : 0.08) && warm ? 'brim' : 'visor'); }
  if (!woman && grown && u(41) < 0.32) has.add('beard');
  if (grown && u(43) < (old ? 0.5 : 0.24)) has.add(warm && u(47) < 0.35 ? 'shades' : 'glasses');
  if (grown && u(53) < 0.2 && pose !== 'hold') has.add('pack');
  if (pose === 'film') has.add('phone');
  const jeans = !skirt && u(59) < 0.62;
  if (jeans) has.add('jeans');
  const top = land === 'NL' && u(61) < 0.06 ? ORANGE : one(jacket ? JACKETS : SHIRTS, u(67)), low = one(skirt ? SKIRTS : jeans ? JEANS : TROUSERS, u(71));
  return [[...has].reduce((s, k) => s + HAS[k], 0),
    [top, low, SKIN[Math.min(SKIN.length - 1, Math.floor(dark + u(3) * (dark ? 2 : 2.7)))], old && grown ? one(GREY, u(73)) : dark > 2 ? HAIR[4] : one(HAIR, u(73))]];
}
