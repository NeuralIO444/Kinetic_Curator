// scripts/writeTakeManifest.mjs — #2444 migration step 3: regenerate the take contract manifest.
//
//   node scripts/writeTakeManifest.mjs
//
// The contract (src/gl/take.manifest.json) is GENERATED from the take format modules and the
// parsed section registry by src/gl/takeManifest.mjs — never edit it by hand.
// takeManifest.selfcheck.mjs pins the committed file byte-identical to a fresh generation, so
// a format change without this refresh fails the build (#2444 ruling 4).

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TAKE_CONTRACT_FILE, serializeTakeManifest } from '../src/gl/takeManifest.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', TAKE_CONTRACT_FILE);
writeFileSync(out, serializeTakeManifest());
console.log(`wrote ${TAKE_CONTRACT_FILE} (${serializeTakeManifest().length} bytes)`);
