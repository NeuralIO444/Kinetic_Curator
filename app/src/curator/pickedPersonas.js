// pickedPersonas.js — who may act in its own area: the one place that says it (Matt, 2026-12-23: "Only the one I pick").
import { useStore } from '../state/store.js';
import { getActivePersonaId } from './taste.js';

/** The horn handed the stage, then the voice picked in the Taste menu. Ids, null where nobody is. */
export const pickedPersonas = () => [useStore.getState().poemDoctrine ?? null, getActivePersonaId()];
