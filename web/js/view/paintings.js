// What the paintings of the 3D world show (paint.js paints them on the GPU;
// docs/world3d.md, "Pictures"): of each material of the ground and the roads
// (engine/scenery.js's MATERIALS), of the houses' walls and roofs
// (engine/things.js's FRONTS), of the riders' skin, hair and tyres
// (body3d.js's KIT), and of the trees' barks (SHEETS), by name. Each repeats
// over its own width.
//
// glsl: `vec4 paint(vec2 u)`, of a place u (0..1, on a wall u.y downward) its
// colour and how high it is (0..1); it has P, its plain colour, S, how many m
// it is to a side, and paint.js's NOISE. relief: how much higher its highest
// is than its lowest, m, a little more than real so that the light shows it.
// The mean of its colours is brought to the plain colour, so only how they
// differ counts; show: how much of that it shows, 1 where not said. own: its
// colour where that is not its plain one, as light (a wood's floor is not of
// its crowns' green).
// step: over which parts of its width it is the same bond, its photo too, so that it can be shifted by so many of them.
// worn: laid over a paint of any colour. It gives then: how light, 1 as the
// paint; how much it is a joint's mortar, not the paint; how much its own hue
// goes to red (1) or to grey (0) from the paint's (0.5); how high.
// photo: the server may have a photo of it, web/photos/KIND/NAME.webp (generate/scans.py),
// which takes the painting's place as it comes: painted by paint.js's PHOTO, with what of the above is otherwise for it.
// joint: how high its pale mortar lies at most, of a wall that has some.

const EARTH = 'vec3(0.30, 0.235, 0.17)', STRAW = 'vec3(0.74, 0.66, 0.42)';

export const GROUNDS = {
  // A lawn: short blades every way over dark earth, tufts of them, some dry.
  grass: { relief: 0.016, glsl: `
vec4 paint(vec2 u) { return vec4(mix(${EARTH}, P * vec3(0.34, 0.42, 0.28), 0.7) * (1.0 + 0.4 * fbm(u, 24, 1)), 0.05); }`,
  strew: [{ n: 7500, lie: `
    float tuft = fbm(at, 8, 1) + 0.6 * fbm(at, 16, 6);
    return vec4(0.075 * (0.55 + 0.6 * r.x) * (1.0 + 0.45 * tuft), 0.0068 * (0.7 + 0.6 * r.y), 6.2832 * r.z, 0.5 * (q.x - 0.5));`, look: `
    float tuft = fbm(u, 8, 1) + 0.6 * fbm(u, 16, 6), dry = fbm(u, 4, 5);
    vec3 c = P * mix(0.7, 1.08, k) * (0.88 + 0.24 * r.x) * mix(0.5, 1.05, smoothstep(0.0, 0.8, z)) * (1.0 + 0.2 * tuft);
    c *= mix(vec3(1.0), q.y < 0.25 ? vec3(0.86, 0.95, 0.84) : vec3(1.08, 1.02, 0.82), step(0.6, q.y) + step(q.y, 0.25));
    if (q.z > 0.95 - 0.12 * dry) c = ${STRAW} * mix(0.6, 1.05, k);
    return vec4(c * (1.0 - 0.2 * x * x), 0.12 + 0.5 * z + 0.2 * k + 0.2 * tuft);` }] },
  // An unmown meadow: longer blades that lie over each other in swathes, clover, small flowers.
  meadow: { relief: 0.03, glsl: `
vec4 paint(vec2 u) { return vec4(mix(${EARTH}, P * vec3(0.28, 0.38, 0.22), 0.8) * (1.0 + 0.4 * fbm(u, 24, 1)), 0.03); }`,
  strew: [{ n: 700, leaf: 1, lie: 'return vec4(0.05 * (0.7 + 0.6 * r.x), 0.026, 6.2832 * r.z, 0.0);', look: `
    return vec4(P * vec3(0.52, 0.72, 0.5) * (0.8 + 0.4 * r.y) * (1.0 - 0.3 * step(abs(x), 0.1)), 0.15);` }, { n: 6000, far: 0.2, lie: `
    float way = 1.2 + 2.6 * fbm(at, 4, 3) + 2.4 * (r.z - 0.5);
    return vec4(0.16 * (0.5 + 0.7 * r.x), 0.0075 * (0.6 + 0.7 * r.y), way + (q.z < 0.3 ? 2.4 : 0.0), 0.7 * (q.x - 0.5));`, look: `
    float swathe = fbm(u, 4, 7) + 0.5 * fbm(u, 12, 8);
    vec3 c = P * mix(0.66, 1.1, k) * (0.86 + 0.28 * r.x) * mix(0.45, 1.06, smoothstep(0.0, 0.85, z)) * (1.0 + 0.2 * swathe);
    c *= mix(vec3(1.0), q.y < 0.3 ? vec3(0.84, 0.94, 0.8) : vec3(1.1, 1.0, 0.76), step(0.62, q.y) + step(q.y, 0.3));
    if (q.z > 0.88) c = ${STRAW} * mix(0.62, 1.1, k) * (0.9 + 0.2 * r.y);
    return vec4(c * (1.0 - 0.2 * x * x), 0.1 + 0.5 * z + 0.2 * k + 0.2 * swathe);` }, { n: 60, leaf: 1, lie: `
    return vec4(0.02 + 0.012 * r.x, 0.022, 6.2832 * r.z, 0.0);`, look: `
    vec3 c = r.x < 0.35 ? vec3(0.95, 0.94, 0.88) : r.x < 0.72 ? vec3(0.96, 0.80, 0.16) : vec3(0.72, 0.42, 0.68);
    return vec4(c * (0.8 + 0.25 * k), 0.9);` }] },
  // Tilled land: rows of a young crop or of stubble, furrows of earth between.
  field: { relief: 0.09, glsl: `
vec4 paint(vec2 u) {
  float row = u.x * 16.0 + 0.4 * fbm(u, 4, 3), ridge = smoothstep(1.0, 0.2, abs(fract(row) - 0.5) * 2.0);
  vec4 clod = cells(u, ivec2(110), 21, 1.0), big = cells(u, ivec2(40), 23, 1.0);
  float lump = 0.6 * smoothstep(0.6, 0.0, clod.x) + 0.4 * smoothstep(0.7, 0.1, big.x), n = fbm(u, 4, 7);
  return vec4(mix(${EARTH} * 1.6, P, 0.3) * (0.55 + 0.4 * lump) * (0.9 + 0.2 * clod.z) * (0.8 + 0.3 * ridge) * (1.0 + 0.2 * n), 0.3 * ridge + 0.18 * lump);
}`, strew: [{ n: 12000, far: 0.2, lie: `
    // Sown in rows, thinner where the ground is poor.
    float row = at.x * 16.0 + 0.4 * fbm(at, 4, 3), off = abs(fract(row) - 0.5) * 2.0;
    bool grown = off < 0.35 + 0.75 * r.x * r.x && fbm(at, 4, 7) + 1.1 * fbm(at, 20, 8) > -0.75 + 0.5 * off;
    return grown ? vec4(0.19 * (0.6 + 0.6 * r.y), 0.034 * (0.6 + 0.6 * q.x), 6.2832 * r.z, 0.5 * (q.y - 0.5)) : vec4(0.0);`, look: `
    vec3 c = P * mix(0.78, 1.06, k) * (0.9 + 0.2 * r.x) * mix(0.7, 1.05, z) * (1.0 + 0.2 * fbm(u, 4, 7));
    return vec4(c * mix(vec3(1.0), vec3(1.1, 1.0, 0.8), step(0.7, q.z)) * (1.0 - 0.2 * x * x), 0.35 + 0.35 * z + 0.2 * k);` }] },
  // A wood's floor: fallen leaves over dark earth, twigs, moss.
  forest: { photo: { relief: 0.05 }, relief: 0.05, own: '#6a5a42', glsl: `
vec4 paint(vec2 u) {
  return vec4(vec3(0.2, 0.155, 0.11) * (1.0 + 0.6 * grit(u, 60, 17) + 0.4 * fbm(u, 8, 3)), 0.08 + 0.1 * fbm(u, 30, 5));
}`, strew: [{ n: 3800, leaf: 1, lie: 'return vec4(0.085 * (0.6 + 0.7 * r.x), 0.042 * (0.7 + 0.5 * r.y), 6.2832 * r.z, 0.35 * (q.x - 0.5));', look: `
    vec3 c = mix(vec3(0.40, 0.27, 0.155), vec3(0.62, 0.45, 0.26), q.y);
    c = q.z < 0.3 ? vec3(0.33, 0.24, 0.18) * (0.8 + 0.5 * q.y) : q.z > 0.9 ? vec3(0.66, 0.50, 0.30) : c;
    float vein = smoothstep(0.35, 0.5, abs(fract((k * 1.0 - 0.35 * abs(x)) * 7.0) - 0.5));
    c *= (0.86 + 0.22 * x) * (1.0 - 0.3 * smoothstep(0.14, 0.02, abs(x))) * (1.0 - 0.14 * vein) * mix(0.4, 1.08, smoothstep(0.0, 0.8, z)) * (1.0 + 0.25 * fbm(u, 4, 9));
    return vec4(c, 0.12 + 0.6 * z + 0.12 * k + 0.08 * x);` },
  { n: 70, far: 0.5, lie: 'return vec4(0.35 * (0.4 + r.x), 0.009 * (0.6 + r.y), 6.2832 * r.z, 0.3 * (q.x - 0.5));', look: `
    return vec4(vec3(0.27, 0.215, 0.17) * (1.25 - 0.6 * x * x) * (0.8 + 0.4 * r.y), 0.95 - 0.3 * x * x);` }, { n: 2600, lie: `
    // Moss, in cushions.
    float m = fbm(at, 4, 21) + 0.5 * fbm(at, 12, 22);
    return m > 0.3 ? vec4(0.03 * (0.5 + r.x), 0.008, 6.2832 * r.z, 0.0) : vec4(0.0);`, look: `
    return vec4(vec3(0.31, 0.38, 0.145) * mix(0.6, 1.35, k) * (0.75 + 0.5 * r.x) * mix(0.6, 1.1, z), 0.55 + 0.3 * z);` }] },
  // Heather: round low clumps of twigs with a haze of small flowers, dry grass and peat between.
  heath: { relief: 0.16, glsl: `
vec4 paint(vec2 u) { return vec4(mix(vec3(0.24, 0.19, 0.14), P * 0.6, 0.35) * (1.0 + 0.5 * grit(u, 40, 1)), 0.04 + 0.06 * fbm(u, 20, 2)); }`,
  strew: [{ n: 8000, far: 0.17, lie: 'return vec4(0.13 * (0.5 + 0.8 * r.x), 0.011, 6.2832 * r.z, 0.6 * (q.x - 0.5));', look: `
    float dome = smoothstep(-0.5, 0.45, fbm(u, 8, 3) + 0.35 * fbm(u, 20, 4));
    vec3 c = mix(P * vec3(1.25, 1.12, 0.72), P * vec3(0.82, 0.96, 0.7), dome) * mix(0.55, 1.15, k) * (0.8 + 0.4 * r.y) * mix(0.35, 1.1, z) * (0.7 + 0.45 * dome);
    return vec4(c * (1.0 - 0.2 * x * x), 0.05 + 0.5 * dome + 0.25 * z + 0.1 * k);` }, { n: 7000, leaf: 1, lie: `
    float dome = fbm(at, 8, 3) + 0.35 * fbm(at, 20, 4), out_ = fbm(at, 4, 5);
    return dome > 0.02 + 0.3 * q.y - 0.5 * out_ ? vec4(0.026 * (0.6 + 0.8 * r.x), 0.02, 6.2832 * r.z, 0.0) : vec4(0.0);`, look: `
    float dome = smoothstep(-0.5, 0.45, fbm(u, 8, 3) + 0.35 * fbm(u, 20, 4));
    return vec4(P * mix(vec3(0.95, 0.78, 0.96), vec3(1.2, 0.95, 1.18), r.y) * mix(0.55, 1.12, z) * (0.8 + 0.3 * k), 0.12 + 0.55 * dome + 0.3 * z);` }] },
  // Dry sand: ripples of the wind, that fork and fade, grains and a few shells.
  sand: { relief: 0.028, glsl: `
vec4 paint(vec2 u) {
  float n = fbm(u, 3, 1), fade = smoothstep(-0.55, 0.35, fbm(u, 4, 8));
  float x = u.y * 15.0 + 1.5 * n + 0.45 * fbm(u, 9, 5), r = 0.5 + 0.5 * sin(6.2831853 * x), ripple = r * (0.75 + 0.25 * r) * fade;
  float grain = grit(u, 220, 21) + 0.6 * grit(u, 128, 22);
  vec4 s = cells(u, ivec2(26), 31, 1.0);
  vec3 c = P * (0.9 + 0.13 * ripple + 0.07 * grain + 0.08 * n);
  c = mix(c, vec3(0.93, 0.9, 0.84), smoothstep(0.09, 0.05, s.x) * step(0.88, s.z));
  c = mix(c, P * 0.62, smoothstep(0.08, 0.04, s.x) * step(s.z, 0.1));
  return vec4(c, clamp(0.3 + 0.45 * ripple + 0.05 * grain + 0.14 * n, 0.0, 1.0));
}` },
  // Bare rock: beds one over the other, their edges broken into blocks, cracks, lichen.
  rock: { photo: { relief: 0.25 }, relief: 0.4, glsl: `
// A broken face: each piece flat, tilted its own way.
float face(vec2 u, ivec2 per, int s, out float crack) {
  vec4 c = cells(u, per, s, 1.0);
  crack = smoothstep(0.07, 0.0, c.y);
  return c.z + dot(from, vec2(c.w - 0.5, fract(c.w * 7.7) - 0.5)) * 1.7;
}
vec4 paint(vec2 u) {
  vec2 w = u + vec2(0.05, 0.035) * vec2(fbm(u, 4, 1), fbm(u, 4, 2)) + 0.012 * vec2(fbm(u, 16, 3), fbm(u, 16, 4));
  float bed = w.y * 6.0 + 0.5 * fbm(u, ivec2(4, 4), 6), in_ = fract(bed);
  vec3 own = rnd(ivec2(0, int(floor(bed))), ivec2(1, 6), 5);
  float k0, k1, k2, big = face(w, ivec2(4, 7), 11, k0), mid = face(w, ivec2(9, 15), 13, k1), small = face(w, ivec2(24, 34), 17, k2);
  float ledge = smoothstep(0.0, 0.1 + 0.25 * own.y, in_) * (1.0 - 0.75 * smoothstep(0.55, 1.0, in_)), n = fbm(u, 8, 21), fine = grit(u, 60, 27);
  float broken = smoothstep(-0.2, 0.3, fbm(u, 4, 31));
  float high = 0.1 + 0.2 * own.x + 0.24 * ledge * (0.5 + own.y) + 0.17 * big + 0.12 * mid + 0.05 * small * broken + 0.13 * n + 0.04 * fine - 0.13 * k0 * broken - 0.05 * k1;
  vec3 c = P * (0.8 + 0.2 * own.x + 0.12 * big + 0.1 * mid + 0.16 * n + 0.12 * fine);
  c *= mix(vec3(1.0), vec3(1.1, 0.99, 0.84), smoothstep(-0.05, 0.5, fbm(u, 4, 41)) * 0.6) * (0.6 + 0.4 * smoothstep(0.0, 0.16, in_));
  c *= (1.0 - 0.42 * k0 * broken) * (1.0 - 0.25 * k1 * smoothstep(-0.2, 0.4, n)) * (1.0 - 0.16 * k2 * broken);
  c *= 1.0 - 0.3 * smoothstep(0.1, 0.6, fbm(u, ivec2(16, 4), 45));
  float lichen = smoothstep(0.2, 0.45, fbm(u, 12, 51) + 0.35 * grit(u, 48, 52));
  return vec4(mix(c, P * vec3(1.14, 1.17, 1.02), 0.6 * lichen), high);
}` },
  // Old snow: soft drifts, a crust with grains that catch the light.
  snow: { relief: 0.09, glsl: `
vec4 paint(vec2 u) {
  float drift = fbm(u, ivec2(3, 5), 1), crust = fbm(u + 0.02 * drift, 14, 7), grain = grit(u, 200, 21);
  vec4 g = cells(u, ivec2(120), 31, 1.0);
  vec3 c = P * (0.95 + 0.03 * drift + 0.03 * crust + 0.015 * grain);
  c = mix(c, P * vec3(0.86, 0.92, 1.0), smoothstep(0.05, -0.5, drift) * 0.4);
  c += 0.06 * step(0.93, g.z) * smoothstep(0.4, 0.1, g.x);
  return vec4(c, clamp(0.45 + 0.36 * drift + 0.13 * crust + 0.03 * grain, 0.0, 1.0));
}` },
  // A marsh: tussocks of rushes, black mud and pools between.
  marsh: { relief: 0.2, glsl: `
vec4 paint(vec2 u) {
  float wet = smoothstep(-0.15, 0.1, -fbm(u, 4, 13) - 0.4 * fbm(u, 12, 9));
  vec3 mud = vec3(0.19, 0.17, 0.125) * (1.0 + 0.6 * fbm(u, 30, 17)), pool = vec3(0.24, 0.29, 0.30);
  return vec4(mix(mud, pool, wet), 0.12 * (1.0 - wet));
}`, strew: [{ n: 8000, far: 0.5, lie: `
    float dome = fbm(at, 8, 3) + 0.5 * fbm(at, 20, 4) + 0.5 * fbm(at, 4, 13);
    float way = 1.3 + 1.5 * fbm(at, 8, 6) + 3.4 * (r.z - 0.5);
    return dome > -0.3 + 0.35 * q.z ? vec4(0.3 * (0.45 + 0.8 * r.x) * (1.0 + 0.4 * dome), 0.016, way, 0.8 * (q.x - 0.5)) : vec4(0.0);`, look: `
    float dome = fbm(u, 8, 3) + 0.5 * fbm(u, 20, 4);
    vec3 c = P * mix(0.48, 1.2, k) * (0.78 + 0.4 * r.y) * mix(0.35, 1.12, z) * (1.0 + 0.3 * dome);
    if (q.y > 0.72) c = vec3(0.72, 0.64, 0.40) * mix(0.55, 1.05, k) * mix(0.6, 1.0, z);
    return vec4(c * (1.0 - 0.2 * x * x), 0.2 + 0.4 * z + 0.2 * k + 0.2 * dome);` }] },
  // A vineyard's soil: dry clods and pale stones.
  soil: { photo: { relief: 0.05 }, relief: 0.05, own: '#92785a', glsl: `
vec4 paint(vec2 u) {
  vec4 clod = cells(u + 0.01 * fbm(u, 20, 3), ivec2(30), 1, 1.0), small = cells(u, ivec2(84), 3, 1.0);
  vec3 a = pebble(u, 15, 7, 0.45), b = pebble(u, 37, 8, 0.6);
  float n = fbm(u, 4, 11), fine = grit(u, 90, 13), lump = smoothstep(0.62, 0.05, clod.x) * (0.4 + 0.6 * clod.z) + 0.35 * smoothstep(0.6, 0.1, small.x);
  vec3 c = vec3(0.50, 0.385, 0.27) * (0.66 + 0.42 * lump + 0.2 * n + 0.1 * fine);
  c = mix(c, vec3(0.68, 0.60, 0.48) * (0.7 + 0.4 * b.y), smoothstep(0.0, 0.3, b.x));
  c = mix(c, vec3(0.74, 0.67, 0.55) * (0.7 + 0.35 * a.y + 0.06 * fine) * (0.8 + 0.25 * a.x), smoothstep(0.0, 0.25, a.x));
  return vec4(c, 0.18 + 0.4 * lump + 0.12 * n + 0.4 * a.x + 0.15 * b.x);
}` },
  // Paving slabs of concrete, 33 cm, laid in half bond, sand and moss in the joints.
  slabs: { photo: { relief: 0.012 }, relief: 0.012, step: [6, 3], glsl: `
vec4 paint(vec2 u) {
  Brick b = bricks(u, ivec2(6), vec2(S), 0.5, 0.006, 0.008, 0.35, 1);
  float n = fbm(u, 5, 3), grit = grit(u, 230, 7) + 0.7 * grit(u, 140, 9), on = smoothstep(-0.001, 0.005, b.edge);
  vec4 pit = cells(u, ivec2(80), 21, 1.0);
  vec3 c = P * (0.92 + 0.15 * b.own.x) * mix(vec3(1.025, 1.0, 0.965), vec3(0.985, 1.0, 1.015), b.own.y);
  c *= 1.0 + 0.07 * grit + 0.1 * n - 0.16 * smoothstep(0.2, 0.05, pit.x) * step(0.75, pit.z);
  c *= mix(0.86, 1.0, smoothstep(0.0, 0.035, b.edge + 0.012 * n));
  vec3 joint = mix(vec3(0.34, 0.31, 0.26), vec3(0.30, 0.36, 0.17), smoothstep(-0.05, 0.35, fbm(u, 7, 31))) * (0.9 + 0.3 * grit);
  return vec4(mix(joint, c, on), clamp(0.15 + 0.6 * on + 0.12 * b.own.z * on + 0.05 * grit, 0.0, 1.0));
}` },
  // Asphalt: the stones of its mix, pale and dark, worn bare, in bitumen with pores.
  asphalt: { photo: { relief: 0.005 }, relief: 0.0045, show: 0.6, glsl: `
vec4 paint(vec2 u) {
  vec4 a = cells(u, ivec2(128), 1, 1.0), b = cells(u, ivec2(230), 3, 1.0);
  float n = fbm(u, 6, 5), worn = fbm(u, 11, 15);
  float s = smoothstep(0.03, 0.2, a.y) * step(0.36 - 0.3 * worn, a.w), t = smoothstep(0.04, 0.25, b.y) * step(0.3, b.w);
  vec3 bitumen = P * vec3(0.66, 0.66, 0.68) * (1.0 + 0.1 * n), c = mix(bitumen, P * mix(0.82, 1.12, b.z), t);
  vec3 stone = P * mix(0.72, 1.32, a.z) * mix(vec3(1.0), a.w > 0.8 ? vec3(1.14, 1.02, 0.86) : vec3(0.97, 1.0, 1.05), 0.75);
  if (a.z > 0.93) stone = P * 1.5;
  c = mix(c, stone, s) * (1.0 + 0.09 * n + 0.05 * worn);
  float pore = smoothstep(0.16, 0.06, a.x) * step(a.w, 0.07);
  c *= 1.0 - 0.45 * pore;
  return vec4(c, clamp(0.3 + 0.32 * s * (0.6 + 0.4 * a.z) + 0.2 * t + 0.08 * n - 0.3 * pore, 0.0, 1.0));
}` },
  // Setts of stone in rows, their heads worn round, each its own grey; earth, grit and some moss between.
  setts: { photo: { relief: 0.035 }, relief: 0.03, show: 0.8, step: [12, 8], glsl: `
vec4 paint(vec2 u) {
  vec2 w = u + 0.006 * vec2(fbm(u, 16, 3), fbm(u, 16, 4));
  Brick b = bricks(w, ivec2(12, 16), vec2(S), 0.5, 0.013, 0.026, 0.8, 1);
  float n = fbm(u, 5, 5), rough = grit(u, 40, 7), on = smoothstep(-0.003, 0.009, b.edge);
  vec2 q = b.at / vec2(S / 24.0, S / 32.0);
  q *= q;
  float head = max(0.0, 1.0 - q.x * q.x) * max(0.0, 1.0 - q.y * q.y);
  vec3 c = P * (0.8 + 0.36 * b.own.x) * mix(vec3(1.05, 1.0, 0.93), vec3(0.96, 1.0, 1.03), b.own.y);
  c *= (0.72 + 0.34 * head) * (1.0 + 0.14 * rough + 0.08 * n);
  c = mix(c, P * 1.35, smoothstep(0.32, 0.6, rough) * head * 0.35);
  float moss = smoothstep(0.05, 0.4, fbm(u, 4, 21));
  vec3 joint = mix(vec3(0.24, 0.205, 0.165), vec3(0.23, 0.27, 0.12), moss * 0.7) * (1.0 + 0.45 * grit(u, 70, 25));
  return vec4(mix(joint, c, on), clamp(0.06 + on * (0.3 + 0.38 * head + 0.2 * b.own.z) + 0.07 * rough, 0.0, 1.0));
}` },
  // Clinkers of baked brick, 20 × 10 cm, in herringbone, sand in the joints.
  clinkers: { photo: { relief: 0.01, own: '#7d5f53' }, relief: 0.012, step: [5, 5], glsl: `
vec4 paint(vec2 u) {
  // Of cells 10 cm wide: each brick two, lying or standing, four to a step of the pattern.
  vec2 x = u * 20.0;
  ivec2 i = ivec2(floor(x));
  vec2 f = fract(x);
  int k = ((i.x - i.y) % 4 + 4) % 4;
  vec2 mid; bool flat_ = k < 2;
  mid = k == 0 ? vec2(1.0, 0.5) : k == 1 ? vec2(0.0, 0.5) : k == 2 ? vec2(0.5, 0.0) : vec2(0.5, 1.0);
  ivec2 c0 = k == 1 ? i - ivec2(1, 0) : k == 2 ? i - ivec2(0, 1) : i;
  vec3 r = rnd(c0, ivec2(20), flat_ ? 1 : 2), q = rnd(c0, ivec2(20), flat_ ? 3 : 4);
  vec2 p = (f - mid) * S / 20.0 + (r.xy - 0.5) * 0.002, h = (flat_ ? vec2(0.1, 0.05) : vec2(0.05, 0.1)) - 0.0022, e = abs(p) - h + 0.005;
  float d = 0.005 - length(max(e, 0.0)) - min(max(e.x, e.y), 0.0);
  float n = fbm(u, 5, 5), rough = grit(u, 60, 7), on = smoothstep(-0.001, 0.003, d);
  vec3 c = P * (0.84 + 0.32 * r.z) * mix(vec3(1.0), q.x < 0.28 ? vec3(0.88, 0.95, 1.08) : q.x > 0.7 ? vec3(1.14, 0.97, 0.86) : vec3(1.0), 0.5);
  c *= (0.86 + 0.14 * smoothstep(0.0, 0.014, d)) * (1.0 + 0.12 * rough + 0.1 * n);
  vec3 joint = mix(vec3(0.42, 0.36, 0.28), vec3(0.27, 0.30, 0.15), smoothstep(0.1, 0.45, fbm(u, 5, 21))) * (1.0 + 0.3 * rough);
  return vec4(mix(joint, c, on), clamp(0.12 + on * (0.45 + 0.3 * smoothstep(0.0, 0.012, d) * (0.6 + 0.4 * q.y)) + 0.06 * rough, 0.0, 1.0));
}` },
  // Gravel, rolled into its dust: pale stones of all sizes.
  gravel: { photo: { relief: 0.012 }, relief: 0.022, show: 0.7, glsl: `
vec4 paint(vec2 u) {
  vec4 a = cells(u, ivec2(46), 1, 1.0), b = cells(u, ivec2(92), 3, 1.0), d = cells(u, ivec2(180), 5, 1.0);
  float n = fbm(u, 4, 7), dust = fbm(u, 30, 9);
  float s = smoothstep(0.03, 0.16, a.y) * step(0.62 - 0.25 * n, a.z), t = smoothstep(0.03, 0.2, b.y) * step(0.5 - 0.25 * n, b.z), f = smoothstep(0.05, 0.3, d.y) * step(0.4, d.z);
  vec3 c = P * (0.92 + 0.1 * n + 0.1 * dust) * vec3(1.0, 0.98, 0.94);
  c = mix(c, P * mix(0.7, 1.2, d.w), f * 0.6);
  c = mix(c * (1.0 - 0.25 * smoothstep(0.25, 0.05, b.y) * step(0.5, b.z)), P * mix(0.68, 1.3, b.w) * vec3(0.97, 1.0, 1.05), t);
  c = mix(c * (1.0 - 0.3 * smoothstep(0.2, 0.05, a.y) * step(0.62, a.z)), P * mix(0.74, 1.34, a.w) * mix(vec3(1.06, 1.0, 0.92), vec3(0.94, 1.0, 1.08), a.w), s);
  return vec4(c, clamp(0.12 + 0.55 * s * (0.7 + 0.3 * smoothstep(0.6, 0.0, a.x)) + 0.3 * t * (1.0 - s) + 0.12 * f + 0.1 * n, 0.0, 1.0));
}` },
  // A path of trodden earth: small stones, dry leaves, some grass that comes up.
  dirt: { photo: { relief: 0.01, show: 0.6 }, relief: 0.03, glsl: `
vec4 paint(vec2 u) {
  float n = fbm(u, 4, 1), fine = fbm(u, 28, 3), sand = grit(u, 170, 5);
  vec3 a = pebble(u, 23, 5, 0.8), b = pebble(u, 61, 7, 0.6);
  vec3 c = P * (0.92 + 0.24 * n + 0.16 * fine + 0.05 * sand) * mix(vec3(1.0), vec3(0.86, 0.84, 0.82), smoothstep(0.0, 0.5, fbm(u, 4, 21)));
  c = mix(c, P * mix(0.72, 1.25, b.y), smoothstep(0.0, 0.3, b.x));
  c = mix(c, P * mix(0.85, 1.25, a.y) * vec3(0.97, 1.0, 1.05) * (0.8 + 0.25 * a.x), smoothstep(0.0, 0.25, a.x));
  return vec4(c, 0.35 + 0.3 * n + 0.14 * fine + 0.3 * a.x + 0.12 * b.x);
}`, strew: [{ n: 60, leaf: 1, lie: 'return vec4(0.07 * (0.6 + 0.6 * r.x), 0.034, 6.2832 * r.z, 0.3 * (q.x - 0.5));', look: `
    return vec4(mix(vec3(0.44, 0.31, 0.19), vec3(0.64, 0.48, 0.28), r.y) * (1.0 - 0.3 * smoothstep(0.14, 0.02, abs(x))) * (0.9 + 0.15 * x), 0.6);` }] },
  // The worn edge of a road: grit and earth, grass that comes through in tufts.
  verge: { relief: 0.02, glsl: `
vec4 paint(vec2 u) {
  float n = fbm(u, 4, 1), fine = grit(u, 150, 3);
  vec3 a = pebble(u, 34, 5, 0.5), b = pebble(u, 71, 7, 0.4), c = mix(P, ${EARTH} * 2.5, 0.75) * (0.86 + 0.24 * n + 0.1 * fine);
  c = mix(c, P * mix(0.62, 1.05, b.y), smoothstep(0.0, 0.3, b.x));
  c = mix(c, P * mix(0.72, 1.08, a.y) * (0.82 + 0.2 * a.x), smoothstep(0.0, 0.25, a.x));
  return vec4(c, 0.2 + 0.15 * n + 0.3 * a.x + 0.15 * b.x);
}`, strew: [{ n: 9000, lie: `
    float green = fbm(at, 4, 9) + 0.6 * fbm(at, 12, 8);
    return green > -0.12 + 0.5 * q.z ? vec4(0.085 * (0.5 + 0.7 * r.x), 0.0065, 6.2832 * r.z, 0.7 * (q.x - 0.5)) : vec4(0.0);`, look: `
    vec3 c = (q.y > 0.7 ? ${STRAW} : vec3(0.56, 0.64, 0.38)) * mix(0.7, 1.15, k) * (0.85 + 0.3 * r.y) * mix(0.65, 1.1, z);
    return vec4(c * (1.0 - 0.2 * x * x), 0.3 + 0.45 * z + 0.2 * k);` }] },
};

export const WALLS = {
  // Brick in half bond, courses of 6.4 cm, each brick its own from its place in the kiln, pale mortar drawn back.
  brick: { photo: { relief: 0.016, joint: 0.3 }, worn: true, relief: 0.016, glsl: `
vec4 paint(vec2 u) {
  Brick b = bricks(u, ivec2(6, 22), vec2(S), 0.5, 0.011, 0.003, 0.3, 1);
  float n = fbm(u, 4, 3), rough = grit(u, 60, 5), on = smoothstep(-0.0015, 0.002, b.edge);
  float burnt = 0.7 * step(0.9, b.own.z), tone = (0.78 + 0.42 * b.own.x) * (1.0 - 0.3 * burnt) * (1.0 + 0.16 * rough + 0.1 * n);
  vec4 chip = cells(u, ivec2(60), 21, 1.0);
  tone *= 1.0 - 0.28 * smoothstep(0.22, 0.08, chip.x) * step(0.8, chip.z);
  float joint = 1.28 * (1.0 + 0.1 * rough) * mix(0.72, 1.0, smoothstep(-0.006, -0.002, b.edge));
  return vec4(mix(joint, tone, on), 1.0 - on, clamp(0.5 + 0.45 * (b.own.y - 0.5) - 0.3 * burnt, 0.0, 1.0), clamp(0.12 + 0.66 * on + 0.08 * b.own.z * on + 0.1 * rough, 0.0, 1.0));
}` },
  // Lime plaster: the trowel's soft waves, sandy grain, rain's grey streaks, hairline cracks.
  plaster: { photo: { relief: 0.006 }, worn: true, relief: 0.012, glsl: `
vec4 paint(vec2 u) {
  float wave = fbm(u, ivec2(7, 5), 1), grain = grit(u, 120, 7), run = fbm(u, ivec2(24, 2), 11), stain = fbm(u, 3, 21);
  vec4 k = cells(u + 0.05 * vec2(fbm(u, 6, 31), fbm(u, 6, 32)), ivec2(3), 33, 1.0);
  float crack = smoothstep(0.012, 0.002, k.y) * smoothstep(0.1, 0.45, fbm(u, 4, 35));
  float tone = 1.0 + 0.05 * wave + 0.055 * grain - 0.055 * smoothstep(0.0, 0.7, run) - 0.09 * smoothstep(0.05, 0.6, stain) - 0.2 * crack;
  return vec4(tone, 0.0, clamp(0.5 + 0.12 * stain, 0.0, 1.0), clamp(0.5 + 0.28 * wave + 0.12 * grain - 0.4 * crack, 0.0, 1.0));
}` },
  // Blocks of natural stone in rough courses, long and short, their faces dressed by hand.
  stone: { photo: { relief: 0.06 }, worn: true, relief: 0.045, glsl: `
vec4 paint(vec2 u) {
  // Courses of two heights, each with its own lengths of block.
  float y = u.y * 4.0, base = floor(y), f = fract(y), cut = 0.42 + 0.2 * rnd(ivec2(0, int(base)), ivec2(1, 4), 3).x;
  bool low = f > cut;
  int row = int(base) * 2 + (low ? 1 : 0), many = low ? 5 : 4;
  float y0 = low ? cut : 0.0, tall = (low ? 1.0 - cut : cut) * S / 4.0, x = u.x * float(many) + rnd(ivec2(row, 9), ivec2(8, 99), 5).x;
  int i = int(floor(x));
  float a = 0.3 * (rnd(ivec2(i, row), ivec2(many, 8), 7).x - 0.5), b = 1.0 + 0.3 * (rnd(ivec2(i + 1, row), ivec2(many, 8), 7).x - 0.5), g = fract(x);
  if (g < a) { i -= 1; b = a; a = 0.3 * (rnd(ivec2(i, row), ivec2(many, 8), 7).x - 0.5) - 1.0; }
  else if (g > b) { i += 1; a = b; b = 2.0 + 0.3 * (rnd(ivec2(i + 1, row), ivec2(many, 8), 7).x - 0.5); }
  vec3 own = rnd(ivec2(i, row), ivec2(many, 8), 11);
  float cell = S / float(many);
  vec2 e = 0.02 * vec2(fbm(u, 12, 21), fbm(u, 12, 22)), q = vec2(min(g - a, b - g) * cell, min(f - y0, y0 + tall * 4.0 / S - f) * S / 4.0) - 0.008 + 0.5 * e;
  float d = min(min(q.x, q.y), 0.03) - 0.02 * max(0.0, 1.0 - length(clamp(q / 0.03, 0.0, 1.0)));
  float on = smoothstep(0.0, 0.006, d), face = smoothstep(0.0, 0.03, d), rough = fbm(u, 14, 31), grit = grit(u, 90, 37), n = fbm(u, 3, 41);
  float tone = (0.8 + 0.36 * own.x) * (0.84 + 0.16 * face) * (1.0 + 0.17 * rough + 0.08 * grit + 0.08 * n);
  float joint = 0.8 * (1.0 + 0.16 * grit + 0.1 * n);
  float high = 0.08 + on * (0.32 + 0.24 * face + 0.14 * own.z) + 0.2 * rough * on + 0.04 * grit;
  return vec4(mix(joint, tone, on), 0.6 * (1.0 - on), clamp(0.5 + 0.4 * (own.y - 0.5), 0.0, 1.0), clamp(high, 0.0, 1.0));
}` },
  // Boards of larch, one lapped over the next: their grain, knots and dark laps.
  wood: { photo: { relief: 0.02 }, worn: true, relief: 0.024, glsl: `
vec4 paint(vec2 u) {
  float y = u.y * 9.0, f = fract(y);
  int row = int(floor(y));
  vec3 own = rnd(ivec2(0, row), ivec2(1, 9), 1);
  // Where one board ends and the next begins, somewhere along each row.
  float along = fract(u.x + own.x), butt = min(along, 1.0 - along) * S;
  vec2 g = vec2(u.x, u.y + 0.0045 * fbm(u, ivec2(3, 9), 3));
  vec4 knot = cells(vec2(u.x + own.y, u.y), ivec2(4, 9), 5, 0.7);
  float k = smoothstep(0.17, 0.05, length(vec2(knot.x))) * step(0.62, knot.z);
  float ring = fbm(g, ivec2(3, 130), 7) + 0.6 * fbm(g, ivec2(9, 260), 13), silver = fbm(u, ivec2(3, 7), 17);
  float tone = (0.82 + 0.36 * own.z) * (1.0 + 0.3 * ring + 0.14 * silver) * (1.0 - 0.5 * k);
  float lap = smoothstep(0.93, 0.985, f), under = smoothstep(0.1, 0.0, f);
  tone *= (1.0 - 0.72 * lap) * (1.0 - 0.35 * under) * (1.0 - 0.6 * smoothstep(0.004, 0.001, butt));
  return vec4(tone, 0.0, clamp(0.5 + 0.25 * (own.y - 0.5) - 0.25 * silver, 0.0, 1.0), clamp(0.2 + 0.55 * f * (1.0 - lap) + 0.12 * ring - 0.1 * k, 0.0, 1.0));
}` },
  // Pantiles: rows that overlap, each tile a wave, the fired clay each its own.
  roof_tiles: { photo: { relief: 0.07 }, worn: true, relief: 0.12, glsl: `
vec4 paint(vec2 u) {
  vec2 x = u * vec2(18.0, 12.0);
  float row = floor(x.y);
  ivec2 c = ivec2(floor(x));
  vec2 f = fract(x);
  vec3 r = rnd(c, ivec2(18, 12), 1);
  f.y += 0.05 * (r.y - 0.5);
  float wave = 0.5 + 0.5 * cos(6.2831853 * (f.x - 0.36)), roll = pow(wave, 0.8), n = fbm(u, 5, 3), rough = grit(u, 90, 5);
  float lip = smoothstep(0.9, 1.0, f.y), under = smoothstep(0.2, 0.0, f.y), side = smoothstep(0.06, 0.0, f.x);
  float tone = (0.8 + 0.38 * r.x) * (0.74 + 0.34 * roll) * (1.0 + 0.1 * rough + 0.13 * n) * (1.0 - 0.52 * under) * (1.0 + 0.1 * lip) * (1.0 - 0.42 * side);
  float moss = 0.5 * smoothstep(0.1, 0.6, fbm(u, 9, 11) + 0.25 * (1.0 - roll) + 0.15 * under);
  tone *= 1.0 - 0.25 * moss;
  return vec4(tone, 0.0, clamp(0.5 + 0.42 * (r.z - 0.5) - 0.3 * moss, 0.0, 1.0), clamp(0.06 + 0.5 * roll + 0.3 * f.y + 0.05 * rough, 0.0, 1.0));
}` },
  // Slates in half bond, each split a little otherwise, thin dark gaps.
  slate: { photo: { relief: 0.02 }, worn: true, relief: 0.02, glsl: `
vec4 paint(vec2 u) {
  vec2 x = u * vec2(8.0, 12.0);
  x.x += 0.5 * mod(floor(x.y), 2.0);
  ivec2 c = ivec2(floor(x));
  vec2 f = fract(x);
  vec3 r = rnd(c, ivec2(8, 12), 1), q = rnd(c, ivec2(8, 12), 2);
  f.y += 0.09 * (q.x - 0.5) + 0.02 * fbm(u, 30, 9);
  float gap = min(f.x, 1.0 - f.x) * S / 8.0, split = fbm(u, ivec2(9, 14), 3), n = fbm(u, 4, 7), grain = grit(u, 80, 5);
  float tone = (0.78 + 0.42 * r.x) * (1.0 + 0.14 * split + 0.07 * grain + 0.1 * n);
  tone *= (1.0 - 0.6 * smoothstep(0.0045, 0.0015, gap)) * mix(0.5, 1.0, smoothstep(0.0, 0.12, f.y)) * (1.0 + 0.2 * smoothstep(0.93, 1.0, f.y));
  float lichen = smoothstep(0.26, 0.12, cells(u + 0.01 * fbm(u, 20, 41), ivec2(13), 43, 1.0).x) * step(0.4, n + 0.5 * r.z);
  tone *= 1.0 + 0.3 * lichen;
  float high = 0.1 + 0.55 * f.y + 0.12 * q.y + 0.14 * split - 0.3 * smoothstep(0.004, 0.001, gap);
  return vec4(tone, 0.0, clamp(0.5 + 0.3 * (r.z - 0.5) + 0.2 * lichen, 0.0, 1.0), clamp(high, 0.0, 1.0));
}` },
  // Corrugated iron: waves down the slope, sheet over sheet, nails in rows, rust that runs from them.
  iron: { photo: { relief: 0.03 }, worn: true, relief: 0.03, glsl: `
vec4 paint(vec2 u) {
  float wave = 0.5 + 0.5 * cos(u.x * 12.0 * 6.2831853), y = fract(u.y * 1.0 + 0.3), n = fbm(u, 4, 3), run = fbm(u, ivec2(30, 2), 7);
  vec3 sheet = rnd(ivec2(int(floor(u.x * 2.0)), 0), ivec2(2, 1), 5);
  float lap = smoothstep(0.02, 0.0, y), side = smoothstep(0.012, 0.0, abs(fract(u.x * 2.0) - 0.5) * 0.6);
  vec2 at = vec2(fract(u.x * 6.0) - 0.5, fract(u.y * 2.0) - 0.5);
  float nail = smoothstep(0.012, 0.006, length(at * vec2(0.2, 0.6))), rust = smoothstep(0.25, 0.9, n + 0.6 * run + 0.4 * (sheet.x - 0.5));
  float tone = (0.86 + 0.2 * wave) * (0.94 + 0.12 * sheet.y) * (1.0 - 0.3 * lap - 0.2 * side) * (1.0 - 0.25 * nail) * (1.0 - 0.22 * rust);
  return vec4(tone, 0.0, clamp(0.5 + 0.5 * rust, 0.0, 1.0), clamp(0.15 + 0.7 * wave + 0.1 * (1.0 - lap), 0.0, 1.0));
}` },
};

export const KITS = {
  // Skin: pores and the faintest lines.
  skin: { worn: true, glsl: `
vec4 paint(vec2 u) {
  vec4 p = cells(u, ivec2(40), 1, 1.0);
  float n = fbm(u, 4, 3), fine = fbm(u, 30, 5);
  return vec4(1.0 + 0.09 * n + 0.06 * fine - 0.14 * smoothstep(0.3, 0.05, p.x) - 0.05 * smoothstep(0.08, 0.0, p.y), 0.0, 0.5, 0.5);
}` },
  // Hair: strands side by side, in locks.
  hair: { worn: true, glsl: `
vec4 paint(vec2 u) {
  float lock = fbm(u, ivec2(7, 2), 1), x = u.x + 0.02 * lock;
  return vec4(1.0 + 0.5 * fbm(vec2(x, u.y), ivec2(48, 2), 3) + 0.4 * lock, 0.0, 0.5, 0.5);
}` },
  // A tyre's file tread: small diamonds, road dust in between.
  tyre: { worn: true, glsl: `
vec4 paint(vec2 u) {
  vec2 d = abs(fract(vec2(u.x + u.y, u.x - u.y) * 14.0) - 0.5);
  float cut = smoothstep(0.38, 0.47, max(d.x, d.y)), n = fbm(u, 4, 3);
  return vec4(1.0 - 0.38 * cut + 0.3 * n + 0.12 * grit(u, 60, 7), 0.0, 0.5, 0.5);
}` },
};

// The barks, round a trunk (u.x) and down it: of the size of world3d.js's BARK.
export const BARKS = {
  // An oak's: narrow ridges up the trunk that part and join, furrows between them, moss on some.
  bark: { glsl: `
vec4 paint(vec2 u) {
  vec2 w = u + vec2(0.03, 0.05) * fbm(u, ivec2(8, 4), 1) + vec2(0.01, 0.02) * fbm(u, ivec2(16, 8), 2);
  // A furrow runs where a noise drawn out up the trunk goes through 0, a fine one where a finer does.
  float a = abs(fbm(w, ivec2(16, 4), 5)), b = abs(fbm(w + 0.37, ivec2(32, 8), 6)), n = fbm(u, ivec2(8, 8), 7), fine = fbm(u, ivec2(64, 32), 11);
  float ridge = smoothstep(0.0, 0.26, a) * mix(0.75, 1.0, smoothstep(0.0, 0.3, b));
  vec3 c = P * (0.62 + 0.5 * ridge) * (1.0 + 0.12 * n + 0.16 * fine) * mix(vec3(1.05, 1.0, 0.94), vec3(0.97, 1.0, 1.03), ridge);
  c = mix(c, vec3(0.38, 0.41, 0.26) * (0.7 + 0.45 * ridge), smoothstep(0.15, 0.7, fbm(u, 4, 21)) * 0.3 * ridge);
  return vec4(c, 1.0);
}` },
  // A beech's: smooth and grey, fine wrinkles across, pale spots of lichen and green where rain runs down.
  'smooth-bark': { glsl: `
vec4 paint(vec2 u) {
  float n = fbm(u, ivec2(4, 4), 1), run = fbm(u, ivec2(16, 4), 3), wrinkle = abs(fbm(u + 0.01 * n, ivec2(8, 64), 5)), fine = fbm(u, 32, 9);
  vec4 spot = cells(u + 0.02 * vec2(n, fine), ivec2(6, 5), 11, 1.0);
  vec3 c = P * (1.0 + 0.1 * n + 0.05 * fine) * mix(0.88, 1.0, smoothstep(0.0, 0.2, wrinkle));
  c = mix(c, vec3(0.45, 0.48, 0.34), 0.35 * smoothstep(0.1, 0.7, run));
  c = mix(c, vec3(0.68, 0.69, 0.64), 0.45 * smoothstep(0.24, 0.14, spot.x + 0.08 * fine) * step(0.6, spot.z));
  return vec4(c, 1.0);
}` },
  // A birch's: white and papery, fine dark bands across, a few black scars that run out sideways.
  'birch-bark': { glsl: `
vec4 paint(vec2 u) {
  float n = fbm(u, ivec2(4, 10), 1), paper = fbm(u, ivec2(4, 60), 5), rough = fbm(u, ivec2(14, 40), 9);
  vec4 l = cells(u + vec2(0.0, 0.01) * n, ivec2(5, 46), 7, 1.0), scar = cells(u + vec2(0.03, 0.02) * vec2(n, rough), ivec2(2, 5), 11, 0.9);
  float dash = smoothstep(0.3, 0.12, l.x) * step(0.6, l.z), dark = smoothstep(0.3, 0.1, scar.x + 0.14 * rough) * step(0.7, scar.z);
  vec3 c = P * (1.0 + 0.09 * n + 0.07 * paper);
  c = mix(c, vec3(0.45, 0.41, 0.37), dash * 0.7);
  c = mix(c, vec3(0.24, 0.215, 0.195) * (1.0 + 0.8 * rough), dark * 0.9);
  c = mix(c, c * vec3(1.02, 0.9, 0.76), smoothstep(0.0, 0.6, n) * 0.6);
  return vec4(c, 1.0);
}` },
  // A Scots pine's: long plates that flake, grey-brown, orange where they have, seams that run up the trunk.
  'pine-bark': { glsl: `
vec4 paint(vec2 u) {
  vec2 w = u + 0.05 * vec2(fbm(u, 7, 1), fbm(u, 7, 2)) + 0.022 * vec2(fbm(u, 24, 3), fbm(u, 24, 4));
  vec4 a = cells(w, ivec2(9, 3), 3, 1.0), b = cells(w, ivec2(19, 8), 5, 1.0);
  float n = fbm(u, 12, 7), fine = fbm(u, ivec2(40, 24), 9), bare = smoothstep(0.1, 0.55, fbm(u, ivec2(5, 3), 13) + 0.7 * (b.z - 0.5));
  vec3 c = mix(P * vec3(0.93, 0.98, 1.04), P * vec3(1.3, 1.02, 0.78), bare) * (0.88 + 0.22 * b.w) * (1.0 + 0.2 * n + 0.14 * fine);
  c *= mix(0.72, 1.0, smoothstep(0.0, 0.2, a.y + 0.07 * n)) * mix(0.8, 1.0, smoothstep(0.0, 0.16, b.y + 0.05 * n));
  return vec4(c, 1.0);
}` },
};

// What is wider than all of these (docs/world3d.md, "Pictures"), and keeps its patches (wide).
export const WIDE = {
  // The wear laid over the ground and the roads, larger and turned, so that no two metres are the same: how light,
  // 0.5 as they are: in red of a road, with its cracks, the dark lines they are sealed with, patches and stains; in
  // green of the land; in blue its hue, to dry (1) or fresh (0); in alpha of a wall, its rain and dirt.
  wear: { wide: true, plain: [127.5, 127.5, 127.5], glsl: `
vec4 paint(vec2 u) {
  vec2 w = u + 0.045 * vec2(fbm(u, 5, 1), fbm(u, 5, 2));
  vec4 a = cells(w, ivec2(4), 3, 1.0), b = cells(u + 0.02 * vec2(fbm(u, 11, 5), fbm(u, 11, 6)), ivec2(9), 7, 1.0);
  vec4 patch_ = cells(u + 0.004 * vec2(fbm(u, 20, 8), fbm(u, 20, 9)), ivec2(5), 11, 0.7);
  float n = fbm(u, 3, 13), fine = fbm(u, 26, 17);
  float road = 0.5 + 0.085 * n + 0.03 * fine;
  // Cracks run along some of the cells' edges for a metre or two and stop, wider and thinner on the way; seals of tar on a few of the
  // widest. Nowhere the whole of a cell's outline, or it is a drawing of one.
  float gone = fbm(u, 14, 53), lie = smoothstep(0.05, 0.3, fbm(u, 7, 59) + 0.35 * gone);
  float seal = smoothstep(0.0105, 0.006, a.y + 0.005 * fine) * smoothstep(0.16, 0.26, fbm(u, 6, 19)) * lie;
  float hair = smoothstep(0.009 + 0.006 * gone, 0.002, b.y + 0.0045 * abs(fbm(u, 40, 61))) * smoothstep(0.02, 0.3, fbm(u, 8, 23)) * (0.55 + 0.45 * lie);
  float crack = smoothstep(0.0055 + 0.003 * gone, 0.0015, a.y + 0.003 * abs(fbm(u, 44, 67))) * lie * (1.0 - seal);
  float p = step(0.86, patch_.z) * smoothstep(0.02, 0.05, patch_.y), rim = step(0.86, patch_.z) * smoothstep(0.05, 0.03, abs(patch_.y - 0.03));
  road = mix(road, road * 0.86, p) - 0.022 * rim;
  road *= 1.0 - 0.3 * seal - 0.34 * hair - 0.4 * crack;
  road -= 0.09 * smoothstep(0.25, 0.7, fbm(u, 6, 29));
  float land = 0.5 + 0.15 * fbm(u, 4, 31) + 0.06 * fbm(u, 19, 37), dry = 0.5 + 0.42 * fbm(u, 3, 41);
  float wall = 0.5 + 0.075 * fbm(u, ivec2(4, 3), 43) + 0.07 * fbm(u, ivec2(30, 3), 47);
  return vec4(road, land, dry, wall);
}` },
  // The clouds from below: how thick, of round heaps on heaps, in red; what frays their edges in green, finer in
  // blue; in alpha where there are more or less of them.
  clouds: { wide: true, glsl: `
float heaps(vec2 u, int per, int s) {
  float a = 0.0, k = 0.55;
  for (int i = 0; i < 3; i++) { a += k * (1.0 - cells(u, ivec2(per), s + i, 1.0).x); k *= 0.5; per *= 2; }
  return a;
}
vec4 paint(vec2 u) {
  vec2 w = u + 0.012 * vec2(fbm(u, 12, 1), fbm(u, 12, 2));
  float big = heaps(w, 10, 3), n = fbm(u, 9, 11);
  return vec4(clamp(0.1 + 0.95 * big + 0.32 * n, 0.0, 1.0), clamp(heaps(w, 26, 13), 0.0, 1.0), clamp(heaps(u, 60, 23) + 0.2 * fbm(u, 60, 5), 0.0, 1.0), 0.5 + 0.5 * fbm(u, 4, 31));
}` },
};
