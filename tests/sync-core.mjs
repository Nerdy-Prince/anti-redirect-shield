/**
 * Copy the canonical guard-core.js over the isolated-world mirror.
 * Run after any edit to guard-core.js:  node tests/sync-core.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'guard-core.js');
const dst = path.join(root, 'guard-core.isolated.js');

fs.copyFileSync(src, dst);
console.log('synced guard-core.js -> guard-core.isolated.js');
