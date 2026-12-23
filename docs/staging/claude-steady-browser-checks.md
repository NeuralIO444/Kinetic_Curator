# Staging: claude/steady-browser-checks. Two browser checks boot the factory scene

No issue. Test files only; nothing in the app changes.

## The defect

`stillBakeWait.selfcheck` and `truncationOverflow.selfcheck` opened the app without a `boot` parameter, so every page load dealt a random Look. On software graphics a heavy Look is many times slower than a light one, and it leaves a different wash behind the scene. On 2026-12-23 that turned three pull requests red (#3045, #3047, #3048):

- `stillBakeWait` ran past the 3600 s cap on one run, and on another failed load 5 with a ratio of 0.38 against a tolerance of 0.35.
- `truncationOverflow` hit a 180 s wait at line 326 after 631 s.

The same shard passed on #3046, which contains #3045.

## The fix

Both suites open `?boot=factory`, the parameter other browser suites already use. No assertion, tolerance or timeout changed.

## Proof, on this container (4 cores, software graphics)

- `stillBakeWait`: 12 groups pass in 8 min 18 s. All five loads are identical: race against settled 26.792, race against reference 0.498, ratio 0.019 (tolerance 0.35). Before, it never finished here.
- It still catches its defect: with both `building` gates taken out of `gl/liveLoop.mjs` (commented out, so the source pins in section A still match and section B gets to run), the first load fails with a ratio of 1.02.
- `truncationOverflow`: 18 checks pass in 24 s.

The part of the app read by `truncationOverflow` is labels and boxes in the chrome, which do not depend on the Look.

## What this leaves out

These suites no longer sample stills under random Looks. The 0.38 on #3047 came from one of those, and it was not shown whether that Look has a still that is really unsteady. A check that walks named Looks would answer it; a random one cannot.
