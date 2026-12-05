// scripts/writeKcRecordContracts.mjs — #2444 migration step 5 (second slice): regenerate
// the per-record contracts (scripts/kcRecordContracts.manifest.json) from
// scripts/kcRecordContracts.mjs.
//
//   node scripts/writeKcRecordContracts.mjs
//
// The contracts are GENERATED from the record index plus each record's own code — never
// edit them by hand. kcRecordContracts.selfcheck.mjs pins the committed file byte-identical
// to a fresh generation, so a record change without this refresh fails the build
// (#2444 ruling 4).

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RECORD_CONTRACTS_FILE, serializeRecordContracts } from './kcRecordContracts.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', RECORD_CONTRACTS_FILE);
writeFileSync(out, serializeRecordContracts());
console.log(`wrote ${RECORD_CONTRACTS_FILE} (${serializeRecordContracts().length} bytes)`);
