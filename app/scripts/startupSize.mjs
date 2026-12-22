// startupSize.mjs — #2941: one build line for what every launch downloads and parses before the first frame, which is
// the entry chunk plus everything it imports statically. The per-file list hides it: a chunk that is split out but
// still imported statically (the art tables, today) looks lazy there and is not.
import { gzipSync } from 'node:zlib';

/** The startup chunks of a build: each entry and its static imports, all the way down. `bundle` is Rollup's map. */
export function startupChunks(bundle) {
  const seen = new Set();
  const visit = (name) => {
    const chunk = bundle[name];
    if (seen.has(name) || chunk?.type !== 'chunk') return;
    seen.add(name);
    chunk.imports.forEach(visit);
  };
  for (const [name, chunk] of Object.entries(bundle)) if (chunk.isEntry) visit(name);
  return [...seen];
}

const kB = (n) => `${(n / 1000).toFixed(0)} kB`;

/** The line the build prints: total, gzip total, and the three largest chunks. */
export function startupLine(bundle) {
  const sizes = startupChunks(bundle).map((name) => {
    const code = Buffer.from(bundle[name].code);
    return { name: bundle[name].name, raw: code.length, gzip: gzipSync(code).length };
  });
  const sum = (key) => sizes.reduce((total, s) => total + s[key], 0);
  const top = sizes.sort((a, b) => b.raw - a.raw).slice(0, 3);
  const largest = top.map((s) => `${s.name} ${kB(s.raw)}`).join(', ');
  return `startup JS: ${kB(sum('raw'))} (${kB(sum('gzip'))} gzip) in ${sizes.length} chunks; largest: ${largest}`;
}

/** Vite plugin: print the line once the bundle is written. */
export function startupSizePlugin() {
  return {
    name: 'kc-startup-size',
    apply: 'build',
    writeBundle(_options, bundle) {
      this.info(startupLine(bundle));
    },
  };
}
