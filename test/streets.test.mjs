// Which street a route rides (routes/streets.mjs), and where one is on it for
// the title over the profile (engine/names.js): on roads laid out here, and
// what web/roads has of our routes, at places one knows.
import assert from 'node:assert/strict';
import test from 'node:test';
import { along, steady } from '../routes/streets.mjs';
import { marks } from '../web/js/engine/lines.js';
import { markAt, streetAt } from '../web/js/engine/names.js';
import { build, unpack } from '../web/js/engine/route.js';
import { ROADS, metreAt } from './roads.mjs';

const M = 111195.08, LAT = 52, LON = 5, KX = M * Math.cos((LAT * Math.PI) / 180);
// A segment of Overture's, its line in m east and north of the route's start.
function road(line, names, more = {}) {
  const b = Buffer.alloc(9 + line.length * 16);
  b.writeUInt8(1, 0); b.writeUInt32LE(2, 1); b.writeUInt32LE(line.length, 5);
  line.forEach(([x, y], i) => { b.writeDoubleLE(LON + x / KX, 9 + i * 16); b.writeDoubleLE(LAT + y / M, 17 + i * 16); });
  return { subtype: 'road', class: 'residential', names, routes: null, geometry: new Uint8Array(b), ...more };
}
const named = (primary, common = null, rules = null) => ({ primary, common, rules });
const north = build('Noord', Array.from({ length: 201 }, (_, i) => ({ lat: LAT + (i * 10) / M, lon: LON, ele: 0 })));

test('the street under the route, not the one it crosses or the one beside it; a number where the road has no name', () => {
  const got = along([
    road([[0, 0], [0, 600]], named('Dorpsstraat')),
    road([[-300, 300], [0, 300], [300, 300]], named('Zijstraat')),
    road([[12, 0], [12, 600]], named('Ventweg')),
    road([[-200, 450], [200, 450]], named('Brug over de weg'), { class: 'motorway' }),
    // One road of two names, and in between of none: its number.
    road([[0, 600], [0, 1600]], named('Heuvelweg', null, [{ variant: 'common', language: null, value: 'Heuvelweg', between: [0, 0.4] },
      { variant: 'common', language: null, value: '東路', between: [0.7, 1] }]), { routes: [{ name: 'De lange weg (noord)', network: 'NL:N', ref: 'N375', between: null }] }),
    // The same name in another script elsewhere, with its English name.
    road([[500, 0], [500, 90]], named('東路', [['en', 'East Road']])),
    // A cycle path with no name beside a street, then alone.
    road([[0, 1600], [0, 1800], [0, 2010]], null, { class: 'cycleway' }),
    road([[9, 1600], [9, 1800], [300, 1800]], named('Laan')),
  ], north);
  const at = m => got.findLast(([from]) => m >= from)[1];
  assert.deepEqual(got.map(([, name]) => name), ['Dorpsstraat', 'Heuvelweg', 'N375', 'East Road', 'Laan', '']);
  assert.deepEqual([300, 450, 800, 1200, 1500, 1700, 1950].map(at), ['Dorpsstraat', 'Dorpsstraat', 'Heuvelweg', 'N375', 'East Road', 'Laan', '']);
});

test('a street of a few metres does not change the title and back', () => {
  const runs = (...list) => steady(list.flatMap(([name, m]) => Array(m / 10).fill(name)), 10);
  assert.deepEqual(runs(['A', 500], ['B', 90], ['A', 500]), [[0, 'A']]);
  assert.deepEqual(runs(['A', 500], ['B', 90], ['C', 500]), [[0, 'A'], [500, 'B'], [590, 'C']], 'on the way from one to another it is where one is');
  assert.deepEqual(runs(['A', 500], ['B', 30], ['C', 500]), [[0, 'A'], [530, 'C']]);
  assert.deepEqual(runs(['A', 500], ['', 300], ['A', 500]), [[0, 'A']], 'the map forgot its name for a while');
  assert.deepEqual(runs(['A', 500], ['', 300], ['B', 500]), [[0, 'A'], [500, ''], [800, 'B']]);
  assert.deepEqual(runs(['B', 30], ['A', 500], ['', 60]), [[0, 'A']]);
  assert.deepEqual(runs(['', 2000]), [[0, '']]);
});

test('each of our roads has its streets, from its start on, none after its end, and in letters we read', () => {
  for (const p of ROADS) {
    const list = p.around.streets, end = p.step * (p.lat.length - 1);
    assert.ok(list?.length && list[0][0] === 0, `${p.id}: no streets (node routes/routes.mjs)`);
    list.forEach(([from, name], i) => assert.ok(from < end && (!i || (from > list[i - 1][0] && name !== list[i - 1][1])) && /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u.test(name), `${p.id}: ${from} ${name}`));
  }
});

// Places of which one knows the street, by their place on earth.
test('at places one knows, the street is the one that lies there', () => {
  for (const [id, place, street] of [
    ['groesbeek', [51.8022, 5.9278], 'Zevenheuvelenweg'],
    ['amsterdam', [52.3601, 4.8854], 'Museumstraat'], // through the Rijksmuseum
    ['paris', [48.8696, 2.3083], 'Avenue des Champs-Élysées'],
    ['paris', [48.8638, 2.3322], 'Rue de Rivoli'],
    ['rome', [41.899, 12.4812], 'Via del Corso'],
    ['rome', [41.861, 12.5106], 'Via Appia Antica'],
    ['ronde', [50.8106, 3.5841], 'Koppenberg'],
    ['muur', [50.77157, 3.88834], 'Muur'], // van Geraardsbergen
    ['trouee', [50.39509, 3.41701], "Drève des Boules d'Hérin"], // the Trouée d'Arenberg
    ['campo', [43.31954, 11.32812], 'Via Santa Caterina'], // the last climb of the Strade Bianche
    ['sunmoon', [23.8467, 120.932], 'Zhongzheng Road'], // at Ita Thao
  ]) {
    const r = unpack(ROADS.find(o => o.id === id));
    assert.equal(streetAt(r, metreAt(r, place)), street, id);
  }
});

test('the climb, the sprint or the cobbles under way: on the way there, and of a loop past its line; none for who explores', () => {
  const r = unpack(ROADS.find(o => o.id === 'velodrome')), list = marks(r, 'FR'), cobbles = list.find(m => m.kind === 'cobbles');
  assert.equal(markAt(list, r, cobbles.from + 5), cobbles);
  assert.notEqual(markAt(list, r, cobbles.to + 5), cobbles);
  const up = unpack(ROADS.find(o => o.id === 'bedoin')), hills = marks(up, 'FR'), kom = hills.find(m => m.kind === 'kom');
  assert.equal(markAt(hills, up, kom.to - 5), kom);
  assert.equal(markAt(hills, up, 2 * up.total - kom.to + 5), undefined, 'not down it again');
  const lap = { ...north, loop: true, total: 2000 }, sprint = { kind: 'sprint', from: 1700, to: 2200 };
  assert.deepEqual([1600, 1800, 2100, 2300].map(d => markAt([sprint], lap, d)), [undefined, sprint, sprint, undefined]);
  assert.equal(markAt([{ kind: 'sprint', from: 1500, to: 2000 }], lap, -5), undefined, 'behind the line at the start, no sprint of a lap before');
  assert.equal(streetAt({ ...r, grows: 3 }, 500), '');
  assert.equal(streetAt(north, 500), '', 'a GPX of one\'s own has no names');
});
