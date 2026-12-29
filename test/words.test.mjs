import test from 'node:test';
import assert from 'node:assert/strict';

// The language comes from the store: a localStorage of our own.
const kept = {};
globalThis.localStorage = { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = String(v); }, removeItem: k => { delete kept[k]; } };
const { KEYS, word } = await import('../web/js/words.js');
const { LANGS, T, lang } = await import('../web/js/ui.js');
const { zone } = await import('../web/js/engine/workout.js');
const inLang = (l, fn) => { kept['waaier.lang'] = JSON.stringify(l); return fn(); };

test('each word is said in every language, line for line', () => {
  assert.ok(KEYS.length >= 15);
  for (const k of KEYS) {
    const said = Object.keys(LANGS).map(l => inLang(l, () => word(k)));
    assert.ok(said[0].length >= 3, `${k}: a name and at least two lines`);
    for (const one of said) {
      assert.equal(one.length, said[0].length, k);
      assert.ok(one.every(Boolean), k);
      for (const x of one.slice(1)) assert.match(x, /^[\p{Lu}0-9%‘„«].*[.!?]$/u, `${k}: a sentence, ${x}`);
    }
    said[0].slice(1).forEach((_, i) => assert.equal(new Set(said.map(one => one[i + 1])).size, 4, `${k} ${i + 1} is translated`));
  }
});

test('the words of the ride screen are all there', () => {
  for (const k of ['ftp', 'tss', 'if', 'np', 'pct', 'wkg', 'erg', 'zones', 'cadence', 'vam', 'even', 'draft', 'wind', 'echelon', 'company', 'level']) assert.ok(KEYS.includes(k), k);
});

test('the zones as explained are those the ride screen colours', () => {
  const said = inLang('nl', () => word('zones')[1]);
  const tops = [...said.matchAll(/tot (\d+)%/g)].map(m => +m[1] / 100);
  assert.deepEqual(tops, [0.55, 0.75, 0.9, 1.05, 1.2, 1.5]);
  tops.forEach((t, i) => { assert.equal(zone(t), i + 1); assert.equal(zone(t + 0.001), i + 2); });
});

// Who chose no language has the first of the browser's list that the app speaks, and English where it speaks none.
test('the language is the one chosen, else the first the browser asks for, else English', () => {
  const device = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const on = languages => { Object.defineProperty(globalThis, 'navigator', { value: { languages }, configurable: true }); return lang(); };
  delete kept['waaier.lang'];
  assert.deepEqual([['nl-BE'], ['en-GB', 'nl'], ['de-AT'], ['fr-CA'], ['fy', 'nl', 'en'], ['es-ES'], [], undefined].map(on), ['nl', 'en', 'de', 'fr', 'nl', 'en', 'en', 'en']);
  kept['waaier.lang'] = '"de"';
  assert.equal(on(['fr']), 'de');
  if (device) Object.defineProperty(globalThis, 'navigator', device); else delete globalThis.navigator;
});

// French has a space before ! ? : ; and inside its quotes: never the end of a line.
test('a French text keeps its marks on the line of their word', () => {
  assert.equal(inLang('fr', () => T('', '', '', 'Prêt ? « Oui » : à 7:30, 10 km !')), 'Prêt\u00a0? «\u00a0Oui\u00a0»\u00a0: à 7:30, 10 km\u00a0!');
  assert.deepEqual(['de', 'fr'].map(l => inLang(l, () => T('Ja', 'Yes'))), ['Yes', 'Yes'], 'English where there is no other yet');
});
