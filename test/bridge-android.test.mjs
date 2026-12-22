// The same bridge as bridge.test.mjs, over Android's port, which takes and
// gives only text.
process.env.WAAIER_SHELL = 'android';
await import('./bridge.test.mjs');
