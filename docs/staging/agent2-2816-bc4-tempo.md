# BC4 (#2816): tempo authority

Branch `agent2/2816-bc4-tempo`, stacked on BC3 (`agent2/2815-bc3-note-periods`). Spec: `docs/design/beat-clock-spec.md` §3.3, rulings C4 and C5.

**State: clock law 3 is built and dark** (known, not live, not stampable), as v1 was in BC2a. The stage runs law 2 until the hook below is wired. The tempo door (next section) is live as soon as this merges.

## What changed

Live on merge:
- `applyAction` refuses `SET_BEAT_BPM` unless the cause is the artist (none, `performer`, `midi`) or the QUEEN's nudge path (`lean`). Any other cause is refused.
- A QUEEN nudge is capped at ±3% of the current BPM. Her old 3 BPM step was 5% at 60 BPM.
- `wireEventBus` passes the event's cause (and `tapAgeMs`) into the action. Without it the door cannot see who asked.

Dark until the hook:
- Clock law 3 (`TEMPO_LAW`): the frame clock runs a second musical clock and movers' count with the tempo authority in the integrator. A tap bends the beat into phase over one beat (rate stays between 0.5× and 1.5×). A hand's BPM stands at once. The QUEEN's BPM glides at most 3% per bar.
- Recorded input: the store keeps `beatBpmBy` (`hand` | `queen`) and `beatTap` (`{ n, atMs }`, loop time). A law-3 frame record carries `tempo: { bpm, by, tap }`; its `bpm` is the tempo in force.
- `tapAnchorMs` (gl/beatClock.mjs): the run of taps averaged into one beat instant.

Laws 0–2 return the same records byte for byte, with or without taps and glides.

## Files

`app/src/gl/tempoAuthority.mjs` (new) and its selfcheck (new), `gl/frameClock.mjs`, `gl/musicalClock.mjs` (optional `shape` argument), `gl/beatClock.mjs`, `engine/clockLaw.mjs`, `state/applyAction.js`, `state/slices/layoutSlice.js`, `composition/wireEventBus.js`, `gl/takeManifest.mjs` (its all-stamps run names the live law, since law 3 is not stampable yet), `gl/clockLawV1.selfcheck.mjs`, manifests.

No one-writer file is touched.

## Proof

- `gl/tempoAuthority.selfcheck.mjs`: 8 checks (align within one beat with no jump; hand outright; glide within 3% in every one-bar window; persona refused; laws 0–2 byte for byte; law 3 stamps; tap anchor; replay and restart).
- Related run: 101 suites, 99 passed first time. `clockLawV1` failed on its old "3 is unknown" pins; updated, 6/6 pass.
- **Not verified:** `gl/castRestartStability.selfcheck.mjs`. Its browser section did not finish on this 2-core machine, in the list or alone (580 s).
- ESLint and Prettier clean on the changed files.

## Hook (to wire at its turn)

`app/src/gl/liveLoop.mjs`, in the `frameClock.tick({ … })` call, after `law: s.clockLaw,`:

```js
      tempo: { by: s.beatBpmBy, tap: s.beatTap }, // Beat clock BC4 (#2816): who set the tempo, and the last tap
```

`liveResolve.mjs` and `particles.js` need nothing.

Same PR, not one-writer files:

`app/src/components/BeatButton.jsx` (no visual change): import `tapAnchorMs` with `tapBpm`, and in `onTap` replace the emit line with

```js
    if (bpm != null) emit(Events.BEAT_BPM, { bpm, tapAgeMs: now - tapAnchorMs(next) });
```

`app/src/engine/clockLaw.mjs`: `export const LIVE_CLOCK_LAW = 3;` and drop the "not LIVE" sentence.

Then move the law pins in `gl/clockLawLive.selfcheck.mjs`, `gl/clockLawV1.selfcheck.mjs`, `gl/frameClock.selfcheck.mjs` and `gl/tempoAuthority.selfcheck.mjs` (F) from 2/3 to 3/4. Those four fail on a trial flip; `takeManifest`, `performanceFile`, `playback`, `clockLawShared` and `kinemeNotePeriods` pass.

## Open at wiring time

- **Playback, contract side.** A take's frames replay their own records, but the loop's own tick (GPU kinemes, phrases) reads the live `beatBpm`, which is not a playback scene key. This predates BC4. Under law 3 a tap made during playback would also bend it.
- **Bar rebuild.** `curator/clockRecord.js` rebuilds bars from the store BPM. After a tap or during a glide, law-3 bars differ. It should read `frameClock.bar` for law-3 takes.
- **Store BPM during a glide.** The metro, cast recast and `beatMs` read the target BPM, which can lead the clock by a few percent.
- **The QUEEN is live today.** `GATE_OPEN` is true (`curator/queenChannel.js`), so the cap at the door changes her live steps below 100 BPM as soon as this merges.

## Choices for Matt

| # | Choice | Built | Recommendation |
|---|---|---|---|
| 1 | Does a tap align the beat only, or also the downbeat? | Beat only | Keep. A tap does not say which beat is "one". |
| 2 | Phase from the last tap, or the average of the run? | Average of up to 4 | Keep. One early finger does not set the phase. |
| 3 | Do presets, typed BPM and MIDI move the phase? | No, tempo only | Keep. |
| 4 | Is the 3% cap also applied to each nudge at the door? | Yes | Keep. It protects the stage before law 3 is live. |
| 5 | When does law 3 go live? | Dark | Wire the hook as the next turn on `liveLoop.mjs`, after BC3 merges. |
