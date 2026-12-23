import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const web = new URL('../web/', import.meta.url);

// Not the roads of the routes, nor the worlds: each is fetched when its
// route is chosen, and kept from then on.
test('the service worker keeps every file of the app', () => {
  const list = JSON.parse(/const FILES = (\[.*?\]);/s.exec(readFileSync(new URL('sw.js', web), 'utf8'))[1].replaceAll("'", '"').replace(/,\s*\]/, ']'));
  const files = readdirSync(web, { recursive: true }).filter(f => /\.(js|css|woff2|json|svg|webmanifest)$/.test(f) && !['sw.js', 'js/view/google.js'].includes(f)
    && !f.startsWith('roads/'));
  assert.deepEqual(list.sort(), ['/', ...files.map(f => '/' + f)].sort());
});

// The server bakes riders' own routes in its image, with the files the
// Containerfile copies to /bake: one the bake imports and it does not copy
// stops make image.
test('the image has every file the bake imports', () => {
  const root = new URL('../', import.meta.url), read = u => readFileSync(u, 'utf8'), files = new Set();
  const add = u => {
    if (files.has(u.href)) return;
    files.add(u.href);
    for (const [, f] of read(u).matchAll(/(?:from|import) '(\.[^']+)'/g)) add(new URL(f, u));
  };
  add(new URL('routes/bake.mjs', root));
  const copied = [...read(new URL('Containerfile', root)).matchAll(/^COPY (?!--)(.+) \/bake\/.*$/gm)].flatMap(m => m[1].split(' '));
  assert.ok(files.size > 5 && copied.length);
  assert.deepEqual([...files].map(f => f.slice(root.href.length)).filter(f => !copied.some(c => f === c || (c.endsWith('/') && f.startsWith(c)))), []);
});

// What the page loads before the home page shows: every file main.js imports,
// and what they do. Not what builds the 3D world (the worker's) nor what draws
// it (view/choice3d.js fetches that for a ride in 3D): an import of one of
// those puts all of it before the first screen of who rides in 2D too.
test('the home page and the drawn road load without the 3D world', () => {
  const all = new Set(), add = u => {
    if (all.has(u.href)) return;
    all.add(u.href);
    for (const [, f] of readFileSync(u, 'utf8').matchAll(/^(?:import|export)\s[^;]*?from '(\.[^']+)'/gm)) add(new URL(f, u));
  };
  add(new URL('js/main.js', web));
  const files = [...all].map(f => f.slice(web.href.length)), size = files.reduce((a, f) => a + readFileSync(new URL(f, web)).length, 0);
  assert.ok(files.includes('js/screens/ride.js') && files.includes('js/view/world.js'));
  assert.deepEqual(files.filter(f => /vendor|3d\.js|shaders|scenery|seen|landmarks|engine\/things/.test(f) && !['js/view/choice3d.js', 'js/view/rider3d.js'].includes(f)), []);
  assert.ok(size < 1.2e6, `${Math.round(size / 1000)} kB`);
});

// No build step and no linter, but at least each line of the app's code can
// be read without scrolling sideways.
test('no line in web/js is longer than 180 characters', () => {
  const js = new URL('js/', web);
  const long = readdirSync(js, { recursive: true }).filter(f => f.endsWith('.js')).flatMap(f => readFileSync(new URL(f, js), 'utf8')
    .split('\n').flatMap((l, i) => (l.length > 180 ? [`web/js/${f}:${i + 1} (${l.length})`] : [])));
  assert.deepEqual(long, []);
});
