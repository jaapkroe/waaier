// What the 3D world draws besides its own meshes: the rider on the bike, the
// trees with their leaves, and the maps the sun's shadows are made with.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { BARE, EX, KIND, MATERIALS, TREES } from '../web/js/engine/scenery.js';
import { FRONTS } from '../web/js/engine/things.js';
import { RIDERS } from '../web/js/engine/company.js';
import { COLOURS, DESIGNS, NAMED, outfit, seeded } from '../web/js/engine/kit.js';
import { FULL, LEVELS, THIN, between, camera, dragged, eyesAt, grades, half, inSight, lens, nearestFirst, onBike, turnedBy } from '../web/js/engine/seen.js';
import { lightOf } from '../web/js/engine/sky.js';
import { sights } from '../web/js/engine/world/camera.js';
import { DRESS, GLOSS, PARTS, RIDER_CORNER, riderModel } from '../web/js/view/body3d.js';
import { bound, human, ready } from '../web/js/view/human.js';
import { BONES, BONES_N, HAIRS, LOOKS, MODES, SKINS, cross, glance, lookFor, lookOf, lowOf, pose, riding, sub, swing } from '../web/js/view/rider3d.js';
import * as ground from '../web/js/view/shaders/ground.js';
import * as trees from '../web/js/view/shaders/trees.js';
import { Frame } from '../web/js/view/passes.js';
import { LAYERS, Shadows, closest } from '../web/js/view/shadows.js';
import { COMING, CORNER, model } from '../web/js/view/trees3d.js';

await ready(() => readFile(new URL('../web/riders/body.bin', import.meta.url)));
const bone = (m, k) => ({ x: m.slice(k * 16, k * 16 + 3), y: m.slice(k * 16 + 4, k * 16 + 7), z: m.slice(k * 16 + 8, k * 16 + 11), at: m.slice(k * 16 + 12, k * 16 + 15) });
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
// The corners of a rider's model as they stand, moved by their bones as the shader does (body3d.js's ATTRIBUTES): [x, y, z] each, with its part's name.
const stands = (bones, m, woman = false) => {
  const out = [], by = bound(bones, woman), at = BONES.map((_, k) => bone(by, k));
  for (let i = 0; i < m.length; i += RIDER_CORNER) {
    const p = [0, 0, 0];
    for (let j = 0; j < 4; j++) {
      const b = at[m[i + 8 + j]], w = m[i + 12 + j];
      if (w) for (let c = 0; c < 3; c++) p[c] += w * (b.x[c] * m[i] + b.y[c] * m[i + 1] + b.z[c] * m[i + 2] + b.at[c]);
    }
    out.push(Object.assign(p, { part: PARTS[m[i + 6]].name, bone: BONES[m[i + 8]] }));
  }
  return out;
};
const MODED = { relaxed: {}, racing: { racing: 1 }, sprinting: { racing: 1, sprinting: 1 }, climbing: { racing: 1, climbing: 1 } };

// From the bike one looks over one's own bars, which are at the foot of the picture, as they are in life: one lens for them and for
// the road, so the wheel stands on it, below the bars, and no higher in the picture sprinting than sitting up; the hands on the
// bars, the arms from under the picture, and nothing else of oneself in it. Whatever the shape of the picture, on its side or upright, the
// lens is no wider than draws a ball in its corner a third longer than it is wide, and the bars take a good part of its width. Leaning
// into a bend the bars stay in its middle, and it looks into the bend a little only. It looks up the road, as far as the hoods stay in it.
test('from the bike one sees one’s hands on the bars at the foot of the picture, and the road over them', () => {
  const place = { ride: (y, x) => ({ x, y, z: 0, dir: 0 }) };
  for (const [w, h] of [[1280, 720], [412, 650], [876, 324]]) for (const [name, mode] of Object.entries(MODED)) for (const roll of [0, mode.sprinting ? 0.1 : 0.3]) for (const a of [0.7, 2.3, 5]) {
    const who = { who: 'Anna', color: '#1f6feb', woman: true, ...mode }, low = lowOf(who), stance = { p: { x: 0, y: 100, z: 0 }, dir: 0, up: 0, roll };
    const cam = onBike(place, 100, 0, { ...stance, roll: roll + swing(a, who) / 2 }, low, null, 0, half({ w, h })), view = lens(cam, w, h, undefined, 0.1, 30), bones = pose(a, 0, who, lookFor(who), eyesAt(low));
    // Where a point of one of its bones is in the picture, the bike leaning.
    const at = (k, p = [0, 0, 0]) => {
      const b = bone(bones, BONES.indexOf(k)), [x, y, z] = [0, 1, 2].map(c => b.x[c] * p[0] + b.y[c] * p[1] + b.z[c] * p[2] + b.at[c]);
      return view.project(x * Math.cos(roll) + z * Math.sin(roll), 100 + y, (z * Math.cos(roll) - x * Math.sin(roll)) / EX);
    };
    const say = `${w} × ${h}, ${name}, leaning ${roll}, the cranks at ${a}`, inside = q => q && q[0] > 0 && q[0] < w && q[1] > 0 && q[1] < h;
    const [l, r, wheel] = [at('handL'), at('handR'), at('front', [0, 0, 0])];
    for (const q of [l, r]) assert.ok(q[0] > -0.02 * w && q[0] < 1.02 * w && q[1] > 0.55 * h, `${say}: a hand at ${q.map(Math.round)}`);
    const hoods = [-0.2, 0.2].map(x => at('bike', [x, 0.63, 0.96])[1]);
    assert.ok(Math.min(...hoods) > 0.5 * h && Math.min(...hoods) < 0.95 * h && (roll > 0 || Math.max(...hoods) < h), `${say}: the hoods at ${hoods.map(Math.round)}`);
    assert.ok(Math.hypot(1, Math.hypot(w, h) / 2 / view.F) < 1.34, `${say}: a fish eye, ${(w / 2 / view.F).toFixed(2)} aside`);
    assert.ok(r[0] - l[0] > 0.3 * w, `${say}: the bars ${Math.round(r[0] - l[0])} px wide`);
    assert.ok(Math.abs((l[0] + r[0]) / 2 - w / 2) < 0.16 * w, `${say}: the bars in the middle`);
    assert.ok(wheel[1] > (l[1] + r[1]) / 2, `${say}: the hub of the wheel under the bars, at ${Math.round(wheel[1])}`);
    for (const k of ['armL', 'armR', 'foreL', 'foreR']) assert.ok(!inside(at(k)), `${say}: ${k} begins in the picture`);
    const ahead = view.project(0, 120, 0);
    assert.ok(ahead[1] > 0.35 * h && ahead[1] < 0.65 * h, `the road ahead at ${ahead[1].toFixed(0)}`);
  }
  // Round a hairpin of 8 m: the way I look is no more than some 12° from the way the bike goes.
  const round = { ride: d => ({ x: 8 - 8 * Math.cos(d / 8), y: 8 * Math.sin(d / 8), z: 0, dir: d / 8 }) };
  let cam = null;
  for (let d = 0; d < 20; d += 0.2) {
    const p = round.ride(d);
    cam = onBike(round, d, 0, { p, dir: p.dir, up: 0, roll: 0.2 }, 0, cam, 0.05);
    assert.ok(Math.abs(Math.atan2(Math.sin(cam.yaw - p.dir), Math.cos(cam.yaw - p.dir))) < 0.21, `at ${d.toFixed(1)} m`);
  }
  // My own model for it: finer, and without the head, the body and the legs.
  const parts = new Set(), own = riderModel(true, 2);
  for (let i = 6; i < own.length; i += RIDER_CORNER) parts.add(PARTS[own[i]].name);
  assert.ok(['jersey', 'face', 'eye', 'helmet', 'hair', 'lens', 'thigh', 'shin', 'shoe'].every(k => !parts.has(k)) && ['hand', 'fore', 'sleeve', 'tape', 'frame'].every(k => parts.has(k)));
  assert.ok(own.length / RIDER_CORNER / 3 < 45000);
});

// From behind me onto my bike the camera glides: it begins and ends as the two views, and on its way, over a road that bends north past
// where it looked, it goes steadily nearer and never turns the long way round; my arms begin where they are.
test('from behind me the camera glides onto my bike', () => {
  const at = d => ({ x: 200 - 200 * Math.cos(d / 200), y: 200 * Math.sin(d / 200), z: 30 + d * 0.08, dir: d / 200 }), size = half({ w: 412, h: 650 });
  const place = Object.assign(at, { total: 1e4, loop: false, ride: (d, x) => { const p = at(d); return { ...p, x: p.x + Math.cos(p.dir) * x, y: p.y - Math.sin(p.dir) * x }; } });
  const p = place.ride(100, 0), a = { ...camera(place, 100, 0, null, 0, 0.3, 7, size), yaw: 3.1 }, b = { ...onBike(place, 100, 0, { p, dir: p.dir, up: 0.08, roll: 0 }, 0, null, 0, size), yaw: -3.1 };
  const off = c => Math.hypot(c.x - b.x, c.y - b.y), near = (c, e) => Object.keys(e).every(k => Math.abs(c[k] - e[k]) < 1e-9);
  assert.ok(near(between(a, b, 0), a) && near(between(a, b, 1), b));
  for (let k = 0.05, was = a; k < 1; k += 0.05) {
    const c = between(a, b, k);
    assert.ok(off(c) < off(was) && Math.abs(c.yaw) > 3.09 && Math.abs(c.yaw) <= Math.PI + 1e-9, `at ${k.toFixed(2)}: ${JSON.stringify(c)}`);
    was = c;
  }
  const bones = k => pose(1, 0, {}, undefined, k === null ? null : [...eyesAt(0), k]);
  assert.deepEqual(bones(0), bones(null));
  assert.deepEqual(bones(1), pose(1, 0, {}, undefined, eyesAt(0)));
});

// Dragged, the picture goes with the finger. The camera goes round me: I stay where I was in the picture, seen from any side; beside me
// it stands no further off than there is room, over the ground, and I am whole in it. From the bike the head turns, over the shoulder at most.
test('the camera goes round me as the picture is dragged', () => {
  const still = { turn: 0, tilt: 0 }, me = { x: 0.7, y: 100, z: 0, dir: 0 }, [w, h] = [900, 700];
  const cam = { x: 0.7, y: 93, ground: 0, z: 2.4, yaw: 0, pitch: -0.1, zoom: 1 }, room = { left: 6, right: 3 }, flat = () => 0;
  assert.equal(turnedBy(cam, still, me, room, flat), cam, 'not dragged, as it was');
  const right = dragged(still, 100, 0, w), up = dragged(still, 0, -100, w);
  assert.ok(right.turn < 0 && right.tilt === 0 && up.tilt > 0 && up.turn === 0);
  const far = [200, 1000, 0], was = lens(cam, w, h).project(...far), now = lens(turnedBy(cam, dragged(still, 10, 0, w), me, room, flat), w, h).project(...far);
  assert.ok(now[0] > was[0] + 5, 'what is far off goes with the finger');
  const at = (c, z) => lens(c, w, h, undefined, 0.1).project(me.x, me.y, z / EX), [x0, y0] = at(cam, 1);
  for (let turn = -3.1; turn < 3.15; turn += 0.2) for (const tilt of [-0.5, 0, 0.6, 1.1]) {
    const c = turnedBy(cam, { turn, tilt }, me, room, flat), [x, y] = at(c, 1), say = `turned ${turn.toFixed(1)}, ${tilt}`;
    assert.ok(Math.abs(x - x0) < 25, `${say}: I at ${x.toFixed(0)}, was ${x0.toFixed(0)}`);
    if (c.z > 0.71) assert.ok(Math.abs(y - y0) < 60, `${say}: I at ${y.toFixed(0)} high, was ${y0.toFixed(0)}`);
    assert.ok(c.x < me.x + room.right + 0.01 && c.x > me.x - room.left - 0.01 && c.z >= 0.7, `${say}: at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`);
    assert.ok([0, 1.7].every(z => { const q = at(c, z); return q[1] > -40 && q[1] < h + 40; }), `${say}: whole`);
  }
  const hill = turnedBy(cam, { turn: 1.5, tilt: 0 }, me, room, () => 5);
  assert.ok(hill.z > 5 * EX, 'over the ground');
  const over = dragged(still, -5000, 5000, w, true);
  assert.ok(over.turn < 2 && over.turn > 1.5 && over.tilt < 0 && over.tilt > -1);
  assert.equal(turnedBy(cam, over, null, room, flat).x, cam.x, 'from the bike it turns where it is');
});

// A rider, man or woman, coarse or fine, is as big as a person on a bike,
// whole at every turn of the cranks in each of its modes, and lower racing
// than relaxed; the wheels stand on the road. Each part hangs on
// its bones: the bike's on the bike, the clothes and the skin on the body,
// the shoes on the feet. Near by it is finer. The bike's frame, the helmet,
// the shoes and the clothes have no picture of what they are made of; the
// face is of skin. Every normal is whole, also where a skin closes in a point
// (the torso's bottom).
for (const woman of [false, true]) test(`a ${woman ? 'woman' : 'man'} fits a bike, relaxed, racing and sprinting`, () => {
  const where = k => (['bike', 'front', 'rear', 'cranks'].includes(BONES[k]) ? 'bike' : BONES[k] === 'head' ? 'head' : BONES[k].startsWith('foot') ? 'feet' : 'body');
  const coarse = riderModel(woman), fine = riderModel(woman, true), look = lookOf('Anna', '#1f6feb', { woman });
  for (const m of [coarse, fine]) {
    const parts = {};
    assert.equal(m.length % RIDER_CORNER, 0);
    for (let i = 0; i < m.length; i += RIDER_CORNER) {
      assert.ok(Math.abs(Math.hypot(m[i + 3], m[i + 4], m[i + 5]) - 1) < 1e-3, 'normals of 1');
      assert.ok(Number.isInteger(m[i + 6]) && m[i + 6] < PARTS.length && m[i + 7] >= 0 && m[i + 7] <= 1);
      const [bones, weights] = [m.subarray(i + 8, i + 12), m.subarray(i + 12, i + 16)];
      assert.ok(bones.every(k => Number.isInteger(k) && k < BONES_N) && weights.every(w => w >= 0) && Math.abs(weights.reduce((t, w) => t + w, 0) - 1) < 1e-3, 'it follows its bones, whole');
      (parts[where(m[i + 8])] ||= new Set()).add(PARTS[m[i + 6]].name);
    }
    assert.deepEqual(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, [...v].sort().join(' ')])), {
      bike: 'bottle chain dark disc frame steel tape tyre wall', head: `${m === fine ? 'eye ' : ''}face hair helmet jersey lens`,
      body: 'fore hand jersey shin sleeve thigh', feet: 'shoe' });
  }
  assert.ok(fine.length > coarse.length * 2.5, 'finer near by');
  const made = Object.fromEntries(PARTS.map(p => [p.name, p.kit || 'paint']));
  assert.ok(['frame', 'helmet', 'shoe', 'jersey', 'sleeve', 'thigh', 'shin', 'hand'].every(k => made[k] === 'paint') && made.face === 'skin');
  const high = how => Math.max(...stands(pose(0, 3, how, look), coarse, woman).map(p => p[2]));
  for (const how of Object.values(MODED)) for (let a = 0; a < 6.3; a += 0.7) {
    const bones = pose(a, a * 5, how, look), all = stands(bones, coarse, woman);
    assert.ok(bones.every(Number.isFinite));
    for (let k = 0; k < BONES_N; k++) {
      const b = bone(bones, k);
      for (const [p, q] of [[b.x, b.y], [b.y, b.z], [b.z, b.x]]) assert.ok(Math.abs(dot(p, q)) < 1e-3, 'bones are square');
      for (const p of [b.x, b.y, b.z]) assert.ok(Math.abs(dot(p, p) - 1) < 1e-3, 'and keep their size');
    }
    assert.ok(Math.abs(Math.min(...all.map(p => p[2]))) < 0.02, 'on the road');
    assert.ok(Math.max(...all.map(p => Math.abs(p[0]))) < 0.4 && Math.max(...all.map(p => Math.abs(p[1]))) < 1.05);
  }
  assert.ok(high(MODED.relaxed) > 1.5 && high(MODED.relaxed) < 1.8 && high(MODED.racing) < high(MODED.relaxed) - 0.1);
});

// A helmet sits close on the head: no skin comes through it, and it stands off no further than its foam is thick, some 3 cm, a little more
// behind, where the head is round; and it leaves the eyes free.
test('a helmet fits the head', () => {
  for (const woman of [false, true]) for (const level of [0, 1]) {
    const m = riderModel(woman, level), of = { face: [], helmet: [] };
    for (let i = 0; i < m.length; i += RIDER_CORNER) if (BONES[m[i + 8]] === 'head') of[PARTS[m[i + 6]].name]?.push([m[i + 16], m[i + 17], m[i + 18]]);
    const reach = (list, k, side) => Math.max(...list.map(p => p[k] * side)), skull = of.face.filter(p => p[2] > 0.125);
    for (const [k, side, name, most] of [[0, 1, 'side', 0.03], [1, 1, 'front', 0.03], [1, -1, 'back', 0.05], [2, 1, 'top', 0.03]]) {
      const off = reach(of.helmet, k, side) - reach(skull, k, side);
      assert.ok(off > 0.004 && off < most, `${woman ? 'woman' : 'man'} ${level}, ${name}: ${(off * 1000).toFixed(0)} mm off the head`);
    }
    assert.ok(Math.min(...of.helmet.filter(p => p[1] > 0.05).map(p => p[2])) > 0.1, 'over the eyes');
  }
});

// Between how it is bound and how it rides a corner goes with its bones: bound as it is, it stays where it is, and a bone that is
// moved takes what is on it along, no more and no less.
test('a body lies as it is bound, and goes where its bones do', () => {
  for (const woman of [false, true]) {
    const { bind } = human()[woman ? 'woman' : 'man'], still = bound(bind, woman);
    for (let k = BONES.indexOf('torso'); k < BONES_N; k++) for (let i = 0; i < 16; i++) assert.ok(Math.abs(still[k * 16 + i] - (i % 5 ? 0 : 1)) < 1e-3, BONES[k]);
    const moved = Float32Array.from(bind);
    moved[BONES.indexOf('head') * 16 + 13] += 0.1;
    assert.ok(Math.abs(bound(moved, woman)[BONES.indexOf('head') * 16 + 13] - 0.1) < 1e-3);
  }
});

// All of a rider and its bike faces outward, so its light falls right on it, and it is made of
// no more triangles than a group of them near by, or a bunch far off, has room for.
test('a rider is whole from every side, of so many triangles', () => {
  for (const woman of [false, true]) for (const fine of [false, true]) {
    const m = riderModel(woman, fine), volume = {}, body = new Set(human().parts), of = [0, 0];
    for (let i = 0; i < m.length; i += 3 * RIDER_CORNER) {
      const [a, b, c] = [0, 1, 2].map(j => m.subarray(i + j * RIDER_CORNER, i + j * RIDER_CORNER + 3)), part = PARTS[m[i + 6]].name, k = `${BONES[m[i + 8]]} ${part}`;
      // The body is one skin, open where a shoe begins: there each triangle faces as its corners do, but for some small ones between the fingers.
      if (body.has(part)) {
        const flat = cross(sub(b, a), sub(c, a)), n = [0, 1, 2].map(x => m[i + 3 + x] + m[i + RIDER_CORNER + 3 + x] + m[i + 2 * RIDER_CORNER + 3 + x]);
        of[dot(flat, n) > 0 ? 0 : 1] += Math.hypot(...flat) / 2;
        continue;
      }
      volume[k] = (volume[k] || 0) + a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    for (const [k, v] of Object.entries(volume)) assert.ok(v > 0, `${k} is inside out`);
    assert.ok(of[0] > 1 && of[0] < 2 && of[1] < 0.01 * of[0], `of ${of[0]} m2 of body ${of[1]} inside out`);
    const n = m.length / RIDER_CORNER / 3;
    assert.ok(n <= (fine ? 19500 : 5800), `${n} triangles`);
  }
});

// Relaxed, the back leans some 45° ahead and the hands are on the hoods;
// racing, it is low, some 25° from flat, and the hands are in the drops,
// the elbows bent; sprinting as low, the hips up out of the saddle and
// ahead. In each the hands hold the bars, and no rider's arms are
// stretched at any turn of the cranks; from the hoods to the drops the
// hands go round the front of the bars, not through their tops.
test('a rider rides relaxed, racing and sprinting', () => {
  const m = riderModel(), look = lookOf('Bram', '#d9372c');
  const of = how => {
    const bones = pose(1, 0, how, look), all = stands(bones, m), t = bone(bones, BONES.indexOf('torso'));
    const hands = all.filter(p => p.part === 'hand'), bars = all.filter(p => p.part === 'tape');
    const holds = Math.min(...hands.map(h => Math.min(...bars.map(b => Math.hypot(h[0] - b[0], h[1] - b[1], h[2] - b[2])))));
    const arm = bone(bones, BONES.indexOf('armR')), fore = bone(bones, BONES.indexOf('foreR'));
    return { back: Math.atan2(t.z[1], t.z[2]), hand: Math.min(...hands.map(p => p[2])), holds, elbow: Math.acos(dot(arm.z, fore.z)), hip: t.at[2], ahead: t.at[1] };
  };
  const [relaxed, racing, sprinting] = [MODED.relaxed, MODED.racing, MODED.sprinting].map(of);
  assert.ok(relaxed.back > 0.7 && relaxed.back < 0.9, `relaxed ${relaxed.back}`);
  assert.ok(racing.back > 1.05 && racing.back < 1.2, `racing ${racing.back}`);
  assert.ok(Math.abs(sprinting.back - racing.back) < 0.05 && sprinting.hip > relaxed.hip + 0.05 && sprinting.ahead > relaxed.ahead + 0.1);
  assert.ok(racing.hand < relaxed.hand - 0.12, 'in the drops');
  for (const r of [relaxed, racing, sprinting]) assert.ok(r.holds < 0.02 && r.elbow > 0.15, 'on the bars, the arms bent');
  assert.ok(racing.elbow > relaxed.elbow + 0.3, 'more bent racing');
  const [arm, fore] = ['armR', 'foreR'].map(k => BONES.indexOf(k));
  for (let i = 0; i < 200; i++) {
    const them = lookOf(`rider ${i}`, '#1e9e6a', { woman: i % 2 === 0 });
    for (const how of Object.values(MODED)) for (let a = 0; a < 6.3; a += 0.4) {
      const bones = pose(a, 0, how, them);
      assert.ok(Math.acos(Math.min(1, dot(bone(bones, arm).z, bone(bones, fore).z))) > 0.15, `rider ${i}'s arms bent`);
    }
  }
  for (let low = 0; low <= 1; low += 0.125) {
    const all = stands(pose(1, 0, { racing: low }, look), m), hands = all.filter(p => p.part === 'hand');
    const tops = all.filter(p => p.part === 'dark' && p.bone === 'bike' && p[2] > 0.88 && p[2] < 0.94 && p[1] < 0.52 && Math.abs(p[0]) > 0.03);
    const gap = Math.min(...hands.map(h => Math.min(...tops.map(b => Math.hypot(h[0] - b[0], h[1] - b[1], h[2] - b[2])))));
    assert.ok(gap > 0.025, `clear of the tops at ${low}: ${gap}`);
  }
});

// How a rider rides comes from its effort: relaxed below 80% of FTP,
// racing from there and till below 65%, coming on and going off in about
// a second; sprinting from 150% while pedalling, till below 130%, in a fifth.
test('a rider is relaxed, racing or sprinting by its effort', () => {
  const ride = (o, e, s, cadence = 90) => { for (let t = 0; t < s; t += 0.05) riding(o, e, cadence, 0.05); return o; };
  const o = ride({}, 0.6, 3);
  assert.ok(o.racing < 0.01 && o.sprinting < 0.01, 'relaxed');
  assert.ok(ride(o, 0.85, 0.5).racing > 0.5 && o.racing < 0.8 && ride(o, 0.85, 2).racing > 0.97, 'racing, in a second');
  assert.ok(ride(o, 0.7, 3).racing > 0.97, 'still racing at 70%');
  assert.ok(ride(o, 0.6, 3).racing < 0.01, 'relaxed again below 65%');
  assert.ok(ride(o, 1.6, 3, 0).sprinting < 0.01, 'no sprint without pedalling');
  assert.ok(ride(o, 1.6, 0.4).sprinting > 0.8 && o.racing > 0.5, 'a sprint in a fifth of a second, low');
  assert.ok(ride(o, 1.35, 2).sprinting > 0.97 && ride(o, 1.2, 1).sprinting < 0.01, 'seated below 130%');
  // Who pushes hard at a low cadence stands on the pedals, till it is over 72 or the effort is gone; who spins stays in the saddle.
  assert.ok(ride(o, 0.85, 2, 60).climbing > 0.97 && ride(o, 0.85, 2, 70).climbing > 0.97, 'standing');
  assert.ok(ride(o, 0.85, 3, 80).climbing < 0.01 && ride(o, 0.5, 2, 60).climbing < 0.01, 'and in the saddle again');
  assert.deepEqual(Object.keys(MODES), ['racing', 'sprinting', 'climbing']);
});

// Riders are no dolls: along a road each looks about now and then, for a while and smoothly, never so far that the neck would break,
// most of the time ahead, and not all at the same spot; and the back gives with each stroke.
test('a rider looks about now and then, and moves with each stroke', () => {
  let about = 0, most = 0, leap = 0;
  const turned = [];
  for (let m = 0; m < 4000; m += 0.5) {
    const g = [3, 480].map(c => glance(m, c));
    if (Math.abs(g[0].yaw) > 0.15 || g[0].down > 0.5) about++;
    most = Math.max(most, Math.abs(g[0].yaw));
    leap = Math.max(leap, Math.abs(g[0].yaw - glance(m + 0.5, 3).yaw));
    if (Math.abs(g[0].yaw) > 0.2) turned.push(Math.abs(g[1].yaw) > 0.2);
  }
  assert.ok(about / 8000 > 0.1 && about / 8000 < 0.45, `${about / 80}% of the way`);
  assert.ok(most > 0.5 && most < 0.8 && leap < 0.2, `${most}, ${leap}`);
  assert.ok(turned.filter(Boolean).length < turned.length / 2, 'not all at once');
  const torso = a => bone(pose(a, 0, { racing: 1 }), BONES.indexOf('torso')).x;
  assert.ok(Math.hypot(...sub(torso(1), torso(1 + Math.PI))) > 0.05);
});

// Riders look alike only by chance: each by its name the same each time,
// in its own colour, with a second colour that is not near it, and among
// them all the designs a name gives, skins, hair, both with and without glasses and gloves,
// shorts, socks and sleeves of different lengths, and ways of riding of
// their own; all of one build, as their weight is not known.
test('riders look as they are, each its own', () => {
  const names = Array.from({ length: 60 }, (_, i) => `rider ${i}`), color = '#1e9e6a';
  const all = names.map(n => lookOf(n, color, { woman: n.length % 2 === 0 }));
  assert.deepEqual(lookOf('rider 3', color), lookOf('rider 3', color));
  const slot = (l, k) => Array.from(l.paint.slice(LOOKS.indexOf(k) * 3, LOOKS.indexOf(k) * 3 + 3), v => Math.round(v * 255));
  for (const l of all) {
    assert.deepEqual(slot(l, 'jersey'), [0x1e, 0x9e, 0x6a]);
    assert.ok(slot(l, 'accent').reduce((s, v, i) => s + Math.abs(v - slot(l, 'jersey')[i]), 0) > 0.45 * 255, 'a second colour of its own');
    assert.ok(l.paint.length === LOOKS.length * 3 && l.paint.every(v => v >= 0 && v <= 1));
    assert.ok(l.cut.slice(0, 3).every(c => c >= 0.55 && c <= 0.85) && [0.95, 2].includes(l.cut[3]));
    assert.ok(l.heavy === 0 && l.nod > 0 && l.elbows > 0);
  }
  const kinds = f => new Set(all.map(f)).size;
  assert.equal(kinds(l => l.design), NAMED);
  assert.ok(kinds(l => slot(l, 'skin').join()) >= 5 && kinds(l => slot(l, 'hair').join()) >= 5 && kinds(l => slot(l, 'helmet').join()) >= 4);
  assert.ok(kinds(l => l.glasses) === 2 && kinds(l => l.cut[3]) === 2);
  for (const k of ['cut0', 'cut1', 'cut2', 'nod', 'elbows', 'hunch']) {
    assert.ok(kinds(l => Math.round((k.startsWith('cut') ? l.cut[k[3]] : l[k]) * 50)) >= 4, `${k} of its own`);
  }
});

// A rider's clothes go together as real ones do, in every bright jersey:
// besides the jersey at most one thing in its colour, never the shorts (with
// the jersey, one bulge over the saddle from behind); no second colour that
// looks like skin (a peach helmet reads as a bald head); and on a dark skin
// dark or grey hair.
test('riders wear what goes together', () => {
  const slot = (l, k) => Array.from(l.paint.slice(LOOKS.indexOf(k) * 3, LOOKS.indexOf(k) * 3 + 3), v => Math.round(v * 255));
  const apart = (a, b) => a.reduce((s, v, j) => s + Math.abs(v - b[j]), 0), rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const all = COLOURS.slice(0, 8).flatMap(color => Array.from({ length: 300 }, (_, i) => ({ color, l: lookOf(`rider ${i}`, color, { woman: i % 2 === 0 }) })));
  const skins = [...new Set(all.map(({ l }) => slot(l, 'skin').join()))].map(k => k.split(',').map(Number)).sort((a, b) => apart(b, [0, 0, 0]) - apart(a, [0, 0, 0]));
  assert.equal(skins.length, 7);
  const darkest = skins.slice(-3).map(k => k.join());
  for (const { color, l } of all) {
    assert.ok(['frame', 'shorts', 'socks', 'shoes', 'helmet', 'gloves'].filter(k => apart(slot(l, k), rgb(color)) < 3).length <= 1, `${color}: one thing in its colour`);
    assert.ok(apart(slot(l, 'shorts'), rgb(color)) > 60, `${color}: shorts of another colour`);
    assert.ok(skins.every(k => apart(k, slot(l, 'accent')) > 0.35 * 255), `${color}: an accent not of skin`);
    const hair = slot(l, 'hair');
    if (darkest.includes(slot(l, 'skin').join())) assert.ok(apart(hair, [0, 0, 0]) < 200 || Math.max(...hair) - Math.min(...hair) < 8, 'dark or grey hair to a dark skin');
  }
});

// A rider's weight, where known, makes it thicker or thinner than its build,
// and changes nothing else of how it looks: a woman's against her own build.
// The body is thicker where a person is: the belly most, the hands hardly.
test('a heavier rider is built a little thicker', () => {
  const [light, mid, heavy] = [60, 75, 90].map(kg => lookOf('Bram', '#d9372c', { kg }));
  assert.ok(light.heavy < -0.3 && mid.heavy === 0 && heavy.heavy > 0.3);
  assert.equal(lookOf('Eva', '#d9372c', { woman: true, kg: 62 }).heavy, 0);
  assert.deepEqual({ ...light, heavy: 0 }, { ...heavy, heavy: 0 });
  assert.deepEqual(lookOf('Bram', '#d9372c'), mid);
  assert.ok(lookOf('Bram', '#d9372c', { kg: 300 }).heavy === 1 && lookOf('Bram', '#d9372c', { kg: 30 }).heavy === -0.8);
  for (const woman of [false, true]) {
    const m = riderModel(woman, true), most = {};
    for (let i = 0; i < m.length; i += RIDER_CORNER) { const k = PARTS[m[i + 6]].name; most[k] = Math.max(most[k] || 0, Math.hypot(m[i + 22], m[i + 23], m[i + 24])); }
    assert.ok(most.jersey > 0.02 && most.jersey < 0.045 && most.hand < 0.01 && most.frame === 0 && most.helmet === 0, JSON.stringify(most));
  }
});

// A rider's own skin and hair, chosen (1 to 7 and 1 to 8, from light and
// from black), are the ones drawn, whatever the name would give, and change
// nothing else of how it looks, nor a skin the hair; out of range, or 0, the
// name's. The known riders of the company look as they are.
test('a rider looks as chosen', () => {
  const slot = (l, k) => Array.from(l.paint.slice(LOOKS.indexOf(k) * 3, LOOKS.indexOf(k) * 3 + 3), v => Math.round(v * 255));
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  for (let i = 0; i < 40; i++) {
    const own = { skin: 1 + (i % 7), hair: 1 + (i % 8) }, named = lookOf(`rider ${i}`, '#7a4fd0'), chosen = lookOf(`rider ${i}`, '#7a4fd0', own);
    assert.deepEqual([chosen.skin, chosen.hair], [own.skin, own.hair]);
    assert.deepEqual([slot(chosen, 'skin'), slot(chosen, 'hair')], [rgb(SKINS[own.skin - 1]), rgb(HAIRS[own.hair - 1])]);
    const rest = l => ({ ...l, skin: 0, hair: 0, wear: { ...l.wear, skin: '', hair: '' }, paint: LOOKS.filter(k => !['skin', 'hair'].includes(k)).map(k => slot(l, k).join()) });
    assert.deepEqual(rest(chosen), rest(named), 'the rest as by the name');
    assert.deepEqual(lookOf(`rider ${i}`, '#7a4fd0', { skin: 9, hair: -1 }), named);
    assert.equal(lookOf(`rider ${i}`, '#7a4fd0', { skin: own.skin }).hair, named.hair, 'a skin chosen keeps the hair of the name');
  }
  for (const [name, own] of Object.entries(RIDERS)) {
    const l = lookOf(name, '#1f6feb', own);
    assert.deepEqual([l.woman, l.skin, l.hair], [own.woman, own.skin, own.hair], name);
  }
});

// A kit chosen (engine/kit.js) is the one worn, by the numbers for the shader
// and by the colours for the flat pictures alike, whatever the name would
// give, and changes nothing else; what is not chosen stays as the name has
// it, but for what it had in the second colour; and a number that is not
// there is none. Kept by who it is: a kit changed is another look.
test('a rider wears the kit it chose', () => {
  const slot = (l, k) => '#' + Array.from(l.paint.slice(LOOKS.indexOf(k) * 3, LOOKS.indexOf(k) * 3 + 3), v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  const r = seeded('kits'), WORN = { second: 'accent', shorts: 'shorts', helmet: 'helmet', socks: 'socks', bike: 'frame' };
  for (let i = 0; i < 60; i++) {
    const color = COLOURS[i % COLOURS.length], kit = outfit(i % COLOURS.length, r), named = lookOf(`rider ${i}`, color), l = lookOf(`rider ${i}`, color, { kit });
    assert.equal(DESIGNS[l.design], DESIGNS[kit.design - 1]);
    for (const [k, part] of Object.entries(WORN)) assert.deepEqual([slot(l, part), l.wear[part]], [COLOURS[kit[k] - 1], COLOURS[kit[k] - 1]], k);
    assert.ok(kit.high === 1 ? l.cut[1] > 0.8 : l.cut[1] < 0.5, 'its socks short or long');
    for (const k of ['woman', 'skin', 'hair', 'glasses', 'heavy', 'nod', 'elbows', 'hunch']) assert.equal(l[k], named[k], k);
    for (const k of ['jersey', 'skin', 'hair', 'lens', 'tyre']) assert.equal(slot(l, k), slot(named, k), k);
    assert.deepEqual([l.cut[0], l.cut[2], l.cut[3]], [named.cut[0], named.cut[2], named.cut[3]]);
    const helmet = lookOf(`rider ${i}`, color, { kit: { helmet: 4 } });
    assert.deepEqual({ ...helmet.wear, helmet: '' }, { ...named.wear, helmet: '' }, 'a helmet alone');
    assert.deepEqual(lookOf(`rider ${i}`, color, { kit: { design: 99, second: -1, bike: 'x' } }), named);
  }
  const me = { who: 'Eva', color: COLOURS[2], kit: { design: 12 } };
  assert.ok(lookFor(me) === lookFor({ ...me, kit: { design: 12 } }) && lookFor(me) !== lookFor({ ...me, kit: { design: 11 } }) && lookFor({ ...me, kit: { design: 11 } }).design === 10);
  // With a seed of its own the name changes nothing, and another seed is another rider.
  const drawn = (who, seed) => lookOf(who, COLOURS[2], { kit: { seed } });
  assert.deepEqual(drawn('?', 1234), drawn('Eva', 1234));
  assert.notDeepEqual(drawn('Eva', 1234), drawn('Eva', 1235));
  assert.deepEqual(drawn('Eva', 0), lookOf('Eva', COLOURS[2]), 'none: by the name');
  // The shader knows every design by name.
  for (const [i, k] of DESIGNS.entries()) assert.ok(DRESS.includes(`const int D_${k.toUpperCase()} = ${i};`) && (k === 'plain' || DRESS.includes(`d == D_${k.toUpperCase()}`)), k);
});

// Who chose nothing looks as their name had it before riders could choose:
// a friend's rider does not change with a new version.
test('a rider keeps the look of its name', () => {
  const slot = (l, k) => '#' + Array.from(l.paint.slice(LOOKS.indexOf(k) * 3, LOOKS.indexOf(k) * 3 + 3), v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  const seen = name => { const l = lookOf(name, '#d9372c'); return [l.design, l.glasses, ...['frame', 'shorts', 'skin', 'helmet', 'hair'].map(k => slot(l, k))]; };
  assert.deepEqual(seen('Bram'), [3, true, '#d9372c', '#2b2f34', '#b97c53', '#f4f4f2', '#9a9a96']);
  assert.deepEqual(seen('Eva'), [6, true, '#f4f4f2', '#1d2a44', '#4e2d1c', '#f4f4f2', '#9a9a96']);
});

// Every kind of tree is some 1 m tall, its crown begins and ends where the
// build believes it does (KIND's low and wide, by which none hangs in the
// road), and the high detail has as many triangles or more.
// What is dark within a crown does not stick out of its top, a black hat in the sun.
test('a tree is as tall and as wide, and hangs as low as the build believes', () => {
  for (const kind of TREES) for (const bare of BARE.includes(kind) ? [false, true] : [false]) {
    const [m, high] = [1, 2].map(detail => {
      const m = model(kind, 0, detail, bare), of = { n: m.length / CORNER / 3, top: 0, low: 9, wide: 0, lit: 0, dark: 0 };
      assert.ok(m.every(Number.isFinite), kind);
      for (let i = 0; i < m.length; i += CORNER) {
        assert.ok(Math.abs(Math.hypot(m[i + 4], m[i + 5], m[i + 6]) - 1) < 1e-3, `${kind}: the way it faces`);
        of.top = Math.max(of.top, m[i + 2]);
        if (m[i + 3] >= 1) continue;
        const r = Math.hypot(m[i], m[i + 1]);
        of.wide = Math.max(of.wide, r);
        if (r > 0.08) of.low = Math.min(of.low, m[i + 2]);
        const k = m[i + 7] > 0.62 ? 'lit' : 'dark';
        of[k] = Math.max(of[k], m[i + 2]);
      }
      return of;
    });
    const { low, wide } = KIND[kind];
    assert.ok(high.n >= m.n, `${kind}: as full at the high detail, or fuller`);
    assert.ok(m.n < 1300, `${kind}: ${m.n} triangles`);
    for (const x of [m, high]) assert.ok(x.dark < x.lit, `${kind}: what is dark within it stands out of its top, ${x.dark.toFixed(3)} and ${x.lit.toFixed(3)}`);
    assert.ok(m.top > 0.86 && m.top < 1.19, `${kind}: ${m.top.toFixed(2)} high`);
    assert.ok(m.low > low - 0.14, `${kind}: leaves ${m.low.toFixed(2)} up, not ${low}`);
    assert.ok(m.wide < wide * 1.1 + 0.01 && m.wide > wide * 0.9, `${kind}: ${m.wide.toFixed(2)} wide, not ${wide}`);
    assert.deepEqual(model(kind, 0, 1, bare), model(kind, 0, 1, bare), 'the same each time');
  }
});

// A tree gains its leaves one by one as you come: further off it is the same
// tree with the last of them left out, never another one. So each of THIN's
// models has every card and bough that shows where it is drawn, those of the
// one before it, and the fewer triangles the further off. And they come spread
// over the way, so that no stretch of it brings many at once.
test('a tree further off is the same tree with fewer leaves', () => {
  const NEW = 1 - COMING;
  for (const kind of TREES) for (const bare of BARE.includes(kind) ? [false, true] : [false]) {
    const parts = level => {
      const m = model(kind, level, 1, bare), cards = new Map(), wood = new Set();
      for (let i = 0; i < m.length; i += 6 * CORNER) {
        const of = Array.from({ length: 6 }, (_, k) => m.subarray(i + k * CORNER, i + (k + 1) * CORNER)), leaf = of[0][3] < 1, rank = c => (leaf ? c[3] : c[19]);
        // All six corners of a card go together: one that went alone would draw it right across the picture.
        assert.ok(of.every(c => rank(c) === rank(of[0])), `${kind} ${level}: a card in parts`);
        if (leaf) cards.set(of.map(c => [...c].join()).join(), rank(of[0]));
        else wood.add(rank(of[0]));
      }
      return { n: m.length / CORNER / 3, cards, wood };
    };
    const all = [...THIN.keys()].map(parts), when = [...all[0].cards.values()].sort((a, b) => a - b);
    for (const [level, much] of THIN.entries()) {
      const { n, cards } = all[level], shown = [...all[0].cards].filter(([, rank]) => rank * NEW < much);
      assert.ok(shown.every(([card]) => cards.has(card)), `${kind} ${level}: a card that shows there is not in its model`);
      assert.ok([...cards.keys()].every(card => all[0].cards.has(card)), `${kind} ${level}: a card of its own`);
      if (level) assert.ok(n <= all[level - 1].n, `${kind} ${level}: ${n} triangles, ${all[level - 1].n} nearer by`);
    }
    assert.ok(all.at(-1).n <= all[0].n * 0.7 && all.at(-1).n <= 420, `${kind}: ${all.at(-1).n} triangles furthest off, ${all[0].n} near by`);
    assert.ok(when[0] >= 0 && when.every((v, i) => Math.abs(v / Math.max(0.45, when.at(-1)) - (i + 0.5) / when.length) < 0.2), `${kind}: ${when.map(v => v.toFixed(2))}`);
    for (const { wood } of all) assert.ok(kind !== 'vine' && [kind, KIND[kind].like].includes('bush') || wood.has(0), `${kind}: its trunk is always there`);
  }
  // Each reach begins where the one before it ends, and there as much shows as the next has at most.
  for (const L of LEVELS) for (const [i, [from, to]] of grades(L).entries()) {
    assert.ok(to >= from && from === (i ? grades(L)[i - 1][1] : 0));
    if (i && from < L.mid) assert.ok(Math.abs((FULL * L.near) / from - THIN[i]) < 1e-9);
  }
});

// A spruce ends in a point, near by and far off: its topmost card is always there and slender, and the boughs just under it are short.
test('a spruce, a fir and a larch have a pointed top', () => {
  for (const kind of ['fir', 'spruce', 'larch', 'cedar']) for (const level of THIN.keys()) {
    const m = model(kind, level, 1), cards = [];
    for (let i = 0; i < m.length; i += 6 * CORNER) if (m[i + 3] < 1) {
      const [x, y, z] = m.subarray(i + 12, i + 15), long = Math.hypot(...m.subarray(i + 16, i + 19));
      cards.push({ rank: m[i + 3], z, top: z + Math.abs(m[i + 18]), out: Math.hypot(x, y) + Math.hypot(m[i + 16], m[i + 17]), wide: Math.abs(m[i + 19]), long });
    }
    const top = cards.reduce((a, c) => (c.top > a.top ? c : a)), low = Math.min(...cards.map(c => c.z)), near = cards.filter(c => c.z > top.top - 0.1 * (top.top - low));
    assert.ok(top.rank === 0 && top.wide < 0.35 * top.long, `${kind} ${level}: ${JSON.stringify(top)}`);
    assert.ok(Math.max(...near.map(c => c.out)) < 0.4 * Math.max(...cards.map(c => c.out)), `${kind} ${level}: its top is blunt`);
  }
});

// A trunk stands on roots, not like a pipe: at the ground it is wider than higher up, not as far every way. And each leaf's card says
// how fine its picture lies on it, in the tenths of its layer, from which the layer still comes whole.
test('a tree stands on its roots, and its leaves are as fine as their kind has them', () => {
  for (const [kind, fine] of [['broad', 2], ['oak', 2], ['birch', 2], ['fir', 1], ['bush', 2]]) {
    const m = model(kind, 0, 1), near = [], up = [];
    for (let i = 0; i < m.length; i += CORNER) {
      if (m[i + 3] < 1) { assert.equal(Math.round((m[i + 10] % 1) * 10), fine, kind); assert.ok(Math.max(m[i + 8], m[i + 9]) <= fine); continue; }
      const r = Math.hypot(m[i], m[i + 1]);
      if (m[i + 2] < 0) near.push(r); else if (m[i + 2] > 0.035 && m[i + 2] < 0.1) up.push(r);
    }
    if (kind === 'bush') continue;
    assert.ok(Math.max(...near) > 1.5 * Math.max(...up), `${kind}: ${Math.max(...near).toFixed(3)} at its foot, ${Math.max(...up).toFixed(3)} above it`);
    assert.ok(Math.min(...near) < 0.75 * Math.max(...near), `${kind}: roots, not a cone`);
  }
});

// What lies behind each other for the sun is at one spot of its map, the
// nearer to the sun the less deep; and what stands still is drawn again only
// when the camera has come some way or the sun has gone round, a part each picture and shown when all of it is there,
// so that no picture waits for it; the riders every time.
test('cloth does not shine', () => {
  for (const k of ['jersey', 'accent', 'shorts', 'socks', 'gloves']) assert.equal(GLOSS[k], 0, k);
});

// Once for each corner is enough, and leaves the pixels, of which there are millions, fewer lists to read in.
test('the shader of a pixel looks up no layer in a list: that of a corner does', () => {
  const texts = [ground, trees].flatMap(m => Object.entries(m)).filter(([k, v]) => typeof v === 'string' && /_(FS|VS)$/.test(k));
  assert.ok(texts.length > 8, texts.map(([k]) => k).join());
  for (const [k, text] of texts) {
    if (k.endsWith('_FS')) assert.doesNotMatch(text, /uMatAt|uFrontAt|uSheetAt/, k);
  }
  assert.match(ground.MESH_VS, /vAt = vec4\(layerOf/);
  assert.match(trees.TREE_VS, /vOf = sheet\(/);
  // And its lists are few: three of the materials, two of the fronts, and the waves.
  // The lawn's map is the ground's own shader, but as far as its light.
  assert.match(ground.LAWN_MAP_FS, /oWay = [^;]+;\n {2}return;/);
  assert.doesNotMatch(ground.GROUND_FS, /oWay|LAWN/);
  assert.ok(ground.GROUND_FS.match(/^const (highp )?\w+ \w+\[\d+\] =/gm).length <= 6);
});

test('the sun’s maps', () => {
  const gl = new Proxy({}, { get: (t, k) => (k === k.toUpperCase() ? 1 : () => ({})) });
  const sun = lightOf({ season: 'autumn', time: 'evening', weather: 'clear', lat: 52 }).sun;
  const s = new Shadows(gl), drawn = [];
  s.aim(sun);
  const cam = (x, y) => ({ x, y, z: 102.4, ground: 100, yaw: 0.7, pitch: 0 });
  const go = (x, y, key = 'a', late = false) => { drawn.length = 0; s.frame(cam(x, y), key, (k, v, at, part) => drawn.push(k + 'abcdefghij'[part]), late); return drawn.join(); };
  const of = k => Array.from({ length: LAYERS[k].parts || 1 }, (_, i) => k + 'abcdefghij'[i]), all = LAYERS.flatMap((_, k) => of(k)).join();
  assert.equal(go(0, 0), all);
  assert.equal(go(1, 1), '0a');
  // Another key (a piece of the world comes): layer by layer, a part each time, and only when it is all there does it show.
  const was = s.layers.map(l => l.slot);
  for (const k of [1, 2]) for (const part of of(k)) { assert.equal(s.layers[k].slot, was[k]); assert.equal(go(1, 1, 'b'), `0a,${part}`); }
  assert.ok(s.layers[1].slot !== was[1] && s.layers[2].slot !== was[2] && new Set([...s.layers.map(l => l.slot), s.spare]).size === LAYERS.length + 1, 'each a map of its own');
  assert.equal(go(1, 1, 'b'), '0a');
  // Further on: the near one again; far off, at once.
  assert.equal(go(7, 7, 'b'), '0a,1a');
  assert.equal(go(7, 7, 'b'), '0a,1b');
  assert.equal(go(60, 60, 'b'), ['0a', ...of(1), '2a'].join());
  for (const part of of(2).slice(1)) assert.equal(go(60, 60, 'b'), `0a,${part}`);
  s.aim(sun.map((v, i) => v + (i ? 0 : 0.001)));
  assert.equal(go(60, 60, 'b'), '0a');
  // At 20 m/s, 30 pictures a second, neither layer waits so long for the other that it is drawn at once.
  drawn.length = 0;
  for (let y = 60; y < 460; y += 20 / 30) s.frame(cam(60, y), 'b', (k, v, at, part) => drawn.push(k ? `${k}` : '|'));
  assert.ok(Math.max(...drawn.join('').split('|').map(v => v.length)) === 1 && drawn.filter(k => k === '2').length >= 3 * LAYERS[2].parts, 'a part a picture, of both');
  go(60, 60, 'b');
  while (go(60, 60, 'b') !== '0a');
  // Before the sun is out nothing hurries.
  s.aim(sun.map((v, i) => v + (i ? 0 : 0.02)));
  assert.equal(go(60, 60, 'b', true), '0a,1a');
  s.aim(lightOf({ season: 'autumn', time: 'morning', weather: 'clear', lat: 52 }).sun);
  assert.equal(go(20, 20), all);
  s.aim(sun);
  go(20, 20);
  const seen = (k, p) => [0, 1, 2].map(i => dot([0, 1, 2].map(c => s.matrices[k * 16 + c * 4 + i]), p) + s.matrices[k * 16 + 12 + i]);
  const p = [6, 9, -2.4 * 1]; // from the camera, on the road ahead
  for (const k of LAYERS.keys()) {
    const a = seen(k, p), b = seen(k, p.map((v, i) => v + sun[i] * 5));
    assert.ok(Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4 && b[2] < a[2] - 1e-3);
    assert.ok(a.every(v => v > 0 && v < 1), `in layer ${k}`);
  }
  assert.ok(EX > 1);
  // Alone, the riders' map is a third as wide, and as wide as it was with a group ahead or a car coming; who is out of it all does not count.
  const here = { x: 100, y: 50, yaw: 0 };
  assert.deepEqual([[[100, 57]], [[100, 57], [101, 70]], [[100, 57], [103, 85]], [[100, 57], [100, 300]]].map(who => closest(here, who)), [9, 15, LAYERS[0].r, 9]);
});

// Without them the road and the houses are bare colours, which looks broken. What the shaders are told of their pictures is the same
// with nothing left out and with all of it (engine/pace.js's ladder).
test('the road, the houses and the riders keep their pictures however slow it is', () => {
  const told = less => {
    const got = {}, gl = new Proxy({}, { get: (_, k) => (name, ...v) => { if (k.startsWith('uniform')) got[name] = v; } });
    const at = { ground: MATERIALS.map((_, i) => i), fronts: FRONTS.map((_, i) => i) }, cam = { x: 0, y: 0, z: 2, ground: 0 };
    const world = { gl, cam, detail: 1, fewer: less > 0, plain: less > 1, light: { L: { shine: 0 } }, parts: new Map(), c: { width: 100 }, fields: [], made: { maps: { ground: {}, kit: {} }, at } };
    const names = ['uMats', 'uPhotos', 'uMatAt[0]', 'uFrontAt[0]', 'uKit', 'uKits'];
    new Frame(world, {}, 100, 100, []).use({ p: null, u: Object.fromEntries(names.map(n => [n, n])) });
    return got;
  };
  const all = told(0);
  assert.deepEqual([all.uPhotos, all.uKits, all['uFrontAt[0]'][0][0]], [[1], [1], 0], 'they are there');
  for (const less of [1, 2]) assert.deepEqual(told(less), all, `less ${less}`);
});

// What stands still goes into the sun's maps over some pictures, a part of every draw in each: all of it once, and in each as much.
test('the parts of the sun’s maps are all of it, and as large', () => {
  const draws = [1, 1, 1, 2, 3, 7, 1, 0, 40, 1201, 1, 1], of = LAYERS[1].parts, seen = draws.map(n => new Uint8Array(n)), sums = [];
  for (let part = 0; part < of; part++) {
    const f = { cut: [part, of, 0] };
    sums.push(0);
    draws.forEach((n, k) => { const [from, many] = Frame.prototype.share.call(f, n); sums[part] += many; for (let i = from; i < from + many; i++) seen[k][i]++; });
  }
  assert.ok(seen.every(s => s.every(v => v === 1)), 'each once');
  assert.ok(Math.max(...sums) - Math.min(...sums) < 6, sums.join()); // not each remainder in the last
  assert.deepEqual(Frame.prototype.share.call({ cut: null }, 9), [0, 9]);
});

// The leaves in front are painted first, so that those behind them need no painting: some 3 to 10% of a picture.
test('the trees near the camera are drawn the nearest first, each with all its numbers', () => {
  const tree = (x, y) => [x, y, 1, 2, 3, 4, 5, x * 10], cam = { x: 0, y: 0 }, out = { a: Float32Array.from([...tree(9, 9), ...tree(30, 0), ...tree(0, 5), ...tree(-12, 0), ...tree(1, 1), ...tree(7, 7)]), n: 40 };
  nearestFirst(out, 8, cam);
  assert.deepEqual([...out.a.slice(0, 8)], tree(9, 9), 'those of another kind before them stay');
  assert.deepEqual([0, 1, 2, 3].map(k => out.a[8 + k * 8]), [1, 0, -12, 30]);
  assert.deepEqual([...out.a.slice(24, 32)], tree(-12, 0));
  assert.deepEqual([...out.a.slice(40)], tree(7, 7), 'and what lies after them');
});

// Of a piece's blocks those near by are drawn before those further off, each once and all in reach, and what lies next to each other as one.
test('the ground near by is drawn before what it hides, all of it once', () => {
  const p = { runs: { near: Int32Array.of(0, 0, 3, 1, 3, 6, 2, 9, 3, 3, 12, 3, 4, 15, 9, 5, 24, 3) }, far: { boxes: Float32Array.of(300, 40, 0, 900, Infinity, 500) } };
  assert.deepEqual(inSight(p, 'near'), [[3, 9], [0, 3], [12, 3], [24, 3]]);
  assert.deepEqual(inSight(p, 'near', 30, 900), [[3, 6], [0, 3], [24, 3]], 'in reach alone');
});

// Of 3000 boxes anywhere round the camera none is left out that has a spot in the picture (of 125 in it), and few are drawn that have none.
test('no block that shows is left out of the picture', () => {
  let seed = 5;
  const chance = most => ((seed = (seed * 16807) % 2147483647) / 2147483647) * most, cam = { x: 3, y: -5, z: 106, ground: 100, yaw: 0.4, pitch: -0.12, zoom: 1 };
  const view = lens(cam, 1280, 720), { m } = view, n = 3000, boxes = new Float64Array(n * 6), far = new Float64Array(n), fifths = [0, 1, 2, 3, 4];
  for (let i = 0; i < n; i++) {
    const at = [chance(1000) - 500, chance(1000) - 500, 80 + chance(50)];
    boxes.set([...at, at[0] + chance(80), at[1] + chance(80), at[2] + chance(20)], i * 6);
  }
  sights(view, cam, boxes, far);
  const inside = b => fifths.some(i => fifths.some(j => fifths.some(k => {
    const x = b[0] + ((b[3] - b[0]) * i) / 4 - cam.x, y = b[1] + ((b[4] - b[1]) * j) / 4 - cam.y, z = view.lift(b[2] + ((b[5] - b[2]) * k) / 4, x, y);
    const [u, v, , w] = [0, 1, 2, 3].map(r => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
    return w > view.near && Math.abs(u) <= w && Math.abs(v) <= w;
  })));
  let shown = 0, drawn = 0;
  for (let i = 0; i < n; i++) {
    const shows = inside(boxes.subarray(i * 6, i * 6 + 6));
    assert.ok(!shows || far[i] < Infinity, `box ${i} shows`);
    shown += shows;
    drawn += far[i] < Infinity;
  }
  assert.ok(shown > 300 && drawn < shown * 1.2, `${drawn} drawn, ${shown} show`);
});
