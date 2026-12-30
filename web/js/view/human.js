// The body of a rider in the 3D world (docs/world3d.md, "The riders"): a man's and a woman's, one skin each, bent over the bars as
// generate/riders.py made them (web/riders/body.bin). Bound: how it lies there, about the hips, z up the back, each corner between the
// bones it follows. pose() (rider3d.js) puts the bones; bound() makes of them what moves a corner from there to the road.
import { BONE, BONES } from './rider3d.js';

const FILE = '/riders/body.bin';
const TYPES = { pos: Int16Array, on: Int16Array, normal: Int8Array, heavy: Int8Array, lod: Uint16Array };
// What one of the file's numbers is, of 1 or m (generate/riders.py's).
export const UNIT = { place: 1 / 16000, normal: 1 / 127, heavy: 1 / 3000, shade: 1 / 255, weight: 1 / 255 };

let body = null, come = null;
// The body, once it is there (ready): {parts, part, shade, bones, weights, on, man and woman: {pos, normal, heavy, bind}, lod: {coarse, fine, own}}.
export const human = () => body;

// Fetches it, once; again after it failed. read: gives the bytes of the file (the tests').
export function ready(read = () => fetch(FILE).then(r => { if (!r.ok) throw new Error(`${FILE}: ${r.status}`); return r.arrayBuffer(); })) {
  return (come ||= read().then(unpack).then(b => { body = b; }).catch(e => { come = null; throw e; }));
}

async function unpack(packed) {
  const all = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(all).getUint32(0, true), { at, bind, ...head } = JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, n)));
  const out = { ...head, man: {}, woman: {}, lod: {} };
  for (const [name, [from, size]] of Object.entries(at)) {
    const [of, what] = name.includes('.') ? name.split('.') : [null, name], type = TYPES[of === 'lod' ? of : what] || Uint8Array;
    (of ? out[of] : out)[what] = new type(all, 4 + n + from, size);
  }
  for (const who of ['man', 'woman']) out[who].bind = bindOf(bind[who]);
  return out;
}

// Where each of its bones is as it is bound: 16 numbers each as pose()'s; those of the bike as they are.
function bindOf(by) {
  const out = new Float32Array(16 * BONES.length);
  BONES.forEach((k, i) => {
    const [a, b, c, d, e, f, g, h, l, x, y, z] = by[k] || [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    out.set([a, b, c, 0, d, e, f, 0, g, h, l, 0, x, y, z, 1], i * 16);
  });
  return out;
}

// pose()'s bones for the corners of a body that lies bound: what each does to it from there.
export function bound(bones, woman) {
  const { bind } = body[woman ? 'woman' : 'man'], out = Float32Array.from(bones);
  for (let o = BONE.torso * 16; o < out.length; o += 16) {
    for (let r = 0; r < 3; r++) {
      const [x, y, z] = [bones[o + r], bones[o + 4 + r], bones[o + 8 + r]];
      for (let c = 0; c < 3; c++) out[o + 4 * c + r] = x * bind[o + c] + y * bind[o + 4 + c] + z * bind[o + 8 + c];
    }
    for (let r = 0; r < 3; r++) {
      out[o + 12 + r] = bones[o + 12 + r] - out[o + r] * bind[o + 12] - out[o + 4 + r] * bind[o + 13] - out[o + 8 + r] * bind[o + 14];
    }
  }
  return out;
}
