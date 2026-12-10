// shaderTools.ts — shader helpers (slice 3 of the suite): plain-language
// compile/link errors, static warnings, and optional live reload.
//
// THE REGISTRY is the one place the suite keeps shader sources and which
// program holds which shader. Slice 2's frame capture used to keep its own
// copy; it now reads this one (capture.ts), so a draw snapshot, an error
// and a warning all name the same shader by the same id and source.
//
// Design rules, the suite's own:
//   - RESTORABLE: instance-level patches, dispose() puts every original back.
//   - THE HOST'S BEHAVIOUR NEVER CHANGES: a failed compile/link is reported,
//     never thrown, and the host's own status queries answer as before.
//   - CHECKS COST WHAT THEY SAY: 'eager' (default) asks COMPILE_STATUS /
//     LINK_STATUS right after each compile / link — a sync point, which
//     defeats KHR_parallel_shader_compile; dev-only and labeled. 'passive'
//     asks nothing: it explains a failure when the HOST asks for the status
//     and gets false. 'off' explains nothing (the registry still records).
//   - LIVE RELOAD IS OFF BY DEFAULT (liveReload: true turns it on). Off, the
//     uniform setters are not even wrapped. On, a reload is all-or-nothing:
//     the new source is compiled and linked in SCRATCH objects first, and
//     the live shader/program are only touched once both succeed — a broken
//     edit reports its error and the running program keeps drawing.
//
// Why reload has to touch uniforms (measured, Chromium/ANGLE, WebGL1 + 2):
// re-linking a program invalidates every uniform location minted before the
// link (using one raises INVALID_OPERATION) and resets every uniform to 0.
// A host that caches its locations — nearly all do — would go dark after a
// reload. So with liveReload on, the layer (a) remembers which (program,
// name) each location was minted for and, after a RELOAD relink only,
// forwards a stale location to the fresh one; (b) remembers the last value
// set per uniform and replays it into the relinked program. A host's OWN
// relink is left alone: its stale locations fail exactly as they would
// without the inspector (the inspector must not mask a host bug).

import { explainCompileFailure, explainLinkFailure } from './shaderDiagnostics.js';
import { lintShader } from './shaderLint.js';
import { nameFromSource } from './shaderSource.js';
import type { ResourceTracker } from './resources.js';
import type { GL, ReloadResult, ShaderError, ShaderKind, ShaderWarning } from './types.js';

export interface ShaderToolsOptions {
  /** 'eager' (default) | 'passive' | 'off' — see the header. */
  checks?: 'eager' | 'passive' | 'off';
  /** Compute static warnings at compile time. Default true. */
  lint?: boolean;
  /** console.error each explained failure. Default true. */
  logErrors?: boolean;
  /** console.warn each shader's warnings once per source. Default false. */
  logWarnings?: boolean;
  /** Called with every explained failure. */
  onError?: (e: ShaderError) => void;
  /** Allow reloadShader(). Default false. */
  liveReload?: boolean;
  /** Most recent explained failures kept. Default 50. */
  maxErrors?: number;
}

interface ShaderRec {
  id: number;
  type: number;
  source: string;
  version: number;
  /** Set by nameShader(); else the source's own name; else "<kind> shader #id". */
  explicitName: string | null;
  compiled: boolean | null;
  deleted: boolean;
  /** compile failure already reported for this version */
  reportedVersion: number;
  lint: { key: string; warnings: ShaderWarning[] } | null;
  loggedLintVersion: number;
}

interface ProgramRec {
  id: number;
  shaders: WebGLShader[];
  explicitName: string | null;
  linked: boolean | null;
  /** Bumped by every link (host's or a reload's). */
  gen: number;
  /** gen right after the host's own last link. */
  hostGen: number;
  reportedGen: number;
  attribBindings: [number, string][];
  tfVaryings: [string[], number] | null;
  // live reload bookkeeping
  uniformValues: Map<string, { fn: string; args: unknown[] }>;
  blockBindings: Map<number, number>;
  attribLocations: Map<string, number>;
  freshLocations: { gen: number; map: Map<string, WebGLUniformLocation | null> };
}

const UNIFORM_SETTERS: string[] = [];
for (const n of [1, 2, 3, 4]) {
  for (const suffix of ['f', 'i', 'ui']) UNIFORM_SETTERS.push(`uniform${n}${suffix}`, `uniform${n}${suffix}v`);
  UNIFORM_SETTERS.push(`uniformMatrix${n}fv`);
}
UNIFORM_SETTERS.push(
  'uniformMatrix3x2fv',
  'uniformMatrix4x2fv',
  'uniformMatrix2x3fv',
  'uniformMatrix4x3fv',
  'uniformMatrix2x4fv',
  'uniformMatrix3x4fv',
);

const copyArg = (a: unknown) =>
  ArrayBuffer.isView(a) ? (a as unknown as { slice(): unknown }).slice() : Array.isArray(a) ? [...a] : a;

export class ShaderTools {
  private originals = new Map<string, Function>();
  /** The un-wrapped context methods this layer calls for itself. */
  private o: Record<string, Function> = {};
  private shaders = new Map<WebGLShader, ShaderRec>();
  private programs = new Map<WebGLProgram, ProgramRec>();
  private nextId = 1;
  private errorList: ShaderError[] = [];
  private currentProgram: WebGLProgram | null = null;
  private locMeta = new WeakMap<object, { program: WebGLProgram; name: string; gen: number }>();
  private opts: Required<Omit<ShaderToolsOptions, 'onError'>> & { onError?: (e: ShaderError) => void };

  constructor(
    private gl: GL,
    private tracker: ResourceTracker | null,
    opts: ShaderToolsOptions = {},
  ) {
    this.opts = {
      checks: opts.checks ?? 'eager',
      lint: opts.lint !== false,
      logErrors: opts.logErrors !== false,
      logWarnings: opts.logWarnings === true,
      liveReload: opts.liveReload === true,
      maxErrors: opts.maxErrors ?? 50,
      onError: opts.onError,
    };
    for (const name of [
      'getShaderParameter',
      'getShaderInfoLog',
      'getProgramParameter',
      'getProgramInfoLog',
      'getUniformLocation',
      'getAttribLocation',
      'createShader',
      'createProgram',
      'shaderSource',
      'compileShader',
      'attachShader',
      'linkProgram',
      'deleteShader',
      'deleteProgram',
      'useProgram',
      'bindAttribLocation',
      'transformFeedbackVaryings',
      'uniformBlockBinding',
      ...UNIFORM_SETTERS,
    ]) {
      const f = (gl as any)[name];
      if (typeof f === 'function') this.o[name] = f.bind(gl);
    }
    this.install();
  }

  // ---- registry reads (the capture uses these) -------------------------

  idOfShader(sh: WebGLShader): number | null {
    return this.shaders.get(sh)?.id ?? null;
  }
  kindOf(sh: WebGLShader): ShaderKind {
    const t = this.shaders.get(sh)?.type;
    return t === this.gl.VERTEX_SHADER ? 'vertex' : t === this.gl.FRAGMENT_SHADER ? 'fragment' : 'other';
  }
  sourceOf(sh: WebGLShader): string {
    return this.shaders.get(sh)?.source ?? '';
  }
  shadersOf(prog: WebGLProgram): WebGLShader[] {
    return [...(this.programs.get(prog)?.shaders ?? [])];
  }
  shaderName(sh: WebGLShader): string {
    const r = this.shaders.get(sh);
    if (!r) return 'unknown shader';
    return r.explicitName ?? nameFromSource(r.source) ?? `${this.kindOf(sh)} shader #${r.id}`;
  }
  programName(prog: WebGLProgram): string {
    const r = this.programs.get(prog);
    if (!r) return 'unknown program';
    if (r.explicitName) return r.explicitName;
    const named = r.shaders
      .map((s) => this.shaders.get(s))
      .filter((s) => s && (s.explicitName || nameFromSource(s.source)));
    const id = this.tracker?.idOf(prog) ?? r.id;
    return named.length && named.length === r.shaders.length
      ? `program #${id} (${r.shaders.map((s) => this.shaderName(s)).join(' + ')})`
      : `program #${id}`;
  }

  // ---- public ------------------------------------------------------------

  nameShader(sh: WebGLShader, name: string): void {
    const r = this.shaders.get(sh);
    if (r) {
      r.explicitName = name;
      r.lint = null;
    }
  }
  nameProgram(prog: WebGLProgram, name: string): void {
    const r = this.programs.get(prog);
    if (r) r.explicitName = name;
  }
  errors(): ShaderError[] {
    return [...this.errorList];
  }
  clearErrors(): void {
    this.errorList = [];
  }
  /** Warnings for every live shader (deleted shaders still attached to a
   *  program count — GL keeps them alive). */
  warnings(): ShaderWarning[] {
    const attached = new Set<WebGLShader>();
    for (const p of this.programs.values()) for (const s of p.shaders) attached.add(s);
    const out: ShaderWarning[] = [];
    for (const [sh, r] of this.shaders) if (!r.deleted || attached.has(sh)) out.push(...this.lintOf(sh));
    return out;
  }
  listShaders(): { id: number; name: string; kind: ShaderKind; source: string; programs: string[] }[] {
    const out = [];
    for (const [sh, r] of this.shaders) {
      const programs = [...this.programs.entries()]
        .filter(([, p]) => p.shaders.includes(sh))
        .map(([p]) => this.programName(p));
      if (r.deleted && !programs.length) continue;
      out.push({ id: r.id, name: this.shaderName(sh), kind: this.kindOf(sh), source: r.source, programs });
    }
    return out;
  }

  /** Find a shader by object, registry id, or display name. */
  findShader(target: WebGLShader | number | string): WebGLShader | null {
    if (typeof target === 'number') {
      for (const [sh, r] of this.shaders) if (r.id === target) return sh;
      return null;
    }
    if (typeof target === 'string') {
      for (const sh of this.shaders.keys()) if (this.shaderName(sh) === target) return sh;
      return null;
    }
    return this.shaders.has(target) ? target : null;
  }

  // ---- live reload ---------------------------------------------------------

  reloadShader(target: WebGLShader | number | string, source: string): ReloadResult {
    const fail = (reason: string, error: ShaderError | null = null, shader: string | null = null): ReloadResult => ({
      ok: false,
      shader,
      relinked: [],
      reason,
      error,
      notes: [],
    });
    if (!this.opts.liveReload)
      return fail('live reload is off — createInspector(gl, { liveReload: true }) turns it on (dev only)');
    const sh = this.findShader(target);
    if (!sh) return fail(`no shader matches ${JSON.stringify(typeof target === 'object' ? 'that object' : target)}`);
    const rec = this.shaders.get(sh) as ShaderRec;
    const name = this.shaderName(sh);
    const kind = this.kindOf(sh);
    const gl = this.gl;
    const o = this.o;

    // 1. Trial compile in a scratch shader.
    const scratch = o.createShader(rec.type) as WebGLShader;
    o.shaderSource(scratch, source);
    o.compileShader(scratch);
    if (!o.getShaderParameter(scratch, gl.COMPILE_STATUS)) {
      const err = explainCompileFailure({ name, kind, source, log: String(o.getShaderInfoLog(scratch) ?? '') });
      o.deleteShader(scratch);
      this.report(err);
      return fail('the new source does not compile — the running shader is unchanged', err, name);
    }
    // 2. Trial link of every program holding the shader.
    const progs = [...this.programs.entries()].filter(([, p]) => p.shaders.includes(sh));
    for (const [prog, p] of progs) {
      const trial = o.createProgram() as WebGLProgram;
      for (const s of p.shaders) o.attachShader(trial, s === sh ? scratch : s);
      for (const [idx, attr] of p.attribBindings) o.bindAttribLocation(trial, idx, attr);
      if (p.tfVaryings && o.transformFeedbackVaryings)
        o.transformFeedbackVaryings(trial, p.tfVaryings[0], p.tfVaryings[1]);
      o.linkProgram(trial);
      const linked = o.getProgramParameter(trial, gl.LINK_STATUS);
      const log = linked ? '' : String(o.getProgramInfoLog(trial) ?? '');
      o.deleteProgram(trial);
      if (!linked) {
        o.deleteShader(scratch);
        const err = explainLinkFailure({
          program: this.programName(prog),
          shaders: p.shaders.map((s) => ({
            name: this.shaderName(s),
            kind: this.kindOf(s),
            source: s === sh ? source : this.sourceOf(s),
            compiled: true,
          })),
          log,
        });
        this.report(err);
        return fail(
          `the new source compiles but ${this.programName(prog)} does not link with it — nothing changed`,
          err,
          name,
        );
      }
    }
    o.deleteShader(scratch);

    // 3. Apply for real: same shader object, new source, re-link, restore uniforms.
    o.shaderSource(sh, source);
    o.compileShader(sh);
    rec.source = source;
    rec.version++;
    rec.compiled = !!o.getShaderParameter(sh, gl.COMPILE_STATUS);
    rec.lint = null;
    const relinked: string[] = [];
    const notes: string[] = [];
    for (const [prog, p] of progs) {
      o.linkProgram(prog);
      p.gen++; // a reload link: hostGen stays, so older locations forward
      p.linked = !!o.getProgramParameter(prog, gl.LINK_STATUS);
      relinked.push(this.programName(prog));
      if (!p.linked) {
        notes.push(
          `${this.programName(prog)} failed to re-link after the trial passed: ${String(o.getProgramInfoLog(prog) ?? '')}`,
        );
        continue;
      }
      o.useProgram(prog);
      for (const [uname, v] of p.uniformValues) {
        const loc = this.freshLocation(prog, p, uname);
        if (loc) o[v.fn](loc, ...v.args);
        else
          notes.push(
            `uniform ${uname} is gone from ${this.programName(prog)} after the edit (its value was not restored)`,
          );
      }
      if (o.uniformBlockBinding)
        for (const [idx, binding] of p.blockBindings) o.uniformBlockBinding(prog, idx, binding);
      for (const [aname, before] of p.attribLocations) {
        const now = o.getAttribLocation(prog, aname) as number;
        if (now !== before) {
          notes.push(
            `attribute ${aname} moved from location ${before} to ${now} in ${this.programName(prog)} — a cached location is now wrong; pin it with layout(location=…) or bindAttribLocation`,
          );
        }
      }
    }
    o.useProgram(this.currentProgram);
    if (this.opts.logWarnings) this.logLint(sh);
    return { ok: true, shader: name, relinked, reason: null, error: null, notes };
  }

  dispose(): void {
    for (const [name, orig] of this.originals) (this.gl as any)[name] = orig;
    this.originals.clear();
  }

  // ---- installation ----------------------------------------------------------

  private patch(name: string, wrap: (orig: Function) => Function): void {
    const orig = (this.gl as any)[name];
    if (typeof orig !== 'function' || this.originals.has(name)) return;
    this.originals.set(name, orig);
    (this.gl as any)[name] = wrap(orig.bind(this.gl));
  }

  private install(): void {
    const gl = this.gl;
    this.patch('createShader', (f) => (type: number) => {
      const sh = f(type);
      if (sh) {
        this.shaders.set(sh, {
          id: this.nextId++,
          type,
          source: '',
          version: 0,
          explicitName: null,
          compiled: null,
          deleted: false,
          reportedVersion: -1,
          lint: null,
          loggedLintVersion: -1,
        });
      }
      return sh;
    });
    this.patch('shaderSource', (f) => (sh: WebGLShader, src: string) => {
      f(sh, src);
      const r = this.shaders.get(sh);
      if (r) {
        r.source = String(src ?? '');
        r.version++;
        r.compiled = null;
        r.lint = null;
      }
    });
    this.patch('compileShader', (f) => (sh: WebGLShader) => {
      f(sh);
      const r = this.shaders.get(sh);
      if (!r) return;
      if (this.opts.checks === 'eager' && this.o.getShaderParameter)
        this.checkCompile(sh, !!this.o.getShaderParameter(sh, gl.COMPILE_STATUS));
      if (this.opts.logWarnings) this.logLint(sh);
    });
    this.patch('deleteShader', (f) => (sh: WebGLShader) => {
      f(sh);
      const r = this.shaders.get(sh);
      if (r) r.deleted = true;
    });
    this.patch('createProgram', (f) => () => {
      const p = f();
      if (p) {
        this.programs.set(p, {
          id: this.nextId++,
          shaders: [],
          explicitName: null,
          linked: null,
          gen: 0,
          hostGen: 0,
          reportedGen: -1,
          attribBindings: [],
          tfVaryings: null,
          uniformValues: new Map(),
          blockBindings: new Map(),
          attribLocations: new Map(),
          freshLocations: { gen: -1, map: new Map() },
        });
      }
      return p;
    });
    this.patch('attachShader', (f) => (p: WebGLProgram, sh: WebGLShader) => {
      f(p, sh);
      const r = this.programs.get(p);
      if (r && !r.shaders.includes(sh)) r.shaders.push(sh);
    });
    this.patch('detachShader', (f) => (p: WebGLProgram, sh: WebGLShader) => {
      f(p, sh);
      const r = this.programs.get(p);
      if (r) r.shaders = r.shaders.filter((s) => s !== sh);
    });
    this.patch('deleteProgram', (f) => (p: WebGLProgram) => {
      f(p);
      this.programs.delete(p);
    });
    this.patch('bindAttribLocation', (f) => (p: WebGLProgram, idx: number, name: string) => {
      f(p, idx, name);
      const r = this.programs.get(p);
      if (r) r.attribBindings = [...r.attribBindings.filter(([, n]) => n !== name), [idx, name]];
    });
    this.patch('transformFeedbackVaryings', (f) => (p: WebGLProgram, names: string[], mode: number) => {
      f(p, names, mode);
      const r = this.programs.get(p);
      if (r) r.tfVaryings = [[...names], mode];
    });
    this.patch('linkProgram', (f) => (p: WebGLProgram) => {
      f(p);
      const r = this.programs.get(p);
      if (!r) return;
      r.gen++;
      r.hostGen = r.gen; // the host's own link: its older locations are its own business
      r.linked = null;
      r.uniformValues.clear();
      r.blockBindings.clear();
      r.attribLocations.clear();
      if (this.opts.checks === 'eager' && this.o.getProgramParameter)
        this.checkLink(p, !!this.o.getProgramParameter(p, gl.LINK_STATUS));
    });
    this.patch('useProgram', (f) => (p: WebGLProgram | null) => {
      f(p);
      this.currentProgram = p ?? null;
    });
    if (this.opts.checks === 'passive') {
      this.patch('getShaderParameter', (f) => (sh: WebGLShader, pname: number) => {
        const v = f(sh, pname);
        if (pname === gl.COMPILE_STATUS) this.checkCompile(sh, !!v);
        return v;
      });
      this.patch('getProgramParameter', (f) => (p: WebGLProgram, pname: number) => {
        const v = f(p, pname);
        if (pname === gl.LINK_STATUS) this.checkLink(p, !!v);
        return v;
      });
    }
    if (this.opts.liveReload) this.installReloadTracking();
  }

  /** liveReload only: location provenance, last uniform values, block bindings,
   *  attribute locations the host read. */
  private installReloadTracking(): void {
    this.patch('getUniformLocation', (f) => (p: WebGLProgram, name: string) => {
      const loc = f(p, name);
      const r = this.programs.get(p);
      if (loc && r) this.locMeta.set(loc, { program: p, name: String(name), gen: r.gen });
      return loc;
    });
    this.patch('getAttribLocation', (f) => (p: WebGLProgram, name: string) => {
      const v = f(p, name);
      const r = this.programs.get(p);
      if (r && typeof v === 'number' && v >= 0) r.attribLocations.set(String(name), v);
      return v;
    });
    this.patch('uniformBlockBinding', (f) => (p: WebGLProgram, idx: number, binding: number) => {
      f(p, idx, binding);
      this.programs.get(p)?.blockBindings.set(idx, binding);
    });
    for (const fn of UNIFORM_SETTERS) {
      this.patch(fn, (f) => (loc: WebGLUniformLocation | null, ...args: unknown[]) => {
        const meta = loc ? this.locMeta.get(loc) : undefined;
        const r = meta ? this.programs.get(meta.program) : undefined;
        if (!meta || !r) return f(loc, ...args);
        r.uniformValues.set(meta.name, { fn, args: args.map(copyArg) });
        // Forward only across RELOAD links (minted at or after the host's last link).
        if (meta.gen !== r.gen && meta.gen >= r.hostGen)
          return f(this.freshLocation(meta.program, r, meta.name), ...args);
        return f(loc, ...args);
      });
    }
  }

  private freshLocation(prog: WebGLProgram, r: ProgramRec, name: string): WebGLUniformLocation | null {
    if (r.freshLocations.gen !== r.gen) r.freshLocations = { gen: r.gen, map: new Map() };
    if (!r.freshLocations.map.has(name)) r.freshLocations.map.set(name, this.o.getUniformLocation(prog, name) ?? null);
    return r.freshLocations.map.get(name) ?? null;
  }

  // ---- checks ------------------------------------------------------------------

  private checkCompile(sh: WebGLShader, ok: boolean): void {
    const r = this.shaders.get(sh);
    if (!r) return;
    r.compiled = ok;
    if (ok || r.reportedVersion === r.version || this.opts.checks === 'off') return;
    r.reportedVersion = r.version;
    this.report(
      explainCompileFailure({
        name: this.shaderName(sh),
        kind: this.kindOf(sh),
        source: r.source,
        log: String(this.o.getShaderInfoLog(sh) ?? ''),
      }),
    );
  }

  private checkLink(p: WebGLProgram, ok: boolean): void {
    const r = this.programs.get(p);
    if (!r) return;
    r.linked = ok;
    if (ok || r.reportedGen === r.gen || this.opts.checks === 'off') return;
    r.reportedGen = r.gen;
    this.report(
      explainLinkFailure({
        program: this.programName(p),
        shaders: r.shaders.map((s) => ({
          name: this.shaderName(s),
          kind: this.kindOf(s),
          source: this.sourceOf(s),
          compiled: this.shaders.get(s)?.compiled ?? null,
        })),
        log: String(this.o.getProgramInfoLog(p) ?? ''),
      }),
    );
  }

  private report(e: ShaderError): void {
    this.errorList.push(e);
    if (this.errorList.length > this.opts.maxErrors) this.errorList.shift();
    if (this.opts.logErrors) console.error(`[gl-inspector] ${e.message}\n--- driver log ---\n${e.rawLog.trim()}`);
    this.opts.onError?.(e);
  }

  private lintOf(sh: WebGLShader): ShaderWarning[] {
    const r = this.shaders.get(sh);
    if (!r || !this.opts.lint || !r.source) return [];
    const name = this.shaderName(sh);
    const key = `${r.version}|${name}`;
    if (!r.lint || r.lint.key !== key)
      r.lint = { key, warnings: lintShader(r.source, { kind: this.kindOf(sh), name }) };
    return r.lint.warnings;
  }

  private logLint(sh: WebGLShader): void {
    const r = this.shaders.get(sh);
    if (!r || r.loggedLintVersion === r.version) return;
    r.loggedLintVersion = r.version;
    for (const w of this.lintOf(sh))
      console.warn(`[gl-inspector] ${w.shader} line ${w.line}: ${w.message}\n  ${w.line} | ${w.lineText}`);
  }
}
