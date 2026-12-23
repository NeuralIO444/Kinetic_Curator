// gardenJudge.mjs — GARDEN GD7 (#2843, spec G22–G24, G28, §3): TASTE judges the motion, LOIS damps, the season and the
// room shape each phrase. Pure: state is plain JSON (it rides the resolver snapshot); no clock, no random.
//
// Once per 16-beat phrase, per layer, this settles the PHRASE SHAPE of every style pool: an amplitude factor and the
// families DAVIS may run. applyGarden (engine/gardenOscillate.mjs) reads it inside each phrase's pose, so a change of
// shape crossfades over the phrase's first beat with the deal: nothing ever jumps.
//
//   season   engine/gardenSeasons.mjs, sampled at the phrase boundary from the recorded `input.season.phase`
//   damp     LOIS: TASTE reads the phrase just ended, as it played. Failing: the busiest pool stands one notch down
//            (−25%, floor 25%). Clean: every damped pool steps one notch back. The gait M6 step (engine/cultureGait.mjs),
//            which WEAVE WV3 (#2901) shares. A locked pool is exempt.
//   still    a phrase listed in `input.gardenStill` stands every pool down (engine/gardenStill.mjs)
//
// TASTE's reading is analytic: each mark's peak travel from the phrase's own deal (no sampling, so no frame rate).
//   clutter    more than half the marks travel at least CLUTTER_TRAVEL
//   hierarchy  the ground's mean travel is over the lead's
import { dealFor, familyFor, speedHeadroom, stackShown, ROLE_AMP } from './gardenOscillate.mjs';
import { stackDeal } from './gardenStack.mjs';
import { FOLLOW_REACH } from './gardenFollow.mjs';
import { cultureDampStep, cultureDampTarget } from './cultureGait.mjs'; // the gait M6 damp shape (G24)
import { gardenDraw, stylePoolId, PHRASE_BEATS, BREEZE_GARDEN_LAW } from './garden.js';
import { breezeTravel } from './gardenBreeze.mjs';
import { gardenSeason } from './gardenSeasons.mjs';
import { gardenAmpScale } from './gardenAmp.mjs';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';

/**
 * The garden law that turns the judge, the seasons and "still" on (landing order: GD7 = 7).
 */
export const JUDGE_GARDEN_LAW = 7;

/** A mark is busy when its peak travel reaches this share of the stage's short side. Choice for Matt. */
export const CLUTTER_TRAVEL = 0.075;
/** Clutter fails when more than this share of the marks is busy. Choice for Matt. */
export const CLUTTER_SHARE = 0.5;
/** Hierarchy fails when the ground's mean travel is over this multiple of the lead's. Choice for Matt. */
export const HIERARCHY_RATIO = 1;
/** What a full turn-channel or scale-channel swing counts as travel. Choice for Matt. */
export const TURN_WEIGHT = 0.25;
/** The follow paths' rough reach, in path units (engine/gardenFollow.mjs pathAt). */
const PATH_EXTENT = Object.freeze({ orbit: 2, lissajous: 1.1, wander: 1.5 });
const SPARSE_SALT = 0x2843;

/**
 * TASTE's reading of one phrase's motion. `marks` = [{ style, role, travel }], travel a share of the short side.
 * → { pass, fails ⊆ ['clutter', 'hierarchy'], parts: { clutter, lead, ground }, busiest: style | null }
 * `busiest` is the pool with the most travel in all (ties: Canon order). No marks, or none moving: clean.
 */
export function scoreGardenMotion(marks) {
  let busy = 0;
  const sum = { lead: 0, ground: 0 };
  const num = { lead: 0, ground: 0 };
  const pools = new Map();
  for (const m of marks) {
    if (m.travel >= CLUTTER_TRAVEL) busy++;
    if (m.role in sum) {
      sum[m.role] += m.travel;
      num[m.role]++;
    }
    pools.set(m.style, (pools.get(m.style) || 0) + m.travel);
  }
  const parts = {
    clutter: marks.length ? busy / marks.length : 0,
    lead: num.lead ? sum.lead / num.lead : 0,
    ground: num.ground ? sum.ground / num.ground : 0,
  };
  const fails = [];
  if (parts.clutter > CLUTTER_SHARE) fails.push('clutter');
  if (num.lead && num.ground && parts.ground > parts.lead * HIERARCHY_RATIO) fails.push('hierarchy');
  let busiest = null;
  let most = 0;
  for (const style of CANON_STYLE_IDS) {
    if ((pools.get(style) || 0) > most) {
      most = pools.get(style);
      busiest = style;
    }
  }
  return { pass: fails.length === 0, fails, parts, busiest };
}

/** One mark's peak travel in phrase `ph` under a pool shape, from the deal DAVIS dealt it. */
export function travelOf(m, ph, shape, ctx) {
  if ((ctx.stackLaw | 0) >= BREEZE_GARDEN_LAW) return breezeTravel(m.amp * shape.amp, TURN_WEIGHT);
  const poolId = stylePoolId(m.style);
  const deal = dealFor(ctx.seed, poolId, ph, m.rec);
  const a = m.amp * shape.amp * deal.amp;
  let family = m.followRec ? familyFor(ctx.seed, poolId, ph, ctx.gardenLaw) : 'oscillate';
  if (!shape.families.includes(family)) family = 'oscillate';
  if (family === 'follow') {
    const f = m.followRec.follow;
    return FOLLOW_REACH * a * (m.lead ? 1 : 1 - f.homeSpring) * (PATH_EXTENT[f.leaderPath] ?? 1);
  }
  const t = m.rec.targets;
  const stack = stackShown({ seed: ctx.seed, poolId, style: m.style, gardenLaw: ctx.stackLaw }, ph); // #2980
  const { periodBeats } = stackDeal(deal, stack);
  const cap = Math.min(1, speedHeadroom(m.rec, periodBeats, ctx.unitPx, ctx.secPerBeat, ctx.law, stack));
  return (
    a *
    cap *
    (stack?.peak || 1) *
    (Math.hypot(t.x || 0, t.y || 0) + TURN_WEIGHT * ((t.rot || 0) / 180 + (t.scale || 0)))
  );
}

/** The pools that stand in a sparse (early) phrase: all but the seeded share that moves (never fewer than one moves). */
function sparseStanding(styles, share, seed, ph) {
  if (!(share < 1)) return [];
  const draw = (s) => gardenDraw((seed ^ SPARSE_SALT ^ (CANON_STYLE_IDS.indexOf(s) * 0x9e3779b1)) >>> 0, ph);
  const order = [...styles].sort((a, b) => draw(a) - draw(b));
  return order.slice(Math.max(1, Math.ceil(share * order.length))).sort();
}

const copy = (v) => JSON.parse(JSON.stringify(v));

/** One pool's shape in a phrase record: §3's multipliers in order, then the room's stand-down. */
function shapeOf(rec, style, stilled, locked) {
  // a locked pool wears no damp (M6), whenever the lock arrives
  const notch = locked && locked.includes(stylePoolId(style)) ? 0 : rec.notch[style] || 0;
  const standing = stilled || rec.standing.includes(style);
  return {
    amp: standing ? 0 : gardenAmpScale({ season: rec.season.amp, damp: cultureDampTarget(notch) }),
    families: rec.season.families,
  };
}

export function createGardenJudge() {
  let layers = {}; // layer key → { phrase, prev, now, reading }
  return {
    /**
     * One resolve. `t` motion beats; `season` the frame's input.season; `still` its input.gardenStill; `locked` pool
     * ids LOIS may not damp. → { layer(key) } — each gives applyGarden its `judge` option.
     */
    frame({ t, season = null, still = null, locked = null }) {
      const phrase = Math.floor(t / PHRASE_BEATS);
      const now = gardenSeason(season?.phase);
      const stilled = (ph) => Array.isArray(still) && still.includes(ph);
      return {
        layer: (key) => (ctx) => {
          let st = layers[key];
          if (!st || st.phrase !== phrase) {
            const marks = ctx.marks();
            const styles = CANON_STYLE_IDS.filter((s) => marks.some((m) => m.style === s));
            const next = {
              season: copy({ name: now.name, amp: now.amp, families: now.families }),
              standing: sparseStanding(styles, now.poolShare, ctx.seed, phrase),
              notch: {},
            };
            const follows = st && st.phrase === phrase - 1;
            let reading = null;
            if (follows) {
              const ended = st.now;
              const stood = stilled(phrase - 1);
              reading = scoreGardenMotion(
                marks.map((m) => ({
                  style: m.style,
                  role: m.role,
                  travel: travelOf(m, phrase - 1, shapeOf(ended, m.style, stood, locked), ctx),
                })),
              );
              const isLocked = (s) => !!locked && locked.includes(stylePoolId(s));
              for (const s of CANON_STYLE_IDS) {
                const n = ended.notch[s] || 0;
                if (!n && reading.busiest !== s) continue;
                // failing: one damp, on the busiest pool only; clean: every damped pool steps back
                const step = reading.pass || reading.busiest === s ? cultureDampStep(n, !reading.pass, isLocked(s)) : n;
                if (step) next.notch[s] = step;
              }
            }
            st = layers[key] = { phrase, prev: follows ? st.now : next, now: next, reading };
          }
          const held = st;
          return (style, ph) => shapeOf(ph === held.phrase ? held.now : held.prev, style, stilled(ph), locked);
        },
      };
    },
    /** The DEV readout (G26): what each layer's phrase was shaped to, and TASTE's last reading. */
    readout: () => copy(layers),
    /** The resolver-snapshot value: null when nothing is held. */
    snapshotState: () => (Object.keys(layers).length ? copy(layers) : null),
    restoreState(snap) {
      layers = snap && typeof snap === 'object' ? copy(snap) : {};
    },
  };
}

/**
 * TASTE's GARDEN numerics, STAGED for the next batched feature bump (FEATURES_VERSION 6, curator/recipeFeatures.js,
 * with WEAVE's #2901). Not registered: recipeFeatures does not read this, so no trained taste file goes stale.
 */
export const GARDEN_TASTE_FEATURES_ON = false;
export function gardenTasteNumerics(reading) {
  const r4 = (v) => (Number.isFinite(v) ? Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4 : 0);
  const p = reading?.parts || {};
  return {
    garden_clutter: r4(p.clutter),
    garden_hierarchy: p.lead > 0 ? r4(p.lead / (p.lead + (p.ground || 0))) : 0,
  };
}
