# STAGING REPORT — #2461 slice 5: the standalone MCP server (the persona-surface bridge)

Branch `feat/2461-s5-mcp`, based on origin/main `1a30a065` (slice 4 merged). The parent issue (2461) stays open — this is slice 5, the last slice of the persona-interface program as ruled; the side quests (Tier 2 surfaces, Tier 3 verbs-as-tools, new heads) remain separate, each only when ordered. No behaviour change anywhere in the live instrument: the server is standalone tooling that nothing in the app imports.

Note: this file replaces the previous slice's staging report (#2461 slice 4), which was still tracked at the repo root on main — the same replacement the last slices made, flagged here so the reviewer sees it is deliberate.

## Survey (against this tree, current main)

- Slice 4 shipped the generation the bridge must serve: `app/src/personas/personaManifest.mjs` builds the `kc-surface-contract/1` manifest from the two registries only; `app/src/personas/personaSurface.manifest.json` is its committed bytes, drift-pinned. Q1's own words in the generator's header: the manifest file "and what the slice-5 bridge will serve both come from this one generation."
- The personas' channels, verified on this tree (same ground slice 4 surveyed): a persona reply is validated by `curator/mindContract.js validateReply` (pure, fail-closed; returns a clean copy or null, and a null never reaches the stage) with route edits inside it gated by `curator/mindConduct.js validateRouteOp`. Decisions publish on the in-app `mind:decision` bus. There is NO external endpoint into a running instrument, and Q4 forbids growing one ("the app itself grows no server and no new endpoint") — so the bridge's act path is the channel's validation machinery itself, not a wire into a live performance (see "How act works").
- The constraint web around the Queen and the registry, verified before choosing the server's home: `surfaceRegistry.selfcheck` E1 pins the registry's importers **inside `app/src`** to an exact set; the queen deniability suites (`queenChannel`, `queenLean`, `queenDeniability`) likewise walk `app/src` only. The established tooling home outside `app/src` is `app/scripts/` — where slice 4's regeneration script (`writePersonaManifest.mjs`) already imports the generator. The bridge lives there: it is invisible to the src-scanning pins by construction, and it imports the generator (never the registry directly), so E1's exact set is untouched and needs no re-pin.
- Dependencies: the repo's tooling is plain Node with no MCP SDK among `app/package.json`'s deps. The bridge adds **no dependency** — MCP over stdio is newline-delimited JSON-RPC 2.0, implemented directly (~40 lines of dispatch).

## What was built

- `app/scripts/personaMcpServer.mjs` (new) — the standalone MCP server. Run it with `node app/scripts/personaMcpServer.mjs`; it speaks newline-delimited JSON-RPC 2.0 on stdio (initialize / ping / tools/list / tools/call; notifications unanswered; unknown methods −32601, unknown tools −32602, unparseable lines −32700). At startup it builds the manifest from the registries via slice 4's generator — it never reads the committed JSON file, so the served surface and the file are one generation by construction. Server identity: `kc-persona-bridge`, version = the surface's own version (`kc-persona-surface/1`).
- `app/scripts/personaMcpServer.selfcheck.mjs` (new, 19 checks) — protocol shape, tool-surface pins (the tools' persona enums are derived from the manifest and pinned against it), read fidelity, the happy-path act matrix, the fail-closed refusal matrix, an import-reach pin, and a spawned-stdio end-to-end round trip. Added to `app/selfcheck.manifest` immediately after the personaManifest line, keeping the #2461 family together.

## The tool surface

Reads (the surface itself — Q5's "reads the surface"):

| Tool | What it serves |
| --- | --- |
| `list_personas` | Discover: the roster, tier-marked, with served flags, kinds, callsigns, read ids and verb ids per persona |
| `get_manifest` | Query: the full `kc-surface-contract/1` manifest, generated live from the registries |
| `get_persona_surface` | Query: one roster persona's full manifest entry (Discover / Query / Act / Verify / limits / heads). Unserved tiers return their documented entry (served: false, empty surface) — documentation is a lawful read |
| `get_verb` | Query: one registered verb's Act entry for a served persona — invocation kind, typed input/output schemas, failure modes |

Act (one tool):

| Tool | What it does |
| --- | --- |
| `invoke_verb` | Act: invoke one of a served persona's **reply** verbs with a candidate reply; returns the validated decision (see below) or a refusal |

Per persona, the invocable reply verbs are: **davis** — propose-asset, route-edit; **lois** — critique; **queen** — mood-reply. The standing verbs (lois: brake, judge-deal, poem-revision-request; queen: sway) are described by `get_verb` and refused by `invoke_verb`: they are rules the instrument applies, not calls anyone makes, and the manifest states their invocation as `standing` honestly rather than inventing a call shape.

## How act works — fail-closed validation

`invoke_verb {persona, verb, reply}` passes five gates, in order; any failure is a refusal (`isError` tool result carrying `{refused: true, reason, failureModes}`), never a partial decision:

1. **Served persona** — the persona must be on the roster and served. Tier 2/3 personas (governor, taste, reas, curator, kinetic) are refused: documented is not served (Q2/Q3).
2. **Registered verb** — the verb must be registered for that persona in the manifest. A persona holds only its own verbs.
3. **Invocable kind** — the verb's manifest invocation must be `reply`; `standing` verbs are refused as rules, not calls.
4. **The manifest's Act schema** — the candidate reply is checked against the verb's typed input schema from the manifest (a JSON-Schema subset checker: type / properties / required / enum / bounds / lengths / oneOf / items; an unknown type name fails closed). This gate catches e.g. a critique delta above the 0.25 cap, a mood outside the enum, a lean above 1, an empty assetId, a non-canonical bare-string face state.
5. **The persona's own channel validation** — the reply then runs through `curator/mindContract.js validateReply`, the exact fail-closed gate every persona reply passes in the instrument (route edits inside it are gated by `validateRouteOp`). This gate catches what the descriptive schema cannot: a LOIS reply with no critique key, a route input that doesn't exist, a depth outside the target's own range, a retarget onto itself.

On success the tool returns `{persona, verb, decision, invented}` where `decision` is **exactly** the clean object `validateReply` returns (the selfcheck pins byte-equality of outcome against the validator for every reply verb, including the null-proposal, spectrum-op, null-critique and lean cases) and `invented` is the channel's own `isInvented` flag, so an invented face state is never passed off as canonical.

What act does NOT do: deliver into a live performance. The validated decision is the object the persona's channel would carry; publication (`mind:decision`) and the Verify readbacks the manifest states remain the instrument's own, inside the app. Q4 forbids the app growing an endpoint for the bridge to deliver through, and the bridge invents none — no files written, no bus reached into, no Tauri command added. This is stated plainly so nobody reads the bridge as a remote control for a running show: it is the surface's contract, speakable and enforceable from outside the app, with the personas' own validation as the only authority it exercises.

## Deliberately NOT built

- **No live-state reads.** The manifest's Query section describes what the *personas* read inside the instrument (room-context, show-block, grudges…); those need a running instrument's state. The bridge serves the surface (the contract), not the stage, and fabricates no stage state.
- **No Tier 2/3 serving** (Q3 side quests, only when ordered) and **no head wiring** (Q6: heads are served as registered data inside each persona's entry, nothing more).
- **No new endpoint, server, or channel in the app** (Q4); no change to any existing file in `app/src`; no new dependency.
- **Protocol subset:** the bridge implements the MCP tools surface (initialize / ping / tools/list / tools/call over stdio). Resources and prompts are not part of the rulings and are not served; unknown methods get a protocol error, fail-closed.

## Verification

- New suite `personaMcpServer.selfcheck`: **19 checks passed** (protocol, tool pins, read fidelity, 8 happy-path acts pinned against `validateReply`, the refusal matrix across all five gates, import reach, spawned-stdio end-to-end).
- Neighbouring suites re-run: personaManifest **11**, surfaceRegistry **13**, queenChannel **13**, queenLean **30**, queenDeniability **15**, runSelfcheck **OK** — all pass, no re-pins needed anywhere (the bridge is outside every src-scanning pin by construction).
- `npm run lint`: **0 errors** (11 warnings, all pre-existing, none in the touched files).
- `npm run format:check`: **clean**.
- Full selfcheck sweep (continue-on-error manifest loop, 886 suites incl. the new one): **881 pass, 5 fail**. None of the five is this slice's — the branch changes no file under `app/src` at all:
  - `swarmWasm`, `rollSafety`, `accum` — the known sandbox trio, A/B-proven repeatedly on clean main; `accum` re-proven for this slice against a fresh detached checkout of origin/main `1a30a065`, where it fails identically (SIGABRT, node exit 134, same native stack).
  - `pausedStillCoalesce` — failed inside the sweep on a frame-throughput assertion (111 rAF in 8000 ms, minimum 120) while a second Chromium workload (the accum A/B) shared this 1.5-CPU sandbox; **passes standalone on the idle machine** (ok, 7 groups). A starvation artifact of the parallel run, not a code failure — its sibling `pausedRecallPresent` passed inside the same sweep.
  - `bgWhiteScene` — the sweep's SwiftShader crawl slowed this presented-frame suite to a standstill (~15 min without a new verdict, GPU process spinning); the builder killed it so the remaining ~500 suites could run, and the loop recorded the kill as a failure. **Passes standalone** (ok, 11 groups, 165 s). Sandbox rendering speed, not a defect.
  - The new suite passed inside the sweep as well as standalone. (The sweep shell was OOM-killed by the VM at teardown after printing its final tally — the same artifact slice 4's sweep recorded; the per-suite log and tally survived.)
- A manual stdio smoke from a foreign cwd returned a correct initialize + a validated Queen mood-reply decision.

## Honest gaps

- The Act-schema checker implements the JSON-Schema subset the manifest's Act schemas actually use; it is pinned by exercising every reply verb and the refusal matrix, not by a general JSON-Schema conformance claim. A future manifest schema using new keywords would need the checker extended — unknown *type names* fail closed, but unknown *keywords* are ignored (matching how the channel treats unknown reply keys: the validator, gate 5, remains the authority).
- `initialize` echoes the client's requested protocol version (or defaults to 2025-03-26); the bridge speaks the tools subset identically across those versions.
