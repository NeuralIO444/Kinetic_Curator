// personas/personaArchive.mjs — Persona Kernel P4 (#2384): the Persona Archive's pure core.
//
// Spec: docs/design/persona-kernel-spec.md §3 (the Archive) + §4b (the dossier). Every persona pulls
// from its own text-only Archive: one folder per persona under personas/archive/<id>/, five shelves
// (backstory, brief, inspiration, canon, rulings), all Markdown, no images, no cloud anything. The
// .md files are the authored source of truth — backstory carries its provenance block, the brief is
// a draft marked UNSIGNED until Matt signs it, inspiration is works and methods in our own words.
//
// This module is the trust boundary the shelves cross to become retrieval: it parses a shelf file
// (front matter + `## ` sections), chunks it into cited snippets, composes the deterministic query
// text for a persona ask, ranks a persona's own chunks by the MegaMind embeddings slot's vectors
// (megamindEmbed.mjs — the slot is measured, never assumed), and fits the top-k inside Mind's
// 4,096-token window. Everything network-shaped stays in personaArchiveLive.js; everything here is
// pure and takes its inputs injected, like the embed core.
//
// Without an embeddings model the shelf is still read (Matt's persona plan, 2026-12-22, step 2): an entry
// may open with a `tags:` line naming what it speaks to, and pickByTags matches those tags to the room.
// Pure and deterministic: the same room, seed and phrase always read the same entries. An untagged section is reached by
// embeddings only, so house rulings and life dates stay out of the tag path. The rules path never sees
// either, and withArchiveSnippets still returns the context object itself when nothing matched.
import { nearestNeighbours } from '../curator/megamindEmbed.mjs';

/** The five shelves every persona carries, in dossier order (spec §4b + the issue's file list). */
export const ARCHIVE_FILES = Object.freeze(['backstory', 'brief', 'inspiration', 'canon', 'rulings']);

/** Shelves a persona may also carry once its library has grown (persona plan, step 3). Never required. */
export const ARCHIVE_EXTRA_FILES = Object.freeze(['works', 'methods', 'taste']);
/** Every shelf name, in reading order. */
export const ARCHIVE_SHELVES = Object.freeze([...ARCHIVE_FILES, ...ARCHIVE_EXTRA_FILES]);

/** Mind's context window (spec §3): the whole ask — base context plus snippets — must fit inside it. */
export const MIND_TOKEN_WINDOW = 4096;
/**
 * One ask carries at most this many (estimated) tokens of Archive text. The helper keeps a short transcript, so
 * every ask in a session pays for the asks before it (kc-mind/main.swift answersPerSession; the selfcheck adds it up).
 */
export const ARCHIVE_ASK_MAX_TOKENS = 400;
/** Top-k: at most this many Archive snippets ride one persona ask. */
export const ARCHIVE_MAX_SNIPPETS = 4;
/** One snippet carries at most this many characters of shelf text (truncated at a word boundary). */
export const ARCHIVE_SNIPPET_MAX_CHARS = 600;
/** The token estimator's named constant: characters per token, the conservative prompt-planning rate. */
export const CHARS_PER_TOKEN = 4;

/** The systems an entry can speak to. */
export const ARCHIVE_SYSTEM_TAGS = Object.freeze(['audio', 'beat', 'color', 'layout', 'looks', 'marks', 'material', 'motion', 'type']);
/** The moments an entry can speak to: a fresh start, a stuck one, something worth keeping, the peak, the quiet. */
export const ARCHIVE_MOMENT_TAGS = Object.freeze(['fresh', 'stuck', 'keep', 'peak', 'quiet']);
export const ARCHIVE_TAGS = Object.freeze([...ARCHIVE_SYSTEM_TAGS, ...ARCHIVE_MOMENT_TAGS]);

/** Estimate a text's tokens for window planning. An estimate, never a measurement — it only bounds. */
export function estimateTokens(text) {
  return Math.ceil(String(text ?? '').length / CHARS_PER_TOKEN);
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ── parsing: a shelf file becomes provenance + cited chunks ──────────────────────────────────────

const TAGS_LINE = /^tags:\s*(.*)$/i;
const SOURCE_LINE = /^source:\s*(.+)$/i;
const FRONT_KEY = /^([a-z][a-z0-9-]*):\s*(.*)$/;

/**
 * Parse one shelf file's front matter: the block between the leading `---` lines, `key: value`
 * per line. Returns { meta, body } — meta is null when the file carries no front matter block.
 */
export function parseFrontMatter(text) {
  const src = String(text ?? '');
  if (!src.startsWith('---\n')) return { meta: null, body: src };
  const end = src.indexOf('\n---', 3);
  if (end < 0) return { meta: null, body: src };
  const meta = {};
  for (const line of src.slice(4, end).split('\n')) {
    const m = FRONT_KEY.exec(line.trim());
    if (m) meta[m[1]] = m[2].trim();
  }
  return { meta, body: src.slice(end + 4).replace(/^\n+/, '') };
}

/** Truncate shelf text to the snippet cap at a word boundary; a truncated snippet says so with '…'. */
export function truncateSnippet(text, max = ARCHIVE_SNIPPET_MAX_CHARS) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.lastIndexOf(' ', max - 1);
  return `${s.slice(0, cut > 0 ? cut : max - 1)}…`;
}

/**
 * One shelf file as { persona, file, provenance, unsigned, chunks }:
 * - provenance is the front matter's { source, checked } — null when either is missing (the
 *   selfcheck fails the shelf on that: a backstory without sources is not an Archive entry);
 * - unsigned is the brief's status: true when the file carries the UNSIGNED marker;
 * - chunks are the body's `## ` sections, each { section, text, tags, source, cut, stray } with text snippet-truncated
 *   (cut says whether it was). A section's first line may be `tags: a, b`: it is the entry's address,
 *   never its words, so it leaves the text. A tags line anywhere else is stray, and a shelf problem.
 *   A `source: …` line right under the tags says where the entry comes from; it leaves the text too, and
 *   a grown shelf (ARCHIVE_EXTRA_FILES) needs one on every entry.
 *   The `# ` title line and the UNSIGNED banner are not chunks — they are the file's frame, not
 *   its content. A body with no `## ` section yields one chunk under the title.
 */
export function parseArchiveFile(persona, file, text) {
  const { meta, body } = parseFrontMatter(text);
  const provenance =
    meta && typeof meta.source === 'string' && meta.source && typeof meta.checked === 'string' && meta.checked
      ? { source: meta.source, checked: meta.checked }
      : null;
  const unsigned = /\bUNSIGNED\b/.test(String(text ?? ''));
  const chunks = [];
  let title = file;
  let section = null;
  let buf = [];
  const flush = () => {
    if (section === null) return;
    const first = buf.findIndex((l) => l.trim());
    const m = first >= 0 ? TAGS_LINE.exec(buf[first].trim()) : null;
    const tags = m ? [...new Set(m[1].split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))] : [];
    const stray = buf.some((l, i) => i !== first && TAGS_LINE.test(l.trim()));
    let words = m ? buf.slice(first + 1) : buf;
    const from = m && words.length ? SOURCE_LINE.exec(words[0].trim()) : null;
    if (from) words = words.slice(1);
    const t = truncateSnippet(words.join('\n'));
    if (t) chunks.push({ section, text: t, tags, source: from ? from[1].trim() : null, cut: t.endsWith('…'), stray });
  };
  for (const line of body.split('\n')) {
    if (line.startsWith('# ')) {
      title = line.slice(2).trim() || title;
      continue;
    }
    if (line.startsWith('## ')) {
      flush();
      section = line.slice(3).trim();
      buf = [];
      continue;
    }
    if (section === null) {
      // Preamble blockquotes are the file's frame (the brief's UNSIGNED banner rides one) — never content.
      if (line.trim() && !line.startsWith('>')) {
        section = title;
        buf = [line];
      }
      continue;
    }
    buf.push(line);
  }
  flush();
  return { persona, file, provenance, unsigned, chunks };
}

/** The citation a snippet carries into a persona ask: the shelf it came from, by file and section. */
export function archiveCite(persona, file, section) {
  return `archive/${persona}/${file}.md · ${section}`;
}

/**
 * The whole Archive as one corpus: files are [{ persona, file, text }] (the live driver reads them
 * off disk/bundle; the selfcheck reads them off disk). Returns { chunks, problems } — chunks are
 * flat [{ id, persona, file, section, text, tags, cite }] in input order; problems names every shelf
 * defect (missing file, front matter that disagrees with its path, missing provenance, a brief
 * without its UNSIGNED marker, an empty shelf, a tag nobody asks for, a tagged entry too long to be read
 * whole) as DATA, the registry idiom: the selfcheck asserts
 * the list is empty, so drift fails CI instead of breaking the instrument.
 */
export function buildArchiveCorpus(files, personaIds) {
  const problems = [];
  const chunks = [];
  const seen = new Set();
  const list = Array.isArray(files) ? files : [];
  for (const f of list) {
    if (!isObj(f) || typeof f.persona !== 'string' || typeof f.file !== 'string') continue;
    const key = `${f.persona}/${f.file}`;
    seen.add(key);
    const parsed = parseArchiveFile(f.persona, f.file, f.text);
    const { meta } = parseFrontMatter(f.text);
    if (!meta) problems.push(`${key}: no front matter block`);
    else {
      if (meta.persona !== f.persona) problems.push(`${key}: front matter persona '${meta.persona}' != path`);
      if (meta.file !== f.file) problems.push(`${key}: front matter file '${meta.file}' != path`);
    }
    if (!parsed.provenance) problems.push(`${key}: no provenance (front matter needs source + checked)`);
    if (f.file === 'brief' && !parsed.unsigned) problems.push(`${key}: brief carries no UNSIGNED marker`);
    if (!parsed.chunks.length) problems.push(`${key}: no chunks (empty shelf)`);
    parsed.chunks.forEach((c, i) => {
      for (const t of c.tags) if (!ARCHIVE_TAGS.includes(t)) problems.push(`${key}: '${c.section}' has an unknown tag '${t}'`);
      if (c.stray) problems.push(`${key}: '${c.section}' has a tags line that is not its first line`);
      if (ARCHIVE_EXTRA_FILES.includes(f.file) && !(c.tags.length && c.source)) problems.push(`${key}: '${c.section}' needs tags and a source`);
      if (c.tags.length && c.cut) problems.push(`${key}: '${c.section}' is tagged but longer than one snippet; split it`);
      chunks.push({
        id: `${key}#${i}`,
        persona: f.persona,
        file: f.file,
        section: c.section,
        text: c.text,
        tags: c.tags,
        cite: archiveCite(f.persona, f.file, c.section),
      });
    });
  }
  if (Array.isArray(personaIds)) {
    for (const id of personaIds)
      for (const file of ARCHIVE_FILES) if (!seen.has(`${id}/${file}`)) problems.push(`${id}/${file}: shelf file missing`);
  }
  return { chunks, problems };
}

/** The text one chunk is embedded by: its address first, then its words — the embed core's idiom. */
export function chunkEmbedText(chunk) {
  if (!isObj(chunk)) return '';
  return `${chunk.persona} ${chunk.file} ${chunk.section}. ${chunk.text}`;
}

// ── the query: a deterministic composition over the ask's context ────────────────────────────────

/**
 * The query text for one persona ask, composed from the buildContext() summary the thinker already
 * hands the model — deterministic, so the same room always asks the Archive the same question (and
 * the embed cache can answer it). Only summary fields ride: palette, verdict, intensity, band, the
 * room's two states, tier. Anything absent stays absent.
 */
export function archiveQueryText(persona, context) {
  const c = isObj(context) ? context : {};
  const parts = [`persona ${persona}`];
  if (typeof c.palette === 'string' && c.palette) parts.push(`palette ${c.palette}`);
  if (typeof c.verdict === 'string' && c.verdict) parts.push(`verdict ${c.verdict}`);
  if (typeof c.intensity === 'string' && c.intensity) parts.push(`intensity ${c.intensity}`);
  if (typeof c.band === 'string' && c.band) parts.push(`band ${c.band}`);
  if (isObj(c.room)) {
    if (typeof c.room.lois === 'string' && c.room.lois) parts.push(`cover state ${c.room.lois}`);
    if (typeof c.room.davis === 'string' && c.room.davis) parts.push(`overlap state ${c.room.davis}`);
  }
  if (typeof c.tier === 'string' && c.tier) parts.push(`tier ${c.tier}`);
  if (Number.isFinite(c.keeps)) parts.push(`keeps ${c.keeps}`);
  return parts.join('. ');
}

// ── tags: the same shelf, found without a model ──────────────────────────────────────────────────

/** Bars a show has read flat before motion becomes the question. */
const FLAT_BARS = 4;
const DAVIS_MOMENTS = Object.freeze({ SEEDLING: 'fresh', SIFT: 'stuck', UGLY: 'stuck', STUCK: 'stuck', BLOOM: 'keep' });
// VIBE is his resting face, so it says nothing about this bar.
const LOIS_MOMENTS = Object.freeze({ NOD: 'keep', BURN: 'peak', AWAY: 'quiet' });

/**
 * What the room is asking about, as { tag: weight }, from the same context summary the model gets. 2 is what this bar
 * is about (a moment, or a show gone flat); 1 is only what happens to be on stage. A persona hears its own state, never the other's.
 */
export function contextTags(persona, context) {
  const c = isObj(context) ? context : {};
  const out = {};
  const add = (tag, w) => {
    if (tag) out[tag] = Math.max(out[tag] ?? 0, w);
  };
  const layers = isObj(c.layers) ? c.layers : {};
  if (layers.content > 0) add('marks', 1);
  if (layers.pattern > 0) add('layout', 1);
  if (layers.fx > 0) add('material', 1);
  if (typeof c.palette === 'string' && c.palette) add('color', 1);
  if (isObj(c.canon)) add('looks', 1);
  if (isObj(c.show)) {
    add('audio', 1);
    if (Number.isFinite(c.show.bpm)) add('beat', 1);
    if (c.show.flatBars >= FLAT_BARS) add('motion', 2);
    if (c.show.silent) add('quiet', 2);
  }
  const room = isObj(c.room) ? c.room : {};
  if (persona === 'davis') add(DAVIS_MOMENTS[room.davis], 2);
  if (persona === 'lois') add(LOIS_MOMENTS[room.lois], 2);
  if (c.intensity === 'peak') add('peak', 2);
  if (c.intensity === 'low') add('quiet', 2);
  return out;
}

/** Bars one shake lasts: a phrase, so the notes do not change under a line of thought. */
const TURN_BARS = 8;
/** 0..1 from the seed, the phrase and the entry (FNV-1a); 0 with no turn. */
function shake(turn, id) {
  if (!isObj(turn) || !Number.isFinite(turn.bar)) return 0;
  let h = 0x811c9dc5;
  for (const ch of `${turn.seed ?? 0}|${Math.floor(turn.bar / TURN_BARS)}|${id}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/**
 * The persona's own tagged entries that speak to this room, best first: how many of its tags this bar is about,
 * then how much of the entry fits the room at all (so many tags win nothing by themselves), then shelf order. With a
 * `turn` ({ seed, bar }, the document's seed, not the ask's) the second step is shaken once a phrase, so a long library is read around instead of the same
 * few entries every bar; the same seed and bar always shake it the same way. An entry that shares nothing is left out, never padded in.
 */
export function pickByTags(chunks, persona, context, turn = null) {
  const want = contextTags(persona, context);
  const hits = [];
  (Array.isArray(chunks) ? chunks : []).forEach((chunk, i) => {
    if (!chunk || chunk.persona !== persona || !Array.isArray(chunk.tags)) return;
    const count = (w) => chunk.tags.filter((t) => want[t] === w).length;
    const now = count(2);
    const share = (now + count(1)) / chunk.tags.length;
    if (share > 0) hits.push({ chunk, now, share: share + shake(turn, chunk.id ?? i), i });
  });
  return hits.sort((a, b) => b.now - a.now || b.share - a.share || a.i - b.i);
}

/**
 * The one entry of the persona's own shelf that stands behind a move: { cite, title }, or null. `tags` are the systems the
 * move touches; most tags in common wins, then the entry that is about the fewest other things, then shelf order.
 */
export function entryForMove(chunks, persona, tags) {
  let best = null;
  for (const chunk of Array.isArray(chunks) ? chunks : []) {
    if (!chunk || chunk.persona !== persona || !Array.isArray(chunk.tags)) continue;
    const shared = chunk.tags.filter((t) => tags.includes(t)).length;
    if (!shared) continue;
    const share = shared / chunk.tags.length;
    if (!best || shared > best.shared || (shared === best.shared && share > best.share)) best = { chunk, shared, share };
  }
  return best ? { cite: best.chunk.cite, title: best.chunk.section } : null;
}

/** The entries of the persona's own shelf that fit this room, best first, as { cite, title, tags }; `tags` narrows them, `turn` is pickByTags'. */
export function entriesForRoom(chunks, persona, context, tags, turn = null) {
  return pickByTags(chunks, persona, context, turn)
    .filter((h) => h.chunk.tags.some((t) => tags.includes(t)))
    .map((h) => ({ cite: h.chunk.cite, title: h.chunk.section, tags: h.chunk.tags }));
}

/** Retrieve without a model: the entries whose tags fit the room, inside the same budget and window. */
export function retrieveByTags({ chunks, persona, context, turn = null } = {}) {
  return fitArchiveSnippets(pickByTags(chunks, persona, context, turn), context);
}

// ── ranking + the window: top-k of the persona's OWN shelf, fitted ───────────────────────────────

/**
 * Rank one persona's indexed chunks against a query vector: nearestNeighbours over that persona's
 * chunks only (a persona pulls from its OWN Archive — spec §3), ascending semantic distance,
 * deterministic ties. Chunks without a vector are absent — never ranked by a guess.
 */
export function rankPersonaChunks(queryVector, chunks, persona, { limit = ARCHIVE_MAX_SNIPPETS } = {}) {
  if (!Array.isArray(chunks)) return [];
  const own = [];
  chunks.forEach((chunk, i) => {
    if (chunk && chunk.persona === persona && Array.isArray(chunk.vector)) own.push({ id: i, vector: chunk.vector });
  });
  return nearestNeighbours(queryVector, own, { limit }).map((hit) => ({
    chunk: chunks[hit.id],
    distance: hit.distance,
    similarity: hit.similarity,
  }));
}

/**
 * Fit ranked snippets inside Mind's window: the base context's estimated tokens are spent first;
 * snippets then ride in rank order, whole, while they stay within their own budget and the window —
 * a snippet that does not fit is dropped, never cut mid-thought (chunks are pre-truncated at the
 * snippet cap). Returns [{ cite, text }] in rank order.
 */
export function fitArchiveSnippets(ranked, baseContext, { window = MIND_TOKEN_WINDOW, limit = ARCHIVE_MAX_SNIPPETS, budget = ARCHIVE_ASK_MAX_TOKENS } = {}) {
  let archive = 0;
  let spent = estimateTokens(JSON.stringify(baseContext ?? {}));
  const out = [];
  for (const hit of Array.isArray(ranked) ? ranked : []) {
    if (out.length >= limit) break;
    const chunk = hit && hit.chunk ? hit.chunk : hit;
    if (!isObj(chunk) || typeof chunk.text !== 'string' || !chunk.text) continue;
    const cost = estimateTokens(chunk.text) + estimateTokens(chunk.cite ?? '');
    if (spent + cost > window || archive + cost > budget) continue;
    spent += cost;
    archive += cost;
    out.push({ cite: chunk.cite, text: chunk.text });
  }
  return out;
}

/** Retrieve: rank the persona's chunks for this query vector and fit them into the window. */
export function retrieveSnippets({ chunks, persona, queryVector, baseContext, limit = ARCHIVE_MAX_SNIPPETS } = {}) {
  const ranked = rankPersonaChunks(queryVector, chunks, persona, { limit: Math.max(limit, ARCHIVE_MAX_SNIPPETS) });
  return fitArchiveSnippets(ranked, baseContext, { limit });
}

/**
 * The ask-bound context: with snippets, a shallow copy carrying them under `archive` (the model
 * reads the whole context object — megamindVoice stringifies it, the Apple helper receives it);
 * without, THE SAME OBJECT — the no-model path is byte-identical by construction.
 */
export function withArchiveSnippets(context, snippets) {
  if (!Array.isArray(snippets) || !snippets.length) return context;
  return { ...context, archive: snippets.map((s) => ({ cite: s.cite, text: s.text })) };
}
