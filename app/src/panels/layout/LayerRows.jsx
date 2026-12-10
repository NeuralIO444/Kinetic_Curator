// LayerRows — #2607: the BUILD rows that act BETWEEN layers, not on the layout. GROUND · EDGE · SHADOW · SNAP
// need a PATTERN layer below this one; WEATHER an FX layer with HAZE above; RIFT an FX layer with a TEAR above;
// MATH (#2474) a MATH layer with a declared op above. They
// lived in ① LAYOUT, where — inert — they filled most of the section; now they sit in ② CAST beside the layer stack
// and appear only when the layer they need exists. When a group is hidden, one quiet line names what wakes it (#272:
// never a silent absence). Params, locks, stops and defaults are unchanged — the rows moved, nothing else.
import { DEFAULT_LAYOUT_PARAMS } from '../../data/layout-modes.js';
import { emit, Events } from '../../composition/eventBus.js';
import { ModeRow } from '../build/te/ModeRow.jsx';
import { stopsFor } from '../build/te/modeStops.mjs';
import { SliderEditor } from '../build/te/editors.jsx';
import { useStore } from '../../state/store.js';
import { nearestPatternBelow } from '../../pattern/ground.js'; // #1183: is there ground under this layer?
import { nearestWeatherAbove } from '../../gl/dishWeather.mjs'; // #1183 weather: is there haze over this layer?
import { nearestRiftAbove } from '../../gl/dishRift.mjs'; // #1183 rift: is there a tear over this layer?
import { nearestMathAbove } from '../../gl/dishMath.mjs'; // #2474 dishMath: is there a MATH layer over this one?
import { layerRowsHint } from './layerRows.mjs';

export function LayerRows({ layoutParams, lockedParams }) {
  const set = (key, value) => emit(Events.LAYOUT_PARAM, { key, value });
  const lock = (key) => emit(Events.LAYOUT_LOCK, { key });
  const hasGround = useStore((st) => !!nearestPatternBelow(st.layers, st.activeLayerId));
  const hasWeather = useStore((st) => !!nearestWeatherAbove(st.layers, st.activeLayerId));
  const hasRift = useStore((st) => !!nearestRiftAbove(st.layers, st.activeLayerId));
  const hasMath = useStore((st) => !!nearestMathAbove(st.layers, st.activeLayerId));
  const hint = layerRowsHint({ hasGround, hasWeather, hasRift, hasMath });

  return (
    <div className="slider-stack" data-testid="layer-rows">
      <div className="davis-label lbl" style={{ marginTop: 6, marginBottom: 2 }}>
        layers
      </div>
      {hasGround && (
        <>
          {/* #1183: how far this layer's marks take the colour of the pattern tile beneath them. Per layer; 0 is today's
                frame exactly. Shown only with a pattern below (#2607). */}
          <ModeRow
            label="GROUND"
            display={`${Math.round((layoutParams.groundLean ?? 0) * 100)}%`}
            value={layoutParams.groundLean ?? 0}
            stops={stopsFor('groundLean')}
            onSelect={(v) => set('groundLean', v)}
            locked={lockedParams.groundLean}
            onToggleLock={() => lock('groundLean')}
            onOpen={() => (
              <SliderEditor
                ariaLabel="Ground: how far marks take the colour of the pattern beneath them"
                value={Math.round((layoutParams.groundLean ?? 0) * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={DEFAULT_LAYOUT_PARAMS.groundLean * 100}
                onChange={(v) => set('groundLean', Math.round(v) / 100)}
              />
            )}
          />

          {/* #1183 tile-edge nudge: marks ease off the edges of the pattern tile beneath them, so the grid reads
                through the layout. Per layer; 0 is today's frame exactly. Shown only with a pattern below (#2607). */}
          <ModeRow
            label="EDGE"
            display={`${Math.round((layoutParams.groundNudge ?? 0) * 100)}%`}
            value={layoutParams.groundNudge ?? 0}
            stops={stopsFor('groundNudge')}
            onSelect={(v) => set('groundNudge', v)}
            locked={lockedParams.groundNudge}
            onToggleLock={() => lock('groundNudge')}
            onOpen={() => (
              <SliderEditor
                ariaLabel="Edge: how strongly marks ease off the edges of the pattern tile beneath them"
                value={Math.round((layoutParams.groundNudge ?? 0) * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={DEFAULT_LAYOUT_PARAMS.groundNudge * 100}
                onChange={(v) => set('groundNudge', Math.round(v) / 100)}
              />
            )}
          />

          {/* #1183 contact shadow: this layer's marks cast a soft shadow onto what lies beneath them, toward the sun
                when it is on, straight under them when it is off, in the palette's darkest colour. Per layer; 0 is
                today's frame exactly. Shown only with a pattern below (#2607). */}
          <ModeRow
            label="SHADOW"
            display={`${Math.round((layoutParams.groundShadow ?? 0) * 100)}%`}
            value={layoutParams.groundShadow ?? 0}
            stops={stopsFor('groundShadow')}
            onSelect={(v) => set('groundShadow', v)}
            locked={lockedParams.groundShadow}
            onToggleLock={() => lock('groundShadow')}
            onOpen={() => (
              <SliderEditor
                ariaLabel="Shadow: how dark a shadow the marks cast onto what lies beneath them"
                value={Math.round((layoutParams.groundShadow ?? 0) * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={DEFAULT_LAYOUT_PARAMS.groundShadow * 100}
                onChange={(v) => set('groundShadow', Math.round(v) / 100)}
              />
            )}
          />

          {/* #1183 palette snap: this share of the layer's marks take the exact colours of the pattern tile beneath
                them (main and accent); the same marks every frame for a seed. Per layer; 0 is today's frame exactly.
                Shown only with a pattern below (#2607). */}
          <ModeRow
            label="SNAP"
            display={`${Math.round((layoutParams.groundSnap ?? 0) * 100)}%`}
            value={layoutParams.groundSnap ?? 0}
            stops={stopsFor('groundSnap')}
            onSelect={(v) => set('groundSnap', v)}
            locked={lockedParams.groundSnap}
            onToggleLock={() => lock('groundSnap')}
            onOpen={() => (
              <SliderEditor
                ariaLabel="Snap: the share of marks that take the exact colours of the pattern tile beneath them"
                value={Math.round((layoutParams.groundSnap ?? 0) * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={DEFAULT_LAYOUT_PARAMS.groundSnap * 100}
                onChange={(v) => set('groundSnap', Math.round(v) / 100)}
              />
            )}
          />
        </>
      )}
      {hasWeather && (
        <>
          {/* #1183 weather slice 1 (FX as weather): this layer's marks fade into the haze of the nearest FX
                layer above them — colour toward the veil, alpha thinning in the thick mist. Per layer; 0 is
                today's frame exactly. Shown only with a hazy FX layer above (#2607). */}
          <ModeRow
            label="WEATHER"
            display={`${Math.round((layoutParams.weatherAir ?? 0) * 100)}%`}
            value={layoutParams.weatherAir ?? 0}
            stops={stopsFor('weatherAir')}
            onSelect={(v) => set('weatherAir', v)}
            locked={lockedParams.weatherAir}
            onToggleLock={() => lock('weatherAir')}
            onOpen={() => (
              <SliderEditor
                ariaLabel="Weather: how far marks fade into the haze above them"
                value={Math.round((layoutParams.weatherAir ?? 0) * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={DEFAULT_LAYOUT_PARAMS.weatherAir * 100}
                onChange={(v) => set('weatherAir', Math.round(v) / 100)}
              />
            )}
          />
        </>
      )}
      {hasRift && (
        <>
          {/* #1183 rift slice 1: the TEAR of the nearest FX layer above shears this layer's marks sideways, row by
                row, by what it does to the picture. Per layer; 0 (or no key) is today's frame exactly. The dial
                adds no default layout key (no hash moves), so it reads `?? 0`. Shown only with a tear above (#2607). */}
          <ModeRow
            label="RIFT"
            display={`${Math.round((layoutParams.riftShear ?? 0) * 100)}%`}
            value={layoutParams.riftShear ?? 0}
            stops={[0, 0.25, 0.55, 1]}
            onSelect={(v) => set('riftShear', v)}
            locked={lockedParams.riftShear}
            onToggleLock={() => lock('riftShear')}
            onOpen={() => (
              <SliderEditor
                ariaLabel="Rift: how far marks tear sideways with the tear above them"
                value={Math.round((layoutParams.riftShear ?? 0) * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={0}
                onChange={(v) => set('riftShear', Math.round(v) / 100)}
              />
            )}
          />
        </>
      )}
      {hasMath && (
        <>
          {/* #2474 dishMath: the declared ops of the nearest MATH layer above retint this layer's marks
                (engine/dishMath.mjs). Per layer; 0 (or no key) is today's frame exactly. The dial adds no
                default layout key (no hash moves), so it reads `?? 0`. Shown only with a MATH layer above
                carrying a declared op (#2607). */}
          <ModeRow
            label="MATH"
            display={`${Math.round((layoutParams.dishMath ?? 0) * 100)}%`}
            value={layoutParams.dishMath ?? 0}
            stops={[0, 0.25, 0.55, 1]}
            onSelect={(v) => set('dishMath', v)}
            locked={lockedParams.dishMath}
            onToggleLock={() => lock('dishMath')}
            onOpen={() => (
              <SliderEditor
                ariaLabel="Math: how far marks answer to the MATH layer above them"
                value={Math.round((layoutParams.dishMath ?? 0) * 100)}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={0}
                onChange={(v) => set('dishMath', Math.round(v) / 100)}
              />
            )}
          />
        </>
      )}
      {hint && (
        <div className="te-value-reason" data-testid="layer-rows-hint">
          {hint}
        </div>
      )}
    </div>
  );
}
