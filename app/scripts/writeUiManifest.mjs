// scripts/writeUiManifest.mjs — #2444 migration step 1: regenerate the agent-UI contract manifest.
//
//   node scripts/writeUiManifest.mjs
//
// The manifest (src/agentUi/agentUi.manifest.json) is GENERATED from the agent UI registry
// (src/agentUi/uiRegistry.mjs) by src/agentUi/uiManifest.mjs — never edit it by hand.
// uiManifest.selfcheck.mjs pins the committed file byte-identical to a fresh generation, so a
// registry change without this refresh fails the build (#2444 ruling 4).

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serializeUiManifest, UI_MANIFEST_FILE } from '../src/agentUi/uiManifest.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', UI_MANIFEST_FILE);
writeFileSync(out, serializeUiManifest());
console.log(`wrote ${UI_MANIFEST_FILE} (${serializeUiManifest().length} bytes)`);
