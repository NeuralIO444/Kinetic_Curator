# claude/2941-startup-timer: the DEV panel shows how long startup took (#2941)

**Why.** The startup plan has two candidates for the first fix: compiling shaders later, or loading the art tables later. In a slowed-down
desktop browser the shaders looked like the bigger wait, but that says little about an iPad. This adds the numbers to the app so they can be read on one.

**What it shows.** DEV ▸ X-RAY starts with "Startup: first picture after …", split into five parts that add up to it: download the code, read and
run it, build the panels, set up the stage, draw the first picture. A line under them says how much of that went to building shaders.

**How to read it on an iPad.** Turn on Dev mode in Settings (≡), close the app, open it again, then open DEV. It covers the latest launch only, and
nothing is saved or sent.

**How it works.** `main.jsx` and `CanvasPanel.jsx` each stamp a time once. The first picture is the frame after the stage first holds marks. Shader
time is the sum that `diagnostics.mjs` already measured for each compile and link. The live loop and the renderer are untouched.

**Limits.** If a browser does not report when scripts arrived, the download shows as 0 and its time lands in "read and run". On hardware where the
graphics driver finishes a shader on its first draw, that part shows under "draw the first picture" and not in the shader line.

It stops looking after a minute if the stage is still empty, so marks added later are not counted as the launch.

**Checks.** `startupTimer.selfcheck.mjs` (new, 4 checks). Read in a release build in Chromium with software graphics: 1.78 s and 5.20 s at normal
speed, 4.90 s with the processor slowed 4×. The opening scene is dealt at random, and "draw the first picture" went from 0.68 s to 4.02 s between two
launches, so take several launches before drawing a conclusion. Not tried on a real iPad.

**Capture.** `docs/captures-2941-startup-timer/panel.png`, from the release build.
