// Street photos along the route, from Mapillary and Panoramax: open photos
// by volunteers. They are planned per stretch of road, loaded ahead, and
// shown so that one grows into the next. Where there are none, `live` is
// false and the drawn road shows.
import { at, meters, turn } from '../engine/route.js';

const STRETCH = 200; // m of road asked for at once
const APART = 12;    // m between photos
const ASIDE = 14;    // m a photo may be from the road
const HOLE = 45;     // m without a photo: show the drawn road
const AHEAD = 4;     // photos loaded ahead

// A photo: {id, lat, lon, dir, pano, seq, url, by}. Also the pictures of
// the real place in the check of the 3D world (test/ui/views.mjs).
export const SOURCES = {
  async mapillary([w, s, e, n], token) {
    const q = new URLSearchParams({ access_token: token, bbox: [w, s, e, n].map(x => x.toFixed(6)).join(), limit: 500,
      fields: 'id,geometry,computed_geometry,compass_angle,computed_compass_angle,is_pano,sequence,thumb_1024_url,thumb_2048_url,creator' });
    const res = await fetch('https://graph.mapillary.com/images?' + q);
    if (!res.ok) throw new Error('mapillary ' + res.status);
    return (await res.json()).data.map(p => {
      const [lon, lat] = (p.computed_geometry || p.geometry).coordinates;
      return { id: p.id, lat, lon, dir: p.computed_compass_angle ?? p.compass_angle, pano: p.is_pano, seq: p.sequence,
        url: p.is_pano ? p.thumb_2048_url : p.thumb_1024_url, by: `${p.creator?.username || ''} / Mapillary, CC BY-SA` };
    });
  },
  async panoramax([w, s, e, n]) {
    const q = new URLSearchParams({ bbox: [w, s, e, n].map(x => x.toFixed(6)).join(), limit: 300 });
    const res = await fetch('https://api.panoramax.xyz/api/search?' + q);
    if (!res.ok) throw new Error('panoramax ' + res.status);
    return (await res.json()).features.map(panoramax).filter(Boolean);
  },
};

export function panoramax(p) {
  const url = p.assets?.sd?.href;
  if (!url?.startsWith('https://')) return null;
  const [lon, lat] = p.geometry.coordinates;
  const by = p.providers?.filter(x => x.roles?.includes('producer')).pop()?.name || '';
  return { id: p.id, lat, lon, dir: p.properties['view:azimuth'] ?? 0, pano: p.properties['pers:interior_orientation']?.field_of_view === 360,
    seq: p.collection, url, by: `${by} / Panoramax, ${p.properties.license || ''}` };
}

// Picks the photos for the road between metres a and b: near it, looking
// along it, and from the same trip as the last where that is possible.
export function choose(route, a, b, photos, last = null) {
  const out = [];
  for (let d = a; d < b; d += APART) {
    const p = at(route, d);
    let best = null;
    let cost = Infinity;
    for (const c of photos) {
      const north = (c.lat - p.lat) * 111195;
      const east = (c.lon - p.lon) * 111195 * Math.cos((p.lat * Math.PI) / 180);
      const r = (p.dir * Math.PI) / 180;
      const along = north * Math.cos(r) + east * Math.sin(r);
      const aside = Math.abs(east * Math.cos(r) - north * Math.sin(r));
      const off = c.pano ? 0 : Math.abs(turn(p.dir, c.dir));
      if (aside > ASIDE || Math.abs(along) > APART * 0.75 || off > 35) continue;
      const k = aside + Math.abs(along) * 0.6 + off * 0.3 + (last && c.seq !== last.seq ? 7 : 0) + (last && c.pano !== last.pano ? 5 : 0);
      if (k < cost) { cost = k; best = c; }
    }
    if (best && best.id !== last?.id) {
      last = best;
      out.push({ ...best, d, face: p.dir });
    }
  }
  return out;
}

export class Street {
  constructor(canvas, tokens) {
    this.tokens = tokens;
    this.gl = canvas.getContext('webgl', { antialias: false });
    this.c = canvas;
    this.live = false;
    this.by = '';
    this.fails = 0;
    if (this.gl) this.#program();
  }

  // Also for the same one, where it goes another way from here (engine/explore.js): the photos of the old way go.
  setRoute(route) {
    for (const p of this.photos || []) if (p.tex) this.gl.deleteTexture(p.tex);
    this.route = route?.lat ? route : null;
    this.stretches = new Map(); // number → photos, or null while asked
    this.photos = [];
    this.now = this.next = null;
  }

  // Asks nothing more, and lets the photos go.
  close() {
    this.setRoute(null);
    this.live = false;
  }

  // The road between two lengths, with a little room around it.
  #box(a, b) {
    let w = 180, s = 90, e = -180, n = -90;
    for (let d = a; d <= b; d += 20) {
      const p = at(this.route, d);
      w = Math.min(w, p.lon); e = Math.max(e, p.lon); s = Math.min(s, p.lat); n = Math.max(n, p.lat);
    }
    const y = ASIDE / 111195;
    const x = y / Math.cos((s * Math.PI) / 180);
    return [w - x, s - y, e + x, n + y];
  }

  async #ask(k) {
    const { route, stretches } = this, a = k * STRETCH;
    stretches.set(k, null);
    const box = this.#box(a, a + STRETCH);
    const asks = [this.tokens.mapillary && SOURCES.mapillary(box, this.tokens.mapillary), SOURCES.panoramax(box)].filter(Boolean);
    const got = await Promise.allSettled(asks);
    // Another route meanwhile, or none: closed.
    if (stretches !== this.stretches) return;
    if (got.every(g => g.status === 'rejected')) {
      // Offline, or a source that is down: again later, at most a few times.
      if (++this.fails < 6) setTimeout(() => stretches.delete(k), 5000 * this.fails);
      return;
    }
    const list = choose(route, a, a + STRETCH, got.flatMap(g => g.value || []), this.stretches.get(k - 1)?.at(-1));
    this.stretches.set(k, list);
    this.photos = [...this.stretches.entries()].sort((x, y) => x[0] - y[0]).flatMap(x => x[1] || []);
  }

  #load(p) {
    if (p.img || p.bad) return;
    p.img = new Image();
    p.img.crossOrigin = 'anonymous';
    p.img.decoding = 'async';
    p.img.onload = () => { p.ready = true; };
    p.img.onerror = () => { p.bad = true; };
    p.img.src = p.url;
  }

  // d: metres ridden, every frame.
  update(d) {
    if (!this.route || !this.gl) { this.live = false; return; }
    const k = Math.floor(d / STRETCH);
    for (const s of [k, k + 1, k + 2]) if (!this.stretches.has(s)) this.#ask(s);
    for (const s of this.stretches.keys()) if (s < k - 1) this.stretches.delete(s);
    this.photos.filter(p => p.d > d - 1 && !p.bad).slice(0, AHEAD).forEach(p => this.#load(p));
    const ready = this.photos.filter(p => p.ready && p.img);
    const past = ready.filter(p => p.d <= d).pop();
    this.next = ready.find(p => p.d > d) || null;
    this.now = past && d - past.d <= HOLE ? past : this.next && this.next.d - d < APART * 1.5 ? this.next : null;
    this.live = !!this.now;
    if (!this.live) return;
    this.by = this.now.by;
    this.#draw(d);
    for (const p of ready) if (p.d < d - 2 * HOLE) { this.gl.deleteTexture(p.tex || null); p.tex = p.img = null; p.bad = true; }
  }

  #draw(d) {
    const { gl, c, now, next } = this;
    const ratio = Math.min(1.5, devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * ratio);
    const h = Math.round(c.clientHeight * ratio);
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    gl.viewport(0, 0, w, h);
    const gap = next && next !== now ? Math.max(1, next.d - now.d) : 20;
    const t = Math.min(1, Math.max(0, (d - now.d) / gap));
    const dir = at(this.route, d).dir;
    const bind = (p, unit, zoom) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      if (!p.tex) {
        p.tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, p.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, p.img);
        for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
          [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
        p.ratio = p.img.naturalWidth / p.img.naturalHeight;
      }
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.uniform1i(this.u['t' + unit], unit);
      // pano?, yaw to the road, zoom, the photo's shape
      gl.uniform4f(this.u['p' + unit], p.pano ? 1 : 0, (turn(p.dir, dir) * Math.PI) / 180, zoom, p.ratio);
    };
    const other = next && next.ready ? next : now;
    bind(now, 0, 1 + t * 0.4);
    bind(other, 1, 0.9 + t * 0.1);
    gl.uniform2f(this.u.shape, w / h, t < 0.7 ? 0 : (t - 0.7) / 0.3);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  #program() {
    const { gl } = this;
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}'));
    // A panorama is looked into with a 75° lens; a plain photo fills the view.
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, `precision highp float;varying vec2 v;uniform sampler2D t0,t1;uniform vec4 p0,p1;uniform vec2 shape;
      vec2 uv(vec4 p){
        vec2 q=v/p.z;
        if(p.x>.5){
          float k=.77/max(1.,shape.x*.75);
          vec3 r=normalize(vec3(q.x*shape.x*k,q.y*k-.04,1.));
          return vec2(fract((atan(r.x,r.z)+p.y)/6.2831853+.5),.5-asin(r.y)/3.14159265);
        }
        float s=shape.x/p.w;
        q=s>1.?vec2(q.x,q.y/s):vec2(q.x*s,q.y);
        return vec2(q.x*.5+.5,.5-q.y*.5);
      }
      void main(){gl_FragColor=mix(texture2D(t0,uv(p0)),texture2D(t1,uv(p1)),shape.y);}`));
    gl.linkProgram(p);
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.u = Object.fromEntries(['t0', 't1', 'p0', 'p1', 'shape'].map(n => [n, gl.getUniformLocation(p, n)]));
  }
}

// Google Street View in a frame of its own, for who chose it: one panorama
// that moves along. Google bills an opened panorama, not its moves.
export class Google {
  constructor(frame, key) {
    this.frame = frame;
    this.live = false;
    this.by = '';
    this.sent = null;
    addEventListener('message', this.hear = e => { if (e.source === frame.contentWindow && e.origin === location.origin) this.live = !!e.data.live; });
    frame.src = 'streetview.html#' + encodeURIComponent(key);
  }

  setRoute(route) { this.route = route?.lat ? route : null; this.sent = null; if (!this.route) this.live = false; }

  update(d) {
    if (!this.route) return;
    const p = at(this.route, d);
    if (this.sent && meters(this.sent.lat, this.sent.lon, p.lat, p.lon) < 9 && Math.abs(turn(this.sent.dir, p.dir)) < 12) return;
    this.sent = p;
    this.frame.contentWindow.postMessage({ lat: p.lat, lon: p.lon, dir: p.dir }, location.origin);
  }

  close() { removeEventListener('message', this.hear); this.frame.removeAttribute('src'); }
}

