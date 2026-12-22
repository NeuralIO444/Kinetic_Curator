# BC4 (#2816): tempo authority

Built on BC3 (#2815). Spec: `docs/design/beat-clock-spec.md` §3.3, rulings C4 and C5; Matt's rulings of 2026-12-21 on #2816.

**What a player notices.** Tapping BEAT now lands the beat under the finger within one beat, without a jump. A preset, a typed BPM and MIDI
change the tempo only. When the QUEEN follows the music, the tempo glides, at most 3% in a bar. No other persona can set the tempo.

## What changed

The door:

- `applyAction` refuses `SET_BEAT_BPM` unless the cause is the artist (none, `performer`, `midi`) or the QUEEN's nudge path (`lean`). Any other cause is refused.
- A QUEEN nudge is capped at ±3% of the current BPM. Her old 3 BPM step was 5% at 60 BPM.
- `wireEventBus` passes the event's cause (and `tapAgeMs`) into the action. Without it the door cannot see who asked.

Clock law 3 (live):

- Clock law 3 (`TEMPO_LAW`): the frame clock runs a second musical clock and movers' count with the tempo authority in the integrator. A tap bends the beat into phase over one beat (rate stays between 0.5× and 1.5×). A hand's BPM stands at once. The QUEEN's BPM glides at most 3% per bar.
- Recorded input: the store keeps `beatBpmBy` (`hand` | `queen`) and `beatTap` (`{ n, atMs }`, loop time). A law-3 frame record carries `tempo: { bpm, by, tap }`; its `bpm` is the tempo in force.
- `tapAnchorMs` (gl/beatClock.mjs): the run of taps averaged into one beat instant.

Laws 0–2 return the same records byte for byte, with or without taps and glides.

## Wiring

- `gl/liveLoop.mjs` (Matt's grant): the frame clock gets `tempo: { by, tap }`. The cast recast and the motion floors' beat read the clock's
  BPM instead of the store's, which already holds the target while a glide runs.
- `components/BeatButton.jsx`: a tap also says how long ago its beat fell. No visual change.
- `hooks/useMetroPulse.js`: during a glide each beat is timed by the clock's BPM. The timer now makes up for its own lateness, so the metro no
  longer drifts, and a hidden tab does not come back with a burst of beats.
- `gl/playback.mjs`: while a take plays, the loop's own tick runs at the tempo the take's clock had on that frame. A live tempo or tap no
  longer bends it.
- `curator/clockRecord.js` `takeBars`: a law-3 take's bars come from its recorded clock (the scrub strip and the recap read them). An older
  take is rebuilt as before.
- `engine/clockLaw.mjs`: `LIVE_CLOCK_LAW` 3. Takes and projects write `clockLaw: 3`; 1, 2 and absent still load and replay as recorded.

## Not changed

The metro runs on wall time, so after a tap its pulse follows the taps' tempo but not the phase bend of the first beat. Phrases and the queue in
DAVIS still count from the BPM on the dial.

## Proof

- `gl/tempoAuthority.selfcheck.mjs`, 10 checks: align within one beat with no jump; a hand's BPM at once; the glide within 3% in every one-bar
  window; a persona refused; laws 0 to 2 byte for byte; stamps; tap anchor; replay and restart; the wiring; a take's bars and playback tempo.
- The clock, take, playback, strip and recap suites pass.

## Choices for Matt (all kept as built, ruled 2026-12-21)

A tap aligns the beat, not the downbeat. The phase is the average of up to 4 taps. Presets, typed BPM and MIDI do not move the phase. The 3% cap
also holds for each nudge at the door.

## Fixed after review

- After a take stopped, the live clock crept from the take's tempo back to the dial when the QUEEN had set it. It now stands at the dial at once.
- A tap made while paused was lost, and a glide jumped, on the frame that resumes. Neither happens now.
- `e2e/beat-metro.spec.js` watched `setInterval`, which the metro no longer uses. It now watches the timer the metro asks for, at tempos nothing
  else in the app shares.
- A take that starts inside a bar shows a short first bar, because its bar lines are the session's real ones.
