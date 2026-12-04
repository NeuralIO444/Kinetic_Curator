// scripts/writeSelfcheckManifest.mjs — #2444 migration step 2: regenerate the selfcheck-system
// contract manifest.
//
//   node scripts/writeSelfcheckManifest.mjs
//
// The contract (scripts/selfcheckSystem.manifest.json) is GENERATED from the one suite list
// (selfcheck.manifest) by scripts/selfcheckManifest.mjs — never edit it by hand.
// selfcheckManifest.selfcheck.mjs pins the committed file byte-identical to a fresh generation,
// so a suite-list change without this refresh fails the build (#2444 ruling 4).

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SELFCHECK_CONTRACT_FILE, serializeSelfcheckManifest } from './selfcheckManifest.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', SELFCHECK_CONTRACT_FILE);
writeFileSync(out, serializeSelfcheckManifest());
console.log(`wrote ${SELFCHECK_CONTRACT_FILE} (${serializeSelfcheckManifest().length} bytes)`);
