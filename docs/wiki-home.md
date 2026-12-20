# Kinetic Curator Wiki (repo mirror)

GitHub Wiki can mirror these pages if enabled. Canonical docs live under `/docs`.

## Pages

| Page | Path |
|------|------|
| Home / overview | [README](../README.md) |
| Architecture | [architecture.md](architecture.md) |
| Changelog | [CHANGELOG](../CHANGELOG.md) |
| Known limits / bugs | [BUGLIST.md](BUGLIST.md) |
| Task board | [task.md](task.md) |
| Manifesto | [manifesto.md](manifesto.md) |
| MegaMind (local model link) | [MEGAMIND.md](MEGAMIND.md) |
| Next-gen map + live queue status | [NEXT_ISSUES](../NEXT_ISSUES.md) |

## MegaMind — a model of your own

MegaMind is complete (S1–S3, embeddings, recaps; #1525 closed): point KC-1 at your own local Ollama (DEV → MEGAMIND) and KC-1 measures what you connected — cadence tier, badges, context — then runs the personas over it: LOIS judges renders and pre-judges offspring, the embeddings slot adds semantic search, and replay recaps retell a take from its own log. Unplugged, the trio falls back silently to Apple Intelligence where present, else to rules. The Persona Kernel now carries the band on kc-persona/1 records, and MegaMind retrieval feeds the Persona Archive. Full page: [MEGAMIND.md](MEGAMIND.md). KC-1 supports ONE configuration; everything outside it is *may work, unsupported*:

```
MegaMind — the House configuration (the one supported setup)
Model: qwen3-vl:8b-instruct, served by Ollama on your own machine (lighter machines: qwen3-vl:4b-instruct)
Endpoint: http://127.0.0.1:11434
Persona calls: think off · temperature 0 for verdicts · num_predict capped at 150
Context: num_ctx pinned at 16,384 at connect and never varied · keep_alive "30m", the model preloaded at connect
Ollama must trust this origin: restart it with OLLAMA_ORIGINS set to the exact origin KC-1 is served from
Everything else you connect may work, but it is unsupported — Ollama cloud models included: they are badged cloud and never recommended.
```

## Quick start

```bash
cd app && npm install && npm run dev
```

## Current highlights

- WebGL2 finals engine: GPU FX library (10 effects), GPU accumulation + bloom, 4K/8K stills via GPU readback, pixel-parity harness in `npm run selfcheck`
- **Never pause** — the perf trip is abolished: the Governor sheds and the directors restage lighter, the show keeps moving; shed states are reported, never silent
- **CULTURE** — the dish ecology is live: fluid, culture and swarm kernels, Life as invisible ground, citizens that feed, starve, breed and decay
- **Persona Kernel + Adapters** — kc-persona/1 records, callsigns on every performed surface, and heads that learn from Matt's keeps behind an earn-in gate (the CULTURE dieOff head has earned in)
- Motion Core complete: one motion API for kinemes, creatures, beasts and figures
- **Casting complete** — heroes, a lead and room on the stage; CAST deals the moment it turns on
- **One list per kind** — shared FX / pattern / creature / beast / math lists; TASTE v5 reads 43 content features; Canon holds 42 records
- **Diagnostic tools** — the gl-inspector bench replays a pinned scene against per-machine baselines; shader helpers explain compile errors; TEST DRIVE previews WetLab creatures on the beat
- **teamLab under way** — the motion law binds (TL1.1–TL1.4) and bloom has landed (TL2.1–TL2.3): a chroma-gated glow FX, its KINETIC loot law, and three light-on-dark palettes; OV1 overprint is a Look field
- Shipped presets: KILN COLUMNS, VORTEX RWB
- Render quality pillars: one kernel, one seed; finals off-store; sidecar honesty
- Organism contacts (bounce / swap / breed), moth-body ladders, overlay QA
- Landed since the last sync: the teamLab motion law + bloom, OV1 overprint, the #2709 deal wiring + BEATS leans, the ranker bound at LOIS's cut, FM1's families, and the #2781 capture rig

## Since 0.9.0 (2026-10-01)

Pipeline SETUP/STAGE with an authored canvas, assignable audio routes, the Director panel, the CHIAROSCURO sun, kinemes, per-node uniqueness. Since the 2026-11-11 sync: CULTURE, the Persona Kernel, never-pause, Motion Core complete, the WetLab ladder + Constructs, scene recipes, projects as folders, and the Full WebGL kernels built behind flags. Since the 2026-12-01 sync: Casting complete, one list per kind (TASTE v5, Canon at 42 records), TEST DRIVE, the CULTURE remainders, the contract migration complete, the persona interface, and the diagnostic tools. Since the 2026-12-11 sync: the teamLab motion law and bloom, OV1 overprint, the #2709 deal wiring, and the capture rig. See [CHANGELOG](../CHANGELOG.md).

## Earlier (0.8.0)

- Project JSON + RENDER FINAL / BATCH / ACCUM
- Setlist morph, weight mix, gloss LOD
- CI: `npm run selfcheck` + Playwright smoke

*Version: 0.9.0 · synced 2026-12-16*
