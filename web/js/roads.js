// The roads of our routes. routes.json, loaded at the start, is light: what
// the route choice shows. Each route's road (its points, water, surface and
// what stands round it) is a file of its own, roads/<id>.json, fetched when
// the route is chosen; the service worker keeps it from then on, for a ride
// without a network.
import { unpack } from './engine/route.js';

// The route of who has not chosen one yet.
export const FIRST = 'groesbeek';

// Our routes that went, by id: the name they had, for the times in the
// record book, and the route that took their place (one there is now), for
// who still has the old one in a plan. No id comes back for another road.
export const WENT = {
  alpe: { name: 'Alpe d’Huez', now: 'huez' },
  angliru: { name: 'Angliru', now: 'riosa' },
  arenberg: { name: 'Trouée d’Arenberg', now: 'velodrome' },
  azami: { name: 'Fuji Azami Line', now: 'fuji' },
  ballon: { name: 'Ballon d’Alsace', now: 'freiburg' },
  bled: { name: 'Bled', now: 'vevey' },
  calobra: { name: 'Sa Calobra', now: 'reis' },
  cauberg: { name: 'Cauberg en Sibbe', now: 'amstel' },
  chapman: { name: 'Chapman’s Peak', now: 'capetown' },
  chinesa: { name: 'Vista Chinesa', now: 'rio' },
  crown: { name: 'Crown Range', now: 'rotorua' },
  furka: { name: 'Furkapass', now: 'edelweiss' },
  glockner: { name: 'Großglockner', now: 'edelweiss' },
  hawkhill: { name: 'Hawk Hill', now: 'marin' },
  huy: { name: 'Mur de Huy', now: 'fleche' },
  japancup: { name: 'Japan Cup', now: 'fuji' },
  kigali: { name: 'Mur de Kigali', now: 'kigali2025' },
  kitzhorn: { name: 'Kitzbüheler Horn', now: 'edelweiss' },
  kwaremont: { name: 'Kwaremont en Paterberg', now: 'ronde' },
  lavaux: { name: 'Lavaux', now: 'vevey' },
  montroyal: { name: 'Mont Royal', now: 'montreal' },
  mook: { name: 'Sint Jansberg', now: 'groesbeek' },
  mosel: { name: 'Bernkastel-Kues', now: 'vevey' },
  nijmegen: { name: 'Nijmegen, twee bruggen', now: 'groesbeek' },
  nk2026: { name: 'NK 2026', now: 'groesbeek' },
  patios: { name: 'Alto de Patios', now: 'bogota' },
  posbank: { name: 'Posbank', now: 'veluwezoom' },
  roubaix: { name: 'Paris–Roubaix', now: 'velodrome' },
  schauinsland: { name: 'Schauinsland', now: 'freiburg' },
  stelvio: { name: 'Passo dello Stelvio', now: 'prato' },
  siena: { name: 'Strade Bianche', now: 'campo' },
  strade: { name: 'Monte Sante Marie', now: 'campo' },
  ventoux: { name: 'Mont Ventoux', now: 'bedoin' },
  vrsic: { name: 'Vršič', now: 'trollstigen' },
  willunga: { name: 'Willunga Hill', now: 'mclaren' },
  zeeland: { name: 'Oosterscheldekering', now: 'oosterschelde' },
  zevenheuvelen: { name: 'Zevenheuvelenweg', now: 'groesbeek' },
};
// The id of the route to ride for one named before.
export const nowOf = id => WENT[id]?.now || id;

// What a plan gets with one of ours (routes: routes.json's): the sky it proposes, what it is best known for or looks best
// in (its entry, routes/<id>.json), which no longer changes on the way. Nothing with another route: the sky stays.
export function skyWith(routes, id) {
  const r = routes.find(x => x.id === id);
  return r ? { sky: r.sky, changing: undefined } : {};
}

const asked = new Map(); // id → the promise of its road, packed, or of null
const got = new Map();

// The packed road of one of ours, when it is here; else null.
export const roadOf = id => got.get(id) || null;

// Fetches it, once. A fetch that failed (no network, a route that is gone)
// is tried again with again.
export function fetchRoad(id, again = false) {
  if (!asked.has(id) || (again && !got.has(id))) {
    asked.set(id, fetch(`roads/${encodeURIComponent(id)}.json`).then(r => (r.ok ? r.json() : null)).catch(() => null).then(p => {
      if (!unpack(p)) return null;
      got.set(id, p);
      return p;
    }));
  }
  return asked.get(id);
}
