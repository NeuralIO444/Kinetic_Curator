// APPEARANCE as mode rows (#1202; detents #1607, Strata Q Phase 1).
// Mark shape + organism finish: CROOKED / SQUASH (mark shape),
// GROWTH RATE / BRANCHING (DLA / Eden organisms, mode-gated per #272).
// Locks ride on the row.
// #1587: HUE ROTATE (the whole-canvas finish) moved into the CHIAROSCURO
// section's floating editor — it is render-engine, not mark finish.
import { DEFAULT_LAYOUT_PARAMS } from '../../data/layout-modes.js';
import { emit, Events } from '../../composition/eventBus.js';
import { ModeRow } from '../build/te/ModeRow.jsx';
import { stopsFor } from '../build/te/modeStops.mjs';
import { SliderEditor } from '../build/te/editors.jsx';

/** COUNT's four positions (gl/countLaw.mjs countBeats). */
const countWord = (v) => (v > 0 ? (v < 0.75 ? '2 bars' : v < 1.5 ? 'bar' : 'beat') : 'off');

export function AppearanceSliders({ layoutParams, lockedParams }) {
  // #2092: `how.reset` (the double-tap reset) rides along so the Trio can read it as the hand-back.
  const set = (key, value, how) => emit(Events.LAYOUT_PARAM, { key, value, ...(how?.reset ? { reset: true } : {}) });
  const lock = (key) => emit(Events.LAYOUT_LOCK, { key });
  const mode = layoutParams.mode;
  const growthGated = mode !== 'dla' && mode !== 'eden';

  const btn = (label, display, key, editor, { disabled, disabledReason, hint } = {}) => (
    <ModeRow
      label={label}
      display={display}
      title={hint}
      value={layoutParams[key] ?? DEFAULT_LAYOUT_PARAMS[key]}
      stops={stopsFor(key)}
      onSelect={(v) => set(key, v)}
      locked={lockedParams[key]}
      onToggleLock={() => lock(key)}
      disabled={disabled}
      disabledReason={disabledReason}
      onOpen={() => editor}
    />
  );

  return (
    <div className="param-block">
      {/* #310: Z-TIERS / NOISE FREQ / DISPLACE leave performer sight — they
          stay in state and presets/voices still set them, but the live knobs
          are gone. (MATERIAL and SHADING were already voice-only via #268.) */}
      <div className="slider-stack">
        {/* #594 PR3 — squash-and-stretch: moving marks already stretch along
            their motion (#309); this thins them across it so they keep their
            mass. Works on anything that moves. */}
        {btn(
          'CROOKED',
          `${Math.round((layoutParams.crooked ?? 0) * 100)}%`,
          'crooked',
          <SliderEditor
            ariaLabel="Crooked"
            value={layoutParams.crooked ?? 0}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={DEFAULT_LAYOUT_PARAMS.crooked}
            onChange={(v) => set('crooked', v)}
          />,
          { hint: "Zero is today's quad. Higher shears and pinches each mark from its own seed." },
        )}
        {btn(
          'CLEAR',
          `${Math.round((layoutParams.clearing ?? 0) * 100)}%`,
          'clearing',
          <SliderEditor
            ariaLabel="Clear"
            value={layoutParams.clearing ?? 0}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={0}
            onChange={(v) => set('clearing', v)}
          />,
          { hint: 'Fades the small marks and keeps five big ones, so the empty stage shows. Zero is every mark.' },
        )}
        {btn(
          'FIT',
          `${Math.round((layoutParams.interlock ?? 0) * 100)}%`,
          'interlock',
          <SliderEditor
            ariaLabel="Fit"
            value={layoutParams.interlock ?? 0}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={0}
            onChange={(v) => set('interlock', v)}
          />,
          { hint: 'Neighbors come together until their edges meet. The layout keeps its form. Zero is as laid out.' },
        )}
        {btn(
          'ARRANGE',
          `${Math.round((layoutParams.arrange ?? 0) * 100)}%`,
          'arrange',
          <SliderEditor
            ariaLabel="Arrange"
            value={layoutParams.arrange ?? 0}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={0}
            onChange={(v) => set('arrange', Math.round(Math.round(v * 3) * 33.4) / 100)}
          />,
          {
            hint: 'The same marks, dealt again by place: one family gives way to another across the stage. Goes in thirds.',
          },
        )}
        {btn(
          'CHROME',
          `${Math.round((layoutParams.chrome ?? 0) * 100)}%`,
          'chrome',
          <SliderEditor
            ariaLabel="Chrome"
            value={layoutParams.chrome ?? 0}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={0}
            onChange={(v) => set('chrome', v)}
          />,
          {
            hint: 'Marks turn to polished metal in the palette’s own colors, with a hard horizon. Zero is the mark as it is.',
          },
        )}
        {btn(
          'FEEL',
          `${Math.round((layoutParams.feel ?? 1) * 100)}%`,
          'feel',
          <SliderEditor
            ariaLabel="Feel"
            value={layoutParams.feel ?? 1}
            min={0}
            max={2}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={1}
            onChange={(v) => set('feel', v)}
          />,
          {
            hint: 'How much a moving construct winds up, stretches and overshoots on the bar. 100% is its style, zero is none.',
          },
        )}
        {btn(
          'GROW',
          `${Math.round((layoutParams.markGrow ?? 1) * 100)}%`,
          'markGrow',
          <SliderEditor
            ariaLabel="Grow"
            value={layoutParams.markGrow ?? 1}
            min={0}
            max={2}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={1}
            onChange={(v) => set('markGrow', v)}
          />,
          {
            hint: 'Line marks draw themselves when they arrive and on the big musical moments, and breathe at the ends in between. Zero is off.',
          },
        )}
        {btn(
          'WAVE',
          `${Math.round((layoutParams.markWave ?? 1) * 100)}%`,
          'markWave',
          <SliderEditor
            ariaLabel="Wave"
            value={layoutParams.markWave ?? 1}
            min={0}
            max={2}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={1}
            onChange={(v) => set('markWave', v)}
          />,
          {
            hint: 'The slow wave squiggles and stems carry. 100% is gentle, zero is still.',
          },
        )}
        {btn(
          'NUMBERS',
          countWord(layoutParams.markCount ?? 1),
          'markCount',
          <SliderEditor
            ariaLabel="Numbers"
            value={layoutParams.markCount ?? 1}
            min={0}
            max={2}
            step={0.5}
            format={countWord}
            defaultValue={1}
            onChange={(v) => set('markCount', v)}
          />,
          {
            hint: 'The numbers and letters inside stamps count along with the music: off, every two bars, every bar or every beat.',
          },
        )}
        {btn(
          'SQUASH',
          `${Math.round((layoutParams.squash ?? 0) * 100)}%`,
          'squash',
          <SliderEditor
            ariaLabel="Squash"
            value={layoutParams.squash ?? 0}
            min={0}
            max={1}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={DEFAULT_LAYOUT_PARAMS.squash}
            onChange={(v, how) => set('squash', v, how)}
          />,
          { hint: 'Moving marks thin across their motion as they stretch — 1 keeps their mass, 0 is stretch only' },
        )}
        {btn(
          'TRAILS',
          `${Math.round((layoutParams.trails ?? 0) * 100)}%`,
          'trails',
          <SliderEditor
            ariaLabel="Trails"
            value={layoutParams.trails ?? 0}
            min={0}
            max={1}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={0}
            onChange={(v, how) => set('trails', v, how)}
          />,
          { hint: 'Moving marks leave a line that lingers, then dissolves — 0 is off, 1 lingers a full bar' },
        )}
        {/* #720: GROWTH RATE / BRANCHING drive the DLA / Eden organisms —
            mode-gated per #272 like DIVERGENCE: visible but inert outside
            dla/eden, with the reason. The audio→growth mapping itself is the
            curator engine's (#762); these are the exposed knobs it will drive. */}
        {btn(
          'GROWTH RATE',
          `${(layoutParams.growthRate ?? 3).toFixed(1)}/tick`,
          'growthRate',
          <SliderEditor
            ariaLabel="Growth rate"
            value={layoutParams.growthRate ?? 3}
            min={0}
            max={12}
            step={0.5}
            format={(v) => `${v.toFixed(1)}/tick`}
            defaultValue={DEFAULT_LAYOUT_PARAMS.growthRate}
            onChange={(v) => set('growthRate', v)}
          />,
          {
            disabled: growthGated,
            disabledReason: 'DLA / Eden growth modes only',
            hint: 'Cells grown per tick at full drive — never 0, the piece never freezes',
          },
        )}
        {btn(
          'BRANCHING',
          `${Math.round((layoutParams.growthBranch ?? 0.8) * 100)}%`,
          'growthBranch',
          <SliderEditor
            ariaLabel="Branching"
            value={layoutParams.growthBranch ?? 0.8}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            defaultValue={DEFAULT_LAYOUT_PARAMS.growthBranch}
            onChange={(v) => set('growthBranch', v)}
          />,
          {
            disabled: growthGated,
            disabledReason: 'DLA / Eden growth modes only',
            hint: 'DLA stick probability — high grows coral, low grows dense (Eden ignores it)',
          },
        )}
      </div>
    </div>
  );
}
