// engine/rebuildSource.js — Rebuild B4 (#2633): the one reader of the committed records (src/data/rebuilds). Everything
// else takes the source as an argument; this module is the seam, so the bundle carries the records only where a stage
// asks for them and a selfcheck can pin that it is the only reader.
import { REBUILD_RECORDS } from '../data/rebuilds/records.js';
import { createRebuildSource } from './rebuildPieces.js';

/** The stage's rebuild source over the 155 committed records (built lazily per mark). */
export const REBUILD_SOURCE = createRebuildSource(REBUILD_RECORDS);
