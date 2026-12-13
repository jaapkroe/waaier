// What stays on this device: settings in localStorage, rides in IndexedDB.
const P = 'waaier.';

export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(P + k)) ?? undefined; } catch { return undefined; } },
  set(k, v) { try { if (v === undefined) localStorage.removeItem(P + k); else localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } },
};

// 0 is not known: ftp, maxhr, age, lthr (threshold heart rate) and map (the
// best minute of a ramp test). level: for the guess of the FTP until then.
const DEFAULT = { name: '', kg: 75, level: 'some', ftp: 0, maxhr: 0, age: 0, lthr: 0, map: 0, color: Math.floor(Math.random() * 8), steep: 0.5, erg: true, view: 'street', street: 'free' };
const saved = store.get('me');
// Before the age was asked, everyone had 185 unasked: that was a guess.
if (saved && saved.age === undefined && saved.maxhr === 185) saved.maxhr = 0;
export const me = { ...DEFAULT, ...saved };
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
  get: id => run('readonly', s => s.get(id)),
  all: async () => (await run('readonly', s => s.getAll())).sort((a, b) => b.id - a.id),
  drop: id => run('readwrite', s => s.delete(id)),
};
