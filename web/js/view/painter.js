// The painter: a small network that paints the 3D world's picture as a
// photo, on the GPU of the device (docs/painter.md). WebGPU with shaders of
// our own: the app's policy allows no WebAssembly, which the usual runtimes
// need, and this is all it takes. No DOM.
//
// It is a U-Net: in at half the picture's size, down to a sixteenth and up
// again, each way added to what was there on the way down. All its layers
// are convolutions, whose channels lie four to a vec4; a layer's weights are
// 4 × 4 matrices, from four channels to four. painter/net.py has the same
// layers, to train them; `parity` in test/ui/painter.mjs compares the two.

// What goes into it, in this order. Of each of 2 × 2 pixels: the 3D picture
// (3), how far (1), how level the face is (1), and how much of it is a road or
// its lines (1), leaves (1) and a rider (1), grain that sticks to the world,
// fine and coarse (2), how much light the shadow there leaves (1), the last
// painted picture moved along by the camera (3), and where that has something
// to say (1): first the four of the one, then the four of the next. And of the
// four together: what it learned of their kind of land (4), and what it wrote
// down for itself at the last picture, moved along too (8). Out come red,
// green, blue and how much of the last picture stays, each of 2 × 2 pixels,
// and what it writes down.
const SEES = 15, LAND = 4, MEMORY = 8;
export const IN = SEES * 4 + LAND + MEMORY, OUT = 16 + MEMORY;
// Its sizes: the channels at half the picture's size. All multiples of 4.
export const SIZES = { small: 16, middle: 32, large: 48 };
const DEPTH = 2; // blocks of two convolutions at each size

// The layers of a network w wide, in the order they run, which is also that
// of their weights: {op, from, to, add, level, in, out, relu}. from, to and
// add name pictures of channels; level: the size of the one made, 1 half the
// picture, 2 a quarter. op: conv (3 × 3), down (the same, every other pixel)
// or up (1 × 1, each pixel made four alike: told apart, they would draw a grid
// that stays on the screen, where the texture is to stick to the world).
export function layers(w) {
  const c = [w, 2 * w, 4 * w, 6 * w], out = [];
  let at = 'in', n = 0;
  const put = (op, level, from, to, more = {}) => {
    const name = `v${n++}`;
    out.push({ op, from: at, to: name, level, in: from, out: to, add: null, relu: false, ...more });
    at = name;
  };
  const blocks = l => {
    for (let k = 0; k < DEPTH; k++) { const was = at; put('conv', l + 1, c[l], c[l], { relu: true }); put('conv', l + 1, c[l], c[l], { add: was }); }
  };
  const skips = [];
  put('conv', 1, IN, c[0]);
  for (let l = 0; l < 4; l++) {
    blocks(l);
    if (l < 3) { skips.push(at); put('down', l + 2, c[l], c[l + 1]); }
  }
  for (let l = 2; l >= 0; l--) { put('up', l + 1, c[l + 1], c[l], { add: skips[l] }); blocks(l); }
  put('conv', 1, c[0], OUT);
  return out;
}

// How many weights a layer has: its matrices, 16 each, and its biases.
const kernel = q => (q.op === 'up' ? 1 : 9);
export const weightsOf = q => kernel(q) * q.in * q.out;
export const biasesOf = q => q.out;
export const count = w => layers(w).reduce((n, q) => n + weightsOf(q) + biasesOf(q), 0);

// How many times four channels one call of a shader makes: more of them share
// what it reads of the picture it comes from.
const share = q => [4, 3, 2, 1].find(n => (q.out / 4) % n === 0);

// The shader of a layer. W, H: the size of what it makes.
function code(q, W, H, half) {
  const f = half ? 'f16' : 'f32', GI = q.in / 4, GO = q.out / 4, up = q.op === 'up', s = q.op === 'down' ? 2 : 1;
  const IW = up ? W / 2 : W * s, IH = up ? H / 2 : H * s, N = kernel(q), P = share(q);
  const all = make => Array.from({ length: P }, (_, i) => make(i)).join('\n');
  // At the edge the last pixel goes on, as `replicate` in net.py.
  const at = [-1, 0, 1].map(k => `  let y${k + 1} = clamp(y * ${s} + ${k}, 0, ${IH - 1}) * ${IW * GI};
  let x${k + 1} = clamp(x * ${s} + ${k}, 0, ${IW - 1}) * ${GI};`).join('\n');
  const reads = up ? '    let a0 = A[p + g];' : Array.from({ length: 9 }, (_, n) => `    let a${n} = A[y${Math.floor(n / 3)} + x${n % 3} + g];`).join('\n');
  const sum = i => Array.from({ length: N }, (_, n) => `K[k + ${i * GI * N + n}] * a${n}`).join(' + ');
  return `${half ? 'enable f16;' : ''}
alias v4 = vec4<${f}>;
@group(0) @binding(0) var<storage, read> A: array<v4>;
@group(0) @binding(1) var<storage, read> K: array<mat4x4<${f}>>;
@group(0) @binding(2) var<storage, read> B: array<v4>;
@group(0) @binding(3) var<storage, read_write> O: array<v4>;
${q.add ? '@group(0) @binding(4) var<storage, read> S: array<v4>;' : ''}
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = i32(id.x); let y = i32(id.y); let o = i32(id.z) * ${P};
  if (x >= ${W} || y >= ${H}) { return; }
${up ? `  let p = (y / 2 * ${IW} + x / 2) * ${GI};` : at}
  var k = o * ${GI * N};
${all(i => `  var r${i} = B[o + ${i}];`)}
  for (var g = 0; g < ${GI}; g++) {
${reads}
${all(i => `    r${i} += ${sum(i)};`)}
    k += ${N};
  }
  let n = (y * ${W} + x) * ${GO} + o;
${all(i => `  O[n + ${i}] = ${q.relu ? `max(r${i}, v4())` : q.add ? `r${i} + S[n + ${i}]` : `r${i}`};`)}
}`;
}

export class Painter {
  // The GPU for it, or null where there is none: {device, half, name}. half:
  // it reckons in 16 bits, half the memory and up to twice as fast.
  static async gpu() {
    const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!a || a.info?.isFallbackAdapter) return null;
    const half = a.features.has('shader-f16');
    const device = await a.requestDevice({ requiredFeatures: half ? ['shader-f16'] : [] });
    const i = a.info || {};
    return { device, half, name: [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' ') };
  }

  // W × H: the picture, multiples of 16. weights: Float32Array of count(w), in
  // the order of `layers`, each its matrices [out][in][pixel] and its biases.
  constructor({ device, half }, w, W, H, weights) {
    if (W % 16 || H % 16) throw new Error(`painter: ${W} x ${H}`);
    if (weights.length !== count(w)) throw new Error(`painter: ${weights.length} weights, not ${count(w)}`);
    Object.assign(this, { device, half, W, H, bytes: 0 });
    const list = layers(w), size = half ? 2 : 4, { STORAGE, COPY_SRC, COPY_DST } = GPUBufferUsage;
    const make = bytes => { this.bytes += bytes; return device.createBuffer({ size: bytes, usage: STORAGE | COPY_SRC | COPY_DST }); };
    const load = data => { const b = make(data.length * size); device.queue.writeBuffer(b, 0, half ? halves(data) : data); return b; };
    // A picture of channels is let go after the last layer that reads it, for another of its size or smaller.
    const last = {}, free = [], held = {};
    list.forEach((q, i) => { last[q.from] = i; if (q.add) last[q.add] = i; });
    const take = bytes => { const k = free.findIndex(b => b.size >= bytes); return k < 0 ? make(bytes) : free.splice(k, 1)[0]; };
    this.input = held.in = make((W / 2) * (H / 2) * IN * size);
    let n = 0;
    this.steps = list.map((q, i) => {
      const w1 = W >> q.level, h1 = H >> q.level;
      const pipe = device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ code: code(q, w1, h1, half) }), entryPoint: 'main' } });
      const K = load(matrices(q, weights.subarray(n, n += weightsOf(q)))), B = load(weights.subarray(n, n += biasesOf(q)));
      const O = (held[q.to] = take(w1 * h1 * q.out * size));
      const buffers = [held[q.from], K, B, O, ...(q.add ? [held[q.add]] : [])];
      for (const k of [q.from, q.add]) if (k && k !== 'in' && last[k] === i) free.push(held[k]);
      return { pipe, buffers, groups: [Math.ceil(w1 / 8), Math.ceil(h1 / 8), q.out / 4 / share(q)] };
    });
    this.output = held[list.at(-1).to]; // [y][x][channel], before the sigmoid
  }

  // Once its shaders are ready.
  async ready() {
    for (const s of this.steps) {
      s.pipe = await s.pipe;
      s.bind = this.device.createBindGroup({ layout: s.pipe.getBindGroupLayout(0), entries: s.buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) });
    }
    return this;
  }

  // All its layers, from `input` to `output`, into the commands of e.
  run(e) {
    const p = e.beginComputePass();
    for (const s of this.steps) { p.setPipeline(s.pipe); p.setBindGroup(0, s.bind); p.dispatchWorkgroups(...s.groups); }
    p.end();
  }

  close() { for (const b of new Set(this.steps.flatMap(s => s.buffers))) b.destroy(); }
}

// A layer's weights [out][in][pixel] as the shader reads them: for each four
// out and four in, for each pixel, a matrix, column by column (a column is
// one channel in).
function matrices(q, w) {
  const out = new Float32Array(w.length), GI = q.in / 4, GO = q.out / 4, N = kernel(q);
  let n = 0;
  for (let o = 0; o < GO; o++) for (let g = 0; g < GI; g++) for (let k = 0; k < N; k++) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out[n++] = w[((o * 4 + j) * q.in + g * 4 + i) * N + k];
  }
  return out;
}

// Numbers in 16 bits (IEEE half), as the GPU reads them.
export function halves(data) {
  if (typeof Float16Array === 'function') return new Uint16Array(Float16Array.from(data).buffer);
  const out = new Uint16Array(data.length), f = new Float32Array(1), u = new Uint32Array(f.buffer);
  for (let i = 0; i < data.length; i++) {
    f[0] = data[i];
    const s = (u[0] >>> 16) & 0x8000, e = ((u[0] >>> 23) & 255) - 112, m = u[0] & 0x7fffff;
    if (e >= 31) out[i] = s | 0x7c00;
    else if (e > 0) out[i] = s | ((e << 10) + ((m + 0x1000) >>> 13));
    else out[i] = e < -10 ? s : s | (((m | 0x800000) + (1 << (13 - e))) >>> (14 - e));
  }
  return out;
}

// Numbers in 16 bits back to 32.
export function fromHalves(u) {
  if (typeof Float16Array === 'function') return Float32Array.from(new Float16Array(u.buffer, u.byteOffset, u.length));
  return Float32Array.from(u, v => {
    const e = (v >> 10) & 31, m = v & 1023, s = v >> 15 ? -1 : 1;
    return e === 31 ? (m ? NaN : s * Infinity) : s * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24);
  });
}
