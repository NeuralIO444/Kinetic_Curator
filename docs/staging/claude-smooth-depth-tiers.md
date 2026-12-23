# A Look change no longer swells the marks to fill the screen

Found while filming the persona's Look changes for Matt. No issue.

**What happened.** Marks get part of their size from a depth tier. During a Look change the tier count travels (3, 2.6, ... 1.01, 1), and
the size was divided by the count minus one. Just above 1 that made marks up to 146 times too big: for about a quarter of a second near the
end of the change the stage filled with one flat colour. It also reshuffled every size on every frame of the change. The bug is older than
this month's motion work; a build from the morning of 2026-12-22 shows it too.

**Now.** Between two whole counts each mark goes smoothly from its size under one to its size under the other.

**What stays.** A whole tier count gives exactly the sizes it always did. It comes with mark law 2, so takes recorded before it play as recorded.

**Checks.** `engine/depthTiers.selfcheck.mjs` (3, new).
