// writeKcKernelHosted.mjs — regenerate the kernel/WASM manifests +
// hosted build contract (issue #2444 step 7). Run from app/:
//   node scripts/writeKcKernelHosted.mjs
// The contract is generated, never hand-edited: change the source
// manifests or configs (or the generator's derivations), re-run this,
// commit both.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KERNEL_HOSTED_FILE, serializeKernelHosted } from './kcKernelHosted.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, '..', KERNEL_HOSTED_FILE.replace(/^scripts\//, 'scripts/'));
writeFileSync(target, serializeKernelHosted());
console.log(`wrote ${KERNEL_HOSTED_FILE}`);
