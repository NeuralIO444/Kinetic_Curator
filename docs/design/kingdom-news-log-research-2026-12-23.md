# The kingdom news log — research memo

**RESEARCH MEMO — DRAFT.** Written 2026-12-23. Matt's ask, verbatim: *"Can we have this 'chat' area be more of an open events log, chat, that all persona can see and react to. This is where the 'news of the kingdom' is shared, and rules, stories. That drive the other game engine elements. L4D director reads it."* The screenshot is THE ROOM as it stands today: COVER tile left, the `kc-voice/1` channel centre (TASTE meter, BUS readout), OVERLAP tile right, and the log lines "— the room, working —", "route dropped · stale", "stage moved · hue 342". Probed against origin/main (26ef7153) in a fresh worktree. Nothing here is built or ruled; §4 ends with the forks that are Matt's.

**One-line verdict:** the kingdom already has the bus, the envelope, the transcript, and a story machine — what it does not have is a *typed, public* log that personas are handed as reading matter and that the Director folds into his arc. The idea is mostly a classification and a readership, not a new transport.

---

## 1. What exists today

### 1.1 kc-voice/1 is a contract, not a log

`kc-voice/1` is the persona decision/reply contract (`curator/mindContract.js`, #1462): what a persona may be asked and what a reply may contain — validated, fail-closed, per-persona shapes. Backends (the rules backend; the deferred local-model adapter of #1526, `curator/megamindVoice.mjs`) answer through it. The panel header's "CH kc-voice/1" names the channel those decisions travel on. The contract is not itself a feed anyone reads.

### 1.2 The bus, and its envelope — the actual event stream

Everything rides `composition/eventBus.js`: a typed bus (`on` / `off` / `emit`, an `Events` enum of ~150 event kinds). Since #1457/#1458 every emit may carry an **envelope**: `{ seq, event, cause, …musical stamp }` — the stamp `{ loopMs, bar, beat, phase, bpm }` comes from the one clock, `seq` is a per-take sequence number (`resetEnvelope` restarts it for a fresh take), and `cause` says who/what originated the event. There is also quantised emit (hold until the next beat or bar, then release stamped) with a bounded pending queue (`PENDING_CAP = 64`); drops past the cap are counted for the backstage census, never silently lost (#1641). **This envelope is, already, an ordered, bar-stamped event history of the session** — the thing #1526's deferred design wanted a model to read ("the session's event-bus history") exists as a mechanism; nothing yet retains it as a log.

### 1.3 The transcript: a window onto the bus, never a chat

What Matt's screenshot shows is `curator/roomFeed.js` (#1560 S1): a retained window (last 60 records) onto the bus, governed by the room-codec content law (`docs/research/room-codec/03-transcript-and-panel.md` §Content law, Matt, 2026-10-14). The law names three line kinds — **persona utterances** (name-tagged, only what a persona actually emitted), **sway** (unattributed, dim), **room events** (neutral system lines). The implementation classifies exactly this much:

- **Persona lines** — from `MIND_DECISION` records whose validated reply carries a line; DAVIS and LOIS only. Silence is the default: no line in the reply, no line in the transcript. Horn lines join via the band-turn path (#2388) but only from the **signed** lexicon — the shipped drafts are unsigned, so the horns are silent in the transcript today.
- **Room events** — a classifier over exactly four bus events: `DICE_CAST` → "crown landed · n"; `DIRECTOR_ROOM` → the verdict line ("— the room, working —"); `MIND_ROUTE` → "stage moved · hue 342" / "route landed · …" / "route dropped · stale"; `BLOOM` → "bloom · a voice earned". (The screenshot's three lines are one of each of the first three kinds.) **Nothing is invented:** an event kind the bus does not carry produces no line — the 2026-10-14 law already names "new seed" and "governor shed" as room events, but the bus does not emit them as classifiable records today, so they never appear.
- **The Queen has no lines, ever** (roomFeed law 2): her decisions never become records, and nothing in the feed renders her sway.

So today's log is a *panel surface*: a 60-line window for the artist, written by the system from facts, read by nobody inside the kingdom. Personas do not read it.

### 1.4 Who writes, who reads — the current readership

**Writers to the bus** (relevant subset): `mindLive.js` (persona decisions, consulted per eligible bar on `CLOCK_BAR`, each handed a built context from `mindContext.js`), the Director's room publisher (`DIRECTOR_ROOM`, #1145: `{ verdict, n, lois, davis, intensity: low|mid|peak, relaxing, phase }` — note it already carries an intensity level and a phase field, and pointedly *no gains*), the dice (`DICE_CAST`), the route machinery (`MIND_ROUTE` outcomes), the bloom path (`BLOOM`).

**Readers:** the panel (roomFeed); the **story machine** (§1.5); **Canon records**, via `curator/canonBus.mjs` (#2049) — each Canon record *declares* `listens` / `announces` channels in its record and a generic binder wires exactly that, nothing more (a record that does not list a channel is deaf to it, selfcheck-proven); and the trio **indirectly** — personas are never subscribed to the raw bus; each bar they are handed a snapshot context (`mindContext`, including canonBus's `snapshot()` as its `canon` block). The Queen reads through her own private aggregator (§3.1).

The pattern to notice: **subscription-by-declaration already exists** (canonBus), and **context-by-snapshot is how personas "see" today** — they see a summary prepared for them, not the stream.

### 1.5 The story machine: stories already exist — backstage, textless, driving nothing

`curator/storyState.js` + `storyLive.js` (#1560 S3/S4) are a working story engine:

- `storyEventFromRecord` **distills real bus records into story events**; `STORY_WEIGHTS` maps event kinds to numeric deltas (a verdict moves regard by its delta; a burn −14; a crown +4 esteem / +3 trust; a bloom +6/+5; a keep +3/+6; every proposal −1 trust — "a small exposure").
- Over those events sits a **relationship model**: slow standing vs fast mood, offences and praise at ruled thresholds, the third recurrence of an offence promoted to a **named grudge**, truces, misreads (believed vs true standing).
- Its output is **beats**: small descriptors `{ kind, persona, form, referent }` chosen per bar under 8 anti-repetition rules and a beat budget; silence is a valid beat. A beat carries **no text** — what a persona may say is the backends' business.
- Referents come from the **lore bank** (`curator/loreBank.js`): an offline-curated, versioned artifact of CC0 facts (maxims, ancestors, facts, on-this-day), admitted through a trust boundary like taste.json. The live instrument never fetches.
- The whole book **persists across sessions** (localStorage `kc:room:story:v1`, saved every 16 folded records) — the kingdom already has a cross-session memory. But it is **backstage only**: "the room itself shows none of it: no meters, no labels." No persona reads it; nothing on the stage is driven by it; its beats surface nowhere a performer can see.

### 1.6 The Wire is a different thing — do not confuse them

Kernel spec §3a (ruled Q8, 2026-11-18): **the Wire** is an opt-in, read-only RSS/Atom shelf of *external* design feeds the band can read for what's happening in design now. Its laws: fetch at launch/idle, local only; a take records which Wire items were in reach (replay never re-fetches); **Wire items are context, never rulings** — a persona may quote or riff on one, never change its lens or taste because of it. Matt's "news of the kingdom" is the *internal* counterpart — the kingdom's own events, not the world's. The name must not collide: the Wire is the foreign press; this proposal is the town crier. (The Wire's "context, never rulings" law turns out to be the right template for §3.5's fork.)

### 1.7 Takes: how events are captured for replay

`curator/mindRecord.js` (#1462): a take carries every persona decision verbatim — rows `[frame, persona, bar, backend, seed, invented, request, reply, traits?]` — plus conduct rows, skip traces, handbacks, and the identity of every backend that answered. On playback the rows are **re-published as they were** ("THE LOG WINS") and no backend is asked again; re-published events carry `cause: 'replay'`. The other consumers already honour the pattern: storyLive **refuses to fold replay events** (they were counted when live — folding twice would double the history), and canonBus is **muted during playback** ("the take's record stays the sole source of truth"). INTERLOCK's stage notes (ESCHER spec §8) are the same species as room events: his moves "report in the log as stage notes, not speeches — the secondary hand is seen working, quietly."

### 1.8 The ROOM re-grid: ruled, unbuilt

The screenshot's panel is the *old* layout (LOIS tile · channel · DAVIS tile, per kernel spec §141's description). The re-grid — directors as a row of four seats (COVER · OVERLAP · INTERLOCK · SEAT OPEN) with the **voice log full-width underneath** — is ruled in the ESCHER spec §8 and is phase P4 of #3023, still open; no trace of it exists in UI code on main. Any panel change for a kingdom log lands inside that already-ruled re-grid, not as a separate surface.

---

## 2. The idea, shaped

**Proposal: a typed kingdom log — `kc-news/1` — a classified fold over the existing bus, published as records every persona is handed, in three kinds: NEWS, RULES, STORIES.** No new transport: the bus and its envelope already provide order, bar stamps, and cause. What is new is (a) the classification, (b) the readership, (c) the reaction path, (d) the Director's fold.

### 2.1 Record shape

A news record is a distillation, in the storyEventFromRecord pattern — never a raw bus payload:

```
{ schema: 'kc-news/1', seq, bar, beat, kind: 'news'|'rule'|'story',
  actor: <persona id> | 'room' | 'artist' | 'law',
  subject: <referent: persona | cast | layout | take…>,
  fact: <bounded machine-readable payload, distilled>,
  text: <the rendered line, where law allows one>,
  cause: <envelope cause / the seq it answers, for reactions> }
```

`seq` + `bar/beat` come free from the envelope (#1457). `cause` chains a reaction to the record it answers, the way the take's rows already chain decisions to frames. Text is a *rendering* of the fact by template (as roomFeed's classifier does today — `describeOp` and friends), never free prose injected by a poster; where a persona's own words appear, they arrive through the channels §3.2 governs.

### 2.2 The three kinds, and who may post each

**NEWS — what happened.** Posted by the system, from bus facts, exactly as roomFeed's room events work today, with the classifier widened: deals and crowns (`DICE_CAST`), keeps and burns (verdict/keep records), route outcomes (`MIND_ROUTE`), blooms (`BLOOM`), the room's verdict changes (`DIRECTOR_ROOM`) — plus the two kinds the 2026-10-14 content law already named but the bus doesn't yet carry: **new seed** and **governor shed**, which need emissions before they can be news. Arrivals and departures (cast/lifecycle) likewise: an emission first, then a classification. Rule of the kind: *if it didn't happen on the bus, it isn't news.*

**RULES — announcements of law.** The fork of §3.5 lives here, so the shape must be precise. A RULES record **announces a change that was made in a record** — a kernel record, the tuning table, a signed ruling, an artist lock — and carries the record's identity and version, so the announcement can always be checked against the law itself. Posters: the system, on behalf of the record change (the same machinery that regenerates a manifest when a doc changes); the artist, whose rulings *are* record changes. **A persona may not post a RULES record.** A persona who wants a rule changed does what LOIS already does with type: she *requests* — a request is a trade/proposal on the voice channel, decided by whoever owns the record. GOVERNOR's acts (counting in, calling endings, cutting a solo) are NEWS, not RULES: they are things that happened, under law that lives elsewhere.

**STORIES — the narrative layer.** Authored by nobody directly. The story machine (§1.5) already curates: it distils facts into events, keeps the kingdom's standing/grudge/truce state, and selects one beat per bar under anti-repetition rules and a budget. A STORIES record is a beat that **earned publication**: the machine names the moment (a grudge promoted, a truce armed, a bloom remembered against the lore bank's on-this-day), and the line renders from the beat's descriptor + referent. Personas generate the *facts* stories are distilled from; they do not post stories. This keeps the story layer honest (law 3: every number from records that actually happened) and keeps persona text under §3.2's law. The persisted book is where stories live between sessions — see fork 3 (§4.3).

### 2.3 Who sees it

Every persona is handed the log the way they are handed everything: **in the per-bar context** (`mindContext`), as a bounded recent window (the feed's own discipline: newest that matters, capped), classified by kind. Canon records may additionally *declare* a `listens` interest in news kinds through the existing canonBus binder pattern — subscription by declaration, no per-persona code. The artist sees the same log in the panel (the re-grid's full-width strip is its home). One log, one text, every reader — that is what makes it the kingdom's square rather than a set of private briefings. (The one reader who must *not* be a source is §3.1.)

### 2.4 Reactions: a reaction is a move, not a new power

A persona reacts the way it already acts: at its consultation (per eligible bar), its decision may carry a **request** — the mindRecord row already has the flag, and `wantsStage` already gates which personas may ask for what (the Queen: never). Under CHOREO the request resolves to the one API (`engine/choreo/api.mjs`, `kc-choreo/1`): `level`, `move`, `calm` — capped by the score's yields and limits like any other ask. Concretely:

- A reaction that **moves something** is a persona move: it spends from the shared budget (one big persona move per 16 bars, all personas — Matt's CHOREO ruling) and lands through the doorway's successor (report Draft 3), never around it.
- A reaction that is **words** is a voice-channel line through §3.2's channels, or silence. Silence is the default reaction, as it is the default line.
- A reaction that is a **note** (INTERLOCK's species) is a stage note on the log itself, system-rendered from the move that happened.
- Every reaction is **recorded**: the decision row that carries it is in the take verbatim, with its `cause` chained to the news record's `seq`. A reaction a take cannot replay is a reaction that may not happen.

Interest is declared, not polled: a persona's context includes the log whole (it is short), and its backend decides what is *about* it — the story machine's referent discipline (beats name a persona and a referent) is the existing model for "this one concerns you."

### 2.5 The Director reads it

This is the proposal the table-gaps report §3 / issue Draft 1 already half-builds. The Director's room event already publishes `{ intensity: low|mid|peak, relaxing, phase }`; the phase machine formalises who writes those fields. Its input, under this proposal, is **the NEWS fold**: a distillation of news records into an intensity contribution, exactly as `STORY_WEIGHTS` distils bus records into regard deltas — the repo's own proven pattern for event→scalar. Crowns, burns, keeps, arrivals raise engagement; long quiet (no news but the clock) lets it decay — *while engagement continues it does not decay*, per the L4D rule the report already ports. The comparison is exact, and worth stating plainly: **Booth's Director does not watch the players; he reads the session's event stream** (damage, deaths, item use) into per-survivor intensity. KC-1's bus *is* that stream, and the envelope already stamps it. The Director reading the kingdom log is not an analogy to L4D's design — it is the same architecture, one the repo has been assembling since #1145.

Two guards from standing law: the Director's read is a **fold over public facts only** (never the Queen's view, §3.1), and if a local model ever reads the log to *propose* pacing (the deferred #1526 posture), its proposals arrive as kc-voice/1 records the pure scheduler validates — the model reads the newspaper; it does not hold a dial.

### 2.6 What else hears it

- **CHOREO** hears the log as a *recorded input*, the way the breeze already complies with the one-API rule by entering loudness as the score's recorded `loud` input: a RULES announcement of a mode switch is executed by the record change itself, and CHOREO reads the record — the log tells the room *that* it happened, in time, in order. The log never writes to the score.
- **TASTE and the heads** observe the log as context and, in time, as labelled history — under the earn-in law observation is not action: a head that has not earned in on ≥200 rows and the Spearman bar does not steer because it read the news. The log is, incidentally, the first clean "session event history" the deferred MegaMind layer (#1526) ever asked for — building it un-defers nothing by itself, but it removes that layer's missing premise.
- **The story machine** already folds the same stream; under this proposal its published beats *are* the STORIES kind (§2.2) instead of a parallel backstage-only output.

---

## 3. Conflicts and law

### 3.1 The Queen: the log must not become her leak

Her law (kernel spec, the seducer's privilege; Q12): **reads everything inside KC-1, writes nothing; she never tells** — no surface, no readout, no log a performer can open; it shows only as how the room leans. A `queenView()` selfcheck fails if the aggregator imports a setter. The kingdom log is compatible with her law under three hard conditions:

1. **She posts nothing** — already roomFeed law 2 (no lines, ever) and `wantsStage` (queen: never). Her decisions never become records; that must include news records *about* her leans.
2. **Nothing in the log is sourced from her view.** Every news fact must trace to a public bus record. The dangerous seam is the content law's third kind — **sway**, the unattributed tilt line. roomFeed does not render sway today; if the kingdom log ever does, a sway line distilled from queenView would be her telling, unattributed. Sway, if it ships, must be distilled from public facts only (the story machine's published standing is public; her private reads are not).
3. **The log must not let a reader reconstruct her reads.** A complete public log is fine — she reads *private state* (verdicts' internals, skip traces, budgets) that never reaches the bus as public records. The boundary is: if it wasn't published, it isn't news — the same "nothing invented" discipline, applied to sources.

### 3.2 Signed lines: the log dodges the rule for system text, and hits it for persona text

Kernel R10 / P8 (#2388): **every persona chat line is Matt-signed before it ships**; the horn lexicon ships unsigned, so the horns are silent in the transcript today. The kingdom log splits cleanly:

- **System lines (NEWS, RULES announcements, stage notes) are not persona speech.** They are template renderings of facts (`describeOp`, the verdict line, INTERLOCK's notes) — the register the room-codec law already ships unsigned, because no persona is being quoted. The log dodges the signed-line rule here, legitimately: it is the same dodge the current transcript already makes.
- **Persona words hit the rule in full.** A reaction or story line *in a persona's voice* may only arrive through the existing governed channels: the signed lexicon (horn path, chooser-ranked once a voice head earns in), or a validated backend reply under mindContract — recorded verbatim in the take with its `invented` bookkeeping honest. The log creates **no new text channel**; it is a new *reader* of the existing ones. Any design that lets a persona "post to the log" in free text is a P8 amendment and must be ruled as one (fork 2).

### 3.3 Replay exactness: the log must be a fold, not a diary

The standard is the take's: **the log wins, and playback re-publishes, never re-derives.** A kingdom log satisfies it iff every record is a deterministic fold over things the take records. The working pattern already exists twice: storyLive folds live events only and refuses `cause: 'replay'` folds; canonBus mutes itself in playback. Two build constraints follow:

- Any news kind sourced from an event the take does **not** re-publish breaks exactness for that kind. Persona decisions, conduct, handbacks are recorded; deals are recorded in the take's own sections. A kind whose source is neither must either gain a take section or be marked backstage-only (the story book's cross-session state is already explicitly *not* part of a take — fork 3 decides whether STORIES inherit that exemption or the take's discipline).
- The fold must be pure over `(record, envelope meta)` — no wall-clock, no dwell, no timers (storyState law 3). Given the same take, the same log, byte for byte.

### 3.4 The one-API rule: the log is a sense, never a write path

CHOREO's law (#3062: "never a parallel write path") bounds the whole idea: reading the log may inform a persona, a head, the Director — but anything that *moves* goes through `choreoApi` (`level` / `move` / `calm`) under the score's caps, and anything that *judges* goes through the existing gates. canonBus states the consumer-side version of the same law: a listener "only watches and announces; it never asks the stage for anything." A kingdom log that let a RULES post or a reaction write directly to the stage would be a second door beside the doorway — the exact shape the fold-in sweep spent six items closing.

### 3.5 THE RULES FORK — announce, or enact

Name it precisely, because everything else is detail:

- **Announce:** a RULES record is a public notice of a change made in a record (kernel record, tuning table, a signed ruling). Behaviour changes because the *record* changed; engines read records, as they do today; the post is how the kingdom *hears* of it, stamped with the record's version. The log is a newspaper, not a legislature. This matches the Wire's law (context, never rulings), the tuning law (numbers live in one table; the table is changed by ruling, not by announcement), and replay (the record change is what's recorded; the announcement re-derives from it).
- **Enact:** posting a RULES record itself changes behaviour — engines subscribe to posts and obey them. This makes the log a second law-source beside the records, with two failure modes: drift (record and post disagree; which rules?) and replay (the post's *effect* must be recorded anyway, at which point the effect was a record change wearing a costume). It also hands any poster a write path around every gate in §3.4.

The memo's recommendation is announce-only (§4.3, fork 1) — but it is Matt's fork, because "rules shared in the log" was his phrase, and if he means the log to *carry* law, not just news of it, that is a constitutional change to how KC-1's law lives, and it should be ruled knowingly.

### 3.6 Never-pause, and local models only

**#2536:** the log and its folds may never gate the stage. The precedents are all bounded: a 60-record window, a 64-deep quantised queue whose drops are counted backstage, a per-bar fold whose cost is a handful of weight additions (storyLive already runs it live). A slow or stopped consumer starves; a deal never waits on the newspaper.

**Local models only:** any generated text or proposal touching the log comes from the local backend under mindContract validation, or from templates and signed lines. No network in the live instrument (lore bank law 4) — the Wire's fetch-at-launch/idle posture is the only sanctioned exception, and it is read-only context.

---

## 4. Options

### Option A — Widen the transcript (kc-voice/1's window grows kinds)

Extend roomFeed's classifier: tag every record with its kind (news / rule / story), widen the event set (seed, shed, arrivals — emissions first), surface story beats as the story kind, hand the same window to personas through `mindContext`, and let the Director's fold read the classifier's output.

- **Reuses:** roomFeed, the envelope, storyLive's fold, the content law's three-kind taxonomy (it is, almost literally, already the taxonomy — utterances/events/sway map onto the log's persona lines/news/sway seam).
- **Costs:** S–M. Classifier + emissions + a context block + the Director fold.
- **Breaks / strains:** the room-codec law "a window onto the bus, **never a chat**" must be amended by ruling — the window becomes a publication personas read, which is a change of kind, not of degree. The 60-line panel window is also the wrong retention for engine consumers: the Director and the story machine need their own folds over the stream (storyLive's pattern), not reads of the panel's tail — so A quietly becomes "every consumer folds," with the classifier shared. Workable, but the shared-classifier discipline is the real deliverable.

### Option B — A separate KINGDOM channel on the same bus (recommended)

A new record family, `kc-news/1`, classified by its own feed module from the same bus, with its own content law (the three kinds, posting rights per §2.2, the Queen conditions of §3.1 written in). The voice channel keeps its contract and its signed-line law untouched. The panel shows the kingdom log in the re-grid's full-width strip (P4 carries the surface work); personas are handed the news window in context; the Director folds the news family; the story machine's published beats join the family as its story kind.

- **Reuses:** the bus + envelope (no new transport), storyLive's fold discipline, canonBus's subscription-by-declaration, mindContext's snapshot hand-off, the take's re-publish machinery.
- **Costs:** M. A record shape, a classifier/feed, emissions for the uncarried kinds, a context block, the Director fold, panel wiring inside P4.
- **Breaks:** nothing standing. Two logs exist side by side (voice = what personas *said*; kingdom = what *happened, was ruled, and is told*) — the consistency risk is real but it is the same split the room-codec law already draws between utterances and room events; B simply gives the second kind its own family instead of a shared window.

### Option C — Event-sourced kingdom (the log IS the record)

Promote the envelope stream to the session's source of truth: every consumer folds the one ordered stream, the take *is* the stream, replay is re-folding.

- **Reuses:** the envelope, mindRecord's "THE LOG WINS" philosophy, at full strength.
- **Costs:** L. Take format, every consumer, the story book's cross-session persistence (which does not fit a per-take stream at all).
- **Breaks:** the stream is not yet complete enough to be the record — several bus events are not take-recorded today (§3.3), so C begins with a recording-completeness programme before it can begin. It is the honest end-state A and B approximate; it is not a first step.

### 4.3 Recommendation and the forks

**Recommendation: Option B**, built in A's order — classifier first (shared, pure, selfchecked), emissions for the named-but-uncarried kinds second, readership (context block + Director fold) third, panel last inside the ROOM re-grid. B keeps the voice contract and its signed-line law exactly as ruled, gives news/rules/stories a content law of their own, and leaves C open as the direction the folds already point.

**Fork 1 — RULES: announce or enact?** (§3.5.) *Recommended: announce-only.* Records rule; the log is the public notice, stamped with the record's version. Enact would make the log a second legislature and a write path around every gate.

**Fork 2 — STORIES: curated or authored?** *Recommended: curated.* The story machine names moments from facts and the lore bank; persona words arrive only through the signed lexicon or validated backend replies. Letting personas post story text directly is a P8 amendment — possible, but it should be ruled as one, with the `invented` flag carrying the honesty.

**Fork 3 — MEMORY: per-take or cross-session?** *Recommended: both, kept apart — the log per take (replay-exact, §3.3), the story book cross-session (as it already persists), with STORIES records in a take citing the book state they were distilled from, never silently depending on it.* A kingdom that remembers only the current take has news but no history; a log that secretly depends on last week's book cannot be replayed. The book is the kingdom's memory; the log is its newspaper; the take is the record. Three things, three laws — the proposal works because they are not merged.

---

*Sources: `app/src/composition/eventBus.js` (envelope #1457/#1458, quantised cap #1641); `app/src/curator/roomFeed.js` (#1560 S1) and `docs/research/room-codec/03-transcript-and-panel.md` (content law, 2026-10-14); `app/src/curator/mindContract.js`, `mindLive.js`, `mindRecord.js`, `mindContext.js` (#1462/#1463); `app/src/curator/storyState.js` + `storyLive.js` + `loreBank.js` (#1560 S3/S4) and `docs/research/room-codec/04-story-generator.md`, `05-lore-api.md`; `app/src/curator/canonBus.mjs` (#2049); `app/src/curator/megamindVoice.mjs` and issue #1526 (deferred); issue #1145 (Director's room, DIRECTOR_ROOM); `docs/design/persona-kernel-spec.md` (§3a the Wire, the seducer's privilege, R10, P8 #2388); `docs/design/escher-interlock-persona-spec-2026-12-22.md` (§7 jam, §8 ROOM re-grid) and issue #3023; `docs/design/persona-table-gaps-report-2026-12-23.md` §3 and `persona-table-gaps-issue-drafts-2026-12-23.md` Draft 1; `app/src/engine/choreo/api.mjs` (`kc-choreo/1`) and issue #3062; #2536 (never-pause). Probed on origin/main 26ef7153.*

— Ember (research pass), 2026-12-23. Draft memo; nothing built, filed, or ruled.

---

## Rulings — Matt, 2026-12-23 evening (chat grill, one fork at a time)

The idea as Matt stated it: the chat area becomes an open events log all personas can see and react to — "the news of the kingdom" — carrying news, rules, and stories that drive the other engine elements; the L4D Director reads it. He then extended the stories fork himself: **the Mind and MegaMind use the local LLM (Ollama) to create stories and design briefs that stir the pot of the stage**, with several choose-your-own-adventure style start prompts, **dealt as part of the KINETIC deal**.

Ruled, in order:

1. **Briefs carry teeth.** A dealt start prompt is a brief PLUS mechanical hooks (a motif to develop, a force to favour, a thing to avoid), each hook validated against the law before it lands — the #1526 posture: the model proposes, the system validates, the model never touches a dial. A prompt whose hooks fail validation does not deal.
2. **The band picks by fit.** Of the prompts dealt with a stage, the band/system picks the one whose hooks best fit the dealt stage — a fit decision, not a taste verdict. The pick and its reasoning record in the take. The artist's lock/keep still wins over the pick, as it wins over any solo. (Ruled against Ember's recommendation of artist-picks; the cost — a machine makes this call — was stated and accepted.)
3. **Rules announce only.** A RULES post announces a change made in the records, version-stamped; the engine obeys the record, never the post. Personas may request rules (LOIS's type-request posture generalised); only law-keepers post them. The log is the public notice, not a legislature.
4. **Memory: both, kept apart.** The log is per-take (replay stays exact). The story machine's book persists across sessions as the kingdom's memory. Stories may cite book state; nothing in a take silently depends on it.

Standing constraints carried in from the research: the QUEEN posts nothing and nothing in the log is sourced from her private view (the unimplemented "sway" line-kind, if ever built, distils from public facts only); LLM-generated briefs/stories are model text, not persona speech — they do not satisfy or violate the signed-lines law (P8), but they are new public text in the room, ruled here with that understood; reactions are ordinary persona decisions requested through CHOREO's one API under the shared 16-bar cap, cause-chained to the news record they answer; the Director reads the NEWS fold into his intensity read (Booth's architecture — the Director reads the session's event stream).

## Draft 8 — KINGDOM NEWS LOG (kc-news/1) + DEALT PROMPTS (sketch, NOT filed)

**Scope:** (a) a typed `kc-news/1` record family on the existing event bus — NEWS (system-posted from bus facts only), RULES (announce-only, version-stamped, law-keepers post, personas request), STORIES (story-machine beats surfaced; LLM-authored stories/briefs via Mind/MegaMind on the local model); (b) persona subscriptions by declared interest, reactions as CHOREO API requests under the 16-bar cap, cause-chained by seq; (c) the Director's phase machine reads the NEWS fold as an intensity input; (d) CYOA start prompts: generated at deal time, hooks validated, dealt with the stage, band picks by fit, pick + reasoning recorded in the take; (e) panel surface rides the already-ruled ROOM re-grid (#3023 P4) — the log full-width.
**Non-goals:** no persona-authored rules; no log-sourced queenView content; no second write path beside CHOREO; no cloud models.
**Dependencies:** #3023 P4 (surface), #3060/#3062 CHOREO (reaction path + Director read), Draft 1 (Director phase machine — the NEWS fold is its engagement signal), the story machine (#1560, exists), MegaMind local-model link.
**Acceptance sketch:** a take where a dealt prompt's hooks visibly steer play, a RULES post announces a record change the same bar it lands, and the Director's phase read cites the news items it weighed — all reconstructible from the take alone.
