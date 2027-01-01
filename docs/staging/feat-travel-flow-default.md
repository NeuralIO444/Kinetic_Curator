# Staging report — TRAVEL: flow ON by default for fresh launches

Branch: `feat/travel-flow-default` · Issue: No issue (requested by Matt 2026-12-31) · Base: `origin/main` `78f963cf`

## What was built

- `app/src/state/slices/layoutSlice.js` — sets initial fresh-launch `layoutParams.transport` to `'flow'` (`{ ...DEFAULT_LAYOUT_PARAMS, transport: 'flow' }`).
- `app/src/state/slices/layersSlice.js` — sets new layer `freshSnapshot()` `layoutParams.transport` to `'flow'`.
- `DEFAULT_LAYOUT_PARAMS.transport`, `normalizeLayoutParams()`, and `data/recipeDefaults/epoch-1.json` intentionally stay `'still'`, so all existing saved projects, pre-#1574 documents, and epoch-1 recipe links continue to open identically (`'still'`).

## Verification

- `node src/engine/travel.selfcheck.mjs`
- `node src/state/projectDocument.selfcheck.mjs`
- `node src/state/firewall.selfcheck.mjs`
- `node src/state/recipeUrls.selfcheck.mjs`
- `npm run lint && npm run format:check && npm run build`

## Not done (by design)

- Opened as a **Draft PR** (motion-changing default) for Matt's eyes before merging.
