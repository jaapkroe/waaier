import test from 'node:test';
import assert from 'node:assert/strict';
import { lightOf } from '../web/js/engine/sky.js';
import { Light } from '../web/js/view/light.js';
import { SCENE } from '../web/js/view/shaders/scene.js';
import { aslant } from '../web/js/view/world.js';

// Light, on a GPU that only keeps the block it is given.
function light(sky) {
  let block = null;
  const gl = new Proxy({ bufferSubData: (_, at, data) => { block = [...data]; } }, { get: (o, k) => o[k] ?? (/^[A-Z]/.test(k) ? 1 : () => ({})) });
  const l = new Light(gl, sky, () => {});
  return { l, write: (...a) => { l.write(...a); return block; } };
}

// The shaders read the light and the weather as one block of numbers, by
// where each stands in it: what light.js writes stands where SCENE has it by
// name, laid out as std140 does (a vec3 and the float after it are one of
// four). A number put in on one side alone would shift all that come after.
test('the block of the light has each number where the shaders read it', () => {
  const at = {};
  let n = 0;
  for (const [, type, name] of SCENE.matchAll(/highp (vec[34]|float) (\w+);/g)) {
    const size = type === 'float' ? 1 : +type[3];
    if (size > 1) n = Math.ceil(n / 4) * 4;
    at[name] = [n, n += size];
  }
  const sky = { season: 'autumn', time: 'evening', weather: 'clear', to: 'rain', k: 0.4, rain: 0.3, wet: 0.6, lat: 52 }, L = lightOf(sky), { l, write } = light(sky);
  l.far = 5000;
  const block = write(3700, true), of = name => block.slice(...at[name]), same = (name, want) => want.forEach((v, i) => assert.ok(Math.abs(of(name)[i] - v) < 1e-4, `${name}: ${of(name)}, not ${want}`));
  assert.equal(block.length, Math.ceil(n / 4) * 4, 'as long as the shaders have it');
  same('uSun', L.sunlight); same('uSky', L.skylight); same('uGround', L.groundlight); same('uToSun', L.sun); same('uAir', L.air); same('uGrade', L.grade);
  same('uShine', [L.shine]); same('uCover', [L.clouds.grey]); same('uWet', [0.6]); same('uRain', [0.3]);
  same('uFog', [Math.min(5000, L.far)]);
  same('uTime', [100]); // the clouds go round in an hour
  same('uHaze', l.haze); same('uTop', [...L.top, L.clouds.cover]); same('uLow', [...L.low, 1]);
  same('uSpan', [0, Math.atan2(L.sun[0], L.sun[1])]);
});

// The wind of the ride: the clouds go with it, faster the harder it blows; the leaves too (forest.js has the same).
test('the clouds drift the way the ride’s wind goes', () => {
  const sky = { season: 'summer', time: 'day', weather: 'clouds', lat: 52 }, drift = wind => { const { l, write } = light({ ...sky, wind }); return { l, at: write(10, true).slice(38, 40).map(Math.round) }; };
  assert.deepEqual(drift({ bft: 3, from: 270 }).at.map(v => v + 0), [115, 0], 'from the west to the east');
  assert.deepEqual(drift({ bft: 6, from: 0 }).at.map(v => v + 0), [0, -229], 'from the north, twice as hard');
  const [x, y] = drift(null).at;
  assert.ok(Math.abs(x - 102) < 2 && Math.abs(y - 51) < 2, 'without a wind a breeze from the west-southwest');
  const { l } = drift({ bft: 6, from: 180 });
  assert.ok(Math.abs(l.blow[1] - 2) < 1e-9);
  assert.equal(l.set({ ...sky, wind: { bft: 6, from: 180 } }), false, 'the same wind is no other light');
  // Rain falls with it too: seen across the wind aslant, more the harder it blows; seen along it straight down.
  const [north, east] = [0, Math.PI / 2], fall = (bft, yaw) => aslant(light({ ...sky, wind: { bft, from: 270 } }).l.blow, yaw);
  assert.ok(fall(3, north) > 0.2 && Math.abs(fall(6, north) - 2 * fall(3, north)) < 1e-9 && fall(6, north + Math.PI) < -0.4, 'to the right, and looking the other way to the left');
  assert.ok(Math.abs(fall(6, east)) < 1e-9);
});

// A sky set again and again (each second of a ride, where the weather
// changes) is written anew only when it is another, so a ride that stands
// still is not drawn again; and the world's own haze stays its limit.
test('a sky is another only by what the light has of it', () => {
  const sky = { season: 'summer', time: 'day', weather: 'clear', lat: 52 }, { l } = light(sky);
  assert.equal(l.set({ ...sky }), false, 'the same');
  assert.equal(l.set({ ...sky, to: 'clouds', k: 0 }), false, 'not on its way yet');
  assert.equal(l.set({ ...sky, to: 'clouds', k: 0.1 }), true, 'on its way');
  assert.equal(l.set({ ...sky, wet: 0.2, rain: 0 }), true, 'wet from the shower before');
  l.far = 3000;
  assert.equal(l.fog, 3000);
  l.set({ ...sky, weather: 'fog' });
  assert.equal(l.fog, 240);
});
