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

// Safari on an iPhone, which has no Bluetooth, as no browser there has.
export const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

// THEME=dark or THEME=light: every page in that look; else the app's own
// default, Colour (retro).
export const LOOK = process.env.THEME ? { theme: process.env.THEME } : {};

// set: other settings to start with, as { world3d: false }. iphone: as Safari on an iPhone.
// The one-off tips (the wide view, the gears) count as seen, so they crowd
// out no other note.
export async function rider(browser, name, me = {}, { width = 390, height = 844, lang = 'nl', path = '', touch = true, set = {}, iphone = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, locale: lang, permissions: ['camera', 'microphone'],
    ...(iphone ? { userAgent: IPHONE } : {}) });
  if (iphone) await ctx.addInitScript(() => Object.defineProperty(navigator, 'bluetooth', { value: undefined }));
  const errors = [];
  await ctx.addInitScript(([m, o]) => { for (const [k, v] of Object.entries({ me: m, wideSaid: true, gearsSaid: true, ...o })) if (localStorage.getItem('waaier.' + k) === null) localStorage.setItem('waaier.' + k, JSON.stringify(v)); }, [{ name, ...me }, { ...LOOK, ...set }]);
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

// Rides on the device as if ridden: ten weeks of them, the FTP going up from
// a guess, and just now a VO2max workout on the Posbank, its last interval
// under target, with heart rate, cadence and the map. A record of a road too.
export const pastRides = page => page.evaluate(async () => {
  const { rides, store } = await import('/js/store.js');
  const { Recorder, stats } = await import('/js/engine/recorder.js');
  const { unpack, spot } = await import('/js/engine/route.js');
  const W = await import('/js/engine/workout.js');
  const DAY = 864e5;
  const keep = rec => rides.put({ id: rec.meta.start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, rec.meta.ftp) });
  for (let k = 0; k < 24; k++) {
    const ftp = k < 6 ? 180 : k < 14 ? 220 : 250;
    const rec = new Recorder({ start: Date.now() - (70 - k * 3) * DAY, ftp, est: k < 6, kg: 72, name: k % 3 ? 'Rustig samen' : 'Sweetspot 3×10', maxhr: 188 });
    for (let t = 0; t < 1800 + (k % 4) * 600; t++) {
      rec.add({ power: Math.round(ftp * (0.6 + 0.3 * Math.sin(t / 300) ** 2)) + (t % 997 < 5 ? 400 : 0), cadence: 88, hr: 130, v: 8, d: t * 8 });
      rec.samples.at(-1)[0] = t;
    }
    await keep(rec);
  }
  const road = unpack((await (await fetch('/routes.json')).json()).find(x => x.id === 'posbank'));
  const w = W.WORKOUTS.find(x => x.id === 'vo2');
  const rec = new Recorder({ start: Date.now() - 3600e3, ftp: 250, kg: 72, name: 'VO2max 5×3', road: road.name, maxhr: 188, lthr: 0, reps: W.intervals(w) });
  let [d, t] = [0, 0];
  w.steps.forEach((st, i) => {
    for (let k = 0; k < st.s; k++, t++) {
      const p = Array.isArray(st.p) ? st.p[0] + ((st.p[1] - st.p[0]) * k) / st.s : st.p;
      const aim = W.watts(250, p);
      const power = Math.max(0, aim + Math.round(Math.sin(t / 7) * 6) - (i === 9 ? 30 : 0));
      d += 5 + power / 60;
      const at = spot(road, d);
      rec.add({ power, cadence: 85 + (t % 10), hr: Math.round(100 + p * 60 + Math.min(20, k / 6)), v: 5 + power / 60, d, lat: at.lat, lon: at.lon, ele: at.ele, aim, step: i });
      rec.samples.at(-1)[0] = t;
    }
  });
  await keep(rec);
  store.set('records', { posbank: { secs: 1500, at: Date.now() - 9 * DAY }, 'posbank:k1': { secs: 400, at: Date.now() - 9 * DAY } });
  return rec.meta.start;
});
