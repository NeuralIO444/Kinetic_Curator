// glowWeight.mjs — the trail buffer's glow, zoom and colour split swell and settle (Matt, 2026-12-22, on build 568b05c: "The
// new glow seems to pop on ... a circular shape color ramp that pulses out from Center. Maybe that need to be really slowed
// down?", and the same day: "everything should come on very organically and smooth by default").
//
// The sound used to reach the buffer as it came: each beat lifted GLOW past its dial and multiplied TUNNEL and PRISM, so the
// glow popped and every beat sent a ring out from the centre. The buffer now hears a slow version of the same sound. It
// swells over about a second, lets go over a few, and starts and stops without a corner. The marks still hit on the beat.
//
// The artist wins: the GLOW, TUNNEL and PRISM dials are not slowed here, and a sound routed to the trails by hand
// (render.accum) goes in as it is. Turning trails on brings the glow up, and turning them off lets the picture settle.

/** How long the swell takes to rise and to let go (each of two smoothings in a row, which is what rounds the corners). */
export const SWELL_UP_SEC = 0.45;
export const SWELL_DOWN_SEC = 1.3;
/** How long the glow takes to come on with the trails, and the trails to leave. */
export const COME_SEC = 0.9;
export const LEAVE_SEC = 0.6;
const KEYS = ['rms', 'flux', 'beatPulse'];
const REST = 1e-3;
const MAX_DT = 0.1;

const share = (dt, tau) => 1 - Math.exp(-dt / tau);
const smooth = (u) => u * u * (3 - 2 * u);
const unit = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** One per loop. */
export function createGlowWeight() {
  const slow = {}; // key -> [first, second]
  let u = null; // how far the trails have come, 0..1; null until the first frame, which is taken as it is
  const clear = () => {
    for (const k of KEYS) slow[k] = [0, 0];
    u = null;
  };
  clear();
  return {
    /** The sound as the buffer hears it, one frame on. Silence comes back to exactly 0. */
    hear(sound, dtSec) {
      const dt = Math.min(MAX_DT, Math.max(0, Number(dtSec) || 0));
      const out = {};
      for (const k of KEYS) {
        const s = slow[k];
        const raw = unit(sound?.[k]);
        s[0] += (raw - s[0]) * share(dt, raw > s[0] ? SWELL_UP_SEC : SWELL_DOWN_SEC);
        s[1] += (s[0] - s[1]) * share(dt, s[0] > s[1] ? SWELL_UP_SEC : SWELL_DOWN_SEC);
        if (raw === 0 && s[0] < REST && s[1] < REST) s[0] = s[1] = 0;
        out[k] = s[1];
      }
      return out;
    },
    /** Trails on or off: how much of them to draw, 0..1. */
    come(on, dtSec) {
      const dt = Math.min(MAX_DT, Math.max(0, Number(dtSec) || 0));
      if (u === null) u = on ? 1 : 0;
      else u = on ? Math.min(1, u + dt / COME_SEC) : Math.max(0, u - dt / LEAVE_SEC);
      return smooth(u);
    },
    clear,
  };
}

/**
 * The buffer's recipe inputs with the trails `w` of the way here. Coming on, the glow, zoom and split grow from nothing
 * (the trails themselves grow by being drawn). Leaving, the trails shorten until the frame is the plain picture; the loop
 * scales the sound by `w` as well, so nothing is added back.
 */
export function comeOn(params, w, leaving) {
  if (w >= 1) return params;
  const out = { ...params };
  for (const k of ['optics', 'tunnel', 'prism']) out[k] = (Number(params[k]) || 0) * w;
  if (leaving) {
    out.fade = (params.ribbon ? Math.max(params.fade, 0.96) : params.fade) * w;
    out.ribbon = false;
    out.echoes = Math.round((Number(params.echoes) || 0) * w);
    out.scan = (Number(params.scan) || 0) * w;
    if (params.leave && Number(params.leaveFade) > 0) out.leaveFade = 1 - (1 - Number(params.leaveFade)) * w;
  }
  return out;
}
