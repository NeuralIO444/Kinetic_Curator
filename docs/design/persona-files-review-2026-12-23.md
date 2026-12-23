# Persona files review — Kinetic_Curator

Read-only review against `origin/main` @ `0d8cb409` (2026-12-23). Nothing in the repo was changed.
Scope: the three persona specs, all 19 `kc-persona/1` records in `app/src/personas/`, the registry / band /
chemistry / archive / tuning machinery, every Archive folder under `app/src/personas/archive/`, and the two
scripts that consume the text (`personaVoices.mjs`, `personaMcpServer.mjs`).

> **Since this review.** It describes `main` at `0d8cb409`. #3065 has acted on the "A" additions and most of the writing:
> every archive is tagged (14 to 42 entries each, so all 19 can be retrieved), the horns, the Governor, TASTE, TE and the
> nine voices have works, methods and taste shelves, and the QUEEN's voice is longer and has a methods shelf. Still open
> from section 4: the briefs are unsigned, the band's numbers in `tuning.json` are not ruled, the three horns and ESCHER
> have no voice file until lines are signed, and the missing record slots (LOIS's taste, the QUEEN's lens and states, the
> GOVERNOR's and the horns' lenses) are not filled.

## The headline findings

1. **Two personas are real; seventeen are scaffolding.** DAVIS and LOIS have deep, working files. ESCHER is a
   solid third. Everyone else's Archive is the same five short template files (~3.3–4.7 KB total each), and
   most records carry only a fraction of the slots the schema allows.
2. **Most of the Archive cannot be read by the personas at all.** The live retriever
   (`personaArchiveLive.js`) only ever hands a model chunks that carry a `tags:` line — tagged chunks are the
   ones checked to carry no real name. DAVIS and LOIS have 42 tagged sections each, ESCHER 17, the QUEEN 4 —
   and **the other 15 personas have zero tagged sections**. Their shelves exist on disk but are invisible to
   Mind/MegaMind retrieval today.
3. **Every brief is unsigned.** All 19 `brief.md` files still carry the UNSIGNED banner. Under the dossier
   rules (kernel spec §4b) a brief is a draft until Matt signs it, so the whole cast's "creative brief" layer
   is formally still draft copy.
4. **The band cannot play yet, and the files say why.** In `tuning.json`, every band number — trade rate,
   solo lengths, step caps, agree/disagree/lay-out odds for all eight seats, and all 56 relation biases — is
   `null`. `band.mjs` is explicit: on a null table the band does nothing. The only real numbers in the table
   are the per-persona knobs (LOIS's cut/praise gates and rank weights, DAVIS's bold band, the QUEEN's sway
   constants, HYBRID's palette-gravity drift). Chemistry (adapters A5) can only shift biases that are ruled
   non-null first, so it currently has nothing to learn onto.

## 1. Per-persona table

Record slots key: **I**dentity · **L**ens · **T**aste vector · **P**rinciple · le**X**icon pointer ·
**S**tates · po**W**er · **H**ead · **R**elations · **D**octrine. Archive size is total bytes of the persona's
folder on `origin/main`. "Tagged" = archive sections carrying a `tags:` line (the only sections retrieval can reach).

| Persona (callsign) | Kind | Record slots present | Archive files | Archive size | Tagged sections | Verdict |
|---|---|---|---|---|---|---|
| davis (OVERLAP) | director | I L T P X S W H R — full | 9: standard 5 + methods, taste, voice, works | 21,564 | 42 of 48 | The reference build — deep, sourced, operational |
| lois (COVER) | director | I L P X S W H R — no taste slot | 9: standard 5 + methods, taste, voice, works | 18,846 | 42 of 48 | Nearly as deep; his taste lives in tuning knobs, not his record |
| escher (INTERLOCK) | director | I L P X S W H R — no taste (deliberate) | 7: standard 5 + methods, works | 10,200 | 17 of 22 | Real third director on paper; no voice, no taste shelf yet |
| queen (—) | listener | I P X W H R — no lens, states, or taste | 6: standard 5 + voice | 5,453 | 4 of 10 | Best rulings file of the cast; thinnest voice of the trio |
| governor (—) | governor | I P W R | 5 | 4,671 | 0 of 7 | A seat and a principle; four open questions still sitting in his rulings |
| greiman (HYBRID) | doctrine | I D P W S R | 5 | 3,978 | 0 of 7 | The fullest horn record; archive still template |
| ashworth (SWISS GRIT) | doctrine | I D P R | 5 | 3,957 | 0 of 7 | Doctrine stub — four slots and template files |
| haeckel (SPECIMEN) | voice | I T | 5 | 3,813 | 0 of 7 | Taste only; the one voice with a Canon style bound (`engraved`) |
| carson (BLAST) | doctrine | I D P R | 5 | 3,789 | 0 of 7 | Doctrine stub; one relation, no states, no power |
| mohr (MONO AXIS) | voice | I T | 5 | 3,779 | 0 of 7 | Taste only, template archive |
| benjamin (HARD EDGE) | voice | I T | 5 | 3,778 | 0 of 7 | Taste only, template archive |
| molnar (NEAR GRID) | voice | I T | 5 | 3,760 | 0 of 7 | Taste only, template archive |
| menkman (COMPRESSION) | voice | I T | 5 | 3,758 | 0 of 7 | Taste only, template archive |
| anadol (LATENT DRIFT) | voice | I T | 5 | 3,745 | 0 of 7 | Taste only; backstory is a disclaimer, not a life |
| reas (PROCESS FIELD) | voice | I T | 5 | 3,739 | 0 of 7 | Taste only, template archive |
| stock (VORTEX) | voice | I T | 5 | 3,732 | 0 of 7 | Taste only, template archive |
| oxman (GROWN) | voice | I T | 5 | 3,722 | 0 of 7 | Taste only, template archive |
| taste (TASTE) | judge | I L P R | 5 | 3,300 | 0 of 7 | One lens line; the judge has no taste slot of its own |
| te (TE) | voice | I P R | 5 | 3,276 | 0 of 7 | Thinnest overall — honest about being an idea, but only an idea |

Shared file: `archive/voice-shared.md` (1,666 bytes) — the common prompt preamble every model voice reads
(tier word budgets, state/face rules, "silence is the default"). It is well written and complete for its job.

## 2. Per-persona detail additions

Two kinds of addition recur. **(A) The standard growth** — the same fix applied to many personas: tag the
existing sections so retrieval can reach them; add the grown shelves (`works.md`, `methods.md`, `taste.md`)
the archive parser already supports; sign the brief. **(B) Persona-specific** — content only that persona
can carry. (A) is listed once per persona where it applies; (B) is the real substance.

### davis (OVERLAP) — the reference build
Already has all nine files; methods (15 entries), taste (9), works (7+) are each written the house way:
tagged, sourced per entry, and phrased as a move KC-1 can make ("Move: settle the cast, the palette and the
layout, then turn JITTER, SPREAD or DENSITY up and roll").
- (B) His record's `canonStyle` is `null` — the only gap in an otherwise full record. Bind a Canon style or
  record in `canon.md` why none fits.
- (B) `rulings.md` (1,098 bytes) is mostly the standing-laws boilerplate. DAVIS has years of Matt rulings
  (wild in moves not marks, the brake renamed the cut) that live in the kernel spec and character file but
  not as dated entries in his own rulings shelf — the shelf a future ruling-check would actually read.
- (B) His voice file is the longest (2,476 bytes) because it carries the audio-conducting contract. One or
  two worked examples of a good conducted reply (a route edit and a deliberate no-edit) would give the model
  a model.

### lois (COVER)
Nine files, deep methods/taste/works in the same house style. Gaps:
- (B) **No `taste` slot in his record.** DAVIS's vector sits in his record; LOIS's numbers (rank weights
  0.42/0.34/0.24, cut gates, praise gates) live only as knobs in `tuning.json`. His `taste.md` shelf
  explains them well, but the record asymmetry means anything reading records alone (the MCP manifest,
  registry consumers) sees a judge with no taste. Add the slot, pointing at the same numbers.
- (B) His `voice.md` is 871 bytes against DAVIS's 2,476 — four short paragraphs. It covers the flat-show
  rule but nothing about how he talks in the DIRECTORS chat day to day (the cut, the nod, the one-liner).
  His character file and the copy matrix hold the material; the voice file is what the model actually reads.
- (A) `rulings.md` is boilerplate-heavy like DAVIS's; his dated rulings (restraint not caution, pronoun,
  balance-of-the-frame split) deserve entries in his own shelf.

### escher (INTERLOCK)
The best of the rest: real methods (7 entries) and works (6, from *Eight Heads* to *Snakes*), 17 tagged
sections, and the freshest rulings file (five dated 2026-12-23 rulings from Matt's decision cards).
- (B) **No `voice.md`** — deliberate today (lexicon "opens empty of signed lines"), but the consequence is
  concrete: `personaVoices.mjs` wires only lois/davis/queen, so the model has no INTERLOCK voice at all.
  When Matt signs even two or three lines, a voice file in the DAVIS/LOIS shape (who he is, his four states
  FITTING/MORPHING/TENDING/LAID OUT, "stage notes, not speeches") is what turns them on.
- (B) **No `taste.md` shelf and no taste slot** — also deliberate (his three measurers don't exist yet, spec
  §6). The honest interim addition is a taste shelf that says, per future measurer, what "good" will look
  like in words (the *Sky and Water* middle-band entry in `works.md` already does this informally), so P2's
  measurer work has written targets to build against.
- (B) His record's relations cover lois/davis/queen but not the horns or the Governor; the spec says "no
  overlap" with doctrines — recording that as an explicit relation note is better than silence.

### queen (—)
Her `rulings.md` is the model the others should copy: six persona-specific, dated rulings (invisible, sway
reach, audible, her eyes, the seducer's scope, her mark) before the boilerplate. Gaps elsewhere:
- (B) **`voice.md` is 517 bytes — one paragraph.** It tells the model to pick a mood and two leans, and
  nothing about *how she is*: the warmth, the comeback after silence, command without force — all of which
  her `inspiration.md` describes beautifully but the model never reads as instruction. Her voice file is
  read on every ask; it should carry her nature, not just her output format.
- (B) **No `lens` and no `states` in her record** — the only band member besides the Governor and doctrines
  without a lens. Her judging questions exist in prose (she reads the room: audio energy, warmth, dwell,
  time of night, per her `head` summary). Writing them as lens entries makes them addressable.
- (B) **No `methods.md`.** Her craft is real and specific — the lean-in when audio returns, building a
  groove from her own library when the room is silent, relaxing a sway over a phrase. DAVIS's methods shelf
  is the template: each as a move KC-1 makes.
- (A) Only 4 of her 10 sections are tagged; her brief and backstory are unreachable by retrieval.

### governor (—)
- (B) His `rulings.md` lists **four questions Matt has never ruled** (named in UI? a face or mark? a line
  when he sheds? does he sign the loot cost report?). These are the cheapest rulings in the whole system —
  four taps — and until they land he has no lexicon, no states, no head summary in his record.
- (B) No `lens` in the record. The character file's constraint-as-method story (*Low* as the worked
  example) is exactly one lens list waiting to be written: what he asks before he sheds, in order.
- (A) Template archive, zero tagged sections; a `works.md` (the Berlin trilogy as shed-in-order case
  studies) writes itself from his own principle.

### carson (BLAST) and ashworth (SWISS GRIT)
The two thinnest records in the band: identity, doctrine, principle, one or two relations — no lens, no
states, no power, no head, no lexicon pointer. Yet kernel R10 seats them in the DIRECTORS chat with faces
and lines. Everything below is (B) because the doctrine content is theirs alone:
- **carson:** a `states` list (his face is "one letter that tears and scatters with its heat" — the states
  exist in the spec, not in his record); a lens (his questions are the anti-grid ones: can you read it, does
  it move, what did the rule cost); a `works.md` (Ray Gun spreads as "what BLAST takes from it" entries);
  a `voice.md` once lines are signed — today no voice file exists for any horn, so the model cannot speak
  as BLAST at all.
- **ashworth:** the same four, in his own terms — states around misregistration and grit, a lens built on
  process order ("set it perfectly, then run the destructive process, by rule" is already his principle,
  one step from a lens), works from the Swiss-grit poster process.
- (A) Both: tag the existing sections; their briefs are unsigned like everyone's.

### greiman (HYBRID)
The fullest horn: she alone has `power` and `states` in her record, a `doctrine.owns` (GLYPH, TIDES,
colour), and real rulings (Q13's four plays, Q14's palette gravity). Gaps:
- (B) No `lens`, no `head`, no `lexicon` — for the persona who owns colour, the principle the stage feels
  most. Her lens writes itself from Q13: bitmap type, layered planes, spectrum, float, as questions.
- (B) No `taste` slot despite owning palette gravity — the gravity knob (drift 0.1) sits in tuning with no
  rationale beside it in her record; DAVIS's record shows the shape (rationale + weights) hers should take.
- (A) Grown shelves + tags + a voice file, same as the other horns.

### The nine voice personas (anadol, benjamin, haeckel, menkman, mohr, molnar, oxman, reas, stock)
One finding covers all nine: **the record is identity + taste vector, and the archive is the template.**
Their backstories say so themselves — anadol's opens: "what the Archive can honestly carry for a voice is
its measure, below," and its inspiration shelf is the taste rationale restated as prose. Their rulings
files contain no persona-specific ruling at all, only the three standing laws. That honesty is good; the
thinness is still real, and it has a cost (see §3): a voice is scored against, never consulted, because
there is nothing else in its files to consult.
- (B, all nine) **Bind a Canon style.** Eight of the nine have `canonStyle: null`; haeckel's `engraved`
  proves the slot works. A bound style is what lets a voice's taste show up as a look, not just a score.
- (B, all nine) **Real provenance.** Every record says its source file lives outside the repo
  (`~/workspace/your_files/personas/…`) and "dates are not stated in the repo." Molnár, Mohr, Haeckel,
  Benjamin have well-documented lives; importing the checked dates and a two-paragraph life into
  `backstory.md` turns a disclaimer into the dossier the kernel spec §4b describes.
- (B, per persona) One `works.md` each, three to five entries in the DAVIS house style (what it is, how it
  was made, what the voice takes from it). The material is obvious and specific: Molnár's *(Des)Ordres*
  and her 1% disorder; Mohr's cubic-space drawings (P-197); Reas's *Process* series — the works are
  literally rule-systems, the closest any cast member comes to KC-1's own method; Haeckel's *Kunstformen*
  plates (already Matt's reference for creature bodies); Menkman's glitch vernaculars; Oxman's *Wanderers*
  and material ecology; Anadol's *Machine Hallucinations*; Benjamin's hard-edge paintings; Stock's fluid
  simulations. Start with molnar, reas, mohr — their works double as method references for the whole system.
- (A, all nine) Tag the existing sections. Even before any new writing, tagging makes the rationale and
  brief of each voice retrievable, which is the difference between a voice being a number and being a
  presence the band can quote to itself.

### taste (TASTE)
- (B) The judge's own record has one lens line and **no `taste` slot** — defensible (it *is* the measure,
  not a taste), but its archive could carry what no other file does: the 19 features explained in plain
  words, one section each, tagged by system. That is the single most reusable reference text in the whole
  persona corpus — every persona's taste.md entry already leans on feature names a reader has to take on
  faith.
- (A) Template archive, zero tags, unsigned brief.

### te (TE)
Thinnest overall (3,276 bytes) and honest about it: "There is no biography to source, and this shelf
invents none."
- (B) What TE *can* honestly gain is worked examples: a `methods.md` of visible-limit cases from KC-1's
  own history (frozen history rendering discrete, the budget switch, held frames) written as "the limit,
  shown" entries. TE's archive is the one place the instrument's own philosophy is written down; today it
  is two short sections.
- (A) Tags; sign-off on the brief (his brief is actually one of the best-written of the nineteen).

## 3. How these files help KC-1 — what's wired, what's waiting

**Archive retrieval for Mind/MegaMind — WIRED, but starved.** `personaArchiveLive.js` bundles every shelf,
chunks it by `## ` section, and on a persona ask retrieves top-4 snippets (≤600 chars each, ≤400 tokens of
Archive inside Mind's 4,096-token window), ranked by MegaMind embeddings when a measured embed model
exists and by `tags:` matching when it doesn't. The catch is in the code: only tagged chunks are ever
handed to a model. Today that means a persona ask can draw on DAVIS, LOIS, ESCHER and a little of the
QUEEN — and on **nobody else**. Every tagged section added is a section a persona can actually think with;
the 15 untagged archives are, functionally, documentation for humans only. Richer *tagged* content also
improves the tag path's precision: with 42 tagged sections DAVIS can be matched to a moment (stuck, keep,
peak, quiet); with 7 untagged sections a horn cannot be matched to anything.

**Voice lines in THE ROOM — WIRED for three, absent for the rest.** `personaVoices.mjs` generates both
model backends' prompts (the Ollama adapter's module and the Swift Mind helper) from `voice.md` files —
and its file map contains exactly lois, davis, queen, plus the shared preamble. The horns join the
DIRECTORS chat under R10, but they have no voice files, so the model cannot speak as them; ESCHER's stage
notes have no voice to be written in either. A voice file is a small, well-understood format (front matter,
one `## Voice` section, paragraphs become prompt lines) — the cheapest file with the largest surface effect.

**The JAM layer (escher spec §7) — SPECIFIED, rides on retrieval.** In JAM gear, Archive retrieval turns
answers into riffs and motifs pass between hands; a take records which Archive items were in reach. That
mechanic is only as rich as the retrievable corpus: today a jam could riff on DAVIS, LOIS and ESCHER
material and nothing else. Every tagged works/methods entry added for the horns, the QUEEN or the voices is
literally more music. Escher's own file set is the proof of concept — his methods entries are already
written as passable motifs ("one line, two jobs"; "leave no hole").

**Rulings as enforceable law — PARTLY WIRED.** The rulings shelves are text, and text binds the models that
read them (via retrieval) and the humans who build. The QUEEN's and ESCHER's rulings files show the strong
form: dated, persona-specific, quoting the ruling. The weak form — 15 files whose "Matt's rulings" section
says "No persona-specific rulings are on file" — means most of the cast has no recorded law of its own, so
nothing persona-specific can be checked, quoted back, or enforced. Separately: four of the GOVERNOR's
rulings are actually open questions; every ruling Matt makes that gets written into a rulings shelf (and,
where numeric, into `tuning.json`) is one the system can hold itself to.

**Tuning — WIRED, unruled.** The tuning table is real machinery (band, chemistry and the persona knobs all
read it), but the band's numbers are all null, so the band sits silent and chemistry's learned offsets have
no base biases to shift. This is the one place where "more detail in the files" means *numbers Matt rules*,
not prose: solo lengths, step caps, trade odds, and the 56 relation biases (the specs even name the expected
flavour — e.g. ESCHER→LOIS "leans disagree, productively"; BLAST→COVER leans disagree). The relation notes
already written in the records are the draft of that table.

**MCP server exposure — WIRED, record-driven.** `personaMcpServer.mjs` builds its manifest live from the
registry and serves the Tier 1 trio (davis, lois, queen) with lawful verbs validated through the same gate
the app uses; Tiers 2/3 are documented, not served, and the bridge carries ids, schemas and pointers — no
copy. Because the manifest is generated from the records, every slot filled in a record (a lens for the
QUEEN, states for the horns, a taste for LOIS) shows up on Matt's own agent surface automatically, with no
bridge work. Thin records are why the documented tiers look thin.

**personaVoices generation — WIRED, three voices.** Covered above; the generation is checked by a
selfcheck against the files, so voice edits are safe to make — the pipeline regenerates both backends from
the Markdown.

**Adapters / learning — SPECIFIED, hungry for exactly these files.** The adapters spec rules that a
persona's voice adapter may only *choose among Matt-signed lines*, never write new ones — so the size of a
persona's signed lexicon is the hard cap on how expressive its learned voice can ever be. Today only the
copy matrix and character files hold lines, and the records' lexicon slots are pointers to them. Every
signed line added is training vocabulary. Likewise the decision heads learn from labeled turns, and the
Archive is what the *words* side of a turn is made of.

**What richer files do NOT do (honest limits).** Archive prose does not change any persona's behaviour on
the rules path — the deterministic band, gates and caps never read it; it shapes only what the model-backed
personas say and choose. Voice personas' archives do not give them seats in the band (their kind is
`voice`; the band seats are fixed in `band.mjs`). And none of it unblocks ESCHER's taste: that waits on his
three measurers (spec P2), which are code, not files — though written taste targets would help build them.

## 4. The five highest-value additions

1. **Tag the existing archives.** Add `tags:` (and `source:` where the shelf requires it) to every section
   of the 15 untagged personas. No new writing needed — this one pass takes the retrievable corpus from
   4 personas to 19 and is the precondition for almost everything else in this report.
2. **Give the three horns the grown shelves + voice files.** works/methods/taste for carson, greiman,
   ashworth, plus a `voice.md` each (once Matt signs first lines) and lens/states/power slots for carson and
   ashworth. R10 seats them in the DIRECTORS chat; today they have neither the library nor the voice to sit
   there.
3. **Sign the briefs.** All 19 are UNSIGNED. A single review pass by Matt converts the whole dossier layer
   from draft to signed copy — the briefs are the files every other shelf points back to.
4. **Rule the tuning numbers.** Fill in the band's nulls — trade rate, solo lengths, step caps, odds, and
   the 56 relation biases — from the relation notes already drafted in the records. Until then the band
   cannot play and chemistry cannot learn; the rulings get recorded in each persona's rulings shelf.
5. **Deepen the QUEEN's working files.** Expand `voice.md` beyond its one paragraph (her nature, in
   instruction form), add a `methods.md` (lean-in, home-groove, sway-relaxation as moves), and give her
   record the `lens` it lacks. She touches every ask and every phrase; her files are the thinnest of the
   trio she plays in.
