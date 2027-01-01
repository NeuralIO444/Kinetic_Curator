# Staging report — #2941 Entry bundle split (lazy STBN blue-noise data)

Branch: `feat/2941-bundle-split` · Issue: #2941 (part 1: move non-first-frame `stbnData.mjs` out of entry chunk) · Base: `origin/main` `78f963cf`

## What was built

Moves `app/src/gl/stbnData.mjs` (~176 kB base64 blue-noise texture) out of the entry bundle into a lazy chunk loaded right after first-frame init:

- `app/src/gl/stbn.mjs` — replaces static `import { STBN_DATA_B64 } from './stbnData.mjs'` with dynamic `import('./stbnData.mjs')` via `loadStbnBytes()`. `createStbnTexture(gl)` uploads a neutral mid-grey (`128`) 512×256 R8 placeholder synchronously so WebGL init stays synchronous and never blocks first frame, then swaps in the real blue-noise atlas via `texSubImage2D` (preserving the previous `TEXTURE_BINDING_2D` and guarding `isContextLost()` / `isTexture()`) as soon as the chunk resolves.
- `app/src/gl/stbn.selfcheck.mjs` — awaits `loadStbnBytes()` and adds a source pin ensuring `stbnData.mjs` is never statically imported by `stbn.mjs`.
- `app/src/gl/parity/stbnProbe.html` & `app/src/gl/parity/glHarness.html` — `await loadStbnBytes()` before setting `window.__kcReady = true` (caught by independent QA so parity probes never race the async chunk on frame 0).

## Measured bundle impact (`npm run build`)

- Entry chunk (`dist/assets/index-*.js`): **2,648.41 kB → 2,472.74 kB** minified (**-175.67 kB**); **919.25 kB → 785.02 kB** gzip (**-134.23 kB**, -14.6% gzip download).
- Lazy chunk (`dist/assets/stbnData-*.js`): **176.32 kB** (133.28 kB gzip), loaded asynchronously after init.
- Zero `INEFFECTIVE_DYNAMIC_IMPORT` warnings.

## Verification

- `node src/gl/stbn.selfcheck.mjs` — 7/7 passed
- `npm run lint && npm run format:check && npm run build` — clean
