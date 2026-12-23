# Wider colors on a P3 screen

Part A of #2799. The issue stays open for Part B, so this PR closes no issue. Part B (HDR through WebGPU) stays out: Matt ruled on 2026-12-23 to stay on WebGL2, and to try WebGPU for one part only if he wants HDR later.

With FILM on, light can push a color past what sRGB can say, and the film curve then pulls its saturation back until it fits. On a screen that shows Display P3 (Apple displays, iPads), it now pulls back only to P3, so glow cores and strongly lit color keep more of it. Palette colors are the same colors as before. On any other screen, and with FILM off, nothing changes.

- **Stills, exports, the mirror and DIRECTOR's eyes** read the frame back in sRGB: the same bytes as before.
- **WebM recording** films the canvas itself, so the canvas is sRGB while it records.
- **Turning FILM on or off** melts from exactly the picture that was on the glass. Both pictures of the melt are written in the same numbers.
- **To compare:** `?p3=0` in the address keeps the stage in sRGB.

## How

`gl/wideColor.mjs` makes the P3 form of the two FILM shaders from their sRGB source: the gamut test and the final encode go through one 3x3 matrix. They are built the first time a P3 screen asks. The screen is asked at each present, so a window dragged to another display follows it.

## Choices for Matt

- On by default where the screen has P3, as the issue asks. The stage can look slightly more saturated in bright, lit color.

## Not checked here

- A real P3 panel. The checks run the real renderer and the built app in a browser told that its screen is P3. Safari and the stage Mac are for Matt to look at.
