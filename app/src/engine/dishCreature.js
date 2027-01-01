// engine/dishCreature.js — #1634 slice 2: the DISH creature's body. Pure but for its own per-pin state.
//
// The second family (Matt, 2026-10-16: two families — the field-formed moth line and this dish-contact line,
// distinct, neither a rebuild of the other). The approved creature-system plan, Step 7: "Skeleton bound to
// XPBD discs: the H-designated disc (or pin disc) is the head/root; spine = linked discs." This slice is the
// body itself: a formed pin becomes a HEAD disc, and a spine of body discs forms behind it, compounded by
// D3's own solver (engine/dishLinks.mjs solveDishLinks — the same XPBD pass, the same compliance law; no
// second body mechanism). Slice 3 grows the limb at the L anchor; slice 4 brings the band material reaction
// and Davis's birth traits. The skin here is the discs themselves, wearing SLIME — its debut, on the dish
// creature (ruling 7: "it is the wet one").
//
// HOSTING (the MVP rule, recorded on #1634): the FIRST formed pin hosts the dish creature; the remaining
// formed pins host moths as they always have (engine/creature.js skips a hosted pin). The decision rides
// the resolver input (`dishHosted`, computed by curator/formationLive.js from the same formed states the
// moth reads), so a take records it and replays it, exactly like dishFormed / dishLimbs / dishTraits. With
// no `dishHosted` on the input the builder does nothing and the moth is exactly as before.
//
// MOTION: the head is steered toward the pin's hover point — the SAME hover law the moth obeys
// (engine/creature.js hoverPose: the layer's living-motion floor, anchored on the pin) — and the body is
// NOT placed: it follows through the links, with momentum, drag, and the solver's velocity fold. That lag
// is the difference between a physics creature and a stamp. Everything is counted in resolver frames and
// derived from the seed: no clock, no chance, so a recorded take replays the same animal.
//
// SLICE 3 — THE LIMB (this file's second half): the artist's L markers (slice 1: attach-point roles in
// engine/assetAttach.js, read through engine/autoAttach.js attachPointsFor — the artist's edit wins,
// auto-derived points carry no role, so an unmarked asset grows NO limb) each grow one limb on the dish
// creature: a tapering chain of smaller slime discs in the SAME particle system, compounded by the same
// solver — a root link tucks the first limb disc onto the head's rim at the anchor the L point names
// (its direction from the asset box's centre, rotated by the head's heading, so the limb rides the head
// as it turns), and chain links carry the rest. WHETHER and HOW MUCH is the dish's decision, not the
// artist's: the pin's dish pressure (`input.dishPressure`, curator/formationLive.js getDishPressures —
// the same quantized density the formation rule judged) is the limb's growth target. Growth is counted
// in frames toward that target and never runs backward in this slice: pressure 0 grows nothing (the
// control), half pressure grows half a limb, full pressure the whole chain. Withering is slice 4.
//
// SLICE 4 — THE BAND'S MATERIAL + DAVIS'S BIRTH TRAITS: the dish family joins the moth's two standing
// systems. (1) THE BAND, read as MATERIAL (the ruling: the reaction leads with material): the frame's
// pose (engine/creaturePose.js — the same blend the moth poses by, thresholds in curator/stress.js)
// drives the slime's body: its bodyScale plumps the drawn discs (1.10 at the Relax flourish, 0.93
// withered) and its dim dries them — colour mixed toward the ink, the gloss core going matte. The
// solver's declared rests do not move: a starved creature's discs shrink inside their spacing, which
// is what starving looks like. No band on the input (every older take) = no pose = the neutral
// material, byte-identical. (2) DAVIS'S TRAITS, stamped at birth like the moth's: the pin's
// `dishTraits` are read ONCE when the creature is born — body scales the disc radii the compound is
// declared from, swatch shifts the palette ranks the slime wears. A trait that changes mid-life
// changes nothing: the stamp is the animal.
//
// #2168 — THE DISH CREATURE BECOMES PURE RIG (Matt, 2026-11-13 rulings 2, 3, 5, 6; the conversion ordered
// 2026-12-11, knowing CULTURE takeover 1 (#2828) retires this path later). The physics stays and IS the rig:
// the disc chain, the limbs, the solver, the lag — all exactly as above, now invisible. The slime skin is
// gone (the rim/body/gloss trio and the eye): every visible part is DEALT FROM THE STAGE by Davis's role deal
// (engine/creatureRig.js dealPart / dealBodyPart, the moth's #2585 deal) and rides its disc rigidly, its
// "up" along the link that carries it. The head disc wears a head-fit part; the spine discs are the body,
// dealt as one body-fit chain (related parts down the trunk, never one shape repeated while the pile
// allows); each limb is its own chain. The pile is the top layer's own placed shapes (the creature
// expansion's pile rule); an empty stage deals from the pilot disc, so a dish creature alone still appears.
// Colour is the STAGE-colour law (#2568 figureInkFamily: body darkest, head the accent, limbs the mid tone),
// replacing the slime's vividness ranks; the band's material still plumps / starves the parts and dries
// their colour toward the ink. The Governor's rungs stand on the rig (dishRigShed). Ruling 6: no gate —
// a recorded take replays its physics exactly and draws the rig creature.
import { solveDishLinks } from './dishLinks.mjs';
import { hoverPose, groundTreatment, normalizeTraits } from './creature.js';
import { dealPart, dealBodyPart, davisFitOf, figureInkFamily } from './creatureRig.js'; // #2168 — the deal + the stage-colour law
import { mothRigShed } from './mothRig.mjs'; // #2168 — the Governor's rung read (input-only, shared with the moth)
import { creaturePose } from './creaturePose.js';
import { attachPointsFor } from './autoAttach.js';
import { hashU01 } from './kernel/rng.js';
import { encodeTyped, decodeTyped } from './kernel/stateCodec.mjs'; // #1367 — birth-state snapshots
import { hexToRgb255, rgb255ToHex } from './colorHex.mjs';
import { createNoise } from './noise.js';
import { sanitizeGenome, expressGenome, MODES } from './creatureGenome.js'; // #1734
import { createChem, tickChem, materialFor, CHEM_TICK_FRAMES } from './creatureChem.js'; // #1735
import { POLICY_SIZE, chooseMode, reinforce, cellFor } from './creaturePolicy.js'; // #1736
import { HATCH_FRAMES, HATCH_PASSES, rehearseInstincts, consolidate, creatureRecord } from './creatureDream.js'; // #1737

// LOOT — FACING (#1732) and BOUNDS (#1731), both gated on input fields older takes do not carry
// (`creatureFacing`, `creatureBounds`), so a recorded take replays byte-identical.
//   FACING: the dot product as a facing test. The head's heading turns toward the field's flow (the seed's curl
//   noise, the same divergence-free flow the field reads) by an amount that grows with the flow's strength, and
//   toward the artist's attractor when there is one. The alignment cos(heading − flow) is kept on the state: the
//   ALife policy reads it as part of the situation (with/against the current).
//   BOUNDS: reflection, v' = v − 2(v·n)n, at the stage's edge: a disc that crosses the bound is mirrored back
//   inside and its outward velocity flips — speed kept, never stuck, never wrapped. Dish discs only (the moth is
//   kinematic: it hovers at its pin and has no velocity to reflect).
export const FACING = Object.freeze({
  flowTurn: 0.35, // share of the turn toward the flow at full flow strength
  attractTurn: 0.5, // share of the turn toward the attractor
  flowUnit: 0.5, // the curl flow's typical magnitude (measured p50 ≈ 0.498): strength = min(1, mag / this)
  fieldScale: 6, // noise cells across the stage
});

// #1736 — what each behaviour mode does to the body: `reach` scales the hover wander, `ride` drifts the hover
// point downstream along the flow (a share of the stage's short side at unit flow).
export const MODE_EFFECTS = Object.freeze({
  hover: Object.freeze({ reach: 1, ride: 0 }),
  roam: Object.freeze({ reach: 1.8, ride: 0 }),
  school: Object.freeze({ reach: 1, ride: 0.05 }),
  rest: Object.freeze({ reach: 0.3, ride: 0 }),
});
const REST_MODE = MODES.indexOf('rest');

const noiseBySeed = new Map();
function flowAt(seed, x, y, W, H) {
  const k = seed >>> 0;
  let nz = noiseBySeed.get(k);
  if (!nz) {
    if (noiseBySeed.size > 8) noiseBySeed.clear();
    nz = createNoise(k);
    noiseBySeed.set(k, nz);
  }
  return nz.curl2((x / W) * FACING.fieldScale, (y / H) * FACING.fieldScale, 0);
}
const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

/** #1731 — reflect disc s inside [r, W−r] × [r, H−r]: mirror the position, flip the outward velocity. */
export function reflectInBounds(sys, s, r, W, H) {
  const lo = r;
  const hx = W - r;
  const hy = H - r;
  if (!(hx > lo) || !(hy > lo)) return false;
  let hit = false;
  if (sys.x[s] < lo) {
    sys.x[s] = 2 * lo - sys.x[s];
    if (sys.vx[s] < 0) sys.vx[s] = -sys.vx[s];
    hit = true;
  } else if (sys.x[s] > hx) {
    sys.x[s] = 2 * hx - sys.x[s];
    if (sys.vx[s] > 0) sys.vx[s] = -sys.vx[s];
    hit = true;
  }
  if (sys.y[s] < lo) {
    sys.y[s] = 2 * lo - sys.y[s];
    if (sys.vy[s] < 0) sys.vy[s] = -sys.vy[s];
    hit = true;
  } else if (sys.y[s] > hy) {
    sys.y[s] = 2 * hy - sys.y[s];
    if (sys.vy[s] > 0) sys.vy[s] = -sys.vy[s];
    hit = true;
  }
  // a far overshoot (a pin dropped outside the stage) is clamped, never mirrored past the other side
  sys.x[s] = Math.min(hx, Math.max(lo, sys.x[s]));
  sys.y[s] = Math.min(hy, Math.max(lo, sys.y[s]));
  return hit;
}

export const DISH_CREATURE = Object.freeze({
  asset: 'org_blob_01', // the disc: a plump organic round, tinted by the palette like every mark
  headR: 27, // scene px: the head disc's radius — the largest, it leads
  bodyR: Object.freeze([22, 19, 16, 13]), // the spine discs, tapering to the tail
  restOverlap: 0.82, // link rest = (rA + rB) * this: discs overlap a little, so the compound reads as one animal, not beads
  braceStiffness: 0.85, // the skip-one links that hold the body's curve: stiff, not rigid
  braceRest: 0.97, // of the two chain rests they span: a touch taut, so the spine keeps a gentle arc
  headPull: 0.085, // per-frame spring of the head toward its hover point
  headDamp: 0.8, // velocity kept per frame by the head (it glides, it does not snap)
  bodyDamp: 0.9, // velocity kept per frame by a body disc (the follow-through)
  headMass: 3, // the head outweighs a body disc 3:1 in the solve: it leads, they follow
  stagger: 6, // frames between one disc's birth and the next (the body sprouts disc by disc)
  growFrames: 30, // frames for one disc to ease to full size
  limbR: Object.freeze([10, 8.5, 7, 5.5, 4.5]), // slice 3: one limb's discs, root to tip, tapering
  limbGrowSpan: 150, // frames for a limb's growth to cross 0..1 at full pressure (counted, like every birth here)
  limbRootRest: 0.55, // the root link's rest, of (headR + limb root r): tucked onto the head's rim, not beside it
  anchorEmbed: 0.7, // the anchor sits at headR * this from the head's centre, along the L point's direction
  limbRootPull: 0.3, // per-frame spring of a limb's root disc toward its anchor point on the head
  limbRootDamp: 0.75, // velocity kept per frame by a limb root (it clings)
  limbDamp: 0.88, // velocity kept per frame by a limb disc (a little whip behind the root)
  limbMass: 0.6, // a limb disc in the solve: lighter than a body disc, it is carried
  dryMix: 0.45, // slice 4: at full wither (pose dim 0.5), the slime's colour dries this far toward the ink
  coreMatte: 0.35, // slice 4 (retired by #2168 with the slime gloss core; kept so the record shape holds)
});

/**
 * #2168 — the rig's dress. A dealt part's box spans its disc's diameter × `partFill` (the slime body drew at the
 * diameter; the dealt mark sits on the same footprint). The rungs: 'trimmed' sheds each limb's discs from
 * `trimDepth` down, 'frozen' sheds the limbs (head + body stand), 'collapsed' is the head alone.
 */
export const DISH_RIG = Object.freeze({
  partFill: 1.15, // a dealt mark is not round: a touch over the diameter so the parts still read as one body
  trimDepth: 3, // 'trimmed': limb discs at this depth and below shed (5-disc limbs keep root, mid)
  pilot: 'org_blob_01', // the empty-stage pile of one (the old disc asset): never a wardrobe on a real stage
});

// #2168 — the role-deal fit lookup, memoized module-wide (the moth's #2585 perf fix): a pure function of the id.
const dishFitBase = davisFitOf(new Map());
const dishFitCache = new Map();
const dishFitOf = (id) => {
  let v = dishFitCache.get(id);
  if (v === undefined) {
    v = dishFitBase(id);
    dishFitCache.set(id, v);
  }
  return v;
};

/** #2168 — the Governor's rung for the dish rig this frame: the moth's read of the input (full/trimmed/frozen/collapsed). */
export const dishRigShed = (input) => mothRigShed(input);

/**
 * #2168 — the creature's dealt outfit: one part id per disc (head, the spine as one body chain, each limb a
 * chain), a pure function of (seed, pin, pile, limb count). Exported for the suite.
 */
export function dealDishOutfit(pile, seed, pinIndex, limbCount) {
  const hand = `d${pinIndex}`;
  const roleDeal = { fitOf: dishFitOf };
  const head = dealPart(pile, seed, hand, { role: 'head', id: 'h', len: 0 }, null, 0, roleDeal);
  // the spine is the BODY: a body-fit chain — each depth its own draw, never repeating up the trunk while the pile allows
  const body = DISH_CREATURE.bodyR.map((_, k) => dealBodyChain(pile, seed, hand, k));
  const limbs = [];
  for (let j = 0; j < limbCount; j++) {
    const chain = [];
    for (let k = 0; k < DISH_LIMB_RADII.length; k++)
      chain.push(dealPart(pile, seed, hand, { role: 'limb', chain: j, id: `${j}.${k}`, len: 0 }, null, k, roleDeal));
    limbs.push(chain);
  }
  return { head, body, limbs };
}

/** Down the spine: depth 0 is dealBodyPart's own pick; each deeper disc re-draws by body fit, skipping what the trunk already wears. */
function dealBodyChain(pile, seed, hand, depth) {
  const worn = [];
  let pick = null;
  for (let d = 0; d <= depth; d++) {
    const left = pile.length > d ? pile.filter((id) => !worn.includes(id)) : pile;
    pick = dealBodyPart(left, seed, `${hand}|s${d}`, dishFitOf);
    worn.push(pick);
  }
  return pick;
}

/** One limb's disc radii, root first (slice 3). */
export const DISH_LIMB_RADII = DISH_CREATURE.limbR;
const LIMB_N = DISH_LIMB_RADII.length;

/** All disc radii, head first. */
export const DISH_RADII = Object.freeze([DISH_CREATURE.headR, ...DISH_CREATURE.bodyR]);
const N_DISCS = DISH_RADII.length;

/** Chain rests (head→1, 1→2, ...) from the overlap rule. */
export const DISH_CHAIN_RESTS = Object.freeze(
  DISH_RADII.slice(1).map((r, i) => (DISH_RADII[i] + r) * DISH_CREATURE.restOverlap),
);

/**
 * The declared links for one creature's compound, in declaration order (the solver's order): the chain,
 * then the skip-one braces. Indices are the creature's own disc slots. Rests are DECLARED data, computed
 * from the radii — never latched from live positions (dishLinks' purity rule).
 */
/** The compound's links declared from a radii set (slice 4: a trait-stamped body declares its own). */
function compoundLinks(radii) {
  const rests = radii.slice(1).map((r, i) => (radii[i] + r) * DISH_CREATURE.restOverlap);
  const out = [];
  for (let i = 0; i < radii.length - 1; i++) out.push({ a: i, b: i + 1, rest: rests[i], stiffness: 1 });
  for (let i = 0; i < radii.length - 2; i++) {
    out.push({
      a: i,
      b: i + 2,
      rest: (rests[i] + rests[i + 1]) * DISH_CREATURE.braceRest,
      stiffness: DISH_CREATURE.braceStiffness,
    });
  }
  return out;
}
export function dishCompoundLinks() {
  return compoundLinks(DISH_RADII);
}

const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);

/** Mix two #rrggbb colours, t of the second (slice 4: the slime drying toward the ink as the band dims). */
function mixHex(a, b, t) {
  if (!(t > 0)) return a;
  const ca = hexToRgb255(a);
  const cb = hexToRgb255(b);
  const k = Math.min(1, t);
  return rgb255ToHex([0, 1, 2].map((i) => Math.round(ca[i] + (cb[i] - ca[i]) * k)));
}

const TAU = Math.PI * 2;

/**
 * The declared links for one limb (slice 3), in the creature's own slot space (body slots first, then
 * limb j's slots at N_DISCS + j*LIMB_N): the root link onto the head, then the chain. Declared data like
 * the body's — rests from the radii, never latched from live positions.
 */
/** One limb's links declared from a head radius and a limb radii set (slice 4: trait-stamped sets). */
function limbLinks(limbIndex, headR, limbRadii) {
  const base = N_DISCS + limbIndex * LIMB_N;
  const rootRest = (headR + limbRadii[0]) * DISH_CREATURE.limbRootRest;
  const chain = limbRadii.slice(1).map((r, k) => (limbRadii[k] + r) * DISH_CREATURE.restOverlap);
  const out = [{ a: 0, b: base, rest: rootRest, stiffness: 0.9 }];
  for (let k = 0; k < LIMB_N - 1; k++) out.push({ a: base + k, b: base + k + 1, rest: chain[k], stiffness: 1 });
  // The body's own trick, reused: skip-one braces hold the chain's extension (a fold compresses a brace
  // and the solver pushes back), and one brace from the head holds the root segment's line.
  for (let k = 0; k < LIMB_N - 2; k++) {
    out.push({
      a: base + k,
      b: base + k + 2,
      rest: (chain[k] + chain[k + 1]) * DISH_CREATURE.braceRest,
      stiffness: DISH_CREATURE.braceStiffness,
    });
  }
  out.push({ a: 0, b: base + 1, rest: (rootRest + chain[0]) * DISH_CREATURE.braceRest, stiffness: 0.7 });
  return out;
}
export function dishLimbLinks(limbIndex) {
  return limbLinks(limbIndex, DISH_CREATURE.headR, DISH_LIMB_RADII);
}

/** One creature's state: the discs as a tiny particle system the D3 solver can read directly. */
function birthState(seed, pinIndex, pin, limbDirs, sig, rawTraits, rawGenome = null) {
  // #1734 — an ALife creature carries a genome (riding the input as `dishGenomes`): its traits ARE the genome's
  // (curator/spawnState.js already stamps them), and it hatches dreaming its instincts (#1737) into a fresh
  // policy (#1736) beside a fresh chemistry (#1735). No genome: none of these keys exist (the older animal).
  const genome = rawGenome ? sanitizeGenome(rawGenome) : null;
  let alife = null;
  if (genome) {
    const pstw = new Float64Array(POLICY_SIZE);
    const pltw = new Float64Array(POLICY_SIZE);
    const pelig = new Float64Array(POLICY_SIZE);
    rehearseInstincts({ stw: pstw, ltw: pltw, elig: pelig }, expressGenome(genome, 0).instincts, HATCH_PASSES);
    alife = {
      genome,
      genomeJson: JSON.stringify(rawGenome),
      chem: createChem(),
      pstw,
      pltw,
      pelig,
      mode: REST_MODE,
      modeChanged: false,
      keeps: null,
      flare: 0,
    };
  }
  // Slice 4 — Davis's stamp, taken once, here: body scales the radii the compound is declared from,
  // swatch shifts the colour ranks. The defaults are exactly the unstamped animal.
  const tr = normalizeTraits(rawTraits);
  const radii = DISH_RADII.map((r) => r * tr.body);
  const limbRadii = DISH_LIMB_RADII.map((r) => r * tr.body);
  const rests = radii.slice(1).map((r, i) => (radii[i] + r) * DISH_CREATURE.restOverlap);
  const ang = hashU01(seed >>> 0, 'dishbody', pinIndex) * TAU; // the seeded direction the spine trails at birth
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const nSlots = N_DISCS + limbDirs.length * LIMB_N;
  const x = new Float64Array(nSlots);
  const y = new Float64Array(nSlots);
  let back = 0;
  for (let k = 0; k < N_DISCS; k++) {
    if (k > 0) back += rests[k - 1];
    x[k] = pin.x - dx * back;
    y[k] = pin.y - dy * back;
  }
  for (let s = N_DISCS; s < nSlots; s++) {
    x[s] = pin.x;
    y[s] = pin.y;
  } // unborn limb discs wait at the pin
  const mass = new Float64Array(nSlots);
  for (let s = 0; s < nSlots; s++)
    mass[s] = s === 0 ? DISH_CREATURE.headMass : s < N_DISCS ? 1 : DISH_CREATURE.limbMass;
  let links = compoundLinks(radii);
  if (limbDirs.length) {
    links = links.slice();
    for (let j = 0; j < limbDirs.length; j++) links.push(...limbLinks(j, radii[0], limbRadii));
  }
  return {
    ...(alife || {}),
    pinX: pin.x,
    pinY: pin.y,
    age: 0,
    headingDeg: (ang * 180) / Math.PI + 180,
    sig,
    links,
    radii,
    limbRadii,
    swatch: tr.swatch,
    limbDirs,
    grown: new Float64Array(limbDirs.length), // per limb: growth 0..1, toward the pressure target
    sys: {
      n: nSlots,
      x,
      y,
      vx: new Float64Array(nSlots),
      vy: new Float64Array(nSlots),
      mass,
      alive: new Uint8Array(nSlots),
      spine: Array.from({ length: nSlots }, () => []),
    },
  };
}

/**
 * The host asset's L-marked attach points as unit directions from the box centre (slice 3). The
 * artist's edit wins (attachPointsFor); a point at the very centre has no direction and points down.
 * No L anywhere → no limbs: the markers choose where, or nothing grows.
 */
/**
 * #2327 (the shared piece cap) — an upper bound on the items createDishCreatureBuilder().append adds for this input:
 * per live hosted pin, one dealt part per disc (#2168: the slime trio and the eye are retired) — every body disc
 * and every limb disc the host asset's L anchors grow. A pure function of the input and the pool; never below the
 * real count.
 */
export function dishCreatureItemBound(input, pool) {
  const pins = input && input.dishPins;
  const formed = input && input.dishFormed;
  const hosted = input && input.dishHosted;
  if (!Array.isArray(pins) || !Array.isArray(formed) || !Array.isArray(hosted)) return 0;
  let live = 0;
  for (let i = 0; i < pins.length; i++) {
    const pin = pins[i];
    if (hosted[i] && formed[i] && pin && Number.isFinite(pin.x) && Number.isFinite(pin.y)) live++;
  }
  if (!live) return 0;
  const limbs = dishLimbDirs(pool, input.assetAttach).length;
  return live * (N_DISCS + limbs * LIMB_N);
}

export function dishLimbDirs(pool, assetAttach) {
  let pts = null;
  const own = assetAttach ? assetAttach[DISH_CREATURE.asset] : undefined;
  if (Array.isArray(own)) pts = own;
  else {
    const asset = Array.isArray(pool) ? pool.find((a) => a && a.id === DISH_CREATURE.asset) : null;
    if (asset) pts = attachPointsFor(asset, assetAttach);
  }
  if (!Array.isArray(pts)) return [];
  const out = [];
  for (const p of pts) {
    if (!p || p.role !== 'L' || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const dx = p.x - 50;
    const dy = p.y - 50;
    const m = Math.hypot(dx, dy);
    out.push(m > 1 ? { x: dx / m, y: dy / m } : { x: 0, y: 1 });
  }
  return out;
}

/**
 * The builder the resolver owns, sibling to the moth's. `append(input, entries, pool, motionFor, groundFor)`
 * adds the dish creature's discs to the TOP content layer's items, after the moths. It acts only on pins the
 * input marks hosted (`input.dishHosted`); with none, it does nothing at all (byte-identical stage).
 */

// #1367 — birth-state snapshot helpers. A birth state is plain data plus typed arrays
// (disc positions/velocities/mass/alive, per-limb growth): typed arrays ride the state
// codec (recognised on restore by the record's {kind, length, b64} shape), everything
// else deep-copies as JSON data. Restore builds a whole new state or returns null —
// the caller's swap is the commit point, so a refused restore changes nothing.
const isCodecRecord = (v) =>
  v != null &&
  typeof v === 'object' &&
  typeof v.b64 === 'string' &&
  Number.isInteger(v.length) &&
  typeof v.kind === 'string';
const deepCopyData = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

function snapDishCreatureState(st) {
  if (!st) return null;
  const out = {};
  for (const [k, v] of Object.entries(st)) {
    if (k === 'sys') continue;
    out[k] = ArrayBuffer.isView(v) ? encodeTyped(v) : deepCopyData(v);
  }
  const sys = {};
  for (const [k, v] of Object.entries(st.sys || {})) sys[k] = ArrayBuffer.isView(v) ? encodeTyped(v) : deepCopyData(v);
  out.sys = sys;
  return out;
}

function restoreDishCreatureState(rec) {
  if (!rec || typeof rec !== 'object' || !rec.sys || typeof rec.sys !== 'object') return null;
  const build = (src) => {
    const out = {};
    for (const [k, v] of Object.entries(src)) {
      if (isCodecRecord(v)) {
        const arr = decodeTyped(v);
        if (!arr) return null;
        out[k] = arr;
      } else {
        out[k] = deepCopyData(v);
      }
    }
    return out;
  };
  const sys = build(rec.sys);
  if (!sys) return null;
  const st = build(Object.fromEntries(Object.entries(rec).filter(([k]) => k !== 'sys')));
  if (!st) return null;
  st.sys = sys;
  return st;
}

export function createDishCreatureBuilder() {
  const states = []; // per pin: birthState() | null
  let frameBodies = []; // the last appended frame's discs, per pin: [{ x, y, r, head }] | null
  let frame = 0; // slice 4 — the builder's own frame count (the pose's time), like the moth's: every append counts
  const outfitCache = new Map(); // #2168 — dealt outfits by (seed, pin, pile signature, limb count): the deal is pure, a standing stage is dealt once

  const growthOf = (st, k) => {
    const t = (st.age - k * DISH_CREATURE.stagger) / DISH_CREATURE.growFrames;
    return t <= 0 ? 0 : easeOut(Math.min(1, t));
  };

  return {
    append(input, entries, pool, motionFor = null, groundFor = null) {
      const myFrame = frame;
      frame += 1; // every resolver frame counts, even one that appends nothing
      frameBodies = [];
      const pins = input && input.dishPins;
      const formed = input && input.dishFormed;
      const hosted = input && input.dishHosted;
      if (!Array.isArray(pins) || !Array.isArray(formed) || !Array.isArray(hosted) || !hosted.some(Boolean)) {
        states.length = 0;
        return;
      }
      let top = null;
      for (let i = entries.length - 1; i >= 0; i--) {
        const e = entries[i];
        if (e && !e.isFx && !e.isPattern && Array.isArray(e.items)) {
          top = e;
          break;
        }
      }
      if (!top) {
        states.length = 0;
        return;
      }
      const pal = top.palette || {};
      const swatches = pal.swatches || [];
      const ink = typeof pal.ink === 'string' ? pal.ink : '#101418';
      const bg = typeof pal.bg === 'string' ? pal.bg : '#000000';
      // #2168 — DAVIS'S DEAL: the pile is the stage's own placed shapes on this layer (the marks the resolver
      // just placed — moths and other creatures excluded — distinct and sorted: the creature expansion's pile
      // rule). An empty layer deals from the pilot disc, so a dish creature alone on an empty stage appears.
      const stagePile = [
        ...new Set(top.items.filter((it) => it && !it._creature && it.assetId).map((it) => String(it.assetId))),
      ].sort();
      const pile = stagePile.length ? stagePile : [DISH_RIG.pilot];
      const pileSig = pile.join(',');
      const shed = dishRigShed(input); // #2168 — the Governor's rung on the rig
      // Slice 4 — the frame's material, from the band's pose: bodyScale plumps or starves the dealt parts,
      // dim dries their colour toward the ink. No band on the input: no pose, the neutral material.
      const pose = creaturePose({ band: input.band, stress: input.smoothed, frame: myFrame });
      const matScale = pose ? pose.bodyScale : 1;
      const matDim = pose ? pose.dim : 1;
      const dryT = (1 - matDim) * DISH_CREATURE.dryMix;
      const motion = input.reducedMotion || typeof motionFor !== 'function' ? null : motionFor(top);
      const ground = typeof groundFor === 'function' ? groundFor(top) : null;
      // Slice 3: the host asset's L anchors for this frame. A change in the set rebirths the creature,
      // like a pin move does: the limb layout is birth data, not a live edit.
      const limbDirs = dishLimbDirs(pool, input.assetAttach);
      const limbSig = limbDirs.map((d) => `${d.x.toFixed(3)},${d.y.toFixed(3)}`).join(';');
      // LOOT gates (#1731 #1732 #1734-#1738): each reads an input field older takes do not carry.
      const alifeOn = !!input.creatureAlife;
      const genomesIn = alifeOn && Array.isArray(input.dishGenomes) ? input.dishGenomes : null;
      const keepsNow = alifeOn && Number.isInteger(input.creatureKeeps) ? input.creatureKeeps : 0;
      const facingOn = !!input.creatureFacing;
      const SW = Number.isFinite(input.canvasW) && input.canvasW > 0 ? input.canvasW : 0;
      const SH = Number.isFinite(input.canvasH) && input.canvasH > 0 ? input.canvasH : 0;
      const boundsOn = !!input.creatureBounds && SW > 0 && SH > 0;
      const FW = SW || 1000;
      const FH = SH || 1000; // the flow's frame (an input without a canvas reads the default stage)
      const attr =
        facingOn && input.attractor && Number.isFinite(input.attractor.x) && Number.isFinite(input.attractor.y)
          ? input.attractor
          : null;
      const extra = [];
      for (let i = 0; i < pins.length; i++) {
        const pin = pins[i];
        const live = !!(hosted[i] && formed[i] && pin && Number.isFinite(pin.x) && Number.isFinite(pin.y));
        if (!live) {
          states[i] = null;
          frameBodies[i] = null;
          continue;
        }
        let st = states[i];
        const rawGenome = genomesIn && genomesIn[i] ? genomesIn[i] : null;
        const gJson = rawGenome ? JSON.stringify(rawGenome) : null;
        if (!st || st.pinX !== pin.x || st.pinY !== pin.y || st.sig !== limbSig || (st.genomeJson ?? null) !== gJson) {
          st = birthState(input.seed, i, pin, limbDirs, limbSig, input.dishTraits && input.dishTraits[i], rawGenome);
          states[i] = st;
        }
        // #2168 — the STAGE-colour law (#2568's figure law, as the moth wears it): a coherent swatch family
        // from this layer's palette by the creature's own seed (pin + birth-stamped swatch trait); no palette
        // swatches: every role wears the ink.
        const outfit = figureInkFamily('dish', `d${i}:${st.swatch}`, { swatches, bg }) || {
          body: ink,
          head: ink,
          limb: ink,
        };
        const dealKey = `${input.seed}|${i}|${pileSig}|${st.limbDirs.length}`;
        let dealt = outfitCache.get(dealKey);
        if (!dealt) {
          dealt = dealDishOutfit(pile, input.seed, i, st.limbDirs.length);
          if (outfitCache.size > 128) outfitCache.clear();
          outfitCache.set(dealKey, dealt);
        }
        st.age += 1;
        const sys = st.sys;
        // Born discs are alive for the solver; unborn ones wait at the head, weightless to the gate.
        for (let k = 0; k < N_DISCS; k++) sys.alive[k] = st.age > k * DISH_CREATURE.stagger ? 1 : 0;
        // Slice 3 — growth: each limb's grown fraction walks toward the pin's pressure (counted frames,
        // never backward in this slice), and a limb disc is alive once growth has crossed its band.
        const pressure = Array.isArray(input.dishPressure) ? input.dishPressure[i] : 0;
        // #1735-#1737 — the ALife tick, every CHEM_TICK_FRAMES of the creature's life: a keep (the serial rose)
        // consolidates the day's learning and drops the approval drive; the chemistry turns the change in drive
        // into reward or punishment; the policy is reinforced and picks the next mode (REST while it hatches);
        // a paused instrument is deep sleep, so the instincts are rehearsed again.
        const pol = st.genome ? { stw: st.pstw, ltw: st.pltw, elig: st.pelig } : null;
        if (pol && st.age % CHEM_TICK_FRAMES === 0) {
          const ex = expressGenome(st.genome, st.age);
          st.flare = ex.flare;
          const kept = st.keeps !== null && keepsNow > st.keeps;
          st.keeps = keepsNow;
          if (kept) consolidate(pol);
          const made = tickChem(st.chem, { pressure, band: input.band, kept, modeChanged: st.modeChanged }, ex.drives);
          reinforce(pol, made.reward, made.punishment);
          if (input.slowRender) rehearseInstincts(pol, ex.instincts, 1);
          const cell = cellFor({ band: input.band, pressure, alignment: st.alignment || 0 });
          const m =
            st.age <= HATCH_FRAMES
              ? REST_MODE
              : chooseMode(pol, cell, { seed: input.seed, key: i, tick: st.age / CHEM_TICK_FRAMES, temper: ex.temper });
          st.modeChanged = m !== st.mode;
          st.mode = m;
        }
        // #1734 — the ornament gene flares the limbs past what the crowd alone would grow (only where it grows at all).
        const pTarget = pressure > 0 ? Math.min(1, pressure + (pol ? st.flare : 0)) : 0;
        for (let j = 0; j < st.limbDirs.length; j++) {
          if (st.grown[j] < pTarget) st.grown[j] = Math.min(pTarget, st.grown[j] + 1 / DISH_CREATURE.limbGrowSpan);
          for (let k = 0; k < LIMB_N; k++) sys.alive[N_DISCS + j * LIMB_N + k] = st.grown[j] * LIMB_N - k > 0 ? 1 : 0;
        }
        // The head's hover point: the pin, on the layer's living-motion floor, on the ground the marks obey.
        const hover = hoverPose(motion, top.morphSeed ?? input.seed, i, pin);
        const gt = groundTreatment(ground, pin.x, pin.y, i, input.seed, input.seedOffsets || null);
        let tx = pin.x + hover.dx + gt.dx;
        let ty = pin.y + hover.dy + gt.dy;
        // #1732 — the field's flow where the head is (read only when a loot channel wants it).
        const flow = facingOn || pol ? flowAt(input.seed, sys.x[0], sys.y[0], FW, FH) : null;
        if (pol) {
          // #1736 — the mode's body: reach widens or narrows the hover wander, ride drifts it downstream.
          const fx = MODE_EFFECTS[MODES[st.mode]] || MODE_EFFECTS.hover;
          tx = pin.x + (hover.dx + gt.dx) * fx.reach + flow.x * fx.ride * Math.min(FW, FH);
          ty = pin.y + (hover.dy + gt.dy) * fx.reach + flow.y * fx.ride * Math.min(FW, FH);
        }
        // PREDICT: steer the head, spring each limb's root to its anchor on the head, damp the rest,
        // integrate. The solver does the rest.
        sys.vx[0] = (sys.vx[0] + (tx - sys.x[0]) * DISH_CREATURE.headPull) * DISH_CREATURE.headDamp;
        sys.vy[0] = (sys.vy[0] + (ty - sys.y[0]) * DISH_CREATURE.headPull) * DISH_CREATURE.headDamp;
        const cosH = Math.cos((st.headingDeg * Math.PI) / 180);
        const sinH = Math.sin((st.headingDeg * Math.PI) / 180);
        for (let s = 0; s < sys.n; s++) {
          if (!sys.alive[s]) {
            sys.x[s] = sys.x[0];
            sys.y[s] = sys.y[0];
            sys.vx[s] = 0;
            sys.vy[s] = 0;
            continue;
          }
          if (s === 0) {
            /* the head: steered above */
          } else if (s < N_DISCS) {
            sys.vx[s] *= DISH_CREATURE.bodyDamp;
            sys.vy[s] *= DISH_CREATURE.bodyDamp;
          } else {
            const j = ((s - N_DISCS) / LIMB_N) | 0;
            const k = (s - N_DISCS) % LIMB_N;
            if (k === 0) {
              const d = st.limbDirs[j];
              const ax = sys.x[0] + (d.x * cosH - d.y * sinH) * st.radii[0] * DISH_CREATURE.anchorEmbed;
              const ay = sys.y[0] + (d.x * sinH + d.y * cosH) * st.radii[0] * DISH_CREATURE.anchorEmbed;
              sys.vx[s] = (sys.vx[s] + (ax - sys.x[s]) * DISH_CREATURE.limbRootPull) * DISH_CREATURE.limbRootDamp;
              sys.vy[s] = (sys.vy[s] + (ay - sys.y[s]) * DISH_CREATURE.limbRootPull) * DISH_CREATURE.limbRootDamp;
            } else {
              sys.vx[s] *= DISH_CREATURE.limbDamp;
              sys.vy[s] *= DISH_CREATURE.limbDamp;
            }
          }
          sys.x[s] += sys.vx[s];
          sys.y[s] += sys.vy[s];
          if (boundsOn)
            reflectInBounds(sys, s, s < N_DISCS ? st.radii[s] : st.limbRadii[(s - N_DISCS) % LIMB_N], SW, SH); // #1731
        }
        // SOLVE: D3's XPBD pass over the declared compound (body links + this state's limb links).
        // It folds its corrections back into velocity.
        solveDishLinks(sys, st.links, 1);
        if (boundsOn) {
          // #1731 — the solve can push a disc back across the edge: reflect again, so nothing ends the frame outside.
          for (let s = 0; s < sys.n; s++)
            if (sys.alive[s])
              reflectInBounds(sys, s, s < N_DISCS ? st.radii[s] : st.limbRadii[(s - N_DISCS) % LIMB_N], SW, SH);
        }
        // Heading: where the head is going, else where the spine says it faces. Turned toward, never snapped.
        const speed = Math.hypot(sys.vx[0], sys.vy[0]);
        let target = st.headingDeg;
        if (speed > 0.05) target = (Math.atan2(sys.vy[0], sys.vx[0]) * 180) / Math.PI;
        else if (sys.alive[1]) target = (Math.atan2(sys.y[0] - sys.y[1], sys.x[0] - sys.x[1]) * 180) / Math.PI;
        let flowDeg = 0;
        let flowW = 0;
        if (facingOn) {
          // #1732 — facing: turn the target toward the flow (as strongly as the flow is strong), then toward the attractor.
          const mag = Math.hypot(flow.x, flow.y);
          if (mag > 1e-9) {
            flowDeg = (Math.atan2(flow.y, flow.x) * 180) / Math.PI;
            flowW = Math.min(1, mag / FACING.flowUnit);
            target += wrapDeg(flowDeg - target) * FACING.flowTurn * flowW;
          }
          if (attr) {
            const ad = Math.hypot(attr.x - sys.x[0], attr.y - sys.y[0]);
            if (ad > 1e-6)
              target +=
                wrapDeg((Math.atan2(attr.y - sys.y[0], attr.x - sys.x[0]) * 180) / Math.PI - target) *
                FACING.attractTurn;
          }
        }
        let turn = ((target - st.headingDeg + 540) % 360) - 180;
        st.headingDeg += turn * 0.18;
        if (facingOn) st.alignment = flowW > 0 ? Math.cos(((st.headingDeg - flowDeg) * Math.PI) / 180) : 0; // the dot product
        // DRAW (#2168): one DEALT part per disc, riding it rigidly — its box the disc's diameter × the fill,
        // its "up" along the link that carries it (the head's along its heading). The physics is the rig and
        // stays unseen; nothing of the creature's own is drawn. All _creature, so the animal never feeds the
        // crowd that formed it. #1735 — an ALife creature wears its chemistry on top of the band's material.
        let pinScale = matScale;
        let pinDryT = dryT;
        if (pol) {
          const cm = materialFor(st.chem);
          const d = matDim * cm.dim * (pol && st.age <= HATCH_FRAMES ? 0.7 : 1);
          pinScale = matScale * cm.bodyScale;
          pinDryT = (1 - d) * DISH_CREATURE.dryMix;
        }
        const mine = [];
        const discs = [];
        const part = (sIdx, r, g, rot, assetId, role, key) => {
          const [wet, accent] = gt.recolor(
            role === 'head' ? outfit.head : role === 'limb' ? outfit.limb : outfit.body,
            role === 'body' ? outfit.head : outfit.body, // the moth's pairing: head/body, limb/body, body/head
          );
          const s = ((2 * r * DISH_RIG.partFill) / 100) * g * hover.scale * pinScale;
          mine.push({
            x: sys.x[sIdx],
            y: sys.y[sIdx],
            scale: s,
            scaleY: s,
            rotation: rot + 90,
            alpha: 100,
            assetId,
            color: mixHex(wet, ink, pinDryT), // slice 4: the band dries the part's colour toward the ink
            accent,
            key,
            zTier: 0,
            seedOffset: 0,
            glass: false,
            _creature: true,
          });
        };
        // the limbs draw first (under the body), as in the creature expansion; 'frozen' and 'collapsed' shed them
        if (shed !== 'frozen' && shed !== 'collapsed') {
          for (let j = 0; j < st.limbDirs.length; j++) {
            for (let k = 0; k < LIMB_N; k++) {
              const p = st.grown[j] * LIMB_N - k;
              if (p <= 0) continue;
              if (shed === 'trimmed' && k >= DISH_RIG.trimDepth) continue;
              const sIdx = N_DISCS + j * LIMB_N + k;
              const px = k === 0 ? sys.x[0] : sys.x[sIdx - 1];
              const py = k === 0 ? sys.y[0] : sys.y[sIdx - 1];
              const rot = (Math.atan2(sys.y[sIdx] - py, sys.x[sIdx] - px) * 180) / Math.PI;
              part(
                sIdx,
                st.limbRadii[k],
                easeOut(Math.min(1, p)),
                rot,
                dealt.limbs[j][k],
                'limb',
                `dish:${i}:limb${j}:${k}`,
              );
            }
          }
        }
        // the body, tail first so the head sits on top; 'collapsed' is the head alone
        for (let k = N_DISCS - 1; k >= 0; k--) {
          const g = growthOf(st, k);
          if (g <= 0) continue;
          if (k > 0 && shed === 'collapsed') continue;
          const rot =
            k === 0 ? st.headingDeg : (Math.atan2(sys.y[k] - sys.y[k - 1], sys.x[k] - sys.x[k - 1]) * 180) / Math.PI;
          part(
            k,
            st.radii[k],
            g,
            rot,
            k === 0 ? dealt.head : dealt.body[k - 1],
            k === 0 ? 'head' : 'body',
            `dish:${i}:${k}`,
          );
        }
        for (let k = 0; k < N_DISCS; k++) discs.push({ x: sys.x[k], y: sys.y[k], r: st.radii[k], head: k === 0 });
        if (facingOn) discs[0].facing = st.alignment; // #1732 — the head's alignment with the flow, for the suite and a debugger
        if (pol) discs[0].mode = MODES[st.mode];
        frameBodies[i] = discs;
        extra.push(...mine);
      }
      states.length = pins.length;
      frameBodies.length = pins.length;
      if (extra.length) top.items = [...top.items, ...extra];
    },
    /** The last appended frame's discs per pin ([{ x, y, r, head }] | null): the suite's and a debugger's read. */
    // #1367 — the builder's accumulative state: the per-pin birth states (XPBD disc
    // positions/velocities, growth, links, traits) and its own frame count. Typed
    // arrays ride the state codec; everything else in a birth state is plain data.
    // (frameBodies is a per-frame publication, re-earned by the next append.)
    snapshotState() {
      return { states: states.map(snapDishCreatureState), frame };
    },
    restoreState(s) {
      if (!s || !Array.isArray(s.states) || !Number.isInteger(s.frame) || s.frame < 0) return false;
      const built = [];
      for (const rec of s.states) {
        if (rec == null) {
          built.push(null);
          continue;
        }
        const st = restoreDishCreatureState(rec);
        if (!st) return false; // nothing applied yet — the swap below is the commit point
        built.push(st);
      }
      states.length = 0;
      states.push(...built);
      frame = s.frame;
      return true;
    },
    lastBodies() {
      return frameBodies;
    },
    /** #1737 — each living ALife creature's education as a portable kc-creature/1 record (genome + long-term weights), per pin; null elsewhere. */
    getCreatureRecords() {
      return states.map((st) =>
        st && st.genome ? creatureRecord(st.genome, { stw: st.pstw, ltw: st.pltw, elig: st.pelig }) : null,
      );
    },
    dispose() {
      states.length = 0;
      frameBodies = [];
    },
  };
}
