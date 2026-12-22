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
// one sees at most (m), the light in the shade. How light and colourful the
// world looks in it is its GRADE.
const WEATHER = {
  clear: { grey: 0, sky: null, far: Infinity, amb: 0.62 },
  clouds: { grey: 0.75, sky: ['#a9b7c3', '#d4dbe0', '#d2d9dd'], far: 9000, amb: 0.8 },
  fog: { grey: 0.92, sky: ['#cfd6da', '#e4e8ea', '#e1e5e7'], far: 240, amb: 0.86 },
  rain: { grey: 0.9, sky: ['#d2d9df', '#b3bec6', '#b1bbc2'], far: 1600, amb: 0.84 },
};

// A sky's time of day and weather, as its picture and its grade are named;
// as lightOf, by day and clear when it is not one of them.
const skyName = sky => `${TIMES.includes(sky.time) ? sky.time : 'day'}-${WEATHERS.includes(sky.weather) ? sky.weather : 'clear'}`;
// The picture of the sky all the way round of a time of day and weather, as
// generate/skies.py makes it (docs/world3d.md, "The sky").
export const skyPicture = sky => `skies/${skyName(sky)}.webp`;

// The colour grade of each time of day and weather, as a camera has: what
// makes the world's own colours, lit, all together like photos of it
// (generate/grade.mjs; docs/generate.md, "The grade"). [a, c, s]: the
// lightness (LUMA) times a plus c, the colour around it times s; of N:
// fitted on N photos. The sky and the haze are of photos already, and have
// none.
export const GRADE = {
  'day-clear': [1.8, -0.236, 0.968], // of 138
  'day-clouds': [1.631, -0.236, 0.956], // of 138
  'day-fog': [0.905, 0.066, 0.786], // of 69
  'day-rain': [1.721, -0.216, 1.092], // of 122
  'evening-clear': [1.463, -0.163, 1.258], // of 128
  'evening-clouds': [1.7, -0.245, 1.025], // of 130
  'evening-fog': [1.177, -0.045, 0.856], // of 104
  'evening-rain': [1.8, -0.229, 1.107], // of 100
  'morning-clear': [1.416, -0.113, 1.323], // of 139
  'morning-clouds': [1.738, -0.277, 0.823], // of 69
  'morning-fog': [0.895, 0.083, 0.791], // of 108
  'morning-rain': [1.714, -0.2, 1.21], // of 54
};
// How much each of red, green and blue makes a colour light.
export const LUMA = [0.3, 0.59, 0.11];
// Above KNEE a graded colour comes ever more slowly nearer white, as on
// film, and never past it.
export const KNEE = 0.8;
// A colour [r, g, b] of 0..1 graded ([a, c, s] of GRADE); the 3D world's
// shaders do the same (view/world3d.js, GRADED).
export function graded([a, c, s], rgb) {
  const y = LUMA[0] * rgb[0] + LUMA[1] * rgb[1] + LUMA[2] * rgb[2];
  return rgb.map(v => s * v + (a - s) * y + c).map(g => Math.min(g, KNEE) + (1 - KNEE) * (1 - Math.exp(-Math.max(g - KNEE, 0) / (1 - KNEE))));
}

// The light of a sky (skyOf's): colours as [r, g, b] of 0..1.
// sun: towards the sun (x east, y north, z up); amb and norm: the light of a
// face is (amb + (1 − amb)·1.25·max(0, n·sun))·norm, so that flat ground is
// nearly as light at every hour (a low sun lights it less, and what faces
// the sun more), and the tint is the colour of the light.
// far: m, the most one sees; rain, wet: 0..1; clouds: how many and how
// grey; snow: the snow line (m); grade: its GRADE.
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
  return {
    top, low, haze, sun, amb, norm, tint, far: w.far,
    rain: sky.weather === 'rain' ? 1 : 0, wet: sky.weather === 'rain' ? 1 : 0, fog: sky.weather === 'fog' ? 1 : 0,
    clouds: { n: { clear: 8, clouds: 22, fog: 4, rain: 24 }[sky.weather] ?? 8, grey: w.grey, warm: sky.time === 'evening' ? 1 : sky.time === 'morning' ? 0.5 : 0 },
    snow: snowLine(sky.season, sky.lat), grade: GRADE[skyName(sky)],
  };
}

// The light on a face with normal (nx, ny, nz), as lightOf gives it.
export const shade = L => (nx, ny, nz) => (L.amb + (1 - L.amb) * 1.25 * Math.max(0, nx * L.sun[0] + ny * L.sun[1] + nz * L.sun[2])) * L.norm;

// A colour [r, g, b] (0..255) in that light: tinted and graded, as the 3D
// world has it. For what is drawn without the GPU (view/world.js).
export const tone = (L, c) => graded(L.grade, c.map((v, i) => (v / 255) * L.tint[i])).map(v => Math.max(0, v * 255));
