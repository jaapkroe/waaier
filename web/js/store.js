// What stays on this device: settings in localStorage, rides and baked worlds in IndexedDB.
const P = 'waaier.';

export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(P + k)) ?? undefined; } catch { return undefined; } },
  set(k, v) { try { if (v === undefined) localStorage.removeItem(P + k); else localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } },
};

// 0 is not known: ftp, maxhr, age, lthr (threshold heart rate) and map (the
// best minute of a ramp test). level: for the guess of the FTP until then.
// street: where street view's photos come from, 'open' or 'google'; 'off'
// (none chosen) takes the first this server has (source() in
// screens/picture.js). Whether photos show at all is the picture, store 'view'.
const DEFAULT = { name: '', kg: 75, level: 'some', ftp: 0, maxhr: 0, age: 0, lthr: 0, map: 0, color: Math.floor(Math.random() * 8), steep: 1, erg: true, street: 'off' };
const saved = store.get('me');
// Before the age was asked, everyone had 185 unasked: that was a guess.
if (saved && saved.age === undefined && saved.maxhr === 185) saved.maxhr = 0;
// Open photos were on for everyone ('free') before they were a choice: off
// now, and asked once (photosSheet in me.js), as nobody knows who chose them.
if (saved?.street === 'free') {
  saved.street = 'off';
  store.set('ask', 'street');
  store.set('me', saved);
}
// Climbs felt at 50% at first, as Zwift's trainer difficulty: at 100% now.
// A 50% kept from then is that start, so 100% once; one chosen since stays.
if (!store.get('steep.real')) {
  if (saved?.steep === 0.5) { saved.steep = 1; store.set('me', saved); }
  store.set('steep.real', true);
}
export const me = { ...DEFAULT, ...saved };
export const saveMe = patch => { Object.assign(me, patch); store.set('me', me); };

// A database of one store. The rides keep theirs; the worlds baked on this
// device (worlds.js) have one of their own, so an app without them still
// opens the rides' (a prototype: docs/world3d.md, "Baking on the device").
const open = (name, kept, key) => new Promise((ok, no) => {
  const r = indexedDB.open(name, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(kept, key);
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const runIn = (name, kept, key) => async (mode, fn) => {
  const db = await open(name, kept, key);
  return new Promise((ok, no) => {
    const tx = db.transaction(kept, mode);
    const q = fn(tx.objectStore(kept));
    tx.oncomplete = () => { db.close(); ok(q.result); };
    tx.onerror = tx.onabort = () => { db.close(); no(tx.error); };
  });
};
const run = runIn('waaier', 'rides', { keyPath: 'id' });
export const rides = {
  put: r => run('readwrite', s => s.put(r)),
  // Many at once, in one go: all of them or none.
  putAll: list => run('readwrite', s => { for (const r of list) s.put(r); return { result: list.length }; }),
  get: id => run('readonly', s => s.get(id)),
  all: async () => (await run('readonly', s => s.getAll())).sort((a, b) => b.id - a.id),
  drop: id => run('readwrite', s => s.delete(id)),
};
// A world baked here, as web/worlds/<id>.bin has it, by its own route's key.
const runWorlds = runIn('waaier-worlds', 'worlds');
export const worlds = {
  put: (key, bin) => runWorlds('readwrite', s => s.put(bin, key)),
  get: key => runWorlds('readonly', s => s.get(key)),
  drop: key => runWorlds('readwrite', s => s.delete(key)),
};
