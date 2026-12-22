// intervals.icu: the rider's athlete id and API key stay on this device. The
// server passes requests on to intervals.icu; no page of another site may
// send the key there.
import { encode } from './engine/fit.js';
import { store } from './store.js';
import { api } from './where.js';

export const linked = () => !!store.get('intervals');
export const unlink = () => store.set('intervals', undefined);
// As intervals.icu shows them; spaces from pasting go, and an id of digits
// alone gets its i.
export const tidyId = text => text.replace(/\s+/g, '').toLowerCase().replace(/^(\d)/, 'i$1');
export const tidyKey = text => text.replace(/\s+/g, '');
export const looksRight = (id, key) => /^i\d{1,12}$/.test(id) && /^[A-Za-z0-9_-]{16,80}$/.test(key);
const head = (o = store.get('intervals')) => ({ 'X-Athlete': o?.id || '', 'X-API-Key': o?.key || '' });
const two = n => String(n).padStart(2, '0');

// 'ok', 'key' when intervals.icu knows not the two together, or 'away'.
export async function link(id, key) {
  const res = await fetch(api('/api/intervals/check'), { headers: head({ id, key }) }).catch(() => null);
  if (!res || res.status >= 500) return 'away';
  if (res.status === 401 || res.status === 403 || res.status === 404) return 'key';
  if (!res.ok) return 'away';
  store.set('intervals', { id, key });
  return 'ok';
}

// Sends a ride, with a few lines about it; its id at intervals.icu, or
// 'duplicate' when it was there already. Throws 'link', or why not.
export async function upload(ride, about = '') {
  if (!linked()) throw new Error('link');
  const q = new URLSearchParams({ id: ride.id, name: ride.meta.name, description: about });
  const res = await fetch(api('/api/intervals/upload?' + q), { method: 'POST', headers: head(), body: encode(ride) });
  if (res.status === 401 || res.status === 403) { unlink(); throw new Error('link'); }
  const text = await res.text();
  if (res.status === 409 || (!res.ok && /duplicate/i.test(text))) return 'duplicate';
  if (!res.ok) throw new Error('intervals.icu ' + res.status);
  let x = {};
  try { x = JSON.parse(text); } catch { /* sent, without an id */ }
  return String(x.id || x.activities?.[0]?.id || 'duplicate');
}

const unbase64 = b => new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0)));

// A workout on the bike: Ride, VirtualRide, GravelRide and the like. A
// triathlete's run and swim are on the same calendar.
const bike = e => /^\d{1,20}$/.test(e?.id) && (!e.type || /Ride$/.test(e.type));

// The rides on the calendar today: [{id, name, text}], text a .zwo ('' if
// none came). Throws 'link' or 'away'.
export async function today(now = new Date()) {
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const res = await fetch(api('/api/intervals/today?day=' + day), { headers: head() }).catch(() => null);
  if (res?.status === 401 || res?.status === 403) throw new Error('link');
  if (!res?.ok) throw new Error('away');
  const list = await res.json().catch(() => []);
  return Promise.all((Array.isArray(list) ? list : []).filter(bike).slice(0, 8).map(async e => {
    let text = '';
    try { text = e.workout_file_base64 ? unbase64(e.workout_file_base64) : ''; } catch { /* asked for below */ }
    if (!text) text = await fetch(api('/api/intervals/workout/' + e.id), { headers: head() }).then(r => (r.ok ? r.text() : '')).catch(() => '');
    return { id: e.id, name: typeof e.name === 'string' ? e.name : '', text };
  }));
}
