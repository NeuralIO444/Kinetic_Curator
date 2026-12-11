/**
 * CreatureMiniature.jsx — #1872 (creatures, of #1848): the body-language sketch, a creature playing live
 * in miniature. Built as a reusable component on purpose: the WetLab Big Lab's centered creature stage
 * (#2034) reuses this same component — the sketch is not a WetLab-panel one-off.
 *
 * The miniature invents nothing: for a creature record it renders the scene contract's own expansion
 * (cultivate.model's sketchInstancesAt — Davis deals the parts from the stage's pile, Lois's gait poses
 * the bones), and for a linkage body it draws the #1865 solver's own gait sweep (linkageSketchAt —
 * poseLinkage's bars in the tile frame). The play is seeded (the record's deal, the contract's phase), so
 * the same creature on the same stage plays the same way; only the clock is the room's. Continuous motion
 * renders Davis (KC-1 DS): the creature simply moves.
 */
import { useEffect, useState } from 'react';
import { sketchInstancesAt, linkageSketchAt } from './cultivate.model.mjs';
import { useStore } from '../state/store.js';
import { resolvePalette } from '../data/palettes.js';

const r2 = (n) => Math.round(n * 100) / 100;

/**
 * @param {{ subject: { kind: 'record', record: object, bodyAsset: object|null } |
 *                      { kind: 'linkage', measures: object },
 *           stageIds?: string[], overlay?: Array, seed?: number,
 *           svgOf?: (id: string) => string|null, size?: number, testDrive?: { kind: string, mood?: string }|null }} props
 *   svgOf resolves an asset id to its SVG drawing (the pool's, plus the creature tile's own id).
 *   testDrive (issue 2342, TEST DRIVE T1): the Canon default gait the record wears in the sketch, on the gait clock —
 *   the room's beat tempo, the default with no audio. Reduced motion holds the drive at its rest pose (the clock still).
 *   testDrive.mood (issue 2343, T2): 'bred' (the record's own DRIVE genes, the default) or a drive pushed high.
 *   testDrive.wearing (issue 2344, T3): a parent's worn gait ({ style, gait, mult }, testDriveGaitFor) — a baby wears it.
 *   testId: the miniature's test handle (the T3 baby beside its parent has its own).
 */
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(REDUCED_MOTION_QUERY).matches;
  } catch {
    return false;
  }
}

export function CreatureMiniature({
  subject,
  stageIds = [],
  overlay = [],
  seed = 0,
  svgOf = () => null,
  size = 176,
  testDrive = null,
  testId = 'creature-miniature',
}) {
  // #2568 slice 1 — the miniature's stage is the room: its palette is the standing palette, so the sketch
  // wears the same figure ink the stage gives the creature (the model's expansion assigns it; below, the
  // instance's tint/accent feed the asset drawing's own --ink/--accent slots).
  const paletteId = useStore((s) => s.paletteId);
  const paletteOverrides = useStore((s) => s.paletteOverrides);
  const userPalettes = useStore((s) => s.userPalettes);
  const palette = resolvePalette(paletteId, paletteOverrides, userPalettes);
  const beatBpm = useStore((s) => s.beatBpm); // the room's tempo; the gait clock's default with no audio
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(REDUCED_MOTION_QUERY);
    const on = () => setReducedMotion(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  // a test drive under reduced motion is the gait's rest pose: the sketch's clock holds still
  const holdStill = !!testDrive && reducedMotion;
  const [t, setT] = useState(0);
  useEffect(() => {
    if (holdStill) return undefined; // the clock stops; the sketch reads the rest (below)
    let raf = 0;
    const t0 = performance.now();
    const loop = (now) => {
      setT((now - t0) / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [holdStill]);

  const shownT = holdStill ? 0 : t; // a held test drive reads the rest pose, whatever the clock last said
  if (!subject) return null;
  if (subject.kind === 'linkage') {
    const pose = linkageSketchAt(subject.measures, t);
    return (
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        role="img"
        aria-label="linkage gait sketch"
        data-testid="creature-miniature"
        style={{ background: '#0a0a0a', border: '1px solid var(--line)', display: 'block' }}
      >
        {pose && (
          <path
            d={pose.map((p) => `M${r2(p.x)} ${r2(p.y)}L${r2(p.tx)} ${r2(p.ty)}`).join('')}
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        )}
      </svg>
    );
  }
  const instances = sketchInstancesAt(
    {
      record: subject.record,
      bodyAsset: subject.bodyAsset,
      stageIds,
      overlay,
      seed,
      palette,
      testDrive: testDrive
        ? {
            kind: testDrive.kind,
            mood: testDrive.mood,
            wearing: testDrive.wearing || null,
            bpm: beatBpm,
            driverSec: shownT,
            reducedMotion,
          }
        : null,
    },
    shownT,
  );
  return (
    <svg
      viewBox="-55 -55 110 110"
      width={size}
      height={size}
      role="img"
      aria-label="creature body-language sketch"
      data-testid={testId}
      data-test-drive={testDrive ? testDrive.kind : undefined}
      data-test-drive-mood={testDrive ? testDrive.mood || 'bred' : undefined}
      data-test-drive-still={holdStill ? 'true' : undefined}
      style={{ background: '#0a0a0a', border: '1px solid var(--line)', display: 'block' }}
    >
      {instances.map((i) => {
        const svg = svgOf(i.asset);
        if (!svg) return null;
        return (
          <g
            key={i.key}
            transform={`translate(${i.x} ${i.y}) rotate(${i.rotation}) scale(${i.scaleX} ${i.scaleY})`}
            opacity={i.opacity}
            // #2568 slice 1 — an instance carrying figure ink colours its drawing through the assets'
            // own colour slots; an instance without one renders exactly as before (no style at all)
            {...(i.tint ? { style: { '--ink': i.tint, '--accent': i.accent } } : {})}
          >
            <svg
              x={-50}
              y={-50}
              width={100}
              height={100}
              viewBox="0 0 100 100"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </g>
        );
      })}
    </svg>
  );
}
