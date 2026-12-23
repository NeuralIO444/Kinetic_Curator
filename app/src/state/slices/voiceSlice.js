// Voice state (#280) — curated mode personas + the performer's own shelf.
//
// Built-in flagship voices live in data/voices.js. User voices are the
// operator's kit: captured from the live instrument, persisted in
// localStorage (like the palette library — they outlive any one project and
// are deliberately NOT part of the project document).
//
// Loading a voice never hard-cuts: loadVoice snapshots the current
// effective state and opens a MIX — the live loop renders the interpolated
// blend (see resolveLiveRenderState) until the driver commits the target.

import { STAGE_CONTROLS } from '../../curator/stageMoves.mjs';
import { createGrid } from '../../engine/ca-engine.js';
import { landCalm } from '../../engine/calmFlight.mjs'; // #2925
import { DEFAULT_LAYOUT_PARAMS, validateLayoutParams } from '../../data/layout-modes.js';
import { normalizeHex } from '../../data/palettes.js';
import {
  FLAGSHIP_VOICES,
  resolveVoiceState,
  sanitizeFx,
  captureLiveVoiceState,
  VOICE_SWATCH_COUNT,
} from '../../data/voices.js';
import { pushToUndo, UNDO_KIND_LAYERS } from '../history.js';
import { noteSessionOnly } from '../sessionOnly.mjs';
import { stackOf, expandStack } from '../recipeStack.js'; // #1153: a voice can carry the layer stack
import { EARNED_SLOTS, isEarned, earnedName, earnedCaption, mintEarned, sanitizeEarned } from '../earnedVoices.js';
import { loopClock } from '../../gl/loopClock.js';

export const USER_VOICES_KEY = 'kc:user-voices:v1';
export const MAX_USER_VOICES = 12; // voices the performer made by hand; earned voices have their own four slots (earnedVoices.js)
const handMade = (list) => (list || []).filter((v) => !isEarned(v));

function swatchesN(colors) {
  const clean = (Array.isArray(colors) ? colors : []).map((c) => normalizeHex(c)).filter(Boolean);
  const base = clean.length ? clean : ['#888888'];
  const out = [];
  for (let i = 0; i < VOICE_SWATCH_COUNT; i++) out.push(base[i % base.length]);
  return out;
}

/** Accept only well-formed entries — this data comes from localStorage. */
export function sanitizeUserVoice(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : null;
  if (!id) return null;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 24) : 'VOICE';
  const st = raw.state && typeof raw.state === 'object' ? raw.state : null;
  if (!st) return null;
  const { params } = validateLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, ...(st.params || {}) });
  const pal = st.palette && typeof st.palette === 'object' ? st.palette : {};
  const assetMap =
    st.assets && typeof st.assets === 'object'
      ? Object.fromEntries(
          Object.entries(st.assets)
            .filter(([, v]) => typeof v === 'boolean')
            .slice(0, 400),
        )
      : null;
  // #2522 — a voice whose asset map turns nothing on ({} or all-off) would commit an empty stage: it is 'all'.
  const assets = assetMap && Object.values(assetMap).some(Boolean) ? assetMap : 'all';
  // #1153 — the layer stack an earned voice brings back: refused whole if it does not expand, and bounded in size
  const stack =
    st.stack && JSON.stringify(st.stack).length < 60000 && expandStack(st.stack).ok
      ? JSON.parse(JSON.stringify(st.stack))
      : null;
  const earned = sanitizeEarned(raw.earned);
  return {
    id,
    name,
    ...(earned ? { earned } : {}),
    state: {
      ...(stack ? { stack } : {}),
      params,
      palette: {
        bg: normalizeHex(pal.bg) || '#0a0a0a',
        ink: normalizeHex(pal.ink) || '#f0f0e8',
        swatches: swatchesN(pal.swatches),
      },
      fx: sanitizeFx(st.fx),
      assets,
      blendSeconds: Number.isFinite(st.blendSeconds) && st.blendSeconds > 0 ? Math.min(30, st.blendSeconds) : 2,
    },
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
  };
}

function storage() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readStored() {
  const ls = storage();
  if (!ls) return [];
  try {
    const raw = ls.getItem(USER_VOICES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    const kept = list.map(sanitizeUserVoice).filter(Boolean);
    // #1641: stored voices that no longer read were dropped uncounted;
    // the loss is reported on the shared flag, like every refusal here.
    if (kept.length < list.length) noteSessionOnly();
    return kept;
  } catch {
    noteSessionOnly(); // #1641: a refused or unreadable read is not an empty shelf
    return [];
  }
}

function persist(list) {
  const ls = storage();
  if (!ls) {
    noteSessionOnly();
    return;
  } // #1641: no storage at all is still a refusal worth saying
  try {
    ls.setItem(USER_VOICES_KEY, JSON.stringify(list));
  } catch {
    noteSessionOnly(); // #1641: was console.warn only — the console is not a surface
  }
}

/** Next auto-name: VOICE 01, VOICE 02, … — never reuses a live number. */
export function nextVoiceName(list) {
  let max = 0;
  for (const v of list || []) {
    const m = /^VOICE (\d+)$/.exec(v.name || '');
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `VOICE ${String(max + 1).padStart(2, '0')}`;
}

/** Find a voice definition by id across flagships and the user shelf. */
export function findVoiceDef(id, userVoices) {
  const f = FLAGSHIP_VOICES.find((v) => v.id === id);
  if (f) return { ...f, kind: 'flagship', displayName: f.title }; // #735: title on the face, never the id
  const u = (userVoices || []).find((v) => v.id === id);
  if (u) {
    return {
      id: u.id,
      name: u.name,
      title: u.name,
      kind: 'user',
      displayName: u.name,
      palette: u.state.palette,
      params: u.state.params,
      fx: u.state.fx,
      assets: u.state.assets,
      blendSeconds: u.state.blendSeconds,
      stack: u.state.stack,
      earned: u.earned,
    };
  }
  return null;
}

/**
 * #2508 — the landing, as a pure partial over state: the mix target becomes
 * the committed state in one undo step. Shared by commitVoiceMix (the
 * driver's t=1 landing) and setVoiceMixT (a hand scrub to the end of the
 * road lands the same way — a scrubbed mix must never sit at 100% in limbo).
 * Returns {} when there is nothing landable.
 */
export function landMixPartial(state) {
  const mix = state.voiceMix;
  if (!mix || !mix.to) return {};
  const to = mix.to;
  // a persona's Look lands outside the artist's undo list (#2095); taking it back is the undo beside its move
  const next = mix.skipUndo ? { voiceMix: null } : { ...pushToUndo(state, true) };
  next.layoutParams = { ...to.params };
  // #1153 — an earned voice brings its tracks (PATTERN, FX, extra KC) back with it, as one whole-document undo
  const ex = to.stack ? expandStack(to.stack) : null;
  if (ex && ex.ok)
    Object.assign(next, pushToUndo(state, true, UNDO_KIND_LAYERS), {
      layers: ex.stack.layers,
      activeLayerId: ex.stack.activeLayerId,
      layerSnapshots: ex.stack.layerSnapshots,
    });
  // Voices are catalog-independent (freeform colors), so they always land
  // as an override blob — unchanged from day one. A preset mix (#284-style
  // "morph, don't cut") instead pairs a real catalog id: `to.paletteId` set
  // means land clean (paletteId + no override, byte-identical colors to
  // the blend's endpoint); left undefined, this is a no-op for voices.
  if (to.paletteId) {
    next.paletteId = to.paletteId;
    next.paletteOverrides = null;
    next.paletteLocks = {};
  } else if (to.paletteId === undefined) {
    next.paletteOverrides = {
      bg: to.palette.bg,
      ink: to.palette.ink,
      swatches: [...to.palette.swatches],
    };
  }
  // to.paletteId === null: the mix didn't touch color (a preset with no
  // palette pairing) — leave paletteId/paletteOverrides exactly as they
  // are, so a plain composition swap doesn't freeze the current colors
  // into a stray override.
  const toAssets = to.assets === 'all' || !Object.values(to.assets || {}).some(Boolean) ? 'all' : to.assets;
  if (toAssets === 'all') {
    // #2522 — 'all' over a null/empty live map stays null (the resolver's "everything"); {} would be an empty whitelist.
    const keys = Object.keys(state.enabledAssets || {});
    next.enabledAssets = keys.length ? Object.fromEntries(keys.map((k) => [k, true])) : null;
  } else {
    next.enabledAssets = { ...to.assets };
  }
  // A user voice captured while on the cellular engine restores its grid.
  if (to.params.mode === 'ca' && !state.caGrid) next.caGrid = createGrid(40, 28, state.seed);
  next.voiceMix = null;
  next.activeVoiceId = mix.targetVoiceId || null;
  return next;
}

export const createVoiceSlice = (set) => ({
  userVoices: readStored(),
  /** null | { from, to, t, durationMs, auto, startedAt, presentedAt, targetVoiceId, targetName } */
  voiceMix: null,
  /** Voice id whose chip is lit — cleared the moment hands touch a param. */
  activeVoiceId: null,

  /**
   * Drop the needle on a voice: snapshot the current effective state and
   * open a MIX toward the target. The live loop renders the blend; the
   * driver commits when t reaches 1. Retargeting mid-mix re-snapshots from
   * the in-flight blend, so chains stay smooth.
   */
  loadVoice: (voiceId) =>
    set((state) => {
      const def = findVoiceDef(voiceId, state.userVoices);
      if (!def) return {};
      const to = resolveVoiceState(def);
      // #2925: a factory voice is a press on its mode; a voice the performer kept flies as it was kept
      if (def.kind === 'flagship') to.params = landCalm(to.params);
      // the chip stays lit while DAVIS eases a stage control (persona plan step 5), so a tap on it may have something to do
      const moved = STAGE_CONTROLS.some(
        ({ key }) => to.params?.[key] !== undefined && to.params[key] !== state.layoutParams[key],
      );
      if (state.activeVoiceId === voiceId && !state.voiceMix && !moved) return {};
      const from = captureLiveVoiceState(state);
      const durationMs = Math.max(200, (to.blendSeconds || 2) * 1000);
      return {
        voiceMix: {
          from,
          to,
          t: 0,
          durationMs,
          auto: true,
          // #806: MIX dissolve is a must-loop performer — stamp in loop ms
          // (useVoiceMixDriver reads loopClock.ms), never wall clock.
          startedAt: loopClock.ms,
          // #1935: the bounded-crawl ceiling's stamp — presented wall ms
          // (loopClock.presentedMs, liveLoop's rAF-delta accumulation), the
          // sibling of startedAt on the audience's clock.
          presentedAt: loopClock.presentedMs,
          targetVoiceId: voiceId,
          targetName: def.displayName || def.name || voiceId,
        },
        activeVoiceId: voiceId,
      };
    }),

  /**
   * Scrub the MIX position by hand — pauses the auto-advance.
   * #2508 — the ends of the road resolve the mix instead of leaving it in
   * limbo: scrubbing to 1 lands the target (the same one-undo-step landing
   * as the driver's commit), and scrubbing back to 0 bails out to the
   * committed state (the same result as ✕). A mid-road scrub still holds
   * exactly where the hand leaves it — the scrub-hold law stands; what
   * changed is that the bar now says so (MixBar's status line) and the
   * road's ends are exits, not shelves.
   */
  setVoiceMixT: (t) =>
    set((state) => {
      const mix = state.voiceMix;
      if (!mix) return {};
      const nt = Math.min(1, Math.max(0, Number(t) || 0));
      if (nt >= 1) {
        const landed = landMixPartial(state);
        // A mix with nothing landable must still not sit at 100%: bail.
        return Object.keys(landed).length ? landed : { voiceMix: null, activeVoiceId: null };
      }
      if (nt <= 0) return { voiceMix: null, activeVoiceId: null };
      if (Math.abs(nt - mix.t) < 0.001) return {};
      return { voiceMix: { ...mix, t: nt, auto: false } };
    }),

  /**
   * Driver tick — advances the MIX position without touching `auto`.
   * The driver calls this (not setVoiceMixT) so its own writes don't
   * pause the auto-advance it is driving.
   */
  advanceVoiceMix: (t) =>
    set((state) => {
      const mix = state.voiceMix;
      if (!mix) return {};
      const nt = Math.min(1, Math.max(0, Number(t) || 0));
      if (Math.abs(nt - mix.t) < 0.001) return {};
      return { voiceMix: { ...mix, t: nt } };
    }),

  /** Resume the auto-advance from the scrubbed position. */
  resumeVoiceMix: () =>
    set((state) => {
      const mix = state.voiceMix;
      if (!mix || mix.auto) return {};
      return {
        // #806: MIX dissolve is a must-loop performer — re-anchor in loop ms,
        // preserving the scrubbed position, never wall clock.
        // #1935: the presented stamp re-anchors in lockstep, so a resumed
        // mix gets a fresh bounded-crawl budget from the resume point.
        voiceMix: {
          ...mix,
          auto: true,
          startedAt: loopClock.ms - mix.t * mix.durationMs,
          presentedAt: loopClock.presentedMs - mix.t * mix.durationMs,
        },
      };
    }),

  /** Bail out of a mix — the committed state is untouched. */
  cancelVoiceMix: () =>
    set((state) => {
      if (!state.voiceMix) return {};
      return { voiceMix: null, activeVoiceId: null };
    }),

  /**
   * Land the mix: the target becomes the committed state in one undo step.
   * Called by the driver at t=1.
   */
  commitVoiceMix: () => set((state) => landMixPartial(state)),

  /**
   * The + chip: capture the current live state as a new user voice.
   * Returns {} when the shelf is full — the UI disables + at the cap.
   */
  captureUserVoice: () =>
    set((state) => {
      if (handMade(state.userVoices).length >= MAX_USER_VOICES) return {};
      const entry = sanitizeUserVoice({
        id: `uv-${Date.now().toString(36)}`,
        name: nextVoiceName(state.userVoices),
        state: captureLiveVoiceState(state),
        createdAt: Date.now(),
      });
      if (!entry) return {};
      const userVoices = [...state.userVoices, entry];
      persist(userVoices);
      // Capturing doesn't switch voices — it shelves what you're hearing.
      return { userVoices };
    }),

  renameUserVoice: (id, name) =>
    set((state) => {
      if (isEarned(state.userVoices.find((v) => v.id === id))) return {}; // a find is frozen history (rule 9)
      const clean = typeof name === 'string' ? name.trim().slice(0, 24) : '';
      if (!clean) return {};
      const userVoices = state.userVoices.map((v) => (v.id === id ? { ...v, name: clean } : v));
      persist(userVoices);
      return { userVoices };
    }),

  /** Long-press: overwrite the chip with the current live state. */
  overwriteUserVoice: (id) =>
    set((state) => {
      const target = state.userVoices.find((v) => v.id === id);
      if (!target || isEarned(target)) return {}; // a find is never overwritten
      const nextState = captureLiveVoiceState(state);
      const userVoices = state.userVoices
        .map((v) =>
          v.id === id ? sanitizeUserVoice({ id: v.id, name: v.name, state: nextState, createdAt: v.createdAt }) : v,
        )
        .filter(Boolean);
      persist(userVoices);
      return { userVoices };
    }),

  /**
   * #1063 — replace the shelf from an imported bundle. Same sanitizer and cap as
   * the localStorage reader (a file is a trust boundary), same persistence. A
   * value that is not a list is ignored, so a refused bundle part can never wipe
   * the shelf (the importShelf precedent in davisSlice). A voice that is no
   * longer on the shelf stops being the active one.
   */
  importUserVoices: (list) => {
    if (!Array.isArray(list)) return null;
    const clean = list.map(sanitizeUserVoice).filter(Boolean);
    const userVoices = [...handMade(clean).slice(0, MAX_USER_VOICES), ...clean.filter(isEarned).slice(0, EARNED_SLOTS)];
    persist(userVoices);
    set((state) => {
      const next = { userVoices };
      if (state.activeVoiceId && !userVoices.some((v) => v.id === state.activeVoiceId)) next.activeVoiceId = null;
      return next;
    });
    return userVoices.length; // #1064 — what landed (after the cap), for the result line
  },

  /**
   * #1153 — the triad mints a voice from a find: a keep after a run of the artist's own rolls (Davis's BLOOM). Shelves
   * the live scene, with its layer stack and the roll count. A shallower find than a full shelf's shallowest, a repeat,
   * or fewer than EARNED_MIN_ROLLS rolls changes nothing.
   */
  mintEarnedVoice: ({ rolls, at } = {}) =>
    set((state) => {
      const createdAt = Number.isFinite(at) ? at : Date.now(); // a stamp for the shelf, not a clock the sim reads
      const stack = stackOf(state);
      const entry = sanitizeUserVoice({
        id: `ev-${(state.seed >>> 0).toString(16)}-${Math.floor(Number(rolls) || 0)}`,
        name: earnedName(state),
        state: { ...captureLiveVoiceState(state), ...(stack ? { stack } : {}) },
        earned: {
          rolls,
          at: createdAt,
          caption: earnedCaption({ rolls, count: state.layoutParams && state.layoutParams.count, seed: state.seed }),
        },
        createdAt,
      });
      if (!entry) return {};
      const out = mintEarned(state.userVoices, entry);
      if (!out.minted) return {};
      persist(out.list);
      return { userVoices: out.list };
    }),

  deleteUserVoice: (id) =>
    set((state) => {
      const userVoices = state.userVoices.filter((v) => v.id !== id);
      if (userVoices.length === state.userVoices.length) return {};
      persist(userVoices);
      const next = { userVoices };
      if (state.activeVoiceId === id) next.activeVoiceId = null;
      return next;
    }),
});
