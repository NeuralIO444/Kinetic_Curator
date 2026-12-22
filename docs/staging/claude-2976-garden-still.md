# A GARDEN still no longer depends on what played before it

**Cause, measured in the browser.** The state behind three stills of one scene was dumped and compared: before any
history, straight after, and after 400 frames. The resolver's items and trail lines were identical, so the suspect in the
issue (trail ink) is cleared. What differed was the live loop's own state, which a still never rewound:

- the breath's clock (`loopLifeT`) and its springs, which turn and swell every mark;
- the audio envelopes;
- her idle set and the metro's pulse, which run on wall time and fade in while nobody touches the instrument.

With the GARDEN pin off, main reads up to 2.6 on the worst channel here (the bound was 0.40).

**Change.** All in the test-only still (`window.__kcStill`); live play, takes and exports are untouched.

- `gl/liveLoop.mjs`: a still starts the breath and the envelopes from rest, and reads no idle set or metro pulse while it
  runs. The slider springs are kept: an edit still easing in belongs to the scene (`stillBakeWait` measures one).
- `gl/castRestartStability.selfcheck.mjs`: the GARDEN pin is gone, and the pairs must now be **equal** on every channel
  instead of within a residue.
- `gl/resolveTap.mjs`: the `__KC_TEST_GARDEN` hook had no other user and is removed, with its check.

**Not covered.** A still taken while a palette mix, a wash or a wet field is under way still shows it, and the count of
times CAST was switched on this session still picks the cast. No suite's still measures those as history.

**Proof.** All 5 pairs, and all 5 immediate re-stills, are equal on all 432 channels with GARDEN on.
