// What drawing the ride costs, for trying the 3D world on a phone: frames a
// second and the time from one to the next, the main thread's time a frame
// and its share of all time, the GPU's where it says, and of the 3D world what
// it draws, how sharp, what building it took and, of a long route's, which
// of its pieces are there. Tap: sharper or coarser (3D
// only); "auto" where it went coarser by itself, as the frames were slow.
import { T, h, lang } from '../ui.js';

const num = (v, d = 1) => (lang() === 'nl' ? v.toFixed(d).replace('.', ',') : v.toFixed(d));
// 0.75, 1, 1.5: as many decimals as it has.
const sharp = v => num(v, Math.round(v * 100) % 10 ? 2 : Math.round(v * 10) % 10 ? 1 : 0);

export class Meter {
  constructor(tap) {
    this.el = h('button', { type: 'button', class: 'meter', onclick: tap, 'aria-label': T('Resourcemeter: tik voor scherpte', 'Resource meter: tap for sharpness') });
    this.from = performance.now();
    this.n = 0;
    this.busy = 0;
    this.most = 0;
    this.gpu = 0;
    this.gpuN = 0;
  }

  // ms: the frame's work on the main thread; w: the world drawn (World or World3D).
  add(ms, w) {
    this.n++;
    this.busy += ms;
    this.most = Math.max(this.most, ms);
    if (w?.frame?.drew && w.frame.gpu != null) { this.gpu += w.frame.gpu; this.gpuN++; }
    const now = performance.now();
    if (now - this.from < 1000) return;
    const secs = (now - this.from) / 1000;
    const three = !!w?.ready;
    const f = w?.frame, b = w?.built;
    const level = [T('laag', 'low'), T('normaal', 'normal'), T('hoog', 'high')][w?.detail] ?? '';
    const lines = [
      `${three ? '3D' : '2D'} · ${Math.round(this.n / secs)} fps · ${T('per beeld', 'a frame')} ${Math.round((secs * 1000) / this.n)} ms`,
      `JS ${num(this.busy / this.n)} ms · max ${num(this.most)} · ${Math.round((this.busy / (secs * 1000)) * 100)}% ${T('van de tijd', 'of the time')}`
        + (this.gpuN ? ` · GPU ${num(this.gpu / this.gpuN)}` : ''),
      three && `${Math.round(f.tris / 1000)}k △ · ${f.draws} draws · ×${sharp(w.scale)}${w.coarser ? ' auto' : ''} · ${level}`
        + ` · ${T('bouw', 'build')} ${num((b.ms + b.load) / 1000)} s`,
      three && w.pieces.length > 1 && `${T('stukken', 'pieces')} ${[...w.parts.keys()].map(k => k + 1).sort((x, y) => x - y).join('+')} ${T('van', 'of')} ${w.pieces.length}`,
    ].filter(Boolean);
    this.el.replaceChildren(...lines.map(l => h('span', {}, l)));
    this.el.disabled = !three;
    Object.assign(this, { from: now, n: 0, busy: 0, most: 0, gpu: 0, gpuN: 0 });
  }
}
