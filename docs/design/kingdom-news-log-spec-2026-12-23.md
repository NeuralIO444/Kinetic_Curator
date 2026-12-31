# The kingdom news log — `kc-news/1` and the dealt prompts

**SPEC — DRAFT.** Written 2026-12-23. **The rulings in §0.2 are recorded (Matt, 2026-12-23 evening, chat grill, one fork at a time); the spec itself is unsigned** — it is the buildable form of those rulings, not a new ruling. Source research: `docs/design/kingdom-news-log-research-2026-12-23.md` (the memo — what exists today, the options, the law). Companion drafts: `docs/design/persona-table-gaps-issue-drafts-2026-12-23.md` Draft 8 (this package as one issue) and Draft 1 (the Director phase machine, which consumes §6 of this spec).

Matt's ask, verbatim: *"Can we have this 'chat' area be more of an open events log, chat, that all persona can see and react to. This is where the 'news of the kingdom' is shared, and rules, stories. That drive the other game engine elements. L4D director reads it."* His extension, same evening: the Mind and MegaMind use the local LLM (Ollama) to create stories and design briefs that stir the pot of the stage — several choose-your-own-adventure style start prompts, dealt as part of the KINETIC deal.

---

## 0. Shape and rulings

### 0.1 The shape (Option B of the memo)

A new record family, **`kc-news/1`**, classified by its own feed module from the existing event bus (`composition/eventBus.js`), with its own content law (§3). No new transport: the bus envelope (#1457/#1458) already provides per-take `seq`, `cause`, and the musical stamp `{ loopMs, bar, beat, phase, bpm }` from the one clock. The voice channel (`kc-voice/1`, `curator/mindContract.js`) keeps its contract and its signed-line law untouched. Two logs side by side: **voice = what personas said; kingdom = what happened, was ruled, and is told.**

What is new, in build order: (a) the classifier, (b) emissions for the named-but-uncarried kinds, (c) the readership, (d) reactions, (e) the Director's NEWS fold, (f) the dealt prompts, (g) the panel surface inside the already-ruled ROOM re-grid (the ESCHER/INTERLOCK issue, phase P4).

### 0.2 The rulings this spec implements (Matt, 2026-12-23 evening — do not soften)

1. **Authorship.** The Mind and MegaMind author stories and design briefs on the **local LLM (Ollama)**. Choose-your-own-adventure start prompts are **dealt with the stage, as part of the KINETIC deal**.
2. **Teeth.** A dealt prompt is a brief **plus mechanical hooks** (a motif to develop / a force to favour / a thing to avoid). The posture is the deferred local-model design's (#1526): **the model proposes, the system validates, the model never touches a dial.** A prompt whose hooks fail validation **does not deal**.
3. **The pick.** Of the prompts dealt with a stage, **the band picks by fit** — a fit decision, not a taste verdict. The pick and its reasoning record in the take. **The artist's lock/keep still wins over the pick**, as it wins over any solo. (Ruled against the artist-picks recommendation; the cost — a machine makes this call — was stated and accepted.)
4. **Rules announce only.** A RULES record announces a change made in a record, version-stamped; the engine obeys the record, never the post. Personas may **request** rules; only law-keepers post them. The log is the public notice, not a legislature.
5. **Memory: both, kept apart.** The log is per-take (replay stays exact). The story machine's book persists across sessions as the kingdom's memory. Stories may **cite** book state; nothing in a take silently depends on it.

### 0.3 Standing constraints carried in

- **The QUEEN posts nothing**, and nothing in the log is sourced from her private view (§3.3's three hard conditions). The unimplemented "sway" line-kind, if ever built, distils from public facts only.
- **LLM text is model text, not persona speech.** It does not satisfy or violate the signed-lines law (kernel P8); it is new public text in the room, and ruling 1 was made with that understood.
- **Reactions are ordinary persona decisions** through CHOREO's one API under the shared cap, cause-chained to the news record they answer (§5).
- **The Director reads the NEWS fold** into his intensity read (§6) — Booth's architecture: the L4D Director reads the session's event stream; this bus is that stream.
- **Never-pause** and **local models only** throughout (§10).

---

## 1. The record: `kc-news/1`

A news record is a **distillation**, in the `storyEventFromRecord` pattern (`curator/storyState.js`) — never a raw bus payload:

```js
{ schema: 'kc-news/1',
  seq,                 // envelope seq (per-take, #1457)
  bar, beat,           // envelope musical stamp — the one clock
  kind: 'news' | 'rule' | 'story',
  actor: <persona id> | 'room' | 'artist' | 'law' | 'mind' | 'megamind',
  subject: <referent: persona | cast member | layout | take | record id>,
  fact: <bounded machine-readable payload, distilled — see §2>,
  text: <the rendered line — template-rendered only, §3.4>,
  cause: <envelope cause | the seq this record answers, for reactions>,
  cites: <optional: book-state reference a STORY record was distilled from, §9> }
```

Field law:

- `seq`, `bar`, `beat` come from the envelope, never from a poster's clock. `resetEnvelope` restarts `seq` per take; the log is a per-take fold (§9).
- `fact` is bounded: a fixed key set per classifier row (§2), scalar values only, no nested payloads copied off the bus. A fact that cannot be distilled into its row's key set is not news.
- `text` is a **rendering** of `fact` by the row's template (§3.4). Two records with equal `fact` render byte-equal `text`.
- `cause` on a reaction-bearing record carries the `seq` of the news record answered, the way take rows chain decisions to frames (`curator/mindRecord.js`).
- `cites` is the only field allowed to point outside the take, and only at the story book (§9). It is a citation, never an input: the fold must produce the same record with the book absent, minus the citation.

## 2. The classifier

One pure classifier module (working name `curator/kingdomFeed.js`, beside `curator/roomFeed.js`), folding bus records into `kc-news/1` records. Pure over `(record, envelope meta)` — no wall-clock, no dwell, no timers (storyState law 3). Given the same take, the same log, byte for byte.

### 2.1 NEWS rows — carried today

| Bus event | fact keys | Template (register of today's room events) |
|---|---|---|
| `DICE_CAST` | `{ n }` | "crown landed · n" |
| `DIRECTOR_ROOM` (verdict change only) | `{ verdict, intensity, phase }` | the verdict line, as today ("— the room, working —") |
| `MIND_ROUTE` | `{ outcome: 'moved' \| 'landed' \| 'dropped', hue? }` | "stage moved · hue 342" / "route landed · …" / "route dropped · stale" |
| `BLOOM` | `{}` | "bloom · a voice earned" |
| Verdict / keep records (the keep and burn paths the story machine already distils) | `{ persona, delta }` | keep/burn line in the room-event register |

Rules of the kind: **if it didn't happen on the bus, it isn't news.** A `DIRECTOR_ROOM` publish that changes nothing (same verdict, intensity, phase as the previous record) classifies to nothing — the log records changes, not heartbeats.

### 2.2 NEWS rows — named but uncarried (emissions first)

The 2026-10-14 content law already names these as room events; the bus does not emit them as classifiable records today, so they can never appear. Each needs its **emission** built before its classifier row exists — emission first, classification second, in that order, per kind:

| Kind | Emission to build | Then the row |
|---|---|---|
| **New seed** | the seed machinery emits a stamped record when a take's seed is set/changed | `{ seed }` → "new seed · …" |
| **Governor shed** | the governor emits a stamped record when a shed rung fires | `{ rung }` → "governor shed · …" |
| **Arrival** | the cast/lifecycle path emits when a cast member enters the stage | `{ cast }` → arrival line |
| **Departure** | the cast/lifecycle path emits when a cast member leaves | `{ cast }` → departure line |

Until an emission exists, its row does not exist. The classifier never synthesises a record from state it happens to be able to see.

### 2.3 RULE rows

A RULE record is emitted by the **record-change machinery**, not by a poster composing one: when a law-bearing record changes (a kernel record, the tuning table, a signed ruling landing, an artist lock), the change carries `{ record, version }` and the classifier renders the announcement from the change itself:

```js
fact: { record: <record id>, version: <new version>, summary: <the record's own change note> }
```

`actor` is `'law'` for record-system changes and `'artist'` for the artist's own rulings/locks. The announcement can always be checked against the record it names — that checkability is the point of announce-only (ruling 4).

### 2.4 STORY rows

A STORY record is a story-machine beat that **earned publication** (§8 governs model-authored material; the distilled path is this one):

- `storyLive.js` already selects at most one beat per bar under its anti-repetition rules and beat budget; a beat whose descriptor names a **promoted moment** (a grudge promoted, a truce armed, standing crossing a ruled threshold, a bloom remembered against the lore bank's on-this-day) publishes as a STORY record.
- `fact: { beatKind, persona, form, referent }` — the beat descriptor verbatim. `text` renders from descriptor + referent by template. Referents come from the lore bank (`curator/loreBank.js`) under its existing trust boundary; the live instrument never fetches.
- Ordinary beats (the machine's background narration) stay backstage, exactly as today. Publication is the exception, not the stream.

## 3. The content law of the family

The family has its own content law, written here once. It inherits the room-codec law's discipline ("nothing invented") and adds posting rights and the Queen's conditions.

### 3.1 Three kinds, three posting rights

| Kind | Who posts | Source of truth |
|---|---|---|
| NEWS | the system (the classifier) | bus facts only |
| RULE | the record-change machinery; the artist | the named record, at the named version |
| STORY | the story machine (distilled beats); the Mind/MegaMind (validated model material, §8) | distilled facts; validated proposals |

**No persona posts any kind.** A persona who wants a rule changed *requests* one — a request is a trade/proposal on the voice channel under `kc-voice/1`, decided by whoever owns the record (LOIS's type-request posture, generalised). GOVERNOR's acts (counting in, calling endings, cutting a solo) are NEWS, not RULES: things that happened, under law that lives elsewhere.

### 3.2 No new text channel

- Every `text` in the family is **template-rendered from `fact`** by the classifier's row templates — the register the current transcript already ships (the verdict line, `describeOp`-style renderings, INTERLOCK's stage notes).
- Persona words never appear in a news record's `text`. A persona's words travel only through the existing governed channels: the signed lexicon (kernel P8 — every persona chat line is Matt-signed before it ships) or a validated backend reply under `mindContract`, recorded verbatim in the take with its `invented` bookkeeping honest. The log is a new *reader* of those channels, never a new channel.
- Model text (§7, §8) is the one new text source, and it is labelled by its `actor` (`'mind'` / `'megamind'`) on every record it touches. It is never rendered in a persona's name.

### 3.3 The Queen's three hard conditions

Her law (kernel spec, the seducer's privilege): reads everything inside KC-1, writes nothing; she never tells. The log is compatible only under all three:

1. **She posts nothing.** Already roomFeed law 2 (no lines, ever) and `wantsStage` (queen: never). Her decisions never become records — including news records *about* her leans. No classifier row may take her decisions, her aggregator, or her view as its source.
2. **Nothing in the log is sourced from her view.** Every news fact traces to a public bus record. The seam is **sway** (the content law's third line-kind, unimplemented): if sway ever ships in this family, it distils from **public facts only** (the story machine's published standing is public; her private reads are not). A sway line distilled from `queenView` is her telling, unattributed, and is forbidden.
3. **The log must not let a reader reconstruct her reads.** She reads private state (verdict internals, skip traces, budgets) that never reaches the bus as public records. Boundary: *if it wasn't published, it isn't news* — the nothing-invented discipline applied to sources.

These are build-time proofs, not intentions: §12 carries the non-import acceptance check (the kingdom feed module must not import `queenView` or any setter, in the pattern of the existing `queenView()` selfcheck).

### 3.4 One log, one text

Every reader — persona context, Director fold, the artist's panel — reads the same records with the same `text`. There is no private edition. (The Queen's view is not an edition of this log; it is a different thing, and §3.3 keeps the wall between them.)

## 4. Readership

### 4.1 Personas: the per-bar context window

Personas are never subscribed to the raw bus today; they are handed a snapshot context per consultation (`curator/mindContext.js`, consulted per eligible bar on `CLOCK_BAR` from `mindLive.js`). The log joins that pattern:

- `mindContext` gains a `news` block: the **bounded recent window** of `kc-news/1` records — newest that matters, capped (the feed's own discipline; the panel window is 60 records today, and the context window is a slice of the same fold, sized in the build slice and pinned by selfcheck).
- The window is classified by kind; a persona's backend decides what is *about* it. The story machine's referent discipline is the model: records name a subject; "this one concerns you" is the reader's call, not a routing table.
- Canon records may additionally **declare** an interest through the existing subscription-by-declaration pattern (`curator/canonBus.mjs`): a record lists a news kind in its `listens`, the generic binder wires exactly that, and a record that does not list a kind is deaf to it — selfcheck-proven, no per-persona code.

### 4.2 The artist: the panel inside the re-grid

The artist sees the same log in the ROOM panel. The surface is **not** a new panel: the re-grid (directors row of four seats, voice log full-width underneath) is already ruled in the ESCHER/INTERLOCK spec §8 and is phase P4 of its issue. The kingdom log's strip is that full-width strip's second family — voice and kingdom rendered in one place, distinguished by kind. Slice 6 (§10) lands inside P4, never beside it.

### 4.3 Heads and TASTE: observation is not action

TASTE and the heads may observe the log as context and, in time, as labelled history — under the earn-in law, a head that has not earned in (≥200 labelled rows and the held-out Spearman bar) does not steer because it read the news. The log is also the first clean session event history the deferred MegaMind layer ever asked for; building it un-defers nothing by itself, but it removes that layer's missing premise.

## 5. Reactions

A reaction is **a move, not a new power**. A persona reacts the way it already acts:

1. At its consultation (per eligible bar), a persona's decision may carry a **request** — the `mindRecord` row already has the flag, and `wantsStage` already gates which personas may ask for what (the Queen: never).
2. A request that answers a news record carries **`cause` = that record's `seq`**.
3. The request resolves through CHOREO's one API (`app/src/engine/choreo/api.mjs`, `kc-choreo/1`): the only verbs a news reaction may spend are **`level`, `move`, `calm`** — sized and timed by the score's yields and limits like any other ask.
4. A reaction that moves something **spends from the shared budget: one big persona move per 16 bars, all personas** (Matt's CHOREO ruling), and lands through the doorway's successor (the table-gaps Draft 3 fold), never around it.
5. A reaction that is **words** is a voice-channel line under §3.2's law, or silence. A reaction that is a **note** (INTERLOCK's species) is a stage note on the log itself, system-rendered from the move that happened.
6. **Every reaction is recorded**: the decision row that carries it sits in the take verbatim, cause-chained. A reaction a take cannot replay is a reaction that may not happen.

**Silence is the default reaction**, as it is the default line. Interest is declared, not polled (§4.1). The log never writes to the score: CHOREO hears the log as a *recorded input* (the way the breeze enters loudness as the score's recorded `loud` input); the record change behind a RULE announcement is what engines obey — the log tells the room *that* it happened, in time, in order.

## 6. The Director reads it: the NEWS fold

The Director phase machine (table-gaps Draft 1, unfiled) takes its engagement signal from this family. Its input is **the NEWS fold**: a distillation of NEWS records into an intensity contribution, in exactly the pattern `STORY_WEIGHTS` (`curator/storyState.js`) already proves for event→regard deltas — a fixed weight table over record kinds, summed over a recent window, folded per bar:

- Crowns, keeps, burns, arrivals, blooms **raise** engagement; route drops and long quiet **let it decay**.
- **While engagement continues, intensity does not decay** — the L4D rule the table-gaps report already ports. Decay is what happens in the absence of news, never during it.
- The fold is over **public facts only** (§3.3). The Queen's view is never an input, at any weight.
- The fold's output feeds the one shared intensity read (Draft 1 Slice 1: `directorSense` becomes the single read; the phase machine and the pick-time scheduler share it). This spec adds no second intensity read.
- If a local model ever reads the log to *propose* pacing (the #1526 posture), its proposals arrive as `kc-voice/1` records the pure scheduler validates. The model reads the newspaper; it does not hold a dial.

The `DIRECTOR_ROOM` publish already carries `{ intensity: low|mid|peak, relaxing, phase }`; under Draft 1 the phase machine writes those fields, and its transitions cite — in the take, not in prose — the news seqs the fold weighed (§11).

## 7. Dealt prompts — the choose-your-own-adventure start prompts

Rulings 1–3 made concrete. A start prompt is **dealt with the stage** at a KINETIC deal: generated by the local model, carrying validated mechanical hooks, one of them picked by the band by fit, the pick recorded in the take, the unpicked written to the book.

### 7.1 Generation at deal time

- When a deal fires and the stage is dealt, the dealt stage is distilled into a **deal summary** — bounded facts only: layout family, cast present, live forces/systems, palette/system identifiers, the take's bar/tempo stamp. The summary is built from the deal's own records, in the distillation pattern of §1 — never a raw state dump.
- The Mind/MegaMind local-model adapter (`curator/megamindVoice.mjs` — the adapter the deferred design named, answering through `kc-voice/1`-shaped validation) is asked for candidate prompts against that summary. The ask and the reply are **contract-shaped and fail-closed**, exactly as persona replies are under `mindContract`: a reply that does not match the prompt schema (§7.2) is discarded whole, never repaired.
- Generation is **bounded and off the deal's critical path**: the deal completes on its own schedule; prompts that have not arrived and validated within the deal's bar budget are simply not offered. A model that is down, slow, or incoherent produces a prompt-less deal — lawful, silent, and recorded as an empty offered set (§7.6). **A deal never waits on the model** (§10).

### 7.2 The prompt shape

```js
{ brief: <short text — the adventure's opening note; bounded length, one or two lines>,
  hooks: [ <hook>, … ] }        // at most 3 hooks, at most one per kind
```

The `brief` is model text (§3.2): labelled by its record's `actor`, never rendered in a persona's name, never stating a rule — a brief that legislates fails validation (§7.4).

### 7.3 The hook vocabulary

Hooks are **bounded and machine-readable**. Three kinds, and no fourth without a ruling:

| Kind | Shape | Meaning | Maps to |
|---|---|---|---|
| `motif` | `{ kind:'motif', target:<element/cast id in the dealt stage>, develop:'grow'\|'repeat'\|'spread' }` | a motif to develop | a persona lever: during the take, the motif is a standing invitation for persona moves on that target, asked through the CHOREO API |
| `favour` | `{ kind:'favour', force:<named force/system live in the dealt stage> }` | a force to favour | a `level` ask on that force's strength through the API, under the score's caps |
| `avoid` | `{ kind:'avoid', target:<element/force/mode in the dealt stage> }` | a thing to avoid | an admission constraint while the prompt is active: asks touching the target are refused by move admission (policy input, in the doorway's successor — never a write) |

Laws of the vocabulary:

- **Every hook maps to an existing stage parameter or persona lever** reachable through the CHOREO API or through move admission. A hook is an ask or a constraint, **never a raw dial write** — there is no hook whose execution writes a parameter directly.
- A hook naming a target **not present in the dealt stage** is invalid. A hook naming the QUEEN or any lever of hers is invalid — she never answers, and a prompt may not ask her to.
- A hook demanding the removal or alteration of **artist-locked or artist-kept material** is invalid. Sovereignty outranks the prompt at validation time, not just at execution time.
- A hook may not announce, request, or imply a rule change. Prompts stir; they do not legislate (ruling 4's wall, applied to model text).

### 7.4 The validation gate

A candidate prompt deals only if **every** hook passes, in order:

1. **Schema** — the reply matches §7.2's shape (contract validation, fail-closed).
2. **Vocabulary** — every hook kind is in §7.3's table; every target identifier exists.
3. **Stage** — every target is present and live in the dealt stage the prompt was generated against.
4. **Law** — §7.3's laws hold (no queen, no locked/kept interference, no legislation in the brief or the hooks).

**Failure of any hook fails the whole prompt** (ruling 2): a prompt whose hooks fail validation does not deal. There is no partial prompt and no hook-level repair. Prompts that pass are the **offered set**.

### 7.5 How many deal: three

**Three prompts are generated and validated per deal; the offered set is however many of the three pass (0–3).**

Justification, from the deal's existing shape: the KINETIC deal deals one stage and a small hand of choices — the instrument's deals are handfuls, not decks. Three is the choose-your-own-adventure shape (three roads) and the smallest count that makes the fit pick a real decision: one prompt would make the pick meaningless, and the pick's *losers* are a feature — two roads not taken feed the book (§7.7) without flooding it. Three also bounds the deal-time cost: generation, validation, fit scoring, and the take's prompt section all stay small and fixed-size. The count is a named constant (`PROMPTS_PER_DEAL = 3`), changeable only by ruling.

### 7.6 The band's fit pick

The pick is **deterministic**, computed from recorded facts about the dealt stage — no model involvement, no randomness:

| Component | Scores |
|---|---|
| Hook-to-stage compatibility | the fraction of the prompt's hooks whose lever is **active** in the dealt stage (present and live, not merely present) |
| Cast present | the `motif` target is in the dealt cast (full) / in the take's wider company (partial) / absent (zero — though §7.4 already refuses absent targets, so this grades liveness, not existence) |
| Layout family | the prompt's levers belong to the dealt layout's family of levers (the family's own controls, not borrowed ones) |

Pick = the highest total. **Ties break by offered order** — the first dealt wins. The **reasoning is the numbers**: the take records each offered prompt's three component scores and total, so the pick can be re-derived by any reader and replayed without re-scoring. The pick is a fit decision, not a taste verdict (ruling 3): it says which prompt the stage can best play, not which brief is best.

The pick is announced as a NEWS record (`fact: { prompt:<offered index>, hooks:<count> }`, template-rendered), and the picked prompt joins each persona's per-bar context for the take's duration as its own `prompt` block — that presence in the room's reading matter is what "stirring the pot" mechanically means. If the offered set is empty, there is no pick, no announcement, and the take runs prompt-less.

During the take, the picked prompt's hooks are **standing asks, not executions**: `motif` and `favour` hooks are acted on only when a persona or the Director spends an ask through the API at a consultation (spending from the same budgets as everything else, §5); `avoid` hooks bind move admission for as long as the prompt is active. **Any artist lock or keep during the take wins over hook execution, always** — hooks propose to the room; sovereignty disposes. The prompt expires silently at the take's end or the next deal, whichever comes first; the next pick supersedes it.

### 7.7 The take recording, and the roads not taken

The take gains a **prompt section** (a `mindRecord` sibling), recorded per deal:

```js
{ bar, offered: [ { brief, hooks, fit: { compat, cast, family, total } }, … ],
  pick: <offered index> | null }
```

- **Playback re-publishes the recorded section as it was** — "THE LOG WINS." The model is **never consulted on playback**, validation is not re-run, fit is not re-scored. The recorded offered set is the fact.
- On the pick, the **unpicked offered prompts are written to the story book** as *roads not taken* — brief, hooks, and the stage they were offered against. They are **story material only**: a later STORY record may cite one (§9); the system never resurrects a road not taken as a later take's prompt — a prompt exists only by fresh generation at a fresh deal. (Whether the *artist* may resurrect one by hand is not ruled here and is not built.)

## 8. LLM stories and briefs beyond the prompts

The same propose→validate→post path serves MegaMind material during a take:

- On the story machine's beat cadence (not per bar), MegaMind may be consulted for a **brief**: a short stirring note authored from the distilled story state and the recent news window it is handed — and nothing else. It authors from the kingdom's public record, never from private state (§3.3 applies to its inputs too).
- **Validation** is contract-shaped and fail-closed, plus three content checks: the brief states no rule (§7.3's wall); it names no persona as a speaker (§3.2); every referent it names exists in the material it was handed (no invented history).
- A validated brief posts as a **STORY record** with `actor: 'megamind'` (or `'mind'`), rendered as itself — model text, labelled, in the room.
- **Budget — the newspaper never floods.** Published STORY records share **one budget, the story machine's beat budget**: at most **one published STORY per bar** across distilled beats and model briefs together, and model briefs at most **one per 16 bars** (the big-move cadence — a brief is a big narrative move and keeps that rhythm). A brief that arrives over budget is **dropped, not queued**: yesterday's brief is stale, and a queue is a flood with a delay.
- Model failure, timeout, or an invalid reply produces **no record**. Silence is the failure mode, as it is everywhere in this family.

## 9. Memory: both, kept apart

Ruling 5, as mechanics:

- **The log is per-take.** It folds from the take's records, resets with the take (`resetEnvelope` restarts `seq`), and is replay-exact: the same take folds to the same log, byte for byte. NEWS and RULE records read nothing outside the take — ever.
- **The book persists.** The story machine's book (localStorage `kc:room:story:v1`, saved every 16 folded records) is unchanged by this spec: standing, mood, grudges, truces, and now the roads not taken (§7.7). It is the kingdom's memory, and it is **not part of any take**.
- **The citation rule.** A STORY record whose distillation read book state (a grudge carried over, a road not taken remembered) **must** carry `cites: { book:<book checkpoint>, entry:<id> }` naming what it read. Dependence on the book is lawful only when cited — explicit and reconstructible. A STORY record influenced by book state with no `cites` is a spec violation and a selfcheck failure (§12). With the book absent, the fold still produces every NEWS and RULE record identically, and every STORY record identically except that cited entries lose their citation — nothing else may change.

The three things stay three: **the book is the kingdom's memory; the log is its newspaper; the take is the record.**

## 10. Never-pause, and local models only

- **Never-pause (the never-pause ruling):** no fold, read, or generation in this family may gate the stage. The precedents are all bounded and this family inherits them: the retained window is capped (60 records at the panel; the context window a pinned slice of it), the quantised emit queue is capped (64) with drops counted for the backstage census, never silently lost, and the per-bar folds are a handful of table lookups and weight additions — `storyLive` already runs its fold live at this cost. A slow or stopped consumer starves; **a deal never waits on the newspaper, and never on the model** (§7.1, §8).
- **Local models only:** all generated text and proposals in this family come from the local model through the Mind/MegaMind adapter, under contract validation — or from templates and signed lines. No network in the live instrument (lore bank law 4). The Wire's fetch-at-launch/idle posture is the only sanctioned exception in the building, and it is not part of this family.

## 11. Build slices

In order. Each slice is independently shippable; slices that change behaviour are gated by a single switch, **default OFF**, enabled only on QA pass — with the switch off, a take is byte-identical to pre-spec behaviour.

1. **The classifier (backstage).** `kingdomFeed` folds the bus into `kc-news/1` records for the carried NEWS rows (§2.1) and the distilled STORY rows (§2.4). Nothing surfaces anywhere; the fold is pinned by selfcheck against recorded takes (byte-exact, §12). Behaviour change: none.
2. **The emissions.** New seed, governor shed, arrival, departure (§2.2) — each emission lands on its own, then its classifier row. Behaviour change: none (new bus records, backstage consumers only).
3. **RULE announcements + readership.** The record-change machinery emits RULE announcements (§2.3); `mindContext` gains the `news` window; Canon declarations wire through the canonBus pattern (§4). **First behaviour-changing slice** (personas now read the log) — gated, default OFF.
4. **The Director's NEWS fold.** The fold of §6 feeds the shared intensity read. If the phase machine (Draft 1) has not landed, the fold computes and records in **observation mode** — it does not steer. Lands with or behind Draft 1, never ahead of the one shared read.
5. **Dealt prompts.** Generation, the hook vocabulary, the validation gate, the fit pick, the take's prompt section, the book's roads not taken (§7), and MegaMind briefs (§8). Gated, default OFF; with the switch off, deals are byte-identical to today.
6. **The panel.** The kingdom strip inside the ROOM re-grid's full-width log (the ESCHER/INTERLOCK issue, phase P4). Surface only; no behaviour change. Lands inside P4's work, never as a separate panel.

Dependencies, honestly: slice 4 wants Draft 1's shared intensity read; slice 5 wants CHOREO's API and the doorway fold (the table-gaps Drafts 3) for its asks and admission constraints to land on; slice 6 is P4's. The story machine and the local-model adapter exist or are named; nothing in this spec waits on a cloud service, a new transport, or the booster (ruled outside CHOREO, 2026-12-23 — it observes this log under §4.3's earn-in law like every other head).

## 12. Acceptance criteria

A QA pass verifies, in the tree, not in prose:

- [ ] **Fold purity.** The same recorded take folds twice to a byte-identical log. The fold with the book absent produces identical NEWS and RULE records, and STORY records identical except `cites`.
- [ ] **Classifier honesty.** A bus event with no classifier row produces no record. A named-but-uncarried kind produces no record before its emission slice, and does after it.
- [ ] **The Queen proof.** The kingdom feed module imports neither `queenView` nor any setter (static check in the `queenView()` selfcheck pattern), and every classifier row's source is a public bus record — no row traces to a queen-sourced event.
- [ ] **RULE checkability.** Every RULE record in a scripted take names a record and version that exist, renders from the change itself, and lands the same bar as the change.
- [ ] **The reaction path.** A reaction's decision row carries `cause` = the answered record's `seq`; its spend goes through `level` / `move` / `calm` only; a second big reaction inside 16 bars is refused by the score's cap, not by any log-side rule.
- [ ] **The Director fold.** Event→intensity numbers live in exactly one weights table; across a scripted take with continuing engagement, intensity does not decay; the take records the news seqs the fold weighed.
- [ ] **Prompt validation.** Each invalid case — unknown hook kind, target absent from the dealt stage, a queen target, interference with locked/kept material, a brief that states a rule — leaves the prompt out of the offered set, whole.
- [ ] **Prompt failure modes.** Model down or over budget at a deal → the deal completes, the take's prompt section records an empty offered set, and nothing else in the take changes.
- [ ] **The pick.** The recorded pick equals the argmax of the recorded fit components; a tie picks the first offered; the components in the take re-derive the pick exactly.
- [ ] **Replay.** Playback consults the model zero times (adapter call count = 0), re-publishes the recorded prompt section byte-for-byte, and folds the identical log.
- [ ] **The book.** After a pick, the unpicked prompts are in the book as roads not taken; a STORY record that uses one carries `cites`; wiping the book changes no take record's `fact` or `text` (only `cites` may vanish).
- [ ] **The budget.** Published STORY records ≤ 1 per bar in a long scripted take; model briefs ≤ 1 per 16 bars; an over-budget brief leaves no record and no queue entry.
- [ ] **Never-pause.** With the model process killed and the classifier fed a burst past the quantised cap, the stage's bar cadence is unchanged and the drops are counted backstage.
- [ ] **The off-switch.** With slices 3 and 5 switched off, a take is byte-identical to pre-spec behaviour.

---

*Sources: the research memo (`docs/design/kingdom-news-log-research-2026-12-23.md`) and its sources — `app/src/composition/eventBus.js` (envelope, quantised cap); `app/src/curator/roomFeed.js` and `docs/research/room-codec/03-transcript-and-panel.md` (content law, 2026-10-14); `app/src/curator/mindContract.js`, `mindLive.js`, `mindRecord.js`, `mindContext.js`; `app/src/curator/storyState.js` + `storyLive.js` + `loreBank.js`; `app/src/curator/canonBus.mjs`; `app/src/curator/megamindVoice.mjs`; `app/src/engine/choreo/api.mjs` (`kc-choreo/1`); `docs/design/persona-kernel-spec.md` (the Wire, the seducer's privilege, P8); `docs/design/escher-interlock-persona-spec-2026-12-22.md` §8; `docs/design/persona-table-gaps-report-2026-12-23.md` and its issue drafts 1–7. Rulings: Matt, 2026-12-23 (CHOREO fold rulings; the kingdom grill, evening).*

— Ember, 2026-12-23. Spec draft — rulings recorded, spec unsigned. Nothing built or filed by this document.
