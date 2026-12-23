// What a rider wears, as numbers (engine/kit.js): what a kit may be, the
// colours a group is told apart by, and a kit by chance.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CHOICES, COLOURS, DESIGNS, apart, gap, hexOf, hues, kitOf, looksOf, outfit, seeded, surprise } from '../web/js/engine/kit.js';

// The numbers are kept on devices and sent: the first eight colours are
// those there were before the wardrobe, in their order, and the server
// knows as many colours and designs as there are.
test('a kit is small numbers, the same on every device and at the server', () => {
  assert.deepEqual(COLOURS.slice(0, 8), ['#1f6feb', '#f08a24', '#1e9e6a', '#d6408a', '#7a4fd0', '#0f93a3', '#d9372c', '#8a5a2b']);
  assert.ok(COLOURS.every(c => /^#[0-9a-f]{6}$/.test(c)) && new Set(COLOURS).size === COLOURS.length);
  const go = readFileSync(new URL('../server/room.go', import.meta.url), 'utf8'), most = k => Number(new RegExp(`\\n\\t${k} += (\\d+)`).exec(go)?.[1]);
  assert.deepEqual([most('colours'), most('designs')], [COLOURS.length, DESIGNS.length]);
  assert.deepEqual(Object.keys(CHOICES), [...go.slice(go.indexOf('type kit struct')).split('}')[0].matchAll(/json:"(\w+),omitempty"/g)].map(m => m[1]), 'and the same names');
});

// Of a kit from elsewhere only what is known, each in its range; without
// one, or of an older app's rider, none, and a colour that is not there is
// the first.
test('a kit from elsewhere is only what is known of it', () => {
  assert.deepEqual(kitOf({ design: 4, second: 18, shorts: 0, helmet: 19, socks: -1, high: 2, bike: 1.5, cape: 3 }), { design: 4, second: 18, high: 2 });
  for (const x of [undefined, null, 5, 'rood', [], { __proto__: { design: 2 }, design: '3' }]) assert.deepEqual(kitOf(x), {});
  assert.deepEqual(looksOf(undefined), { woman: false, skin: 0, hair: 0, kit: {} });
  assert.deepEqual(looksOf({ woman: true, skin: 3, kit: { bike: 2 }, name: 'x', kg: 70 }), { woman: true, skin: 3, hair: 0, kit: { bike: 2 } }, 'no weight in it');
  assert.equal(hexOf(99), COLOURS[0]);
});

// In a group two in one jersey, or in two that look alike (navy and black),
// are told apart: the first has its jersey's colour on the dots, a later one
// that colour lighter or darker, also when three wear it, while who wears a
// colour of its own keeps it, wherever in the group. The same for the same
// group on every screen.
test('riders in the same jersey are told apart', () => {
  const far = all => Math.min(...all.flatMap((a, i) => all.slice(i + 1).map(b => gap(a, b))));
  for (let c = 0; c < COLOURS.length; c++) {
    const [a, b, d] = apart([c, c, c]);
    assert.equal(a, COLOURS[c]);
    assert.ok(far([a, b, d]) > 0.09, `three in ${COLOURS[c]}: ${b} ${d}`);
  }
  const [navy, black] = [COLOURS.indexOf('#1d2a44'), COLOURS.indexOf('#2b2f34')], two = apart([navy, black]);
  assert.ok(two[0] === COLOURS[navy] && two[1] !== COLOURS[black] && far(two) > 0.09);
  assert.deepEqual(apart([2, 2, 5]).filter((_, i) => i !== 1), [COLOURS[2], COLOURS[5]]);
  assert.deepEqual(apart([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), COLOURS.slice(0, 10), 'ten, each its own');
  const r = seeded('groups');
  let close = 0;
  for (let i = 0; i < 400; i++) if (far(apart(Array.from({ length: 10 }, () => Math.floor(r() * COLOURS.length)))) < 0.07) close++;
  assert.ok(close < 8, `${close} of 400 groups of ten have two that look alike`);
  const riders = [{ id: 'a', color: 2 }, { id: 'b', color: 2 }], of = hues(riders);
  assert.deepEqual([...of], [['a', COLOURS[2]], ['b', apart([2, 2])[1]]]);
  assert.equal(hues(riders.map(x => ({ ...x }))), of, 'kept while the group is the same');
  // Who coaches without a bike takes no rider's colour.
  const coached = hues([{ id: 'a', color: 2, watch: true }, { id: 'b', color: 2 }]);
  assert.deepEqual([coached.get('b'), coached.get('a')], [COLOURS[2], apart([2, 2])[1]]);
});

// Who is new is drawn by a number of their own from the first question on,
// kept with the first thing saved; who has a name from before is drawn by it still.
test('who is new has a seed, who has a name keeps the look it gives', async () => {
  const kept = {};
  globalThis.localStorage = { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: k => { delete kept[k]; } };
  const start = async n => (await import(`../web/js/store.js?${n}`));
  const first = await start(1), { seed } = first.me.kit;
  assert.ok(Number.isInteger(seed) && seed >= 1 && seed <= CHOICES.seed);
  first.saveMe({ name: 'Eva' });
  assert.deepEqual((await start(2)).me.kit, { seed });
  for (const me of [{ name: 'Jaap', kg: 75 }, { name: 'Jaap', kit: { design: 3 } }]) {
    kept['waaier.me'] = JSON.stringify(me);
    assert.deepEqual((await start(JSON.stringify(me))).me.kit, me.kit || {});
  }
});

// A kit by chance is whole and one a rider would wear: a second colour that
// stands out on the jersey and is no skin's, and shorts that are not light;
// all designs come by, and the jersey is one
// that nobody in the group has, while there is one.
test('a kit by chance goes together', () => {
  const r = seeded('surprise'), of = (kit, k) => COLOURS[kit[k] - 1], seen = new Set();
  for (let i = 0; i < 1500; i++) {
    const { color, kit } = surprise([1, 2, 3], r);
    assert.ok(color >= 0 && color < COLOURS.length && ![1, 2, 3].includes(color));
    assert.deepEqual(kitOf(kit), kit);
    assert.deepEqual([...Object.keys(kit), 'seed'], Object.keys(CHOICES), 'all but the number a rider is drawn by, which it keeps');
    assert.ok(gap(of(kit, 'second'), COLOURS[color]) > 0.22 && !['#8a5a2b', '#f8a5bd'].includes(of(kit, 'second')));
    assert.ok(!['#f4f4f2', '#f8a5bd', '#8a5a2b', '#8fd3e8', '#f2c230'].includes(of(kit, 'shorts')), of(kit, 'shorts'));
    seen.add(kit.design);
  }
  assert.equal(seen.size, DESIGNS.length);
  assert.equal(surprise(COLOURS.map((_, i) => i), r).color, 0, 'all taken: one all the same');
  assert.deepEqual(outfit(3, seeded('Wout')), outfit(3, seeded('Wout')));
});
