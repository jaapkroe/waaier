// The road seen from above, north up: after a ride where it went, at the
// route choice where a route goes. A map to look around in: closer and
// further with its buttons, the wheel or two fingers, moved by dragging,
// and back to the whole road. Under it the map's tiles of each zoom, through
// the server, which names its source; without them, or when not one comes,
// the road alone on an empty ground, zoomed the same way. The road, its
// start (green), its end (dark) and which way it goes, drawn over them.
import { unpack } from '../engine/route.js';
import { ZOOMS, centred, cover, fill, fit, pixel, place, sketch, zoomAt } from '../engine/tiles.js';
import { fetchRoad, roadOf } from '../roads.js';
import { T, btn, h, sheet } from '../ui.js';
import { api } from '../where.js';
import { svg } from './graphs.js';

// Room around the road, and under it for the credit, in pixels.
const PAD = 20;
const CREDIT = 22;
// A finger that moved less, in pixels, is a tap.
const TAP = 6;
// A road of more points is drawn with fewer: about this many.
const POINTS = 1500;
const thin = ll => ll.filter((_, i) => i % Math.ceil(ll.length / POINTS) === 0 || i === ll.length - 1);

// The road ridden: samples of a ride ([…, lat, lon] at 6 and 7). Null off the map.
export function track(samples, tiles) {
  const ll = samples.filter(s => s[6] != null).map(s => [s[6], s[7]]);
  return ll.length < 2 ? null : roadMap(thin(ll), tiles);
}

// Which way it goes: an arrow along the road every 150 pixels.
function arrows(pts) {
  const out = [];
  let left = 90;
  for (let i = 1; i < pts.length; i++) {
    const [[ax, ay], [bx, by]] = [pts[i - 1], pts[i]];
    left -= Math.hypot(bx - ax, by - ay);
    if (left > 0) continue;
    left = 150;
    const turn = ((Math.atan2(by - ay, bx - ax) * 180) / Math.PI).toFixed(0);
    out.push(svg('path', { d: 'M-5 -6L2 0L-5 6', class: 'way', transform: `translate(${bx.toFixed(1)} ${by.toFixed(1)}) rotate(${turn})` }));
  }
  return out;
}

// The road, in a rim of the look's paper; the end and the start in one too.
function road(pts) {
  const dot = ([x, y], cls) => svg('path', { d: `M${x.toFixed(1)} ${y.toFixed(1)}l0 0`, class: cls });
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [start, end] = [pts[0], pts.at(-1)];
  return [svg('polyline', { points: line, class: 'rim' }), svg('polyline', { points: line }), arrows(pts),
    dot(end, 'ring'), dot(end, 'end'), dot(start, 'ring'), dot(start, 'start')].flat();
}

// The map of a road [[lat, lon]].
export const roadMap = (ll, tiles) => lookMap({ tiles, name: T('De hele weg', 'The whole road', 'Die ganze Straße', 'Toute la route'), draw: v => road(ll.map(q => place(v, q))),
  whole: (w, ht, foot) => fit(ll, w, ht, [PAD, PAD, PAD + foot, PAD]) }).el;

// A map to look around in. tiles: { credit } from GET /api/config, or null;
// draw(view): what lies over them; whole(w, h, foot): the view of all of it,
// foot px under the credit, shown until the rider moves it, and name the
// button back to that; tap([x, y], view). look(at, z) goes to [lat, lon].
export function lookMap({ tiles, whole: all, draw: drawn, name, tap }) {
  const layer = h('div', { class: 'tiles', 'aria-hidden': 'true' });
  const over = svg('svg', { 'aria-hidden': 'true' });
  const credit = tiles && h('small', { class: 'credit' }, '© ', h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' },
    T('OpenStreetMap-bijdragers', 'OpenStreetMap contributors', 'OpenStreetMap-Mitwirkende', 'contributeurs OpenStreetMap')), tiles.credit ? `, ${tiles.credit}` : '');
  let [view, whole, moved, frame, got, goal] = [null, null, false, 0, 0, null];
  let imgs = new Map(); // z/x/y: the tiles in the box now
  const draw = () => { frame ||= requestAnimationFrame(paint); };
  const zoom = (dz, at) => {
    if (!view) return;
    view = zoomAt(view, dz, at);
    moved = true;
    draw();
  };
  const closer = btn(T('Dichterbij', 'Zoom in', 'Vergrößern', 'Zoomer'), () => zoom(1), { ic: 'plus', bare: true });
  const further = btn(T('Verder weg', 'Zoom out', 'Verkleinern', 'Dézoomer'), () => zoom(-1), { ic: 'minus', bare: true });
  const back = btn(name, () => { [view, moved] = [whole, false]; draw(); }, { ic: 'fit', bare: true, hidden: true });
  // Not one tile comes (offline, or the server cannot reach its source): the road alone.
  const miss = () => {
    if (got || !tiles || ![...layer.children].every(i => i.complete && !i.naturalWidth)) return;
    tiles = null;
    layer.remove();
    credit.remove();
    box.classList.remove('tiled');
  };
  function paint() {
    frame = 0;
    const v = view;
    if (tiles) {
      const now = new Map();
      for (const t of cover(v)) {
        const key = `${t.z}/${t.x}/${t.y}`;
        const img = imgs.get(key) || h('img', { src: api(`/api/tiles/${key}.png`), alt: '', draggable: 'false', onload: () => got++, onerror: miss });
        img.style.left = `${t.left}px`;
        img.style.top = `${t.top}px`;
        now.set(key, img);
      }
      imgs = now;
      layer.replaceChildren(...now.values());
    }
    over.setAttribute('viewBox', `0 0 ${v.w} ${v.h}`);
    over.replaceChildren(...drawn(v));
    closer.disabled = v.z >= ZOOMS[1];
    further.disabled = v.z <= ZOOMS[0];
    back.hidden = !moved;
  }

  // One finger or the mouse moves it; two move it and, spread or pinched
  // by half again, zoom one step round the middle between them.
  const held = new Map(); // pointer: where it is in the box
  let [pinch, rest, wheel, from] = [0, [0, 0], 0, null]; // from: where a finger came down that has not moved
  const pos = e => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const mid = ps => [0, 1].map(k => ps.reduce((a, p) => a + p[k], 0) / ps.length);
  const down = e => {
    if (!view || e.button > 0 || e.target.closest('button, a')) return;
    box.setPointerCapture(e.pointerId);
    held.set(e.pointerId, pos(e));
    from = held.size === 1 ? pos(e) : null;
    pinch = 0;
  };
  const move = e => {
    if (!held.has(e.pointerId)) return;
    if (from && Math.hypot(...pos(e).map((v, k) => v - from[k])) < TAP) return;
    from = null;
    const a = mid([...held.values()]);
    held.set(e.pointerId, pos(e));
    const ps = [...held.values()];
    const b = mid(ps);
    // Whole pixels for sharp tiles; what is left over is kept for the next move.
    rest = [rest[0] + a[0] - b[0], rest[1] + a[1] - b[1]];
    const [dx, dy] = rest.map(Math.round);
    rest = [rest[0] - dx, rest[1] - dy];
    view = { ...view, left: view.left + dx, top: view.top + dy };
    if (ps.length === 2) {
      const d = Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]);
      if (!pinch) pinch = d;
      else if (d > pinch * 1.5 || d < pinch / 1.5) { view = zoomAt(view, d > pinch ? 1 : -1, b); pinch = d; }
    }
    moved = true;
    draw();
  };
  const up = e => {
    if (from && held.has(e.pointerId) && e.type === 'pointerup') tap?.(from, view);
    held.delete(e.pointerId);
    from = null;
    pinch = 0;
  };
  // A notch of the wheel is a step; a touchpad's small ones add up to one.
  const turn = e => {
    e.preventDefault();
    wheel += e.deltaY * (e.deltaMode ? 40 : 1);
    if (Math.abs(wheel) < 60) return;
    zoom(wheel < 0 ? 1 : -1, pos(e));
    wheel = 0;
  };
  const box = h('div', { class: 'map' + (tiles ? ' tiled' : ''), onpointerdown: down, onpointermove: move, onpointerup: up, onpointercancel: up, onwheel: turn },
    tiles && layer, over, h('div', { class: 'zoom' }, closer, further, back), credit);

  new ResizeObserver(([e]) => {
    const [w, ht] = [Math.round(e.contentRect.width), Math.round(e.contentRect.height)];
    if (w < 60 || ht < 60 || (view && w === view.w && ht === view.h)) return; // gone from the screen, or as it was
    whole = all(w, ht, tiles ? CREDIT : 0);
    view = goal ? centred(...goal, w, ht)
      : moved && view ? { ...view, w, h: ht, left: view.left + Math.round((view.w - w) / 2), top: view.top + Math.round((view.h - ht) / 2) } : whole;
    goal = null;
    draw();
  }).observe(box);
  const look = (at, z) => { goal = view ? null : [at, z]; moved = true; if (view) { view = centred(at, z, view.w, view.h); draw(); } };
  return { el: box, draw: () => view && draw(), look };
}

// The map in a corner of the ride, north up: the route and everyone's dot
// on it, near me, where I ride in its middle, or ('all') the whole route;
// tiles as roadMap's. A button: tap() is called; show(zoom) changes it. The
// route is drawn once for each zoom, in its pixels from its first point; as
// I ride only what is shown moves. update(me, middle, others): me { lat,
// lon, dir, c }, or null for who watches; middle { lat, lon }; others [{ lat, lon, c }].
const NEAR = 15; // about 530 m across a map of 180 pixels, in the Netherlands
const ROOM = 0.1; // of the map, free on each side of the whole route
export function cornerMap(r, tiles, { zoom, tap }) {
  let road = [];
  // The whole route's view, or null near me; the zoom, and the route's first point at it.
  let whole = null, z = NEAR, o = [0, 0], laid = '';
  const at = (lat, lon) => { const [x, y] = pixel([lat, lon], z); return [x - o[0], y - o[1]]; };
  const lines = [svg('polyline', { class: 'rim' }), svg('polyline', {})];
  const lay = () => {
    road = r.lat.map((lat, i) => [lat, r.lon[i]]);
    // The whole route over the credit, the tiles under it too.
    whole = zoom === 'all' ? { ...fill(road, w, ht - (tiles ? credit.offsetHeight : 0), ROOM), h: ht } : null;
    z = whole ? whole.z : NEAR;
    o = pixel(road[0], z);
    const points = (whole ? thin(road) : road).map(p => at(...p).map(v => v.toFixed(1)).join(',')).join(' ');
    for (const l of lines) l.setAttribute('points', points);
  };
  const layer = h('span', { class: 'tiles' });
  // The others' dots, as many as there are, and mine on top with which way I ride.
  const dots = svg('g', {});
  const way = svg('path', { d: 'M0 -13L6 -4L-6 -4Z', class: 'heading' });
  const mine = svg('circle', { r: 7, class: 'me' });
  const over = svg('svg', {}, ...lines, dots, way, mine);
  // Whose map, in it, as its licence asks.
  const credit = tiles && h('small', { class: 'credit' }, '© OpenStreetMap' + (tiles.credit ? `, ${tiles.credit}` : ''));
  const el = h('button', { type: 'button', class: 'map corner' + (tiles ? ' tiled' : ''), onclick: tap }, tiles && layer, over, credit);
  const show = to => {
    zoom = to;
    el.classList.toggle('all', zoom === 'all');
    el.setAttribute('aria-label', zoom === 'all' ? T('Kaart van de hele route. Tik voor de weg om je heen.', 'Map of the whole route. Tap for the road around you.',
      'Karte der ganzen Strecke. Tippe für die Straße um dich herum.', 'Carte de tout le parcours. Touche pour voir la route autour de toi.')
      : T('Kaart van de weg om je heen. Tik voor de hele route.', 'Map of the road around you. Tap for the whole route.',
        'Karte der Straße um dich herum. Tippe für die ganze Strecke.', 'Carte de la route autour de toi. Touche pour voir tout le parcours.'));
  };
  show(zoom);
  let [w, ht, imgs, got] = [0, 0, new Map(), 0];
  new ResizeObserver(([e]) => { [w, ht] = [Math.round(e.contentRect.width), Math.round(e.contentRect.height)]; }).observe(el);
  // Not one tile comes: the route alone, as on the road's map.
  const miss = () => {
    if (got || !tiles || ![...layer.children].every(i => i.complete && !i.naturalWidth)) return;
    tiles = null;
    layer.remove();
    credit.remove();
    el.classList.remove('tiled');
  };
  const put = (e, [x, y], c) => { e.setAttribute('cx', x.toFixed(1)); e.setAttribute('cy', y.toFixed(1)); e.setAttribute('fill', c); };
  return {
    el,
    show,
    update(me, middle, others) {
      if (!w || !ht) return;
      const key = [zoom, w, ht, !!tiles, r.grows].join(); // a road that grows is drawn again
      if (key !== laid) { laid = key; lay(); }
      // Whole pixels for the tiles, and the route over them on the same.
      const [x, y] = at(middle.lat, middle.lon);
      const view = whole || { z, w, h: ht, left: Math.round(o[0] + x - w / 2), top: Math.round(o[1] + y - ht / 2) };
      if (tiles) {
        const now = new Map();
        for (const t of cover(view)) {
          const key = `${t.z}/${t.x}/${t.y}`;
          const img = imgs.get(key) || h('img', { src: api(`/api/tiles/${key}.png`), alt: '', draggable: 'false', onload: () => got++, onerror: miss });
          Object.assign(img.style, { left: `${t.left}px`, top: `${t.top}px`, width: `${t.w}px`, height: `${t.h}px` });
          now.set(key, img);
        }
        if (now.size !== imgs.size || [...now.keys()].some(k => !imgs.has(k))) layer.replaceChildren(...now.values());
        imgs = now;
      }
      over.setAttribute('viewBox', `${view.left - o[0]} ${view.top - o[1]} ${w} ${ht}`);
      while (dots.children.length < others.length) dots.append(svg('circle', { r: 5, class: 'dot' }));
      while (dots.children.length > others.length) dots.lastChild.remove();
      others.forEach((q, i) => put(dots.children[i], at(q.lat, q.lon), q.c));
      way.style.display = mine.style.display = me ? '' : 'none';
      if (!me) return;
      const p = at(me.lat, me.lon);
      put(mine, p, me.c);
      way.style.fill = me.c;
      way.setAttribute('transform', `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${Math.round(me.dir)})`);
    },
  };
}

// The small drawing of a route at the route choice: trace, from the light
// list or sketch() of an own route's road. Its start green.
export function sketchOf(trace) {
  const pts = [];
  for (let i = 0; i + 1 < trace.length; i += 2) pts.push(`${trace[i]},${trace[i + 1]}`);
  return svg('svg', { class: 'sketch', viewBox: '-8 -8 115 115', 'aria-hidden': 'true' },
    svg('polyline', { points: pts.join(' ') }), svg('path', { d: `M${pts[0]}l0 0`, class: 'start' }));
}

// Of an own route, packed whole: its drawing, made once.
const drawn = new WeakMap();
export function traceOf(p) {
  if (!drawn.has(p)) {
    const r = unpack(p);
    drawn.set(p, r ? sketch(r.lat.map((lat, i) => [lat, r.lon[i]])) : []);
  }
  return drawn.get(p);
}

// A route on the map in a sheet of its own, as after a ride: one of ours
// as the light list has it, its road fetched, or an own route packed whole.
export function routeMap(p, tiles) {
  let [map, failed] = [null, false];
  sheet(p.name, draw => {
    const packed = p.lat ? p : roadOf(p.id);
    if (!packed && !failed) fetchRoad(p.id, true).then(x => { failed = !x; draw(); });
    const r = packed && unpack(packed);
    if (r && !map) map = roadMap(thin(r.lat.map((lat, i) => [lat, r.lon[i]])), tiles);
    return map ? [map, h('p', { class: 'hint' }, T('Groen is de start; de pijltjes wijzen de weg.', 'Green is the start; the arrows point the way.',
      'Grün ist der Start; die Pfeile zeigen den Weg.', 'Le vert est le départ ; les flèches montrent le chemin.'))]
      : h('p', { class: 'hint' }, failed ? T('Laden lukt nu niet.', 'This does not load now.', 'Laden klappt gerade nicht.', 'Le chargement échoue pour l’instant.')
      : T('Even laden…', 'Loading…', 'Laden…', 'Chargement…'));
  });
}
