// The sky over a ride: the season, the time of day and the weather. The
// host chooses them with the route (the plan's `sky`), or they are as at
// first: summer, by day, and clear. From them the light: the sky's colours,
// where the sun stands, how far one sees. Worked out once, at the start; the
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

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// The light of each time of day under a clear sky: the sky from the top to
// the horizon, the haze far off, the colour of the light (tint, times the
// colours), how high the sun stands (degrees; by day as at noon, below) and
// where (degrees from the north, where the noon sun stands to the south).
const TIME = {
  morning: { top: '#9cc4e6', low: '#f2e2cc', haze: '#e8e0d4', tint: [1.02, 0.99, 0.93], high: 14, from: 110 },
  day: { top: '#8fc4e8', low: '#dcecf4', haze: '#dfe9ee', tint: [1, 1, 1], high: null, from: 212.5 },
  evening: { top: '#7d9fcf', low: '#f7cf9f', haze: '#efd6bb', tint: [1.06, 0.95, 0.82], high: 11, from: 252 },
};
// Where the sun stands overhead at noon (its declination: the latitude, in
// degrees), on average over each season as the north has them; south of the
// equator the seasons are the other way round, and so is this.
const DECLINATION = { spring: 9, summer: 19, autumn: -9, winter: -19 };
// The highest the sun stands by day (degrees): as on a Dutch summer's
// afternoon, the light the colours were made in. Higher, with no shadows to
// show it, it would only make the walls duller and the land flatter.
const TOP = 49;
// The light of flat ground under it, on a clear day, which every other light
// is brought near.
const BASE = 0.62 + 0.38 * 1.25 * Math.sin((TOP * Math.PI) / 180);
// The weather over that: how grey (0 clear, 1 all grey), how much of the sky the clouds cover, its grey, how far
// one sees at most (m), the light in the shade; how colourful and how light
// the drawn road is in it (tone). How the 3D world looks in it is its GRADE.
const WEATHER = {
  clear: { grey: 0, cover: 0.32, sky: null, far: Infinity, amb: 0.62, sat: 1, dim: 1 },
  clouds: { grey: 0.75, cover: 0.72, sky: ['#a9b7c3', '#d4dbe0', '#d2d9dd'], far: 9000, amb: 0.8, sat: 0.9, dim: 0.93 },
  fog: { grey: 0.92, cover: 0.9, sky: ['#cfd6da', '#e4e8ea', '#e1e5e7'], far: 240, amb: 0.86, sat: 0.78, dim: 0.97 },
  rain: { grey: 0.9, cover: 0.95, sky: ['#d2d9df', '#b3bec6', '#b1bbc2'], far: 1600, amb: 0.84, sat: 0.78, dim: 0.8 },
};

// How much faster than green clear air dims blue, and slower red (at 450,
// 550 and 650 nm: the air's own light and its dust's, with some 50 km of
// sight): what lies far off turns blue before it fades. A grey sky's
// droplets dim them alike.
const AIR = [0.7, 1, 1.5];

// A sky's time of day and weather, as its picture and its grade are named;
// as lightOf, by day and clear when it is not one of them.
const skyName = sky => `${TIMES.includes(sky.time) ? sky.time : 'day'}-${WEATHERS.includes(sky.weather) ? sky.weather : 'clear'}`;
// The picture of the sky all the way round of a time of day and weather, as
// generate/skies.py makes it (docs/world3d.md, "The sky").
export const skyPicture = sky => `skies/${skyName(sky)}.webp`;

// The colour grade, as a camera has (generate/grade.mjs; docs/generate.md,
// "The grade"): what makes the world's own colours, lit, all together like
// those of photos of it. Their lightness (LUMA) goes along an S that is
// straight in log-odds, CONTRAST times its own plus b, so that black and
// white stay so; the colour goes with it, as colourful around it times s.
// The sky is a picture made like a photo, and the haze meets it at the
// horizon: both only lighter, like the photos' sky, by h in log-odds. The
// contrast is the camera's; of each time of day and weather [b, s, h], of
// N: fitted on N photos.
export const CONTRAST = 1.774;
export const GRADE = {
  'day-clear': [0.714, 0.846, 0.159], // of 138
  'day-clouds': [0.421, 0.936, 0.71], // of 138
  'day-fog': [0.319, 0.791, 0.457], // of 69
  'day-rain': [0.81, 0.843, 1.248], // of 122
  'evening-clear': [0.55, 1.199, 0.268], // of 128
  'evening-clouds': [0.483, 0.962, 1.154], // of 130
  'evening-fog': [0.413, 0.864, 0.444], // of 104
  'evening-rain': [0.854, 0.861, 1.543], // of 100
  'morning-clear': [0.714, 1.218, 0.248], // of 139
  'morning-clouds': [0.369, 0.87, 0.811], // of 69
  'morning-fog': [0.379, 0.778, 0.269], // of 108
  'morning-rain': [0.941, 0.902, 0.851], // of 54
};
// How much each of red, green and blue makes a colour light.
export const LUMA = [0.3, 0.59, 0.11];
// A colour [r, g, b] of 0..1 graded by [p, b, s]: [CONTRAST, b, s] of a
// GRADE, or [1, h, 1] for its sky; within 0..1. The 3D world's shaders do
// the same (view/shaders/scene.js, GRADED and SKY_AT).
export function graded([p, b, s], rgb) {
  const y = Math.min(Math.max(LUMA[0] * rgb[0] + LUMA[1] * rgb[1] + LUMA[2] * rgb[2], 1e-4), 1 - 1e-4);
  const k = 1 / (1 + Math.exp(-b) * ((1 - y) / y) ** p) / y;
  return rgb.map(v => Math.min(1, Math.max(0, k * (y + s * (v - y)))));
}

// The light of a sky (skyOf's): colours as [r, g, b] of 0..1.
// sun: towards the sun (x east, y north, z up); shine: how much of it is out,
// 0..1. The light of a face (shade) is (amb + (1 − amb)·1.25·max(0,
// n·sun))·norm, so that flat ground is nearly as light at every hour (a low
// sun lights it less, and what faces the sun more), of the colour tint:
// sunlight, the sun's part; skylight and groundlight, from above and below.
// far: m, the most one sees; rain, wet: 0..1; clouds: how many, how
// grey, how much of the sky they cover (0..1); snow: the snow line (m); grade: [CONTRAST, b, s, h] of its GRADE;
// sat, dim: the weather's (tone).
export function lightOf(sky) {
  const t = TIME[sky.time] || TIME.day, w = WEATHER[sky.weather] || WEATHER.clear;
  // By day the sun stands as high as at noon: 90° less how far the route
  // lies from where it stands overhead, at most TOP.
  const over = (sky.lat < 0 ? -1 : 1) * (DECLINATION[sky.season] ?? 0);
  const high = (t.high ?? Math.min(TOP, 90 - Math.abs(sky.lat - over))) * Math.PI / 180;
  // Where it stands to the north at noon (beyond the tropic in the south, and
  // in the tropics part of the year) it goes round by the north: the same
  // hour mirrored.
  const from = ((over > sky.lat ? 180 - t.from : t.from) * Math.PI) / 180;
  // Under a grey sky the light comes from above, and hardly from a side.
  const flat = [Math.sin(from) * Math.cos(high), Math.cos(from) * Math.cos(high), Math.sin(high)];
  const up = mix(flat, [0, 0, 1], w.grey * 0.8);
  const n = Math.hypot(...up);
  const sun = up.map(v => v / n);
  const amb = w.amb;
  const norm = (BASE / (amb + (1 - amb) * 1.25 * Math.max(0.05, sun[2]))) ** 0.6;
  const g = w.sky ? w.sky.map(hex) : null;
  const top = g ? mix(hex(t.top), g[0], w.grey) : hex(t.top);
  const low = g ? mix(hex(t.low), g[1], w.grey) : hex(t.low);
  const haze = g ? mix(hex(t.haze), g[2], w.grey) : hex(t.haze);
  const tint = mix(t.tint, [1, 1, 1], w.grey * 0.7);
  const shine = w.grey < 0.5 ? 1 : 0, open = tint.map(v => v * amb * norm);
  return {
    top, low, haze, air: mix(AIR, [1, 1, 1], w.grey), sun, shine, sunlight: tint.map(v => v * (1 - amb) * 1.25 * norm), skylight: open, groundlight: open,
    amb, norm, tint, far: w.far, sat: w.sat, dim: w.dim,
    rain: sky.weather === 'rain' ? 1 : 0, wet: sky.weather === 'rain' ? 1 : 0, fog: sky.weather === 'fog' ? 1 : 0,
    clouds: { n: { clear: 8, clouds: 22, fog: 4, rain: 24 }[sky.weather] ?? 8, grey: w.grey, cover: w.cover, warm: sky.time === 'evening' ? 1 : sky.time === 'morning' ? 0.5 : 0 },
    snow: snowLine(sky.season, sky.lat), grade: [CONTRAST, ...GRADE[skyName(sky)]],
  };
}

// Two skies' light (lightOf's a and b), k of the way from a to b: every
// number between theirs, how far one sees as the haze thickens (1/far).
export function mixLight(a, b, k) {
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
  return L.sunlight.map((v, i) => v * sun + (L.groundlight[i] + (L.skylight[i] - L.groundlight[i]) * up) * ao);
};

// A colour [r, g, b] (0..255) in that light, as the drawn road has it
// (view/world.js): greyer and darker in the weather, and tinted. Its colours
// are its own, not the world's, and have no grade.
export function tone(L, c) {
  const y = LUMA[0] * c[0] + LUMA[1] * c[1] + LUMA[2] * c[2];
  return c.map((v, i) => Math.max(0, Math.min(255, (y + (v - y) * L.sat) * L.tint[i] * L.dim)));
}
