// The rides and settings of who had the iPhone app before the web app was
// in it (docs/apps.md): that app showed the site, so they lie with the site's
// address, where the app of now does not look. The shell (TakeOver.swift)
// runs read() in an empty page of that address, which takes no network, and
// write() with what it gave in one of the app's own, before the app's first
// page. All of it, the keys to Strava too, which a backup leaves out: it
// does not leave the phone. What the app has already stays as it is.

const rides = async (mode, fn) => {
  const db = await new Promise((ok, no) => { // as web/js/store.js opens it
    const r = indexedDB.open('waaier', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('rides', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction('rides', mode), q = fn(tx.objectStore('rides'));
      tx.oncomplete = () => ok(q?.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  } finally { db.close(); }
};

async function read() {
  const kept = Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('waaier.')).map(k => [k, localStorage.getItem(k)]));
  return JSON.stringify({ kept, rides: await rides('readonly', s => s.getAll()) });
}

async function write(text) {
  const old = JSON.parse(text);
  for (const [k, v] of Object.entries(old.kept)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
  const mine = new Set(await rides('readonly', s => s.getAllKeys()));
  await rides('readwrite', s => { for (const r of old.rides) if (!mine.has(r.id)) s.put(r); });
  return old.rides.length;
}
