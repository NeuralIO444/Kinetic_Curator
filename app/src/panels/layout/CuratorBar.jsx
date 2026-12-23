// Curator bar — the taste-guided re-roll over unlocked params.
// Rolls CURATE_CANDIDATES scenes, keeps the curator engine's pick.
// The taste popup (left of the Curator button) chooses which persona
// tastes the candidates ("off" = DICE, an honest dice roll) — #2050: the
// judge is labeled by its job (TASTE); VOICE names the costume deck only.
// The hint always says who picked. #716: lives in the top bar (global verb), so it reads its own
// state and the hint rides the Curator button's tooltip. The looks popup (#735: Looks, never "presets", on the face) (also left of Curator) applies a named,
// complete scene directly — a different action from taste-biased random.
import { useEffect, useMemo, useRef, useState } from 'react';
import { emit, on, Events } from '../../composition/eventBus.js';
import { getActiveCurator, curatorHint } from '../../curator/curate.js';
import { swapWords } from '../../state/effectSwap.mjs';
import { useStore } from '../../state/store.js';
import { getRenderProfile } from '../../curator/renderProfiles.js';
import { curatePaletteTarget } from '../../curator/curatePalette.mjs';
import { getPhase } from '../../curator/phase.js';
import { getPresetsByGroup } from '../../data/presets.js';
import { voiceOptions, getActivePersonaId, setActivePersona } from '../../curator/taste.js';
import { getLoisVerdictParts } from '../../curator/loisRank.js';
import { getPersonaTaste } from '../../curator/personaTastes.js';
import { verdictDetent, voiceBreathS, voiceLevel, litPills, tasterReadout } from '../../curator/topbarTaste.mjs';
import { loisActivity } from '../../curator/loisActivity.js';
import { KineticButton } from './KineticButton.jsx';
import { ChapterCard } from './ChapterCard.jsx';
import { chapterDeckReadout } from '../../state/chapterWalk.mjs';
import { notchLabel } from '../../state/chapterNarrow.mjs'; // #1857: the funnel's label (BOOK S4)
import { dealableRecords } from '../../state/rollPool.mjs';
import { ASSETS } from '../../data/assets/index.js';
import { ExpandLabel } from '../../components/ExpandLabel.jsx';
import { useTapOpen } from '../../hooks/useTapOpen.js';
import { useColdOpen } from '../../hooks/useColdOpen.js';
import { TAP_PULSE_MS } from '../../hooks/coldOpen.mjs';
import { useInvite } from '../../hooks/useInvite.js';
import { BeatButton } from '../../components/BeatButton.jsx';
import { SCOPE_LABEL, sanitizeScope, nextScope, deckReadout } from '../../state/kineticScope.mjs';

// #1772 — what each START state means, for the pill's tooltip (deadpan: the label is ≤4 chars, the tooltip explains).
const SCOPE_HINT = {
  off: 'launch opens on the factory scene; taps deal the original 33 looks, 19 voices and the curated shape sets.',
  weak: 'launch deals a look + voice; taps add shapes from the whole library, same 33 looks and 19 voices.',
  med: 'launch deals a look + voice; taps reach the whole library, all 64 looks and all 64 voices.',
  koz: 'Kinetic Operation Zone — launch is one full wild roll; everything at full width, and hammering KIN breaks into chaos.',
};

export function CuratorBar() {
  const composition = useStore((s) => s.layoutParams.composition);
  useStore((s) => s.curatePress); // re-read the LOIS line after a pick
  // #1918: HOLD (lockedParams.fieldForm) is the poem row's own signal, not a param lock (DS rule 5)
  const lockCount = useStore(
    (s) => Object.entries(s.lockedParams || {}).filter(([k, v]) => v && k !== 'fieldForm').length,
  );
  const armedMode = useStore((s) => s.armedMode);
  const armedMotion = useStore((s) => s.armedMotion);
  const keepsCount = useStore((s) => s.keeps?.length ?? 0);
  const favoritesCount = useStore((s) => s.favorites?.length ?? 0);
  const [voice, setVoice] = useState(getActivePersonaId() ?? 'off');
  // #1122 — the look this button applied; dirty = composition moved since.
  const [appliedLook, setAppliedLook] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  // #1103 — LOOKS and TASTE rest as [L] / [T]. Once opened to the full word they cool down to a
  // 3-letter form ([LOK] / [TAS]) for the rest of the session: a button you have used stays more readable.
  const [looksUsed, setLooksUsed] = useState(false);
  const [voiceUsed, setVoiceUsed] = useState(false);
  const looksTap = useTapOpen();
  const voiceTap = useTapOpen();
  const curTap = useTapOpen();
  const cold = useColdOpen(); // #1103 — [KINETIC] and [CURATOR] show their full names for the first ~2 s
  const wrapRef = useRef(null);
  const presetWrapRef = useRef(null);
  useStore((s) => s.tasteRev); // #762: re-resolve the engine when a taste is imported/cleared
  const curator = getActiveCurator();
  const chainFallback = useStore((s) => s.curateChainFallback);
  const swapLine = useStore((s) => swapWords(s.kineticNudge, s.layers)); // #2707: "swapped tear for bloom"
  const hint = `${curatorHint(curator, { chainFallback })}${swapLine ? ` · ${swapLine}` : ''}`;
  const presetGroups = useMemo(() => getPresetsByGroup(), []);
  // #946 — START: CHAOS / FIXED. What a cold launch opens on: one full
  // wild roll (default), or the deterministic factory opener for
  // performance situations that need a known first frame.
  const scope = sanitizeScope(useStore((s) => s.startupMode)); // #1772 — OFF / WEAK / MED / KOZ
  const readout = deckReadout(scope);
  // #1855 — inside a chapter, the honest readout is what a tap can reach in THERE: the landed chapter's
  // deck ∩ the scope deck (at the scope its deals are made — chapterWalk.mjs). No chapter, plain scope.
  const chapterId = useStore((s) => s.kineticChapterId);
  const customAssets = useStore((s) => s.customAssets);
  const chapterReadout = useMemo(
    () => (chapterId ? chapterDeckReadout(chapterId, scope, { records: dealableRecords(ASSETS, customAssets) }) : null),
    [chapterId, scope, customAssets],
  );
  // #1857 — the funnel's label (BOOK S4): while a settled board's narrowing stands in this chapter,
  // the chapter span names the notch — chapter at 0, chapter · genre keyword at 1, the anchor
  // artist's own name at 2 — so the board says which job CURATOR is doing (D3, Matt 2026-10-31).
  // The digits above stay the chapter deck readout: they are the START scope's contract (what a
  // KINETIC tap can reach), not the funnel's.
  const kineticNotch = useStore((s) => s.kineticNotch);
  const notchText =
    kineticNotch && chapterReadout && kineticNotch.chapterId === chapterId
      ? (notchLabel(kineticNotch)?.text ?? null)
      : null;

  // #1103 — every Curator roll (the button, and anything else that emits LAYOUT_CURATE) flashes CURATOR's full
  // name, then it cools down. Subscribed to the event, not the click, so a roll from anywhere is acknowledged.
  const pulseCurator = curTap.pulse;
  const [curShimmer, curUsed] = useInvite('curator'); // #1103 — same sheen as KINETIC, until it is pressed
  useEffect(
    () =>
      on(Events.LAYOUT_CURATE, () => {
        pulseCurator(TAP_PULSE_MS);
        curUsed();
      }),
    [pulseCurator, curUsed],
  );

  // Close either popup on outside click or Escape.
  useEffect(() => {
    if (!menuOpen && !presetMenuOpen) return undefined;
    const onDown = (e) => {
      if (menuOpen && wrapRef.current && !wrapRef.current.contains(e.target)) setMenuOpen(false);
      if (presetMenuOpen && presetWrapRef.current && !presetWrapRef.current.contains(e.target))
        setPresetMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setPresetMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen, presetMenuOpen]);

  const pickPreset = (p) => {
    emit(Events.LAYOUT_PRESET, p);
    setAppliedLook({ id: p.id, name: p.name }); // #1122 — L tracks what it applied
    setPresetMenuOpen(false);
  };

  const pickVoice = (id) => {
    setActivePersona(id === 'off' ? null : id);
    setVoice(id === 'off' ? 'off' : (getActivePersonaId() ?? 'off'));
    setMenuOpen(false);
  };
  const voices = voiceOptions();
  const activeAlias = voice === 'off' ? 'off' : (voices.find((p) => p.id === voice)?.alias ?? voice);
  // #2050 — the TASTE readout: the standing taster's id, resolved from the
  // same persona standing the pick itself uses (taste.js, above) — or DICE
  // when off, because off honestly means a uniform dice pick.
  // #2383 (R6 callsign sweep): the readout names the taster by callsign, never by id — the id is data.
  const tasterId = tasterReadout(voice);
  const taster = tasterId === 'lois' ? 'cover' : tasterId === 'davis' ? 'overlap' : tasterId;
  const tasterFull = voice === 'off' ? 'dice' : activeAlias;
  // #1588 — LOIS's verdict line no longer renders here; it rides the footer ticker in his slot
  // (components/LoisPill.jsx). The pick record stays in the Curator button's tooltip, via the hint.
  // #1122 — affective grammar derivations. Every one traces to a real signal:
  const lookState = !appliedLook ? 'none' : composition === appliedLook.id ? 'clean' : 'dirty';
  const lookName = appliedLook?.name ?? '';
  const voiceOn = voice !== 'off';
  const driftW = voiceOn ? getPersonaTaste(voice)?.weights?.drift : undefined;
  const breathS = voiceBreathS(driftW);
  // #1122: V breathes only after the voice rolled, then decays to still. Read the honest feed once a second.
  const [voiceLvl, setVoiceLvl] = useState(0);
  useEffect(() => {
    if (!voiceOn) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mirror of the feed, read on mount and each second
      setVoiceLvl(0);
      return undefined;
    }
    const tick = () => setVoiceLvl(voiceLevel(loisActivity.snapshot().lastRollAgoMs));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [voiceOn]);
  const curDetent = voice === 'lois' ? verdictDetent(getLoisVerdictParts()) : 0;
  const armed = armedMode != null || armedMotion != null;
  // Precedence keeps the bar quiet: CUR > locks > V > L; over the cap, the
  // lowest-precedence lit accents go subdued. (KIN heat and the ◆ diamond
  // manage their own decay/silence in their components.)
  const lit = litPills({ cur: curDetent > 0, locks: lockCount > 0, voice: voiceOn, look: lookState !== 'none' });
  // An accent that is lit but lost the precedence cut renders subdued.
  const subdued = (key, isLit) => (isLit && !lit.has(key) ? 'true' : undefined);

  const onCurate = () => {
    // #1365 — judge the press by the phase it was made in (read before the roll lands).
    const phase = getPhase();
    emit(Events.LAYOUT_CURATE);
    emit(Events.ROLL_GUARD, { kind: 'curate' }); // #1107: look at the frame it landed
    // The persona brings its palette in explore (and before any phase): switch
    // the global palette to the profile's catalog entry. Refine keeps the
    // palette being settled (#1365). Skipped when already there — repeat
    // presses don't wipe swatch overrides or stack undo entries. "off" never
    // touches the palette.
    const st = useStore.getState();
    const target = curatePaletteTarget({
      phase,
      profile: getRenderProfile(getActivePersonaId()),
      paletteId: st.paletteId,
      artistChose: !!st.paletteChosen,
      seed: st.seed,
      seedOffsets: st.seedOffsets,
    });
    if (target) st.setPaletteId(target);
  };

  // #1122 — the lock pill: its own bordered pill now (mockup ■ slot; BEAT owns
  // "b" in the app). A real button only when armed (tap to disarm); otherwise
  // a quiet status readout.
  const lockPillInner = (
    <>
      <span className={`tb-locksq${lockCount > 0 ? ' fill' : ''}`} aria-hidden="true" />
      {lockCount > 0 && <span className="tb-micro">{lockCount}</span>}
      {armed && <span className="tb-nub" aria-hidden="true" />}
    </>
  );
  const lockTitle = armed
    ? 'roll scope armed — tap to disarm'
    : lockCount > 0
      ? `${lockCount} locked param${lockCount === 1 ? '' : 's'}`
      : 'no locked params';
  return (
    <div className="curator-left-group kc-topbar-curator">
      {/* #946 / #1772 — the START pill: one pill that CYCLES OFF → WEAK → MED → KOZ. It sets what a cold launch opens
            on AND the ceiling over every KINETIC tap (state/kineticScope.mjs). Sits left of KIN: [logo] [START] [KIN].
            The micro digits are the honest deck readout: assets · looks · voices a tap can reach at this state. */}
      <button
        type="button"
        className="tb-pill start-mode-btn act"
        data-mode={scope}
        onClick={() => emit(Events.STARTUP_MODE, { mode: nextScope(scope) })}
        title={
          chapterReadout
            ? `START: ${SCOPE_LABEL[scope]} — ${SCOPE_HINT[scope]} Inside ${chapterReadout.name} now: a tap can reach ${chapterReadout.assets} shapes · ${chapterReadout.looks} looks · ${chapterReadout.voices} voices of its deck${
                chapterReadout.redealt
                  ? ` — ${chapterReadout.name} has no deck at ${SCOPE_LABEL[scope]}, so its deals are made at ${SCOPE_LABEL[chapterReadout.dealtScope]} (the pill stays where you put it)`
                  : ''
              }${
                notchText && kineticNotch.notch > 0
                  ? ` Narrowed to ${notchText}: CURATOR presses roll inside it until the board changes.`
                  : ''
              }. Click for ${SCOPE_LABEL[nextScope(scope)]}.`
            : `START: ${SCOPE_LABEL[scope]} — ${SCOPE_HINT[scope]} A tap can reach ${readout.assets} shapes · ${readout.looks} looks · ${readout.voices} voices. Click for ${SCOPE_LABEL[nextScope(scope)]}.`
        }
        aria-label={
          chapterReadout
            ? `Start scope ${SCOPE_LABEL[scope]}, inside the ${chapterReadout.name} chapter: ${chapterReadout.assets} shapes, ${chapterReadout.looks} looks, ${chapterReadout.voices} voices${chapterReadout.redealt ? `, dealt at ${SCOPE_LABEL[chapterReadout.dealtScope]}` : ''}. Activate for ${SCOPE_LABEL[nextScope(scope)]}`
            : `Start scope ${SCOPE_LABEL[scope]}: ${readout.assets} shapes, ${readout.looks} looks, ${readout.voices} voices. Activate for ${SCOPE_LABEL[nextScope(scope)]}`
        }
      >
        <span className="tb-start-key">start: </span>
        {SCOPE_LABEL[scope]}
        <span className="tb-micro tb-start-deck" aria-hidden="true">
          {chapterReadout
            ? `${chapterReadout.assets}·${chapterReadout.looks}·${chapterReadout.voices}`
            : `${readout.assets}·${readout.looks}·${readout.voices}`}
        </span>
        {chapterReadout && (
          <span
            className="tb-micro tb-start-chapter"
            data-redealt={chapterReadout.redealt ? 'true' : undefined}
            aria-hidden="true"
          >
            {notchText ?? chapterReadout.name}
          </span>
        )}
      </button>
      <span className="tb-sep" aria-hidden="true" />
      {/* #942 — KINETIC: storm generator after the START toggle. */}
      <KineticButton />
      <div className="curator-voice-wrap" ref={presetWrapRef}>
        <button
          className="tb-pill curator-voice-btn xl act"
          data-open={looksTap.open ? 'true' : undefined}
          onClick={() => {
            setPresetMenuOpen((o) => !o);
            setLooksUsed(true);
          }}
          onMouseLeave={() => setLooksUsed(true)}
          onBlur={() => setLooksUsed(true)}
          {...looksTap.props}
          aria-label="Looks — pick a complete layout"
          aria-haspopup="menu"
          aria-expanded={presetMenuOpen}
          title="Apply a Look — layout only; your palette and marks stay put"
        >
          {/* #1122 — L is structure → TE: hollow / solid-red / half-fill + look name */}
          <span
            className={`tb-looksq ${lookState}`}
            data-subdued={subdued('look', lookState !== 'none')}
            aria-hidden="true"
          />
          <ExpandLabel mode="swap" short={looksUsed ? 'lok' : 'l'} full="looks ▾" />
          {lookState !== 'none' && <span className="tb-micro">{lookName}</span>}
        </button>
        {presetMenuOpen && (
          <div className="curator-voice-menu preset-menu" role="menu">
            <div className="preset-groups">
              {presetGroups.map((g) => (
                <div key={g.id} className="preset-group">
                  <div className="preset-group-label">{g.label}</div>
                  <div className="preset-row">
                    {g.presets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        role="menuitem"
                        className={`preset-btn ${composition === p.id ? 'active' : ''}`}
                        onClick={() => pickPreset(p)}
                        title={p.desc}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="curator-voice-wrap" ref={wrapRef}>
        <button
          className="tb-pill curator-voice-btn xl act"
          data-open={voiceTap.open ? 'true' : undefined}
          onClick={() => {
            setMenuOpen((o) => !o);
            setVoiceUsed(true);
          }}
          onMouseLeave={() => setVoiceUsed(true)}
          onBlur={() => setVoiceUsed(true)}
          {...voiceTap.props}
          aria-label={`Taste: ${taster} — who tastes the CURATOR candidates`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="Taste — who tastes the CURATOR candidates (off reads DICE: a plain dice roll)"
        >
          {/* #1122 — the taster's drift is Davis: the circle breathes at the persona's drift
                rate; hollow and dark when off (DICE) */}
          <span
            className={`tb-voice${voiceOn ? ' on' : ''}${voiceLvl ? ` lvl${voiceLvl}` : ''}`}
            data-subdued={subdued('voice', voiceOn)}
            style={voiceOn ? { animationDuration: `${breathS.toFixed(1)}s` } : undefined}
            aria-hidden="true"
          />
          <ExpandLabel mode="swap" short={voiceUsed ? 'tas' : 't'} full={`taste: ${tasterFull} ▾`} />
          {/* #2050 — the readout always stands: the taster's id, or DICE when off */}
          <span className="tb-micro">{taster}</span>
        </button>
        {menuOpen && (
          <div className="curator-voice-menu" role="menu">
            <div className="curator-voice-menu-head">who tastes the curator candidates</div>
            <button role="menuitem" className={voice === 'off' ? 'active' : ''} onClick={() => pickVoice('off')}>
              taste: off — honest dice
            </button>
            {voices.map((p) => (
              <button
                role="menuitem"
                key={p.id}
                className={voice === p.id ? 'active' : ''}
                onClick={() => pickVoice(p.id)}
                title={
                  p.heuristic
                    ? 'Hand-tuned rank: glance, distance from the pile, boldness. Not a trained eye.'
                    : undefined
                }
              >
                taste: {p.title || p.alias}
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        className={`tb-pill randomize-btn xl act${curShimmer ? ' xl-shimmer' : ''}`}
        onClick={onCurate}
        data-open={curTap.open || cold ? 'true' : undefined}
        {...curTap.props}
        aria-label="Curator — roll a taste-guided scene over the unlocked parameters"
        title={`${lockCount > 0 ? `${lockCount} locked · ` : ''}${hint}`}
      >
        {/* #1122 — CUR is verdict → TE: detent-step diamond + keep/favorite ledger.
              The ledger stays silent at 0/0 (silence is default); it appears with the first keep. */}
        <span className={`tb-curdia v${curDetent}`} data-subdued={subdued('cur', curDetent > 0)} aria-hidden="true" />
        <ExpandLabel short="cur" full="curator" />
        {(keepsCount > 0 || favoritesCount > 0) && (
          <span className="tb-micro" title={`${keepsCount} keeps / ${favoritesCount} favorites`}>
            {keepsCount}/{favoritesCount}
          </span>
        )}
      </button>
      <span className="tb-sep" aria-hidden="true" />
      {armed ? (
        <button
          type="button"
          className="tb-pill lock-pill act"
          data-subdued={subdued('locks', true)}
          title={lockTitle}
          aria-label="disarm roll scope"
          onClick={(e) => {
            e.stopPropagation();
            emit(Events.ROLL_SCOPE_CLEAR);
          }}
        >
          {lockPillInner}
        </button>
      ) : (
        <span
          className="tb-pill"
          data-subdued={subdued('locks', lockCount > 0)}
          title={lockTitle}
          role="img"
          aria-label={lockTitle}
        >
          {lockPillInner}
        </span>
      )}
      {/* #1103 — BEAT sits right of the locks: the verbs, then the clock they run on. [•B] opens to BEAT · 120. */}
      <BeatButton />
      {/* #1855 — the landing card: fixed-position, shows only in the seconds after a cold flip lands. */}
      <ChapterCard />
    </div>
  );
}
