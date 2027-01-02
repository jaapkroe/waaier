// The wide view: a tap on the left of the picture takes the camera back and up, over who
// rides behind me; a tap on a tile does not switch it. In 3D and in 2D. In 3D
// taps on the left go through all views outwards and on the right inwards, the camera gliding between them;
// a drag takes the camera round me, and a tap then straight again. And
// zen: the picture with the riders alone; and a 3D world that loses the GPU.
import assert from 'node:assert/strict';
import { unpack } from '../../web/js/engine/route.js';
import { ROADS, metreAt } from '../roads.mjs';
import { demo, launch, peek, rider, serve, skip, sleep, world } from './lib.mjs';

const stop = await serve();
const b = await launch();
const alpe = world('huez'), ALPE = unpack(ROADS.find(r => r.id === 'huez'));
const HAIRPIN = metreAt(ALPE, [45.0678, 6.04202]);
const until = async (what, fn, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
try {
  const r = await rider(b, 'Jaap', { ftp: 250 }, { set: { wideSaid: false, gearsSaid: false, hud: { names: 'all' }, ...(!alpe && { world3d: false }),
    solo: { plan: { mode: 'ride', route: 'huez', even: true, together: true, bots: 2 }, road: null, v: 2 } } });
  const { page } = r;
  await demo(page);
  // While the 3D world builds, a bar says how far it is; built, it goes.
  await page.evaluate(() => {
    window.bar = { seen: 0, most: 0 };
    new MutationObserver(() => {
      const el = document.querySelector('.loading');
      if (el) { window.bar.seen++; window.bar.most = Math.max(window.bar.most, +el.getAttribute('aria-valuenow')); }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-valuenow'] });
  });
  await page.getByRole('button', { name: /Alleen rijden/ }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  // The first ride with others, once it has begun (it waits for the 3D world, a minute at most): once, how to get it.
  await until('the tip', () => page.evaluate(() => /^Tik links op het beeld voor een wijder beeld/.test(document.getElementById('note').textContent)), 90000);
  // With a trainer that takes orders, once: shifting on the screen is off, and where it goes on.
  await until('the gears tip', () => page.evaluate(() => /^Schakelen op het scherm \(virtuele versnellingen\) staat uit\..*Instellingen, onder Rijden/.test(document.getElementById('note').textContent)), 12000);
  assert.equal(await page.evaluate(() => localStorage.getItem('waaier.gearsSaid')), 'true');
  console.log('ok  the first ride: how to get the wide view, then that shifting on the screen is off and where it goes on');
  if (!alpe) skip('huez', 'a bar while the 3D world builds');
  else {
    await until('the 3D world', () => page.evaluate(() => !!document.querySelector('canvas.world3d') && !!document.querySelector('canvas.world').riders), 30000);
    await until('the bar gone', () => page.evaluate(() => !document.querySelector('.loading')), 10000);
    const bar = await page.evaluate(() => window.bar);
    assert.ok(bar.seen > 0 && bar.most === 100, `the bar while it built, to 100%: ${JSON.stringify(bar)}`);
    console.log('ok  a bar while the 3D world builds, full when it is built, and then gone');
  }
  // Zen: over the picture nothing but its button (and the map's credit, at
  // its foot); no note, no word of the coach, no name over a rider, the
  // camera aimed at the whole picture. The ride goes on under it. Kept on
  // the device; Escape leaves it, but not the Escape that closes a sheet.
  await page.evaluate(() => {
    const fill = CanvasRenderingContext2D.prototype.fillText;
    window.texts = new Set();
    CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.texts.add(String(t)); return fill.call(this, t, ...a); };
  });
  const names = () => peek(page, app => { const n = new Set([...app.session.room.riders.map(r => r.name), 'Jij']); return [...window.texts].filter(t => n.has(t)); });
  const over = () => page.evaluate(() => {
    const keep = [...document.querySelectorAll('.ride > .scene, .zen-btn, .by')];
    return [...document.body.querySelectorAll('*')].filter(e => !keep.some(k => k.contains(e) || e.contains(k))
      && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0).map(e => e.className || e.tagName);
  });
  const meY = () => page.evaluate(() => document.querySelector('canvas.world').riders.find(x => x.id === 'me').y);
  const zen = page.getByRole('button', { name: 'Zen', exact: true });
  await until('a name over a rider', async () => (await names()).length > 0, 10000);
  const y0 = await meY();
  assert.equal(await zen.getAttribute('aria-pressed'), 'false');
  await zen.click();
  assert.equal(await zen.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => localStorage.getItem('waaier.zen')), 'true');
  const n0 = await peek(page, app => app.session.rec.samples.length);
  await peek(page, async () => {
    (await import('/js/ui.js')).note('Een melding');
    (await import('/js/screens/coach.js')).shout({ name: 'Coach', text: 'Sprint!' });
    window.texts.clear();
  });
  await sleep(2500);
  assert.deepEqual(await over(), [], 'nothing over the picture but the button');
  assert.deepEqual(await names(), [], 'no name over a rider');
  // Whose map the world, or the drawn road, is made from.
  assert.ok(await page.locator('.by').evaluate(e => e.textContent && e.getBoundingClientRect().bottom > innerHeight - 12), 'the credit at the foot of the picture');
  const y1 = await meY();
  // Some 65 px lower on this screen, less or more by a few as the ride gathers speed and the camera with it.
  assert.ok(y1 > y0 + 40, `the camera aims at the whole picture: I am drawn at ${Math.round(y1)} px, was ${Math.round(y0)}`);
  assert.ok(await peek(page, app => app.session.rec.samples.length) > n0, 'the ride is recorded on');
  // A sheet over zen (the back button: Stop riding?) closes with Escape; zen stays.
  await page.evaluate(() => history.back());
  await page.getByRole('dialog', { name: 'Stoppen met rijden?' }).waitFor();
  await page.keyboard.press('Escape');
  await until('the sheet closed', () => page.evaluate(() => !document.querySelector('dialog[open]')), 3000);
  assert.equal(await zen.getAttribute('aria-pressed'), 'true', 'Escape closed the sheet, not zen');
  await page.keyboard.press('Escape');
  assert.equal(await zen.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => localStorage.getItem('waaier.zen')), 'false');
  assert.ok((await over()).some(c => /\bdash\b/.test(c)), 'the numbers back');
  await zen.focus();
  await page.keyboard.press('Enter');
  assert.equal(await zen.getAttribute('aria-pressed'), 'true', 'on with the keyboard');
  await page.keyboard.press('Enter');
  assert.equal(await zen.getAttribute('aria-pressed'), 'false');
  console.log('ok  zen: the picture with the riders and the button alone, no note, word or name; the whole picture; recorded on; kept; '
    + 'Escape leaves it, after the one that closes a sheet; the keyboard too');
  // Held still: me at 150 m, one just ahead, one coming up 3 m behind me,
  // between me and the camera, and one 40 m behind.
  const still = () => peek(page, app => {
    const s = app.session;
    clearInterval(s.timer);
    Object.assign(s.ride, { d: 150, v: 0 });
    s.others = [{ id: 'bot0', d: 155, speed: 0, cadence: 80 }, { id: 'bot1', d: 110, speed: 0, cadence: 80 }, { id: 'bot2', d: 147, speed: 0, cadence: 80 }];
  });
  const drawn = () => page.evaluate(() => {
    const c = document.querySelector('canvas.world'), top = document.querySelector('.dash').getBoundingClientRect().top;
    const on = x => !!x && x.x > 0 && x.x < c.clientWidth && x.y > 0 && x.y < top;
    return { me: c.riders.find(x => x.id === 'me')?.k, behind: on(c.riders.find(x => x.id === 'bot1')), close: c.riders.some(x => x.id === 'bot2') };
  });
  // The camera glides: until it stands still, over three pictures that are drawn, however long those take here.
  const settled = async (p = page) => {
    await sleep(600);
    await p.evaluate(async () => {
      const c = document.querySelector('canvas.world');
      for (let was = c.riders, n = 0, t0 = Date.now(); n < 3 && Date.now() - t0 < 40000;) {
        await new Promise(res => setTimeout(res, 60));
        const now = c.riders;
        if (now === was) continue;
        const still = now.length === was.length && now.every((x, k) => Math.abs(x.x - was[k].x) < 0.6 && Math.abs(x.y - was[k].y) < 0.6 && Math.abs(x.k / was[k].k - 1) < 0.004);
        n = still ? n + 1 : 0;
        was = now;
      }
    });
  };
  const wide = page.getByRole('button', { name: 'Wijd beeld, ook wie achter je rijdt' });
  // A free spot on the left of the picture, with nothing over it, nor over the one as high on its right.
  const free = () => page.evaluate(() => {
    const scene = document.querySelector('.ride > .scene'), v = document.querySelector('.view').getBoundingClientRect(), [x, right] = [0.25, 0.75].map(k => v.left + v.width * k);
    for (let y = v.bottom - 20; y > v.top; y -= 10) if ([x, right].every(x => document.elementFromPoint(x, y) === scene)) return { x, y, right };
    return null;
  });
  for (const three of alpe ? [true, false] : [false]) {
    await still();
    await sleep(1500);
    const spot = await free();
    assert.ok(spot, 'a free spot on the picture');
    const near = await drawn();
    assert.equal(await wide.getAttribute('aria-pressed'), 'false');
    assert.equal(near.behind, false, 'the one 40 m behind is not in sight');
    assert.equal(near.close, true, 'the one 3 m behind me is drawn, in front of the camera');
    await page.touchscreen.tap(spot.x, spot.y);
    assert.equal(await wide.getAttribute('aria-pressed'), 'true');
    await settled();
    const far = await drawn();
    assert.ok(far.me < near.me / 3, `the camera further back: I am ${far.me.toFixed(1)} px a metre, was ${near.me.toFixed(1)}`);
    assert.equal(far.behind, true, 'the one 40 m behind is in sight');
    // In a hairpin: who rides round it behind me too, and I.
    const at = d => peek(page, `app => { const s = app.session; Object.assign(s.ride, { d: ${d}, v: 0 }); s.others = [{ id: 'bot0', d: ${d + 5}, speed: 0, cadence: 80 }, { id: 'bot1', d: ${d - 8}, speed: 0, cadence: 80 }]; }`);
    await at(HAIRPIN);
    await settled();
    const round = await page.evaluate(() => {
      const c = document.querySelector('canvas.world'), top = document.querySelector('.dash').getBoundingClientRect().top;
      const on = x => !!x && x.x > 0 && x.x < c.clientWidth && x.y > 0 && x.y < top;
      return { me: on(c.riders.find(x => x.id === 'me')), behind: on(c.riders.find(x => x.id === 'bot1')) };
    });
    assert.deepEqual(round, { me: true, behind: true }, 'in the hairpin, I and the one 8 m behind are in sight');
    // A group of three coming up 45 to 50 m behind: all of it in sight, none
    // under the profile or the numbers (Lotte's phone).
    await peek(page, 'app => { const s = app.session; Object.assign(s.ride, { d: 150, v: 0 }); s.others = [5, -45, -46, -50].map((x, i) => ({ id: "bot" + i, d: 150 + x, speed: 0, cadence: 80 })); }');
    await settled();
    const group = await page.evaluate(() => (document.querySelector('canvas.world').riders || []).filter(x => !['me', 'bot0'].includes(x.id)).map(x => {
      const el = document.elementFromPoint(x.x, x.y - (1.85 * x.k) / 2);
      return `${x.id} ${el && !el.closest('.course, .dash, .plan, .controls') ? 'seen' : 'under'}`;
    }).sort());
    assert.deepEqual(group, ['bot1 seen', 'bot2 seen', 'bot3 seen'], 'the group coming up behind');
    await at(150);
    await settled();
    // A tile is a tile: it does not switch.
    await page.locator('.faces button').first().click();
    await page.keyboard.press('Escape');
    assert.equal(await wide.getAttribute('aria-pressed'), 'true', 'a tile keeps its own function');
    // Keyboard too: the picture is the button. And kept on the device.
    assert.equal(await page.evaluate(() => localStorage.getItem('waaier.wide')), 'true');
    await wide.focus();
    // What goes onto the GPU from here on, in bytes.
    if (three) await page.evaluate(() => { const gl = document.querySelector('canvas.world3d').getContext('webgl2'), put = gl.bufferData; window.put = [];
      gl.bufferData = (to, data, ...more) => { window.put.push(data?.byteLength ?? data); return put.call(gl, to, data, ...more); }; });
    await page.keyboard.press('Enter');
    // In the 3D world the next is the view from my own bike, which the drawn road has not; then the usual one.
    if (three) {
      const bars = page.getByRole('button', { name: /^Vanaf de fiets/ });
      await bars.waitFor();
      assert.deepEqual(await page.evaluate(() => ['wide', 'bars'].map(k => localStorage.getItem('waaier.' + k))), ['false', 'true']);
      await sleep(1500);
      // My arms and bike as I see them were made before the ride: made now they would hold it up.
      const most = await page.evaluate(() => Math.max(0, ...window.put));
      assert.ok(most < 300e3, `made on the way: ${most} bytes`);
      await page.keyboard.press('Enter');
    }
    assert.equal(await wide.getAttribute('aria-pressed'), 'false');
    await settled();
    assert.equal((await drawn()).behind, false, 'back to the normal view');
    console.log(`ok  ${three ? '3D' : '2D'}: a tap on the picture gives the wide view, the one 40 m behind in sight, in a hairpin the one 8 m behind, `
      + `a group 45 to 50 m behind all of it; a tile does not switch; Enter ${three ? 'the view from my bike, and once more ' : ''}back`);
    if (three) {
      // A tap on the right comes nearer, on the left goes further out, and both go round. Onto my bike it is no cut: who rides 5 m
      // ahead grows a picture at a time; and there my own bars are drawn, not I as others see me.
      const views = () => page.evaluate(() => ['bars', 'wide'].filter(k => localStorage.getItem('waaier.' + k) === 'true').join() || 'usual');
      const place = await free(), on = side => page.touchscreen.tap(place[side], place.y);
      const sizes = page.evaluate(async () => {
        const c = document.querySelector('canvas.world'), out = [];
        for (const t0 = Date.now(); Date.now() - t0 < 25000 && out.length < 60;) {
          await new Promise(res => setTimeout(res, 20));
          const k = c.riders.find(x => x.id === 'bot0')?.k;
          if (k && k !== out.at(-1)) out.push(k);
          else if (out.length > 1 && Date.now() - (out.t || t0) > 6000) break;
          if (k !== out.was) { out.was = k; out.t = Date.now(); }
        }
        return [...out];
      });
      const seen = [];
      await on('right');
      seen.push(await views());
      const grew = await sizes;
      assert.ok(grew.length > 4 && grew.at(-1) > 1.3 * grew[0] && grew.every((k, i) => !i || k < grew[i - 1] * 1.6), `no glide: ${grew.map(k => k.toFixed(0))}`);
      for (const side of ['right', 'right', 'x', 'x', 'x']) { await on(side); seen.push(await views()); }
      assert.deepEqual(seen, ['bars', 'wide', 'usual', 'wide', 'bars', 'usual']);
      console.log(`ok  3D: a tap on the right comes nearer, on the left goes further out, both round; onto my bike in ${grew.length} pictures`);
      // Dragged a third of the picture aside, the camera goes round me: I stay where I was, the one ahead of me comes beside me, and no
      // view is changed; the next tap brings it back and changes none either, and with the arrow keys it goes round too.
      await still();
      await settled();
      const where = () => page.evaluate(() => Object.fromEntries(document.querySelector('canvas.world').riders.map(x => [x.id, x.x])));
      const { x, y } = await free(), w = page.viewportSize().width, x0 = await where(), aside = q => Math.abs(q.bot0 - q.me);
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 6; i++) await page.mouse.move(x + ((x < w / 2 ? 1 : -1) * i * w) / 18, y);
      await page.mouse.up();
      await settled();
      const x1 = await where();
      assert.ok(Math.abs(x1.me - x0.me) < 0.12 * w && aside(x1) > aside(x0) + 0.1 * w, `dragged: ${JSON.stringify(x0)}, then ${JSON.stringify(x1)}`);
      await page.touchscreen.tap(x, y);
      await sleep(1500);
      await settled();
      const x2 = await where();
      assert.ok(Object.keys(x0).every(k => Math.abs(x2[k] - x0[k]) < 4), `straight again: ${JSON.stringify(x2)}`);
      await wide.focus();
      for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
      await settled();
      assert.ok(aside(await where()) > aside(x0) + 0.05 * w, 'the arrow keys go round me too');
      await page.keyboard.press('Enter');
      await sleep(1500);
      await settled();
      assert.equal(await wide.getAttribute('aria-pressed'), 'false');
      assert.deepEqual(await page.evaluate(() => ['wide', 'bars'].map(k => localStorage.getItem('waaier.' + k))), ['false', 'false'], 'no other view');
      console.log('ok  3D: a drag, or the arrow keys, takes the camera round me; a tap brings it back and changes no view');
      await page.evaluate(() => localStorage.setItem('waaier.world3d', 'false'));
      await until('the drawn road', () => page.evaluate(() => !document.querySelector('canvas.world3d')), 5000);
    }
  }
  assert.deepEqual(r.errors, []);
  await r.ctx.close();

  if (!alpe) skip('huez', 'on its side, in 3D, round two hairpins');
  else {
    // On its side (844 × 390), in 3D, round two hairpins of the Alpe with a
    // group of six, in a wheel (41% out of the wind, the line over the road
    // shows; where one is, which takes that line there, is off): I, the one ahead and those behind lie under nothing over the
    // picture, the race then in one line, nor under the profile or that line.
    // Out of the wheel the line goes, and the camera stays where it is.
    const q = await rider(b, 'Jaap', { ftp: 250 }, { width: 844, height: 390,
      set: { wide: true, hud: { places: false }, solo: { plan: { mode: 'ride', route: 'huez', even: true, together: true, bots: 2 }, road: null, v: 2 } } });
    await demo(q.page);
    await q.page.getByRole('button', { name: /Alleen rijden/ }).click();
    await q.page.getByRole('button', { name: 'Start', exact: true }).click();
    await until('the 3D world, on its side', () => q.page.evaluate(() => !!document.querySelector('canvas.world3d') && !document.querySelector('.loading')
      && !!document.querySelector('canvas.world').riders), 60000);
    const line = () => q.page.locator('.shelter').evaluate(e => e.textContent);
    const seen = () => q.page.evaluate(() => document.querySelector('canvas.world').riders.map(x => `${x.id} ${Math.round(x.x)},${Math.round(x.y)}`).join(' '));
    for (const d of [HAIRPIN, metreAt(ALPE, [45.06614, 6.04329])]) {
      await peek(q.page, `app => { const s = app.session; clearInterval(s.timer); Object.assign(s.ride, { d: ${d}, v: 0, cf: 0.59, passing: false }); s.last = performance.now();
        s.others = [5, -8, -15, -25, -40].map((x, i) => ({ id: 'bot' + i, d: ${d} + x, speed: 0, cadence: 80, power: 200 })); }`);
      await until(`on its side in the hairpin at ${d}, all six drawn`, () => q.page.evaluate(() => document.querySelector('canvas.world').riders.length === 6), 60000);
      await settled(q.page);
      assert.match(await line(), /^41% uit de wind/, `on its side in the hairpin at ${d}, the line over the road`);
      const hid = await q.page.evaluate(() => (document.querySelector('canvas.world').riders || []).filter(x => {
        const y = x.y - (1.85 * x.k) / 2, el = document.elementFromPoint(x.x, y);
        return !el || !el.closest('.scene');
      }).map(x => x.id));
      assert.deepEqual(hid, [], `on its side in the hairpin at ${d}, under something`);
    }
    assert.equal(await q.page.locator('.race').evaluate(e => getComputedStyle(e).flexDirection), 'row', 'the race in one line');
    const was = await seen();
    await peek(q.page, 'app => { app.session.ride.cf = 1; }');
    await until('the line gone', async () => (await line()) === '', 3000);
    await sleep(1000);
    assert.equal(await seen(), was, 'the line went: the camera stays where it was');
    console.log('ok  on its side, 3D, round two hairpins, in a wheel: all six of us in the picture, under nothing, the line about the wind too; '
      + 'the race in one line; the line goes and the camera stays');
    // The phone takes the GPU from the page, as it does while the app is
    // away: the world is built anew, still in 3D. At once again: it is too
    // much for this phone, and the drawn road goes on.
    const lose = () => q.page.evaluate(() => {
      const c = document.querySelector('canvas.world3d');
      c.dataset.lost = 1;
      c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
    });
    const view = () => q.page.evaluate(() => localStorage.getItem('waaier.view'));
    await lose();
    await until('the 3D world again', () => q.page.evaluate(() => { const c = document.querySelector('canvas.world3d:not([data-lost])'); return c && !c.hidden && !document.querySelector('.loading'); }), 60000);
    assert.notEqual(await view(), '"2d"');
    await lose();
    await until('the drawn road', () => q.page.evaluate(() => !document.querySelector('canvas.world3d') && !document.querySelector('.dark3d')), 5000);
    assert.equal(await view(), '"2d"', 'and the next ride starts with it');
    console.log('ok  the GPU taken from the 3D world: it is built anew, once; taken again at once, the drawn road goes on');
    assert.deepEqual(q.errors, []);
    await q.ctx.close();
  }
} finally {
  await b.close();
  stop();
}
