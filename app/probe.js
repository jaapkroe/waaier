// The probe of the apps (docs/apps.md): run in the page as the app shows it,
// on GitHub's simulator (ios/UITests) and emulator (android/probe.mjs). What
// the shell added is there and answers; then a ride alone with the demo
// trainer, in a 3D world built by the app itself, or on the drawn road where
// probeSet says so; and in an app with a server, a group on it. What came of
// it is the text of #probe: "probe: ok" or "probe: failed", and what was
// found; the iPhone's shell gets it too, for its test.
(async () => {
  const line = document.createElement('p');
  line.id = 'probe';
  line.style.cssText = 'position:fixed;top:40%;left:0;right:0;z-index:2147483647;margin:0;background:#fff;color:#000;font-size:11px;pointer-events:none;overflow-wrap:anywhere';
  const say = text => { line.textContent = 'probe: ' + text; (document.querySelector('dialog[open]') || document.body).append(line);
    window.webkit?.messageHandlers?.indoorTourist?.postMessage({ op: 'probe', text: line.textContent }).catch(() => {}); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let doing = '';
  const until = async (what, fn, ms = 60000) => {
    doing = what;
    for (const t0 = performance.now(); performance.now() - t0 < ms; await sleep(100)) { const v = await fn(); if (v) return v; }
    throw new Error('never: ' + what);
  };
  const found = {};
  // Each time the browser took a canvas's GPU context away: when (ms from the page's start), and what the probe waited for.
  document.addEventListener('webglcontextlost', () => (found.lost ||= []).push([Math.round(performance.now()), doing]), true);
  // And why the page says that it has no 3D world (pickWorld in js/screens/ride.js).
  const warn = console.warn;
  console.warn = (...a) => { if (a[0] === '3D:') (found.said ||= []).push(String(a[1]).slice(0, 300)); warn.apply(console, a); };
  const press = (what, text, root = document) => until(what, () => {
    const b = [...root.querySelectorAll('button')].find(e => text.test(e.textContent) && e.checkVisibility());
    b?.click();
    return b;
  });
  try {
    await until('the home screen', () => document.querySelector('.home .trainer'));
    found.home = Math.round(performance.now()); // ms from the page's start
    found.bluetooth = await navigator.bluetooth.getAvailability().catch(e => e.message); // an emulator may have none
    found.has = [navigator.bluetooth.requestDevice, navigator.share, navigator.wakeLock.request, navigator.mediaDevices?.getUserMedia, crypto.subtle?.digest].map(f => typeof f).join();
    if (found.has !== Array(5).fill('function').join()) throw new Error('something is missing');
    const [{ app }, { me, saveMe, store, rides }, { net }, { profile }] = await Promise.all(['main', 'store', 'net', 'session'].map(f => import(new URL(`js/${f}.js`, document.baseURI).href)));
    Object.assign(found, { name: me.name, rides: (await rides.all()).length }); // what came along from the app before, and how (TakeOver.swift)
    if (globalThis.takeOver) found.before = globalThis.takeOver;
    if (globalThis.indoorTouristApp.server) {
      await until('the server', () => !app.config.offline);
      saveMe({ name: 'Probe' });
      net.join('', profile());
      found.group = await until('a group', () => net.code);
      net.leave();
      app.go('home');
    }
    saveMe({ name: 'Probe', ftp: 220, maxhr: 180 });
    for (const [k, v] of Object.entries(globalThis.probeSet || {})) store.set(k, v);
    store.set('solo', { plan: { mode: 'ride', route: globalThis.probeRoute || 'oosterschelde', even: true, together: false, bots: 2 }, road: null, v: 2 });
    // The demo trainer, as a person switches it on.
    document.querySelector('.home .trainer').click();
    (await until('the demo trainer', () => document.querySelector('dialog[open] :is([aria-label^="Proeftrainer"], [aria-label^="Demo trainer"])'))).click();
    await until('that closes the sheet', () => !document.querySelector('dialog[open]'));
    await press('riding alone', /^(Alleen rijden|Ride alone)/);
    await press('the start', /^Start$/, await until('the sheet', () => document.querySelector('dialog[open]')));
    const t0 = performance.now();
    await until('the ride', () => app.session);
    let world = null, gl = null, n = 0;
    if (store.get('world3d') !== false) {
      world = await until('the 3D world', () => {
        if (found.said) throw new Error('no 3D world');
        const w = document.querySelector('canvas.world3d');
        return w && !w.hidden && w;
      }, 240000);
      found.built = Math.round(performance.now() - t0);
      gl = world.getContext('webgl2');
      const x = gl.getExtension('WEBGL_debug_renderer_info');
      found.gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    }
    const d0 = app.session.ride.d, t1 = performance.now(), count = () => { n++; requestAnimationFrame(count); };
    count();
    await until('50 m ridden', () => app.session.ride.d - d0 > 50, 120000);
    found.fps = Math.round((n * 1000) / (performance.now() - t1));
    found.size = `${innerWidth}x${innerHeight}@${devicePixelRatio}`;
    found.edges = ['l', 't', 'r', 'b'].map(k => getComputedStyle(document.documentElement).getPropertyValue('--' + k)).join(' ');
    if (world && (world.hidden || !world.isConnected || gl.isContextLost())) throw new Error('the 3D world went away');
    say('ok ' + JSON.stringify(found));
  } catch (e) {
    say(`failed: ${e.message} ${JSON.stringify(found)}`);
  }
})();
