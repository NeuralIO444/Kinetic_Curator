// stats.mjs — the bench's pure math: frame-gap statistics, the environment key a
// baseline is filed under, the baseline comparison that decides "regression", and
// the snapshot fingerprint distance. No Node or browser imports — the package
// selfcheck pins every function here.

/**
 * Frame-gap statistics, the stage-measurement probe's own math
 * (docs/STAGE_MEASUREMENT_CHECKLIST.md §1, app/src/gl/perfLive.mjs summarizeGaps):
 * the first gap is dropped (settle artifact), the rest sorted, p50/p95 by the
 * probe's index rule. Adds mean. Returns null when there is nothing to summarize.
 */
export function summarizeGaps(gaps) {
  if (!Array.isArray(gaps) || gaps.length < 2) return null;
  const s = gaps
    .slice(1)
    .filter((g) => Number.isFinite(g))
    .sort((a, b) => a - b);
  if (s.length === 0) return null;
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return {
    frames: s.length,
    p50: round2(q(0.5)),
    p95: round2(q(0.95)),
    max: round2(s[s.length - 1]),
    mean: round2(mean),
    over16_7: s.filter((g) => g > 16.7 + 1).length,
    over33: s.filter((g) => g > 33.4).length,
  };
}

/** Pool several runs' gap lists into one summary (each run's first gap dropped). */
export function summarizeRuns(runs) {
  const pooled = [];
  for (const gaps of runs) if (Array.isArray(gaps) && gaps.length > 1) pooled.push(...gaps.slice(1));
  return pooled.length ? summarizeGaps([NaN, ...pooled]) : null;
}

export function median(xs) {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

function round2(x) {
  return Math.round(x * 100) / 100;
}

function slug(s, max = 40) {
  return (
    String(s || 'unknown')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, max)
      .replace(/-+$/g, '') || 'unknown'
  );
}

/** The short GPU name a baseline is filed under: SwiftShader is named as such (a
 *  software rasterizer must never share a baseline with a real GPU); otherwise
 *  the part inside ANGLE(...) after the vendor, slugged. */
export function gpuSlug(renderer) {
  const r = String(renderer || '');
  if (/swiftshader/i.test(r)) return 'swiftshader';
  if (/llvmpipe/i.test(r)) return 'llvmpipe';
  const angle = r.match(/ANGLE \(([^)]*)\)/);
  if (angle) {
    const parts = angle[1].split(',').map((p) => p.trim());
    const part = parts[1] || parts[0];
    // 'ANGLE Metal Renderer: Apple M2 Max' → the device after the colon.
    return slug(part.includes(':') ? part.slice(part.indexOf(':') + 1) : part, 32);
  }
  return slug(r, 32);
}

/** True when the renderer string names a software rasterizer. */
export function isSoftwareRenderer(renderer) {
  return /swiftshader|llvmpipe|software|basic render/i.test(String(renderer || ''));
}

/** The environment key: GPU + OS/arch + CPU model. Numbers from one key are never
 *  compared against another key's baseline — a different machine is a different
 *  baseline, not a regression. */
export function envKey({ renderer, platform, arch, cpu }) {
  return [gpuSlug(renderer), `${slug(platform, 12)}-${slug(arch, 8)}`, slug(cpu, 28)].join('--');
}

/** The verdict for one timed quantity against its baseline.
 *  tol is fractional (0.25 = 25%); floorMs is an absolute slack under which a
 *  change is never called (tiny numbers are all noise). */
export function judge(current, base, { tol = 0.25, floorMs = 0 } = {}) {
  if (!Number.isFinite(current)) return { verdict: 'missing', current, base };
  if (!Number.isFinite(base) || base <= 0) return { verdict: 'new', current, base: null };
  const delta = current - base;
  const pct = delta / base;
  let verdict = 'same';
  if (pct > tol && delta > floorMs) verdict = 'slower';
  else if (pct < -tol && -delta > floorMs) verdict = 'faster';
  return {
    verdict,
    current,
    base,
    deltaMs: round2(delta),
    pct: Math.round(pct * 1000) / 10,
  };
}

/** Mean and max absolute channel difference between two mean-colour grids
 *  (the __kcPresentedGrid shape: [r,g,b, r,g,b, ...] in 0..255). */
export function gridDiff(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return null;
  let sum = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    sum += d;
    if (d > max) max = d;
  }
  return { mean: round2(sum / a.length), max: round2(max) };
}

/** The picture verdict: a grid within tolerance of the other is 'same'; no grid to
 *  compare is 'missing' (the caller treats that as a failure, never a pass). */
export function judgeSnapshot(diff, { meanTol, maxTol }) {
  if (!diff) return 'missing';
  return diff.mean > meanTol || diff.max > maxTol ? 'changed' : 'same';
}

/** The whole-machine drift between an effects run and its baseline: the median of the
 *  per-effect cost ratios (current / baseline). 1 when nothing is comparable. */
export function effectDrift(results, baseResults) {
  const ratios = Object.entries(results || {})
    .filter(([id, r]) => baseResults && baseResults[id] && baseResults[id].ms > 0 && Number.isFinite(r.ms))
    .map(([id, r]) => r.ms / baseResults[id].ms);
  return ratios.length ? median(ratios) : 1;
}
