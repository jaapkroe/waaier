// The pictures of the README, made anew from the app as it is: real rides in
// a real group, in English. The host is a browser, the others are riders of
// this script's own, over the websocket, who ride along near the host. All
// names are made up, and no map tile or street photo is in them.
//
//   make pictures                                   all of them (needs the worlds: make worlds)
//   node docs/screenshots/make.mjs alpe home        some of them, by name
//   node docs/screenshots/make.mjs --out DIR ...    somewhere else, to look at first
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { demo, launch, peek, rider, serve, sleep, PORT } from '../../test/ui/lib.mjs';
import { ROADS, metreAt } from '../../test/roads.mjs';
import { unpack } from '../../web/js/engine/route.js';

const LAPTOP = { width: 1200, height: 675, touch: false }, PHONE = { width: 390, height: 780, scale: 2 }, SMALL = { width: 880, height: 495, touch: false };

// The riders: the host first. A bright bunch, of all sorts.
const ME = { ftp: 262, kg: 71, color: 6, maxhr: 184, asked: true, kit: { design: 9, second: 9, shorts: 10, helmet: 9, socks: 9, high: 2, bike: 9 } };
const CREW = [
  ['Sanne', { ftp: 214, color: 5, woman: true, skin: 2, hair: 3, kit: { design: 8, second: 11, shorts: 13, helmet: 9, socks: 9, high: 2, bike: 11 } }],
  ['Youssef', { ftp: 291, color: 10, skin: 4, hair: 1, kit: { design: 3, second: 10, shorts: 10, helmet: 10, socks: 10, bike: 7 } }],
  ['Tom', { ftp: 246, color: 2, skin: 1, hair: 4, kit: { design: 7, second: 9, shorts: 13, helmet: 9, socks: 9, high: 2, bike: 3 } }],
  ['Noor', { ftp: 198, color: 3, woman: true, skin: 3, hair: 2, kit: { design: 12, second: 9, shorts: 10, helmet: 4, socks: 4, bike: 9 } }],
  ['Bram', { ftp: 310, color: 0, skin: 1, hair: 2, kit: { design: 2, second: 9, shorts: 13, helmet: 1, socks: 9, high: 2, bike: 1 } }],
  ['Ilse', { ftp: 230, color: 14, woman: true, skin: 2, hair: 5, kit: { design: 4, second: 13, shorts: 13, helmet: 15, socks: 15, bike: 13 } }],
  ['Kofi', { ftp: 275, color: 8, skin: 6, hair: 1, kit: { design: 11, second: 7, shorts: 10, helmet: 9, socks: 7, high: 2, bike: 7 } }],
];

// The rides: where on the route (at: the place, [lat, lon]; or m before its end), who with (m ahead
// of the host, or behind; and in a wind y: where across the road, m right of its middle), how hard,
// how fast, in which sky. plan: more of the plan; set: my settings; workout: one of ours, and the
// second it is at; coach: the host watches, and has the coach's screen.
const RIDES = {
  alpe: { route: 'huez', at: [45.08214, 6.06223], with: [3.2, 6.6, 10, 14, 19], watts: 268, v: 4.3, sky: {}, size: { ...LAPTOP, height: 640 } },
  como: { route: 'ghisallo', at: [45.94603, 9.27852], with: [1.2, 5, 9], watts: 221, v: 9.6, sky: {}, size: SMALL, set: { zen: true } },
  chapman: { route: 'capetown', at: [-34.08764, 18.35603], with: [1.2, 5, 9], watts: 238, v: 7.6, sky: {}, size: SMALL, set: { zen: true } },
  hafeet: { route: 'hafeet', at: [24.08675, 55.76478], with: [1.2, 5, 9], watts: 257, v: 4.6, sky: { time: 'evening' }, size: SMALL, set: { zen: true } },
  // The wind from the right, so who leads rides there, and there is no place left for me.
  waaier: { route: 'oosterschelde', at: [51.64416, 3.71567], with: [0.8, 1.55, 2.3, 3.1, 3.85, 4.6, 5.35], y: [-1.2, -0.65, -0.1, 0.45, 1, 1.55, 2.1], watts: 236, v: 10.8,
    plan: { wind: { bft: 6, from: 296 } }, sky: { weather: 'clouds' }, size: { ...LAPTOP, height: 640 } },
  kwaremont: { route: 'ronde', at: [50.77774, 3.52516], with: [3, 5, 9], watts: 291, v: 5.8, sky: { season: 'spring' }, size: SMALL, set: { zen: true } },
  stelvio: { route: 'prato', at: [46.53247, 10.48838], with: [1.2, 5, 9], watts: 248, v: 4.1, sky: { weather: 'rain' }, size: SMALL, set: { zen: true } },
  golden: { route: 'marin', at: [37.81894, -122.4786], with: [1.2, 5, 9, 14], watts: 224, v: 9.1, sky: {}, size: SMALL, set: { zen: true } },
  strade: { route: 'siena', at: [43.27346, 11.54397], with: [1.2, 5, 9], watts: 233, v: 8.1, sky: { time: 'evening' }, size: SMALL, set: { zen: true } },
  finish: { route: 'bedoin', at: -60, with: [1.2, 5, 9, 13], watts: 402, v: 7.9, plan: { even: false, together: false, finish: { laps: 1 } }, sky: {} },
  coach: { route: 'veluwezoom', at: [52.01615, 6.02833], with: [0, 3, 6, 8, 11, 14], watts: 300, v: 8.4, sky: {}, coach: true, workout: ['vo2', 1040], size: { ...LAPTOP, height: 760 }, set: { view: '2d' } },
  workout: { route: 'vevey', at: [46.49071, 6.71488], with: [4, 8], watts: 291, v: 8.6, sky: { season: 'autumn', time: 'evening' }, workout: ['vo2', 1010], size: PHONE, set: { scale3d: 1 } },
  flat: { route: 'heuvelland', at: [50.84581, 5.87378], with: [1.2, 5, 9], watts: 271, v: 3.3, sky: {}, set: { view: '2d' } },
};
// Where that is, in m along the route.
for (const o of Object.values(RIDES)) {
  const road = unpack(ROADS.find(r => r.id === o.route));
  o.d = Array.isArray(o.at) ? metreAt(road, o.at) : road.total + o.at;
}

const args = process.argv.slice(2), at = args.indexOf('--out'), out = at < 0 ? 'docs/screenshots' : args.splice(at, 2)[1];
mkdirSync(out, { recursive: true });
const wanted = name => !args.length || args.includes(name);
const stop = await serve();
const b = await launch();
const until = async (what, fn, ms = 60000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(200)) if (await fn()) return; throw new Error('never: ' + what); };
// As WebP, made by the browser: a tenth of the size, and nobody sees the difference.
const save = async (page, name) => {
  const png = (await page.screenshot({ timeout: 300000 })).toString('base64'), blank = await b.newPage();
  const webp = await blank.evaluate(async src => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height });
    c.getContext('2d').drawImage(i, 0, 0);
    return c.toDataURL('image/webp', 0.86).split(',')[1];
  }, `data:image/png;base64,${png}`);
  await blank.close();
  writeFileSync(join(out, `${name}.webp`), Buffer.from(webp, 'base64'));
  console.log(`${name}: ${Math.round(webp.length * 0.75 / 1024)} kB`);
};
let guest = 0; // each from an address of its own: the server lets one open a few rooms
const open = async (o = {}) => {
  const r = await rider(b, 'Daan', ME, { ...LAPTOP, lang: 'en', ...o, set: { lang: 'en', detail3d: 2, volume: 0, ...o.set } });
  await r.ctx.setExtraHTTPHeaders({ 'X-Forwarded-For': `10.0.${++guest}.1` });
  return r;
};

// One of the crew: comes into the room, and rides along `gap` m from the
// host, whose place it hears from the server as any rider's app does; with a
// host who only coaches, from the ride's spot on.
function along(code, k, gap, o) {
  const { watts, v, coach, d } = o, y = o.y ? [o.y[k]] : [];
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`), [name, looks] = CREW[k], t0 = Date.now();
  const say = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
  const pos = d => say({ t: 'pos', p: [d + gap, coach ? v : 0.01, coach ? v : 0.01, Math.round(looks.ftp * (watts / ME.ftp) * (k === 3 ? 0.88 : 1 + 0.04 * Math.sin(k * 2 + Date.now() / 3000))), 84 + ((k * 5) % 11),
    148 + ((k * 7) % 19), 0, coach ? Math.round((looks.ftp * watts) / ME.ftp) : 0, ...y], at: Date.now() });
  let host = '', there = 0;
  ws.onopen = () => say({ t: 'join', code, person: String(k).repeat(32), new: true, rider: { name, ready: true, maxhr: 186 - k, ...looks } });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.t === 'room') host = m.room.host;
    if (m.t === 'room' && m.room.phase === 'ride' && m.room.ride !== there) say({ t: 'there', ride: (there = m.room.ride) });
    const x = m.t === 'pack' && m.r.find(q => q[0] === host);
    if (x && !coach && !o.spot) pos(x[2][0]);
  };
  // In an echelon first some m back and well apart, as nobody goes across through another, and then each in place.
  const timer = setInterval(() => { if (coach || o.spot) pos(coach ? d + ((Date.now() - t0) / 1000) * v : o.spot + (o.apart ? 4 * gap - o.apart : 0)); }, 250);
  return { stop: () => { clearInterval(timer); ws.close(); } };
}

// A computer without a GPU is slow: the pictures are drawn with all in them
// all the same. window.w3: the world as it is drawn.
const patient = async page => {
  await page.evaluate(async () => {
    const [{ Pace }, { World3D }] = await Promise.all([import('/js/engine/pace.js'), import('/js/view/world3d.js')]), draw = World3D.prototype.draw;
    Pace.prototype.frame = () => {};
    World3D.prototype.draw = function (...x) {
      if (!window.still) { window.w3 = this; window.drawn = (window.drawn || 0) + 1; window.last = draw.apply(this, x); }
      return window.last;
    };
  });
  await page.addStyleTag({ content: '.slide { display: none !important; }' }); // the demo trainer's own knob, which a real trainer has not
};
// The world as it is now, whole, and the page with it. The GPU may be some pictures behind: reading one spot waits for it.
const still = async (page, name, flat) => {
  const caught = () => page.evaluate(() => { const g = window.w3.gl; g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); return window.drawn; });
  if (!flat) { const n = await caught(); await until('drawn', () => page.evaluate(was => window.drawn > was + 2, n), 300000); }
  await page.evaluate(() => { window.still = true; }); // the last one stands, and the page has time for its numbers
  if (!flat) await caught();
  await sleep(1500);
  await save(page, name);
};

// One ride, up to its spot, and the picture of it.
async function ride(name) {
  const o = RIDES[name], { page, ctx } = await open({ ...(o.size || LAPTOP), set: o.set });
  await patient(page);
  if (!o.coach) await demo(page);
  await page.getByRole('button', { name: /^Ride together/ }).click();
  const code = (await page.textContent('.code')).trim();
  const crew = o.with.map((gap, i) => along(code, i, gap, o));
  await until('the crew is in', () => peek(page, `(app, net) => net.room?.riders.length === ${crew.length + 1}`));
  await page.evaluate(async ({ route, sky, plan, workout, coach }) => {
    const { net } = await import('/js/net.js'), { WORKOUTS } = await import('/js/engine/workout.js');
    const w = WORKOUTS.find(x => x.id === workout?.[0]), road = await (await fetch(`/roads/${route}.json`)).json();
    if (coach) (await import('/js/screens/lobby.js')).watchMe((await import('/js/main.js')).app, net.room, true);
    net.send({ t: 'plan', plan: { mode: w ? 'workout' : 'ride', route, even: !w, together: !!w, sky, ...(w ? { workout: { id: w.id, name: w.name[1], steps: w.steps } } : {}), ...plan } });
    net.give(road);
  }, o);
  // Steady legs, also while a picture takes seconds: the target, or the ride's own watts.
  if (!o.coach) await page.evaluate(async watts => {
    const { app } = await import('/js/main.js'), { sensors } = await import('/js/ble/sensors.js');
    sensors.now = () => ({ power: Math.round((app.session?.aim || watts) * (1 + 0.02 * Math.sin(Date.now() / 2000))), cadence: 94, hr: 158 });
  }, o.watts);
  await until('the route is chosen', () => peek(page, `(app, net) => net.room.plan.route === '${o.route}' && !!net.route`));
  await page.getByRole('button', { name: 'Start the ride' }).click();
  await until('on the road', () => peek(page, `app => ${o.coach ? 'app.session?.others.length > 3' : 'app.session?.ride.d > 1'}`), 400000);
  if (o.set?.view !== '2d') await until('the world is there', () => page.evaluate(() => !!window.w3?.ready), 400000);
  if (o.set?.view !== '2d') await page.evaluate(() => window.w3.pictures);
  // Held at the spot while it is drawn, which takes seconds here; the others
  // came by there as many seconds ago as they are ahead (engine/race.js).
  if (!o.coach) o.spot = await page.evaluate(async ({ d, v }) => {
    const { app } = await import('/js/main.js'), { Trail } = await import('/js/engine/race.js'), s = app.session, { ride } = s, step = ride.step;
    const hold = () => {
      Object.assign(ride, { d: d - (window.apart || 0), v });
      for (const { id, d: there } of s.others) {
        const t = new Trail();
        for (let k = 60; k >= 0; k--) t.add(there - v * k, s.since - k);
        s.trails.set(id, t);
      }
    };
    ride.step = (...x) => { step.apply(ride, x); hold(); };
    hold();
    return d;
  }, o);
  if (o.y) for (const [m, ms] of [[32, 40000], [0, 20000]]) {
    await page.evaluate(m => { window.apart = m; }, o.apart = m);
    await sleep(ms);
  }
  // The way there, as if ridden: a sample for each second of it (engine/recorder.js).
  if (!o.coach) await peek(page, `app => {
    const { rec, ride } = app.session, n = Math.round(${o.workout?.[1] ?? `ride.d / ${o.v}`}), wave = i => Math.sin(i / 7) + Math.sin(i / 3);
    rec.samples = Array.from({ length: n }, (_, i) => [i, Math.round(${o.watts} * (1 + 0.03 * wave(i))), 88, Math.round(152 - 40 * Math.exp(-i / 60) + wave(i)), ${o.v}, (ride.d * i) / n, null, null, 0]);
    rec.laps = [0, n];
  }`);
  if (o.workout) await peek(page, `app => app.session.op('seek', ${o.workout[1]})`);
  if (!o.coach && o.set?.view !== '2d') await until('that stretch is there', () => page.evaluate(d => window.w3.has(d - 50, d + 500), o.d), 400000);
  await sleep(o.set?.view === '2d' ? 12000 : 4000); // the flags of the start gone, the heart at work
  if (!o.coach) await until('the crew is near', () => peek(page, 'app => app.session.others.length === app.session.room.riders.length - 1 && app.session.others.every(x => Math.abs(x.d - app.session.ride.d) < 25)'), 300000);
  await still(page, name, o.set?.view === '2d');
  for (const c of crew) c.stop();
  await ctx.close();
}

// Alone at a junction, with a turn chosen: where one begins and the way one looks there, the m along from which it is the next turn, which way, and how far before it.
const TURN = { route: 'amsterdam', lat: 52.37405, lon: 4.88390, dir: 0, from: 400, way: 'left', before: 16 };
async function explore() {
  const { page, ctx } = await open({ ...LAPTOP, height: 640 });
  await patient(page);
  await demo(page);
  await peek(page, `async app => { const t = ${JSON.stringify(TURN)}, [{ explorerOf }, { unpack }] = await Promise.all([import('/js/screens/explore.js'), import('/js/engine/route.js')]);
    const { graph, constructor: Explorer } = await explorerOf(t.route, unpack(await (await fetch('/roads/' + t.route + '.json')).json())), x = new Explorer(graph, t);
    x.go(t.from);
    const d = t.from + x.turns(t.from)[t.way].in - t.before;
    x.turn(t.way, t.from);
    app.start(true, { mode: 'explore', route: t.route, sky: {} }, x.route, x);
    const { ride } = app.session, step = ride.step;
    ride.step = (...a) => { step.apply(ride, a); Object.assign(ride, { d, v: 7.4 }); x.go(d); }; }`);
  await until('the world is there', () => page.evaluate(() => !!window.w3?.ready), 400000);
  await page.evaluate(() => window.w3.pictures);
  await until('on the road', () => peek(page, 'app => app.session?.ride.d > 200'), 400000);
  await until('that stretch is there', () => peek(page, 'app => window.w3.has(app.session.ride.d, app.session.ride.d + 200)'), 400000);
  await sleep(4000);
  await peek(page, 'app => { const s = app.session; s.rec.samples[0][5] = s.ride.d - 7.4 * s.since; }'); // the way there, as if ridden
  await still(page, 'explore');
  await ctx.close();
}

// The screens before a ride, and exploring.
const SCREENS = {
  async home() { const { page, ctx } = await open({ ...PHONE, height: 844 }); await sleep(1500); await save(page, 'home'); await ctx.close(); },
  async outfit() {
    const { page, ctx } = await open(PHONE);
    await page.locator('.me-btn').click();
    await page.getByRole('radio', { name: 'Rider', exact: true }).click();
    await page.getByRole('radio', { name: 'Jersey', exact: true }).scrollIntoViewIfNeeded();
    await sleep(4000);
    await save(page, 'outfit');
    await ctx.close();
  },
  // Choosing a route: on the globe, with some liked and some ridden.
  async routes() {
    const { page, ctx } = await open({ ...LAPTOP, height: 740, set: { likes: ['huez', 'capetown', 'ronde'], choice: { view: 'world', by: 'near' },
      records: Object.fromEntries(['capetown', 'ronde', 'nocturne', 'huez', 'marin'].map(id => [id, { secs: 5400, at: 1 }])),
      solo: { plan: { mode: 'ride', route: 'huez', even: false, bots: 0 }, road: null, v: 2 } } });
    await page.getByRole('button', { name: /Ride alone/ }).click();
    await page.getByRole('button', { name: /^Alpe d’Huez/ }).click();
    await sleep(4000);
    await save(page, 'routes');
    await ctx.close();
  },
  explore,
};

try {
  for (const name of Object.keys(SCREENS)) if (wanted(name)) await SCREENS[name]();
  for (const name of Object.keys(RIDES)) if (wanted(name)) await ride(name);
} finally {
  await b.close(); await stop();
}
