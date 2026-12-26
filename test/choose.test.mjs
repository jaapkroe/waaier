import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { HARD, MORE, SORTS, TIMES, fitting, hardness, known, minutes, sorted, tonight } from '../web/js/engine/choose.js';
import { PARTS } from '../web/js/engine/lands.js';
import { speedAt } from '../web/js/engine/physics.js';
import { unpack } from '../web/js/engine/route.js';

const web = f => new URL('../web/' + f, import.meta.url), json = f => JSON.parse(readFileSync(web(f), 'utf8'));
const LIGHT = json('routes.json'), ME = { ftp: 240, kg: 75 }, by = (list, id) => list.find(x => x.id === id);

// The colours say something only when every step has its routes, and a rider
// agrees with the order of those they know.
test('how hard a route is: five steps, each with routes, the flat ones easy and the high passes brutal', () => {
  const of = Object.fromEntries(LIGHT.map(r => [r.id, hardness(r)]));
  assert.deepEqual(HARD.filter(k => Object.values(of).filter(v => v === k).length < 5), [], 'five routes or more in each');
  for (const id of ['boxmeer', 'amsterdam', 'depanne', 'borabora']) assert.equal(of[id], 0, id);
  for (const id of ['huez', 'bedoin', 'prato', 'riosa', 'teide']) assert.equal(of[id], 4, id);
  assert.ok(of.amstel < of.heuvelland && of.heuvelland < of.liege, 'one lap of the Amstel, five of its hills, the finale of Liège');
  assert.ok(hardness({ total: 20000, gain: 200 }) <= hardness({ total: 20000, gain: 500 }) && hardness({ total: 20000, gain: 200 }) <= hardness({ total: 60000, gain: 200 }));
});

// The list has heights at 61 points; the time it says is still that of the
// whole road, by the same forces.
test('about how long a route takes: the time of its whole road within an eighth, less for who is stronger', () => {
  for (const r of LIGHT) {
    const road = unpack(json(`roads/${r.id}.json`));
    let s = 0;
    for (let i = 1; i < road.n; i++) s += road.step / speedAt(0.75 * ME.ftp, (road.ele[i] - road.ele[i - 1]) / road.step, ME.kg);
    const min = minutes(r, ME);
    assert.ok(Math.abs(min - s / 60) <= Math.max(5, s / 480), `${r.id}: ${min} min, the road ${Math.round(s / 60)}`);
    assert.ok(minutes(r, { ftp: 330, kg: 75 }) <= min && minutes(r, { ftp: 150, kg: 75 }) >= min, r.id);
  }
});

test('what a rider knows of the routes: liked, timed, ridden', () => {
  const list = known(LIGHT, ME, { likes: ['huez'], book: { ronde: { secs: 4000, at: 1 }, 'liege:k1': { secs: 300, at: 1 } }, rode: new Set(['Paris']) });
  assert.deepEqual([by(list, 'huez').like, by(list, 'ronde').like], [true, false]);
  assert.deepEqual([by(list, 'ronde').best, by(list, 'huez').best], [4000, 0]);
  assert.deepEqual(['ronde', 'paris', 'liege', 'huez'].map(id => by(list, id).fresh), [false, false, true, true], 'a time on one climb of it is no time on the route');
  assert.equal(known(LIGHT, ME).length, LIGHT.length, 'for who has nothing yet');
});

test('only the routes that fit all that is asked for, in the order asked for', () => {
  const list = known(LIGHT, ME, { likes: ['huez', 'ronde'] }), ids = ask => fitting(list, ask).map(x => x.id).sort();
  assert.equal(ids({}).length, LIGHT.length);
  assert.equal(ids({ like: null, hard: null }).length, LIGHT.length, 'cleared: as if not asked');
  assert.deepEqual(ids({ like: true }), ['huez', 'ronde']);
  assert.deepEqual(ids({ like: true, kind: 'cobbles' }), ['ronde']);
  assert.deepEqual(ids({ here: ['prato', 'huez'], like: true }), ['huez']);
  assert.ok(fitting(list, { mood: 'sea', time: 60 }).every(x => x.r.mood.includes('sea') && x.min <= 60) && ids({ mood: 'sea', time: 60 }).length > 2);
  assert.equal(ids({ time: TIMES.at(-1) }).length + ids({ time: MORE }).length, LIGHT.length, 'longer than the longest: the others');
  for (const [sort, of] of Object.entries({ time: x => x.min, easy: x => x.hard, tough: x => -x.hard, long: x => -x.r.total, up: x => -x.r.gain })) {
    const v = sorted(list, sort).map(of);
    assert.ok(v.every((n, i) => !i || n >= v[i - 1]), sort);
  }
  assert.deepEqual(sorted(list, 'near').slice(0, 2).map(x => x.id).sort(), ['huez', 'ronde'], 'the liked ones first');
  assert.deepEqual(sorted(list, 'nothing we know').map(x => x.id), sorted(list, 'near').map(x => x.id));
  assert.equal(new Set(SORTS).size, 8);
});

test('three for tonight: one known, one new, one far, in the time there is; and three others each turn', () => {
  const list = known(LIGHT, ME, { likes: ['groesbeek'], book: { amsterdam: { secs: 3500 }, boxmeer: { secs: 320 } } });
  for (const time of [30, 45, 60, 90, MORE]) for (let turn = 0; turn < 12; turn++) {
    const three = tonight(list, time, turn);
    assert.equal(new Set(three.map(o => o.x.id)).size, 3, `${time}, ${turn}: three, none twice`);
    for (const { x, why, laps } of three) {
      assert.ok(time === MORE ? x.min >= 120 : laps ? Math.abs(laps * x.min - time) <= x.min / 2 + 0.5 : x.min <= time + 5, `${time}: ${x.id} takes ${x.min}`);
      if (why === 'known') assert.ok(x.like || x.best, x.id);
      if (why === 'far') assert.notEqual(x.part, 'europe');
      if (why === 'new') assert.ok(x.fresh);
    }
  }
  const [a, b] = [0, 1].map(turn => tonight(list, 60, turn).map(o => o.x.id));
  assert.ok(a.filter(id => b.includes(id)).length <= 1, `${a}, then ${b}`);
  // Who has not ridden yet, and who has ridden them all.
  assert.deepEqual(tonight(known(LIGHT, ME), 60).map(o => o.why), ['new', 'new', 'far']);
  assert.equal(tonight(known(LIGHT, ME, { rode: new Set(LIGHT.map(r => r.name)) }), 60).length, 3);
  assert.deepEqual(tonight([], 60), []);
});

// What the choice shows of a route is made beforehand: make previews.
test('each route has its picture, light, and lies where the globe has it', () => {
  const files = readdirSync(web('previews/')).sort();
  assert.deepEqual(files, LIGHT.map(r => `${r.id}.webp`).sort(), 'a picture for each route and no other: make previews IDS=<id>');
  for (const f of files) assert.ok(statSync(web('previews/' + f)).size < 80e3, `${f}: ${statSync(web('previews/' + f)).size} bytes`);
  for (const r of LIGHT) {
    const { lat, lon } = unpack(json(`roads/${r.id}.json`));
    assert.ok(Math.abs(r.at[0] - lat[0]) < 0.006 && Math.abs(r.at[1] - lon[0]) < 0.006, r.id);
  }
  assert.deepEqual([...new Set(known(LIGHT, ME).map(x => x.part))].sort(), [...PARTS].sort());
  assert.ok(existsSync(web('countries.json')));
});
