// PNG images to their pixels, without a canvas: in a worker and in Node,
// with the browser's own inflate (DecompressionStream). For the heights of
// the ground, Terrarium tiles (bake.js). 8 bits a sample, not interlaced:
// grey, grey and alpha, RGB, RGBA, or a palette (then RGB, or RGBA where
// the palette has a transparency). Prototype (docs/world3d.md).

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

// bytes: the file. Returns a Promise of { width, height, channels, data },
// data the samples row by row.
export async function png(bytes) {
  if (SIGNATURE.some((b, i) => bytes[i] !== b)) fail('not a PNG');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), idat = [];
  let head = null, palette = null, alpha = null;
  for (let p = 8; p + 8 <= bytes.length;) {
    const len = dv.getUint32(p), type = String.fromCharCode(...bytes.subarray(p + 4, p + 8)), body = bytes.subarray(p + 8, p + 8 + len);
    if (body.length !== len) fail('cut off');
    if (type === 'IHDR') head = { width: dv.getUint32(p + 8), height: dv.getUint32(p + 12), depth: body[8], colour: body[9], interlace: body[12] };
    else if (type === 'PLTE') palette = body;
    else if (type === 'tRNS') alpha = body;
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (!head) fail('no header');
  const { width, height, depth, colour, interlace } = head, channels = CHANNELS[colour];
  if (depth !== 8 || !channels || interlace) fail(`${depth} bits, colour type ${colour}, interlace ${interlace} are not read`);
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const stride = width * channels;
  if (raw.length < height * (stride + 1)) fail('too few pixels');
  const data = new Uint8Array(height * stride);
  unfilter(raw, data, width, height, channels);
  if (colour !== 3) return { width, height, channels, data };
  if (!palette) fail('no palette');
  const n = alpha ? 4 : 3, out = new Uint8Array(width * height * n);
  for (let k = 0; k < data.length; k++) {
    const c = data[k];
    out[k * n] = palette[c * 3];
    out[k * n + 1] = palette[c * 3 + 1];
    out[k * n + 2] = palette[c * 3 + 2];
    if (alpha) out[k * n + 3] = c < alpha.length ? alpha[c] : 255;
  }
  return { width, height, channels: n, data: out };
}

// Each row has its filter's byte first: none, sub, up, average, Paeth.
function unfilter(raw, out, width, height, bpp) {
  const stride = width * bpp;
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, at = y * stride, up = at - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[at + x - bpp] : 0, b = y ? out[up + x] : 0, c = x >= bpp && y ? out[up + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (f) fail(`filter ${f}`);
      out[at + x] = v;
    }
  }
}

function fail(why) { throw new Error(`png: ${why}`); }
