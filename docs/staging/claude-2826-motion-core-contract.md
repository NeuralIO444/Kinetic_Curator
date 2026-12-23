# Staging: the contract fills kineme slots from the registered sources (#2826)

Branch `claude/2826-motion-core-contract`, on top of #2825. Closes #2826. Byte-identical; the shader is untouched.

`sceneContract` wrote each table entry by hand, once for marks and stacks and once for regions, so the stacking rule lived in
two places. Both now ask `kinemeSlotEntry` in `kinemeSources.js`, the file that registers the kinemes and holds their CPU
poses. A library mover with no registered source is refused by name instead of reaching the shader. Phrase slots still come
from `kinemePhrases.js`, which times them; their steps are library kinemes, held to registration by the mover law.

**Checks** (`moverLaw.selfcheck`, 18): every entry equals the hand-written one, key order included, under both clock laws; the
pose a source answers with is the pose its slot plays; the contract holds no hand-written entry.
