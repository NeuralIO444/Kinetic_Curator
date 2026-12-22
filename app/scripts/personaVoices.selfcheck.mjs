// personaVoices.selfcheck.mjs — each persona's model voice comes from its own file, in both backends.
//   A  the generated module and the helper's marked block are what the files say, and a second run changes nothing
//   B  the helper keeps no voice of its own outside the block, and its session still reads the four names
//   C  the words agree with the app: the verdicts and states a voice names exist, and nothing tells the hidden persona's name
//   D  every voice leaves room in the model's 4,096-token window
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SWIFT_HELPER, VOICE_MODULE, readVoices, swiftWithVoices, voiceModule, voiceText } from './personaVoices.mjs';
import { ROOM_VERDICTS } from '../src/curator/directorRoom.js';
import { personaSystem } from '../src/curator/megamindVoice.mjs';
import { ARCHIVE_ASK_MAX_TOKENS, estimateTokens, MIND_TOKEN_WINDOW } from '../src/personas/personaArchive.mjs';
import { WIRE_ASK_MAX_TOKENS } from '../src/personas/wireFeed.mjs';
import { record as queen } from '../src/personas/queen.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const voices = readVoices();
const swift = readFileSync(SWIFT_HELPER, 'utf8');

ok('A both backends say what the files say (else: node scripts/writePersonaVoices.mjs)', () => {
  assert.equal(readFileSync(VOICE_MODULE, 'utf8'), voiceModule(voices));
  assert.equal(swift, swiftWithVoices(swift, voices));
  for (const id of ['lois', 'davis', 'queen']) {
    assert.ok(personaSystem(id, 'schema').startsWith(`${voices.shared}\n${voices[id]}\n`), id);
    assert.ok(swift.includes(`#"""\n${voices[id]}\n"""#`), id);
  }
});

ok('A2 a paragraph is one line, however it is wrapped; a file without its section or source is refused', () => {
  const file = (body) =>
    `---\npersona: x\nfile: voice\nsource: s\nchecked: 2026-12-22\n---\n\n# X\n\n> frame\n\n${body}`;
  assert.equal(voiceText(file('## Voice\n\none\ntwo\n\nthree\n\n## Notes\n\nnot said\n')), 'one two\nthree');
  assert.throws(() => voiceText(file('one\n')), /no "## Voice"/);
  assert.throws(() => voiceText('## Voice\n\none\n'), /front matter/);
});

ok('B the helper holds no other voice', () => {
  assert.equal(swift.match(/^let \w+ = #?"""/gm).length, 4, 'four voices, all in the block');
  assert.equal(
    swift.match(/\bYou (are|read) /g).length,
    Object.values(voices)
      .join('\n')
      .match(/\bYou (are|read) /g).length,
  );
  assert.ok(swift.includes('LanguageModelSession(instructions: sharedRules + "\\n" + voice)'));
  assert.match(swift, /persona == "lois" \? loisVoice : persona == "davis" \? davisVoice : thirdVoice/);
});

ok('C the verdicts a voice names are the verdicts the app sends', () => {
  const said = voices.shared.match(/argument LOIS and Davis are in \(([^)]+)\)/)[1].split(', ');
  assert.deepEqual([...said].sort(), [...ROOM_VERDICTS].sort());
  const first = queen.identity.name.split(' ')[0];
  for (const text of [readFileSync(VOICE_MODULE, 'utf8'), swift]) assert.ok(!text.includes(first), 'she stays unnamed');
});

ok('D each voice fits, with room for the ask', () => {
  for (const id of ['lois', 'davis', 'queen'])
    assert.ok(estimateTokens(personaSystem(id, 'prompt')) < MIND_TOKEN_WINDOW / 2, id);
});

ok('D2 a whole session on the helper fits: the voice, and every ask with its library entries and the Wire', () => {
  const answers = Number(swift.match(/answersPerSession = (\d+)/)[1]);
  // #2068 measured five Davis exchanges with a live show block at 4,564 tokens; less his voice (about 900), 735 each
  const exchange = 735 + ARCHIVE_ASK_MAX_TOKENS + WIRE_ASK_MAX_TOKENS;
  for (const id of ['lois', 'davis', 'queen'])
    assert.ok(estimateTokens(`${voices.shared}\n${voices[id]}`) + answers * exchange <= MIND_TOKEN_WINDOW, id);
});
console.log(`personaVoices.selfcheck: ${n} checks passed`);
