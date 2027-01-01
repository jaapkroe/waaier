// The camera of the 3D world: where it stands, what it sees, how sharp it draws.
import { place } from '../route.js';
import { EARTH, EX, ROAD_STEP } from './levels.js';
import { smooth, wrap } from './maths.js';

export const BACK = 7;   // m behind me, along the road
export const UP = 2.4;   // m above the road
export const EYE = 2;           // m
export const LOOK = 20;  // m ahead, where it looks
export const DOWN = 0.1; // rad below that: the near road stays in view
export const NEAR = 1.5; // m: nothing nearer is drawn
export const FAR = 160000; // m: nothing farther is drawn, past the far view's corners (bake.js's ROUND)

// The camera for a rider at d, eye m right of the middle: on the road behind,
// above it, and looking a little ahead and down; when climbing it looks up
// with the road. It turns after the road softly (was: the camera dt s ago),
// and into a bend no further than `room` rad past me, so I stay in sight.
// back: m behind me, BACK unless the wide view (wideBack) wants more; the
// further back, the higher (upFor), so it looks down over the group. With
// riders behind me in it, it looks at the middle of us (the last, tailOf;
// me; who rides WIDE.ahead m ahead of me), not ahead of me: in a hairpin
// those behind ride round beside the camera, and past the end of a road
// ridden back the point ahead lies under it. half: how wide and high the
// picture is from its middle at the usual lens (half()): given, the lens
// opens as far as it has to, to WIDE.least, so that we stay in it, I
// above all.
export function camera(place, d, eye = 0, was = null, dt = 0, room = 0.3, back = BACK, half = null) {
  // Just past the end of a road ridden back, those behind me ride on both sides of where the camera
  // would stand: then it stands below us all, as far beyond the furthest
  // from the end as WIDE.spare, on the way back, and looks back up at us
  // (the wide view; the usual one is near enough). Just past the end that
  // is where it stood; when it may stand behind me again, a cut.
  const end = Math.floor(d / place.total) * place.total;
  const turned = !place.loop && back > BACK && d - back >= 0 && d - back < end;
  // All as seen from my side of the road (on). Where the road turns back on
  // itself the camera rides that half circle too, behind me. It swings out
  // to EYE m from the middle at the least, so I do not ride through it.
  const turn = back <= BACK + 1 ? place.turn?.(d - back / 2, 25) ?? null : null, round = turn !== null;
  const wide = round ? eye + (place.keep * Math.max(EYE, place.keep * eye) - eye) * smooth(25, 10, Math.abs(turn - d + back / 2)) : eye;
  const on = (x, off = eye) => { if (round) return place.ride(x, off); const p = place(x); return { ...p, x: p.x + Math.cos(p.dir) * off, y: p.y - Math.sin(p.dir) * off }; };
  const c = turned ? on(end + Math.max(d - end, Math.abs(d - tailOf(back) - end)) + WIDE.spare) : on(d - back, wide);
  const t = on(d + LOOK), me = on(d);
  const tail = tailOf(back), k = Math.min(1, tail / 10);
  const last = k > 0 ? on(d - tail) : null;
  // Who it frames: the last of us, me, and the one on my wheel ahead; and
  // the road between the last and me, every 8 m: round a hairpin who rides
  // in the bend lies outside the three.
  const us = last ? [me, last, ...(WIDE.ahead ? [on(d + WIDE.ahead)] : [])] : [];
  for (let x = d - tail + 8; last && x < d - 4; x += 8) us.push(on(x));
  // Which way, and how far up, a point is from the camera (z m over the
  // road there; the camera at.. m over its own).
  const dirTo = p => Math.atan2(p.x - c.x, p.y - c.y);
  const upAt = (p, at, z) => Math.atan2((p.z - c.z) * EX - at + z, Math.max(1, Math.hypot(p.x - c.x, p.y - c.y)));
  // Higher the further back; but in a low picture (a phone on its side) no
  // higher than lets us all in, from feet to heads, through the usual lens.
  let high = upFor(back);
  if (last && half) {
    const fits = at => Math.max(...us.map(p => upAt(p, at, 2))) - Math.min(...us.map(p => upAt(p, at, 0))) <= 1.7 * Math.atan(half.h);
    if (!fits(high)) {
      let lo = UP, hi = high;
      for (let i = 0; i < 12; i++) if (fits((lo + hi) / 2)) lo = (lo + hi) / 2; else hi = (lo + hi) / 2;
      high = lo;
    }
    if (was?.ground !== undefined) high = was.z - was.ground + (high - (was.z - was.ground)) * Math.min(1, dt * 2);
  }
  const toMe = dirTo(me);
  let want = toMe + Math.max(-room, Math.min(room, wrap(dirTo(t) - toMe)));
  let up = Math.atan2((t.z - c.z) * EX - high + 1, Math.hypot(t.x - c.x, t.y - c.y)) - DOWN;
  if (last) { // the middle of us, as the camera sees us
    const aside = us.map(p => wrap(dirTo(p) - toMe));
    want += wrap(toMe + (Math.min(...aside) + Math.max(...aside)) / 2 - want) * k;
  }
  // From one side of us to the other, at once: a cut, not a turn.
  if (was && Math.hypot(was.x - c.x, was.y - c.y) > 20) was = null;
  let yaw = was ? was.yaw + wrap(want - was.yaw) * Math.min(1, dt * (round ? 9 : 3)) : want;
  // How far up a point is in the picture (z m over the road there): the
  // lens is flat, so a point aside of where it looks lies as far from its
  // middle as one straight ahead as far as it is ahead, not as far away.
  const upTo = (p, z) => Math.atan2((p.z - c.z) * EX - high + z, Math.max(1, (p.x - c.x) * Math.sin(yaw) + (p.y - c.y) * Math.cos(yaw)));
  // The middle of us, from the lowest feet to the highest head.
  if (last) up += ((Math.min(...us.map(p => upTo(p, 0))) + Math.max(...us.map(p => upTo(p, 2)))) / 2 - up) * k;
  let pitch = was ? was.pitch + (up - was.pitch) * Math.min(1, dt * 2) : up;
  let zoom = 1;
  const width = p => 1 / Math.max(1, Math.hypot(p.x - c.x, p.y - c.y)); // a rider's, as the camera sees it
  if (last && half) {
    // All of us in, with a rider's width and height to spare: no narrower
    // a lens than lets the furthest aside in.
    for (const p of us) {
      const aside = Math.abs(wrap(dirTo(p) - yaw)) + width(p), high2 = Math.max(Math.abs(upTo(p, 0) - pitch), Math.abs(upTo(p, 2) - pitch));
      zoom = Math.min(zoom, half.w / Math.tan(Math.min(1.4, aside)), (0.95 * half.h) / Math.tan(Math.min(1.4, high2)));
    }
    zoom = Math.max(WIDE.least, zoom);
    if (was?.zoom) zoom = was.zoom + (zoom - was.zoom) * Math.min(1, dt * 2);
  }
  // Where it turns too softly for a sharp turn, or even the widest lens is not enough (a hairpin): I stay in it, aside and up or down.
  if (half) {
    const off = wrap(toMe - yaw), aside = Math.max(0, Math.atan(half.w / zoom) - width(me)), high1 = 0.8 * Math.atan(half.h / zoom);
    yaw = toMe - Math.max(-aside, Math.min(aside, off));
    const mine = upTo(me, 1);
    pitch = Math.max(mine - high1, Math.min(mine + high1, pitch));
  }
  return { x: c.x, y: c.y, ground: c.z, z: c.z + high, yaw: wrap(yaw), pitch, zoom };
}

// The view from the bike: over my hands and the bars, from a camera at my chest. From my eyes the bars lie so far down that only a very
// wide lens has them in it with the road, which draws out all that is aside; from here they are at the foot of a narrower one. `at`: m
// ahead of the middle of the bike and over the road under it, sitting up and (low) in the drops. It goes aside with the leaning bike as
// far as the bars, `bars` m high, which so stay in the middle; the horizon stays level. It looks the way the bike goes, only so far
// (turn, rad) towards the road `look` m ahead in a bend, and so many rad (over) over the road, which so goes on to the middle of
// the picture; but in a low one no further up than keeps the hoods in it (m ahead and up; foot: how far down from the middle of the
// screen's free part, of all there is to its edge, they may be). corner: how far from its middle the lens sees, to the corners of
// the picture whatever its shape (half: as camera's), as a tangent. near: m, nothing nearer is drawn.
// on: how the bike stands (world3d.js's stance): its place p, dir, up its slope and roll how it leans, rad. It turns softly, as a
// head does. was, dt: as camera's.
export const ONBIKE = { at: [0, 1.2], low: [0, 1.1], bars: 0.92, hoods: [0.63, 0.96], foot: 0.8, look: 14, turn: 0.2, over: 0.03, corner: 0.88, near: 0.5 };
export const eyesAt = low => ONBIKE.at.map((v, i) => v + (ONBIKE.low[i] - v) * low);
export function onBike(place, d, eye, { p, dir, up, roll }, low = 0, was = null, dt = 0, half = null) {
  const [ahead, high] = eyesAt(low), t = place.ride(d + ONBIKE.look, eye), way = wrap(Math.atan2(t.x - p.x, t.y - p.y) - dir);
  const near = (a, b, k) => (was ? a + wrap(b - a) * Math.min(1, dt * k) : b), lean = Math.sin(roll) * ONBIKE.bars, stands = Math.cos(roll) * high;
  const on = ahead * Math.cos(up) - stands * Math.sin(up), rise = Math.atan2((t.z - p.z) * EX, Math.hypot(t.x - p.x, t.y - p.y));
  const zoom = half ? Math.hypot(half.w, half.h) / ONBIKE.corner : 1, hoods = Math.atan2(high - ONBIKE.hoods[1], ONBIKE.hoods[0] - ahead);
  const most = half ? up - hoods + Math.atan((ONBIKE.foot * half.foot) / zoom) : Infinity;
  return { x: p.x + Math.sin(dir) * on + Math.cos(dir) * lean, y: p.y + Math.cos(dir) * on - Math.sin(dir) * lean, ground: p.z,
    z: p.z + ahead * Math.sin(up) + stands * Math.cos(up), yaw: wrap(near(was?.yaw, dir + ONBIKE.turn * Math.tanh(way / 2 / ONBIKE.turn), 8)),
    pitch: near(was?.pitch, Math.min(most, (up + rise) / 2 + ONBIKE.over), 4), zoom };
}

// From behind me (a) onto my bike (b): the camera k of the way, 0 to 1, for the glide from the one view to the other.
export const between = (a, b, k) => ({ ...Object.fromEntries(['x', 'y', 'ground', 'z', 'pitch', 'zoom'].map(v => [v, a[v] + (b[v] - a[v]) * k])),
  yaw: wrap(a.yaw + wrap(b.yaw - a.yaw) * k) });

// The camera as the rider dragged the picture: turned `turn` rad to the right, and `tilt` rad higher, looking down. dragged: what
// that is after a pull of dx, dy px over a picture w px wide: the picture goes with the finger, half round from edge to edge.
// From the bike (bars) as far as one looks over one's shoulder, and down to the front wheel.
const TURNS = { turn: Math.PI, tilt: [-0.5, 1.1] }, HEAD = { turn: 1.9, tilt: [-0.7, 0.5] };
export function dragged({ turn, tilt }, dx, dy, w, bars = false) {
  const k = Math.PI / w, to = turn - dx * k, { turn: most, tilt: [up, down] } = bars ? HEAD : TURNS;
  return { turn: bars ? Math.max(-most, Math.min(most, to)) : wrap(to), tilt: Math.max(up, Math.min(down, tilt - dy * k)) };
}
// From the bike the head turns; else the camera goes round me (at me, a place of the road), who stay where I was in the picture.
// Beside me it comes nearer, through a wider lens: no further off the road than its edge and what is free along it (room: m to my left
// and to my right), as there may be houses; from the wide view it goes over those. ground(x, y): how high the ground is there, m.
export function turnedBy(cam, { turn, tilt }, me, { left, right }, ground) {
  if (!turn && !tilt) return cam;
  if (!me) return { ...cam, yaw: wrap(cam.yaw + turn), pitch: cam.pitch - tilt };
  const drawn = z => cam.ground + (z - cam.ground) * EX, [dx, dy, dz] = [cam.x - me.x, cam.y - me.y, cam.z - drawn(me.z) - 1];
  const flat = Math.hypot(dx, dy), far = Math.hypot(flat, dz), up = Math.atan2(dz, flat), aside = smooth(0, 0.9, Math.abs(Math.sin(turn))), wide = far > 2 * BACK;
  const way = Math.atan2(dx, dy) + turn, side = Math.sin(way - me.dir) > 0 ? right : left;
  const off = wide ? Math.min(far, 25) : Math.min(BESIDE, side), to = far + (off - far) * aside;
  const at = Math.max(-0.1, Math.min(1.4, up + tilt + (wide ? 0.4 * aside : 0))), x = me.x + Math.sin(way) * Math.cos(at) * to, y = me.y + Math.cos(way) * Math.cos(at) * to;
  const z = Math.max(drawn(me.z) + 1 + Math.sin(at) * to, drawn(ground(x, y)) + 0.7);
  return { ...cam, x, y, z, yaw: wrap(cam.yaw + turn), pitch: cam.pitch - (at - up), zoom: cam.zoom * (wide ? 1 : 1 + (Math.max(0.55, to / BESIDE) - 1) * aside) };
}
const BESIDE = 4.5; // m: from there I am whole in the picture, seen from the side

// How wide and high a picture made for fr is from its middle, at the usual
// lens: the tangents of its half angles (lens), for camera. foot: and how far down it goes on, under what lies over it, to `end` px.
export const half = (fr, end = (fr.y || 0) + fr.h) => {
  const F = Math.max(fr.h * 0.95, fr.w * 0.5);
  return { w: fr.w / 2 / F, h: fr.h / 2 / F, foot: (end - (fr.y || 0) - fr.h / 2) / F };
};

// The wide view, on a tap: the camera back far enough to see the rest of my
// group behind me (no gap over WIDE.group m) and the nearest group coming up
// behind, its first within WIDE.reach m, with WIDE.spare m to spare: alone
// that much, at most WIDE.max. others: their places. Who watches gives the
// place followed.
// It looks at the middle of the last of us, me and who rides WIDE.ahead m
// ahead, through the usual lens, or one down to WIDE.least as long where it
// must (a bend), and rises WIDE.rise m for each m further back.
export const WIDE = { max: 90, reach: 80, group: 10, spare: 15, ahead: 5, least: 0.4, rise: 0.3 };
export function wideBack(d, others) {
  const back = others.filter(x => x < d).sort((a, b) => b - a);
  // The last of the group from one at x on.
  const end = x => { for (const y of back) if (y < x) { if (x - y > WIDE.group) break; x = y; } return x; };
  const mine = end(d), next = back.find(x => x < mine);
  return Math.min(WIDE.max, d - (next !== undefined && d - next <= WIDE.reach ? end(next) : mine) + WIDE.spare);
}
// How far behind me the last one in the wide view is, the camera back m.
export const tailOf = back => Math.max(0, back - WIDE.spare);
// How high the camera is, back m behind me: UP near, WIDE.rise of the extra further.
export const upFor = back => UP + Math.max(0, back - BACK) * WIDE.rise;

// How far from its middle a rider may ride, every ROAD_STEP m of a road that is
// half[k] m wide each way there (place: line.js's placer): to 0.4 m from its
// edge, and in a tight bend no further than half its radius: further in one
// would all but stand still, further out fly round. Where it gets less, one
// moves in beforehand, 1 m every 10 m, not at a jump.
export function leewayOf(place, half) {
  const n = half.length, dirs = Float64Array.from({ length: n * ROAD_STEP + 1 }, (_, m) => place(m).dir), out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let bend = 0; // the most round here, rad a metre; not where the road turns back on itself (place.ride's half circle)
    for (let m = Math.max(1, Math.ceil((k - 1) * ROAD_STEP)); m < Math.min(dirs.length, (k + 1) * ROAD_STEP + 1); m++) {
      const t = Math.abs(wrap(dirs[m] - dirs[m - 1]));
      if (t < 2.4) bend = Math.max(bend, t);
    }
    out[k] = Math.max(0, Math.min(half[k] - 0.4, Math.max(TIGHT, 0.5 / bend)));
  }
  for (let k = 1; k < 2 * n; k++) out[k % n] = Math.min(out[k % n], out[(k - 1) % n] + ROAD_STEP / 10);
  for (let k = 2 * n - 1; k > 0; k--) out[(k - 1) % n] = Math.min(out[(k - 1) % n], out[k % n] + ROAD_STEP / 10);
  return out;
}
const TIGHT = 0.8; // m from the middle: as far as that in any bend

// How far from the middle of the road one can ride at d (leeway: both build's).
export const leewayAt = ({ leeway }, route, d) => {
  const u = Math.min(leeway.length - 1.001, place(route, d).x / ROAD_STEP), n = Math.floor(u);
  return leeway[n] + (leeway[n + 1] - leeway[n]) * (u - n);
};
// Where a rider is at d, m right of the middle of the road: side from the
// riders' path (lane), as bunch.js has it, but on the road, however narrow it is there.
export function pathAt(path, route, d, side) {
  const most = leewayAt(path, route, d);
  return Math.min(most, Math.max(-most, side + path.lane));
}
// How high the road's surface lies off m right of its middle, over its middle: fall, [left, right], m a m down from its crown,
// which is round; but flat from edge to edge where that is lifted (liftAt), as a velodrome's track is.
export const riseOf = (fall, off, lift = 0) => -fall[off > 0 ? 1 : 0] * (lift ? Math.abs(off) : Math.hypot(off, 0.3) - 0.3);
// And at d of the route (falls: the build's, two to a sample).
export const riseAt = ({ falls, lifts }, route, d, off) => {
  const { x, back } = place(route, d);
  if (back) off = -off;
  const u = Math.min(falls.length / 2 - 1.001, x / ROAD_STEP), n = Math.floor(u), k = 2 * n + (off > 0 ? 1 : 0);
  const f = falls[k] + (falls[k + 2] - falls[k]) * (u - n);
  return riseOf([f, f], off, lifts?.[n]);
};
// How much higher the middle of the road lies x m along the route than the route has it (lifts: the build's).
export const liftAt = ({ lifts }, x) => {
  if (!lifts) return 0;
  const u = Math.min(lifts.length - 1.001, x / ROAD_STEP), n = Math.floor(u);
  return lifts[n] + (lifts[n + 1] - lifts[n]) * (u - n);
};
// The road and its lines are drawn a little higher over the ground far off,
// where the depth buffer is coarser: how much of it at d m, a number or a
// shader's (the mesh's uLift is all of it).
export const liftOf = d => (typeof d === 'number' ? Math.max(0, d - 40) * 0.004 : `max(0.0, ${d} - 40.0) * 0.004`);
// The room there for bunch.js, m right of the riders' path: from lo to hi, and the middle of the road.
export function acrossAt(path, route, d) {
  const most = leewayAt(path, route, d);
  return { lo: -most - path.lane, hi: most - path.lane, mid: -path.lane };
}

// What the camera sees on a w × h screen (CSS px). m: the matrix for the
// GPU, column by column, of a point relative to the camera with its height
// already drawn EX higher about cam.ground and lowered by the earth's curve
// (lift, in numbers low and curve; the shaders do that); project:
// the same for one point → [x, y, depth, px per m], or null behind the camera.
// fr: the part of the screen the picture is made for ({x, y, w, h}), where
// the numbers over it leave it free; the rest of the screen shows more of
// the same around it.
// near: nothing nearer is drawn, m; far: nor further.
export function lens(cam, w, h, fr = { x: 0, y: 0, w, h }, near = NEAR, far = FAR) {
  const F = Math.max(fr.h * 0.95, fr.w * 0.5) * (cam.zoom || 1), mx = fr.x + fr.w / 2, my = fr.y + fr.h / 2;
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  const ax = (2 * F) / w, ay = (2 * F) / h, A = (far + near) / (far - near), B = (-2 * far * near) / (far - near);
  // right = cy·dx − sy·dy; up = −sy·sp·dx − cy·sp·dy + cp·dz; ahead = sy·cp·dx + cy·cp·dy + sp·dz
  const m = new Float32Array([
    ax * cy, -ay * sy * sp, A * sy * cp, sy * cp,
    -ax * sy, -ay * cy * sp, A * cy * cp, cy * cp,
    0, ay * cp, A * sp, sp,
    0, 0, B, 0,
  ]);
  // Its middle off the screen's: x and y moved on by that much of the depth.
  const kx = (2 * mx) / w - 1, ky = 1 - (2 * my) / h;
  for (let c = 0; c < 16; c += 4) { m[c] += kx * m[c + 3]; m[c + 1] += ky * m[c + 3]; }
  const low = cam.ground * (1 - EX) - cam.z, curve = 1 / (2 * EARTH), lift = (z, dx = 0, dy = 0) => z * EX + low - (dx * dx + dy * dy) * curve;
  const project = (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y, dz = lift(z, dx, dy);
    const f0 = dx * sy + dy * cy, f = f0 * cp + dz * sp;
    if (f < near) return null;
    return [mx + (F * (dx * cy - dy * sy)) / f, my - (F * (-f0 * sp + dz * cp)) / f, f, F / f];
  };
  return { m, F, near, project, lift, low, curve, horizon: my + F * Math.tan(cam.pitch) };
}

// What turns a point of the screen, (x, y, 1) with x and y of −1..1, into
// the way it looks (x east, y north, z up), from lens's m: a mat3 as WebGL
// has them. m takes a way to the screen's x, y and w; this undoes that.
export function rays(m) {
  const [x, y, w] = [0, 1, 3].map(r => [0, 1, 2].map(c => m[c * 4 + r]));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const cols = [cross(y, w), cross(w, x), cross(x, y)];
  const det = x[0] * cols[0][0] + x[1] * cols[0][1] + x[2] * cols[0][2];
  return Float32Array.from(cols.flat(), v => v / det);
}

// How far round the camera may look past me on a w × h screen: I stay in
// the middle half.
export const room = (w, h) => Math.min(0.3, Math.atan((w * 0.25) / Math.max(h * 0.95, w * 0.5)));

// How much of a tree or a plant is there at p, 0 to 1; me: my middle; both m from the camera (view/shaders/trees.js does the
// same). Nothing hides me: what comes between the camera and me goes, as far round the line to me as I am large there, and
// nothing beside me or beyond me. Nor does what hangs right before the lens. All of it as parts of how far off I am (some
// 7 m; in the wide view more): gone up to lens[0] from the camera, there from lens[1] on; gone up to me[0] from the line
// where I am, there from me[1] on, and nearer the camera so much less; and past `end` of the way to me ever less, to nothing.
export const CLEAR = { lens: [0.2, 0.35], me: [0.07, 0.14], end: 0.85 };
export function shownAt(p, me) {
  const far2 = me[0] ** 2 + me[1] ** 2 + me[2] ** 2, t = (p[0] * me[0] + p[1] * me[1] + p[2] * me[2]) / far2, far = Math.sqrt(far2);
  const wide = Math.max(Math.min(t, (CLEAR.end * (1 - t)) / (1 - CLEAR.end)), 0.001), off = Math.hypot(...p.map((v, i) => v - t * me[i]));
  return smooth(...CLEAR.lens, Math.hypot(...p) / far) * smooth(...CLEAR.me, off / far / wide);
}

// Whether the ground hides (x, y, z) from the camera: a hill, or the far
// side of a hairpin below. ground: a Grid of the ground's heights.
export function hidden(ground, cam, x, y, z) {
  const zz = cam.ground + (z - cam.ground) * EX + 0.6;
  for (let t = 0.1; t < 0.96; t += 0.06) {
    const px = cam.x + (x - cam.x) * t, py = cam.y + (y - cam.y) * t;
    if (!ground.inside(px, py)) continue;
    if (cam.ground + (ground.at(px, py) - cam.ground) * EX > cam.z + (zz - cam.z) * t) return true;
  }
  return false;
}

// How far ahead each of `boxes` is at its nearest corner, into `out` (minx, miny, minz, maxx, maxy, maxz each, one after the other);
// Infinity for one out of sight: all of it beyond one edge of the screen, or behind the camera. Some thousands a picture, so not
// corner by corner: of all its corners the most a side of the picture has of it is what its middle has and what half its size adds
// (Akenine-Möller and others, "Real-Time Rendering", "Plane/Box Intersection"). The earth's curve lowers its top by its nearest
// corner and its foot by its furthest.
export function sights({ m, low, curve, near: least }, cam, boxes, out) {
  // How far within the left, the right, the lower and the upper edge a point is, and how far ahead.
  const row = (r, k) => [0, 4, 8, 12].map(c => m[c + 3] + k * m[c + r]), sides = [row(0, 1), row(0, -1), row(1, 1), row(1, -1), row(0, 0)];
  const [[la, lb, lc, ld], [ra, rb, rc, rd], [ba, bb, bc, bd], [ta, tb, tc, td], [wa, wb, wc, wd]] = sides;
  const [[la1, lb1, lc1], [ra1, rb1, rc1], [ba1, bb1, bc1], [ta1, tb1, tc1], [wa1, wb1, wc1]] = sides.map(s => s.map(Math.abs));
  for (let n = 0, o = 0; n < out.length; n++, o += 6) {
    const x = (boxes[o] + boxes[o + 3]) / 2 - cam.x, y = (boxes[o + 1] + boxes[o + 4]) / 2 - cam.y, hx = (boxes[o + 3] - boxes[o]) / 2, hy = (boxes[o + 4] - boxes[o + 1]) / 2;
    const ax = Math.abs(x), ay = Math.abs(y), nx = Math.max(0, ax - hx), ny = Math.max(0, ay - hy);
    const top = boxes[o + 5] * EX + low - (nx * nx + ny * ny) * curve, foot = boxes[o + 2] * EX + low - ((ax + hx) * (ax + hx) + (ay + hy) * (ay + hy)) * curve;
    const z = (top + foot) / 2, hz = (top - foot) / 2, w = wa * x + wb * y + wc * z + wd, hw = wa1 * hx + wb1 * hy + wc1 * hz;
    out[n] = w + hw < least || la * x + lb * y + lc * z + ld + la1 * hx + lb1 * hy + lc1 * hz < 0 || ra * x + rb * y + rc * z + rd + ra1 * hx + rb1 * hy + rc1 * hz < 0
      || ba * x + bb * y + bc * z + bd + ba1 * hx + bb1 * hy + bc1 * hz < 0 || ta * x + tb * y + tc * z + td + ta1 * hx + tb1 * hy + tc1 * hz < 0 ? Infinity : Math.max(0, w - hw);
  }
  return out;
}
export const sight = (view, cam, box) => sights(view, cam, box, [0])[0];
