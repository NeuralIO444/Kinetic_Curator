# Staging Report — `feat/2828-culture-dish-takeover`

**Issue:** `#2828` (CULTURE takeover 1: the dish creature — Draft PR for Matt's side-by-side review)

## Summary
- **CULTURE Dish Creature Stage Driver (`app/src/engine/cultureDishStage.mjs`):**
  - Poses dish creatures live from CULTURE bodies (`CULTURE_PLAN_DISH`) via `cultureCitizenLayout()` — bringing CULTURE's 120 Hz XPBD physics + `cultureMotion.mjs` 12-Principles feel layer (volume-preserving squash & stretch, follow-through masses, damped arcs, head breath) onto the live stage.
  - Driven strictly by the BC6 (`#2818`) `input.culture` stamp via `replayCultureFrame()`, so live and playback match bit-for-bit (`cultureWorldHash` + posed stage items).
  - Preserves exact legacy replay: takes without `input.culture` fall back to `engine/dishCreature.js` byte-identically.
  - Carries over WEAVE (`#2903`) and DO3 (`#2897`, `drawLaw: 1`) stacking: strict `limbs → body (tail → spine) → head` draw order per citizen, with figure ground tagged `band: 'floor'` for `floorFirst`.
  - Smooth wrap-edge alpha fade (`WRAP_FADE_MARGIN = 36`) prevents boundary crossing pops.
- **Wiring (`app/src/gl/liveResolve.mjs`):**
  - Routes `dishAllowed(input)` through `cultureDishStage.append(...)` when `input.culture` is present, falling back to `dishCreatures.append(...)` for pre-`#2828` takes.

## Checks
- `node src/engine/cultureDishStage.selfcheck.mjs`: 6/6 passed (legacy gate, unhosted gate, exact replay hash + item parity, WEAVE `limbs → body → head` + `band: 'floor'`, 120-frame continuity & budget, purity).
- `node src/gl/costTiers.selfcheck.mjs`, `node scripts/selfcheckManifest.selfcheck.mjs`, `npm run lint`, `npm run format:check`, `npm run build`: all green.
