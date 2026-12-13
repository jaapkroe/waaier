// Browsers for the checks: playwright from wherever it is installed.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const { chromium } = (() => { for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(p); } catch { /* the next */ } } throw new Error('npm i playwright'); })();

// WAAIER_UI_PORT: another port, for checks that run beside others.
export const PORT = Number(process.env.WAAIER_UI_PORT) || 18111;
export const URL = `http://localhost:${PORT}/`;

// env: more settings for the server, as in waaier.env.
export async function serve(env = {}) {
  const s = spawn('go', ['run', './server', '-addr', `127.0.0.1:${PORT}`, '-web', 'web'], { stdio: 'inherit', detached: true, env: { ...process.env, ...env } });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(URL + 'api/health')).ok) break; } catch { await new Promise(r => setTimeout(r, 300)); } }
  return () => { try { process.kill(-s.pid); } catch { /* gone */ } };
}

export const launch = () => chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] });

// set: other settings to start with, as { world3d: false }.
export async function rider(browser, name, me = {}, { width = 390, height = 844, lang = 'nl', path = '', touch = true, set = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, locale: lang, permissions: ['camera', 'microphone'] });
  const errors = [];
  await ctx.addInitScript(([m, o]) => { for (const [k, v] of Object.entries({ me: m, ...o })) if (localStorage.getItem('waaier.' + k) === null) localStorage.setItem('waaier.' + k, JSON.stringify(v)); }, [{ name, ...me }, set]);
  await ctx.addInitScript(() => { const W = WebSocket; window.sockets = []; window.WebSocket = class extends W { constructor(...x) { super(...x); window.sockets.push(this); } }; });
  // Street photos come from outside: not here. What was asked is kept.
  const outside = [];
  await ctx.route(u => !/localhost/.test(u.hostname) && !u.protocol.startsWith('blob'), r => { outside.push(r.request().url()); r.abort(); });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e.stack || e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await page.goto(URL + path);
  return { page, errors, name, ctx, outside };
}

// The demo trainer, as a person switches it on.
export async function demo(page) {
  await page.evaluate(async () => { const { sensors } = await import('/js/ble/sensors.js'); const s = await import('/js/session.js'); sensors.startDemo({ ftp: s.myFtp(), maxhr: s.myMaxHr() }); });
}
export const legs = (page, watts) => page.evaluate(async w => { (await import('/js/ble/sensors.js')).sensors.demo.watts = w; }, watts);
export const peek = (page, fn) => page.evaluate(`(async () => { const { app } = await import('/js/main.js'); const { net } = await import('/js/net.js'); const { call } = await import('/js/call.js'); return (${fn})(app, net, call); })()`);
export const sleep = ms => new Promise(r => setTimeout(r, ms));
