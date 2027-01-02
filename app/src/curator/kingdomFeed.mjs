// kingdomFeed.mjs — #3086 slice 1: backstage kc-news/1 classifier.
//
// Spec: docs/design/kingdom-news-log-spec-2026-12-23.md (§1, §2.1, §2.4, §3, §9, §12).
// Pure, deterministic, zero clock, zero store/setter imports, zero queenView imports.
// Slices 2–6 (missing emissions, RULE announcements, readership, Director NEWS fold,
// dealt prompts, panel surface) are out of scope here; nothing surfaces yet.
import { Events } from '../composition/eventBus.js';
import { describeOp } from './mindConduct.js';

export const KINGDOM_NEWS_SCHEMA = 'kc-news/1';
export const KINGDOM_FEED_MAX = 60;
export const KINGDOM_KINDS = Object.freeze(['news', 'rule', 'story']);

const PUBLIC_STORY_ACTORS = new Set(['davis', 'lois', 'escher', 'interlock', 'room', 'stage']);

const normalizeMeta = (meta) => {
  const m = meta && typeof meta === 'object' ? meta : {};
  return {
    seq: Number.isInteger(m.seq) ? m.seq : null,
    bar: Number.isInteger(m.bar) ? m.bar : null,
    beat: Number.isInteger(m.beat) ? m.beat : null,
    cause: typeof m.cause === 'string' || Number.isFinite(m.cause) ? m.cause : null,
  };
};

const verdictText = (verdict) => `— the room, ${verdict === 'THE ROOM' ? 'working' : verdict.toLowerCase()} —`;

const cleanStr = (v, maxLen = 64) => {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s.slice(0, maxLen) : null;
};

const scalarReferentOf = (beatObj) => {
  const r = beatObj.referent;
  if (typeof r === 'string') return cleanStr(r, 64);
  if (r && typeof r === 'object' && !Array.isArray(r)) {
    // Public scalar referent keys from storyState.js only; never read `r.evidence` (suspicion milestones).
    for (const k of ['topic', 'loreId', 'paletteId', 'scalar']) {
      const s = cleanStr(r[k], 64);
      if (s) return s;
    }
  }
  return cleanStr(beatObj.topic, 64);
};

/** True only for promoted story-machine moments (§2.4); ordinary beats and suspicion milestones stay backstage. */
export function isPromotedStoryBeat(beat) {
  if (!beat || typeof beat !== 'object') return false;
  if (beat.kind === 'milestone') return false;
  if (beat.promoted === true) return true;
  if (beat.kind === 'promotion' || beat.kind === 'grudge' || beat.kind === 'truce' || beat.kind === 'reversal')
    return true;
  if (beat.kind === 'callback' && (beat.form === 'onthisday' || beat.form === 'grudge')) return true;
  return false;
}

/**
 * Pure classifier for carried §2.1 NEWS bus events into `kc-news/1` records.
 * Uncarried Slice-2 events (new seed, governor shed, arrival, departure), unknown
 * events, and any non-public / queen-sourced payloads return null.
 */
export function classifyNewsEvent(event, payload, meta = {}, prevState = null) {
  const p = payload && typeof payload === 'object' ? payload : null;
  const { seq, bar, beat, cause } = normalizeMeta(meta);

  if (event === Events.DICE_CAST) {
    const n = p && Array.isArray(p.assetIds) ? p.assetIds.length : 0;
    return {
      schema: KINGDOM_NEWS_SCHEMA,
      seq,
      bar,
      beat,
      kind: 'news',
      actor: 'room',
      subject: 'stage',
      fact: { event: 'dice_cast', n },
      text: n > 0 ? `crown landed · ${n}` : 'crown landed',
      cause,
    };
  }

  if (event === Events.DIRECTOR_ROOM) {
    const verdict = cleanStr(p && p.verdict, 64);
    if (!verdict) return null;
    const intensity = cleanStr(p.intensity, 32);
    const phase = cleanStr(p.phase, 32);
    const last = prevState && prevState.lastRoom;
    if (last && last.verdict === verdict && last.intensity === intensity && last.phase === phase) return null;
    return {
      schema: KINGDOM_NEWS_SCHEMA,
      seq,
      bar,
      beat,
      kind: 'news',
      actor: 'room',
      subject: 'room',
      fact: { event: 'director_room', verdict, intensity, phase },
      text: verdictText(verdict),
      cause,
    };
  }

  if (event === Events.MIND_ROUTE) {
    if (!p) return null;
    // Hard §3.3 wall: reject any non-public / queen / whitespace-only persona attribution on MIND_ROUTE.
    let subject = 'stage';
    if (p.persona != null) {
      if (typeof p.persona !== 'string' || !PUBLIC_STORY_ACTORS.has(p.persona)) return null;
      subject = p.persona;
    }
    if (p.status === 'applied') {
      const desc = cleanStr(describeOp(p.op), 120);
      if (!desc) return null;
      const outcome = p.op && p.op.op === 'param' ? 'moved' : 'landed';
      return {
        schema: KINGDOM_NEWS_SCHEMA,
        seq,
        bar,
        beat,
        kind: 'news',
        actor: 'room',
        subject,
        fact: { event: 'mind_route', outcome, desc },
        text: `${outcome === 'moved' ? 'stage moved' : 'route landed'} · ${desc}`,
        cause,
      };
    }
    if (p.status === 'dropped') {
      const desc = cleanStr(describeOp(p.op), 120);
      const reason = cleanStr(p.reason, 80) || desc || 'no reason given';
      return {
        schema: KINGDOM_NEWS_SCHEMA,
        seq,
        bar,
        beat,
        kind: 'news',
        actor: 'room',
        subject,
        fact: { event: 'mind_route', outcome: 'dropped', reason },
        text: `route dropped · ${reason}`,
        cause,
      };
    }
    return null;
  }

  if (event === Events.BLOOM) {
    const rolls = p && Number.isFinite(p.rolls) && p.rolls >= 0 ? Math.floor(p.rolls) : null;
    return {
      schema: KINGDOM_NEWS_SCHEMA,
      seq,
      bar,
      beat,
      kind: 'news',
      actor: 'room',
      subject: 'voice',
      fact: rolls !== null ? { event: 'bloom', rolls } : { event: 'bloom' },
      text: rolls !== null ? `bloom · a voice earned after ${rolls} rolls` : 'bloom · a voice earned',
      cause,
    };
  }

  if (event === Events.MIND_DECISION) {
    // Hard §3.3 wall: only public verdict/burn decisions by 'lois' are classified.
    // All other personas and any `reply.lean` payload are ignored unconditionally.
    if (!p || p.persona !== 'lois' || !p.reply || typeof p.reply !== 'object') return null;
    const r = p.reply;
    if (r.state && r.state.id === 'BURN') {
      return {
        schema: KINGDOM_NEWS_SCHEMA,
        seq,
        bar,
        beat,
        kind: 'news',
        actor: 'room',
        subject: 'show',
        fact: { event: 'verdict', persona: 'lois', target: 'show', delta: -0.25, burn: true },
        text: 'verdict · lois burned the show',
        cause,
      };
    }
    if (r.critique && typeof r.critique.target === 'string' && Number.isFinite(r.critique.delta)) {
      const target = cleanStr(r.critique.target, 40);
      if (!target) return null;
      const rounded = Math.round(r.critique.delta * 1000) / 1000;
      const delta = rounded === 0 ? 0 : rounded;
      return {
        schema: KINGDOM_NEWS_SCHEMA,
        seq,
        bar,
        beat,
        kind: 'news',
        actor: 'room',
        subject: target,
        fact: { event: 'verdict', persona: 'lois', target, delta, burn: false },
        text: `verdict · lois ${delta >= 0 ? '+' : ''}${delta.toFixed(2)} on ${target}`,
        cause,
      };
    }
    return null;
  }

  if (event === Events.KEEP_ADD) {
    const keep = p && p.keep;
    if (!keep || typeof keep !== 'object' || Array.isArray(keep)) return null;
    const rawSeed = keep.seed;
    const validSeed =
      (typeof rawSeed === 'number' && Number.isFinite(rawSeed)) ||
      (typeof rawSeed === 'string' && rawSeed.trim() !== '' && Number.isFinite(Number(rawSeed)));
    if (!validSeed) return null;
    const seed = Number(rawSeed) >>> 0;
    const palette = cleanStr(keep.config && keep.config.palette && keep.config.palette.id, 64);
    return {
      schema: KINGDOM_NEWS_SCHEMA,
      seq,
      bar,
      beat,
      kind: 'news',
      actor: 'artist',
      subject: 'take',
      fact: palette ? { event: 'keep', seed, palette } : { event: 'keep', seed },
      text: palette ? `keep · seed ${seed} · ${palette}` : `keep · seed ${seed}`,
      cause,
    };
  }

  return null;
}

/**
 * Pure classifier for promoted story-machine beats (§2.4 & §9).
 * `cites` is strictly an explicit citation into the cross-session book; omitting it
 * yields the exact same `fact` and `text`, byte for byte.
 */
export function classifyStoryBeat(beatObj, meta = {}, opts = null) {
  if (!isPromotedStoryBeat(beatObj)) return null;
  const beatKind = cleanStr(beatObj.kind, 32);
  if (!beatKind) return null;
  const { seq, bar, beat, cause } = normalizeMeta(meta);
  let persona = null;
  if (beatObj.persona != null) {
    if (typeof beatObj.persona !== 'string' || !PUBLIC_STORY_ACTORS.has(beatObj.persona)) return null;
    persona = beatObj.persona;
  }
  const fact = {
    beatKind,
    persona: persona || 'room',
    form: cleanStr(beatObj.form, 32) || 'plain',
    referent: scalarReferentOf(beatObj),
  };
  const text = fact.referent
    ? `story · ${fact.beatKind} (${fact.persona}/${fact.form}) · ${fact.referent}`
    : `story · ${fact.beatKind} (${fact.persona}/${fact.form})`;
  const cites = opts && typeof opts === 'object' ? opts.cites : null;
  const validBook =
    cites && typeof cites === 'object' ? (Number.isFinite(cites.book) ? cites.book : cleanStr(cites.book, 64)) : null;
  const validEntry = cites && typeof cites === 'object' ? cleanStr(cites.entry, 64) : null;
  const validCites = validBook !== null && validEntry ? { book: validBook, entry: validEntry } : null;

  return {
    schema: KINGDOM_NEWS_SCHEMA,
    seq,
    bar,
    beat,
    kind: 'story',
    actor: 'room',
    subject: fact.persona,
    fact,
    text,
    cause,
    ...(validCites ? { cites: validCites } : {}),
  };
}

/** Backstage bounded ring-buffer window with change-only room dedup and ≤1 STORY/bar budget. */
export function createKingdomFeed(max = KINGDOM_FEED_MAX) {
  const cap = Number.isInteger(max) && max > 0 ? max : KINGDOM_FEED_MAX;
  const rows = [];
  const publishedStoryBars = new Set();
  let lastRoom = null;

  const append = (rec) => {
    rows.push(rec);
    if (rows.length > cap) rows.splice(0, rows.length - cap);
    return rec;
  };

  return {
    pushEvent(event, payload, meta = {}) {
      const rec = classifyNewsEvent(event, payload, meta, { lastRoom });
      if (!rec) return null;
      if (event === Events.DIRECTOR_ROOM) {
        lastRoom = { verdict: rec.fact.verdict, intensity: rec.fact.intensity, phase: rec.fact.phase };
      }
      return append(rec);
    },
    pushStoryBeat(beatObj, meta = {}, opts = {}) {
      const rec = classifyStoryBeat(beatObj, meta, opts);
      if (!rec) return null;
      if (Number.isInteger(rec.bar)) {
        if (publishedStoryBars.has(rec.bar)) return null;
        publishedStoryBars.add(rec.bar);
      }
      return append(rec);
    },
    records: () => rows.slice(),
    depth: () => rows.length,
    clear() {
      rows.length = 0;
      publishedStoryBars.clear();
      lastRoom = null;
    },
  };
}

/** Pure deterministic fold over a recorded take's event + story-beat entries (§9 & §12). */
export function foldTakeToKingdomLog(entries, { max = KINGDOM_FEED_MAX, includeBookCites = true } = {}) {
  const feed = createKingdomFeed(max);
  if (!Array.isArray(entries)) return [];
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    if (e.type === 'event') feed.pushEvent(e.event, e.payload, e.meta);
    else if (e.type === 'story') {
      feed.pushStoryBeat(e.beat, e.meta, includeBookCites ? { cites: e.cites ?? null } : { cites: null });
    }
  }
  return feed.records();
}
