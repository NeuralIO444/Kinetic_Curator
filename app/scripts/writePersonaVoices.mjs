// writePersonaVoices.mjs — write both backends' prompts from the personas' voice files. Run from app/:
//   node scripts/writePersonaVoices.mjs
// Never hand-edit what this writes: change personas/archive/<id>/voice.md, re-run this, commit both.
import { readFileSync, writeFileSync } from 'node:fs';
import { SWIFT_HELPER, VOICE_MODULE, readVoices, swiftWithVoices, voiceModule } from './personaVoices.mjs';

const voices = readVoices();
writeFileSync(VOICE_MODULE, voiceModule(voices));
writeFileSync(SWIFT_HELPER, swiftWithVoices(readFileSync(SWIFT_HELPER, 'utf8'), voices));
console.log(`wrote the voices of ${Object.keys(voices).join(', ')}`);
