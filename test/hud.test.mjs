// What lies over the ride (web/js/hud.js): the choices kept, those of before
// it still read, the numbers in their places; and the looks' contrast.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const kept = { 'waaier.lang': '"nl"' };
globalThis.localStorage = { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = String(v); }, removeItem: k => { delete kept[k]; } };
const { FIELDS, PARTS, hud, nameShows, nextField, nextStat, setField, setHud, statOf } = await import('../web/js/hud.js');
const put = o => { for (const k of Object.keys(kept)) if (k !== 'waaier.lang') delete kept[k]; for (const [k, v] of Object.entries(o)) kept['waaier.' + k] = JSON.stringify(v); };

test('nothing chosen: all of the ride but the map and the meter, normal and see-through', () => {
  put({});
  assert.deepEqual(hud(), { riders: true, positions: true, numbers: true, workout: true, profile: true, places: true, map: false, meter: false,
    size: 'normal', look: 'clear', names: 'people', stat: '', fields: ['w', 'rpm', 'hr', 'kmh', 'km'] });
});

// The computer's riders have no name over them until chosen; a choice that is none of ours counts as none.
test('whose name stands over the riders', () => {
  const who = () => [{}, { bot: true }].map(r => nameShows(hud().names, r));
  put({});
  assert.deepEqual(who(), [true, false]);
  setHud({ names: 'all' });
  assert.deepEqual(who(), [true, true]);
  setHud({ names: 'none' });
  assert.deepEqual(who(), [false, false]);
  setHud({ names: 'x' });
  assert.deepEqual(who(), [true, false]);
});

// Until one chooses, a workout's tiles say how hard it is for each; a tap goes on from there, and holds in both.
test('what the riders’ tiles say, and a tap for the next', () => {
  put({});
  assert.deepEqual([statOf(false), statOf(true)], ['secs', 'pct']);
  assert.equal(nextStat(true)[0], 'secs');
  assert.equal(nextStat(true)[0], 'm');
  assert.deepEqual([statOf(false), statOf(true)], ['m', 'm']);
});

test('what was chosen before there was one key counts, until hud says otherwise', () => {
  put({ corner: true, resources: true, big: true, fields: { power: 'wkg', speed: 'vam', dist: 'clock' } });
  const { map, meter, size, fields } = hud();
  assert.deepEqual([map, meter, size, fields], [true, true, 'big', ['wkg', 'rpm', 'hr', 'vam', 'clock']]);
  setHud({ map: false, size: 'normal' });
  assert.deepEqual([hud().map, hud().meter, hud().size], [false, true, 'normal']);
});

test('a kept choice that is none of ours gives the first one', () => {
  put({ hud: { map: 'yes', size: 'huge', look: 'pink', stat: 'x', fields: ['time', '__proto__', 'hr', 'x'] } });
  assert.deepEqual([hud().map, hud().size, hud().look, hud().fields], [false, 'normal', 'clear', ['w', 'rpm', 'hr', 'kmh', 'km']], 'the large number is one that stays short');
});

test('a number shows once: picked where another has it, the two change places', () => {
  put({});
  setField(4, 'hr');
  assert.deepEqual(hud().fields, ['w', 'rpm', 'km', 'kmh', 'hr']);
  setField(1, 'w'); // the cadence can be the large one
  assert.deepEqual(hud().fields, ['rpm', 'w', 'km', 'kmh', 'hr']);
  setField(2, 'rpm'); // the distance cannot: another short one that shows nowhere
  assert.deepEqual(hud().fields, ['wkg', 'w', 'rpm', 'kmh', 'hr']);
});

test('a tap gives the next of its kind that shows nowhere, and round again', () => {
  put({});
  const all = FIELDS(), seen = [];
  for (let i = 0; i < 5; i++) { setField(4, nextField(4)); seen.push(hud().fields[4]); }
  assert.deepEqual(seen, ['time', 'clock', 'togo', 'up', 'km']);
  assert.ok(seen.every(f => all[f][3] === 'way'));
  assert.equal(nextField(1), undefined, 'of the cadence there is one');
  setField(3, 'time');
  assert.equal(nextField(4), 'clock', 'not what shows already');
});

test('every part and number says what it is, in every language', () => {
  const said = l => { kept['waaier.lang'] = `"${l}"`; return [PARTS().map(p => [p[1], p[2]]), Object.values(FIELDS()).map(f => f[0]), FIELDS().kmh[2]]; };
  const [nl, en, de, fr] = ['nl', 'en', 'de', 'fr'].map(said);
  kept['waaier.lang'] = '"nl"';
  assert.equal(nl[0].length, 8);
  assert.equal(nl[1].length, 17);
  assert.deepEqual([nl[2], en[2], de[2], fr[2]], ['32,4', '32.4', '32,4', '32,4'], 'the drawing writes a number as the ride does');
  nl[0].forEach(([name, what], i) => assert.ok(name && what && [en, de, fr].every(l => l[0][i][0] && l[0][i][1] && l[0][i][1] !== what)));
});

// The panes let the picture through: their text reads at 4.5:1 with the
// darkest and the lightest behind them. Small words as the rest.
test('the text of each look reads on its pane, whatever is behind it', () => {
  const css = readFileSync(new URL('../web/css/app.css', import.meta.url), 'utf8');
  const vars = block => Object.fromEntries([...block.matchAll(/--([\w-]+): ([^;]+);/g)].map(m => [m[1], m[2]]));
  const root = vars(/:root \{([^}]+)\}/.exec(css)[1]);
  const of = look => ({ ...root, ...vars(new RegExp(`\\[data-look=${look}\\][^{]*\\{([^}]+)\\}`).exec(css)[1]) });
  const hex = v => [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16));
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // Light and dark are for who finds the road behind the numbers in the way.
  for (const v of [root, of('dark')]) assert.ok(+v.glass.match(/[\d.]+/g)[3] >= 0.95, `all but solid: ${v.glass}`);
  for (const [look, v] of [['light', root], ['dark', of('dark')], ['clear', of('clear')]]) {
    const at = k => hex(v[k].startsWith('var(') ? v[v[k].slice(6, -1)] : v[k]);
    const [r, g, b, a] = v.glass.match(/[\d.]+/g).map(Number);
    for (const behind of [0, 255]) {
      const pane = [r, g, b].map(c => c * a + behind * (1 - a));
      assert.ok(ratio(at('ink'), pane) >= 4.5, `${look}: the ink over ${behind}: ${ratio(at('ink'), pane).toFixed(2)}`);
      if (look !== 'light' || behind) assert.ok(ratio(at('soft'), pane) >= 4.5, `${look}: small words over ${behind}: ${ratio(at('soft'), pane).toFixed(2)}`);
    }
    assert.ok(ratio([255, 255, 255], at('go')) >= 4.5, `${look}: white on a green button`);
    for (const bg of ['good-bg', 'near-bg', 'far-bg', 'paper']) assert.ok(ratio(at('ink'), at(bg)) >= 4.5, `${look}: the ink on ${bg}`);
  }
});
