// The app icon for iOS from web/icon.svg (docs/ios.md): 1024 px, square
// (iOS rounds the corners itself), without an alpha channel, which App
// Store Connect refuses. Run once after a change of the icon:
//   node scripts/ios-icon.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { deflateSync, inflateSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const svg = readFileSync(new URL('../web/icon.svg', import.meta.url), 'utf8').replace(/ rx="[^"]*"/, '');
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(`<style>html,body{margin:0;background:#0b7a4b}svg{display:block;width:1024px;height:1024px}</style>${svg}`);
const png = await page.screenshot({ type: 'png' });
await b.close();

// The PNG again as 8-bit RGB: chunks read, the alpha dropped, written anew.
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = buf => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
let at = 8, head, idat = [];
while (at < png.length) {
  const len = png.readUInt32BE(at), type = png.toString('latin1', at + 4, at + 8), data = png.subarray(at + 8, at + 8 + len);
  if (type === 'IHDR') head = data;
  if (type === 'IDAT') idat.push(data);
  at += 12 + len;
}
const [w, h, depth, color] = [head.readUInt32BE(0), head.readUInt32BE(4), head[8], head[9]];
if (depth !== 8 || (color !== 6 && color !== 2)) throw new Error(`unexpected PNG: depth ${depth}, colour type ${color}`);
const n = color === 6 ? 4 : 3;
const raw = inflateSync(Buffer.concat(idat));
const rgb = Buffer.alloc(h * (1 + w * 3));
const prev = Buffer.alloc(w * n), cur = Buffer.alloc(w * n);
const paeth = (a, b2, c) => { const p = a + b2 - c, pa = Math.abs(p - a), pb = Math.abs(p - b2), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b2 : c; };
for (let y = 0; y < h; y++) {
  const row = raw.subarray(y * (1 + w * n), (y + 1) * (1 + w * n)), f = row[0];
  for (let i = 0; i < w * n; i++) {
    const x = row[1 + i], a = i >= n ? cur[i - n] : 0, up = prev[i], c = i >= n ? prev[i - n] : 0;
    cur[i] = (x + [0, a, up, (a + up) >> 1, paeth(a, up, c)][f]) & 0xff;
  }
  const o = y * (1 + w * 3);
  for (let px = 0; px < w; px++) for (let k = 0; k < 3; k++) rgb[o + 1 + px * 3 + k] = cur[px * n + k];
  cur.copy(prev);
}
const ihdr = Buffer.from(head);
ihdr[9] = 2;
const out = Buffer.concat([png.subarray(0, 8), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rgb, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
writeFileSync(new URL('../ios/Waaier/Assets.xcassets/AppIcon.appiconset/icon.png', import.meta.url), out);
console.log(`icon.png: ${w}×${h}, RGB, ${out.length} bytes`);
