# Staging: SWARM uses the whole stage

Branch `claude/2926-swarm-roam`. #2926, the last of its three layouts. Matt, 2026-12-20: "wider roam — the flock uses the whole stage", and every animation a layout makes is smooth.

- The flock is now five flights of one flock. Each follows a slow curve over the stage, so while one crosses the left another turns on the right (`engine/wideRoam.mjs`).
- Birds ease into every push, as HYPE and DEEP do (#2925), so they bank instead of twitching. Their speed is unchanged.
- Measured on the real resolver: the flock stands over 53% of the stage at once, was 27%. The hardest changes of speed fall to about a quarter.

A press on SWARM, or its voice, stamps it (`layoutLaw: 1`). A saved project, a link or a take without the stamp flies as it was made.

**Choices for Matt**: five flights; one sweep across in 37 s and up and down in 23 s; the strength of the pull.

Verified: `engine/wideRoam.selfcheck.mjs`.
