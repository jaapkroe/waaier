// Endurain: each rider's own, on the internet. Its address and the rider's
// API key stay on this device; the server passes the file on, as Endurain
// lets no browser send it there.
import { encode } from './engine/fit.js';
import { store } from './store.js';
import { api } from './where.js';

// The address of the rider's Endurain: '' while none is known. A key kept
// from before, of the Endurain the server had, waits for one (again()).
export const own = () => store.get('endurain.at') || '';
export const linked = () => !!store.get('endurain') && !!own();
export const again = () => !!store.get('endurain') && !own();
export const kept = () => store.get('endurain') || '';
export const unlink = () => { store.set('endurain', undefined); store.set('endurain.at', undefined); };
// Where the rides go, to link to them there.
export const base = own;
// The key as Endurain makes it; spaces and line breaks from pasting go.
export const tidy = text => text.replace(/\s+/g, '');
export const looksRight = key => /^endurain_[A-Za-z0-9_-]{43}$/.test(key);
// An address as typed, as the server takes it: https and a name, nothing
// after it; https:// before a bare name. '' when it will not do.
export function where(text) {
  let t = text.trim().replace(/\/+$/, '');
  if (!/^[a-z]+:\/\//i.test(t)) t = 'https://' + t;
  try {
    const u = new URL(t);
    const ok = u.protocol === 'https:' && !u.port && !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash && /\.[a-z]{2,63}$/i.test(u.hostname);
    return ok && !/[?#]/.test(t) ? u.origin : '';
  } catch { return ''; }
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const head = (key, at) => ({ 'X-API-Key': key, 'X-Endurain': at });

// 'ok', 'key' when Endurain does not know it, 'address' when the server
// will not go there, or 'away' when it cannot be reached.
export async function link(key, at) {
  const res = await fetch(api('/api/endurain/check'), { headers: head(key, at) }).catch(() => null);
  if (!res || res.status >= 500) return 'away';
  if (res.status === 400) return 'address';
  if (res.status === 401 || res.status === 403) return 'key';
  if (!res.ok) return 'away';
  store.set('endurain', key);
  store.set('endurain.at', at);
  return 'ok';
}

// Sends a ride; the activity's id at Endurain, or 'duplicate' when it was
// there already. Throws 'link', 'busy', 'address', or why not.
export async function upload(ride) {
  if (!linked()) throw new Error('link');
  const headers = head(store.get('endurain'), own());
  const res = await fetch(api('/api/endurain/upload?id=' + ride.id), { method: 'POST', headers, body: encode(ride) });
  if (res.status === 401) { unlink(); throw new Error('link'); }
  if (res.status === 400) throw new Error('address');
  if (res.status === 403) throw new Error('scope');
  if (res.status === 409 || res.status === 429) throw new Error('busy');
  if (!res.ok) throw new Error('Endurain ' + res.status);
  let job = await res.json();
  const id = job.id; // the job to follow, as the upload named it
  let after = Number(res.headers.get('Retry-After')) || 1;
  for (let i = 0; i < 30 && (job.status === 'queued' || job.status === 'running'); i++) {
    await wait(Math.min(5, Math.max(1, after)) * 1000);
    const r = await fetch(api('/api/endurain/jobs/' + id), { headers });
    if (r.status === 429) { after = 5; continue; } // asked too often: the job goes on meanwhile
    if (!r.ok) throw new Error('Endurain ' + r.status);
    after = Number(r.headers.get('Retry-After')) || 2;
    job = await r.json();
  }
  // A ride Endurain has already is skipped, and the job then found nothing new.
  if (job.status === 'failed' && job.error_code === 'no_activities_found') return 'duplicate';
  if (job.status === 'failed') throw new Error(job.error_code || 'failed');
  if (job.status !== 'succeeded') throw new Error('busy');
  return job.activity_ids?.[0] || 'duplicate';
}
