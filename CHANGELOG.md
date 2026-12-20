# Changelog

## Unreleased — teamLab motion law + bloom land, OV1 overprint, the #2709 deal wiring (2026-12-16)

Everything merged to `main` since the 2026-12-11 entry (22 commits).

- **teamLab TL1 — the motion law (epic #2717)** — TL1.1 the motion law's shared source + version stamp, no behaviour change (#2732; PR #2854); TL1.2 the transitions bind — SHUFFLE dissolves, the MIX floor, the squeeze floor (#2733; PR #2855); TL1.3 speed and turn ceilings bind, from one table (#2734; PR #2860); TL1.4 governor cut 6 relaxes instead of freezing (#2735; PR #2861).
- **teamLab TL2 — bloom, colour as light** — TL2.1 the bloom FX kind (#2736; PR #2862): a chroma-gated glow dealt like any other effect; TL2.2 bloom's loot law — the FX menu, the KINETIC deal, bloom-before-halo ordering (#2737; PR #2863); TL2.3 three light-on-dark palette records built for bloom — DEEP FIELD, LANTERN DRIFT, GILT FIELD, hand-authored hexes (#2738; PR #2865). The bloom cost row is still a software-GL estimate, not a reference-rig measurement.
- **OV1 — overprint (#2770; PR #2857)** — `overlapMode` becomes a Look field and NEO BRUTALISM's content draws multiply. Review caught a real leak before merge: once dealt, overprint survived into every later deal; the fix stands the field down on all three Look-landing roads, and #2864 (open) completes the same stand-down law for the scanography and accumulation keys on the roll and sweep roads.
- **CAST + the capture rig (#2781)** — the QUEEN recast and TASTE step drivers reset on clock restart (PR #2856); the gl-inspector capture rig takes full-app stills at desktop + phone, byte-checked (PR #2808); test stills wait for a pending atlas bake (#2703; PR #2803).
- **FM1 — the scene and figure families registered, both empty** (#2773; PR #2858) — the family registry gains its two missing kinds so later slices deal into a declared home.
- **The #2709 wiring** — the shared kind lists are wired into the KINETIC / CURATOR deal (PR #2852), and the BEATS mood leans land: standing kinds lean the Queen's pick (#2709; PR #2853).
- **The ranker binds (#2362 slice B; PR #2809)** — the per-persona ranker binds at LOIS's cut, inert until his labeled rows accrue; DAVIS stays out of the binding by law.
- **Dish + WetLab** — the dish creature becomes a pure rig, dealt from the stage (#2168; PR #2851); TEST DRIVE T3 — the baby preview (#2344; PR #2849).
- **GL fixes (#2801)** — culture hosts' readback PBOs join the shared pool, specified once per size, not per frame (PR #2807); fluid culture-coupling texture uploads happen in place instead of reallocating every frame (PR #2802).
- **Design + process docs** — the GARDEN spec, the teamLab × Davis motion system (PR #2811); the beat clock spec — one clock for everything that moves (PR #2810); the docs-borderline census regenerated after #2811 left main red (PR #2848).

## Unreleased — Casting complete, one list per kind (TASTE v5), TEST DRIVE, CULTURE remainders, contracts complete (2026-12-11)

Everything merged to `main` since the 2026-12-01 entry (66 commits), with the Dec-1 landings that entry left in flight recorded late.

- **Casting — the program lands (epic #2594, closed)** — C0 the cast record and the hero role (#2595; PR #2620), C1 the CAST toggle + castCount / castRoom params (PR #2639), C2 castStage — spots, lead, sizes, locks (#2597; PR #2636), C3 placement integration — keep-out, hero items, marks-only mirror (#2598; PR #2653) [recorded late: Dec-1 landings]; C4 the cast wired into the live stage and the studio still (#2599; PR #2680); C7 Book → Look → Voice — castForChapter, clamp, style lean (#2602; PR #2686); C9 QUEEN recasts on phrase, 1-beat ease, locks hold (#2604; PR #2687); C10 the TASTE hierarchy judge feeding LOIS / DAVIS steps (#2605; PR #2689); hero-style weights passed as the castStage lean (#2691; PR #2692); the style lean reaches creatures and beasts (#2694; PR #2700); and **CAST deals a cast as soon as it turns on** (#2728; PR #2782).
- **One list per kind — the #2707 / #2709 integration** — one shared FX-kinds list, and TASTE sees effects: features v5, v4 taste files refused until retrain (#2707 slice 1; PR #2708); shared lists for patterns (PR #2710), creatures (PR #2711), beasts + the leg-count reader (PR #2712) and math ops (PR #2713); a beast tile is its own category, never a creature (PR #2715); Canon on file — pattern and creature kinds (PR #2716), then effects, beasts and math kinds (PR #2726): **Canon holds 42 records** across the five families, derived from the shared lists with a drift guard; the batched TASTE features land as one PR — **43 content features** on v5 (19 effects, 7 patterns, 3 creature kinds, the beast + its average leg count, 12 math ops), one retrain (PR #2727).
- **TEST DRIVE (WetLab)** — T1: the creature preview wears Canon default gaits on the beat through the stage's own adapter — STILL · IDLE · PERFORMING, nothing written (PR #2730); T2: moods from the record's DRIVE genes — as bred · approval · crowding · strain · boredom (PR #2754).
- **CULTURE remainders — closed** — the Strandbeest signs its path: one stamp per completed crank turn at the stance foot, carrying the family's signature curve (#2473; PR #2784); the one-dish remainder: each MATH op declares force or tone as data beside the op list, a mark crossing the rift's band divides in two, grain is the next weather and thins the marks it settles on (#2474; PR #2785); Vignette declared a **force** — the centre-pull read off its own shader field (PR #2786). The #2152 remainder list is empty.
- **Rebuild — B2 through B4** — B2 petal and arc pieces, dashes on lines and paths (#2631; PR #2643) [recorded late]; hardening — magnitude clamp, near-full arcs, dash caps, stroke-gated fill tolerance (#2646; PR #2651) [recorded late]; a dash field on ring and arc (#2647; PR #2649) [recorded late]; B4 a rebuilt library mark breaks up under the field (#2633; PR #2682); the pieces loop bounded + the arc pinch fix (#2652; PR #2678). B3's bake (#2632) and the record call (#2617) are closed.
- **Contract migration — complete (#2444)** — the kc-surface-contract/1 migration in eleven steps (PRs #2658–#2670): the agent-UI surface, the selfcheck system, the take contract (.kcperf), head artifacts + the training pipeline, the kc-* record index and per-record entries, project / recipe formats, the Tauri command + loot pipeline surface, kernel / WASM manifests + the hosted build, panels-as-units + window hooks, documentation contracts + the borderline set, and the full-instrument pin as the closing step. The inventory that ordered it: PR #2655.
- **Persona surface — the interface completes (#2461, closed)** — slice 4 the persona-surface manifest, generated from the registry (PR #2656); slice 5 the standalone MCP server — the persona-surface bridge (PR #2657). Per-persona heads (#2362): slice 1 the attributed action record (PR #2654), slice 2 the head rails, gate closed (PR #2672), slice 5 the adjust chain proven end to end (PR #2714); the gate-closed equivalence probe committed as a fixture (PR #2699).
- **Diagnostic tools (#2703)** — a new package, `tools/gl-inspector`: the foundation + frame capture (slices 1–2; PR #2729), the bench harness — a pinned scene replayed (SWARM BOIDS, BONE DUST, seed d3bc97b4), snapshots and per-machine baselines (slice 4; PR #2788), shader helpers — explained compile / link errors, live reload, four warnings (slice 3; PR #2789). The agent-UI bridge grows the two controls the tools needed: placing ferrofluid magnets (PR #2790) and the CAST gate toggle + standing-cast read (PR #2792). On the instrument itself: the ?perf=1 stage-measurement capture (PR #2704) and GPU flag toggles on the readout — no console needed (PR #2783); the K1 measurement checklist turns FERROFLUID on (PR #2702).
- **Dish + stage** — magnets auto-drop a starter set of three when magnet mode arms on an empty dish; a standing layout is never stomped (#2791; PR #2793); the **Slicer** — a strip-slice FX bound to audio first (#2466; PR #2701), and KINETIC can deal it — loot integration, part 1 (PR #2706); Looks bind palette slots to asset **tags**, not families (#2416; PR #2705); scanography — a literal slit-scan armed by the Look (#2252; PR #2676); finger painting into the dish — MediaPipe hand tracking, native, no diffusion (#2153; PR #2673); a camera button on the canvas header renders a still without opening Pipeline (PR #2677); TYPE OFF — a display mute for stage type in the poem row (#2675; PR #2681); MORE ▸ opens the layout modes that have no tile (#2608; PR #2622) [recorded late].
- **Paused-stage fixes [recorded late]** — a paused stage presents one still per change and skips no-op rebakes (#2638; PR #2644); the quad draw compiles out shader branches no mark can enter, so a paused still is cheap (#2645; PR #2650).
- **Settle switch, extended (#2591)** — the test-only stage-still hold wired into the wetlab-construct steps (PR #2671), then wetlab-beast and wetlab-ladder-creatures (PR #2698). The performed design is unchanged.
- **Design + process docs** — the teamLab loot spec — KC-1 slow and organic (epic #2717; PR #2731); the loot gaps spec + the #2414 bloom correction (PR #2780); the PG0 pigment survey — every colour-mix site classified (PR #2787); the render engine review 2026-12-10 — the path to a filmic render (PR #2800); per-slice staging reports kill the merge-train conflicts (PR #2725).

## Unreleased — CULTURE, Persona Kernel, never-pause, Motion Core complete, Casting + Rebuild begin (2026-12-01)

Everything merged to `main` since the 2026-11-11 entry (325 PRs).

- **Never pause — restage instead (#2536; PR #2583)** — the perf watchdog's PERF PAUSED trip is abolished as a stop: when performance collapses the Governor sheds first (tiers, resolution), node counts thin, and LOIS/DAVIS restage the design lighter while the show keeps moving; recovery climbs back rung by rung; the floor is the current scene thinned to its skeleton, same scene, same Look; a quiet badge sits where PERF PAUSED used to be. A hard stop remains only for true faults (GPU context loss). Governor-sensitive e2e specs run under a test-only settle switch (the performed design is unchanged). The watchdog resume law landed alongside (#2481; PR #2513): 5 s grace, global Space resume.
- **CULTURE — the physics-creature foundation (#2152 program; PRs #2456–#2524)** — the bundled dish program in phases: phase 0 the gate and the empty dish; phase 1 the fluid kernel (K1), the DISH LIFE culture sim (K2) and the swarm/contacts kernel (K3); phase 2 the solver and collision shapes; phase 3 the Queen's fields, the ferro force, and the hand as a current; phase 4 **the soil** — Life as ground, never drawn, an invisible force in the one dish; phase 5 the citizens — the dish creature, the moth as flagship citizen with gait, the Strandbeest and the test drives; phase 6 the ecology turns on — feeding, fat, starvation, predation, decay, looting, then breeding, growth and casting per take. DAVIS leans the hunger gene ±15% at cast (PR #2524). Remaining: Strandbeest S5 trails + signature curves (#2473) and the one-dish remainder — MATH as forces/tone, the rift, FX as weather (#2474).
- **Persona Kernel (P1–P10; PRs #2404–#2431)** — one record per persona: kc-persona/1 records + registry (P1), the kc-persona-tuning/1 tuning table + DEV rig (P2), the **callsign sweep** — no real names on any performed surface (P3), the Persona Archive with MegaMind retrieval (P4), the HYBRID doctrine (P5), doctrines on layout — BLAST, HYBRID, SWISS GRIT (P6), the band — solos, trades, recorded turns, byte-identical when off (P7), THE ROOM — horn strip, three faces, unsigned chat drafts (P8), the Queen — band timing sway, queenView, beats, opt-in audible (P9), and the Wire, an opt-in design RSS shelf (P10).
- **Persona Adapters (A0–A3 + A4–A7; PRs #2433–#2448)** — the band learns from Matt: a label extractor over takes + the keep ledger (A0), taste.json personas section + per-persona tree walk + earn-in gate (A1), the trainer with held-out eval, beat-the-old and a versioned store with rollback (A2), nightly launchd retrain on the Mac Studio (A3), the DEV readout (A4), learned chemistry offsets (A5), her timing-inclination head (A6), and the per-persona chooser over Matt-signed lines (A7, #2400). Spearman scores clamped at both ends (PR #2449). The persona surface registry + head-consumption registry landed as #2461 slice 3 (PR #2471); the interface epic stays open for its remainder.
- **XGBoost expansion heads** — T2 ordering inside the stage K deal strata (#2551; PR #2560); the poem-fit head rails for the revision pass (#2570; PR #2576, gate closed); the restage prediction head (#2569; PR #2577, gate closed); and the **CULTURE dish forecasting** head (#2571; PRs #2578–#2580): a 1,167-row corpus from live takes and the first training run — **dieOff EARNED IN** (held-out Spearman 0.3395 against the 0.3 bar, the first KC-1 head to earn in), deadGround did not (−0.0555), dishCost untrained by design. The earned-in scorer wires only when an item needs it, as its own slice.
- **Motion Core — complete (#2109 epic closed)** — P2a the kineme library as motion sources with a CPU reference (#2113; PR #2140); P2b the rig adapter — gaits, linkage and roam as motion sources (#2114; PR #2141); P4 break-up — scatter, orbit and assemble kinemes (#2116; PRs #2143, #2198, #2208); P5 stacking — a compound kineme of two kinds on one mark (#2117; PR #2145); P6 phrases — motion sequenced on the bar (#2118; PR #2201); P7 figures — poseFigure honours bone.motion, the mobile (a figure record kind with no gait), expansion re-piped through poseFigure (#2119; PRs #2176–#2179, #2189).
- **Full WebGL program (#2180) — kernels built behind flags** — K1 dish fluid / Gray-Scott (#2186): the kernel + proof harness, the birth set as recorded data, the resolver seam, the GPU fluid host wired into the live loop behind an OFF flag, fluid births recorded and replayed. K2 DISH LIFE culture as GPU simulation (#2187): the kernel byte-identical to `stepCulture`, the culture grid as a recorded resolver input, in-shader fluid births, wired flag-OFF. K3 recorded swarm physics (#2188): the GPU swarm core slices (boids, point + curl wind, chemotaxis, Levy flights, Lorenz, drives + leak, heading and spine integrators), GPU dish-contact detection / resolution / recorded input, contacts producer wiring, and the swarm takeover behind `gpuSwarmLive` (flag OFF) with the cap ladder 1,024 → 2,048. The resolver + contract stay CPU by law; the epics stay open for the live wiring.
- **WetLab ladder + Constructs** — the ladder drops to four rungs — SHAPE → CONSTRUCT → CREATURE → RIG — one rung on screen at a time, saved in the project, every rung open for existing artists (PRs #2269–#2294). Constructs (#2327): the assembler, the tile composer, style vocabularies + the rule resolver, the record door and the bank, the house set, the CONSTRUCTS gate (KIN, CHAOS and the Curator lead with constructs), a banked construct can be a creature body, and banked constructs ride the stage pool as tiles (#2337; PR #2478). The stage mapper + gated liveResolve hook remain (#2373).
- **Creature PAINT + recipes v3** — Canon materials as data (P1), the MATERIAL gene's value space (P2), material drawn on creatures in room tokens (P3), the MATERIAL card — mutate, replace, Paint Like (P4) (PRs #2347–#2357). Recipes: kc-r/3 + kc-recipe/3 carry the whole scene — fields classified scene/rig (R1), applyScene as one undoable edit (R2), layout-defaults epochs (R3), the scene round-trip (R4), frame-0 fidelity proof (R5) (PRs #2345–#2358).
- **Gait** — kc-gait/1: the record, sanitizer, door/bank, join-tree adapter, evaluateGait (#2328; PR #2367); Canon default gaits + QUEEN picks per phrase + user lock + the GAIT_ASSIGN take event (#2329; PR #2402); the ferrofluid breaks a construct up and its gait says how (M4, #2330; PR #2405); creatures and beasts on stage wear the Queen's gait picks, recorded in the take (#2475; PR #2532). Hitting K a lot changes more, not less (#2452; PR #2465).
- **Type law + the poem** — **type is never a solo asset**: glyphs leave the deal, not the catalogue (#2150; PR #2157). LOIS and DAVIS **request revisions** when a standing poem reads empty or crowded (#2151; PR #2451), reading a 32-piece register cache (PR #2310). Mind follow-through: energy read by fullness (#2158), the brake — plain is a cue to push (#2159), the skip trace (#2160), Apple-ask hardening (#2154).
- **Canon world record (#2104) — built** — the record and its door, the landing deal, the recording, the style response (ground, finish, boil, playback) and its blend, material through light, line work takes the ink (PRs #2169–#2175). Canon follow-ups landed too: fill families for the five single-owner packs (#2105; PR #2359), the pixel baseline — Rosa Menkman — and the organic baseline — Neri Oxman (#2106; PRs #2360, #2364), and the techno / pixel / organic deck — 12 looks + 19 voices for the three chapterless styles (#2107; PR #2407; epic closed).
- **Projects as folders** — the first-run wizard, the adoption ask (#1710; PR #2438); recents + rename (#1711 PR-1; PR #2440); window ownership — first window owns, second reads only (#1711 PR-2; PR #2441). kc-look/1 preset type: sniff, validate, clamp, fail closed (PR #2147); DLC Looks join the Library from the loot folder in four steps (PRs #2210–#2228). The embeddings cache fix shipped: export guarantees keeps — cache-evicted keeps re-embed before writing (#2086; PR #2164).
- **One force seam + DISH LIFE on the assets (#2152)** — the ferrofluid leans the stage's own marks, its density as copies of real marks, and leans the poem by whole words (PRs #2244–#2251); marks fade and die with the culture, births are copies of the stage's own marks, nearest the parent first, the cycle roll eases back in (PRs #2234–#2306). The ferrofluid's clumps are retired (PR #2256) and the grid runs finer — kernel decoupled at 192×108 (PR #2584). PATTERN × dish (#1796) first slices: the pattern disturbance ledger on the stage, dents that tilt fertility and pressure, and the performer's hand denting the ground (PRs #2586–#2590).
- **KINETIC deals the stage** — KINETIC and CURATOR as shared deal engines (pure, contract suite, #2232 step 1), the creature adapter, the beast adapter (Strandbeest linkages), the CUR funnel, the empty-WetLab auto-generate flow (PRs #2237–#2258); the stage moth becomes pure rig, dealt from the stage (PR #2585); stage KINETIC deals creatures and construct recipes (PR #2558); creatures read as creatures — ink, hierarchy grading, ground, satellite ornament, the birth beat, hero scale (#2568; PR #2574); stage-dealt creatures draw as figures (PR #2619); stage births capped at 48, the oldest unenabled ones leave (#2615; PR #2624); a beast stratum in the KINETIC deal (#2613; PR #2634); an empty shape shelf deals the standing Look's first Canon style (#2614; PR #2635).
- **The A-line + the UX eight** — the defect line cleared end to end (A1–A23: PLAY/Undo integrity pinned, FREEZE + CLEAR reseeds the held stage, a recall while paused presents the recalled scene, starved EVOLVE names its wait, same-plate keeps are distinct acts, and the rest) and the UX eight (PRs #2560–#2582): truncation and overflow, state changes answering on the surface, tiny and unlabelled controls, WetLab dialogs, the GENOME replace picker, footer rules, KERNEL tiles with full module names, STIMULI depths with unit + effective gain, voice-mix limbo resolving at the ends of the road. The dead 30 FPS toggle removed on evidence (#2545; PRs #2552, #2559). One boot helper pauses the stage for specs that don't drive it (#2627; PR #2637).
- **Rebuild begins (#2617)** — the stage reachability audit + asset rebuild prototype (PR #2611); the kc-rebuild/1 spec (PR #2628); **B0** the kc-rebuild/1 record and the kit renderer (#2629; PR #2640); **B1** the decomposer in the app tree, with the IoU scorer as a dev tool (#2630; PR #2641). In flight at this sync: B2 (petal and arc pieces) and the Casting epic's first slices — see NEXT_ISSUES.md.
- **Also landed** — Trio close-out: ownership lapses 32 bars after the last touch, a project load resets the Trio, undo skips Davis (#2092 PR 3, #2095; PRs #2138, #2146, #2165); the footer backend indicator (#2078; PR #2137); the panelGraph comment-stripper pin (#2083; PR #2149); the draft RC flow on version tags (PR #2161); stills place from the live-built pool (#2616; PR #2625); OVERLAP reads STACK: AS PLACED / BIG ON TOP (#2609; PR #2621); the between-layer rows move beside the layer stack (#2607; PR #2626).

## Unreleased — Canon, RAY GUN, strata rebuilt, MegaMind complete, Motion Core begins (2026-11-11)

Everything merged to `main` since the 2026-11-04 entry (99 commits).

- **Strata rebuild (#2038)** — the fixed skeleton replaced: PATTERNS/GLYPHS pinned to the bottom and locked, exactly **one** CONTENT layer, then FX, then MATH; FX stipple built for real; per-stratum rotation 0/15/45/90; field-mod stays in the CHIAROSCURO editor. The Strata Q two-content shape below is superseded.
- **The Canon (#2044–#2049)** — one style record, declared once, plus a style dimension in taste (#2052); voices carry their own style (#2053); layouts, flocking and animation as Canon records (#2054); the Nash Book carries settings and gets read back (#2056); the first art-history baselines as native records — op art, Warhol, Joshua Davis (#2057) — plus The Designers Republic (#2060; PR #2066) and measured baselines for the seven Look-group styles (PR #2067); the trio sees the system — Canon records ride the core buses (#2058). Design docs published alongside: the Studio Assistant spec, the Canon audit, the top-bar legibility spec + UX map (#2051).
- **RAY GUN (#2010)** — headroom research first (#2017): treatment bus records + the treatments surface (slice 1, #2059); P1 **TORN & XEROXED** — baked worn letters, CARSON and SHOT wear their own (#2061); P2 **SWISS GRIT** — the Ashworth mode, Swiss type set against the drawn ink, then wronged by rule (#2063); P3 the **shared distortion channel** — per-instance shear/melt/tear, zero passes (#2065); P4 **POEM ↔ LIFE** — an armed poem is terrain, an unarmed one a bystander, a held one ground (#2084); P5 **DOCTRINES** — CARSON / ASHWORTH (#2087). Under it, the FIELD type work: stamps slices 1–3 — kana, the curated kanji set, Latin lowercase/punct + the Whittier serif face, all poem-only (PRs #1985, #1999, #2004); the RAY GUN poem-row treatment — CARSON / GREIMAN / SHOT (#2003); the clean plate (#2005); plate presence repaired (#2018); family wardrobes exclude poem-only stamps (#2000); and **the review loop** in four slices — shadow review, the voice, the hand, the QUIET rung (#2006; PRs #2019, #2021–#2023).
- **FIELD S5 — the whisper register (#1906; PR #1996)** — the same placed field, drawn quiet. FIELD is complete, S1–S5.
- **DISH LIFE (#1923) — complete** — the culture phase over the dish: field mode, a persistent invisible culture (PR #1995); tertiary specks in the gaps (PR #1989); the culture is log-accountable in a take (PR #1990); Phase 2's coupling consumers in four slices — SCALE, FIELD glyph breathing, the pattern modes, CONTENT backgrounds (PRs #2024–#2027); Phase 3 the closed loop — periodic re-seed from the stage (PR #2028); Phase 4 governor & controls — the seed-from-stage trigger and the re-seed interval (PR #2029).
- **Ferrofluid, reworked (#2039; PR #2040)** — the system itself is invisible: asset shapes attach to the field and *are* the fluid on stage, filling where it runs and gathering around magnets. The #1997 build's visible floor (PR #2036) is superseded in presentation; its sim, magnets, dials and coupling stand.
- **Riso (#2008; PR #2042)** — a generative icon grammar and the breathing field as a pickable Look, with the riso overprint finish; the PATTERNS layer at its finest scale reads as paper texture under the finish.
- **WetLab** — **Big Lab** (#2034; PR #2041): drawer window, icon rail, centered creature stage. **Genome Timeline** (#1870; PR #2031): inspect, mutate and replace genes in place, one node per gene. **Lineage Tree** (#2030; PR #2032): ancestry retained at birth, a tree surface in the WetLab. **Strand Bank** (#1871; PR #2033): the bank becomes how the assembler works. **Simulate / Cultivate** (#1872; PR #2035): a dry-run of the creature record before stage injection.
- **KINETIC births (#2037; PR #2043)** — a KINETIC press can breed: when 3+ parents are on stage (creatures + pool assemblies, never a whole stage), every press rolls at ~1 in 8; cultivate gates the birth, and the child banks only if the take it was born in is kept.
- **ACCUM rung 2 (#1838; PR #2064)** — the trail drive's fresh pole, ruled by Matt: fresh light **attracts** — creatures seek the new trail, Davis-signed per look.
- **Top bar (#2050; PR #2062)** — TASTE names the taster, KIN shows its next pass, armed chips wear a detent.
- **MegaMind, complete** — **S2** the persona backend adapter: kc-voice/1 over local Ollama, cadence tiers, register surfaces (#1526; PR #2079). **S3** LOIS vision: render judging, offspring pre-judging in the tray, stage description (#1527; PR #2080). **The embeddings slot**: semantic search + the miner's semantic novelty axis (#1528; PR #2085). **Replay recaps** + retro-capture summaries, every line told from the take's own log (#1529; PR #2088). The DEV panel graph can no longer reach @resvg (#2081; PR #2082). What remains is Matt's device acceptance on the Studio — #1525–#1527 stay open for that session.
- **Mind lane, closed on device proof** — kc-mind can say *route*: Apple Intelligence conducting, sessions refreshed every 4 answers against the 4,096-token window (#2068; PRs #2070, #2071); the macOS microphone prompt declared so the mic can ask (#2072; PR #2073); one in-flight ask per persona, cancel on bridge timeout (#1747; PR #2074). The STIMULI tuning pass (#2069) stays held on Matt's verdict — "the floor barely conducts" — behind the reach diagnosis (#2075).
- **Dev mode toggle (#2077; PR #2120)** — the DEV panel is reachable in release builds behind a Settings toggle: off by default, immediate, saved on this machine only, never in a saved project.
- **Motion Core begins (#2109)** — P0 the motion map (#2110; PR #2124); P1 the contract — pose deltas, motion sources, the registry, time bases (#2112; PR #2132); P3 table-driven kineme drivers with no per-frame channel allocation (#2115; PR #2134). P2, P4–P7 remain. Dead code out: `beastMotion.js`, imported by nothing, removed (#2111; PR #2129).
- **Trio + Director hardening (2026-11-11)** — the intensity latch's reset freed (#2090); beat confidence expires (#2091); ownership never lapses, with an owned-of-ownable readout (#2092, PR 1 of 3); a clock restart (REC) no longer strands the held proposal, the phrase ledger or the cooldown (#2093); one throw from the take recorder no longer nulls the conduct tap (#2096); `SET_LAYOUT_PARAMS` coalesces by key, not type (#2097); older wireEventBus handlers defended against bare payloads (#2098); eventBus `once()` keeps its meta envelope and can be cancelled (#2101); ACCUM resets on a new Look (#2102); stage strata in the world — diagnosis (#2103); the Director's beat input drops its whole-store subscription (#2089); kc-neighbor's `build_grid` gains a cell cap (#2099).
- **Also landed** — **PICTURE pattern mode**: an image sampled into a grid of shapes (PR #1992); **rift slice 1**: the tear shears the marks below it (PR #1991); beast roam/trace + Davis role-deal settings (PR #1988); ACCUM slit-scan band edges feathered (PR #1987).

## Unreleased — WET, ACCUM, strata, Book, FIELD, creatures, Beast (2026-11-04)

Everything merged to `main` since the 2026-10-15 entry (114 commits, ≥100 PRs).

- **WET engine, complete (#1809–#1815, #1841)** — the wet-frame service owns the field (#1842); a 128-grid sim with a measured cost gate (#1844); two-compartment pigment with Kubelka-Munk mixing (#1845); edge darkening on drying (#1873); the wet-look display pass (#1874); warm-up exports so stills carry the field (#1875); footprint stamps + suspended diffusion (#1877); strata soak — layers interact where the field is wet (#1879); the dish migrated onto the service (#1880). The WETNESS slider got a power-2 taper so the low end has the travel (#1882).
- **ACCUM, completed + repaired (#1800–#1808)** — spectral fade, trails age in hue (#1824); highlight soft-ceiling kills the bloom ratchet (#1825); palette-driven halation (#1827); a true age buffer (#1829); selective accumulation in three slices — renderer seam, recipe wiring, BUILD flag + project round-trip (#1835, #1843, #1847); slit-scan echoes (#1828); buffer statistics as a show signal (memory rung 1, #1831); the trail-grid read (rung 2 slice 1, #1839); gestures ride the take (#1826); the ember-following moth drive (#1878); TRAIL FADE hands off to ACCUM FADE in LEAVE (#1895, #1911). And the quiet one: **ACCUM never engaged at all** — `tick()` read a build-local variable out of scope and threw on every accum frame — fixed, with a scope guard (#1914, #1915).
- **Strata Q (#1606–#1610)** — Phase 0 paper (DS detent amendment, stop-table law, #1883); Phase 1 mode rows + stop table on the BUILD shelves (#1884); Phase 2 quantized block editors (#1885); Phase 3 the fixed skeleton — exactly 2 CONTENT strata, 1 MATH, 1 FX, four active picks per layer (#1886); Phase 4 the EF-4 dither kind (#1887). Plus **TIDES** — the threshold grid as a field readout (#1797, #1816).
- **Loot pattern modes** — streamlines sampler (#1794, #1889); BLOCKS pattern mode (#1798, #1890); REWRITE, MarkovJunior grid growth (#1823, #1891); the exposure model — stops at the resolve, performer control (#1830, #1892).
- **The Book (S1–S5: #1853–#1858)** — chapter registry, the spine opens at Marks (#1893); the Marks pool — 18 authored marks, ochre/bone palettes (#1896); cold flips land in a chapter (#1899); the round — LOIS judges, the kill redeals (#1908); CURATOR narrows inside its chapter (#1909); the book learns — chapter memory, the Queen's lean, LOIS's grudge (#1916).
- **FIELD — Poetic Type System (#1901; S1–S4)** — spec (#1900); the Director's poet choice with genre vector, slow debt and room graph (#1907); placement + stamp path — the form is dealt, held and drawn (#1912); the live Director's seeded deal stream (#1924); the poem row — KINETIC re-deals, identity chip, FORM / KEEP / HOLD (#1926); the poem as a clean type plate (#1930), then **the poem as stage material** — the stage's own letters form the poem, genre-gated arming, silence as the default below a stamp threshold, the plate retired (#1932, #1940); S4 — room bias measured (cool rooms deal Whittier/Teijo, hot rooms Rosselli/Gibson) and the stillborn gate that refuses illegible forms before they deal (#1905, #1958). S5 (whisper channel, #1906) is not built — it waits on Matt's feel check.
- **Creatures as assembled assets (#1848)** — the WetLab assembler builds creature records from a shape and its ATTACH points (#1929); assembled creatures enter stages as pool tiles (#1933); the rig — invisible bones, parts dealt from the stage, Lois's gait (#1937); WetLab breeding — three-source gene inheritance, discrete genes whole, ~1-in-8 mutation (#1939); the lineage shimmer — kin resemble and breathe together on stage (#1948); Lois's and Davis's live moods reach the rig (#1952).
- **Beast — Strandbeest creatures (#1863)** — S1+S2 linkage and solver (#1888); S3 the drawn beast, stamp-rendered, walking in place (#1913); the linkage becomes a creature rig (#1961) and ASSEMBLE A BEAST makes it a pool tile (#1963); S4 the travelling home — the beast roams by its own stance (#1964); S5a the signature curve as the family-resemblance readout (#1965); a bare-stage beast wears plain bars (#1966). S4's feel gate and S5's dish writing are still open (#1867, #1868).
- **Asset descriptors (#1941, all five slices)** — the descriptor record: measured traits, role fits, faceted tags (#1942); the pool inspector — tags by facet, filters, multi-select, solo, in-app confirm (#1954); kits — a seeded share dealt from each of three named kits (#1955); Davis deals parts by role fit (#1957); the WetLab reads descriptors — shape card, breed filters, kit source, part preview (#1959).
- **Governor + stress** — the watchdog waits for the shed ladder (ladder-first, frozen-frame carve-out, #1919, #1920); the stress-telemetry bench on main (#1922); the Tighten edge retuned 0.72 → 0.52 on session evidence, Relax kept at 0.28 — **#1635 closed** (#1934). **DRAG + bounded crawl** — a MIX dissolve runs on presented time, so a dragged engine crawls it, and no dissolve outlives 1.5× its authored duration (#1935, #1956).
- **Housekeeping** — MIT license declared in package.json (#1846, #1921); CI pins one bundled font for every Node asset raster (#1951); the traits bake emits prettier-clean output and asset-tag edits autosave (#1942).
- **Recorded late** — landed Oct 15–27, narrated in the README's 2026-10-27 release note but never changelogged: the skeleton creature system (#1634, #1657–#1662), the ROOM codec (#1560), KINETIC variety (#1766), Mind trio stages 1–2 (#1483), travel kinemes, the determinism audit, the repo-wide Prettier standard, Tauri shell hardening.

## Unreleased — Materials, explorer, loot, taste (2026-10-15)

Everything merged to `main` since the 2026-10-13 sync.

- **Materials (#1547–#1549)** — the vocabulary is complete in GL: glass renders translucent (M1, #1558), plate renders its radial ink body (M2, #1564; radius and centre tuned by eye), wash and stipple render (M3, #1572). Five bodies: flat, glass, plate, wash, stipple.
- **Look Explorer (E1a–E5: #1504–#1508, #1530)** — coverage census as a standing instrument, parameter census + render reachability (12 dead knobs found), the stratified miner, the mined tray in DIRECTORS + the CENSUS dev tab, persona prospecting corners with LOIS judging renders, the Davis variants offspring engine.
- **Dice + write path (#1545, #1546, #1550, #1551)** — the dead `scaleMid` axis fixed (recipe features v4), the dealer deals starved families their own casts (never-tray 86 → 31 of 294), one ranges source of truth with validated writes everywhere, census fixture honesty.
- **Loot folder (#1479, slices 1–9)** — a local folder as the library: the pure scan (classify, dedupe, rename, missing), the per-device index, native + web backends, the PIPELINE row (point at a folder, scan, log), SVGs into the asset pool, palette files into the palette library, audio checked by its bytes, missing files said out loud. `preferences.json` lives at the loot root.
- **XGBoost taste head (T1–T3: #1579–#1581)** — taste.json can carry a tree head (`xgboost-trees`): Studio-side distillation from the probe with a held-out ship rule, a small tree walk in the app (the library never ships). Dice ordered within strata by score — scores order, never gate — with score + taste version + head kind stamped on tray and crown records; census agreement readout; Davis cites clause reasons from the splits; dev-panel TASTE tree reader.
- **Governor cost head runtime (#1578, #1583)** — the evaluator and prime function are merged and inert: no trained model, no caller yet. The reactive ladder is untouched and remains the authority.
- **Spectral path (#1482 P1–P3) + trio direction (#1483, stage 1)** — pure analysis core, the live feed + STIMULI readout, marks that listen to spectral features; LOIS's keep-rate moves how soon she calls a show flat.
- **Design docs** — MegaMind local-model plan (#1531) and the ROOM codec spec set (#1561) committed under `docs/research/`; both deferred (issues #1525–#1529, #1560). Mind doctrine amended: Apple Intelligence is the default persona backend; rules are the silent fallback.

## Current — Petri dish, kernel, creatures (2026-10-13)

Everything merged to `main` since the 2026-10-07 sync (about 210 commits). Roadmap: [docs/ROADMAP_PETRI_DISH.md](docs/ROADMAP_PETRI_DISH.md).

- **Dish spine (#1358–#1361, #1369, #1370)** — determinism harness, resolver input tap + exact input log, performance file v2 with a replayer that proves it; REC restarts the scene and records a performance. Phase 1 exit.
- **Stress + bands (#1362, #1363, #1375)** — stress value with smoothing and hysteresis, live tracker from honest counts, `?debug=stress` readout, takes record their stress signals and band changes. Phase 2 exit.
- **The dish is one world (#1183, #1395–#1398, #1417, #1420, #1425, #1388)** — marks lean toward, ease off the edges of and take the colours of the pattern tile beneath them; soft contact shadow; one shared grid with cross-strata contacts; contact discs track live scale; DISH switch with bounce/repel; block-stacking strata BUILD panel.
- **Wet lab + creatures (#1377, #1379–#1381, #1400, #1418, #1421, #1423, #1424, #1429)** — hierarchy core, ATTACH points, pin tool, dish pressure, the formation rule (fertility field + crowd, held 30 frames), the moth (body, wings, scales, second wing pair in a crowd, hovers near its pin, takes the ground treatment), the pin says why it is waiting.
- **Influences (#1427, #1428, #1437, #1444, #1451)** — moth traits (spread, wing, body, swatch), Davis shifts them once at birth, the room (LOIS kin weight) tightens or loosens his band, a crowded dish reads as FLOW and a sparse one SEEDLING, and a hidden nudge leans births toward the last 3 kept moths.
- **Live canvas fix (#1419)** — the live canvas was upside-down against exports and the pointer; fixed with a present-time flip.
- **Curator (#1365, #1394, #1402, #1404, #1405, #1345, #1347, #1366)** — refine keeps the chosen palette and varies colour gently, three palettes per voice, explore keeps an artist-chosen palette, tilt gate open.
- **Telemetry (#1390–#1393, #1349)** — epoch timestamps, activity heartbeat, keep-side and Director-side gap closure, session log export from the footer.
- **Kernel (#1320–#1346)** — SoA columns (5/5), replay event log + headless replayer, worker entry + versioned protocol, iPad worker probe, GPU field runner, Rust/wasm crates (kc-fields, kc-neighbor) default when loaded, reproducible builds, cost tiers declared, purity lint gate.
- **Layouts + growth (#1196, #1197, #1198, #1199, #1200, #1350, #1351)** — Voronoi cells, space colonization, ORGANIC + CADENCE rhythm patterns, field→channel mapping, dish-level attractor field + hero marks, Gaussian cluster, circle packing.
- **Housekeeping (#1445–#1448)** — event registry + audit (73 events, 8 dead removed), palette and run controls ride the bus, the opt-in render worker retired, three dead modules deleted, advisory-audit CI job.
- **Docs** — Petri-dish roadmap and Phase 3/4 plans, dish strata sketch, characters (LOIS, Davis, Queen), VOICES.md, DLC preset types + Pipeline loader spec, telemetry gap and DLC discovery research.

## Current — Directors, patterns, keeps (2026-10-07)

Everything merged to `main` since the 2026-10-01 sync.

- **DIRECTORS (#1126)** — the Director panel now hosts the argument: LOIS reads NOD / VIBE / BURN / AWAY and Davis reads FLOW / SEEDLING / UGLY / STUCK / BLOOM, both driven by the honest feed. LOIS voice (heuristic rank + blunt verdict, #948), terminal companion (#956), boldness line (#997). Personae triad codified (`docs/PERSONAE_TRIAD.md`).
- **PATTERN system (#1039–#1042, #1097–#1100, #1110, #1137)** — PATTERN tracks join the layer model and BUILD (add / edit / shuffle). Three modes: FIELD (ten torus-proven micro-patterns), QUILT (ten motifs, hero lattice, grout overlay), GLYPH (13 constructed marks on a 5:4 board, baked + derived swatch weights). Motion: DRIFT per mode, DROP gate, bar-quantized shuffle, MOD routing, per-element KINEMEs; KIN and CURATOR rolls deal element motion too.
- **Sliders (#1027, #1127)** — one slider everywhere in the panel's thumb color; tap a slider's name for its dialog (range expansion, mode switch); ROTATE defaults to continuous SPIN in rev/s, every mark with its own speed and direction.
- **Keeps + recipes (#996, kc-r/2)** — K keeps without starring; clicking a keep recalls its tracks (recall + morph, one undo); share links, recipe text and keeps carry the whole layer stack.
- **Top bar (#1103, #950, #964)** — cold open, CUR and BEAT beside it; one expanding label (KIN / LOOKS / VOICE); tap pulse, sheen, letter-by-letter cooldown; BEAT is the BPM master clock with MODE/MOTION roll-scope chips and hero-first beat-quantized transitions (#951).
- **Rolls (#1107, #1108)** — the roller looks at the frame after a roll and silently re-deals if it's dead; chaos roll never deals a dead frame (bottom blend, INVERT, HAZE).
- **MIDI (#617)** — Web MIDI engine merged (mappings saved in the project, connection status, 9-pad test project). Learn/bind remainder still open; BLE-MIDI path needed for iPad.
- **Palette lab (#952, #953)** — generate / edit / save / import / export wing; 37 palettes hooked into KIN click + strip.
- **WET engine (#970, #1078)** — WETNESS slider, vortex-particle core, ambient eddies, wet pigment mix; WET is now a standalone service and ACCUM is one consumer.
- **MATH (#1010, #724)** — MATH track type with 12 tone ops on the FX fold; assignable math-macro knobs over fine-grain sliders.
- **Pipeline (#1051, #1059, #607)** — export-everything bundle (one file out, one file in); STAGE Phase B fullscreen live output window.
- **FX (#1022)** — SHARPEN and HAZE fill the Blur / Focus slot.
- **Stimuli (#980)** — one-tap auto-setup and dead-route retune.
- **HITS (#966)** — queue transport: autoplay + tap-to-jump.
- **DLA / Eden (#720, #793)** — growth sampler, lifecycle policy for living forms, picker tiles + LIVING REEF look.
- **Design system M1–M8 (#1027–#1033)** — one slider, system glyphs (no retired emoji), casing in CSS, pink = live / green = paused / amber = fault, one density scale, one LOIS line per panel, zero radii + one dropdown style. Help modal (#1043).
- **Docs** — personae/affective research set (`docs/research/`), DIRECTORS copy matrix + interactive mockup, BUILD payline research, topbar mockups, palette-row mockup.
- **Tooling** — iteration gate (3 selfcheck / 3 playwright / 3 QA), clock inventory + selfcheck, swarm/accum/atlas inventories, e2e de-flakes.

## Current — Pipeline, audio routes, light (2026-10-01)

Everything merged to `main` since the 2026-09-28 sync.

- **Pipeline SETUP + STAGE (#606 #607 #608, #827)** — canvas presets, W×H lock/swap, capture fps; the live raster and scene units follow the authored size (a new aspect reveals canvas, never scales content; the 1000×700 instrument default is unchanged). Stage preview / fullscreen (Tauri stage window native) / Syphon status (honest not-linked).
- **Audio as data (#790 PR1–4, #613, #615, #618)** — route table engine with default parity; `audioRoutes` is saved, undoable project state; METER hero with seven named bands; editable MATRIX (band, target, depth; ≤16 routes); FEEL presets; FILE source + `kc-audio-envelope/1` sidecar.
- **Director (#830, #616, #717, #734)** — DAVIS renamed Director; regrouped VOICES / GENERATE / PERFORM with live EVOLVE progress; flagship voices moved here, load-only, with ✎ fork dish into MY VOICES.
- **Light and mass (#594 1–3/5, #704, #741, #740, #532)** — the one CHIAROSCURO sun, bevel normals + tight spec, squash-and-stretch, DARK GLASS voice, gate weave, FXAA as governor cut 0, ACES + Bayer resolve.
- **Motion (#781, #558, #796, #807–#821, #763, #711, #710)** — kinemes (Build A, Build C UV window), per-node uniqueness at instantiation, diorama parallax, remainder clocks, ACCUM feedback guard, seek/flee in swarm mode, lorenz re-entry.
- **Colour + shapes (#632, #733, #735, #716)** — FADE per-node transition, 4-state shape mixer, taxonomy LOOK/VOICE/SYSTEM/CAST, Curator cluster in the top bar. An FX slot reads as a TX-6 tile: abbreviation, ✕, glyph, one mode word. Wind, breath, flap and life wear a live-glyph tile: the pictogram tracks the slider, with a big number and a lowercase label. Track rows head with a numeral tile (KC I–IV, FX 1–4); the edited track inverts.
- **Curator (#762, #719, #793)** — Taste v1 + `taste.json` import, named recipe features on keeps, biology lifecycle policy, taste validator.
- **FX (#732, #744, #745, #520)** — one family per FX stack slot, signed grain, RGB split keeps source alpha, FX rack UI.
- **Samplers (#586–#592)** — truchet, voronoi scatter, l-system, OKLCH grade, displace domain-warp, Markov weights, euclidean phrase clock.
- **Reverted:** asset sub-animation frame strips (#699, #782).
- **Pixel glyph stamp pack (#702)** — 32 modular 7×7 lattice stamps (emblems, stem-left letterforms, sibling variations, speck fields). Fill-only token paint. Contact sheet: `docs/pxg-contact.svg`.
- **Tooling** — CI parallel jobs + Playwright cache (#747); e2e de-flakes (#769, #788, #798, #805); hardware research (#785), KINEME handoff (#783).

## Current — KC-1 review queue (2026-09-28)

One-PR-at-a-time review lane. Builders build, Matt looks and merges.

- **Phyllotaxis sampler + DIVERGENCE slider (#673)** — fibonacci's sibling: the golden-angle family with the divergence exposed. At 0° it's bit-identical to the phi tile; the DIVERGENCE slider (−20°…+20°, BUILD panel, mode-gated) re-counts the visible spiral arms live.
- **Lorenz-ride behave row (#671)** — seventh BEHAVE mode: each agent rides an independent Lorenz trajectory (`lorenzRho` 28, `lorenzGain` 0.05). Below rho ~25 it settles; ~40 goes wild.
- **Asset Studio merge (#698)** — merge with chamfer + live blend preview.
- **INJECT color mode (#689)** — the field dyes first, agents catch up. Joins FADE and WASH (#682, soak from the middle outward) on the palette bar.
- **Halo / chiaroscuro (#715)** — soft wide bloom + vignette tuned for dark grounds; CHIAROSCURO palette (#709) and sparse-facet preset (#714).
- **Living boot (#713)** — First Light starters: the instrument wakes up playing.
- **Joiner/leaver (#694)** — obvious face / invisible face pairing.
- **TE-limited gradients, per-asset opt-in (#708)**; Rendah style pack: 5 palettes + 6 presets + 3 Plenum recipes (#696); Micro-HUD ornament pack (#697); Letterform asset pack A–Z 0–9 (#700).
- **Tooling** — DEV panel merges Shader Lab + X-Ray + Gov Tune (#692); before/after visual diff for PR review (#693); build board (#684); PR review cockpit (#686).
- **Closed unmerged: #690** — dirty-range uploads measured ~0.3% savings; not worth the 311-line complexity. The #685 byte meter stays.
- Fixes: shape transitions play a per-node move vocabulary (#679), palette-import fallback ids (#683), upload-byte meter (#685), e2e cache-verify independent of wall clock (#687), audio envelope contract docs (#688), teamLab people-detective research report (#718).

## Stage 0/1 (2026-09-23)

Night Migration 30/60 sign-off recorded — embargo lifted for Stage 1 (`docs/EMBARGO.md`).

- **Engine spines A–G** — dt clock, atlas-cell skip, heading spring + ballistics + life, live mask tint, mode-chip dissolve + slider springs, shared noise + curl wind, bufferSubData.
- **Governor R1–R4** — one tape readout, instrument-named shed stages, FULL/SHOW/LEAN budget knob, registry-driven FX-stack weight.
- **Tracks** — PATCH strength sliders + inline live readout, stable-id targets, patch round-trip + 4-track cap on load, MOD steering (source motion retunes weights), one shared scent field, patch matrix overview.
- **Gate cuts** — `materials.js`, `glyphAtlas.mjs`, null `QualityRow` mount removed; shimmer prototype accepted, sidecar still deferred.
- **Roadmap + research** — `docs/ROADMAP_V1.md` (staged to v1.0), `docs/BENCHMARK_REPORT.md`, render/biology 1–8 opportunities placed.
- Open and ordered: evolve jitter (#471), BEHAVE weights (#479), ballistics shaping (#503), motion factors (#515–#519), EF rack (#520).

## Unreleased — one WebGL instrument (2026-09-17)

The SVG split is gone: the live canvas renders through the same WebGL2 GPU
pipeline as the exported stills — one instrument, no preview/final mismatch.
The old SVG emitter survives in-repo only as the dev-only parity reference,
excluded from the shipped bundle (enforced by `gl/phase6.selfcheck.mjs`).
Parity is still proven by a headless selfcheck on fixed seeds (Matt's bar:
under 10% pixel difference is a pass — this is art, not rocket science).

- **Live WebGL loop (#224)** — the visible canvas renders through the same GPU pipeline as stills (`app/src/gl/liveLoop.mjs`): real GPU pixels for PNG captures, same scene contract the export path consumes.

- **Phase 0** — GL scene contract (`docs/GL_CONTRACT.md`) + parity harness, wired into `npm run selfcheck`.
- **Phase 1** — texture-atlas asset rendering on WebGL2.
- **JS↔GL bridge** — `app/src/gl/bridge/` ships JS state into GL textures.
- **Shader debug harness** — dev-only GLSL tooling (compile diagnostics, flag pass, tap points, printf strip, GPU timer); Shader Lab panel lazy-loads behind `import.meta.env.DEV`.
- **Effect-authoring template** + shared GLSL chunk library — one effect = one fragment shader + one param descriptor.
- **Phase 2** — GPU FX library: rgbSplit, displace, tear, grain, blur, scanlines, posterize, invert, solarize, edge as GLSL passes.
- **Phase 3** — layer compositing + mattes on the GPU.
- **Phase 4** — GPU accumulation (ping-pong textures) + bloom / halation / blur-over-time optics.
- **Glow system, no gaussian blur (#308)** — the instrument's gaussian blur is gone: ACCUM optics now run mip-chain bloom + stipple diffusion + a slight chromatic RGB offset. The FX roster's Blur entry is dead on the GPU path until #310 cuts it from the UI.
- **TE removal cuts (#310)** — the heaviest taste call in the batch: controls leave, capabilities stay. Cut from performer sight: the FX roster's Blur entry (dead since #308), the QUALITY tier switcher (one ceiling; the governor sheds — tier data stays for #296's budget ceiling), the dead VIDEO (soon) button, the duplicate CLEAR ACCUM (GHOST STATION's gesture row is canonical), all per-parameter dice, and the global blendMode select (state kept; the engine contract falls back to 'normal'). Demoted to voice properties (settable via presets, not live knobs): Z-TIERS, NOISE FREQ, DISPLACE, ACCUM GLOW, paletteShift (MATERIAL/SHADING were already voice-only). Demoted to hidden defaults: SHIMMER (whisper stays on), AUTO-SNAP (off), SMOOTHING (already inert). BG cycle moved to OUTPUT; GRID/LIST is a remembered preference; audio source row collapses into setup; the DavisPanel favorites list leaves (bottom tray is canonical). Earn-back rule: nothing returns unless a performer reaches for it mid-set and it's not there, or Matt's eyes miss it on the demo.
- **Phase 5** — finals via GPU readback (`app/src/gl/exportStill.mjs`): 1×–8K PNG + JSON sidecar, off-store — the old flip-then-restore mechanism is deleted. resvg retired from finals; the SVG emitter is now a dev-only parity reference.
- **Phase 6** — SVG renderer removed from the shipped bundle; governor retuned (resolution sheds before effects — see `docs/SHOWRUNNER.md`); `maxFxLayers` budgets retired; shed states are always reported, never silent.
- **Quality pillars (#168)** — one kernel, one seed; finals off-store; caps hold; substitutions recorded in the sidecar.
- **Moth bodies remainder (#109)** — second blend ladder + u-driven paint.
- **Organism contacts (#167)** — radius, repel, bounce, swap, breed through one integrator (no second physics engine).
- **Overlay QA (#134)** — ingest/overlay selfchecks wired into the normal selfcheck command.
- **VORTEX RWB preset (#178)** — kaleidoscopic red/white/blue ribbons (fibonacci + soft blobs + displacement; see `docs/VORTEX_RWB.md`).
- **KILN COLUMNS preset (#179)** — lathe-like organic stacks on a dusty matte palette (see `docs/KILN_COLUMNS.md`).

## 0.9.0 — 2026-09-15

### Kernel v1 (sleeper math backend)

**Seed-driven looks change.** Project JSON still loads; re-favorite hits if a seed no longer matches your eye. There is **no** dual legacy RNG path.

- **K0** — Channel RNG (`dens` / `geo` / `attr` / `asset` / `color` / `noise` / `dyn`). Index-stable density skips and attributes; per-index geo streams; index-stable asset + color picks (#58).
- **K1** — Instanced Simplex/fBm via `createNoise(seed)` (no shared global perm table). Placement displacement + particle wind use isolated instances (#59).
- **K2** — Sampler registry (`getSampler` / `registerSampler`). All layout modes migrated; power sampler **`stratified`** (jittered stratum, seed-stable) (#60).
- Golden placement fixture retargeted to **`kernel.v1`** hash `e892d112…a9a2` (#58 / #61).

Plan: [docs/KERNEL_V1_PLAN.md](docs/KERNEL_V1_PLAN.md). Post-MVP: fields (#62), bake particles (#63), color channel (#64).

### Docs / CI
- README reproducibility updated for index-stable channels.
- Architecture documents kernel modules under `engine/kernel/`.
- `npm run selfcheck` includes rng + noise + sample checks.

## 0.8.0 — 2026-09-15

### Engine / export
- Pure **`buildPlacements`** shared by live preview and final render (#32).
- **RENDER FINAL** with optional **UNCAPPED** density lift (#24).
- **Project document** v1 (seed, palette, layout, assets, weights, quality) + localStorage autosave (#33).
- Runtime **asset weight overrides** + category bulk mix UI (#34).
- **Batch edition** — N sequential seeds → PNG + JSON sidecar (max 48) (#29).
- **Accumulation buffer** — HYPE-style trails; SNAP/RENDER capture the pixel buffer when ACCUM is on (#28).

### UX / performance
- **Hits setlist** — ordered tray, Enter advances, reorder, morph-to-favorite (#35).
- **Perf LOD** — stable placement keys, enabled-only SVG symbols, gloss skip under PERF / high node count (#36).

### CI / quality
- **`npm run selfcheck`** — determinism + **golden placement SHA** fixture (#37).
- **Playwright smoke** — load app, switch tabs, toggle layout param (#37).
- CI: lint → selfcheck → build → e2e smoke.

### Chore
- Removed legacy `KineticCuratorUI/`, `KineticCuratorSketch/` content targets, `design_handoff*` (#38).
- Reproducibility contract documented in README + architecture.
- Known limitations: [docs/BUGLIST.md](docs/BUGLIST.md).

## 0.7.0 — 2026-09-13

### UX
- **Right-column tabs** — Layout / Assets / Stimulus / Davis / Output; last tab persisted (#13).
- **First-run “Play Me” overlay** (#12).
- **Floating Favorites / Hits tray** — 1–9 recall when focused (#8).

### Chore
- Architecture docs aligned with Zustand slices + composition root + event bus.
- Package version bumped; basic CI (lint + build).

## 0.6.0 — 2026-09-13

- Event-bus panel communication; Layout / Davis / Stimulus emit-only subcomponents.
- Composition root (PanelRegistry + Shell + dispatchPipe).
- Placement modes split; Canvas hooks extracted.
- Morph evolve, phrase loop, tooltips on RangeRow.
