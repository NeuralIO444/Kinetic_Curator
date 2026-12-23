# STOPS: marks travel through a list of points on the play timeline (part of #2980)

**What it does.** While a take plays, STOPS (0 to 3) sits beside the timeline's MIX. At 0, the default, a glide is what it was. With stops, the marks of every board change gather, pass through that many points of the stage, slowing at each, and open out into the next picture. HYPE's HTween waypoints.

**The points** are crossings of the stage's thirds, dealt from the glide's own seed, going round from one corner in one direction, so the marks sweep and never double back. A mirrored picture keeps to its middle and stays a mirror image. New marks open up as the travellers come home; leaving marks go as they set off.

**Where.** `engine/kernel/waypoints.mjs` (points, path, timing), `itemMorph.mjs` `blendItems(…, via)`, `liveResolve.mjs`, `playback.mjs` `setPlaybackStops`, `TakeStrip.jsx`.

**What stays.** The live stage never has stops, and neither does a take recorded before the play timeline (#2868): both resolve as they did. STOPS is a setting of the timeline, like MIX, and is not saved in a take. The same take at the same settings gives the same frames, also after a seek.

**Choice for Matt.** How small the crowd gets at a point (`STOP_GATHER`, 42 percent), how much longer each stop makes a glide (`STOP_TIME`, half a MIX), the dealt points (placing them by hand would be a next step), and off by default.

**Checks.** `engine/kernel/waypoints.selfcheck.mjs` (6), `gl/playback.sleight.selfcheck.mjs` S7, the 196 suites that touch the glide, the resolver or playback, and a take recorded and played in the running app.
