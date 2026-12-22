// The sky over a ride: the season, the time of day and the weather. The
// host chooses them with the route (the plan's `sky`), or they are as now:
// the season of today where the route lies, by day, and clear. From them the
// light: the sky's colours, where the sun stands, how far one sees. Worked
// out once, at the start; the worlds draw with it (view/world.js,
// view/world3d.js, engine/scenery.js). No DOM.

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const TIMES = ['morning', 'day', 'evening'];
export const WEATHERS = ['clear', 'clouds', 'fog', 'rain'];
const KINDS = { season: SEASONS, time: TIMES, weather: WEATHERS };
const DEFAULTS = { time: 'day', weather: 'clear' };

// The season of a day at a latitude, by whole months as the weather counts
// them (spring is March to May); south of the equator the other way round.
export function seasonAt(date = new Date(), lat = 52) {
  const north = ['winter', 'spring', 'summer', 'autumn'][Math.floor(((date.getMonth() + 1) % 12) / 3)];
  return lat < 0 ? SEASONS[(SEASONS.indexOf(north) + 2) % 4] : north;
}

// A sky as a plan may have it: {season, time, weather}, each left out when
// it is as now, or else of its own kind; undefined is all as now.
export const valid = sky => sky === undefined || (!!sky && typeof sky === 'object' && !Array.isArray(sky)
  && Object.entries(sky).every(([k, v]) => KINDS[k]?.includes(v)));

// The sky of a ride: the plan's, and what it leaves out as now. lat: where
// the route lies (the open road: the Netherlands).
export function skyOf(sky, lat = 52, now = new Date()) {
  const s = valid(sky) && sky ? sky : {};
  const at = Number.isFinite(lat) ? lat : 52;
  return { season: s.season || seasonAt(now, at), time: s.time || DEFAULTS.time, weather: s.weather || DEFAULTS.weather, lat: at };
}

// What a plan keeps of a choice: only what is not as now, so a season left
// as it is follows the calendar to the next ride. undefined: all as now.
export function keep(sky, lat = 52, now = new Date()) {
  const out = {};
  if (sky?.season && sky.season !== seasonAt(now, lat)) out.season = sky.season;
  for (const k of ['time', 'weather']) if (KINDS[k].includes(sky?.[k]) && sky[k] !== DEFAULTS[k]) out[k] = sky[k];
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
// The weather over that: how grey (0 clear, 1 all grey), its grey, how far
// one sees at most (m), how much colour stays, the light in the shade.
const WEATHER = {
  clear: { grey: 0, sky: null, far: Infinity, sat: 1, amb: 0.62, dim: 1 },
  clouds: { grey: 0.75, sky: ['#a9b7c3', '#d4dbe0', '#d2d9dd'], far: 9000, sat: 0.9, amb: 0.8, dim: 0.93 },
  fog: { grey: 0.92, sky: ['#cfd6da', '#e4e8ea', '#e1e5e7'], far: 240, sat: 0.78, amb: 0.86, dim: 0.97 },
  rain: { grey: 0.9, sky: ['#d2d9df', '#b3bec6', '#b1bbc2'], far: 1600, sat: 0.78, amb: 0.84, dim: 0.8 },
};

// A sky's time of day and weather, as its picture and its grade are named;
// as lightOf, by day and clear when it is not one of them.
const skyName = sky => `${TIMES.includes(sky.time) ? sky.time : 'day'}-${WEATHERS.includes(sky.weather) ? sky.weather : 'clear'}`;
// The picture of the sky all the way round of a time of day and weather, as
// generate/skies.py makes it (docs/world3d.md, "The sky").
export const skyPicture = sky => `skies/${skyName(sky)}.webp`;

// The colour grade of each time of day and weather, the last the 3D world
// does to its picture, as a camera does: what makes its pictures, all
// together, like the photos a model made of them (generate/grade.mjs;
// docs/generate.md, "The grade"). [a, c, s, u, v]: the lightness (LUMA)
// times a plus c, the colour (B − Y, R − Y) times s plus u and v; of N:
// fitted on N photos.
export const GRADE = {
  'day-clear': [1.197, -0.054, 1.029, 0.014, 0], // of 138
  'day-clouds': [1.391, -0.113, 1.05, -0.006, 0.002], // of 138
  'day-fog': [0.943, 0.076, 0.938, 0.001, 0.003], // of 69
  'day-rain': [1.241, 0.055, 1.504, -0.01, -0.005], // of 122
  'evening-clear': [1.191, -0.077, 1.194, 0.051, -0.023], // of 128
  'evening-clouds': [1.633, -0.183, 0.985, 0.015, -0.009], // of 130
  'evening-fog': [1.049, 0.026, 1.116, 0.026, -0.014], // of 104
  'evening-rain': [1.498, -0.034, 1.405, -0.007, -0.015], // of 100
  'morning-clear': [1.146, -0.024, 1.137, 0.025, -0.011], // of 139
  'morning-clouds': [1.523, -0.171, 0.972, 0.008, 0.002], // of 69
  'morning-fog': [0.907, 0.104, 1.002, 0.012, -0.001], // of 108
  'morning-rain': [1.115, 0.092, 1.676, 0.017, -0.001], // of 54
};
const LUMA = [0.3, 0.59, 0.11];
// A grade as the shaders take it: out = m·in + add, m a 3 × 3 matrix by
// columns.
export function graded([a, c, s, u, v]) {
  // To (Y, B − Y, R − Y) and back.
  const T = [LUMA, [-LUMA[0], -LUMA[1], 1 - LUMA[2]], [1 - LUMA[0], -LUMA[1], -LUMA[2]]];
  const back = [[1, 0, 1], [1, -LUMA[2] / LUMA[1], -LUMA[0] / LUMA[1]], [1, 1, 0]];
  const k = [a, s, s], o = [c, u, v];
  const M = back.map(r => [0, 1, 2].map(j => r.reduce((p, t, n) => p + t * k[n] * T[n][j], 0)));
  return { m: [0, 1, 2].flatMap(j => M.map(r => r[j])), add: back.map(r => r.reduce((p, t, n) => p + t * o[n], 0)) };
}

// The light of a sky (skyOf's): colours as [r, g, b] of 0..1.
// sun: towards the sun (x east, y north, z up); amb and norm: the light of a
// face is (amb + (1 − amb)·1.25·max(0, n·sun))·norm, so that flat ground is
// nearly as light at every hour (a low sun lights it less, and what faces
// the sun more), and the tint makes it warmer or darker.
// far: m, the most one sees; rain, wet: 0..1; clouds: how many and how
// grey; snow: the snow line (m); grade: its GRADE, as graded gives it.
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
  const tint = mix(t.tint, [1, 1, 1], w.grey * 0.7).map(v => v * w.dim);
  return {
    top, low, haze, sun, amb, norm, tint, sat: w.sat, far: w.far,
    rain: sky.weather === 'rain' ? 1 : 0, wet: sky.weather === 'rain' ? 1 : 0, fog: sky.weather === 'fog' ? 1 : 0,
    clouds: { n: { clear: 8, clouds: 22, fog: 4, rain: 24 }[sky.weather] ?? 8, grey: w.grey, warm: sky.time === 'evening' ? 1 : sky.time === 'morning' ? 0.5 : 0 },
    snow: snowLine(sky.season, sky.lat), grade: graded(GRADE[skyName(sky)]),
  };
}

// The light on a face with normal (nx, ny, nz), as lightOf gives it.
export const shade = L => (nx, ny, nz) => (L.amb + (1 - L.amb) * 1.25 * Math.max(0, nx * L.sun[0] + ny * L.sun[1] + nz * L.sun[2])) * L.norm;

// A colour [r, g, b] (0..255) in that light: tinted, and with less colour
// under a grey sky. For what is drawn without the GPU (view/world.js).
export function tone(L, c) {
  const y = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  return c.map((v, i) => Math.max(0, Math.min(255, (y + (v - y) * L.sat) * L.tint[i])));
}
