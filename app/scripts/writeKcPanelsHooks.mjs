// writeKcPanelsHooks.mjs — regenerate the panels + window hooks
// contract (issue #2444 step 9). Run from app/:
//   node scripts/writeKcPanelsHooks.mjs
// The contract is generated, never hand-edited: change the registries,
// the panels directory or the hook census (or the generator's
// derivations), re-run this, commit both.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PANELS_HOOKS_FILE, serializePanelsHooks } from './kcPanelsHooks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, '..', PANELS_HOOKS_FILE.replace(/^scripts\//, 'scripts/'));
writeFileSync(target, serializePanelsHooks());
console.log(`wrote ${PANELS_HOOKS_FILE}`);
