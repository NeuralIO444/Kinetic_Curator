// filmLean.selfcheck.mjs — #2794 FILM: FILM-off frames draw with lean stages (FILM's u_film tests folded to the
// constants they read at u_film = 0), so software GL stops paying for FILM's branch bodies while FILM is off.
//
// Why: SwiftShader (every CI runner) runs fragment shaders as masked SIMD and executes every branch body, taken or not
// (shaders.mjs, the #2645 note above QUAD_FEATURES). With FILM off, e2e-smoke ran 13.7 min (9 UI specs timing out) against
// main's 7.1; folding the tests in QUAD (#2645's 'film' bit), COMPOSITE and RESOLVE brought the failing specs back to
// main's time (local A/B, 1.7 min both). Pixel parity of the lean stages is the browser goldens' job (they run FILM off,
// so they now run the lean stages); quadLean.selfcheck.mjs A/Bs the QUAD variants on the GPU.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filmFold } from './filmFold.mjs';
import {
  COMPOSITE_FS,
  COMPOSITE_FS_LEAN,
  COMPOSITE_FILM_TESTS,
  QUAD_FS,
  QUAD_FEATURES,
  QUAD_FEATURE_ALL,
  QUAD_FILM_TESTS,
  quadFsVariant,
} from './shaders.mjs';
import { RESOLVE_FS, RESOLVE_FS_LEAN, RESOLVE_FILM_TESTS } from './resolveFs.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const FILM_TOKEN = /u_film\s*(?:>=?|<)\s*0\.5|u_srcFilm\s*>\s*0\.5/;

ok('filmFold replaces each test with its constant and refuses a count that does not match', () => {
  assert.equal(filmFold('a X b X', [['X', 'Y', 2]]), 'a Y b Y');
  assert.throws(() => filmFold('a X b', [['X', 'Y', 2]], 'T'), /filmFold\(T\): "X" found 1x, expected 2x/);
});

for (const [name, full, lean, tests] of [
  ['COMPOSITE', COMPOSITE_FS, COMPOSITE_FS_LEAN, COMPOSITE_FILM_TESTS],
  ['RESOLVE', RESOLVE_FS, RESOLVE_FS_LEAN, RESOLVE_FILM_TESTS],
]) {
  ok(
    `${name}: the lean stage is the full one with every FILM test read as its u_film = 0 constant, and nothing else`,
    () => {
      assert.ok(!FILM_TOKEN.test(lean), `${name} lean still tests FILM`);
      assert.ok(FILM_TOKEN.test(full), `${name} full keeps FILM's tests`);
      let expect = full;
      for (const [test, constant] of tests) expect = expect.split(test).join(constant);
      assert.equal(lean, expect);
      for (const [test, constant] of tests) {
        // the constant is what the test reads with the uniform at 0
        assert.equal(constant, test.includes('<') ? 'true' : 'false', `${test} at 0`);
      }
      assert.ok(full.split('\n').filter((l) => FILM_TOKEN.test(l)).length > 0);
    },
  );
}

ok(
  "QUAD: 'film' is the last feature bit (earlier bits unchanged); the bit clear folds FILM, the bit set keeps it",
  () => {
    assert.equal(QUAD_FEATURES[QUAD_FEATURES.length - 1], 'film');
    assert.deepEqual(QUAD_FEATURES.slice(0, 7), ['dist', 'hands', 'plate', 'wash', 'stipple', 'eng', 'sun']);
    const film = 1 << QUAD_FEATURES.indexOf('film');
    assert.ok(!FILM_TOKEN.test(quadFsVariant(QUAD_FEATURE_ALL & ~film)));
    assert.equal(quadFsVariant(QUAD_FEATURE_ALL), QUAD_FS);
    let expect = QUAD_FS;
    for (const [test, constant] of QUAD_FILM_TESTS) expect = expect.split(test).join(constant);
    assert.equal(quadFsVariant(QUAD_FEATURE_ALL & ~film), expect);
  },
);

ok('the renderer: FILM-off frames pick the lean pair, FILM-on the full; the playback table re-keys on the swap', () => {
  const src = readFileSync(new URL('./renderer.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("buildFilmLean('composite', COMPOSITE_FS_LEAN) || compFull"), 'lean composite, full fallback');
  assert.ok(src.includes("buildFilmLean('resolve', RESOLVE_FS_LEAN) || resFull"), 'lean resolve, full fallback');
  assert.ok(src.includes('compProg = filmOn ? compFull : compLean;'));
  assert.ok(src.includes('resProg = filmOn ? resFull : resLean;'));
  assert.ok(src.includes('compU = filmOn ? compUFull : compULean;'));
  const at = src.indexOf('filmOn = !!contract.film;');
  assert.ok(
    at > 0 && src.slice(at, at + 400).includes('selectFilmProgs();'),
    'picked right after the frame sets filmOn',
  );
  assert.ok(
    src.includes('const quadProg = quadProgFor(quadFeatureMask(data, sun, hands, filmOn, isLive));'),
    'QUAD reads the film bit',
  );
  assert.ok(src.includes('if (!compU || compUProg !== b.progs.composite) {'), 'playback locations follow the program');
});

ok('a FILM frame composites lean where nothing converts, and works its curve out once when FXAA is on', () => {
  const src = readFileSync(new URL('./renderer.mjs', import.meta.url), 'utf8');
  assert.ok(
    src.includes("if (prog === compFull && !blend && !Number(hueRotate) && !srcFilm && mask?.mode !== 'luma') {"),
    'every case that converts keeps the full stage',
  );
  assert.equal(src.split('filmDisplay(').length - 1, 3, 'one pass: made once, used by the present and the readback');
});

console.log(`filmLean selfcheck: ${n} passed`);
