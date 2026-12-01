// node src/state/pendingMark.selfcheck.mjs
//
// #2493 (A15) slice 2 — Matt's ruling (2026-11-26), option 1: PENDING MARK
// on the target tile. Slice 1 (layoutPress.selfcheck) proved the layout
// press's lag is the ruled MIX dissolve and the pressed chip truthfully
// names the committed layout until commit — but the press had no pending
// indication, so the standing pressed tile read as "my click didn't take".
//
// This pin covers the fix (state/pendingTiles.mjs, a pure derivation from
// the standing voiceMix, wired into the layout tiles + the MOTION shelf
// through TeaMatrix's pendingId):
//   • the mark appears on the TARGET tile while the dissolve is in flight;
//   • the pressed state stays on the COMMITTED layout/motion until commit;
//   • the mark clears on commit AND on cancel AND on retarget (it moves);
//   • scope: layout + MOTION tiles only — a voice dissolve (targetVoiceId
//     set) never marks a tile, because the voice chip already names its
//     target at press via activeVoiceId (slice-1 QA correction).
// The mark derives from voiceMix alone, so every exit from the mix —
// commit, ✕ cancel, any clearing write, a retargeting press — kills or
// moves it with no extra bookkeeping; these groups drive the real store
// through each of those exits.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { useStore } from './store.js';
import { pendingLayoutId, pendingMotionId, pendingTileTargets } from './pendingTiles.mjs';
import { MOTION_MODES, isMotionActive } from '../data/voices.js';

const S = () => useStore.getState();
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

function reset() {
  useStore.setState({ voiceMix: null, running: true, lockedParams: {}, activeVoiceId: null });
}
function commitMode(id) {
  reset();
  if (S().layoutParams.mode !== id) {
    S().loadStubMode(id);
    assert.ok(S().voiceMix, `commitMode(${id}): a mix opens`);
    S().commitVoiceMix();
  }
  assert.strictEqual(S().layoutParams.mode, id, `commitMode(${id}) lands`);
  reset();
}
function commitMotion(id) {
  reset();
  const target = MOTION_MODES.find((m) => m.id === id);
  if (!isMotionActive(S().layoutParams, target)) {
    S().loadMotion(id);
    assert.ok(S().voiceMix, `commitMotion(${id}): a mix opens`);
    S().commitVoiceMix();
  }
  assert.ok(isMotionActive(S().layoutParams, target), `commitMotion(${id}) lands`);
  reset();
}
const committedMotionId = () => MOTION_MODES.find((m) => isMotionActive(S().layoutParams, m))?.id;

// ── 1. No mix, no mark ───────────────────────────────────────────────────
ok('idle: with no dissolve in flight, no tile wears the mark', () => {
  reset();
  assert.deepStrictEqual(pendingTileTargets(S()), { layoutId: null, motionId: null });
});

// ── 2. Layout: mark on the target, pressed stays on the committed ───────
ok('layout press: the mark names the target while pressed stays on the committed layout', () => {
  commitMode('voronoi-cells');
  S().loadStubMode('grid');
  assert.ok(S().voiceMix, 'the press opens the dissolve');
  assert.strictEqual(pendingLayoutId(S()), 'grid', `pending mark is on grid (got ${pendingLayoutId(S())})`);
  assert.strictEqual(
    S().layoutParams.mode,
    'voronoi-cells',
    'the committed mode — what aria-pressed derives from — still names voronoi-cells',
  );
  assert.strictEqual(pendingMotionId(S()), null, 'a layout press marks no MOTION tile');
});

ok('layout commit: the mark clears and pressed moves to the target in the same landing', () => {
  // State continues: grid dissolve in flight from voronoi-cells.
  S().commitVoiceMix();
  assert.strictEqual(S().voiceMix, null, 'the mix settled');
  assert.strictEqual(pendingLayoutId(S()), null, 'no pending mark after commit');
  assert.strictEqual(S().layoutParams.mode, 'grid', 'pressed now names grid — the commit moved it');
});

ok('layout cancel: the ✕ exit kills the mark and pressed never moved', () => {
  commitMode('voronoi-cells');
  S().loadStubMode('grid');
  assert.strictEqual(pendingLayoutId(S()), 'grid', 'mark stands while in flight');
  S().cancelVoiceMix();
  assert.strictEqual(S().voiceMix, null, 'cancel cleared the mix');
  assert.strictEqual(pendingLayoutId(S()), null, 'the mark dies on cancel');
  assert.strictEqual(S().layoutParams.mode, 'voronoi-cells', 'committed layout untouched by the cancelled press');
});

ok('layout retarget: a second press moves the mark to the new target; the old target is unmarked', () => {
  commitMode('voronoi-cells');
  S().loadStubMode('grid');
  assert.strictEqual(pendingLayoutId(S()), 'grid', 'first target marked');
  S().loadStubMode('rails');
  assert.strictEqual(pendingLayoutId(S()), 'rails', `the mark moved to rails (got ${pendingLayoutId(S())})`);
  assert.strictEqual(S().layoutParams.mode, 'voronoi-cells', 'pressed still names the committed layout');
  S().commitVoiceMix();
  assert.strictEqual(S().layoutParams.mode, 'rails', 'the retargeted press is the one that lands');
  assert.strictEqual(pendingLayoutId(S()), null, 'no mark survives the landing');
});

ok('layout scrub hold: the mark stands for as long as the performer holds the dissolve', () => {
  commitMode('grid');
  S().loadStubMode('rails');
  S().setVoiceMixT(0.5);
  assert.strictEqual(S().voiceMix.auto, false, 'the scrub holds the mix');
  assert.strictEqual(pendingLayoutId(S()), 'rails', 'a held dissolve is still in flight — the mark stands');
  S().cancelVoiceMix();
  assert.strictEqual(pendingLayoutId(S()), null, 'and it dies when the held mix is cancelled');
});

// ── 3. MOTION: the same law on the motion shelf ──────────────────────────
ok('motion press: the mark names the target motion while the lit chip stays on the committed motion', () => {
  commitMotion('still');
  assert.strictEqual(committedMotionId(), 'still', 'precondition: still is the committed motion');
  S().loadMotion('flock');
  assert.ok(S().voiceMix, 'the press opens the dissolve');
  assert.strictEqual(pendingMotionId(S()), 'flock', `pending mark is on flock (got ${pendingMotionId(S())})`);
  assert.strictEqual(committedMotionId(), 'still', 'the committed motion — the lit chip — still names still');
  assert.strictEqual(pendingLayoutId(S()), null, 'a motion press marks no layout tile');
});

ok('motion commit + cancel + retarget: the mark follows the mix, exactly like layout', () => {
  // Commit exit.
  S().commitVoiceMix();
  assert.strictEqual(pendingMotionId(S()), null, 'no pending mark after commit');
  assert.strictEqual(committedMotionId(), 'flock', 'the committed motion moved to flock at commit');
  // Cancel exit.
  S().loadMotion('orbit');
  assert.strictEqual(pendingMotionId(S()), 'orbit', 'mark stands on the new press');
  S().cancelVoiceMix();
  assert.strictEqual(pendingMotionId(S()), null, 'the mark dies on cancel');
  assert.strictEqual(committedMotionId(), 'flock', 'committed motion untouched by the cancelled press');
  // Retarget exit.
  S().loadMotion('orbit');
  S().loadMotion('drift');
  assert.strictEqual(pendingMotionId(S()), 'drift', `the mark moved to drift (got ${pendingMotionId(S())})`);
  S().commitVoiceMix();
  assert.strictEqual(committedMotionId(), 'drift', 'the retargeted motion lands');
  assert.strictEqual(pendingMotionId(S()), null, 'no mark survives the landing');
});

// ── 4. Scope: voice dissolves never mark a tile ──────────────────────────
ok('voice press: excluded — a voice dissolve marks neither a layout nor a MOTION tile', () => {
  commitMode('fibonacci');
  S().loadVoice('swarm');
  const mix = S().voiceMix;
  assert.ok(mix, 'the voice press opens its dissolve');
  assert.strictEqual(mix.targetVoiceId, 'swarm', 'the mix is a voice’s road (targetVoiceId set)');
  assert.strictEqual(S().activeVoiceId, 'swarm', 'the voice chip names its target at press — why voices are excluded');
  assert.strictEqual(mix.to.params.mode, 'swarm', 'the voice target does carry a different mode…');
  assert.notStrictEqual(mix.to.params.mode, S().layoutParams.mode, '…than the committed layout');
  assert.deepStrictEqual(
    pendingTileTargets(S()),
    { layoutId: null, motionId: null },
    'yet no tile wears the pending mark for a voice dissolve (ruling scope: layout + MOTION presses only)',
  );
  S().cancelVoiceMix();
});

// ── 5. Source pins: the wiring ships the derivation, pressed untouched ───
ok('wiring: TeaMatrix renders pending as a class + data mark, never as pressed', () => {
  const tea = read('../panels/build/te/TeaMatrix.jsx');
  assert.ok(
    tea.includes('pendingId = null'),
    'TeaMatrix takes an optional pendingId (every other matrix is unaffected)',
  );
  assert.ok(tea.includes('const selected = id === value;'), 'selection is still exactly the committed value');
  assert.ok(tea.includes('aria-pressed={selected}'), 'aria-pressed is still that selection, nothing else');
  assert.ok(tea.includes("pending ? ' pending' : ''"), 'the pending tile wears the .pending class');
  assert.ok(
    tea.includes("data-pending={pending ? 'true' : undefined}"),
    'the pending tile carries data-pending for probes',
  );
  assert.ok(tea.includes('!selected && pendingId != null'), 'a tile that is pressed is never also pending');
});

ok('wiring: layout tiles + MOTION shelf feed the derivation; voice shelves do not', () => {
  const tiles = read('../panels/layout/CompositionTiles.jsx');
  assert.ok(tiles.includes('pendingLayoutId'), 'CompositionTiles derive the layout pending target');
  assert.ok(
    tiles.includes('pendingId={tileValueFor(pendingId)}'),
    'CompositionTiles hand it to the matrix (#2608: a hidden target marks MORE ▸)',
  );
  assert.ok(
    tiles.includes('value={tileValueFor(mode)}'),
    'the matrix value is still the committed mode (#2608: via its tile, or MORE ▸)',
  );
  const motion = read('../panels/layout/MotionShelf.jsx');
  assert.ok(motion.includes('pendingMotionId'), 'MotionShelf derives the MOTION pending target');
  assert.ok(motion.includes('pendingId={pendingId}'), 'MotionShelf hands it to the matrix');
  for (const [name, src] of [['VoiceTiles', read('../panels/layout/VoicesShelf.jsx')]]) {
    assert.ok(!src.includes('pendingId'), `${name} carries no pending mark — voice chips are out of scope`);
  }
  const css = read('../styles/panels.css');
  assert.ok(css.includes('.te-cell.pending'), 'panels.css carries the pending treatment');
  assert.ok(css.includes('@keyframes te-pending-blink'), 'the pending corner mark blinks');
});

console.log(`pendingMark.selfcheck: ok (${n} groups)`);
