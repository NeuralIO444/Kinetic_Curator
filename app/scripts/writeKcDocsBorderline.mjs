// writeKcDocsBorderline.mjs — regenerate the documentation contracts +
// borderline set contract (issue #2444 step 10). Run from app/:
//   node scripts/writeKcDocsBorderline.mjs
// The contract is generated, never hand-edited: change a doc, the MIDI
// modules or the DLC pack (or the generator's derivations), re-run
// this, commit both.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_BORDERLINE_FILE, serializeDocsBorderline } from './kcDocsBorderline.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, '..', DOCS_BORDERLINE_FILE.replace(/^scripts\//, 'scripts/'));
writeFileSync(target, serializeDocsBorderline());
console.log(`wrote ${DOCS_BORDERLINE_FILE}`);
