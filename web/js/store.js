// What stays on this device: settings in localStorage, rides in IndexedDB.
import { CHOICES, COLOURS } from './engine/kit.js';

const P = 'waaier.'; // as the app was called before: a new name would lose what is kept (the database below too)

export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(P + k)) ?? undefined; } catch { return undefined; } },
  set(k, v) { try { if (v === undefined) localStorage.removeItem(P + k); else localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } },
};

// 0 is not known: ftp, maxhr, lthr (threshold heart rate) and map (the
// best minute of a ramp test). pzones, hzones: zones of my own, null without:
// the % of the FTP up to which the first six of power go, the beats at which
// 2 to 5 of the heart start. level: for the guess of the FTP until then.
// street: where street view's photos come from, 'open' or 'google'; 'off'
// (none chosen) takes the first this server has (source() in
// screens/picture.js). Whether photos show at all is the picture, store 'view'.
// woman, skin, hair and kit (engine/kit.js): how I am drawn (view/rider3d.js's lookOf), 0 or none by my kit's seed, else my name;
// color: my jersey's, of COLOURS there. tells: a group hears how my heart usually beats (myBeat in session.js).
const DEFAULT = { name: '', kg: 75, level: 'some', ftp: 0, maxhr: 0, lthr: 0, map: 0, pzones: null, hzones: null, color: Math.floor(Math.random() * COLOURS.length),
  steep: 1, erg: true, street: 'off', tells: false, woman: false, skin: 0, hair: 0, kit: {} };
const saved = store.get('me');
// Open photos were on for everyone ('free') before they were a choice: off
// now, as nobody knows who chose them; who chooses street view is told
// what it sends where (streetSheet in screens/picture.js).
if (saved?.street === 'free') {
  saved.street = 'off';
  store.set('me', saved);
}
// Climbs felt at 50% at first, as Zwift's trainer difficulty: at 100% now.
// A 50% kept from then is that start, so 100% once; one chosen since stays.
if (!store.get('steep.real')) {
  if (saved?.steep === 0.5) { saved.steep = 1; store.set('me', saved); }
  store.set('steep.real', true);
}
export const me = { ...DEFAULT, ...saved };
// Who has no name yet is drawn by a number, once (engine/kit.js), not by the
// name typed later: what someone did not choose stays as it was.
if (!me.name && !me.kit?.seed) me.kit = { ...me.kit, seed: 1 + Math.floor(Math.random() * CHOICES.seed) };
export const saveMe = patch => { Object.assign(me, patch); store.set('me', me); };

const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('waaier', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('rides', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const run = async (mode, fn) => {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction('rides', mode);
    const q = fn(tx.objectStore('rides'));
    tx.oncomplete = () => { db.close(); ok(q.result); };
    tx.onerror = tx.onabort = () => { db.close(); no(tx.error); };
  });
};
export const rides = {
  put: r => run('readwrite', s => s.put(r)),
  // Many at once, in one go: all of them or none.
  putAll: list => run('readwrite', s => { for (const r of list) s.put(r); return { result: list.length }; }),
  get: id => run('readonly', s => s.get(id)),
  ids: () => run('readonly', s => s.getAllKeys()),
  all: async () => (await run('readonly', s => s.getAll())).sort((a, b) => b.id - a.id),
  drop: id => run('readwrite', s => s.delete(id)),
};
