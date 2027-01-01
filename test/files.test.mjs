import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { SCHEDULES } from '../web/js/engine/schedule.js';
import { WORKOUTS } from '../web/js/engine/workout.js';

const web = new URL('../web/', import.meta.url);

// Not the roads of the routes, nor the worlds: each is fetched when its
// route is chosen, and kept from then on.
test('the service worker keeps every file of the app', () => {
  const list = JSON.parse(/const FILES = (\[.*?\]);/s.exec(readFileSync(new URL('sw.js', web), 'utf8'))[1].replaceAll("'", '"').replace(/,\s*\]/, ']'));
  const files = readdirSync(web, { recursive: true }).filter(f => /\.(js|css|woff2|json|svg|webmanifest)$|^riders\//.test(f) && !['sw.js', 'js/view/google.js'].includes(f)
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
  assert.ok(size < 1.5e6, `${Math.round(size / 1000)} kB`);
});

// No build step, and a linter for mistakes alone (make lint), but at least each line of the app's code can
// be read without scrolling sideways.
test('no line in web/js is longer than 180 characters', () => {
  const js = new URL('js/', web);
  const long = readdirSync(js, { recursive: true }).filter(f => f.endsWith('.js')).flatMap(f => readFileSync(new URL(f, js), 'utf8')
    .split('\n').flatMap((l, i) => (l.length > 180 ? [`web/js/${f}:${i + 1} (${l.length})`] : [])));
  assert.deepEqual(long, []);
});

// App Store Connect refuses an app that uses UserDefaults and does not say why
// in its privacy manifest.
test('the iPhone app says why it uses UserDefaults', () => {
  const ios = new URL('../ios/IndoorTourist/', import.meta.url);
  const uses = readdirSync(ios).some(f => f.endsWith('.swift') && readFileSync(new URL(f, ios), 'utf8').includes('UserDefaults'));
  assert.equal(readFileSync(new URL('PrivacyInfo.xcprivacy', ios), 'utf8').includes('NSPrivacyAccessedAPICategoryUserDefaults'), uses);
});

// How many arguments a call has, from just after its (; what stands in
// strings, templates and brackets is not counted.
function count(s, i) {
  let n = 1, deep = 0;
  const past = j => { // the end of the string or template that opens at j
    const q = s[j];
    for (j++; s[j] !== q; j++) {
      if (s[j] === '\\') j++;
      else if (q === '`' && s[j] === '$' && s[j + 1] === '{') for (j += 2; s[j] !== '}'; j++) j = skip(j);
    }
    return j;
  };
  const skip = j => { // the end of what opens at j, or j
    if ("'\"`".includes(s[j])) return past(j);
    if (!'([{'.includes(s[j])) return j;
    for (j++; !')]}'.includes(s[j]); j++) j = skip(j);
    return j;
  };
  for (; s[i] !== ')'; i++) if (s[i] === ',') { n++; deep = i; } else i = skip(i);
  return n - (s.slice(deep + 1, i).trim() ? 0 : 1);
}
test('every text of the app is there in each of its languages', () => {
  const js = new URL('js/', web);
  let n = 0;
  const short = readdirSync(js, { recursive: true }).filter(f => f.endsWith('.js') && f !== 'engine/landmarks.js').flatMap(f => {
    const s = readFileSync(new URL(f, js), 'utf8');
    return [...s.matchAll(/(?<![\w.$])T\((?!\.\.\.)/g)].filter(m => ++n && count(s, m.index + 2) !== 4).map(m => `web/js/${f}:${s.slice(0, m.index).split('\n').length}`);
  });
  assert.ok(n > 1500);
  assert.deepEqual(short, []);
  const own = [...WORKOUTS, ...SCHEDULES].flatMap(w => [w.name, w.about]);
  assert.deepEqual(own.filter(x => x && !(x.length === 4 && x.every(Boolean))), []);
});

// The docs: each file, picture and heading a link names is there, and each
// heading the code names, as docs/physics.md, "Racing".
test('what the docs link to and the code names in them is there', () => {
  const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');
  const git = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(f => existsSync(new URL(f, root)));
  const heads = f => [...read(f).replace(/^```.*?^```/gms, '').matchAll(/^#+ (.+)$/gm)].map(m => m[1].replace(/[`*]/g, ''));
  const anchor = t => t.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replace(/ /g, '-');
  const lost = [];
  for (const f of git.filter(x => x.endsWith('.md'))) {
    for (const [, to] of read(f).matchAll(/(?:\]\(|src="|href=")([^)"\s]+)/g)) {
      if (/^[a-z]+:/.test(to)) continue;
      const u = new URL(to, new URL(f, root)), file = u.pathname.slice(root.pathname.length);
      if (!existsSync(new URL(u.pathname, root)) || (u.hash && !heads(file).map(anchor).includes(decodeURIComponent(u.hash.slice(1))))) lost.push(`${f}: ${to}`);
    }
  }
  for (const f of git.filter(x => /(\.(js|mjs|go|py|md|yml|yaml|swift|java|kt|gradle|css|example|container|frag|vert|glsl)|Makefile|Containerfile)$/.test(x) && !x.startsWith('web/vendor/'))) {
    for (const [, doc, head] of read(f).matchAll(/((?:docs|routes)\/[a-z0-9A-Z]+\.md),[\s#/*]*"([^"]+)"/g)) {
      if (!existsSync(new URL(doc, root)) || !heads(doc).includes(head.replace(/\s*\n[\s#/*]*/g, ' '))) lost.push(`${f}: ${doc}, "${head}"`);
    }
  }
  assert.deepEqual(lost, []);
});
