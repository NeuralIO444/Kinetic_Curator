import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';
import determinismPlugin from './eslint-rules/determinism.mjs';
import {
  DETERMINISM_ALLOWLIST,
  DETERMINISM_FORBIDDEN,
  DETERMINISM_CLOCK_DIRS,
} from './eslint-rules/determinism-allowlist.mjs';

export default defineConfig([
  // 'public/mediapipe' is the vendored MediaPipe runtime (#2153): generated
  // third-party glue shipped verbatim so hand tracking runs fully offline —
  // not this repo's code, ignored like the build output beside it.
  globalIgnores(['dist', 'eslint-rules/fixtures', 'public/mediapipe']),
  {
    // Tooling configs run in Node, not the browser.
    files: ['vite.config.js', 'eslint.config.js', 'playwright.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.{js,jsx}'],
    extends: [js.configs.recommended, reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    // #2943 — the plugin's default is a warning, which let 11 stale-closure reports pile up behind a green lint.
    // A deliberate exception is waived on its own line, with the reason.
    rules: { 'react-hooks/exhaustive-deps': 'error' },
  },
  {
    // Determinism law (#1637, audit fix 4): no unseeded Math.random and
    // no wall-clock reads in engine paths without a reasoned, exact-count
    // allowance. This block is also what brings .mjs files under lint —
    // for this rule only.
    files: ['src/**/*.{js,mjs,jsx}'],
    plugins: { determinism: determinismPlugin },
    rules: {
      'determinism/no-unseeded-random-or-clock': [
        'error',
        {
          allow: DETERMINISM_ALLOWLIST,
          forbidden: DETERMINISM_FORBIDDEN,
          clockDirs: DETERMINISM_CLOCK_DIRS,
        },
      ],
    },
  },
  {
    // A name nobody defined stops the stage at run time, and the .mjs files (most of the engine) were linted for determinism
    // only, so a forgotten import passed every check.
    files: ['src/**/*.mjs', 'scripts/**/*.mjs', 'e2e/**/*.mjs'],
    // Some of them run in Node too (the kernel, the checks), so both sets of names are known.
    languageOptions: { globals: { ...globals.browser, ...globals.worker, ...globals.node } },
    rules: { 'no-undef': 'error' },
  },
  {
    // Selfchecks are the harness, not the instrument: they stub dice and
    // clocks precisely to prove the production code deterministic. The
    // #553 guard excluded them from its scan; the exclusion carries over.
    files: ['src/**/*.selfcheck.mjs'],
    rules: { 'determinism/no-unseeded-random-or-clock': 'off' },
  },
]);
