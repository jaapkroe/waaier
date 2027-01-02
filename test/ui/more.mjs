// What group.mjs leaves out: a GPX file of one's own, a late rider, the app
// reloaded during a ride, a ride alone with a workout that waits, a race
// alone against company, kept together with company. About three minutes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crc } from '../../web/js/engine/fit.js';
import { asReal, demo, drag, launch, legs, peek, rider, serve, settings, sleep } from './lib.mjs';

const stop = await serve();
const b = await launch();
const all = [];
const until = async (what, fn, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
const gpx = `<gpx><trk><name>Mijn rondje</name><trkseg>${Array.from({ length: 200 }, (_, i) => `<trkpt lat="${51.8 + i * 0.0002}" lon="5.9"><ele>${10 + i * 0.6}</ele></trkpt>`).join('')}</trkseg></trk></gpx>`;
try {
  const a = await rider(b, '', { ftp: 0 });
  all.push(a);
  a.page.on('dialog', d => d.accept());
  // In colour, the page's own colours too, before the app says anything;
  // there is no other look to choose.
  assert.equal(await a.page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(239, 229, 207)');
  assert.equal(await a.page.evaluate(() => document.documentElement.dataset.theme), undefined);
  assert.equal(await a.page.locator('.look').count(), 0, 'no look button');
  console.log('ok  in colour, and no other look');
  // A new version of the server: the app, out of a ride and a room, loads
  // it when it comes back on the screen.
  let version = 'een';
  await a.page.route('**/api/config', async r => { const res = await r.fetch(); await r.fulfill({ response: res, json: { ...(await res.json()), version } }); });
  const heard = () => a.page.evaluate(async () => (await import('/js/main.js')).app.config.version);
  await a.page.reload();
  await until('the version', async () => (await heard()) === 'een');
  await a.page.evaluate(() => { window.before = true; });
  version = 'twee';
  await a.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await until('loaded again', async () => !(await a.page.evaluate(() => window.before)) && (await heard()) === 'twee');
  // The home screen says which version it is.
  await a.page.locator('.home-foot .version', { hasText: /^Indoor Tourist twee$/ }).waitFor();
  await a.page.unroute('**/api/config');
  await a.page.reload();
  console.log('ok  a new version is loaded by itself, and the home screen says which');
  // A page from before a deploy that hears only of the new version: the code of the 3D world, which comes as a ride is planned, does not
  // fit it (here a file without what that asks of it). The app loads itself again, once, and then has it.
  let old = true, loads = 0;
  await a.page.route('**/engine/world/camera.js', async r => (old ? r.fulfill({ contentType: 'text/javascript', body: (await (await r.fetch()).text()).replace('export function sights', 'function sights') }) : r.continue()));
  const plan = () => a.page.evaluate(async () => (await import('/js/view/choice3d.js')).load3d()).catch(() => null); // null: the page went
  await a.page.reload();
  a.page.on('load', () => loads++);
  await plan();
  await until('loaded again for the 3D world', async () => loads === 1);
  await a.page.waitForLoadState();
  assert.equal(await plan(), false, 'still the old file');
  await sleep(1000);
  assert.equal(loads, 1, 'not again and again');
  old = false;
  await a.page.evaluate(() => sessionStorage.clear());
  await a.page.reload();
  assert.equal(await plan(), true);
  await a.page.unroute('**/engine/world/camera.js');
  console.log('ok  a page from before a deploy loads itself again when the 3D world does not fit it, once');
  // A middle dot takes its room, so that the space after it shows: Overpass has it as an accent, of no width.
  assert.ok(await a.page.evaluate(async () => { await document.fonts.load('17px Overpass'); const g = document.createElement('canvas').getContext('2d'); g.font = '17px Overpass';
    return g.measureText('·').width; }) > 2);
  await a.page.getByRole('button', { name: /Samen rijden/ }).click();
  // The first time only, and no more than a first ride needs: how one rides
  // now, in plain words, gives a guess of the FTP that follows the weight; or
  // one's own FTP. The rest is in the settings.
  assert.deepEqual(await a.page.locator('dialog .field > b, dialog .field > span > b, dialog [role=radiogroup], dialog [role=switch]')
    .evaluateAll(l => l.map(e => e.getAttribute('aria-label') || e.textContent)), ['Naam', 'Je renner', 'Gewicht', 'Hoe fiets je nu?', 'Hoe fiets je nu?']);
  // The name typed changes nothing of the rider drawn.
  const drawn = () => a.page.evaluate(async () => {
    const [{ lookFor }, { looksOf }, { myName }, { me }] = await Promise.all(['/js/view/rider3d.js', '/js/engine/kit.js', '/js/session.js', '/js/store.js'].map(f => import(f)));
    const l = lookFor({ who: myName(), color: '#1f6feb', ...looksOf(me) });
    return JSON.stringify([l.wear, l.design, l.skin, l.hair, l.glasses, l.cut]);
  });
  const unnamed = await drawn();
  await a.page.getByPlaceholder('Je naam').fill('Jaap');
  assert.equal(await drawn(), unnamed);
  const said = () => a.page.locator('dialog p.hint[aria-live]').innerText();
  const mine = () => a.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.me')));
  assert.match(await said(), / 175 W/, '2.4 W/kg of 75 kg, to 25 W');
  await a.page.getByRole('button', { name: /^Gewicht \d/ }).click();
  await a.page.keyboard.type('61');
  await a.page.keyboard.press('Enter');
  assert.match(await said(), / 150 W/, 'lighter: less, but not in proportion');
  await a.page.getByRole('radio', { name: /^Getraind/ }).click();
  assert.match(await said(), / 200 W/);
  // A group hears no guess finer than 25 W: it comes from the weight, and
  // would give it back. The FTP is the one ridden by too, so that the watts
  // on ERG tell no more.
  assert.deepEqual(await a.page.evaluate(async () => {
    const s = await import('/js/session.js');
    const p = s.profile();
    return [p.ftp, p.est, p.maxhr, p.lthr, s.myFtp(), s.myMaxHr()];
  }), [200, true, 0, 0, 200, 185]);
  // What explains is behind the ? beside the name: of the weight, that it stays here. In the sheet itself nothing of it.
  const stays = a.page.getByText('Blijft op je toestel: een groep hoort hem niet.');
  assert.equal(await stays.count(), 0, 'no explanation in view');
  await a.page.getByRole('button', { name: 'Uitleg: Gewicht', exact: true }).click();
  await stays.waitFor();
  await a.page.keyboard.press('Escape');
  // A word explained where it stands, with a ?: the FTP; from there all the
  // words, each to tap, and not the list again from one of them.
  await a.page.getByRole('button', { name: 'Uitleg: FTP', exact: true }).click();
  await a.page.getByRole('dialog', { name: 'FTP', exact: true }).getByText(/een uur lang volhoudt/).waitFor();
  await a.page.getByRole('button', { name: 'Meer woorden' }).click();
  await a.page.getByRole('dialog', { name: 'Wat betekent wat?' }).getByRole('button', { name: /^FTP %-niveau/ }).click();
  const explained = a.page.getByRole('dialog', { name: 'FTP %-niveau' });
  await explained.getByText(/alleen eerlijk als ieders FTP klopt/).waitFor();
  assert.equal(await explained.getByRole('button', { name: 'Meer woorden' }).count(), 0);
  for (let i = 0; i < 3; i++) await a.page.keyboard.press('Escape');
  await a.page.getByText('Hoe fiets je nu?').waitFor();
  assert.equal(await a.page.locator('dialog[open]').count(), 1, 'back on the first questions');
  // No street photos asked for here: they are a choice of the picture, with the route.
  assert.equal(await a.page.getByRole('switch', { name: /^Straatfoto’s/ }).count(), 0);
  // Who knows their FTP types it: until then it is the guess still, and says so.
  await a.page.getByRole('radio', { name: /^Ik weet mijn FTP/ }).click();
  assert.equal(await a.page.getByRole('radio', { name: /^Ik weet mijn FTP/ }).getAttribute('aria-checked'), 'true');
  assert.match(await a.page.getByRole('button', { name: /^FTP \d/ }).innerText(), /^200 W\s+geschat$/);
  assert.equal((await mine()).ftp, 0, 'not an FTP of one’s own');
  await a.page.getByRole('button', { name: /^FTP \d/ }).click();
  await a.page.getByRole('textbox', { name: 'FTP' }).fill('210');
  // One tap ends the typing and opens the next number.
  await a.page.getByRole('button', { name: /^Gewicht \d/ }).click();
  await a.page.getByRole('textbox', { name: 'Gewicht' }).press('Escape');
  await a.page.getByRole('button', { name: 'FTP: minder' }).click();
  const m = await mine();
  assert.deepEqual([m.kg, m.level, m.ftp, m.maxhr], [61, 'fit', 205, 0]);
  await a.page.evaluate(() => localStorage.setItem('waaier.view', '"street"'));
  await a.page.getByRole('button', { name: 'Verder' }).click();
  const code = (await a.page.textContent('.code')).trim();
  await demo(a.page);
  await a.page.getByRole('button', { name: /Wijzig/ }).first().click();
  await a.page.getByRole('radio', { name: 'Eigen' }).click();
  await a.page.locator('input[type=file]').setInputFiles({ name: 'x.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx) });
  await until('the route', () => peek(a.page, '(app, net) => net.route?.name === "Mijn rondje" && net.room.plan.route === "gpx"'));
  await a.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('riding', () => peek(a.page, '(app) => app.session.ride.d > app.session.start + 90'), 40000);
  const c = await rider(b, 'Laat', { ftp: 200, street: 'open' }, { path: code, set: { view: 'street' } });
  all.push(c);
  await demo(c.page);
  await until('the late one is in the group, on the same road', () => peek(c.page, '(app) => app.session?.route.name === "Mijn rondje" && app.session.others.length === 1 && Math.abs(app.session.ride.d - app.session.others[0].d) < 15'));
  await sleep(1500);
  assert.deepEqual([...a.outside, ...c.outside], [], 'no photos of a GPX route: it may start at home');
  // The host's own GPX: the late rider rides it, but keeps no place of it, nor its name, for a Strava of hers.
  await until('her ride kept', () => peek(c.page, '(app) => app.session.rec.samples.length > 2'));
  assert.deepEqual(await peek(c.page, '(app) => { const s = app.session; const x = s.rec.samples.at(-1); return [s.foreign, x[6], x[7], x[8] > 0, s.rec.meta.road, s.rec.meta.name]; }'),
    [true, null, null, true, '', 'Groepsrit']);
  assert.ok(await peek(a.page, '(app) => !app.session.foreign && app.session.rec.samples.at(-1)[6] > 51'), 'the host keeps his own');
  console.log('ok  first questions: the level in plain words, the FTP it guesses, or one’s own, photos off unless chosen; own GPX without photos, and a late rider joins at the back of the group');
  const had = await peek(a.page, '(app) => app.session.rec.samples.length');
  await a.page.reload();
  await until('back in the ride, with the group', () => peek(a.page, '(app) => app.session?.others.length === 1 && Math.abs(app.session.ride.d - app.session.others[0].d) < 40'));
  assert.equal(await peek(a.page, '(app) => app.session.foreign'), false, 'his own GPX, after a reload too');
  const has = await peek(a.page, '(app) => app.session.rec.samples.length');
  assert.ok(has > had - 12 && has > 10, `${has} of ${had} seconds kept`);
  console.log(`ok  reloaded during the ride: back in it, ${has} of ${had} seconds kept`);

  // Afterwards, in the settings, in tabs: first the rider, drawn by their
  // name until they choose; chosen, a woman, a skin and a hair are kept and
  // go to the group with the rest of the profile.
  const v = await rider(b, 'Vast', { ftp: 250 });
  all.push(v);
  await v.page.getByRole('button', { name: /^Vast/ }).click();
  const tab = name => v.page.getByRole('radiogroup', { name: 'Instellingen' }).getByRole('radio', { name, exact: true });
  assert.deepEqual(await v.page.getByRole('radiogroup', { name: 'Instellingen' }).getByRole('radio').allInnerTexts(), ['Renner', 'Vorm', 'Rijden', 'Beeld', 'Scherm']);
  assert.equal(await tab('Renner').getAttribute('aria-checked'), 'true', 'the rider first');
  await v.page.getByRole('radio', { name: 'Huid, haar' }).click();
  const looks = () => v.page.evaluate(() => ['Je renner', 'Huid', 'Haar'].map(g => [...document.querySelectorAll(`[role=radiogroup][aria-label="${g}"] [aria-checked=true]`)]
    .map(e => e.getAttribute('aria-label') || e.textContent)));
  assert.deepEqual((await looks()).map(l => l.length), [1, 1, 1], 'one of each, by the name');
  await v.page.getByRole('radio', { name: 'Vrouw' }).click();
  await v.page.getByRole('radio', { name: 'Huid 6' }).click();
  await v.page.getByRole('radio', { name: 'Rood' }).click();
  assert.deepEqual(await looks(), [['Vrouw'], ['Huid 6'], ['Rood']]);
  assert.deepEqual(await v.page.evaluate(async () => {
    const { woman, skin, hair } = JSON.parse(localStorage.getItem('waaier.me')), p = (await import('/js/session.js')).profile();
    return [woman, skin, hair, p.woman, p.skin, p.hair];
  }), [true, 6, 7, true, 6, 7]);
  console.log('ok  the rider in the settings: by their name, or a woman, a skin and a hair, chosen, kept and in the profile to the group');
  // The FTP as one number, the level a plain choice; picked, the FTP is a
  // guess again, and says so.
  await tab('Vorm').click();
  const dial = v.page.getByRole('button', { name: /^FTP \d/ });
  assert.equal(await dial.innerText(), '250 W');
  assert.equal(await v.page.getByRole('radio', { checked: true, name: /Net begonnen|Af en toe|Getraind|Wedstrijd/ }).count(), 0, 'an FTP of one’s own: no level');
  assert.equal(await v.page.getByText('Hoe fiets je nu?').count(), 0, 'not the first questions');
  await v.page.getByRole('radio', { name: 'Wedstrijd' }).click();
  assert.match(await dial.innerText(), /^300 W\s+geschat$/, '3.9 W/kg of 75 kg, to 25 W');
  assert.equal(await v.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.me')).ftp), 0);
  // Typed past the most there is: that, and a word on why it is not what was typed.
  await dial.click();
  await v.page.keyboard.type('700');
  await v.page.keyboard.press('Enter');
  await v.page.getByText('Dit gaat van 50 tot 600.').waitFor();
  assert.equal(await dial.innerText(), '600 W');
  await v.page.getByRole('radio', { name: 'Wedstrijd' }).click();
  // A threshold not set: said in words, not a dash to read as a number. The maximum is a guess, of which a group hears nothing,
  // and the age is not asked: what one may guess by it is behind the ?.
  const unset = v.page.getByRole('button', { name: /^Drempelhartslag [^:]/ });
  assert.equal(await unset.getAttribute('aria-label'), 'Drempelhartslag niet ingevuld');
  assert.equal(await unset.locator('b').evaluate(e => getComputedStyle(e).textDecorationLine), 'none', 'no dotted line under it');
  assert.match(await v.page.getByRole('button', { name: /^Maximale hartslag \d/ }).innerText(), /^185\s+geschat$/);
  assert.equal(await v.page.getByText('Leeftijd', { exact: true }).count(), 0);
  await v.page.getByRole('button', { name: 'Uitleg: Maximum' }).or(v.page.getByRole('button', { name: 'Uitleg: Maximale hartslag' })).first().click();
  await v.page.getByText(/208 min 0,7 keer je leeftijd\. Ben je 30, dan is dat 187; met 40 is het 180/).waitFor();
  await v.page.keyboard.press('Escape');
  assert.deepEqual(await v.page.evaluate(async () => { const p = (await import('/js/session.js')).profile(); return [p.maxhr, p.lthr, 'age' in p]; }), [0, 0, false]);
  // What the last rides say (engine/numbers.js): with five of them and a maximum heart rate it is the FTP, until one is filled in, and it stays what was filled in.
  const after = n => v.page.evaluate(async n => {
    const { rides } = await import('/js/store.js'), { usual } = await import('/js/engine/stamina.js');
    for (let k = 1; k <= n; k++) {
      const id = Date.now() - k * 864e5, share = 0.6 + 0.07 * k;
      const samples = Array.from({ length: 1500 }, (_, i) => [i, 220 * share, 90, usual(share, 170), 9, i * 9, 0, 0, 0]);
      await rides.put({ id, meta: { start: id, name: 'x' }, samples, laps: [0], stats: {} });
    }
    await (await import('/js/main.js')).relearn();
  }, n);
  const level = v.page.getByRole('radiogroup', { name: 'Niveau' });
  await after(4);
  const says = v.page.getByRole('dialog', { name: 'Uit je laatste ritten' });
  const reads = async (text, name) => { await v.page.getByRole('button', { name }).click(); await says.getByText(text).waitFor(); await v.page.keyboard.press('Escape'); };
  await reads(/Vul daarvoor je maximale hartslag in\.$/, 'Uit je laatste ritten');
  await v.page.evaluate(async () => { const m = await import('/js/main.js'); m.changeMe({ maxhr: 189 }); await m.relearn(); });
  await reads(/^Nog te weinig ritten/, 'Uit je laatste ritten');
  assert.equal(await level.count(), 1);
  await after(5);
  await tab('Rijden').click();
  await tab('Vorm').click();
  const ftp = () => v.page.evaluate(async () => (await import('/js/session.js')).myFtp());
  const got = await ftp();
  assert.ok(got >= 210 && got <= 235, `${got}`);
  assert.match(await dial.innerText(), new RegExp(`^${got} W\\s+geschat$`));
  assert.equal(await level.count(), 0, 'no level to guess by any more');
  await dial.click();
  await v.page.keyboard.type('180');
  await v.page.keyboard.press('Enter');
  await v.page.getByRole('button', { name: /^Uit je laatste ritten: \d+ W/ }).click();
  await says.getByText('Je hebt zelf 180 W ingevuld. Dat blijft zo, tot je het hier verandert.').waitFor();
  assert.equal(await ftp(), 180);
  await says.getByRole('button', { name: `Volg mijn ritten: ${got} W` }).click();
  await says.getByText(`Je rijdt nu met ${got} W.`, { exact: false }).waitFor();
  assert.equal(await ftp(), got);
  // How the heart usually beats, shared only when asked: of rides of a heart with its threshold at 170, about that.
  assert.equal(await v.page.evaluate(async () => (await import('/js/session.js')).profile().beat), undefined);
  await says.getByRole('switch', { name: 'Mijn gewone hartslag delen' }).click();
  await says.getByText(/^De groep krijgt: 1[67]\d slagen rond je FTP\.$/).waitFor();
  await says.getByRole('switch', { name: 'Mijn gewone hartslag delen' }).click();
  await v.page.keyboard.press('Escape');
  await v.page.evaluate(async () => { const m = await import('/js/main.js'); m.changeMe({ maxhr: 0 }); await m.relearn(); });
  console.log('ok  the FTP of the last rides: from five on, until one is filled in, and back');
  // Zones of one's own: an edge takes the next along that it meets, a group hears them, zone 5 is the threshold; and back.
  const mineOf = () => v.page.evaluate(async () => { const p = (await import('/js/session.js')).profile(); return [p.pzones, p.hzones, p.lthr]; });
  assert.deepEqual(await mineOf(), [undefined, undefined, 0]);
  await v.page.getByRole('button', { name: 'Vermogenszones: Standaard' }).click();
  const zones = v.page.getByRole('dialog', { name: 'Vermogenszones' });
  await zones.getByRole('button', { name: /^2 Duur ≤ 75%/ }).click();
  await v.page.keyboard.type('92');
  await v.page.keyboard.press('Enter');
  assert.deepEqual((await mineOf())[0], [55, 92, 93, 105, 120, 150]);
  await v.page.keyboard.press('Escape');
  await v.page.getByRole('button', { name: 'Vermogenszones: Eigen' }).click();
  await zones.getByRole('button', { name: 'Terug naar standaard' }).click();
  await zones.getByRole('button', { name: /^2 Duur ≤ 75%/ }).waitFor();
  await v.page.keyboard.press('Escape');
  await v.page.getByRole('button', { name: 'Hartslagzones: Standaard' }).click();
  await v.page.getByRole('dialog', { name: 'Hartslagzones' }).getByRole('button', { name: '4 Drempel: meer' }).click();
  await v.page.keyboard.press('Escape');
  assert.deepEqual(await mineOf(), [undefined, [111, 130, 148, 168], 168]);
  // The threshold heart rate says what it is, and its ? how to find it.
  await v.page.getByRole('button', { name: 'Uitleg: Drempelhartslag' }).click();
  await v.page.getByRole('dialog', { name: 'Drempelhartslag' }).getByText(/De gemiddelde hartslag van de laatste 20 minuten is je drempel/).waitFor();
  await v.page.keyboard.press('Escape');
  // The ? beside a switch explains it, and leaves the switch as it was: the
  // switch's row is its target, and lies under the ?.
  await tab('Rijden').click();
  await v.page.getByRole('button', { name: 'Uitleg: Virtuele versnellingen' }).click();
  await v.page.getByRole('dialog', { name: 'Virtuele versnellingen' }).getByText(/^Voor een trainer met één tandwiel/).waitFor();
  await v.page.keyboard.press('Escape');
  const gears = v.page.getByRole('switch', { name: 'Virtuele versnellingen' });
  assert.equal(await gears.getAttribute('aria-checked'), 'false', 'the ? does not turn it on');
  await v.page.locator('.toggle', { has: gears }).click({ position: { x: 8, y: 8 } });
  assert.equal(await gears.getAttribute('aria-checked'), 'true', 'the rest of the row does');
  await gears.click();
  console.log('ok  the settings afterwards, in tabs: the FTP one number, the level one plain choice that guesses it again; the threshold heart rate explained');
  // Another language, a tap beside the settings on the home screen, which
  // shows the language it is in, and one of the four, each by its own name:
  // the screen anew, the page is not reloaded,
  // so the demo trainer stays on; kept for the next time. The settings hold
  // no language, nor help. By keyboard the focus stays on the button, also
  // once the open rides came.
  assert.equal(await v.page.getByRole('radio', { name: 'English' }).count(), 0, 'no language in the settings');
  assert.equal(await v.page.getByRole('button', { name: /Wat betekent wat/ }).count(), 0, 'no help in the settings');
  await v.page.keyboard.press('Escape');
  await demo(v.page);
  const speak = v.page.locator('.home-head .lang');
  assert.equal(await speak.innerText(), 'NL');
  const opened = v.page.waitForResponse(r => r.url().endsWith('/api/open'));
  await v.page.getByRole('button', { name: 'NL, Taal' }).focus();
  await v.page.keyboard.press('Enter');
  const langs = v.page.getByRole('dialog', { name: 'Taal' }).getByRole('radio');
  assert.deepEqual(await langs.allInnerTexts(), ['Deutsch', 'English', 'Français', 'Nederlands'], 'by the alphabet');
  assert.equal(await v.page.evaluate(() => document.activeElement.textContent), 'Nederlands', 'on the one it is in');
  assert.equal(new Set(await langs.evaluateAll(l => l.map(e => `${e.offsetWidth}×${e.offsetHeight}`))).size, 1, 'all of one size');
  await v.page.getByRole('radio', { name: 'English' }).focus();
  await v.page.keyboard.press('Enter');
  await v.page.getByRole('button', { name: /Ride together/ }).waitFor({ timeout: 3000 });
  await opened;
  await sleep(300);
  assert.equal(await v.page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'EN, Language', 'the focus kept');
  assert.equal(await v.page.evaluate(() => document.documentElement.lang), 'en');
  assert.equal(await speak.innerText(), 'EN');
  assert.ok(await v.page.evaluate(async () => !!(await import('/js/ble/sensors.js')).sensors.demo), 'the demo trainer still on');
  await v.page.getByRole('button', { name: 'Demo trainer' }).waitFor();
  await v.page.reload();
  await v.page.getByRole('button', { name: /Ride together/ }).waitFor({ timeout: 3000 });
  for (const [name, together] of [['Deutsch', /Zusammen fahren/], ['Français', /Rouler ensemble/], ['Nederlands', /Samen rijden/]]) {
    await speak.click();
    await v.page.getByRole('radio', { name }).click();
    await v.page.getByRole('button', { name: together }).waitFor({ timeout: 3000 });
  }
  assert.equal(await v.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.lang'))), 'nl');
  console.log('ok  another language at a tap on the home screen, without reloading: the demo trainer still on; kept');

  // Who had open photos before they were a choice ('free', unasked): off
  // now, and nothing is asked as the app opens. Street view, the first time
  // it is chosen, says what it shows and sends where: kept off, the picture
  // stays and the next choice asks again; switched on, it is a choice as any
  // other. The settings say what each choice sends where.
  const o = await rider(b, 'Oud', { ftp: 250, street: 'free' });
  all.push(o);
  await o.page.waitForFunction(async () => (await import('/js/main.js')).app.config.photos === true);
  await sleep(300);
  assert.equal(await o.page.getByRole('dialog').count(), 0, 'nothing asked as the app opens');
  assert.equal(await o.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.me')).street), 'off');
  await o.page.getByRole('button', { name: /^Oud/ }).click();
  await o.page.getByRole('radio', { name: 'Beeld', exact: true }).click();
  const view = name => o.page.getByRole('radio', { name, exact: true });
  const notice = o.page.getByRole('dialog', { name: 'Straatbeeld' });
  assert.equal(await view('3D').getAttribute('aria-checked'), 'true');
  await view('Straatbeeld').click();
  await notice.getByText('Foto’s van vrijwilligers, van Mapillary en Panoramax. Ze krijgen je IP-adres en de stukken route die je rijdt. Nooit bij een eigen GPX-route.').waitFor();
  await notice.getByRole('button', { name: 'Laat het uit' }).click();
  assert.equal(await view('3D').getAttribute('aria-checked'), 'true', 'kept off: the picture as it was');
  await view('Straatbeeld').click();
  await notice.getByRole('button', { name: 'Zet het aan' }).click();
  assert.equal(await view('Straatbeeld').getAttribute('aria-checked'), 'true');
  await o.page.getByRole('dialog', { name: 'Instellingen' }).getByText(/Ze krijgen je IP-adres en de stukken route die je rijdt/).waitFor();
  await view('3D').click();
  await view('Straatbeeld').click();
  await sleep(200);
  assert.equal(await notice.count(), 0, 'told once');
  assert.equal(await view('Straatbeeld').getAttribute('aria-checked'), 'true');
  await o.page.keyboard.press('Escape');
  // Who sees what, in the help, says all of it: the call, the threshold,
  // the numbers after a group ride, and the photos, whether chosen or not.
  await o.page.getByRole('button', { name: 'Hulp en uitleg' }).click();
  await o.page.getByRole('button', { name: /^Wie ziet wat/ }).click();
  await o.page.getByText(/de STUN-server \(stun\.nextcloud\.com, stun\.linphone\.org\) ook/).waitFor();
  await o.page.getByText(/^Je groep ziet je naam, je renner, je FTP, maximale hartslag en drempelhartslag/).waitFor();
  await o.page.getByText(/^Na de rit krijgt de groep hem in een paar getallen/).waitFor();
  await o.page.getByText(/^Mapillary en Panoramax krijgen dan je IP-adres.* Dat staat nu aan\.$/).waitFor();
  assert.equal(await o.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.view'))), 'street');
  await o.page.keyboard.press('Escape'); await o.page.keyboard.press('Escape');
  console.log('ok  street photos: nothing asked as the app opens; told what they send the first time they are chosen; 2D, 3D or street view; the help says who sees what');

  const s = await rider(b, 'Solo', { ftp: 250 }, { set: { world3d: false } });
  all.push(s);
  await demo(s.page);
  await s.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await s.page.getByRole('radio', { name: 'Training' }).click();
  await s.page.getByRole('button', { name: 'Start', exact: true }).click();
  await until('the workout runs', () => peek(s.page, '(app) => app.session?.elapsed > 2'));
  // Next and back side by side, always: a skip taken back as if it never
  // was; two taps at once one step on, as a bike shakes, and a tap after
  // it the next; back, later on, to the start of the step. Back takes a
  // skip back while it is yellow, 6 s (ride.js): what is tapped within them
  // is tapped in one go, and what after them once it is no longer yellow,
  // so that no wait of this check's on a busy machine decides which.
  const step = () => peek(s.page, '(app) => app.session.target().at.i');
  const nextStep = s.page.getByRole('button', { name: 'Volgende stap' });
  const stepBack = s.page.getByRole('button', { name: 'Stap terug' });
  const yellow = async () => /\bundo\b/.test(await stepBack.getAttribute('class'));
  assert.deepEqual(await peek(s.page, `async (app) => {
    const tap = name => document.querySelector('.tools [aria-label="' + name + '"]').click();
    tap('Volgende stap');
    const skipped = app.session.target().at.i, yellow = document.querySelector('.tools [aria-label="Stap terug"]').classList.contains('undo');
    tap('Stap terug');
    return [skipped, yellow, app.session.target().at.i === 0 && app.session.elapsed < 30];
  }`), [1, true, true], 'step 2, Back yellow, and undone');
  assert.equal(await nextStep.count(), 1, 'next stays where it was');
  await nextStep.evaluate(x => { x.click(); x.click(); }); // at once, whatever the machine's load
  await until('one step on', async () => (await step()) === 1);
  await sleep(1000);
  assert.equal(await step(), 1, 'not two');
  const average = () => s.page.locator('.avg').innerText().catch(() => '');
  await until('my average of the interval', async () => /^gem\. \d+ W$/.test(await average()));
  await nextStep.click();
  await until('two steps on', async () => (await step()) === 2);
  assert.ok(await yellow(), 'Back takes it back');
  await until('Back no longer yellow', async () => !(await yellow()), 10000);
  // At the start of the step: no further into it than the time since the
  // tap (by the clock, as the session's goes back with it), however late
  // this check looks on a busy machine, where it was 6 s in or more before.
  const tapped = Date.now();
  await stepBack.click();
  await until('the start of the step', () => peek(s.page, `(app) => { const a = app.session.target().at; return a.i === 2 && a.step.s - a.left < (Date.now() - ${tapped}) / 1000 + 2; }`));
  await s.page.evaluate(async () => { const { sensors } = await import('/js/ble/sensors.js'); sensors.stopDemo(); });
  await until('it waits for the legs', () => peek(s.page, '(app) => !app.session.clock.run'));
  await demo(s.page);
  await until('and goes on', () => peek(s.page, '(app) => app.session.clock.run'));
  console.log('ok  alone: next and back side by side, an undone skip, two taps at once one step on, back to the start, and the workout waits while nobody pedals');
  // In the rest after the first of three: what comes in watts, the time to
  // go, the count of those done, my average of the step, and what I rode
  // over the bars.
  const then = () => s.page.locator('.then').innerText();
  await until('the next step in watts', async () => /^daarna 10:00 op 225 W\s+nog \d+:\d\d$/.test(await then()));
  assert.equal(await s.page.locator('.rep.off').textContent(), 'interval 1/3 klaar');
  await until('the average of the interval done, in the rest', async () => (await average()) === await peek(s.page, '(app) => `gem. ${app.session.did.watts} W`'));
  const rode = s.page.locator('.goals .main.rode:not(.rim)');
  await until('my power over the plan', async () => /L/.test(await rode.getAttribute('d').catch(() => '')));
  const ys = [...(await rode.getAttribute('d')).matchAll(/[ML][\d.]+ ([\d.]+)/g)].map(m => +m[1]);
  assert.ok(ys.some(y => y > 20 && y < 80), `the warm-up and the rest as ridden, halfway up: ${ys}`);
  // The workout by 1%, in the settings: quick taps add up, the next step
  // follows it, and the box says so. A tap on it says what it is.
  await settings(s.page, 'Vorm');
  for (let i = 0; i < 3; i++) await s.page.getByRole('button', { name: 'Training: meer' }).click();
  await until('103%', async () => /^daarna 10:00 op 232 W/.test(await then()));
  assert.equal(await peek(s.page, '(app) => app.session.clock.level'), 1.03);
  assert.match(await s.page.locator('.plan .mode').textContent(), / · 103%/);
  await s.page.getByRole('button', { name: 'Training 103%: wat is dat?' }).click();
  await s.page.getByRole('dialog', { name: 'De training in procenten' }).getByText(/elk doel 5% meer watt/).waitFor();
  await s.page.keyboard.press('Escape');
  await s.page.keyboard.press('Escape');
  // ERG off with a tap, and on again: as the setting.
  const erg = s.page.locator('.erg-btn');
  assert.equal(await erg.getAttribute('aria-pressed'), 'true');
  await erg.click();
  await until('ERG off', async () => (await erg.getAttribute('aria-pressed')) === 'false' && /ERG\s*uit/.test(await erg.innerText()));
  assert.equal(await s.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.me')).erg), false);
  assert.equal(await peek(s.page, '(app) => app.session.erg'), false);
  await erg.click();
  await until('ERG on', async () => (await erg.getAttribute('aria-pressed')) === 'true');
  // What lies over the picture, in the settings (hud.js): each part gone and
  // back at its switch, on the ride and in the drawing of it alike; without the
  // numbers the target stands with the step's time; the settings'
  // button always stays; large numbers; another look, whose text is light on
  // the ride, not on the notes or the sheets; kept for the next ride.
  const over = await settings(s.page, 'Scherm');
  const shows = (where, sel) => s.page.locator(`${where} ${sel}`).first().isVisible();
  const hudKept = () => s.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.hud')));
  for (const [part, sel, key] of [['Fietscomputer', '.dash', 'numbers'], ['Training en doelen', '.plan', 'workout'], ['Hoogteprofiel', '.course', 'profile'], ['Resourcemeter', '.meter', 'meter']]) {
    const sw = over.getByRole('switch', { name: new RegExp('^' + part) });
    for (const on of part === 'Resourcemeter' ? [true, false] : [false, true]) {
      await sw.click();
      await until(`${part} ${on ? 'on' : 'off'}`, async () => (await shows('.hud-pic', sel)) === on && (await shows('#app .ride', sel)) === on);
      assert.equal((await hudKept())[key], on);
      assert.equal(await sw.getAttribute('aria-checked'), String(on));
      if (key === 'numbers') assert.equal(await shows('#app .ride', '.step .goal'), !on, `the target in the line of this step when ${part} is ${on ? 'on' : 'off'}`);
      assert.equal(await s.page.locator('#app .gear-btn').isVisible(), true);
    }
  }
  await over.getByRole('radio', { name: 'Groot' }).click();
  await until('large numbers', () => s.page.evaluate(() => [...document.querySelectorAll('.ride')].every(r => r.classList.contains('big'))));
  await over.getByRole('radio', { name: 'Donker' }).click();
  await until('the dark look', () => s.page.evaluate(() => getComputedStyle(document.querySelector('#app .dash')).color === 'rgb(251, 246, 234)'
    && getComputedStyle(document.querySelector('dialog .sheet-body')).color === 'rgb(34, 34, 59)'));
  assert.deepEqual([(await hudKept()).size, (await hudKept()).look], ['big', 'dark']);
  await over.getByRole('radio', { name: 'Normaal' }).click();
  await over.getByRole('radio', { name: 'Licht' }).click();
  // A number of the cycle computer, chosen from the list: there it is.
  await over.getByRole('button', { name: /^Getal 5: Afstand/ }).click();
  await s.page.getByRole('dialog', { name: 'Getal 5' }).getByRole('radio', { name: /^Genormaliseerd vermogen/ }).click();
  await until('the normalised power', async () => /^\d+\nW NP/.test(await s.page.locator('#app .m-np').innerText()));
  await over.getByRole('button', { name: /^Getal 5: Genormaliseerd vermogen/ }).click();
  await s.page.getByRole('dialog', { name: 'Getal 5' }).getByRole('radio', { name: /^Afstand km$/ }).click();
  await s.page.keyboard.press('Escape');
  await until('normal numbers', () => s.page.evaluate(() => !document.querySelector('.ride').classList.contains('big')));
  console.log('ok  what lies over the ride: each part off and on, in the settings\' drawing too, large numbers, a dark look, a number of the cycle computer from the list');
  // What I ride over the highest step shows as well: the graph makes room. The second goal lower down.
  const [asks, rides, rpm, bars, plain] = await s.page.evaluate(async () => {
    const { GoalGraph } = await import('/js/screens/graphs.js'), g = new GoalGraph(), ys = cls => [...g.el.querySelector(cls).getAttribute('d').matchAll(/[ML][\d.]+ ([\d.]+)/g)].map(m => +m[1]);
    g.draw(0, 120, [{ k: 'w', ask: [[0, 60, 0.5, 0.5], [60, 120, 1.2, 1.2]], runs: [[[2.5, 0.5], [62.5, 1.8], [67.5, 1.7]]] }, { k: 'rpm', ask: [[0, 120, 90, 90]], runs: [[[2.5, 80], [62.5, 95]]] }]);
    const asks = ys('.main.ask'), rides = ys('.main.rode:not(.rim)'), rpm = ys('.second.rode:not(.rim)');
    // Watts are bars in the colours of their zones; what is no power has none, nor has the second goal.
    g.draw(0, 120, [{ k: 'w', ask: [[0, 60, 0.5, 0.5], [60, 120, 1.2, 1.2]], zones: [1, 6] }]);
    const bars = [...g.el.querySelectorAll('.bar')].flatMap(e => (e.getAttribute('d') ? [e.style.fill] : [])), plain = g.el.querySelector('.field').getAttribute('d') + g.el.querySelector('.main.ask').getAttribute('d');
    return [asks, rides, rpm, bars, plain];
  });
  assert.ok(rides[0] === asks[0] && rides[1] >= 4 && rides[1] < rides[2] && rides[2] < asks[2], `150% of the highest step: ${rides} by ${asks}`);
  assert.ok(rpm[0] > rpm[1] && rpm[1] > 38, `the cadence in the lower part: ${rpm}`);
  assert.deepEqual([bars, plain], [['var(--z1)', 'var(--z6)'], ''], 'a bar in the colour of each zone');
  assert.ok(await s.page.locator('.goals .bar').evaluateAll(es => es.filter(e => e.getAttribute('d')).length) > 1, 'and so in the ride');
  // The bar keeps its size and its graph its place as the steps go by, from
  // the rest into the interval and into the rest after it, on a phone either way and on a tablet.
  const secs0 = await peek(s.page, '(app) => app.session.elapsed');
  for (const [width, height] of [[844, 390], [1180, 820], [390, 844]]) {
    await s.page.setViewportSize({ width, height });
    await sleep(500);
    await s.page.evaluate(() => {
      const plan = document.querySelector('.plan'), graph = plan.querySelector('.graph'), at = window.sizes = new Set();
      window.looks = setInterval(() => { const r = graph.getBoundingClientRect(); at.add([plan.offsetHeight, Math.round(r.left), Math.round(r.width)].join()); }, 30);
    });
    for (const i of [2, 3, 4]) {
      await peek(s.page, `async (app) => { const W = await import('/js/engine/workout.js'); app.session.op('seek', W.startOf(app.session.workout, ${i})); }`);
      await until(`step ${i}, and its average`, async () => (await step()) === i && (await s.page.locator('.rep').textContent()) === `interval ${['1/3 klaar', '2/3', '2/3 klaar'][i - 2]}` && /\d/.test(await average()));
    }
    const sizes = await s.page.evaluate(() => { clearInterval(window.looks); return [...window.sizes]; });
    assert.equal(sizes.length, 1, `at ${width}x${height} the plan and its graph (height, left, width): ${sizes.join(' | ')}`);
  }
  await peek(s.page, `(app) => app.session.op('seek', ${secs0})`);
  await until('back in the first rest', async () => (await step()) === 2);
  // On into the second: the count under way, and no average of the rest
  // with it while the session begins the new one; its own comes after 3 s.
  await s.page.evaluate(() => {
    let at = 0;
    window.avgs = [];
    new MutationObserver(() => {
      const x = document.querySelector('.step .avg');
      if (document.querySelector('.step .rep')?.textContent !== 'interval 2/3') return;
      at ||= performance.now();
      if (/\d/.test(x?.textContent) && performance.now() - at < 1500) window.avgs.push(x.textContent);
    }).observe(document.querySelector('.step'), { childList: true, subtree: true });
  });
  await nextStep.click();
  await until('the second of three', async () => (await s.page.locator('.rep').textContent()) === 'interval 2/3');
  assert.equal(await s.page.locator('.rep.off').count(), 0);
  await sleep(1500);
  assert.deepEqual(await s.page.evaluate(() => window.avgs), [], 'no average of the rest in the interval');
  await until('my average of the interval', async () => /^gem\. \d+ W$/.test(await s.page.locator('.avg').innerText().catch(() => '')));
  console.log('ok  in a workout: the next step in watts, the time to go, the count, my average, my line over the bars; the workout by 1%, explained on a tap; ERG with a tap, big numbers in the settings; on to the next interval without the average of the rest');
  // Top right two by two, from a small phone up, each named: the settings and
  // zen at the right edge, under them pause and stop, back and next; nothing
  // over another, and no bar at the bottom.
  const grid = () => s.page.evaluate(() => ({ low: document.querySelector('.controls').offsetHeight,
    at: [...document.querySelectorAll('.tools .btn')].map(e => { const r = e.getBoundingClientRect(); return [e.getAttribute('aria-label') || e.textContent, Math.round(r.left), Math.round(r.top), r.width, r.height]; }) }));
  for (const [width, height] of [[1000, 1100], [390, 844], [320, 568]]) {
    await s.page.setViewportSize({ width, height });
    await sleep(400);
    const { low, at } = await grid();
    assert.equal(low, 0, `${width} px: no bar`);
    assert.deepEqual(at.map(x => x[0].replace('Verder', 'Pauze')), ['Doelen', 'Instellingen', 'ERGaan', 'Zen', 'Pauze', 'Stop', 'Stap terug', 'Volgende stap'], `${width} px`);
    for (let i = 0; i < 8; i += 2) assert.ok(at[i][2] === at[i + 1][2] && at[i + 1][1] === at[1][1] && at[i][1] === at[0][1] && at[i][3] >= 44 && at[i][4] >= 44, `${width} px: ${at}`);
    assert.ok(at[1][1] + at[1][3] > width - 12, 'at the right edge');
  }
  await s.page.setViewportSize({ width: 390, height: 844 });
  console.log('ok  the buttons top right two by two from 320 px, each named, and no bar at the bottom');
  // The numbers change with a tap, and stay so: W/kg, VAM, the ride's time,
  // the clock, the distance to go: the next of its kind. What W/kg and VAM
  // are is said as they come.
  const tile = cls => s.page.locator(cls);
  const shown = () => s.page.locator('#note.show').textContent();
  await tile('button.watts').click();
  assert.equal(await shown(), 'W/kg: je watts gedeeld door je gewicht.');
  await tile('button.m-kmh').click();
  assert.equal(await shown(), 'VAM: hoeveel meter je per uur klimt, over de laatste minuut.');
  await tile('button.m-km').click();
  await until('W/kg, VAM and time', async () => /W\/kg/.test(await tile('.watts').innerText()) && /VAM/.test(await tile('.m-vam').innerText()) && /^\d+:\d\d\n/.test(await tile('.m-time').innerText()));
  await tile('button.m-time').click();
  await until('the clock, of 24 hours', async () => /^\d\d:\d\d\nklok/.test(await tile('.m-clock').innerText()));
  await tile('button.m-clock').click();
  await until('the distance to go', async () => /^\d+,\d+\nkm te gaan/.test(await tile('.m-togo').innerText()));
  assert.deepEqual((await hudKept()).fields, ['wkg', 'rpm', 'hr', 'vam', 'togo']);
  assert.match(await s.page.locator('.dash .goal').innerText(), /W\/kg/, 'the target in W/kg too');
  await until('a number without an aim says its unit', async () => /^\d+\nrpm$/.test(await tile('.m-rpm').innerText()));
  // The profile: a ride begins with the whole route; a tap, and it is the 1.5 km around me.
  const zooms = [await s.page.locator('.course').getAttribute('data-zoom')];
  for (let i = 0; i < 3; i++) { await s.page.locator('.course').click(); zooms.push(await s.page.locator('.course').getAttribute('data-zoom')); }
  assert.deepEqual(zooms, ['all', 'near', 'all', 'near']);
  assert.equal(await s.page.locator('.pack').count(), 0, 'no strip under it');
  // Over it, beside the slope, the height where I ride, in whole metres; a
  // screen reader hears that it is the height. The VAM is a tile's alone.
  const ele = await peek(s.page, `async (app) => (await import('/js/engine/route.js')).spot(app.session.route, app.session.ride.d).ele`);
  const top = await s.page.locator('.c-left').innerText();
  assert.ok(Math.abs(Number(/(-?[\d.]+) m$/.exec(top)?.[1].replaceAll('.', '')) - ele) <= 2, `${top} at ${ele} m`);
  assert.doesNotMatch(top, /VAM/);
  assert.match(await s.page.locator('.course').getAttribute('aria-label'), /%( \S+)?\s*hoogte -?[\d.]+ m, /);
  console.log('ok  the numbers switch with a tap: W/kg and VAM, each said what it is, time and a 24-hour clock; the profile at 1.5 km and all, with the height');
  // Alone on a route: my dot on the profile dragged to anywhere on it. Let
  // go, I ride on from there, on this lap, and a tap still zooms. What lies
  // between is not ridden: my distance and my climbing leave it out. The arrow keys move me too.
  {
    const half = await peek(s.page, '(app) => Math.round(app.session.route.total / 200) * 100');
    const zoomed = () => s.page.locator('.course').getAttribute('data-zoom');
    if (await zoomed() === 'near') await s.page.locator('.course').click({ position: { x: 20, y: 10 } });
    await until('the whole route', async () => await zoomed() === 'all');
    const pedalled = () => peek(s.page, '(app) => app.session.ride.d - app.session.away');
    const rode = await pedalled();
    // Over my dot, which can be taken up, the mouse is a hand; elsewhere the glass of what a click does there.
    const canvas = await s.page.locator('.course canvas').boundingBox(), over = async x => {
      await s.page.mouse.move(canvas.x + x * canvas.width, canvas.y + canvas.height / 2);
      return s.page.locator('.course').evaluate(e => getComputedStyle(e).cursor);
    };
    // (The whole route is drawn a picture after it is asked for.)
    await until('a hand over my dot', async () => await over(await peek(s.page, '(app) => app.session.ride.d / app.session.route.total')) === 'grab');
    assert.equal(await over(0.95), 'zoom-in');
    await drag(s.page, half);
    const there = await peek(s.page, '(app) => app.session.ride.d');
    assert.ok(Math.abs(there - half) < 0.02 * half + 60, `at ${there} m, not ${half}`);
    assert.equal(await zoomed(), 'all', 'a drag is no tap');
    assert.ok(await pedalled() - rode < 60, 'not ridden');
    await until('recorded so', () => peek(s.page, `(app) => { const { rec, ride, away } = app.session; return away > 100 && Math.abs(rec.samples.at(-1)[5] - (ride.d - away)) < 30; }`));
    await s.page.locator('.course').focus();
    const from = await peek(s.page, '(app) => app.session.ride.d');
    await s.page.keyboard.press('ArrowLeft');
    assert.ok(Math.abs(await peek(s.page, '(app) => app.session.ride.d') - (from - 250)) < 60, 'a key: 250 m back');
    await s.page.locator('.course').click({ position: { x: 20, y: 10 } });
    await until('the road around me again', async () => await zoomed() === 'near');
    console.log('ok  alone on a route: my dot dragged along the profile, or moved with a key; the metres between are not counted');
  }
  // The page held up for four seconds, as a slow device is by a picture it
  // makes: every one of them is recorded, each at its own time and place, and ridden.
  const held = await peek(s.page, `async (app) => {
    const { samples } = app.session.rec, n = samples.length, wait = ms => new Promise(r => setTimeout(r, ms));
    while (samples.length < n + 2) await wait(50);
    for (const t = performance.now() + 4000; performance.now() < t;);
    while (samples.length < n + 8) await wait(50);
    return samples.slice(n, n + 8).map(x => [x[0], x[5]]);
  }`);
  const steps = held.slice(1).map((x, i) => [x[0] - held[i][0], x[1] - held[i][1]]);
  assert.ok(steps.every(([t, m]) => t >= 0 && t <= 2 && m > 1) && held.at(-1)[0] - held[0][0] <= 8, `seconds and metres between samples: ${JSON.stringify(steps)}`);
  console.log('ok  the page held up for four seconds: each second of it recorded, at its own time and place');
  // The map in the corner: off unless chosen; on in the ride's settings, a
  // square bottom right with the route, my dot in its middle and which way I
  // ride; without tiles (this server has none) the route alone, no credit of
  // tiles. Kept on the device; off again, it is gone.
  assert.equal(await s.page.locator('.corner').count(), 0, 'no map unless chosen');
  const mapSwitch = async () => {
    await settings(s.page, 'Scherm');
    await s.page.getByRole('switch', { name: /^Kaart in de hoek/ }).click();
    await s.page.keyboard.press('Escape');
    await s.page.locator('.hud-pic').waitFor({ state: 'detached' }); // it has a map and a profile too
  };
  await mapSwitch();
  const corner = s.page.locator('.view .map.corner');
  await corner.waitFor();
  assert.equal((await hudKept()).map, true);
  const sq = await corner.boundingBox(), pic = await s.page.locator('.view').boundingBox();
  assert.ok(sq.width >= 80 && Math.abs(sq.width - sq.height) < 1 && sq.x + sq.width <= pic.x + pic.width - 7, `a square bottom right: ${JSON.stringify(sq)}`);
  await until('my dot in the middle', async () => {
    const dot = await s.page.locator('.corner circle.me').boundingBox();
    return dot && Math.abs(dot.x + dot.width / 2 - (sq.x + sq.width / 2)) < 2 && Math.abs(dot.y + dot.height / 2 - (sq.y + sq.height / 2)) < 2;
  });
  assert.equal(await s.page.locator('.corner .heading').count(), 1, 'which way I ride');
  assert.ok((await s.page.locator('.corner polyline').first().getAttribute('points')).split(' ').length > 50, 'the route');
  assert.equal(await s.page.locator('.corner .tiles').count(), 0, 'no tiles on a server without them');
  assert.equal(await s.page.locator('.corner .credit').count(), 0, 'nor their credit');
  // A tap on the map or on the profile: both show the whole route, the map
  // with a tenth of it free on each side; a tap on the other, both near me.
  const near = () => Promise.all([s.page.locator('.course').getAttribute('data-zoom'), corner.getAttribute('aria-label')]);
  for (const [one, other] of [['.map.corner', '.course'], ['.course', '.map.corner']]) {
    await s.page.locator(one).click();
    const [course, said] = await near();
    assert.ok(course === 'all' && /^Kaart van de hele route/.test(said), `after a tap on ${one}: ${course}, ${said}`);
    await until('the whole route on the map', async () => {
      const r = await s.page.locator('.corner polyline').last().boundingBox(), free = [r.x - sq.x, r.y - sq.y, sq.x + sq.width - r.x - r.width, sq.y + sq.height - r.y - r.height].map(v => v / sq.width);
      return free.every(v => v > 0.08) && Math.min(...free) < 0.11;
    });
    await s.page.locator(other).click();
    assert.equal((await near())[0], 'near');
  }
  // Zoomed near me, with the wheel or two fingers, it stays with me; dragged,
  // it stays where it was put, and that is no tap. A tap then does what it
  // does otherwise, and near me again my dot is in the middle.
  const reach = () => corner.evaluate(m => Number(m.querySelector('polyline').getAttribute('points').split(' ').map(p => p.split(',')[1]).reduce((a, y) => Math.max(a, Math.abs(y)), 0)));
  const aside = async () => { const d = await s.page.locator('.corner circle.me').boundingBox(); return [d.x + d.width / 2 - sq.x - sq.width / 2, d.y + d.height / 2 - sq.y - sq.height / 2]; };
  const middle = async () => (await aside()).every(v => Math.abs(v) < 2);
  const painted = () => s.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await painted(); // after the last tap
  const [cx, cy] = [sq.x + sq.width / 2, sq.y + sq.height / 2], usual = await reach();
  const twice = async (k, what) => until(what, async () => Math.abs((await reach()) / usual / k - 1) < 0.02);
  await s.page.mouse.move(cx + 30, cy + 30);
  await s.page.mouse.wheel(0, -50); // a notch, on a dense screen
  await twice(2, 'closer with the wheel');
  assert.ok(await middle(), 'still with me');
  await s.page.mouse.wheel(0, 100);
  await twice(1, 'and back');
  const cdp = await s.page.context().newCDPSession(s.page);
  const fingers = (type, ...xs) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: xs.map((x, id) => ({ x: cx + x, y: cy, id })) });
  await fingers('touchStart', -12, 12);
  for (const x of [16, 30]) await fingers('touchMove', -x, x);
  await fingers('touchEnd');
  await twice(2, 'closer with two fingers');
  assert.ok(await middle(), 'still with me');
  // Dragged it goes as far as the finger, and no further as I ride on: told by the map, not by my dot, which does.
  const lefttop = async () => { await painted(); return corner.evaluate(m => m.querySelector('svg').getAttribute('viewBox').split(' ').slice(0, 2).map(Number)); };
  const went = async (from, by, what) => assert.deepEqual((await lefttop()).map((v, k) => Math.round(from[k] - v)), by, what);
  await fingers('touchStart', 0);
  await fingers('touchMove', -10);
  const gripped = await lefttop();
  for (const x of [-20, -30]) await fingers('touchMove', x);
  await fingers('touchEnd');
  await went(gripped, [-20, 0], 'moved with a finger');
  await s.page.mouse.move(cx, cy);
  await s.page.mouse.down();
  await s.page.mouse.move(cx + 10, cy + 25, { steps: 4 });
  await s.page.mouse.up();
  await went(gripped, [-10, 25], 'and with the mouse');
  assert.equal((await near())[0], 'near', 'a drag is no tap');
  await corner.click();
  assert.equal((await near())[0], 'all', 'a tap is');
  await corner.click();
  await until('near me as it was', middle);
  await twice(1, 'at the usual zoom');
  // Where there is room it lies beside the profile, on the same foot; else above it.
  const lies = async (width, height) => {
    await s.page.setViewportSize({ width, height });
    await sleep(400);
    const [m, c] = [await corner.boundingBox(), await s.page.locator('.course').boundingBox()];
    return { beside: m.x >= c.x + c.width + 8 && Math.abs(m.y + m.height - c.y - c.height) < 2, above: m.y + m.height <= c.y - 4 && c.x + c.width >= m.x + m.width - 1 };
  };
  const was = s.page.viewportSize();
  assert.deepEqual([await lies(390, 844), await lies(1224, 785), await lies(740, 360)].map(p => [p.beside, p.above]), [[false, true], [true, false], [true, false]]);
  // In a short picture it is smaller, and stays clear of the buttons top right.
  await s.page.setViewportSize(was);
  await sleep(400);
  const rest = was.height - (await s.page.locator('.view').boundingBox()).height;
  await lies(was.width, Math.round(rest) + 330).catch(() => {});
  assert.equal(await corner.isVisible(), false, 'no room to read it: gone');
  await lies(was.width, Math.round(rest) + 480);
  const [small, zen] = [await corner.boundingBox(), await s.page.locator('.zen-btn').boundingBox()];
  assert.ok(small.width >= 80 && small.y >= zen.y + zen.height, `the map under the buttons: ${JSON.stringify([small, zen])}`);
  await s.page.setViewportSize(was);
  await mapSwitch();
  await until('the map gone', async () => (await corner.count()) === 0);
  console.log('ok  the map in the corner: chosen in the ride, a square bottom right with the route, me in its middle and which way I ride; the whole route with a tap on it or on the profile, both at once; closer with the wheel and two fingers, moved by dragging; beside the profile where there is room; off again');
  // Its title: around me the climb or the cobbles I am on and the street, the
  // street alone, or the route's name where the map has none; of the whole
  // route its name. Where there is no room, first the street goes.
  const titles = await s.page.evaluate(async () => {
    const { Course } = await import('/js/view/course.js');
    const { build } = await import('/js/engine/route.js');
    const road = build('Heuvelland', Array.from({ length: 400 }, (_, i) => ({ lat: 50.8 + i * 0.0001, lon: 5.9, ele: Math.max(0, Math.min(80, (i - 100) * 0.8)) })));
    road.around = { streets: [[0, 'Dorpsstraat'], [600, ''], [1200, 'Cauberg']] };
    const c = new Course(road, { zoom: 'near' }), [climb] = c.marks, said = [];
    c.el.style.width = '900px';
    document.body.append(c.el);
    const at = d => { c.update({ d }); return c.name.hidden ? null : c.name.textContent; };
    said.push(at(300), at(climb.from - 20), at(climb.to - 100));
    c.el.style.width = '400px';
    said.push(at(climb.to - 100));
    c.el.style.width = '900px';
    c.show('all');
    said.push(at(300));
    c.el.remove();
    return said;
  });
  assert.deepEqual(titles, ['Dorpsstraat', 'Heuvelland', 'Klim 1 · Cauberg', 'Klim 1', 'Heuvelland']);
  console.log('ok  over the profile the climb and the street I am on; of the whole route its name');
  // On the profile each rider where they ride: me at 500 m, a third from the
  // left, a group of five at 950 m (a stack of the front three, +2), one
  // alone at 1400 m; between each two groups the gap in seconds (at walking
  // pace, as nobody has a speed here), clear of the dots, the +2 and the
  // scale bar.
  const seen = await s.page.evaluate(async () => {
    const { Course } = await import('/js/view/course.js');
    const { build } = await import('/js/engine/route.js');
    const { COLOURS } = await import('/js/engine/kit.js');
    const road = build('Vlak', Array.from({ length: 200 }, (_, i) => ({ lat: 52 + i * 0.0001, lon: 5, ele: 0 })));
    const c = new Course(road, { zoom: 'near' });
    Object.assign(c.canvas.style, { display: 'block', width: '300px', height: '50px' });
    document.body.append(c.el);
    c.draw(500, [{ d: 500, color: COLOURS[0], me: true }, ...[954, 953, 952, 951, 950].map((d, i) => ({ d, color: COLOURS[i + 1] })), { d: 1400, color: COLOURS[6] }]);
    const g = c.canvas.getContext('2d');
    const hex = ([r, gg, b]) => '#' + [r, gg, b].map(v => v.toString(16).padStart(2, '0')).join('');
    // The jerseys down a column, each once, top first.
    const column = x => [...new Set(Array.from({ length: 50 }, (_, y) => COLOURS.indexOf(hex(g.getImageData(x, y, 1, 1).data))).filter(i => i >= 0))];
    const xOf = d => Math.round((d / 1500) * 300);
    // The +n on the look's paper.
    const paper = getComputedStyle(c.el).getPropertyValue('--paper').trim();
    const [pr, pg, pb] = [1, 3, 5].map(i => parseInt(paper.slice(i, i + 2), 16));
    const px = [...g.getImageData(xOf(954) + 12, 0, 12, 50).data];
    const out = { me: column(xOf(500)), group: column(xOf(954)), alone: column(xOf(1400)), between: column(xOf(1180)),
      more: Array.from({ length: px.length / 4 }, (_, i) => px.slice(i * 4, i * 4 + 3)).filter(([r, gg, bb]) => Math.abs(r - pr) + Math.abs(gg - pg) + Math.abs(bb - pb) < 9).length,
      tags: c.tags.map(t => [t.text, Math.round(t.x - t.w / 2), Math.round(t.x + t.w / 2), Math.round(t.y + 8)]), x: [500, 950, 954, 1400].map(xOf) };
    c.el.remove();
    return out;
  });
  assert.deepEqual(seen, { ...seen, me: [0], group: [1, 2, 3], alone: [6], between: [] });
  assert.ok(seen.more > 30, '+2 beside the stack, on the look\'s paper');
  const [[ahead, a0, a1, low], [behind, b0, b1]] = seen.tags;
  assert.deepEqual([ahead, behind], ['4:57', '5:00'], '446 m and 450 m at 1.5 m/s');
  assert.ok(a0 > seen.x[2] + 9 + 2 + 20 && a1 < seen.x[3] - 9, 'between the +2 and the one alone');
  assert.ok(b0 > seen.x[0] + 9 && b1 < seen.x[1] - 9, 'between me and the group');
  assert.ok(low > 30, 'on the road: the scale bar, 200 m, gave way to the one alone in its corner, to the top');
  console.log('ok  on the profile each rider where they ride, me at a third; too close together a stack of the front three, +2 beside it; the gaps between');

  // The FTP test alone: told before what it is and when not to; the warm-up
  // skipped, so no FTP from it, and said why; 'Ik kan niet meer' ends it.
  const t = await rider(b, 'Test', { ftp: 250 }, { set: { world3d: false } });
  all.push(t);
  await demo(t.page);
  await t.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await t.page.getByRole('radio', { name: 'Training' }).click();
  await t.page.locator('dialog button.pick').first().click();
  // One length, in the list and on the bike: as long as it lasts at the FTP.
  assert.match(await t.page.getByRole('button', { name: /^FTP-test \(ramp\)/ }).innerText(), /Zo’n 25 minuten: elke minuut zwaarder/);
  await t.page.getByRole('button', { name: /^FTP-test \(ramp\)/ }).click();
  await t.page.getByText('Niet als je ziek bent.').waitFor();
  await t.page.getByRole('button', { name: 'Start', exact: true }).click();
  await until('the test runs', () => peek(t.page, '(app) => app.session?.elapsed > 2 && app.session.test'));
  await until('some 25 minutes to go', async () => /\snog 24:[45]\d$/.test(await t.page.locator('.then').innerText()));
  await settings(t.page, 'Vorm');
  assert.equal(await t.page.getByRole('group', { name: 'Training' }).count(), 0, 'no level in a test');
  await t.page.keyboard.press('Escape');
  // Skipped, and taken back: as if nothing happened. Then skipped for good.
  // Back within Back's 6 s, in the page: the test says a skip within a second.
  const off = () => peek(t.page, '(app) => app.session.testOff');
  assert.deepEqual(await peek(t.page, `async (app) => {
    const tap = name => document.querySelector('.tools [aria-label="' + name + '"]').click();
    tap('Volgende stap');
    for (let i = 0; i < 50 && app.session.testOff !== 'skip'; i++) await new Promise(r => setTimeout(r, 100));
    const said = app.session.testOff, yellow = document.querySelector('.tools [aria-label="Stap terug"]').classList.contains('undo');
    tap('Stap terug');
    return [said, yellow];
  }`), ['skip', true], 'a skip, Back yellow');
  await until('taken back', async () => (await off()) === 'short');
  await t.page.getByRole('button', { name: 'Volgende stap' }).click();
  await t.page.getByRole('button', { name: 'Stap terug' }).waitFor({ timeout: 3000 });
  const enough = t.page.getByRole('button', { name: 'Ik kan niet meer' });
  await enough.waitFor({ timeout: 10000 });
  // Past where it ends at the FTP, in the 16th stair: no time to go, it is up to you.
  await t.page.evaluate(async () => { const { app } = await import('/js/main.js'); const W = await import('/js/engine/workout.js'); app.session.op('seek', W.startOf(app.session.workout, 16)); });
  await until('no time to go', async () => /^daarna 1:00 op \d+ W$/.test(await t.page.locator('.then').innerText()));
  // Legs that turn slower and fall short: no word to pedal faster, but that one may stop.
  await t.page.evaluate(async () => {
    const { sensors } = await import('/js/ble/sensors.js');
    clearInterval(sensors.demo.timer);
    sensors.demo.timer = setInterval(() => sensors.put('trainer', { power: 200, cadence: 55, hr: 170 }), 500);
  });
  const line = () => t.page.locator('.shelter').innerText();
  await until('told that one may stop', async () => (await line()) === 'Kun je niet meer? Dan mag je stoppen: tik op ‘Ik kan niet meer’.');
  await sleep(31000); // a ride is kept from 30 seconds on
  await enough.click();
  await until('cooling down', () => peek(t.page, '(app) => app.session.target().at.i === app.session.workout.steps.length - 1'));
  await until('the cool-down to go', async () => /^laatste stap\s+nog 4:[45]\d$/.test(await t.page.locator('.then').innerText()));
  await t.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await t.page.getByRole('button', { name: /Stop en bewaar/ }).click();
  await t.page.getByText('Geen FTP uit deze test.').waitFor();
  await t.page.getByText(/Er zijn stappen overgeslagen/).waitFor();
  assert.equal(await t.page.getByRole('button', { name: /^Reken voortaan met/ }).count(), 0, 'no FTP to take');
  // Stopped in the warm-up: no FTP of the warm-up's best minute.
  await t.page.getByRole('button', { name: 'Terug' }).click();
  await t.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await t.page.getByRole('button', { name: 'Start', exact: true }).click();
  await until('the test again', () => peek(t.page, '(app) => app.session?.elapsed > 2 && app.session.test && app.session.rec.samples.length > 0'));
  await t.page.evaluate(async () => { const { app } = await import('/js/main.js'); const { samples } = app.session.rec; while (samples.length < 40) samples.push([...samples.at(-1)]); });
  await t.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await t.page.getByRole('button', { name: /Stop en bewaar/ }).click();
  await t.page.getByText(/Je stopte voordat de trappen echt begonnen/).waitFor();
  assert.equal(await t.page.getByRole('button', { name: /^Reken voortaan met/ }).count(), 0, 'no FTP of the warm-up');
  console.log('ok  the FTP test alone: told how and when not, no level; a skip taken back counts not, a skip does, and so does a stop in the warm-up, each said');

  // A workout of one's own: built, saved, ridden, and found back.
  const w = await rider(b, 'Bouwer', { ftp: 200 }, { set: { world3d: false } });
  all.push(w);
  w.page.on('dialog', d => d.accept());
  const press = (name, o = {}) => w.page.getByRole('button', { name, exact: true, ...o }).click();
  const made = () => w.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.workouts') || '[]'));
  await demo(w.page);
  await press('Trainingen');
  await press('Maak je eigen training');
  await w.page.getByLabel('Naam').fill('Dinsdag');
  await press('Herhaal: meer');
  await w.page.getByRole('button', { name: 'Vermogen: meer' }).first().click();
  await w.page.getByRole('button', { name: 'Meer opties' }).first().click();
  await w.page.getByRole('button', { name: 'Trappen: meer' }).first().click();
  await w.page.getByRole('button', { name: 'Hartslag: meer' }).first().click();
  // Typed, one down and up again, and swiped.
  const time = w.page.getByRole('button', { name: /^Duur \d/ }).nth(1);
  await time.click();
  await w.page.keyboard.type('107');
  await w.page.keyboard.press('Enter');
  for (const [key, then] of [['minder', '1:00'], ['minder', '0:55'], ['meer', '1:00'], ['meer', '1:07']]) {
    await w.page.getByRole('button', { name: 'Duur: ' + key }).nth(1).click();
    assert.equal(await time.getAttribute('aria-label'), 'Duur ' + then);
  }
  const box = await time.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await w.page.mouse.move(x, y); await w.page.mouse.down(); await w.page.mouse.move(x + 10, y); await w.page.mouse.move(x + 60, y);
  assert.equal(await time.getAttribute('aria-label'), 'Duur 2:00', 'four steps of 12 px');
  await w.page.mouse.move(x + 10, y);
  assert.equal(await time.getAttribute('aria-label'), 'Duur 1:07', 'and back');
  await w.page.mouse.up();
  await w.page.getByRole('radio', { name: 'watt' }).click();
  await w.page.getByRole('button', { name: /^Vermogen \d/ }).nth(1).click();
  await w.page.keyboard.type('125');
  await w.page.getByRole('radio', { name: '% FTP' }).click();
  assert.equal(await w.page.getByRole('button', { name: /^Vermogen \d/ }).nth(1).getAttribute('aria-label'), 'Vermogen 63%');
  const minus = w.page.getByRole('button', { name: 'Vermogen: minder' }).nth(1);
  await minus.scrollIntoViewIfNeeded();
  await minus.hover();
  await w.page.mouse.down(); await sleep(700); await w.page.mouse.up();
  await press('Blok');
  await press('Eerder');
  await press('Bewaar training');
  const [own] = await made();
  assert.equal(own.name, 'Dinsdag');
  assert.deepEqual(own.blocks.map(x => x.n), [1, 1, 5, 1], 'warm-up, the block moved up, five times, cool-down');
  assert.equal(own.steps.length, 13);
  assert.deepEqual(own.steps[2], { s: 180, p: 1.11, rpm: 90, hr: 0.85 });
  assert.equal(own.steps[3].s, 67);
  assert.ok(own.steps[3].p < 0.62 && own.steps[3].p > 0.5, `125 W, and then held: ${own.steps[3].p}`);
  await press('Start');
  await until('it is ridden', () => peek(w.page, '(app) => app.session?.elapsed > 1 && app.session.plan.workout.steps.length === 13'));
  await press('Stop');
  await press(/Stop en bewaar/);
  await w.page.getByRole('button', { name: 'Terug' }).click().catch(() => {});
  await press('Trainingen');
  await press('Dinsdag aanpassen');
  await press('Verwijder training');
  assert.equal((await made()).length, 0);
  // A guessed FTP is said to be one, and can be set right there.
  await w.page.evaluate(async () => (await import('/js/main.js')).changeMe({ ftp: 0 }));
  await press('Maak je eigen training');
  await w.page.getByText(/W \(geschat\)$/).waitFor();
  await w.page.getByText(/^Dit zijn jouw watts bij een geschatte FTP van \d+ W/).waitFor();
  await w.page.getByRole('button', { name: /^Je FTP \d+ W$/ }).click();
  await w.page.keyboard.type('230');
  await w.page.keyboard.press('Enter');
  await w.page.getByText('Dit zijn jouw watts, bij een FTP van 230 W.', { exact: false }).waitFor();
  assert.equal(await w.page.getByText(/\(geschat\)$/).count(), 0, 'no guess any more');
  assert.equal(await w.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.me')).ftp), 230, 'kept as the FTP');
  await w.page.getByRole('dialog', { name: 'Training maken' }).getByRole('button', { name: 'Sluiten' }).click();
  console.log('ok  a workout of one’s own: built, saved, ridden, changed, deleted; a guessed FTP said so, and set there');

  // The connection away as the 3D world is fetched: this ride goes on on the
  // drawn road, and 3D stays chosen for the next. Where the server has no
  // such world, as before, 2D is chosen.
  const lone = { mode: 'ride', route: 'groesbeek', even: false, together: false, bots: 0 };
  for (const [name, answer, said, kept] of [['Weg', r => r.abort(), 'De 3D-wereld kon niet geladen worden; de getekende weg gaat door.', '3d'],
    ['Leeg', r => r.fulfill({ status: 404 }), 'Deze server heeft geen 3D-wereld van deze route; de getekende weg gaat door.', '2d']]) {
    const off = await rider(b, name, { ftp: 250, kg: 75 }, { set: { solo: { plan: lone, road: null, v: 2 } }, before: ctx => ctx.route('**/worlds/*.bin*', answer) });
    await demo(off.page);
    await off.page.getByRole('button', { name: /Alleen rijden/ }).click();
    await off.page.getByRole('button', { name: 'Start', exact: true }).click();
    await off.page.getByText(said).waitFor({ timeout: 60000 });
    assert.equal(await off.page.evaluate(async () => (await import('/js/screens/picture.js')).picture()), kept, name);
    assert.deepEqual(off.errors, []);
    await off.ctx.close();
  }
  console.log('ok  the 3D world not fetched: the drawn road for this ride, and 3D still chosen');

  // Files from elsewhere: a .zwo with ramps, riding free, all out and words
  // of its own; an .erg in watts that names no FTP. Out again as .zwo and as
  // a FIT workout. Ours each say in a sentence what they are for.
  const z = await rider(b, 'Bestand', { ftp: 250 }, { set: { world3d: false } });
  all.push(z);
  z.page.on('dialog', d => d.accept());
  const zap = (name, o = {}) => z.page.getByRole('button', { name, exact: true, ...o }).first().click();
  await demo(z.page);
  await zap('Trainingen');
  await z.page.getByText('Anderhalf uur rustig, af en toe met snelle benen', { exact: false }).waitFor();
  await z.page.getByText('De dag voor een wedstrijd of tocht', { exact: false }).waitFor();
  const pickFile = (name, text) => z.page.locator('dialog input[type=file]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  await pickFile('vrij.zwo', `<workout_file><name>Vrij &amp; vol</name><description>Om te proberen.</description><workout>
    <Warmup Duration="20" PowerLow="0.4" PowerHigh="0.6"><textevent timeoffset="0" message="Daar gaan we"/></Warmup>
    <FreeRide Duration="8"/><MaxEffort Duration="8"/><Cooldown Duration="60" PowerLow="0.3" PowerHigh="0.6"/></workout></workout_file>`);
  await z.page.getByText('Om te proberen.').waitFor();
  await pickFile('kort.erg', '[COURSE HEADER]\nMINUTES WATTS\n[END COURSE HEADER]\n[COURSE DATA]\n0 125\n5 125\n5 250\n8 250\n[END COURSE DATA]');
  await z.page.getByText('Het bestand noemt geen FTP: de watts tellen als delen van jouw 250 W.', { exact: false }).waitFor();
  // A run from the same calendar is no ride.
  await pickFile('loop.zwo', '<workout_file><name>Duurloop</name><sportType>run</sportType><workout><SteadyState Duration="1800" Power="0.7"/></workout></workout_file>');
  await z.page.getByText('Dit is een looptraining. Indoor Tourist rijdt alleen op de fiets.').waitFor();
  const kept = await z.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.workouts')));
  assert.deepEqual(kept.map(x => x.name), ['kort', 'Vrij & vol']);
  assert.deepEqual(kept[0].steps, [{ s: 300, p: 0.5 }, { s: 180, p: 1 }]);
  assert.deepEqual(kept[1].steps.slice(1, 3), [{ s: 8, p: 0.6, free: true }, { s: 8, p: 1.5, max: true }]);
  await zap('Vrij & vol aanpassen');
  const saved = async name => { const d = z.page.waitForEvent('download'); await zap(name); return d; };
  const zd = await saved('Bewaar als .zwo');
  assert.equal(zd.suggestedFilename(), 'Vrij-vol.zwo');
  assert.match(readFileSync(await zd.path(), 'utf8'), /<FreeRide Duration="8"\/>\s*<MaxEffort Duration="8"\/>/);
  const fd = await saved('Bewaar als FIT');
  const fit = readFileSync(await fd.path());
  assert.equal(fd.suggestedFilename(), 'Vrij-vol.fit');
  assert.equal(crc(fit), 0, 'a whole FIT file');
  assert.ok(fit.includes(Buffer.from('Vrij & vol\0')) && fit.includes(Buffer.from('Alles wat je hebt\0')));
  await z.page.keyboard.press('Escape');
  // Ridden: its words at their second; free and all out without a target,
  // and the trainer lets go.
  await z.page.getByRole('button', { name: /^Vrij & vol/ }).first().click();
  await z.page.locator('dialog[aria-label="Trainingen"]').waitFor({ state: 'detached' });
  await z.page.getByText('Om te proberen.').waitFor();
  await zap('Start');
  await until('the file’s own words, at their second: the very first', async () => (await z.page.locator('#note').innerText()) === 'Daar gaan we', 30000);
  const flag = () => z.page.locator('.moment.show').innerText();
  await until('a flag that says that the trainer lets go', async () => /^Vrij rijden · .*\nDe trainer laat je even los$/.test(await flag()));
  await until('riding free', () => peek(z.page, '(app) => app.session.elapsed > 20.5 && app.session.elapsed < 27 && !app.session.erg && !app.session.target().watts'), 30000);
  assert.equal(await z.page.locator('.dash .aim').innerText(), 'Vrij rijden');
  await until('all out', async () => (await z.page.locator('.dash .aim').innerText()) === 'Alles wat je hebt!');
  assert.equal(await peek(z.page, '(app) => app.session.erg'), false);
  await until('a target again', () => peek(z.page, '(app) => app.session.erg && app.session.target().watts > 0'));
  // One that starts free, with words at its first second: both said at the start.
  await zap('Stop');
  await zap(/Stop en bewaar/);
  await zap('Terug');
  await zap('Trainingen');
  await pickFile('los.zwo', `<workout_file><name>Los</name><workout><FreeRide Duration="30"><textevent timeoffset="0" message="Welkom."/></FreeRide>
    <SteadyState Duration="60" Power="0.6"/></workout></workout_file>`);
  await z.page.getByRole('button', { name: /^Los/ }).first().click();
  await z.page.locator('dialog[aria-label="Trainingen"]').waitFor({ state: 'detached' });
  await zap('Start');
  await until('words and riding free, at once', async () => (await flag()) === 'Vrij rijden · 0:30\nDe trainer laat je even los' && (await z.page.locator('#note.passing').innerText()) === 'Welkom.', 15000);
  console.log('ok  workout files: .zwo with ramps, free, all out, words and its description; .erg in watts; out as .zwo and FIT; ridden free with the trainer let go, from the first second on');

  // A plan: the next workout ready in the list; ridden for the most part,
  // on to the one after.
  const pl = await rider(b, 'Schema', { ftp: 250 }, { set: { world3d: false } });
  all.push(pl);
  const pp = (name, o = {}) => pl.page.getByRole('button', { name, exact: true, ...o }).first().click();
  await demo(pl.page);
  await pp('Trainingen');
  await pl.page.getByRole('button', { name: /^Volg een schema/ }).click();
  await pl.page.getByRole('radio', { name: /^Basis/ }).click();
  await pl.page.getByText('Week 6').waitFor();
  await pp('Begin met dit schema');
  const planned = pl.page.locator('.plan-next');
  assert.match(await planned.innerText(), /^Basis, week 1 van 6: training 1 van 3\s+FTP-test \(ramp\)/);
  await pp('Sla deze over');
  assert.match(await planned.innerText(), /^Basis, week 1 van 6: training 2 van 3\s+Rustig rijden/);
  await planned.locator('button.pick').click();
  await pl.page.locator('dialog[aria-label="Trainingen"]').waitFor({ state: 'detached' });
  await pl.page.getByText('Veertig minuten rustig doortrappen', { exact: false }).waitFor();
  // Something chosen here keeps this ride alone for the next time.
  await pl.page.getByRole('radio', { name: 'Route rijden' }).click();
  await pl.page.getByRole('radio', { name: 'Training' }).click();
  // Ridden, and deleted at the stop after a second question that says what
  // goes: nothing kept, the times it put in the record book out again (one
  // beaten, one new), the plan not on; home. Then ridden again, and kept.
  await pp('Start');
  await until('riding the plan’s next', () => peek(pl.page, '(app) => app.session?.workout?.id === "easy" && app.session.rec.samples.length > 0'));
  await asReal(pl.page);
  const book = await pl.page.evaluate(async () => {
    const { app } = await import('/js/main.js');
    const s = app.session;
    while (s.rec.samples.length < 2000) s.rec.samples.push([...s.rec.samples.at(-1)]);
    s.segs = [{ id: 'k1', kind: 'kom', from: 100, to: 960 }, { id: 's', kind: 'sprint', from: 1000, to: 1500 }];
    const was = { [`${s.road}:k1-860`]: { secs: 500, at: 1 } };
    localStorage.setItem('waaier.records', JSON.stringify(was));
    const times = [{ id: 'k1', secs: 400 }, { id: 's', secs: 30 }];
    s.splits = { step: () => times.splice(0), now: () => [] };
    return was;
  });
  const records = () => pl.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.records')));
  await until('both in the book', async () => Object.keys(await records()).length === 2 && Object.values(await records()).every(x => x.secs !== 500));
  await pp('Stop');
  await pp('Stop en verwijder de rit');
  const stopping = pl.page.getByRole('dialog', { name: 'Stoppen met rijden?' });
  await stopping.getByText('Deze rit wordt niet bewaard op dit apparaat, en gaat nergens heen: niet naar Strava, intervals.icu of Endurain. Terughalen kan niet.').waitFor();
  assert.equal(await stopping.getByText(/De groep/).count(), 0, 'alone, no word of a group');
  await pp('Nee, terug');
  await stopping.getByRole('button', { name: /Stop en bewaar/ }).waitFor();
  await pp('Stop en verwijder de rit');
  await pp('Ja, verwijder de rit');
  await pl.page.locator('.home').waitFor();
  await until('said so', async () => (await pl.page.locator('#note').innerText()) === 'De rit is verwijderd.', 3000);
  assert.deepEqual(await records(), book, 'the record book as before the ride');
  assert.deepEqual(await pl.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.schedule'))), { id: 'base', n: 1 }, 'the plan not on');
  assert.equal(await pl.page.evaluate(() => localStorage.getItem('waaier.live')), null, 'no ride left open');
  assert.equal(await pl.page.evaluate(async () => (await (await import('/js/store.js')).rides.all()).length), 0, 'none kept');
  await pp('Alleen rijden', { exact: false });
  await pl.page.locator('dialog button.pick', { hasText: 'Rustig rijden' }).waitFor();
  await pp('Start');
  await until('riding the plan’s next', () => peek(pl.page, '(app) => app.session?.workout?.id === "easy" && app.session.rec.samples.length > 0'));
  await pl.page.evaluate(async () => { const { app } = await import('/js/main.js'); const { samples } = app.session.rec; while (samples.length < 2000) samples.push([...samples.at(-1)]); });
  await pp('Stop');
  await pp(/Stop en bewaar/);
  await pl.page.getByText('Gedaan voor je schema. Volgende keer: Duurrit 90 min.').waitFor();
  assert.deepEqual(await pl.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.schedule'))), { id: 'base', n: 2 });
  // Riding alone from home: the plan's next, not the one just ridden.
  await pp('Terug');
  await pp('Alleen rijden', { exact: false });
  await pl.page.locator('dialog button.pick', { hasText: 'Duurrit 90 min' }).waitFor();
  await pl.page.keyboard.press('Escape');
  // The FTP test counts once it gave an FTP: on the fifteenth stair the legs
  // gave out, at not half its length.
  await pl.page.evaluate(() => localStorage.setItem('waaier.schedule', JSON.stringify({ id: 'base', n: 0 })));
  await pp('Alleen rijden', { exact: false });
  await pl.page.locator('dialog button.pick', { hasText: 'FTP-test (ramp)' }).waitFor();
  await pp('Start');
  await until('the test', () => peek(pl.page, '(app) => app.session?.test && app.session.rec.samples.length > 0'));
  await pl.page.evaluate(async () => {
    const { app } = await import('/js/main.js');
    const { samples } = app.session.rec;
    while (samples.length < 300 + 14.5 * 60) samples.push([...samples.at(-1)]);
    app.session.watch.high = 15;
  });
  assert.equal(await peek(pl.page, '(app) => app.session.testOff'), '');
  await pp('Stop');
  await pp(/Stop en bewaar/);
  await pl.page.getByText('Gedaan voor je schema. Volgende keer: Rustig rijden.').waitFor();
  assert.deepEqual(await pl.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.schedule'))), { id: 'base', n: 1 });
  console.log('ok  a plan: the next workout ready, from home too, skipped, deleted or ridden, then the one after; its FTP test counts once it gives one');
  console.log('ok  a ride deleted at the stop, after a second question: nothing kept, its records out of the book again, the plan not on');

  // With nine others: each one's tile has the gap to them, mine my place,
  // which the box over the road has too, with what is left to the finish.
  // Sideways the tiles start at the left edge, over the numbers.
  const many = await rider(b, 'Negen', { ftp: 250 }, { set: { world3d: false } });
  all.push(many);
  await demo(many.page);
  await many.page.evaluate(() => localStorage.setItem('waaier.solo', JSON.stringify({ plan: { mode: 'ride', route: 'groesbeek', even: true, together: false, bots: 9, finish: { laps: 1 } }, road: null, v: 2 })));
  await many.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await many.page.getByRole('button', { name: 'Start', exact: true }).click();
  await until('the count before the start', async () => (await many.page.locator('.tile').count()) === 10 && (await many.page.locator('.count').textContent()) !== '');
  assert.equal((await many.page.locator('.tile .live').allTextContents()).join(''), '', 'no gap before the start, and no share of the FTP');
  await until('the gap to each of the nine', async () => (await many.page.locator('.tile:not(.mine) .live').allTextContents()).filter(t => /^(\d+ (s|m)|\d+:\d\d|naast je)$/.test(t)).length === 9, 20000);
  await until('my place, twice', async () => (await many.page.locator('.tile.mine .live').textContent()) === (await many.page.locator('.race strong').textContent()));
  assert.match(await many.page.locator('.race').innerText(), /^\d+e van 10\nfinish over [\d,]+ km$/);
  // On a phone upright so many are one line each, and leave the road in sight.
  const row = await many.page.locator('.faces').evaluate(e => [e.offsetHeight, ...[...e.children].map(t => t.offsetHeight)]);
  assert.ok(row[0] < 200 && row.slice(1).every(x => x === 44), `ten tiles on a phone: ${row}`);
  const size = many.page.viewportSize();
  for (const [width, height] of [[844, 390], [1180, 820]]) {
    await many.page.setViewportSize({ width, height });
    await sleep(500);
    const [tile, dash] = await Promise.all([many.page.locator('.tile').first().boundingBox(), many.page.locator('.dash').boundingBox()]);
    assert.ok(tile.x < 12 && tile.y + tile.height < dash.y, `${width} px: the tiles from the left edge, over the numbers: ${JSON.stringify([tile, dash])}`);
    await many.page.evaluate(async () => (await import('/js/ui.js')).note('Een bericht dat zo lang is dat het twee regels nodig heeft, ook op een groot scherm.'));
    const said = await many.page.locator('#note.show').boundingBox();
    assert.ok(said.x >= dash.x + dash.width, `${width} px: a note beside the numbers, not over them: ${JSON.stringify([said, dash])}`);
  }
  await many.page.setViewportSize(size);
  // Each on its own place across the road, as the picture is given it (engine/bunch.js).
  const sides = await peek(many.page, '(app) => { const s = app.session; return [s.you, ...s.others.map(o => o.id)].map(id => s.bunch.of(id, 0).side); }');
  assert.ok(sides.length === 10 && new Set(sides.map(x => x.toFixed(2))).size > 5 && sides.every(x => Math.abs(x) < 2.5), `ten riders across the road: ${sides.map(x => x.toFixed(2))}`);
  console.log('ok  with nine others: the gap to each on their tile, my place on mine, the box over the road with my place and the finish; sideways the tiles from the left edge, and a note beside the numbers; each has a place of its own across the road');

  // Kept together with company: who stops pedalling is let go, by the
  // company too, which hears my watts as a group would, not their slow fall.
  const lo = await rider(b, 'Los', { ftp: 250 }, { set: { world3d: false } });
  all.push(lo);
  await demo(lo.page);
  await legs(lo.page, 200);
  await lo.page.evaluate(() => localStorage.setItem('waaier.solo', JSON.stringify({ plan: { mode: 'ride', route: 'groesbeek', even: false, together: true, bots: 1 }, road: null, v: 2 })));
  await lo.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await lo.page.getByRole('button', { name: 'Start', exact: true }).click();
  await until('riding with one of the company', () => peek(lo.page, '(app) => app.session?.ride.together && app.session.company?.bots.length === 1 && app.session.ride.v > 5'), 30000);
  // The settings on the way are those of before the ride, on their Screen
  // tab at first: my rider too, whose name and jersey my own tile then has;
  // only the level is not there, as it would set my FTP back to a guess.
  const mineNow = await settings(lo.page, 'Vorm');
  assert.deepEqual(await mineNow.getByRole('radiogroup', { name: 'Instellingen' }).getByRole('radio').allInnerTexts(), ['Renner', 'Vorm', 'Rijden', 'Beeld', 'Scherm']);
  assert.equal(await mineNow.getByRole('button', { name: /^FTP 250 W/ }).count(), 1);
  assert.equal(await mineNow.getByRole('radiogroup', { name: 'Niveau' }).count(), 0, 'no level on the way');
  await settings(lo.page, 'Rijden');
  await mineNow.locator('.kit').getByRole('button', { name: 'Trainer verbinden' }).waitFor(); // this browser has no Bluetooth: the way to why
  await settings(lo.page, 'Renner');
  await mineNow.getByRole('radiogroup', { name: 'Kleur', exact: true }).getByRole('radio', { name: 'Bruin' }).click();
  await mineNow.getByRole('textbox', { name: 'Je naam' }).fill('Zus');
  await lo.page.keyboard.press('Escape');
  await until('my own tile as I am now', () => lo.page.evaluate(() => { const t = document.querySelector('.tile.mine');
    return t.querySelector('.jersey').textContent === 'Z' && t.style.getPropertyValue('--c') === '#8a5a2b'; }));
  console.log('ok  one sheet of settings, before the ride and on the way: my name and jersey changed on the way show on my own tile, also alone');
  await legs(lo.page, 0);
  await until('let go, by the company too', () => peek(lo.page, `(app) => { const s = app.session, bot = s.company.bots[0].ride;
    return s.ride.band === 0 && bot.band === 0 && bot.d - s.ride.d > 6 && s.ride.v > 1; }`), 20000);
  console.log('ok  kept together with company: who stops pedalling is let go, by the company too');

  // A race alone, against company of a fixed level: the group's choices in
  // a sheet of their own, two riders like you at first, the three ways one
  // at a time; a finish turns the FTP % level off; their pace by − and +,
  // typed in watts or on the slider; on the bike the place, the gaps and
  // the line, and who leads is told so; after it the result, the time
  // against the record, badges.
  const q = await rider(b, 'Racer', { ftp: 250, kg: 70 }, { set: { world3d: false } });
  all.push(q);
  const tap = (name, o = {}) => q.page.getByRole('button', { name, exact: true, ...o }).click();
  await demo(q.page);
  await legs(q.page, 300);
  const sheet = q.page.getByRole('dialog', { name: 'Alleen rijden' });
  // The workout set ready the first time: an easy one, but for who trains or knows their FTP.
  for (const [ftp, level, name] of [[0, 'new', 'Rustig rijden'], [0, 'some', 'Rustig rijden'], [0, 'fit', 'Sweetspot 3×10'], [250, 'some', 'Sweetspot 3×10']]) {
    await q.page.evaluate(async x => { localStorage.removeItem('waaier.solo'); (await import('/js/main.js')).changeMe(x); }, { ftp, level });
    await q.page.getByRole('button', { name: /Alleen rijden/ }).click();
    await sheet.getByRole('radio', { name: 'Training' }).click();
    assert.equal(await sheet.locator('.pick b').first().innerText(), name, `${ftp} W, ${level}`);
    await q.page.keyboard.press('Escape');
  }
  await q.page.evaluate(() => localStorage.removeItem('waaier.solo'));
  await q.page.getByRole('button', { name: /Alleen rijden/ }).click();
  const groupRow = sheet.getByRole('button', { name: /Wie er meerijdt/ });
  assert.match(await groupRow.innerText(), /^Ieder voor zich · 2 computerrijders, zoals jij/, 'two riders like you, at first');
  const solo = () => q.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.solo')).plan);
  await groupRow.click();
  const group = q.page.getByRole('dialog', { name: 'Computerrijders', exact: true });
  const way = name => group.getByRole('radio', { name: new RegExp(`^${name}`) });
  const on = async name => (await way(name).getAttribute('aria-checked')) === 'true';
  await way('Bij elkaar blijven').click();
  assert.deepEqual([await on('FTP %-niveau'), await on('Bij elkaar blijven'), await on('Ieder voor zich')], [false, true, false]);
  await way('FTP %-niveau').click();
  assert.deepEqual([await on('FTP %-niveau'), await on('Bij elkaar blijven'), await on('Ieder voor zich')], [true, false, false]);
  assert.deepEqual(await solo().then(p => [p.even, p.together]), [true, false], 'one way at a time');
  for (let i = 0; i < 9; i++) await tap('Computerrijders: meer');
  assert.equal(await group.getByRole('group', { name: 'Computerrijders' }).innerText(), '9', 'nine at most');
  for (let i = 0; i < 7; i++) await tap('Computerrijders: minder');
  await way('Een eigen tempo').click();
  const pace = group.getByRole('group', { name: 'Tempo van de computerrijders' });
  assert.match(await pace.innerText(), /^2,7 W\/kg\s+189 W$/, 'from 75% of my FTP');
  // Typed in watts, it is W/kg of my weight.
  await pace.getByRole('button', { name: /^Tempo van de computerrijders 2,7/ }).click();
  await pace.getByRole('textbox').fill('210');
  await pace.getByRole('textbox').press('Enter');
  assert.match(await pace.innerText(), /^3,0 W\/kg\s+210 W$/);
  assert.equal(await solo().then(p => p.pace), 3);
  const slider = group.getByRole('slider', { name: 'Tempo van de computerrijders' });
  await slider.fill('2.2');
  assert.match(await pace.innerText(), /^2,2 W\/kg\s+154 W$/, 'the slider moves the number');
  await tap('Tempo van de computerrijders: minder');
  await tap('Tempo van de computerrijders: minder');
  assert.equal(await slider.inputValue(), '2', 'and the number the slider');
  await q.page.keyboard.press('Escape');
  await tap('Finish: meer');
  await sheet.getByText(/^Een wedstrijd van [\d,]+ km: wie is het eerst binnen\?$/).waitFor();
  assert.equal(await sheet.getByRole('group', { name: 'Finish' }).innerText(), '1 ronde');
  assert.match(await groupRow.innerText(), /^Ieder voor zich · 2 computerrijders, 2,0 W\/kg/, 'a race rides on real watts');
  assert.deepEqual(await solo().then(p => [p.finish, p.pace, p.bots, p.even, p.together]), [{ laps: 1 }, 2, 2, false, false]);
  // A short line, for the check, and a record to beat on it.
  await q.page.keyboard.press('Escape');
  await q.page.evaluate(() => {
    const solo = JSON.parse(localStorage.getItem('waaier.solo'));
    localStorage.setItem('waaier.solo', JSON.stringify({ ...solo, plan: { ...solo.plan, finish: { km: 0.6 } } }));
    localStorage.setItem('waaier.records', JSON.stringify({ 'groesbeek:fin:600': { secs: 999, at: 1 } }));
  });
  await q.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await tap('Start');
  const raceBox = () => q.page.locator('.race').innerText().catch(() => '');
  await until('in the race', () => peek(q.page, '(app) => !!app.session?.rec'));
  await asReal(q.page);
  await until('the race box', async () => /^\de van 3\n/.test(await raceBox()) && /finish over/.test(await raceBox()), 15000);
  let lead = false;
  let gap = false;
  const handed = []; // how to hand over the lead, as said
  const noteText = () => q.page.locator('#note.show').innerText().catch(() => '');
  await until('in first', async () => {
    lead ||= await q.page.locator('.shelter.lead').count() > 0 && /^(Op kop|Je haalt in)$/.test(await q.page.locator('.shelter').innerText());
    gap ||= (await q.page.locator('.tile:not(.mine) .gap:not(.up)').allTextContents()).some(t => /^\d+ s$/.test(t));
    if (!handed.length && /^Op kop: /.test(await noteText())) handed.push(await noteText());
    if (lead && gap) await legs(q.page, 420); // they sprint for the line: so do I
    return /^Binnen: 1e van 3\n\d:\d\d$/.test(await raceBox());
  }, 100000);
  assert.ok(lead, 'at the front it says so, in yellow');
  assert.ok(gap, 'the gap to who is behind, in seconds, on their tile');
  assert.ok(handed.every(x => /Rij een poosje 10% rustiger, dan komt de volgende voorbij\.$/.test(x)), `how to hand over: ${handed}`);
  await until('the company in too', () => peek(q.page, '(app) => app.session.room.riders.every(r => r.times?.fin > 0)'), 90000); // up the hill, some 50 s after me
  await until('their times on their tiles', async () => (await q.page.locator('.tile:not(.mine) .gap').allTextContents()).every(t => /^\d:\d\d$/.test(t)), 3000);
  // At the line the sprint, the lap and the finish end at once: one flag,
  // the finish first, not the sprint over it.
  await peek(q.page, `(app) => app.session.news.push({ id: 'lap', secs: 754, pr: true, was: 800 }, { id: 's', secs: 45.2 }, { id: 'fin', secs: 754 })`);
  await until('one flag at the line', async () => (await q.page.locator('.moment.show').innerText()) === 'Finish! 1e van 3\n12:34\nRonde: 12:34 · Record! 46 s sneller\nSprint: 0:45', 3000);
  // Two laps more for the list of my times: each counted once.
  await peek(q.page, `(app) => app.session.records.push({ id: 'lap', secs: 754, was: 800, pr: true }, { id: 'lap', secs: 760, was: 754 })`);
  await tap('Stop');
  // What the ride said last goes with it, not over the numbers after it.
  await q.page.evaluate(async () => (await import('/js/ui.js')).note('Rij rustig uit.', { ms: 60000, kind: 'passing' }));
  await tap(/Stop en bewaar/);
  const result = q.page.locator('.board', { has: q.page.getByRole('heading', { name: 'Uitslag' }) });
  await result.waitFor();
  assert.equal(await q.page.locator('#note.show').count(), 0);
  // Read again where the screen was drawn anew meanwhile: what it left has no lines of text.
  let places = [];
  await until('three places', async () => { places = await result.locator('.places li').allInnerTexts(); return places.length === 3 && places.every(x => /^\d\s/.test(x)); });
  assert.match(places[0], /^1\s+Racer \(jij\)\s+\d:\d\d$/);
  assert.match(places[2], /^3\s+\S+\s+\+[\d,]+ s$/);
  await result.getByText('Ieders gewicht telde, zoals buiten.').waitFor();
  const times = q.page.locator('.board', { has: q.page.getByRole('heading', { name: 'Jouw tijden' }) });
  assert.match(await times.locator('li').first().innerText(), /^Finish · 0,6 km\s+\d:\d\d\s+PR!$/);
  assert.deepEqual((await times.locator('li .grow').allInnerTexts()).filter(x => /^Ronde/.test(x)), ['Ronde 1', 'Ronde 2']);
  const won = () => q.page.locator('.badges li').allInnerTexts();
  await until('badges', async () => (await won()).length === 4);
  assert.deepEqual(await won(), ['Eerste rit', 'Over de streep', 'Gewonnen', 'Een record']);
  await tap('Terug');
  await tap('Mijn ritten');
  await q.page.getByText(/· 1e van 3 · PR!$/).waitFor();
  assert.deepEqual(await won(), ['Eerste rit', 'Over de streep', 'Gewonnen', 'Een record']);
  const told = handed.length ? ' (how to hand over: ride 10% easier)' : '';
  // Again, on the demo trainer's own account, and put just before the line
  // with my dot on the profile: over it there is no finish and no time, the sprint after
  // it is no record, and the ride earns nothing.
  const booked = await q.page.evaluate(() => localStorage.getItem('waaier.records'));
  await tap('Terug');
  await q.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await tap('Start');
  await until('the race box again', async () => /finish over/.test(await raceBox()), 15000);
  await until('riding', () => peek(q.page, '(app) => app.session.rec.samples.length > 0'));
  // What the riders' tiles say: a tap on my own gives the next, for all of them, kept on the device.
  {
    const said = () => q.page.locator('.tile:not(.mine) .live').first().innerText(), mineTile = q.page.getByRole('button', { name: /^Jij: toon/ });
    for (const [what, like] of [['metres', /^\d+ m$|^naast je$/], ['watts', /^\d+ W$/], ['the share of the FTP', /^\d+%$/], ['seconds', /^\d+ s$|^\d+ m$|^\d+:\d\d$|^naast je$/]]) {
      await mineTile.click();
      await until(what, async () => like.test(await said()));
    }
    assert.equal(await q.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.hud')).stat), 'secs');
  }
  await q.page.locator('.course').click(); // the road around me: on the whole route it is less than a finger's width
  await drag(q.page, 580);
  await q.page.getByText('Je bent langs de weg verzet: deze rit heeft geen finish meer.').waitFor();
  await peek(q.page, `(app) => { const { samples } = app.session.rec; while (samples.length < 40) samples.push([...samples.at(-1)]); }`);
  await until('over the line', () => peek(q.page, '(app) => app.session.ride.d > 770'), 30000);
  assert.doesNotMatch(await raceBox(), /finish over|Binnen/);
  assert.deepEqual(await peek(q.page, '(app) => [app.session.times, app.session.records, app.session.race().line]'), [{}, [], 0]);
  assert.match(await q.page.locator('.m-rpm').innerText(), /^\d+\s+rpm$/, 'without a target the unit');
  // Past the sign of a village its name, for a moment.
  await peek(q.page, '(app) => app.session.jump(5642)');
  await until('the village', async () => (await q.page.locator('.shelter').innerText()) === 'Beek', 5000);
  await peek(q.page, '(app) => app.session.jump(4000)');
  await until('and no more', async () => !/Beek/.test(await q.page.locator('.shelter').innerText()), 5000);
  await peek(q.page, `(app) => { const s = app.session, one = [{ id: 's', secs: 1 }]; s.splits = { step: () => one.splice(0), now: () => [] }; }`);
  await until('the sprint timed', () => peek(q.page, '(app) => app.session.records.length === 1'));
  await tap('Stop');
  await tap(/Stop en bewaar/);
  await q.page.getByText('Van de proeftrainer: geen records van jou.').waitFor();
  assert.match(await times.locator('li').innerText(), /^Sprint .*\s+0:01$/);
  assert.equal(await won().then(x => x.length), 0);
  assert.equal(await q.page.evaluate(() => localStorage.getItem('waaier.records')), booked, 'the record book as it was');
  console.log('ok  put along the road by the demo trainer: no finish and no time over what was jumped, and what it pedals is no record');
  console.log(`ok  a race alone against company of 2 W/kg: real watts, the place, the gap, who leads${told}; the line in one flag; the result, laps, a PR and badges after it`);
  assert.deepEqual(all.flatMap(r => r.errors), []);
} catch (e) {
  console.error('FAILED', e.message, all.flatMap(r => r.errors));
  for (const r of all) await r.page.screenshot({ path: `/tmp/more-${r.name || 'a'}.png` });
  process.exitCode = 1;
}
await b.close();
stop();
