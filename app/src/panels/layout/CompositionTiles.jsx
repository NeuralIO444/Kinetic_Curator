// Composition tiles — the 14 layout modes as a TE button matrix (#1202).
// Arrangement only — MOTION chips change the animation, SHAPES chips swap
// the asset pool. The dice tray lives below; the ROLL button itself moved
// to the panel header (BuildPanel owns the dice state now).
import { STUB_VOICES } from '../../data/voices.js';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';
import { DiceTray } from './DiceRoller.jsx';
import { emit, Events } from '../../composition/eventBus.js';
import { useStore } from '../../state/store.js';
import { pendingLayoutId } from '../../state/pendingTiles.mjs';

export function CompositionTiles({ mode, tray, onCrown, onReroll, onDismiss }) {
  // #2493 slice 2 — while a layout dissolve is in flight, the target tile
  // wears the pending mark; `value` stays the committed mode, so the
  // pressed tile keeps telling the truth until the commit lands.
  const pendingId = useStore((s) => pendingLayoutId(s));
  return (
    <>
      <TeaMatrix
        ariaLabel="Layout mode"
        columns={4}
        value={mode}
        pendingId={pendingId}
        onChange={(id) => emit(Events.MODE_LOAD, { id })}
        options={STUB_VOICES.map((m) => ({
          id: m.id,
          label: m.name,
          glyph: m.glyph,
          title: m.vibe,
        }))}
      />
      <DiceTray tray={tray} onCrown={onCrown} onReroll={onReroll} onDismiss={onDismiss} />
    </>
  );
}
