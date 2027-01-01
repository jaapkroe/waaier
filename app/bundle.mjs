// The web app as the iPhone and the Android app have it in them
// (docs/apps.md): web/ in build/app/, without what only a site needs, with
// what the shells add (bridge.js) and which server it asks (app.js for the
// page, app.json for the shells).
//
//   node app/bundle.mjs [--worlds] [--follow] [folder]
//
// APP_SERVER_WAAIER is the server's address, https://...; without it the app
// has no server and rides alone. It is a secret of the repository: it is
// never printed here. APP_BUILD is the build's number. --worlds: stop when
// a route has no 3D world (make worlds). --follow: when the address sends
// one on to another, that one: a page in an app may not be sent on.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), web = join(root, 'web');
const args = process.argv.slice(2), out = args.find(a => !a.startsWith('--')) || join(root, 'build', 'app');
const stop = why => { console.error('::error::' + why); process.exit(1); };

// https; http only for a server on one's own machine or network, to try things.
function address(v) {
  if (!v) return '';
  const u = URL.canParse(v) ? new URL(v) : null;
  const near = u?.protocol === 'http:' && /^(localhost|127\.|10\.|192\.168\.|.+\.local$)/.test(u.hostname);
  if (!u?.hostname || (u.protocol !== 'https:' && !near) || u.pathname !== '/' || u.search || u.hash || u.username) stop('APP_SERVER_WAAIER is not an https:// address of a server');
  return u.origin;
}
// GitHub's log shows neither the address nor the host's name by itself, whatever else would print it.
const hide = a => { if (a && process.env.GITHUB_ACTIONS) console.log(`::add-mask::${a}\n::add-mask::${new URL(a).hostname}`); };
let server = address((process.env.APP_SERVER_WAAIER || '').trim());
if (args.includes('--follow')) hide(server);
if (server && args.includes('--follow')) {
  const to = await fetch(server + '/api/health', { signal: AbortSignal.timeout(20000) }).then(r => r.ok && new URL(r.url).origin, () => null);
  hide(to);
  if (!to) console.log('::warning::the server does not answer from here: its address is taken as it is given');
  server = address(to || server);
}
const version = readFileSync(join(root, 'app', 'version.txt'), 'utf8').trim();
const about = { server, version, build: Number(process.env.APP_BUILD) || 0 };

// Not in an app: the service worker and the home screen's icons, and
// Google's street view, which wants a page of the site.
const SITE = ['sw.js', 'manifest.webmanifest', 'streetview.html', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'js/view/google.js'];
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(web, out, { recursive: true, dereference: true, filter: f => !SITE.includes(relative(web, f)) && !/(^|\/)\./.test(relative(web, f)) });
cpSync(join(root, 'app', 'bridge.js'), join(out, 'bridge.js'));
writeFileSync(join(out, 'app.json'), JSON.stringify(about) + '\n');
writeFileSync(join(out, 'app.js'), `// Which server this app asks: app/bundle.mjs.\nglobalThis.indoorTouristApp = ${JSON.stringify(about)};\n`);

// The modules main.js takes, and theirs: asked for all at once, not one
// after the other as each turns out to need the next.
const mods = new Set();
const add = f => {
  if (mods.has(f)) return;
  mods.add(f);
  for (const [, to] of readFileSync(join(web, f), 'utf8').matchAll(/^(?:import|export)[^;]*?from '(\.[^']+)'/gm)) add(normalize(join(dirname(f), to)));
};
add('js/main.js');

// What the server's header says for the site (cspFor in server/main.go),
// with the server it asks named; blob: for a file the bridge saves.
const other = server ? ` ${server} ${server.replace(/^http/, 'ws')} https://graph.mapillary.com https://api.panoramax.xyz` : '';
const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self'; " +
  `connect-src 'self' blob:${other}; img-src 'self' data: blob: https:${server.startsWith('http:') ? ' ' + server : ''}; ` +
  "media-src 'self' blob: mediastream:; frame-src 'none'; base-uri 'self'; object-src 'none'; form-action 'none'";
let page = readFileSync(join(web, 'index.html'), 'utf8');
const swap = (from, to) => { if (!page.includes(from)) stop(`web/index.html has no ${from}`); page = page.replace(from, to); };
swap('<meta charset="utf-8">\n', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n`);
swap('<link rel="manifest" href="manifest.webmanifest">\n', '');
swap('<link rel="apple-touch-icon" href="icon-192.png">\n', '');
swap('</head>', [...mods].map(f => `<link rel="modulepreload" href="${f}">\n`).join('') + '</head>');
swap('<script type="module"', '<script src="app.js"></script>\n<script src="bridge.js"></script>\n<script type="module"');
writeFileSync(join(out, 'index.html'), page);

const routes = JSON.parse(readFileSync(join(web, 'routes.json'), 'utf8')).map(r => r.id);
const none = routes.filter(id => !existsSync(join(out, 'worlds', id + '.bin')));
if (none.length && args.includes('--worlds')) stop(`no 3D world of ${none.join(', ')}: make worlds`);
const files = readdirSync(out, { recursive: true }).map(f => statSync(join(out, f))).filter(s => s.isFile());
console.log(`${out}: Indoor Tourist ${version} (${about.build}), ${server ? 'with a server' : 'without a server: it rides alone'}, ` +
  `${files.length} files, ${(files.reduce((n, s) => n + s.size, 0) / 1e6).toFixed(1)} MB, ${routes.length - none.length} of ${routes.length} worlds`);
