// The routes for the tests: each of routes.json with its road from roads/<id>.json.
import { readFileSync } from 'node:fs';

export const LIGHT = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
export const ROADS = LIGHT.map(p => ({ ...p, ...JSON.parse(readFileSync(new URL(`../web/roads/${p.id}.json`, import.meta.url), 'utf8')) }));
