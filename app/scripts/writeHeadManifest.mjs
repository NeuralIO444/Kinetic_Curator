// app/scripts/writeHeadManifest.mjs — regenerate the committed head-family contract
// (studio/heads.manifest.json) from studio/headManifest.mjs. Run after any change to a
// head artifact, report, trainer, extractor, consumer gate, or the nightly — the drift
// selfcheck (studio/headManifest.selfcheck.mjs) fails until the contract is regenerated,
// which is the point (#2444 ruling 4): the description moves only when the surface does.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEAD_CONTRACT_FILE, serializeHeadManifest } from '../../studio/headManifest.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', HEAD_CONTRACT_FILE);
writeFileSync(out, serializeHeadManifest());
console.log(`wrote ${HEAD_CONTRACT_FILE}`);
