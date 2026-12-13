// What drawing the ride costs, for trying the 3D world on a phone: frames a
// second, the main thread's time a frame and in all, the GPU's where it says,
// and of the 3D world what it draws and what building it took. Tap: sharper
// or coarser (3D only).
import { T, h, lang } from '../ui.js';

const num = (v, d = 1) => (lang() === 'nl' ? v.toFixed(d).replace('.', ',') : v.toFixed(d));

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
    const lines = [
      `${three ? '3D' : '2D'} · ${Math.round(this.n / secs)} fps · CPU ${Math.round((this.busy / (secs * 1000)) * 100)}%`,
      `JS ${num(this.busy / this.n)} ms · max ${num(this.most)}${this.gpuN ? ` · GPU ${num(this.gpu / this.gpuN)}` : ''}`,
      three && `${Math.round(f.tris / 1000)}k △ · ${f.draws} draws · ×${num(w.scale)} · ${[T('laag', 'low'), T('normaal', 'normal'), T('hoog', 'high')][w.detail] ?? ''} · ${T('bouw', 'build')} ${num((b.ms + b.load) / 1000)} s`,
    ].filter(Boolean);
    this.el.replaceChildren(...lines.map(l => h('span', {}, l)));
    this.el.disabled = !three;
    Object.assign(this, { from: now, n: 0, busy: 0, most: 0, gpu: 0, gpuN: 0 });
  }
}
