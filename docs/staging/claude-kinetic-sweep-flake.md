# Staging: the KINETIC sweep check knows that a look can deal from kits

Branch `claude/kinetic-sweep-flake`. No issue: `kineticSweep.selfcheck` failed on #3012, which does not touch it.

The check says a LOOK tap deals marks of the look's own categories. Since #1944 a look that names kits deals from the kits, and
a kit may hold other categories: BOTANICA has radial diatoms and linework ferns. That is the deal working as ruled, and it
came up about once in 230 taps, so the check failed by chance on any branch.

It now asks for what the deal promises: a look with kits deals only from them, and a look without deals only its categories. Counted over 3,231 taps: 14
dealt a mark outside the categories, and every one of those marks was in the look's kits. No app code changes.
