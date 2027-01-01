// The sounds of a ride and the flags with them: the countdown to a step on
// the second of the workout's clock, taken back at a pause, none kept while the
// browser holds its sound; no cue at volume 0; the next step, the interval
// and the end on a flag, with confetti; a lap and a climb of one moment; the
// voice; and the settings.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pack, unpack } from '../../web/js/engine/route.js';
import { metreAt } from '../roads.mjs';
import { demo, launch, legs, peek, rider, serve, sleep } from './lib.mjs';

const stop = await serve();
const b = await launch();
const until = async (what, fn, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(60)) { const x = await fn().catch(() => false); if (x) return x; } throw new Error('never: ' + what); };
// What is started on the audio clock, by the cue's name: when it sounds, ms
// (Date.now), and whether it was taken back before that; and how loud each
// sound is at most. window.held: as before the first tap of a visit.
const listen = ctx => ctx.addInitScript(() => {
  window.played = [];
  window.peaks = new Map();
  const [start, end, cut] = [AudioBufferSourceNode.prototype.start, AudioScheduledSourceNode.prototype.stop, OfflineAudioContext.prototype.startRendering];
  const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
  Object.defineProperty(AudioContext.prototype, 'state', { get() { return window.held ? 'suspended' : state.call(this); } });
  OfflineAudioContext.prototype.startRendering = async function () {
    const made = await cut.call(this);
    window.peaks.set(made, [0, made.numberOfChannels - 1].flatMap(i => [...made.getChannelData(i)]).reduce((a, x) => Math.max(a, Math.abs(x)), 0));
    return made;
  };
  AudioBufferSourceNode.prototype.start = function (at = 0, ...rest) {
    const { currentTime, outputLatency } = this.context;
    window.audio = this.context;
    if (window.peaks.has(this.buffer) && !(this.context instanceof OfflineAudioContext)) window.played.push(this.is = { buffer: this.buffer, at: Date.now() + (Math.max(at, currentTime) - currentTime + (at > currentTime ? Math.min(0.4, outputLatency || 0) : 0)) * 1000 });
    return start.call(this, at, ...rest);
  };
  // Two voices: one of the device, one that asks a server. What is said: [text, voice].
  window.said = [];
  const voices = [{ name: 'Ver', lang: 'nl-NL', localService: false }, { name: 'Eigen', lang: 'nl-NL', localService: true }];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => voices, cancel() {}, speak(u) { window.said.push([u.text, u.voice.name]); } } });
  AudioScheduledSourceNode.prototype.stop = function (at = 0) { if (this.is && Date.now() < this.is.at) this.is.off = true; return end.call(this, at); };
});
const all = [];
try {
  const step = (s, p, more) => ({ s, p, ...more });
  const workout = { id: 'own-1', name: 'Kort', steps: [step(40, 0.5), step(40, 0.95), step(40, 0.5), step(40, 1.1, { rpm: 95 }), step(40, 0.5)] };
  const set = { world3d: false, workouts: [workout], solo: { plan: { mode: 'workout', workout, route: 'veluwezoom', even: false, bots: 0 }, road: null, v: 2 } };
  const r = await rider(b, 'Jaap', { ftp: 250, kg: 72 }, { width: 1280, height: 720, set, before: listen });
  all.push(r);
  const { page } = r;
  const tap = (name, o = {}) => page.getByRole('button', { name, exact: true, ...o }).first().click();
  // What sounded, by the name its sound is kept under: [{name, at, off}].
  const played = page => page.evaluate(async () => { const { cut } = await import('/js/sound.js'), names = new Map([...cut].map(([k, v]) => [v, k])); return window.played.splice(0).map(({ buffer, at, off }) => ({ name: names.get(buffer), at, off })); });
  const calls = new Set(await page.evaluate(async () => Object.keys((await import('/js/engine/sounds.js')).CALLS)));
  // The cues since the last look that did sound, or will, in that order: [name, ms].
  const cues = async () => (await played(page)).filter(x => !x.off).map(x => [x.name, x.at]).filter(x => !calls.has(x[0])).sort((x, y) => x[1] - y[1]);
  const on = () => peek(page, '(app) => (app.session?.wait > 0 ? 0 : app.session?.elapsed)');
  const seek = x => page.evaluate(async t => { (await import('/js/main.js')).app.session.op('seek', t); }, x);
  // When the workout's clock is, or was, at t s: ms.
  const when = t => peek(page, `(app) => app.session.clock.at + (${t} - app.session.clock.pos) * 1000`);
  const flag = () => page.locator('.moment.show').innerText();
  const count = () => page.locator('.step strong').innerText();

  // The settings: how loud, kept on the device, and heard at once.
  await demo(page);
  await page.getByRole('button', { name: /Jaap/ }).click();
  await page.getByRole('radio', { name: 'Beeld', exact: true }).click();
  await page.getByRole('heading', { name: 'Geluid' }).waitFor();
  assert.match(await page.getByRole('group', { name: 'Signalen' }).innerText(), /60%/);
  await tap('Signalen: meer');
  await until('kept', () => page.evaluate(() => localStorage.getItem('waaier.volume') === '80'));
  assert.deepEqual(await until('a sound to judge it by', async () => { const x = await cues(); return x.length && x.map(y => y[0]); }), ['up']);
  assert.match(await page.getByRole('group', { name: 'Omgeving' }).innerText(), /40%/);
  // The voice is off unless turned on.
  const voice = page.getByRole('switch', { name: /^Stem/ });
  assert.equal(await voice.getAttribute('aria-checked'), 'false');
  await voice.click();
  await page.keyboard.press('Escape');
  const peaks = () => page.evaluate(async () => { const { cut } = await import('/js/sound.js'), { CALLS, CUES } = await import('/js/engine/sounds.js');
    return cut.size === Object.keys({ ...CUES, ...CALLS }).length && [...cut].map(([k, v]) => [k, window.peaks.get(v)]); });
  for (const [name, x] of await until('each sound made', peaks)) assert.ok(x > 0.02 && x < 1, `${name} peaks at ${x}`);

  // The start, and the change to a harder step: each on its second.
  await page.getByRole('button', { name: /Alleen rijden/ }).click();
  await tap('Start');
  await until('riding', async () => (await on()) > 1);
  const first = await cues();
  assert.deepEqual(first.at(-1)[0], 'go');
  assert.ok(first.slice(0, -1).every(x => x[0] === 'tick') && first.length > 1, `${first}`);
  await seek(35.5);
  await until('counted down large', async () => /^[123]$/.test(await count()));
  assert.deepEqual(await page.evaluate(() => window.said.splice(0)), [['40 seconden op 125 watt', 'Eigen']], 'the first step said, by a voice of the device');
  await until('the next step on a flag', async () => (await flag()) === '238 W · 0:40\nInterval 1 van 2');
  await until('the step', async () => (await on()) > 41);
  const [heard, change] = [await cues(), await when(40)];
  assert.deepEqual(heard.map(x => x[0]), ['tick', 'tick', 'tick', 'up']);
  heard.forEach(([name, at], i) => assert.ok(Math.abs(at - (change - (3 - i) * 1000)) < 80, `${name} ${i}: ${Math.round(at - (change - (3 - i) * 1000))} ms off`));

  assert.deepEqual(await page.evaluate(() => window.said.splice(0)), [['40 seconden op 238 watt', 'Eigen']]);

  // The interval against its target; what it was planned to sound at a pause
  // is taken back, and planned anew when it goes on.
  await sleep(20000 - Math.min(20000, ((await on()) - 40) * 1000));
  await seek(76.5);
  await until('counting', async () => /^[123]$/.test(await count()));
  await tap('Pauze');
  await sleep(300);
  const before = await cues();
  await sleep(3500);
  assert.deepEqual((await cues()).map(x => x[0]), [], 'paused, nothing sounds');
  assert.ok(!before.some(x => x[0] === 'rest'), 'the change taken back');
  await tap('Verder');
  await until('the interval held against its target', async () => /^1\/2 · \d+ W\n(Op doel|\d+ W (onder|boven) je doel).*\nNu 0:40 op 125 W$/.test(await flag()));
  assert.equal((await cues()).at(-1)[0], 'rest');

  // While the browser holds its sound nothing is kept to go off later.
  await page.evaluate(() => { window.held = true; });
  await seek(115.5);
  await until('the next interval', async () => (await on()) > 121);
  await page.evaluate(() => { window.held = false; });
  await sleep(500);
  assert.equal(await page.evaluate(() => window.said.at(-1)?.[0]), '40 seconden op 275 watt, cadans 95', 'a step with a cadence says it');
  assert.deepEqual(await cues(), []);
  // Held again on the way, as by a phone call: what was planned is not kept for after it.
  await seek(156.4);
  await until('the countdown planned', () => page.evaluate(() => window.played.length > 2));
  await page.evaluate(() => window.audio.suspend());
  await sleep(100);
  const at = await page.evaluate(() => Date.now());
  assert.deepEqual((await cues()).filter(x => x[1] > at), []);
  await until('the step', async () => (await on()) > 161);
  await page.evaluate(() => window.audio.resume());

  // The end: a fanfare, what it came to, and confetti; at volume 0 no cue.
  const party = () => page.evaluate(() => !!document.querySelector('canvas.confetti'));
  await page.evaluate(async () => { const { app } = await import('/js/main.js'); const s = app.session.rec.samples; while (s.length < 110) s.push([...s.at(-1)]); });
  await seek(195.5);
  await until('done', async () => /^Klaar! Goed gedaan\n\d min · \d+% op doel/.test(await flag()));
  await until('confetti', party, 3000);
  assert.equal((await cues()).at(-1)[0], 'done');
  await until('it falls and is gone', async () => !(await party()), 12000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => localStorage.setItem('waaier.volume', '0'));
  await seek(150);
  await sleep(400);
  await seek(196);
  await until('done once more', async () => /^Klaar!/.test(await flag()) && (await on()) > 201);
  assert.equal(await party(), false, 'none for who asked for less motion');
  assert.deepEqual(await cues(), [], 'silent at 0');

  // A race of two laps of a road that climbs from its line on: the
  // lap and the climb are one moment, on one flag and with one sound, and
  // after the finish nothing sounds over its fanfare.
  const plan = { mode: 'ride', route: 'amstel', even: false, bots: 0, finish: { laps: 2 } };
  // The last lap of the Amstel Gold Race, begun at the foot of the Cauberg.
  const lap = JSON.parse(readFileSync('web/roads/amstel.json', 'utf8')), r0 = unpack(lap), foot = Math.round(metreAt(r0, [50.86241, 5.82931]) / r0.step);
  const from = a => [...a.slice(foot, -1), ...a.slice(0, foot + 1)], road = JSON.stringify(pack({ ...r0, lat: from(r0.lat), lon: from(r0.lon), ele: from(r0.ele) }));
  const q = await rider(b, 'Racer', { ftp: 250, kg: 72 }, { set: { world3d: false, solo: { plan, road: null, v: 2 } }, before: async ctx => {
    await listen(ctx);
    await ctx.route('**/roads/amstel.json', x => x.fulfill({ contentType: 'application/json', body: road }));
  } });
  all.push(q);
  await demo(q.page);
  await legs(q.page, 300);
  await q.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await q.page.getByRole('button', { name: 'Start', exact: true }).first().click();
  await until('on the road', () => peek(q.page, '(app) => app.session?.ride.d > app.session.start + 4'));
  const near = laps => q.page.evaluate(async n => { const { app } = await import('/js/main.js'); app.session.ride.d = app.session.start + n * app.session.route.total - 8; window.played.splice(0); }, laps);
  const sounded = async () => (await played(q.page)).filter(x => !x.off).map(x => x.name).filter(x => !calls.has(x));
  const sign = () => q.page.locator('.moment.show').innerText();
  await near(1);
  await until('the last lap, and the climb on the same flag', async () => /^Laatste ronde!\nRonde 1: .*\nKlim 1: 1,2 km · 5,4%$/s.test(await sign()));
  assert.deepEqual(await sounded(), ['bell']);
  await near(2);
  await until('the finish', async () => /^Finish! /.test(await sign()));
  await until('on the climb after it', () => peek(q.page, '(app) => app.session.ride.d > app.session.finish + 45'));
  assert.match(await sign(), /^Finish! /);
  assert.deepEqual(await sounded(), ['cheer', 'done']);
  console.log('ok  sounds: every one under its peak; the start and each step on the second, taken back at a pause, none held up, none at 0; '
    + 'the next step, the interval and the end on a flag, with confetti but not for who wants less motion; '
    + 'a lap and the climb from its line on one flag; the voice of the device alone; how loud, in the settings');
  assert.deepEqual(all.flatMap(x => x.errors), []);
} catch (e) {
  console.error('FAILED', e.message, all.flatMap(r => r.errors));
  for (const r of all) await r.page.screenshot({ path: `/tmp/sound-${r.name}.png` });
  process.exitCode = 1;
} finally {
  await b.close();
  stop();
}
