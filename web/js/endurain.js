// Endurain: each rider's own API key stays on this device. The server passes
// the file on to the Endurain it knows; Endurain lets no browser send it there.
import { encode } from './engine/fit.js';
import { store } from './store.js';

export const linked = () => !!store.get('endurain');
export const unlink = () => store.set('endurain', undefined);
// The key as Endurain makes it; spaces and line breaks from pasting go.
export const tidy = text => text.replace(/\s+/g, '');
export const looksRight = key => /^endurain_[A-Za-z0-9_-]{43}$/.test(key);
const wait = ms => new Promise(r => setTimeout(r, ms));

// 'ok', 'key' when Endurain does not know it, or 'away' when it cannot be reached.
export async function link(key) {
  const res = await fetch('/api/endurain/check', { headers: { 'X-API-Key': key } }).catch(() => null);
  if (!res || res.status >= 500) return 'away';
  if (res.status === 401 || res.status === 403) return 'key';
  if (!res.ok) return 'away';
  store.set('endurain', key);
  return 'ok';
}

// Sends a ride; the activity's id at Endurain, or 'duplicate' when it was
// there already. Throws 'link', 'busy', or why not.
export async function upload(ride) {
  const headers = { 'X-API-Key': store.get('endurain') };
  if (!headers['X-API-Key']) throw new Error('link');
  const res = await fetch('/api/endurain/upload?id=' + ride.id, { method: 'POST', headers, body: encode(ride) });
  if (res.status === 401) { unlink(); throw new Error('link'); }
  if (res.status === 403) throw new Error('scope');
  if (res.status === 409 || res.status === 429) throw new Error('busy');
  if (!res.ok) throw new Error('Endurain ' + res.status);
  let job = await res.json();
  const id = job.id; // the job to follow, as the upload named it
  let after = Number(res.headers.get('Retry-After')) || 1;
  for (let i = 0; i < 30 && (job.status === 'queued' || job.status === 'running'); i++) {
    await wait(Math.min(5, Math.max(1, after)) * 1000);
    const r = await fetch('/api/endurain/jobs/' + id, { headers });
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
