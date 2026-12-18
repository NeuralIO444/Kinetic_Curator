// colorMode.selfcheck — teamLab TL5.2 (#2747): the colour mode is a saved project field and an optional take stamp.
import assert from 'node:assert/strict';
import { sanitizeColorMode, colorModeStamp, checkColorModeStamp } from './colorMode.mjs';
import { createPerformanceRecorder, checkPerformance, PERFORMANCE_VERSION } from '../gl/performanceFile.mjs';
import { serializeProject, parseProject } from '../state/projectDocument.js';

const finish = (opts) => {
  const r = createPerformanceRecorder(opts);
  r.onInput({ seed: 1 });
  r.onOutput({});
  return r.finish();
};
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`ok   ${name}`);
};

ok('sanitize: WASH and INJECT stand, everything else is FADE', () => {
  assert.equal(sanitizeColorMode('WASH'), 'WASH');
  assert.equal(sanitizeColorMode('INJECT'), 'INJECT');
  for (const v of ['FADE', 'wash', '', null, undefined, 3, {}, 'WAVE']) assert.equal(sanitizeColorMode(v), 'FADE');
});
ok('stamp: FADE writes nothing, WASH / INJECT write the key', () => {
  assert.deepEqual(colorModeStamp('FADE'), {});
  assert.deepEqual(colorModeStamp(undefined), {});
  assert.deepEqual(colorModeStamp('WASH'), { colorMode: 'WASH' });
  assert.deepEqual(colorModeStamp('INJECT'), { colorMode: 'INJECT' });
});
ok('door: absent is FADE, present must be WASH | INJECT (fail closed)', () => {
  assert.equal(checkColorModeStamp(undefined), 'FADE');
  assert.equal(checkColorModeStamp('WASH'), 'WASH');
  for (const v of ['FADE', 'WAVE', null, 1, '']) assert.throws(() => checkColorModeStamp(v));
});
ok('take: a FADE take carries no key and is byte-identical to one that never heard of the option', () => {
  const a = finish({ motionLaw: 0 });
  const b = finish({ motionLaw: 0, colorMode: 'FADE' });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.ok(!('colorMode' in b));
});
ok('take: WASH / INJECT stamp the key; PERFORMANCE_VERSION is untouched; the stamp rides after the law', () => {
  const w = finish({ motionLaw: 0, colorMode: 'WASH' });
  assert.equal(w.colorMode, 'WASH');
  assert.equal(w.version, PERFORMANCE_VERSION);
  assert.equal(finish({ colorMode: 'INJECT' }).colorMode, 'INJECT');
  const { colorMode, ...rest } = w;
  assert.equal(JSON.stringify(rest), JSON.stringify(finish({ motionLaw: 0 })), 'stamped = unstamped + the key');
  assert.ok(colorMode);
});
ok('take: a junk option stamps nothing; a junk stamp in a file is refused on read', () => {
  assert.ok(!('colorMode' in finish({ colorMode: 'WAVE' })));
  const good = finish({ colorMode: 'WASH' });
  assert.doesNotThrow(() => checkPerformance(good));
  assert.throws(() => checkPerformance({ ...good, colorMode: 'FADE' }));
  assert.throws(() => checkPerformance({ ...good, colorMode: 'WAVE' }));
});
ok('project: FADE writes no key; WASH / INJECT round-trip; junk reads as FADE', () => {
  const base = serializeProject({});
  assert.ok(!('colorMode' in base), 'FADE (and absent) serialize as before');
  assert.ok(!('colorMode' in serializeProject({ colorMode: 'FADE' })));
  assert.equal(serializeProject({ colorMode: 'WASH' }).colorMode, 'WASH');
  assert.equal(serializeProject({ colorMode: 'INJECT' }).colorMode, 'INJECT');
  assert.equal(serializeProject({ colorMode: 'WAVE' }).colorMode, undefined);
  assert.equal(parseProject(JSON.parse(JSON.stringify({ ...base, colorMode: 'WASH' }))).doc.colorMode, 'WASH');
  assert.equal(parseProject(JSON.parse(JSON.stringify({ ...base, colorMode: 'bogus' }))).doc.colorMode, 'FADE');
  assert.equal(parseProject(JSON.parse(JSON.stringify(base))).doc.colorMode, 'FADE');
});
console.log(`colorMode.selfcheck: ${n} checks passed`);
