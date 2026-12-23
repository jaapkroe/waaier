// The Android app's probe on an emulator (docs/apps.md): the apk goes on the
// one adb sees, the network goes off, and app/probe.js rides in the page:
// it comes up, the shell answers it, and the demo trainer rides alone in a 3D
// world the app built. Then back: a sheet closes, at home the app goes away.
// The page is read over adb, as Chrome's inspector does, which an app
// without a server lets a computer do (MainActivity.kt).
//
//   node android/probe.mjs <apk> [folder for screenshots]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [apk, out = '.'] = process.argv.slice(2), APP = 'nl.yannie.waaier', PORT = 9222;
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 60000 }).trim();
const quiet = (...a) => { try { return adb(...a); } catch { return ''; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 60000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(500)) { const v = await fn(); if (v) return v; }
  throw new Error('never: ' + what);
}
const picture = name => { try { writeFileSync(`${out}/${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26, timeout: 30000 })); } catch (e) { console.log(`no picture ${name}: ${e.message}`); } };
const t0 = Date.now(), say = text => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s  ${text}`);
// The window the keys go to.
const front = () => /mCurrentFocus=(.*)/.exec(quiet('shell', 'dumpsys', 'window'))?.[1] || 'none';
const inFront = () => front().includes(APP);
// The app in front, opened again where it is not: from the home screen, as an
// emulator that has just started may show the app and give its keys to the
// home screen still, and then a start changes nothing.
async function show() {
  let last = '';
  await until('the app in front', async () => {
    if (inFront()) return true;
    last = front();
    adb('shell', 'input', 'keyevent', 'HOME');
    await sleep(1500);
    adb('shell', 'am', 'start', '-n', `${APP}/.MainActivity`);
    await sleep(2500);
    return inFront();
  }, 45000).catch(e => { throw new Error(`${e.message}, but ${last}; ${quiet('shell', 'dumpsys', 'window').match(/m(FocusedApp|TopFocusedDisplayId|CurrentFocus)=.*/g)?.join('; ')}`); });
}

// The page of the app, over the inspector's socket.
async function open() {
  const pid = await until('the app', () => quiet('shell', 'pidof', APP));
  await until('its inspector', () => quiet('shell', 'cat', '/proc/net/unix').includes(`webview_devtools_remote_${pid}`));
  adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
  const at = await until('its page', async () => {
    const list = await fetch(`http://localhost:${PORT}/json`).then(r => r.json()).catch(() => []);
    return list.find(p => p.type === 'page' && p.url.startsWith('https://appassets.androidplatform.net/'));
  });
  const ws = new WebSocket(at.webSocketDebuggerUrl), waiting = new Map();
  say(at.url);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = e => no(new Error('no inspector: ' + (e.message || e.error?.message || ''))); });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
    if (m.method === 'Runtime.exceptionThrown') console.log('page: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  };
  let n = 0;
  // An emulator that ended answers nothing more, and does not say so.
  const ask = (method, params = {}) => new Promise((ok, no) => {
    waiting.set(++n, ok);
    ws.send(JSON.stringify({ id: n, method, params }));
    setTimeout(() => no(new Error(`the page does not answer: ${method}`)), 60000).unref();
    ws.onclose = () => no(new Error('the page is gone'));
  });
  await ask('Runtime.enable');
  return {
    async run(expression) {
      const { result, error } = await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (error || result.exceptionDetails) throw new Error(error?.message || result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    },
    close: () => ws.close(),
  };
}

mkdirSync(out, { recursive: true });
try {
  adb('install', '-r', apk);
  // No network at all: riding alone needs none.
  adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable');
  adb('shell', 'settings', 'put', 'system', 'screen_off_timeout', '1800000');
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1'); // of the emulator's own apps, just started
  adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); // Android's own word on leaving the whole screen, once on each phone
  // A phone that has just started brings its home screen late, over an app opened before it.
  await until('the phone’s home screen', () => /launcher/i.test(front()), 60000).catch(e => say(`${e.message}, but ${front()}`));
  say(adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`).replace(/\s+/g, ' '));
  await sleep(1500);
  picture('start');
  const page = await open();
  say(await page.run('navigator.userAgent'));
  await until('the home screen', () => page.run("!!document.querySelector('.home .trainer')"));
  say('the home screen');
  picture('home');

  // Back closes a sheet, and at home puts the app away as it is.
  await page.run("document.querySelector('.home .trainer').click()");
  await until('a sheet', () => page.run("!!document.querySelector('dialog[open]')"));
  await show();
  adb('shell', 'input', 'keyevent', 'BACK');
  await until('back closing the sheet', () => page.run("!document.querySelector('dialog[open]')"), 10000).catch(e => { throw new Error(`${e.message}; in front: ${front()}`); });
  if (!inFront()) throw new Error('back left the app with a sheet open');
  adb('shell', 'input', 'keyevent', 'BACK');
  await until('back leaving the app', () => !inFront(), 10000);
  await show();
  if (!await page.run("!!document.querySelector('.home .trainer')")) throw new Error('the page started again');

  say('back closes a sheet, and leaves the app at home');

  // The ride.
  await page.run(readFileSync(fileURLToPath(new URL('../app/probe.js', import.meta.url)), 'utf8') + '\n;0');
  const said = await until('a word of the probe', () => page.run("document.getElementById('probe')?.textContent || ''"), 480000);
  say('the ride');
  picture('ride');
  if (!said.startsWith('probe: ok')) throw new Error(said);
  const bars = /type=statusBars[^\n]*?visible=(true|false)/.exec(quiet('shell', 'dumpsys', 'window', 'displays') + quiet('shell', 'dumpsys', 'window'))?.[1];
  const awake = /KEEP_SCREEN_ON/.test(quiet('shell', 'dumpsys', 'window', 'windows'));
  say(`status bar visible in the ride: ${bars}; screen kept on: ${awake}`);
  if (!awake) throw new Error('the screen may sleep in a ride');
  page.close();
  console.log(process.env.GITHUB_ACTIONS ? '::notice::' + said : said);
} catch (e) {
  picture('failed');
  console.log(quiet('logcat', '-d', '-v', 'brief').split('\n').filter(l => /chromium|AndroidRuntime|waaier|cr_/i.test(l)).slice(-80).join('\n'));
  console.log(`${process.env.GITHUB_ACTIONS ? '::error::' : ''}${e.message}`);
  process.exit(1);
}
