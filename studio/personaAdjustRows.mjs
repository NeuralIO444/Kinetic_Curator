#!/usr/bin/env node
// studio/personaAdjustRows.mjs — #2362 slice 4: the ruling join. Takes + keep ledger → persona-adjust label rows.
//
//   node studio/personaAdjustRows.mjs --takes <file-or-dir> [--takes ...] --ledgers <dir> [--out persona-adjust-rows.json]
//
// The per-persona heads learn from Matt's rulings on the personas' ACTUAL MOVES (spec ruling 2): kept vs overridden in real
// takes. Slice 1 recorded WHAT each persona did (the take's `actions` section); slice 3 added the stage context it judged
// under. This module is the join the trainer (train_persona_adjust_head.py) has been waiting for: each recorded move is
// joined to the take's own evidence of Matt's hand, and becomes one labeled row through the app's own
// personaAdjustRowFromAction — so a row can never drift from the vector the live walk computes.
//
// THE LABEL RULES (Matt, 2026-12-07, Q1 on #2362 — conservative labels only; silence is neutral):
//   overridden — only on an EXPLICIT signal: (a) a LOCK on the moved parameter, landing at or after the move and before the
//                next move on that same parameter; or (b) the take's seed carries a ledger PASS (latest verdict, labelExtractor's
//                rule: a keep rescues a pass only when strictly later). An undo has no record of its own in a take; it is
//                folded into the lock (A3 ruling 4, labelExtractor), so no undo is read.
//   kept       — only on a ledger KEEP of the take's seed (and no explicit override on that move).
//   no row     — everything else. A move nobody touched in an unlabeled take says nothing; silence never counts against a persona.
// Precedence: a targeted lock on the moved parameter beats the take-level blanket (labelExtractor's precedence) — a kept take
// in which Matt locked the move back is `overridden` for that move.
// JOINABLE MOVES: only LOIS's layout-family parameters (the parameter names a lock can name — lockedParams keys are layout
// parameter names). review.* / fieldForm.* / route:* / trait.* moves, and every DAVIS move, produce no row.
//
// The take's seed is its band seed (as labelExtractor's join) when the take carries a band section, else the seed standing on
// its first input frame. The context each row carries is the one the action record stored (slice 3); a move recorded without
// context yields a move-only row, never an invented context. Rows are live-true: the section only exists in takes the live
// instrument recorded, and the features are encoded by the app's function, nothing else.
//
// Pure core (`joinTake`, `extractAdjustRows`), a thin CLI. Nothing here touches taste.json, the takes or the ledgers.
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { checkPersonaActionRecord } from "../app/src/personas/personaActionRecord.mjs";
import { replayInputs } from "../app/src/engine/kernel/replay/inputLog.js";
import { personaAdjustRowFromAction } from "../app/src/curator/tasteHead.js";
import {
  PERSONA_ADJUST_FEATURES_VERSION,
  personaAdjustFamily,
} from "../app/src/curator/personaAdjustFeatures.mjs";
import { parseTakeBytes, verdictsFromLedgers } from "./labelExtractor.mjs";

export const PERSONA_ADJUST_ROWS_FORMAT = "kc-persona-adjust-rows";
export const PERSONA_ADJUST_ROWS_VERSION = 1;

/** The seed a take is joined to the ledgers by: its band seed, else the seed on its first input frame, else null. */
export function takeSeedOf(perf) {
  if (perf && perf.band && Number.isInteger(perf.band.seed))
    return perf.band.seed >>> 0;
  try {
    for (const input of replayInputs(perf.inputs)) {
      return input && Number.isInteger(input.seed) ? input.seed >>> 0 : null;
    }
  } catch {
    /* an unreadable input log has no seed */
  }
  return null;
}

// Per frame: the lockedParams standing on that frame's input (an unreadable log has none).
function lockTimeline(perf) {
  const frames = [];
  try {
    for (const input of replayInputs(perf.inputs)) {
      const lp =
        input && input.lockedParams && typeof input.lockedParams === "object"
          ? input.lockedParams
          : null;
      frames.push(lp ? { ...lp } : {});
    }
  } catch {
    return [];
  }
  return frames;
}

/**
 * One take → its rows. `verdict` is the take's ledger entry ({ verdict: 'keep' | 'pass', … }) or undefined.
 * Returns { rows, counts } — counts say where every recorded move went (rows are only ever the joined ones).
 */
export function joinTake(perf, verdict) {
  const counts = {
    moves: 0,
    rows: 0,
    kept: 0,
    overridden: 0,
    notLois: 0,
    notLayout: 0,
    noSignal: 0,
    rowRefused: 0,
  };
  const section =
    perf && typeof perf === "object"
      ? checkPersonaActionRecord(perf.actions)
      : null;
  if (!section) return { rows: [], counts, section: false };
  const seed = takeSeedOf(perf);
  const locks = lockTimeline(perf);
  const acts = section.actions;
  const rows = [];
  acts.forEach((act, i) => {
    counts.moves += 1;
    const [frame, persona, parameter, before, after, context] = act;
    if (persona !== "lois") return void (counts.notLois += 1);
    if (personaAdjustFamily("lois", parameter) !== "layout")
      return void (counts.notLayout += 1);
    // The lock window: from the move to the next move on the same parameter (a later move owns a later lock).
    let end = locks.length;
    for (let j = i + 1; j < acts.length; j++) {
      if (acts[j][2] === parameter) {
        end = Math.min(end, acts[j][0]);
        break;
      }
    }
    const standing = locks[Math.min(frame, locks.length - 1)];
    let locked = false;
    if (standing && !standing[parameter]) {
      for (let f = frame; f < end && f < locks.length; f++) {
        if (locks[f][parameter]) {
          locked = true;
          break;
        }
      }
    }
    let ruling = null;
    if (locked) ruling = "overridden";
    else if (verdict && verdict.verdict === "pass") ruling = "overridden";
    else if (verdict && verdict.verdict === "keep") ruling = "kept";
    if (!ruling) return void (counts.noSignal += 1);
    const row = personaAdjustRowFromAction({
      persona,
      parameter,
      before,
      after,
      context,
      ruling,
      liveTrue: true,
      source: "live-take",
      takeSeed: seed,
    });
    if (!row) return void (counts.rowRefused += 1);
    rows.push(row);
    counts.rows += 1;
    counts[ruling] += 1;
  });
  return { rows, counts, section: true };
}

/**
 * The versioned rows artifact (the trainer's kc-persona-adjust-rows) from parsed takes ([{ name, perf }]) and the ledger
 * verdict map. Takes with no valid action section are counted in `skipped`. Pure: same inputs, same artifact.
 */
export function extractAdjustRows(takes, verdicts) {
  const rows = [];
  const total = {
    takes: 0,
    skipped: 0,
    moves: 0,
    rows: 0,
    kept: 0,
    overridden: 0,
    notLois: 0,
    notLayout: 0,
    noSignal: 0,
    rowRefused: 0,
  };
  for (const t of takes || []) {
    const perf = t && t.perf;
    const seed = perf && typeof perf === "object" ? takeSeedOf(perf) : null;
    const j = joinTake(
      perf,
      seed !== null && verdicts ? verdicts.get(seed) : undefined,
    );
    if (!j.section) {
      total.skipped += 1;
      continue;
    }
    total.takes += 1;
    for (const k of Object.keys(j.counts)) total[k] += j.counts[k];
    rows.push(...j.rows);
  }
  return {
    format: PERSONA_ADJUST_ROWS_FORMAT,
    version: PERSONA_ADJUST_ROWS_VERSION,
    featuresVersion: PERSONA_ADJUST_FEATURES_VERSION,
    rows,
    summary: total,
  };
}

function collectTakeFiles(paths) {
  const files = [];
  for (const p of paths) {
    if (!existsSync(p)) throw new Error(`--takes path not found: ${p}`);
    if (statSync(p).isDirectory()) {
      for (const name of readdirSync(p).sort())
        if (/\.kcperf$/i.test(name) || /\.json$/i.test(name))
          files.push(join(p, name));
    } else files.push(p);
  }
  return files;
}

function main(argv) {
  const args = { takes: [], ledgers: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--takes") args.takes.push(argv[++i]);
    else if (a === "--ledgers") args.ledgers = argv[++i];
    else if (a === "--out") args.out = argv[++i];
    else {
      console.error(`unknown argument: ${a}`);
      process.exit(2);
    }
  }
  if (!args.takes.length || !args.ledgers) {
    console.error(
      "usage: node studio/personaAdjustRows.mjs --takes <file-or-dir> [--takes ...] --ledgers <dir> [--out rows.json]",
    );
    process.exit(2);
  }
  const takes = [];
  for (const file of collectTakeFiles(args.takes)) {
    try {
      takes.push({ name: file, perf: parseTakeBytes(readFileSync(file)) });
    } catch (e) {
      console.error(
        `[adjust-rows] ${file}: unreadable take — skipped (${e.message})`,
      );
      takes.push({ name: file, perf: null });
    }
  }
  const readLedger = (name) => {
    const p = join(args.ledgers, name);
    if (!existsSync(p)) {
      console.error(`[adjust-rows] ${p}: no such ledger — read as empty`);
      return "";
    }
    return readFileSync(p, "utf8");
  };
  const { verdicts } = verdictsFromLedgers(
    readLedger("keeps.jsonl"),
    readLedger("passes.jsonl"),
    (m) => console.error(m),
  );
  const artifact = extractAdjustRows(takes, verdicts);
  const text = `${JSON.stringify(artifact, null, 2)}\n`;
  if (args.out) writeFileSync(args.out, text);
  else process.stdout.write(text);
  const s = artifact.summary;
  console.error(
    `[adjust-rows] ${s.takes} takes with actions (${s.skipped} skipped); ${s.moves} moves: ${s.rows} rows ` +
      `(${s.kept} kept, ${s.overridden} overridden); no row: ${s.noSignal} no signal, ${s.notLois} not LOIS, ` +
      `${s.notLayout} not layout-family, ${s.rowRefused} refused`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`)
  main(process.argv.slice(2));
