// The sky over a ride: the season, the time of day and the weather. Each of
// our routes proposes them (skyWith in roads.js) and the host may choose
// others (the plan's `sky`); what it leaves out is as at first: summer, by
// day, and clear. The weather may also change on the way
// (the plan's `changing`; skyNow), and a wind may blow (its `wind`; below).
// From them the light: the sky's colours,
// where the sun stands, how far one sees; the
// worlds draw with it (view/world.js, view/world3d.js, engine/scenery.js).
// No DOM.

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const TIMES = ['morning', 'day', 'evening'];
export const WEATHERS = ['clear', 'clouds', 'fog', 'rain'];
const KINDS = { season: SEASONS, time: TIMES, weather: WEATHERS };
export const DEFAULTS = { season: 'summer', time: 'day', weather: 'clear' };

// A sky as a plan may have it: {season, time, weather}, each left out when
// it is as at first (DEFAULTS), or else of its own kind; undefined is all
// as at first.
export const valid = sky => sky === undefined || (!!sky && typeof sky === 'object' && !Array.isArray(sky)
  && Object.entries(sky).every(([k, v]) => KINDS[k]?.includes(v)));

// The sky of a ride: the plan's, and what it leaves out as at first. lat:
// where the route lies (the open road: the Netherlands).
export function skyOf(sky, lat = 52) {
  const s = valid(sky) && sky ? sky : {};
  const at = Number.isFinite(lat) ? lat : 52;
  return { season: s.season || DEFAULTS.season, time: s.time || DEFAULTS.time, weather: s.weather || DEFAULTS.weather, lat: at };
}

// What a plan keeps of a choice: only what is not as at first. undefined:
// all as at first.
export function keep(sky) {
  const out = {};
  for (const k of Object.keys(KINDS)) if (KINDS[k].includes(sky?.[k]) && sky[k] !== DEFAULTS[k]) out[k] = sky[k];
  return Object.keys(out).length ? out : undefined;
}

// How much a place has seasons, 0..1: none in the tropics, full beyond 40°.
// Leaves turn and fall, and snow lies low, only where it has.
export const seasonal = lat => smooth(28, 40, Math.abs(lat));

// From how high snow lies, in m, at a latitude in a season; Infinity: none.
// Up high it always lies (above some 2800 m in the Alps).
export function snowLine(season, lat) {
  const top = 2650 + (45 - Math.min(45, Math.abs(lat))) * 60;
  const low = 900 + (50 - Math.abs(lat)) * 60; // winter: 1200 m in the Alps, 1500 m in Spain
  const k = seasonal(lat);
  const by = { winter: low, spring: low + 600, autumn: low + 1300, summer: top };
  return Math.min(top, by[season] + (1 - k) * 2500);
}

// ---------- weather that changes ----------

// Its course: how long each stage takes at least and at most (min), the last TURN of it on the way to the next.
// From a clear sky by broken cloud either back again or on to overcast and a shower, which clears up. The first round
// brings the shower, so that a ride of half an hour sees one. A plan has it as `changing`, the course's seed, beside a
// `sky` with the weather nearest to it: an app of before, which knows no other, then rides in that.
const STAGE = { clear: [5, 9], clouds: [5, 9], overcast: [4, 5], rain: [6, 10] }, TURN = 3;
const DRY = 7; // min: a wet road dries in so long
export const COURSES = 2 ** 31; // seeds, from 1
export const course = () => 1 + Math.floor(Math.random() * (COURSES - 1));
// A plan for another ride: the weather takes another course, and a wind from any side comes from another.
export function anew(plan) {
  const { changing, wind } = plan;
  return changing || wind?.any ? { ...plan, ...(changing ? { changing: course() } : {}), ...(wind?.any ? { wind: { ...wind, from: anyWay() } } : {}) } : plan;
}
export const validCourse = x => x === undefined || (Number.isInteger(x) && x > 0 && x < COURSES);

// 0..1, the same for the same seed and number.
function chance(seed, n) {
  let h = Math.imul(seed ^ Math.imul(n + 1, 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

// The stages that begin before t (min), and the next: [{weather, from, to, hard: how hard it rains}].
function stages(seed, t) {
  const out = [];
  for (let i = 0, from = 0, weather = 'clear', up = true; ; i++) {
    const r = k => chance(seed, i * 4 + k), [a, b] = STAGE[weather], to = from + a + r(0) * (b - a) - (i ? 0 : 1);
    out.push({ weather, from, to, hard: 0.55 + 0.45 * r(1) });
    if (from > t) return out;
    from = to;
    if (weather === 'clear') [weather, up] = ['clouds', true];
    else if (weather === 'clouds') weather = r(2) < (i < 2 ? 1 : up ? 0.7 : 0.35) ? 'overcast' : 'clear';
    else [weather, up] = weather === 'overcast' ? ['rain', true] : ['clouds', false];
  }
}

// The sky s s into the ride where the weather changes: skyOf's `sky`, with the weather it is, on its way `to` the
// next by k (0..1), how hard it rains and how wet the road is (0..1). The same for the same seed: every phone works
// it out for itself, by the ride's clock.
export function skyNow(sky, seed, s) {
  const t = Math.max(0, s) / 60, all = stages(seed, t), i = all.findLastIndex(x => x.from <= t), at = all[i];
  let rain = 0, wet = 0;
  for (const x of all) {
    if (x.weather !== 'rain') continue;
    // From half way the turn into its stage, to half way the turn out of it; at its hardest a while later, by gusts.
    const falls = smooth(x.from - TURN / 2, x.from + 1, t) * (1 - smooth(x.to - TURN, x.to - TURN / 2, t));
    rain = Math.max(rain, falls * x.hard * (0.85 + 0.15 * Math.sin(t * 2.6 + x.from)));
    wet = Math.max(wet, smooth(x.from - TURN / 2, x.from + 1.5, t) * (1 - smooth(x.to - TURN / 2, x.to - TURN / 2 + DRY, t)));
  }
  return { ...sky, weather: at.weather, to: all[i + 1].weather, k: smooth(at.to - TURN, at.to, t), rain, wet };
}
// How hard it rains under a sky, 0..1.
export const rainOf = sky => sky.rain ?? (sky.weather === 'rain' ? 1 : 0);

// ---------- the wind ----------

// What a plan has of it (`wind`): {bft: its force in Beaufort, from: the degrees it blows from, 0 the north and 90 the
// east, any: from another side each ride, drawn as it starts}. FORCES, WAYS: what one may choose. What it does to who
// rides in it: wind.js.
export const FORCES = [1, 2, 3, 4, 5, 6, 7, 8, 9];
export const WAYS = [0, 45, 90, 135, 180, 225, 270, 315];
export const anyWay = () => WAYS[Math.floor(Math.random() * WAYS.length)];
const within = (x, lo, hi) => Number.isFinite(x) && x >= lo && x < hi;
export const validWind = w => w === undefined || (!!w && FORCES.includes(w.bft) && within(w.from, 0, 360) && (w.any === undefined || typeof w.any === 'boolean'));

// The wind as the worlds show it: [x, y], the way the air goes, east and north, 1 long at 3 Beaufort and longer by as
// much as it is harder. Without one a breeze of that blows, or nothing in the world would move.
const BREEZE = { bft: 3, from: 243.435 };
export function blow(wind) {
  const { bft, from } = wind || BREEZE, a = (from * Math.PI) / 180;
  return [(-Math.sin(a) * bft) / 3, (-Math.cos(a) * bft) / 3];
}

// How much of a storm it is, 0..1: from force 6 on the sea gets its crests and foam, and at 9 it is white with them.
export const galeOf = wind => Math.max(0, Math.min(1, ((wind?.bft || 0) - 5.5) / 3.5));

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// The light of each time of day under a clear sky: the sky from the top to
// the horizon, the haze far off, the colour of the light on the drawn road
// (tint, times the colours), how high the sun stands (degrees; by day as at
// noon, below) and where (degrees from the north, where the noon sun stands to
// the south); in the 3D world how strong the sun is (sun) and its colour
// (light), and the same of the sky (sky, shade), a part of noon's. drawn: the
// drawn road's own top, low and haze, where they are not these.
const TIME = {
  morning: { top: '#9cc4e6', low: '#f2e2cc', haze: '#e8e0d4', tint: [1.02, 0.99, 0.93], high: 14, from: 110,
    sun: 0.68, light: [1.12, 0.98, 0.78], sky: 0.62, shade: [0.88, 0.99, 1.2] },
  day: { drawn: ['#8fc4e8', '#dcecf4', '#dfe9ee'], top: '#4c93d2', low: '#b4d6ef', haze: '#d3e2ec', tint: [1, 1, 1], high: null, from: 212.5,
    sun: 1, light: [1.03, 1, 0.94], sky: 1, shade: [0.88, 1, 1.18] },
  evening: { top: '#7d9fcf', low: '#f7cf9f', haze: '#efd6bb', tint: [1.06, 0.95, 0.82], high: 11, from: 252,
    sun: 0.66, light: [1.38, 0.9, 0.5], sky: 0.55, shade: [0.93, 0.98, 1.17] },
};
// How strong the sun of TIME's by day is on what faces it, and the sky above: as on a photo of a clear day, what lies in the shade is some
// two fifths as light as what lies in the sun. The two add up to OPEN on flat ground: 1 would be its own colour, and the sun is out.
const SUN = 1.1, SKY = 0.23, OPEN = 1.2;
// Of the sun's light that the land throws back up at what faces down, and its colour.
const BACK = 0.32, LAND = [1.04, 1, 0.86];
// How far the eye goes along with less light: 0 not, 1 all the way, so that flat ground is as light at every hour.
const EYE = 0.78;
// Where the sun stands overhead at noon (its declination: the latitude, in
// degrees), on average over each season as the north has them; south of the
// equator the seasons are the other way round, and so is this.
const DECLINATION = { spring: 9, summer: 19, autumn: -9, winter: -19 };
// The highest the sun stands by day (degrees): as on a Dutch summer's
// afternoon, the light the colours were made in. Higher, with no shadows to
// show it, it would only make the walls duller and the land flatter.
const TOP = 49;
// The weather over that: how grey (0 clear, 1 all grey), how much of the sky
// the clouds cover (the 3D world's: a part of what CLOUDS in shaders/scene.js
// has; the drawn road's: n of them), its grey, how far one sees at most (m), how much of the
// sun comes through, and how much of a clear day's sun and sky its sky gives
// as light from above; how colourful and how light the drawn road is in it (tone). How the 3D world looks in it is its GRADE.
// Cloudy is broken cloud: blue between, the sun out most of the time, and the clouds' shadows over the land.
// Overcast, all of it grey, is no choice of its own: it is on the way to rain. In fog no cloud is seen, but its own light.
const WEATHER = {
  clear: { grey: 0, cover: 0.31, n: 8, sky: null, far: Infinity, sun: 1, open: 0, sat: 1, dim: 1 },
  clouds: { grey: 0.2, cover: 0.45, n: 22, sky: ['#9fb4c6', '#d4dbe0', '#d2d9dd'], far: 30000, sun: 0.95, open: 0.38, sat: 0.98, dim: 0.99 },
  overcast: { grey: 0.8, cover: 0.74, n: 24, sky: ['#a9b7c3', '#d4dbe0', '#d2d9dd'], far: 9000, sun: 0.06, open: 0.36, sat: 0.9, dim: 0.93 },
  fog: { grey: 0.92, cover: 0, n: 4, sky: ['#cfd6da', '#e4e8ea', '#e1e5e7'], far: 240, sun: 0, open: 0.42, sat: 0.78, dim: 0.97 },
  rain: { grey: 0.9, cover: 0.95, n: 24, sky: ['#d2d9df', '#b3bec6', '#b1bbc2'], far: 1600, sun: 0, open: 0.26, sat: 0.78, dim: 0.8 },
};

// How much faster than green clear air dims blue, and slower red (at 450,
// 550 and 650 nm: the air's own light and its dust's, with some 50 km of
// sight): what lies far off turns blue before it fades. A grey sky's
// droplets dim them alike.
const AIR = [0.7, 1, 1.5];

// A sky's time of day and weather, as its picture and its grade are named;
// as lightOf, by day and clear when it is not one of them.
const skyName = sky => `${TIMES.includes(sky.time) ? sky.time : 'day'}-${WEATHER[sky.weather] ? sky.weather : 'clear'}`;
// The picture of the sky all the way round of a time of day and weather, as
// generate/skies.py makes it (docs/world3d.md, "The sky"); '' where the clouds
// go by, or the weather changes: only the painted sky's do.
export const PICTURED = ['fog', 'rain'];
export const skyPicture = sky => (sky.to || !PICTURED.includes(sky.weather ?? 'clear') ? '' : `skies/${skyName(sky)}.webp`);

// The colour grade, as a camera has (generate/grade.mjs; docs/generate.md,
// "The grade"): what makes the world's own colours, lit, all together like
// those of photos of it. Their lightness (LUMA) goes along an S that is
// straight in log-odds, CONTRAST times its own plus b, so that black and
// white stay so; the colour goes with it, as colourful around it times s.
// The sky is a picture made like a photo, and the haze meets it at the
// horizon: both only lighter, like the photos' sky, by h in log-odds, as
// fitted on photos (0 where the sky has no picture). The contrast is the camera's; of each time of day and
// weather [b, s, h]. The colours are photos' own (scenery.js, looks.js), and CONTRAST
// makes them more so: s is what brings the greens back to how colourful they are on
// street photos of the same spots of our routes.
export const CONTRAST = 1.14;
export const GRADE = {
  'day-clear': [-0.08, 0.90, 0],
  'day-clouds': [-0.08, 0.86, 0],
  'day-overcast': [-0.02, 0.84, 0],
  'day-fog': [0.02, 0.76, 0.457],
  'day-rain': [-0.08, 0.79, 1.248],
  'evening-clear': [-0.08, 0.88, 0],
  'evening-clouds': [-0.08, 0.86, 0],
  'evening-overcast': [-0.02, 0.86, 0],
  'evening-fog': [0.02, 0.77, 0.444],
  'evening-rain': [-0.08, 0.81, 1.543],
  'morning-clear': [-0.08, 0.86, 0],
  'morning-clouds': [-0.08, 0.84, 0],
  'morning-overcast': [-0.02, 0.84, 0],
  'morning-fog': [0.02, 0.76, 0.269],
  'morning-rain': [-0.08, 0.79, 0.851],
};
// How much each of red, green and blue makes a colour light.
export const LUMA = [0.3, 0.59, 0.11];
const luma = c => LUMA[0] * c[0] + LUMA[1] * c[1] + LUMA[2] * c[2];
// A colour [r, g, b] of 0..1 graded by [p, b, s]: [CONTRAST, b, s] of a
// GRADE, or [1, h, 1] for its sky; within 0..1. The 3D world's shaders do
// the same (view/shaders/scene.js, GRADED and SKY_AT).
export function graded([p, b, s], rgb) {
  const y = Math.min(Math.max(LUMA[0] * rgb[0] + LUMA[1] * rgb[1] + LUMA[2] * rgb[2], 1e-4), 1 - 1e-4);
  const k = 1 / (1 + Math.exp(-b) * ((1 - y) / y) ** p) / y;
  return rgb.map(v => Math.min(1, Math.max(0, k * (y + s * (v - y)))));
}

// What is lit more than SOFT of white goes on getting lighter ever slower, as on film, so that a white wall in a low
// sun keeps its shape: of the world's own colours, before the grade.
export const SOFT = 0.7;
export function soft(rgb) {
  const y = luma(rgb);
  return y > SOFT ? rgb.map(v => (v * (1 - (1 - SOFT) * Math.exp((SOFT - y) / (1 - SOFT)))) / y) : rgb;
}

// The light of a sky (skyOf's, or skyNow's between two): colours as [r, g, b] of 0..1.
// sun: towards the sun (x east, y north, z up); shine: how much of it is out,
// 0..1. sunlight: its light on what faces it; skylight, groundlight: from above
// and from below, on what lies open (shade puts them together; of linear
// colours, so a sum of light is as in life). A grey sky's comes from all over,
// the low sun's is little, and the eye goes along (EYE). tint: the colour
// of the light for the drawn road (tone).
// far: m, the most one sees; rain, wet: 0..1; clouds: how many, how
// grey, how much of the sky they cover (0..1); snow: the snow line (m); grade: [CONTRAST, b, s, h] of its GRADE;
// sat, dim: the weather's (tone).
export function lightOf(sky) {
  const L = sky.k ? mixLight(lightIn(sky), lightIn({ ...sky, weather: sky.to }), sky.k) : lightIn(sky), rain = rainOf(sky);
  return { ...L, rain, wet: sky.wet ?? rain };
}
// ... of its `weather` alone.
function lightIn(sky) {
  const t = TIME[sky.time] || TIME.day, w = WEATHER[sky.weather] || WEATHER.clear;
  // By day the sun stands as high as at noon: 90° less how far the route
  // lies from where it stands overhead, at most TOP.
  const over = (sky.lat < 0 ? -1 : 1) * (DECLINATION[sky.season] ?? 0);
  const high = (t.high ?? Math.min(TOP, 90 - Math.abs(sky.lat - over))) * Math.PI / 180;
  // Where it stands to the north at noon (beyond the tropic in the south, and
  // in the tropics part of the year) it goes round by the north: the same
  // hour mirrored.
  const from = ((over > sky.lat ? 180 - t.from : t.from) * Math.PI) / 180;
  const sun = [Math.sin(from) * Math.cos(high), Math.cos(from) * Math.cos(high), Math.sin(high)];
  const g = w.sky ? w.sky.map(hex) : null;
  const under = list => list.map((c, i) => (g ? mix(hex(c), g[i], w.grey) : hex(c))), [top, low, haze] = under([t.top, t.low, t.haze]);
  const tint = mix(t.tint, [1, 1, 1], w.grey * 0.7);
  // The sun's light as it comes through the air, and the sky's: a clear one's blue, and a grey one's, that of all of both.
  const strong = SUN * t.sun, up = Math.sin(high), all = strong * up + SKY * t.sky;
  const direct = t.light.map(v => v * strong * w.sun), above = mix(t.shade, [1, 1, 1], w.grey).map(v => v * (SKY * t.sky * (1 - w.grey) + all * w.open * 1.6 * w.grey));
  const flat = direct.map((v, i) => v * up + above[i]), eye = luma(flat) ** -EYE * (1 + (OPEN - 1) * w.sun), light = c => c.map(v => v * eye);
  return {
    top, low, haze, drawn: under(t.drawn || [t.top, t.low, t.haze]), air: mix(AIR, [1, 1, 1], w.grey), sun, shine: w.sun,
    sunlight: light(direct), skylight: light(above), groundlight: light(flat.map((v, i) => v * BACK * LAND[i])),
    tint, far: w.far, sat: w.sat, dim: w.dim,
    fog: sky.weather === 'fog' ? 1 : 0,
    clouds: { n: w.n, grey: w.grey, cover: w.cover, warm: sky.time === 'evening' ? 1 : sky.time === 'morning' ? 0.5 : 0 },
    snow: snowLine(sky.season, sky.lat), grade: [CONTRAST, ...GRADE[skyName(sky)]],
  };
}

// Two skies' light (lightIn's a and b), k of the way from a to b: every
// number between theirs, how far one sees as the haze thickens (1/far).
function mixLight(a, b, k) {
  const between = (x, y) => (Array.isArray(x) ? x.map((v, i) => between(v, y[i])) : typeof x === 'object' ? Object.fromEntries(Object.keys(x).map(i => [i, between(x[i], y[i])]))
    : x === y ? x : x + (y - x) * k);
  const L = between(a, b), l = Math.hypot(...L.sun);
  return { ...L, sun: L.sun.map(v => v / l), far: 1 / between(1 / a.far, 1 / b.far) };
}

// The light on what faces n (of length 1), as [r, g, b] to multiply its
// colour by, as the 3D world's shaders have it (view/shaders/scene.js's
// LIGHT): s of the sun reaches it, and it is open to the sky for ao.
export const shade = (L, [x, y, z], s = 1, ao = 1) => {
  const sun = Math.max(0, x * L.sun[0] + y * L.sun[1] + z * L.sun[2]) * s, up = z * 0.5 + 0.5;
  return L.sunlight.map((v, i) => Math.sqrt(v * sun + (L.groundlight[i] + (L.skylight[i] - L.groundlight[i]) * up) * ao));
};

// A colour [r, g, b] (0..255) in that light, as the drawn road has it
// (view/world.js): greyer and darker in the weather, and tinted. Its colours
// are its own, not the world's, and have no grade.
export function tone(L, c) {
  const y = LUMA[0] * c[0] + LUMA[1] * c[1] + LUMA[2] * c[2];
  return c.map((v, i) => Math.max(0, Math.min(255, (y + (v - y) * L.sat) * L.tint[i] * L.dim)));
}
