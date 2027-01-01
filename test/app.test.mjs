// The web app as the phone apps have it in them (app/bundle.mjs, docs/apps.md).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const bundle = async (server, dir, more = [], env = {}) => {
  const p = spawn(process.execPath, ['app/bundle.mjs', dir, ...more], { cwd: new URL('..', import.meta.url),
    env: { ...process.env, GITHUB_ACTIONS: '', APP_SERVER_WAAIER: server, APP_BUILD: '12', ...env } });
  let said = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', b => { said += b; });
  return { status: await new Promise(ok => p.on('close', ok)), said };
};

// The address is a secret of the repository, whose logs anyone reads: not a
// word of it is printed, right or wrong. The page asks that server and no
// other, and has the bridge before its own scripts.
test('the app asks the server it was made for, and no log says which', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'indoor-tourist-bundle-'));
  try {
    const { status, said } = await bundle('  https://ride.secret.example/\n', dir), page = readFileSync(join(dir, 'index.html'), 'utf8');
    assert.equal(status, 0, said);
    assert.doesNotMatch(said, /secret/);
    const about = { server: 'https://ride.secret.example', version: read('app/version.txt').trim(), build: 12 };
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'app.json'), 'utf8')), about);
    assert.ok(readFileSync(join(dir, 'app.js'), 'utf8').includes(`globalThis.indoorTouristApp = ${JSON.stringify(about)};`));
    assert.match(page, /<script src="app\.js"><\/script>\s*<script src="bridge\.js"><\/script>\s*<script type="module" src="js\/main\.js">/);
    const csp = /Content-Security-Policy" content="([^"]*)"/.exec(page)[1];
    assert.match(csp, /connect-src 'self' blob: https:\/\/ride\.secret\.example wss:\/\/ride\.secret\.example /);
    assert.match(csp, /script-src 'self';/);
    assert.ok(page.indexOf('Content-Security-Policy') < page.indexOf('<link'), 'before anything is asked for');
    // What the page names is there, and what is for a site only is not.
    for (const [, f] of page.matchAll(/(?:href|src)="([^"/][^"]*)"/g)) assert.ok(existsSync(join(dir, f)), f);
    for (const f of ['sw.js', 'manifest.webmanifest', 'streetview.html']) assert.ok(!existsSync(join(dir, f)), f);
    assert.ok(page.includes('modulepreload" href="js/view/world.js"'));
    assert.ok(existsSync(join(dir, 'js/view/world3d.js')) && !page.includes('world3d.js'), 'the 3D world is in the app, and loads with a ride in it');
    for (const v of ['http://secret.example', 'secret.example', 'https://secret.example/indoor-tourist', 'https://me:secret@example.org']) {
      const r = await bundle(v, join(dir, 'x'));
      assert.equal(r.status, 1, v);
      assert.doesNotMatch(r.said, /secret/);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// A server that moved sends one on; a page in an app may not be sent on, so it
// gets the new address. On GitHub both are hidden in the log before anything
// else is said.
test('a server that moved: the app asks the new address, and both are hidden in the log', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'indoor-tourist-bundle-'));
  const now = createServer((q, r) => r.end('ok')), old = createServer((q, r) => { r.writeHead(302, { Location: `http://127.0.0.1:${now.address().port}${q.url}` }); r.end(); });
  for (const s of [now, old]) await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  const [was, is] = [`http://localhost:${old.address().port}`, `http://127.0.0.1:${now.address().port}`];
  try {
    const { status, said } = await bundle(was, dir, ['--follow'], { GITHUB_ACTIONS: 'true' });
    assert.equal(status, 0, said);
    assert.equal(JSON.parse(readFileSync(join(dir, 'app.json'), 'utf8')).server, is);
    const lines = said.trim().split('\n'), hidden = lines.filter(l => l.startsWith('::add-mask::')).map(l => l.slice(12));
    assert.deepEqual(hidden, [was, 'localhost', is, '127.0.0.1']);
    assert.doesNotMatch(lines.filter(l => !l.startsWith('::add-mask::')).join('\n'), /localhost|127\.0\.0\.1/);
  } finally { now.close(); old.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('without a server the app is made all the same, to ride alone', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'indoor-tourist-bundle-'));
  try {
    assert.equal((await bundle('', dir)).status, 0);
    assert.equal(JSON.parse(readFileSync(join(dir, 'app.json'), 'utf8')).server, '');
    assert.match(readFileSync(join(dir, 'index.html'), 'utf8'), /connect-src 'self' blob:;/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// What two places have to have the same: where the apps' pages come from is
// what the server lets in, and the shells' colours are the page's.
test('the shells and the server agree on the apps\' address, and the shells have the page\'s colours', () => {
  const origins = /appOrigins = \[\]string\{(.*?)\}/.exec(read('server/apps.go'))[1].match(/[a-z]+:\/\/[^"]+/g);
  assert.ok(read('ios/IndoorTourist/SiteFiles.swift').includes(`URL(string: "${origins[0]}/")`), origins[0]);
  assert.equal(origins[1], 'https://appassets.androidplatform.net', 'WebViewAssetLoader.DEFAULT_DOMAIN');
  assert.match(read('android/app/src/main/java/nl/yannie/waaier/Site.kt'), /HOST = WebViewAssetLoader\.DEFAULT_DOMAIN\n/);
  const css = k => new RegExp(`--${k}: #([0-9a-f]{6})`).exec(read('web/css/app.css'))[1];
  const swift = read('ios/IndoorTourist/IndoorTouristApp.swift'), hex = v => v.match(/../g);
  for (const [k, name] of [['sky', 'background'], ['ink', 'ink'], ['go', 'green']]) {
    const [r, g, b] = hex(css(k));
    assert.ok(swift.includes(`${name} = UIColor(red: 0x${r} / 255, green: 0x${g} / 255, blue: 0x${b} / 255`), `${name} is --${k}`);
  }
  const kotlin = read('android/app/src/main/java/nl/yannie/waaier/Look.kt'), look = read('android/app/src/main/res/values/look.xml');
  for (const k of ['sky', 'ink', 'go']) assert.ok(kotlin.includes(`${k.toUpperCase()} = 0xff${css(k)}`), `Look.${k}`);
  for (const k of ['sky', 'go']) assert.ok(look.includes(`<color name="${k}">#${css(k)}</color>`), k);
  assert.ok(look.includes(`<color name="icon">${/fill="(#[0-9a-f]{6})"/.exec(read('web/icon.svg'))[1]}</color>`), 'the icon');
  assert.ok(read('android/app/src/main/res/drawable/ic_front.xml').includes(`pathData="${/<path d="([^"]+)"/.exec(read('web/icon.svg'))[1]}"`), 'its strokes');
  const [r, g, b] = hex(css('sky').toUpperCase());
  assert.ok(read('ios/IndoorTourist/Assets.xcassets/LaunchBackground.colorset/Contents.json').includes(`"blue" : "0x${b}", "green" : "0x${g}", "red" : "0x${r}"`), 'the start screen is --sky');
});

// Android's tools refuse a comment with -- in it, but only on GitHub.
test('no comment in the Android app\'s XML has a --', () => {
  const files = readdirSync(new URL('../android/app/src/main/', import.meta.url), { recursive: true }).filter(f => f.endsWith('.xml'));
  assert.ok(files.length > 5);
  for (const f of files) for (const [, c] of read('android/app/src/main/' + f).matchAll(/<!--([\s\S]*?)-->/g)) assert.ok(!c.includes('--'), f);
});
