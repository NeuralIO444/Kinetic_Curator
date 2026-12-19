// cultureBeastRecord.mjs — teamLab TL4.3 (#2744, epic #2717, slice #2721; spec §5; closes #2473 onto the shared record).
//
// A walking Strandbeest in the dish writes the ONE trail mechanism: a per-citizen `kc-trail/1` ring (engine/trail.mjs, via the
// TL4.2 stage), the same record every other citizen's TRAILS line is made of — no second trail system. What makes it a BEAST's
// trail is its SIGNATURE: each ring is stamped with the hash of `footSignature(measures)` (engine/beastTrails.js) — the solver's
// own foot curve over one crank turn, never approximated, never rebuilt from gene-derived parameters (#1868's law; the record
// stores the signature's HASH and the curve is recomputed from the genes whenever it is drawn). Same linkage genes -> the same
// curve -> the same hash, so a family shares one signature, deterministically.
//
// OFF is the legacy path. A world carries this record only while it was born with, or set to, a TRAILS amount > 0 (the dish's
// TRAILS dial, the same 0..1 dial the stage's lines use: it scales the linger only). With amount 0 `world.trails` does not exist,
// `stepCultureBeastRecord` is never called, and the world — object and hash — is exactly what it was. The older stamp trail
// (cultureBeastTrail.mjs, the #2473 stamps) is untouched and still runs on the legacy path; see the staging report's Choices.
//
// Nothing here draws: the dish has no render path yet. This is the data a renderer would draw, read through
// `cultureBeastRecordLines` (the lines, head first, each with its `sig`) and `cultureBeastRecordFamilies`.
import { createTrailStage } from './trailStage.mjs';
import { beastSignature } from './beastTrails.js';

/** The record's one layer id inside the dish. */
export const CULTURE_BEAST_RECORD_LAYER = 'dish';
/** One beat of the dish's own clock, in seconds: the linger and spacing are paced in beats (a taste value: the stage's 500 ms). */
export const CULTURE_BEAST_BEAT_S = 0.5;

/** The signature of a linkage, computed once per gene set (a frozen body's measures never change in life). */
const SIG = new WeakMap();
export function cultureBeastRecordSignature(measures) {
  if (!measures || typeof measures !== 'object') return { curve: null, hash: 0 };
  let s = SIG.get(measures);
  if (!s) {
    s = beastSignature(measures);
    SIG.set(measures, s);
  }
  return s;
}

/** The beast record for a TRAILS amount (0..1). Call only for amount > 0; a world at 0 carries none. */
export function createCultureBeastRecord(amount) {
  // `crank` is transient bookkeeping (each beast's last crank phase, to tell a walker from a creeper); it is not hashed or snapshotted
  return { amount: Math.min(1, Math.max(0, amount)), stage: createTrailStage(), crank: new Map() };
}

/** The stable key of a dish citizen's ring. */
export const cultureBeastRecordKey = (index) => `beast:${index}`;

/**
 * One world step (after the citizens and the solver settled the frame): every LIVING strandbeest citizen's anchor (its first living
 * part, head first) is offered to the shared record, stamped with its family's signature hash. The record keeps a sample per spacing
 * moved; a standing beast leaves nothing and takes no slot; a seam wrap is a teleport (the stroke breaks). Mutates only `rec`.
 */
export function stepCultureBeastRecord(rec, world) {
  const { bodies, citizens } = world;
  const items = [];
  for (let i = 0; i < citizens.list.length; i++) {
    const c = citizens.list[i];
    if (!c.linkage || !c.alive) continue;
    let p = -1;
    for (let k = 0; k < c.n; k++) {
      if (bodies.alive[c.first + k]) {
        p = c.first + k;
        break;
      }
    }
    if (p < 0) continue;
    // WALKING means the crank is turning (the stamp trail's own law: standing beasts sign nothing). A standing beast still creeps a
    // few hundredths of a pixel on the solver's settle, which displacement alone would read as a mover and give a slot; a ring that
    // already stands keeps following its beast to a stop, then dissolves on its own.
    const crank = c.pA + c.pB;
    const was = rec.crank.get(i);
    rec.crank.set(i, crank);
    const key = cultureBeastRecordKey(i);
    const walking = was !== undefined && crank > was + 1e-9;
    if (!walking && !rec.stage.record.has(`${CULTURE_BEAST_RECORD_LAYER}|${key}`)) continue;
    items.push({
      key: cultureBeastRecordKey(i),
      x: bodies.x[p],
      y: bodies.y[p],
      sig: cultureBeastRecordSignature(c.linkage.measures).hash,
    });
  }
  const simS = world.step * (1 / 120); // the world's own clock (CULTURE_STEP_HZ): no wall time
  rec.stage.begin({ loopMs: simS * 1000, beatMs: CULTURE_BEAST_BEAT_S * 1000, amount: rec.amount });
  rec.stage.observe(CULTURE_BEAST_RECORD_LAYER, items);
  rec.stage.end();
}

/** THE READ: the beasts' lines, head first, each `{ key, sig, color, pts }` (stage lines) — empty when none stands. Pure. */
export function cultureBeastRecordLines(world) {
  return world.trails ? world.trails.stage.lines(CULTURE_BEAST_RECORD_LAYER) : [];
}

/**
 * Families by signature: `{ [hash]: [citizen key, ...] }` over the rings that stand — rings sharing a hash drew the same solver curve
 * (same linkage genes). Keys sorted; a stillbirth's 0 hash is its own non-family and is left out.
 */
export function cultureBeastRecordFamilies(world) {
  const fam = {};
  if (!world.trails) return fam;
  const stage = world.trails.stage;
  for (const id of stage.record.ids()) {
    const h = stage.record.signatureOf(id);
    if (!h) continue;
    (fam[h] ||= []).push(id.slice(CULTURE_BEAST_RECORD_LAYER.length + 1));
  }
  return fam;
}

/** An FNV-1a hash of the whole record (the world hash folds it, so the trail is deterministic and hashed — #2473's words). */
export function cultureBeastRecordHash(rec) {
  let h = 0x811c9dc5;
  const mix = (byte) => {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  };
  const snap = rec.stage.snapshotState();
  const text = `${rec.amount}|${snap ? JSON.stringify(snap) : ''}`;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    mix(c & 255);
    mix((c >>> 8) & 255);
  }
  return h >>> 0;
}
