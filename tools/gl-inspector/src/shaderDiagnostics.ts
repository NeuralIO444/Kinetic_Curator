// shaderDiagnostics.ts — turn a driver's compile/link info log into a
// plain-language error that names the shader and the failing line.
//
// Pure functions over (source, log) — the live layer (shaderTools.ts)
// calls them with the sources slice 2's registry already holds; tests and
// hosts can call them directly on any source/log pair.
//
// Log formats handled (each pinned by a selfcheck case):
//   ANGLE (Chrome, Edge, Safari):  ERROR: 0:6: 'vColr' : undeclared identifier
//   Mesa (Firefox on Linux):       0:6(12): error: `vColr' undeclared
//   generic:                       ERROR: 6: message
// The raw log is ALWAYS attached unchanged: the parse is a reading aid,
// never a replacement for what the driver said.

import { lineText, stripComments } from './shaderSource.js';
import type { ShaderError, ShaderErrorEntry, ShaderKind } from './types.js';

/** One log line → { line, column, severity, message }, or null when the
 *  line carries no location (summaries like "2 compilation errors"). */
export function parseLogLine(
  raw: string,
): { line: number; column: number | null; severity: 'error' | 'warning'; message: string } | null {
  const s = raw.trim();
  if (!s) return null;
  // ANGLE: "ERROR: 0:6: msg" / "WARNING: 0:6: msg"
  let m = s.match(/^(ERROR|WARNING)\s*:\s*(\d+)\s*:\s*(\d+)\s*:\s*(.*)$/i);
  if (m)
    return {
      line: +m[3],
      column: null,
      severity: m[1].toLowerCase() === 'warning' ? 'warning' : 'error',
      message: m[4].trim(),
    };
  // Mesa: "0:6(12): error: msg"
  m = s.match(/^(\d+)\s*:\s*(\d+)\s*\((\d+)\)\s*:\s*(error|warning)\s*:\s*(.*)$/i);
  if (m)
    return {
      line: +m[2],
      column: +m[3],
      severity: m[4].toLowerCase() === 'warning' ? 'warning' : 'error',
      message: m[5].trim(),
    };
  // generic: "ERROR: 6: msg"
  m = s.match(/^(ERROR|WARNING)\s*:\s*(\d+)\s*:\s*(.*)$/i);
  if (m)
    return {
      line: +m[2],
      column: null,
      severity: m[1].toLowerCase() === 'warning' ? 'warning' : 'error',
      message: m[3].trim(),
    };
  return null;
}

/** Every located entry of a log, in order. */
export function parseInfoLog(log: string): ShaderErrorEntry[] {
  const out: ShaderErrorEntry[] = [];
  for (const raw of String(log || '').split('\n')) {
    const e = parseLogLine(raw);
    if (e) out.push({ ...e, text: '' });
  }
  return out;
}

const kindWord = (k: ShaderKind) => (k === 'vertex' ? 'Vertex' : k === 'fragment' ? 'Fragment' : 'Shader');

/** A failed compile, explained. `name` is the shader's display name. */
export function explainCompileFailure(args: {
  name: string;
  kind: ShaderKind;
  source: string;
  log: string;
}): ShaderError {
  const { name, kind, source, log } = args;
  const entries = parseInfoLog(log).map((e) => ({ ...e, text: lineText(source, e.line) }));
  const errors = entries.filter((e) => e.severity === 'error');
  const first = errors[0] ?? entries[0] ?? null;
  const lines: string[] = [];
  if (first) {
    lines.push(`${kindWord(kind)} shader "${name}" failed to compile — line ${first.line}: ${first.message}`);
    lines.push(`  ${first.line} | ${first.text}`);
    // A syntax error is reported where the parser gave up, which is often the
    // line AFTER the mistake (a missing ';' is reported at the next token).
    if (/syntax error/i.test(first.message)) {
      const prev = previousCodeLine(source, first.line);
      if (prev) lines.push(`  (the parser stopped here; check line ${prev.line} too: ${prev.text})`);
    }
    const more = errors.length - 1;
    if (more > 0) {
      const at = [...new Set(errors.slice(1).map((e) => e.line))];
      lines.push(
        `  + ${more} more error${more > 1 ? 's' : ''} on line${at.length > 1 ? 's' : ''} ${at.join(', ')} (often knock-on errors from the first)`,
      );
    }
  } else {
    lines.push(
      `${kindWord(kind)} shader "${name}" failed to compile (the driver's log names no line — see the raw log)`,
    );
  }
  return {
    kind: 'compile',
    shader: name,
    shaderKind: kind,
    program: null,
    line: first ? first.line : null,
    lineText: first ? first.text : null,
    message: lines.join('\n'),
    entries,
    rawLog: String(log ?? ''),
    related: [],
  };
}

function previousCodeLine(source: string, line: number): { line: number; text: string } | null {
  for (let l = line - 1; l >= 1; l--) {
    const t = lineText(source, l);
    if (t) return { line: l, text: t };
  }
  return null;
}

/** The interface names a shader declares (in/out/varying/attribute/uniform),
 *  each with its declaration line. */
export function interfaceDeclarations(source: string): Map<string, number> {
  const clean = stripComments(source);
  const out = new Map<string, number>();
  const re = /\b(in|out|varying|attribute|uniform)\b([^;{}]*);/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    const body = m[2].replace(/\[[^\]]*\]/g, ' ');
    const names = body.split(',').map((part) => {
      const words = part.trim().split(/\s+/);
      return words[words.length - 1];
    });
    const line = clean.slice(0, m.index).split('\n').length;
    for (const n of names) if (n && /^[A-Za-z_]\w*$/.test(n) && !out.has(n)) out.set(n, line);
  }
  return out;
}

/** A failed link, explained: link logs rarely carry line numbers, so the
 *  explainer finds every interface name the log mentions in the attached
 *  shaders' declarations and names those lines. A shader that never
 *  compiled is named as the cause instead. */
export function explainLinkFailure(args: {
  program: string;
  shaders: { name: string; kind: ShaderKind; source: string; compiled: boolean | null }[];
  log: string;
}): ShaderError {
  const { program, shaders, log } = args;
  const firstLine =
    String(log || '')
      .split('\n')
      .map((s) => s.trim())
      .find(Boolean) ?? '';
  const uncompiled = shaders.filter((s) => s.compiled === false);
  const related: ShaderError['related'] = [];
  const words = new Set(String(log || '').match(/[A-Za-z_]\w*/g) ?? []);
  for (const s of shaders) {
    for (const [ident, line] of interfaceDeclarations(s.source)) {
      if (words.has(ident))
        related.push({ shader: s.name, shaderKind: s.kind, line, text: lineText(s.source, line), identifier: ident });
    }
  }
  const pair = shaders.map((s) => `${s.kind} "${s.name}"`).join(' + ') || 'no attached shaders';
  const lines = [`Program "${program}" (${pair}) failed to link: ${firstLine || '(empty log)'}`];
  if (uncompiled.length) {
    lines.push(
      `  cause: ${uncompiled.map((s) => `${s.kind} shader "${s.name}" did not compile`).join('; ')} — fix that error first`,
    );
  }
  for (const r of related) lines.push(`  ${r.shaderKind} "${r.shader}" line ${r.line}: ${r.text}`);
  if (!uncompiled.length && !related.length)
    lines.push('  (the log names no declaration in the attached sources — see the raw log)');
  const top = related[0] ?? null;
  return {
    kind: 'link',
    shader: top ? top.shader : (uncompiled[0]?.name ?? null),
    shaderKind: top ? top.shaderKind : (uncompiled[0]?.kind ?? null),
    program,
    line: top ? top.line : null,
    lineText: top ? top.text : null,
    message: lines.join('\n'),
    entries: parseInfoLog(log),
    rawLog: String(log ?? ''),
    related,
  };
}
