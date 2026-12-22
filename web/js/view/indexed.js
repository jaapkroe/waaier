// A model's corners, each once: {data, idx}. corners: Float32Array, `size`
// numbers a corner, three corners a triangle. A corner that comes again (most
// do, some six times) is kept once and drawn by its number, so the GPU reads
// and works it out about once.
export function indexed(corners, size) {
  const data = corners.map(v => v + 0); // -0 as 0
  const n = data.length / size, bits = new Uint32Array(data.buffer), idx = new Uint32Array(n);
  let room = 1;
  while (room < n * 2) room *= 2;
  const slots = new Int32Array(room).fill(-1), out = new Float32Array(data.length), seen = new Uint32Array(out.buffer);
  let m = 0;
  for (let i = 0; i < n; i++) {
    let h = 2166136261;
    for (let k = 0; k < size; k++) h = Math.imul(h ^ bits[i * size + k], 16777619);
    for (let s = (h ^ (h >>> 15)) & (room - 1); ; s = (s + 1) & (room - 1)) {
      if (slots[s] < 0) { slots[s] = m; out.set(data.subarray(i * size, (i + 1) * size), m * size); idx[i] = m++; break; }
      let k = 0;
      while (k < size && seen[slots[s] * size + k] === bits[i * size + k]) k++;
      if (k === size) { idx[i] = slots[s]; break; }
    }
  }
  return { data: out.slice(0, m * size), idx: m < 65536 ? Uint16Array.from(idx) : idx };
}
