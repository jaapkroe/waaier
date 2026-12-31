// The pictures of what the 3D world (world3d.js) is made of, each kind an
// array on a texture unit of its own (docs/world3d.md, "Pictures"): the
// ground and the roads, the houses' fronts, the riders' kit, the trees'
// leaves and barks and the plants, and what is wider than all of them, the
// wear of the land and the clouds. The app paints them itself while the
// world builds (paint.js, paintings.js, leaves.js), only those that world
// has, as it is known which (want); where the server has a photo or a model's
// picture of one (generate/), that takes its place as it comes.
import { MATERIALS, SHEETS, materialPicture, sheetPicture } from '../engine/seen.js';
import { FRONTS } from '../engine/things.js';
import { LEAVES } from './leaves.js';
import { Painter } from './paint.js';
import { BARKS, GROUNDS, KITS, WALLS, WIDE } from './paintings.js';
import { KIT } from './body3d.js';

// Of each kind its pictures (list), what paints them, by name (of), the unit of its array and that of its slopes,
// how large its layers are at most, and where the server has a model's. slant: paint.js's array; the wear is soft patches that every
// pixel of the ground looks up some four times, so one look each: more took a quarter of all the ground costs, and does not show.
export const KINDS = {
  wide: { list: Object.keys(WIDE).map(name => ({ name })), of: WIDE, unit: 10, n: 512, slant: 1 },
  ground: { list: MATERIALS, of: GROUNDS, unit: 4, slopes: 8, n: 512, url: materialPicture },
  sheets: { list: SHEETS, of: { ...LEAVES, ...BARKS }, unit: 2, n: 512, url: sheetPicture },
  fronts: { list: FRONTS, of: WALLS, unit: 6, slopes: 9, n: 512, url: materialPicture },
  kit: { list: KIT, of: KITS, unit: 5, n: 256, url: materialPicture },
};
// How much of its light and dark a model's photo of a material shows, and how high its lightest spot is (m): a
// hint of what a thing is made of, not a pattern laid over it.
const PHOTO = { show: 0.45, relief: 0.01 };
// Where a picture may be that takes the place of the painting of one of a kind, the first the server has: a photo (paintings.js's
// photo, generate/scans.py), or a model's.
export const picturesOf = (kind, m) => [...(KINDS[kind].of[m.name].photo ? [`photos/${kind}/${m.name}.webp`] : []), KINDS[kind].url(m)];

export class Pictures {
  // most: pixels to a side of a layer at most. come(kind): called when there is something new to see.
  constructor(gl, { textures = true, most = 512, come = () => {} } = {}) {
    Object.assign(this, { gl, most, come, textures });
    this.maps = {}; // the arrays there are, by kind
    // Of each kind, by the place in its list, the layer a picture has in that array, for the shaders (passes.js's use); -1: not painted.
    this.at = Object.fromEntries(Object.entries(KINDS).map(([k, { list }]) => [k, new Float32Array(list.length).fill(-1)]));
    this.asked = Object.fromEntries(Object.keys(KINDS).map(k => [k, new Set()]));
    this.painter = new Painter(gl);
    this.left = 0; // how often there is still to paint
    this.painted = this.all = Promise.resolve(); // all that was asked for is painted; and has its photo or model's picture (make views waits for that)
    for (const kind of ['wide', 'kit']) this.want(kind, KINDS[kind].list.keys());
  }

  // These of a kind, by their places in its list, are of what is seen from now on: those that are new are painted.
  want(kind, which) {
    const asked = this.asked[kind], n = asked.size;
    if (!this.textures && kind !== 'wide' && kind !== 'sheets') return;
    for (const i of which) asked.add(i);
    if (asked.size === n) return;
    this.left++;
    const painted = (this.painted = this.painted.then(() => this.#paint(kind)).catch(e => { this.error = e; }).then(more => { this.left--; return more; }));
    this.all = Promise.all([this.all, painted.then(more => more && this.#photos(kind, more))]);
  }

  // Nothing is left to paint: no reason to wait any longer.
  get done() { return !this.left; }

  // Those asked for that have no layer yet, in an array of one more for each, which then takes the place of the one
  // there was. Returns which.
  async #paint(kind) {
    const { gl, painter } = this, { list, of, unit, slopes, n, slant } = KINDS[kind], old = this.maps[kind], at = this.at[kind], first = old?.layers || 0;
    const more = this.closed ? [] : [...this.asked[kind]].filter(i => at[i] < 0), a = more.length && painter.array(Math.min(n, this.most), first + more.length, !!slopes, slant);
    if (!a) return null;
    if (old && !(await painter.copy(old, a))) { painter.drop(a); return null; }
    if (!(await painter.paint(a, more.map(i => ({ ...list[i], painting: of[list[i].name] })), first)) || this.closed) { painter.drop(a); return null; }
    for (const [map, u] of [[a.map, unit], [a.slopes, slopes]]) if (map) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D_ARRAY, map); }
    gl.activeTexture(gl.TEXTURE0);
    more.forEach((i, k) => { at[i] = first + k; });
    this.maps[kind] = a;
    painter.drop(old);
    this.come(kind);
    return more;
  }

  // The photos and the model's pictures of these, those there are, over the painted.
  async #photos(kind, which) {
    const { gl } = this, { list, of, url } = KINDS[kind], there = this.maps[kind];
    if (!url || !there) return;
    // As large as they are: the painter makes them smaller. Asked to do so here, Firefox makes what is see-through as solid as it is light.
    const get = at => fetch(at).then(r => (r.ok ? r.blob() : null)).then(b => b && createImageBitmap(b, { premultiplyAlpha: 'none' })).catch(() => null);
    const imgs = await Promise.all(which.map(async i => {
      for (const at of picturesOf(kind, list[i])) { const img = await get(at); if (img) return { img, photo: at.startsWith('photos/') }; }
      return null;
    }));
    if (!imgs.some(i => i)) return;
    // Not while more are painted, in an array of their own.
    await (this.painted = this.painted.then(async () => {
      const a = this.maps[kind], ok = () => !this.closed && !gl.isContextLost();
      for (const [k, one] of imgs.entries()) {
        if (!one) continue;
        const { img, photo } = one;
        const m = list[which[k]], layer = this.at[kind][which[k]], painting = of[m.name];
        if (ok() && kind === 'sheets') this.painter.cut(a, layer, img);
        else if (ok() && photo) await this.painter.photo(a, layer, img, { ...m, painting });
        else if (ok()) this.painter.picture(a, layer, img, { worn: painting.worn, size: m.size, ...PHOTO });
        img.close();
      }
      if (!ok()) return;
      this.painter.finish(a);
      this.come(kind);
    }).catch(e => { this.error = e; }));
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
