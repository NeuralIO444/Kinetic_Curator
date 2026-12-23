# COUNT: stamps count the bars

**Asset library plan, step 5, first half** (approved by Matt "as written"; "Bars, like a counter", 2026-12-23). On top of
`claude/grow-families`.

- **Numbers** (`stamp_num_01` to `05`) read the bar: 01, 02, 03. They roll up like a mechanical counter, quick in and slow to
  settle, over one beat.
- **Letters** (`stamp_letter_01` to `03`) step through the alphabet from their own letter, one a bar. **V01D** counts its two
  digits.
- **Symbols** (`* @ # % + x`, the arrow) write themselves stroke by stroke and swing a little. The **barcode** comes in bar by
  bar and a wave runs through it. These belong to GROW and WAVE.
- **COUNT** is a new dial under APPEARANCE: off, every two bars, every bar (the default), every beat.

How: `data/countMarks.mjs` says what each stamp reads and where; `gl/countLaw.mjs` turns the motion clock into a number and a
roll; the quad shader wipes the stamp's field and writes the characters from distance maps, so they stay sharp at any size. The
characters are KC1's own letterforms, no longer the device's font.

Mark law 5: a take recorded before this draws its stamps as it did. A still is never caught mid-roll; a loop counts its own bars
and closes.

**Choices for Matt.** All number stamps show the same bar. PRAY keeps its word. An SVG export still shows the drawn 01 and 99.

**Checked.** `countLaw.selfcheck`, `growLaw.selfcheck`, the related suites, and the built app over several bars.

Still to come in step 5: the split of spiral and hatch.

**Replays.** GROW, WAVE and COUNT read the bar the take was recorded on (`playback.mjs` hands over the recorded clock), not the
running stage's. Recorded a take in the built app, waited, played it back: the same number, roll and wave on every frame.

## Name on the panel
- The dial reads NUMBERS. COUNT is already the dial for how many marks the layout deals, and two dials with one name would be hard to tell apart.
