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

/** True only for promoted story-machine moments (§2.4); ordinary beats stay backstage. */
export function isPromotedStoryBeat(beat) {
  if (!beat || typeof beat !== 'object') return false;
  if (beat.promoted === true) return true;
  if (beat.kind === 'grudge' || beat.kind === 'truce' || beat.kind === 'reversal') return true;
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
    if (!p || typeof p.verdict !== 'string' || !p.verdict) return null;
    const verdict = p.verdict;
    const intensity = typeof p.intensity === 'string' && p.intensity ? p.intensity : null;
    const phase = typeof p.phase === 'string' && p.phase ? p.phase : null;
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
    const subject = typeof p.persona === 'string' && p.persona ? p.persona : 'stage';
    if (p.status === 'applied') {
      const desc = describeOp(p.op);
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
      const desc = describeOp(p.op);
      const rawReason = typeof p.reason === 'string' ? p.reason.trim() : '';
      const reason = rawReason ? rawReason.slice(0, 80) : desc || 'no reason given';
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
    const rolls = p && Number.isFinite(p.rolls) ? Math.floor(p.rolls) : null;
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
      const target = r.critique.target.trim().slice(0, 40);
      if (!target) return null;
      const delta = Math.round(r.critique.delta * 1000) / 1000;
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
    if (!keep || typeof keep !== 'object' || !Number.isFinite(Number(keep.seed))) return null;
    const seed = Number(keep.seed) >>> 0;
    const rawPal = keep.config && keep.config.palette && keep.config.palette.id;
    const palette = typeof rawPal === 'string' && rawPal ? rawPal : null;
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
export function classifyStoryBeat(beatObj, meta = {}, { cites = null } = {}) {
  if (!isPromotedStoryBeat(beatObj)) return null;
  const { seq, bar, beat, cause } = normalizeMeta(meta);
  let persona = null;
  if (beatObj.persona != null) {
    if (typeof beatObj.persona !== 'string' || !PUBLIC_STORY_ACTORS.has(beatObj.persona)) return null;
    persona = beatObj.persona;
  }
  const fact = {
    beatKind: String(beatObj.kind),
    persona: persona || 'room',
    form: typeof beatObj.form === 'string' && beatObj.form ? beatObj.form.slice(0, 32) : 'plain',
    referent:
      typeof beatObj.referent === 'string' && beatObj.referent.trim() ? beatObj.referent.trim().slice(0, 64) : null,
  };
  const text = fact.referent
    ? `story · ${fact.beatKind} (${fact.persona}/${fact.form}) · ${fact.referent}`
    : `story · ${fact.beatKind} (${fact.persona}/${fact.form})`;
  const validCites =
    cites &&
    typeof cites === 'object' &&
    (typeof cites.book === 'string' || Number.isFinite(cites.book)) &&
    typeof cites.entry === 'string' &&
    cites.entry.trim()
      ? { book: cites.book, entry: cites.entry.trim().slice(0, 64) }
      : null;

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
