import test from 'node:test';
import assert from 'node:assert/strict';

// The language comes from the store: a localStorage of our own.
const kept = {};
globalThis.localStorage = { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = String(v); }, removeItem: k => { delete kept[k]; } };
const { KEYS, RIDE, word } = await import('../web/js/words.js');
const { zone } = await import('../web/js/engine/workout.js');
const inLang = (l, fn) => { kept['waaier.lang'] = JSON.stringify(l); return fn(); };

test('each word is said in Dutch and in English, line for line', () => {
  assert.ok(KEYS.length >= 15);
  for (const k of KEYS) {
    const [nl, en] = ['nl', 'en'].map(l => inLang(l, () => word(k)));
    assert.equal(nl.length, en.length, k);
    assert.ok(nl.length >= 3, `${k}: a name and at least two lines`);
    nl.forEach((x, i) => assert.ok(x && en[i], `${k} ${i}`));
    nl.slice(1).forEach((x, i) => assert.notEqual(x, en[i + 1], `${k} ${i + 1} is translated`));
    for (const x of [...nl.slice(1), ...en.slice(1)]) assert.match(x, /^[A-Z0-9%‘].*[.!?]$/, `${k}: a sentence, ${x}`);
  }
});

test('the words of the ride screen are all there', () => {
  for (const k of RIDE) assert.ok(KEYS.includes(k), k);
  for (const k of ['ftp', 'tss', 'if', 'np', 'pct', 'wkg', 'erg', 'zones', 'cadence', 'vam', 'even', 'draft', 'company', 'level']) assert.ok(KEYS.includes(k), k);
});

test('the zones as explained are those the ride screen colours', () => {
  const said = inLang('nl', () => word('zones')[1]);
  const tops = [...said.matchAll(/tot (\d+)%/g)].map(m => +m[1] / 100);
  assert.deepEqual(tops, [0.55, 0.75, 0.9, 1.05, 1.2, 1.5]);
  tops.forEach((t, i) => { assert.equal(zone(t), i + 1); assert.equal(zone(t + 0.001), i + 2); });
});
