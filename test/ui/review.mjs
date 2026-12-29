// The dashboard at #review (docs/world3d.md, "Checking it"): it opens from
// the address, draws an object as the 3D world does and lets one turn it, shows
// a texture and plays a sound; what one says of a thing stays after a reload
// and is in the list; and back goes home. node test/ui/review.mjs [folder]
// keeps pictures there.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launch, rider, serve } from './lib.mjs';

const out = process.argv[2], stop = await serve(), b = await launch();
if (out) mkdirSync(out, { recursive: true });
try {
  const { page, errors } = await rider(b, 'Jaap', {}, { width: 1280, height: 900, path: '#review', lang: 'en', touch: false });
  // Nothing moves by itself: only the turning makes another picture, and a machine without a GPU has the time to take it.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const shot = name => out && page.screenshot({ path: `${out}/${name}.png` });
  const button = name => page.getByRole('button', { name, exact: true }), radio = (group, name) => page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click();
  const part = name => radio('What would you like to see?', name), find = name => page.locator('.find').fill(name);
  const drawn = key => page.locator(`[data-key="${key}"] canvas[data-done=yes]`).waitFor({ timeout: 60000 }), seen = () => page.locator('.view[data-done]').waitFor({ timeout: 60000 });
  // How many colours a canvas shows: one that stayed empty has one.
  const colours = sel => page.locator(sel).first().evaluate(c => {
    const to = new OffscreenCanvas(64, 64).getContext('2d');
    to.drawImage(c, 0, 0, 64, 64);
    return new Set(new Uint32Array(to.getImageData(0, 0, 64, 64).data.buffer)).size;
  });

  await find('oak');
  await drawn('objects/trees/oak');
  assert.ok(await colours('[data-key="objects/trees/oak"] canvas') > 100, 'the card of the oak is empty');
  await shot('objects');
  await button('Look at oak').click();
  await seen();
  const view = page.locator('.view');
  await view.focus();
  const before = await view.screenshot();
  assert.ok(before.equals(await view.screenshot()), 'it moves by itself');
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  assert.ok(!before.equals(await view.screenshot()), 'it does not turn');
  await shot('object');
  await radio('Verdict', 'Needs work');
  await page.getByRole('textbox', { name: 'Remark' }).fill('too dark');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByText('1 of ').waitFor();
  await radio('Which', 'Needs work');
  assert.equal(await page.locator('.exhibit').count(), 1);
  await button('Remarks').click();
  assert.match(await page.locator('.sheet pre').innerText(), /^objects\/trees\/oak: Needs work, too dark \(NL nl summer\)$/);
  await page.keyboard.press('Escape');
  await radio('Which', 'All');

  await part('Textures');
  await drawn('textures/ground/grass');
  assert.ok(await colours('[data-key="textures/ground/grass"] canvas') > 100, 'the grass is empty');
  await shot('textures');

  await part('Sounds');
  const play = button('Play lap');
  await play.click();
  await page.locator('.pic.on').waitFor();
  await page.waitForFunction(() => !document.querySelector('.pic.on'), null, { timeout: 15000 }); // it was made, sounded, and ended
  await button('Play rain').click();
  await page.waitForTimeout(600);
  assert.equal(await page.locator('.pic.on').count(), 1, 'the rain does not sound on');
  await shot('sounds');

  await button('Back').click();
  await page.locator('.home').waitFor();
  assert.equal(new URL(page.url()).hash, '');
  assert.deepEqual(errors, []);
  console.log('ok    the dashboard shows, plays and keeps what is said of it');
} finally {
  await b.close();
  await stop();
}
