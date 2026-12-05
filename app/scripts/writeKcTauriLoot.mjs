// writeKcTauriLoot.mjs — regenerate the Tauri command surface + loot
// pipeline contract (issue #2444 step 6). Run from app/:
//   node scripts/writeKcTauriLoot.mjs
// The contract is generated, never hand-edited: change the defining
// sources (or the generator's stated specs), re-run this, commit both.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TAURI_LOOT_FILE, serializeTauriLoot } from './kcTauriLoot.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, '..', TAURI_LOOT_FILE.replace(/^scripts\//, 'scripts/'));
writeFileSync(target, serializeTauriLoot());
console.log(`wrote ${TAURI_LOOT_FILE}`);
