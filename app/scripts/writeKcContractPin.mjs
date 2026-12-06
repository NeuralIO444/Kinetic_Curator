// writeKcContractPin.mjs — regenerate the full-instrument pin
// contract (issue #2444 step 11). Run from app/:
//   node scripts/writeKcContractPin.mjs
// The contract is generated, never hand-edited: change the
// inventory, the stated mapping or a covered contract, re-run
// this, commit both. (The pin describes its own contract too, so
// the first write on a fresh tree is generated again before it
// is committed — the committed file is the fixed point.)

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTRACT_PIN_FILE, serializeContractPin } from './kcContractPin.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, '..', CONTRACT_PIN_FILE.replace(/^scripts\//, 'scripts/'));
writeFileSync(target, serializeContractPin());
console.log(`wrote ${CONTRACT_PIN_FILE}`);
