# claude/2978-poles-roll-check: the POLES dice check no longer fails one run in 25

Test only. `polesRoll.selfcheck` rolls KINETIC 60 times, then counts how often CURATE turns POLES on. CURATE keeps the standing Look, and four
Looks name their own POLES, which every press rightly keeps. When the last KINETIC roll dealt one of those, the count read 60 of 60 and the check
failed (it did on #2999). The check now stands on a Look that names none before it counts.

**Proof.** Forced onto LODESTONE, the old check fails every time. Before: 1 of 24 runs failed on main. After: 0 of 60.
