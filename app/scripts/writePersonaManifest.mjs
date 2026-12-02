// scripts/writePersonaManifest.mjs — #2461 slice 4: regenerate the persona-surface manifest.
//
//   node scripts/writePersonaManifest.mjs
//
// The manifest (src/personas/personaSurface.manifest.json) is GENERATED from the persona surface
// registry (src/personas/surfaceRegistry.mjs) by src/personas/personaManifest.mjs — never edit it
// by hand. personaManifest.selfcheck.mjs pins the committed file byte-identical to a fresh
// generation, so a registry change without this refresh fails the build (#2444 ruling 4).

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serializePersonaManifest, PERSONA_MANIFEST_FILE } from '../src/personas/personaManifest.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', PERSONA_MANIFEST_FILE);
writeFileSync(out, serializePersonaManifest());
console.log(`wrote ${PERSONA_MANIFEST_FILE} (${serializePersonaManifest().length} bytes)`);
