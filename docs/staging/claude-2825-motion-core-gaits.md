# Staging: gaits on the live stage pose through Motion Core (#2825)

Branch `claude/2825-motion-core-gaits`, on top of #2824. Closes #2825. Byte-identical.

`composePose` stacks two motions on one mark. A gait also needs a child to ride its parent, which it does not do, so Motion
Core gains `composeJoint` for that half (added with #2823, used here). `poseConstruct` now asks `gaitNodePose` for each
piece's own pose and hangs it on its parent with `composeJoint`. A creature's gait scale stacks over its own pose through
`composePose`, as CULTURE's already did.

Every Canon gait is a registered source on the bar clock (`gait-stage:organic-performing` and so on), answering through the
same `gaitNodePose`. The assembled creature's own walk was already registered (`rigSources.js`).

**Not wired:** the running app does not load these source records. The stage runs the same functions directly; the records are
read by the mover law's check, which holds them equal to the stage.

The style feel of #2827 swings a piece about its parent's joint, which is a rotation about a pivot. It keeps its own few lines
in `gaitStage.js`: nothing else needs that rule yet.

**Checks** (`moverLaw.selfcheck`, 16): all 33 Canon gaits at three beats equal the old pose bit for bit on a seven-piece tree.
The gait, creature and culture suites pass unchanged.
