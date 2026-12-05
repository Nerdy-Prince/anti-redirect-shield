/**
 * Ensures guard-core.isolated.js never drifts from guard-core.js.
 *
 * Chrome de-duplicates content-script files by path across the MAIN world and
 * the isolated world, so the isolated entry needs its own copy. This test keeps
 * the two byte-identical; run `node tests/sync-core.mjs` after editing the core.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const canonical = fs.readFileSync(path.join(root, 'guard-core.js'), 'utf8');
const mirror = fs.readFileSync(path.join(root, 'guard-core.isolated.js'), 'utf8');

if (canonical !== mirror) {
  console.error('✗ guard-core.isolated.js is out of sync. Run: node tests/sync-core.mjs');
  process.exit(1);
}
console.log('✓ guard-core.js and guard-core.isolated.js are identical');
