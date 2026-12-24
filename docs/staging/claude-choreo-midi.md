# MIDI pads ask CHOREO for moves

Refs #3060, #617 (its hardware acceptance and the iPad route stay with Matt).

Every registered CHOREO move is a MIDI trigger target, `move.<id>`: lean, gather, open, swell, ring, wave, grove, moon. A pad learns one in DAVIS, MIDI, like any other row; it asks through `choreoApi.move`, four bars long (a trip into another layout takes its six), starting on the next beat. A pad is the artist's hand, so it neither uses nor waits for the personas' one big move in 16 bars. A move added later gets its row by itself. MOTION is already a knob (`stage.motion`).

Nothing changes on stage until a pad is learned.

Rollback: revert the commit; a saved mapping to a `move.` target is then dropped by the sanitizer.
