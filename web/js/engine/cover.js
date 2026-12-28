// What covers the land far round a route, of the whole world at 10 m by ESA WorldCover (docs/world3d.md, "The mountains far off"): a
// file for each 3 by 3 degrees, a TIFF with smaller and smaller copies of itself in it, of which bake.js needs only a coarse one.
//
//   cover(lats, lons, bytes) → a Promise of a byte for each of lats × lons (degrees, rows of lats): WorldCover's class (10 trees, 20
//     shrubs, 30 grass, 40 crops, 50 built, 60 bare, 70 snow, 80 water, 90 wetland, 95 mangroves, 100 moss), 0 where it has none, as at sea.
//   bytes(file, start, length) → a Promise of those bytes of a file, or null where there is no such file.

export const COVER_URL = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/';
const DEG = 3, HEAD = 1 << 17; // degrees to a file's side; bytes at its front that hold where all lies
const [WIDTH, TILE, AT, SIZE] = [256, 322, 324, 325]; // TIFF's names of what is read of a copy

const name = (lat, lon) => `ESA_WorldCover_10m_2021_v200_${lat < 0 ? 'S' : 'N'}${String(Math.abs(lat)).padStart(2, '0')}`
  + `${lon < 0 ? 'W' : 'E'}${String(Math.abs(lon)).padStart(3, '0')}_Map.tif`;

const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());

// The copies in a file, the largest first: how many pixels and how many to a tile's side, and where its tiles lie.
export function copies(head) {
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength), out = [];
  if (v.getUint32(0, true) !== 0x002a4949) throw new Error('cover: not a TIFF as expected');
  for (let at = v.getUint32(4, true); at; at = v.getUint32(at + 2 + v.getUint16(at, true) * 12, true)) {
    const tags = {};
    for (let i = 0; i < v.getUint16(at, true); i++) {
      const e = at + 2 + i * 12, type = v.getUint16(e + 2, true), n = v.getUint32(e + 4, true), size = type === 3 ? 2 : 4;
      const from = n * size > 4 ? v.getUint32(e + 8, true) : e + 8;
      if (type === 3 || type === 4) tags[v.getUint16(e, true)] = [n, k => (size === 2 ? v.getUint16(from + 2 * k, true) : v.getUint32(from + 4 * k, true))];
    }
    out.push({ w: tags[WIDTH][1](0), tile: tags[TILE][1](0), at: tags[AT][1], size: tags[SIZE][1] });
  }
  return out;
}

export async function cover(lats, lons, bytes) {
  const out = new Uint8Array(lats.length * lons.length), apart = Math.abs(lats[1] - lats[0]), files = new Map(), tiles = new Map();
  // The coarsest copy that is still as fine as asked.
  const open = async f => {
    const head = await bytes(f, 0, HEAD);
    return head && copies(head).filter((c, k) => !k || DEG / c.w <= apart * 1.05).at(-1);
  };
  const tile = async (f, c, k) => (c.size(k) ? inflate(await bytes(f, c.at(k), c.size(k))) : null);
  const at = (lat, lon) => {
    const s = Math.floor(lat / DEG) * DEG, w = Math.floor(lon / DEG) * DEG;
    return [name(s, w), (s + DEG - lat) / DEG, (lon - w) / DEG];
  };
  // First which files (a side is no longer than one of theirs), then which tiles of them, then each spot out of those.
  for (const lat of lats) for (const lon of [lons[0], lons.at(-1)]) { const [f] = at(lat, lon); if (!files.has(f)) files.set(f, open(f)); }
  for (const [f, p] of files) files.set(f, await p);
  const spot = (lat, lon) => {
    const [f, y, x] = at(lat, lon), c = files.get(f);
    if (!c) return null;
    const i = Math.min(c.w - 1, Math.floor(x * c.w)), j = Math.min(c.w - 1, Math.floor(y * c.w)), k = Math.floor(j / c.tile) * Math.ceil(c.w / c.tile) + Math.floor(i / c.tile);
    return [f, c, k, (j % c.tile) * c.tile + (i % c.tile)];
  };
  const need = lats.length * lons.length;
  for (let n = 0; n < need; n++) {
    const s = spot(lats[Math.floor(n / lons.length)], lons[n % lons.length]);
    if (s && !tiles.has(s[0] + s[2])) tiles.set(s[0] + s[2], tile(...s));
  }
  for (const [k, p] of tiles) tiles.set(k, await p);
  for (let n = 0; n < need; n++) {
    const s = spot(lats[Math.floor(n / lons.length)], lons[n % lons.length]);
    out[n] = (s && tiles.get(s[0] + s[2])?.[s[3]]) || 0;
  }
  return out;
}
