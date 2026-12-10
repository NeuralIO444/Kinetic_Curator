// shaderLint.ts — cheap static warnings computed from a shader's source.
//
// Every rule here is a reading of the source text, not a compile: it can
// be wrong about intent, so each warning says what it saw and names the
// line, and none is ever an error. Each rule ships only with a selfcheck
// case where it fires on a shader that has the problem and stays silent on
// one that doesn't (selfcheck/shaders.selfcheck.mjs).
//
// Rules:
//   highp-unneeded   a fragment shader sets `precision highp float` and
//                    nothing in it needs highp: no gl_FragCoord, no
//                    texelFetch / textureSize, no float literal ≥ 2048
//                    (mediump keeps integers exact only to 2048 — hash
//                    constants like 43758.5453 need highp). Vertex shaders
//                    are skipped: highp is their default and their job.
//   sample-in-loop   a texture sample inside a for / while / do body. Says
//                    how many times it runs when the bounds are constants.
//   sample-in-branch an implicit-derivative sample (texture, texture2D, …)
//                    inside an if / else whose condition can differ per pixel.
//                    Derivatives are undefined in non-uniform control flow;
//                    textureLod / textureGrad / texelFetch are exempt, and so
//                    is a branch whose condition reads only uniforms,
//                    constants and loop counters of constant-bound loops.
//   unused-uniform   a uniform declared and never used — the compiler strips
//                    it, and getUniformLocation returns null for it.

import { lineOf, lineText, stripComments } from './shaderSource.js';
import type { ShaderKind, ShaderWarning } from './types.js';

/** Samples whose LOD comes from implicit derivatives. */
const IMPLICIT_SAMPLES = [
  'texture',
  'texture2D',
  'textureCube',
  'texture2DProj',
  'textureProj',
  'textureOffset',
  'textureProjOffset',
  'texture3D',
];
/** Samples with an explicit LOD / gradient, or no filtering at all. */
const EXPLICIT_SAMPLES = [
  'textureLod',
  'texture2DLod',
  'textureCubeLod',
  'texture2DLodEXT',
  'textureCubeLodEXT',
  'texture2DGradEXT',
  'textureGrad',
  'textureLodOffset',
  'textureGradOffset',
  'textureProjLod',
  'textureProjGrad',
  'texelFetch',
  'texelFetchOffset',
];
const SAMPLE_RE = new RegExp(`\\b(${[...IMPLICIT_SAMPLES, ...EXPLICIT_SAMPLES].join('|')})\\s*\\(`, 'g');

/** Words that never make a condition vary per pixel: types, literals and
 *  the pure built-in functions. (gl_FragCoord, gl_FrontFacing and every
 *  in/varying are NOT here — they vary.) */
const NEUTRAL = new Set(
  (
    'true false bool int uint float double vec2 vec3 vec4 ivec2 ivec3 ivec4 uvec2 uvec3 uvec4 bvec2 bvec3 bvec4 ' +
    'mat2 mat3 mat4 abs sign floor ceil fract mod min max clamp mix step smoothstep length distance dot cross ' +
    'normalize sin cos tan asin acos atan pow exp log exp2 log2 sqrt inversesqrt all any not equal notEqual ' +
    'lessThan lessThanEqual greaterThan greaterThanEqual radians degrees round trunc'
  ).split(' '),
);

interface Block {
  kind: 'loop' | 'branch';
  /** Body range [start, end) in the comment-stripped source. */
  start: number;
  end: number;
  /** Offset of the keyword (for the warning's "loop at line N"). */
  at: number;
  cond: string;
  /** Loop only: constant iteration count, if the header is readable. */
  iterations: number | null;
  /** Loop only: the induction variable, if the header declares one. */
  counter: string | null;
}

function matchClose(src: string, open: number, o: string, c: string): number {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === o) depth++;
    else if (src[i] === c && --depth === 0) return i;
  }
  return src.length - 1;
}

/** The statement starting at `i`: a {block} or everything to the ';' at depth 0. */
function statementRange(src: string, i: number): [number, number] {
  while (i < src.length && /\s/.test(src[i])) i++;
  if (src[i] === '{') return [i, matchClose(src, i, '{', '}') + 1];
  // A nested control statement (if/for/while) as the single body.
  const kw = src.slice(i).match(/^(if|for|while)\s*\(/);
  if (kw) {
    const p = src.indexOf('(', i);
    const close = matchClose(src, p, '(', ')');
    const [, end] = statementRange(src, close + 1);
    const after = src.slice(end).match(/^\s*else\b/);
    if (kw[1] === 'if' && after) return [i, statementRange(src, end + after[0].length)[1]];
    return [i, end];
  }
  let depth = 0;
  for (let k = i; k < src.length; k++) {
    if (src[k] === '(') depth++;
    else if (src[k] === ')') depth--;
    else if (src[k] === ';' && depth <= 0) return [i, k + 1];
  }
  return [i, src.length];
}

function constants(clean: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of clean.matchAll(/#\s*define\s+([A-Za-z_]\w*)\s+(-?\d+(?:\.\d+)?)\b/g)) out.set(m[1], +m[2]);
  for (const m of clean.matchAll(
    /\bconst\s+(?:highp\s+|mediump\s+|lowp\s+)?(?:int|uint|float)\s+([A-Za-z_]\w*)\s*=\s*(-?\d+(?:\.\d+)?)/g,
  )) {
    out.set(m[1], +m[2]);
  }
  return out;
}

function loopHeader(
  header: string,
  consts: Map<string, number>,
): { iterations: number | null; counter: string | null } {
  const parts = header.split(';');
  if (parts.length !== 3) return { iterations: null, counter: null };
  const init = parts[0].match(/(?:int|uint|float)?\s*([A-Za-z_]\w*)\s*=\s*([A-Za-z_]\w*|-?\d+(?:\.\d+)?)/);
  const cond = parts[1].match(/^\s*([A-Za-z_]\w*)\s*(<=|<|>=|>|!=)\s*([A-Za-z_]\w*|-?\d+(?:\.\d+)?)\s*$/);
  const val = (t: string) => (/^-?\d/.test(t) ? +t : consts.has(t) ? (consts.get(t) as number) : null);
  const counter = init ? init[1] : null;
  if (!init || !cond || cond[1] !== counter) return { iterations: null, counter };
  const a = val(init[2]);
  const b = val(cond[3]);
  const step = parts[2].trim();
  let d: number | null = null;
  if (new RegExp(`^(\\+\\+${counter}|${counter}\\+\\+)$`).test(step)) d = 1;
  else if (new RegExp(`^(--${counter}|${counter}--)$`).test(step)) d = -1;
  else {
    const m = step.match(new RegExp(`^${counter}\\s*([+-])=\\s*(\\d+(?:\\.\\d+)?)$`));
    if (m) d = (m[1] === '+' ? 1 : -1) * +m[2];
  }
  if (a === null || b === null || !d) return { iterations: null, counter };
  const op = cond[2];
  const span = op === '<' ? b - a : op === '<=' ? b - a + 1 : op === '>' ? a - b : op === '>=' ? a - b + 1 : null;
  if (span === null || span <= 0) return { iterations: span === null ? null : 0, counter };
  return { iterations: Math.ceil(span / Math.abs(d)), counter };
}

function blocks(clean: string, consts: Map<string, number>): Block[] {
  const out: Block[] = [];
  const re = /\b(for|while|if|do)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    const kw = m[1];
    const at = m.index;
    if (kw === 'do') {
      const [s, e] = statementRange(clean, at + 2);
      const w = clean.slice(e).match(/^\s*while\s*\(/);
      let cond = '';
      if (w) {
        const p = e + w[0].length - 1;
        cond = clean.slice(p + 1, matchClose(clean, p, '(', ')'));
      }
      out.push({ kind: 'loop', start: s, end: e, at, cond, iterations: null, counter: null });
      continue;
    }
    const p = clean.indexOf('(', at);
    if (p < 0 || clean.slice(at + kw.length, p).trim() !== '') continue;
    const close = matchClose(clean, p, '(', ')');
    const head = clean.slice(p + 1, close);
    // The `while` of a do-while is not a loop of its own.
    if (kw === 'while' && clean.slice(close + 1).match(/^\s*;/)) continue;
    const [s, e] = statementRange(clean, close + 1);
    if (kw === 'if') {
      out.push({ kind: 'branch', start: s, end: e, at, cond: head, iterations: null, counter: null });
      const els = clean.slice(e).match(/^\s*else\b/);
      if (els) {
        const [s2, e2] = statementRange(clean, e + els[0].length);
        out.push({ kind: 'branch', start: s2, end: e2, at, cond: head, iterations: null, counter: null });
      }
    } else {
      const h = kw === 'for' ? loopHeader(head, consts) : { iterations: null, counter: null };
      out.push({ kind: 'loop', start: s, end: e, at, cond: kw === 'for' ? (head.split(';')[1] ?? '') : head, ...h });
    }
  }
  return out;
}

function uniformNames(clean: string): string[] {
  const names: string[] = [];
  for (const m of clean.matchAll(/\buniform\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+([^;{]+);/g)) {
    for (const part of m[1].split(',')) {
      const n = part.replace(/\[[^\]]*\]/g, '').trim();
      if (/^[A-Za-z_]\w*$/.test(n)) names.push(n);
    }
  }
  return names;
}

/** Lint one shader. `name` is its display name (it goes into every warning). */
export function lintShader(source: string, opts: { kind: ShaderKind; name: string }): ShaderWarning[] {
  const { kind, name } = opts;
  const clean = stripComments(source);
  const consts = constants(clean);
  const warn = (rule: ShaderWarning['rule'], offset: number, message: string): ShaderWarning => {
    const line = lineOf(clean, offset);
    return { rule, shader: name, shaderKind: kind, line, lineText: lineText(source, line), message };
  };
  const out: ShaderWarning[] = [];

  // highp-unneeded
  if (kind === 'fragment') {
    const p = clean.match(/\bprecision\s+highp\s+float\s*;/);
    if (p && p.index !== undefined) {
      const needs: string[] = [];
      if (/\bgl_FragCoord\b/.test(clean)) needs.push('gl_FragCoord');
      if (/\b(texelFetch|textureSize)\b/.test(clean)) needs.push('texel addressing');
      const big = [...clean.matchAll(/(?<![\w.])(\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/g)].find(
        (x) => Math.abs(parseFloat(x[0])) >= 2048,
      );
      if (big) needs.push(`the literal ${big[0]}`);
      if (!needs.length) {
        out.push(
          warn(
            'highp-unneeded',
            p.index,
            `"${name}" sets precision highp float, but nothing here needs it (no gl_FragCoord, no texel addressing, no literal ≥ 2048) — mediump would likely do and is cheaper on mobile GPUs; check on device`,
          ),
        );
      }
    }
  }

  // sampling rules
  const bl = blocks(clean, consts);
  const uniforms = new Set(uniformNames(clean));
  const loops = bl.filter((b) => b.kind === 'loop');
  const uniformCounters = new Set(
    loops.filter((l) => l.counter && l.iterations !== null).map((l) => l.counter as string),
  );
  const isUniformCond = (cond: string) =>
    (cond.match(/[A-Za-z_]\w*/g) ?? []).every(
      (w) => NEUTRAL.has(w) || uniforms.has(w) || consts.has(w) || uniformCounters.has(w),
    );
  for (const m of clean.matchAll(SAMPLE_RE)) {
    const at = m.index as number;
    const fn = m[1];
    const inside = (b: Block) => at >= b.start && at < b.end;
    const loopsHere = loops.filter(inside);
    if (loopsHere.length) {
      const known = loopsHere.every((l) => l.iterations !== null);
      const times = loopsHere.reduce((n, l) => n * (l.iterations ?? 1), 1);
      const loopLine = lineOf(clean, loopsHere[loopsHere.length - 1].at);
      out.push(
        warn(
          'sample-in-loop',
          at,
          `"${name}" samples (${fn}) inside a loop (line ${loopLine})${known ? ` — ${times} samples per ${kind === 'vertex' ? 'vertex' : 'pixel'} from this line` : ' with a bound that is not a constant'}`,
        ),
      );
    }
    if (IMPLICIT_SAMPLES.includes(fn)) {
      const branch = bl.find((b) => b.kind === 'branch' && inside(b) && !isUniformCond(b.cond));
      if (branch) {
        out.push(
          warn(
            'sample-in-branch',
            at,
            `"${name}" samples (${fn}) inside a branch that can differ per pixel (if at line ${lineOf(clean, branch.at)}: ${branch.cond.trim()}) — implicit derivatives are undefined there; sample before the branch or use textureLod / textureGrad`,
          ),
        );
      }
    }
  }

  // unused-uniform
  for (const u of uniforms) {
    const uses = clean.match(new RegExp(`\\b${u}\\b`, 'g')) ?? [];
    if (uses.length <= 1) {
      const decl = clean.search(new RegExp(`\\buniform\\b[^;]*\\b${u}\\b`));
      out.push(
        warn(
          'unused-uniform',
          decl < 0 ? 0 : decl,
          `"${name}" declares uniform ${u} but never uses it — the compiler strips it and getUniformLocation('${u}') returns null`,
        ),
      );
    }
  }
  return out.sort((a, b) => a.line - b.line);
}
