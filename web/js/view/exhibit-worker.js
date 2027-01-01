// Builds the exhibits (exhibits.js) away from the page, one after the other.
// In: {no, item, place}: which, and show's options; out: {no, ...show's}, its
// buffers handed over, or {no, error}.
import { show } from './exhibits.js';
import { ready } from './folk.js';

self.onmessage = async ({ data: { no, item, place } }) => {
  try {
    await ready();
    const out = show(item, place);
    postMessage({ no, ...out }, [out.pos.buffer, out.nrm.buffer, out.col.buffer, out.mat.buffer, out.idx.buffer]);
  } catch (e) {
    postMessage({ no, error: String(e?.message || e) });
  }
};
