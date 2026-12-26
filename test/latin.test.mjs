// The names the app shows are in letters we read (engine/latin.js): what
// the rule makes of a name in each case, and that nothing of ours, on the
// roads of our routes, in their worlds or on the shops, is in another script.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { readable } from '../web/js/engine/latin.js';
import { LANDS, REGIONS, wordsOf } from '../web/js/engine/looks.js';
import { decode } from '../web/js/engine/scenery.js';
import { ROADS } from './roads.mjs';

const OURS = /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;

test('a name is said in Latin letters: as it is, its Latin part, in Dutch, in English, or spelt', () => {
  for (const [name, others, said] of [
    ['København', [['nl', 'Kopenhagen']], 'København'],                       // as its sign has it
    ['伊達邵 Ita Thao', [['en', 'Ita thao']], 'Ita Thao'],
    ['ኣስመራ Asmara أسمرة', null, 'Asmara'],
    ['ማይ ሓባር / Mai Habar ماء هابار', null, 'Mai Habar'],
    ['Hi Tea（嘆茶）', null, 'Hi Tea'],
    ['G321国道', null, 'G321'],
    ['東京', [['ja', '東京'], ['en', 'Tokyo'], ['nl', 'Tokio']], 'Tokio'],
    ['東京', [['ja-Latn', 'Tōkyō'], ['en', 'Tokyo']], 'Tokyo'],
    ['東京', [['ko', '도쿄'], ['ja-Latn', 'Tōkyō']], 'Tōkyō'],
    ['水社', undefined, 'Shuishe'],                                          // in a world made before
    ['Йошкар-Ола', [], 'Yoshkar-Ola'],
    ['Αθήνα', [], 'Athina'],
    ['無名', [['ko', '무명']], ''],                                          // nobody can say: no name rather than one not read
    ['A区', [], ''],
  ]) assert.equal(readable(name, others), said, name);
});

test('no name on our roads, in our worlds or on a shop is in another script, and each road keeps its signs', () => {
  for (const p of ROADS) {
    for (const [, name] of p.around.signs) assert.ok(name && OURS.test(name), `${p.id}: ${name}`);
    const file = new URL(`../web/worlds/${p.id}.bin`, import.meta.url);
    if (!['asmara', 'fuji', 'hafeet', 'sunmoon', 'yangshuo'].includes(p.id) || !existsSync(file)) continue;
    const b = gunzipSync(readFileSync(file)), { towns } = decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    assert.ok(towns.length && towns.every(t => t[2] && OURS.test(t[2])), `${p.id}: ${towns.map(t => t[2])}`);
  }
  for (const land in LANDS) for (const style in REGIONS) assert.ok(wordsOf(style, land).every(w => OURS.test(w)), `the shops of ${style} ${land}`);
});
