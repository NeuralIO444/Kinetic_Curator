// node src/state/kineticScope.selfcheck.mjs
// #1772 follow-up — the START pill cycles OFF → WEAK → MED → KOZ and is the ceiling over every KINETIC tap. Pins the
// cycle and legacy reads, the decks and readout per state, and — through the real store — that each state's taps deal
// only from its decks: OFF a curated 4-shape set + the 33 looks + 19 voices, WEAK the whole library with the same
// looks/voices, MED/KOZ the 69/72; the curator's cap is the same everywhere; and
// WEAK/MED's launch opener is one look + voice pass in ONE undo entry.
// #2452 re-pin (cause: Matt's law — hit it a lot, it changes more, not less): the decks no longer carry a chaos
// gate at all, and hammering breaks into CHAOS at every state; what the scope still governs is deck SIZE.
import assert from 'node:assert/strict';
import { useStore } from './store.js';
import {
  SCOPE_CYCLE,
  SCOPE_LABEL,
  sanitizeScope,
  nextScope,
  scopeDecks,
  deckReadout,
  CURATED_SETS,
} from './kineticScope.mjs';
import { paramDiff, NUDGE_MAX_KEYS, nudgeWithinCap } from './kineticSweep.mjs';
import { chapterScopeDeck } from './chapterWalk.mjs';
import { routeKineticTapHeat } from '../panels/layout/kineticHeat.mjs';
import { STYLE_LOOKS } from '../data/styleLooks.js';
import { VOICE_DECK } from '../data/voiceDeck.js';

const S = () => useStore.getState();
const on = () => Object.keys(S().enabledAssets || {}).filter((k) => S().enabledAssets[k]);

// 1. the cycle, the labels, the legacy values
assert.deepEqual(SCOPE_CYCLE, ['off', 'weak', 'med', 'koz']);
assert.deepEqual(SCOPE_CYCLE.map(nextScope), ['weak', 'med', 'koz', 'off'], 'tap advances and wraps');
assert.ok(
  SCOPE_CYCLE.every((m) => SCOPE_LABEL[m].length <= 4),
  'deadpan labels, ≤4 chars',
);
assert.equal(sanitizeScope('fixed'), 'off');
assert.equal(sanitizeScope('chaos'), 'koz');
assert.equal(sanitizeScope(undefined), 'koz');
assert.equal(nextScope('fixed'), 'weak', "a legacy FIXED pill's next tap is WEAK");

// 2. decks + the honest readout
assert.deepEqual(deckReadout('off'), { assets: 49, looks: 33, voices: 19 }, "OFF: today's smallest decks");
assert.deepEqual(deckReadout('weak').looks, 33);
assert.ok(deckReadout('weak').assets > 250, 'WEAK: the whole library');
assert.deepEqual(deckReadout('med'), { ...deckReadout('weak'), looks: 89, voices: 91 }); // + 6 HYPE Looks · #2107 re-pin: looks 69 → 81 and voices 72 → 91 (techno, pixel, organic) · #1854 re-pins: MED mirrors the full libraries — looks 64 → 69 (the Marks group) and voices 64 → 72 (the Marks voice family, ruled into the same slice by Matt, 2026-10-31); the counts are observed from the decks, not caps · #2252 re-pin: looks 81 → 82 (+ SLIT SCAN) · #2771 re-pin: looks 82 → 83 (+ NEO BRUTALISM)
assert.deepEqual(deckReadout('koz'), deckReadout('med'));
assert.equal(CURATED_SETS.length, 19);
const styleIds = new Set(STYLE_LOOKS.map((l) => l.id));
assert.ok(!scopeDecks('weak').looks.some((l) => styleIds.has(l.id)), 'WEAK deals no S4 style look');
assert.ok(!scopeDecks('weak').voices.some((v) => v.kind === 'family'), 'WEAK deals no S5 family voice');
assert.ok(
  SCOPE_CYCLE.every((m) => !('chaos' in scopeDecks(m))),
  '#2452: no deck carries a chaos gate — the breakthrough is the heat law, at every state',
);
assert.deepEqual(
  SCOPE_CYCLE.map((m) => scopeDecks(m).launch),
  ['factory', 'open', 'open', 'roll'],
);

// 3. hammering: CHAOS at every state (#2452 — the router takes no scope gate; the decks above size what
//    the breakthrough deals, they no longer cap whether it fires)
const hammer = () => {
  let run = { heat: 0, taps: 0, lastTapAt: 0 };
  let now = 1e6;
  const out = [];
  for (let i = 0; i < 6; i++) {
    now += i === 0 ? 5000 : 300;
    run = routeKineticTapHeat(run, now);
    out.push(run.layer);
  }
  return out;
};
assert.deepEqual(
  hammer(),
  ['look', 'voice', 'chaos', 'chaos', 'chaos', 'chaos'],
  'hammering breaks into chaos — the same table at OFF, WEAK, MED and KOZ',
);

// 4. through the store: each state's taps deal only from its decks; the curator cap is the same everywhere
// #1855 re-pin (cause: BOOK S2, issue #1855 scope item 2): a cold flip no longer deals from the scope deck
// directly — it lands in a chapter and deals from the chapter ∩ the scope deck, re-dealing at the nearest
// wider scope when the chapter has no deck at the performer's scope. The invariant below is that S2 form:
// every deal resolves inside the standing chapter's effective deck. The pre-S2 readings survive exactly
// where they still hold — a Now landing at OFF deals one curated set + the 33 looks + the 19 voices.
const setKeys = new Set(CURATED_SETS.map((s) => s.join('|')));
const smallVoices = new Set(scopeDecks('off').voices.map((v) => v.id));
const smallLooks = new Set(scopeDecks('off').looks.map((l) => l.id));
for (const m of SCOPE_CYCLE) {
  S().setStartupMode(m);
  for (let i = 0; i < 25; i++) {
    S().kineticLookPass();
    const landing = S().kineticLanding;
    assert.ok(landing, `${m}: the cold tap landed in a chapter`);
    const eff = chapterScopeDeck(landing.chapterId, landing.dealtScope);
    assert.ok(
      eff.looks.some((l) => l.id === S().layoutParams.composition),
      `${m}: the dealt look is inside ${landing.chapterId} ∩ ${landing.dealtScope}`,
    );
    // #2037 re-pin: a KINETIC press can also BIRTH — a stage-born child's tile stands enabled over
    // the dealt pool, lawfully outside the chapter deck. The deck invariant governs the DEAL, so it
    // is asserted on the dealt ids (on() minus the standing stage-birth tiles), and every enabled
    // id the deck does not explain must be exactly one of those tiles — nothing else may ride along.
    const birthTiles = new Set((S().stageBirths || []).map((b) => b.tile.id));
    // #2614 re-pin: an empty shape shelf now deals the Look's first style's constructs on every press — their banked
    // tiles (`user:cn-<hex>`) stand enabled over the dealt pool too, lawfully outside the chapter deck, like a birth.
    const isDealtConstruct = (id) => /^user:cn-[0-9a-f]{8}$/.test(id);
    const dealt = on().filter((id) => !birthTiles.has(id) && !isDealtConstruct(id));
    if (eff.poolKind === 'sets') {
      assert.ok(setKeys.has(dealt.join('|')), `${m}: the pool is one curated 4-shape set, got ${dealt}`);
    } else {
      const effIds = new Set(eff.records.map((r) => r.id));
      assert.ok(
        dealt.every((id) => effIds.has(id)),
        `${m}: the pool is inside ${landing.chapterId} ∩ ${landing.dealtScope}`,
      );
    }
    assert.ok(
      on().every((id) => dealt.includes(id) || birthTiles.has(id) || isDealtConstruct(id)),
      `${m}: an enabled id is either dealt, a stage-born child's tile or a dealt construct tile`,
    );
    if ((m === 'off' || m === 'weak') && landing.chapterId === 'now') {
      assert.equal(landing.redealt, false, `${m}: Now deals at the performer's scope, no re-deal`);
      assert.ok(smallLooks.has(S().layoutParams.composition), `${m}: a look from the original 33`);
    }
    if ((m === 'off' || m === 'weak') && landing.chapterId !== 'now')
      assert.deepEqual(
        { s: landing.dealtScope, r: landing.redealt },
        { s: 'med', r: true },
        `${m}: ${landing.chapterId} has no deck here — re-dealt at MED, confessed`,
      );
    S().kineticVoicePass();
    assert.ok(
      eff.voices.some((v) => v.id === S().kineticVoiceId),
      `${m}: the dealt voice is inside ${landing.chapterId} ∩ ${landing.dealtScope}`,
    );
    if ((m === 'off' || m === 'weak') && landing.chapterId === 'now')
      assert.ok(smallVoices.has(S().kineticVoiceId), `${m}: a voice from the 19`);
    const before = { ...S().layoutParams };
    S().kineticCuratorPass();
    const moves = S().kineticNudge.moves;
    assert.ok(moves.length <= NUDGE_MAX_KEYS && moves.every((x) => nudgeWithinCap(x.key, x.from, x.to)), `${m}: cap`);
    // #1918 re-pin (cause: ruling 1 — every KINETIC press re-deals the FIELD poem): the nudge record names the
    // curator's axes; the poem is no axis of the pass (poets/poemRow.selfcheck.mjs measures its deal).
    const axes = paramDiff(before, S().layoutParams).filter((k) => k !== 'fieldForm');
    assert.deepEqual(axes, moves.map((x) => x.key).sort());
  }
}
assert.ok(VOICE_DECK.length === 91); // #2107: + 19 (techno, pixel, organic) · #1854: 64 + the 8 Marks family voices

// 5. WEAK / MED's launch opener: one look + voice pass, ONE undo entry
for (const m of ['weak', 'med']) {
  S().setStartupMode(m);
  while (S().historyUndoStack.length > 10) S().undo(); // under UNDO_MAX_DEPTH, so the count is honest
  const depth = S().historyUndoStack.length;
  const comp = S().layoutParams.composition;
  const voice = S().kineticVoiceId;
  S().kineticOpenPass();
  assert.equal(S().historyUndoStack.length, depth + 1, `${m}: the opener is one undo entry`);
  assert.notEqual(S().layoutParams.composition, comp, `${m}: the opener deals a look`);
  assert.notEqual(S().kineticVoiceId, voice, `${m}: the opener deals a voice`);
  S().undo();
  assert.equal(S().layoutParams.composition, comp, `${m}: one undo takes the opener back`);
}
S().setStartupMode('koz');

console.log(
  'kineticScope.selfcheck: ok (#1772 — OFF/WEAK/MED/KOZ cycle, decks + readout, one-undo opener; #2452 — chaos at every scope)',
);
