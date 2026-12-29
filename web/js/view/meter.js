// What drawing the ride costs, for trying the 3D world on a phone: frames a
// second and the time from one to the next, the main thread's time a frame
// and its share of all time, the GPU's where it says, and of the 3D world what
// it draws, how sharp ("auto" where it went coarser by itself, as the frames
// were slow), what building it took and, of a long route's, which of its
// pieces are there. To read only: the sharpness is chosen in the settings.
import { T, h, lang } from '../ui.js';

const num = (v, d = 1) => (lang() === 'en' ? v.toFixed(d) : v.toFixed(d).replace('.', ','));
// A sharpness (choice3d.js's SCALES), 0.75, 1, 1.5: as many decimals as it has.
export const sharp = v => num(v, Math.round(v * 100) % 10 ? 2 : Math.round(v * 10) % 10 ? 1 : 0);

export class Meter {
  constructor() {
    this.el = h('div', { class: 'meter' });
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
    const level = [T('laag', 'low', 'niedrig', 'bas'), T('normaal', 'normal', 'normal', 'normal'), T('hoog', 'high', 'hoch', 'haut')][w?.detail] ?? '';
    const lines = [
      `${three ? '3D' : '2D'} · ${Math.round(this.n / secs)} fps · ${T('per beeld', 'a frame', 'pro Bild', 'par image')} ${Math.round((secs * 1000) / this.n)} ms`,
      `JS ${num(this.busy / this.n)} ms · max ${num(this.most)} · ${Math.round((this.busy / (secs * 1000)) * 100)}% ${T('van de tijd', 'of the time',
        'der Zeit', 'du temps')}`
        + (this.gpuN ? ` · GPU ${num(this.gpu / this.gpuN)}` : ''),
      three && `${Math.round(f.tris / 1000)}k △ · ${f.draws} draws · ×${sharp(w.scale)}${w.coarser ? ' auto' : ''} · ${level}`
        + ` · ${T('bouw', 'build', 'Bau', 'construction')} ${num((b.ms + b.load) / 1000)} s`,
      three && w.pieces.length > 1 && `${T('stukken', 'pieces',
        'Stücke', 'morceaux')} ${[...w.parts.keys()].map(k => k + 1).sort((x, y) => x - y).join('+')} ${T('van', 'of', 'von', 'sur')} ${w.pieces.length}`,
    ].filter(Boolean);
    this.el.replaceChildren(...lines.map(l => h('span', {}, l)));
    Object.assign(this, { from: now, n: 0, busy: 0, most: 0, gpu: 0, gpuN: 0 });
  }
}
