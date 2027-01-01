// The sounds: cues (sounds.js, CUES), the surroundings of the road and, for
// who wants it, a voice. All made here in the browser (Web Audio); nothing is
// fetched, and nothing goes anywhere. docs/sound.md.
import { CALL, CALLS, CUES, FADE, LOOP, NEAR } from './engine/sounds.js';
import { store } from './store.js';
import { lang } from './ui.js';

// How loud, 0 to 100, as chosen in the settings. Who had turned off the beeps
// of before (sound: false) hears nothing until they choose anew.
const kept = (k, first) => store.get(k) ?? (store.get('sound') === false ? 0 : first);
export const volume = () => kept('volume', 60);
export const surroundings = () => kept('ambience', 40);
const loud = v => 2 * (v / 100) ** 1.5; // 60 is some 1, 100 twice that, 20 a sixth

const CALLED = 0.25;   // the surroundings in a call: 12 dB less
const SPEAKS = 0.02;   // from this level on it is taken for speech, not for their fan: a guess, no real microphone was measured
const HELD = 1000;     // ms after that until the surroundings are back
const REST = 7000;     // ms without a ride before the device's sound is let go

let ctx = null;        // made at the first tap, as browsers ask
let signals = null;    // the cues' bus
let nature = null;     // ... and that of the surroundings
let riding = false;
let scene = null;      // the surroundings that sound now
let resting = 0;
let spoken = -Infinity; // when someone in the call was last heard
let inCall = false;
let talking = false;   // the voice
let saying = 0;        // ... and what it is about to say
export const cut = new Map(); // name → its sound, rendered once
const due = new Set(); // the cues that have not ended yet
let all = false;       // ... each of them

// ---------- the audio clock ----------

// Browsers hold all sound until the first tap or key. Until then nothing is
// planned (cue), so nothing piles up to sound at once after it.
function wake() {
  if (!window.AudioContext || !window.OfflineAudioContext) return Promise.reject(new Error('no Web Audio'));
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    // Held again, as by a phone call: what was still to come is not kept for after it.
    ctx.onstatechange = () => { if (ctx.state !== 'running') for (const n of due) n.stop(); };
    const limit = ctx.createDynamicsCompressor();
    for (const [k, v] of Object.entries({ threshold: -6, knee: 4, ratio: 20, attack: 0.002, release: 0.15 })) limit[k].value = v;
    [signals, nature] = [ctx.createGain(), ctx.createGain()];
    signals.connect(limit);
    nature.connect(limit).connect(ctx.destination);
    signals.gain.value = loud(volume());
    nature.gain.value = 0;
    render();
  }
  rest();
  return ctx.state === 'running' ? Promise.resolve() : ctx.resume();
}
for (const e of ['pointerup', 'keydown']) {
  addEventListener(e, () => { if ((!ctx || (riding && ctx.state !== 'running')) && (volume() || surroundings())) wake().catch(() => {}); }, true);
}
// Behind another tab the picture stands still, and the surroundings, which go
// with it, are quiet; the countdown goes on.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) surround(null); else if (riding && ctx) wake().catch(() => {});
});

// Without a ride the device's sound is let go after a while.
function rest() {
  clearTimeout(resting);
  if (!riding) resting = setTimeout(() => ctx?.suspend(), REST);
}

// Each cue once into a buffer: played from there it costs next to nothing.
async function render() {
  // The crowds, of hundreds of notes, last: the start may be seconds away.
  for (const [name, notes] of Object.entries({ ...CUES, ...CALLS }).sort((a, b) => a[1].length - b[1].length)) {
    cut.set(name, await (notes[0][5] ? crowd : made)(notes, ctx.sampleRate));
  }
  all = true;
}

// Notes as a sound.
export async function made(notes, rate) {
  const off = new OfflineAudioContext(1, Math.ceil((lasts(notes) + 0.1) * rate), rate);
  for (const [t, hz, l, level, kind] of notes) note(off, off.destination, kind, t, hz, l, level);
  return off.startRendering();
}
const lasts = notes => Math.max(...notes.map(([t, , l]) => t + l));

// The same for a crowd, whose notes say where they come from (from): each
// shout and clap is made once at some heights, and played from there higher or
// lower. What sounds on past the LOOP comes round at its start, so that one
// does not hear it go round.
export async function crowd(notes, rate) {
  const off = new OfflineAudioContext(2, Math.ceil((lasts(notes) + ECHO) * rate), rate), place = from(off), takes = new Map();
  for (const [t, hz, l, level, kind, at] of notes) {
    const near = 2 ** (Math.round(4 * Math.log2(hz)) / 4), key = `${kind} ${near} ${l}`;
    if (!takes.has(key)) takes.set(key, await made([[0, near, l, 1, kind]], rate));
    const n = off.createBufferSource(), g = gain(off, level);
    n.buffer = takes.get(key);
    n.playbackRate.value = hz / near;
    n.connect(g).connect(place(at));
    n.start(t);
  }
  const sound = await off.startRendering(), end = Math.round(LOOP * rate);
  for (const d of [0, 1].map(i => sound.getChannelData(i))) for (let k = end; k < d.length; k++) d[k - end] += d[k];
  return sound;
}

// ---------- the cues ----------

// One of CUES, after s from now, on the audio clock and so on time, less the
// time the sound takes to the ear (a Bluetooth headphone: a quarter of a
// second). Gives {stop} to take it back, or null where it cannot sound yet.
export function cue(name, after = 0) {
  if (!volume()) return { stop() {} };
  if (ctx?.state !== 'running' || !cut.has(name)) return null;
  rest();
  const n = source(cut.get(name), signals);
  due.add(n);
  n.onended = () => due.delete(n);
  n.start(Math.max(ctx.currentTime, ctx.currentTime + after - Math.min(0.4, ctx.outputLatency || 0)));
  return { stop() { n.stop(); } };
}
// One to hear what was just set, in the settings.
export const sample = name => wake().then(() => { mix(); setTimeout(cue, 60, name); }).catch(() => {});

function source(buffer, to) {
  const n = ctx.createBufferSource();
  n.buffer = buffer;
  n.connect(to);
  return n;
}

// ---------- a ride, and the call beside it ----------

// A ride begins or ends. Outside a call our sound mixes with the rider's own
// music and obeys an iPhone's silent switch (audioSession, Safari alone).
export function ride(on) {
  riding = on;
  if (ctx) { if (on) wake().catch(() => {}); else rest(); }
  if (!on) { surround(null); hush(); }
  session();
}
function session() {
  const s = navigator.audioSession, type = riding && !inCall ? 'ambient' : 'auto';
  if (s && s.type !== type) try { s.type = type; } catch { /* as it was */ }
}

// call: in one; level: how loud the others are, 0 to 1 (call.js), undefined
// where the browser does not say.
export function duck(call, level = 0) {
  if (call !== inCall) { inCall = call; session(); }
  if (call && level > SPEAKS) spoken = performance.now();
  mix();
}
// The buses as they should be now. In a call the surroundings are soft; while
// someone speaks they are gone, and the cues at half.
export function mix() {
  if (!ctx) return;
  const heard = inCall && performance.now() - spoken < HELD;
  const to = (bus, v) => bus.gain.setTargetAtTime(v, ctx.currentTime, 0.08);
  to(signals, loud(volume()) * (heard ? 0.5 : 1));
  to(nature, heard || !scene ? 0 : loud(surroundings()) * (inCall ? CALLED : 1) * (talking ? 0.4 : 1));
}

// ---------- the surroundings ----------

// What is around me now, some four times a second: the layers (ambience),
// the birds ({rate, calls}) and what stands near ([{kind, n, gain, pan}]) of
// sounds.js; null: nothing.
export function surround(now) {
  if (!now || !surroundings() || ctx?.state !== 'running' || !all) {
    if (scene) { const was = scene; scene = null; mix(); setTimeout(() => was.close(), 600); }
    return;
  }
  scene ||= new Scene(nature);
  scene.set(now);
}

const ramp = (param, v) => param.setTargetAtTime(v, ctx.currentTime, 0.15);
const between = (a, b) => a + Math.random() * (b - a);

// One graph for the whole ride: of its layers only the levels and the pitches
// move. What calls now and then is a cut sound, each time a little higher or lower.
class Scene {
  constructor(to) {
    this.out = gain(ctx, 1);
    this.out.connect(to);
    const src = (this.src = source(noiseOf(ctx), gain(ctx, 0)));
    src.loop = true;
    src.start();
    const layer = (...nodes) => { const g = gain(ctx, 0); [...nodes, g, this.out].reduce((a, b) => a.connect(b), src); return g; };
    this.windF = filter(ctx, 'lowpass', 300, 0.7);
    this.gusts = gain(ctx, 1);
    this.wind = layer(this.windF, this.gusts);
    this.tyreF = filter(ctx, 'bandpass', 1400, 0.8);
    this.rattle = gain(ctx, 1);
    this.tyre = layer(this.tyreF, this.rattle);
    this.rain = layer(filter(ctx, 'highpass', 3500, 0.5));
    const osc = (type, hz) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.start(); (this.turning ||= []).push(o); return o; };
    // The wind comes and goes a little, by two slow waves that never fall together.
    for (const [hz, by] of [[0.13, 0.14], [0.31, 0.09]]) osc('sine', hz).connect(gain(ctx, by)).connect(this.gusts.gain);
    this.stones = osc('square', 1);
    this.depth = gain(ctx, 0);
    this.stones.connect(this.depth).connect(this.rattle.gain);
    this.pawls = osc('sawtooth', 1);
    this.hub = gain(ctx, 0);
    this.pawls.connect(filter(ctx, 'bandpass', 2600, 4)).connect(this.hub).connect(this.out);
    // What sounds on and on beside the road: water, and people.
    this.on = {};
    const steady = kind => {
      const pan = ctx.createStereoPanner(), g = gain(ctx, 0);
      pan.connect(g).connect(this.out);
      this.on[kind] = { g, pan };
      return pan;
    };
    const water = steady('stream'), people = source(cut.get('crowd'), (this.air = filter(ctx, 'lowpass', 1000, 0.5)));
    this.air.connect(steady('crowd'));
    for (const [hz, q, level] of [[700, 0.8, 0.5], [2400, 0.7, 0.35]]) src.connect(filter(ctx, 'bandpass', hz, q)).connect(gain(ctx, level)).connect(water);
    Object.assign(people, { loop: true, loopEnd: LOOP });
    people.start(0, Math.random() * LOOP);
    this.turning.push(people);
    this.next = {}; // when each kind calls again
  }

  set({ wind = 0, windHz = 300, tyre = 0, tyreHz = 1400, rough = 0, stones = 1, hub = 0, hubHz = 1, rain = 0, birds, near = [] }) {
    ramp(this.wind.gain, wind); ramp(this.windF.frequency, windHz);
    ramp(this.tyre.gain, tyre); ramp(this.tyreF.frequency, tyreHz);
    ramp(this.depth.gain, rough); ramp(this.stones.frequency, Math.max(1, stones));
    ramp(this.hub.gain, hub); ramp(this.pawls.frequency, Math.max(1, hubHz));
    ramp(this.rain.gain, rain);
    // The nearest of a kind says from where, the number of them how loud.
    const most = kind => { const all = near.filter(o => o.kind === kind); return [all[0], all.reduce((a, o) => a + o.gain * Math.min(2.5, Math.sqrt(o.n)), 0)]; };
    for (const [kind, x] of Object.entries(this.on)) {
      const [one, level] = most(kind);
      ramp(x.g.gain, Math.min(1, (kind === 'crowd' ? 0.5 : 0.18) * level));
      if (one) ramp(x.pan.pan, one.pan);
      if (one && kind === 'crowd') ramp(this.air.frequency, 1000 * 18 ** one.gain); // from afar the roar alone, then each clap
    }
    this.#now('bird', birds?.rate ? 60 / birds.rate : 0, () => [birds.calls[Math.floor(between(0, birds.calls.length))], between(0.15, 0.6), between(-0.9, 0.9)]);
    const some = near.filter(o => NEAR[o.kind].length);
    if (some.length) this.#now('animal', CALL, () => {
      const o = some[Math.floor(between(0, some.length))], calls = NEAR[o.kind];
      return [calls[Math.floor(between(0, calls.length))], o.gain, o.pan];
    });
  }

  // Calls about every so many seconds: what() gives [call, level, pan].
  #now(kind, every, what) {
    const t = ctx.currentTime;
    if (!every) { delete this.next[kind]; return; }
    this.next[kind] ??= t + between(0, every);
    if (t < this.next[kind]) return;
    this.next[kind] = t + every * between(0.5, 1.6);
    const [name, level, pan] = what(), g = gain(ctx, level), p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p).connect(this.out);
    const n = source(cut.get(name), g);
    n.playbackRate.value = between(0.88, 1.12);
    n.start();
  }

  close() { for (const n of [this.src, ...this.turning]) n.stop(); this.out.disconnect(); }
}

// ---------- the voice ----------

// Only a voice of the device itself, in the app's language: others, as
// Chrome's own, send the text to another server.
const own = () => window.speechSynthesis?.getVoices().find(v => v.localService && v.lang.toLowerCase().startsWith(lang()));
export const hasVoice = () => !!own();
export function say(text) {
  const v = store.get('voice') === true && !inCall && own();
  if (!v || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  Object.assign(u, { voice: v, lang: v.lang, volume: Math.min(1, loud(volume() || 60)) });
  u.onstart = () => { talking = true; mix(); };
  u.onend = u.onerror = () => { talking = false; mix(); };
  // After the cue of the same moment.
  clearTimeout(saying);
  saying = setTimeout(() => speechSynthesis.speak(u), 400);
}
export const hush = () => { clearTimeout(saying); window.speechSynthesis?.cancel(); talking = false; };
window.speechSynthesis?.getVoices(); // some browsers list them only once asked

// ---------- how a sound is made ----------

const gain = (c, v) => { const g = c.createGain(); g.gain.value = v; return g; };
const filter = (c, type, hz, q = 1) => { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f; };

// Two seconds of white noise, the same each time: every noisy sound reads it.
let noise = null;
function noiseOf(c) {
  if (noise?.sampleRate === c.sampleRate) return noise;
  noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0, s = 1; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; }
  return noise;
}

// Where the people of a crowd stand, [side, how far]: gives what a note of
// theirs goes to. Near by it comes from its side as it is; the further, the
// duller, and the more of it comes back from all round: from far the voices
// run together into a roar.
const ECHO = 1.1; // s
function from(c) {
  const all = gain(c, 1), echo = c.createConvolver(), back = c.createBuffer(2, ECHO * c.sampleRate, c.sampleRate), places = new Map();
  for (let i = 0, s = 7; i < 2; i++) {
    const d = back.getChannelData(i);
    for (let k = 0; k < d.length; k++) { s = (s * 16807) % 2147483647; d[k] = (s / 1073741823.5 - 1) * Math.exp((-5 * k) / d.length); }
  }
  echo.buffer = back;
  echo.connect(gain(c, 1.4)).connect(all).connect(c.destination);
  return ([side, far]) => {
    const key = `${Math.round(side * 4)} ${Math.round(far * 5)}`;
    if (!places.has(key)) {
      const pan = c.createStereoPanner(), dull = filter(c, 'lowpass', 9000 - 5500 * far, 0.5);
      pan.pan.value = side * 0.9;
      dull.connect(pan).connect(gain(c, 1 - far)).connect(all);
      pan.connect(gain(c, 0.1 + 0.9 * far)).connect(echo);
      places.set(key, dull);
    }
    return places.get(key);
  };
}

// The struck ones, as sines: [times the pitch, level, how long of the length].
const STRUCK = {
  pip: [[1, 1, 1], [2, 0.15, 1]], bell: [[1, 1, 1], [2, 0.35, 0.6], [3.01, 0.15, 0.35]],
  hand: [[1, 1, 1], [2, 0.5, 0.8], [2.4, 0.35, 0.6], [3, 0.3, 0.5], [4.5, 0.2, 0.25]],
  clonk: [[1, 1, 0.5], [1.48, 0.8, 0.4], [2.7, 0.4, 0.25], [4.3, 0.25, 0.15]],
};
// The voices, through formants: [Hz, how sharp, level], and how the pitch
// runs (shares of it, evenly spread). Of who calls a word the mouth moves, so
// those Hz run as well; rasp: how hoarse; loud: how loud, evenly spread.
const VOICE = {
  moo: { formants: [[320, 4, 1], [760, 5, 0.5]], pitch: [0.85, 1.05, 1, 0.8] },
  gull: { formants: [[1400, 3, 1], [2800, 4, 0.7]], pitch: [0.8, 1.1, 1, 0.75] },
  hey: { formants: [[[760, 720, 560], 4, 1], [[1700, 1900, 2200], 7, 0.9], [2800, 7, 0.45]], pitch: [0.9, 1.06, 1.08, 1.05, 0.9], rasp: 0.3 },
  yeah: { formants: [[[650, 920, 960, 940, 880], 4, 1], [[2000, 1700, 1400, 1250], 6, 0.9], [2800, 7, 0.4]], pitch: [0.88, 1.06, 1.09, 1.08, 1.05, 0.9], rasp: 0.3 },
  woo: { formants: [[[450, 540, 600], 4, 1], [[800, 950, 1000], 6, 0.7], [2600, 7, 0.15]], pitch: [0.8, 1.1, 1.28, 1.3, 1.22, 1.05], rasp: 0.12 },
  allez: { formants: [[[800, 820, 480, 560, 480], 5, 1], [[1350, 1400, 1600, 1900, 2100], 6, 0.9], [2750, 7, 0.4]], pitch: [0.9, 0.95, 0.95, 1.2, 0.95],
    rasp: 0.2, loud: [0, 0.9, 0.8, 0.4, 1, 0.9, 0] },
  hup: { formants: [[[520, 560, 480], 5, 1], [[1000, 1100, 1000], 6, 0.8], [2500, 7, 0.35]], pitch: [1.05, 1.1, 0.95], rasp: 0.35, loud: [0, 1, 0.9, 0.5, 0] },
  bravo: { formants: [[[650, 820, 780, 450, 500, 460], 5, 1], [[1200, 1350, 1300, 900, 850, 800], 6, 0.8], [2650, 7, 0.35]], pitch: [0.9, 1.1, 1, 1.15, 1.1, 0.85],
    rasp: 0.2, loud: [0, 0.9, 1, 0.35, 0.9, 1, 0.7, 0] },
  quack: { formants: [[900, 4, 1], [1700, 5, 0.8], [2900, 5, 0.4]], pitch: [1, 1.05, 0.9] },
};

// A sheep, as measured from a real one, in %: how high (of its pitch) and how
// loud it is, evenly spread over its bleat, and how loud each of its overtones
// is as it begins, in the middle and at the end, which pass into one another.
const BAA = {
  pitch: [73, 74, 80, 87, 92, 95, 99, 101, 102, 103, 103, 102, 102, 102, 102, 103, 101, 102, 100, 100, 100, 99, 99, 99, 98, 99, 92, 86, 80, 78],
  loud: [9, 24, 37, 43, 58, 100, 87, 75, 72, 72, 67, 65, 61, 63, 72, 69, 77, 66, 72, 67, 71, 73, 69, 65, 67, 62, 53, 49, 27, 8],
  over: [[4, 7, 11, 100, 37, 12, 19, 33, 22, 24, 20, 19, 13, 13, 7, 4, 2, 1],
    [4, 30, 16, 95, 47, 17, 58, 100, 28, 77, 28, 21, 43, 28, 11, 3, 4, 0],
    [1, 17, 15, 100, 28, 13, 32, 60, 16, 28, 42, 23, 19, 31, 14, 8, 4, 2]],
  breath: 0.12,
};

// One note of CUES or CALLS, at t s on c's clock.
function note(c, to, kind, t, hz, len, level) {
  const g = gain(c, 0), end = t + len;
  g.connect(to);
  const osc = (type, f, stop = end) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(t); o.stop(stop); return o; };
  const hiss = () => { const n = c.createBufferSource(); n.buffer = noiseOf(c); n.loop = true; n.start(t, (t * 0.7) % 1.9); n.stop(end); return n; };
  const up = (v, at) => g.gain.linearRampToValueAtTime(v, t + at);
  const away = () => g.gain.exponentialRampToValueAtTime(0.001, end);
  g.gain.setValueAtTime(0, t);
  if (STRUCK[kind]) {
    up(level * 0.5, 0.004);
    for (const [r, l, d] of STRUCK[kind]) {
      const p = gain(c, l), stop = t + 0.01 + len * d;
      p.gain.setValueAtTime(l, t);
      p.gain.exponentialRampToValueAtTime(0.001, stop);
      osc('sine', hz * r, stop).connect(p).connect(g);
    }
  } else if (kind === 'brass' || kind === 'horn') {
    const f = filter(c, 'lowpass', hz * 1.5, 0.8);
    f.frequency.setValueAtTime(hz * 1.5, t);
    f.frequency.linearRampToValueAtTime(hz * (kind === 'brass' ? 5 : 3), t + 0.06);
    up(level * 0.35, 0.025);
    g.gain.setValueAtTime(level * 0.35, t + len * 0.6);
    away();
    for (const cents of [-6, 6]) { const o = osc('sawtooth', hz); o.detune.value = cents; o.connect(f); }
    f.connect(g);
  } else if (kind === 'gun') {
    const f = filter(c, 'lowpass', 6000);
    f.frequency.setValueAtTime(6000, t);
    f.frequency.exponentialRampToValueAtTime(300, end);
    up(level, 0.001);
    away();
    hiss().connect(f).connect(g);
  } else if (kind === 'click') {
    up(level, 0.001);
    away();
    hiss().connect(filter(c, 'bandpass', hz || 2600, 2)).connect(g);
  } else if (kind === 'clap') {
    // Two hands: a crack, and the hollow between them.
    up(level, 0.0008);
    g.gain.exponentialRampToValueAtTime(level * 0.15, t + len * 0.25);
    away();
    const n = hiss();
    for (const [by, q, l] of [[1, 2.5, 1.6], [2.2, 1.2, 0.8]]) n.connect(filter(c, 'bandpass', hz * by, q)).connect(gain(c, l)).connect(g);
  } else if (kind === 'hands') {
    // A great many that clap: as it crackles.
    const n = c.createBufferSource(), d = (n.buffer = c.createBuffer(1, len * c.sampleRate, c.sampleRate)).getChannelData(0);
    for (let k = 0, s = 3; k < d.length;) {
      s = (s * 16807) % 2147483647;
      d[k] = (s % 2 ? 1 : -1) * (0.2 + 0.8 * ((s % 997) / 997) ** 3) * 8;
      k += 1 - Math.floor(Math.log(s / 2147483647) * (c.sampleRate / 220)); // so many a second
    }
    n.start(t);
    up(level, FADE);
    g.gain.setValueAtTime(level, end - FADE);
    up(0, len);
    for (const [by, q, l] of [[1, 1.5, 1], [2.1, 1, 0.6]]) n.connect(filter(c, 'bandpass', hz * by, q)).connect(gain(c, l)).connect(g);
  } else if (kind === 'bird' || kind === 'flute' || kind === 'whistle') {
    const o = osc('sine', hz), bend = { bird: [1.35, 0.9], flute: [1.01, 0.98], whistle: [1.55, 1.25] }[kind];
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(hz * bend[0], t + len / 2);
    o.frequency.exponentialRampToValueAtTime(hz * bend[1], end);
    up(level * 0.4, kind === 'bird' ? 0.01 : 0.04);
    away();
    o.connect(g);
  } else if (kind === 'baa') {
    const run = (param, list, by) => param.setValueCurveAtTime(Float32Array.from(list, x => x * by), t, len), body = gain(c, 0);
    run(body.gain, BAA.loud, level / 100);
    g.gain.setValueAtTime(1, t);
    BAA.over.forEach((levels, i) => {
      const o = osc('sine', hz), share = gain(c, 0);
      o.setPeriodicWave(c.createPeriodicWave(new Float32Array(levels.length + 1), Float32Array.from([0, ...levels])));
      run(o.frequency, BAA.pitch, hz / 100);
      run(share.gain, BAA.over.map((_, k) => k === i), 1);
      o.connect(share).connect(body);
    });
    hiss().connect(filter(c, 'bandpass', 3400, 0.9)).connect(gain(c, BAA.breath)).connect(body);
    body.connect(g);
  } else if (VOICE[kind]) {
    const { formants, pitch, rasp, loud } = VOICE[kind], o = osc('sawtooth', hz), run = (param, list) => param.setValueCurveAtTime(Float32Array.from(list), t, len);
    run(o.frequency, pitch.map(x => x * hz));
    if (loud) run(g.gain, loud.map(x => x * level));
    else {
      up(level, Math.min(0.08, len / 4));
      g.gain.setValueAtTime(level, t + len * 0.7);
      away();
    }
    const breath = rasp && hiss().connect(gain(c, rasp));
    for (const [f, q, l] of formants) {
      const mouth = filter(c, 'bandpass', f.at ? f[0] : f, q);
      if (f.at) run(mouth.frequency, f);
      o.connect(mouth).connect(gain(c, l)).connect(g);
      breath?.connect(mouth);
    }
  }
}
