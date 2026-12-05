// writeKcProjectFormats.mjs — regenerate the project/recipe formats
// contract (issue #2444 step 5, final slice). Run from app/:
//   node scripts/writeKcProjectFormats.mjs
// The contract is generated, never hand-edited: change the defining
// modules (or the generator's stated specs), re-run this, commit both.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECT_FORMATS_FILE, serializeProjectFormats } from './kcProjectFormats.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, '..', PROJECT_FORMATS_FILE.replace(/^scripts\//, 'scripts/'));
writeFileSync(target, serializeProjectFormats());
console.log(`wrote ${PROJECT_FORMATS_FILE}`);
