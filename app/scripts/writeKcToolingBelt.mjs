// writeKcToolingBelt.mjs — regenerate the offline tooling belt
// contract (issue #2444 step 8). Run from app/:
//   node scripts/writeKcToolingBelt.mjs
// The contract is generated, never hand-edited: change the belt's
// defining files (or the generator's derivations), re-run this,
// commit both.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOLING_BELT_FILE, serializeToolingBelt } from './kcToolingBelt.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, '..', TOOLING_BELT_FILE.replace(/^scripts\//, 'scripts/'));
writeFileSync(target, serializeToolingBelt());
console.log(`wrote ${TOOLING_BELT_FILE}`);
