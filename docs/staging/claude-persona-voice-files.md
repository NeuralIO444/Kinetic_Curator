# claude/persona-voice-files: each persona speaks from its own file

Step 1 of the persona plan Matt approved on 2026-12-22. No issue.

**Before.** What LOIS, DAVIS and the QUEEN tell the on-device models was typed twice in code: once for Ollama, once for Apple's model. The persona files
had no say in it, and the two copies had drifted apart.

**Now.** The words live in `app/src/personas/archive/<id>/voice.md`, with the rules all three share in `archive/voice-shared.md`. Edit the file, run
`node scripts/writePersonaVoices.mjs` from `app/`, commit. The script writes both copies, and a check fails if either differs from the files.

**What changes for the player.** With Ollama, nothing: the prompts are byte for byte what they were. With Apple's model, two old lines are corrected. It
was told the solo room is called DAVIS ALONE, a name the app stopped sending (it sends OVERLAP ALONE), and DAVIS now also hears which sound
features to conduct from, as he does with Ollama. Its paragraphs also keep their line breaks now; they used to run together.

**Check.** `personaVoices.selfcheck.mjs`: both copies match the files, the verdicts named are the ones the app sends, she stays unnamed, and each
voice takes under half of the model's window.

**Not checked here.** There is no Swift compiler in this container, so the Mac helper was not built. Only its text block changed, to Swift raw strings. On the next Mac build, check that
the log says `kc-mind: built with Foundation Models`: the build script falls back quietly if the Swift does not compile.

**Next (step 2).** Longer libraries, and more of them in each ask.
