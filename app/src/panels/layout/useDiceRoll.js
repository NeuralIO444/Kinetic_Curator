// useDiceRoll.js — state hook behind the tasteful dice.
//
// Roll: uniform layout proposals across all 14 modes (the CURATE affinity
// table is ignored), casts dealt from asset metadata, Davis's state setting
// the wildness. LOIS shortlists 3 via the scorer interface; the performer
// crowns one. The crown lands in the keep ledger (future training data) and
// the dice's own crown log (learned compatibility).
import { useState } from 'react';
import { useStore } from '../../state/store.js';
import { withLayoutLaw } from '../../data/layout-modes.js';
import { ASSETS } from '../../data/assets/index.js';
import { rollDice } from '../../curator/dice.js';
import { createPersonaScorer } from '../../curator/diceScorer.js';
import { makeXgbScorer } from '../../curator/tasteHead.js';
import { getTaste } from '../../curator/tasteStore.js';
import { experimentalOn } from '../../curator/tasteGate.js';
import { readCrowns, recordCrown } from '../../curator/diceCrowns.js';
import { loisActivity } from '../../curator/loisActivity.js';
import { resolveDavisState } from '../../curator/davisState.js';
import { captureKeepContext } from '../../curator/keepContext.js';
import { emit, Events } from '../../composition/eventBus.js';

const assetsById = new Map(ASSETS.map((a) => [a.id, a]));
// The scorer is an interface ({ id, score }) — the MLX head swaps in here later.
const scorer = createPersonaScorer({ assetsById });

/** Owns the tray state. Render <DiceTile/> last in the mode grid, <DiceTray/> below it. */
export function useDiceRoll() {
  const [tray, setTray] = useState(null);

  const roll = () => {
    const davisCode = resolveDavisState(loisActivity.snapshot())?.code ?? null;
    // XGBoost T2: a usable tree head orders the tray within the deal's
    // strata (dice.js). makeXgbScorer is null without one — persona
    // ordering, bit-identical to before, whenever taste is absent,
    // linear, or below the bar.
    const taste = getTaste();
    const orderScorer = makeXgbScorer(taste, { experimental: experimentalOn() });
    const orderMeta = orderScorer ? { tasteVersion: taste.version, headKind: taste.head.kind } : null;
    setTray(
      rollDice({
        assets: ASSETS,
        davisCode,
        scorer,
        crowns: readCrowns(),
        orderScorer,
        orderMeta,
        constructLead: useStore.getState().constructLead === true, // #2108: the CONSTRUCTS gate
      }),
    );
  };

  const crown = (finalist) => {
    const s = useStore.getState();
    // Layout axis rides the MIX road; shapes swap once, undoable.
    emit(Events.MODE_LOAD, { id: finalist.layoutId });
    emit(Events.DICE_CAST, { assetIds: finalist.assetIds });
    // The keep ledger: what was crowned, as crowned (not a mid-blend snapshot).
    // #1140 — same record contract as captureFavorite: stream offsets (#305)
    // plus the session context. The crown used to drop the offsets.
    emit(Events.KEEP_ADD, {
      keep: {
        seed: s.seed,
        seedOffsets: { ...(s.seedOffsets || {}) },
        timestamp: new Date().toISOString(),
        context: captureKeepContext(s.paletteId),
        config: {
          layout: withLayoutLaw({ ...s.layoutParams, mode: finalist.layoutId }),
          palette: { id: s.paletteId },
          assets: [...finalist.assetIds],
        },
      },
    });
    // The dice's own log: the learned-compatibility training data.
    // T2: a crown from a model-ordered tray carries the model's stamp
    // (score + taste version + head kind); a persona crown carries
    // nulls — sanitize files them either way.
    recordCrown({
      layoutId: finalist.layoutId,
      assetIds: finalist.assetIds,
      davisCode: tray?.davisCode ?? null,
      xgbScore: finalist.xgbScore,
      tasteVersion: tray?.orderMeta?.tasteVersion,
      headKind: tray?.orderMeta?.headKind,
    });
    setTray(null);
  };

  return { tray, roll, crown, dismiss: () => setTray(null) };
}
