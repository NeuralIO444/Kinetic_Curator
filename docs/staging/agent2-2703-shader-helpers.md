# Staging — #2703 slice 3: shader helpers (explained errors, live reload, static warnings)

Branch `agent2/2703-shader-helpers`, off main `980a518`. Refs #2703 (the epic stays open).
Zero `app/` files in the diff. Everything lives in `tools/gl-inspector/` and is dev-only.

## What it does

```ts
const inspector = createInspector(gl, { liveReload: true }); // liveReload defaults to false
inspector.shaderErrors();   // { kind, shader, line, lineText, message, rawLog, related }
inspector.shaderWarnings(); // { rule, shader, line, lineText, message }
inspector.reloadShader('cube.fs', edited); // { ok, relinked, reason, error, notes }
```

1. **Explained compile and link errors** (on by default). A failed compile becomes:

   ```
   Fragment shader "cube.fs" failed to compile — line 7: 'vUvv' : undeclared identifier
     7 | void main() { o = texture(uTex, vUvv); }
   ```

   It also gets a knock-on summary, and for a syntax error a pointer to the line before (a missing `;` is reported on the next line). The driver's raw log is attached unchanged.
   - Link logs rarely carry line numbers. So the explainer finds every interface name the log mentions in the attached shaders and names those declarations, by shader and line. A link that fails because a shader didn't compile names that shader as the cause.
   - Shaders are named by `#define SHADER_NAME` or `// @name`, or with `nameShader()`. Otherwise they're `"fragment shader #3"`.
   - Each failure goes to `console.error` with the raw log, to `shaderErrors()`, to `onError`, and to an overlay line.
   - The host's own status queries answer as before, and nothing is thrown.
   - `checks: 'eager'` (the default) asks for the status right after each compile/link. That's a sync point, which defeats parallel shader compile; fine for dev, and labeled. `'passive'` asks nothing and explains a failure only when the host asks and gets false.
2. **Optional live reload** (`liveReload: true`; off by default). It's all-or-nothing:
   - The edit is compiled and linked in **scratch** objects first. Only if both succeed is the live shader re-sourced and every program holding it re-linked.
   - A broken edit returns its explained error, and the running program keeps drawing.
   - Re-linking **invalidates every uniform location and zeroes every uniform**. I measured that in Chromium/ANGLE: the stale location reports "INVALID_OPERATION: location has been invalidated".
   - So after a *reload* relink, the layer forwards the host's cached locations to fresh ones and replays each uniform's last value.
   - A host's *own* relink is not masked: its stale locations fail as they would without the inspector.
   - An attribute location that moves under a cached value is reported in `notes`.
3. **Static warnings.** Each rule has a selfcheck case where it fires on a shader with the problem and one where it stays silent:
   - `highp-unneeded`: a fragment shader with `precision highp float` and none of gl_FragCoord, texel addressing, or a literal ≥ 2048.
   - `sample-in-loop`: a sample inside a loop, with the per-pixel count when the bounds are constants. Nested loops multiply.
   - `sample-in-branch`: an implicit-derivative sample under a per-pixel condition. `textureLod`/`Grad`/`texelFetch`, uniform-only conditions and constant-bound loop counters are exempt.
   - `unused-uniform`: declared and never used, so the compiler strips it and its location is null.

**Built on slice 2, not beside it.** The capture kept its own copy of shader sources and program membership. That bookkeeping moved into one registry (`shaderTools.ts`), and the capture now reads from it. A draw snapshot, an error and a warning name the same shader by the same id. The capture's 30 checks pass unchanged.

## Verified

- **Package selfcheck**: `npm run selfcheck` → capture 30 ok + shaders **73 ok** (new `selfcheck/shaders.selfcheck.mjs`). The fake context copies the real ANGLE log strings and the real relink behavior. It covers:
  - a broken shader → the named error, the right line, the raw log;
  - a missing-`;` pointer;
  - a link mismatch naming both declarations;
  - a compile failure as the link's cause;
  - passive and off modes;
  - ANGLE, Mesa and generic log formats;
  - reload off → refused with the setters unwrapped;
  - reload → the source swapped, the program re-linked, the value replayed, the stale location forwarded, the capture seeing the new source;
  - a broken or unlinkable edit → refused with nothing changed;
  - the host's own relink not masked;
  - a moved attribute named;
  - every warning firing and staying silent, with lines.
- **Real GL** (`npm run demo:smoke`: the demo page headless on Chromium + SwiftShader): **15 ok**. Real driver logs, a real relink, real pixels:
  - Break it → line 7 explained, raw log attached, the cube still renders.
  - Tint it red → reloaded and re-linked, the cube turns red **and keeps spinning on its cached `uMvp` location**.
  - No INVALID_OPERATION in any console message. Chrome reports that as a *warning*, so the check reads all messages; the first draft only read errors and would have passed regardless.
  - The blur edit → `sample-in-loop` at line 10, "9 samples per pixel".
- **Negative control**: with location forwarding disabled, the smoke fails ("0 pixels moved": the cube freezes). Restored, it passes.
- **Production fence**: a Vite production bundle of an entry that imports only `createNoopInspector` is 4.6 KB and contains none of `ShaderTools`, `lintShader`, `explainCompileFailure`, `freshLocation` or `installReloadTracking`. The no-op's `reloadShader` refuses. With `liveReload` off (the default), the uniform setters aren't wrapped (checked in the selfcheck).
- `npm run typecheck` and `npm run build` (tsc, strict) are clean, and `demo:build` is green.
- **Formatting**: new files are Prettier-clean under the app's config. See the caveat below.

## Could NOT verify / for Ember and Matt

- **Lint / format:check**: the package has no lint or format scripts. Its existing slice 1–2 files were never Prettier-formatted (only `types.ts` was clean at HEAD), and the app's ESLint config doesn't cover `tools/`. I ran strict `tsc` as the lint gate and formatted only the files this slice creates. I didn't restyle slices 1–2, to keep this diff to its own work. If you want package lint/format scripts, that's its own small job.
- Real-GL proof is Chromium/ANGLE (SwiftShader) only. The Mesa log format is covered by a parser case from its documented shape, not a live Firefox run, and there's no Safari/Metal run.
- `KHR_parallel_shader_compile`: eager checks defeat it (documented). There's no measurement of the cost on KC's startup, because KC doesn't use the package yet.
- Uniform-block bindings are replayed by block *index*. An edit that reorders blocks could mis-bind them. That's untested, since the demo has no UBOs.
- **Choices for Matt**: the four rules and their thresholds (2048 for highp, constant-bound counters exempt in branches); eager as the default check mode; error logging on and warning logging off by default.
- **Merge note**: Job 1's branch also edits `package.json`'s `selfcheck` script and the README. Whichever lands second takes a one-line merge on each.
