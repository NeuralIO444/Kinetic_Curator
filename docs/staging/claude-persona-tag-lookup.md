# Personas read their library without an extra model

Step 2 of the persona plan Matt approved on 2026-12-22. No issue.

- **Loop:** a persona's library only reached its model when an Ollama embeddings model was connected. On Apple
  Intelligence, and on the house Ollama model, LOIS, DAVIS and the third never read their own files.
- **Change:** a `## ` section may open with a `tags:` line. `pickByTags` matches those tags to the room (the persona's
  own state, a flat show, the peak, the quiet, what is on stage) and the best entries ride the ask. What this bar is about outranks what is merely on stage. Same room, same
  entries; no network. With an embeddings model, ranking by meaning still comes first and tags are the fallback.
- **Library:** the three inspiration files are cut into one entry per idea, so nothing is cut off at 600 characters.
  Words are the existing ones, joined or trimmed; no new claims. DAVIS's full library is step 3 and waits for Matt's read.
- **Names:** only tagged entries travel this way. A check refuses the three real names, and the artist's, in them, and the shared voice
  tells the model never to quote a note or name a person from it.
- **Window:** library text is capped at 400 estimated tokens an ask (embeddings path too, which could reach about 680).
  The Apple helper now starts a fresh session every two answers, not four, so a whole session fits 4,096 tokens.
  `personaVoices.selfcheck` D2 adds it up.
- **Not touched:** the rules path, recorded takes (they replay decisions, they do not ask again), what a persona may do.
- **Not verified here:** the Swift helper is not compiled in this container. The change to it is one number, its
  comment and the generated voice text. On the next Mac build, look for asks that fail on the context window.
- **Known gap:** no entry speaks to `material` yet.

- **Found while building step 4:** in the running app the library was empty, on every path, since #2418. The file list sat
  behind `typeof import.meta.glob === 'function'`; Vite rewrites the call but not that test, so it was always false in the
  browser (dev and production build). Node checks read the files from disk, so none of them saw it. The guard is gone and
  check I1 keeps it out.
  With the library really loading, two more things matter. The embeddings path could read out untagged entries, some of which
  hold real names; now it too reads only tagged, name-checked ones. And stored vectors are rounded to four decimals, so they
  take about a third of the space they would in localStorage.

Checks: `personaArchive.selfcheck` 24, `personaVoices.selfcheck` 6.
