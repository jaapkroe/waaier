// Roads to ride: a GPX file or one of ours, as points at equal distances.
// A route: {name, loop, step, n, lat[], lon[], ele[], total, gain}.

const R = 6371008.8;
const rad = Math.PI / 180;
const MAX_POINTS = 6000;
const MAX_GRADE = 0.2;

export function meters(aLat, aLon, bLat, bLon) {
  const x = Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLon - aLon) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

// Degrees from north, 0 to 360.
export function bearing(aLat, aLon, bLat, bLon) {
  const y = Math.sin((bLon - aLon) * rad) * Math.cos(bLat * rad);
  const x = Math.cos(aLat * rad) * Math.sin(bLat * rad) - Math.sin(aLat * rad) * Math.cos(bLat * rad) * Math.cos((bLon - aLon) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

// The shortest turn from a to b, −180 to 180.
export const turn = (a, b) => ((b - a + 540) % 360) - 180;

// The points of a GPX file: its tracks, or its routes when it has none.
export function parseGpx(xml) {
  const read = tag => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${tag}>)`, 'g'))].map(m => ({
    lat: Number(/\blat\s*=\s*["']([^"']+)/.exec(m[1])?.[1]),
    lon: Number(/\blon\s*=\s*["']([^"']+)/.exec(m[1])?.[1]),
    ele: Number(/<(?:\w+:)?ele>\s*([-\d.eE+]+)/.exec(m[2] || '')?.[1] ?? NaN),
  })).filter(p => Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180);
  const trk = read('trkpt');
  const points = trk.length > 1 ? trk : read('rtept');
  const name = (/<(?:trk|rte)>[\s\S]*?<name>([\s\S]*?)<\/name>/.exec(xml) || /<name>([\s\S]*?)<\/name>/.exec(xml))?.[1];
  return { points, name: (name || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').trim().slice(0, 60) };
}

// Builds a route of points {lat, lon, ele}. Heights are smoothed over about
// `smooth` metres: what a GPS or a height map adds in noise would be felt as
// walls. Without heights the route is flat (`flat`).
export function build(name, points, { smooth = 120, loop } = {}) {
  const pts = [];
  for (const p of points) {
    const l = pts[pts.length - 1];
    const d = l ? meters(l.lat, l.lon, p.lat, p.lon) : 0;
    if (l && d < 0.5) continue;
    pts.push({ ...p, d: l ? l.d + d : 0 });
  }
  const total = pts.length > 1 ? pts[pts.length - 1].d : 0;
  if (total < 200) return null;
  const known = pts.filter(p => Number.isFinite(p.ele));
  const flat = known.length < pts.length / 2;
  const n = Math.min(MAX_POINTS, Math.round(total / 10)) + 1;
  const step = total / (n - 1);
  const r = { name, step, n, lat: [], lon: [], ele: [], total, flat };
  for (let i = 0, k = 1, e = 1; i < n; i++) {
    const d = i * step;
    while (k < pts.length - 1 && pts[k].d < d) k++;
    const a = pts[k - 1];
    const b = pts[k];
    const x = Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d)));
    r.lat.push(a.lat + (b.lat - a.lat) * x);
    r.lon.push(a.lon + (b.lon - a.lon) * x);
    if (flat) { r.ele.push(0); continue; }
    while (e < known.length - 1 && known[e].d < d) e++;
    const p = known[Math.max(0, e - 1)];
    const q = known[e] || p;
    r.ele.push(q.d > p.d ? p.ele + (q.ele - p.ele) * Math.min(1, Math.max(0, (d - p.d) / (q.d - p.d))) : p.ele);
  }
  r.loop = loop ?? (total > 1000 && meters(r.lat[0], r.lon[0], r.lat[n - 1], r.lon[n - 1]) < 100);
  if (!flat) {
    const half = Math.max(1, Math.round(smooth / 2 / step));
    r.ele = box(box(r.ele, half, r.loop), half, r.loop);
  }
  return finish(r);
}

function box(a, half, loop) {
  const n = a.length;
  return a.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let k = -half; k <= half; k++) {
      const j = loop ? (i + k + n) % n : i + k;
      if (j < 0 || j >= n) continue;
      s += a[j];
      c++;
    }
    return s / c;
  });
}

function finish(r) {
  r.gain = 0;
  for (let i = 1; i < r.n; i++) r.gain += Math.max(0, r.ele[i] - r.ele[i - 1]);
  r.gain = Math.round(r.gain);
  return r;
}

// Where d metres of riding is on the route. A loop goes round; any other
// route is ridden back from its end.
export function place(r, d) {
  const laps = Math.floor(d / r.total);
  const x = d - laps * r.total;
  const back = !r.loop && laps % 2 === 1;
  return { x: back ? r.total - x : x, back, laps };
}

export function at(r, d) {
  const { x, back, laps } = place(r, Math.max(0, d));
  const i = Math.min(r.n - 2, Math.floor(x / r.step));
  const f = x / r.step - i;
  const mix = a => a[i] + (a[i + 1] - a[i]) * f;
  let grade = Math.min(MAX_GRADE, Math.max(-MAX_GRADE, (r.ele[i + 1] - r.ele[i]) / r.step));
  // The heading over some 20 m, so it does not jump from point to point.
  const j = Math.min(r.n - 1, i + Math.max(1, Math.round(20 / r.step)));
  let dir = bearing(r.lat[i], r.lon[i], r.lat[j], r.lon[j]);
  if (back) { grade = -grade; dir = (dir + 180) % 360; }
  return { lat: mix(r.lat), lon: mix(r.lon), ele: mix(r.ele), grade, dir, laps, x, back };
}

// For the wire and the phone's memory: differences as whole numbers.
export function pack(r) {
  const diff = (a, k) => { let p = 0; return a.map(v => { const q = Math.round(v * k); const o = q - p; p = q; return o; }); };
  return { name: r.name, loop: r.loop, step: r.step, flat: r.flat, src: r.src, lat: diff(r.lat, 1e5), lon: diff(r.lon, 1e5), ele: diff(r.ele, 10) };
}

export function unpack(p) {
  const ok = a => Array.isArray(a) && a.length > 1 && a.length <= MAX_POINTS + 1 && a.every(Number.isFinite);
  if (!p || !ok(p.lat) || !ok(p.lon) || !ok(p.ele) || p.lat.length !== p.lon.length || p.lat.length !== p.ele.length || !(p.step > 0.5 && p.step < 500)) return null;
  const sum = (a, k) => { let s = 0; return a.map(v => (s += v) / k); };
  const n = p.lat.length;
  const r = { name: String(p.name || '').slice(0, 60), loop: !!p.loop, flat: !!p.flat, src: p.src, step: p.step, n, lat: sum(p.lat, 1e5), lon: sum(p.lon, 1e5), ele: sum(p.ele, 10), total: p.step * (n - 1) };
  // The rounded heights step by 0.1 m: smooth that away again.
  if (!r.flat) r.ele = box(r.ele, Math.max(1, Math.round(15 / r.step)), r.loop);
  return finish(r);
}

// The open road without a map: flat, straight on, as long as you like.
export const OPEN = { id: 'open', name: '', loop: true, flat: true, step: 1000, n: 2, lat: null, total: 1000, gain: 0, ele: [0, 0] };
export const open = () => ({ lat: null, lon: null, ele: 0, grade: 0, dir: 0, laps: 0, x: 0, back: false });
export const spot = (r, d) => (r?.lat ? at(r, d) : open());
