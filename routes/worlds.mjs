// How the worlds of the app's own routes are baked (routes/bake.mjs, with
// web/js/engine/bake.js), each by its id in web/routes.json: how far round
// the route (margin, m), the zoom of its heights, whether it has the
// mountains round (far: bake.js's ROUND), its region (style: looks.js's
// REGIONS), how far one sees (fog, m) and its signs ('bends': the Alpe's
// numbered hairpins; 'km': a post every kilometre of a climb).
export const WORLDS = {
  zeeland: { margin: 900, zoom: 14, far: false, style: 'coast', fog: 4500 },
  zevenheuvelen: { margin: 900, zoom: 14, far: false, style: 'nl', fog: 3500 },
  nk2026: { margin: 900, zoom: 14, far: false, style: 'nl', fog: 3500 },
  cauberg: { margin: 900, zoom: 14, far: false, style: 'marl', fog: 3500 },
  posbank: { margin: 900, zoom: 14, far: false, style: 'nl', fog: 3500 },
  alpe: { margin: 3000, zoom: 13, far: true, style: 'alps', fog: 14000, signs: 'bends km' },
  ballon: { margin: 3000, zoom: 14, far: true, style: 'vosges', fog: 9000, signs: 'km' },
  mook: { margin: 900, zoom: 15, far: false, style: 'nl', fog: 3500 },
  nijmegen: { margin: 900, zoom: 15, far: false, style: 'nl', fog: 3000 },
  kwaremont: { margin: 900, zoom: 15, far: false, style: 'flemish', fog: 3500 },
  huy: { margin: 900, zoom: 15, far: false, style: 'meuse', fog: 3000 },
  ventoux: { margin: 2500, zoom: 13, far: true, style: 'med', fog: 14000, signs: 'km' },
  arenberg: { margin: 900, zoom: 15, far: false, style: 'flemish', fog: 3500 },
  angliru: { margin: 2500, zoom: 14, far: true, style: 'asturias', fog: 9000, signs: 'km' },
  calobra: { margin: 2000, zoom: 14, far: true, style: 'mallorca', fog: 9000, signs: 'km' },
  stelvio: { margin: 2500, zoom: 13, far: true, style: 'tyrol', fog: 14000, signs: 'km' },
  strade: { margin: 1200, zoom: 14, far: false, style: 'med', fog: 6000 },
  furka: { margin: 2500, zoom: 13, far: true, style: 'tyrol', fog: 14000, signs: 'km' },
  lavaux: { margin: 1500, zoom: 15, far: true, style: 'vosges', fog: 12000 },
  schauinsland: { margin: 2000, zoom: 14, far: true, style: 'tyrol', fog: 6000, signs: 'km' },
  mosel: { margin: 1200, zoom: 15, far: false, style: 'mosel', fog: 4000 },
  vrsic: { margin: 2500, zoom: 13, far: true, style: 'tyrol', fog: 9000, signs: 'km' },
  bled: { margin: 1000, zoom: 15, far: true, style: 'tyrol', fog: 8000 },
  glockner: { margin: 2500, zoom: 13, far: true, style: 'tyrol', fog: 14000, signs: 'km' },
  kitzhorn: { margin: 2000, zoom: 14, far: true, style: 'tyrol', fog: 9000, signs: 'km' },
  patios: { margin: 2000, zoom: 14, far: true, style: 'andes', fog: 9000, signs: 'km' },
  chinesa: { margin: 1500, zoom: 15, far: true, style: 'rio', fog: 6000, signs: 'km' },
  chapman: { margin: 1500, zoom: 15, far: true, style: 'cape', fog: 9000 },
  kigali: { margin: 1000, zoom: 15, far: true, style: 'rwanda', fog: 4000 },
  azami: { margin: 2500, zoom: 14, far: true, style: 'japan', fog: 12000, signs: 'km' },
  japancup: { margin: 1200, zoom: 15, far: true, style: 'japan', fog: 5000 },
  willunga: { margin: 1500, zoom: 15, far: true, style: 'dry', fog: 9000 },
  crown: { margin: 2500, zoom: 13, far: true, style: 'otago', fog: 14000, signs: 'km' },
  hawkhill: { margin: 1500, zoom: 15, far: true, style: 'california', fog: 9000 },
  montroyal: { margin: 900, zoom: 15, far: false, style: 'america', fog: 4000 },
};

// Overture Maps' release, as server/overture.go's overtureRelease, and the
// heights: Terrarium tiles (Mapzen, AWS Open Data), as its terrarium.
export const RELEASE = '2026-11-18.0';
export const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
