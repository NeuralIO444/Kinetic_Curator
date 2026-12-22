# #2959: a take casts its dish fresh

Before this, a take carried the CULTURE dish's per-frame stamps but not where the dish stood when the recording began. A dish that was already running could not be rebuilt from the file.

- **The take's first frame starts the dish over.** `restartCultureWorld` does it in place, so the shell, the room bridge and the loop keep the world they hold. What they handed it (the room last heard, the rock's reader) stays.
- **A world's first stamp carries `born: { seed, motionLaw }`.** `replayCultureFrame` begins a dish on that key and steps it with every stamp after, so the take alone rebuilds it. A new seed during a take stands a new dish, and that one tells its own birth.
- **What does not change.** With the dish off there is no key at all. Under older clock laws there is no stamp and no restart. Old takes stay as they are.
- **Not covered.** The retro ring begins mid-session, so its capture has no birth. `replayCultureFrame` returns null for it instead of guessing.

The dish is not drawn yet, so nothing on stage looks different today, and no playback path draws the rebuilt dish until the takeover does.

Checked in `engine/cultureClock.selfcheck.mjs` G: a dish that ran 90 frames, then a 120-frame take, coded and decoded, rebuilds to the same world hash.
