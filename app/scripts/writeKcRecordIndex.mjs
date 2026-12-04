// scripts/writeKcRecordIndex.mjs — #2444 migration step 5 (first slice): regenerate the
// kc-* record index (scripts/kcRecordIndex.manifest.json) from scripts/kcRecordIndex.mjs.
//
//   node scripts/writeKcRecordIndex.mjs
//
// The index is GENERATED from a scan of the source tree — never edit it by hand.
// kcRecordIndex.selfcheck.mjs pins the committed file byte-identical to a fresh generation,
// so a schema change without this refresh fails the build (#2444 ruling 4).

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RECORD_INDEX_FILE, serializeRecordIndex } from './kcRecordIndex.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', RECORD_INDEX_FILE);
writeFileSync(out, serializeRecordIndex());
console.log(`wrote ${RECORD_INDEX_FILE} (${serializeRecordIndex().length} bytes)`);
