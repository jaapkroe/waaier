// Builds web/routes.json and web/roads/ from routes.txt and the GPX files
// here: node routes/routes.mjs. routes.json is light, what the route choice
// shows; each route's road (its points every 10 m, water and surface) is a
// file of its own, roads/<id>.json, fetched when the route is chosen.
// Every leg must be as long as its header says, end near the point asked
// (Valhalla moves it to the nearest road) and start where the last one ended:
// one wrong character in a shape moves everything after it.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { build, meters, pack, parseGpx, unpack } from '../web/js/engine/route.js';
import * as scenery from '../web/js/engine/scenery.js';
import { sketch } from '../web/js/engine/tiles.js';
import { around as make } from './around.mjs';
import { goUnder } from './under.mjs';

const NAMES = {
  zeeland: { name: 'Oosterscheldekering', smooth: 500, land: 'NL', hint: ['Vlak, en altijd wind', 'Flat, made for drafting'] },
  zevenheuvelen: { name: 'Zevenheuvelenweg', smooth: 250, land: 'NL', hint: ['Rondje Groesbeek en Berg en Dal', 'Rolling loop near Nijmegen'] },
  // The lap of the Dutch championship of 28 June 2026, as the organisers
  // (Omloop der Zevenheuvelen) published it, made with komoot.
  nk2026: { name: 'NK 2026', smooth: 100, gpx: 'nk2026.gpx', src: 'Omloop der Zevenheuvelen, komoot, © OpenStreetMap', land: 'NL', hint: ['De NK-ronde: Van Randwijckweg en Oude Holleweg', 'The 2026 nationals lap near Nijmegen'] },
  // Made with route.py: a loop through Sibbe, in and out by different roads.
  cauberg: { name: 'Cauberg en Sibbe', smooth: 200, gpx: 'cauberg.gpx', src: 'Overture Maps, © OpenStreetMap', land: 'NL', hint: ['Kort rondje, steile klim', 'Short loop, steep climb'] },
  posbank: { name: 'Posbank', smooth: 250, back: true, land: 'NL', hint: ['Op en neer, steeds opnieuw', 'Up and down, hill repeats'] },
  alpe: { name: 'Alpe d’Huez', smooth: 400, land: 'FR', hint: ['21 bochten omhoog', '21 hairpins to the top'] },
  // Made with route.py over the roads of Overture Maps.
  ballon: { name: 'Ballon d’Alsace', smooth: 500, gpx: 'ballon.gpx', src: 'Overture Maps, © OpenStreetMap', land: 'FR', hint: ['De Vogezen: de eerste berg van de Tour, 1905', 'The Vosges: the Tour’s first mountain, 1905'] },
  mook: { name: 'Sint Jansberg', smooth: 200, gpx: 'mook.gpx', src: 'Overture Maps, © OpenStreetMap', land: 'NL', hint: ['Rondje Mook, over de Sint Jansberg', 'A lap from Mook, over the Sint Jansberg'] },
  nijmegen: { name: 'Nijmegen, twee bruggen', smooth: 150, gpx: 'nijmegen.gpx', src: 'Overture Maps, © OpenStreetMap', land: 'NL', hint: ['Door de stad, over de Waal en terug', 'Through town, over the Waal and back'] },
  // Europe, each made with route.py over the roads of Overture Maps.
  kwaremont: { name: 'Kwaremont en Paterberg', smooth: 120, land: 'BE', hint: ['De kasseien van de Ronde van Vlaanderen', 'The cobbles of the Tour of Flanders'] },
  huy: { name: 'Mur de Huy', smooth: 120, land: 'BE', hint: ['De muur van de Waalse Pijl, langs de Maas', 'The wall of the Flèche Wallonne'] },
  ventoux: { name: 'Mont Ventoux', smooth: 500, land: 'FR', hint: ['Vanuit Bédoin naar de kale top', 'From Bédoin to the bare summit'] },
  arenberg: { name: 'Trouée d’Arenberg', smooth: 150, land: 'FR', hint: ['Parijs-Roubaix: kasseien door het bos', 'Paris–Roubaix: cobbles through the forest'] },
  angliru: { name: 'Angliru', smooth: 400, land: 'ES', hint: ['De steilste berg van de Vuelta', 'The Vuelta’s steepest climb'] },
  calobra: { name: 'Sa Calobra', smooth: 500, land: 'ES', hint: ['Mallorca: van de zee naar de Coll dels Reis', 'Mallorca: from the sea to the Coll dels Reis'] },
  stelvio: { name: 'Passo dello Stelvio', smooth: 500, land: 'IT', hint: ['Vanaf Trafoi, haarspeld na haarspeld', 'From Trafoi, hairpin after hairpin'] },
  strade: { name: 'Monte Sante Marie', smooth: 200, land: 'IT', hint: ['Strade Bianche: 11 km wit grind', 'Strade Bianche: 11 km of white gravel'] },
  furka: { name: 'Furkapass', smooth: 400, land: 'CH', hint: ['Vanaf Gletsch, langs de Rhônegletsjer', 'From Gletsch, past the Rhône Glacier'] },
  lavaux: { name: 'Lavaux', smooth: 200, land: 'CH', hint: ['Langs het meer, terug door de wijngaarden', 'By the lake, back through the vineyards'] },
  schauinsland: { name: 'Schauinsland', smooth: 300, land: 'DE', hint: ['Vanuit Freiburg het Zwarte Woud in', 'From Freiburg into the Black Forest'] },
  mosel: { name: 'Bernkastel-Kues', smooth: 250, land: 'DE', hint: ['Langs de Moezel en zijn wijnbergen', 'Along the Moselle and its vineyards'] },
  vrsic: { name: 'Vršič', smooth: 400, land: 'SI', hint: ['Haarspelden van kasseien, Julische Alpen', 'Cobbled hairpins in the Julian Alps'] },
  bled: { name: 'Bled', smooth: 200, land: 'SI', hint: ['Rondje meer, met eiland en burcht', 'Round the lake, its island and castle'] },
  glockner: { name: 'Großglockner', smooth: 400, land: 'AT', hint: ['Van Ferleiten naar de Edelweißspitze', 'From Ferleiten to the Edelweißspitze'] },
  kitzhorn: { name: 'Kitzbüheler Horn', smooth: 250, land: 'AT', hint: ['Kort en steil: 12% gemiddeld', 'Short and steep: 12% on average'] },
  // The rest of the world, two in each part, each made with route.py.
  patios: { name: 'Alto de Patios', smooth: 300, land: 'CO', hint: ['Vanuit Bogotá de Andes in, tot 3000 m', 'From Bogotá into the Andes, to 3000 m'] },
  chinesa: { name: 'Vista Chinesa', smooth: 200, land: 'BR', hint: ['Rio: door het regenwoud van Tijuca omhoog', 'Rio: up through the Tijuca rainforest'] },
  chapman: { name: 'Chapman’s Peak', smooth: 250, land: 'ZA', hint: ['Langs de kliffen boven de oceaan', 'Along the cliffs above the ocean'] },
  kigali: { name: 'Mur de Kigali', smooth: 120, land: 'RW', hint: ['Kasseien in Nyamirambo, 11% steil', 'Cobbles in Nyamirambo, 11% steep'] },
  azami: { name: 'Fuji Azami Line', smooth: 300, land: 'JP', hint: ['Naar het vijfde station van de Fuji', 'To Mount Fuji’s fifth station'] },
  japancup: { name: 'Japan Cup', smooth: 150, land: 'JP', hint: ['Over de Kogashi, als in de Japan Cup', 'Over the Kogashi, as in the Japan Cup'] },
  willunga: { name: 'Willunga Hill', smooth: 200, land: 'AU', hint: ['De klim van de Tour Down Under', 'The Tour Down Under’s climb'] },
  crown: { name: 'Crown Range', smooth: 400, land: 'NZ', hint: ['Langs de zigzag naar de hoogste pas', 'Up the zigzag to the highest pass'] },
  hawkhill: { name: 'Hawk Hill', smooth: 200, land: 'US', hint: ['Over de Golden Gate, dan omhoog', 'Over the Golden Gate, then up'] },
  montroyal: { name: 'Mont Royal', smooth: 150, land: 'CA', hint: ['Over de Mont Royal, als in de GP van Montréal', 'Over Mont Royal, as in the Montréal Grand Prix'] },
};
for (const id of ['kwaremont', 'huy', 'ventoux', 'arenberg', 'angliru', 'calobra', 'stelvio', 'strade', 'furka', 'lavaux', 'schauinsland', 'mosel', 'vrsic', 'bled', 'glockner', 'kitzhorn',
  'patios', 'chinesa', 'chapman', 'kigali', 'azami', 'japancup', 'willunga', 'crown', 'hawkhill', 'montroyal']) {
  Object.assign(NAMES[id], { gpx: `${id}.gpx`, src: 'Overture Maps, © OpenStreetMap' });
}

function decode(s) {
  const out = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let r = 0;
    let shift = 0;
    let b;
    do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << shift; shift += 5; } while (b >= 32);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < s.length) { lat += next(); lon += next(); out.push({ lat: lat / 1e6, lon: lon / 1e6 }); }
  return out;
}

const lines = readFileSync(new URL('./routes.txt', import.meta.url), 'utf8').split('\n').filter(l => l && !l.startsWith('# ') && !l.startsWith('#\n'));
const roads = {};
let bad = 0;
for (let i = 0; i < lines.length; i += 3) {
  const [, id, km, every, lat, lon] = lines[i].split(' ');
  const heights = lines[i + 1].split(',').map(Number);
  const pts = decode(lines[i + 2].replaceAll('\\\\\\\\', '\\'));
  let d = 0;
  pts.forEach((p, k) => {
    if (k) d += meters(pts[k - 1].lat, pts[k - 1].lon, p.lat, p.lon);
    const h = Math.min(heights.length - 1, d / every);
    const a = Math.floor(h);
    p.ele = heights[a] + ((heights[a + 1] ?? heights[a]) - heights[a]) * (h - a);
  });
  const end = pts[pts.length - 1];
  const miss = meters(end.lat, end.lon, +lat, +lon);
  const prev = roads[id]?.at(-1);
  const join = prev ? meters(prev.lat, prev.lon, pts[0].lat, pts[0].lon) : 0;
  const ok = Math.abs(d / 1000 - km) < 0.05 && miss < 200 && join < 2;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${id}: ${(d / 1000).toFixed(3)} km (${km}), ends ${Math.round(miss)} m from the point asked`);
  (roads[id] ||= []).push(...pts);
}
if (bad) process.exit(1);
for (const [id, m] of Object.entries(NAMES)) if (m.gpx) roads[id] = parseGpx(readFileSync(new URL(m.gpx, import.meta.url), 'utf8')).points;
const out = Object.entries(NAMES).map(([id, m]) => {
  const pts = m.back ? [...roads[id], ...roads[id].slice(0, -1).reverse()] : roads[id];
  // Where a router was sent to a point off the way, it rides there and back:
  // cut out (not the turn of an out-and-back route, which is longer).
  const r = build(m.name, pts, { smooth: m.smooth, spurs: 1000 });
  let top = 0;
  for (let i = 10; i < r.n; i++) top = Math.max(top, (r.ele[i] - r.ele[i - 10]) / (10 * r.step));
  console.log(`${id}: ${(r.total / 1000).toFixed(1)} km, ${r.gain} m up, steepest 100 m ${(top * 100).toFixed(1)}%, loop ${r.loop}`);
  // From the route's 3D world, on the route as the app unpacks it: water on
  // both sides and what stands round it (around.mjs), for the drawn road, and
  // the surface of the road, for its feel.
  const world = new URL(`../web/worlds/${id}.bin`, import.meta.url);
  let water, surface, around;
  if (existsSync(world)) {
    const b = gunzipSync(readFileSync(world));
    const w = scenery.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const lower = goUnder(w, unpack(pack(r)));
    if (lower) { r.ele = r.ele.map((z, i) => z - lower[i]); console.log(`${id}: ${Math.max(...lower).toFixed(1)} m down under a main road`); }
    const u = unpack(pack(r));
    water = scenery.waters(w, u);
    if (water.length) console.log(`${id}: water on both sides ${water.map(([a, b, k]) => `${a}–${b} m${k ? ' on piers' : ''}`).join(', ')}`);
    if (w.own?.length !== u.n) console.log(`${id}: the world has the road of another route (${w.own?.length} points, not ${u.n}): bake it again`);
    surface = scenery.surfaces(w, u);
    if (surface.length) console.log(`${id}: ${surface.map(([a, b, k]) => `${a}–${b} m ${k}`).join(', ')}`);
    around = make(w, u);
  } else {
    // The worlds are not in git (make worlds): without its world, what its
    // road has of it already.
    const was = new URL(`../web/roads/${id}.json`, import.meta.url);
    if (existsSync(was)) ({ water, surface, around } = JSON.parse(readFileSync(was, 'utf8')));
    console.log(`${id}: no world (make worlds), so its water, surface and surroundings as roads/${id}.json has them`);
  }
  const road = { ...pack({ ...r, src: m.src || '© OpenStreetMap', water }), surface: surface?.length ? surface : undefined, around };
  return { id, land: m.land, hint: m.hint, road };
});
// The choice: what the road unpacks to, so the numbers are the ones of the
// ride, its heights at SHAPE points for the small profile, and the road
// from above as a small drawing (sketch in web/js/engine/tiles.js).
const SHAPE = 61;
const dir = new URL('../web/roads/', import.meta.url);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir);
const light = out.map(({ id, land, hint, road }) => {
  writeFileSync(new URL(`${id}.json`, dir), JSON.stringify(road));
  const u = unpack(road);
  const k = Math.max(1, Math.round(100 / u.step));
  let steep = 0;
  for (let i = k; i < u.n; i++) steep = Math.max(steep, (u.ele[i] - u.ele[i - k]) / (k * u.step));
  const shape = Array.from({ length: SHAPE }, (_, i) => Math.round(u.ele[Math.round((i / (SHAPE - 1)) * (u.n - 1))]));
  return { id, land, hint, name: u.name, loop: u.loop, flat: u.flat, src: u.src, total: Math.round(u.total), gain: u.gain,
    steep: u.flat ? undefined : Math.round(steep * 1000) / 10, shape: u.flat ? undefined : shape, trace: sketch(u.lat.map((lat, i) => [lat, u.lon[i]])) };
});
writeFileSync(new URL('../web/routes.json', import.meta.url), JSON.stringify(light));
console.log(`routes.json ${JSON.stringify(light).length} bytes; roads/ ${readdirSync(dir).length} files`);
