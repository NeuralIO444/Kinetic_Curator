# Kinetic Curator

**KC-1** — a generative art instrument for live visual performance. React + Vite + one WebGL2 pipeline. What plays is what renders.

Live: [neuralio444.github.io/Kinetic_Curator](https://neuralio444.github.io/Kinetic_Curator/)

![KC-1 — a terrarium, not a DAW](docs/kc1-og.jpg)

*A terrarium, not a DAW.* You curate plates, palettes, and voices. The seed and the wind do the rest.

**Release on `main` (2026-12-15):** **[0.9.0](CHANGELOG.md)** + everything since: the petri dish, five materials, the Look Explorer, the loot folder, a second taste head, the spectral path — the WET engine complete, ACCUM completed and repaired, the Book of chapters, FIELD complete (the poem as stage material, S1–S5), DISH LIFE, creatures assembled in the WetLab and bred there, the walking Beast, asset descriptors with kits, the strata rebuilt to one content layer, the Canon (styles, baselines, the Nash Book wired to the buses, the world record), RAY GUN, MegaMind complete (S1–S3, embeddings, recaps), the Mind lane closed on device proof, a Dev mode toggle for release builds, Motion Core complete, and now the CULTURE ecology live in the dish, the Persona Kernel + Adapters (the band learns from Matt), the never-pause restage (the perf trip is abolished — the show sheds and restages instead of stopping), type exclusivity (glyphs are never solo stage assets), the WetLab ladder + Constructs, scene recipes (kc-r/3), projects as folders, four XGBoost heads with the first earn-in (CULTURE dieOff), the Rebuild B0–B4 (kc-rebuild/1), the Casting program complete (heroes, a lead and room on the stage — CAST deals the moment it turns on), the #2707/#2709 integration (one shared list per content kind, TASTE v5 reading 43 content features, Canon holding 42 records), TEST DRIVE in the WetLab (gaits on the beat, moods from DRIVE genes), the CULTURE remainders closed (the Strandbeest signs its path; MATH as forces, the rift, grain weather, Vignette as a force), the #2444 contract migration complete (kc-surface-contract/1), the persona interface complete (the generated manifest + the standalone MCP server), the diagnostic tools (the gl-inspector bench and shader helpers, the agent-UI bridges for magnets and CAST), magnets that drop a starter set on an empty dish, the Slicer dealt by KINETIC, and now the teamLab program under way: the motion law binding (TL1.1–TL1.4) and bloom — colour as light, with its loot law and three light-on-dark palettes (TL2.1–TL2.3); OV1 overprint, a Look field dealt by NEO BRUTALISM; the #2709 kind lists wired into the KINETIC / CURATOR deal with BEATS mood leans; the per-persona ranker bound at LOIS's cut; FM1's scene and figure families registered; and the #2781 capture rig taking byte-checked stills at desktop and phone. Engine spines A–G merged, governor R1–R4 landed, Night Migration 30/60 sign-off recorded ([docs/EMBARGO.md](docs/EMBARGO.md) — Stage 1 unfrozen). Roadmap: [docs/ROADMAP_V1.md](docs/ROADMAP_V1.md). See [Now](#now-on-main).

## Now on main

The picture has mass and the flock keeps its own clock (dt loop, heading spring, shared wind). What plays is what renders, at one readout.

**Connected and live**

- One WebGL2 loop for canvas and stills (`app/src/gl/liveLoop.mjs`); SVG emitter is a dev-only parity reference.
- Kernel v1 — index-stable placements, channel RNG, sampler registry, K3–K5. SoA swarm with reference-parity goldens.
- Engine spines A–G: dt clock, atlas-cell skip, heading spring + ballistics + life, live mask tint, mode-chip dissolve + slider springs, shared noise + curl wind, bufferSubData.
- PATCH on the track: OFF / MOD / FIELD / FEED with per-mode strength sliders, stable-id targets, and an inline live readout under each patched row (#506 / #507).
- Math matrix, phases 1–2: MOD steering (source motion retunes target weights) and one shared scent field across layers (#509).
- Voice + preset MIX (stepped color, smooth palette, no rebake) with morph-ease arrival; flagship voices + curated road (motion factors #515–#519 filed). Dissolves run on presented time: drag the engine and the dissolve crawls, bounded at 1.5× its authored duration (#1935).
- Flagship voices, 4 content-track cap, track patch round-trip + cap on load, H/M/L asset locker, FADE on the palette bar.
- ACCUM trails, GPU FX (chain compiler + template effects + cost tiers + measured costs), showrunner shed ladder behind one tape readout (budget knob, named stages, FX-stack weight).
- Behave profiles + bio-drives (drives, scent, mold, graze, leak, swell) on one integrator. Seven verbs: cruise, flock, orbit, scatter, mold, levy, lorenz. Audio ballistics shape mic input and the GL loop.
- **Petri dish** (#1183, #1417–#1425) — one world: marks lean toward, rest on and take the colours of the pattern tile beneath them; shared contact grid across strata; DISH switch with bounce/repel. Roadmap: [docs/ROADMAP_PETRI_DISH.md](docs/ROADMAP_PETRI_DISH.md).
- **Stress + bands** (#1362, #1363) — one stress value (instrument load, performer activity, dish pressure, taste pressure) with smoothing and hysteresis; Relax / Normal / Tighten bands; recorded in every take. Band edges settled on session evidence: Relax below 0.28, Tighten above 0.52 (#1635 closed, PR #1934).
- **Wet lab + creatures** (#1377–#1381, #1400, #1418–#1429) — pin a place, and when the field and crowd allow, a moth grows there (body, wings, ATTACH points, second wing pair in a crowd). Davis gives it traits once at birth; the room tightens or loosens his range.
- **Strata, rebuilt** (#2038) — the stack is a fixed form: PATTERNS/GLYPHS pinned to the bottom and locked, exactly **one** CONTENT layer, then FX, then MATH; FX stipple is real, and each stratum carries a rotation (0/15/45/90). Field-mod lives in the CHIAROSCURO editor. This supersedes the Strata Q shape (two CONTENT strata, locked double exposure) that shipped earlier.
- **The Book** (#1853–#1858) — design-history chapters deal the show: a chapter registry, the Marks pool, cold flips that land in a chapter, rounds where LOIS judges and the kill redeals, CURATOR narrowing inside its chapter — and the book learns: chapter memory, the Queen's lean, LOIS's grudge.
- **FIELD — Poetic Type System** (#1901; S1–S4) — a second field of constrained type: four locked poets (Whittier, Teijo Nakamura, Rosselli, Gibson) as baked stamp decks, dealt by the Book shuffle. The poem is formed by the stage's own letters; arming is genre-gated, silence is the default below a stamp threshold, room temperature biases the poet, and a stillborn gate refuses illegible forms before they deal. S5, the whisper register (#1906), draws the same placed field quiet — FIELD is complete, S1–S5. The review loop (#2006) judges what landed: LOIS and Davis read the plate, and the ladder can shrink, shift, re-deal or cut it.
- **DISH LIFE** (#1923) — a Game-of-Life culture phase over the dish: a persistent invisible culture couples into the show through four consumer families (SCALE, FIELD glyph breathing, the pattern modes, CONTENT backgrounds), re-seeds itself from the stage on an interval, and answers to the governor.
- **The Canon** (#2044–#2049) — one style record declared once and read by Looks, Voices, taste and the Nash Book; layouts, flocking and animation are Canon records too; art-history baselines live as native records (op art, Warhol, Joshua Davis, The Designers Republic, measured baselines for the seven Look-group styles); Canon records ride the core buses, so the trio can see the system through it.
- **RAY GUN** (#2010) — the type-treatment expansion: treatment bus records, baked worn letters (TORN & XEROXED), the Ashworth mode (SWISS GRIT), a shared per-instance distortion channel (shear/melt/tear), POEM ↔ LIFE (an armed poem is terrain), and the CARSON / ASHWORTH doctrines.
- **Ferrofluid, reworked** (#2039) — the system itself is invisible: asset shapes attach to the field and are the fluid on stage, filling where it runs and gathering around the magnets. No rendered floor.
- **Riso** (#2008) — a generative icon grammar and the breathing field as a pickable Look, under the riso overprint finish; the PATTERNS layer at its finest scale reads as paper texture.
- **Creatures, assembled** (#1848) — the WetLab builds creature records from basic shapes + ATTACH points (H = head, L = limbs); they enter stages through the normal asset path as pool tiles — no longer stickers. The rig deals parts from the stage and walks on Lois's gait; breeding mixes creatures and assemblies only (a whole stage is never a parent), discrete genes inherited whole, ~1 gene in 8 mutates; kinship shows on stage as the lineage shimmer.
- **The Beast** (#1863) — a Strandbeest: Theo Jansen's linkage as a creature rig, stamp-rendered, assembled in the WetLab as a pool tile; it roams the dish by its own stance, and its signature curve — the foot's one closed path per crank turn — is the family-resemblance readout.
- **Asset descriptors** (#1941) — every asset carries a descriptor record: measured traits, role fits, faceted tags. The pool inspector edits tags by facet with filters and multi-select; kits deal a seeded share from three named kits; Davis deals creature parts by role fit; the WetLab filters and breeds by descriptor.
- **WetLab, grown** — the Big Lab (#2034): drawer window, icon rail, centered creature stage. Genome Timeline (#1870): inspect, mutate and replace genes in place. Lineage Tree (#2030): ancestry kept at birth, drawn as a tree. Strand Bank (#1871) is how the assembler works; Simulate / Cultivate (#1872) dry-runs a record before it touches the stage.
- **TEST DRIVE** (WetLab) — the creature card's preview wears the record's gait through the stage's own adapter, on the gait clock: STILL · IDLE · PERFORMING, starting on IDLE, true to Canon (no exaggeration). A mood row wears the record's DRIVE genes — as bred · approval · crowding · strain · boredom — and reduced motion holds the rest pose in every mood. Nothing is written; it is a drive, not an edit.
- **KINETIC births** (#2037) — a KINETIC press can breed from what's on stage: with 3+ parents available (creatures + pool assemblies, never a whole stage) every press rolls at ~1 in 8; cultivate gates the birth, and the child banks only if its take is kept.
- **Performance files** (#1339, #1360) — record, export, import and replay a take; checkpoints verify the replay.
- **DIRECTORS panel** (#1126; formerly DAVIS, #830) — LOIS (NOD / VIBE / BURN / AWAY) vs Davis (FLOW / SEEDLING / UGLY / STUCK / BLOOM), both reading the honest feed; the panel hosts the argument. VOICES / GENERATE / PERFORM live here (flagship voices load-only, ✎ fork dish into MY VOICES), Evolve with live progress, phrase clock readout, ACCUM gestures.
- **PATTERN tracks** (#1039–#1042) — FIELD / QUILT / GLYPH modes in BUILD (add / edit / shuffle), with per-mode DRIFT, DROP gate, bar-quantized shuffle, and per-element kinemes; KIN and CURATOR rolls deal element motion too.
- **Slider dialogs** (#1127) — tap a slider's name for range expansion and mode switch; ROTATE defaults to continuous SPIN in rev/s, every mark with its own speed and direction.
- **Keep recall + recipes** (#996) — clicking a keep brings its tracks back (recall + morph, one undo); K keeps without starring; share links, recipe text and keeps carry the whole layer stack.
- **Web MIDI** (#617) — engine merged, mappings saved in the project; learn mode shipped (#1721: arm a row, touch a pad/knob, bound); setup is a popup modal with a bank layer and an on-screen key legend (#1724, #1726); note/CC binds (#1749). Remainder: hardware acceptance + the iPad BLE-MIDI ruling — #617 deferred by Matt (2026-10-21) until his FM-1 arrival-day session.
- **Palette lab** (#953) — generate / edit / save / import / export; 37 palettes on the KIN strip.
- **WET engine** (#970; completed #1809–#1815, #1841) — the wet-frame service owns the field: a 128-grid sim, two-compartment pigment with Kubelka-Munk mixing, edge darkening as the signature on drying, a wet-look display pass, footprint stamps and strata soak; stills carry the field by warm-up rehearsal. The WETNESS slider runs a power-2 taper so the low end has the travel (#1881).
- **MATH track** (#1010) — 12 tone ops on the FX fold, assignable macro knobs (#724).
- **Top bar** (#1103) — cold open, CUR and BEAT beside it; BEAT is the BPM master clock.
- **Pipeline SETUP + STAGE** (#606–#608) — canvas presets (VJ and social sizes), W×H lock/swap, capture fps. The live raster *and* the scene follow the authored size: a new aspect reveals more or less canvas, it never stretches the content. Stage: preview / fullscreen (Tauri stage window when native) / Syphon (honest not-linked status for now).
- **Audio as data** (#790, #613, #615, #618) — METER with seven named bands, an editable modulation MATRIX (band → target → depth, up to 16 routes, saved with the project, undoable), FEEL presets (Gentle / Punchy / Violent), and a FILE source with a `kc-audio-envelope/1` sidecar for deterministic reactivity.
- **CHIAROSCURO sun** (#594) — one scene-level light with per-instance diffuse, bevel-from-alpha normals, and squash-and-stretch (SQUASH) so moving marks keep their mass. DARK GLASS voice (#704). Gate weave (#741), FXAA (#740), ACES + Bayer resolve (#532).
- **Kinemes** (#781) — whole-mark motion (spin / rock / pulse / blink / bob) assigned per asset, evaluated in the vertex shader; no asset or atlas changes.
- **Per-node uniqueness** (#558) — no two nodes in lockstep: seeded per-agent phase, drift/speed multipliers and noise seed; legacy seeds stay bit-identical. Diorama parallax on zTiers (#796).
- **Taste curator** (#762) — import a Studio `taste.json`; CURATE picks with its head; `validate-taste.mjs` checks the file honestly. The head can now be a **tree head** (#1579–#1581): an XGBoost ensemble distilled on the Studio, printed as plain trees inside the same taste.json. The dice are ordered within their family strata by score (scores never gate the deal), every pick is stamped with score + taste version + head kind, a census readout reports how far the head and the room agree, and Davis cites the splits behind a pick. The machinery is in; the first trained tree head ships from a Studio run.
- **Materials** (#1547–#1549) — five mark bodies render in GL: flat, glass (translucent), plate (radial ink body), wash, stipple. The vocabulary is complete.
- **Look Explorer** (E1a–E5: #1504–#1508, #1530) — the instrument mines its own unvisited territory: a coverage census and a parameter census as standing instruments, a stratified miner, the mined tray in DIRECTORS, persona prospecting corners with LOIS judging real renders, and a Davis variants offspring engine for the library. The dice feeding it were repaired too — starved families get their own casts (#1546) — and the write path has one ranges source of truth (#1550).
- **Loot folder** (#1479) — a local folder is a library: pick or create one in the app and KC-1 scans it. SVGs join the asset pool, palette files join the palette library, audio joins the sources. Missing files are said out loud, never silently dropped.
- **Spectral path** (#1482, #1483) — bands modulate, spectrum structures: an analysis core, a live readout in STIMULI, and marks that listen to spectral features. Trio audio direction, stage 1: LOIS's keep-rate moves how soon she calls a show flat.
- **Samplers and verbs** — truchet, voronoi-masked scatter, l-system growth, phyllotaxis; seek/flee behave rows; Markov transition weights; euclidean phrase clock.
- **Shell** — Curator cluster (LOOKS / VOICE / Curator) lives in the top bar; 4-state shape intensity mixer (#733); FADE is now a real per-node colour transition (#632); taxonomy LOOK / VOICE / SYSTEM / CAST ([docs/TAXONOMY.md](docs/TAXONOMY.md)).
- **Color modes** — FADE (the default melt), WASH (soak from the middle outward), INJECT (field dyes first, agents catch up). One slider, seconds.
- **Asset Studio** — merge assets with chamfer + live blend preview.
- **Living boot** — First Light starters: the instrument wakes up playing.
- **Halo** — soft wide bloom + vignette tuned for dark grounds.
- **Phyllotaxis sampler** — fibonacci's sibling; the DIVERGENCE slider re-counts the spiral arms.
- **Joiner/leaver** — obvious face / invisible face pairing.
- **DEV panel** — eleven tabs (X-RAY, GOV TUNE, SHADER LAB, BIOLOGY, UNITS, KERNEL, MIND, CENSUS, TASTE, SHELF, MEGAMIND) in one place. In release builds it sits behind the **Dev mode toggle** (#2077) in Settings: off by default, takes effect immediately, saved on this machine only and never in a project; the panel's module graph stays out of the entry bundle and loads only when opened.
- **Creature system** (#1634, #1657–#1662, #1694, #1723) — one seeded mirrored skeleton draws all four types: the moth, robots (0° / 45° / 90° detents), L-system growths, and the glitch; many layered parts with an engraving finish. Wet Lab H/L markers (tap cycles plain → H → L → gone) designate head and limbs; the dish body carries slime as a material; dish pressure sizes limb growth; the band's material reaction starves or flourishes the body. Creatures spawn through the normal asset path. **ALife** (#1731, #1732, #1734–#1738; PR #1757) — bounds, dot-product facing, genome / drives / dreaming in the engine.
- **KINETIC variety** (#1766; slices #1767–#1772, PR #1778) — 64 looks, 64 voices, and roll pools dealt from the whole library; a tap sweeps look → voice → the curator's capped nudge. The START pill tap-cycles the ceiling OFF → WEAK → MED → KOZ, with the deck readout beside it: 49 assets / 33 looks / 19 voices at OFF, 294 library assets at WEAK, 64 looks + 64 voices at MED and KOZ. Warm taps no longer re-roll accumulation blur (#1768).
- **ROOM codec** (#1560; PRs #1727–#1730) — the directors' room as a live codec: face windows over a bus transcript, generative faces (Davis colour-Bayer dither, LOIS glyph dither), a story machine (relationship model, story generator, suspicion arc), and an offline-curated lore bank (`lore.json`) whose cold opens run through the story machine.
- **Mind trio** (#1483; PRs #1783–#1785) — a spectrum summary in the show block (centroid, flux, flatness); LOIS judges the spectrum (a held or noise-wall spectrum reads flat, a moving one rides); the trio wakes on the next bar and stops when the audio goes off. Stages 1–2 + acceptance shipped; the Apple-backend field test (Part A) passed live on the Mac Studio 2026-11-02, and Part B shipped as #2068 — the helper can say *route*, so Apple Intelligence conducts. MegaMind is complete (S1–S3, embeddings, recaps) — see [MegaMind](#megamind--a-model-of-your-own).
- **Travel kinemes** (#1574–#1576, #1712–#1714) — transport core (FLOW sim + leash), PATH transports with per-stratum leashes, SURGE and parallax drift; the Queen stamps the trigger.
- **WEATHER dial** (#1183; PR #1703) — slice 1: the per-content-layer dial drinks the haze of the nearest FX layer above it.
- **The three reads** (#1627; PR #1717) — scale-band meter, mark-born weather, the duel. **STIMULI feedback warp** (#1490; PR #1722) — the previous frame, warped by the music. **Retroactive capture** (#1367; PR #1696) — save the last few minutes after something good happens.
- **Nothing is ever silently lost** (#1641–#1646; PRs #1697–#1702) — shelf persistence, taste labels, loot index, bounded logs, catch-alls; nine surfaces speak.
- **Determinism audit** (PRs #1663–#1681) — `Math.random` defaults dropped from the live path, an ESLint determinism wall, cache/uniform fixes. **CI replay gate** (#1638; PR #1693) — a recorded take replayed and hash-compared in selfcheck; takes record their spectrum (#1534; PR #1692). **Device budgets** (#1639; PR #1695) — frame budgets for desktop + iPad judged from the harness.
- **Prettier** (PRs #1755–#1779) — a repo-wide format standard, enforced. **Desktop shell** — the Tauri build lives in `src-tauri`; CSP hardening (#1707; PR #1782) and fs-scope fixes (PR #1752).
- **Motion Core, complete** (#2109; epic closed) — one API for kineme, creatures and beasts: P0 the motion map, P1 the contract (pose deltas, motion sources, the registry, time bases), P2 the adapters (the kineme library and the rig — gaits, linkage, roam — as motion sources), P3 table-driven kineme drivers with no per-frame channel allocation, P4 break-up (scatter, orbit, assemble), P5 stacking (a compound kineme of two kinds on one mark), P6 phrases (motion sequenced on the bar), P7 figures (poseFigure, the mobile — a figure kind with no gait).
- **Never pause — restage instead** (#2536) — the perf watchdog's PERF PAUSED trip is abolished as a stop. When performance collapses the Governor sheds first (tiers, resolution), node counts thin, and the directors restage the design lighter — the show keeps moving; recovery climbs back rung by rung; the floor is the scene thinned to its skeleton, same scene, same Look; a quiet badge sits where PERF PAUSED used to be. A hard stop remains only for true faults (GPU context loss). The performer's own pause (RUN / Space, 5 s grace) is untouched.
- **CULTURE** (#2152 program) — the physics-creature foundation in the one dish: fluid, culture and swarm/contacts kernels; the solver and collision shapes; the Queen's fields and the ferro force; **the soil** — Life as ground, never drawn, an invisible force that moves, gathers and thins what stands on it, and dead ground kills; citizens — the dish creature, the moth as flagship, the Strandbeest; and the ecology turned on: feeding, fat, starvation, predation, decay, looting, breeding, growth and casting per take. DAVIS leans the hunger gene ±15% at cast. **The remainders are closed:** the Strandbeest signs its path in the dish — one stamp per crank turn carrying the family's signature curve (#2473); MATH acts below the stage — each op declares force or tone, the rift splits a mark that crosses it, grain is weather that thins what it settles on (#2474); and Vignette is a force, pulling marks toward centre.
- **Persona Kernel + Adapters** (#2391, #2401) — one record per persona (kc-persona/1), one tuning table (kc-persona-tuning/1), the **callsign sweep** (no real names on any performed surface; real names stay in lore/Archive as provenance), the Persona Archive, the doctrines on layout, the band (solos, trades, recorded turns — byte-identical when off), THE ROOM, the Queen, and the Wire. The Adapters make the band learn from Matt: labels from takes + the keep ledger, per-persona tree heads behind an earn-in gate, nightly retrain on the Mac Studio, learned chemistry and timing inside ruled caps, and a chooser over Matt-signed lines only.
- **XGBoost heads, one earned in** — the taste tree head and governor rails were joined by four more: T2 ordering inside the stage K deal strata (#2551), the poem-fit head (#2570, gate closed), the restage head (#2569, gate closed), and the CULTURE dish-forecasting head (#2571) — **dieOff earned in** on a 1,167-row live corpus (held-out Spearman 0.3395 vs the 0.3 bar), the first head to earn in; deadGround did not, dishCost is untrained by design. The earned-in scorer wires only when an item needs it.
- **Type law** (#2150, #2151) — type, letters and numbers are never solo assets on stage: glyphs leave the general deal (not the catalogue) and type routes only through the poem system. LOIS and DAVIS read a standing poem and **request revisions** when it reads empty or crowded; the poets still write the words.
- **Canon world record** (#2104) — every style stands in a world: ground, ink, boil clock and finish as one record — the landing deal, the recording, the style response and its blend, material through light, line work takes the ink. Plus the techno / pixel / organic deck (12 looks + 19 voices) for the three chapterless styles (#2107).
- **WetLab ladder + Constructs** (#2267, #2327) — the ladder is four rungs: SHAPE → CONSTRUCT → CREATURE → RIG, one rung on screen at a time, saved in the project. Constructs are composed design shapes with per-style rules: assembled, banked, dealt by KIN / CHAOS / the Curator when CONSTRUCTS is on; a banked construct can be a creature body, and banked constructs ride the stage pool as tiles.
- **Creature PAINT + scene recipes** — Canon materials as data; the MATERIAL gene drawn on creatures in room tokens; the MATERIAL card (mutate, replace, Paint Like). Recipes grew up: kc-r/3 + kc-recipe/3 carry the **whole scene** — applyScene is one undoable edit of the stage, with a frame-0 fidelity proof.
- **Gait** (#2328–#2330) — kc-gait/1 records: Canon default gaits, the QUEEN picks per phrase, the performer can lock a pick, every assignment lands in the take as a GAIT_ASSIGN event; the ferrofluid breaks a construct up and its gait says how. Stage creatures and beasts wear the Queen's picks (#2475).
- **KINETIC deals the stage** (#2232) — KINETIC and CURATOR are shared deal engines: creatures, Strandbeest linkages and construct recipes dealt to the stage; the empty WetLab auto-generates, tap to bank. Creatures read as creatures (#2568) — ink, hierarchy grading with invisible bones, satellite ornament from the genome, the birth beat, hero scale ~1.6×; stage-dealt creatures draw as figures; stage births are capped at 48; a beast stratum rides the KINETIC deal; an empty shape shelf deals the standing Look's first Canon style.
- **Casting** (#2594, complete) — the CAST toggle deals a cast onto the stage: heroes and a lead with room around them, placement keep-out, a marks-only mirror. The Book deals chapter casts (Book → Look → Voice) with the chapter style lean; the QUEEN recasts on phrase with locks holding; the TASTE hierarchy judge feeds LOIS / DAVIS steps; the style lean reaches creatures and beasts; and CAST deals a cast the moment it turns on (#2728) — the off→on flip is the deal.
- **One list per kind** (#2707, #2709) — every content kind has one shared list that all systems read: the FX kinds (19), pattern modes (7), creature kinds (moth, dish, assembled), the one beast kind (strandbeest — a beast tile is its own category, never a creature), and the 12 math ops. TASTE v5 reads all of it — 43 content features, the beast's average leg count among them; v4 taste files are refused until the one retrain. Canon holds all five families on file — **42 records**, derived from the shared lists with a drift guard.
- **Projects as folders** (#1710, #1711) — the first-run wizard's adoption ask, recents + rename, and window ownership: the first window owns the project, a second window reads only. kc-look/1 preset files install Looks into the Library from the loot folder.
- **Full WebGL program — kernels built** (#2180) — K1 dish fluid (Gray-Scott), K2 DISH LIFE culture and K3 swarm physics now exist as GPU kernels, byte-checked against their CPU laws, wired behind OFF flags with births, culture grids and contacts recorded as resolver inputs. The resolver + contract stay CPU by law; per-device takes are the accepted trade. The live wiring of each epic is the remaining work.
- **Contracts, complete** (#2444) — the kc-surface-contract/1 migration: every surface of the instrument inventoried, contracted and pinned in eleven steps — the agent-UI surface, the selfcheck system, the take contract, head artifacts, the record index and per-record entries, project / recipe formats, the Tauri + loot surface, kernel / WASM manifests, panels-as-units + window hooks, documentation contracts, and the full-instrument pin.
- **Persona interface, complete** (#2461) — the personas get a real surface: the persona-surface manifest, generated from the registry, and a standalone MCP server as the bridge. The per-persona heads (#2362) gained their rails: the attributed action record every label rests on, the gate-closed head rails, and the adjust chain proven end to end.
- **Diagnostic tools** (#2703) — `tools/gl-inspector`: frame capture, a bench harness that replays a pinned scene (SWARM BOIDS, BONE DUST, seed d3bc97b4) against per-machine baselines, and shader helpers (explained compile errors, live reload, warnings). The agent-UI bridge grew the controls the tools drive: placing ferrofluid magnets, and the CAST gate + standing-cast read. On the instrument, the ?perf=1 readout carries the stage-measurement capture and GPU flag toggles — no console needed (#2783).
- **Dish + stage, lately** — magnets drop a starter set of three when magnet mode arms on an empty dish, and never stomp a standing layout (#2791); the **Slicer** — a strip-slice FX bound to audio first — is dealt by KINETIC like any loot (#2466); Looks bind palette slots to asset **tags**, not families (#2416); scanography, a literal slit-scan armed by the Look (#2252); finger painting into the dish via hand tracking (#2153); a camera button on the canvas header (#2677); TYPE OFF, a display mute for stage type in the poem row (#2675).
- **teamLab — the motion law** (epic #2717) — one shared motion-law source with a version stamp (TL1.1); its transitions bind — SHUFFLE dissolves, the MIX floor, the squeeze floor (TL1.2); speed and turn ceilings bind from one table (TL1.3); and governor cut 6 relaxes instead of freezing (TL1.4). Slow and organic is the direction; the lifecycle, trails and propagation slices are built and publishing in order.
- **teamLab — bloom** — a new FX kind: a chroma-gated glow, colour as light (TL2.1), dealt by KINETIC under its loot law and ordered before the halo (TL2.2), with three light-on-dark palette records built for it — DEEP FIELD, LANTERN DRIFT, GILT FIELD (TL2.3). Its cost row is still a software-GL estimate.
- **OV1 overprint** (#2770) — `overlapMode` is a Look field: NEO BRUTALISM's content draws multiply, and the field stands down the moment another Look lands.
- **Rebuild** (#2617) — library marks rebuilt from eight simple shapes: the stage reachability audit, the kc-rebuild/1 record + kit renderer (B0), the decomposer with its IoU scorer as a dev tool (B1), petal and arc pieces with dashes (B2), and the break-up release — a rebuilt mark breaks up under the field (B4). B3's bake and the record call are closed.

**Not done (do not advertise as shipped)**

- teamLab, the rest (epic #2717) — TL3.1 (the lifecycle record) is in review (PR #2866); TL3.2–TL5.2 are built and QA'd on stacked branches, publishing one at a time; TL5.3–TL10 are unbuilt. The Look-reset completion (#2864) is open, waiting on a green browser run.
- Evolve seed-jitter glide, editable BEHAVE weights (#471 / #479).
- Governor cost head (#1578) — the evaluator is merged and inert: no trained model, nothing calls it yet. The reactive governor remains the only governor.
- STIMULI conducting tuning (#2069) — held on Matt's verdict ("the floor barely conducts"); the reach diagnosis (#2075) comes first.
- Full WebGL live wiring — the K1 fluid (#2186), K2 culture (#2187) and K3 swarm (#2188) kernels are built and recorded, but the live loop still runs the CPU sims by default; the ?perf=1 readout can flip each flag live (#2783), and the default-flip calls wait on the stage measurement. WS2 GPU presentation simulation (#2181) is unbuilt; the ferrofluid fine-field draw (#2178) was ruled superseded by the clump retirement (#2592).
- Asset panel redesign (#2543).
- Syphon / NDI output (STAGE shows an honest not-linked state), colour space waits on #532 ACES.
- Per-asset sub-animation frame strips (#699 — reverted; kinemes are the path).
- OSC build, mobile pass, live-output path (roadmap Stages 2–3); MIDI's remainder is the iPad BLE-MIDI path (#617); iPad WebView worker verification (#1312).
- Matt-only: icons (#346), M3 calibration (#298), iPhone pass (#270).

**Embargo:** lifted 2026-09-23 (Night Migration sign-off). Stage 1 unfrozen; deferred pile still waits. Plan: [docs/EMBARGO.md](docs/EMBARGO.md). Agents: [AGENTS.md](AGENTS.md) + [docs/ROADMAP_V1.md](docs/ROADMAP_V1.md).

## MegaMind — a model of your own

Point KC-1 at your own local Ollama and the Mind trio runs on your model. S1 is the link (DEV → MEGAMIND in the dev panel: connect, and KC-1 measures the model — cadence tier, vision/cloud badges, context — never assumes). S2 wires the personas over kc-voice/1 with cadence tiers; S3 has LOIS judging renders, pre-judging offspring and describing the stage; the embeddings slot adds semantic search and the miner's semantic novelty axis; replay recaps retell a take from its own log. A connected Ollama answers; unplugged, the trio falls back silently to Apple Intelligence where present, else to rules — nothing announces the switch. Full page: [docs/MEGAMIND.md](docs/MEGAMIND.md).

KC-1 supports ONE configuration; everything outside it is *may work, unsupported*:

```
MegaMind — the House configuration (the one supported setup)
Model: qwen3-vl:8b-instruct, served by Ollama on your own machine (lighter machines: qwen3-vl:4b-instruct)
Endpoint: http://127.0.0.1:11434
Persona calls: think off · temperature 0 for verdicts · num_predict capped at 150
Context: num_ctx pinned at 16,384 at connect and never varied · keep_alive "30m", the model preloaded at connect
Ollama must trust this origin: restart it with OLLAMA_ORIGINS set to the exact origin KC-1 is served from
Everything else you connect may work, but it is unsupported — Ollama cloud models included: they are badged cloud and never recommended.
```

## Philosophy

Not a blank canvas. You assign palettes and instruct placement DNA. *We are not painting; we are breeding variations in a terrarium.* Ghost Station (`E` Evolve) mutates; you snapshot (`S`) and favorite (`F`).

## Reproducibility

**Full project JSON** (OUTPUT → ↓ PROJECT) is the unit: seed, palette, layout, assets, weights, quality, layers.

- Index `i` keeps scale / rotation / alpha / asset / color when count changes.
- RNG channels: `dens` / `geo` / `attr` / `asset` / `color` / `noise` / `dyn`.
- `createNoise(seed)` — no global perm table.
- Golden fixture: **`kernel.v1`**. 0.8 seeds will not match pixel-for-pixel.
- Audio, LFO life, Evolve are **live-only**. Still hashes ignore them.
- RENDER FINAL matches the live preview (UNCAPPED off). ACCUM stills export the trail buffer.

## Features

- **Live instrument** — Fibonacci, Phyllotaxis, Grid, CA, Orbit, Flow, Swarm, Stratified, … same GPU as exports.
- **Stills** — GPU readback 1×–8K PNG + JSON sidecar; default size follows the SETUP canvas.
- **Parity** — `npm run selfcheck`; under 10% pixel vs the SVG reference is a pass.
- **FX** — rgbSplit, displace, tear, grain, scanlines, posterize, invert, solarize, edge (+ template effects, no runner change per effect). Chain compiler + cost tiers + measured costs.
- **ACCUM** — phosphor trails, bloom / halation / stipple. FREEZE / CLEAR. Silence is a no-op.
- **Governor** — one tape readout (budget knob, named shed stages, FX-stack weight). The ladder sheds pixels before visible things, FX never culled.
- **Tracks** — KC-1…KC-4 + FX slots (tap-to-arm ghosts); patch links with live readouts; stable-id targets.
- **Audio** — mic or file (live FFT or a pre-analysed sidecar) → editable route matrix: scale, opacity, evolve-on-beat, ballistics-shaped envelopes.
- **Director** — Evolve, morph, phrase clock, LFO life, BEHAVE readout, voices.
- **Hits** — 1–9 recall, Enter advances.
- **Colour** — slot edit / locks, library, harmony + shuffle, FADE / WASH / INJECT.
- **Organisms** — moth / petal bodies, flap, breath, named behave profiles, bio-drives (hunger, scent, mold, graze, leak).
- **Assets** — drop SVG, tags, H/M/L, DUP. Asset Studio: merge with chamfer + live blend preview. Lab / species editor is deferred.
- **Studio farm** — `studio/studio.py` stills, ACCUM, batch, ffmpeg video, gated Curator CLIP.

## Stack

React 19 · Vite 8 · Zustand + `useApp` · `engine/kernel/*` · `app/src/gl/*` · CSS variables · Playwright + `selfcheck`.

## Install

```bash
git clone https://github.com/NeuralIO444/Kinetic_Curator.git
cd Kinetic_Curator/app
npm install
npm run dev
```

http://localhost:5173/Kinetic_Curator/

| Command | Purpose |
|---------|---------|
| `npm run dev` | Vite |
| `npm run build` | Production |
| `npm run lint` | ESLint |
| `npm run selfcheck` | Golden hash + kernel / GL / governor |
| `npm run test:e2e` | Playwright |
| `npm run preflight` | lint → selfcheck → build → e2e |

```bash
python3 studio/studio.py render my.project.json -o out.png --res 7680x4320 --sidecar
python3 studio/studio.py render my.project.json -o trails.png --accum --steps 24
python3 studio/studio.py batch my.project.json -o editions/ --count 500 --start-seed 0 --res 2
python3 studio/studio.py video my.project.json -o out.mp4 --fps 30 --duration 4 --res 1920x1080
```

Needs `ffmpeg` for video and `cd app && npx playwright install chromium` for GPU farm paths.

## Deploy

Pages is already on **GitHub Actions** → [live site](https://neuralio444.github.io/Kinetic_Curator/). Vercel: `vercel.json` builds `app/` with `VITE_BASE=/`. Netlify: `cd app && npm ci && VITE_BASE=/ npm run build` → `app/dist`.

## Docs

- [Engine plan](docs/archive/ENGINE_PLAN.md) — spine A–G, do not redo shipped MIX/MOD
- [Embargo](docs/EMBARGO.md) · [Two planes](docs/TWO_PLANES.md) · [Tempo](docs/TEMPO_AND_CHIPS.md)
- [GL contract](docs/GL_CONTRACT.md) · [ACCUM](docs/ACCUM.md) · [Showrunner](docs/SHOWRUNNER.md)
- [Organic motion](docs/ORGANIC_MOTION.md) · [Noise](docs/NOISE_AND_LAYERS.md) · [Tracks](docs/KC1_LAYERS.md)
- [Petri dish roadmap](docs/ROADMAP_PETRI_DISH.md) · [Release roadmap](docs/ROADMAP_V1.md) · [DLC preset types](docs/DLC_PRESET_TYPES.md)
- [Manifesto](docs/MANIFESTO.md) · [Changelog](CHANGELOG.md) · [Buglist](docs/BUGLIST.md)

## Hotkeys

`Space` pause · `S` snap · `F` favorite · `E` Evolve · `N` new seed · `G` fullscreen · `Cmd+Z` undo · `?` overlay · `1–9` hits · `Enter` advance setlist

## Credits

Kinetic Curator is inspired by [HYPE](https://github.com/hype/HYPE_Processing), the creative coding framework by Joshua Davis, James Cruz, Benjamin Fox, Christopher Tino and contributors. No HYPE code is included, and this project is independent of HYPE and not endorsed by its authors. What came from where: [`docs/CREDITS.md`](docs/CREDITS.md).

## License

MIT. See `LICENSE`.
