// state/cutRank.mjs — #2362 slice B: the ranker binding at LOIS's cut (shape 1, Matt's
// ruling 2026-12-11). Pure: no store, no clock, no live die — the caller (layoutSlice's
// runRound) reads the taste and hands the standing state in.
//
// THE SHAPE. Today the cut's re-deal is one lookPass over the chapter deck minus the
// killed look, its look chosen by a single RNG pick inside the pass. With LOIS's
// per-persona adjust head earned in, the cut instead ENUMERATES its candidate re-deals —
// one per look in that same pool, in the pool's recorded order — expresses each as the
// layout-parameter moves it would make (the exact { parameter, before, after } shape
// slice 1's action record writes for the executed re-deal), ranks every candidate's
// moves through the UNCHANGED ranker (curator/tasteHead.js rankPersonaAdjustments), and
// deals the re-deal carrying the top-ranked move. The head was trained on per-move
// kept/overridden rows, so the binding's reduction is stated plainly: of all the moves
// on the table, the cut takes the hand containing the one the head would most stand
// behind. Rules order (pool order, then the diff's sorted key order) breaks ties — the
// ranker's own stability carries it.
//
// THE EARN-IN GATE IS READ FIRST (ruling 4). Below the bar (≥200 labeled rows AND
// held-out Spearman ≥ 0.3 — the law personaAdjustGateState reports and
// makePersonaAdjustScorer enforces) the head does not exist:
// rankedCutLook returns null before a single candidate is generated, and the caller
// runs today's pick untouched — no extra die drawn, no behaviour changed. That is the
// standing state today: zero labeled rows exist, both heads stand shut, and this
// module is inert until a corpus accrues and a head earns in.
//
// REPLAY. Candidates derive only from the standing state and the recorded pool (the
// round record carries the pool's look ids in order); candidate generation draws NO
// live die — each candidate's landed params are computed by lookPass under a fixed
// stub die whose draws are discarded (the merge that produces layoutParams is
// die-free; only the asset-pool deal consumes the die, and that is dealt once, for
// the winner, by the caller's real pass under the honest die). The ranking is the
// ranker's deterministic walk over the loaded taste. Same recorded state + same
// taste + same dice ⇒ the same winner, every time.
//
// DAVIS IS NOT BOUND. His label corpus is empty by the 2026-12-07 join ruling (only
// LOIS layout-family moves produce rows), so his head can never earn in under standing
// law; wiring his call site would ship a permanently inert door. LOIS only.
import { lookPass, paramDiff } from './kineticSweep.mjs';
import { rankPersonaAdjustments, makePersonaAdjustScorer } from '../curator/tasteHead.js';
import { mkRng } from '../engine/prng.js';

/** The fixed stub die for candidate generation: its draws are discarded unread (see
 * the replay note above), so the seed is arbitrary — it exists only to satisfy
 * lookPass's rng parameter without touching the honest die stream. */
export const CUT_RANK_STUB_SEED = 0x2362;

/**
 * One candidate re-deal per pool look, in pool order: the look, the layout params the
 * re-deal would land (lookPass's own merge, the candidate look forced), and the moves
 * it would make against the dealt hand — one { parameter, before, after } per changed
 * key, in the diff's sorted key order. A candidate whose merge is held to the dealt
 * hand (an armed MODE / a locked composition) makes no moves.
 */
export function cutRedealCandidates({ state, dealtParams, pool, deck }) {
  const base = { ...state, layoutParams: dealtParams };
  return (pool || []).map((look) => {
    const r = lookPass(base, mkRng(CUT_RANK_STUB_SEED), {
      looks: [look],
      pool: deck.poolKind,
      sets: deck.sets,
      records: deck.records,
    });
    // The layout law (#2924) is a stamp that follows the mode, not a taste move, so the ranker never sees it.
    const moves = paramDiff(dealtParams, r.layoutParams)
      .filter((k) => k !== 'layoutLaw')
      .map((k) => ({
        parameter: k,
        before: dealtParams?.[k] ?? null,
        after: r.layoutParams?.[k] ?? null,
      }));
    return { look, lookId: look.id, layoutParams: r.layoutParams, moves };
  });
}

/**
 * The cut's winner under the loaded taste, or null when the head may not steer:
 * LOIS's adjust head not earned in (the gate), no candidate makes a move, or the
 * head scores none of the moves on the table (all outside its domain — ruling 5
 * leaves those to the rules, and a cut steered by nothing is today's cut).
 * Pure and deterministic: the winner is a function of the taste and the candidates.
 */
export function rankedCutLook(taste, { state, dealtParams, pool, deck }) {
  const scorer = makePersonaAdjustScorer(taste, 'lois');
  if (!scorer) return null; // below the earn-in bar the head does not exist (ruling 4)
  const candidates = cutRedealCandidates({ state, dealtParams, pool, deck });
  const flat = [];
  candidates.forEach((c, deal) => {
    for (const m of c.moves) flat.push({ ...m, deal });
  });
  if (!flat.length) return null;
  if (!flat.some((m) => scorer.score(m) !== null)) return null; // the head scores nothing here
  const ranked = rankPersonaAdjustments(taste, 'lois', flat);
  const top = ranked[0];
  return top ? candidates[top.deal] : null;
}
