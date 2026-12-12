// Screenshots of the O8 mockups: node docs/mockups/o8/shoot.mjs [name ...]
// Serves the repository on a local port, opens index.html per scene and
// writes beelden/<name>.jpg (1600 × 900; DSF=2 for 2560 × 1440).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = new URL('../../../', import.meta.url).pathname;
const out = new URL('./', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' }).end(await readFile(path)); } catch { res.writeHead(404).end(); }
}).listen(0);
const port = server.address().port;

export const SCENES = (await import('./scenes.mjs')).SCENES;
const want = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: Number(process.env.DSF || 1.25) });
page.on('console', m => console.log('  console:', m.text()));
page.on('pageerror', e => console.log('  error:', e.message));
for (const [name, query] of Object.entries(SCENES)) {
  if (want.length && !want.includes(name)) continue;
  await page.goto(`http://localhost:${port}/docs/mockups/o8/index.html?${query}`);
  await page.waitForFunction(() => window.done, null, { timeout: 120000 });
  const ms = await page.evaluate(() => window.ms);
  await page.screenshot({ path: `${out}beelden/${name}.jpg`, type: 'jpeg', quality: 86 });
  console.log(name, ms ? `${Math.round(ms)} ms` : '');
}
await browser.close();
server.close();
