# Staging report — CI Playwright worker cap

Branch: `ci/playwright-ci-workers` · Issue: No issue (CI reliability fix approved by Matt) · Base: `origin/main` `07a0f2e3`

## What was built

- `app/playwright.config.js` — adds `workers: process.env.CI ? 2 : undefined` so `e2e-smoke` runs at most 2 headless Chromium workers in parallel on CI instead of Playwright's uncapped default (6 workers on the 12-core Mac Studio, which drove load averages above 200 and caused random 60-second test timeouts on unrelated specs).
- Local `npm run test:e2e` outside CI is unchanged (`workers: undefined`).

## Verification

- `npm run lint` — clean
- `npm run format:check` — clean
- `npm run build` — clean
