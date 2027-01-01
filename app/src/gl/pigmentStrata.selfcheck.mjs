// pigmentStrata.selfcheck.mjs — PG3 (#2763): PAINT / LIGHT / MULTIPLY declarations
// per system in the strata record. Fails closed on any undeclared system, invalid
// law, spectral mismatch, missing module path, or silently decided ambiguous site.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AMBIGUOUS_PG0_REFS,
  COLOR_MIX_LAWS,
  COLOR_MIX_STRATA,
  STRATA_COLOR_MIX_SYSTEMS,
  STRATA_SYSTEM_IDS,
  assertAllSystemsDeclared,
  colorMixLawFor,
} from './pigmentStrata.mjs';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

ok('vocabularies and strata record are frozen data', () => {
  assert.deepEqual(COLOR_MIX_LAWS, ['PAINT', 'LIGHT', 'MULTIPLY']);
  assert.ok(Object.isFrozen(COLOR_MIX_LAWS));
  assert.ok(Object.isFrozen(COLOR_MIX_STRATA));
  assert.ok(Object.isFrozen(STRATA_COLOR_MIX_SYSTEMS));
  assert.ok(Object.isFrozen(STRATA_SYSTEM_IDS));
  for (const id of STRATA_SYSTEM_IDS) {
    const entry = STRATA_COLOR_MIX_SYSTEMS[id];
    assert.ok(Object.isFrozen(entry), `${id} entry is frozen`);
    assert.ok(Object.isFrozen(entry.surveyRef), `${id} surveyRef is frozen`);
    assert.ok(typeof entry.note === 'string' && entry.note.length > 0, `${id} carries a note`);
  }
});

ok('every ruled system passes validation and points to a real module in app/src', () => {
  assert.equal(assertAllSystemsDeclared(STRATA_SYSTEM_IDS), true);
  for (const id of STRATA_SYSTEM_IDS) {
    const entry = STRATA_COLOR_MIX_SYSTEMS[id];
    assert.ok(existsSync(join(SRC, entry.module)), `${id}: module ${entry.module} must exist`);
  }
});

ok('explicit PG3 and L1 rulings hold: WET=PAINT, ACCUM/glow/bloom=LIGHT, Riso=MULTIPLY (not spectral)', () => {
  assert.equal(colorMixLawFor('wet-deposits'), 'PAINT');
  assert.equal(STRATA_COLOR_MIX_SYSTEMS['wet-deposits'].spectral, true);

  for (const lightSys of ['accum', 'glow', 'bloom', 'palette-mix-dissolve']) {
    assert.equal(colorMixLawFor(lightSys), 'LIGHT', `${lightSys} is LIGHT`);
    assert.equal(STRATA_COLOR_MIX_SYSTEMS[lightSys].spectral, false, `${lightSys} is not spectral`);
  }

  // Matt, 2026-12-09, ruling L1: Riso overprint is plain multiply, NOT spectral
  assert.equal(colorMixLawFor('riso-overprint'), 'MULTIPLY');
  assert.equal(STRATA_COLOR_MIX_SYSTEMS['riso-overprint'].spectral, false);
  assert.notEqual(colorMixLawFor('riso-overprint'), 'PAINT');

  for (const paintSys of ['wet-over-composite', 'dish-pigment', 'ground-lean', 'dish-creature-drying']) {
    assert.equal(colorMixLawFor(paintSys), 'PAINT', `${paintSys} is PAINT`);
    assert.equal(STRATA_COLOR_MIX_SYSTEMS[paintSys].spectral, true, `${paintSys} is spectral`);
  }
});

ok('PG0 ruled survey refs P2..P9 and L1..L2 are all covered; ambiguous sites A1..A9 stay undeclared', () => {
  const covered = new Set(STRATA_SYSTEM_IDS.flatMap((id) => STRATA_COLOR_MIX_SYSTEMS[id].surveyRef));
  for (const ref of ['P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'L1', 'L2']) {
    assert.ok(covered.has(ref), `PG0 ruled ref ${ref} must be declared in STRATA_COLOR_MIX_SYSTEMS`);
  }
  for (const amb of AMBIGUOUS_PG0_REFS) {
    assert.ok(!covered.has(amb), `ambiguous PG0 ref ${amb} must not be silently declared without Matt's ruling`);
  }
});

ok('fail-closed: an undeclared system or inconsistent entry throws by name', () => {
  assert.throws(
    () => colorMixLawFor('mystery-system'),
    /undeclared colour-mix system: "mystery-system"/,
    'colorMixLawFor refuses undeclared system',
  );
  assert.throws(
    () => assertAllSystemsDeclared([...STRATA_SYSTEM_IDS, 'new-unregistered-pass']),
    /undeclared colour-mix system: "new-unregistered-pass"/,
    'assertAllSystemsDeclared fails on an undeclared system',
  );
  assert.throws(
    () =>
      assertAllSystemsDeclared(['bad'], {
        bad: { id: 'bad', stratum: 'fx', law: 'MULTIPLY', spectral: true, surveyRef: [], module: 'x', note: 'x' },
      }),
    /spectral flag mismatch/,
    'MULTIPLY marked spectral=true is rejected',
  );
  assert.throws(
    () =>
      assertAllSystemsDeclared(['bad'], {
        bad: { id: 'bad', stratum: 'fx', law: 'MAGIC', spectral: false, surveyRef: [], module: 'x', note: 'x' },
      }),
    /invalid law/,
    'unknown law is rejected',
  );
  assert.throws(
    () =>
      assertAllSystemsDeclared(['bad'], {
        bad: { id: 'bad', stratum: 'bogus', law: 'LIGHT', spectral: false, surveyRef: [], module: 'x', note: 'x' },
      }),
    /invalid stratum/,
    'unknown stratum is rejected',
  );
});

ok('PG3 scope: pure data module with no live GL or store imports', () => {
  const src = readFileSync(new URL('./pigmentStrata.mjs', import.meta.url), 'utf8');
  assert.ok(!/^\s*import\s+/m.test(src), 'pigmentStrata.mjs has zero runtime imports');
});

console.log(`pigmentStrata.selfcheck: ${n} checks passed`);
