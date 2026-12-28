// The points of a FIT file, for a route: a ride a bike computer recorded, or a course made for one. The rest of the file is passed over.
// What we write ourselves is in fit.js. No DOM.

const NAMES = { 31: 5, 26: 8 }; // of a course, and of a workout, which is where our own rides have it: message → its field
const RECORD = 20, LAT = 0, LON = 1, HIGH = [78, 2]; // the height: enhanced, else as it always was
const semi = 180 / 2 ** 31;

export const isFit = bytes => bytes.length > 12 && String.fromCharCode(...bytes.subarray(8, 12)) === '.FIT';

// bytes: the file. Returns {points: [{lat, lon, ele}], name}, as route.js's parseGpx; what is cut off gives what there is of it.
export function parseFit(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), points = [];
  let name = '';
  // A file may be several, one after the other.
  for (let at = 0; at + 12 < bytes.length && isFit(bytes.subarray(at));) {
    const head = v.getUint8(at), end = Math.min(bytes.length, at + head + v.getUint32(at + 4, true)), kinds = [];
    for (let p = at + head; p < end;) {
      const h = v.getUint8(p++), short = h & 0x80;
      if (!short && h & 0x40) { // a definition: of which message, and its fields one after the other
        if (p + 5 > end) break;
        const little = !v.getUint8(p + 1), k = { little, message: v.getUint16(p + 2, little), fields: new Map(), size: 0 }, n = v.getUint8(p + 4);
        p += 5;
        if (p + 3 * n >= end) break;
        for (let i = 0; i < n; i++, p += 3) { k.fields.set(v.getUint8(p), [k.size, v.getUint8(p + 1)]); k.size += v.getUint8(p + 1); }
        if (h & 0x20) for (let i = v.getUint8(p++); i > 0 && p + 3 <= end; i--, p += 3) k.size += v.getUint8(p + 1); // those of an app of its own
        kinds[h & 15] = k;
        continue;
      }
      const k = kinds[short ? (h >> 5) & 3 : h & 15];
      if (!k || p + k.size > end) break;
      const has = (f, size) => k.fields.get(f)?.[1] === size && p + k.fields.get(f)[0];
      if (k.message === RECORD) {
        const [a, b] = [LAT, LON].map(f => { const o = has(f, 4); return o === false ? 0x7fffffff : v.getInt32(o, k.little); });
        if (a !== 0x7fffffff && b !== 0x7fffffff && Math.abs(a) <= 2 ** 30) points.push({ lat: a * semi, lon: b * semi, ele: height(v, k, has) });
      } else if (!name && NAMES[k.message] && k.fields.has(NAMES[k.message])) {
        const [o, size] = k.fields.get(NAMES[k.message]);
        name = new TextDecoder().decode(bytes.subarray(p + o, p + o + size)).split('\0')[0].trim().slice(0, 60);
      }
      p += k.size;
    }
    at = end + 2; // its checksum
  }
  return { points, name };
}

function height(v, k, has) {
  for (const f of HIGH) {
    const size = f === 2 ? 2 : 4, o = has(f, size), none = 2 ** (8 * size) - 1, h = o === false ? none : size === 2 ? v.getUint16(o, k.little) : v.getUint32(o, k.little);
    if (h !== none) return h / 5 - 500;
  }
  return NaN;
}
