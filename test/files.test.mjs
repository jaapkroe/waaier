import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const web = new URL('../web/', import.meta.url);

test('the service worker keeps every file of the app', () => {
  const list = JSON.parse(/const FILES = (\[.*?\]);/s.exec(readFileSync(new URL('sw.js', web), 'utf8'))[1].replaceAll("'", '"'));
  const files = readdirSync(web, { recursive: true }).filter(f => /\.(js|css|woff2|json|svg|webmanifest)$/.test(f) && !['sw.js', 'js/view/google.js'].includes(f));
  assert.deepEqual(list.sort(), ['/', ...files.map(f => '/' + f)].sort());
});
