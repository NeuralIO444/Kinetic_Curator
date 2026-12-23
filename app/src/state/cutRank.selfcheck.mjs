// node src/state/cutRank.selfcheck.mjs
// #2362 slice B — the ranker binding at LOIS's cut (shape 1, Matt's ruling 2026-12-11):
// when LOIS cuts, she enumerates the re-deal pool as candidate re-deals, the unchanged
// ranker (curator/tasteHead.js) orders their moves, and the re-deal carrying the
// top-ranked move is dealt. This suite pins the three laws the ruling carries:
//
//   1. THE EARN-IN GATE (ruling 4). Below the bar the head does not exist and the cut's
//      outcome is IDENTICAL to the pre-slice single RNG pick. Pinned against a golden
//      harvested from the pre-change tree (seed 3079, recorded below): same recorded
//      state, same dice — the same killed look, the same chosen look, the same landed
//      params byte for byte, the same dealt pool.
//   2. THE REPLAY LAW. The ranked choice derives only from recorded state and the
//      recorded dice: the gate-open scenario is replayed from its recorded inputs
//      (reset state + the dice stream + the taste) 15 times and lands on the identical
//      chosen re-deal every time; the helper's winner is likewise a pure function of
//      (taste, candidates) recomputed from the round's own record.
//   3. THE GATE BINDS WHEN OPEN. With a synthetic earned-in LOIS head (the slice-2
//      fixture shape), the cut takes the ranker's top candidate — not the RNG pick the
//      same recorded state produces with the gate shut.
//
// The store is driven through the real actions (roundWiring's road) under a stubbed
// Math.random: the stub IS the recorded dice — every draw the scenario makes is logged,
// and the voice pass at the cut is recomputed from the log for the cross-check.
import assert from 'node:assert/strict';
import { byOldNames } from '../data/assets/assets-redrawn.js';
import { useStore } from './store.js';
import { chapterScopeDeck } from './chapterWalk.mjs';
import { voicePass } from './kineticSweep.mjs';
import { cutRedealCandidates, rankedCutLook } from './cutRank.mjs';
import { rankPersonaAdjustments, personaAdjustGateState, makePersonaAdjustScorer } from '../curator/tasteHead.js';
import { importTaste, clearTaste } from '../curator/tasteStore.js';
import { PERSONA_ADJUST_FEATURES_VERSION } from '../curator/personaAdjustFeatures.mjs';
import { FEATURES_VERSION } from '../curator/recipeFeatures.js';

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const S = () => useStore.getState();
const clone = (x) => JSON.parse(JSON.stringify(x));
const INITIAL = {
  layoutParams: clone(S().layoutParams),
  layers: clone(S().layers),
  enabledAssets: clone(S().enabledAssets),
  paletteId: S().paletteId,
  paletteOverrides: clone(S().paletteOverrides),
  seed: S().seed,
};
const reset = () =>
  useStore.setState({
    ...clone(INITIAL),
    startupMode: 'koz',
    kineticChapterId: null,
    kineticChapterVisits: {},
    kineticLanding: null,
    kineticRound: null,
    kineticNotch: null,
    kineticVoiceId: null,
    armedMode: null,
    armedMotion: null,
    lockedParams: {},
    poemDeal: 0,
    kineticBirthPress: 0,
    stageDealPress: 0,
    stageBirths: [],
    creatureRecords: [],
    constructRecords: [],
  });

// ── the synthetic earned-in head (slice-2 fixture shape): one split on direction —
// a raise scores sigmoid(2) ≈ 0.881, everything else sigmoid(−2) ≈ 0.119.
const loisHead = () => ({
  objective: 'binary:logistic',
  baseScore: 0,
  fidelity: 0.5,
  fitOn: 250,
  features: ['direction'],
  trees: [{ f: 0, op: '=', v: 'raise', y: { leaf: 2 }, n: { leaf: -2 }, gain: 1 }],
});
const tasteWithAdjust = (loisEntry) => ({
  kind: 'kc-taste',
  version: 1,
  featuresVersion: FEATURES_VERSION,
  model: 'fixture',
  dims: 0,
  trainedAt: '',
  labels: { likes: 0, passes: 0 },
  head: { terms: {}, num: {}, bias: 0, fidelity: 0 },
  ...(loisEntry
    ? {
        adjust: {
          lois: {
            version: 1,
            kind: 'lois',
            head: loisHead(),
            labeledRows: 250,
            heldOut: 0.5,
            trainedAt: '2026-12-06',
            featuresVersion: PERSONA_ADJUST_FEATURES_VERSION,
            ...loisEntry,
          },
        },
      }
    : {}),
});
const EARNED_IN = tasteWithAdjust({});
const BELOW_BAR = tasteWithAdjust({ labeledRows: 199 });

/**
 * Drive look/voice passes under a recorded dice stream until LOIS spends a cut.
 * `taste` (raw, unvalidated) is imported only around each voice pass, so the look
 * passes and the walk run taste-free in both arms. Returns the cut's full record:
 * the round, the landed outcome, and the recorded inputs at the cut (the pre-pass
 * state snapshot and the dice log position the voice pass started from).
 */
function runScenario(seed, taste) {
  const log = [];
  const stream = mulberry32(seed);
  const realRandom = Math.random;
  Math.random = () => {
    const v = stream();
    log.push(v);
    return v;
  };
  try {
    clearTaste();
    reset();
    for (let round = 0; round < 60; round++) {
      S().kineticLookPass();
      const snap = clone({ ...S() });
      const diceAt = log.length;
      if (taste) {
        const r = importTaste(taste);
        assert.ok(r.ok, 'the fixture taste imports');
      }
      S().kineticVoicePass();
      if (taste) clearTaste();
      const r = S().kineticRound;
      if (r?.cut) {
        return {
          killed: r.cut.before?.lookId ?? null,
          pool: [...r.deal.pool],
          chosen: r.deal.lookId,
          chapterId: r.chapterId,
          dealtScope: r.deal.dealtScope,
          cutJson: JSON.stringify(r.cut),
          layoutParamsJson: JSON.stringify(S().layoutParams),
          enabledAssets: Object.keys(S().enabledAssets || {}).sort(),
          snap,
          diceAt,
          log,
        };
      }
    }
    return null;
  } finally {
    Math.random = realRandom;
    clearTaste();
  }
}

/** The voice pass's dealt params at the cut, recomputed from the recorded dice —
 * the same chapter-scoped voice deck the live pass read, the dice log played back
 * from the exact position the pass started at. */
function dealtAtCut(rec) {
  let j = rec.diceAt;
  const playback = () => rec.log[j++];
  const voices = chapterScopeDeck(rec.chapterId, rec.dealtScope).voices;
  return voicePass(rec.snap, playback, { deck: voices }).layoutParams;
}

/** A raw fixture taste, validated through the store's own door. */
function validated(raw) {
  const r = importTaste(raw);
  assert.ok(r.ok, 'the fixture taste imports');
  const t = r.taste;
  clearTaste();
  return t;
}

/** The helper's winner from the round's own recorded inputs. */
function winnerFromRecord(rec, taste) {
  const deck = chapterScopeDeck(rec.chapterId, rec.dealtScope);
  const byId = new Map(deck.looks.map((l) => [l.id, l]));
  const pool = rec.pool.map((id) => byId.get(id)).filter(Boolean);
  assert.equal(pool.length, rec.pool.length, 'every recorded pool look is in the deck at the recorded scope');
  const dealtParams = dealtAtCut(rec);
  return rankedCutLook(taste, { state: rec.snap, dealtParams, pool, deck });
}

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

// ── scan mode (development): print shut vs open chosen per seed ─────────────────────
if (process.env.CUTRANK_SCAN) {
  for (let seed = 3000; seed < 3120; seed++) {
    const shut = runScenario(seed, null);
    if (!shut) continue;
    const open = runScenario(seed, EARNED_IN);
    console.log(
      `seed ${seed}: killed=${shut.killed} pool=${shut.pool.join('/')} shut=${shut.chosen} open=${open?.chosen} same=${shut.chosen === open?.chosen}`,
    );
  }
  process.exit(0);
}

const SEED = 3079;

// ── law 1: gate shut is the pre-slice cut, byte for byte ────────────────────────────
// Golden harvested from the pre-change tree (the runRound pick before slice B) under
// this suite's own scenario: seed 3079, chapter 'engraving', scope 'koz'.
// Re-pinned 2026-12-15 for the #2770 stand-down law (PR #2864): the golden's landed
// params carried a previous Look's accumulation keys (true / 8 / 0.04) leaked into a
// deal whose Look declares none; under the completed law they stand down to the
// defaults (false / 5.4 / 0). Every other byte is unchanged.
// Re-pinned 2026-12-22 for the layout rulings (#2931): this deal lands on PACK, so it carries `layoutLaw: 1` at the end.
// Every other byte is unchanged.
const GOLDEN = {
  killed: 'etched-colony',
  pool: ['kunstformen', 'specimen-drawer', 'copperplate'],
  chosen: 'kunstformen',
  enabledAssets: ['hae_ammonite_01', 'hae_ciliate_01', 'hae_siphonophore_01', 'hae_tendril_01'],
  cutJson:
    '{"reason":"Too close to the pile. Habit.","gate":"originality","value":0.1315573394291466,"limit":0.22,"before":{"chapterId":"engraving","lookId":"etched-colony","voiceId":"radiolaria","dealtScope":"koz","redealt":false,"pool":["kunstformen","etched-colony","specimen-drawer","copperplate"]},"after":{"chapterId":"engraving","lookId":"kunstformen","voiceId":"radiolaria","dealtScope":"koz","redealt":true,"pool":["kunstformen","specimen-drawer","copperplate"]}}',
  layoutParamsJson:
    '{"composition":"kunstformen","mode":"circlepack","count":70,"scale":{"x":[0.6,2.4],"y":[0.6,2.4]},"rotate":[-20,20],"alpha":[80,100],"zTiers":2,"jitter":0,"density":76,"bleed":false,"mirror":"off","overlap":false,"glass":false,"blendMode":"normal","hueRotate":0,"paletteShift":"auto","accumulation":false,"accumulationFade":5.4,"trail":"accum","echoes":0,"leaveFade":0,"tunnelFade":0,"prismFade":0,"flowFade":0,"accumulationOptics":0,"accumulationTunnel":0,"accumulationPrism":0,"accumulationFlow":0,"accumulationWetness":0,"phylloDivergence":0,"lsysDepth":4,"lsysAngle":25,"growthRate":3,"growthBranch":0.8,"colonizeInfluence":120,"colonizeKill":12,"colonizeBranch":0.4,"colonizeStep":8,"streamlineTraces":42,"streamlineSteps":180,"streamlineStep":6,"noiseFreq":0.005,"noiseSpeed":0.35,"displacement":0,"brushSize":24,"brushSpacing":0.5,"fieldScale":0.004,"trailCount":6,"wobbleAmp":0,"wobbleFreq":0.5,"particleCount":150,"swarmCohesion":0.6,"gravityWells":1,"damping":0.95,"body":3,"flap":0.35,"creatures":0,"kinemeRate":1,"rotateSpin":0,"groundLean":0,"groundNudge":0,"groundShadow":0,"groundSnap":0,"weatherAir":0,"kinemeBreath":0.3,"kinemeDrift":0.5,"kinemePulse":0,"kinemePaletteBreath":0.12,"kinemePattern":"DRIFT","transport":"still","transportLeash":112,"transportFlow":0.8,"transportPath":"orbit","transportSpeed":1,"transportRadius":140,"transportSurge":0,"transportParallax":0,"kinemeBrushWobble":0,"kinemeBoilFps":8,"squash":0,"crooked":0,"spectrumMap":0,"spectrumScale":0,"spectrumDisplace":0,"spectrumColour":0,"tight":0.55,"wind":0.6,"symmetry":"none","behave":"orbit","behaveSep":null,"behaveAli":null,"behaveCoh":null,"behaveSepR":null,"behaveAliR":null,"behaveCohR":null,"behaveWind":null,"behaveOrbit":null,"behaveAttract":null,"material":"plate","glassAlpha":0.78,"plateRadius":1.05,"plateCenterX":0.36,"plateCenterY":0.3,"washStrength":1,"washSpread":1,"stippleDotScale":2.5,"metabolism":0,"breath":0.1,"graze":0,"contactRadius":0,"contactRestitution":0.5,"contactRepel":0,"contactMode":"none","collideMask":4294967295,"dishTempo":0,"dish":true,"ecology":false,"audioModDepth":0.65,"audioScaleMod":0.45,"audioAlphaMod":0.25,"audioAttackMs":25,"audioDecayMs":320,"audioResponse":"exponential","audioSwell":1,"lifeDrift":0.2,"parallax":0,"fieldMapField":"off","fieldMapChannel":"off","fieldMapAmount":0,"fieldMapCurve":"smooth","layoutLaw":1}',
};

const shut = runScenario(SEED, null);
ok('the scenario lands a cut with the gate shut (no taste at all — today’s standing state)', () => {
  assert.ok(shut, 'a cut landed within 60 rounds');
  assert.equal(personaAdjustGateState(null).lois.earnedIn, false, 'no taste: the gate reads shut');
});

ok('law 1 — gate shut, the cut is the pre-slice single pick, byte for byte (golden)', () => {
  assert.equal(shut.killed, GOLDEN.killed);
  assert.deepEqual(shut.pool, GOLDEN.pool);
  assert.equal(shut.chosen, GOLDEN.chosen, 'the same look is dealt');
  assert.deepEqual(byOldNames(shut.enabledAssets), GOLDEN.enabledAssets, 'the same asset pool is dealt');
  assert.equal(shut.cutJson, GOLDEN.cutJson, 'the cut record is identical');
  assert.equal(shut.layoutParamsJson, GOLDEN.layoutParamsJson, 'the landed params are identical, byte for byte');
});

ok('law 1 — a loaded but below-bar head changes nothing either', () => {
  assert.equal(
    personaAdjustGateState(validated(EARNED_IN)).lois.earnedIn,
    true,
    'sanity: the earned-in fixture does earn in',
  );
  assert.equal(personaAdjustGateState(validated(BELOW_BAR)).lois.earnedIn, false, 'sanity: 199 rows is below the bar');
  const below = runScenario(SEED, BELOW_BAR);
  assert.equal(below.chosen, GOLDEN.chosen);
  assert.equal(below.layoutParamsJson, GOLDEN.layoutParamsJson);
  assert.equal(below.cutJson, GOLDEN.cutJson);
});

// ── law 3 + law 2 at the store ───────────────────────────────────────────────────────
const open = runScenario(SEED, EARNED_IN);
ok('law 3 — gate open, the cut takes the ranker’s top candidate, not the RNG pick', () => {
  assert.ok(open, 'a cut landed with the gate open');
  assert.equal(open.killed, shut.killed, 'the same hand is judged');
  assert.deepEqual(open.pool, shut.pool, 'the same re-deal pool stands');
  const winner = winnerFromRecord(open, validated(EARNED_IN));
  assert.ok(winner, 'the helper names a winner from the recorded inputs');
  assert.equal(open.chosen, winner.lookId, 'the dealt re-deal is the ranker’s top candidate’s hand');
  assert.notEqual(open.chosen, shut.chosen, 'and it is NOT the single RNG pick the gate-shut run dealt');
});

ok('law 2 — replaying the gate-open cut from its recorded inputs lands identically, 15 times', () => {
  const first = runScenario(SEED, EARNED_IN);
  assert.equal(first.chosen, open.chosen);
  for (let i = 0; i < 14; i++) {
    const again = runScenario(SEED, EARNED_IN);
    assert.equal(again.chosen, first.chosen, `replay ${i + 2}: same chosen re-deal`);
    assert.equal(again.layoutParamsJson, first.layoutParamsJson, `replay ${i + 2}: same landed params`);
    assert.equal(again.cutJson, first.cutJson, `replay ${i + 2}: same cut record`);
    assert.deepEqual(again.enabledAssets, first.enabledAssets, `replay ${i + 2}: same dealt pool`);
  }
});

// ── helper-level pins ────────────────────────────────────────────────────────────────
ok('helper — the gate is the scorer’s existence: shut tastes name no winner', () => {
  const deck = chapterScopeDeck(open.chapterId, open.dealtScope);
  const byId = new Map(deck.looks.map((l) => [l.id, l]));
  const pool = open.pool.map((id) => byId.get(id));
  const dealtParams = dealtAtCut(open);
  assert.equal(rankedCutLook(null, { state: open.snap, dealtParams, pool, deck }), null, 'no taste: no winner');
  const belowTaste = validated(BELOW_BAR);
  assert.equal(
    rankedCutLook(belowTaste, { state: open.snap, dealtParams, pool, deck }),
    null,
    'below the bar: no winner',
  );
  assert.equal(makePersonaAdjustScorer(belowTaste, 'lois'), null, 'below the bar the scorer does not exist');
});

ok('helper — candidates are pool-ordered, die-free, and carry the slice-1 move shape', () => {
  const deck = chapterScopeDeck(open.chapterId, open.dealtScope);
  const byId = new Map(deck.looks.map((l) => [l.id, l]));
  const pool = open.pool.map((id) => byId.get(id));
  const dealtParams = dealtAtCut(open);
  const a = cutRedealCandidates({ state: open.snap, dealtParams, pool, deck });
  const b = cutRedealCandidates({ state: open.snap, dealtParams, pool, deck });
  assert.deepEqual(
    a.map((c) => c.lookId),
    open.pool,
    'one candidate per pool look, in recorded pool order',
  );
  assert.deepEqual(clone(a), clone(b), 'generation is deterministic — no live die, no clock');
  for (const c of a) {
    assert.ok(c.moves.length >= 1, 'every candidate re-deal moves at least the composition');
    assert.ok(
      c.moves.some((m) => m.parameter === 'composition' && m.after === c.lookId),
      'the composition move names the look',
    );
    for (const m of c.moves)
      assert.deepEqual(
        Object.keys(m).sort(),
        ['after', 'before', 'parameter'],
        'moves carry the record’s shape, nothing else',
      );
  }
});

ok('helper — the winner is the deal owning the ranker’s top-ranked move (ranker unchanged)', () => {
  const taste = validated(EARNED_IN);
  const deck = chapterScopeDeck(open.chapterId, open.dealtScope);
  const byId = new Map(deck.looks.map((l) => [l.id, l]));
  const pool = open.pool.map((id) => byId.get(id));
  const dealtParams = dealtAtCut(open);
  const candidates = cutRedealCandidates({ state: open.snap, dealtParams, pool, deck });
  const flat = [];
  candidates.forEach((c, deal) => c.moves.forEach((m) => flat.push({ ...m, deal })));
  const ranked = rankPersonaAdjustments(taste, 'lois', flat);
  const winner = rankedCutLook(taste, { state: open.snap, dealtParams, pool, deck });
  assert.equal(winner.lookId, candidates[ranked[0].deal].lookId, 'the winner owns the top-ranked move');
  assert.equal(winner.lookId, open.chosen, 'and it is the hand the live cut dealt');
});

console.log(`cutRank.selfcheck: ${n} checks passed`);
