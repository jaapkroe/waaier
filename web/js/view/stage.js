// The stage of the dashboard (screens/review.js): the 3D world (world3d.js)
// with in place of a route's world one exhibit (exhibits.js), which one looks
// at from all sides. So a thing looks here as it does in a ride: the same
// builder, pictures, shaders, light and levels of detail.
import { GROUPS, MID, ROUTE } from './exhibits.js';
import { World3D } from './world3d.js';

const SIDE = 0.9;       // rad: how far from straight before it one stands at first
const ROOM = 1.28;      // how much larger than what stands there the picture is
const LEAST = 3;        // m from the camera to it: nearer the lens cuts it; smaller things through a longer lens
const LENS = 1.3;       // ... than this one

export class Stage extends World3D {
  // box: the element it fills; place: {style, land, season, time, weather, detail}, of which the time and the weather may change (setSky).
  constructor(box, place) {
    const c = box.appendChild(document.createElement('canvas'));
    super({ c, ctx: c.getContext('2d') }, 'stage', ROUTE, { ...place, lat: 45 });
    Object.assign(this, { box, spot: place, asked: 0, detail: place.detail, pace: { frame() {} } });
  }

  // As sharp and with as much as was asked for, however slow.
  get step() { return [this.chosen, 0]; }

  // Its builder stays, and builds one after the other.
  worker() {
    const { item, asked: no } = this, builder = (this.builder ||= new Worker(new URL('./exhibit-worker.js', import.meta.url), { type: 'module' }));
    const face = { terminate() { face.onmessage = null; }, postMessage: () => builder.postMessage({ no, item, place: { ...this.spot, many: this.many } }) };
    builder.onmessage = ({ data }) => { if (data.no === this.asked) { this.look = data.look; face.onmessage?.({ data }); } };
    builder.onerror = e => face.onerror?.(e);
    return face;
  }

  // Shows this one, many of it: {group, name}. True once it is there with its pictures, false where another was asked for meanwhile or nothing is drawn.
  async show(item, many = 1) {
    const k = ++this.asked, one = { at: k, own: k, want: [k] };
    Object.assign(this, { item, many, look: null, place: null, failed: this.gl.isContextLost() ? 'lost' : '' });
    this.pieces = Object.assign([], { [k]: { from: 0, to: Infinity, url: 'stage' } });
    this.held = { at: () => one, share: () => ({}) };
    while (k === this.asked && !this.failed && !this.gone) {
      this.go(MID);
      if (this.ready && this.at === k) break;
      await new Promise(r => setTimeout(r, 15));
    }
    if (k !== this.asked || this.failed || this.gone) return false;
    await this.made.painted;
    // Its shadows at once, not a part a picture.
    this.shadows?.layers.forEach(l => { l.at = null; });
    if (this.shadows) this.shadows.job = null;
    return k === this.asked && !this.gone && !!this.look;
  }

  // The camera: turned, rad round it from where one stands at first; tilt, rad up; near: how many times as near.
  seen({ turned = 0, tilt = 0.16, near = 1 }) {
    const { at, half } = this.look, { clientWidth: w, clientHeight: h } = this.box, yaw = Math.PI / 2 - SIDE + turned, [x, y, z] = at;
    // What fills the picture: across as it is seen from here, and up; F: as lens has it.
    const wide = Math.abs(half[0] * Math.cos(yaw)) + Math.abs(half[1] * Math.sin(yaw)), deep = Math.abs(half[0] * Math.sin(yaw)) + Math.abs(half[1] * Math.cos(yaw));
    const high = half[2] + deep * Math.sin(Math.abs(tilt)), F = Math.max(h * 0.95, w * 0.5), fits = ROOM * F * Math.max((2 * wide) / w, (2 * high) / h) / near;
    const off = Math.max(LEAST, fits * LENS + Math.min(deep, fits * LENS)), zoom = Math.max(0.5, (off - Math.min(deep, off * 0.5)) / fits), flat = off * Math.cos(tilt);
    return { x: x - Math.sin(yaw) * flat, y: y - Math.cos(yaw) * flat, z: Math.max(0.15, z + off * Math.sin(tilt)), ground: 0, yaw, pitch: -tilt, zoom };
  }

  // A picture of it. how: seen's, clock: s, for what moves; dt: s since the last.
  paint({ clock = 0, dt = 0, ...how } = {}) {
    if (!this.look || !this.ready) return false;
    const { rider } = GROUPS[this.item.group].of(this.item.name);
    const riders = rider ? Array.from({ length: this.many }, (_, i) => (
      { ...rider, id: `r${i}`, who: `r${i}`, woman: i % 2 > 0, d: MID + i * 0.6, side: (i - (this.many - 1) / 2) * 0.9, v: 8, cadence: dt ? 85 : 0 })) : [];
    this.drawn = null;
    this.draw({ route: ROUTE, d: MID, dt, clock, riders, cam: this.seen(how) });
    return true;
  }

  close() {
    this.gone = true;
    this.asked++;
    this.builder?.terminate();
    super.close();
    this.box.replaceChildren();
  }
}
