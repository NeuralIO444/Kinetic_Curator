/**
 * Shared GLSL sources — Phase 1 (#187). Browser-safe (pure strings; the one
 * import is chunks.mjs, itself browser-safe with no Node imports).
 *
 * Conventions (match the SVG reference path):
 * - All color is premultiplied-alpha sRGB bytes, exactly like resvg output.
 *   #2794 FILM exception: with the scene's film toggle on, authored
 *   colour decodes to linear on read (u_film in QUAD_FS/COMPOSITE_FS/
 *   EFFECT_FS), every 16F target holds premultiplied LINEAR light, CSS
 *   blend modes convert around the blend, and the resolve encodes to
 *   sRGB exactly once. Film off is the convention above, byte for byte.
 * - Canvas UV is y-down: (0,0) = top-left of the 1000x700 canvas.
 * - Texture sampling of FBOs flips v (GL textures are y-up).
 */

import { injectCommon } from './effects/chunks.mjs';
import { BEVEL_GLSL, BEVEL_REACH } from './bevelField.mjs'; // #2797
import { filmFold } from './filmFold.mjs'; // #2794 FILM: the lean (FILM-off) stages
import { PLATE_GLSL } from '../engine/plateBody.mjs';
import { WASH_GLSL } from '../engine/washBody.mjs'; // #1549 — material:'wash'
import { STIPPLE_GLSL } from '../engine/stippleBody.mjs'; // #1549 — material:'stipple'
import { CHROME_GLSL } from '../engine/chromeBody.mjs'; // #2767 (Loot CH1) — shader-side chrome fill
import { GROW_MAP_SIZE } from './growMap.mjs';
import { CHARS_HIGH, GROW_COLS } from './growLaw.mjs';
import { COUNT_CAP, COUNT_CELL, COUNT_COLS } from './countLaw.mjs';
import { ENGRAVE_GLSL } from '../engine/engraveBody.mjs'; // Phase 2 S4 — creature engraving finish
import { GLASS_BEVEL } from './glassBevel.mjs';
import { GLASS_CAUSTIC } from './glassCaustic.mjs';
import { GLASS_STRIATION } from './glassStriation.mjs';

export const BLEND_IDS = Object.freeze({
  normal: 0,
  multiply: 1,
  screen: 2,
  overlay: 3,
  darken: 4,
  lighten: 5,
  'color-dodge': 6,
  'color-burn': 7,
  'hard-light': 8,
  'soft-light': 9,
  difference: 10,
  exclusion: 11,
  hue: 12,
  saturation: 13,
  color: 14,
  luminosity: 15,
});

/**
 * GL blend id for a contract blend name (#189).
 *
 * resvg has no `plus-lighter`, so the SVG reference path falls back to
 * `screen` (studio/blendFallback.mjs, #96) — and the contract records the
 * authored mode (docs/GL_CONTRACT.md). The GL backend applies the same
 * substitution so live and export agree; anything else unknown falls
 * back to `normal` (never null — callers must not throw on data).
 */
export function blendIdFor(mode) {
  if (mode === 'plus-lighter') return BLEND_IDS.screen;
  return BLEND_IDS[mode] ?? BLEND_IDS.normal;
}

export const EFFECT_IDS = Object.freeze({
  invert: 0,
  rgbSplit: 1,
  grain: 2,
  posterize: 5,
});
// NOTE (#308): the instrument has no gaussian blur — the blurH/blurV ids
// are gone, not reserved. posterize keeps id 5 (ids are explicit, nothing
// renumbers).

/** Instanced textured quads. Per-instance: (x,y,sx,sy) (rot,opacity,u0,v0) (u1,v1,0,0).
 *  Wrapped with the shared chunk library (#196) so hands can use kc_hash12
 *  instead of an inline sin-hash (the chunk selfcheck bans duplicates). */
const QUAD_VS_SRC = `#version 300 es
layout(location=0) in vec2 a_corner;
layout(location=1) in vec4 a_inst0;
layout(location=2) in vec4 a_inst1;
layout(location=3) in vec4 a_inst2;
layout(location=4) in vec4 a_inst3;
layout(location=5) in vec4 a_inst4;
layout(location=6) in float a_glass;   // #1129 PR2: 1 = glass voice instance, 0 = enamel path
layout(location=7) in vec4 a_def;      // #1410 petri B1: impact deform — (axisX, axisY, amount), world space; amount 0 = round. w (Beat clock BC7 #2819): a ROTATE mark's spin phase, read only where the slot's row 2 says so
layout(location=8) in float a_plate;   // #1548/#1549/#2767: material body code — 0 = flat, 1 = plate, 2 = wash, 3 = stipple, 4 = chrome
layout(location=9) in vec4 a_matP;      // #1585 (Materials M4): the body's live params, in the body's own reading (see packInstanceData)
layout(location=10) in vec4 a_engA;    // Phase 2 S4: engraving spine joints 0-1 (asset units, quad frame)
layout(location=11) in vec4 a_engB;    // Phase 2 S4: engraving spine joints 2-3
layout(location=12) in vec4 a_engC;    // Phase 2 S4: engraving spine joints 4-5
layout(location=13) in vec4 a_engP;    // Phase 2 S4: engraving params — x joint count (0 = no finish), y spacing, z width, w strength
layout(location=15) in vec2 a_brk;     // #2116 break-up: a scatter region's home-to-centroid vector (scene units, unit direction x mark box side); an orbit region's (mark box side, 0); 0 = neither
layout(location=14) in vec4 a_dist;    // #2010 P3 distortion channel: (shear, melt, tear, seed) — all 0 = the old quad (gl/itemDistort.mjs)
uniform float u_film;                  // 1 = the frame holds linear light
uniform vec2 u_canvas;
uniform float u_distHeat; // #2010 P3: the distortion channel's heat — 1 full, lowered (never 0) by the tier-2 shed
uniform vec3 u_smear;   // #309 velocity smear: x = stretch per scene-unit of
                        // per-frame velocity, y = max stretch factor,
                        // z = #594 PR3 squash (0 = stretch only, 1 = area held)
// #594 the CHIAROSCURO sun. ONE sun, never three-point: a rim or fill light
// breaks the rule — propose it on #594 before adding a second uniform set.
uniform vec4 u_sun;       // x, y (scene units), height above the plane, w = on (0/1)
uniform vec4 u_sunLight;  // rgb = palette-slot colour, a = intensity
uniform float u_ambient;  // light that reaches a mark facing away from the sun
// #781 KINEME: whole-mark motion. Slot i = (kind, period s, amp); kinds
// 1 spin (amp < 0: reversed), 2 osc (± deg), 3 pulse (± scale), 4 blink (duty), 5 bob (± units),
// 6 scatter (region out-and-back, x mark box), 7 orbit (circle through home, radius x mark box; amp < 0: reversed).
// Per instance a_inst4.z = slot + 1 (0 = still), a_inst4.w = phase [0,1) — except kind 9 (#2821, a layer's ROTATE
// spin, one slot per rate), where a_inst4.w is the mark's own signed period in seconds (negative = the other way).
// Beat clock BC7 (#2819): under clock law 5 the CPU works out each slot's phase in double (gl/kinemePhase.mjs) and sends it in
// row 2 = (first member's phase, second member's phase, 1 = spin phases ride a_def.w, 0), with u_kinemeTime 0 and u_break
// relative to now; under older laws row 2 is all zeros and every line below reads exactly what it read before.
// #2821 — the table is a 256 x 3 RGBA32F texture (KINEME_TABLE_MAX slots; it was a 16-slot uniform array), read with
// texelFetch, never filtered. Row 0 = (kind, period, amp, f): f is #2118's cross-fade weight w (0 = no fade, never
// enters; the member plays at 1 - w, the second at w). Row 1 = #2117's stack: the slot's SECOND member (kind, period,
// amp; kind 0 = a single kineme, never enters).
uniform highp sampler2D u_kinemeTab;
uniform float u_kinemeTime;
uniform vec3 u_break; // #2116 assemble: (tOut, tIn, armed) on the kineme clock; armed 0 (the default, and every scene with no trigger) = rest
uniform vec2 u_hands;     // x crooked, y open. 0 is today's quad and today's ink.
uniform float u_handsLate; // the crooked amount as the big marks feel it: the same dial, arriving later
// #1482 P3 — the spectrum the marks listen to. u_spec is a 256x4 R8 texture (rows: smoothed, peak, waveform, flux);
// u_specA = (map, scale, displace, colour); u_specN = instances in this draw. All amounts 0 never enters (today's quad).
uniform sampler2D u_spec;
uniform vec4 u_specA;
uniform float u_specN;
out float v_seed;
out vec2 v_uv;
out float v_opacity;
out vec3 v_ink;
out vec3 v_accent;
out vec3 v_light;
out vec2 v_world;   // #594 PR2: fragment position (scene units) for per-texel light
out vec4 v_rot;     // cos, sin of the instance rotation; x/y mirror signs
out vec4 v_cell;    // the instance's atlas cell (u0, v0, u1, v1): bevel taps never leave it
out float v_glass;    // #1129 PR2: per-instance glass flag — selects the soft-bevel variant
out float v_plate;    // #1548: per-instance plate flag — selects the radial ink ramp
out float v_wash;     // #1549: per-instance wash flag — selects the vertical ink ramp
out float v_stipple;  // #1549: per-instance stipple flag — selects the dot-field ink screen
out float v_chrome;   // #2767: per-instance chrome flag — selects the palette horizon ramp
out vec4 v_matP;      // #1585: per-instance material params — constant across the instance, like the flags
out vec2 v_au;        // Phase 2 S4: the fragment's position in the instance's own quad frame (asset units, centre 50)
out vec4 v_engA;      // Phase 2 S4: engraving joints/params — constant across the instance, like v_matP
out vec4 v_engB;
out vec4 v_engC;
out vec4 v_engP;
flat out vec4 v_dist; // #2010 P3: the distortion record — constant across the instance (flat: no interpolation)
void main() {
  // Cell is 400px for 200 units (2px/unit). Sample at texel centers:
  // the quad spans asset units [-49.75, 149.75] so that corner (0,0)
  // maps to the center of the first texel, aligning geometry with
  // the CLAMP_TO_EDGE-clamped UVs. (Half-texel offset.)
  vec2 au = a_corner * 199.5 - 49.75;
  v_au = au;   // Phase 2 S4: body-space position for the engraving field (pre-deformation, like v_uv)
  v_engA = a_engA; v_engB = a_engB; v_engC = a_engC; v_engP = a_engP;
  vec2 c = (au - 50.0) * a_inst0.zw;      // center on the 100x100 box, scale
  // the mark's own number (gl/markSeed.mjs), so it keeps its look while it moves; 0 = mark law 0, the position
  bool own = a_matP.w > 0.0;
  float seed = own ? fract(a_matP.w) : kc_hash12(a_inst0.xy);
  v_seed = seed;
  // Crooked Hand. Amount 0 never enters, so the quad stays the pre-hand path.
  // Size is weight: a big mark follows the dial's slower ride (gl/dialWeight.mjs). At rest the two are the same number.
  float hand = mix(u_hands.x, u_handsLate, smoothstep(0.3, 1.6, max(abs(a_inst0.z), abs(a_inst0.w))));
  if (own) hand *= 1.0 - floor(a_matP.w) / 64.0; // mid-morph the hand lets go, so the swap to the other mark shows no jump
  if (hand > 0.0) {
    float shear = (seed * 2.0 - 1.0) * hand * 0.45;
    float pinch = (fract(seed * 7.13) * 2.0 - 1.0) * hand * 0.35;
    c.x += c.y * shear;
    c.x *= 1.0 - pinch * clamp(c.y / 50.0, -1.0, 1.0);
    float sstr = fract(seed * 3.7);
    float sm = fract(sstr * 2.0) * 2.0 - 1.0;
    c.x *= 1.0 + hand * 0.30 * (sstr < 0.5 ? sm : sm * 0.25);
    c.y *= 1.0 + hand * 0.30 * (sstr < 0.5 ? sm * 0.25 : sm);
    float nstr = fract(seed * 9.31);
    float npick = floor(nstr * 4.0);
    vec2 ncorner = vec2(mod(npick, 2.0), floor(npick / 2.0));
    if (distance(a_corner, ncorner) < 0.5) {
      c *= 1.0 - hand * 0.35;
    }
    float fstr = fract(seed * 5.77);
    if (fstr > 0.5) {
      // law 1: the mirrored half turns over as the dial opens, each in its own time; law 0 mirrored at the first touch
      float from = 0.02 + (fstr - 0.5) * 0.12;
      c.x *= own ? cos(3.14159265 * smoothstep(from, from + 0.12, hand)) : -1.0;
    }
  }
  float kDeg = 0.0;   // #781 KINEME extra rotation (degrees)
  float kVis = 1.0;   // blink visibility
  vec2 kOff = vec2(0.0); // bob offset (scene units)
  // Gated on the slot: a still instance (0) never enters, so it is bit-for-bit
  // the pre-KINEME path.
  if (a_inst4.z > 0.5) {
    int kSlot = int(a_inst4.z + 0.5) - 1; // #2821: the table row's column
    vec4 kt = texelFetch(u_kinemeTab, ivec2(kSlot, 0), 0);
    vec3 km = kt.xyz;
    vec3 ko = texelFetch(u_kinemeTab, ivec2(kSlot, 2), 0).xyz; // BC7: the phase origins
    float per = max(km.y, 1e-3);
    float ph = fract(u_kinemeTime / per + a_inst4.w + ko.x);
    float wav = sin(ph * 6.28318530718);
    int kind = int(km.x + 0.5);
    if (kind == 1) kDeg = (km.z < 0.0 ? -ph : ph) * 360.0; // #1127: a negative amp turns the other way
    else if (kind == 9) {
      // #2821 ROTATE spin at the mark's own period: the kind-1 turn with its period (and direction) from a_inst4.w.
      float sp = max(abs(a_inst4.w), 1e-3);
      float sph = fract(u_kinemeTime / sp + a_def.w * ko.z);
      kDeg = (a_inst4.w < 0.0 ? -sph : sph) * 360.0;
    }
    else if (kind == 2) kDeg = km.z * wav;
    else if (kind == 3) c *= 1.0 + km.z * wav;
    else if (kind == 4) kVis = ph < km.z ? 1.0 : 0.0;
    else if (kind == 5) kOff = vec2(0.0, km.z * wav);
    else if (kind == 6) {
      // #2116 scatter: out and back along a_brk, delayed by phase so pieces leave in a ripple (SCATTER_WINDOW 0.6 / RIPPLE 0.4).
      // The delay form (not +phase) keeps every phase at rest at t = 0.
      float us = fract(u_kinemeTime / per - a_inst4.w * 0.4 + ko.x);
      float es = us < 0.6 ? 0.5 * (1.0 - cos(6.28318530718 * us / 0.6)) : 0.0;
      kOff = a_brk * (km.z * es);
    }
    else if (kind == 7) {
      // #2116 orbit: a circle of radius box * |amp| that passes through home, leaning at the piece's phase; a negative amp
      // circles the other way. The box side is the MARK's: packed in a_brk.x for a region, the quad's own for a whole mark.
      // cos(t) - 1 is written -2 sin^2(t / 2), so t = 0 is exactly (0, 0) — rest for every phase.
      float ob = a_brk.x > 0.0 ? a_brk.x : 100.0 * max(abs(a_inst0.z), abs(a_inst0.w));
      float ot = 6.28318530718 * fract(u_kinemeTime / per + ko.x);
      float oh = sin(0.5 * ot);
      vec2 oc = vec2(-2.0 * oh * oh, (km.z < 0.0 ? -1.0 : 1.0) * sin(ot));
      float ol = 6.28318530718 * a_inst4.w;
      float lc = cos(ol), ls = sin(ol);
      kOff = (ob * abs(km.z)) * vec2(oc.x * lc - oc.y * ls, oc.x * ls + oc.y * lc);
    }
    else if (kind == 8) {
      // #2116 assemble: a triggered one-shot. Armed only while a trigger is live (u_break.z), so an idle scene is rest.
      // A settle (tIn >= tOut) starts displaced and eases home, delayed by phase * 0.5 * per so pieces land in a ripple;
      // a scatter (tOut > tIn, an audio hit) flies out in 0.12 s and holds until the next settle. Cubic ease-out.
      if (u_break.z > 0.5) {
        float ae;
        if (u_break.x > u_break.y) {
          float ax = 1.0 - clamp((u_kinemeTime - u_break.x) / 0.12, 0.0, 1.0);
          ae = 1.0 - ax * ax * ax;
        } else {
          float ax = 1.0 - clamp((u_kinemeTime - u_break.y - a_inst4.w * 0.5 * per) / per, 0.0, 1.0);
          ae = ax * ax * ax;
        }
        kOff = a_brk * (km.z * ae);
      }
    }
    // #2118 phrases: while a step change cross-fades, the outgoing kineme plays at 1 - w (a pulse arrives pre-scaled in its
    // amp). 0 = no fade: a still, a single kineme and a stack never enter.
    float kfw = kt.w;
    if (kfw > 0.0) {
      float kfa = 1.0 - kfw;
      kDeg *= kfa;
      kOff *= kfa;
      kVis = 1.0 + kfa * (kVis - 1.0);
    }
    // #2117 stacking: a stack's second member, same phase, combined commutatively with the first (rotations and offsets add,
    // scale and visibility multiply). Gated on its kind, so a still or single-kineme instance never enters.
    vec3 kb = texelFetch(u_kinemeTab, ivec2(kSlot, 1), 0).xyz;
    if (kb.x > 0.5) {
      float phB = fract(u_kinemeTime / max(kb.y, 1e-3) + a_inst4.w + ko.y);
      float wavB = sin(phB * 6.28318530718);
      int kindB = int(kb.x + 0.5);
      float kDeg0 = kDeg; float kVis0 = kVis; vec2 kOff0 = kOff; // #2118: what the first member left, for the fade below
      if (kindB == 1) kDeg += (kb.z < 0.0 ? -phB : phB) * 360.0;
      else if (kindB == 2) kDeg += kb.z * wavB;
      else if (kindB == 3) c *= 1.0 + kb.z * wavB;
      else if (kindB == 4) kVis *= phB < kb.z ? 1.0 : 0.0;
      else if (kindB == 5) kOff += vec2(0.0, kb.z * wavB);
      else if (kindB == 6) {
        // #2118: scatter as a second member (a region phrase fading into it) — the kind-6 lines, added to the offset
        float usB = fract(u_kinemeTime / max(kb.y, 1e-3) - a_inst4.w * 0.4 + ko.y);
        float esB = usB < 0.6 ? 0.5 * (1.0 - cos(6.28318530718 * usB / 0.6)) : 0.0;
        kOff += a_brk * (kb.z * esB);
      }
      else if (kindB == 7) {
        // #2118: orbit as a second member — the kind-7 lines, added to the offset
        float obB = a_brk.x > 0.0 ? a_brk.x : 100.0 * max(abs(a_inst0.z), abs(a_inst0.w));
        float otB = 6.28318530718 * fract(u_kinemeTime / max(kb.y, 1e-3) + ko.y);
        float ohB = sin(0.5 * otB);
        vec2 ocB = vec2(-2.0 * ohB * ohB, (kb.z < 0.0 ? -1.0 : 1.0) * sin(otB));
        float olB = 6.28318530718 * a_inst4.w;
        float lcB = cos(olB), lsB = sin(olB);
        kOff += (obB * abs(kb.z)) * vec2(ocB.x * lcB - ocB.y * lsB, ocB.x * lsB + ocB.y * lcB);
      }
      // #2118: the incoming kineme of a fade plays at w — its share of the rotation, the offset and the visibility
      if (kfw > 0.0) {
        kDeg = kDeg0 + kfw * (kDeg - kDeg0);
        kOff = kOff0 + kfw * (kOff - kOff0);
        if (kindB == 4) kVis = kVis0 + kfw * ((phB < kb.z ? 1.0 : 0.0) - 1.0);
      }
    }
  }
  // #1482 P3 — spectrum marks. Which frequency a mark listens to (0..1 along the log axis, low to high):
  // map 0 INDEX (its place in the draw), 1 ANGLE (its rotation), 2 POSITION (its x), 3 HASH (its seed).
  // SCALE follows the smoothed level, DISPLACE the onsets (flux) along the mark's own seeded direction, COLOUR the peak.
  float specColour = 0.0;
  if (u_specA.y + u_specA.z + u_specA.w > 0.0) {
    int sm = int(u_specA.x + 0.5);
    float sk = sm == 0 ? float(gl_InstanceID) / max(u_specN - 1.0, 1.0)
             : sm == 1 ? fract(a_inst1.x / 360.0)
             : sm == 2 ? clamp(a_inst0.x / u_canvas.x, 0.0, 1.0)
             : seed;
    int sx = int(clamp(sk, 0.0, 1.0) * 255.0 + 0.5);
    float lvS = texelFetch(u_spec, ivec2(sx, 0), 0).r;
    float lvP = texelFetch(u_spec, ivec2(sx, 1), 0).r;
    float lvF = texelFetch(u_spec, ivec2(sx, 3), 0).r;
    c *= 1.0 + u_specA.y * lvS * 0.9;
    float sda = seed * 6.28318530718;
    kOff += vec2(cos(sda), sin(sda)) * (u_specA.z * lvF * 28.0);
    specColour = u_specA.w * lvP;
  }
  // #2010 P3 — the distortion channel's shear: the quad leans in its own frame (x moves with y, y-down: a positive
  // shear tips the top right), before rotation, so the lean travels with the mark. 0 never enters (the old quad).
  if (a_dist.x != 0.0) c.x -= c.y * a_dist.x * u_distHeat;
  v_dist = a_dist;
  float th = radians(a_inst1.x + kDeg);
  float co = cos(th), si = sin(th);
  vec2 rr = vec2(c.x * co - c.y * si, c.x * si + c.y * co);  // SVG rotate(), y-down
  // #1410 petri B1 — impact deform: squash the mark along its collision
  // axis (world space, post-rotation), area-preserving — the membrane
  // bulges across the axis by the reciprocal, so a dent reads as
  // pressure, not shrinkage. Amount 0 (every pre-B1 producer, every body
  // at rest) never enters, so the quad is bit-for-bit the old path.
  if (a_def.z > 0.0) {
    vec2 dax = a_def.xy;
    vec2 dalong = dax * dot(rr, dax);
    rr = dalong * (1.0 - a_def.z) + (rr - dalong) / (1.0 - a_def.z);
  }
  // #309 velocity smear: per-frame displacement (scene units) rides in
  // a_inst2.zw. The quad stretches along its own motion direction — the
  // trail system lives on the objects, zero fullscreen passes. At rest
  // (v = 0) this is exactly the old path.
  vec2 smv = a_inst2.zw;
  float sms = length(smv);
  if (sms > 1e-4) {
    vec2 smd = smv / sms;
    float smk = min(sms * u_smear.x, u_smear.y);
    rr += smd * (dot(rr, smd) * smk);
    // #594 PR3 squash-and-stretch: thin the mark across its motion so it
    // keeps its mass instead of growing. Gated so squash 0 is bit-for-bit
    // the plain smear (the recombine below is not exact in float).
    if (u_smear.z > 0.0) {
      vec2 along = smd * dot(rr, smd);
      rr = along + (rr - along) * mix(1.0, 1.0 / (1.0 + smk), u_smear.z);
    }
  }
  vec2 world = a_inst0.xy + rr + kOff;
  gl_Position = vec4(world.x / u_canvas.x * 2.0 - 1.0, 1.0 - world.y / u_canvas.y * 2.0, 0.0, 1.0);
  v_uv = vec2(mix(a_inst1.z, a_inst2.x, a_corner.x), mix(a_inst1.w, a_inst2.y, a_corner.y));
  v_opacity = a_inst1.y * kVis;
  v_ink = a_inst3.xyz;
  v_accent = vec3(a_inst3.w, a_inst4.xy);
  if (specColour > 0.0) v_ink = mix(v_ink, v_accent, min(specColour, 1.0));   // #1482 P3: ink moves toward its accent
  if (u_film > 0.5) {   // #2794 FILM: one colour a mark, decoded here and not at every pixel it covers
    v_ink = kc_srgb2lin(v_ink);
    v_accent = kc_srgb2lin(v_accent);
  }
  v_world = world;
  // Mirror = scale sign × atlas uv direction, so a sprite-space normal maps to
  // scene space however the instance was flipped or the cell was stored.
  float mx = (a_inst0.z < 0.0 ? -1.0 : 1.0) * (a_inst2.x < a_inst1.z ? -1.0 : 1.0);
  float my = (a_inst0.w < 0.0 ? -1.0 : 1.0) * (a_inst2.y < a_inst1.w ? -1.0 : 1.0);
  v_rot = vec4(co, si, mx, my);
  v_cell = vec4(a_inst1.zw, a_inst2.xy);
  v_glass = a_glass;   // #1129 PR2: constant across the instance — no interpolation error
  v_plate = a_plate;   // #1548: constant across the instance, same reasoning
  // #1549: the tail slot carries a material body CODE (packInstanceData:
  // 0 flat, 1 plate, 2 wash, 3 stipple) — decode the wash/stipple flags
  // from the raw code, then normalize v_plate to the plate-only flag
  // the M2 branch reads. Codes 0/1 leave both new flags at 0.
  v_wash = a_plate == 2.0 ? 1.0 : 0.0;
  v_stipple = a_plate == 3.0 ? 1.0 : 0.0;
  v_chrome = a_plate == 4.0 ? 1.0 : 0.0;
  v_plate = a_plate == 1.0 ? 1.0 : 0.0;
  v_matP = a_matP;   // #1585: the body's params ride alongside its code
  // #594 PR1: per-instance diffuse from the one sun, flat normal (0,0,1), at the
  // instance centre. Off → exactly vec3(1.0), so the unlit path is byte-identical.
  if (u_sun.w > 0.5) {
    vec3 L = normalize(vec3(u_sun.xy - a_inst0.xy, u_sun.z));
    v_light = vec3(u_ambient) + u_sunLight.rgb * (u_sunLight.a * L.z);
  } else {
    v_light = vec3(1.0);
  }
}`;

export const QUAD_VS = injectCommon(QUAD_VS_SRC);

const QUAD_FS_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_atlas;
uniform sampler2D u_growMap; // GROW: when each point of a mark is drawn (gl/growMap.mjs)
uniform float u_growTurn;    // the wave's and the breath's place in their turn, 0..1
uniform float u_liveTint;
uniform vec4 u_sun;        // #594: shared with the vertex stage (w = on)
uniform vec4 u_sunLight;   // #594: shared, rgb colour + intensity
uniform float u_ambient;   // #594: shared
uniform vec2 u_sunMat;     // #594 PR2: x = bevel strength (0 = flat per-instance light), y = specular
uniform float u_pool;      // #594: 0 = today's sun. Ink in the shadow, paper on the highlight.
uniform vec3 u_poolInk;    // #2796: the shadow's ink and the highlight's paper: the palette's under FILM, else the
uniform vec3 u_poolPaper;  // first POOL's fixed pair. Uploaded in the buffer's own light (linear under FILM).
uniform vec2 u_hands;      // y = Open Hand. 0 returns the current sample.
${BEVEL_GLSL}uniform float u_distHeat;  // #2010 P3: shared with the vertex stage — the heat scales melt and tear, never gates them
uniform float u_film;      // #2794: 1 = decode palette/atlas colour to linear light. 0 = pre-FILM, byte-identical
uniform float u_chromeHorizon; // #2767: per-Look chrome horizon position in mark-local y (0..1)
uniform vec3 u_chromeStops[5]; // #2767: Look palette stops (dark -> bright), uploaded in buffer colour space
in float v_seed;
in vec2 v_world;
in vec4 v_rot;
in vec4 v_cell;
in vec2 v_uv;
in float v_opacity;
in vec3 v_ink;
in vec3 v_accent;
in vec3 v_light;
in float v_glass;     // #1129 PR2: 1 = soft-bevel (glass), 0 = exact existing enamel path
in float v_plate;     // #1548: 1 = plate material (radial ink ramp), 0 = exact existing flat path
in float v_wash;      // #1549: 1 = wash material (vertical ink ramp), 0 = not wash
in float v_stipple;   // #1549: 1 = stipple material (dot-field ink screen), 0 = not stipple
in float v_chrome;    // #2767: 1 = chrome fill (palette horizon ramp), 0 = not chrome
in vec4 v_matP;       // #1585: the body's live params (the packer resolves defaults, so these are always the effective values)
in vec2 v_au;         // Phase 2 S4: fragment position in this instance's quad frame (asset units, centre 50)
in vec4 v_engA;       // Phase 2 S4: engraving spine joints 0-1 (quad frame); count rides v_engP.x
in vec4 v_engB;       // Phase 2 S4: engraving spine joints 2-3
in vec4 v_engC;       // Phase 2 S4: engraving spine joints 4-5
in vec4 v_engP;       // Phase 2 S4: [count, spacing, width, strength] — count 0 = this instance is not engraved
flat in vec4 v_dist;  // #2010 P3: (shear, melt, tear, seed) — melt/tear move the atlas sample below; 0 = today's sample
${PLATE_GLSL}
${WASH_GLSL}
${STIPPLE_GLSL}
${CHROME_GLSL}
${ENGRAVE_GLSL}
// GROW (gl/growMap.mjs): a mark's map at a point of its 100-unit box, never a neighbour's
vec2 growAt(vec2 p) {
  vec2 inset = vec2(${(0.5 / GROW_MAP_SIZE).toFixed(8)});
  return textureLod(u_growMap, v_engA.xy + clamp(p / 100.0, inset, 1.0 - inset) * v_engA.zw, 0.0).rg;
}
// COUNT (gl/countLaw.mjs): how far inside character c this point is, both in the character's own 100-unit box
float countAt(float c, vec2 p) {
  c = floor(c + 0.5);
  if (c < 0.0 || abs(p.x - 50.0) > 49.0 || abs(p.y - 50.0) > 49.0) return -50.0;
  vec2 at = (vec2(mod(c, ${COUNT_COLS}.0), floor(c / ${COUNT_COLS}.0)) + p / 100.0) * ${COUNT_CELL}.0;
  at.y += float(textureSize(u_growMap, 0).y - ${CHARS_HIGH});
  return textureLod(u_growMap, at / vec2(textureSize(u_growMap, 0)), 0.0).r;
}
out vec4 o;
void main() {
  // #2010 P3 — the distortion channel. The screen-space derivatives are taken FIRST, in uniform control flow (GLSL ES
  // 3.00 leaves them undefined inside per-fragment branches): the moved sample reads with the UNDISTORTED uv's
  // gradients, so the band cuts never pick a blurred mip. MELT and TEAR move the sample inside the instance's own cell
  // — suv — and every atlas read and every local frame below reads suv, so the bevel, Open Hand and the material
  // bodies follow the distorted ink. The branch is constant per instance (v_dist is flat); both amounts zero never
  // enters, and suv is v_uv: today's single sample, bit for bit.
  vec2 gdx = dFdx(v_uv);
  vec2 gdy = dFdy(v_uv);
  vec2 suv = v_uv;
  float growKeep = 1.0; // GROW: what is drawn of this fragment
  float dkeep = 1.0; // what TEAR and MELT leave of this fragment
  vec4 t;   // premultiplied
  if (v_dist.y + v_dist.z > 0.0) {
    vec2 dspan = v_cell.zw - v_cell.xy;
    vec2 loc = (v_uv - v_cell.xy) / dspan;   // 0..1 across the drawn quad in the asset's own frame (y-down)
    float dseed = v_dist.w * 97.0;
    float dmelt = v_dist.y * u_distHeat;
    float dtear = v_dist.z * u_distHeat;
    if (v_dist.z > 0.0) {
      // TEAR: horizontal bands (12 across the quad — about six through a glyph) slide sideways by seeded amounts,
      // with a sliver of air cut between them.
      float band = floor(loc.y * 12.0);
      loc.x -= (kc_hash12(vec2(band, dseed)) * 2.0 - 1.0) * dtear * 0.045;
      dkeep *= step(dtear * 0.14, fract(loc.y * 12.0));
    }
    if (v_dist.y > 0.0) {
      // MELT: each column's ink is pulled down by its own seeded length, more toward the foot of the mark (the
      // mark's own down — the drip turns with the letter).
      float col = loc.x * 18.0;
      float c0 = floor(col);
      float n = mix(kc_hash12(vec2(c0, dseed + 3.0)), kc_hash12(vec2(c0 + 1.0, dseed + 3.0)), smoothstep(0.0, 1.0, fract(col)));
      loc.y -= dmelt * 0.3 * n * n * smoothstep(0.3, 0.85, loc.y);
    }
    // inside the cell or nothing: a mask, not a branch, so the sample below is taken by every fragment
    dkeep *= step(0.0, loc.x) * step(loc.x, 1.0) * step(0.0, loc.y) * step(loc.y, 1.0);
    suv = v_cell.xy + clamp(loc, 0.0, 1.0) * dspan;
    t = textureGrad(u_atlas, suv, gdx, gdy) * dkeep;
  } else {
    t = texture(u_atlas, v_uv);
  }
  // GROW and WAVE (gl/growLaw.mjs): a line mark draws itself along its own length and carries a slow wave. The engraving
  // block holds its numbers (a line mark is never engraved), marked by a count of -1: engA = the cell of its map in
  // u_growMap, engB = which piece of the mark this quad shows, engC = (wave height, wave length, phase, rock), engP = (-1
  // less the swell, how much is drawn, breath, 1 = the wave grows from the root, 2 more = it goes sideways). The map (gl/growMap.mjs) holds when a point is drawn (0..1)
  // and how far it is to the free end of its line.
  if (v_engP.x < -0.5) {
   if (v_engP.x < -2.5) {
    // COUNT (gl/countLaw.mjs): the field inside the stamp is wiped and its writing rolls through it. engA = (middle, height,
    // step), engB = the characters now, engC = the ones before, engP = (-(3 + field ink + 3 x writing ink), roll, half window)
    vec2 cspan = v_cell.zw - v_cell.xy;
    vec2 cp = (suv - v_cell.xy) / cspan * 199.5 - 49.75 - v_engA.xy;
    float cpx = 199.5 * max(length(gdx / cspan), length(gdy / cspan)); // the mark's units in a pixel
    float ccode = floor(-v_engP.x - 2.5);
    vec2 cin = clamp((v_engP.zw - abs(cp)) / max(cpx, 1e-4) + 0.5, 0.0, 1.0);
    float cfield = cin.x * cin.y;
    float cn = v_engB.y < -0.5 ? 1.0 : v_engB.z < -0.5 ? 2.0 : v_engB.w < -0.5 ? 3.0 : 4.0;
    float cx = cp.x / v_engA.w + 0.5 * cn;
    int ci = int(clamp(floor(cx), 0.0, cn - 1.0));
    float csize = ${COUNT_CAP}.0 / v_engA.z;
    vec2 cq = vec2((cx - float(ci) - 0.5) * v_engA.w, cp.y);
    float cnow = v_engB[ci];
    float cwas = v_engC[ci];
    float croll = abs(cnow - cwas) < 0.5 ? 1.0 : v_engP.y;
    float ctravel = v_engP.w + 0.5 * v_engA.z;
    float cd = countAt(cnow, 50.0 + csize * (cq - vec2(0.0, (1.0 - croll) * ctravel)));
    if (croll < 1.0) cd = max(cd, countAt(cwas, 50.0 + csize * (cq + vec2(0.0, croll * ctravel))));
    float cink = clamp(cd / csize / max(cpx, 1e-4) + 0.5, 0.0, 1.0);
    float cwrite = floor(ccode / 3.0);
    float cbase = ccode - 3.0 * cwrite;
    vec4 cfill = cbase < 0.5 ? vec4(0.0) : cbase < 1.5 ? vec4(1.0, 0.0, 0.0, 1.0) : vec4(0.0, 1.0, 0.0, 1.0);
    vec4 ctext = cwrite < 1.5 ? vec4(1.0, 0.0, 0.0, 1.0) : vec4(0.0, 1.0, 0.0, 1.0);
    t = mix(t, mix(cfill, ctext, cink), cfield) * dkeep;
    growKeep = -1.0; // the cell holds the old writing: nothing may strike it a second time
   } else {
    vec2 gspan = v_cell.zw - v_cell.xy;
    vec2 gau = (suv - v_cell.xy) / gspan * 199.5 - 49.75;
    vec2 gp = v_engB.xy + (gau - 50.0) * v_engB.zw;   // the point in the mark's own 100-unit box
    float gside = step(1.5, v_engP.w);
    float greach = mix(1.0, growAt(gp).x, v_engP.w - 2.0 * gside);
    float goff = v_engC.x * greach * sin(6.28318530718 * (mix(gp.x, gp.y, gside) / v_engC.y + v_engC.z - u_growTurn));
    gp += goff * vec2(gside, 1.0 - gside);
    // the whole mark swings (engC.w) and breathes (engP.x below -1) around its middle
    float gsway = sin(6.28318530718 * (u_growTurn + v_engC.z));
    float grock = v_engC.w * gsway;
    gp = 50.0 + mat2(cos(grock), -sin(grock), sin(grock), cos(grock)) * (gp - 50.0) / (1.0 + (-1.0 - v_engP.x) * gsway);
    vec2 gloc = ((gp - v_engB.xy) / v_engB.zw + 99.75) / 199.5;
    float gkeep = dkeep * step(0.0, gloc.y) * step(gloc.y, 1.0) * step(0.0, gloc.x) * step(gloc.x, 1.0);
    suv = v_cell.xy + clamp(gloc, 0.0, 1.0) * gspan;
    vec2 gm = growAt(gp);
    // the pen: everything drawn before it shows, over a short soft edge; 1 shows all, 0 nothing
    float gfront = v_engP.y * 1.03;
    gkeep *= 1.0 - smoothstep(gfront - 0.03, gfront, gm.x);
    // the breath: free ends draw back a little and return, each line in its own time
    float gebb = v_engP.z * (0.5 - 0.5 * cos(6.28318530718 * (u_growTurn + v_engC.z + gm.x)));
    gkeep *= smoothstep(gebb - 1.0, gebb, gm.y);
    t = textureGrad(u_atlas, suv, gdx, gdy) * gkeep;
    growKeep = gkeep;
   }
  }
  // Open Hand. Amount 0 never enters. The seed picks the ink: stroke, hollow, double, crop.
  if (u_hands.y > 0.0) {
    vec2 span = max(v_cell.zw - v_cell.xy, vec2(1e-4));
    vec2 local = (suv - v_cell.xy) / span;
    float d = length(local - 0.5);
    float istr = fract(v_seed * 3.3);
    float ipick = floor(istr * 4.0);
    if (ipick < 0.5) {
      float edge = smoothstep(0.05, 0.22, d) * (1.0 - smoothstep(0.34, 0.48, d));
      t.a *= mix(1.0, edge, u_hands.y);
      t.rgb *= mix(1.0, edge, u_hands.y);
    } else if (ipick < 1.5) {
      float hole = 1.0 - smoothstep(0.12, 0.22, d);
      float keep = 1.0 - u_hands.y * hole * (0.45 + 0.4 * v_seed);
      t.a *= keep;
      t.rgb *= keep;
    } else if (ipick < 2.5) {
      // double: second strike of the same cell, offset a few texels along a
      // seeded direction, mixed in faint. Clamped to the cell.
      float dstr = fract(v_seed * 4.9);
      float dang = dstr * 6.28318530718;
      vec2 ddir = vec2(cos(dang), sin(dang));
      vec2 uv2 = clamp(v_cell.xy + (local + ddir * u_hands.y * 0.015) * span, v_cell.xy, v_cell.zw);
      vec4 t2 = growKeep < 0.0 ? t : texture(u_atlas, uv2) * growKeep;
      t = mix(t, t2, u_hands.y * 0.35);
    } else {
      // crop: seeded window holds part of the mark back. Edge sits at
      // 0.4..0.6 so the window never keeps less than 40% of the cell.
      float cstr = fract(v_seed * 6.1);
      float cfg = floor(cstr * 4.0);
      float cedge = 0.4 + fract(cstr * 7.0) * 0.2;
      float coord = cfg < 0.5 ? local.x : cfg < 1.5 ? 1.0 - local.x : cfg < 2.5 ? local.y : 1.0 - local.y;
      float keep = 1.0 - smoothstep(cedge, cedge + 0.08, coord);
      float cmix = mix(1.0, keep, u_hands.y);
      t.a *= cmix;
      t.rgb *= cmix;
    }
  }
  // #2794 FILM: palette colours arrive as authored sRGB varyings and
  // decode to linear in the vertex stage, once a mark and not once a
  // pixel, so the material ramps below interpolate in linear light. The mask channels (t.r/t.g/t.b) are coverage, not
  // colour, and stay as sampled — the base grey is coverage-weighted
  // hardcoded white/black, exact in both spaces. FILM off: ink/accent
  // are the varyings themselves, byte-identical.
  vec3 ink = v_ink;
  vec3 accent = v_accent;
  if (u_liveTint > 0.5) {
    // Spine D: t.r is premultiplied ink mask, t.g is premultiplied accent mask,
    // t.b is the base grayscale mask (for hardcoded whites/blacks).
    // The asset SVG was baked using pure red (#ff0000) for ink, green (#00ff00) for accent.
    float inkA = max(0.0, t.r - t.b);
    float accA = max(0.0, t.g - t.b);
    vec3 color = inkA * ink + accA * accent + vec3(t.b);
    float alpha = t.a;
    // #1548 (Materials M2): the plate ramp re-paints the ink channel —
    // the retired SVG def (plateBody.mjs) as a radial gradient inside
    // the glyph's own box: accent at the heart, ink by 55% of the
    // radius, coverage dissolving 0.9 → 0.85 → 0.2 toward the rim.
    // Only the ink term changes; the accent (vein) channel and the
    // base stay flat, exactly as the SVG layer painted them. The
    // faded ink coverage comes out of the union alpha by the same
    // amount it leaves the colour. v_plate = 0 never enters, so the
    // flat path above is bit-identical.
    if (v_plate > 0.5) {
      vec2 pspan = max(v_cell.zw - v_cell.xy, vec2(1e-4));
      vec2 plocal = (suv - v_cell.xy) / pspan;
      float aMul;
      vec3 inkCol = plateShade(plocal, ink, accent, v_matP.xyz, aMul);
      color = inkA * aMul * inkCol + accA * accent + vec3(t.b);
      alpha = clamp(t.a - inkA * (1.0 - aMul), 0.0, t.a);
    }
    // #1549 (Materials M3): the wash ramp re-paints the ink channel —
    // the retired SVG def (washBody.mjs) as a vertical linear gradient
    // inside the glyph's own box: accent at the top edge shading to
    // ink at the bottom edge. The def declares no opacity stops, so
    // coverage is untouched — only the ink term's colour changes; the
    // accent (vein) channel and the base stay flat, exactly as the
    // SVG layer painted them.
    else if (v_wash > 0.5) {
      vec2 wspan = max(v_cell.zw - v_cell.xy, vec2(1e-4));
      vec2 wlocal = (suv - v_cell.xy) / wspan;
      color = inkA * washShade(wlocal, ink, accent, v_matP.xy) + accA * accent + vec3(t.b);
    }
    // #1549 (Materials M3): the stipple screen re-paints the ink
    // channel — the retired SVG def (stippleBody.mjs) as a dot field
    // inside the glyph's own box: ink inside the large dot, accent
    // inside the small dot, nothing in the gaps. The accent (vein)
    // channel and the base stay flat, exactly as the SVG layer
    // painted them. The gaps' lost ink coverage comes out of the
    // union alpha by the same amount it leaves the colour (the plate
    // branch's bookkeeping).
    else if (v_stipple > 0.5) {
      vec2 sspan = max(v_cell.zw - v_cell.xy, vec2(1e-4));
      vec2 slocal = (suv - v_cell.xy) / sspan;
      float saMul;
      vec3 inkCol = stippleShade(slocal, ink, accent, v_matP.x, saMul);
      color = inkA * saMul * inkCol + accA * accent + vec3(t.b);
      alpha = clamp(t.a - inkA * (1.0 - saMul), 0.0, t.a);
    }
    // #2767 (Loot CH1): the chrome fill re-paints the ink channel with a
    // compressed dark-bright-dark reflection ramp through the Look's own
    // palette stops and a sharp horizon line at u_chromeHorizon in mark-local y.
    // Composes with glass (soft-bevel / caustic / striation) independently.
    else if (v_chrome > 0.5) {
      vec2 cspan = max(v_cell.zw - v_cell.xy, vec2(1e-4));
      vec2 clocal = (suv - v_cell.xy) / cspan;
      color = inkA * chromeShade(clocal.y, u_chromeHorizon, u_chromeStops) + accA * accent + vec3(t.b);
    }
    o = vec4(color * v_opacity, alpha * v_opacity);
  } else {
    // #1549: stipple also survives this baked-sample path (the
    // headless export, studio.py still): a dot screen needs no
    // channel decomposition, so the sample's coverage is screened by
    // the same dot test and the exported glyph is the dot field in
    // its baked colours. The colour-ramp materials (plate/wash) have
    // no such form — they render flat here and are disclosed instead
    // (sceneContract.warnUnsupportedMaterials).
    vec4 st = t;
    if (v_stipple > 0.5) {
      vec2 xspan = max(v_cell.zw - v_cell.xy, vec2(1e-4));
      vec2 xlocal = (suv - v_cell.xy) / xspan;
      float cover = stippleCover(xlocal, v_matP.x);
      st.rgb *= cover;
      st.a *= cover;
    }
    // #2794 FILM: the baked atlas texel carries authored sRGB colour;
    // decode the straight colour to linear, keep the coverage.
    if (st.a > 1e-6) {
      if (u_film > 0.5) st.rgb = kc_srgb2lin(st.rgb / st.a) * st.a;
    }
    o = vec4(st.rgb * v_opacity, st.a * v_opacity);
  }
  // Phase 2 S4 — the ENGRAVING finish (engine/engraveBody.mjs): body-space
  // contour lines bound to the spine joints the instance carries. Ruled in
  // this item's own fragment, in its own quad frame (v_au), so the line
  // field rides the skeleton wherever the pose puts it — and composite
  // ORDER falls out of the item stream: in the five-pass target
  // (back feathers -> bent wings -> body -> ornaments -> engraving) the
  // engraving darkens the body's own ink here, at the body's draw; pieces
  // drawn later in the stream (wings, ornaments) paint over the lines
  // where they overlap the body, the S3/S5 rebase seam named in the S4
  // staging report. A SOFT MULTIPLY: the factor darkens rgb toward the
  // line colour, weighted by the body's own coverage (o.a) so lines live
  // only inside the silhouette and feather at its antialiased edge.
  // Gated on the packed joint count: count 0 (every non-creature
  // instance, and creatures with the finish off) never enters, so the
  // pre-S4 quad is bit-identical off the branch.
  if (v_engP.x > 1.5) {
    float ef = engraveShade(v_au, v_engA, v_engB, v_engC, v_engP);
    o.rgb *= mix(1.0, ef, clamp(o.a, 0.0, 1.0));
  }
  // #594: light the premultiplied colour; alpha untouched, rgb capped at alpha.
  // Gated on the uniform, not on v_light: the unlit path must not even clamp
  // (live-tint rgb can legitimately sit a hair above a), so off stays byte-identical.
  if (u_sun.w > 0.5) {
    if (u_sunMat.x > 0.0) {
      // #594 PR2 bevel-from-alpha (the Sprite Lamp trick): the mark's own alpha
      // is its height field, so edges slope and interiors face the camera — no
      // asset changes. Four taps, clamped inside this instance's atlas cell so a
      // neighbouring cell can never leak into the slope.
      vec2 tx = 1.0 / vec2(textureSize(u_atlas, 0));
      vec2 lo = min(v_cell.xy, v_cell.zw) + 0.5 * tx;
      vec2 hi = max(v_cell.xy, v_cell.zw) - 0.5 * tx;
      // Taps 2 texels out: a 1-texel slope turns 8-bit alpha steps into banding.
      // #1129 PR2: the glass variant spreads the taps (GLASS_BEVEL.tapTexels),
      // gentles the slope (bevelScale) and broadens the specular (specPow) —
      // frosted volume, not enamel edge. Non-glass keeps the exact existing
      // values: mix(x, y, 0.0) is bit-identical to x, so the enamel path below
      // is untouched.
      vec2 st = mix(2.0, ${GLASS_BEVEL.tapTexels.toFixed(1)}, v_glass) * tx;
      vec2 lean = vec2(0.0);
      if (u_bevelMix.x > 0.0) {
      float aL = texture(u_atlas, clamp(suv - vec2(st.x, 0.0), lo, hi)).a;
      float aR = texture(u_atlas, clamp(suv + vec2(st.x, 0.0), lo, hi)).a;
      float aU = texture(u_atlas, clamp(suv - vec2(0.0, st.y), lo, hi)).a;
      float aD = texture(u_atlas, clamp(suv + vec2(0.0, st.y), lo, hi)).a;
      // Dead zone: slopes under ~2 alpha steps are quantization noise on a flat
      // face, not an edge — they read as flat instead of as fine stripes.
      // #1129 PR2: preserved exactly in the wide-tap variant. On a flat face
      // the gradient is ~0 at any tap distance, so the same threshold still
      // kills banding; on an edge the wider taps only ever make |g| larger.
      vec2 g = vec2(aL - aR, aU - aD);
      g = sign(g) * max(abs(g) - 2.0 / 255.0, 0.0);
      float k = u_sunMat.x * 6.0 * mix(1.0, ${GLASS_BEVEL.bevelScale.toFixed(2)}, v_glass);
      lean = g * k * u_bevelMix.x;
      }
      // #2797: the other edges read the mark's distance field. BEVEL is their width; the glass variant is gentler.
      if (u_bevelMix.x < 1.0) {
        lean += bevelLean(suv, lo, hi, tx, ${BEVEL_REACH.toFixed(1)} * u_sunMat.x) * mix(1.0, ${GLASS_BEVEL.bevelScale.toFixed(2)}, v_glass);
      }
      vec3 n = normalize(vec3(lean, 1.0));
      n.xy *= v_rot.zw;                                               // mirror
      n.xy = vec2(n.x * v_rot.x - n.y * v_rot.y, n.x * v_rot.y + n.y * v_rot.x); // rotate
      vec3 L = normalize(vec3(u_sun.xy - v_world, u_sun.z));
      float diff = max(dot(n, L), 0.0);
      vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));                   // viewer straight on
      float spec = u_sunMat.y * pow(max(dot(n, H), 0.0), mix(48.0, ${GLASS_BEVEL.specPow.toFixed(1)}, v_glass)); // tight, enamel-like; broad for glass
      // #1129 PR3: caustic shimmer — one octave of the shared kc_vnoise chunk
      // (#196, procedural: no texture, no upload, per the #1079 lesson) breaks
      // the broad glass specular into luminous micro-variation. Per-instance
      // offset via v_seed so bodies don't share a noise pattern; the sun sweep
      // provides the motion (no time uniform). Glass-gated: mix(1.0, c, 0.0)
      // is bit-identical to 1.0 (c is finite, so c * 0.0 is +0.0), so the
      // enamel specular below is untouched.
      float causticN = kc_vnoise(suv * ${GLASS_CAUSTIC.freq.toFixed(1)} + v_seed * 17.0);
      spec *= mix(1.0, ${GLASS_CAUSTIC.base.toFixed(2)} + ${GLASS_CAUSTIC.amp.toFixed(2)} * causticN, v_glass);
      // #1129 PR4: internal striations — faint vertical luminance banding
      // inside the glass body, via local-y modulation of the diffuse term.
      // Noise-warped (shared kc_vnoise chunk, procedural: no texture, no
      // upload, per the #1079 lesson) so the bands read as layered depth,
      // not surface paint. Masked by the body's own alpha (o.a) so bands
      // never paint outside the silhouette; per-instance offset via v_seed
      // so bodies don't share a pattern. Glass-gated: mix(1.0, s, 0.0) is
      // bit-identical to 1.0 (s is finite — sine, clamp and a finite warp —
      // so s * 0.0 is +0.0 and 1.0 + 0.0 is 1.0), so the enamel diffuse
      // below is untouched.
      vec2 sLo = min(v_cell.xy, v_cell.zw);
      vec2 sHi = max(v_cell.xy, v_cell.zw);
      vec2 sLocal = (suv - sLo) / max(sHi - sLo, vec2(1e-4));
      float strWarp = kc_vnoise(suv * ${GLASS_STRIATION.warpFreq.toFixed(1)} + v_seed * ${GLASS_STRIATION.seedOffset.toFixed(1)});
      float strBand = sin((sLocal.y * ${GLASS_STRIATION.freq.toFixed(1)} + strWarp * ${GLASS_STRIATION.warpAmp.toFixed(1)}) * 6.28318530718);
      float strMul = mix(1.0, 1.0 + ${GLASS_STRIATION.amp.toFixed(3)} * strBand * clamp(o.a, 0.0, 1.0), v_glass);
      float wrap = max(diff * 0.65 + 0.35, 0.0) * strMul;
      vec3 lit = vec3(u_ambient) + u_sunLight.rgb * (u_sunLight.a * wrap);
      o.rgb = o.rgb * lit + u_sunLight.rgb * (spec * u_sunLight.a) * o.a;
      // #2794: the alpha cap is the encoded pipeline's ceiling. Under
      // FILM the buffer is linear HDR — specular highlights may pass
      // alpha and the resolve curve rolls them off. Off: same min().
      if (u_film < 0.5) o.rgb = min(o.rgb, vec3(o.a));
      if (u_pool > 0.0) {
        float night = 1.0 - wrap;
        o.rgb = mix(o.rgb, u_poolInk * o.a, u_pool * night * 0.7);
        o.rgb = mix(o.rgb, u_poolPaper * o.a, u_pool * wrap * spec);
        if (u_film < 0.5) o.rgb = min(o.rgb, vec3(o.a));
      }
    } else {
      o.rgb = o.rgb * v_light;
      if (u_film < 0.5) o.rgb = min(o.rgb, vec3(o.a));
    }
  }
}`;

// #1129 PR3: the fragment stage joins the shared chunk library (#196) so the
// caustic term can use kc_vnoise instead of an inline noise duplicate (the
// chunk selfcheck bans those). Unused chunks compile out; the unlit path is
// unaffected — see glassCaustic.selfcheck.mjs.
export const QUAD_FS = injectCommon(QUAD_FS_SRC);

// #2645 — LEAN quad fragment stages: QUAD_FS with the optional branches a
// draw cannot reach compiled out (each branch test replaced by a constant
// `false`, so the compiler drops the body). Why: software GL (SwiftShader,
// every CI runner) runs a fragment shader as masked SIMD and executes EVERY
// branch body for every fragment, taken or not. On the factory boot (~470-840
// plate-material instances, ~5-8 M fragments of quad area) the one instanced
// mark draw cost ~2-5 s per frame, most of it in branches the frame never
// enters (sun bevel taps + value noise, engraving, melt/tear, Open Hand, the
// wash/stipple ramps). The renderer picks the variant per draw from the
// uniforms and the packed instance data (renderer.mjs quadFeatureMask): a
// branch is dropped only when it is proved that no fragment of the draw could
// enter it, so a variant's output is QUAD_FS's output bit for bit. A draw
// that needs every branch uses QUAD_FS itself. Each test must be found
// exactly as listed, or the variant refuses to build: a QUAD_FS edit that
// moves a branch test has to be mirrored here, never silently skipped.
// Order matters: the stipple else-if is replaced before the bare stipple test.
// Every branch listed here is A/B'd pixel-exact against QUAD_FS on the same
// held frame (src/gl/quadLean.selfcheck.mjs).
// #2794 FILM (appended last, so every earlier bit is unchanged): the frame's colour space. FILM's tests are not all
// `if (…) {` blocks — they are the u_film tests themselves (decode blocks, ternaries, and the off path's alpha caps) —
// so with the bit clear each `u_film > 0.5` reads `false` and each `u_film < 0.5` reads `true`: exactly what the uniform
// reads at 0, so the variant is QUAD_FS with u_film = 0, bit for bit, and software GL stops paying for FILM while it is
// off (every e2e frame: e2e-smoke ran 13.7 min vs main's 7.1 with FILM off before this bit).
export const QUAD_FEATURES = Object.freeze([
  'dist',
  'hands',
  'plate',
  'wash',
  'stipple',
  'eng',
  'sun',
  'texel',
  'grow',
  'chrome',
  'film',
]);
export const QUAD_FEATURE_ALL = (1 << QUAD_FEATURES.length) - 1;
const QUAD_FEATURE_TESTS = Object.freeze({
  dist: ['if (v_dist.y + v_dist.z > 0.0) {'], // melt / tear (a_dist.y, a_dist.z)
  hands: ['if (u_hands.y > 0.0) {'], // Open Hand (u_hands.y)
  plate: ['if (v_plate > 0.5) {'], // plate ramp (a_plate == 1)
  wash: ['else if (v_wash > 0.5) {'], // wash ramp (a_plate == 2)
  stipple: ['else if (v_stipple > 0.5) {', 'if (v_stipple > 0.5) {'], // stipple, live-tint path then baked path (a_plate == 3)
  chrome: ['else if (v_chrome > 0.5) {'], // #2767 chrome fill (a_plate == 4)
  eng: ['if (v_engP.x > 1.5) {'], // engraving (a_engP.x)
  sun: ['if (u_sun.w > 0.5) {'], // the sun (u_sun.w)
  grow: ['if (v_engP.x < -0.5) {'], // GROW and WAVE (a_engP.x)
  texel: ['if (st.a > 1e-6) {'], // FILM's decode of a baked texel: never on the live tint path, never with FILM off
});
// #2794: FILM's token tests — [test, constant it reads with the bit clear, exact count in QUAD_FS].
export const QUAD_FILM_TESTS = Object.freeze([
  ['u_film > 0.5', 'false', 1], // atlas texel decode
  ['u_film < 0.5', 'true', 3], // the encoded pipeline's alpha caps (lit, pool, plain light)
]);
/** QUAD_FS with every branch whose feature bit is clear in `mask` compiled out. */
export function quadFsVariant(mask) {
  let out = QUAD_FS;
  QUAD_FEATURES.forEach((f, bit) => {
    if (mask & (1 << bit)) return;
    if (f === 'film') {
      for (const [test, constant, count] of QUAD_FILM_TESTS) {
        const got = out.split(test).length - 1;
        if (got !== count) throw new Error(`[gl] quadFsVariant: "${test}" found ${got}x, expected ${count}x`);
        out = out.split(test).join(constant);
      }
      return;
    }
    for (const test of QUAD_FEATURE_TESTS[f]) {
      const got = out.split(test).length - 1;
      if (got !== 1) throw new Error(`[gl] quadFsVariant: "${test}" found ${got}x, expected once`);
      out = out.split(test).join(test.startsWith('else') ? 'else if (false) {' : 'if (false) {');
    }
  });
  return out;
}

// #2178 — the ferrofluid's field-body vertex shader (the GPU seating channel,
// engine/dishFluidChannel.mjs). Pairs with QUAD_FS: it fills every varying QUAD_FS reads,
// so the pooled body shades exactly like an ordinary item — same live tint, same sun, same
// glass/plate paths (all gated off here: the body is plain stamps). There is NO instance
// buffer: an instance is a seat index (gl_InstanceID over a sub-cell lattice, 3×3 per dish
// cell, sub-major) and everything about it — whether it exists, where it sits, what it
// wears, how big and how turned — is a pure function of (seed, seat, density texture,
// vocabulary texture), transcribed seat-for-seat from the channel module's JS model
// (fieldBodySeatModel), which the selfcheck pins against a grown field. The gates, in
// order: vocabulary cell degenerate (the asset never baked) → bedrock-blocked → below the
// density floor → the density-shaped fill draw. A gated instance collapses to a single
// clip-space point and draws nothing. The body carries no kineme, no region animation and
// no spectrum response — disclosed in the channel module; engine-note lever 1 sanctions a
// kineme-less body. The seating hash is the kernel's hashU32 transcribed to uint math over
// the fluid channel constant (0xc91a0618), draws quantized to the top 24 bits so the JS
// model and this shader agree exactly.
const FIELD_VS_SRC = `#version 300 es
layout(location=0) in vec2 a_corner;   // 0..1 quad corner (the renderer's unit quad)
uniform float u_film;                  // 1 = the frame holds linear light
uniform vec2 u_canvas;                 // scene px
uniform sampler2D u_density;           // RG8: R = density byte, G = bedrock flag
uniform sampler2D u_vocab;             // RGBA32F: row 0 = atlas cell, row 1 = effective ink rgb
uniform uint u_seed;                   // the fluid cycle's seed key
uniform float u_floor;                 // the density floor (0.25)
uniform float u_vocabCount;            // vocabulary size (>= 1)
uniform float u_recon;                 // #2182 WS3: density read — 0 cell texel (legacy), 1 bilinear, 2 bicubic
uniform float u_scaleBase;             // the stamp scale law for this canvas
uniform vec3 u_accent;                 // the palette ink, as the body's accent tint
uniform float u_opacity;               // the layer's group opacity
uniform vec4 u_sun;                    // shared with QUAD_VS: sun position/dir + on flag
uniform vec4 u_sunLight;               // sun colour + intensity
uniform float u_ambient;               // ambient light level
uniform vec2 u_hands;                  // shared with QUAD_VS: crooked-hand amounts (world, local)
out float v_seed;
out vec2 v_world;
out vec4 v_rot;
out vec4 v_cell;
out vec2 v_uv;
out float v_opacity;
out vec3 v_ink;
out vec3 v_accent;
out vec3 v_light;
out float v_glass;
out float v_plate;
out float v_wash;
out float v_stipple;
out float v_chrome;
out vec4 v_matP;
out vec2 v_au;
out vec4 v_engA;
out vec4 v_engB;
out vec4 v_engC;
out vec4 v_engP;
flat out vec4 v_dist;

uint fbHash(uint index) {
  uint h = u_seed ^ (0xc91a0618u * 0x9e3779b9u) ^ (index * 0x85ebca6bu);
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  h = h ^ (h >> 16u);
  return h == 0u ? 1u : h;
}
float fbHash01(uint index) { return float(fbHash(index) >> 8u) / 16777216.0; }

// #2182 WS3 — the display-resolution read of the density field (transcribed from fieldBodyReconDensity in
// engine/dishFluidChannel.mjs). p is in cell units; texel centres sit at +0.5; edges clamp.
float fbTexel(int i, int j) { return texelFetch(u_density, ivec2(clamp(i, 0, 95), clamp(j, 0, 53)), 0).r; }
vec4 fbCr(float t) {
  return vec4(-0.5 * t * t * t + t * t - 0.5 * t, 1.5 * t * t * t - 2.5 * t * t + 1.0,
              -1.5 * t * t * t + 2.0 * t * t + 0.5 * t, 0.5 * t * t * t - 0.5 * t * t);
}
float fbRecon(vec2 u) {
  vec2 q = u - 0.5;
  int i0 = int(floor(q.x));
  int j0 = int(floor(q.y));
  vec2 f = q - vec2(float(i0), float(j0));
  if (u_recon < 1.5) {
    float a = mix(fbTexel(i0, j0), fbTexel(i0 + 1, j0), f.x);
    float b = mix(fbTexel(i0, j0 + 1), fbTexel(i0 + 1, j0 + 1), f.x);
    return mix(a, b, f.y);
  }
  vec4 wx = fbCr(f.x);
  vec4 wy = fbCr(f.y);
  float v = 0.0;
  for (int m = 0; m < 4; m++) {
    float row = 0.0;
    for (int k = 0; k < 4; k++) row += wx[k] * fbTexel(i0 - 1 + k, j0 - 1 + m);
    v += wy[m] * row;
  }
  return clamp(v, 0.0, 1.0);
}

void main() {
  uint id = uint(gl_InstanceID);
  uint sub = id / 5184u;
  uint cell = id % 5184u;
  uint seat = cell * 9u + sub;
  int cx = int(cell % 96u);
  int cy = int(cell / 96u);
  vec2 texel = texelFetch(u_density, ivec2(cx, cy), 0).rg;
  float d = texel.r;
  if (u_recon > 0.5) d = fbRecon(vec2(float(cx) + fbHash01(420000u + seat), float(cy) + fbHash01(430000u + seat)));
  // the vocabulary pick happens before the gates: its cell decides gate 0
  uint vi = min(uint(fbHash01(410000u + seat) * u_vocabCount), uint(u_vocabCount) - 1u);
  vec4 cellRect = texelFetch(u_vocab, ivec2(int(vi), 0), 0);
  vec3 effInk = texelFetch(u_vocab, ivec2(int(vi), 1), 0).rgb;
  bool dead = cellRect.z <= cellRect.x || texel.g > 0.5 || d < u_floor
    || fbHash01(400000u + seat) >= clamp((d - u_floor) / 0.18, 0.0, 1.0);
  float jx = (float(cx) + fbHash01(420000u + seat)) * (u_canvas.x / 96.0);
  float jy = (float(cy) + fbHash01(430000u + seat)) * (u_canvas.y / 54.0);
  vec2 pos = vec2(jx, jy);
  float scale = u_scaleBase * (0.45 + 0.55 * d);
  float rotDeg = fbHash01(440000u + seat) * 360.0;
  float th = radians(rotDeg);
  float co = cos(th);
  float si = sin(th);
  float au = a_corner.x * 199.5 - 49.75;
  float av = a_corner.y * 199.5 - 49.75;
  v_au = vec2(au, av);
  vec2 c = (vec2(au, av) - 50.0) * scale;
  // the crooked hand, transcribed from QUAD_VS (the shared u_hands law): the seed is the
  // position hash, exactly as the quad path seeds it from the instance position
  float seed = kc_hash12(pos);
  v_seed = seed;
  if (u_hands.x > 0.0) {
    float bend = (kc_hash12(pos + 7.31) - 0.5) * u_hands.x * 0.30;
    float bt = bend;
    float bc = cos(bt); float bs = sin(bt);
    c = mat2(bc, -bs, bs, bc) * c;
    c *= 1.0 + (kc_hash12(pos + 13.7) - 0.5) * u_hands.x * 0.22;
  }
  vec2 rr = vec2(c.x * co - c.y * si, c.x * si + c.y * co);
  vec2 world = pos + rr;
  v_world = world;
  v_rot = vec4(co, si, cellRect.z < cellRect.x ? -1.0 : 1.0, cellRect.w < cellRect.y ? -1.0 : 1.0);
  v_cell = cellRect;
  v_uv = vec2(mix(cellRect.x, cellRect.z, a_corner.x), mix(cellRect.y, cellRect.w, a_corner.y));
  v_opacity = d * u_opacity;
  v_ink = effInk;
  v_accent = u_accent;
  if (u_film > 0.5) {   // #2794 FILM: one colour a mark, decoded here and not at every pixel it covers
    v_ink = kc_srgb2lin(v_ink);
    v_accent = kc_srgb2lin(v_accent);
  }
  if (u_sun.w > 0.5) {
    vec3 L = normalize(vec3(u_sun.xy - pos, u_sun.z));
    v_light = vec3(u_ambient) + u_sunLight.rgb * (u_sunLight.a * L.z);
  } else {
    v_light = vec3(1.0);
  }
  v_glass = 0.0;
  v_plate = 0.0;
  v_wash = 0.0;
  v_stipple = 0.0;
  v_chrome = 0.0;
  v_matP = vec4(0.0);
  v_engA = vec4(0.0);
  v_engB = vec4(0.0);
  v_engC = vec4(0.0);
  v_engP = vec4(0.0);
  v_dist = vec4(0.0);
  if (dead) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  gl_Position = vec4(world.x / u_canvas.x * 2.0 - 1.0, 1.0 - world.y / u_canvas.y * 2.0, 0.0, 1.0);
}
`;
export const FIELD_VS = injectCommon(FIELD_VS_SRC);

// Phase 2 S2 — the wing-warp mesh vertex shader. A mesh instance (a bent wing, engine/wingWarp.mjs) arrives
// with its vertices ALREADY skinned in scene space by the resolver; this shader only places them and fills
// the same varyings QUAD_VS fills, so the shared QUAD_FS shades a warped wing exactly as it shades a quad —
// same live-tint colour maths, same sun, same spectrum response. The per-instance terms QUAD_VS evaluates
// per vertex of a quad (seed, sun light, spectrum) are constant across an instance there; here they are
// evaluated from the item's centre/rotation attributes, identical values for every vertex of the mesh.
// Two disclosed differences from the quad path: the spectrum INDEX bin uses the item's index in the layer
// list (a_inst4-free attribute a_item.w) instead of gl_InstanceID — the quad path's own index is already
// batch-relative, so neither is a stable identity — and the #781 kineme / #1410 deform / smear terms are
// absent: creature items never carry a kineme slot, a deform, or a velocity (creature.js's mark() sets
// none), so those gates are closed on every mesh item by construction.
const MESH_VS_SRC = `#version 300 es
layout(location=0) in vec2 a_pos;      // scene-space vertex, skinned by the resolver
layout(location=1) in vec2 a_uv;       // atlas uv (the cell mapping applied CPU-side at fill time)
layout(location=2) in vec3 a_ink;
layout(location=3) in vec3 a_accent;
layout(location=4) in vec4 a_item;     // x, y = item centre (scene), z = rotation deg, w = index in the layer list
layout(location=5) in vec4 a_rot;      // cos, sin of the item rotation; x/y mirror signs (as QUAD_VS v_rot)
layout(location=6) in vec4 a_cell;     // the item's atlas cell (u0, v0, u1, v1)
layout(location=7) in float a_opacity;
uniform float u_film;                  // 1 = the frame holds linear light
uniform vec2 u_canvas;
uniform vec4 u_sun;       // x, y (scene units), height above the plane, w = on (0/1)
uniform vec4 u_sunLight;  // rgb = palette-slot colour, a = intensity
uniform float u_ambient;  // light that reaches a mark facing away from the sun
uniform sampler2D u_spec;
uniform vec4 u_specA;
uniform float u_specN;
out float v_seed;
out vec2 v_uv;
out float v_opacity;
out vec3 v_ink;
out vec3 v_accent;
out vec3 v_light;
out vec2 v_world;
out vec4 v_rot;
out vec4 v_cell;
out float v_glass;
out float v_plate;
out float v_wash;
out float v_stipple;
out float v_chrome;
out vec4 v_matP;
out vec2 v_au;        // Phase 2 S4: QUAD_FS grew engraving varyings — declared here so the shared FS links
out vec4 v_engA;
out vec4 v_engB;
out vec4 v_engC;
out vec4 v_engP;
flat out vec4 v_dist; // #2010 P3: the shared QUAD_FS reads it — a mesh draw carries no distortion record
void main() {
  v_dist = vec4(0.0);
  float own = fract(a_item.w); // the item's own number rides the index's fraction (gl/markSeed.mjs); 0 = mark law 0
  float seed = own > 0.0 ? own : kc_hash12(a_item.xy);
  v_seed = seed;
  vec2 world = a_pos;
  // #1482 P3 — the spectrum terms, as QUAD_VS applies them, around the item centre: SCALE is a scalar
  // factor about the centre (commutes with the item's rotation), DISPLACE is a world-space offset.
  float specColour = 0.0;
  if (u_specA.y + u_specA.z + u_specA.w > 0.0) {
    int sm = int(u_specA.x + 0.5);
    float sk = sm == 0 ? floor(a_item.w) / max(u_specN - 1.0, 1.0)
             : sm == 1 ? fract(a_item.z / 360.0)
             : sm == 2 ? clamp(a_item.x / u_canvas.x, 0.0, 1.0)
             : seed;
    int sx = int(clamp(sk, 0.0, 1.0) * 255.0 + 0.5);
    float lvS = texelFetch(u_spec, ivec2(sx, 0), 0).r;
    float lvP = texelFetch(u_spec, ivec2(sx, 1), 0).r;
    float lvF = texelFetch(u_spec, ivec2(sx, 3), 0).r;
    world = a_item.xy + (world - a_item.xy) * (1.0 + u_specA.y * lvS * 0.9);
    float sda = seed * 6.28318530718;
    world += vec2(cos(sda), sin(sda)) * (u_specA.z * lvF * 28.0);
    specColour = u_specA.w * lvP;
  }
  gl_Position = vec4(world.x / u_canvas.x * 2.0 - 1.0, 1.0 - world.y / u_canvas.y * 2.0, 0.0, 1.0);
  v_uv = a_uv;
  v_opacity = a_opacity;
  v_ink = a_ink;
  v_accent = a_accent;
  if (specColour > 0.0) v_ink = mix(v_ink, v_accent, min(specColour, 1.0));
  if (u_film > 0.5) {   // #2794 FILM: one colour a mark, decoded here and not at every pixel it covers
    v_ink = kc_srgb2lin(v_ink);
    v_accent = kc_srgb2lin(v_accent);
  }
  v_world = world;
  v_rot = a_rot;
  v_cell = a_cell;
  v_glass = 0.0;
  v_plate = 0.0;
  v_wash = 0.0;
  v_stipple = 0.0;
  v_chrome = 0.0;
  v_matP = vec4(0.0);
  // Phase 2 S4 — the engraving finish, zeroed like the materials above: a mesh item is a wing,
  // never an engraved body, so the joint count stays 0 and the shared FS's branch never enters.
  v_au = vec2(0.0);
  v_engA = vec4(0.0);
  v_engB = vec4(0.0);
  v_engC = vec4(0.0);
  v_engP = vec4(0.0);
  // #594 PR1: per-instance diffuse from the one sun, at the item centre — the quad path's own rule.
  if (u_sun.w > 0.5) {
    vec3 L = normalize(vec3(u_sun.xy - a_item.xy, u_sun.z));
    v_light = vec3(u_ambient) + u_sunLight.rgb * (u_sunLight.a * L.z);
  } else {
    v_light = vec3(1.0);
  }
}`;

export const MESH_VS = injectCommon(MESH_VS_SRC);

/** Fullscreen pass: v_cuv is y-down canvas UV. */
export const FULL_VS = `#version 300 es
layout(location=0) in vec2 a_pos;
out vec2 v_cuv;
void main() {
  v_cuv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

/**
 * Layer/wrap compositing: CSS blend modes + group opacity, straight-sRGB
 * math per compositing-1, premultiplied in/out. Optional bbox clip
 * (SVG filter region). Optional layer matte (#189): a mask texture sampled
 * at the same UV; the source's alpha is multiplied by the mask value
 * (mask alpha for mode 0, sRGB luminance for mode 1), optionally inverted.
 * Optional strata soak (#1814): for a layer in WET interaction mode with
 * a wet field served, the finished dry composite is mixed toward a
 * soaked rebuild (velocity-smeared, ground/pigment-absorbed source) by
 * the field's local wetness — see wetSoak.mjs for the recipe + mirror.
 */
const COMPOSITE_FS_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform sampler2D u_dst;
uniform int u_blend;
uniform float u_opacity;
uniform vec4 u_clip;    // x0,y0,x1,y1 canvas units, y-down
uniform float u_clipOn;
uniform sampler2D u_mask;   // matte source group texture (#189)
uniform float u_maskOn;
uniform int u_maskMode;     // 0 = alpha, 1 = luma
uniform float u_maskInvert;
uniform float u_hueOn;      // 1 when layer.layout.hueRotate is nonzero (#262)
uniform mat3 u_hueMat;      // SVG feColorMatrix type="hueRotate" matrix (#262)
uniform float u_soakOn;         // 1 when this layer is in WET interaction mode and a field is served (#1814)
uniform sampler2D u_soakMask;   // wet-frame mask pack: R = wetness 0..1, scene space
uniform sampler2D u_soakVel;    // wet-frame velocity pack: RG centred at 0.5, scene space
uniform sampler2D u_soakPig;    // deposited-pigment KM reflectance pack (#1811), scene space
uniform float u_soakPigOn;      // 1 when the service served pigment (else absorption falls back to the ground)
uniform float u_soakAmt;        // the served wet amount (WET_REGIMES scale)
uniform vec3 u_soakGround;      // the frame's ground colour — term (a)'s no-pigment fallback
uniform vec2 u_soakVelScale;    // scene velocity (±1 at the pack ends) → FBO-UV smear span
uniform float u_film;           // #2794: 1 = buffers hold linear light; CSS blend converts around the blend
uniform float u_srcFilm;        // #2794: 1 = u_src still holds encoded bytes (pattern texture) — decode on read
in vec2 v_cuv;
out vec4 o;

vec3 unpre(vec3 c, float a) { return a > 1e-6 ? c / a : vec3(0.0); }

// sRGB relative luminance — the "luma" of a layer matte (#154 re-plan).
float sLum(vec3 c) { return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }

float lum(vec3 c) { return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; }
vec3 clipColor(vec3 c) {
  float l = lum(c);
  float n = min(min(c.r, c.g), c.b);
  float x = max(max(c.r, c.g), c.b);
  if (n < 0.0) c = l + ((c - l) * l) / (l - n);
  if (x > 1.0) c = l + ((c - l) * (1.0 - l)) / (x - l);
  return c;
}
vec3 setLum(vec3 c, float l) {
  float d = l - lum(c);
  return clipColor(vec3(c.r + d, c.g + d, c.b + d));
}
float sat(vec3 c) { return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b); }
vec3 setSat(vec3 c, float s) {
  float cur = sat(c);
  if (cur > 1e-6) {
    float mx = max(max(c.r, c.g), c.b);
    float mn = min(min(c.r, c.g), c.b);
    c = (c - mn) * s / cur;
  } else { c = vec3(0.0); }
  return c;
}

vec3 blendF(vec3 cb, vec3 cs, int m) {
  if (m == 1) return cb * cs;                                            // multiply
  if (m == 2) return vec3(1.0) - (vec3(1.0) - cb) * (vec3(1.0) - cs);    // screen
  if (m == 3) {                                                         // overlay
    vec3 r;
    r.r = cb.r <= 0.5 ? 2.0*cb.r*cs.r : 1.0-2.0*(1.0-cb.r)*(1.0-cs.r);
    r.g = cb.g <= 0.5 ? 2.0*cb.g*cs.g : 1.0-2.0*(1.0-cb.g)*(1.0-cs.g);
    r.b = cb.b <= 0.5 ? 2.0*cb.b*cs.b : 1.0-2.0*(1.0-cb.b)*(1.0-cs.b);
    return r;
  }
  if (m == 4) return min(cb, cs);                                        // darken
  if (m == 5) return max(cb, cs);                                        // lighten
  if (m == 6) {                                                         // color-dodge
    vec3 r;
    r.r = cb.r == 0.0 ? 0.0 : (cs.r == 1.0 ? 1.0 : min(1.0, cb.r / (1.0 - cs.r)));
    r.g = cb.g == 0.0 ? 0.0 : (cs.g == 1.0 ? 1.0 : min(1.0, cb.g / (1.0 - cs.g)));
    r.b = cb.b == 0.0 ? 0.0 : (cs.b == 1.0 ? 1.0 : min(1.0, cb.b / (1.0 - cs.b)));
    return r;
  }
  if (m == 7) {                                                         // color-burn
    vec3 r;
    r.r = cb.r == 1.0 ? 1.0 : (cs.r == 0.0 ? 0.0 : 1.0 - min(1.0, (1.0 - cb.r) / cs.r));
    r.g = cb.g == 1.0 ? 1.0 : (cs.g == 0.0 ? 0.0 : 1.0 - min(1.0, (1.0 - cb.g) / cs.g));
    r.b = cb.b == 1.0 ? 1.0 : (cs.b == 0.0 ? 0.0 : 1.0 - min(1.0, (1.0 - cb.b) / cs.b));
    return r;
  }
  if (m == 8) {                                                         // hard-light = overlay(cs, cb)
    vec3 r;
    r.r = cs.r <= 0.5 ? 2.0*cs.r*cb.r : 1.0-2.0*(1.0-cs.r)*(1.0-cb.r);
    r.g = cs.g <= 0.5 ? 2.0*cs.g*cb.g : 1.0-2.0*(1.0-cs.g)*(1.0-cb.g);
    r.b = cs.b <= 0.5 ? 2.0*cs.b*cb.b : 1.0-2.0*(1.0-cs.b)*(1.0-cb.b);
    return r;
  }
  if (m == 9) {                                                         // soft-light
    vec3 r;
    r.r = cs.r <= 0.5 ? cb.r - (1.0-2.0*cs.r)*cb.r*(1.0-cb.r)
                      : cb.r + (2.0*cs.r-1.0)*(sqrt(max(cb.r,0.0))-cb.r);
    r.g = cs.g <= 0.5 ? cb.g - (1.0-2.0*cs.g)*cb.g*(1.0-cb.g)
                      : cb.g + (2.0*cs.g-1.0)*(sqrt(max(cb.g,0.0))-cb.g);
    r.b = cs.b <= 0.5 ? cb.b - (1.0-2.0*cs.b)*cb.b*(1.0-cb.b)
                      : cb.b + (2.0*cs.b-1.0)*(sqrt(max(cb.b,0.0))-cb.b);
    return r;
  }
  if (m == 10) return abs(cb - cs);                                      // difference
  if (m == 11) return cb + cs - 2.0 * cb * cs;                           // exclusion
  if (m == 12) return setLum(setSat(cs, sat(cb)), lum(cb));              // hue
  if (m == 13) return setLum(setSat(cb, sat(cs)), lum(cb));              // saturation
  if (m == 14) return setLum(cs, lum(cb));                              // color
  if (m == 15) return setLum(cb, lum(cs));                              // luminosity
  return cs;                                                            // normal
}

// #2794 FILM: CSS blend modes are DEFINED on sRGB-encoded values
// (compositing-1), so under FILM the blend itself converts to sRGB,
// blends, and converts back — inside this shader only. The
// source-over recombination around it stays in linear light. HDR
// straight colours clamp into the blend's [0,1] domain (a highlight
// above white blends as white; the algebra still carries it).
// Normal blend is the identity in any space and never converts.
// FILM off: blendF itself, byte-identical.
vec3 blendFilm(vec3 cb, vec3 cs, int m) {
  if (u_film > 0.5 && m != 0) {
    return kc_srgb2lin(blendF(clamp(kc_lin2srgb(cb), 0.0, 1.0), clamp(kc_lin2srgb(cs), 0.0, 1.0), m));
  }
  return blendF(cb, cs, m);
}

// #2794: a pattern layer's texture is CPU-baked sRGB bytes composited
// directly; decode its straight colour to linear on read. Quad-rendered
// sources are already linear under FILM and never set u_srcFilm.
vec4 decodeSrcFilm(vec4 S) {
  if (u_srcFilm > 0.5 && S.a > 1e-6) S.rgb = kc_srgb2lin(clamp(S.rgb / S.a, 0.0, 1.0)) * S.a;
  return S;
}

void main() {
  vec2 tuv = v_cuv;   // FBO textures share the renderer's y-up memory layout
  vec4 S = decodeSrcFilm(texture(u_src, tuv));
  float matteM = 1.0;   // the matte factor, kept named: the soak re-applies it to its smeared source (#1814)
  if (u_maskOn > 0.5) {
    vec4 M = texture(u_mask, tuv);   // premultiplied mask group texture
    // Matte luma is defined on encoded colour; the mask target is
    // linear under FILM, so encode (clamped) before the weights.
    matteM = u_maskMode == 1
      ? sLum(u_film > 0.5 ? kc_lin2srgb(clamp(unpre(M.rgb, M.a), 0.0, 1.0)) : unpre(M.rgb, M.a))
      : M.a;
    if (u_maskInvert > 0.5) matteM = 1.0 - matteM;
    S.rgb *= matteM; S.a *= matteM;
  }
  vec4 D = texture(u_dst, tuv);
  if (u_clipOn > 0.5) {
    vec2 cp = v_cuv * vec2(1000.0, 700.0);
    if (cp.x < u_clip.x || cp.y < u_clip.y || cp.x > u_clip.z || cp.y > u_clip.w) {
      o = D; return;   // outside the filter region: backdrop shows through
    }
  }
  S.rgb *= u_opacity; S.a *= u_opacity;      // group opacity
  vec3 cs = unpre(S.rgb, S.a);
  // hueRotate (#262): rotation about the sRGB gray axis, applied to the
  // straight source color before blending — matches the SVG reference's
  // feColorMatrix type="hueRotate". Branched so hueRotate=0 keeps the
  // pre-#262 code path pixel-identical.
  // #2794: hueRotate's matrix is sRGB-defined; under FILM it converts
  // around, like the blend. Off: the pre-#2794 line, byte-identical.
  if (u_hueOn > 0.5) cs = u_film > 0.5 ? kc_srgb2lin(u_hueMat * kc_lin2srgb(cs)) : u_hueMat * cs;
  vec3 cb = unpre(D.rgb, D.a);
  float as_ = S.a, ab = D.a;
  vec3 b = blendFilm(cb, cs, u_blend);
  float ao = as_ + ab - as_ * ab;
  vec3 co = ao > 1e-6
    ? (as_ * (1.0 - ab) * cs + as_ * ab * b + (1.0 - as_) * ab * cb) / ao
    : vec3(0.0);
  o = vec4(co * ao, ao);
  // #1814 — strata soak (WET_ENGINE Phase B): where the wet field is
  // wet, this layer's composite is rebuilt soaked and mixed in by the
  // field's wetness — w = mix(w_dry, w_soaked, fieldWetness). The dry
  // output above is computed first and untouched, so a pixel at
  // fieldWetness 0 IS the dry pixel, bit for bit; with u_soakOn 0 the
  // branch never runs and the composite is exactly the pre-#1814 one.
  if (u_soakOn > 0.5) {
    // The field packs are scene space (y-down); FBO uv is y-up.
    vec2 fuv = vec2(tuv.x, 1.0 - tuv.y);
    float f = clamp(texture(u_soakMask, fuv).r * u_soakAmt, 0.0, 1.0);
    if (f > 0.0) {
      // Term (b) — smear: three taps trailing the local flow (spans
      // 0 / 0.5 / 1 of one flow step, weights 0.5 / 0.3 / 0.2 — they
      // sum to 1, so a still field re-samples the source exactly).
      vec2 vel = texture(u_soakVel, fuv).rg * 2.0 - 1.0;
      vec2 d = vec2(vel.x, -vel.y) * u_soakVelScale;
      vec4 S2 = decodeSrcFilm(texture(u_src, tuv) * 0.5 + texture(u_src, tuv - d * 0.5) * 0.3 + texture(u_src, tuv - d) * 0.2);
      S2.rgb *= matteM; S2.a *= matteM;
      S2.rgb *= u_opacity; S2.a *= u_opacity;
      vec3 cs2 = unpre(S2.rgb, S2.a);
      if (u_hueOn > 0.5) cs2 = u_film > 0.5 ? kc_srgb2lin(u_hueMat * kc_lin2srgb(cs2)) : u_hueMat * cs2;   // the source's own colour property, as on the dry path
      // Term (a) — absorption: the ground drinks the mark's light.
      // Pigment served → its deposited KM reflectance tints the
      // colour; none → the ground colour alone (the issue's fallback).
      vec3 absorb = u_soakPigOn > 0.5 ? texture(u_soakPig, fuv).rgb : u_soakGround;
      cs2 *= absorb;
      vec3 b2 = blendFilm(cb, cs2, u_blend);
      float ao2 = S2.a + ab - S2.a * ab;
      vec3 co2 = ao2 > 1e-6
        ? (S2.a * (1.0 - ab) * cs2 + S2.a * ab * b2 + (1.0 - S2.a) * ab * cb) / ao2
        : vec3(0.0);
      o = mix(o, vec4(co2 * ao2, ao2), f);
    }
  }
}`;

// #2794: the kc_ chunks ride along for the FILM convert-arounds above;
// film off never calls into them.
export const COMPOSITE_FS = injectCommon(COMPOSITE_FS_SRC);

// #2794 FILM — the lean (FILM-off) fragment stages. Software GL (SwiftShader, every CI runner) runs a fragment shader
// as masked SIMD and pays for every branch body, taken or not (the #2645 note above QUAD_FEATURES), so FILM's u_film
// tests cost full-screen passes on every frame even with FILM off — e2e-smoke ran 13.7 min against main's 7.1. The
// renderer draws FILM-off frames with these stages instead: each u_film test read as the constant it reads at u_film
// = 0, so the compiler drops the FILM bodies and the stage is the full one with u_film = 0, exactly. Each test must be
// found exactly as many times as listed, or the fold refuses: a FILM edit that moves a test is mirrored here, never
// silently skipped. FILM-on frames keep the full stage.
export const COMPOSITE_FILM_TESTS = Object.freeze([
  ['u_film > 0.5', 'false', 4], // blend convert-around, matte luma encode, hue convert-around (dry + wet)
  ['u_srcFilm > 0.5', 'false', 1], // pattern-texture decode
]);
export const COMPOSITE_FS_LEAN = filmFold(COMPOSITE_FS, COMPOSITE_FILM_TESTS, 'COMPOSITE_FS');

/**
 * Single-effect fullscreen pass. u_effect selects the effect; u_p carries
 * params. Grain is procedural hash speckle (#744) — no noise texture.
 * Premultiplied in/out; effects that need straight values unpremultiply
 * internally (invert/posterize math verified against resvg probes).
 */
const EFFECT_FS_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform int u_effect;
uniform vec4 u_p;
uniform vec4 u_clip;
uniform float u_clipOn;
uniform float u_film;   // #2794: 1 = buffer is linear; sRGB-defined ops convert around. 0 = byte-identical
in vec2 v_cuv;
out vec4 o;

vec3 unpre(vec3 c, float a) { return a > 1e-6 ? c / a : vec3(0.0); }

void main() {
  if (u_clipOn > 0.5) {
    vec2 cp = v_cuv * vec2(1000.0, 700.0);
    if (cp.x < u_clip.x || cp.y < u_clip.y || cp.x > u_clip.z || cp.y > u_clip.w) {
      o = vec4(0.0); return;
    }
  }
  vec2 tuv = v_cuv;
  vec4 s = texture(u_src, tuv);

  if (u_effect == 0) {                        // invert: out = a - rgb (premultiplied)
    if (u_film > 0.5) {
      // Invert is sRGB-defined (resvg table semantics): convert around.
      vec3 cs = clamp(kc_lin2srgb(unpre(s.rgb, s.a)), 0.0, 1.0);
      o = vec4(kc_srgb2lin(vec3(1.0) - cs) * s.a, s.a);
    } else {
      o = vec4(vec3(s.a) - s.rgb, s.a);
    }
  } else if (u_effect == 1) {                 // rgbSplit: original screen-OR alpha
    float dx = u_p.x;                         // canvas-uv units
    vec4 r = texture(u_src, tuv - vec2(dx, 0.0));
    vec4 b = texture(u_src, tuv + vec2(dx, 0.0));
    float ao = 1.0 - (1.0 - r.a) * (1.0 - s.a) * (1.0 - b.a);
    o = vec4(r.r, s.g, b.b, ao);
  } else if (u_effect == 2) {                 // grain: #744 speckle, premul-safe so it survives RGB
    vec2 p = gl_FragCoord.xy;
    vec3 h = fract(vec3(p.xyx) * 0.1031);
    h += dot(h, h.yzx + 33.33);
    float n = fract((h.x + h.y) * h.z);
    float amt = clamp(u_p.y, 0.0, 1.0);
    float k = (n - 0.5) * amt * 0.55 * s.a;  // premul: no speckle where s.a == 0
    if (u_film > 0.5) {
      // Grain amplitude is authored in encoded steps; apply the speckle
      // in encoded straight space, then decode back to linear.
      vec3 cs = clamp(kc_lin2srgb(unpre(s.rgb, s.a)) + vec3((n - 0.5) * amt * 0.55), 0.0, 1.0);
      o = vec4(kc_srgb2lin(cs) * s.a, s.a);
    } else {
      o = vec4(clamp(s.rgb + vec3(k), 0.0, s.a), s.a);
    }
  } else if (u_effect == 5) {                 // posterize: discrete table in straight space
    float levels = u_p.x;
    vec3 cs = unpre(s.rgb, s.a);
    // #2794: the table is sRGB-defined; under FILM quantize the encoded
    // colour, then decode the step back to linear.
    if (u_film > 0.5) cs = clamp(kc_lin2srgb(cs), 0.0, 1.0);
    vec3 q;
    q.r = min(floor(cs.r * levels), levels - 1.0) / (levels - 1.0);
    q.g = min(floor(cs.g * levels), levels - 1.0) / (levels - 1.0);
    q.b = min(floor(cs.b * levels), levels - 1.0) / (levels - 1.0);
    q = floor(q * 255.0 + 1e-4) / 255.0;     // resvg truncates the table value
    if (u_film > 0.5) q = kc_srgb2lin(q);
    o = vec4(q * s.a, s.a);
  } else {
    o = s;
  }
}`;

// #2794: kc_ chunks for the FILM convert-arounds; film off never calls in.
export const EFFECT_FS = injectCommon(EFFECT_FS_SRC);

/** Final resolve lives in resolveFs.mjs (#532). Re-export so existing imports keep working. */
export { RESOLVE_FS } from './resolveFs.mjs';

/** Plain texture copy, no flip (FBO-to-FBO). (#1932: PLATE_FS, #1928's type-plate blit, is retired with the
 * plate — the FIELD poem is instances now and needs no fullscreen tint pass.) */
export const COPY_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;
in vec2 v_cuv;
out vec4 o;
void main() {
  o = texture(u_src, v_cuv);
}`;

/**
 * #2038 — the rotating copy: COPY_FS with the sample field turned about
 * the frame centre. u_rot carries (cos, sin) of the turn the IMAGE
 * makes, clockwise as the stage sees it; the shader samples against
 * it (the rotateCopy helper in renderer.mjs owns the convention, and
 * its comment carries the v-flip derivation). Out-of-frame samples
 * clamp to the edge texel (every frame target is CLAMP_TO_EDGE), so a
 * turned stratum's corners read the frame's edge, never garbage.
 *
 * The turn is computed in PIXEL space: u_res carries the write
 * target's size, the centre offset is scaled to pixels before the
 * matrix and scaled back after. In normalized UV the same matrix is
 * not a rotation on a non-square frame — the axes squash by the
 * aspect, so a 15° detent would land at ~10.6° on a 1000×700 stage
 * and a 90° turn would not even preserve radius (QA finding on this
 * rebuild; the pixel-space law is the one the CPU path,
 * stratumRotation.rotatePoint, applies to content marks, and the
 * strataRebuild selfcheck pins this shader's transcription against
 * it on non-square frames).
 */
export const ROT_COPY_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform vec2 u_rot;
uniform vec2 u_res;
in vec2 v_cuv;
out vec4 o;
void main() {
  vec2 c = (v_cuv - 0.5) * u_res;
  vec2 r = vec2(c.x * u_rot.x - c.y * u_rot.y, c.x * u_rot.y + c.y * u_rot.x);
  o = texture(u_src, r / u_res + 0.5);
}`;

/**
 * Upscale a smaller source into the write target (#309: the half-res ACCUM
 * feedback pair is presented at backing size through this). Manual bilinear
 * via texelFetch — exact regardless of the source texture's filter mode
 * (the ACCUM targets are NEAREST). At an integer factor of 2 this is the
 * standard smooth upscale; the pair's softness is the point, not a bug.
 */
export const UPSCALE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform vec2 u_srcSize;   // source size in px
in vec2 v_cuv;
out vec4 o;
void main() {
  vec2 st = v_cuv * u_srcSize - vec2(0.5);
  vec2 f = fract(st);
  ivec2 b = ivec2(floor(st));
  ivec2 lo = ivec2(0);
  ivec2 hi = ivec2(u_srcSize) - ivec2(1);
  vec4 s00 = texelFetch(u_src, clamp(b, lo, hi), 0);
  vec4 s10 = texelFetch(u_src, clamp(b + ivec2(1, 0), lo, hi), 0);
  vec4 s01 = texelFetch(u_src, clamp(b + ivec2(0, 1), lo, hi), 0);
  vec4 s11 = texelFetch(u_src, clamp(b + ivec2(1, 1), lo, hi), 0);
  o = mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y);
}`;
