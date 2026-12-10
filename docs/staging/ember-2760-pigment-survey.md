# Staging report — ember/2760-pigment-survey (PG0, issue 2760)

**What shipped:** one new document, `docs/design/pigment-survey.md` — the
colour-mix survey the pigment program's phase PG0 asks for (parent issue
2361; spec `docs/design/loot-gaps-spec.md` §2). Docs only: no code, no
selfcheck, no manifest changes.

**Base:** `origin/main` at `980a5182`. Every `file:line` in the survey was
verified by reading the file on this tree; no stale checkout was probed.

## Survey result

- **PAINT — 9 sites.** Already spectral: the KM core
  (`gl/pigmentKM.mjs`), the deposited layer's reflectance
  (`gl/vortex.mjs` `packPigmentDeposited`), and ACCUM's absorption through
  the deposited layer (`gl/accum.mjs` pigDep). RGB today: dish pigment
  exchange (`engine/dishPigment.mjs`), the #287 leak drift
  (`engine/particles.js` — the same working copy), GROUND lean
  (`engine/kernel/color/index.js` `applyLean`), dish-creature drying
  (`engine/dishCreature.js` `mixHex`), and the wet over-composite
  (`gl/accum.mjs` `OVER_WET_FS`). The Riso finish is PAINT by family but
  ruled multiply-not-spectral (2026-12-09 ruling L1 in the loot-gaps
  spec), so it is declared and excluded from migration.
- **LIGHT — 2 sites.** ACCUM trails/glow/bloom (ruled, never touched) and
  the palette MIX frame dissolve (`gl/paletteMix.mjs` — finished frames
  dissolving, not colour tokens blending).
- **Ambiguous — 9 sites**, each flagged with the question that decides
  it; none decided in the survey. Headline: the quad shader's two-channel
  tint composite (`gl/shaders.mjs` :467) — the survey recommends an
  explicit ruling on that one before any PG4 list is drawn. The three
  palette-crossfade lerps (tintWash, tintInject, voices) share one
  question; the wash-body and plate accent↔ink ramps share another.
- **Not a colour mix — 6 entries**, including `assets/gradient.js`
  (ruled not paint, 2026-12-07 — recorded, not re-decided), the gradient
  map (self-declared per-tone recolour), and the Canon BLEND in
  `data/canon/response.js`, which blends kineme amounts, not colour.

**Proof-slice site named for PG2:** `applyLean` in
`engine/kernel/color/index.js` (:75) — reasoning in the survey §3. The
parent spec's originally named target (a Canon ink blend) does not exist
as a colour site in the tree; the survey records that and names the
closest lawful stand-in.

## Verification

- Sweep method: the issue's start list read in full, then a full-source
  grep sweep over `app/src` for `lerpHex` / `lerp` / `mix` / `blend` /
  `multiply` / `overprint` on colours and hex/RGB interpolation; every
  hit was read at its line before being classified, excluded, or flagged.
- `npm run format:check` in `app/` runs `prettier --check .` over the
  `app/` tree only; both new files live at repo-root `docs/`, outside
  that scope, so the check does not cover this change. (It also could
  not execute in this worktree — prettier is not installed here, no
  `node_modules` — and installing solely to check out-of-scope files
  was not warranted.) No unrelated file was reformatted.
- No selfcheck was added: the phase is docs-only and there is no
  behaviour for a selfcheck to pin. PG1/PG2 carry the selfcheck duties
  (reference-pair pin; LIGHT byte-identity pin) per the loot-gaps spec.

## Not done / by design

- No PR opened and nothing merged — Ember QAs and publishes.
- No ambiguous site was decided; the nine questions in survey §4 are the
  banked rulings for Matt, to be asked one at a time per the standing
  line discipline.
- The survey references the parent issue (2361) and the phase issues
  (2761–2763) in prose only; the publishing PR carries its own closing
  line as Ember directs.
