// The pictures of what the 3D world (world3d.js) is made of, each kind an
// array on a texture unit of its own (docs/world3d.md, "Pictures"): the
// ground and the roads, the houses' fronts, the riders' kit, the trees'
// leaves and barks and the plants, and what is wider than all of them, the
// wear of the land and the clouds. The app paints them itself while the
// world builds (paint.js, paintings.js, leaves.js); where the server has a
// model's picture of one (generate/), that takes its place as it comes.
import { MATERIALS, SHEETS, materialPicture, sheetPicture } from '../engine/scenery.js';
import { FRONTS } from '../engine/things.js';
import { LEAVES } from './leaves.js';
import { Painter } from './paint.js';
import { BARKS, GROUNDS, KITS, WALLS, WIDE } from './paintings.js';
import { KIT } from './rider3d.js';

// Of each kind its pictures (list), what paints them, by name (of), the unit of its array and that of its slopes,
// how large its layers are at most, and where the server has a model's.
const KINDS = {
  wide: { list: Object.keys(WIDE).map(name => ({ name })), of: WIDE, unit: 10, n: 512 },
  ground: { list: MATERIALS, of: GROUNDS, unit: 4, slopes: 8, n: 512, url: materialPicture },
  sheets: { list: SHEETS, of: { ...LEAVES, ...BARKS }, unit: 2, n: 512, url: sheetPicture },
  fronts: { list: FRONTS, of: WALLS, unit: 6, slopes: 9, n: 512, url: materialPicture },
  kit: { list: KIT, of: KITS, unit: 5, n: 256, url: materialPicture },
};
// How much of its light and dark a model's photo of a material shows, and how high its lightest spot is (m): a
// hint of what a thing is made of, not a pattern laid over it.
const PHOTO = { show: 0.45, relief: 0.01 };

export class Pictures {
  // most: pixels to a side of a layer at most. come: called when there is something new to see.
  constructor(gl, { textures = true, most = 512, come = () => {} } = {}) {
    Object.assign(this, { gl, most, come, kinds: Object.keys(KINDS).filter(k => textures || k === 'wide' || k === 'sheets') });
    this.maps = {}; // the arrays there are, by kind
    this.painter = new Painter(gl);
    // Painted, or not to be: no reason to wait any longer.
    this.done = false;
    this.painted = this.#paint().catch(e => { this.error = e; }).then(() => { this.done = true; this.come(); });
    // And with the model's: make views waits for it.
    this.all = this.painted.then(() => Promise.all(this.kinds.map(k => this.#models(k))));
  }

  has(kind) { return !!this.maps[kind]; }

  async #paint() {
    const { gl } = this;
    for (const kind of this.kinds) {
      const { list, of, unit, slopes, n } = KINDS[kind], a = this.painter.array(Math.min(n, this.most), list.length, !!slopes);
      if (!a) continue;
      if (!(await this.painter.paint(a, list.map(m => ({ ...m, painting: of[m.name] })))) || this.closed) { this.painter.drop(a); return; }
      for (const [map, u] of [[a.map, unit], [a.slopes, slopes]]) if (map) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D_ARRAY, map); }
      gl.activeTexture(gl.TEXTURE0);
      this.maps[kind] = a;
    }
  }

  // The model's pictures of a kind, those there are, over the painted.
  async #models(kind) {
    const { gl } = this, { list, of, url } = KINDS[kind], a = this.maps[kind];
    if (!url || !a) return;
    const cut = kind === 'sheets' ? { resizeWidth: a.n, resizeHeight: a.n, resizeQuality: 'high' } : {};
    const imgs = await Promise.all(list.map(m => fetch(url(m)).then(r => (r.ok ? r.blob() : null))
      .then(b => b && createImageBitmap(b, { premultiplyAlpha: 'none', ...cut })).catch(() => null)));
    const ok = !this.closed && !gl.isContextLost() && imgs.some(i => i);
    imgs.forEach((img, i) => {
      if (!img) return;
      if (ok) {
        if (kind === 'sheets') this.painter.cut(a, i, img);
        else this.painter.picture(a, i, img, { worn: of[list[i].name].worn, size: list[i].size, ...PHOTO });
      }
      img.close();
    });
    if (!ok) return;
    this.painter.finish(a);
    this.come();
  }

  close() {
    this.closed = true;
    for (const a of Object.values(this.maps)) this.painter.drop(a);
    this.painter.close();
    this.maps = {};
  }
}
// The unit of each kind's array, and of its slopes, for the shaders' samplers.
export const UNITS = Object.fromEntries(Object.entries(KINDS).flatMap(([k, { unit, slopes }]) => [[k, unit], ...(slopes ? [[`${k}Slopes`, slopes]] : [])]));
